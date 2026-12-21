// ═══════════════════════════════════════════════════════════════════════════
// packages/native/src/link.rs
// Motor de Relógio de Compasso / Ableton Link Phase-Lock em Rust
// ═══════════════════════════════════════════════════════════════════════════
use std::time::Instant;

#[derive(Debug, Clone)]
pub struct LinkClock {
    pub enabled: bool,
    pub bpm: f64,
    pub quantum: f64,
    anchor: Instant,
    anchor_beat: f64,
}

#[derive(Debug, Clone)]
pub struct LinkSnapshot {
    pub enabled: bool,
    pub bpm: f64,
    pub beat: f64,
    pub phase: f64,
    pub bar_phase: f64,
    pub quantum: f64,
}

impl Default for LinkClock {
    fn default() -> Self {
        Self {
            enabled: false,
            bpm: 120.0,
            quantum: 4.0,
            anchor: Instant::now(),
            anchor_beat: 0.0,
        }
    }
}

impl LinkClock {
    pub fn set_bpm(&mut self, next_bpm: f64) {
        let clamped = next_bpm.clamp(40.0, 260.0);
        let cur_beat = self.current_beat();
        self.anchor = Instant::now();
        self.anchor_beat = cur_beat;
        self.bpm = clamped;
    }

    pub fn current_beat(&self) -> f64 {
        let elapsed_sec = self.anchor.elapsed().as_secs_f64();
        self.anchor_beat + elapsed_sec * (self.bpm / 60.0)
    }

    pub fn snapshot(&self) -> LinkSnapshot {
        let beat = self.current_beat();
        let phase = beat.rem_euclid(1.0);
        let bar_phase = beat.rem_euclid(self.quantum) / self.quantum;
        LinkSnapshot {
            enabled: self.enabled,
            bpm: self.bpm,
            beat,
            phase,
            bar_phase,
            quantum: self.quantum,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::Duration;

    #[test]
    fn clock_advances_monotonically_at_120_bpm() {
        let mut clk = LinkClock::default();
        clk.enabled = true;
        clk.set_bpm(120.0); // 2 beats per second
        std::thread::sleep(Duration::from_millis(60));
        let snap = clk.snapshot();
        assert!(snap.beat > 0.08 && snap.beat < 0.5, "beat={}", snap.beat);
        assert!(snap.phase >= 0.0 && snap.phase < 1.0);
        assert!(snap.bar_phase >= 0.0 && snap.bar_phase < 1.0);
    }
}
