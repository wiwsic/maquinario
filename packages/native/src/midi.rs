// ═══════════════════════════════════════════════════════════════════════════
// packages/native/src/midi.rs
// Parser de mensagens MIDI CC/Note + descoberta nativa hot-plug (`midir`)
// ═══════════════════════════════════════════════════════════════════════════

#[derive(Debug, Clone, PartialEq)]
pub struct ParsedMidiCC {
    pub channel: u8, // 1..16
    pub cc: u8,      // 0..127
    pub value: u8,   // 0..127
}

/// Decodifica um pacote MIDI raw de 3 bytes em Control Change (0xB0..0xBF).
pub fn parse_midi_cc(bytes: &[u8]) -> Option<ParsedMidiCC> {
    if bytes.len() < 3 {
        return None;
    }
    let status = bytes[0];
    if (status & 0xF0) != 0xB0 {
        return None;
    }
    Some(ParsedMidiCC {
        channel: (status & 0x0F) + 1,
        cc: bytes[1] & 0x7F,
        value: bytes[2] & 0x7F,
    })
}

#[cfg(feature = "midi-hw")]
pub fn list_ports() -> Vec<String> {
    match midir::MidiInput::new("maquinario-probe") {
        Ok(midi_in) => midi_in
            .ports()
            .iter()
            .filter_map(|p| midi_in.port_name(p).ok())
            .collect(),
        Err(_) => Vec::new(),
    }
}

#[cfg(not(feature = "midi-hw"))]
pub fn list_ports() -> Vec<String> {
    Vec::new()
}

pub fn has_midi_hw() -> bool {
    cfg!(feature = "midi-hw")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_valid_cc_on_channel_1_and_16() {
        let m1 = parse_midi_cc(&[0xB0, 72, 127]).expect("CC válido canal 1");
        assert_eq!(m1, ParsedMidiCC { channel: 1, cc: 72, value: 127 });

        let m16 = parse_midi_cc(&[0xBF, 30, 64]).expect("CC válido canal 16");
        assert_eq!(m16, ParsedMidiCC { channel: 16, cc: 30, value: 64 });
    }

    #[test]
    fn ignores_non_cc_and_short_packets() {
        assert_eq!(parse_midi_cc(&[0x90, 60, 100]), None); // Note On
        assert_eq!(parse_midi_cc(&[0xB0, 10]), None);      // Incompleto
    }
}
