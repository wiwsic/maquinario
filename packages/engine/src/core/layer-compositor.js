// ═══════════════════════════════════════════════════════════════════════════
// src/core/layer-compositor.js
//
// Compositor Unificado de Camadas GPU do Apofenia (WebGL GLSL + 2D Sources):
//   - Funciona sobre QUALQUER motor base (Hydra, p5.js, Three.js 3D, Physarum,
//     Câmera ou Base Preta / Só Camadas).
//   - 5 tipos de camada unificados: `video`, `image`, `gif` (multi-frame via
//     ImageDecoder), `camera` (feed UVC ao vivo compartilhado ou dedicado) e
//     `text` (tipografia reativa com 8 estilos + animações).
//   - Dois bancos independentes e explícitos:
//       * `sceneLayers`  — pertencem à cena ativa (salvos com a cena + sessão)
//       * `globalLayers` — banco independente com interruptor `globalEnabled`
//         (ON/OFF) e promoção explícita `promoteSceneLayersToGlobal()`.
//   - Passagem Pré-FX (entra nos shaders da cena + Master) e Pós-FX (acima dos
//     shaders) em ping-pong GPU, com 9 Blend Modes GLSL + Modulação espacial
//     (Warp/Displace, Máscara Luma, Recorte Escuro e Recorte Claro).
// ═══════════════════════════════════════════════════════════════════════════
import * as THREE from "three"
import { normalizeVisionMlEffect } from "./vision-ml.js"
import { buildLayerCssFilter, detectMediaKind } from "../sources/media-adapter.js"
import { TEXT_STYLES, TEXT_COLORS, TEXT_ANIMS } from "../text-overlay.js"
import { LAYER_COMP_VERT, LAYER_COMP_FRAG } from "./layer-blend-shader.js"

const GLOBAL_LAYERS_STORAGE_KEY = "apofenia:global-layers:v1"

export const LAYER_BLEND_MODES = [
  { id: "normal",     label: "Normal",     idx: 0 },
  { id: "screen",     label: "Screen",     idx: 1 },
  { id: "add",        label: "Add (Soma)", idx: 2 },
  { id: "lighten",    label: "Lighten",    idx: 3 },
  { id: "multiply",   label: "Multiply",   idx: 4 },
  { id: "overlay",    label: "Overlay",    idx: 5 },
  { id: "difference", label: "Difference", idx: 6 },
  { id: "exclusion",  label: "Exclusion",  idx: 7 },
  { id: "hard-light", label: "Hard Light", idx: 8 },
  { id: "darken",     label: "Darken",     idx: 9 },
]

export const LAYER_MODULATE_MODES = [
  { id: "none",         label: "Off (Só Blend)",       idx: 0  },
  { id: "displace",     label: "Modulate · Warp XY",   idx: 1  },
  { id: "mod-scale",    label: "Modulate · Scale",     idx: 5  },
  { id: "mod-rotate",   label: "Modulate · Rotate",    idx: 6  },
  { id: "mod-pixelate", label: "Modulate · Pixelate",  idx: 7  },
  { id: "mod-kaleid",   label: "Modulate · Kaleid",    idx: 8  },
  { id: "mod-hue",      label: "Modulate · Hue / RGB", idx: 9  },
  { id: "mod-scroll",   label: "Modulate · Scroll XY", idx: 10 },
  { id: "mod-repeat",   label: "Modulate · Repeat",    idx: 11 },
  { id: "mask-luma",    label: "Máscara Luma",         idx: 2  },
  { id: "key-dark",     label: "Recorte Escuro",       idx: 3  },
  { id: "key-light",    label: "Recorte Claro",        idx: 4  },
]

export const LAYER_FIT_MODES = [
  { id: "cover",   label: "Preencher (Cover)" },
  { id: "contain", label: "Inteiro (Contain)" },
  { id: "stretch", label: "Esticar (Stretch)" },
]

export const LAYER_TEXT_FONTS = [
  { id: "auto",             label: "Auto (do Estilo)",          category: "Padrão",     family: "",                                                              weight: "700", allCaps: true  },
  { id: "anton",            label: "Anton · Poster Impacto",    category: "Poster",     family: "'Anton', Impact, 'Arial Black', sans-serif",                    weight: "400", allCaps: true  },
  { id: "bebas",            label: "Bebas Neue · Cinema",       category: "Poster",     family: "'Bebas Neue', Impact, 'Arial Narrow', sans-serif",              weight: "400", allCaps: true  },
  { id: "syne",             label: "Syne · Avant-Garde",        category: "Poster",     family: "'Syne', 'Arial Black', sans-serif",                             weight: "800", allCaps: false },
  { id: "bungee-shade",     label: "Bungee Shade · Letreiro",   category: "Poster",     family: "'Bungee Shade', Impact, sans-serif",                            weight: "400", allCaps: true  },
  { id: "space-grotesk",    label: "Space Grotesk · Neo-Club",  category: "Poster",     family: "'Space Grotesk', system-ui, sans-serif",                        weight: "700", allCaps: false },
  { id: "unifraktur",       label: "Unifraktur · Gótica Metal", category: "Gótica",     family: "'UnifrakturMaguntia', Georgia, serif",                          weight: "400", allCaps: false },
  { id: "pirata",           label: "Pirata One · Blackletter",  category: "Gótica",     family: "'Pirata One', Georgia, serif",                                  weight: "400", allCaps: false },
  { id: "metal-mania",      label: "Metal Mania · Heavy",       category: "Gótica",     family: "'Metal Mania', Impact, serif",                                  weight: "400", allCaps: true  },
  { id: "permanent-marker", label: "Permanent Marker · Punk",   category: "Expressiva", family: "'Permanent Marker', cursive, sans-serif",                       weight: "400", allCaps: false },
  { id: "rubik-glitch",     label: "Rubik Glitch · Distorcida", category: "Cyber",      family: "'Rubik Glitch', Impact, monospace",                             weight: "400", allCaps: true  },
  { id: "orbitron",         label: "Orbitron · Sci-Fi HUD",     category: "Cyber",      family: "'Orbitron', system-ui, sans-serif",                             weight: "800", allCaps: true  },
  { id: "audiowide",        label: "Audiowide · Techno",        category: "Cyber",      family: "'Audiowide', system-ui, sans-serif",                            weight: "400", allCaps: true  },
  { id: "silkscreen",       label: "Silkscreen · Pixel 8-Bit",  category: "Pixel",      family: "'Silkscreen', monospace",                                       weight: "700", allCaps: true  },
  { id: "press-start",      label: "Press Start 2P · Arcade",   category: "Pixel",      family: "'Press Start 2P', monospace",                                   weight: "400", allCaps: true  },
  { id: "vt323",            label: "VT323 · CRT Fósforo",       category: "Mono",       family: "'VT323', ui-monospace, monospace",                              weight: "400", allCaps: true  },
  { id: "jetbrains",        label: "JetBrains Mono · Código",   category: "Mono",       family: "'JetBrains Mono', ui-monospace, Menlo, monospace",              weight: "700", allCaps: false },
  { id: "special-elite",    label: "Special Elite · Zine",      category: "Mono",       family: "'Special Elite', 'Courier New', monospace",                     weight: "400", allCaps: false },
  { id: "instrument-serif", label: "Instrument Serif · Galeria",category: "Editorial",  family: "'Instrument Serif', Georgia, serif",                            weight: "400", allCaps: false },
  { id: "playfair",         label: "Playfair Display · Clássica",category: "Editorial", family: "'Playfair Display', Georgia, 'Times New Roman', serif",         weight: "700", allCaps: false },
  { id: "cinzel",           label: "Cinzel · Monumental",       category: "Editorial",  family: "'Cinzel', Georgia, serif",                                      weight: "700", allCaps: true  },
  { id: "abril",            label: "Abril Fatface · Didone",    category: "Editorial",  family: "'Abril Fatface', Georgia, serif",                               weight: "400", allCaps: false },
  { id: "cormorant",        label: "Cormorant · Poética",       category: "Editorial",  family: "'Cormorant Garamond', Georgia, serif",                          weight: "600", allCaps: false },
]

export const STAGE_GOOGLE_FONTS_URL =
  "https://fonts.googleapis.com/css2?family=Abril+Fatface&family=Anton&family=Audiowide&family=Bebas+Neue&family=Bungee+Shade&family=Cinzel:wght@700&family=Cormorant+Garamond:ital,wght@0,600;1,600&family=Instrument+Serif:ital@0;1&family=JetBrains+Mono:wght@400;600;700&family=Metal+Mania&family=Orbitron:wght@700;800&family=Permanent+Marker&family=Pirata+One&family=Playfair+Display:ital,wght@0,700;1,700&family=Press+Start+2P&family=Rubik+Glitch&family=Silkscreen:wght@400;700&family=Space+Grotesk:wght@600;700&family=Special+Elite&family=Syne:wght@700;800&family=UnifrakturMaguntia&family=VT323&display=swap"

const TEXT_FONT_MAP = new Map(LAYER_TEXT_FONTS.map(f => [f.id, f]))

export function ensureStageFontsLoaded() {
  if (typeof document === "undefined" || !document.head) return
  if (document.getElementById("apofenia-stage-fonts")) return
  try {
    const link = document.createElement("link")
    link.id = "apofenia-stage-fonts"
    link.rel = "stylesheet"
    link.href = STAGE_GOOGLE_FONTS_URL
    document.head.appendChild(link)
  } catch {}
}

const BLEND_IDX_MAP = new Map(LAYER_BLEND_MODES.map(b => [b.id, b.idx]))
BLEND_IDX_MAP.set("source-over", 0) // legacy alias from media-adapter
const MOD_IDX_MAP = new Map(LAYER_MODULATE_MODES.map(m => [m.id, m.idx]))
const VALID_FITS = new Set(LAYER_FIT_MODES.map(f => f.id))
const VALID_TEXT_STYLES = new Set(TEXT_STYLES.map(s => s.id))
const VALID_TEXT_COLORS = new Set(TEXT_COLORS.map(c => c.id))
const VALID_TEXT_ANIMS = new Set(TEXT_ANIMS)
const VALID_TEXT_FONTS = new Set(LAYER_TEXT_FONTS.map(f => f.id))

function clampNum(v, def, lo, hi) {
  const n = Number(v)
  return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : def
}

export function normalizeBlendMode(raw) {
  const s = String(raw || "normal").toLowerCase()
  if (s === "source-over") return "normal"
  return BLEND_IDX_MAP.has(s) ? s : "normal"
}

export function normalizeUnifiedLayer(raw = {}, idx = 0) {
  const src = String(raw.src || "").trim()
  let kind = String(raw.kind || "").toLowerCase()
  if (!["video", "image", "gif", "camera", "text"].includes(kind)) {
    kind = src ? detectMediaKind(src, raw.mimeType) : "image"
  }
  const defaultStage = kind === "text" ? "post" : "pre"
  const stage = raw.stage === "post" ? "post" : raw.stage === "pre" ? "pre" : defaultStage
  const defaultFit = kind === "gif" || kind === "text" ? "contain" : "cover"

  let defaultName = `Camada ${idx + 1}`
  if (kind === "camera") defaultName = "Câmera Ao Vivo"
  else if (kind === "text") defaultName = String(raw.text || "APOFENIA").slice(0, 24) || "Texto"
  else if (src) {
    try { defaultName = decodeURIComponent(src.split("/").pop().split("?")[0]) } catch { defaultName = src }
  }
  const name = String(raw.name || defaultName).trim() || defaultName

  return {
    id: String(raw.id || `lyr-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`),
    kind,
    name,
    src,
    stage,
    visible: raw.visible !== false,
    opacity: clampNum(raw.opacity, 1.0, 0, 1),
    blendMode: normalizeBlendMode(raw.blendMode),
    modulateMode: MOD_IDX_MAP.has(raw.modulateMode) ? raw.modulateMode : "none",
    modulateAmt: clampNum(raw.modulateAmt, raw.modulateMode === "displace" ? 0.35 : 0.25, 0, 2.0),
    modulateOnly: Boolean(raw.modulateOnly),
    keyThreshold: clampNum(raw.keyThreshold, 0.18, 0, 1),
    fit: VALID_FITS.has(raw.fit) ? raw.fit : defaultFit,
    scale: clampNum(raw.scale, 1.0, 0.05, 5.0),
    x: clampNum(raw.x, 0, -150, 150),
    y: clampNum(raw.y, 0, -150, 150),
    rotation: clampNum(raw.rotation, 0, -180, 180),
    flipX: Boolean(raw.flipX),
    flipY: Boolean(raw.flipY),
    // Video/GIF playback
    speed: clampNum(raw.speed, 1.0, 0.1, 3.0),
    loop: raw.loop !== false,
    playing: raw.playing !== false,
    // Per-layer color filters (neutral by default)
    brightness: clampNum(raw.brightness, 1.0, 0.0, 2.5),
    contrast: clampNum(raw.contrast, 1.0, 0.0, 3.0),
    saturation: clampNum(raw.saturation, 1.0, 0.0, 3.0),
    hue: clampNum(raw.hue, 0, -180, 180),
    blur: clampNum(raw.blur, 0, 0, 20),
    invert: clampNum(raw.invert, 0, 0, 1),
    sepia: clampNum(raw.sepia, 0, 0, 1),
    // Camera-specific + Machine Learning (100% lazy; neutral "none" by default)
    cameraDeviceId: String(raw.cameraDeviceId || ""),
    mlEffect: normalizeVisionMlEffect(raw.mlEffect),
    mlP1: raw.mlP1 !== undefined && raw.mlP1 !== null && raw.mlP1 !== "" ? Number(raw.mlP1) : null,
    mlP2: raw.mlP2 !== undefined && raw.mlP2 !== null && raw.mlP2 !== "" ? Number(raw.mlP2) : null,
    mlP3: raw.mlP3 !== undefined && raw.mlP3 !== null && raw.mlP3 !== "" ? Number(raw.mlP3) : null,
    mlBoostLight: Boolean(raw.mlBoostLight),
    // Text-specific
    text: String(raw.text !== undefined ? raw.text : (kind === "text" ? "APOFENIA" : "")),
    textFont: VALID_TEXT_FONTS.has(raw.textFont) ? raw.textFont : "auto",
    textStyle: VALID_TEXT_STYLES.has(raw.textStyle) ? raw.textStyle : "pelicula",
    textColor: VALID_TEXT_COLORS.has(raw.textColor) ? raw.textColor : "white",
    textAnim: VALID_TEXT_ANIMS.has(raw.textAnim) ? raw.textAnim : "none",
    textSize: clampNum(raw.textSize, 1.0, 0.3, 3.0),
    textTracking: clampNum(raw.textTracking, 0.08, -0.05, 0.6),
    textAudioReactive: raw.textAudioReactive !== false,
  }
}

const COMP_VERT = LAYER_COMP_VERT
const COMP_FRAG = LAYER_COMP_FRAG

export function createLayerCompositor({
  renderer = null,
  signalBus = null,
  cameraAdapter = null,
  visionML = null,
  getDimensions = () => ({ w: 1280, h: 720 }),
  resolveUrl = null,
  resolveAssetUrl = null,
  onStateChange = null,
} = {}) {
  const _resolveUrl = typeof resolveUrl === "function"
    ? resolveUrl
    : (typeof resolveAssetUrl === "function" ? resolveAssetUrl : (s => s))
  let sceneLayers = []
  let globalLayers = []
  let globalEnabled = false

  // Per-layer runtimes keyed by layer.id (shared cleanly across both banks)
  const runtimes = new Map()
  let compA = null
  let compB = null
  let compW = 0
  let compH = 0
  let compMat = null
  let compScene = null
  let compCam = null
  let elapsedSec = 0

  function loadGlobalFromStorage() {
    try {
      if (typeof window === "undefined" || !window.localStorage) return
      const raw = window.localStorage.getItem(GLOBAL_LAYERS_STORAGE_KEY)
      if (!raw) return
      const parsed = JSON.parse(raw)
      if (parsed && typeof parsed === "object") {
        globalEnabled = Boolean(parsed.enabled)
        if (Array.isArray(parsed.layers)) {
          globalLayers = parsed.layers.map((l, i) => normalizeUnifiedLayer(l, i))
        }
      }
    } catch {}
  }

  function persistGlobalToStorage() {
    try {
      if (typeof window === "undefined" || !window.localStorage) return
      window.localStorage.setItem(
        GLOBAL_LAYERS_STORAGE_KEY,
        JSON.stringify({ enabled: globalEnabled, layers: globalLayers })
      )
    } catch {}
  }

  loadGlobalFromStorage()

  function getBank(scope = "scene") {
    return scope === "global" ? globalLayers : sceneLayers
  }

  function setBank(scope, arr) {
    if (scope === "global") {
      globalLayers = arr
      persistGlobalToStorage()
    } else {
      sceneLayers = arr
    }
  }

  function resolveMediaSrc(src) {
    if (!src) return ""
    if (/^(https?:|blob:|data:|\/)/i.test(src)) return src
    return typeof _resolveUrl === "function" ? _resolveUrl(src) : src
  }

  function ensureGpuPipeline(w, h) {
    if (!renderer) return false
    const W = Math.max(64, Math.round(w || 640))
    const H = Math.max(64, Math.round(h || 360))
    if (!compMat) {
      compCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1)
      compScene = new THREE.Scene()
      compMat = new THREE.ShaderMaterial({
        vertexShader: COMP_VERT,
        fragmentShader: COMP_FRAG,
        depthTest: false,
        depthWrite: false,
        uniforms: {
          uBase:        { value: null },
          uLayer:       { value: null },
          uTexel:       { value: new THREE.Vector2(1 / W, 1 / H) },
          uOpacity:     { value: 1.0 },
          uBlendMode:   { value: 0 },
          uModMode:     { value: 0 },
          uModAmt:      { value: 0.0 },
          uModOnly:     { value: 0.0 },
          uKeyThresh:   { value: 0.18 },
          uOffsetScale: { value: new THREE.Vector4(0, 0, 1, 0) },
          uFlip:        { value: new THREE.Vector2(0, 0) },
          uColorGrade1: { value: new THREE.Vector4(1, 1, 1, 0) },
          uColorGrade2: { value: new THREE.Vector4(0, 0, 0, 0) },
          uTintColor:   { value: new THREE.Vector3(0.87, 0.69, 0.42) },
        },
      })
      compScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), compMat))
    }
    if (!compA || compW !== W || compH !== H) {
      if (compA) compA.dispose()
      if (compB) compB.dispose()
      const opts = {
        minFilter: THREE.LinearFilter,
        magFilter: THREE.LinearFilter,
        format: THREE.RGBAFormat,
        type: THREE.UnsignedByteType,
        depthBuffer: false,
        stencilBuffer: false,
      }
      compA = new THREE.WebGLRenderTarget(W, H, opts)
      compB = new THREE.WebGLRenderTarget(W, H, opts)
      compW = W
      compH = H
      compMat.uniforms.uTexel.value.set(1 / W, 1 / H)
    }
    return true
  }

  function disposeRuntime(rt) {
    if (!rt) return
    rt.disposed = true
    if (rt.texture) {
      try { rt.texture.dispose() } catch {}
      rt.texture = null
    }
    if (rt.videoEl) {
      try { rt.videoEl.pause(); rt.videoEl.removeAttribute("src"); rt.videoEl.load(); rt.videoEl.remove() } catch {}
      rt.videoEl = null
    }
    if (rt.camStream) {
      try { rt.camStream.getTracks().forEach(t => t.stop()) } catch {}
      rt.camStream = null
    }
    if (rt.camVideoEl) {
      try { rt.camVideoEl.srcObject = null; rt.camVideoEl.remove() } catch {}
      rt.camVideoEl = null
    }
    if (rt.imgEl) {
      try { rt.imgEl.remove() } catch {}
      rt.imgEl = null
    }
    if (Array.isArray(rt.gifFrames)) {
      for (const f of rt.gifFrames) {
        try { if (f.bitmap && typeof f.bitmap.close === "function") f.bitmap.close() } catch {}
      }
      rt.gifFrames = []
    }
    if (rt.gifDecoder) {
      try { rt.gifDecoder.close() } catch {}
      rt.gifDecoder = null
    }
  }

  function initGifDecoder(rt, url) {
    if (typeof window === "undefined" || typeof window.ImageDecoder !== "function" || typeof fetch !== "function") {
      return
    }
    fetch(url)
      .then(res => (!res.ok || rt.disposed ? null : res.arrayBuffer()))
      .then(async buf => {
        if (!buf || rt.disposed) return
        const decoder = new window.ImageDecoder({ data: buf, type: "image/gif" })
        rt.gifDecoder = decoder
        await decoder.tracks.ready
        if (decoder.completed) {
          try { await decoder.completed } catch {}
        }
        const track = decoder.tracks.selectedTrack
        const count = Math.min(240, track ? track.frameCount || 1 : 1)
        if (count <= 1) {
          decoder.close()
          rt.gifDecoder = null
          return
        }
        const frames = []
        for (let i = 0; i < count; i++) {
          if (rt.disposed) break
          const decoded = await decoder.decode({ frameIndex: i, completeFramesOnly: true })
          const vf = decoded.image
          const durationMs = Math.max(20, Math.round((vf.duration || 80000) / 1000))
          const bitmap = typeof createImageBitmap === "function" ? await createImageBitmap(vf) : null
          vf.close()
          if (bitmap) frames.push({ bitmap, durationMs })
        }
        try { decoder.close() } catch {}
        rt.gifDecoder = null
        if (rt.disposed) {
          for (const f of frames) { try { f.bitmap.close() } catch {} }
          return
        }
        if (frames.length > 0) {
          rt.gifFrames = frames
          rt.gifIdx = 0
          rt.gifElapsed = 0
          rt.ready = true
          rt.status = `gif (${frames.length}f)`
        }
      })
      .catch(() => {})
  }

  function ensureLayerCanvas(rt, w, h) {
    if (typeof document === "undefined") return false
    const W = Math.max(64, Math.round(w || 640))
    const H = Math.max(64, Math.round(h || 360))
    if (!rt.canvas) {
      rt.canvas = document.createElement("canvas")
      rt.canvas.width = W
      rt.canvas.height = H
      rt.ctx = rt.canvas.getContext("2d")
      rt.texture = new THREE.CanvasTexture(rt.canvas)
      rt.texture.minFilter = THREE.LinearFilter
      rt.texture.magFilter = THREE.LinearFilter
    } else if (rt.canvas.width !== W || rt.canvas.height !== H) {
      rt.canvas.width = W
      rt.canvas.height = H
      rt.lastDrawSig = ""
      if (rt.texture) {
        try { rt.texture.dispose() } catch {}
      }
      rt.texture = new THREE.CanvasTexture(rt.canvas)
      rt.texture.minFilter = THREE.LinearFilter
      rt.texture.magFilter = THREE.LinearFilter
    }
    return true
  }

  function attachVideoFrameCounter(v) {
    if (!v || v._apfVfcAttached) return
    v._apfVfcAttached = true
    v._apfFrameSeq = v._apfFrameSeq || 0
    if (typeof v.requestVideoFrameCallback === "function") {
      const step = () => {
        if (!v.isConnected && !v.srcObject && !v.src) return
        v._apfFrameSeq = (v._apfFrameSeq || 0) + 1
        v.requestVideoFrameCallback(step)
      }
      v.requestVideoFrameCallback(step)
    }
  }

  function startDedicatedCamera(rt, deviceId) {
    if (typeof navigator === "undefined" || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      rt.status = "sem API câmera"
      return
    }
    rt.status = "abrindo câmera…"
    rt.camStarting = true
    const primaryConstraint = {
      width: { ideal: 960 },
      height: { ideal: 540 },
      frameRate: { ideal: 60, min: 24 },
    }
    if (deviceId) primaryConstraint.deviceId = { exact: deviceId }

    const openStream = () =>
      navigator.mediaDevices.getUserMedia({ video: primaryConstraint, audio: false }).catch(err => {
        if (err && err.name === "OverconstrainedError") {
          const fallback = { width: { ideal: 854 }, height: { ideal: 480 }, frameRate: { ideal: 30 } }
          if (deviceId) fallback.deviceId = { exact: deviceId }
          return navigator.mediaDevices.getUserMedia({ video: fallback, audio: false })
        }
        throw err
      })

    openStream()
      .then(stream => {
        if (rt.disposed) {
          stream.getTracks().forEach(t => t.stop())
          return
        }
        rt.camStream = stream
        const v = document.createElement("video")
        v.autoplay = true
        v.muted = true
        v.playsInline = true
        v.srcObject = stream
        // Keep 1×1 px INSIDE the viewport so Chromium never throttles off-screen video decode FPS
        v.style.cssText = "position:fixed; left:0; top:0; width:1px; height:1px; opacity:0.001; pointer-events:none; z-index:-1;"
        document.body.appendChild(v)
        attachVideoFrameCounter(v)
        v.play().catch(() => {})
        rt.camVideoEl = v
        rt.camStarting = false
        rt.camFailedAt = 0
        rt.ready = true
        rt.status = "ao vivo"
        if (typeof onStateChange === "function") onStateChange()
      })
      .catch(err => {
        rt.camStarting = false
        rt.camFailedAt = Date.now()
        rt.status = "erro câm: " + (err && err.name ? err.name : "falhou")
        if (typeof onStateChange === "function") onStateChange()
      })
  }

  function ensureRuntime(layer) {
    let rt = runtimes.get(layer.id)
    const resolved = resolveMediaSrc(layer.src)
    const needsRebuild =
      !rt ||
      rt.kind !== layer.kind ||
      ((layer.kind === "video" || layer.kind === "image" || layer.kind === "gif") && rt.resolvedSrc !== resolved) ||
      (layer.kind === "camera" && rt.cameraDeviceId !== layer.cameraDeviceId)

    if (!needsRebuild) {
      if (rt.videoEl) {
        rt.videoEl.loop = layer.loop !== false
        try { rt.videoEl.playbackRate = layer.speed || 1 } catch {}
        if (layer.playing && rt.videoEl.paused && rt.ready) rt.videoEl.play().catch(() => {})
        else if (!layer.playing && !rt.videoEl.paused) rt.videoEl.pause()
      }
      return rt
    }

    if (rt) disposeRuntime(rt)
    rt = {
      id: layer.id,
      kind: layer.kind,
      resolvedSrc: resolved,
      cameraDeviceId: layer.cameraDeviceId || "",
      ready: layer.kind === "text",
      status: layer.kind === "text" ? "texto" : layer.kind === "camera" ? "conectando…" : "carregando…",
      disposed: false,
      canvas: null,
      ctx: null,
      texture: null,
      videoEl: null,
      imgEl: null,
      gifFrames: null,
      gifDecoder: null,
      gifIdx: 0,
      gifElapsed: 0,
      camStream: null,
      camVideoEl: null,
      camStarting: false,
      camFailedAt: 0,
      camNotifiedReady: false,
    }
    runtimes.set(layer.id, rt)

    if (typeof document === "undefined") return rt

    if (layer.kind === "video" && resolved) {
      const v = document.createElement("video")
      v.crossOrigin = "anonymous"
      v.muted = true
      v.playsInline = true
      v.loop = layer.loop !== false
      v.preload = "auto"
      v.src = resolved
      v.style.cssText = "position:fixed; left:0; top:0; width:1px; height:1px; opacity:0.001; pointer-events:none; z-index:-1;"
      document.body.appendChild(v)
      attachVideoFrameCounter(v)
      v.addEventListener("loadeddata", () => {
        if (rt.disposed) return
        rt.ready = true
        rt.status = `${v.videoWidth || 0}×${v.videoHeight || 0}`
        try { v.playbackRate = layer.speed || 1 } catch {}
        if (layer.playing) v.play().catch(() => {})
      })
      v.addEventListener("error", () => {
        if (!rt.disposed) rt.status = "erro ao carregar vídeo"
      })
      rt.videoEl = v
    } else if ((layer.kind === "image" || layer.kind === "gif") && resolved) {
      const img = document.createElement("img")
      img.crossOrigin = "anonymous"
      img.decoding = "async"
      img.style.cssText = "position:fixed; left:-99999px; top:0; width:2px; height:2px; opacity:0.01; pointer-events:none;"
      document.body.appendChild(img)
      img.onload = () => {
        if (rt.disposed) return
        rt.ready = true
        if (!rt.gifFrames) rt.status = `${img.naturalWidth || 0}×${img.naturalHeight || 0}`
      }
      img.onerror = () => {
        if (!rt.disposed) rt.status = "erro ao carregar imagem"
      }
      img.src = resolved
      rt.imgEl = img
      if (layer.kind === "gif") initGifDecoder(rt, resolved)
    } else if (layer.kind === "camera") {
      // Share main cameraAdapter stream when no specific secondary deviceId is forced (or matches activeDeviceId)
      const wantDedicated = Boolean(
        layer.cameraDeviceId &&
        (!cameraAdapter || (cameraAdapter.ready && cameraAdapter.activeDeviceId !== layer.cameraDeviceId))
      )
      if (wantDedicated) {
        startDedicatedCamera(rt, layer.cameraDeviceId)
      } else if (cameraAdapter) {
        if (cameraAdapter.ready) {
          rt.ready = true
          rt.status = "ao vivo"
        } else if (!cameraAdapter.starting && !rt.camStarting) {
          rt.camStarting = true
          rt.status = "abrindo câmera…"
          cameraAdapter
            .start(layer.cameraDeviceId || undefined)
            .then(ok => {
              rt.camStarting = false
              rt.ready = Boolean(ok)
              rt.camFailedAt = ok ? 0 : Date.now()
              rt.status = ok ? "ao vivo" : (cameraAdapter.status || "erro câmera")
              if (typeof onStateChange === "function") onStateChange()
            })
            .catch(() => {
              rt.camStarting = false
              rt.camFailedAt = Date.now()
              rt.status = cameraAdapter.status || "erro câmera"
              if (typeof onStateChange === "function") onStateChange()
            })
        } else {
          rt.status = "abrindo câmera…"
        }
      } else {
        startDedicatedCamera(rt, layer.cameraDeviceId)
      }
    }

    return rt
  }

  function pruneUnusedRuntimes() {
    const alive = new Set([...sceneLayers.map(l => l.id), ...globalLayers.map(l => l.id)])
    for (const [id, rt] of runtimes.entries()) {
      if (rt._ownedByLayerTree) continue
      if (!alive.has(id)) {
        disposeRuntime(rt)
        runtimes.delete(id)
      }
    }
  }

  function readModulated(layerId, field, baseVal, min, max) {
    if (!signalBus || typeof signalBus.getModulatedValue !== "function") return baseVal
    return signalBus.getModulatedValue(`layer:${layerId}:${field}`, baseVal, min, max)
  }

  function drawMediaSourceOnCanvas(ctx, w, h, layer, drawable, srcW, srcH, effScale) {
    let drawW = w
    let drawH = h
    const dstAspect = w / Math.max(1, h)
    const srcAspect = srcW / Math.max(1, srcH)
    if (layer.fit === "cover") {
      if (srcAspect > dstAspect) { drawH = h; drawW = h * srcAspect }
      else { drawW = w; drawH = w / srcAspect }
    } else if (layer.fit === "contain") {
      if (srcAspect > dstAspect) { drawW = w; drawH = w / srcAspect }
      else { drawH = h; drawW = h * srcAspect }
    }
    const cx = w * 0.5 + (layer.x / 100) * w * 0.5
    const cy = h * 0.5 + (layer.y / 100) * h * 0.5
    ctx.save()
    ctx.translate(cx, cy)
    if (layer.rotation) ctx.rotate((layer.rotation * Math.PI) / 180)
    const sx = effScale * (layer.flipX ? -1 : 1)
    const sy = effScale * (layer.flipY ? -1 : 1)
    ctx.scale(sx, sy)
    const filterStr = buildLayerCssFilter(layer, 1, 1, 1)
    if (filterStr !== "none" && "filter" in ctx) ctx.filter = filterStr
    ctx.drawImage(drawable, -drawW * 0.5, -drawH * 0.5, drawW, drawH)
    ctx.restore()
  }

  function drawTextOnCanvas(ctx, w, h, layer, effScale) {
    const rawText = String(layer.text || "").trim()
    if (!rawText) return
    const lines = rawText.replace(/\s*\|\s*/g, "\n").split("\n")
    const colDef = TEXT_COLORS.find(c => c.id === layer.textColor) || TEXT_COLORS[0]
    const style = layer.textStyle || "pelicula"

    // Optional reactive animation offsets (zero hardcoded audio — pure time unless bound!)
    const kick =
      layer.textAudioReactive !== false && signalBus && typeof signalBus.v === "function"
        ? signalBus.v("kick") || 0
        : 0
    let animScale = 1
    let animDx = 0
    let animDy = 0
    let animAlpha = 1
    if (layer.textAnim === "pulse") animScale = 1 + Math.sin(elapsedSec * 4.5) * 0.05 + kick * 0.08
    else if (layer.textAnim === "float") animDy = Math.sin(elapsedSec * 2.2) * h * 0.025
    else if (layer.textAnim === "shake") {
      animDx = Math.sin(elapsedSec * 37) * w * 0.008
      animDy = Math.cos(elapsedSec * 43) * h * 0.008
    } else if (layer.textAnim === "strobe") {
      animAlpha = Math.sin(elapsedSec * 24) > 0 ? 1 : 0.12
    }

    ensureStageFontsLoaded()
    const baseFontPx = Math.max(18, Math.round(w * 0.058 * (layer.textSize || 1)))
    const cx = w * 0.5 + (layer.x / 100) * w * 0.5 + animDx
    const cy = h * 0.5 + (layer.y / 100) * h * 0.5 + animDy

    ctx.save()
    ctx.globalAlpha = animAlpha
    ctx.translate(cx, cy)
    if (layer.rotation) ctx.rotate((layer.rotation * Math.PI) / 180)
    const sx = effScale * animScale * (layer.flipX ? -1 : 1)
    const sy = effScale * animScale * (layer.flipY ? -1 : 1)
    ctx.scale(sx, sy)
    if ("filter" in ctx) ctx.filter = buildLayerCssFilter(layer, 1, 1, 1)

    const fontSpec = TEXT_FONT_MAP.get(layer.textFont || "auto") || TEXT_FONT_MAP.get("auto")
    let fontFamily = "Georgia, 'Times New Roman', serif"
    let fontWeight = "600"
    let useAllCaps = true
    if (fontSpec && fontSpec.id !== "auto" && fontSpec.family) {
      fontFamily = fontSpec.family
      fontWeight = fontSpec.weight || "700"
      useAllCaps = Boolean(fontSpec.allCaps)
    } else {
      if (style === "brutalist" || style === "outline" || style === "marquee" || style === "stamp") {
        fontFamily = "system-ui, -apple-system, 'Arial Black', sans-serif"
        fontWeight = "900"
      } else if (style === "glitch" || style === "typewriter") {
        fontFamily = "'JetBrains Mono', ui-monospace, Menlo, Consolas, monospace"
        fontWeight = "800"
      }
    }
    const formatLine = raw => (useAllCaps ? raw.toUpperCase() : raw)
    ctx.font = `${fontWeight} ${baseFontPx}px ${fontFamily}`
    if ("letterSpacing" in ctx) {
      const trk = typeof layer.textTracking === "number" && Number.isFinite(layer.textTracking) ? layer.textTracking : 0.08
      ctx.letterSpacing = `${trk.toFixed(3)}em`
    }
    ctx.textAlign = "center"
    ctx.textBaseline = "middle"

    const lineH = baseFontPx * 1.15
    const totalH = lineH * lines.length
    const startY = -totalH * 0.5 + lineH * 0.5

    // Marquee horizontal scroll
    let marqueeDx = 0
    if (style === "marquee") {
      const span = w * 1.4
      marqueeDx = ((elapsedSec * w * 0.25) % span) - span * 0.5
      marqueeDx = -marqueeDx
    }

    // Optional brutalist/marquee/stamp backing box
    if (style === "brutalist" || style === "marquee" || style === "stamp") {
      let maxW = 0
      for (const ln of lines) {
        maxW = Math.max(maxW, ctx.measureText(formatLine(ln)).width)
      }
      const padX = baseFontPx * 0.42
      const padY = baseFontPx * 0.24
      if (style === "stamp") {
        ctx.strokeStyle = colDef.hex
        ctx.lineWidth = Math.max(2, baseFontPx * 0.08)
        ctx.strokeRect(marqueeDx - maxW * 0.5 - padX, -totalH * 0.5 - padY, maxW + padX * 2, totalH + padY * 2)
      } else {
        ctx.fillStyle = colDef.boxBg
        ctx.fillRect(marqueeDx - maxW * 0.5 - padX, -totalH * 0.5 - padY, maxW + padX * 2, totalH + padY * 2)
        if (style === "brutalist") {
          ctx.fillStyle = layer.textColor === "red" ? "#f4f4f0" : "#d9624c"
          ctx.fillRect(marqueeDx - maxW * 0.5 - padX, -totalH * 0.5 - padY, Math.max(4, baseFontPx * 0.14), totalH + padY * 2)
        }
      }
    }

    const isKineticSplit = typeof layer.textAnim === "string" && layer.textAnim.startsWith("kinetic-")

    lines.forEach((rawLine, li) => {
      let txt = formatLine(rawLine)
      if (style === "typewriter") {
        const chars = Math.max(1, Math.floor((elapsedSec * 8) % (txt.length + 6)))
        txt = txt.slice(0, Math.min(txt.length, chars))
      }
      const ly = startY + li * lineH + (style === "kinetic" ? Math.sin(elapsedSec * 4 + li * 1.3) * baseFontPx * 0.16 : 0)

      if (isKineticSplit) {
        // SplitText-style per-character choreography driven by elapsedSec + kick
        const chars = Array.from(txt)
        const count = Math.max(1, chars.length)
        const step = Math.min(baseFontPx * 0.78, (w * 0.84) / count)
        const startX = marqueeDx - ((count - 1) * step) * 0.5
        const beatPulse = Math.max(kick, Math.pow(Math.max(0, Math.sin(elapsedSec * Math.PI * 2)), 4) * 0.65)
        chars.forEach((ch, ci) => {
          let chX = startX + ci * step
          let chY = ly
          let chRot = 0
          let chScale = 1
          let chAlpha = 1
          if (layer.textAnim === "kinetic-wave") {
            chY += Math.sin(elapsedSec * 5.2 + ci * 0.5 + li) * baseFontPx * (0.28 + beatPulse * 0.35)
            chRot = Math.cos(elapsedSec * 3.8 + ci * 0.45) * 0.16
          } else if (layer.textAnim === "kinetic-kick") {
            chX += (ci - (count - 1) * 0.5) * beatPulse * baseFontPx * 0.28
            chScale = 1 + beatPulse * 0.34
          } else if (layer.textAnim === "kinetic-stagger") {
            const ph = ((elapsedSec * 0.85 - ci * 0.075) % 1 + 1) % 1
            const ease = ph < 0.22 ? ph / 0.22 : ph > 0.85 ? (1 - ph) / 0.15 : 1
            chY += (1 - ease) * baseFontPx * 0.9
            chAlpha = Math.max(0.05, ease)
          } else if (layer.textAnim === "kinetic-slice") {
            chX += (ci % 2 === 0 ? 1 : -1) * (beatPulse * baseFontPx * 0.42 + Math.sin(elapsedSec * 12 + ci) * baseFontPx * 0.08)
            chY += ((ci % 3) - 1) * beatPulse * baseFontPx * 0.22
          } else if (layer.textAnim === "kinetic-orbit") {
            const a = (ci / count) * Math.PI * 2 + elapsedSec * 1.45 + li * 0.5
            chX = marqueeDx + Math.cos(a) * (w * 0.26 + beatPulse * baseFontPx * 0.4)
            chY = ly + Math.sin(a) * (baseFontPx * 1.15 + beatPulse * baseFontPx * 0.3)
            chScale = 0.72 + (Math.sin(a) + 1) * 0.28
          }
          ctx.save()
          ctx.globalAlpha = animAlpha * chAlpha
          ctx.translate(chX, chY)
          if (chRot) ctx.rotate(chRot)
          if (chScale !== 1) ctx.scale(chScale, chScale)
          if (style === "outline") {
            ctx.strokeStyle = colDef.hex
            ctx.lineWidth = Math.max(2, baseFontPx * 0.06)
            ctx.strokeText(ch, 0, 0)
          } else {
            ctx.shadowColor = "rgba(0,0,0,0.82)"
            ctx.shadowBlur = style === "pelicula" ? baseFontPx * 0.22 : 0
            ctx.fillStyle = colDef.hex
            ctx.fillText(ch, 0, 0)
          }
          ctx.restore()
        })
      } else if (style === "glitch") {
        const off = Math.max(2, baseFontPx * 0.05)
        ctx.fillStyle = "rgba(217, 98, 76, 0.9)"
        ctx.fillText(txt, marqueeDx - off, ly)
        ctx.fillStyle = "rgba(120, 156, 245, 0.9)"
        ctx.fillText(txt, marqueeDx + off, ly)
        ctx.fillStyle = colDef.hex
        ctx.fillText(txt, marqueeDx, ly)
      } else if (style === "outline") {
        ctx.strokeStyle = colDef.hex
        ctx.lineWidth = Math.max(2, baseFontPx * 0.06)
        ctx.strokeText(txt, marqueeDx, ly)
      } else {
        ctx.shadowColor = "rgba(0,0,0,0.82)"
        ctx.shadowBlur = style === "pelicula" ? baseFontPx * 0.25 : 0
        ctx.fillStyle = colDef.hex
        ctx.fillText(txt, marqueeDx, ly)
      }
    })
    ctx.restore()
  }

  function tryRenderLayerML(rt, ctx, w, h, layer, sourceEl, effScale, frameTag = null) {
    const mlId = layer.mlEffect && layer.mlEffect !== "none" ? layer.mlEffect : "none"
    if (mlId === "none" || !visionML || typeof visionML.renderEffect !== "function") return null
    const mlOut = visionML.renderEffect(sourceEl, {
      effectId: mlId,
      flipX: Boolean(layer.flipX),
      boostLight: Boolean(layer.mlBoostLight),
      p1: layer.mlP1,
      p2: layer.mlP2,
      p3: layer.mlP3,
      frameTag,
    })
    if (!mlOut) return null
    rt.lastDrawSig = ""
    ctx.clearRect(0, 0, w, h)
    // flipX already applied BEFORE MediaPipe so HUD badges & landmarks stay crisp and readable
    drawMediaSourceOnCanvas(ctx, w, h, { ...layer, flipX: false }, mlOut, mlOut.width, mlOut.height, effScale)
    rt.texture.needsUpdate = true
    return rt.texture
  }

  function renderLayerToTexture(layer, w, h, dtMs) {
    const rt = ensureRuntime(layer)
    if (!ensureLayerCanvas(rt, w, h)) return null
    const ctx = rt.ctx

    const effScale = readModulated(layer.id, "scale", layer.scale, 0.05, 5.0)

    if (layer.kind === "text") {
      rt.ready = true
      rt.status = "texto"
      ctx.clearRect(0, 0, w, h)
      drawTextOnCanvas(ctx, w, h, layer, effScale)
      if (layer.mlEffect && layer.mlEffect !== "none" && visionML) {
        if (!rt.mlTextCanvas) {
          rt.mlTextCanvas = document.createElement("canvas")
          rt.mlTextCtx = rt.mlTextCanvas.getContext("2d")
        }
        if (rt.mlTextCanvas.width !== w || rt.mlTextCanvas.height !== h) {
          rt.mlTextCanvas.width = w
          rt.mlTextCanvas.height = h
        }
        rt.mlTextCtx.clearRect(0, 0, w, h)
        rt.mlTextCtx.drawImage(rt.canvas, 0, 0, w, h)
        const mlTex = tryRenderLayerML(rt, ctx, w, h, { ...layer, fit: "stretch", scale: 1, x: 0, y: 0, rotation: 0 }, rt.mlTextCanvas, 1.0, `txt|${Math.floor(elapsedSec * 24)}`)
        if (mlTex) return mlTex
      }
      rt.texture.needsUpdate = true
      return rt.texture
    }

    if (layer.kind === "camera") {
      let vid = rt.camVideoEl
      if (!vid && cameraAdapter) {
        if (!cameraAdapter.ready && !cameraAdapter.starting && !rt.camStarting) {
          const sinceFail = rt.camFailedAt ? Date.now() - rt.camFailedAt : Infinity
          if (sinceFail > 3000) {
            rt.camStarting = true
            rt.status = "abrindo câmera…"
            cameraAdapter
              .start(layer.cameraDeviceId || undefined)
              .then(ok => {
                rt.camStarting = false
                rt.ready = Boolean(ok)
                rt.camFailedAt = ok ? 0 : Date.now()
                rt.status = ok ? "ao vivo" : (cameraAdapter.status || "erro câmera")
                if (typeof onStateChange === "function") onStateChange()
              })
              .catch(() => {
                rt.camStarting = false
                rt.camFailedAt = Date.now()
                rt.status = cameraAdapter.status || "erro câmera"
                if (typeof onStateChange === "function") onStateChange()
              })
          }
        }
        vid = cameraAdapter.videoEl
        if (vid && vid.readyState >= 2 && vid.videoWidth > 0) {
          rt.ready = true
          rt.status = `ao vivo ${vid.videoWidth}×${vid.videoHeight}`
          if (!rt.camNotifiedReady) {
            rt.camNotifiedReady = true
            if (typeof onStateChange === "function") onStateChange()
          }
        }
      } else if (vid && vid.readyState >= 2 && vid.videoWidth > 0) {
        rt.ready = true
        rt.status = `ao vivo ${vid.videoWidth}×${vid.videoHeight}`
        if (!rt.camNotifiedReady) {
          rt.camNotifiedReady = true
          if (typeof onStateChange === "function") onStateChange()
        }
      }
      if (!vid || vid.readyState < 2 || !vid.videoWidth || !vid.videoHeight) return null
      if (typeof vid._apfFrameSeq !== "number") attachVideoFrameCounter(vid)
      const camFrameTag = typeof vid.requestVideoFrameCallback === "function"
        ? vid._apfFrameSeq
        : Math.round((vid.currentTime || 0) * 1000)

      // Machine Learning Vision Pipeline (100% zero-overhead when mlEffect === "none")
      const mlCamTex = tryRenderLayerML(rt, ctx, w, h, layer, vid, effScale, `c|${camFrameTag}`)
      if (mlCamTex) return mlCamTex

      const camSig = `c|${camFrameTag}|${w}x${h}|${effScale.toFixed(3)}|${layer.x}|${layer.y}|${layer.rotation}|${layer.flipX ? 1 : 0}|${layer.flipY ? 1 : 0}|${layer.fit}|${buildLayerCssFilter(layer, 1, 1, 1)}`
      if (rt.lastDrawSig === camSig && rt.texture) return rt.texture
      rt.lastDrawSig = camSig
      ctx.clearRect(0, 0, w, h)
      drawMediaSourceOnCanvas(ctx, w, h, layer, vid, vid.videoWidth, vid.videoHeight, effScale)
      rt.texture.needsUpdate = true
      return rt.texture
    }

    if (layer.kind === "video") {
      const v = rt.videoEl
      if (!v || v.readyState < 2 || !v.videoWidth || !v.videoHeight) return null
      const vidFrameTag = typeof v.requestVideoFrameCallback === "function"
        ? (v._apfFrameSeq || 0)
        : Math.round((v.currentTime || 0) * 1000)
      const mlVidTex = tryRenderLayerML(rt, ctx, w, h, layer, v, effScale, `v|${vidFrameTag}`)
      if (mlVidTex) return mlVidTex
      const vidSig = `v|${vidFrameTag}|${w}x${h}|${effScale.toFixed(3)}|${layer.x}|${layer.y}|${layer.rotation}|${layer.flipX ? 1 : 0}|${layer.flipY ? 1 : 0}|${layer.fit}|${buildLayerCssFilter(layer, 1, 1, 1)}`
      if (rt.lastDrawSig === vidSig && rt.texture) return rt.texture
      rt.lastDrawSig = vidSig
      ctx.clearRect(0, 0, w, h)
      drawMediaSourceOnCanvas(ctx, w, h, layer, v, v.videoWidth, v.videoHeight, effScale)
      rt.texture.needsUpdate = true
      return rt.texture
    }

    if (layer.kind === "gif" && Array.isArray(rt.gifFrames) && rt.gifFrames.length > 0) {
      if (layer.playing) {
        rt.gifElapsed += dtMs * (layer.speed || 1)
        const curDur = rt.gifFrames[rt.gifIdx]?.durationMs || 80
        if (rt.gifElapsed >= curDur) {
          rt.gifElapsed %= curDur
          rt.gifIdx = (rt.gifIdx + 1) % rt.gifFrames.length
        }
      }
      const bmp = rt.gifFrames[rt.gifIdx]?.bitmap
      if (!bmp || !bmp.width || !bmp.height) return null
      const mlGifTex = tryRenderLayerML(rt, ctx, w, h, layer, bmp, effScale, `g|${rt.gifIdx}`)
      if (mlGifTex) return mlGifTex
      const gifSig = `g|${rt.gifIdx}|${w}x${h}|${effScale.toFixed(3)}|${layer.x}|${layer.y}|${layer.rotation}|${layer.flipX ? 1 : 0}|${layer.flipY ? 1 : 0}|${layer.fit}|${buildLayerCssFilter(layer, 1, 1, 1)}`
      if (rt.lastDrawSig === gifSig && rt.texture) return rt.texture
      rt.lastDrawSig = gifSig
      ctx.clearRect(0, 0, w, h)
      drawMediaSourceOnCanvas(ctx, w, h, layer, bmp, bmp.width, bmp.height, effScale)
      rt.texture.needsUpdate = true
      return rt.texture
    }

    if (rt.imgEl && rt.imgEl.complete && rt.imgEl.naturalWidth > 0) {
      const mlImgTex = tryRenderLayerML(rt, ctx, w, h, layer, rt.imgEl, effScale, `i|${rt.resolvedSrc}|${Math.floor(elapsedSec * 15)}`)
      if (mlImgTex) return mlImgTex
      const imgSig = `i|${rt.resolvedSrc}|${w}x${h}|${effScale.toFixed(3)}|${layer.x}|${layer.y}|${layer.rotation}|${layer.flipX ? 1 : 0}|${layer.flipY ? 1 : 0}|${layer.fit}|${buildLayerCssFilter(layer, 1, 1, 1)}`
      if (rt.lastDrawSig === imgSig && rt.texture) return rt.texture
      rt.lastDrawSig = imgSig
      ctx.clearRect(0, 0, w, h)
      drawMediaSourceOnCanvas(ctx, w, h, layer, rt.imgEl, rt.imgEl.naturalWidth, rt.imgEl.naturalHeight, effScale)
      rt.texture.needsUpdate = true
      return rt.texture
    }

    return null
  }

  function getActiveLayersForStage(stage) {
    const out = []
    for (const l of sceneLayers) {
      if (l.visible && l.stage === stage) out.push(l)
    }
    if (globalEnabled) {
      for (const l of globalLayers) {
        if (l.visible && l.stage === stage) out.push(l)
      }
    }
    return out
  }

  function hasVisibleLayers(stage = null) {
    if (stage) return getActiveLayersForStage(stage).length > 0
    return getActiveLayersForStage("pre").length > 0 || getActiveLayersForStage("post").length > 0
  }

  function composeStage(inputTex, stage = "pre", dtSec = 1 / 60) {
    if (!inputTex || !renderer) return inputTex
    const list = getActiveLayersForStage(stage)
    if (!list.length) return inputTex

    const { w, h } = getDimensions()
    if (!ensureGpuPipeline(w, h)) return inputTex

    const dtMs = Math.max(4, Math.min(100, (Number(dtSec) || 1 / 60) * 1000))
    if (stage === "pre") elapsedSec += dtMs / 1000

    let currentTex = inputTex
    let writeRT = compA
    let altRT = compB
    const prevTarget = renderer.getRenderTarget()
    const prevAutoClear = renderer.autoClear
    renderer.autoClear = true

    for (const layer of list) {
      const lyrTex = renderLayerToTexture(layer, w, h, dtMs)
      if (!lyrTex) continue

      const effOpacity = readModulated(layer.id, "opacity", layer.opacity, 0, 1)
      const effModAmt = readModulated(layer.id, "modulateAmt", layer.modulateAmt, 0, 2.0)
      const effKeyThresh = readModulated(layer.id, "keyThreshold", layer.keyThreshold, 0, 1)

      compMat.uniforms.uBase.value = currentTex
      compMat.uniforms.uLayer.value = lyrTex
      compMat.uniforms.uOpacity.value = effOpacity
      compMat.uniforms.uBlendMode.value = BLEND_IDX_MAP.get(layer.blendMode) ?? 0
      compMat.uniforms.uModMode.value = MOD_IDX_MAP.get(layer.modulateMode) ?? 0
      compMat.uniforms.uModAmt.value = effModAmt
      compMat.uniforms.uModOnly.value = layer.modulateOnly ? 1.0 : 0.0
      compMat.uniforms.uKeyThresh.value = effKeyThresh

      renderer.setRenderTarget(writeRT)
      renderer.clear()
      renderer.render(compScene, compCam)

      currentTex = writeRT.texture
      const tmp = writeRT
      writeRT = altRT
      altRT = tmp
    }

    renderer.setRenderTarget(prevTarget)
    renderer.autoClear = prevAutoClear
    return currentTex
  }

  function advanceClock(dtSec = 1 / 60) {
    elapsedSec += Math.max(0.001, Math.min(0.1, Number(dtSec) || 1 / 60))
  }

  // ─── CRUD across Scene & Global banks ──────────────────────────────────────
  function setSceneLayers(list = []) {
    sceneLayers = Array.isArray(list) ? list.map((l, i) => normalizeUnifiedLayer(l, i)) : []
    for (const l of sceneLayers) ensureRuntime(l)
    pruneUnusedRuntimes()
    return sceneLayers
  }

  function setGlobalLayers(list = [], enabled = undefined) {
    globalLayers = Array.isArray(list) ? list.map((l, i) => normalizeUnifiedLayer(l, i)) : []
    if (typeof enabled === "boolean") globalEnabled = enabled
    for (const l of globalLayers) ensureRuntime(l)
    pruneUnusedRuntimes()
    persistGlobalToStorage()
    return globalLayers
  }

  function setGlobalEnabled(on) {
    globalEnabled = Boolean(on)
    persistGlobalToStorage()
    return globalEnabled
  }

  function addLayer(raw, scope = "scene") {
    const bank = getBank(scope)
    const layer = normalizeUnifiedLayer(raw, bank.length)
    bank.push(layer)
    ensureRuntime(layer)
    setBank(scope, bank)
    return layer
  }

  function updateLayer(id, patch = {}, scope = null) {
    const scopes = scope ? [scope] : ["scene", "global"]
    for (const sc of scopes) {
      const bank = getBank(sc)
      const idx = bank.findIndex(l => l.id === id)
      if (idx < 0) continue
      const updated = normalizeUnifiedLayer({ ...bank[idx], ...patch, id: bank[idx].id }, idx)
      bank[idx] = updated
      ensureRuntime(updated)
      setBank(sc, bank)
      return updated
    }
    return null
  }

  function removeLayer(id, scope = null) {
    const scopes = scope ? [scope] : ["scene", "global"]
    for (const sc of scopes) {
      const bank = getBank(sc)
      const idx = bank.findIndex(l => l.id === id)
      if (idx < 0) continue
      bank.splice(idx, 1)
      setBank(sc, bank)
      pruneUnusedRuntimes()
      return true
    }
    return false
  }

  function moveLayer(id, delta, scope = null) {
    const scopes = scope ? [scope] : ["scene", "global"]
    for (const sc of scopes) {
      const bank = getBank(sc)
      const idx = bank.findIndex(l => l.id === id)
      if (idx < 0) continue
      const target = Math.max(0, Math.min(bank.length - 1, idx + delta))
      if (target === idx) return false
      const [item] = bank.splice(idx, 1)
      bank.splice(target, 0, item)
      setBank(sc, bank)
      return true
    }
    return false
  }

  function duplicateLayer(id, scope = null) {
    const scopes = scope ? [scope] : ["scene", "global"]
    for (const sc of scopes) {
      const bank = getBank(sc)
      const idx = bank.findIndex(l => l.id === id)
      if (idx < 0) continue
      const orig = bank[idx]
      const copy = normalizeUnifiedLayer({ ...orig, id: undefined, name: `${orig.name} (2)` }, idx + 1)
      bank.splice(idx + 1, 0, copy)
      ensureRuntime(copy)
      setBank(sc, bank)
      return copy
    }
    return null
  }

  function clearLayers(scope = "scene") {
    setBank(scope, [])
    pruneUnusedRuntimes()
  }

  function promoteSceneLayersToGlobal({ replace = true, layerId = null } = {}) {
    const source = layerId ? sceneLayers.filter(l => l.id === layerId) : sceneLayers
    if (!source.length) return []
    const clones = source.map((l, i) =>
      normalizeUnifiedLayer({ ...l, id: undefined }, i)
    )
    const next = replace ? clones : [...globalLayers, ...clones]
    globalLayers = next
    globalEnabled = true
    for (const l of globalLayers) ensureRuntime(l)
    pruneUnusedRuntimes()
    persistGlobalToStorage()
    return clones
  }

  function serializeBank(bank) {
    return bank.map(l => ({ ...l }))
  }

  function enrichBank(bank) {
    return bank.map(l => {
      const rt = runtimes.get(l.id)
      let natW = 0, natH = 0
      if (rt) {
        if (rt.videoEl && rt.videoEl.videoWidth) { natW = rt.videoEl.videoWidth; natH = rt.videoEl.videoHeight }
        else if (rt.camVideoEl && rt.camVideoEl.videoWidth) { natW = rt.camVideoEl.videoWidth; natH = rt.camVideoEl.videoHeight }
        else if (l.kind === "camera" && cameraAdapter && cameraAdapter.videoEl && cameraAdapter.videoEl.videoWidth) {
          natW = cameraAdapter.videoEl.videoWidth; natH = cameraAdapter.videoEl.videoHeight
        } else if (rt.gifFrames && rt.gifFrames[0]?.bitmap) {
          natW = rt.gifFrames[0].bitmap.width; natH = rt.gifFrames[0].bitmap.height
        } else if (rt.imgEl && rt.imgEl.naturalWidth) {
          natW = rt.imgEl.naturalWidth; natH = rt.imgEl.naturalHeight
        }
      }
      return {
        ...l,
        ready: l.kind === "text" ? true : Boolean(rt && rt.ready),
        status: rt ? rt.status : "pronto",
        aspect: natW > 0 && natH > 0 ? natW / natH : 16 / 9,
      }
    })
  }

  function pauseNodeRuntime(id) {
    const rt = runtimes.get(id)
    if (rt && rt.videoEl && !rt.videoEl.paused) {
      try { rt.videoEl.pause() } catch {}
    }
  }

  function disposeNodeRuntime(id) {
    const rt = runtimes.get(id)
    if (rt) {
      disposeRuntime(rt)
      runtimes.delete(id)
    }
  }

  function resize(w, h) {
    if (renderer && compA && (compW !== w || compH !== h)) {
      ensureGpuPipeline(w, h)
    }
  }

  function dispose() {
    for (const rt of runtimes.values()) disposeRuntime(rt)
    runtimes.clear()
    if (compA) { compA.dispose(); compA = null }
    if (compB) { compB.dispose(); compB = null }
    if (compMat) { compMat.dispose(); compMat = null }
  }

  return {
    get sceneLayers() { return sceneLayers },
    get globalLayers() { return globalLayers },
    get globalEnabled() { return globalEnabled },
    blendModes: LAYER_BLEND_MODES,
    modulateModes: LAYER_MODULATE_MODES,
    fitModes: LAYER_FIT_MODES,
    textStyles: TEXT_STYLES,
    textColors: TEXT_COLORS,
    textAnims: TEXT_ANIMS,
    textFonts: LAYER_TEXT_FONTS,
    hasVisibleLayers,
    composeStage,
    renderLayerToTexture: (layer, w, h, dtMs) => {
      const rt = ensureRuntime(layer)
      if (rt) rt._ownedByLayerTree = true
      return renderLayerToTexture(layer, w, h, dtMs)
    },
    pauseNodeRuntime,
    disposeNodeRuntime,
    advanceClock,
    setSceneLayers,
    setGlobalLayers,
    setGlobalEnabled,
    addLayer,
    updateLayer,
    removeLayer,
    moveLayer,
    duplicateLayer,
    clearLayers,
    promoteSceneLayersToGlobal,
    serializeSceneLayers: () => serializeBank(sceneLayers),
    serializeGlobalLayers: () => serializeBank(globalLayers),
    getSnapshotState: () => {
      const enrichedScene = enrichBank(sceneLayers)
      const enrichedGlobal = enrichBank(globalLayers)
      return {
        sceneLayers: enrichedScene,
        globalLayers: enrichedGlobal,
        scene: enrichedScene,
        global: enrichedGlobal,
        globalEnabled,
        blendModes: LAYER_BLEND_MODES,
        modulateModes: LAYER_MODULATE_MODES,
        fitModes: LAYER_FIT_MODES,
        textStyles: TEXT_STYLES,
        textColors: TEXT_COLORS,
        textAnims: TEXT_ANIMS,
        textFonts: LAYER_TEXT_FONTS,
      }
    },
    resize,
    dispose,
  }
}
