// ═══════════════════════════════════════════════════════════════════════════
// src/midi-profile.js
//
// Gerenciador global de mapeamento MIDI + MIDI Learn para o Apofenia.
// Centraliza todos os CCs de palco (navegação, Post-FX, cor, blackout,
// overlays de imagem/vídeo/escala e renderScale) com persistência em
// localStorage e API global `window.APOFENIA_MIDI`.
// ═══════════════════════════════════════════════════════════════════════════

const LS_MIDI_PROFILE_KEY = "apofenia_midi_profile_v1"

export const MIDI_ACTION_DEFS = [
  { id: "prevTrack",         label: "Faixa anterior",        defaultCC: 61,   group: "Navegação" },
  { id: "nextTrack",         label: "Próxima faixa",         defaultCC: 62,   group: "Navegação" },
  { id: "randomTrack",       label: "Cena aleatória",        defaultCC: null, group: "Navegação" },
  { id: "randomTrackAndCue", label: "Cena + Cue aleatório",  defaultCC: null, group: "Navegação" },
  { id: "fxPrev",         label: "Post-FX anterior",      defaultCC: 55,   group: "Post-FX & Cor" },
  { id: "fxNext",         label: "Próximo Post-FX",       defaultCC: 56,   group: "Post-FX & Cor" },
  { id: "colorPrev",      label: "Filtro cor anterior",   defaultCC: 57,   group: "Post-FX & Cor" },
  { id: "colorNext",      label: "Próximo filtro cor",    defaultCC: 58,   group: "Post-FX & Cor" },
  { id: "hudToggle",      label: "Mostrar/ocultar HUD",   defaultCC: 60,   group: "Palco" },
  { id: "blackout",       label: "Master Blackout",       defaultCC: null, group: "Palco" },
  { id: "killOverlays",   label: "Kill All Overlays",     defaultCC: null, group: "Palco" },
  { id: "tapTempo",       label: "Tap Tempo (BPM)",       defaultCC: null, group: "Palco" },
  { id: "fxFlash",        label: "Punch: White Flash",    defaultCC: null, group: "Punch FX" },
  { id: "fxInvert",       label: "Punch: Invert",         defaultCC: null, group: "Punch FX" },
  { id: "fxStrobe",       label: "Punch: Strobe",         defaultCC: null, group: "Punch FX" },
  { id: "fxFreeze",       label: "Punch: Freeze Frame",   defaultCC: null, group: "Punch FX" },
  { id: "scaleHydraDown", label: "Render Scale (−)",      defaultCC: null, group: "Palco" },
  { id: "scaleHydraUp",   label: "Render Scale (+)",      defaultCC: null, group: "Palco" },
  { id: "cue1",           label: "Cue Pad 1",             defaultCC: null, group: "Cues" },
  { id: "cue2",           label: "Cue Pad 2",             defaultCC: null, group: "Cues" },
  { id: "cue3",           label: "Cue Pad 3",             defaultCC: null, group: "Cues" },
  { id: "cue4",           label: "Cue Pad 4",             defaultCC: null, group: "Cues" },
  { id: "cue5",           label: "Cue Pad 5",             defaultCC: null, group: "Cues" },
  { id: "cue6",           label: "Cue Pad 6",             defaultCC: null, group: "Cues" },
  { id: "cue7",           label: "Cue Pad 7",             defaultCC: null, group: "Cues" },
  { id: "cue8",           label: "Cue Pad 8",             defaultCC: null, group: "Cues" },
  { id: "imgNext",        label: "Imagem próxima",        defaultCC: 52,   group: "Overlay Imagem" },
  { id: "imgPrev",        label: "Imagem anterior",       defaultCC: 53,   group: "Overlay Imagem" },
  { id: "imgBlend",       label: "Imagem blend mode",     defaultCC: 54,   group: "Overlay Imagem" },
  { id: "vidNext",        label: "Vídeo próximo",         defaultCC: 20,   group: "Overlay Vídeo" },
  { id: "vidPrev",        label: "Vídeo anterior",        defaultCC: 28,   group: "Overlay Vídeo" },
  { id: "vidBlendNext",   label: "Vídeo blend (+)",       defaultCC: 29,   group: "Overlay Vídeo" },
  { id: "vidBlendPrev",   label: "Vídeo blend (−)",       defaultCC: 21,   group: "Overlay Vídeo" },
  { id: "vidNormal",      label: "Vídeo modo normal",     defaultCC: 27,   group: "Overlay Vídeo" },
  { id: "scaleUp",        label: "Escala overlay (+)",    defaultCC: 22,   group: "Overlay Escala" },
  { id: "scaleDown",      label: "Escala overlay (−)",    defaultCC: 23,   group: "Overlay Escala" },
]

function makeDefaultMap() {
  const map = {}
  for (const d of MIDI_ACTION_DEFS) map[d.id] = d.defaultCC
  return map
}

function loadSavedMap() {
  try {
    const raw = window.localStorage.getItem(LS_MIDI_PROFILE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw)
    return parsed && typeof parsed === "object" ? parsed : null
  } catch {
    return null
  }
}

function saveMap(map) {
  try {
    window.localStorage.setItem(LS_MIDI_PROFILE_KEY, JSON.stringify(map))
  } catch {}
}

export function createMidiProfile() {
  let bindings = { ...makeDefaultMap(), ...(loadSavedMap() || {}) }
  let learningAction = null
  const listeners = new Set()

  function emit() {
    for (const fn of listeners) {
      try { fn(api) } catch (e) { console.error("[apofenia-midi]", e) }
    }
  }

  function applyOverrides(overrides) {
    if (!overrides || typeof overrides !== "object") return
    // Only fill uncustomized or explicitly provided overrides from setlist/show config
    for (const [k, v] of Object.entries(overrides)) {
      if (!(k in bindings)) continue
      if (typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= 127) {
        bindings[k] = Math.round(v)
      }
    }
    emit()
  }

  function setCC(actionId, cc) {
    if (!(actionId in bindings)) return
    const val =
      cc === null || cc === undefined || cc === ""
        ? null
        : Math.max(0, Math.min(127, Math.round(Number(cc))))
    // Avoid accidental duplicate global bindings on the exact same CC
    if (val !== null) {
      for (const k of Object.keys(bindings)) {
        if (k !== actionId && bindings[k] === val) bindings[k] = null
      }
    }
    bindings[actionId] = val
    saveMap(bindings)
    emit()
  }

  function startLearn(actionId) {
    if (!(actionId in bindings)) return
    learningAction = actionId
    emit()
  }

  function cancelLearn() {
    if (!learningAction) return
    learningAction = null
    emit()
  }

  // Called by MIDI input before dispatching normal actions.
  // Returns true if this CC was consumed by global MIDI Learn.
  function interceptCC(cc, value) {
    if (!learningAction) return false
    if (value === 0) return true // ignore release edge while learning
    const target = learningAction
    learningAction = null
    setCC(target, cc)
    return true
  }

  function getCC(actionId) {
    const v = bindings[actionId]
    return typeof v === "number" ? v : null
  }

  function matchAction(cc) {
    for (const [id, mapped] of Object.entries(bindings)) {
      if (typeof mapped === "number" && mapped === cc) return id
    }
    return null
  }

  function resetDefaults() {
    bindings = makeDefaultMap()
    learningAction = null
    try { window.localStorage.removeItem(LS_MIDI_PROFILE_KEY) } catch {}
    emit()
  }

  const api = {
    defs: MIDI_ACTION_DEFS,
    get bindings() { return { ...bindings } },
    get learningAction() { return learningAction },
    getCC,
    setCC,
    clearAction: id => setCC(id, null),
    matchAction,
    startLearn,
    cancelLearn,
    interceptCC,
    applyOverrides,
    resetDefaults,
    onChange(fn) {
      listeners.add(fn)
      return () => listeners.delete(fn)
    },
  }

  if (typeof window !== "undefined") {
    window.APOFENIA_MIDI = api
  }

  return api
}
