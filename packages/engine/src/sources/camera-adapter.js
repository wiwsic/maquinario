// ═══════════════════════════════════════════════════════════════════════════
// src/sources/camera-adapter.js
//
// Source Adapter plug-and-play para Câmera ao Vivo (`type: "camera"`):
//   - Suporta webcams USB, placas de captura UVC (MS2130/Cam Link/ATEM) e celular.
//   - Enumeração dinâmica de dispositivos (`deviceId`) + hot-plug (`devicechange`).
//   - 4 estilos otimizados para palco escuro (pelicula-bw, silhouette, invert-bw, raw)
//     + reação opcional ao áudio (`signalBus`) + cadeia completa de Post-FX Three.js.
//   - Fallback limpo caso nenhuma câmera esteja conectada (nunca derruba o show).
// ═══════════════════════════════════════════════════════════════════════════
import * as THREE from "three"
import { normalizeVisionMlEffect } from "../core/vision-ml.js"

export const CAMERA_STYLES = [
  { id: "pelicula-bw", label: "Película P&B (Alto Contraste)" },
  { id: "silhouette",  label: "Silhueta Extrema" },
  { id: "invert-bw",   label: "Negativo P&B" },
  { id: "raw",         label: "Cor Natural (Cru)" },
]

const VIRTUAL_CAM_RE = /obs\s*virtual|virtual\s*cam|manycam|snap\s*camera|droidcam|camtwist|splitcam|xsplit|epoccam|iriun|ndi\s*video|e2esoft|vcam|mmhmm|loom/i
const SWITCHER_LS_KEY = "apofenia:camera-switcher:v1"

export function isVirtualCameraLabel(label) {
  return VIRTUAL_CAM_RE.test(String(label || ""))
}

export function createCameraAdapter({
  signalBus,
  visionML = null,
  getDimensions,
  rendererDomElement,
  isDirectAllowed,
}) {
  let canvas = null
  let ctx = null
  let texture = null
  let videoEl = null
  let stream = null
  let ready = false
  let directVisible = false
  let devices = []
  let activeDeviceId = ""
  let styleId = "pelicula-bw"
  let mlConfig = { effectId: "none", p1: null, p2: null, p3: null, boostLight: false, flipX: true }
  let status = "off"
  let switcherSlots = [] // Array<{ deviceId: string, label: string }> (up to 9, mapped to keys 1..9)
  let switcherInitialized = false
  let globalHotkeys = false

  function loadSwitcherPrefs() {
    try {
      if (typeof window === "undefined" || !window.localStorage) return
      const raw = window.localStorage.getItem(SWITCHER_LS_KEY)
      if (!raw) return
      const parsed = JSON.parse(raw)
      if (parsed && typeof parsed === "object") {
        if (Array.isArray(parsed.slots)) {
          switcherSlots = parsed.slots
            .filter(s => s && (s.deviceId || s.label))
            .slice(0, 9)
            .map(s => ({ deviceId: String(s.deviceId || ""), label: String(s.label || "") }))
        }
        if (typeof parsed.initialized === "boolean") switcherInitialized = parsed.initialized
        if (typeof parsed.globalHotkeys === "boolean") globalHotkeys = parsed.globalHotkeys
      }
    } catch {}
  }

  function saveSwitcherPrefs() {
    try {
      if (typeof window === "undefined" || !window.localStorage) return
      window.localStorage.setItem(
        SWITCHER_LS_KEY,
        JSON.stringify({
          initialized: switcherInitialized,
          globalHotkeys,
          slots: switcherSlots.slice(0, 9),
        })
      )
    } catch {}
  }

  loadSwitcherPrefs()

  function resolveSlotDevice(slot) {
    if (!slot) return null
    if (slot.deviceId) {
      const byId = devices.find(d => d.deviceId === slot.deviceId)
      if (byId) return byId
    }
    if (slot.label) {
      const byLabel = devices.find(d => d.label === slot.label)
      if (byLabel) return byLabel
    }
    return null
  }

  function getSwitcherSlotsState() {
    return switcherSlots.slice(0, 9).map((s, idx) => {
      const match = resolveSlotDevice(s)
      const resolvedId = match ? match.deviceId : s.deviceId
      const resolvedLabel = (match && match.label) || s.label || `Câmera ${idx + 1}`
      return {
        slot: idx + 1,
        deviceId: resolvedId,
        label: resolvedLabel,
        isVirtual: isVirtualCameraLabel(resolvedLabel),
        connected: Boolean(match) || devices.length === 0,
        active: Boolean(ready && activeDeviceId && resolvedId && activeDeviceId === resolvedId),
      }
    })
  }

  function setSwitcherSlots(nextSlots) {
    switcherSlots = (Array.isArray(nextSlots) ? nextSlots : [])
      .filter(s => s && (s.deviceId || s.label))
      .slice(0, 9)
      .map(s => ({ deviceId: String(s.deviceId || ""), label: String(s.label || "") }))
    switcherInitialized = true
    saveSwitcherPrefs()
    return getSwitcherSlotsState()
  }

  function toggleSwitcherDevice(deviceId) {
    const dev = devices.find(d => d.deviceId === deviceId)
    const idx = switcherSlots.findIndex(
      s => (deviceId && s.deviceId === deviceId) || (dev && dev.label && s.label === dev.label)
    )
    if (idx >= 0) {
      switcherSlots.splice(idx, 1)
    } else if (switcherSlots.length < 9 && (dev || deviceId)) {
      switcherSlots.push({
        deviceId: dev ? dev.deviceId : String(deviceId),
        label: dev ? dev.label : String(deviceId),
      })
    }
    switcherInitialized = true
    saveSwitcherPrefs()
    return getSwitcherSlotsState()
  }

  function moveSwitcherSlot(fromIdx, toIdx) {
    const f = Number(fromIdx)
    const t = Number(toIdx)
    if (!Number.isInteger(f) || !Number.isInteger(t)) return getSwitcherSlotsState()
    if (f < 0 || f >= switcherSlots.length || t < 0 || t >= switcherSlots.length || f === t) {
      return getSwitcherSlotsState()
    }
    const [item] = switcherSlots.splice(f, 1)
    switcherSlots.splice(t, 0, item)
    switcherInitialized = true
    saveSwitcherPrefs()
    return getSwitcherSlotsState()
  }

  function autoFillPhysicalSlots() {
    const physical = devices.filter(d => !d.isVirtual && d.deviceId)
    switcherSlots = physical.slice(0, 9).map(d => ({ deviceId: d.deviceId, label: d.label }))
    switcherInitialized = true
    saveSwitcherPrefs()
    return getSwitcherSlotsState()
  }

  function setGlobalHotkeys(v) {
    globalHotkeys = Boolean(v)
    saveSwitcherPrefs()
    return globalHotkeys
  }

  async function switchToSlot(slotZeroBased) {
    const idx = Number(slotZeroBased)
    if (!Number.isInteger(idx) || idx < 0 || idx >= switcherSlots.length) {
      return { ok: false, slot: idx + 1, label: "" }
    }
    const slot = switcherSlots[idx]
    const match = resolveSlotDevice(slot)
    const targetId = match ? match.deviceId : slot.deviceId
    const label = (match && match.label) || slot.label || `CAM ${idx + 1}`
    if (!targetId) return { ok: false, slot: idx + 1, label }
    const ok = await start(targetId, styleId)
    return { ok, slot: idx + 1, label, deviceId: targetId }
  }
  let paramZoom = () => 1.0
  let paramContrast = () => 1.0
  let paramBrightness = () => 1.0
  let paramSaturation = () => 1.0

  // Clean declarative controls for Camera scenes — ZERO hardcoded audio by default.
  // The user can optionally click any parameter name in the Cockpit to connect sound
  // and save it with the scene.
  function declareParams() {
    if (signalBus && typeof signalBus.param === "function") {
      paramZoom = signalBus.param("camZoom", { label: "Zoom", min: 1.0, max: 2.4, step: 0.02, value: 1.0 })
      paramContrast = signalBus.param("camContrast", { label: "Contraste", min: 0.4, max: 2.6, step: 0.05, value: 1.0 })
      paramBrightness = signalBus.param("camBrightness", { label: "Brilho", min: 0.4, max: 2.0, step: 0.05, value: 1.0 })
      paramSaturation = signalBus.param("camSaturation", { label: "Saturação", min: 0.0, max: 2.4, step: 0.05, value: 1.0 })
    } else {
      paramZoom = () => 1.0
      paramContrast = () => 1.0
      paramBrightness = () => 1.0
      paramSaturation = () => 1.0
    }
  }

  function safeDims() {
    if (typeof getDimensions === "function") {
      try { return getDimensions() || { w: 1280, h: 720 } } catch {}
    }
    return { w: 1280, h: 720 }
  }

  function ensureCanvas() {
    if (canvas || typeof document === "undefined") return
    const { w, h } = safeDims()
    canvas = document.createElement("canvas")
    canvas.width = w
    canvas.height = h
    canvas.style.cssText =
      "position:fixed; left:-99999px; top:0; pointer-events:none;" +
      ` width:${w}px; height:${h}px;`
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
    const { w, h } = safeDims()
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

  async function refreshDevices() {
    if (typeof navigator === "undefined" || !navigator.mediaDevices || !navigator.mediaDevices.enumerateDevices) {
      devices = []
      return devices
    }
    try {
      const all = await navigator.mediaDevices.enumerateDevices()
      devices = all
        .filter(d => d.kind === "videoinput")
        .map((d, i) => {
          const label = d.label || `Câmera #${i + 1}`
          return {
            deviceId: d.deviceId,
            label,
            isVirtual: isVirtualCameraLabel(label),
          }
        })
      // Auto-seed switcher slots ONCE with physical (non-virtual) cameras so legacy
      // software cams like OBS Virtual Camera are excluded by default.
      if (!switcherInitialized && switcherSlots.length === 0) {
        const realNamed = devices.filter(d => d.deviceId && !d.isVirtual)
        if (realNamed.length > 0 && devices.some(d => d.label && !/^Câmera #\d+$/.test(d.label))) {
          switcherSlots = realNamed.slice(0, 9).map(d => ({ deviceId: d.deviceId, label: d.label }))
          switcherInitialized = true
          saveSwitcherPrefs()
        }
      } else if (switcherSlots.length > 0) {
        // Refresh rotated deviceIds when exact labels match
        let changed = false
        for (const s of switcherSlots) {
          if (s.label && !devices.some(d => d.deviceId === s.deviceId)) {
            const m = devices.find(d => d.label === s.label)
            if (m && m.deviceId) {
              s.deviceId = m.deviceId
              changed = true
            }
          }
        }
        if (changed) saveSwitcherPrefs()
      }
    } catch {}
    return devices
  }

  let startPromise = null
  let starting = false
  let videoFrameSeq = 0
  let vfcHandle = null
  let lastDrawSig = ""

  function attachFrameTracker(v) {
    videoFrameSeq = 0
    vfcHandle = null
    if (!v) return
    v._apfFrameSeq = 0
    if (typeof v.requestVideoFrameCallback === "function") {
      const onFrame = () => {
        if (videoEl !== v) return
        videoFrameSeq++
        v._apfFrameSeq = videoFrameSeq
        vfcHandle = v.requestVideoFrameCallback(onFrame)
      }
      vfcHandle = v.requestVideoFrameCallback(onFrame)
    }
  }

  function stopStream() {
    ready = false
    lastDrawSig = ""
    if (videoEl) {
      if (vfcHandle !== null && typeof videoEl.cancelVideoFrameCallback === "function") {
        try { videoEl.cancelVideoFrameCallback(vfcHandle) } catch {}
      }
      vfcHandle = null
      try { videoEl.pause(); videoEl.srcObject = null; videoEl.remove() } catch {}
      videoEl = null
    }
    if (stream) {
      for (const t of stream.getTracks()) {
        try { t.stop() } catch {}
      }
      stream = null
    }
    status = "off"
  }

  async function start(deviceId, style) {
    ensureCanvas()
    if (style) styleId = style
    const wantDevice = deviceId !== undefined ? (deviceId || "") : activeDeviceId
    // Prevent concurrent callers (e.g. render loop or layer compositor) from killing an in-flight getUserMedia!
    if (starting && startPromise && wantDevice === activeDeviceId) {
      return startPromise
    }
    if (ready && videoEl && stream && wantDevice === activeDeviceId) {
      return true
    }
    if (deviceId !== undefined) activeDeviceId = deviceId || ""
    if (typeof navigator === "undefined" || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      status = "sem API de câmera"
      return false
    }

    starting = true
    const run = (async () => {
      stopStream()
      status = "conectando…"
      try {
        const videoConstraints = {
          width: { ideal: 960 },
          height: { ideal: 540 },
          frameRate: { ideal: 60, min: 24 },
        }
        if (activeDeviceId) videoConstraints.deviceId = { exact: activeDeviceId }
        try {
          stream = await navigator.mediaDevices.getUserMedia({ video: videoConstraints, audio: false })
        } catch (firstErr) {
          // Fallback 1: relax frameRate constraint while keeping exact deviceId if available
          if (firstErr?.name === "OverconstrainedError") {
            const relaxed = { width: { ideal: 854 }, height: { ideal: 480 }, frameRate: { ideal: 30 } }
            if (activeDeviceId) relaxed.deviceId = { exact: activeDeviceId }
            try {
              stream = await navigator.mediaDevices.getUserMedia({ video: relaxed, audio: false })
            } catch {
              // Fallback 2: saved/stale deviceId not found — open default UVC camera
              activeDeviceId = ""
              stream = await navigator.mediaDevices.getUserMedia({
                video: { width: { ideal: 854 }, height: { ideal: 480 }, frameRate: { ideal: 30 } },
                audio: false,
              })
            }
          } else if (activeDeviceId && firstErr?.name === "NotFoundError") {
            activeDeviceId = ""
            stream = await navigator.mediaDevices.getUserMedia({
              video: { width: { ideal: 854 }, height: { ideal: 480 }, frameRate: { ideal: 30 } },
              audio: false,
            })
          } else {
            throw firstErr
          }
        }
        videoEl = document.createElement("video")
        videoEl.muted = true
        videoEl.playsInline = true
        videoEl.autoplay = true
        // Keep 1×1 px INSIDE the viewport (NEVER display:none or left:-99999px) so Chromium's
        // VideoFrameCompositor never throttles off-screen video decode FPS.
        videoEl.style.cssText =
          "position:fixed; left:0; top:0; width:1px; height:1px; opacity:0.001; pointer-events:none; z-index:-1;"
        videoEl.srcObject = stream
        document.body.appendChild(videoEl)
        attachFrameTracker(videoEl)
        try { await videoEl.play() } catch {}
        ready = true
        lastDrawSig = ""
        const track = stream.getVideoTracks()[0]
        try {
          const settings = track && typeof track.getSettings === "function" ? track.getSettings() : null
          if (settings && settings.deviceId) activeDeviceId = settings.deviceId
        } catch {}
        status = track && track.label ? `ok (${track.label.slice(0, 22)})` : "ok"
        await refreshDevices()
        return true
      } catch (err) {
        status = "erro: " + (err.message || err)
        ready = false
        return false
      } finally {
        starting = false
        startPromise = null
      }
    })()
    startPromise = run
    return run
  }

  function setStyle(s) {
    if (CAMERA_STYLES.some(x => x.id === s)) styleId = s
  }

  function setMlConfig(patch = {}) {
    if (!patch || typeof patch !== "object") return mlConfig
    if (patch.effectId !== undefined) mlConfig.effectId = normalizeVisionMlEffect(patch.effectId)
    if (patch.p1 !== undefined) mlConfig.p1 = patch.p1 === null ? null : Number(patch.p1)
    if (patch.p2 !== undefined) mlConfig.p2 = patch.p2 === null ? null : Number(patch.p2)
    if (patch.p3 !== undefined) mlConfig.p3 = patch.p3 === null ? null : Number(patch.p3)
    if (patch.boostLight !== undefined) mlConfig.boostLight = Boolean(patch.boostLight)
    if (patch.flipX !== undefined) mlConfig.flipX = Boolean(patch.flipX)
    lastDrawSig = ""
    return { ...mlConfig }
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

  function getCssFilter(contrastMult, brightnessMult, saturationMult) {
    const c = Math.max(0.2, contrastMult)
    const b = Math.max(0.2, brightnessMult)
    const s = Math.max(0, saturationMult)
    switch (styleId) {
      case "pelicula-bw": return `grayscale(1) contrast(${Math.round(185 * c)}%) brightness(${Math.round(95 * b)}%)`
      case "silhouette":  return `grayscale(1) contrast(${Math.round(360 * c)}%) brightness(${Math.round(90 * b)}%)`
      case "invert-bw":   return `grayscale(1) invert(1) contrast(${Math.round(175 * c)}%) brightness(${Math.round(100 * b)}%)`
      default: {
        if (Math.abs(c - 1) < 0.01 && Math.abs(b - 1) < 0.01 && Math.abs(s - 1) < 0.01) return "none"
        return `contrast(${Math.round(100 * c)}%) brightness(${Math.round(100 * b)}%) saturate(${Math.round(100 * s)}%)`
      }
    }
  }

  function tick() {
    ensureCanvas()
    if (!ctx || !canvas) return false
    const w = canvas.width
    const h = canvas.height

    if (ready && videoEl && videoEl.readyState >= 2) {
      // Strictly neutral by default — reacts ONLY if the user explicitly links a param to audio/MIDI
      const zoom = Math.max(0.5, Number(paramZoom()) || 1.0)
      const contrast = Number(paramContrast()) || 1.0
      const brightness = Number(paramBrightness()) || 1.0
      const saturation = Number(paramSaturation()) || 1.0
      const filterStr = getCssFilter(contrast, brightness, saturation)
      const frameTag = typeof videoEl.requestVideoFrameCallback === "function"
        ? videoFrameSeq
        : Math.round((videoEl.currentTime || 0) * 1000)
      const mlActive = mlConfig.effectId && mlConfig.effectId !== "none" && visionML && typeof visionML.renderEffect === "function"
      if (mlActive) {
        const mlOut = visionML.renderEffect(videoEl, {
          effectId: mlConfig.effectId,
          flipX: mlConfig.flipX,
          boostLight: mlConfig.boostLight,
          p1: mlConfig.p1,
          p2: mlConfig.p2,
          p3: mlConfig.p3,
        })
        if (mlOut) {
          lastDrawSig = ""
          ctx.fillStyle = "#08090d"
          ctx.fillRect(0, 0, w, h)
          const baseScale = Math.max(w / mlOut.width, h / mlOut.height) * zoom
          const dw = mlOut.width * baseScale
          const dh = mlOut.height * baseScale
          ctx.drawImage(mlOut, (w - dw) * 0.5, (h - dh) * 0.5, dw, dh)
          if (texture) texture.needsUpdate = true
        }
      } else {
        const sig = `${frameTag}|${w}x${h}|${styleId}|${zoom.toFixed(3)}|${filterStr}`

        // Skip redundant CPU 2D redraw + GPU texture upload when the camera has not delivered a new frame
        if (sig !== lastDrawSig) {
          lastDrawSig = sig
          const vw = videoEl.videoWidth || w
          const vh = videoEl.videoHeight || h
          const baseScale = Math.max(w / vw, h / vh) * zoom
          const dw = vw * baseScale
          const dh = vh * baseScale
          const dx = (w - dw) * 0.5
          const dy = (h - dh) * 0.5

          if (filterStr !== "none") {
            ctx.save()
            ctx.filter = filterStr
            ctx.drawImage(videoEl, dx, dy, dw, dh)
            ctx.restore()
          } else {
            ctx.drawImage(videoEl, dx, dy, dw, dh)
          }
          if (texture) texture.needsUpdate = true
        }
      }
    } else {
      const diagSig = `diag|${w}x${h}|${status}`
      if (diagSig !== lastDrawSig) {
        lastDrawSig = diagSig
        // Clean dark diagnostic screen when no camera is connected
        ctx.fillStyle = "#08090d"
        ctx.fillRect(0, 0, w, h)
        ctx.fillStyle = "rgba(160, 190, 230, 0.55)"
        ctx.font = "14px monospace"
        ctx.textAlign = "center"
        ctx.fillText(`APOFENIA CAMERA · ${status}`, w * 0.5, h * 0.5)
        if (texture) texture.needsUpdate = true
      }
    }

    const useDirect = Boolean(canvas && isDirectAllowed())
    setDirectVisible(useDirect)
    return useDirect
  }

  function pause() {
    setDirectVisible(false)
  }

  if (typeof navigator !== "undefined" && navigator.mediaDevices && navigator.mediaDevices.addEventListener) {
    navigator.mediaDevices.addEventListener("devicechange", () => refreshDevices())
  }

  return {
    id: "camera",
    styles: CAMERA_STYLES,
    get ready() { return ready },
    get starting() { return starting },
    get videoEl() { return videoEl },
    get canvas() { return canvas },
    get texture() { return texture },
    get directVisible() { return directVisible },
    get devices() { return devices },
    get activeDeviceId() { return activeDeviceId },
    get styleId() { return styleId },
    get mlConfig() { return { ...mlConfig } },
    get status() { return status },
    get switcherSlots() { return getSwitcherSlotsState() },
    get globalHotkeys() { return globalHotkeys },
    refreshDevices,
    start,
    stop: stopStream,
    setStyle,
    setMlConfig,
    declareParams,
    setSwitcherSlots,
    toggleSwitcherDevice,
    moveSwitcherSlot,
    autoFillPhysicalSlots,
    setGlobalHotkeys,
    switchToSlot,
    resize,
    tick,
    pause,
    setDirectVisible,
  }
}
