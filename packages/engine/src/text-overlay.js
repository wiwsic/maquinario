// ═══════════════════════════════════════════════════════════════════════════
// src/text-overlay.js
//
// Motor de Tipografia Reativa ao Áudio para Palco (Apofenia v2.1):
//   - 8 estilos: pelicula, brutalist, glitch, marquee, outline, kinetic,
//     typewriter, stamp.
//   - 6 cores da paleta estrita (P&B + Vermelho/Vinho/Roxo/Azul — ZERO verde).
//   - 5 blend modes CSS (normal, difference, exclusion, screen, overlay).
//   - 5 animações GPU-only (none, pulse, shake, float, strobe) reativas ao
//     signalBus (`kick` / `energy`), com zero layout thrash.
//   - Auto-fade opcional (0s fixo, 3s, 5s, 8s), controle de opacidade/tracking,
//     quebra de linha com `|`, e sequenciador de presets (◀ / ▶).
//   - Integrado ao Kill All (`Esc` / `Backspace`) e aos Cues (`F1–F8`).
// ═══════════════════════════════════════════════════════════════════════════

const STORAGE_KEY = "apofenia:text-presets:v1"

export const TEXT_STYLES = [
  { id: "pelicula",   label: "Película (Serif)" },
  { id: "brutalist",  label: "Brutalista (Bold)" },
  { id: "glitch",     label: "Glitch (Chroma)" },
  { id: "marquee",    label: "Letreiro (Marquee)" },
  { id: "outline",    label: "Contorno (Stroke)" },
  { id: "kinetic",    label: "Cinético (Wave)" },
  { id: "typewriter", label: "Terminal (Type)" },
  { id: "stamp",      label: "Carimbo (Stamp)" },
]

export const TEXT_COLORS = [
  { id: "white",  label: "Branco",   hex: "#f4f4f0", boxBg: "rgba(5,5,5,0.78)" },
  { id: "red",    label: "Vermelho", hex: "#e61c2b", boxBg: "rgba(5,5,5,0.84)" },
  { id: "wine",   label: "Vinho",    hex: "#b51d3e", boxBg: "rgba(5,5,5,0.84)" },
  { id: "purple", label: "Roxo",     hex: "#8b3dff", boxBg: "rgba(5,5,5,0.84)" },
  { id: "blue",   label: "Azul",     hex: "#2962ff", boxBg: "rgba(5,5,5,0.84)" },
  { id: "black",  label: "Preto",    hex: "#050505", boxBg: "#f4f4f0" },
]

export const TEXT_BLENDS = ["normal", "difference", "exclusion", "screen", "overlay"]
export const TEXT_ANIMS = [
  "pulse",
  "none",
  "shake",
  "float",
  "strobe",
  "kinetic-wave",
  "kinetic-kick",
  "kinetic-stagger",
  "kinetic-slice",
  "kinetic-orbit",
]
export const TEXT_POSITIONS = ["center", "top", "bottom"]

const DEFAULT_PRESETS = ["APOFENIA", "PELÍCULA", "AO VIVO", "SINAL PERDIDO", "FREQUÊNCIA | BRUTA"]

export function createTextOverlay({ signalBus, mountEl = null } = {}) {
  let visible = false
  let text = ""
  let styleId = "pelicula"
  let colorId = "white"
  let blendMode = "normal"
  let anim = "pulse"
  let position = "center"
  let size = 1.0
  let opacity = 0.95
  let tracking = 0.14 // em
  let autoFadeSec = 0 // 0 = stays on until hidden
  let audioReactive = true
  let presets = [...DEFAULT_PRESETS]
  let presetCursor = -1

  // Animation state (pure numeric — zero DOM reads in rAF!)
  let elapsed = 0
  let marqueeX = 100
  let typeProgress = 0
  let lastTypedChars = -1
  let autoFadeRemaining = 0

  let rootEl = null
  let innerEl = null

  function getColorDef() {
    return TEXT_COLORS.find(c => c.id === colorId) || TEXT_COLORS[0]
  }

  function formatDisplayText(raw) {
    // Allow "|" as fast live line-break shorthand for dramatic stacked typography
    return String(raw || "").replace(/\s*\|\s*/g, "\n")
  }

  function loadPresets() {
    try {
      const ls = typeof window !== "undefined" ? window.localStorage : null
      if (!ls) return
      const raw = ls.getItem(STORAGE_KEY)
      if (raw) {
        const parsed = JSON.parse(raw)
        if (Array.isArray(parsed)) {
          presets = parsed.map(x => String(x || "").trim()).filter(Boolean).slice(0, 32)
        }
      }
    } catch {}
  }

  function savePresets() {
    try {
      const ls = typeof window !== "undefined" ? window.localStorage : null
      if (ls) ls.setItem(STORAGE_KEY, JSON.stringify(presets))
    } catch {}
  }

  function ensureDOM() {
    const host = mountEl || (typeof document !== "undefined" ? document.body : null)
    if (rootEl || typeof document === "undefined" || !host) return
    rootEl = document.createElement("div")
    rootEl.id = "apofenia-text-overlay"
    const pos = mountEl ? "position:absolute; inset:0;" : "position:fixed; inset:0;"
    rootEl.style.cssText =
      `${pos} z-index:510; pointer-events:none; display:flex;` +
      " align-items:center; justify-content:center; padding:6% 6%; overflow:hidden;" +
      " container-type:inline-size; opacity:0; transition:opacity 180ms ease; box-sizing:border-box;"
    innerEl = document.createElement("div")
    innerEl.style.cssText =
      "max-width:92%; text-align:center; color:#f4f4f0; will-change:transform,opacity,text-shadow;" +
      " white-space:pre-wrap; word-break:break-word; box-sizing:border-box;"
    rootEl.appendChild(innerEl)
    host.appendChild(rootEl)
  }

  function applyLayout() {
    if (!visible && !rootEl) return
    ensureDOM()
    if (!rootEl || !innerEl) return

    const col = getColorDef()
    const displayTxt = formatDisplayText(text)

    rootEl.style.opacity = visible && displayTxt ? String(opacity) : "0"
    rootEl.style.mixBlendMode = blendMode
    if (position === "top") rootEl.style.alignItems = "flex-start"
    else if (position === "bottom") rootEl.style.alignItems = "flex-end"
    else rootEl.style.alignItems = "center"

    // Pure container-relative sizing (cqi) so typography renders at the EXACT same
    // visual proportion inside a 360px Preview Monitor, a 1080p projector, or a 4K LED wall.
    const baseCqi = Math.max(1.8, Math.min(22, 5.4 * size))
    if (styleId !== "typewriter") {
      innerEl.textContent = displayTxt
    } else if (!visible) {
      innerEl.textContent = ""
    }

    innerEl.style.fontSize = `${baseCqi.toFixed(2)}cqi`
    innerEl.style.whiteSpace = styleId === "marquee" ? "nowrap" : "pre-wrap"
    innerEl.style.maxWidth = styleId === "marquee" ? "none" : "92%"
    innerEl.style.color = col.hex
    innerEl.style.webkitTextStroke = ""
    innerEl.style.border = "none"
    innerEl.style.boxShadow = "none"
    innerEl.style.background = "transparent"
    innerEl.style.padding = "0"
    innerEl.style.letterSpacing = `${tracking.toFixed(2)}em`
    innerEl.style.textTransform = "uppercase"

    if (styleId === "pelicula") {
      innerEl.style.fontFamily = "Georgia, 'Times New Roman', serif"
      innerEl.style.fontWeight = "400"
      innerEl.style.lineHeight = "1.18"
      innerEl.style.textShadow = "0 0.06em 0.36em rgba(0,0,0,0.88)"
    } else if (styleId === "brutalist") {
      innerEl.style.fontFamily = "system-ui, -apple-system, 'Arial Black', sans-serif"
      innerEl.style.fontWeight = "900"
      innerEl.style.lineHeight = "0.94"
      innerEl.style.background = col.boxBg
      innerEl.style.padding = "0.18em 0.38em"
      innerEl.style.borderLeft = `0.12em solid ${colorId === "red" ? "#f4f4f0" : "#e61c2b"}`
      innerEl.style.textShadow = "none"
    } else if (styleId === "glitch") {
      innerEl.style.fontFamily = "'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace"
      innerEl.style.fontWeight = "800"
      innerEl.style.lineHeight = "1.12"
      innerEl.style.textShadow = "-0.05em 0 rgba(230,28,43,0.92), 0.05em 0 rgba(41,98,255,0.92)"
    } else if (styleId === "marquee") {
      innerEl.style.fontFamily = "system-ui, -apple-system, sans-serif"
      innerEl.style.fontWeight = "900"
      innerEl.style.lineHeight = "1.02"
      innerEl.style.background = col.boxBg
      innerEl.style.padding = "0.14em 0.55em"
      innerEl.style.textShadow = "0 0.04em 0.25em rgba(0,0,0,0.9)"
    } else if (styleId === "outline") {
      innerEl.style.fontFamily = "system-ui, -apple-system, 'Arial Black', sans-serif"
      innerEl.style.fontWeight = "900"
      innerEl.style.lineHeight = "0.98"
      innerEl.style.color = "transparent"
      innerEl.style.webkitTextStroke = `0.04em ${col.hex}`
      innerEl.style.textShadow = "0 0 0.32em rgba(0,0,0,0.55)"
    } else if (styleId === "kinetic") {
      innerEl.style.fontFamily = "'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace"
      innerEl.style.fontWeight = "900"
      innerEl.style.lineHeight = "1.06"
      innerEl.style.textShadow = "0 0.06em 0.32em rgba(0,0,0,0.85)"
    } else if (styleId === "typewriter") {
      innerEl.style.fontFamily = "'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace"
      innerEl.style.fontWeight = "700"
      innerEl.style.lineHeight = "1.18"
      innerEl.style.background = col.boxBg
      innerEl.style.padding = "0.2em 0.42em"
      innerEl.style.border = `0.04em solid ${col.hex}`
      innerEl.style.boxShadow = "0.1em 0.1em 0 #e61c2b"
      innerEl.style.textShadow = "none"
    } else if (styleId === "stamp") {
      innerEl.style.fontFamily = "system-ui, -apple-system, 'Arial Black', sans-serif"
      innerEl.style.fontWeight = "900"
      innerEl.style.lineHeight = "0.98"
      innerEl.style.background = col.boxBg
      innerEl.style.padding = "0.18em 0.45em"
      innerEl.style.border = `0.07em solid ${col.hex}`
      innerEl.style.boxShadow = `0.13em 0.13em 0 ${colorId === "red" ? "#2962ff" : "#e61c2b"}`
      innerEl.style.textShadow = "none"
    }

    if (!visible) {
      innerEl.style.transform = ""
    }
  }

  function applyPatch(opts = {}) {
    if (typeof opts.text === "string") text = opts.text
    if (opts.styleId && TEXT_STYLES.some(s => s.id === opts.styleId)) styleId = opts.styleId
    if (opts.colorId && TEXT_COLORS.some(c => c.id === opts.colorId)) colorId = opts.colorId
    if (opts.blendMode && TEXT_BLENDS.includes(opts.blendMode)) blendMode = opts.blendMode
    if (opts.anim && TEXT_ANIMS.includes(opts.anim)) anim = opts.anim
    if (opts.position && TEXT_POSITIONS.includes(opts.position)) position = opts.position
    if (typeof opts.size === "number" && Number.isFinite(opts.size)) {
      size = Math.max(0.4, Math.min(2.6, opts.size))
    }
    if (typeof opts.opacity === "number" && Number.isFinite(opts.opacity)) {
      opacity = Math.max(0.1, Math.min(1, opts.opacity))
    }
    if (typeof opts.tracking === "number" && Number.isFinite(opts.tracking)) {
      tracking = Math.max(-0.06, Math.min(0.45, opts.tracking))
    }
    if (typeof opts.autoFadeSec === "number" && Number.isFinite(opts.autoFadeSec)) {
      autoFadeSec = Math.max(0, Math.min(60, opts.autoFadeSec))
    }
    if (typeof opts.audioReactive === "boolean") audioReactive = opts.audioReactive
  }

  function show(newText, opts = {}) {
    applyPatch(opts)
    if (typeof newText === "string") text = newText
    visible = Boolean(text && text.trim())
    marqueeX = 100
    typeProgress = 0
    lastTypedChars = -1
    autoFadeRemaining = autoFadeSec > 0 ? autoFadeSec : 0
    applyLayout()
    return visible
  }

  function hide() {
    visible = false
    autoFadeRemaining = 0
    applyLayout()
  }

  function update(patch = {}) {
    const prevStyle = styleId
    const prevText = text
    applyPatch(patch)
    if (typeof patch.visible === "boolean") visible = patch.visible && Boolean(text && text.trim())
    if (visible && (styleId !== prevStyle || text !== prevText)) {
      if (styleId === "typewriter") { typeProgress = 0; lastTypedChars = -1 }
      if (styleId === "marquee") marqueeX = 100
    }
    if (typeof patch.autoFadeSec === "number" && visible) {
      autoFadeRemaining = autoFadeSec > 0 ? autoFadeSec : 0
    }
    applyLayout()
  }

  function stepPreset(dir = 1) {
    if (!presets.length) return false
    presetCursor = ((presetCursor + (dir >= 0 ? 1 : -1)) % presets.length + presets.length) % presets.length
    return show(presets[presetCursor])
  }

  function addPreset(phrase) {
    const clean = String(phrase || "").trim()
    if (!clean) return false
    if (!presets.includes(clean)) {
      presets.push(clean)
      if (presets.length > 32) presets.shift()
      savePresets()
    }
    return true
  }

  function removePreset(idx) {
    if (idx < 0 || idx >= presets.length) return false
    presets.splice(idx, 1)
    if (presetCursor >= presets.length) presetCursor = presets.length - 1
    savePresets()
    return true
  }

  function setPresets(list) {
    if (!Array.isArray(list)) return
    presets = list.map(x => String(x || "").trim()).filter(Boolean).slice(0, 32)
    presetCursor = -1
    savePresets()
  }

  function tick(dtMs) {
    if (!visible || !innerEl) return
    const dt = Math.min(0.05, Math.max(0.001, (dtMs || 16.67) / 1000))
    elapsed += dt

    // Auto-fade countdown (optional)
    if (autoFadeRemaining > 0) {
      autoFadeRemaining -= dt
      if (autoFadeRemaining <= 0) {
        hide()
        return
      }
    }

    const kick = audioReactive && signalBus ? (signalBus.v("kick") || 0) : 0
    const energy = audioReactive && signalBus ? (signalBus.v("energy") || 0) : 0
    const col = getColorDef()

    // Base animation offset / scale / rotation (container-relative cqi so Preview === Projection!)
    let txCqi = 0
    let tyCqi = 0
    let rotDeg = styleId === "stamp" ? -2.2 : 0
    let sc = anim === "none" ? 1 : 1 + kick * 0.12

    if (anim === "shake") {
      const mag = (0.35 + kick * 1.4 + energy * 0.5) * 0.65
      txCqi += Math.sin(elapsed * 58) * mag
      tyCqi += Math.cos(elapsed * 71) * mag * 0.6
      rotDeg += Math.sin(elapsed * 43) * (1.2 + kick * 3.2)
    } else if (anim === "float") {
      tyCqi += Math.sin(elapsed * 2.1) * (0.9 + energy * 1.05)
      rotDeg += Math.cos(elapsed * 1.3) * (1.8 + energy * 2.4)
    } else if (anim === "strobe") {
      const on = Math.floor(elapsed * (10 + kick * 14)) % 2 === 0
      rootEl.style.opacity = on ? String(opacity) : "0.08"
    } else if (rootEl) {
      rootEl.style.opacity = String(opacity)
    }

    if (styleId === "marquee") {
      // Translate by percentage of own width + viewport so even long phrases scroll cleanly off-screen
      const speed = 28 * (1 + energy * 0.85)
      marqueeX -= dt * speed
      if (marqueeX < -115) marqueeX = 115
      innerEl.style.transform = `translate3d(${marqueeX.toFixed(2)}%, ${tyCqi.toFixed(2)}cqi, 0) scale(${sc.toFixed(3)})`
    } else if (styleId === "glitch") {
      const jx = audioReactive && kick > 0.3 ? Math.sin(elapsed * 77) * kick * 0.7 : 0
      const splitEm = (0.03 + energy * 0.14 + kick * 0.12).toFixed(3)
      const glowEm = (0.12 + energy * 0.3).toFixed(3)
      innerEl.style.transform = `translate3d(${(txCqi + jx).toFixed(2)}cqi, ${tyCqi.toFixed(2)}cqi, 0) rotate(${rotDeg.toFixed(2)}deg) scale(${sc.toFixed(3)})`
      innerEl.style.textShadow =
        `-${splitEm}em 0 rgba(230,28,43,0.94), ${splitEm}em 0 rgba(41,98,255,0.94), 0 0 ${glowEm}em rgba(244,244,240,0.35)`
    } else if (styleId === "outline") {
      // Flash solid fill on hard kick peaks!
      innerEl.style.color = audioReactive && kick > 0.58 ? col.hex : "transparent"
      innerEl.style.transform = `translate3d(${txCqi.toFixed(2)}cqi, ${tyCqi.toFixed(2)}cqi, 0) rotate(${rotDeg.toFixed(2)}deg) scale(${sc.toFixed(3)})`
    } else if (styleId === "kinetic") {
      const skew = Math.sin(elapsed * 3.4) * (4 + energy * 9)
      const tilt = Math.cos(elapsed * 2.2) * (1.5 + kick * 4.5)
      innerEl.style.transform =
        `translate3d(${txCqi.toFixed(2)}cqi, ${tyCqi.toFixed(2)}cqi, 0) rotate(${(rotDeg + tilt).toFixed(2)}deg) skewX(${skew.toFixed(2)}deg) scale(${sc.toFixed(3)})`
    } else if (styleId === "typewriter") {
      const full = formatDisplayText(text)
      const charsPerSec = 18 + energy * 16
      typeProgress = Math.min(full.length, typeProgress + dt * charsPerSec)
      const count = Math.floor(typeProgress)
      const cursorOn = Math.floor(elapsed * 4) % 2 === 0
      const rendered = full.slice(0, count) + (cursorOn ? "█" : " ")
      if (count !== lastTypedChars || rendered !== innerEl.textContent) {
        lastTypedChars = count
        innerEl.textContent = rendered
      }
      innerEl.style.transform = `translate3d(${txCqi.toFixed(2)}cqi, ${tyCqi.toFixed(2)}cqi, 0) rotate(${rotDeg.toFixed(2)}deg) scale(${sc.toFixed(3)})`
    } else {
      innerEl.style.transform = `translate3d(${txCqi.toFixed(2)}cqi, ${tyCqi.toFixed(2)}cqi, 0) rotate(${rotDeg.toFixed(2)}deg) scale(${sc.toFixed(3)})`
    }
  }

  function getState() {
    return {
      visible,
      text,
      styleId,
      colorId,
      blendMode,
      anim,
      position,
      size,
      opacity,
      tracking,
      autoFadeSec,
      audioReactive,
      presets: [...presets],
    }
  }

  loadPresets()

  return {
    styles: TEXT_STYLES,
    colors: TEXT_COLORS,
    blends: TEXT_BLENDS,
    anims: TEXT_ANIMS,
    get visible() { return visible },
    get text() { return text },
    get styleId() { return styleId },
    get colorId() { return colorId },
    get blendMode() { return blendMode },
    get anim() { return anim },
    get presets() { return [...presets] },
    show,
    hide,
    update,
    stepPreset,
    tick,
    addPreset,
    removePreset,
    setPresets,
    getState,
    destroy() {
      if (rootEl && rootEl.parentNode) rootEl.parentNode.removeChild(rootEl)
      rootEl = null
      innerEl = null
    },
  }
}
