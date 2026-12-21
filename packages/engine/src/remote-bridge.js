// ═══════════════════════════════════════════════════════════════════════════
// src/remote-bridge.js
//
// Ponte Dual-Screen via BroadcastChannel ("apofenia-control") entre a janela
// de projeção (?set=1 / ?set=1&output=1) e o Cockpit do Operador (controller.html)
// / Virtual MIDI standalone (virtual-midi.html).
//
// Program Monitor de alta performance (Zero-JPEG / Zero-Base64):
//   - Usa OffscreenCanvas (2D GPU-accelerated) + transferToImageBitmap() para
//     enviar frames ImageBitmap direto via BroadcastChannel sem bloquear a
//     main thread com codificação JPEG/Base64.
//   - Perfis dinâmicos solicitados pelo Controller (ex.: 480×270@15, 640×360@30,
//     960×540@45, 800×450@60) com backpressure automático e fallback seguro.
// ═══════════════════════════════════════════════════════════════════════════

export const APOFENIA_CHANNEL = "apofenia-control"

export const PREVIEW_PRESETS = {
  off:   { id: "off",   label: "OFF",   width: 0,   height: 0,   fps: 0 },
  eco:   { id: "eco",   label: "ECO",   width: 480, height: 270, fps: 15 },
  med:   { id: "med",   label: "30P",   width: 640, height: 360, fps: 30 },
  hd:    { id: "hd",    label: "HD",    width: 960, height: 540, fps: 45 },
  fps60: { id: "fps60", label: "60P",   width: 800, height: 450, fps: 60 },
}

export function clampPreviewProfile(cfg) {
  const width = Math.max(160, Math.min(1280, Math.round(Number(cfg && cfg.width) || 640)))
  const height = Math.max(90, Math.min(720, Math.round(Number(cfg && cfg.height) || 360)))
  const fps = Math.max(5, Math.min(60, Math.round(Number(cfg && cfg.fps) || 30)))
  return { width, height, fps }
}

export function createRemoteBridge({ getSnapshot, handleCommand, isPaused = null }) {
  if (typeof BroadcastChannel === "undefined") {
    return {
      pushState() {},
      sendRaw() {},
      shouldCapturePreview: () => false,
      pushPreview() {},
      destroy() {},
    }
  }

  const ch = new BroadcastChannel(APOFENIA_CHANNEL)
  let timer = null
  let previewEnabled = false
  let previewProfile = { width: 640, height: 360, fps: 30 }
  let lastControllerPing = 0
  let lastPreviewSentAt = 0

  // Reusable GPU-backed capture surface
  let offscreen = null
  let offCtx = null
  let offW = 0
  let offH = 0
  let fallbackCanvas = null
  let fallbackCtx = null
  let bitmapSupported = true
  let asyncInFlight = false

  function pushState() {
    let snap = null
    try {
      snap = getSnapshot()
    } catch (err) {
      console.error("[apofenia-remote] getSnapshot() error:", err)
      return
    }
    try {
      ch.postMessage({ type: "state", payload: snap })
    } catch (err) {
      // Never fail silently on DataCloneError: sanitize to plain JSON and warn clearly
      console.warn("[apofenia-remote] pushState DataClone fallback:", err)
      try {
        ch.postMessage({ type: "state", payload: JSON.parse(JSON.stringify(snap)) })
      } catch (err2) {
        console.error("[apofenia-remote] pushState failed:", err2)
      }
    }
  }

  function applyPreviewConfig(msg) {
    if (typeof msg.enabled === "boolean") previewEnabled = msg.enabled
    else if (typeof msg.wantPreview === "boolean") previewEnabled = msg.wantPreview
    if (msg.preview && typeof msg.preview === "object") {
      if (typeof msg.preview.enabled === "boolean") previewEnabled = msg.preview.enabled
      if (msg.preview.width || msg.preview.height || msg.preview.fps) {
        previewProfile = clampPreviewProfile({ ...previewProfile, ...msg.preview })
      }
    } else if (msg.width || msg.height || msg.fps) {
      previewProfile = clampPreviewProfile({ ...previewProfile, ...msg })
    }
  }

  function shouldCapturePreview() {
    if (!previewEnabled || asyncInFlight) return false
    const now = performance.now()
    if (now - lastControllerPing > 3500) return false
    const minInterval = Math.max(14, Math.floor(1000 / previewProfile.fps) - 1)
    return now - lastPreviewSentAt >= minInterval
  }

  function ensureOffscreen(w, h) {
    if (typeof OffscreenCanvas === "undefined") return null
    if (!offscreen || offW !== w || offH !== h) {
      offscreen = new OffscreenCanvas(w, h)
      offCtx = offscreen.getContext("2d", { alpha: false, desynchronized: true }) || offscreen.getContext("2d")
      offW = w
      offH = h
    }
    return offCtx ? offscreen : null
  }

  function ensureFallbackCanvas(w, h) {
    if (typeof document === "undefined") return null
    if (!fallbackCanvas) {
      fallbackCanvas = document.createElement("canvas")
      fallbackCtx = fallbackCanvas.getContext("2d", { alpha: false })
    }
    if (fallbackCanvas.width !== w || fallbackCanvas.height !== h) {
      fallbackCanvas.width = w
      fallbackCanvas.height = h
    }
    return fallbackCtx ? fallbackCanvas : null
  }

  function pushPreview(sourceCanvas, stageFX) {
    if (!sourceCanvas || !shouldCapturePreview()) return
    const now = performance.now()
    lastPreviewSentAt = now

    const w = previewProfile.width
    const h = previewProfile.height
    const srcW = sourceCanvas.width || sourceCanvas.videoWidth || w
    const srcH = sourceCanvas.height || sourceCanvas.videoHeight || h
    if (srcW < 2 || srcH < 2) return

    // Preserve aspect ratio with letterbox/cover-fit cleanly
    const darkness = stageFX
      ? (stageFX.blackout ? 1 : Math.max(0, Math.min(1, 1 - stageFX.dimmer)))
      : 0

    // Fast path 1: OffscreenCanvas → transferToImageBitmap (zero-JPEG, GPU mailbox)
    if (bitmapSupported) {
      const osc = ensureOffscreen(w, h)
      if (osc && offCtx && typeof osc.transferToImageBitmap === "function") {
        try {
          offCtx.drawImage(sourceCanvas, 0, 0, w, h)
          const bitmap = osc.transferToImageBitmap()
          ch.postMessage({
            type: "preview-bitmap",
            bitmap,
            w,
            h,
            darkness,
            inverted: Boolean(stageFX && stageFX.inverted),
            ts: now,
          })
          // BroadcastChannel structured-clones synchronously; free sender handle immediately.
          bitmap.close()
          return
        } catch {
          bitmapSupported = false
        }
      }
    }

    // Fast path 2: HTMLCanvas + async createImageBitmap (zero-JPEG)
    const fc = ensureFallbackCanvas(w, h)
    if (!fc || !fallbackCtx) return
    try {
      fallbackCtx.drawImage(sourceCanvas, 0, 0, w, h)
      if (bitmapSupported && typeof createImageBitmap === "function") {
        asyncInFlight = true
        createImageBitmap(fc)
          .then(bitmap => {
            asyncInFlight = false
            try {
              ch.postMessage({
                type: "preview-bitmap",
                bitmap,
                w,
                h,
                darkness,
                inverted: Boolean(stageFX && stageFX.inverted),
                ts: performance.now(),
              })
            } catch {
              bitmapSupported = false
            } finally {
              try { bitmap.close() } catch {}
            }
          })
          .catch(() => {
            asyncInFlight = false
            bitmapSupported = false
          })
        return
      }

      // Ultimate fallback: JPEG dataUrl
      if (darkness > 0.01) {
        fallbackCtx.fillStyle = `rgba(0,0,0,${darkness.toFixed(2)})`
        fallbackCtx.fillRect(0, 0, w, h)
      }
      const dataUrl = fc.toDataURL("image/jpeg", 0.72)
      ch.postMessage({ type: "preview", dataUrl, w, h })
    } catch {}
  }

  // High-frequency commands (e.g. continuous virtual MIDI knob drags) skip immediate
  // full-state broadcast to stay ultra-responsive (the 160ms heartbeat syncs telemetry).
  const SILENT_CMD_ACTIONS = new Set(["virtualMidiCC", "virtualMidiBatch"])

  ch.onmessage = e => {
    if (isPaused && isPaused()) return
    const msg = e.data
    if (!msg || typeof msg !== "object") return
    lastControllerPing = performance.now()
    applyPreviewConfig(msg)

    if (msg.type === "preview-sub") return
    if (msg.type === "ping" || msg.type === "request-state") {
      pushState()
      return
    }
    if (msg.type === "cmd" && msg.action) {
      try {
        handleCommand(msg.action, msg.payload)
      } catch (err) {
        console.error("[apofenia-remote] cmd error:", msg.action, err)
      }
      if (!SILENT_CMD_ACTIONS.has(msg.action)) {
        pushState()
      }
    }
  }

  // Heartbeat state push (~6 Hz) ONLY while a controller/station has pinged recently
  // (avoids wasting CPU/GC serializing full stage snapshots in solo/touch modes).
  timer = setInterval(() => {
    if (isPaused && isPaused()) return
    if (lastControllerPing > 0 && performance.now() - lastControllerPing <= 4000) {
      pushState()
    }
  }, 160)
  if (!isPaused || !isPaused()) pushState()

  return {
    pushState,
    sendRaw(msg) {
      try {
        ch.postMessage(msg)
      } catch (err) {
        console.warn("[apofenia-remote] sendRaw DataClone fallback:", err)
        try {
          ch.postMessage(JSON.parse(JSON.stringify(msg)))
        } catch (err2) {
          console.error("[apofenia-remote] sendRaw failed:", err2)
        }
      }
    },
    shouldCapturePreview,
    pushPreview,
    destroy() {
      if (timer) clearInterval(timer)
      try { ch.close() } catch {}
    },
  }
}
