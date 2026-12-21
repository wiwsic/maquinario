// ═══════════════════════════════════════════════════════════════════════════
// src/sources/media-adapter.js
//
// Source Adapter Multi-Camada para Vídeos, Imagens e GIFs (`type: "media"`):
//   - Permite empilhar múltiplos vídeos, imagens e GIFs na mesma cena.
//   - Compositor 2D com Z-order, opacidade, blend modes (screen, multiply,
//     difference, exclusion, overlay, lighten, hard-light), escala, posição X/Y,
//     rotação, encaixe (cover/contain/stretch) e velocidade de reprodução.
//   - Suporte nativo a GIFs animados via WebCodecs `ImageDecoder` (com fallback
//     para `<img>` montado no DOM caso o navegador não suporte ImageDecoder).
//   - Entrega `THREE.CanvasTexture` direto para a cadeia completa de Post-FX,
//     Canal Master de Shaders, Filtro de Cor e Projetor 2ª Tela.
//   - Neutro por padrão (ZERO áudio hardcoded); expõe variáveis opcionais
//     `vj.param(...)` (Zoom, Contraste, Brilho, Saturação) conectáveis ao som.
// ═══════════════════════════════════════════════════════════════════════════
import * as THREE from "three"

export const MEDIA_BLEND_MODES = [
  { id: "source-over", label: "Normal" },
  { id: "screen",      label: "Screen" },
  { id: "lighten",     label: "Lighten" },
  { id: "multiply",    label: "Multiply" },
  { id: "overlay",     label: "Overlay" },
  { id: "difference",  label: "Difference" },
  { id: "exclusion",   label: "Exclusion" },
  { id: "hard-light",  label: "Hard Light" },
]

export const MEDIA_FIT_MODES = [
  { id: "cover",   label: "Preencher (Cover)" },
  { id: "contain", label: "Inteiro (Contain)" },
  { id: "stretch", label: "Esticar (Stretch)" },
]

const VALID_BLENDS = new Set(MEDIA_BLEND_MODES.map(b => b.id))
const VALID_FITS = new Set(MEDIA_FIT_MODES.map(f => f.id))

export function detectMediaKind(srcOrName, mimeType = "") {
  const mime = String(mimeType || "").toLowerCase()
  const s = String(srcOrName || "").toLowerCase().split("?")[0].split("#")[0]
  if (mime.startsWith("video/") || /\.(mp4|webm|mov|m4v|ogv)$/.test(s)) return "video"
  if (mime === "image/gif" || /\.gif$/.test(s)) return "gif"
  return "image"
}

export function normalizeMediaLayer(raw = {}, idx = 0) {
  const src = String(raw.src || "").trim()
  const name = String(
    raw.name || (src ? decodeURIComponent(src.split("/").pop().split("?")[0]) : `Camada ${idx + 1}`)
  ).trim() || `Camada ${idx + 1}`
  const kind = raw.kind === "video" || raw.kind === "gif" || raw.kind === "image"
    ? raw.kind
    : detectMediaKind(src || name, raw.mimeType)
  const num = (v, def, lo, hi) => {
    const n = Number(v)
    return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : def
  }
  return {
    id: String(raw.id || `lyr-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`),
    kind,
    name,
    src,
    visible: raw.visible !== false,
    opacity: num(raw.opacity, 1.0, 0, 1),
    blendMode: VALID_BLENDS.has(raw.blendMode) ? raw.blendMode : "source-over",
    fit: VALID_FITS.has(raw.fit) ? raw.fit : "cover",
    scale: num(raw.scale, 1.0, 0.05, 5.0),
    x: num(raw.x, 0, -150, 150),
    y: num(raw.y, 0, -150, 150),
    rotation: num(raw.rotation, 0, -180, 180),
    flipX: Boolean(raw.flipX),
    flipY: Boolean(raw.flipY),
    speed: num(raw.speed, 1.0, 0.1, 3.0),
    loop: raw.loop !== false,
    playing: raw.playing !== false,
    // Per-layer color & image filters (neutral by default)
    brightness: num(raw.brightness, 1.0, 0.0, 2.5),
    contrast: num(raw.contrast, 1.0, 0.0, 3.0),
    saturation: num(raw.saturation, 1.0, 0.0, 3.0),
    hue: num(raw.hue, 0, -180, 180),
    blur: num(raw.blur, 0, 0, 20),
    invert: num(raw.invert, 0, 0, 1),
    sepia: num(raw.sepia, 0, 0, 1),
  }
}

export function buildLayerCssFilter(layer, globalC = 1, globalB = 1, globalS = 1) {
  const parts = []
  const inv = layer.invert ?? 0
  const sep = layer.sepia ?? 0
  const hue = layer.hue ?? 0
  const s = (layer.saturation ?? 1) * globalS
  const c = (layer.contrast ?? 1) * globalC
  const b = (layer.brightness ?? 1) * globalB
  const blr = layer.blur ?? 0
  // Apply invert/sepia/hue BEFORE brightness so Brilho=0% ALWAYS dims to black (never blinds white!)
  if (inv > 0.01) parts.push(`invert(${Math.round(inv * 100)}%)`)
  if (sep > 0.01) parts.push(`sepia(${Math.round(sep * 100)}%)`)
  if (Math.abs(hue) > 0.5) parts.push(`hue-rotate(${Math.round(hue)}deg)`)
  if (Math.abs(s - 1) > 0.01) parts.push(`saturate(${Math.round(s * 100)}%)`)
  if (Math.abs(c - 1) > 0.01) parts.push(`contrast(${Math.round(c * 100)}%)`)
  if (Math.abs(b - 1) > 0.01) parts.push(`brightness(${Math.round(b * 100)}%)`)
  if (blr > 0.05) parts.push(`blur(${blr.toFixed(1)}px)`)
  return parts.length ? parts.join(" ") : "none"
}

export function createMediaAdapter({
  signalBus,
  getDimensions,
  rendererDomElement,
  isDirectAllowed,
  resolveUrl,
} = {}) {
  let canvas = null
  let ctx = null
  let texture = null
  let directVisible = false
  let paused = false
  let layers = [] // ordered bottom -> top (index 0 = background, last = foreground)
  const runtimes = new Map() // layer.id -> runtime resource object

  let paramZoom = () => 1.0
  let paramContrast = () => 1.0
  let paramBrightness = () => 1.0
  let paramSaturation = () => 1.0

  function declareParams() {
    if (signalBus && typeof signalBus.param === "function") {
      paramZoom = signalBus.param("mediaZoom", { label: "Zoom Geral", min: 0.5, max: 2.5, step: 0.02, value: 1.0 })
      paramContrast = signalBus.param("mediaContrast", { label: "Contraste", min: 0.4, max: 2.6, step: 0.05, value: 1.0 })
      paramBrightness = signalBus.param("mediaBrightness", { label: "Brilho", min: 0.3, max: 2.0, step: 0.05, value: 1.0 })
      paramSaturation = signalBus.param("mediaSaturation", { label: "Saturação", min: 0.0, max: 2.4, step: 0.05, value: 1.0 })
    } else {
      paramZoom = () => 1.0
      paramContrast = () => 1.0
      paramBrightness = () => 1.0
      paramSaturation = () => 1.0
    }
  }

  function resolveMediaSrc(src) {
    if (!src) return ""
    if (/^(https?:|blob:|data:|\/)/i.test(src)) return src
    if (typeof resolveUrl === "function") return resolveUrl(src)
    return src
  }

  function ensureCanvas() {
    if (canvas || typeof document === "undefined") return
    const { w, h } = getDimensions ? getDimensions() : { w: 1280, h: 720 }
    canvas = document.createElement("canvas")
    canvas.width = Math.max(2, w)
    canvas.height = Math.max(2, h)
    canvas.style.cssText =
      "position:fixed; left:-99999px; top:0; pointer-events:none;" +
      ` width:${canvas.width}px; height:${canvas.height}px;`
    document.body.appendChild(canvas)
    ctx = canvas.getContext("2d")
    texture = new THREE.CanvasTexture(canvas)
    texture.minFilter = THREE.LinearFilter
    texture.magFilter = THREE.LinearFilter
  }

  function setDirectVisible(direct) {
    const want = Boolean(direct)
    if (want === directVisible) return
    directVisible = want
    const { w, h } = getDimensions ? getDimensions() : { w: 1280, h: 720 }
    if (canvas) {
      if (want) {
        canvas.style.cssText =
          "position:fixed; top:0; left:0; width:100vw; height:100vh;" +
          " object-fit:cover; display:block; pointer-events:none;"
      } else {
        canvas.style.cssText =
          "position:fixed; left:-99999px; top:0; pointer-events:none;" +
          ` width:${w}px; height:${h}px;`
      }
    }
    if (rendererDomElement && rendererDomElement.style) {
      rendererDomElement.style.visibility = want ? "hidden" : "visible"
    }
  }

  function disposeRuntime(rt) {
    if (!rt) return
    rt.disposed = true
    if (rt.videoEl) {
      try { rt.videoEl.pause(); rt.videoEl.removeAttribute("src"); rt.videoEl.load(); rt.videoEl.remove() } catch {}
      rt.videoEl = null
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
      .then(res => {
        if (!res.ok || rt.disposed) return null
        return res.arrayBuffer()
      })
      .then(async buf => {
        if (!buf || rt.disposed) return
        const decoder = new window.ImageDecoder({ data: buf, type: "image/gif" })
        rt.gifDecoder = decoder
        await decoder.tracks.ready
        // CRITICAL: wait for full GIF buffer parsing so `track.frameCount` reflects ALL frames (not just 1!)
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
      .catch(() => {
        // Fallback to DOM-attached <img> seamlessly
      })
  }

  function ensureRuntime(layer) {
    const url = resolveMediaSrc(layer.src)
    const existing = runtimes.get(layer.id)
    if (existing && existing.url === url && existing.kind === layer.kind && !existing.disposed) {
      if (existing.videoEl) {
        existing.videoEl.loop = layer.loop
        try { existing.videoEl.playbackRate = layer.speed } catch {}
        if (!paused && layer.playing && layer.visible) {
          if (existing.videoEl.paused) existing.videoEl.play().catch(() => {})
        } else if (!existing.videoEl.paused) {
          existing.videoEl.pause()
        }
      }
      return existing
    }
    if (existing) disposeRuntime(existing)

    const rt = {
      id: layer.id,
      kind: layer.kind,
      url,
      ready: false,
      status: url ? "carregando…" : "sem mídia",
      disposed: false,
      videoEl: null,
      imgEl: null,
      gifDecoder: null,
      gifFrames: [],
      gifIdx: 0,
      gifElapsed: 0,
    }
    runtimes.set(layer.id, rt)
    if (!url || typeof document === "undefined") return rt

    if (layer.kind === "video") {
      const v = document.createElement("video")
      v.muted = true
      v.playsInline = true
      v.loop = layer.loop
      v.autoplay = layer.playing && !paused
      if (/^https?:/i.test(url)) v.crossOrigin = "anonymous"
      v.preload = "auto"
      v.style.cssText = "position:fixed; left:-99999px; top:0; width:2px; height:2px; opacity:0.01; pointer-events:none;"
      v.dataset.apofeniaMedia = layer.id
      v.src = url
      v.addEventListener("loadeddata", () => {
        if (rt.disposed) return
        rt.ready = true
        rt.status = "ok"
        try { v.playbackRate = layer.speed } catch {}
        if (!paused && layer.playing && layer.visible) v.play().catch(() => {})
      })
      v.addEventListener("error", () => {
        if (rt.disposed) return
        rt.ready = false
        rt.status = "erro vídeo"
      })
      document.body.appendChild(v)
      rt.videoEl = v
      if (!paused && layer.playing && layer.visible) v.play().catch(() => {})
    } else {
      const img = new Image()
      if (/^https?:/i.test(url)) img.crossOrigin = "anonymous"
      // Keep invisibly inside viewport (not -99999px) so Chromium doesn't throttle GIF animation fallback
      img.style.cssText = "position:fixed; left:0; top:0; width:1px; height:1px; opacity:0.001; z-index:-1; pointer-events:none;"
      img.dataset.apofeniaMedia = layer.id
      img.onload = () => {
        if (rt.disposed) return
        rt.ready = true
        if (rt.status === "carregando…") rt.status = "ok"
      }
      img.onerror = () => {
        if (rt.disposed) return
        rt.ready = false
        rt.status = "erro imagem"
      }
      img.src = url
      document.body.appendChild(img)
      rt.imgEl = img
      if (layer.kind === "gif") {
        initGifDecoder(rt, url)
      }
    }
    return rt
  }

  function syncRuntimes() {
    const keepIds = new Set(layers.map(l => l.id))
    for (const [id, rt] of Array.from(runtimes.entries())) {
      if (!keepIds.has(id)) {
        disposeRuntime(rt)
        runtimes.delete(id)
      }
    }
    for (const l of layers) ensureRuntime(l)
  }

  function setLayers(list) {
    layers = (Array.isArray(list) ? list : []).map((raw, i) => normalizeMediaLayer(raw, i))
    syncRuntimes()
    return getState()
  }

  function addLayer(raw) {
    const layer = normalizeMediaLayer(raw, layers.length)
    layers.push(layer)
    syncRuntimes()
    return layer
  }

  function updateLayer(id, patch) {
    const idx = layers.findIndex(l => l.id === id)
    if (idx < 0 || !patch || typeof patch !== "object") return null
    layers[idx] = normalizeMediaLayer({ ...layers[idx], ...patch, id: layers[idx].id }, idx)
    syncRuntimes()
    return layers[idx]
  }

  function removeLayer(id) {
    const idx = layers.findIndex(l => l.id === id)
    if (idx < 0) return false
    layers.splice(idx, 1)
    syncRuntimes()
    return true
  }

  function moveLayer(id, delta) {
    const idx = layers.findIndex(l => l.id === id)
    if (idx < 0) return false
    const nextIdx = Math.max(0, Math.min(layers.length - 1, idx + Number(delta)))
    if (nextIdx === idx) return false
    const [item] = layers.splice(idx, 1)
    layers.splice(nextIdx, 0, item)
    return true
  }

  function duplicateLayer(id) {
    const src = layers.find(l => l.id === id)
    if (!src) return null
    const copy = normalizeMediaLayer({
      ...src,
      id: `lyr-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      name: `${src.name} (2)`,
    }, layers.length)
    layers.push(copy)
    syncRuntimes()
    return copy
  }

  function clearLayers() {
    layers = []
    syncRuntimes()
  }

  function serializeLayers() {
    return layers.map(l => ({ ...l }))
  }

  function getState() {
    return layers.map(l => {
      const rt = runtimes.get(l.id)
      let natW = 0
      let natH = 0
      if (rt) {
        if (rt.videoEl && rt.videoEl.videoWidth) { natW = rt.videoEl.videoWidth; natH = rt.videoEl.videoHeight }
        else if (rt.gifFrames && rt.gifFrames[0]?.bitmap) { natW = rt.gifFrames[0].bitmap.width; natH = rt.gifFrames[0].bitmap.height }
        else if (rt.imgEl && rt.imgEl.naturalWidth) { natW = rt.imgEl.naturalWidth; natH = rt.imgEl.naturalHeight }
      }
      return {
        ...l,
        ready: Boolean(rt && rt.ready),
        status: rt ? rt.status : "pronto",
        aspect: natW > 0 && natH > 0 ? natW / natH : 16 / 9,
      }
    })
  }

  function resize(w, h) {
    if (!canvas) return
    const nw = Math.max(64, Math.round(w || 640))
    const nh = Math.max(64, Math.round(h || 360))
    if (canvas.width === nw && canvas.height === nh) return
    canvas.width = nw
    canvas.height = nh
    if (!directVisible) {
      canvas.style.width = `${nw}px`
      canvas.style.height = `${nh}px`
    }
    if (texture) {
      try { texture.dispose() } catch {}
    }
    texture = new THREE.CanvasTexture(canvas)
    texture.minFilter = THREE.LinearFilter
    texture.magFilter = THREE.LinearFilter
    texture.needsUpdate = true
  }

  function drawLayerDrawable(drawable, sw, sh, layer, w, h, globalZoom, globalC, globalB, globalS) {
    if (!drawable || !sw || !sh) return
    let dw = w
    let dh = h
    if (layer.fit === "cover") {
      const s = Math.max(w / sw, h / sh)
      dw = sw * s
      dh = sh * s
    } else if (layer.fit === "contain") {
      const s = Math.min(w / sw, h / sh)
      dw = sw * s
      dh = sh * s
    }
    const sx = layer.scale * globalZoom * (layer.flipX ? -1 : 1)
    const sy = layer.scale * globalZoom * (layer.flipY ? -1 : 1)
    const cx = w * 0.5 + (layer.x / 100) * w * 0.5
    const cy = h * 0.5 + (layer.y / 100) * h * 0.5

    ctx.save()
    ctx.globalAlpha = Math.max(0, Math.min(1, layer.opacity))
    ctx.globalCompositeOperation = layer.blendMode || "source-over"
    ctx.filter = buildLayerCssFilter(layer, globalC, globalB, globalS)
    ctx.translate(cx, cy)
    if (Math.abs(layer.rotation) > 0.01) {
      ctx.rotate((layer.rotation * Math.PI) / 180)
    }
    ctx.scale(sx, sy)
    ctx.drawImage(drawable, -dw * 0.5, -dh * 0.5, dw, dh)
    ctx.restore()
  }

  function tick(dtMs = 16.67) {
    ensureCanvas()
    if (!ctx || !canvas) return false
    if (paused) {
      paused = false
      syncRuntimes()
    }
    const w = canvas.width
    const h = canvas.height
    const dt = Math.min(120, Math.max(0, Number(dtMs) || 16.67))

    ctx.save()
    ctx.globalAlpha = 1
    ctx.globalCompositeOperation = "source-over"
    ctx.filter = "none"
    ctx.fillStyle = "#08080a"
    ctx.fillRect(0, 0, w, h)

    const globalZoom = Math.max(0.25, Number(paramZoom()) || 1.0)
    const globalC = Math.max(0.2, Number(paramContrast()) || 1.0)
    const globalB = Math.max(0.2, Number(paramBrightness()) || 1.0)
    const globalS = Math.max(0, Number(paramSaturation()) || 1.0)

    let drawnCount = 0
    for (const layer of layers) {
      if (!layer.visible || layer.opacity <= 0.005) continue
      const rt = ensureRuntime(layer)
      if (!rt) continue

      if (layer.kind === "video" && rt.videoEl && rt.videoEl.readyState >= 2) {
        drawLayerDrawable(rt.videoEl, rt.videoEl.videoWidth || w, rt.videoEl.videoHeight || h, layer, w, h, globalZoom, globalC, globalB, globalS)
        drawnCount++
      } else if (layer.kind === "gif" && rt.gifFrames && rt.gifFrames.length > 0) {
        if (layer.playing) {
          rt.gifElapsed += dt * layer.speed
          const curDur = rt.gifFrames[rt.gifIdx].durationMs || 80
          if (rt.gifElapsed >= curDur) {
            rt.gifElapsed = rt.gifElapsed % curDur
            if (rt.gifIdx + 1 < rt.gifFrames.length) {
              rt.gifIdx++
            } else if (layer.loop) {
              rt.gifIdx = 0
            }
          }
        }
        const bmp = rt.gifFrames[rt.gifIdx].bitmap
        if (bmp) {
          drawLayerDrawable(bmp, bmp.width || w, bmp.height || h, layer, w, h, globalZoom, globalC, globalB, globalS)
          drawnCount++
        }
      } else if (rt.imgEl && rt.imgEl.complete && rt.imgEl.naturalWidth > 0) {
        drawLayerDrawable(rt.imgEl, rt.imgEl.naturalWidth, rt.imgEl.naturalHeight, layer, w, h, globalZoom, globalC, globalB, globalS)
        drawnCount++
      }
    }

    if (drawnCount === 0) {
      ctx.filter = "none"
      ctx.fillStyle = "rgba(237, 231, 220, 0.35)"
      ctx.font = "600 14px monospace"
      ctx.textAlign = "center"
      ctx.fillText(
        layers.length === 0
          ? "APOFENIA MÍDIA · ADICIONE VÍDEOS, IMAGENS OU GIFS"
          : "CARREGANDO CAMADAS DE MÍDIA…",
        w * 0.5,
        h * 0.5
      )
    }
    ctx.restore()

    const useDirect = Boolean(canvas && typeof isDirectAllowed === "function" && isDirectAllowed())
    setDirectVisible(useDirect)
    return useDirect
  }

  function pause() {
    paused = true
    setDirectVisible(false)
    for (const rt of runtimes.values()) {
      if (rt.videoEl && !rt.videoEl.paused) {
        try { rt.videoEl.pause() } catch {}
      }
    }
  }

  function destroy() {
    for (const rt of runtimes.values()) disposeRuntime(rt)
    runtimes.clear()
    layers = []
    setDirectVisible(false)
  }

  return {
    id: "media",
    blendModes: MEDIA_BLEND_MODES,
    fitModes: MEDIA_FIT_MODES,
    get canvas() { return canvas },
    get texture() { return texture },
    get directVisible() { return directVisible },
    get layers() { return getState() },
    declareParams,
    setLayers,
    addLayer,
    updateLayer,
    removeLayer,
    moveLayer,
    duplicateLayer,
    clearLayers,
    serializeLayers,
    getState,
    resize,
    tick,
    pause,
    destroy,
    setDirectVisible,
  }
}
