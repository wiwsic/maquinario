// ═══════════════════════════════════════════════════════════════════════════
// src/stage-calibration.js
//
// Calibração de Projetor + Test Grid de Alinhamento (Soundcheck):
//   - Offset X/Y (%), Zoom H/V, Keystone H/V (perspectiva 3D GPU), Flip H/V.
//   - Aplica via transform CSS 3D no container do palco (custo quase zero;
//     quando tudo está no padrão, remove o transform por completo).
//   - Overlay SVG Test Grid (tecla G ou botão no Controller) com mira central,
//     círculo de proporção, grade 16×9 e marcadores de cantos.
//   - Persistido em localStorage (`apofenia:calibration:v1`) e exportável no Show.
// ═══════════════════════════════════════════════════════════════════════════

const STORAGE_KEY = "apofenia:calibration:v1"

export const DEFAULT_CALIBRATION = Object.freeze({
  offsetX: 0,    // -25 .. 25 (%)
  offsetY: 0,    // -25 .. 25 (%)
  scaleX: 1,     // 0.5 .. 1.5
  scaleY: 1,     // 0.5 .. 1.5
  keystoneX: 0,  // -25 .. 25 (deg rotateY)
  keystoneY: 0,  // -25 .. 25 (deg rotateX)
  flipX: false,
  flipY: false,
})

function clamp(v, min, max, fallback) {
  const n = Number(v)
  if (!Number.isFinite(n)) return fallback
  return Math.max(min, Math.min(max, n))
}

function sanitize(raw) {
  const src = raw && typeof raw === "object" ? raw : {}
  return {
    offsetX: clamp(src.offsetX, -25, 25, 0),
    offsetY: clamp(src.offsetY, -25, 25, 0),
    scaleX: clamp(src.scaleX, 0.5, 1.5, 1),
    scaleY: clamp(src.scaleY, 0.5, 1.5, 1),
    keystoneX: clamp(src.keystoneX, -25, 25, 0),
    keystoneY: clamp(src.keystoneY, -25, 25, 0),
    flipX: Boolean(src.flipX),
    flipY: Boolean(src.flipY),
  }
}

export function isCalibrationIdentity(c) {
  return (
    Math.abs(c.offsetX) < 0.001 &&
    Math.abs(c.offsetY) < 0.001 &&
    Math.abs(c.scaleX - 1) < 0.001 &&
    Math.abs(c.scaleY - 1) < 0.001 &&
    Math.abs(c.keystoneX) < 0.001 &&
    Math.abs(c.keystoneY) < 0.001 &&
    !c.flipX &&
    !c.flipY
  )
}

export function buildCalibrationTransform(c) {
  if (isCalibrationIdentity(c)) return ""
  const sx = c.scaleX * (c.flipX ? -1 : 1)
  const sy = c.scaleY * (c.flipY ? -1 : 1)
  const parts = []
  if (Math.abs(c.keystoneX) > 0.001 || Math.abs(c.keystoneY) > 0.001) {
    parts.push("perspective(1200px)")
  }
  if (Math.abs(c.offsetX) > 0.001 || Math.abs(c.offsetY) > 0.001) {
    parts.push(`translate(${c.offsetX.toFixed(2)}%, ${c.offsetY.toFixed(2)}%)`)
  }
  if (Math.abs(c.keystoneY) > 0.001) {
    parts.push(`rotateX(${c.keystoneY.toFixed(2)}deg)`)
  }
  if (Math.abs(c.keystoneX) > 0.001) {
    parts.push(`rotateY(${c.keystoneX.toFixed(2)}deg)`)
  }
  parts.push(`scale(${sx.toFixed(3)}, ${sy.toFixed(3)})`)
  return parts.join(" ")
}

export function createStageCalibration({ mountEl = null } = {}) {
  let state = { ...DEFAULT_CALIBRATION }
  let showGrid = false
  let gridEl = null
  let readoutEl = null

  function load() {
    try {
      const ls = typeof window !== "undefined" ? window.localStorage : null
      if (!ls) return
      const raw = ls.getItem(STORAGE_KEY)
      if (raw) state = sanitize(JSON.parse(raw))
    } catch {}
  }

  function save() {
    try {
      const ls = typeof window !== "undefined" ? window.localStorage : null
      if (ls) ls.setItem(STORAGE_KEY, JSON.stringify(state))
    } catch {}
  }

  function ensureGrid() {
    const host = mountEl || (typeof document !== "undefined" ? document.body : null)
    if (gridEl || typeof document === "undefined" || !host) return
    gridEl = document.createElement("div")
    gridEl.id = "apofenia-calib-grid"
    const pos = mountEl ? "position:absolute; inset:0;" : "position:fixed; inset:0;"
    gridEl.style.cssText =
      `${pos} z-index:9500; pointer-events:none; display:none;` +
      " background:rgba(0,0,0,0.42);"

    // Build crisp 16x9 alignment SVG
    const vLines = []
    for (let i = 1; i < 16; i++) {
      const x = (i * 100) / 16
      const major = i === 8
      vLines.push(
        `<line x1="${x}%" y1="0" x2="${x}%" y2="100%" stroke="${major ? "#2962ff" : "rgba(244,244,240,0.22)"}" stroke-width="${major ? 2 : 1}" />`
      )
    }
    const hLines = []
    for (let j = 1; j < 9; j++) {
      const y = (j * 100) / 9
      const major = j === 4 || j === 5
      hLines.push(
        `<line x1="0" y1="${y}%" x2="100%" y2="${y}%" stroke="${major ? "rgba(41,98,255,0.55)" : "rgba(244,244,240,0.22)"}" stroke-width="1" />`
      )
    }

    const rPos = mountEl ? "position:absolute;" : "position:fixed;"
    gridEl.innerHTML = `
      <svg viewBox="0 0 1600 900" preserveAspectRatio="none" style="width:100%;height:100%;display:block">
        <rect x="2" y="2" width="1596" height="896" fill="none" stroke="#e61c2b" stroke-width="4" />
        <rect x="48" y="27" width="1504" height="846" fill="none" stroke="#f4f4f0" stroke-width="2" stroke-dasharray="10 8" />
        ${vLines.join("")}
        ${hLines.join("")}
        <line x1="0" y1="450" x2="1600" y2="450" stroke="#2962ff" stroke-width="2" />
        <line x1="0" y1="0" x2="1600" y2="900" stroke="rgba(244,244,240,0.2)" stroke-width="1" />
        <line x1="1600" y1="0" x2="0" y2="900" stroke="rgba(244,244,240,0.2)" stroke-width="1" />
        <circle cx="800" cy="450" r="220" fill="none" stroke="#8b3dff" stroke-width="2.5" />
        <circle cx="800" cy="450" r="24" fill="none" stroke="#e61c2b" stroke-width="2.5" />
        <text x="26" y="42" fill="#e61c2b" font-family="monospace" font-size="22" font-weight="900">TL</text>
        <text x="1540" y="42" fill="#e61c2b" font-family="monospace" font-size="22" font-weight="900">TR</text>
        <text x="26" y="882" fill="#e61c2b" font-family="monospace" font-size="22" font-weight="900">BL</text>
        <text x="1540" y="882" fill="#e61c2b" font-family="monospace" font-size="22" font-weight="900">BR</text>
      </svg>
      <div id="apofenia-calib-readout" style="${rPos} left:50%; top:50%; transform:translate(-50%,-50%);
        background:#050505; color:#f4f4f0; border:2px solid #f4f4f0; box-shadow:4px 4px 0 #e61c2b;
        padding:10px 16px; font:12.5px/1.5 monospace; text-align:center; text-transform:uppercase;"></div>
    `
    host.appendChild(gridEl)
    readoutEl = gridEl.querySelector("#apofenia-calib-readout")
  }

  function applyDOM() {
    const target = mountEl || (typeof document !== "undefined" ? document.body : null)
    if (typeof document === "undefined" || !target) return
    const tf = buildCalibrationTransform(state)
    if (tf) {
      if (!mountEl) {
        document.documentElement.style.background = "#000"
        document.documentElement.style.overflow = "hidden"
        target.style.width = "100vw"
        target.style.height = "100vh"
      }
      target.style.transformOrigin = "50% 50%"
      target.style.transform = tf
    } else {
      target.style.transform = ""
      target.style.transformOrigin = ""
    }

    if (showGrid) ensureGrid()
    if (gridEl) {
      gridEl.style.display = showGrid ? "block" : "none"
      if (showGrid && readoutEl) {
        const flip = [state.flipX ? "H" : "", state.flipY ? "V" : ""].filter(Boolean).join("+") || "off"
        readoutEl.innerHTML =
          `<strong>APOFENIA · TEST GRID</strong><br>` +
          `Offset: ${state.offsetX.toFixed(1)}% / ${state.offsetY.toFixed(1)}% · ` +
          `Zoom: ${Math.round(state.scaleX * 100)}% × ${Math.round(state.scaleY * 100)}%<br>` +
          `Keystone: H ${state.keystoneX.toFixed(1)}° / V ${state.keystoneY.toFixed(1)}° · Flip: ${flip}`
      }
    }
  }

  function update(patch) {
    state = sanitize({ ...state, ...(patch || {}) })
    save()
    applyDOM()
    return getState()
  }

  function reset() {
    state = { ...DEFAULT_CALIBRATION }
    save()
    applyDOM()
    return getState()
  }

  function setShowGrid(v) {
    showGrid = Boolean(v)
    applyDOM()
    return showGrid
  }

  function toggleGrid() {
    return setShowGrid(!showGrid)
  }

  function getState() {
    return {
      ...state,
      showGrid,
      isIdentity: isCalibrationIdentity(state),
    }
  }

  function exportConfig() {
    return { ...state }
  }

  function importConfig(cfg) {
    if (!cfg || typeof cfg !== "object") return
    state = sanitize(cfg)
    save()
    applyDOM()
  }

  load()
  applyDOM()

  return {
    get state() { return getState() },
    get showGrid() { return showGrid },
    update,
    reset,
    setShowGrid,
    toggleGrid,
    applyDOM,
    exportConfig,
    importConfig,
  }
}
