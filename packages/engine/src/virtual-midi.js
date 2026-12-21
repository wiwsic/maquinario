// ═══════════════════════════════════════════════════════════════════════════
// src/virtual-midi.js
//
// Controlador MIDI Virtual State-of-the-Art do Apofenia:
//   - Auto-Map Inteligente por faixa:
//       • Hydra: analisa `_cc(N)` no código ativo e infere rótulos/grupos/wake
//       • p5.js: analisa `cc(N)` no sketch ativo e agrupa controles
//       • Physarum: lê o `midiMap` do preset + alvos livres de família/Post-FX
//       • Câmera / Post-FX: auto-expõe uniforms do Post-FX ativo
//   - Knobs rotativos SVG táteis (drag vertical, Shift=fino, scroll, dblclick reset)
//     com alternância p/ Faders verticais
//   - Auto-LFO por knob (OFF / SIN / TRI / DRIFT) sincronizado com BPM ou livre
//   - 2D XY Morph Pad com trilha visual e modo HOLD / SPRING (joystick)
//   - 4 Snapshots de Cena (A/B/C/D) + Crossfader de Morph contínuo (A ⟷ B)
//   - Pads de performance (Stage / Overlays / FX) compatíveis com MIDI Learn
//   - Mapeamento ao vivo de qualquer CC → parâmetro Physarum / Post-FX
// ═══════════════════════════════════════════════════════════════════════════

const FFT_BAND_NAMES = ["Sub", "Bass", "Mid", "High", "Air"]

// ─── 1. Analisadores de código para Auto-Map (Hydra & p5.js) ────────────────

function inferHydraCCMeta(cc, lineContext, occurrenceIdx) {
  const ctx = String(lineContext || "")
  // Explicit FFT gain multiplier pattern: a.fft[k] * _cc(40)
  const fftMatch = /a\.fft\[(\d+)\][^;\n]*_cc\(\s*(\d+)/.exec(ctx) || /_cc\(\s*(\d+)[^;\n]*a\.fft\[(\d+)\]/.exec(ctx)
  if (fftMatch) {
    const bin = parseInt(ctx.includes("a.fft[") ? /a\.fft\[(\d+)\]/.exec(ctx)[1] : "0", 10)
    const band = FFT_BAND_NAMES[bin] || `B${bin}`
    return {
      label: `FFT ${bin} · ${band}`,
      group: "FFT / REATIVIDADE",
      defaultVal: 0,
      wakeVal: 78,
      role: "fft",
    }
  }
  if (/\.scrollX\s*\(/.test(ctx)) {
    const neg = /\*\s*-1/.test(ctx)
    return {
      label: neg ? "Scroll X (−)" : "Scroll X (+)",
      group: "TRANSFORM",
      defaultVal: 0,
      wakeVal: 0,
      role: "transform",
    }
  }
  if (/\.scrollY\s*\(/.test(ctx)) {
    const neg = /\*\s*-1/.test(ctx)
    return {
      label: neg ? "Scroll Y (−)" : "Scroll Y (+)",
      group: "TRANSFORM",
      defaultVal: 0,
      wakeVal: 0,
      role: "transform",
    }
  }
  if (/\.scale\s*\(/.test(ctx) && !/a\.fft/.test(ctx)) {
    return {
      label: "Master Zoom",
      group: "TRANSFORM",
      defaultVal: 0,
      wakeVal: 14,
      role: "transform",
    }
  }
  if (/\.rotate\s*\(/.test(ctx)) {
    return {
      label: "Master Rotate",
      group: "TRANSFORM",
      defaultVal: 0,
      wakeVal: 10,
      role: "transform",
    }
  }
  if (/\b(?:osc|noise|voronoi)\s*\(/.test(ctx)) {
    const layerIdx = cc >= 30 && cc <= 34 ? cc - 29 : occurrenceIdx + 1
    return {
      label: `Osc ${layerIdx} · Cor/Mod`,
      group: "SYNTH / COR",
      defaultVal: 0,
      wakeVal: 58,
      role: "synth",
    }
  }
  // Known Película convention fallback
  if (cc >= 30 && cc <= 34) {
    return { label: `Layer ${cc - 29} · Cor`, group: "SYNTH / COR", defaultVal: 0, wakeVal: 58, role: "synth" }
  }
  if (cc >= 40 && cc <= 44) {
    const b = cc - 40
    return { label: `FFT ${b} · ${FFT_BAND_NAMES[b] || "Gain"}`, group: "FFT / REATIVIDADE", defaultVal: 0, wakeVal: 78, role: "fft" }
  }
  if (cc === 35) return { label: "Scroll X (−)", group: "TRANSFORM", defaultVal: 0, wakeVal: 0, role: "transform" }
  if (cc === 36) return { label: "Scroll X (+)", group: "TRANSFORM", defaultVal: 0, wakeVal: 0, role: "transform" }
  if (cc === 37) return { label: "Rotate", group: "TRANSFORM", defaultVal: 0, wakeVal: 10, role: "transform" }
  if (cc === 45) return { label: "Scroll Y (+)", group: "TRANSFORM", defaultVal: 0, wakeVal: 0, role: "transform" }
  if (cc === 46) return { label: "Scroll Y (−)", group: "TRANSFORM", defaultVal: 0, wakeVal: 0, role: "transform" }
  if (cc === 47) return { label: "Zoom", group: "TRANSFORM", defaultVal: 0, wakeVal: 14, role: "transform" }

  return { label: `CC ${cc}`, group: "SCRIPT", defaultVal: 0, wakeVal: 64, role: "custom" }
}

export function extractHydraCCs(code) {
  const src = String(code || "")
  const seen = new Map()
  const re = /_cc\(\s*(\d+)(?:\s*,\s*(\d+))?\s*\)/g
  let m
  let idx = 0
  while ((m = re.exec(src)) !== null) {
    const cc = parseInt(m[1], 10)
    if (!Number.isFinite(cc) || cc < 0 || cc > 127) continue
    // Grab surrounding line for smart label inference
    const lineStart = src.lastIndexOf("\n", m.index) + 1
    const lineEnd = src.indexOf("\n", m.index)
    const line = src.slice(lineStart, lineEnd < 0 ? src.length : lineEnd)
    const meta = inferHydraCCMeta(cc, line, idx++)
    const prev = seen.get(cc)
    // Prefer more specific inferred role (fft / transform / synth) if CC appears multiple times
    if (!prev || (prev.role === "custom" && meta.role !== "custom")) {
      seen.set(cc, {
        cc,
        label: meta.label,
        group: meta.group,
        min: 0,
        max: 1,
        defaultVal: meta.defaultVal,
        wakeVal: meta.wakeVal,
        role: meta.role,
        source: "hydra",
      })
    }
  }
  const groupOrder = { "FFT / REATIVIDADE": 0, "SYNTH / COR": 1, "TRANSFORM": 2, "SCRIPT": 3 }
  return Array.from(seen.values()).sort((a, b) => {
    const ga = groupOrder[a.group] ?? 9
    const gb = groupOrder[b.group] ?? 9
    if (ga !== gb) return ga - gb
    return a.cc - b.cc
  })
}

export function extractP5CCs(code) {
  const src = String(code || "")
  const seen = new Map()
  const re = /\bcc\(\s*(\d+)(?:\s*,\s*(\d+))?\s*\)/g
  let m
  while ((m = re.exec(src)) !== null) {
    const cc = parseInt(m[1], 10)
    if (!Number.isFinite(cc) || cc < 0 || cc > 127) continue
    if (seen.has(cc)) continue
    const lineStart = src.lastIndexOf("\n", m.index) + 1
    const lineEnd = src.indexOf("\n", m.index)
    const line = src.slice(lineStart, lineEnd < 0 ? src.length : lineEnd)
    let label = `CC ${cc}`
    let group = "P5 SKETCH"
    let wakeVal = 40
    if (/offX|scrollX/i.test(line)) {
      label = cc === 35 ? "Offset X (−)" : "Offset X (+)"
      group = "TRANSFORM"
      wakeVal = 0
    } else if (/offY|scrollY/i.test(line)) {
      label = cc === 46 ? "Offset Y (−)" : "Offset Y (+)"
      group = "TRANSFORM"
      wakeVal = 0
    } else if (/zoom|scale/i.test(line)) {
      label = "Zoom / Scale"
      group = "TRANSFORM"
      wakeVal = 28
    } else if (/spin|rot|angle/i.test(line)) {
      label = "Spin / Rotate"
      group = "TRANSFORM"
      wakeVal = 22
    } else {
      const varM = /(?:const|let|var)\s+([a-zA-Z_$][\w$]*)\s*=/.exec(line)
      if (varM) label = varM[1]
    }
    seen.set(cc, {
      cc,
      label,
      group,
      min: 0,
      max: 1,
      defaultVal: 0,
      wakeVal,
      role: group === "TRANSFORM" ? "transform" : "p5",
      source: "p5",
    })
  }
  return Array.from(seen.values()).sort((a, b) => a.cc - b.cc)
}

export function formatMappedValue(ctrl, rawCCVal) {
  const t = Math.max(0, Math.min(127, Number(rawCCVal) || 0)) / 127
  const min = typeof ctrl.min === "number" ? ctrl.min : 0
  const max = typeof ctrl.max === "number" ? ctrl.max : 1
  if (min === 0 && max === 1 && !ctrl.targetKey) {
    return `${Math.round(t * 100)}%`
  }
  const v = min + (max - min) * t
  const span = Math.abs(max - min)
  if (span >= 100) return v.toFixed(0)
  if (span >= 10) return v.toFixed(1)
  if (span >= 1) return v.toFixed(2)
  return v.toFixed(3)
}

export function computeBilinearMorph(scenes = {}, nx = 0.5, ny = 0.5, fallbackVals = null) {
  const x = Math.max(0, Math.min(1, Number(nx) || 0))
  const y = Math.max(0, Math.min(1, Number(ny) || 0))
  const sA = scenes && scenes.A ? scenes.A : null
  const sB = scenes && scenes.B ? scenes.B : null
  const sC = scenes && scenes.C ? scenes.C : null
  const sD = scenes && scenes.D ? scenes.D : null
  const firstValid = sA || sB || sC || sD
  if (!firstValid) return []
  const cA = sA || sB || sC || sD
  const cB = sB || sA || sD || sC
  const cC = sC || sA || sD || sB
  const cD = sD || sB || sC || sA

  const wA = (1 - x) * y
  const wB = x * y
  const wC = (1 - x) * (1 - y)
  const wD = x * (1 - y)

  const allKeys = new Set([
    ...Object.keys(cA),
    ...Object.keys(cB),
    ...Object.keys(cC),
    ...Object.keys(cD),
  ])
  const pairs = []
  for (const k of allKeys) {
    const cc = parseInt(k, 10)
    if (!Number.isFinite(cc) || cc < 0 || cc > 127) continue
    const fb = fallbackVals && typeof fallbackVals[cc] === "number" ? fallbackVals[cc] : 64
    const va = typeof cA[cc] === "number" ? cA[cc] : fb
    const vb = typeof cB[cc] === "number" ? cB[cc] : fb
    const vc = typeof cC[cc] === "number" ? cC[cc] : fb
    const vd = typeof cD[cc] === "number" ? cD[cc] : fb
    const v = Math.max(0, Math.min(127, Math.round(va * wA + vb * wB + vc * wC + vd * wD)))
    pairs.push([cc, v])
  }
  return pairs
}

export function sampleMotionPath(points = [], phase = 0, pingPong = false) {
  if (!Array.isArray(points) || points.length === 0) return null
  if (points.length === 1) return { x: points[0].x, y: points[0].y }
  const p0 = ((Number(phase) || 0) % 1 + 1) % 1
  const t = pingPong ? (p0 < 0.5 ? p0 * 2 : (1 - p0) * 2) : p0
  // Find segment by normalized timestamp `t` (fallback to uniform index)
  const lastIdx = points.length - 1
  if (typeof points[lastIdx].t === "number" && points[lastIdx].t > 0) {
    let lo = 0
    let hi = lastIdx
    while (lo < hi - 1) {
      const mid = (lo + hi) >> 1
      if (points[mid].t <= t) lo = mid
      else hi = mid
    }
    const a = points[lo]
    const b = points[hi]
    const span = Math.max(1e-5, (b.t || 0) - (a.t || 0))
    const f = Math.max(0, Math.min(1, (t - (a.t || 0)) / span))
    return {
      x: a.x + (b.x - a.x) * f,
      y: a.y + (b.y - a.y) * f,
    }
  }
  const fIdx = t * lastIdx
  const i0 = Math.min(lastIdx, Math.floor(fIdx))
  const i1 = Math.min(lastIdx, i0 + 1)
  const f = fIdx - i0
  return {
    x: points[i0].x + (points[i1].x - points[i0].x) * f,
    y: points[i0].y + (points[i1].y - points[i0].y) * f,
  }
}

// ─── 2. Construtor do Deck Auto-Mapeado ─────────────────────────────────────

export function buildAutoMidiDeck(ctx = {}) {
  const sourceMode = ctx.sourceMode || "hydra"
  const liveCode = ctx.liveCode || ""
  const physBindings = Array.isArray(ctx.trackBindings) ? ctx.trackBindings : []
  const ccValues = ctx.ccValues || {}
  const controls = []
  const usedCCs = new Set()

  const readVal = (cc, fallback = 0) => {
    const v = ccValues[cc]
    return typeof v === "number" && Number.isFinite(v) ? v : fallback
  }

  const cleanFxLabel = (rawLabel, key) => {
    const s = String(rawLabel || key || "")
    // Strip redundant "fx:effect:" or "effect · " prefix so knob labels stay legible inside the POST-FX group
    const stripped = s.replace(/^fx:[^:]+:/i, "").replace(/^[a-z0-9_-]+\s*[·:•]\s*/i, "")
    return stripped || s
  }

  // 1. Always collect active scene's `vj.param(...)` controls FIRST (`CENA / SCRIPT`)
  //    so applying a Post-FX NEVER hides or overrides the active script's own controls!
  for (const b of physBindings) {
    if (typeof b.cc !== "number" || usedCCs.has(b.cc)) continue
    if (!b.key || !b.key.startsWith("scene:")) continue
    usedCCs.add(b.cc)
    const norm =
      typeof b.current === "number" && typeof b.min === "number" && typeof b.max === "number" && b.max !== b.min
        ? Math.max(0, Math.min(127, Math.round(((b.current - b.min) / (b.max - b.min)) * 127)))
        : 64
    controls.push({
      cc: b.cc,
      label: b.label || b.key.replace(/^scene:/, ""),
      group: "CENA / SCRIPT",
      min: typeof b.min === "number" ? b.min : 0,
      max: typeof b.max === "number" ? b.max : 1,
      defaultVal: norm,
      wakeVal: norm,
      targetKey: b.key,
      role: "scene",
      source: "scene",
      value: norm,
    })
  }

  // 2. Engine-specific auto-detected CCs (Hydra _cc(), p5 cc(), Physarum midiMap)
  if (sourceMode === "hydra" || sourceMode === "hydra-node") {
    const parsed = extractHydraCCs(liveCode)
    for (const c of parsed) {
      if (usedCCs.has(c.cc)) continue
      usedCCs.add(c.cc)
      controls.push({ ...c, value: readVal(c.cc, c.defaultVal) })
    }
  } else if (sourceMode === "p5") {
    const parsed = extractP5CCs(liveCode)
    for (const c of parsed) {
      if (usedCCs.has(c.cc)) continue
      usedCCs.add(c.cc)
      controls.push({ ...c, value: readVal(c.cc, c.defaultVal) })
    }
  } else if (sourceMode === "physarum") {
    for (const b of physBindings) {
      if (typeof b.cc !== "number" || (b.key && b.key.startsWith("scene:"))) continue
      const existing = controls.find(c => c.cc === b.cc)
      if (existing) {
        existing.label = `${existing.label} + ${(b.label || b.key).replace(/^F\d+·/, "")}`
        continue
      }
      usedCCs.add(b.cc)
      const isFx = b.key && b.key.startsWith("fx:")
      const norm =
        typeof b.current === "number" && typeof b.min === "number" && typeof b.max === "number" && b.max !== b.min
          ? Math.max(0, Math.min(127, Math.round(((b.current - b.min) / (b.max - b.min)) * 127)))
          : 64
      controls.push({
        cc: b.cc,
        label: isFx ? cleanFxLabel(b.label, b.key) : (b.label || b.key),
        fullLabel: b.label || b.key,
        group: isFx ? "POST-FX" : "PHYSARUM",
        min: typeof b.min === "number" ? b.min : 0,
        max: typeof b.max === "number" ? b.max : 1,
        defaultVal: norm,
        wakeVal: norm,
        targetKey: b.key,
        source: isFx ? "fx" : "physarum",
        value: norm,
      })
    }
  }

  // 3. Always include any active Post-FX or custom engine bindings alongside script controls
  for (const b of physBindings) {
    if (typeof b.cc !== "number" || usedCCs.has(b.cc)) continue
    usedCCs.add(b.cc)
    const isFx = b.key && b.key.startsWith("fx:")
    const norm =
      typeof b.current === "number" && typeof b.min === "number" && typeof b.max === "number" && b.max !== b.min
        ? Math.max(0, Math.min(127, Math.round(((b.current - b.min) / (b.max - b.min)) * 127)))
        : 64
    controls.push({
      cc: b.cc,
      label: isFx ? cleanFxLabel(b.label, b.key) : (b.label || b.key),
      fullLabel: b.label || b.key,
      group: isFx ? "POST-FX" : "MOTOR",
      min: typeof b.min === "number" ? b.min : 0,
      max: typeof b.max === "number" ? b.max : 1,
      defaultVal: norm,
      wakeVal: norm,
      targetKey: b.key,
      source: isFx ? "fx" : "engine",
      value: norm,
    })
  }

  // Pick smart XY Pad default pair
  let xyX = 36
  let xyY = 37
  if (sourceMode === "hydra" || sourceMode === "hydra-node" || sourceMode === "p5") {
    if (usedCCs.has(47) && usedCCs.has(37)) { xyX = 47; xyY = 37 }
    else if (usedCCs.has(36) && usedCCs.has(45)) { xyX = 36; xyY = 45 }
    else if (controls.length >= 2) { xyX = controls[0].cc; xyY = controls[1].cc }
  } else if (controls.length >= 2) {
    xyX = controls[0].cc
    xyY = controls[1].cc
  } else if (controls.length === 1) {
    xyX = controls[0].cc
    xyY = 31
  }

  return {
    sourceMode,
    trackName: ctx.trackName || "—",
    fxEffect: ctx.fxEffect || "none",
    controls,
    xyDefault: { x: xyX, y: xyY },
  }
}

// ─── 3. UI State-of-the-Art (SVG Knobs, Faders, XY Pad, LFO, Morph Scenes) ───

const LS_VMIDI_KEY = "apofenia:vmidi:v1"

const VMIDI_CSS = `
.vmidi-root {
  display: flex; flex-direction: column; gap: 8px;
  container-type: inline-size;
  color: var(--ink, #f4f4f0);
  font: 11px/1.35 var(--mono, "JetBrains Mono", ui-monospace, Menlo, Consolas, monospace);
  user-select: none; -webkit-user-select: none;
}
.vmidi-bar {
  display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between;
  gap: 5px; padding-bottom: 7px; border-bottom: 1px solid var(--line-strong, #505050);
}
.vmidi-group { display: flex; flex-wrap: wrap; align-items: center; gap: 4px; }
.vmidi-pill {
  padding: 2px 6px; font-size: 9px; font-weight: 800; letter-spacing: 0.08em;
  text-transform: uppercase; border: 1px solid var(--line-strong, #505050);
  background: var(--card, #141414); color: var(--ink, #f4f4f0);
}
.vmidi-pill.accent { background: var(--wine, #7c1128); border-color: var(--wine-hi, #b51d3e); color: #fff; }
.vmidi-pill.blue { background: var(--blue, #2962ff); border-color: var(--blue, #2962ff); color: #fff; }
.vmidi-btn {
  font: inherit; font-size: 9.5px; font-weight: 800; letter-spacing: 0.05em;
  text-transform: uppercase; padding: 3px 7px; cursor: pointer;
  background: var(--card, #141414); color: var(--ink, #f4f4f0);
  border: 1px solid var(--line-strong, #505050);
  transition: transform 50ms linear, background 50ms linear, color 50ms linear;
}
.vmidi-btn:hover { background: var(--ink, #f4f4f0); color: var(--inv-ink, #050505); }
.vmidi-btn.on, .vmidi-btn.active { background: var(--blue, #2962ff); border-color: var(--blue, #2962ff); color: #fff; }
.vmidi-btn.hot { background: var(--red, #e61c2b); border-color: var(--red, #e61c2b); color: #fff; }
.vmidi-btn.purple { background: var(--purple, #8b3dff); border-color: var(--purple, #8b3dff); color: #fff; }
.vmidi-btn.mini { padding: 2px 5px; font-size: 8.5px; }

.vmidi-body {
  display: grid; grid-template-columns: minmax(0, 1fr) 256px; gap: 10px; align-items: start;
}
.vmidi-body.xy-expanded {
  grid-template-columns: minmax(0, 1fr) 344px;
}
@container (max-width: 620px) {
  .vmidi-body, .vmidi-body.xy-expanded { grid-template-columns: 1fr; }
}
@media (max-width: 960px) {
  .vmidi-body, .vmidi-body.xy-expanded { grid-template-columns: 1fr; }
}
.vmidi-sections { display: flex; flex-direction: column; gap: 8px; min-width: 0; }
.vmidi-sec-title {
  font-size: 9px; font-weight: 900; letter-spacing: 0.12em; text-transform: uppercase;
  color: var(--muted, #888); display: flex; align-items: center; justify-content: space-between;
  border-bottom: 1px solid var(--line, #282828); padding-bottom: 3px;
}
.vmidi-knobs {
  display: grid; grid-template-columns: repeat(auto-fill, minmax(88px, 1fr)); gap: 5px;
}
.vmidi-cell {
  background: var(--bg, #0c0c0c); border: 1px solid var(--line, #282828);
  padding: 5px 4px 4px; display: flex; flex-direction: column; align-items: center; gap: 3px;
  position: relative; transition: border-color 70ms linear;
}
.vmidi-cell:hover { border-color: var(--line-strong, #505050); }
.vmidi-cell.lfo-on { border-color: var(--purple, #8b3dff); }
.vmidi-cell.dragging { border-color: var(--red, #e61c2b); background: var(--card, #141414); }
.vmidi-cell-top {
  width: 100%; display: flex; align-items: center; justify-content: space-between; gap: 2px;
}
.vmidi-cell-acts { display: flex; align-items: center; gap: 2px; }
.vmidi-cc-tag {
  font-size: 8.5px; font-weight: 900; padding: 1px 4px; cursor: pointer;
  background: var(--card, #141414); border: 1px solid var(--line-strong, #505050);
  color: var(--ink, #f4f4f0);
}
.vmidi-cc-tag:hover { background: var(--blue, #2962ff); border-color: var(--blue, #2962ff); color: #fff; }
.vmidi-lfo-btn, .vmidi-del-btn {
  font: inherit; font-size: 8.5px; font-weight: 900; padding: 1px 3.5px; cursor: pointer;
  background: transparent; border: 1px solid var(--line, #282828); color: var(--muted, #888);
}
.vmidi-lfo-btn.on { background: var(--purple, #8b3dff); border-color: var(--purple, #8b3dff); color: #fff; }
.vmidi-del-btn:hover { background: var(--red, #e61c2b); border-color: var(--red, #e61c2b); color: #fff; }
.vmidi-xy-axes {
  display: grid; grid-template-columns: 1fr 1fr; gap: 4px;
}
.vmidi-xy-axes select {
  font: inherit; font-size: 8.5px; padding: 2px 3px; width: 100%;
  background: var(--card, #141414); color: var(--ink, #f4f4f0);
  border: 1px solid var(--line-strong, #505050);
}
.vmidi-warn {
  font-size: 9px; font-weight: 800; color: var(--red, #e61c2b);
  padding: 2px 4px; border-left: 2px solid var(--red, #e61c2b);
}

.vmidi-knob-hit {
  width: 60px; height: 54px; cursor: ns-resize; touch-action: none;
  display: flex; align-items: center; justify-content: center;
}
.vmidi-knob-svg { width: 58px; height: 54px; overflow: visible; }
.vmidi-fader-hit {
  width: 34px; height: 86px; cursor: ns-resize; touch-action: none;
  position: relative; background: var(--void, #050505);
  border: 1px solid var(--line-strong, #505050);
}
.vmidi-fader-fill {
  position: absolute; bottom: 0; left: 0; right: 0;
  background: linear-gradient(0deg, var(--blue, #2962ff), var(--purple, #8b3dff), var(--red, #e61c2b));
  pointer-events: none;
}
.vmidi-fader-cap {
  position: absolute; left: -2px; right: -2px; height: 6px;
  background: var(--ink, #f4f4f0); border: 1px solid var(--void, #050505);
  pointer-events: none;
}
.vmidi-label {
  font-size: 9.5px; font-weight: 800; text-align: center; letter-spacing: 0.03em;
  width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.vmidi-val {
  font-size: 9.5px; color: var(--muted, #888); font-variant-numeric: tabular-nums;
}

.vmidi-side {
  display: flex; flex-direction: column; gap: 8px;
}
.vmidi-box {
  background: var(--bg, #0c0c0c); border: 1px solid var(--line-strong, #505050);
  padding: 8px; display: flex; flex-direction: column; gap: 6px;
}
.vmidi-xy-wrap {
  position: relative; width: 100%; aspect-ratio: 1 / 1; background: var(--void, #050505);
  border: 1px solid var(--line-strong, #505050); cursor: crosshair; touch-action: none;
  overflow: hidden;
}
.vmidi-xy-canvas { width: 100%; height: 100%; display: block; }
.vmidi-xy-readout {
  display: flex; justify-content: space-between; gap: 4px; flex-wrap: wrap;
  font-size: 9px; color: var(--muted, #888); font-variant-numeric: tabular-nums;
}
.vmidi-xy-toolbar {
  display: flex; flex-wrap: wrap; align-items: center; gap: 3px;
}
.vmidi-xy-seg {
  display: inline-flex; border: 1px solid var(--line-strong, #505050); overflow: hidden;
}
.vmidi-xy-seg button {
  font: inherit; font-size: 8.5px; font-weight: 800; letter-spacing: 0.04em;
  padding: 2px 6px; border: 0; background: var(--card, #141414);
  color: var(--muted, #999); cursor: pointer;
}
.vmidi-xy-seg button.on {
  background: var(--accent, #d95d39); color: #fff;
}
.vmidi-xy-slider-row {
  display: flex; align-items: center; gap: 5px; font-size: 8.5px; color: var(--muted, #999);
}
.vmidi-xy-slider-row input[type="range"] {
  flex: 1; min-width: 0; accent-color: var(--accent, #d95d39);
}
.vmidi-xy-corners {
  display: grid; grid-template-columns: repeat(4, 1fr); gap: 3px;
}
.vmidi-xy-corner-tag {
  font-size: 8.5px; font-weight: 800; text-align: center; padding: 2px 2px;
  border: 1px solid var(--line, #282828); background: var(--card, #141414);
  color: var(--muted, #777); cursor: pointer; font-variant-numeric: tabular-nums;
}
.vmidi-xy-corner-tag.saved {
  color: var(--ink, #f4f4f0); border-color: var(--line-strong, #505050);
}
.vmidi-xy-corner-tag.dominant {
  border-color: var(--accent, #d95d39); color: var(--accent, #e26d42);
}
.vmidi-scenes {
  display: grid; grid-template-columns: repeat(4, 1fr); gap: 4px;
}
.vmidi-scene-btn {
  padding: 7px 4px; font: inherit; font-weight: 900; font-size: 11px; cursor: pointer;
  background: var(--card, #141414); color: var(--muted, #888);
  border: 1px solid var(--line-strong, #505050);
}
.vmidi-scene-btn.saved { color: var(--ink, #f4f4f0); border-color: var(--ink, #f4f4f0); }
.vmidi-scene-btn.active { background: var(--blue, #2962ff); border-color: var(--blue, #2962ff); color: #fff; }
.vmidi-scene-btn.rec { border-color: var(--red, #e61c2b); color: var(--red, #e61c2b); }
.vmidi-pads {
  display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 5px;
}
.vmidi-pad {
  padding: 10px 4px; font: inherit; font-size: 9.5px; font-weight: 900;
  text-transform: uppercase; letter-spacing: 0.05em; cursor: pointer;
  background: var(--card, #141414); color: var(--ink, #f4f4f0);
  border: 1px solid var(--line-strong, #505050); text-align: center;
  display: flex; flex-direction: column; align-items: center; gap: 2px;
}
.vmidi-pad:active, .vmidi-pad.hit { background: var(--red, #e61c2b); border-color: var(--red, #e61c2b); color: #fff; }
.vmidi-pad small { font-size: 8.5px; color: var(--muted, #888); }
.vmidi-pad:active small, .vmidi-pad.hit small { color: #fff; }

.vmidi-map-pop {
  background: var(--void, #050505); border: 2px solid var(--red, #e61c2b);
  padding: 8px; display: flex; flex-direction: column; gap: 6px;
}
.vmidi-map-row { display: flex; gap: 5px; align-items: center; flex-wrap: wrap; }
.vmidi-map-row select, .vmidi-map-row input {
  font: inherit; font-size: 10.5px; padding: 3px 5px;
  background: var(--card, #141414); color: var(--ink, #f4f4f0);
  border: 1px solid var(--line-strong, #505050);
}
.vmidi-empty {
  padding: 16px; border: 1px dashed var(--line-strong, #505050);
  text-align: center; color: var(--muted, #888);
  display: flex; flex-direction: column; gap: 8px; align-items: center;
}
`

function ensureStyleInjected() {
  if (typeof document === "undefined") return
  if (document.getElementById("apofenia-vmidi-style")) return
  const st = document.createElement("style")
  st.id = "apofenia-vmidi-style"
  st.textContent = VMIDI_CSS
  document.head.appendChild(st)
}

function loadStore() {
  try {
    const raw = window.localStorage.getItem(LS_VMIDI_KEY)
    const parsed = raw ? JSON.parse(raw) : {}
    return parsed && typeof parsed === "object" ? parsed : {}
  } catch {
    return {}
  }
}

function saveStore(data) {
  try {
    window.localStorage.setItem(LS_VMIDI_KEY, JSON.stringify(data))
  } catch {}
}

// SVG rotary arc helper (270° sweep: -135° to +135°)
function polarToXY(cx, cy, r, deg) {
  const rad = ((deg - 90) * Math.PI) / 180
  return [cx + r * Math.cos(rad), cy + r * Math.sin(rad)]
}
function describeArc(cx, cy, r, startDeg, endDeg) {
  const span = Math.abs(endDeg - startDeg)
  if (span < 0.5) return ""
  const [x1, y1] = polarToXY(cx, cy, r, startDeg)
  const [x2, y2] = polarToXY(cx, cy, r, endDeg)
  const largeArc = span > 180 ? 1 : 0
  return `M ${x1.toFixed(2)} ${y1.toFixed(2)} A ${r} ${r} 0 ${largeArc} 1 ${x2.toFixed(2)} ${y2.toFixed(2)}`
}

const LFO_MODES = ["off", "sin", "tri", "drift"]
const LFO_LABELS = { off: "∿", sin: "SIN", tri: "TRI", drift: "DRF" }

export function createVirtualMidiUI({
  mountEl,
  onSendCC,
  onSendBatch,
  onBindParam,
  onUnbindParam,
  onAutoBindTrack,
  floating = false,
  onClose = null,
}) {
  ensureStyleInjected()

  const store = loadStore()
  if (!store.customKnobs) store.customKnobs = []
  if (!store.scenes) store.scenes = {} // scope → { A, B, C, D }

  let viewMode = store.viewMode || "knobs" // "knobs" | "faders"
  let activeTab = "auto" // "auto" | "pads" | "free"
  // ── XY Morph Pad v2 State ──
  let xyMode = "axes" // "axes" | "morph4"
  let xyExpanded = false
  let xySpring = false
  let xyXCC = 47
  let xyYCC = 37
  let xyZCC = null // 3rd axis controlled via wheel scroll on pad
  let xyUserPinned = false
  let xyCurX = 0.5, xyCurY = 0.5 // smoothed logical cursor (0..1)
  let xyTargetX = 0.5, xyTargetY = 0.5 // target cursor (0..1)
  let xyAnchorX = 0.5, xyAnchorY = 0.5 // Smart Spring return anchor
  let xyOutX = 0.5, xyOutY = 0.5 // effective output after Audio Orbit
  let xyGlideMs = 140 // 0..1500 ms exponential glide smoothing
  let xyPointerActive = false
  // Gesture Path Recorder
  let xyPathRecording = false
  let xyPathPlaying = false
  let xyPathPingPong = true
  let xyPathSpeed = 1.0 // 0.25 | 0.5 | 1 | 2
  let xyPathDurationSec = 3.0
  let xyPathPhase = 0
  let xyPathRecStart = 0
  let xyPathPoints = [] // [{ x, y, t }]
  // Audio Orbit around cursor
  let xyAudioEnabled = false
  let xyAudioDepth = 0.35 // 0..1
  let xyAudioPhase = 0
  let xyRaf = 0
  let xyLastTs = 0
  let xyEmitAccum = 0

  let recSceneMode = false
  let activeScene = ""
  let morphPos = 0 // 0..1 between A and B
  let editingCC = null // { cc, ctrl } when inline mapper is open
  let activeDragCC = null // guards knob under pointer from 6Hz telemetry overwrite

  let latestCtx = {
    sourceMode: "hydra",
    trackName: "—",
    fxEffect: "none",
    bpm: 120,
    liveCode: "",
    trackBindings: [],
    availableTargets: [],
    midiProfileDefs: [],
    midiProfileBindings: {},
    ccValues: {},
    audio: null,
  }
  let currentDeck = buildAutoMidiDeck(latestCtx)
  let lastDeckSig = ""

  // Live local CC values (0..127)
  const ccVals = new Uint8Array(128)
  // Per-CC LFO state: cc → { mode, center, depth, phase, speedMul }
  const lfoMap = new Map()
  let lfoRateHz = 0.35
  let lfoDepth = 0.45
  let lfoRaf = 0
  let lfoLastTs = 0
  let lfoEmitAccum = 0

  // Knob DOM refs for fast 60fps updates without rebuilding DOM
  const knobRefs = new Map() // cc → [{ arcPath, needleLine, valEl, faderFill, faderCap, ctrl }]
  const xyTrail = []

  // Root container
  const host = mountEl || document.createElement("div")
  let floatingShell = null
  let isVisible = !floating

  if (floating && !mountEl && typeof document !== "undefined") {
    floatingShell = document.createElement("div")
    floatingShell.id = "apofenia-vmidi-drawer"
    floatingShell.style.cssText =
      "position:fixed; left:14px; right:14px; bottom:14px; max-height:66vh; z-index:10020;" +
      " background:#0c0c0c; border:2px solid #f4f4f0; box-shadow:6px 6px 0 #e61c2b;" +
      " padding:10px; overflow-y:auto; display:none;"
    floatingShell.appendChild(host)
    document.body.appendChild(floatingShell)
  }

  host.className = "vmidi-root"

  function persist() {
    store.viewMode = viewMode
    saveStore(store)
  }

  function emitCC(cc, val) {
    const c = Math.max(0, Math.min(127, Math.round(Number(cc) || 0)))
    const v = Math.max(0, Math.min(127, Math.round(Number(val) || 0)))
    ccVals[c] = v
    updateControlVisuals(c, v)
    if (onSendCC) onSendCC(c, v)
  }

  function emitBatch(pairs) {
    const clean = []
    for (const [cc, val] of pairs) {
      const c = Math.max(0, Math.min(127, Math.round(Number(cc) || 0)))
      const v = Math.max(0, Math.min(127, Math.round(Number(val) || 0)))
      ccVals[c] = v
      updateControlVisuals(c, v)
      clean.push([c, v])
    }
    if (!clean.length) return
    if (onSendBatch) onSendBatch(clean)
    else if (onSendCC) {
      for (const [c, v] of clean) onSendCC(c, v)
    }
  }

  function updateControlVisuals(cc, v) {
    const list = knobRefs.get(cc)
    if (list) {
      const t = v / 127
      const angle = -135 + t * 270
      const arcD = describeArc(29, 29, 22, -135, angle)
      const [nx, ny] = polarToXY(29, 29, 17, angle)
      for (const ref of list) {
        if (ref.arcPath) ref.arcPath.setAttribute("d", arcD)
        if (ref.needleLine) {
          ref.needleLine.setAttribute("x2", nx.toFixed(1))
          ref.needleLine.setAttribute("y2", ny.toFixed(1))
        }
        if (ref.faderFill) ref.faderFill.style.height = `${(t * 100).toFixed(1)}%`
        if (ref.faderCap) ref.faderCap.style.bottom = `calc(${(t * 100).toFixed(1)}% - 3px)`
        if (ref.valEl) ref.valEl.textContent = formatMappedValue(ref.ctrl, v)
      }
    }
    if (cc === xyXCC || cc === xyYCC) drawXYPad()
  }

  function getActiveControls() {
    if (activeTab === "free") {
      // 16-knob free bank (CC 30-37, 40-47 + custom)
      const defaults = [30, 31, 32, 33, 34, 35, 36, 37, 40, 41, 42, 43, 44, 45, 46, 47]
      const byCC = new Map()
      for (const c of currentDeck.controls) byCC.set(c.cc, c)
      for (const c of store.customKnobs) byCC.set(c.cc, { ...c, group: "CUSTOM" })
      const out = []
      const seen = new Set()
      for (const cc of defaults) {
        seen.add(cc)
        const found = byCC.get(cc)
        out.push(
          found || {
            cc,
            label: `CC ${cc}`,
            group: cc < 40 ? "BANK A (30–37)" : "BANK B (40–47)",
            min: 0,
            max: 1,
            defaultVal: 0,
            wakeVal: 64,
            value: ccVals[cc],
          }
        )
      }
      for (const c of store.customKnobs) {
        if (!seen.has(c.cc)) {
          seen.add(c.cc)
          out.push({ ...c, group: "CUSTOM", source: "custom", value: ccVals[c.cc] })
        }
      }
      return out
    }
    // Auto tab: deck controls + user custom knobs
    const out = [...currentDeck.controls]
    const seen = new Set(out.map(c => c.cc))
    for (const c of store.customKnobs) {
      if (!seen.has(c.cc)) {
        seen.add(c.cc)
        out.push({ ...c, group: "CUSTOM", source: "custom", value: ccVals[c.cc] })
      }
    }
    return out
  }

  function removeCustomKnob(ccNum) {
    const idx = store.customKnobs.findIndex(k => k.cc === ccNum)
    if (idx >= 0) {
      store.customKnobs.splice(idx, 1)
      persist()
      if (editingCC && editingCC.cc === ccNum) editingCC = null
      render()
    }
  }

  function getNextFreeCC(ctrls) {
    const used = new Set(ctrls.map(c => c.cc))
    const pb = latestCtx.midiProfileBindings || {}
    for (const v of Object.values(pb)) {
      if (typeof v === "number") used.add(v)
    }
    let free = 48
    while (used.has(free) && free < 120) free++
    if (free >= 120) {
      free = 1
      while (used.has(free) && free < 120) free++
    }
    return free
  }

  function getScopeKey() {
    return `${latestCtx.sourceMode || "any"}:${latestCtx.trackName || "default"}`
  }

  function getScopeScenes() {
    const k = getScopeKey()
    if (!store.scenes[k]) store.scenes[k] = {}
    return store.scenes[k]
  }

  // ─── Wake / Zero / Randomize Macros ───────────────────────────────────────

  function runWakeMacro() {
    const ctrls = getActiveControls()
    const pairs = []
    if (latestCtx.sourceMode === "hydra") {
      for (const c of ctrls) {
        const target = typeof c.wakeVal === "number" ? c.wakeVal : 64
        pairs.push([c.cc, target])
      }
    } else if (latestCtx.sourceMode === "physarum" && ctrls.length === 0 && onAutoBindTrack) {
      onAutoBindTrack("physarum")
      return
    } else {
      for (const c of ctrls) {
        const target = typeof c.wakeVal === "number" ? c.wakeVal : 64
        pairs.push([c.cc, target])
      }
    }
    emitBatch(pairs)
  }

  function runZeroMacro() {
    lfoMap.clear()
    const ctrls = getActiveControls()
    emitBatch(ctrls.map(c => [c.cc, c.defaultVal || 0]))
    render()
  }

  function runRandomizeMacro() {
    const ctrls = getActiveControls()
    const pairs = []
    for (const c of ctrls) {
      // Keep transform scroll/zoom gentler so visuals don't fly off screen
      if (c.role === "transform") {
        pairs.push([c.cc, Math.round(Math.random() * 24)])
      } else {
        pairs.push([c.cc, Math.round(22 + Math.random() * 92)])
      }
    }
    emitBatch(pairs)
  }

  // ─── LFO Engine ───────────────────────────────────────────────────────────

  function cycleLfo(cc) {
    const cur = lfoMap.get(cc)
    const idx = cur ? LFO_MODES.indexOf(cur.mode) : 0
    const next = LFO_MODES[(idx + 1) % LFO_MODES.length]
    if (next === "off") {
      lfoMap.delete(cc)
    } else {
      lfoMap.set(cc, {
        mode: next,
        center: ccVals[cc],
        phase: Math.random() * Math.PI * 2,
        speedMul: 0.75 + Math.random() * 0.65,
        driftVal: ccVals[cc],
        driftTarget: Math.random() * 127,
      })
      ensureLfoLoop()
    }
    render()
  }

  function ensureLfoLoop() {
    if (lfoRaf || typeof requestAnimationFrame === "undefined") return
    lfoLastTs = performance.now()
    const tick = now => {
      if (lfoMap.size === 0) {
        lfoRaf = 0
        return
      }
      const dt = Math.min(0.1, Math.max(0.001, (now - lfoLastTs) / 1000))
      lfoLastTs = now
      lfoEmitAccum += dt
      const bpmFactor = Math.max(0.4, Math.min(2.5, (latestCtx.bpm || 120) / 120))
      const pairs = []
      for (const [cc, st] of lfoMap) {
        st.phase += dt * lfoRateHz * bpmFactor * st.speedMul * Math.PI * 2
        let wave = 0
        if (st.mode === "sin") {
          wave = Math.sin(st.phase)
        } else if (st.mode === "tri") {
          const p = (st.phase / (Math.PI * 2)) % 1
          wave = 1 - 4 * Math.abs(Math.round(p - 0.25) - (p - 0.25))
        } else if (st.mode === "drift") {
          st.driftVal += (st.driftTarget - st.driftVal) * Math.min(1, dt * 1.4 * lfoRateHz * 3)
          if (Math.abs(st.driftTarget - st.driftVal) < 4) st.driftTarget = Math.random() * 127
          const v = Math.max(0, Math.min(127, Math.round(st.driftVal)))
          if (lfoEmitAccum >= 0.032) pairs.push([cc, v])
          continue
        }
        const span = 63.5 * lfoDepth
        const v = Math.max(0, Math.min(127, Math.round(st.center + wave * span)))
        if (lfoEmitAccum >= 0.032) pairs.push([cc, v])
      }
      if (lfoEmitAccum >= 0.032) {
        lfoEmitAccum = 0
        if (pairs.length) emitBatch(pairs)
      }
      lfoRaf = requestAnimationFrame(tick)
    }
    lfoRaf = requestAnimationFrame(tick)
  }

  // ─── XY Morph Pad v2 Engine (Morph 4-Cantos + Gesture Loop + Glide + Spring + Audio Orbit) ─

  let xyCanvas = null
  let xyReadoutEl = null
  let xyCornerEls = null

  function getXyAxisCoords() {
    return {
      x: Math.max(0, Math.min(1, ccVals[xyXCC] / 127)),
      y: Math.max(0, Math.min(1, ccVals[xyYCC] / 127)),
    }
  }

  function emitXYPosition(nx, ny) {
    const x = Math.max(0, Math.min(1, Number(nx) || 0))
    const y = Math.max(0, Math.min(1, Number(ny) || 0))
    xyOutX = x
    xyOutY = y
    if (xyMode === "morph4") {
      const scenes = getScopeScenes()
      const pairs = computeBilinearMorph(scenes, x, y, ccVals)
      if (pairs.length) emitBatch(pairs)
      else drawXYPad()
    } else {
      emitBatch([
        [xyXCC, Math.round(x * 127)],
        [xyYCC, Math.round(y * 127)],
      ])
    }
  }

  function generateQuickScenesAD() {
    const scenes = getScopeScenes()
    const ctrls = getActiveControls()
    if (!ctrls.length) return
    // A = current look (baseline)
    const snapA = {}
    for (const c of ctrls) snapA[c.cc] = ccVals[c.cc]
    scenes.A = snapA
    // B = energetic / kinetic variation
    const snapB = {}
    for (const c of ctrls) {
      const base = ccVals[c.cc]
      snapB[c.cc] = c.role === "transform"
        ? Math.min(36, Math.round(base + 12))
        : Math.max(10, Math.min(122, Math.round(base + (base < 64 ? 42 : -36))))
    }
    scenes.B = snapB
    // C = calm / inverted sculptural contrast
    const snapC = {}
    for (const c of ctrls) {
      const base = ccVals[c.cc]
      snapC[c.cc] = c.role === "transform"
        ? 0
        : Math.max(6, Math.min(120, Math.round(127 - base * 0.72)))
    }
    scenes.C = snapC
    // D = dense / full modulation peak
    const snapD = {}
    for (const c of ctrls) {
      snapD[c.cc] = c.role === "transform"
        ? Math.round(Math.random() * 22)
        : Math.round(28 + Math.random() * 90)
    }
    scenes.D = snapD
    persist()
    xyCurX = 0; xyCurY = 1
    xyTargetX = 0; xyTargetY = 1
    xyOutX = 0; xyOutY = 1
    activeScene = "A"
    render()
  }

  function needsXyMotionLoop() {
    const dist = Math.hypot(xyTargetX - xyCurX, xyTargetY - xyCurY)
    return xyPathPlaying || xyAudioEnabled || dist > 0.0025
  }

  function ensureXyMotionLoop() {
    if (xyRaf || typeof requestAnimationFrame === "undefined") return
    if (!needsXyMotionLoop()) return
    xyLastTs = performance.now()
    const tick = now => {
      if (!needsXyMotionLoop()) {
        xyRaf = 0
        drawXYPad()
        return
      }
      const dt = Math.min(0.1, Math.max(0.001, (now - xyLastTs) / 1000))
      xyLastTs = now
      xyEmitAccum += dt

      // 1. Gesture Path Playback (unless user is actively dragging)
      if (xyPathPlaying && !xyPointerActive && xyPathPoints.length >= 2) {
        const dur = Math.max(0.4, xyPathDurationSec) / Math.max(0.15, xyPathSpeed)
        xyPathPhase = (xyPathPhase + dt / dur) % 1
        const pt = sampleMotionPath(xyPathPoints, xyPathPhase, xyPathPingPong)
        if (pt) {
          xyTargetX = pt.x
          xyTargetY = pt.y
        }
      }

      // 2. Exponential Glide smoothing toward target
      if (xyGlideMs <= 4) {
        xyCurX = xyTargetX
        xyCurY = xyTargetY
      } else {
        const tau = Math.max(0.015, xyGlideMs / 1000)
        const alpha = 1 - Math.exp(-dt / tau)
        xyCurX += (xyTargetX - xyCurX) * alpha
        xyCurY += (xyTargetY - xyCurY) * alpha
        if (Math.abs(xyTargetX - xyCurX) < 0.001) xyCurX = xyTargetX
        if (Math.abs(xyTargetY - xyCurY) < 0.001) xyCurY = xyTargetY
      }

      // 3. Audio Orbit displacement around logical cursor
      let outX = xyCurX
      let outY = xyCurY
      if (xyAudioEnabled && xyAudioDepth > 0.005) {
        const aud = latestCtx.audio || {}
        const fft = Array.isArray(aud.fft) ? aud.fft : [0, 0, 0, 0, 0]
        const low = Math.min(1, ((fft[0] || 0) + (fft[1] || 0)) * 0.65)
        const hi = Math.min(1, ((fft[2] || 0) + (fft[3] || 0)) * 0.65)
        const beat = Math.min(1, Number(aud.beat) || 0)
        const energy = Math.max(low, hi, beat)
        xyAudioPhase += dt * (2.6 + energy * 4.5)
        const radX = (low * 0.7 + beat * 0.45) * xyAudioDepth * 0.42
        const radY = (hi * 0.7 + beat * 0.45) * xyAudioDepth * 0.42
        outX = Math.max(0, Math.min(1, xyCurX + Math.cos(xyAudioPhase) * radX))
        outY = Math.max(0, Math.min(1, xyCurY + Math.sin(xyAudioPhase * 1.15) * radY))
      }

      xyOutX = outX
      xyOutY = outY
      if (xyCanvas && (Math.hypot(xyTargetX - xyCurX, xyTargetY - xyCurY) > 0.004 || xyPathPlaying)) {
        xyTrail.push({ x: outX * xyCanvas.width, y: (1 - outY) * xyCanvas.height })
        if (xyTrail.length > 34) xyTrail.shift()
      }

      if (xyEmitAccum >= 0.028) {
        xyEmitAccum = 0
        emitXYPosition(outX, outY)
      } else {
        drawXYPad()
      }

      xyRaf = requestAnimationFrame(tick)
    }
    xyRaf = requestAnimationFrame(tick)
  }

  function drawXYPad() {
    if (!xyCanvas) return
    const ctx = xyCanvas.getContext("2d")
    if (!ctx) return
    const W = xyCanvas.width
    const H = xyCanvas.height
    ctx.fillStyle = "#080706"
    ctx.fillRect(0, 0, W, H)

    // Subtle 4-corner Morph gradient field when in MORPH A-D mode
    const scenes = getScopeScenes()
    if (xyMode === "morph4") {
      const corners = [
        { k: "A", x: 0, y: 0, col: "rgba(226, 109, 66, 0.16)" },
        { k: "B", x: W, y: 0, col: "rgba(139, 61, 255, 0.16)" },
        { k: "C", x: 0, y: H, col: "rgba(41, 98, 255, 0.14)" },
        { k: "D", x: W, y: H, col: "rgba(217, 155, 38, 0.15)" },
      ]
      for (const c of corners) {
        if (!scenes[c.k]) continue
        const gr = ctx.createRadialGradient(c.x, c.y, 4, c.x, c.y, W * 0.72)
        gr.addColorStop(0, c.col)
        gr.addColorStop(1, "rgba(0,0,0,0)")
        ctx.fillStyle = gr
        ctx.fillRect(0, 0, W, H)
      }
    }

    // Architectural grid
    ctx.strokeStyle = "#1f1d1a"
    ctx.lineWidth = 1
    for (let i = 1; i < 4; i++) {
      const gx = (W * i) / 4
      const gy = (H * i) / 4
      ctx.beginPath(); ctx.moveTo(gx, 0); ctx.lineTo(gx, H); ctx.stroke()
      ctx.beginPath(); ctx.moveTo(0, gy); ctx.lineTo(W, gy); ctx.stroke()
    }
    // Center hairline crosshair
    ctx.strokeStyle = "rgba(244, 244, 240, 0.08)"
    ctx.beginPath(); ctx.moveTo(W * 0.5, 0); ctx.lineTo(W * 0.5, H); ctx.stroke()
    ctx.beginPath(); ctx.moveTo(0, H * 0.5); ctx.lineTo(W, H * 0.5); ctx.stroke()

    // 4-Corner Labels in MORPH A-D mode
    if (xyMode === "morph4") {
      const wA = Math.round((1 - xyOutX) * xyOutY * 100)
      const wB = Math.round(xyOutX * xyOutY * 100)
      const wC = Math.round((1 - xyOutX) * (1 - xyOutY) * 100)
      const wD = Math.round(xyOutX * (1 - xyOutY) * 100)
      const lbls = [
        { k: "A", w: wA, x: 8, y: 15, align: "left" },
        { k: "B", w: wB, x: W - 8, y: 15, align: "right" },
        { k: "C", w: wC, x: 8, y: H - 7, align: "left" },
        { k: "D", w: wD, x: W - 8, y: H - 7, align: "right" },
      ]
      ctx.font = "bold 10px ui-monospace, Menlo, monospace"
      for (const l of lbls) {
        const saved = Boolean(scenes[l.k])
        ctx.textAlign = l.align
        ctx.fillStyle = saved ? "rgba(244, 240, 232, 0.88)" : "rgba(140, 134, 126, 0.45)"
        ctx.fillText(saved ? `${l.k} ${l.w}%` : `${l.k} —`, l.x, l.y)
      }
      ctx.textAlign = "left"
      if (xyCornerEls) {
        const weights = { A: wA, B: wB, C: wC, D: wD }
        const maxW = Math.max(wA, wB, wC, wD)
        for (const k of ["A", "B", "C", "D"]) {
          const el = xyCornerEls[k]
          if (!el) continue
          el.textContent = scenes[k] ? `${k} ${weights[k]}%` : `${k} · vazia`
          el.classList.toggle("dominant", Boolean(scenes[k] && weights[k] === maxW && maxW > 0))
        }
      }
    }

    // Recorded Gesture Path ghost trajectory
    if (xyPathPoints.length >= 2) {
      ctx.save()
      ctx.strokeStyle = xyPathRecording ? "rgba(230, 28, 43, 0.85)" : "rgba(139, 61, 255, 0.72)"
      ctx.lineWidth = xyPathRecording ? 2 : 1.5
      ctx.setLineDash(xyPathRecording ? [] : [4, 3])
      ctx.beginPath()
      for (let i = 0; i < xyPathPoints.length; i++) {
        const pt = xyPathPoints[i]
        const sx = pt.x * W
        const sy = (1 - pt.y) * H
        if (i === 0) ctx.moveTo(sx, sy)
        else ctx.lineTo(sx, sy)
      }
      ctx.stroke()
      ctx.restore()
    }

    // Phosphor trail
    for (let i = 0; i < xyTrail.length; i++) {
      const pt = xyTrail[i]
      const a = ((i + 1) / xyTrail.length) * 0.55
      ctx.fillStyle = `rgba(139, 61, 255, ${a.toFixed(2)})`
      ctx.fillRect(pt.x - 2, pt.y - 2, 4, 4)
    }

    // Base cursor position & live effective output position
    const baseX = xyMode === "morph4" ? xyCurX : (needsXyMotionLoop() || xyPointerActive ? xyCurX : ccVals[xyXCC] / 127)
    const baseY = xyMode === "morph4" ? xyCurY : (needsXyMotionLoop() || xyPointerActive ? xyCurY : ccVals[xyYCC] / 127)
    const liveX = xyAudioEnabled ? xyOutX : baseX
    const liveY = xyAudioEnabled ? xyOutY : baseY

    const bx = baseX * W
    const by = (1 - baseY) * H
    const px = liveX * W
    const py = (1 - liveY) * H

    // Smart Spring anchor crosshair + elastic rubber-band line
    if (xySpring) {
      const ax = xyAnchorX * W
      const ay = (1 - xyAnchorY) * H
      ctx.save()
      ctx.strokeStyle = "rgba(226, 109, 66, 0.55)"
      ctx.lineWidth = 1
      ctx.setLineDash([3, 3])
      ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke()
      ctx.setLineDash([])
      ctx.strokeStyle = "rgba(244, 240, 232, 0.65)"
      ctx.beginPath(); ctx.moveTo(ax - 5, ay); ctx.lineTo(ax + 5, ay); ctx.stroke()
      ctx.beginPath(); ctx.moveTo(ax, ay - 5); ctx.lineTo(ax, ay + 5); ctx.stroke()
      ctx.restore()
    }

    // Audio Orbit halo around base cursor
    if (xyAudioEnabled) {
      const aud = latestCtx.audio || {}
      const fft = Array.isArray(aud.fft) ? aud.fft : [0, 0, 0, 0, 0]
      const energy = Math.min(1, ((fft[0] || 0) + (fft[1] || 0) + (fft[2] || 0)) * 0.45 + (Number(aud.beat) || 0) * 0.5)
      const haloR = Math.max(8, (xyAudioDepth * 0.36 * W) * (0.35 + energy * 0.75))
      ctx.strokeStyle = `rgba(226, 109, 66, ${(0.25 + energy * 0.5).toFixed(2)})`
      ctx.lineWidth = 1.2
      ctx.beginPath(); ctx.arc(bx, by, haloR, 0, Math.PI * 2); ctx.stroke()
      // Tether from base cursor to audio-displaced puck
      ctx.strokeStyle = "rgba(244, 240, 232, 0.45)"
      ctx.beginPath(); ctx.moveTo(bx, by); ctx.lineTo(px, py); ctx.stroke()
      // Small hollow ring at base anchor
      ctx.strokeStyle = "rgba(244, 240, 232, 0.7)"
      ctx.strokeRect(bx - 3, by - 3, 6, 6)
    }

    // Crosshair at active puck
    ctx.strokeStyle = xyMode === "morph4" ? "rgba(226, 109, 66, 0.7)" : "rgba(230, 28, 43, 0.68)"
    ctx.lineWidth = 1
    ctx.beginPath(); ctx.moveTo(px, 0); ctx.lineTo(px, H); ctx.stroke()
    ctx.beginPath(); ctx.moveTo(0, py); ctx.lineTo(W, py); ctx.stroke()

    // Active Puck
    ctx.fillStyle = xyMode === "morph4" ? "#e26d42" : "#e61c2b"
    ctx.fillRect(px - 6, py - 6, 12, 12)
    ctx.strokeStyle = "#f4f4f0"
    ctx.lineWidth = 1.5
    ctx.strokeRect(px - 6, py - 6, 12, 12)

    // Subtle 3rd-Axis Z bar along right edge (controlled via mouse wheel)
    if (xyZCC !== null) {
      const zNorm = Math.max(0, Math.min(1, ccVals[xyZCC] / 127))
      ctx.fillStyle = "rgba(255,255,255,0.08)"
      ctx.fillRect(W - 4, 0, 4, H)
      ctx.fillStyle = "rgba(139, 61, 255, 0.85)"
      ctx.fillRect(W - 4, H * (1 - zNorm), 4, H * zNorm)
    }

    if (xyReadoutEl) {
      if (xyMode === "morph4") {
        const zTxt = xyZCC !== null ? ` · Z:CC${xyZCC}=${ccVals[xyZCC]}` : ""
        xyReadoutEl.textContent = `MORPH (${Math.round(liveX * 100)}%, ${Math.round(liveY * 100)}%)${zTxt}`
      } else {
        const zTxt = xyZCC !== null ? ` · Z:CC${xyZCC}=${ccVals[xyZCC]}` : ""
        xyReadoutEl.textContent = `X:CC${xyXCC}=${ccVals[xyXCC]} · Y:CC${xyYCC}=${ccVals[xyYCC]}${zTxt}`
      }
    }
  }

  // ─── Scene Snapshots & Morph ──────────────────────────────────────────────

  function handleSceneClick(slot, shiftKey) {
    const scenes = getScopeScenes()
    const ctrls = getActiveControls()
    if (recSceneMode || shiftKey || !scenes[slot]) {
      const snap = {}
      for (const c of ctrls) snap[c.cc] = ccVals[c.cc]
      snap[xyXCC] = ccVals[xyXCC]
      snap[xyYCC] = ccVals[xyYCC]
      scenes[slot] = snap
      activeScene = slot
      recSceneMode = false
      persist()
      render()
      return
    }
    const snap = scenes[slot]
    activeScene = slot
    const pairs = Object.entries(snap).map(([cc, v]) => [parseInt(cc, 10), v])
    emitBatch(pairs)
    render()
  }

  function applyMorphAB(t) {
    morphPos = Math.max(0, Math.min(1, Number(t) || 0))
    const scenes = getScopeScenes()
    const a = scenes.A
    const b = scenes.B
    if (!a || !b) return
    const allCCs = new Set([...Object.keys(a), ...Object.keys(b)])
    const pairs = []
    for (const k of allCCs) {
      const cc = parseInt(k, 10)
      const va = typeof a[cc] === "number" ? a[cc] : ccVals[cc]
      const vb = typeof b[cc] === "number" ? b[cc] : ccVals[cc]
      pairs.push([cc, Math.round(va + (vb - va) * morphPos)])
    }
    emitBatch(pairs)
  }

  // ─── Build Knob / Fader Element ───────────────────────────────────────────

  function makeControlCell(ctrl) {
    const cc = ctrl.cc
    const v = ccVals[cc]
    const lfo = lfoMap.get(cc)
    const cell = document.createElement("div")
    cell.className = "vmidi-cell" + (lfo ? " lfo-on" : "")

    // Top bar: CC badge (click to map/edit) + LFO button + optional quick unbind/remove
    const top = document.createElement("div")
    top.className = "vmidi-cell-top"
    const ccTag = document.createElement("span")
    ccTag.className = "vmidi-cc-tag"
    ccTag.textContent = `CC${cc}`
    ccTag.title = "Clique para mapear / trocar CC ou parâmetro"
    ccTag.onclick = e => {
      e.stopPropagation()
      editingCC = editingCC && editingCC.cc === cc ? null : { cc, ctrl }
      render()
    }
    const acts = document.createElement("div")
    acts.className = "vmidi-cell-acts"
    const lfoBtn = document.createElement("button")
    lfoBtn.className = "vmidi-lfo-btn" + (lfo ? " on" : "")
    lfoBtn.textContent = lfo ? LFO_LABELS[lfo.mode] : "∿"
    lfoBtn.title = "Auto-LFO (OFF → SIN → TRI → DRIFT)"
    lfoBtn.onclick = e => {
      e.stopPropagation()
      cycleLfo(cc)
    }
    acts.appendChild(lfoBtn)

    if ((ctrl.targetKey && onUnbindParam) || ctrl.source === "custom") {
      const delBtn = document.createElement("button")
      delBtn.className = "vmidi-del-btn"
      delBtn.textContent = "×"
      delBtn.title = ctrl.targetKey ? `Desvincular ${ctrl.label}` : `Remover knob custom CC${cc}`
      delBtn.onclick = e => {
        e.stopPropagation()
        lfoMap.delete(cc)
        if (ctrl.targetKey && onUnbindParam) {
          onUnbindParam(ctrl.targetKey)
        } else {
          removeCustomKnob(cc)
        }
      }
      acts.appendChild(delBtn)
    }

    top.append(ccTag, acts)
    cell.appendChild(top)

    const refObj = { ctrl, arcPath: null, needleLine: null, faderFill: null, faderCap: null, valEl: null }

    const wireVerticalDrag = el => {
      el.addEventListener("pointerdown", e => {
        e.preventDefault()
        el.setPointerCapture(e.pointerId)
        activeDragCC = cc
        cell.classList.add("dragging")
        const startY = e.clientY
        const startV = ccVals[cc]
        const onMove = ev => {
          const sens = ev.shiftKey ? 0.22 : 0.9
          const dy = startY - ev.clientY
          const next = Math.max(0, Math.min(127, Math.round(startV + dy * sens)))
          if (lfoMap.has(cc)) lfoMap.get(cc).center = next
          if (next !== ccVals[cc]) emitCC(cc, next)
        }
        const onUp = () => {
          activeDragCC = null
          cell.classList.remove("dragging")
          el.removeEventListener("pointermove", onMove)
          el.removeEventListener("pointerup", onUp)
          el.removeEventListener("pointercancel", onUp)
        }
        el.addEventListener("pointermove", onMove)
        el.addEventListener("pointerup", onUp)
        el.addEventListener("pointercancel", onUp)
      })
      el.addEventListener("wheel", e => {
        e.preventDefault()
        const step = e.shiftKey ? 1 : 4
        const dir = e.deltaY < 0 ? 1 : -1
        const next = Math.max(0, Math.min(127, ccVals[cc] + dir * step))
        if (lfoMap.has(cc)) lfoMap.get(cc).center = next
        emitCC(cc, next)
      }, { passive: false })
      el.addEventListener("dblclick", () => {
        const def = typeof ctrl.defaultVal === "number" ? ctrl.defaultVal : 0
        if (lfoMap.has(cc)) lfoMap.get(cc).center = def
        emitCC(cc, def)
      })
    }

    if (viewMode === "faders") {
      const hit = document.createElement("div")
      hit.className = "vmidi-fader-hit"
      const fill = document.createElement("div")
      fill.className = "vmidi-fader-fill"
      fill.style.height = `${((v / 127) * 100).toFixed(1)}%`
      const cap = document.createElement("div")
      cap.className = "vmidi-fader-cap"
      cap.style.bottom = `calc(${((v / 127) * 100).toFixed(1)}% - 3px)`
      hit.append(fill, cap)
      wireVerticalDrag(hit)
      refObj.faderFill = fill
      refObj.faderCap = cap
      cell.appendChild(hit)
    } else {
      const hit = document.createElement("div")
      hit.className = "vmidi-knob-hit"
      const t = v / 127
      const angle = -135 + t * 270
      const bgArc = describeArc(29, 29, 22, -135, 135)
      const valArc = describeArc(29, 29, 22, -135, angle)
      const [nx, ny] = polarToXY(29, 29, 17, angle)
      const accentColor =
        ctrl.group === "CENA / SCRIPT" ? "var(--accent, #e26d42)"
          : ctrl.group === "FFT / REATIVIDADE" ? "var(--red, #e61c2b)"
          : ctrl.group === "POST-FX" ? "var(--purple, #8b3dff)"
          : ctrl.group === "TRANSFORM" ? "var(--blue, #2962ff)"
          : "var(--ink, #f4f4f0)"

      hit.innerHTML =
        `<svg class="vmidi-knob-svg" viewBox="0 0 58 54">` +
        `<path d="${bgArc}" fill="none" stroke="var(--line-strong, #383838)" stroke-width="4" stroke-linecap="butt"/>` +
        `<path class="arc-val" d="${valArc}" fill="none" stroke="${accentColor}" stroke-width="4" stroke-linecap="butt"/>` +
        `<circle cx="29" cy="29" r="15" fill="var(--card, #141414)" stroke="var(--line-strong, #505050)" stroke-width="1.5"/>` +
        `<line class="needle" x1="29" y1="29" x2="${nx.toFixed(1)}" y2="${ny.toFixed(1)}" stroke="var(--ink, #f4f4f0)" stroke-width="2.2" stroke-linecap="square"/>` +
        `</svg>`
      refObj.arcPath = hit.querySelector(".arc-val")
      refObj.needleLine = hit.querySelector(".needle")
      wireVerticalDrag(hit)
      cell.appendChild(hit)
    }

    const lbl = document.createElement("div")
    lbl.className = "vmidi-label"
    lbl.textContent = ctrl.label || `CC ${cc}`
    lbl.title = `${ctrl.fullLabel || ctrl.label || "CC " + cc} (CC ${cc}${ctrl.targetKey ? " → " + ctrl.targetKey : ""})`

    const valEl = document.createElement("div")
    valEl.className = "vmidi-val"
    valEl.textContent = formatMappedValue(ctrl, v)
    refObj.valEl = valEl

    cell.append(lbl, valEl)

    if (!knobRefs.has(cc)) knobRefs.set(cc, [])
    knobRefs.get(cc).push(refObj)
    return cell
  }

  // ─── Inline Mapper Popover (Bind CC → Any Engine Parameter) ───────────────

  function makeMapperPopover() {
    if (!editingCC) return null
    const { cc, ctrl } = editingCC
    const box = document.createElement("div")
    box.className = "vmidi-map-pop"
    const targets = Array.isArray(latestCtx.availableTargets) ? latestCtx.availableTargets : []

    box.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center">
        <strong>🎯 MAPEAR CC ${cc} (${ctrl.label || "Livre"})</strong>
        <button class="vmidi-btn mini" data-act="close">✕</button>
      </div>
    `
    box.querySelector('[data-act="close"]').onclick = () => { editingCC = null; render() }

    const row1 = document.createElement("div")
    row1.className = "vmidi-map-row"
    const sel = document.createElement("select")
    sel.style.flex = "1"
    const emptyOpt = document.createElement("option")
    emptyOpt.value = ""
    emptyOpt.textContent = "— Selecionar parâmetro do motor (Physarum / Post-FX) —"
    sel.appendChild(emptyOpt)
    for (const t of targets) {
      const opt = document.createElement("option")
      opt.value = t.key
      opt.textContent = `${t.label} [${t.min}..${t.max}]`
      if (ctrl.targetKey === t.key) opt.selected = true
      sel.appendChild(opt)
    }

    const ccInp = document.createElement("input")
    ccInp.type = "number"
    ccInp.min = "0"
    ccInp.max = "127"
    ccInp.value = String(cc)
    ccInp.style.width = "54px"
    ccInp.title = "Número do CC (0-127)"

    const minInp = document.createElement("input")
    minInp.type = "number"
    minInp.step = "any"
    minInp.value = String(typeof ctrl.min === "number" ? ctrl.min : 0)
    minInp.style.width = "64px"
    minInp.title = "Min"

    const maxInp = document.createElement("input")
    maxInp.type = "number"
    maxInp.step = "any"
    maxInp.value = String(typeof ctrl.max === "number" ? ctrl.max : 1)
    maxInp.style.width = "64px"
    maxInp.title = "Max"

    sel.onchange = () => {
      const found = targets.find(t => t.key === sel.value)
      if (found) {
        minInp.value = String(found.min)
        maxInp.value = String(found.max)
      }
    }

    const bindBtn = document.createElement("button")
    bindBtn.className = "vmidi-btn on"
    bindBtn.textContent = "VINCULAR"
    bindBtn.onclick = () => {
      const newCC = Math.max(0, Math.min(127, parseInt(ccInp.value, 10) || 0))
      const key = sel.value
      const mn = parseFloat(minInp.value)
      const mx = parseFloat(maxInp.value)
      if (key && onBindParam) {
        onBindParam({
          key,
          cc: newCC,
          min: Number.isFinite(mn) ? mn : 0,
          max: Number.isFinite(mx) ? mx : 1,
        })
      } else {
        // Save as custom knob
        const existingIdx = store.customKnobs.findIndex(k => k.cc === newCC)
        const rec = { cc: newCC, label: ctrl.label || `CC ${newCC}`, min: 0, max: 1, defaultVal: 0, wakeVal: 64 }
        if (existingIdx >= 0) store.customKnobs[existingIdx] = rec
        else store.customKnobs.push(rec)
        persist()
      }
      editingCC = null
      render()
    }

    const warnEl = document.createElement("div")
    warnEl.className = "vmidi-warn"
    warnEl.style.display = "none"

    const checkCollision = () => {
      const cNum = parseInt(ccInp.value, 10)
      if (!Number.isFinite(cNum)) { warnEl.style.display = "none"; return }
      const pb = latestCtx.midiProfileBindings || {}
      const globalAct = Object.entries(pb).find(([, v]) => v === cNum)
      const otherCtrl = currentDeck.controls.find(c => c.cc === cNum && c.targetKey !== ctrl.targetKey)
      if (globalAct) {
        warnEl.textContent = `⚠ CC${cNum} já está no MIDI Global (${globalAct[0]}) — escolha outro CC para evitar conflito.`
        warnEl.style.display = "block"
      } else if (otherCtrl && otherCtrl.cc !== cc) {
        warnEl.textContent = `⚠ CC${cNum} já usado por "${otherCtrl.label}" nesta faixa.`
        warnEl.style.display = "block"
      } else {
        warnEl.style.display = "none"
      }
    }
    ccInp.oninput = checkCollision
    checkCollision()

    row1.append(sel, ccInp, minInp, maxInp, bindBtn)

    if (ctrl.targetKey && onUnbindParam) {
      const unbindBtn = document.createElement("button")
      unbindBtn.className = "vmidi-btn hot"
      unbindBtn.textContent = "DESVINCULAR"
      unbindBtn.onclick = () => {
        onUnbindParam(ctrl.targetKey)
        editingCC = null
        render()
      }
      row1.appendChild(unbindBtn)
    } else if (ctrl.source === "custom") {
      const remBtn = document.createElement("button")
      remBtn.className = "vmidi-btn hot"
      remBtn.textContent = "REMOVER"
      remBtn.onclick = () => removeCustomKnob(cc)
      row1.appendChild(remBtn)
    }

    // Quick XY assignment buttons
    const row2 = document.createElement("div")
    row2.className = "vmidi-map-row"
    const setX = document.createElement("button")
    setX.className = "vmidi-btn mini"
    setX.textContent = `→ XY EIXO X (CC${cc})`
    setX.onclick = () => { xyXCC = cc; xyUserPinned = true; drawXYPad(); editingCC = null; render() }
    const setY = document.createElement("button")
    setY.className = "vmidi-btn mini"
    setY.textContent = `→ XY EIXO Y (CC${cc})`
    setY.onclick = () => { xyYCC = cc; xyUserPinned = true; drawXYPad(); editingCC = null; render() }
    row2.append(setX, setY)

    box.append(row1, warnEl, row2)
    return box
  }

  // ─── Render Complete Console ──────────────────────────────────────────────

  function render() {
    knobRefs.clear()
    host.innerHTML = ""

    // 1. Top Toolbar (Clean, context-aware, zero ambiguous buttons!)
    const bar = document.createElement("div")
    bar.className = "vmidi-bar"

    const left = document.createElement("div")
    left.className = "vmidi-group"
    const badge = document.createElement("span")
    badge.className = "vmidi-pill accent"
    badge.textContent = `${(latestCtx.trackName || "—")} · ${currentDeck.controls.length} CC`
    left.appendChild(badge)

    // Tabs
    for (const [id, lbl] of [["auto", "⚡ AUTO"], ["free", "🎛 BANCO 16"], ["pads", "◼ PADS"]]) {
      const b = document.createElement("button")
      b.className = "vmidi-btn" + (activeTab === id ? " on" : "")
      b.textContent = lbl
      b.onclick = () => { activeTab = id; render() }
      left.appendChild(b)
    }

    const right = document.createElement("div")
    right.className = "vmidi-group"

    // Only show "ATIVAR SCRIPT" when current Hydra/p5 script actually has _cc()/cc() controls
    const hasScriptControls = currentDeck.controls.some(c => c.source === "hydra" || c.source === "p5")
    if (hasScriptControls) {
      const wakeBtn = document.createElement("button")
      wakeBtn.className = "vmidi-btn hot"
      wakeBtn.textContent = "⚡ ATIVAR"
      wakeBtn.title = "Abre valores musicais iniciais nos CCs do script atual (ex.: FFT e osciladores)"
      wakeBtn.onclick = runWakeMacro
      right.appendChild(wakeBtn)
    }

    // Context-aware Auto-Map button: maps active Scene params AND Post-FX uniforms together
    const hasActiveFx = latestCtx.fxEffect && latestCtx.fxEffect !== "none"
    const hasSceneParams = Array.isArray(latestCtx.sceneParams) && latestCtx.sceneParams.length > 0
    const canAutoMap = hasActiveFx || hasSceneParams || latestCtx.sourceMode === "physarum"
    if (canAutoMap) {
      const autoFxBtn = document.createElement("button")
      autoFxBtn.className = "vmidi-btn purple"
      autoFxBtn.textContent = hasActiveFx ? `✦ +${latestCtx.fxEffect.toUpperCase()}` : (hasSceneParams ? "✦ +CENA" : "✦ AUTO-PHYS")
      autoFxBtn.title = hasActiveFx
        ? `Mapear automaticamente parâmetros da Cena + Post-FX ${latestCtx.fxEffect.toUpperCase()} para CCs livres`
        : hasSceneParams
          ? "Restaurar/mapear automaticamente todas as variáveis da cena atual para CCs livres"
          : "Mapear automaticamente os parâmetros principais do Physarum para CCs livres"
      autoFxBtn.onclick = () => {
        if (onAutoBindTrack) onAutoBindTrack("auto")
      }
      right.appendChild(autoFxBtn)
    }

    const randBtn = document.createElement("button")
    randBtn.className = "vmidi-btn"
    randBtn.textContent = "🎲 RAND"
    randBtn.title = "Randomização musical suave dos knobs ativos"
    randBtn.onclick = runRandomizeMacro

    const zeroBtn = document.createElement("button")
    zeroBtn.className = "vmidi-btn"
    zeroBtn.textContent = "↺ RESET"
    zeroBtn.title = "Volta knobs ao padrão da cena e para todos os LFOs"
    zeroBtn.onclick = runZeroMacro

    const viewBtn = document.createElement("button")
    viewBtn.className = "vmidi-btn"
    viewBtn.textContent = viewMode === "knobs" ? "◧ FADERS" : "◎ KNOBS"
    viewBtn.onclick = () => {
      viewMode = viewMode === "knobs" ? "faders" : "knobs"
      persist()
      render()
    }

    right.append(randBtn, zeroBtn, viewBtn)
    if (onClose || floatingShell) {
      const closeBtn = document.createElement("button")
      closeBtn.className = "vmidi-btn"
      closeBtn.textContent = "✕ [V]"
      closeBtn.onclick = () => {
        if (onClose) onClose()
        else setVisible(false)
      }
      right.appendChild(closeBtn)
    }

    bar.append(left, right)
    host.appendChild(bar)

    // Optional inline mapper popover (auto-scrolled into view)
    const pop = makeMapperPopover()
    if (pop) {
      host.appendChild(pop)
      try { pop.scrollIntoView({ block: "nearest" }) } catch {}
    }

    // 2. Main Split Body (Controls left | XY Pad + Scenes + LFO master right)
    const body = document.createElement("div")
    body.className = "vmidi-body" + (xyExpanded ? " xy-expanded" : "")

    const leftCol = document.createElement("div")
    leftCol.className = "vmidi-sections"

    if (activeTab === "pads") {
      const padDefs = buildPerformancePads(latestCtx)
      const secTitle = document.createElement("div")
      secTitle.className = "vmidi-sec-title"
      secTitle.innerHTML = `<span>PERFORMANCE PADS (DISPARAM CC @127 — COMPATÍVEL COM MIDI LEARN)</span>`
      const padGrid = document.createElement("div")
      padGrid.className = "vmidi-pads"
      for (const pd of padDefs) {
        const b = document.createElement("button")
        b.className = "vmidi-pad"
        b.innerHTML = `<span>${pd.label}</span><small>CC ${pd.cc}</small>`
        b.onpointerdown = e => {
          e.preventDefault()
          b.classList.add("hit")
          emitCC(pd.cc, 127)
        }
        const up = () => {
          if (b.classList.contains("hit")) {
            b.classList.remove("hit")
            emitCC(pd.cc, 0)
          }
        }
        b.onpointerup = up
        b.onpointerleave = up
        padGrid.appendChild(b)
      }
      leftCol.append(secTitle, padGrid)
    } else {
      const ctrls = getActiveControls()
      if (!ctrls.length) {
        const emp = document.createElement("div")
        emp.className = "vmidi-empty"
        emp.innerHTML = `<span>NENHUM PARÂMETRO MAPEADO EM "${latestCtx.trackName || "—"}" AINDA.</span>`
        if (canAutoMap) {
          const autoBtn = document.createElement("button")
          autoBtn.className = "vmidi-btn purple"
          autoBtn.textContent = hasActiveFx
            ? `✦ MAPEAR PARÂMETROS DE ${latestCtx.fxEffect.toUpperCase()}`
            : "✦ AUTO-MAPEAR PARÂMETROS DO PHYSARUM"
          autoBtn.onclick = () => { if (onAutoBindTrack) onAutoBindTrack("auto") }
          emp.appendChild(autoBtn)
        } else {
          const hint = document.createElement("small")
          hint.textContent = "Ative um Post-FX no Painel 06 ou clique abaixo para vincular qualquer CC."
          emp.appendChild(hint)
        }
        leftCol.appendChild(emp)
      } else {
        // Group controls
        const groups = new Map()
        for (const c of ctrls) {
          const g = c.group || "CONTROLES"
          if (!groups.has(g)) groups.set(g, [])
          groups.get(g).push(c)
        }
        for (const [gName, items] of groups) {
          const sec = document.createElement("div")
          sec.style.display = "flex"
          sec.style.flexDirection = "column"
          sec.style.gap = "5px"
          const st = document.createElement("div")
          st.className = "vmidi-sec-title"
          st.innerHTML = `<span>${gName}</span><span>${items.length}</span>`
          const grid = document.createElement("div")
          grid.className = "vmidi-knobs"
          for (const item of items) grid.appendChild(makeControlCell(item))
          sec.append(st, grid)
          leftCol.appendChild(sec)
        }
      }

      // Quick "+ ADD KNOB" bar (collision-free next CC!)
      const addRow = document.createElement("div")
      addRow.className = "vmidi-group"
      addRow.style.paddingTop = "4px"
      const addBtn = document.createElement("button")
      addBtn.className = "vmidi-btn mini"
      addBtn.textContent = "+ MAPEAR NOVO CC / ALVO"
      addBtn.onclick = () => {
        const free = getNextFreeCC(ctrls)
        editingCC = { cc: free, ctrl: { cc: free, label: `CC ${free}`, min: 0, max: 1 } }
        render()
      }
      addRow.appendChild(addBtn)
      leftCol.appendChild(addRow)
    }

    // Right side column: XY Morph Pad + Scene Snapshots A/B/C/D + LFO Master
    const side = document.createElement("div")
    side.className = "vmidi-side"

    // XY Morph Pad v2 Box
    const xyBox = document.createElement("div")
    xyBox.className = "vmidi-box"

    // Header: Title | [X/Y | A·B·C·D] | [⛶]
    const xyHdr = document.createElement("div")
    xyHdr.style.cssText = "display:flex;justify-content:space-between;align-items:center;gap:4px;flex-wrap:wrap"
    xyHdr.innerHTML = `<strong style="font-size:10px;letter-spacing:.08em">XY MORPH PAD</strong>`

    const xyHdrRight = document.createElement("div")
    xyHdrRight.style.cssText = "display:flex;align-items:center;gap:3px"

    const modeSeg = document.createElement("div")
    modeSeg.className = "vmidi-xy-seg"
    const mAxesBtn = document.createElement("button")
    mAxesBtn.className = xyMode === "axes" ? "on" : ""
    mAxesBtn.textContent = "X/Y"
    mAxesBtn.title = "Modo Eixos: controla 2 parâmetros (X e Y) + scroll no eixo Z"
    mAxesBtn.onclick = () => {
      if (xyMode === "axes") return
      xyMode = "axes"
      const cur = getXyAxisCoords()
      xyCurX = cur.x; xyCurY = cur.y
      xyTargetX = cur.x; xyTargetY = cur.y
      render()
    }
    const mMorphBtn = document.createElement("button")
    mMorphBtn.className = xyMode === "morph4" ? "on" : ""
    mMorphBtn.textContent = "A·B·C·D"
    mMorphBtn.title = "Modo Morph 4 Cantos: interpola TODOS os knobs entre as 4 cenas A, B, C e D"
    mMorphBtn.onclick = () => {
      if (xyMode === "morph4") return
      xyMode = "morph4"
      const sc = getScopeScenes()
      if (!sc.A && !sc.B && !sc.C && !sc.D) {
        // Snapshot current state into A so the user has an immediate anchor
        const ctrls = getActiveControls()
        const snapA = {}
        for (const c of ctrls) snapA[c.cc] = ccVals[c.cc]
        sc.A = snapA
        persist()
      }
      render()
    }
    modeSeg.append(mAxesBtn, mMorphBtn)

    const expBtn = document.createElement("button")
    expBtn.className = "vmidi-btn mini" + (xyExpanded ? " on" : "")
    expBtn.textContent = xyExpanded ? "⤡" : "⛶"
    expBtn.title = xyExpanded ? "Reduzir XY Pad" : "Ampliar XY Pad para performance"
    expBtn.onclick = () => { xyExpanded = !xyExpanded; render() }
    xyHdrRight.append(modeSeg, expBtn)
    xyHdr.appendChild(xyHdrRight)

    // Action Toolbar: HOLD/SPRING | ● REC PATH | ▶/⏸ | ⟳/⇄ | Speed | ✕ | 🎤 ÁUDIO
    const xyBar = document.createElement("div")
    xyBar.className = "vmidi-xy-toolbar"

    const springBtn = document.createElement("button")
    springBtn.className = "vmidi-btn mini" + (xySpring ? " on" : "")
    springBtn.textContent = xySpring ? "SPRING" : "HOLD"
    springBtn.title = "SPRING retorna suavemente ao ponto âncora (+) ao soltar (duplo-clique redefine âncora); HOLD mantém posição"
    springBtn.onclick = () => {
      xySpring = !xySpring
      if (xySpring) {
        const cur = xyMode === "morph4" ? { x: xyCurX, y: xyCurY } : getXyAxisCoords()
        xyAnchorX = cur.x
        xyAnchorY = cur.y
      }
      render()
    }

    const recPathBtn = document.createElement("button")
    recPathBtn.className = "vmidi-btn mini" + (xyPathRecording ? " hot" : "")
    recPathBtn.textContent = xyPathRecording ? "● DESENHE…" : "● LOOP"
    recPathBtn.title = "Grave um gesto livre no XY Pad — ao soltar, ele repete sua trajetória em loop contínuo"
    recPathBtn.onclick = () => {
      if (xyPathRecording) {
        xyPathRecording = false
      } else {
        xyPathRecording = true
        xyPathPlaying = false
        xyPathPoints = []
      }
      render()
    }

    const audBtn = document.createElement("button")
    audBtn.className = "vmidi-btn mini" + (xyAudioEnabled ? " purple" : "")
    audBtn.textContent = "🎤 ÁUDIO"
    audBtn.title = "Pulso de Áudio: a música empurra o cursor elasticamente ao redor da posição atual"
    audBtn.onclick = () => {
      xyAudioEnabled = !xyAudioEnabled
      if (xyAudioEnabled) {
        if (xyMode === "axes") {
          const cur = getXyAxisCoords()
          xyCurX = cur.x; xyCurY = cur.y
          xyTargetX = cur.x; xyTargetY = cur.y
        }
        ensureXyMotionLoop()
      }
      render()
    }

    xyBar.append(springBtn, recPathBtn, audBtn)

    if (xyPathPoints.length >= 2 && !xyPathRecording) {
      const playBtn = document.createElement("button")
      playBtn.className = "vmidi-btn mini" + (xyPathPlaying ? " on" : "")
      playBtn.textContent = xyPathPlaying ? "⏸" : "▶"
      playBtn.title = xyPathPlaying ? "Pausar gesto em loop" : "Reproduzir gesto em loop"
      playBtn.onclick = () => {
        xyPathPlaying = !xyPathPlaying
        if (xyPathPlaying) ensureXyMotionLoop()
        render()
      }

      const dirBtn = document.createElement("button")
      dirBtn.className = "vmidi-btn mini"
      dirBtn.textContent = xyPathPingPong ? "⇄" : "⟳"
      dirBtn.title = xyPathPingPong ? "Vai-e-Volta (Ping-Pong)" : "Loop Contínuo"
      dirBtn.onclick = () => { xyPathPingPong = !xyPathPingPong; render() }

      const spdBtn = document.createElement("button")
      spdBtn.className = "vmidi-btn mini"
      spdBtn.textContent = `${xyPathSpeed}×`
      spdBtn.title = "Velocidade do gesto gravado (0.25× · 0.5× · 1× · 2×)"
      spdBtn.onclick = () => {
        const steps = [0.25, 0.5, 1, 2]
        const idx = steps.indexOf(xyPathSpeed)
        xyPathSpeed = steps[(idx + 1) % steps.length]
        render()
      }

      const clrBtn = document.createElement("button")
      clrBtn.className = "vmidi-btn mini"
      clrBtn.textContent = "✕"
      clrBtn.title = "Limpar trajeto gravado"
      clrBtn.onclick = () => {
        xyPathPlaying = false
        xyPathPoints = []
        render()
      }
      xyBar.append(playBtn, dirBtn, spdBtn, clrBtn)
    }

    const xyWrap = document.createElement("div")
    xyWrap.className = "vmidi-xy-wrap"
    xyCanvas = document.createElement("canvas")
    xyCanvas.className = "vmidi-xy-canvas"
    const xySize = xyExpanded ? 320 : 228
    xyCanvas.width = xySize
    xyCanvas.height = xySize
    xyWrap.appendChild(xyCanvas)

    const setXYTargetFromEvent = (ev, immediate = false) => {
      const r = xyWrap.getBoundingClientRect()
      const nx = Math.max(0, Math.min(1, (ev.clientX - r.left) / Math.max(1, r.width)))
      const ny = Math.max(0, Math.min(1, 1 - (ev.clientY - r.top) / Math.max(1, r.height)))
      xyTargetX = nx
      xyTargetY = ny
      if (xyPathRecording) {
        const dtMs = performance.now() - xyPathRecStart
        xyPathPoints.push({ x: nx, y: ny, t: dtMs })
        if (xyPathPoints.length > 360) xyPathPoints.shift()
      }
      if (immediate || xyGlideMs <= 4) {
        xyCurX = nx
        xyCurY = ny
        xyTrail.push({ x: nx * xyCanvas.width, y: (1 - ny) * xyCanvas.height })
        if (xyTrail.length > 34) xyTrail.shift()
        emitXYPosition(nx, ny)
      } else {
        ensureXyMotionLoop()
      }
    }

    xyWrap.addEventListener("pointerdown", e => {
      e.preventDefault()
      xyWrap.setPointerCapture(e.pointerId)
      xyPointerActive = true
      if (xyPathRecording) {
        xyPathPoints = []
        xyPathRecStart = performance.now()
      } else if (xyPathPlaying) {
        // Grabbing the pad pauses playback cleanly so user takes immediate control
        xyPathPlaying = false
      }
      setXYTargetFromEvent(e, xyGlideMs <= 4)
      const onMove = ev => setXYTargetFromEvent(ev, xyGlideMs <= 4)
      const onUp = () => {
        xyPointerActive = false
        xyWrap.removeEventListener("pointermove", onMove)
        xyWrap.removeEventListener("pointerup", onUp)
        xyWrap.removeEventListener("pointercancel", onUp)
        if (xyPathRecording) {
          xyPathRecording = false
          if (xyPathPoints.length >= 2) {
            const totalMs = Math.max(250, xyPathPoints[xyPathPoints.length - 1].t || 1000)
            xyPathDurationSec = Math.max(0.5, Math.min(16, totalMs / 1000))
            for (const pt of xyPathPoints) pt.t = pt.t / totalMs
            xyPathPhase = 0
            xyPathPlaying = true
            ensureXyMotionLoop()
          }
          render()
          return
        }
        if (xySpring) {
          xyTargetX = xyAnchorX
          xyTargetY = xyAnchorY
          if (xyGlideMs <= 4) {
            xyCurX = xyAnchorX
            xyCurY = xyAnchorY
            emitXYPosition(xyAnchorX, xyAnchorY)
          } else {
            ensureXyMotionLoop()
          }
        }
      }
      xyWrap.addEventListener("pointermove", onMove)
      xyWrap.addEventListener("pointerup", onUp)
      xyWrap.addEventListener("pointercancel", onUp)
    })

    // Double-click: in SPRING mode sets new anchor; in HOLD resets to center/default
    xyWrap.addEventListener("dblclick", e => {
      e.preventDefault()
      const r = xyWrap.getBoundingClientRect()
      const nx = Math.max(0, Math.min(1, (e.clientX - r.left) / Math.max(1, r.width)))
      const ny = Math.max(0, Math.min(1, 1 - (e.clientY - r.top) / Math.max(1, r.height)))
      if (xySpring) {
        xyAnchorX = nx
        xyAnchorY = ny
        drawXYPad()
      } else {
        xyTargetX = 0.5
        xyTargetY = 0.5
        ensureXyMotionLoop()
      }
    })

    // Mouse wheel over pad drives 3rd axis Z!
    xyWrap.addEventListener("wheel", e => {
      if (xyZCC === null) return
      e.preventDefault()
      const step = e.shiftKey ? 1 : 4
      const next = Math.max(0, Math.min(127, ccVals[xyZCC] + (e.deltaY < 0 ? step : -step)))
      emitCC(xyZCC, next)
    }, { passive: false })

    // Below-canvas controls: X/Y/Z selectors OR 4-Corner Morph actions
    const allForXY = getActiveControls()
    // Auto-pick a sensible 3rd axis Z (e.g. Velocidade or 3rd knob) if unset
    if (xyZCC === null && allForXY.length >= 3) {
      const third = allForXY.find(c => c.cc !== xyXCC && c.cc !== xyYCC)
      if (third) xyZCC = third.cc
    }

    const xySubArea = document.createElement("div")
    xySubArea.style.cssText = "display:flex;flex-direction:column;gap:4px"
    xyCornerEls = null

    if (xyMode === "morph4") {
      const sc = getScopeScenes()
      const cornerBar = document.createElement("div")
      cornerBar.className = "vmidi-xy-corners"
      xyCornerEls = {}
      const cornerPos = { A: [0, 1], B: [1, 1], C: [0, 0], D: [1, 0] }
      for (const k of ["A", "B", "C", "D"]) {
        const tag = document.createElement("button")
        tag.className = "vmidi-xy-corner-tag" + (sc[k] ? " saved" : "")
        tag.textContent = sc[k] ? `${k} ✓` : `${k} · vazia`
        tag.title = sc[k]
          ? `Clique p/ deslizar ao canto ${k}; Shift+clique p/ gravar look atual em ${k}`
          : `Clique p/ gravar look atual no canto ${k}`
        tag.onclick = ev => {
          if (!sc[k] || ev.shiftKey) {
            handleSceneClick(k, true)
          } else {
            const [tx, ty] = cornerPos[k]
            xyTargetX = tx
            xyTargetY = ty
            if (xyGlideMs <= 4) {
              xyCurX = tx; xyCurY = ty
              emitXYPosition(tx, ty)
            } else {
              ensureXyMotionLoop()
            }
          }
        }
        xyCornerEls[k] = tag
        cornerBar.appendChild(tag)
      }
      const genBtn = document.createElement("button")
      genBtn.className = "vmidi-btn mini purple"
      genBtn.textContent = "✦ GERAR 4 CANTOS (A·B·C·D)"
      genBtn.title = "Salva o estado atual em A e cria 3 variações musicais em B, C e D para morph imediato"
      genBtn.onclick = generateQuickScenesAD
      xySubArea.append(cornerBar, genBtn)
    } else {
      const xyAxes = document.createElement("div")
      xyAxes.className = "vmidi-xy-axes"
      const makeAxisSelect = (axisLabel, currentCC, onPick) => {
        const s = document.createElement("select")
        s.title = `Parâmetro no eixo ${axisLabel} do XY Pad`
        const seen = new Set()
        for (const c of allForXY) {
          seen.add(c.cc)
          const opt = document.createElement("option")
          opt.value = String(c.cc)
          opt.textContent = `${axisLabel}: CC${c.cc} ${c.label}`
          if (c.cc === currentCC) opt.selected = true
          s.appendChild(opt)
        }
        if (currentCC !== null && !seen.has(currentCC)) {
          const opt = document.createElement("option")
          opt.value = String(currentCC)
          opt.textContent = `${axisLabel}: CC${currentCC}`
          opt.selected = true
          s.appendChild(opt)
        }
        s.onchange = () => onPick(parseInt(s.value, 10))
        return s
      }
      xyAxes.append(
        makeAxisSelect("X", xyXCC, c => { xyXCC = c; xyUserPinned = true; xyCurX = ccVals[c] / 127; xyTargetX = xyCurX; drawXYPad() }),
        makeAxisSelect("Y", xyYCC, c => { xyYCC = c; xyUserPinned = true; xyCurY = ccVals[c] / 127; xyTargetY = xyCurY; drawXYPad() })
      )
      xySubArea.appendChild(xyAxes)

      if (allForXY.length >= 3) {
        const zSel = makeAxisSelect("Z (Scroll)", xyZCC ?? allForXY[2].cc, c => { xyZCC = c; drawXYPad() })
        zSel.style.cssText = "font:inherit;font-size:8.5px;padding:2px 3px;width:100%;background:var(--card,#141414);color:var(--ink,#f4f4f0);border:1px solid var(--line-strong,#505050)"
        xySubArea.appendChild(zSel)
      }
    }

    // GLIDE (Inertia) micro-slider
    const glideRow = document.createElement("div")
    glideRow.className = "vmidi-xy-slider-row"
    const glideLbl = document.createElement("span")
    glideLbl.style.width = "42px"
    glideLbl.textContent = "GLIDE"
    const glideVal = document.createElement("span")
    glideVal.style.cssText = "width:38px;text-align:right;font-variant-numeric:tabular-nums"
    glideVal.textContent = xyGlideMs <= 4 ? "0ms" : `${xyGlideMs}ms`
    const glideSl = document.createElement("input")
    glideSl.type = "range"; glideSl.min = "0"; glideSl.max = "1500"; glideSl.step = "20"
    glideSl.value = String(xyGlideMs)
    glideSl.title = "Inércia / suavização do cursor ao deslizar pelo XY Pad"
    glideSl.oninput = () => {
      xyGlideMs = parseInt(glideSl.value, 10) || 0
      glideVal.textContent = xyGlideMs <= 4 ? "0ms" : `${xyGlideMs}ms`
    }
    glideRow.append(glideLbl, glideSl, glideVal)
    xySubArea.appendChild(glideRow)

    // Audio Orbit depth slider (visible when 🎤 ÁUDIO is active)
    if (xyAudioEnabled) {
      const audRow = document.createElement("div")
      audRow.className = "vmidi-xy-slider-row"
      const audLbl = document.createElement("span")
      audLbl.style.width = "42px"
      audLbl.textContent = "ÁUDIO"
      const audVal = document.createElement("span")
      audVal.style.cssText = "width:38px;text-align:right;font-variant-numeric:tabular-nums"
      audVal.textContent = `${Math.round(xyAudioDepth * 100)}%`
      const audSl = document.createElement("input")
      audSl.type = "range"; audSl.min = "0.05"; audSl.max = "1"; audSl.step = "0.05"
      audSl.value = String(xyAudioDepth)
      audSl.title = "Raio de impulso do áudio ao redor da posição atual do cursor"
      audSl.oninput = () => {
        xyAudioDepth = parseFloat(audSl.value) || 0.35
        audVal.textContent = `${Math.round(xyAudioDepth * 100)}%`
      }
      audRow.append(audLbl, audSl, audVal)
      xySubArea.appendChild(audRow)
    }

    xyReadoutEl = document.createElement("div")
    xyReadoutEl.className = "vmidi-xy-readout"
    xyBox.append(xyHdr, xyBar, xyWrap, xySubArea, xyReadoutEl)

    // Scenes A/B/C/D + Morph Crossfader
    const scBox = document.createElement("div")
    scBox.className = "vmidi-box"
    const scHdr = document.createElement("div")
    scHdr.style.cssText = "display:flex;justify-content:space-between;align-items:center"
    scHdr.innerHTML = `<strong style="font-size:10px;letter-spacing:.08em">CENAS &amp; MORPH</strong>`
    const recBtn = document.createElement("button")
    recBtn.className = "vmidi-btn mini" + (recSceneMode ? " hot" : "")
    recBtn.textContent = recSceneMode ? "● SALVAR…" : "● REC"
    recBtn.onclick = () => { recSceneMode = !recSceneMode; render() }
    scHdr.appendChild(recBtn)

    const scGrid = document.createElement("div")
    scGrid.className = "vmidi-scenes"
    const scopeScenes = getScopeScenes()
    for (const slot of ["A", "B", "C", "D"]) {
      const b = document.createElement("button")
      b.className =
        "vmidi-scene-btn" +
        (scopeScenes[slot] ? " saved" : "") +
        (activeScene === slot ? " active" : "") +
        (recSceneMode ? " rec" : "")
      b.textContent = slot
      b.title = scopeScenes[slot]
        ? `Cena ${slot} salva — clique p/ disparar, Shift+clique p/ sobrescrever`
        : `Clique para gravar posição atual na Cena ${slot}`
      b.onclick = e => handleSceneClick(slot, e.shiftKey)
      scGrid.appendChild(b)
    }

    const morphRow = document.createElement("div")
    morphRow.style.cssText = "display:flex;align-items:center;gap:5px;font-size:9.5px"
    morphRow.innerHTML = `<span>A</span>`
    const morphSlider = document.createElement("input")
    morphSlider.type = "range"
    morphSlider.min = "0"
    morphSlider.max = "1"
    morphSlider.step = "0.01"
    morphSlider.value = String(morphPos)
    morphSlider.style.flex = "1"
    morphSlider.disabled = !(scopeScenes.A && scopeScenes.B)
    morphSlider.title = "Crossfade suave entre Cena A e Cena B"
    morphSlider.oninput = () => applyMorphAB(morphSlider.value)
    morphRow.appendChild(morphSlider)
    const bSpan = document.createElement("span")
    bSpan.textContent = "B"
    morphRow.appendChild(bSpan)

    scBox.append(scHdr, scGrid, morphRow)

    // LFO Master Box
    const lfoBox = document.createElement("div")
    lfoBox.className = "vmidi-box"
    const lfoHdr = document.createElement("div")
    lfoHdr.style.cssText = "display:flex;justify-content:space-between;align-items:center;gap:4px"
    lfoHdr.innerHTML = `<strong style="font-size:10px;letter-spacing:.08em">∿ AUTO-LFO (${lfoMap.size})</strong>`
    if (lfoMap.size > 0) {
      const stopLfoBtn = document.createElement("button")
      stopLfoBtn.className = "vmidi-btn mini hot"
      stopLfoBtn.textContent = "■ PARAR"
      stopLfoBtn.onclick = () => { lfoMap.clear(); render() }
      lfoHdr.appendChild(stopLfoBtn)
    }
    lfoBox.appendChild(lfoHdr)
    const rateRow = document.createElement("div")
    rateRow.style.cssText = "display:flex;align-items:center;gap:5px;font-size:9.5px"
    rateRow.innerHTML = `<span style="width:36px;color:var(--muted,#888)">RATE</span>`
    const rateSlider = document.createElement("input")
    rateSlider.type = "range"
    rateSlider.min = "0.05"
    rateSlider.max = "2.5"
    rateSlider.step = "0.05"
    rateSlider.value = String(lfoRateHz)
    rateSlider.style.flex = "1"
    rateSlider.oninput = () => { lfoRateHz = parseFloat(rateSlider.value) || 0.35 }
    rateRow.appendChild(rateSlider)

    const depthRow = document.createElement("div")
    depthRow.style.cssText = "display:flex;align-items:center;gap:5px;font-size:9.5px"
    depthRow.innerHTML = `<span style="width:36px;color:var(--muted,#888)">DEPTH</span>`
    const depthSlider = document.createElement("input")
    depthSlider.type = "range"
    depthSlider.min = "0.05"
    depthSlider.max = "1"
    depthSlider.step = "0.02"
    depthSlider.value = String(lfoDepth)
    depthSlider.style.flex = "1"
    depthSlider.oninput = () => { lfoDepth = parseFloat(depthSlider.value) || 0.45 }
    depthRow.appendChild(depthSlider)

    lfoBox.append(rateRow, depthRow)

    side.append(xyBox, scBox, lfoBox)
    body.append(leftCol, side)
    host.appendChild(body)

    drawXYPad()
  }

  function buildPerformancePads(ctx) {
    const bindings = ctx.midiProfileBindings || {}
    const pick = (id, defCC) => (typeof bindings[id] === "number" ? bindings[id] : defCC)
    return [
      { label: "◀ FAIXA", cc: pick("prevTrack", 61) },
      { label: "FAIXA ▶", cc: pick("nextTrack", 62) },
      { label: "◀ FX",    cc: pick("fxPrev", 55) },
      { label: "FX ▶",    cc: pick("fxNext", 56) },
      { label: "◀ COR",   cc: pick("colorPrev", 57) },
      { label: "COR ▶",   cc: pick("colorNext", 58) },
      { label: "IMG ◀",   cc: pick("imgPrev", 53) },
      { label: "IMG ▶",   cc: pick("imgNext", 52) },
      { label: "IMG BLND", cc: pick("imgBlend", 54) },
      { label: "VID ▶",   cc: pick("vidNext", 20) },
      { label: "VID BLND", cc: pick("vidBlendNext", 29) },
      { label: "VID NORM", cc: pick("vidNormal", 27) },
      { label: "SCL −",   cc: pick("scaleDown", 23) },
      { label: "SCL +",   cc: pick("scaleUp", 22) },
      { label: "HUD",     cc: pick("hudToggle", 60) },
      { label: "PAD 70",  cc: 70 },
    ]
  }

  // ─── External Context Sync (from Engine or Remote Snapshot) ───────────────

  function updateContext(ctx) {
    if (!ctx) return
    const prevTrack = `${latestCtx.sourceMode}:${latestCtx.trackName}`
    latestCtx = { ...latestCtx, ...ctx }
    const nextTrack = `${latestCtx.sourceMode}:${latestCtx.trackName}`
    const trackChanged = prevTrack !== nextTrack

    if (trackChanged) {
      // Stop any running LFOs or XY motion paths so Scene A NEVER mutates Scene B!
      lfoMap.clear()
      xyPathPlaying = false
      xyPathRecording = false
      xyPathPoints = []
      xyUserPinned = false
      xyZCC = null
      activeScene = ""
      editingCC = null
      xyTrail.length = 0
    }

    const deck = buildAutoMidiDeck(latestCtx)

    // 1. Sync live CC values from hardware/other tabs for script CCs (respecting active drag & LFO)
    const boundTargetCCs = new Set(deck.controls.filter(c => c.targetKey).map(c => c.cc))
    if (ctx.ccValues && typeof ctx.ccValues === "object") {
      for (const [k, v] of Object.entries(ctx.ccValues)) {
        const cc = parseInt(k, 10)
        if (
          cc >= 0 &&
          cc <= 127 &&
          typeof v === "number" &&
          !boundTargetCCs.has(cc) &&
          !lfoMap.has(cc) &&
          cc !== activeDragCC
        ) {
          if (ccVals[cc] !== v) {
            ccVals[cc] = v
            updateControlVisuals(cc, v)
          }
        }
      }
    }

    // 2. Sync live engine values for mapped Physarum/Post-FX targets (e.g. moved via Panel 06 sliders!)
    for (const c of deck.controls) {
      if (c.targetKey && !lfoMap.has(c.cc) && c.cc !== activeDragCC) {
        if (ccVals[c.cc] !== c.value) {
          ccVals[c.cc] = c.value
          updateControlVisuals(c.cc, c.value)
        }
      } else if (trackChanged && !c.targetKey && c.cc !== activeDragCC) {
        ccVals[c.cc] = c.value
      }
    }

    const sig = JSON.stringify([
      deck.sourceMode,
      deck.trackName,
      deck.fxEffect,
      deck.controls.map(c => [c.cc, c.label, c.targetKey || "", c.min, c.max]),
    ])

    if (!xyUserPinned && deck.xyDefault) {
      xyXCC = deck.xyDefault.x
      xyYCC = deck.xyDefault.y
      const third = deck.controls.find(c => c.cc !== xyXCC && c.cc !== xyYCC)
      xyZCC = third ? third.cc : null
      if (trackChanged) {
        xyCurX = ccVals[xyXCC] / 127
        xyCurY = ccVals[xyYCC] / 127
        xyTargetX = xyCurX
        xyTargetY = xyCurY
        xyAnchorX = xyCurX
        xyAnchorY = xyCurY
      }
    }

    currentDeck = deck
    if (sig !== lastDeckSig || trackChanged) {
      lastDeckSig = sig
      render()
    }
  }

  function setVisible(v) {
    isVisible = Boolean(v)
    if (floatingShell) {
      floatingShell.style.display = isVisible ? "block" : "none"
    }
    if (isVisible) render()
  }

  function toggle() {
    setVisible(!isVisible)
  }

  render()

  return {
    el: host,
    get visible() { return isVisible },
    updateContext,
    setVisible,
    toggle,
    wake: runWakeMacro,
    destroy() {
      if (lfoRaf) cancelAnimationFrame(lfoRaf)
      if (xyRaf) cancelAnimationFrame(xyRaf)
      lfoMap.clear()
      xyPathPlaying = false
      if (floatingShell) floatingShell.remove()
    },
  }
}

if (typeof window !== "undefined") {
  window.ApofeniaVirtualMidi = {
    extractHydraCCs,
    extractP5CCs,
    buildAutoMidiDeck,
    computeBilinearMorph,
    sampleMotionPath,
    formatMappedValue,
    createVirtualMidiUI,
  }
}
