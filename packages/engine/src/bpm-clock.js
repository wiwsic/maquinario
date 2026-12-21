// ═══════════════════════════════════════════════════════════════════════════
// src/bpm-clock.js
//
// Relógio musical com Tap Tempo (tecla T, botão no Controller ou MIDI Learn)
// para sincronizar LFOs e pulsos da Matriz de Sinais ao andamento da banda.
// ═══════════════════════════════════════════════════════════════════════════

const LS_BPM_KEY = "apofenia_bpm_v1"

export function createBpmClock() {
  let bpm = 120
  try {
    const saved = parseFloat(window.localStorage.getItem(LS_BPM_KEY))
    if (Number.isFinite(saved) && saved >= 40 && saved <= 220) bpm = saved
  } catch {}

  let beatPhase = 0 // 0..1 dentro da semínima (1/4)
  let halfPhase = 0 // 0..1 a cada 2 tempos (1/2)
  let barPhase = 0  // 0..1 a cada 4 tempos (1 compasso)
  let beatIndex = 0 // 0, 1, 2, 3
  const taps = []

  const listeners = new Set()
  function emit() {
    for (const fn of listeners) {
      try { fn(api) } catch (e) { console.error("[bpm-clock]", e) }
    }
  }

  function persist() {
    try { window.localStorage.setItem(LS_BPM_KEY, String(bpm)) } catch {}
  }

  function setBpm(v) {
    const n = Number(v)
    if (!Number.isFinite(n)) return
    bpm = Math.round(Math.max(40, Math.min(220, n)) * 10) / 10
    persist()
    emit()
  }

  function resync() {
    beatPhase = 0
    halfPhase = 0
    barPhase = 0
    beatIndex = 0
    emit()
  }

  function tap(nowMs = performance.now()) {
    if (taps.length > 0 && nowMs - taps[taps.length - 1] > 2200) {
      taps.length = 0
    }
    taps.push(nowMs)
    if (taps.length > 6) taps.shift()

    // Reset phase cleanly to beat downbeat on every tap so visual locks in immediately
    beatPhase = 0
    if (taps.length === 1) {
      halfPhase = 0
      barPhase = 0
      beatIndex = 0
    }

    if (taps.length >= 2) {
      let sum = 0
      for (let i = 1; i < taps.length; i++) sum += taps[i] - taps[i - 1]
      const avgMs = sum / (taps.length - 1)
      if (avgMs > 250 && avgMs < 1600) {
        bpm = Math.round((60000 / avgMs) * 10) / 10
        bpm = Math.max(40, Math.min(220, bpm))
        persist()
      }
    }
    emit()
    return bpm
  }

  function tick(dtMs = 16.67) {
    const dtSec = Math.max(0, Math.min(100, dtMs)) * 0.001
    const beatsPerSec = bpm / 60
    const dBeat = dtSec * beatsPerSec
    beatPhase = (beatPhase + dBeat) % 1
    halfPhase = (halfPhase + dBeat * 0.5) % 1
    barPhase = (barPhase + dBeat * 0.25) % 1
    beatIndex = Math.floor(barPhase * 4) % 4
  }

  const api = {
    get bpm() { return bpm },
    get beatPhase() { return beatPhase },
    get halfPhase() { return halfPhase },
    get barPhase() { return barPhase },
    get beatIndex() { return beatIndex },
    get pulse() { return Math.pow(Math.max(0, 1 - beatPhase), 3) },
    get quarterWave() { return 0.5 + 0.5 * Math.sin(beatPhase * Math.PI * 2) },
    get halfWave() { return 0.5 + 0.5 * Math.sin(halfPhase * Math.PI * 2) },
    get barWave() { return 0.5 + 0.5 * Math.sin(barPhase * Math.PI * 2) },
    tap,
    setBpm,
    nudge: delta => setBpm(bpm + (Number(delta) || 0)),
    resync,
    tick,
    onChange(fn) {
      listeners.add(fn)
      return () => listeners.delete(fn)
    },
  }

  return api
}
