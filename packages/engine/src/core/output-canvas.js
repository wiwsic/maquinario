// ═══════════════════════════════════════════════════════════════════════════
// src/core/output-canvas.js
//
// Resolução Canônica de Projeção & Equivalência do Preview do Apofenia.
//
// Separa:
//   1. Resolução-alvo da Projeção (`targetW × targetH`): Auto (janela do
//      projetor), HD (1280×720), Full HD (1920×1080), QHD, 4K UHD, 16:10,
//      4:3, 1:1, 9:16, 21:9 ou Personalizado (W×H).
//   2. Equivalência no Preview (`previewMatch`):
//      - "proportional": mesma proporção exata da projeção, escalado de forma
//        leve pelo preset do Preview (ECO/30P/60P) para poupar GPU.
//      - "exact": renderiza o Preview na resolução EXATA da projeção (1:1 em
//        shaders, dither, strokes p5, Hydra e Three.js 3D).
//   3. Enquadramento (`fitMode`): "contain" (1:1 sem corte) ou "cover".
// ═══════════════════════════════════════════════════════════════════════════

export const OUTPUT_CANVAS_STORAGE_KEY = "apofenia:output-canvas:v1"

export const OUTPUT_CANVAS_PRESETS = [
  { id: "auto",      label: "Auto (Tela Projeção)",   shortLabel: "Auto",  width: 0,    height: 0,    aspect: "Auto"  },
  { id: "720p",      label: "HD · 1280×720 (16:9)",   shortLabel: "720p",  width: 1280, height: 720,  aspect: "16:9"  },
  { id: "1080p",     label: "Full HD · 1920×1080",    shortLabel: "1080p", width: 1920, height: 1080, aspect: "16:9"  },
  { id: "1440p",     label: "QHD · 2560×1440",        shortLabel: "1440p", width: 2560, height: 1440, aspect: "16:9"  },
  { id: "4k",        label: "4K UHD · 3840×2160",     shortLabel: "4K",    width: 3840, height: 2160, aspect: "16:9"  },
  { id: "wxga",      label: "Proj 16:10 · 1280×800",  shortLabel: "16:10", width: 1280, height: 800,  aspect: "16:10" },
  { id: "wuxga",     label: "Proj 16:10 · 1920×1200", shortLabel: "1200p", width: 1920, height: 1200, aspect: "16:10" },
  { id: "xga",       label: "Proj 4:3 · 1024×768",    shortLabel: "4:3",   width: 1024, height: 768,  aspect: "4:3"   },
  { id: "square",    label: "LED 1:1 · 1080×1080",    shortLabel: "1:1",   width: 1080, height: 1080, aspect: "1:1"   },
  { id: "vertical",  label: "Vertical · 1080×1920",   shortLabel: "9:16",  width: 1080, height: 1920, aspect: "9:16"  },
  { id: "ultrawide", label: "Ultra-Wide · 2560×1080", shortLabel: "21:9",  width: 2560, height: 1080, aspect: "21:9"  },
  { id: "custom",    label: "Personalizado (W×H)",    shortLabel: "W×H",   width: 1920, height: 1080, aspect: "Custom"},
]

const PRESET_MAP = new Map(OUTPUT_CANVAS_PRESETS.map(p => [p.id, p]))

export function clampEvenDim(v, lo = 256, hi = 4096) {
  const n = Math.round(Number(v) || 0)
  const clamped = Math.max(lo, Math.min(hi, n))
  return Math.max(lo, Math.round(clamped / 2) * 2)
}

export function normalizeOutputCanvasConfig(raw = {}, prev = null) {
  const base = prev || {
    preset: "auto",
    width: 1920,
    height: 1080,
    fitMode: "contain",
    previewMatch: "proportional",
    lastProjectorW: 0,
    lastProjectorH: 0,
  }
  const src = raw && typeof raw === "object" ? raw : {}
  const preset = typeof src.preset === "string" && PRESET_MAP.has(src.preset) ? src.preset : base.preset
  const pDef = PRESET_MAP.get(preset)
  let width = base.width
  let height = base.height
  if (preset === "custom") {
    width = clampEvenDim(src.width !== undefined ? src.width : base.width)
    height = clampEvenDim(src.height !== undefined ? src.height : base.height)
  } else if (pDef && pDef.width > 0 && pDef.height > 0) {
    width = pDef.width
    height = pDef.height
  }
  const fitMode = src.fitMode === "cover" ? "cover" : src.fitMode === "contain" ? "contain" : base.fitMode
  const previewMatch =
    src.previewMatch === "exact"
      ? "exact"
      : src.previewMatch === "proportional"
        ? "proportional"
        : base.previewMatch
  const lastProjectorW =
    typeof src.lastProjectorW === "number" && src.lastProjectorW >= 64
      ? Math.round(src.lastProjectorW)
      : base.lastProjectorW || 0
  const lastProjectorH =
    typeof src.lastProjectorH === "number" && src.lastProjectorH >= 64
      ? Math.round(src.lastProjectorH)
      : base.lastProjectorH || 0

  return { preset, width, height, fitMode, previewMatch, lastProjectorW, lastProjectorH }
}

export function formatAspectLabel(w, h) {
  if (!w || !h) return "16:9"
  const r = w / h
  if (Math.abs(r - 16 / 9) < 0.03) return "16:9"
  if (Math.abs(r - 16 / 10) < 0.03) return "16:10"
  if (Math.abs(r - 4 / 3) < 0.03) return "4:3"
  if (Math.abs(r - 1) < 0.03) return "1:1"
  if (Math.abs(r - 9 / 16) < 0.03) return "9:16"
  if (Math.abs(r - 21 / 9) < 0.06) return "21:9"
  return `${r.toFixed(2)}:1`
}

export function computeStageDimensions({
  outputCanvas,
  isStationHost = false,
  viewportW = 1280,
  viewportH = 720,
  renderScale = 1.0,
  liveScaleOverride = null,
  previewScaleCap = null,
  maxTextureSize = 4096,
  isPhysarum = false,
} = {}) {
  const cfg = normalizeOutputCanvasConfig(outputCanvas)
  const maxTex = Math.max(1024, Math.min(8192, Number(maxTextureSize) || 4096))

  // 1. Canonical target projection canvas resolution
  let targetW
  let targetH
  if (cfg.preset === "auto") {
    if (isStationHost) {
      targetW = cfg.lastProjectorW > 0 ? cfg.lastProjectorW : 1280
      targetH = cfg.lastProjectorH > 0 ? cfg.lastProjectorH : 720
    } else {
      targetW = Math.max(256, Math.round(viewportW || 1280))
      targetH = Math.max(256, Math.round(viewportH || 720))
    }
  } else {
    targetW = cfg.width
    targetH = cfg.height
  }

  // Respect WebGL MAX_TEXTURE_SIZE while strictly preserving aspect ratio
  const maxTargetEdge = Math.max(targetW, targetH)
  if (maxTargetEdge > maxTex) {
    const k = maxTex / maxTargetEdge
    targetW = clampEvenDim(targetW * k, 64, maxTex)
    targetH = clampEvenDim(targetH * k, 64, maxTex)
  }

  // 2. Actual render dimensions (GPU fill-rate + Physarum biology safety)
  let effScale = 1.0
  let w = targetW
  let h = targetH

  if (isStationHost) {
    if (cfg.previewMatch === "exact") {
      // Exact 1:1 equivalence with projection target (shaders/dither/strokes match pixel-for-pixel)
      effScale = liveScaleOverride !== null ? Math.max(0.25, Math.min(1.0, liveScaleOverride)) : 1.0
      w = clampEvenDim(targetW * effScale, 64, maxTex)
      h = clampEvenDim(targetH * effScale, 64, maxTex)
    } else {
      // Proportional preview: exact same aspect ratio, capped by preview preset fill-rate
      const baseScale = liveScaleOverride !== null ? liveScaleOverride : renderScale
      let capScale = Math.max(0.25, Math.min(1.0, Number(baseScale) || 0.65))
      if (typeof previewScaleCap === "number" && previewScaleCap > 0) {
        // Keep proportional preview crisp & lightweight even when target is 4K:
        // scale cap maps against a 1280px reference long edge.
        const maxPreviewLongEdge = Math.max(320, Math.round(1280 * previewScaleCap))
        const edgeRatio = maxPreviewLongEdge / Math.max(1, Math.max(targetW, targetH))
        capScale = Math.min(1.0, edgeRatio, capScale)
      }
      effScale = Math.max(0.15, Math.min(1.0, capScale))
      w = clampEvenDim(targetW * effScale, 64, maxTex)
      h = clampEvenDim(targetH * effScale, 64, maxTex)
    }
  } else {
    // External Projection / Stage output window:
    // - Fixed resolutions (720p, 1080p, 16:10, 4K...) render at crisp 100% unless user overrides scale.
    // - Auto (Tela Cheia) respects the set's GPU renderScale (default 0.65× -> 2.37× less fill-rate
    //   for smooth 120-165 FPS on FullHD/QHD projectors; user can dial 100% anytime in Master panel).
    const defaultProjScale = cfg.preset === "auto" ? (Number(renderScale) || 0.65) : 1.0
    const wantScale = liveScaleOverride !== null ? liveScaleOverride : defaultProjScale
    effScale = Math.max(0.25, Math.min(1.0, Number(wantScale) || 1.0))
    w = clampEvenDim(targetW * effScale, 64, maxTex)
    h = clampEvenDim(targetH * effScale, 64, maxTex)
  }

  // 3. Physarum HalfFloat trail simulation cap (preserves exact target aspect ratio,
  //    keeps agent sensing & VRAM safe even if output target is 4K!)
  if (isPhysarum) {
    const maxPhysEdge = isStationHost && cfg.previewMatch !== "exact" ? 960 : 1440
    const curEdge = Math.max(w, h)
    if (curEdge > maxPhysEdge) {
      const k = maxPhysEdge / curEdge
      w = clampEvenDim(w * k, 128, maxPhysEdge)
      h = clampEvenDim(h * k, 128, maxPhysEdge)
    }
  }

  return {
    w,
    h,
    targetW,
    targetH,
    scale: effScale,
    aspect: targetW / Math.max(1, targetH),
    aspectLabel: formatAspectLabel(targetW, targetH),
    isExactMatch: w === targetW && h === targetH,
    preset: cfg.preset,
    fitMode: cfg.fitMode,
    previewMatch: cfg.previewMatch,
  }
}
