// ═══════════════════════════════════════════════════════════════════════════
// packages/native/src/osc.rs
// Servidor & Cliente UDP OSC nativo em Rust (`rosc`) para TouchOSC / DAWs
// ═══════════════════════════════════════════════════════════════════════════
use rosc::{OscMessage, OscPacket, OscType};
use std::net::UdpSocket;
use std::sync::{
    atomic::{AtomicBool, Ordering},
    Arc, Mutex,
};
use std::thread::{self, JoinHandle};
use std::time::Duration;

#[derive(Debug, Clone)]
pub struct DecodedOsc {
    pub address: String,
    pub args: Vec<serde_json::Value>,
}

pub fn osc_type_to_json(arg: &OscType) -> serde_json::Value {
    match arg {
        OscType::Float(v) => serde_json::json!(*v),
        OscType::Double(v) => serde_json::json!(*v),
        OscType::Int(v) => serde_json::json!(*v),
        OscType::Long(v) => serde_json::json!(*v),
        OscType::String(s) => serde_json::json!(s),
        OscType::Bool(b) => serde_json::json!(*b),
        _ => serde_json::Value::Null,
    }
}

pub fn decode_packet(buf: &[u8]) -> Vec<DecodedOsc> {
    let mut out = Vec::new();
    if let Ok((_, pkt)) = rosc::decoder::decode_udp(buf) {
        collect_packets(&pkt, &mut out);
    }
    out
}

fn collect_packets(pkt: &OscPacket, out: &mut Vec<DecodedOsc>) {
    match pkt {
        OscPacket::Message(msg) => {
            out.push(DecodedOsc {
                address: msg.addr.clone(),
                args: msg.args.iter().map(osc_type_to_json).collect(),
            });
        }
        OscPacket::Bundle(bundle) => {
            for p in &bundle.content {
                collect_packets(p, out);
            }
        }
    }
}

pub fn send_float(host: &str, port: u16, address: &str, value: f32) -> Result<(), String> {
    let sock = UdpSocket::bind("0.0.0.0:0").map_err(|e| e.to_string())?;
    let msg = OscPacket::Message(OscMessage {
        addr: address.to_string(),
        args: vec![OscType::Float(value)],
    });
    let bytes = rosc::encoder::encode(&msg).map_err(|e| e.to_string())?;
    sock.send_to(&bytes, format!("{}:{}", host, port))
        .map_err(|e| e.to_string())?;
    Ok(())
}

pub struct OscServerHandle {
    pub port: u16,
    stop: Arc<AtomicBool>,
    inbox: Arc<Mutex<Vec<DecodedOsc>>>,
    join: Option<JoinHandle<()>>,
}

impl OscServerHandle {
    pub fn start(port: u16) -> Result<Self, String> {
        let sock = UdpSocket::bind(format!("0.0.0.0:{}", port)).map_err(|e| e.to_string())?;
        let actual_port = sock.local_addr().map_err(|e| e.to_string())?.port();
        sock.set_read_timeout(Some(Duration::from_millis(50)))
            .map_err(|e| e.to_string())?;

        let stop = Arc::new(AtomicBool::new(false));
        let inbox = Arc::new(Mutex::new(Vec::<DecodedOsc>::new()));
        let stop_bg = Arc::clone(&stop);
        let inbox_bg = Arc::clone(&inbox);

        let join = thread::spawn(move || {
            let mut buf = [0u8; 4096];
            while !stop_bg.load(Ordering::Relaxed) {
                match sock.recv_from(&mut buf) {
                    Ok((len, _addr)) => {
                        let msgs = decode_packet(&buf[..len]);
                        if !msgs.is_empty() {
                            if let Ok(mut q) = inbox_bg.lock() {
                                if q.len() > 256 {
                                    q.drain(0..128);
                                }
                                q.extend(msgs);
                            }
                        }
                    }
                    Err(_) => {}
                }
            }
        });

        Ok(Self {
            port: actual_port,
            stop,
            inbox,
            join: Some(join),
        })
    }

    pub fn drain(&self) -> Vec<DecodedOsc> {
        if let Ok(mut q) = self.inbox.lock() {
            std::mem::take(&mut *q)
        } else {
            Vec::new()
        }
    }

    pub fn stop(&mut self) {
        self.stop.store(true, Ordering::Relaxed);
        if let Some(j) = self.join.take() {
            let _ = j.join();
        }
    }
}

impl Drop for OscServerHandle {
    fn drop(&mut self) {
        self.stop();
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn udp_osc_roundtrip_tbar_message() {
        let mut srv = OscServerHandle::start(0).expect("OSC server bind");
        send_float("127.0.0.1", srv.port, "/maquinario/tbar", 0.75).expect("send OSC");
        std::thread::sleep(Duration::from_millis(80));
        let msgs = srv.drain();
        srv.stop();
        assert_eq!(msgs.len(), 1);
        assert_eq!(msgs[0].address, "/maquinario/tbar");
        let val = msgs[0].args[0].as_f64().unwrap();
        assert!((val - 0.75).abs() < 1e-4);
    }
}
