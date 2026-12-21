// ═══════════════════════════════════════════════════════════════════════════
// src/stage-fx.js
//
// Controles mestres e efeitos momentâneos de palco do Apofenia:
//   - Master Blackout + Dimmer (0..1) suave por cima de todas as camadas visuais
//   - Crossfade suave entre faixas de qualquer motor (Hydra ↔ p5 ↔ Physarum ↔ Cam)
//   - Performance Punch FX de custo ~0% (camadas GPU compositor):
//       • White Flash (Q)  — clarão branco com decay suave
//       • Invert (W)       — inversão total via mix-blend-mode: difference (não inverte HUD)
//       • Strobe (E)       — pulso estroboscópico rápido (~14 Hz)
//       • Freeze (F)       — congela o quadro atual mantendo áudio/BPM vivos
// ═══════════════════════════════════════════════════════════════════════════

export function createStageFX({ mountEl = null } = {}) {
  let blackout = false
  let dimmer = 1.0
  let crossfadeMs = 280
  let inverted = false
  let strobe = false
  let frozen = false

  let xfadeTimer = null
  let flashTimer = null

  let blackoutEl = null
  let invertEl = null
  let strobeEl = null
  let flashEl = null
  let xfadeCanvas = null
  let xfadeCtx = null

  const listeners = new Set()
  function emit() {
    for (const fn of listeners) {
      try { fn(api) } catch (e) { console.error("[stage-fx]", e) }
    }
  }

  function ensureDOM() {
    const host = mountEl || (typeof document !== "undefined" ? document.body : null)
    if (typeof document === "undefined" || !host) return
    const pos = mountEl ? "position:absolute; inset:0;" : "position:fixed; inset:0;"
    const size = mountEl ? "width:100%; height:100%;" : "width:100vw; height:100vh;"
    if (!invertEl) {
      invertEl = document.createElement("div")
      invertEl.id = "apofenia-invert"
      // Pure white with mix-blend-mode: difference inverts every layer beneath
      // (canvas + image/video overlays) without inverting HUD/Matrix above!
      invertEl.style.cssText =
        `${pos} background:#fff; mix-blend-mode:difference;` +
        " pointer-events:none; z-index:780; display:none;"
      host.appendChild(invertEl)
    }
    if (!strobeEl) {
      strobeEl = document.createElement("div")
      strobeEl.id = "apofenia-strobe"
      strobeEl.style.cssText =
        `${pos} background:#fff; pointer-events:none;` +
        " z-index:785; opacity:0; display:none;"
      host.appendChild(strobeEl)
    }
    if (!flashEl) {
      flashEl = document.createElement("div")
      flashEl.id = "apofenia-flash"
      flashEl.style.cssText =
        `${pos} background:#fff; pointer-events:none;` +
        " z-index:790; opacity:0; visibility:hidden;"
      host.appendChild(flashEl)
    }
    if (!blackoutEl) {
      blackoutEl = document.createElement("div")
      blackoutEl.id = "apofenia-blackout"
      blackoutEl.style.cssText =
        `${pos} background:#000; pointer-events:none;` +
        " z-index:800; opacity:0; transition:opacity 0.35s ease;"
      host.appendChild(blackoutEl)
    }
    if (!xfadeCanvas) {
      xfadeCanvas = document.createElement("canvas")
      xfadeCanvas.id = "apofenia-xfade"
      xfadeCanvas.style.cssText =
        `${pos} ${size} object-fit:cover;` +
        " pointer-events:none; z-index:450; opacity:0; visibility:hidden;"
      host.appendChild(xfadeCanvas)
      xfadeCtx = xfadeCanvas.getContext("2d")
    }
  }

  function applyCurtain() {
    ensureDOM()
    if (!blackoutEl) return
    const darkness = blackout ? 1 : Math.max(0, Math.min(1, 1 - dimmer))
    blackoutEl.style.opacity = darkness.toFixed(3)
  }

  function setBlackout(on) {
    blackout = Boolean(on)
    applyCurtain()
    emit()
  }

  function toggleBlackout() {
    setBlackout(!blackout)
    return blackout
  }

  function setDimmer(v) {
    const n = Number(v)
    if (!Number.isFinite(n)) return
    dimmer = Math.max(0, Math.min(1, n))
    if (dimmer > 0 && blackout) blackout = false
    applyCurtain()
    emit()
  }

  function cancelCrossfade() {
    clearTimeout(xfadeTimer)
    xfadeTimer = null
    if (xfadeCanvas) {
      xfadeCanvas.style.transition = "none"
      xfadeCanvas.style.opacity = "0"
      xfadeCanvas.style.visibility = "hidden"
    }
  }

  function setCrossfadeMs(ms) {
    const n = Number(ms)
    if (!Number.isFinite(n)) return
    crossfadeMs = Math.max(0, Math.min(3000, Math.round(n)))
    if (crossfadeMs === 0) cancelCrossfade()
    emit()
  }

  function setInvert(on) {
    inverted = Boolean(on)
    ensureDOM()
    if (invertEl) invertEl.style.display = inverted ? "block" : "none"
    emit()
  }
  function toggleInvert() {
    setInvert(!inverted)
    return inverted
  }

  function setStrobe(on) {
    strobe = Boolean(on)
    ensureDOM()
    if (strobeEl) {
      strobeEl.style.display = strobe ? "block" : "none"
      if (!strobe) strobeEl.style.opacity = "0"
    }
    emit()
  }
  function toggleStrobe() {
    setStrobe(!strobe)
    return strobe
  }

  function setFreeze(on) {
    frozen = Boolean(on)
    emit()
  }
  function toggleFreeze() {
    setFreeze(!frozen)
    return frozen
  }

  function triggerFlash(durationMs = 260) {
    ensureDOM()
    if (!flashEl) return
    clearTimeout(flashTimer)
    flashEl.style.transition = "none"
    flashEl.style.visibility = "visible"
    flashEl.style.opacity = "0.92"
    void flashEl.offsetWidth
    flashEl.style.transition = `opacity ${durationMs}ms ease-out`
    flashEl.style.opacity = "0"
    flashTimer = setTimeout(() => {
      if (flashEl) flashEl.style.visibility = "hidden"
    }, durationMs + 30)
  }

  // Called once per rAF when strobe is active (~14 Hz square flash)
  function tick(nowMs) {
    if (!strobe || !strobeEl) return
    const on = Math.floor(nowMs / 36) % 2 === 0
    strobeEl.style.opacity = on ? "0.85" : "0"
  }

  function triggerCrossfade(outgoingCanvas) {
    if (crossfadeMs <= 0 || !outgoingCanvas || typeof document === "undefined") {
      cancelCrossfade()
      return
    }
    ensureDOM()
    if (!xfadeCanvas || !xfadeCtx) return
    const srcW = outgoingCanvas.width || window.innerWidth
    const srcH = outgoingCanvas.height || window.innerHeight
    if (srcW <= 0 || srcH <= 0) return

    // Cap 2D snapshot buffer to max 640px wide to avoid expensive synchronous GPU readbacks
    const scale = srcW > 640 ? 640 / srcW : 1
    const w = Math.max(16, Math.round(srcW * scale))
    const h = Math.max(16, Math.round(srcH * scale))

    clearTimeout(xfadeTimer)
    if (xfadeCanvas.width !== w || xfadeCanvas.height !== h) {
      xfadeCanvas.width = w
      xfadeCanvas.height = h
    }
    try {
      xfadeCtx.clearRect(0, 0, w, h)
      xfadeCtx.drawImage(outgoingCanvas, 0, 0, w, h)
    } catch {
      cancelCrossfade()
      return
    }

    xfadeCanvas.style.transition = "none"
    xfadeCanvas.style.visibility = "visible"
    xfadeCanvas.style.opacity = "1"
    void xfadeCanvas.offsetWidth
    xfadeCanvas.style.transition = `opacity ${crossfadeMs}ms ease-out`
    xfadeCanvas.style.opacity = "0"

    xfadeTimer = setTimeout(() => {
      if (xfadeCanvas) xfadeCanvas.style.visibility = "hidden"
    }, crossfadeMs + 30)
  }

  const api = {
    get blackout() { return blackout },
    get dimmer() { return dimmer },
    get crossfadeMs() { return crossfadeMs },
    get inverted() { return inverted },
    get strobe() { return strobe },
    get frozen() { return frozen },
    setBlackout,
    toggleBlackout,
    setDimmer,
    setCrossfadeMs,
    setInvert,
    toggleInvert,
    setStrobe,
    toggleStrobe,
    setFreeze,
    toggleFreeze,
    triggerFlash,
    tick,
    triggerCrossfade,
    cancelCrossfade,
    onChange(fn) {
      listeners.add(fn)
      return () => listeners.delete(fn)
    },
  }

  return api
}
