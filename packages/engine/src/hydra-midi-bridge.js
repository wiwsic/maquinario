// ═══════════════════════════════════════════════════════════════════════════
// src/hydra-midi-bridge.js
//
// Ponte rápida e confiável entre Web MIDI (window.__vjMidiBus / postMessage)
// e o estado global `window.midiState` do hydra-midi.js.
//
// Por que é necessária:
//   1. O `hydra-midi.js` só anexa listeners de `midimessage` dentro de
//      `access.addEventListener("statechange", ...)`, nunca nas portas que já
//      estão abertas. Quando o host (`initMidiInput`) abre o MIDI primeiro,
//      o `hydra-midi.js` perde todas as mensagens CC em modo top-level!
//   2. Os scripts Hydra originais chamam `_cc(40, 0)`, `_cc(30, 0)`, etc.,
//      fixando o canal 0 (Canal MIDI 1). Espelhar também em `${cc}/0/*`
//      garante que TODOS os layers/knobs funcionem em qualquer canal MIDI.
//   3. Usa `Map.prototype.set` direto, evitando o override do hydra-midi que
//      serializa JSON inteiro no `sessionStorage` a cada movimento de knob.
// ═══════════════════════════════════════════════════════════════════════════

const rawMapSet = Map.prototype.set
const rawMapDelete = Map.prototype.delete

export function createHydraMidiBridge() {
  const ccCache = new Map()   // cc -> { channel, value }
  const noteCache = new Map() // note -> { channel, velocity }
  const hwCCSet = new Set()

  function writeCCToMidiState(ms, cc, channel, rawVal) {
    if (!ms || !ms.ccValues) return
    const v = Math.max(0, Math.min(1, rawVal / 127))
    const m = ms.ccValues
    const keys = [
      `${cc}/${channel}/*`,
      `${cc}/0/*`,
      `${cc}/*/*`,
      `*/${channel}/*`,
      `*/*/*`,
    ]
    const seen = new Set()
    for (const k of keys) {
      if (seen.has(k)) continue
      seen.add(k)
      rawMapSet.call(m, k, v)
      const cb = ms.ccEvents && ms.ccEvents.get ? ms.ccEvents.get(k) : null
      if (typeof cb === "function") {
        try { cb({ index: cc, value: rawVal, channel }) } catch {}
      }
    }
  }

  function writeNoteToMidiState(ms, note, channel, velocity) {
    if (!ms || !ms.playingNotes) return
    const notes = ms.playingNotes
    const keys = [
      `${note}/${channel}/*`,
      `${note}/0/*`,
      `${note}/*/*`,
      `*/${channel}/*`,
      `*/*/*`,
    ]
    const seen = new Set()
    for (const k of keys) {
      if (seen.has(k)) continue
      seen.add(k)
      if (velocity > 0) {
        rawMapSet.call(notes, k, velocity)
        const cb = ms.noteOnEvents && ms.noteOnEvents.get ? ms.noteOnEvents.get(k) : null
        if (typeof cb === "function") {
          try { cb({ note, velocity, channel }) } catch {}
        }
      } else {
        rawMapDelete.call(notes, k)
      }
    }
  }

  function feedMessage(data, targetWindow = typeof window !== "undefined" ? window : null) {
    if (!data || data.length < 2) return null
    const status = data[0] & 0xff
    const type = status & 0xf0
    const channel = status & 0x0f
    const d1 = data[1] & 0x7f
    const d2 = data.length > 2 ? (data[2] & 0x7f) : 0
    const ms = targetWindow && targetWindow.midiState ? targetWindow.midiState : null

    if (type === 0xb0) {
      ccCache.set(d1, { channel, value: d2 })
      hwCCSet.add(d1)
      if (ms) writeCCToMidiState(ms, d1, channel, d2)
      return { type: "cc", cc: d1, value: d2, channel }
    }

    if (type === 0x90 || type === 0x80) {
      const vel = type === 0x90 ? d2 : 0
      if (vel > 0) noteCache.set(d1, { channel, velocity: vel })
      else noteCache.delete(d1)
      if (ms) writeNoteToMidiState(ms, d1, channel, vel)
      return { type: vel > 0 ? "noteon" : "noteoff", note: d1, velocity: vel, channel }
    }

    return null
  }

  function flushToMidiState(targetWindow = typeof window !== "undefined" ? window : null) {
    const ms = targetWindow && targetWindow.midiState ? targetWindow.midiState : null
    if (!ms) return
    for (const [cc, entry] of ccCache.entries()) {
      writeCCToMidiState(ms, cc, entry.channel, entry.value)
    }
    for (const [note, entry] of noteCache.entries()) {
      writeNoteToMidiState(ms, note, entry.channel, entry.velocity)
    }
  }

  return {
    feedMessage,
    flushToMidiState,
    hasHardwareCC: cc => hwCCSet.has(cc),
    getCachedCC: cc => (ccCache.has(cc) ? ccCache.get(cc).value : undefined),
  }
}
