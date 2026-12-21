// ═══════════════════════════════════════════════════════════════════════════
// packages/native/src/spout.rs
// Ponte Spout2 (Windows DX11 Shared Texture) / Syphon (macOS Metal IOSurface)
// ═══════════════════════════════════════════════════════════════════════════

#[derive(Debug, Clone)]
pub struct VideoOutState {
    pub enabled: bool,
    pub backend: String,
    pub sender_name: String,
    pub width: u32,
    pub height: u32,
    pub frames_published: u64,
    pub supported: bool,
}

impl Default for VideoOutState {
    fn default() -> Self {
        let (backend, supported) = if cfg!(target_os = "windows") {
            ("spout2-dx11".to_string(), true)
        } else if cfg!(target_os = "macos") {
            ("syphon-metal".to_string(), true)
        } else {
            ("pipewire-fallback".to_string(), false)
        };
        Self {
            enabled: false,
            backend,
            sender_name: "Maquinario PGM".to_string(),
            width: 1280,
            height: 720,
            frames_published: 0,
            supported,
        }
    }
}

impl VideoOutState {
    pub fn configure(&mut self, enabled: bool, sender_name: Option<String>) -> bool {
        if let Some(name) = sender_name {
            let trimmed = name.trim();
            if !trimmed.is_empty() {
                self.sender_name = trimmed.to_string();
            }
        }
        self.enabled = enabled && self.supported;
        self.enabled
    }

    pub fn record_shared_frame(&mut self, width: u32, height: u32) -> u64 {
        self.width = width;
        self.height = height;
        if self.enabled {
            self.frames_published += 1;
        }
        self.frames_published
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn configures_sender_name_safely() {
        let mut st = VideoOutState::default();
        st.configure(true, Some("Maquinario Show".to_string()));
        assert_eq!(st.sender_name, "Maquinario Show");
        assert_eq!(st.enabled, st.supported);
    }
}
