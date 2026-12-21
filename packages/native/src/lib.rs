// ═══════════════════════════════════════════════════════════════════════════
// packages/native/src/lib.rs — Exports napi-rs para Node.js / Electron
// ═══════════════════════════════════════════════════════════════════════════
use napi_derive::napi;
use std::sync::{Mutex, OnceLock};

mod link;
mod midi;
mod osc;
mod spout;

use link::LinkClock;
use osc::OscServerHandle;
use spout::VideoOutState;

static OSC_SERVER: OnceLock<Mutex<Option<OscServerHandle>>> = OnceLock::new();
static LINK_CLOCK: OnceLock<Mutex<LinkClock>> = OnceLock::new();
static VIDEO_OUT: OnceLock<Mutex<VideoOutState>> = OnceLock::new();

fn osc_slot() -> &'static Mutex<Option<OscServerHandle>> {
    OSC_SERVER.get_or_init(|| Mutex::new(None))
}
fn link_slot() -> &'static Mutex<LinkClock> {
    LINK_CLOCK.get_or_init(|| Mutex::new(LinkClock::default()))
}
fn video_out_slot() -> &'static Mutex<VideoOutState> {
    VIDEO_OUT.get_or_init(|| Mutex::new(VideoOutState::default()))
}

#[napi(object)]
pub struct NativeCapabilities {
    pub platform: String,
    pub midi: bool,
    pub osc: bool,
    pub link: bool,
    pub spout: bool,
    pub syphon: bool,
    pub video_backend: String,
}

#[napi(object)]
pub struct JsOscMessage {
    pub address: String,
    pub args_json: String,
}

#[napi(object)]
pub struct JsLinkSnapshot {
    pub enabled: bool,
    pub bpm: f64,
    pub beat: f64,
    pub phase: f64,
    pub bar_phase: f64,
    pub quantum: f64,
}

#[napi(object)]
pub struct JsSpoutState {
    pub enabled: bool,
    pub backend: String,
    pub sender_name: String,
    pub width: u32,
    pub height: u32,
    pub supported: bool,
}

#[napi]
pub fn get_capabilities() -> NativeCapabilities {
    let vo = video_out_slot().lock().unwrap();
    NativeCapabilities {
        platform: std::env::consts::OS.to_string(),
        midi: midi::has_midi_hw(),
        osc: true,
        link: true,
        spout: cfg!(target_os = "windows"),
        syphon: cfg!(target_os = "macos"),
        video_backend: vo.backend.clone(),
    }
}

#[napi]
pub fn list_midi_inputs() -> Vec<String> {
    midi::list_ports()
}

#[napi]
pub fn parse_midi_cc_json(bytes: Vec<u8>) -> Option<String> {
    midi::parse_midi_cc(&bytes).map(|m| {
        serde_json::json!({ "channel": m.channel, "cc": m.cc, "value": m.value }).to_string()
    })
}

#[napi]
pub fn start_osc_server(port: u32) -> napi::Result<u32> {
    let mut guard = osc_slot().lock().unwrap();
    if let Some(mut prev) = guard.take() {
        prev.stop();
    }
    let srv = OscServerHandle::start(port as u16)
        .map_err(|e| napi::Error::from_reason(format!("OSC bind falhou: {}", e)))?;
    let bound_port = srv.port as u32;
    *guard = Some(srv);
    Ok(bound_port)
}

#[napi]
pub fn poll_osc_messages() -> Vec<JsOscMessage> {
    let guard = osc_slot().lock().unwrap();
    match &*guard {
        Some(srv) => srv
            .drain()
            .into_iter()
            .map(|m| JsOscMessage {
                address: m.address,
                args_json: serde_json::to_string(&m.args).unwrap_or_else(|_| "[]".to_string()),
            })
            .collect(),
        None => Vec::new(),
    }
}

#[napi]
pub fn stop_osc_server() -> bool {
    let mut guard = osc_slot().lock().unwrap();
    if let Some(mut srv) = guard.take() {
        srv.stop();
        return true;
    }
    false
}

#[napi]
pub fn send_osc_float(host: String, port: u32, address: String, value: f64) -> napi::Result<bool> {
    osc::send_float(&host, port as u16, &address, value as f32)
        .map_err(|e| napi::Error::from_reason(e))?;
    Ok(true)
}

#[napi]
pub fn set_link_enabled(enabled: bool) -> bool {
    let mut clk = link_slot().lock().unwrap();
    clk.enabled = enabled;
    clk.enabled
}

#[napi]
pub fn set_link_bpm(bpm: f64) -> f64 {
    let mut clk = link_slot().lock().unwrap();
    clk.set_bpm(bpm);
    clk.bpm
}

#[napi]
pub fn get_link_state() -> JsLinkSnapshot {
    let clk = link_slot().lock().unwrap();
    let s = clk.snapshot();
    JsLinkSnapshot {
        enabled: s.enabled,
        bpm: s.bpm,
        beat: s.beat,
        phase: s.phase,
        bar_phase: s.bar_phase,
        quantum: s.quantum,
    }
}

#[napi]
pub fn set_spout_enabled(enabled: bool, sender_name: Option<String>) -> JsSpoutState {
    let mut vo = video_out_slot().lock().unwrap();
    vo.configure(enabled, sender_name);
    JsSpoutState {
        enabled: vo.enabled,
        backend: vo.backend.clone(),
        sender_name: vo.sender_name.clone(),
        width: vo.width,
        height: vo.height,
        supported: vo.supported,
    }
}

#[napi]
pub fn get_spout_state() -> JsSpoutState {
    let vo = video_out_slot().lock().unwrap();
    JsSpoutState {
        enabled: vo.enabled,
        backend: vo.backend.clone(),
        sender_name: vo.sender_name.clone(),
        width: vo.width,
        height: vo.height,
        supported: vo.supported,
    }
}
