// ═══════════════════════════════════════════════════════════════════════════
// src/signal-bus.js
//
// Barramento de Sinais + Matriz de Modulação (`window.vj`) compartilhado entre
// Hydra, Physarum e Post-FX.
//
// Permite definir variáveis nomeadas (ex.: vj.v("layer1"), vj.v("kick")),
// escolher a fonte (Audio FFT 0..4, RMS, Beat/Kick, Canal L/R da mesa, MIDI CC,
// LFO interno ou Manual), modelar como influencia (gain, smooth, threshold,
// curve, min/max, invert, × MIDI CC) e opcionalmente injetar direto em
// parâmetros Three.js / Post-FX.
// ═══════════════════════════════════════════════════════════════════════════

const LS_ROUTES_KEY = "vj_signal_routes_v1"

export const SIGNAL_SOURCES = [
  { id: "fft0",      label: "Áudio: FFT 0 (Sub/Bumbo)" },
  { id: "fft1",      label: "Áudio: FFT 1 (Baixo)" },
  { id: "fft2",      label: "Áudio: FFT 2 (Médios/Guit.)" },
  { id: "fft3",      label: "Áudio: FFT 3 (Teclado/Agudo)" },
  { id: "fft4",      label: "Áudio: FFT 4 (Voz/Brilho)" },
  { id: "rms",       label: "Áudio: Energia (RMS)" },
  { id: "beat",      label: "Áudio: Kick / Beat" },
  { id: "left",      label: "Áudio: Canal Estéreo L" },
  { id: "right",     label: "Áudio: Canal Estéreo R" },
  { id: "midi",        label: "MIDI: CC Direto" },
  { id: "bpm_pulse",   label: "BPM: Pulso (1/4)" },
  { id: "bpm_quarter", label: "BPM: Onda 1/4" },
  { id: "bpm_half",    label: "BPM: Onda 1/2" },
  { id: "bpm_bar",     label: "BPM: Compasso (4/4)" },
  { id: "lfo_sin",     label: "LFO: Seno (Hz)" },
  { id: "lfo_cos",     label: "LFO: Cosseno (Hz)" },
  { id: "lfo_tri",     label: "LFO: Triângulo (Hz)" },
  { id: "lfo_saw",     label: "LFO: Rampa / Saw (Hz)" },
  { id: "lfo_pulse",   label: "LFO: Pulso (Hz)" },
  { id: "ml_motion",    label: "Visão ML: Movimento" },
  { id: "ml_body",      label: "Visão ML: Presença Corpo" },
  { id: "ml_spread",    label: "Visão ML: Abertura Braços" },
  { id: "ml_pinch_l",   label: "Visão ML: Pinça Mão 1" },
  { id: "ml_pinch_r",   label: "Visão ML: Pinça Mão 2" },
  { id: "ml_hand_dist", label: "Visão ML: Dist. 2 Mãos" },
  { id: "ml_mouth",     label: "Visão ML: Boca / Grito" },
  { id: "ml_blink",     label: "Visão ML: Piscada" },
  { id: "manual",      label: "Manual (Fixo)" },
]

export const SIGNAL_CURVES = [
  { id: "linear", label: "Linear" },
  { id: "exp",    label: "Exp (x² — picos)" },
  { id: "sqrt",   label: "Raiz (√x — sensível)" },
  { id: "scurve", label: "S-Curve (suave)" },
  { id: "gate",   label: "Gate (0 ou 1)" },
]

export function makeDefaultRoute(name, overrides = {}) {
  return {
    name: String(name || "sig"),
    source: "fft0",
    sourceCC: 40,
    lfoHz: 0.5,
    manualValue: 0.5,
    gain: 1.0,
    smooth: 0.55,
    threshold: 0.0,
    curve: "linear",
    min: 0.0,
    max: 1.0,
    invert: false,
    midiMulCC: null, // optional CC# (0..127) to scale signal by controller knob
    target: "",      // optional Three.js / Post-FX target key (from midiApply)
    ...overrides,
  }
}

function getStarterRoutes() {
  return [
    makeDefaultRoute("layer1", { source: "fft0", gain: 1.2, smooth: 0.6, max: 1.0 }),
    makeDefaultRoute("layer2", { source: "fft1", gain: 1.2, smooth: 0.6, max: 1.0 }),
    makeDefaultRoute("layer3", { source: "fft2", gain: 1.2, smooth: 0.55, max: 1.0 }),
    makeDefaultRoute("layer4", { source: "fft3", gain: 1.2, smooth: 0.55, max: 1.0 }),
    makeDefaultRoute("layer5", { source: "fft4", gain: 1.2, smooth: 0.55, max: 1.0 }),
    makeDefaultRoute("kick",   { source: "beat", gain: 1.0, smooth: 0.25, curve: "exp", max: 1.0 }),
    makeDefaultRoute("energy", { source: "rms",  gain: 1.0, smooth: 0.7, max: 1.0 }),
    makeDefaultRoute("drift",  { source: "lfo_sin", lfoHz: 0.15, smooth: 0.1, min: -0.25, max: 0.25 }),
  ]
}

function safeLoadAllSavedScopes() {
  try {
    const raw = window.localStorage.getItem(LS_ROUTES_KEY)
    if (!raw) return {}
    const parsed = JSON.parse(raw)
    return parsed && typeof parsed === "object" ? parsed : {}
  } catch {
    return {}
  }
}

function safePersistAllSavedScopes(store) {
  try {
    window.localStorage.setItem(LS_ROUTES_KEY, JSON.stringify(store))
  } catch {}
}

export function createSignalBus({ audioHub, bpmClock, getVisionSignal, getMidiApply, getMidiGet, getMidiRange } = {}) {
  const midiCCValues = new Float32Array(128) // normalized 0..1
  let savedScopes = safeLoadAllSavedScopes()
  let currentScope = "global"
  let routes = []          // Array<RouteConfig>
  const routeMap = new Map() // name -> { config, raw, smoothed, norm, value }
  const paramMods = new Map() // targetKey -> { source, amount, smooth, gain, floor, curve, lfoHz, smoothed, norm, liveValue }
  const sceneParams = new Map() // name -> { name, key, label, min, max, step, defaultVal, value }
  // Adaptive per-source peak tracker so hot Hydra fft[0..4] (which runs 0..4.5+) never slams
  // individual param modulation meters OR Signal Matrix routes at 100% during loud sets.
  const sourcePeaks = {
    fft0: 1.8, fft1: 1.8, fft2: 1.8, fft3: 1.8, fft4: 1.8,
    rms: 0.85, left: 0.85, right: 0.85, beat: 1.0,
  }
  // Unity-floor peak envelope specifically for Signal Matrix routes:
  // transparent 1:1 when raw <= 1.0, and smoothly auto-scales headroom when hot mic/mixer drives fft > 1.0.
  const routePeaks = {
    fft0: 1.0, fft1: 1.0, fft2: 1.0, fft3: 1.0, fft4: 1.0,
    rms: 1.0, left: 1.0, right: 1.0,
  }
  let elapsedSec = 0
  let targetRestoreList = []

  const changeListeners = new Set()
  function emitChange() {
    for (const fn of changeListeners) {
      try { fn(api) } catch (e) { console.error("[signal-bus] listener error:", e) }
    }
  }

  function readMidiCC(cc) {
    const idx = Math.round(Number(cc))
    if (!Number.isFinite(idx) || idx < 0 || idx > 127) return 0
    // Prefer our own live CC buffer, fallback to hydra-midi's global midiState if present.
    const local = midiCCValues[idx]
    if (local > 0) return local
    const ms = typeof window !== "undefined" && window.midiState && window.midiState.ccValues
    if (ms) {
      const v = ms.get(`${idx}/*/*`)
      if (typeof v === "number") return v
    }
    return local
  }

  function setMidiCC(cc, normalized01) {
    const idx = Math.round(Number(cc))
    if (!Number.isFinite(idx) || idx < 0 || idx > 127) return
    midiCCValues[idx] = Math.max(0, Math.min(1, Number(normalized01) || 0))
  }

  function rebuildMap() {
    const prev = new Map(routeMap)
    routeMap.clear()
    for (const cfg of routes) {
      const old = prev.get(cfg.name)
      routeMap.set(cfg.name, {
        config: cfg,
        raw: old ? old.raw : 0,
        smoothed: old ? old.smoothed : 0,
        norm: old ? old.norm : 0,
        value: old ? old.value : cfg.min,
      })
    }
  }

  function getDefaultsForScope(scopeName) {
    const presets = (typeof window !== "undefined" && window.HYDRA_SIGNAL_PRESETS) || {}
    if (scopeName && Array.isArray(presets[scopeName])) {
      return presets[scopeName].map(r => makeDefaultRoute(r.name, r))
    }
    return getStarterRoutes()
  }

  function loadScope(scopeName) {
    currentScope = scopeName || "global"
    const saved = savedScopes[currentScope]
    if (Array.isArray(saved) && saved.length > 0) {
      routes = saved.map(r => makeDefaultRoute(r.name, r))
    } else {
      routes = getDefaultsForScope(currentScope)
    }
    rebuildMap()
    emitChange()
  }

  function saveCurrentScope() {
    savedScopes[currentScope] = routes.map(r => ({ ...r }))
    safePersistAllSavedScopes(savedScopes)
  }

  function resetCurrentScope() {
    delete savedScopes[currentScope]
    safePersistAllSavedScopes(savedScopes)
    routes = getDefaultsForScope(currentScope)
    rebuildMap()
    emitChange()
  }

  function addRoute(name, overrides = {}) {
    const cleanName = String(name || "").trim()
    if (!cleanName) return null
    if (routeMap.has(cleanName)) return routeMap.get(cleanName).config
    const cfg = makeDefaultRoute(cleanName, overrides)
    routes.push(cfg)
    rebuildMap()
    saveCurrentScope()
    emitChange()
    return cfg
  }

  function removeRoute(name) {
    const idx = routes.findIndex(r => r.name === name)
    if (idx < 0) return false
    routes.splice(idx, 1)
    rebuildMap()
    saveCurrentScope()
    emitChange()
    return true
  }

  function updateRoute(name, patch) {
    const entry = routeMap.get(name)
    if (!entry) return null
    const cfg = entry.config
    const nextName = patch.name !== undefined ? String(patch.name).trim() : cfg.name
    Object.assign(cfg, patch)
    if (nextName && nextName !== name && !routeMap.has(nextName)) {
      cfg.name = nextName
      rebuildMap()
    } else {
      cfg.name = name
    }
    saveCurrentScope()
    emitChange()
    return cfg
  }

  function sampleSource(cfg) {
    const ha = audioHub ? audioHub.hydraAudio : null
    const tel = audioHub ? audioHub.telemetry : null
    switch (cfg.source) {
      case "fft0": return ha ? (ha.fft[0] || 0) : 0
      case "fft1": return ha ? (ha.fft[1] || 0) : 0
      case "fft2": return ha ? (ha.fft[2] || 0) : 0
      case "fft3": return ha ? (ha.fft[3] || 0) : 0
      case "fft4": return ha ? (ha.fft[4] || 0) : 0
      case "rms":  return tel ? tel.rms : 0
      case "beat": return tel ? tel.beat : 0
      case "left": return tel ? tel.left : 0
      case "right": return tel ? tel.right : 0
      case "midi": return readMidiCC(cfg.sourceCC)
      case "bpm_pulse":   return bpmClock ? bpmClock.pulse : 0
      case "bpm_quarter": return bpmClock ? bpmClock.quarterWave : 0.5
      case "bpm_half":    return bpmClock ? bpmClock.halfWave : 0.5
      case "bpm_bar":     return bpmClock ? bpmClock.barWave : 0.5
      case "lfo_sin": {
        const hz = Math.max(0.01, Number(cfg.lfoHz) || 0.5)
        const ph = ((Number(cfg.lfoPhase) || 0) * Math.PI) / 180
        return 0.5 + 0.5 * Math.sin(elapsedSec * hz * Math.PI * 2 + ph)
      }
      case "lfo_cos": {
        const hz = Math.max(0.01, Number(cfg.lfoHz) || 0.5)
        const ph = ((Number(cfg.lfoPhase) || 0) * Math.PI) / 180
        return 0.5 + 0.5 * Math.cos(elapsedSec * hz * Math.PI * 2 + ph)
      }
      case "lfo_tri": {
        const hz = Math.max(0.01, Number(cfg.lfoHz) || 0.5)
        const phTurns = (((Number(cfg.lfoPhase) || 0) % 360) + 360) % 360 / 360
        const p = (elapsedSec * hz + phTurns) % 1
        return p < 0.5 ? p * 2 : 2 - p * 2
      }
      case "lfo_saw": {
        const hz = Math.max(0.01, Number(cfg.lfoHz) || 0.5)
        const phTurns = (((Number(cfg.lfoPhase) || 0) % 360) + 360) % 360 / 360
        return (elapsedSec * hz + phTurns) % 1
      }
      case "lfo_pulse": {
        const hz = Math.max(0.01, Number(cfg.lfoHz) || 0.5)
        const phTurns = (((Number(cfg.lfoPhase) || 0) % 360) + 360) % 360 / 360
        const p = (elapsedSec * hz + phTurns) % 1
        return p < 0.2 ? 1 : 0
      }
      case "ml_motion":
      case "ml_body":
      case "ml_spread":
      case "ml_pinch_l":
      case "ml_pinch_r":
      case "ml_hand_dist":
      case "ml_mouth":
      case "ml_blink":
        return typeof getVisionSignal === "function" ? (Number(getVisionSignal(cfg.source)) || 0) : 0
      case "manual":
        return Math.max(0, Math.min(1, Number(cfg.manualValue) || 0))
      default:
        return 0
    }
  }

  function tick(dtMs = 16.67) {
    const safeDtMs = Math.max(0.5, Math.min(100, Number(dtMs) || 16.67))
    const dtSec = safeDtMs * 0.001
    const fpsRatio = safeDtMs / 16.67
    elapsedSec += dtSec

    // Update adaptive peak envelopes FIRST so both Signal Matrix routes and paramMods stay dynamic
    // even when hot mic/soundboard feeds push Hydra fft[0..4] far above 1.0 (or at 144/165 FPS).
    const peakDecay = Math.exp(-dtSec / 3.5)
    const attackAlpha = 1 - Math.exp(-dtSec / 0.06)
    for (const srcKey of Object.keys(sourcePeaks)) {
      const minFloor = srcKey.startsWith("fft") ? 1.35 : srcKey === "beat" ? 1.0 : 0.75
      const rawSample = sampleSource({ source: srcKey })
      const rawV = Number.isFinite(rawSample) ? Math.max(0, rawSample) : 0
      if (rawV > sourcePeaks[srcKey]) {
        sourcePeaks[srcKey] = sourcePeaks[srcKey] + (rawV - sourcePeaks[srcKey]) * attackAlpha
      } else {
        sourcePeaks[srcKey] = Math.max(minFloor, sourcePeaks[srcKey] * peakDecay)
      }
      if (Object.prototype.hasOwnProperty.call(routePeaks, srcKey)) {
        if (rawV > routePeaks[srcKey]) {
          routePeaks[srcKey] = routePeaks[srcKey] + (rawV - routePeaks[srcKey]) * attackAlpha
        } else {
          routePeaks[srcKey] = Math.max(1.0, routePeaks[srcKey] * peakDecay)
        }
      }
    }

    for (const entry of routeMap.values()) {
      const cfg = entry.config
      const rawSample = sampleSource(cfg)
      const raw = Number.isFinite(rawSample) ? rawSample : 0
      entry.raw = raw

      const isRouteAudio = Object.prototype.hasOwnProperty.call(routePeaks, cfg.source)
      const gain = Number(cfg.gain) || 0
      // Transparent 1:1 when raw <= 1.0; when hot audio drives routePeaks > 1.0, auto-scale headroom
      // + gentle soft-knee above 0.85 so Signal Matrix bars breathe instead of pinning at 1.00!
      let scaledRaw = raw
      if (isRouteAudio && routePeaks[cfg.source] > 1.001) {
        const refPeak = routePeaks[cfg.source] * 1.15
        scaledRaw = raw / refPeak
      }
      let x = scaledRaw * gain
      if (isRouteAudio && cfg.curve !== "gate" && x > 0.85) {
        x = 0.85 + 0.15 * Math.tanh((x - 0.85) / 0.45)
      }

      const thresh = Math.max(0, Math.min(0.99, Number(cfg.threshold) || 0))
      if (cfg.curve === "gate") {
        x = x >= (thresh > 0 ? thresh : 0.35) ? 1 : 0
      } else if (thresh > 0) {
        x = x <= thresh ? 0 : (x - thresh) / Math.max(0.001, 1 - thresh)
      }

      // Clamp BEFORE smoothing so entry.smoothed can NEVER wind up > 1.0 and get stuck at 1.00
      x = Math.max(0, Math.min(1, x))
      const sm = Math.max(0, Math.min(0.98, Number(cfg.smooth) || 0))
      const smEff = sm > 0 ? Math.pow(sm, fpsRatio) : 0
      const prevSm = Number.isFinite(entry.smoothed) ? Math.max(0, Math.min(1, entry.smoothed)) : 0
      entry.smoothed = x * (1 - smEff) + prevSm * smEff

      let u = Math.max(0, Math.min(1, entry.smoothed))
      if (cfg.curve === "exp") u = u * u
      else if (cfg.curve === "sqrt") u = Math.sqrt(u)
      if (cfg.invert) u = 1 - u

      if (cfg.midiMulCC !== null && cfg.midiMulCC !== undefined && cfg.midiMulCC !== "") {
        u *= readMidiCC(cfg.midiMulCC)
      }

      entry.norm = u
      const minV = Number(cfg.min)
      const maxV = Number(cfg.max)
      const lo = Number.isFinite(minV) ? minV : 0
      const hi = Number.isFinite(maxV) ? maxV : 1
      entry.value = lo + u * (hi - lo)
    }

    // Tick unified per-parameter audio/external modulations (Post-FX, Master FX, Layers, Scene Params)
    for (const mod of paramMods.values()) {
      const rawSample = sampleSource(mod)
      const raw = Number.isFinite(rawSample) ? rawSample : 0
      const isAudioSrc = Object.prototype.hasOwnProperty.call(sourcePeaks, mod.source)
      const isPureOsc = mod.source.startsWith("lfo_") || mod.source.startsWith("bpm_")
      const gain = Number.isFinite(Number(mod.gain)) ? Math.max(0.05, Math.min(4.0, Number(mod.gain))) : 1.0
      const floor = isPureOsc ? 0 : (Number.isFinite(Number(mod.floor)) ? Math.max(0, Math.min(0.85, Number(mod.floor))) : (isAudioSrc ? 0.08 : 0))

      let normalized = raw
      if (isAudioSrc) {
        if (mod.source === "beat") {
          normalized = Math.max(0, Math.min(1, raw * gain))
        } else {
          // Adaptive peak normalization + musical tanh soft-knee: ALWAYS strictly bounded [0, 1]
          // so loud mic/soundboard feeds breathe dynamically instead of pinning at 100%!
          const refPeak = Math.max(0.5, sourcePeaks[mod.source] || 1.5)
          const scaled = Math.max(0, (raw / refPeak) * gain)
          normalized = Math.tanh(scaled * 1.15)
        }
      } else if (isPureOsc) {
        // Pure oscillators (SIN/COS/TRI/SAW/SQ/BPM) stay exact [0..1] regardless of audio gain/floor
        normalized = Math.max(0, Math.min(1, raw))
      } else {
        normalized = Math.max(0, Math.min(1, raw * gain))
      }
      mod.rawNorm = Math.max(0, Math.min(1, normalized))

      // Noise floor / threshold gate per parameter (audio & ML)
      if (floor > 0.001) {
        normalized = normalized <= floor ? 0 : (normalized - floor) / Math.max(0.05, 1 - floor)
      }
      normalized = Math.max(0, Math.min(1, normalized))

      // Smooth the ALREADY-BOUNDED [0, 1] signal with FPS-independent decay so it drops immediately when sound stops
      const sm = Math.max(0, Math.min(0.98, Number(mod.smooth) || 0))
      const smEff = sm > 0 ? Math.pow(sm, fpsRatio) : 0
      const prevModSm = Number.isFinite(mod.smoothed) ? Math.max(0, Math.min(1, mod.smoothed)) : 0
      mod.smoothed = normalized * (1 - smEff) + prevModSm * smEff
      let u = Math.max(0, Math.min(1, mod.smoothed))
      if (mod.curve === "exp") u = u * u
      else if (mod.curve === "sqrt") u = Math.sqrt(u)
      else if (mod.curve === "scurve") u = u * u * (3 - 2 * u)
      else if (mod.curve === "gate") u = u >= 0.35 ? 1 : 0
      mod.norm = u
    }
  }

  function computeModulatedValue(key, baseVal, lo, hi) {
    const mod = paramMods.get(key)
    if (!mod || !mod.source || mod.source === "off") return baseVal
    let next
    if (mod.mode === "range" && Number.isFinite(mod.rangeMin) && Number.isFinite(mod.rangeMax)) {
      const rLo = Math.max(lo, Math.min(hi, Number(mod.rangeMin)))
      const rHi = Math.max(lo, Math.min(hi, Number(mod.rangeMax)))
      next = rLo + mod.norm * (rHi - rLo)
    } else {
      const span = hi - lo
      const drive = mod.bipolar ? (mod.norm * 2 - 1) : mod.norm
      next = baseVal + drive * (Number(mod.amount) || 0) * span
    }
    next = Math.max(lo, Math.min(hi, next))
    mod.liveValue = next
    return next
  }

  function serializeMod(m) {
    return {
      source: m.source,
      mode: m.mode || "relative",
      bipolar: Boolean(m.bipolar),
      amount: m.amount,
      rangeMin: Number.isFinite(m.rangeMin) ? m.rangeMin : null,
      rangeMax: Number.isFinite(m.rangeMax) ? m.rangeMax : null,
      smooth: m.smooth,
      gain: m.gain ?? 1.0,
      floor: m.floor ?? 0,
      curve: m.curve,
      lfoHz: m.lfoHz,
      lfoPhase: m.lfoPhase ?? 0,
      rawNorm: m.rawNorm ?? m.norm ?? 0,
      norm: m.norm,
      liveValue: m.liveValue,
    }
  }

  function setParamMod(key, patch) {
    const k = String(key || "").trim()
    if (!k) return null
    if (!patch || !patch.source || patch.source === "off" || patch.source === "none") {
      paramMods.delete(k)
      emitChange()
      return null
    }
    const nextSrc = String(patch.source)
    const isAudio = Object.prototype.hasOwnProperty.call(sourcePeaks, nextSrc)
    const isPureOsc = nextSrc.startsWith("lfo_") || nextSrc.startsWith("bpm_")
    const prev = paramMods.get(k) || {
      source: nextSrc,
      mode: "relative",
      bipolar: false,
      amount: 0.25,
      rangeMin: null,
      rangeMax: null,
      smooth: isPureOsc ? 0 : 0.45,
      gain: isAudio ? 0.85 : 1.0,
      floor: isAudio ? 0.08 : 0,
      curve: "linear",
      lfoHz: 0.35,
      lfoPhase: 0,
      smoothed: 0,
      rawNorm: 0,
      norm: 0,
      liveValue: null,
    }
    const rawMin = patch.rangeMin !== undefined ? patch.rangeMin : prev.rangeMin
    const rawMax = patch.rangeMax !== undefined ? patch.rangeMax : prev.rangeMax
    const next = {
      ...prev,
      ...patch,
      source: String(patch.source || prev.source),
      mode: (patch.mode || prev.mode) === "range" ? "range" : "relative",
      bipolar: patch.bipolar !== undefined ? Boolean(patch.bipolar) : Boolean(prev.bipolar),
      amount: Math.max(-1, Math.min(1, Number(patch.amount !== undefined ? patch.amount : prev.amount) || 0)),
      rangeMin: rawMin !== null && rawMin !== "" && Number.isFinite(Number(rawMin)) ? Number(rawMin) : null,
      rangeMax: rawMax !== null && rawMax !== "" && Number.isFinite(Number(rawMax)) ? Number(rawMax) : null,
      smooth: Math.max(0, Math.min(0.98, Number(patch.smooth !== undefined ? patch.smooth : prev.smooth) || 0)),
      gain: Math.max(0.05, Math.min(4.0, Number(patch.gain !== undefined ? patch.gain : prev.gain) || 1.0)),
      floor: Math.max(0, Math.min(0.85, Number(patch.floor !== undefined ? patch.floor : prev.floor) || 0)),
      curve: ["linear", "exp", "sqrt", "scurve", "gate"].includes(patch.curve || prev.curve) ? (patch.curve || prev.curve) : "linear",
      lfoHz: Math.max(0.01, Math.min(8, Number(patch.lfoHz !== undefined ? patch.lfoHz : prev.lfoHz) || 0.35)),
      lfoPhase: ((Number(patch.lfoPhase !== undefined ? patch.lfoPhase : prev.lfoPhase) || 0) % 360 + 360) % 360,
    }
    // Reset smoothed memory if switching source so old signal doesn't stick
    if (prev.source !== next.source) {
      next.smoothed = 0
      next.rawNorm = 0
      next.norm = 0
    }
    paramMods.set(k, next)
    emitChange()
    return serializeMod(next)
  }

  function getParamMod(key) {
    const m = paramMods.get(String(key || ""))
    if (!m) return null
    return serializeMod(m)
  }

  function getAllParamMods() {
    const out = {}
    for (const [k, m] of paramMods.entries()) {
      out[k] = serializeMod(m)
    }
    return out
  }

  function clearParamMods(prefix = "") {
    if (!prefix) {
      paramMods.clear()
    } else {
      for (const k of Array.from(paramMods.keys())) {
        if (k.startsWith(prefix)) paramMods.delete(k)
      }
    }
    emitChange()
  }

  function clearParamModsExcept(exceptFilter = "") {
    if (!exceptFilter) {
      paramMods.clear()
    } else if (typeof exceptFilter === "function") {
      for (const k of Array.from(paramMods.keys())) {
        if (!exceptFilter(k)) paramMods.delete(k)
      }
    } else {
      for (const k of Array.from(paramMods.keys())) {
        if (!k.startsWith(exceptFilter)) paramMods.delete(k)
      }
    }
    emitChange()
  }

  // ── Declarative Script Parameters (`vj.param(name, opts)`) for future Hydra/p5 scripts ──
  function declareSceneParam(name, opts = {}) {
    const clean = String(name || "").trim().replace(/[^a-zA-Z0-9_-]/g, "")
    if (!clean) return () => 0
    const key = `scene:${clean}`
    const lo = Number.isFinite(Number(opts.min)) ? Number(opts.min) : 0
    const hi = Number.isFinite(Number(opts.max)) ? Number(opts.max) : 1
    const defVal = Number.isFinite(Number(opts.value))
      ? Math.max(lo, Math.min(hi, Number(opts.value)))
      : (lo + hi) * 0.5
    const span = Math.abs(hi - lo)
    const step = Number.isFinite(Number(opts.step)) && Number(opts.step) > 0
      ? Number(opts.step)
      : span >= 30 ? 1 : span >= 10 ? 0.1 : span >= 1 ? 0.01 : 0.001
    const existing = sceneParams.get(clean)
    if (existing) {
      existing.label = String(opts.label || existing.label || clean)
      existing.min = lo
      existing.max = hi
      existing.step = step
      existing.defaultVal = defVal
      existing.value = Math.max(lo, Math.min(hi, existing.value))
    } else {
      sceneParams.set(clean, {
        name: clean,
        key,
        label: String(opts.label || clean),
        min: lo,
        max: hi,
        step,
        defaultVal: defVal,
        value: defVal,
      })
      if (opts.audio && typeof opts.audio === "string" && !paramMods.has(key)) {
        setParamMod(key, { source: opts.audio, amount: Number(opts.audioAmount) || 0.5 })
      }
      emitChange()
    }
    return () => getSceneParamLiveValue(clean, defVal)
  }

  function getSceneParamLiveValue(name, fallback = 0) {
    const p = sceneParams.get(String(name || ""))
    if (!p) return fallback
    return computeModulatedValue(p.key, p.value, p.min, p.max)
  }

  function setSceneParamValue(nameOrKey, val) {
    const clean = String(nameOrKey || "").replace(/^scene:/, "")
    const p = sceneParams.get(clean)
    if (!p) return false
    const v = Number(val)
    if (!Number.isFinite(v)) return false
    p.value = Math.max(p.min, Math.min(p.max, v))
    return true
  }

  function resetSceneParams() {
    for (const p of sceneParams.values()) p.value = p.defaultVal
    emitChange()
  }

  function clearSceneParams() {
    if (sceneParams.size === 0) return
    sceneParams.clear()
    emitChange()
  }

  function getSceneParamsList() {
    const out = []
    for (const p of sceneParams.values()) {
      const mod = getParamMod(p.key)
      out.push({
        key: p.key,
        name: p.name,
        label: p.label,
        min: p.min,
        max: p.max,
        step: p.step,
        value: p.value,
        liveValue: computeModulatedValue(p.key, p.value, p.min, p.max),
        defaultVal: p.defaultVal,
        mod,
      })
    }
    return out
  }

  // Apply routes that have an explicit Three.js / Post-FX `target` AND active `paramMods` before rendering.
  function applyTargetsPre() {
    targetRestoreList.length = 0
    if (!getMidiApply || !getMidiGet) return
    for (const entry of routeMap.values()) {
      const key = entry.config.target
      if (!key) continue
      const apply = getMidiApply(key)
      const get = getMidiGet(key)
      if (!apply || !get) continue
      const base = get()
      targetRestoreList.push({ apply, base })
      apply(entry.value)
    }
    for (const [key, mod] of paramMods.entries()) {
      if (!mod.source || mod.source === "off" || key.startsWith("scene:")) continue
      const apply = getMidiApply(key)
      const get = getMidiGet(key)
      if (!apply || !get) continue
      const [lo, hi] = (getMidiRange && getMidiRange(key)) || [0, 1]
      const base = get()
      targetRestoreList.push({ apply, base })
      apply(computeModulatedValue(key, base, lo, hi))
    }
  }

  function applyTargetsPost() {
    for (let i = targetRestoreList.length - 1; i >= 0; i--) {
      const item = targetRestoreList[i]
      item.apply(item.base)
    }
    targetRestoreList.length = 0
  }

  function hasActiveTargets() {
    if (paramMods.size > 0) return true
    for (const r of routes) {
      if (r.target) return true
    }
    return false
  }

  // Main getter for Hydra scripts: `vj.v("layer1")`.
  // Auto-registers unknown variable names so writing `vj.v("pulso")` in any
  // script immediately exposes it as an editable row in the Routing Matrix UI!
  function getValue(name, fallback = 0) {
    let entry = routeMap.get(name)
    if (!entry && typeof name === "string" && name.trim()) {
      addRoute(name.trim())
      entry = routeMap.get(name.trim())
    }
    return entry ? entry.value : fallback
  }

  function getRaw(name, fallback = 0) {
    const entry = routeMap.get(name)
    return entry ? entry.raw : fallback
  }

  function getNorm(name, fallback = 0) {
    const entry = routeMap.get(name)
    return entry ? entry.norm : fallback
  }

  function exportJSON() {
    return {
      version: 1,
      scope: currentScope,
      scopes: savedScopes,
      activeRoutes: routes.map(r => ({ ...r })),
    }
  }

  function importJSON(data) {
    if (!data || typeof data !== "object") throw new Error("JSON inválido")
    if (data.scopes && typeof data.scopes === "object") {
      savedScopes = { ...savedScopes, ...data.scopes }
    }
    if (Array.isArray(data.activeRoutes)) {
      const targetScope = data.scope || currentScope
      savedScopes[targetScope] = data.activeRoutes.map(r => makeDefaultRoute(r.name, r))
    }
    safePersistAllSavedScopes(savedScopes)
    loadScope(currentScope)
  }

  // Initialize default scope immediately
  loadScope("global")

  const api = {
    // Clean public API for Hydra & p5 scripts (`window.vj`)
    v: getValue,
    get: getValue,
    fn: (name, fallback = 0) => () => getValue(name, fallback),
    param: declareSceneParam,
    paramVal: getSceneParamLiveValue,
    raw: getRaw,
    norm: getNorm,
    get audio() {
      return audioHub
        ? {
            fft: audioHub.hydraAudio.fft,
            rms: audioHub.telemetry.rms,
            beat: audioHub.telemetry.beat,
            left: audioHub.telemetry.left,
            right: audioHub.telemetry.right,
            peak: audioHub.telemetry.peak,
            clipping: audioHub.telemetry.clipping,
          }
        : null
    },
    list: () => routes.map(r => r.name),

    // Management & engine hooks
    get scope() { return currentScope },
    get routes() { return routes },
    getEntries: () => Array.from(routeMap.values()),
    setScope: loadScope,
    addRoute,
    removeRoute,
    updateRoute,
    resetScope: resetCurrentScope,
    setMidiCC,
    tick,
    applyTargetsPre,
    applyTargetsPost,
    hasActiveTargets,
    setParamMod,
    getParamMod,
    getAllParamMods,
    getModulatedValue: computeModulatedValue,
    clearParamMods,
    clearParamModsExcept,
    setSceneParamValue,
    resetSceneParams,
    clearSceneParams,
    getSceneParamsList,
    exportJSON,
    importJSON,
    onChange(fn) {
      changeListeners.add(fn)
      return () => changeListeners.delete(fn)
    },
  }

  return api
}
