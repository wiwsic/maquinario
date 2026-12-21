// ═══════════════════════════════════════════════════════════════════════════
// src/core/perf-monitor.js
//
// Medidor de FPS Efetivo Real (Wall-Clock) & Telemetria de Projeção do Apofenia:
//   - Mede frames realmente apresentados na janela de projeção nos últimos 1000ms
//     de relógio real (cai para 0 FPS imediatamente se rAF pausar/throttlar).
//   - Calcula 1% Low FPS, frame-time (média, p95, máximo), tempo de render CPU,
//     frames dropados e estado real de foco/visibilidade (`document.hasFocus()`,
//     `document.visibilityState`).
//   - Expõe `totalFrames` monotônico para o Cockpit validar independentemente
//     `ΔtotalFrames / Δt` usando o relógio da aba ativa (prova contra throttling).
//   - Inclui HUD diagnóstico opcional direto na janela de projeção (OFF por padrão,
//     paleta Gallery Monograph P3 · ZERO verde, custo < 0.1ms).
// ═══════════════════════════════════════════════════════════════════════════

const STD_REFRESH_RATES = [30, 50, 60, 75, 90, 120, 144, 165, 240]

function snapRefreshHz(rawHz) {
  if (!Number.isFinite(rawHz) || rawHz < 20) return 60
  let best = 60
  let bestDiff = Infinity
  for (const r of STD_REFRESH_RATES) {
    const d = Math.abs(rawHz - r)
    if (d < bestDiff) {
      bestDiff = d
      best = r
    }
  }
  return bestDiff <= best * 0.16 ? best : Math.round(rawHz)
}

function percentile(sorted, p) {
  if (!sorted.length) return 0
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.floor(sorted.length * p)))
  return sorted[idx]
}

export function createPerfMonitor({ windowMs = 1000, historySize = 48 } = {}) {
  const tsWindow = [] // wall-clock timestamps (ms) of frames in last `windowMs`
  const dtHistory = [] // recent inter-frame durations (ms)
  const renderHistory = [] // recent stepAndRender() CPU/submit durations (ms)
  const dropTimestamps = [] // timestamps of dropped frames in last 5s

  let totalFrames = 0
  let totalDropped = 0
  let lastFrameAt = 0
  let screenHzEst = 60
  let hudEnabled = false
  let minStableDt = 16.67

  function reset() {
    tsWindow.length = 0
    dtHistory.length = 0
    renderHistory.length = 0
    dropTimestamps.length = 0
    lastFrameAt = 0
  }

  function pruneWindow(now) {
    const cutoff = now - windowMs
    while (tsWindow.length > 0 && tsWindow[0] < cutoff) {
      tsWindow.shift()
    }
    const dropCutoff = now - 5000
    while (dropTimestamps.length > 0 && dropTimestamps[0] < dropCutoff) {
      dropTimestamps.shift()
    }
  }

  function recordFrame(now = performance.now(), renderMs = 0) {
    totalFrames++
    if (lastFrameAt > 0) {
      const dt = now - lastFrameAt
      // Ignore giant multi-second resume gaps so a manual unpause doesn't corrupt stats forever
      if (dt > 0.5 && dt < 2500) {
        dtHistory.push(dt)
        if (dtHistory.length > historySize) dtHistory.shift()

        // Track native refresh cadence when frames are flowing smoothly
        if (dt >= 3.5 && dt <= 36) {
          minStableDt = minStableDt * 0.92 + Math.min(minStableDt, dt) * 0.08
          if (dt < minStableDt) minStableDt = dt * 0.4 + minStableDt * 0.6
        }

        // A frame is considered "dropped" if interval > 1.55× expected cadence (min threshold 26ms)
        const expectedDt = Math.max(1000 / Math.max(30, screenHzEst), 16.67)
        if (dt > Math.max(26, expectedDt * 1.55)) {
          totalDropped++
          dropTimestamps.push(now)
        }
      }
    }
    lastFrameAt = now
    tsWindow.push(now)
    pruneWindow(now)

    if (Number.isFinite(renderMs) && renderMs >= 0) {
      renderHistory.push(renderMs)
      if (renderHistory.length > 30) renderHistory.shift()
    }

    // Update estimated monitor Hz from the 20th-percentile dt (fast steady frames)
    if (dtHistory.length >= 12) {
      const sorted = dtHistory.slice().sort((a, b) => a - b)
      const p20 = percentile(sorted, 0.2)
      if (p20 >= 3.5 && p20 <= 36) {
        screenHzEst = snapRefreshHz(1000 / p20)
      }
    }
  }

  function getSnapshot(now = performance.now(), extra = {}) {
    pruneWindow(now)
    const lastFrameAgeMs = lastFrameAt > 0 ? Math.max(0, Math.round(now - lastFrameAt)) : 0

    // True wall-clock effective FPS over the last `windowMs`
    let effectiveFps = 0
    if (lastFrameAt > 0 && lastFrameAgeMs <= windowMs + 200) {
      if (tsWindow.length >= 2) {
        // Measure over max(actual span, elapsed including current tail) so stalls immediately decay FPS!
        const first = tsWindow[0]
        const spanMs = Math.max(now - first, tsWindow[tsWindow.length - 1] - first, 1)
        const count = tsWindow.length - 1
        effectiveFps = (count * 1000) / spanMs
      } else if (tsWindow.length === 1 && lastFrameAgeMs < windowMs) {
        const lastDt = dtHistory.length > 0 ? dtHistory[dtHistory.length - 1] : 1000
        effectiveFps = 1000 / Math.max(lastDt, lastFrameAgeMs, 16.67)
      }
      // If a stall is happening right now (>250ms since last frame), reflect it immediately
      if (lastFrameAgeMs > 250) {
        effectiveFps = Math.min(effectiveFps, 1000 / lastFrameAgeMs)
      }
    }
    effectiveFps = Math.round(effectiveFps * 10) / 10

    // Frame-time percentiles (avg, p95, max, 1% low FPS)
    let frameMsAvg = 0
    let frameMsP95 = 0
    let frameMsMax = 0
    let low1Fps = 0
    if (dtHistory.length > 0) {
      let sum = 0
      for (let i = 0; i < dtHistory.length; i++) sum += dtHistory[i]
      frameMsAvg = Math.round((sum / dtHistory.length) * 10) / 10
      const sorted = dtHistory.slice().sort((a, b) => a - b)
      frameMsP95 = Math.round(percentile(sorted, 0.95) * 10) / 10
      frameMsMax = Math.round(sorted[sorted.length - 1] * 10) / 10
      const worstDt = Math.max(frameMsP95, lastFrameAgeMs > 120 ? lastFrameAgeMs : 0)
      low1Fps = worstDt > 0 ? Math.round((1000 / worstDt) * 10) / 10 : effectiveFps
    }

    let renderMsAvg = 0
    if (renderHistory.length > 0) {
      let sum = 0
      for (let i = 0; i < renderHistory.length; i++) sum += renderHistory[i]
      renderMsAvg = Math.round((sum / renderHistory.length) * 10) / 10
    }

    const visibilityState =
      typeof document !== "undefined" && document.visibilityState
        ? document.visibilityState
        : "visible"
    const hasFocus =
      typeof document !== "undefined" && typeof document.hasFocus === "function"
        ? Boolean(document.hasFocus())
        : true

    const isEmbedded = Boolean(extra.isEmbedded)
    const maxFpsCap = Number(extra.maxFpsCap) || 0
    const targetFps = maxFpsCap > 0 ? Math.min(maxFpsCap, screenHzEst) : Math.min(60, screenHzEst)

    let throttleReason = "ok"
    let throttled = false
    if (visibilityState === "hidden") {
      throttled = true
      throttleReason = "hidden"
    } else if (totalFrames > 5 && lastFrameAgeMs > 380) {
      throttled = true
      throttleReason = "stalled"
    } else if (totalFrames > 15 && !isEmbedded && !hasFocus && effectiveFps < Math.min(28, targetFps * 0.55)) {
      throttled = true
      throttleReason = "unfocused-drop"
    } else if (totalFrames > 15 && effectiveFps < Math.min(24, targetFps * 0.45)) {
      throttled = true
      throttleReason = "gpu-heavy"
    }

    return {
      effectiveFps,
      low1Fps,
      frameMsAvg,
      frameMsP95,
      frameMsMax,
      renderMsAvg,
      droppedRecent: dropTimestamps.length,
      totalDropped,
      totalFrames,
      lastFrameAgeMs,
      screenHzEst,
      visibilityState,
      hasFocus,
      throttled,
      throttleReason,
      hudEnabled,
      dpr: typeof window !== "undefined" ? Math.round((window.devicePixelRatio || 1) * 100) / 100 : 1,
      recentDt: dtHistory.map(v => Math.min(120, Math.round(v))),
      wallTs: Date.now(),
    }
  }

  return {
    recordFrame,
    getSnapshot,
    reset,
    get hudEnabled() {
      return hudEnabled
    },
    setHudEnabled(v) {
      hudEnabled = Boolean(v)
    },
    toggleHud() {
      hudEnabled = !hudEnabled
      return hudEnabled
    },
    get totalFrames() {
      return totalFrames
    },
  }
}

// ─── Optional On-Projector Diagnostic HUD (OFF by default, ZERO green) ───────
export function createProjectionPerfHud(perfMonitor, getExtraInfo) {
  let rootEl = null
  let fpsEl = null
  let badgeEl = null
  let metaEl = null
  let sparkCanvas = null
  let sparkCtx = null
  let lastDrawAt = 0

  function ensureDom() {
    if (rootEl || typeof document === "undefined" || !document.body) return
    rootEl = document.createElement("div")
    rootEl.id = "apofenia-proj-perf-hud"
    rootEl.style.cssText =
      "position:fixed; top:14px; right:14px; z-index:99999; pointer-events:none;" +
      "width:236px; padding:10px 12px; border-radius:9px;" +
      "background:rgba(24,22,20,0.88); color:#ede7dc;" +
      "border:1px solid rgba(237,231,220,0.22); backdrop-filter:blur(6px);" +
      "font:11px/1.35 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace;" +
      "box-shadow:0 8px 24px rgba(0,0,0,0.45); display:none;"

    const topRow = document.createElement("div")
    topRow.style.cssText = "display:flex; align-items:baseline; justify-content:space-between; gap:8px; margin-bottom:5px;"

    fpsEl = document.createElement("div")
    fpsEl.style.cssText = "font-size:20px; font-weight:700; letter-spacing:-0.02em; color:#ede7dc;"
    fpsEl.textContent = "— FPS"

    badgeEl = document.createElement("span")
    badgeEl.style.cssText =
      "font-size:9.5px; font-weight:700; letter-spacing:0.06em; text-transform:uppercase;" +
      "padding:2px 6px; border-radius:99px; border:1px solid rgba(223,176,106,0.5);" +
      "background:rgba(223,176,106,0.14); color:#dfb06a;"
    badgeEl.textContent = "PROJEÇÃO"

    topRow.appendChild(fpsEl)
    topRow.appendChild(badgeEl)

    sparkCanvas = document.createElement("canvas")
    sparkCanvas.width = 212
    sparkCanvas.height = 34
    sparkCanvas.style.cssText =
      "display:block; width:212px; height:34px; border-radius:4px;" +
      "background:rgba(12,11,10,0.72); border:1px solid rgba(237,231,220,0.12); margin-bottom:6px;"
    sparkCtx = sparkCanvas.getContext("2d")

    metaEl = document.createElement("div")
    metaEl.style.cssText = "font-size:10px; color:#b8afa3; display:flex; flex-direction:column; gap:2px;"

    rootEl.appendChild(topRow)
    rootEl.appendChild(sparkCanvas)
    rootEl.appendChild(metaEl)
    document.body.appendChild(rootEl)
  }

  function update(now = performance.now(), force = false) {
    if (!perfMonitor.hudEnabled) {
      if (rootEl) rootEl.style.display = "none"
      return
    }
    ensureDom()
    if (!rootEl) return
    rootEl.style.display = "block"
    if (!force && now - lastDrawAt < 220) return
    lastDrawAt = now

    const extra = typeof getExtraInfo === "function" ? getExtraInfo() : {}
    const s = perfMonitor.getSnapshot(now, extra)

    // Strict Gallery Monograph P3 palette (Ivory / Gold / Cobalt / Terracotta — ZERO green)
    const accentColor = s.throttled
      ? "#d9624c"
      : s.effectiveFps < 45
        ? "#dfb06a"
        : "#ede7dc"

    fpsEl.style.color = accentColor
    fpsEl.textContent = `${s.effectiveFps.toFixed(1)} FPS`

    if (s.visibilityState === "hidden") {
      badgeEl.textContent = "OCULTA · THROTTLE"
      badgeEl.style.color = "#d9624c"
      badgeEl.style.borderColor = "rgba(217,98,76,0.7)"
      badgeEl.style.background = "rgba(217,98,76,0.18)"
    } else if (s.throttled) {
      badgeEl.textContent = s.hasFocus ? "QUEDA GPU" : "SEM FOCO · QUEDA"
      badgeEl.style.color = "#d9624c"
      badgeEl.style.borderColor = "rgba(217,98,76,0.7)"
      badgeEl.style.background = "rgba(217,98,76,0.18)"
    } else if (!s.hasFocus) {
      badgeEl.textContent = "2ª TELA · SEM FOCO"
      badgeEl.style.color = "#789cf5"
      badgeEl.style.borderColor = "rgba(120,156,245,0.55)"
      badgeEl.style.background = "rgba(120,156,245,0.15)"
    } else {
      badgeEl.textContent = "FOCADA · OK"
      badgeEl.style.color = "#dfb06a"
      badgeEl.style.borderColor = "rgba(223,176,106,0.5)"
      badgeEl.style.background = "rgba(223,176,106,0.14)"
    }

    const resLabel = extra.width && extra.height ? `${extra.width}×${extra.height}` : "—"
    const engLabel = extra.engine ? String(extra.engine).toUpperCase() : "STAGE"
    metaEl.innerHTML =
      `<div>1% low <b>${s.low1Fps.toFixed(0)}</b> · avg <b>${s.frameMsAvg.toFixed(1)}ms</b> · p95 <b>${s.frameMsP95.toFixed(1)}ms</b></div>` +
      `<div>CPU <b>${s.renderMsAvg.toFixed(1)}ms</b> · drops(5s) <b>${s.droppedRecent}</b> · ~${s.screenHzEst}Hz</div>` +
      `<div>${engLabel} · ${resLabel} · DPR ${s.dpr} · [Shift+F]</div>`

    // Draw 48-frame dt sparkline (scale 0..50ms; 16.7ms & 33.3ms reference lines)
    if (sparkCtx && sparkCanvas) {
      const W = sparkCanvas.width
      const H = sparkCanvas.height
      sparkCtx.clearRect(0, 0, W, H)

      // 16.7ms (60fps) line & 33.3ms (30fps) line
      const y60 = H - Math.round((16.7 / 50) * (H - 4)) - 2
      const y30 = H - Math.round((33.3 / 50) * (H - 4)) - 2
      sparkCtx.fillStyle = "rgba(120,156,245,0.22)"
      sparkCtx.fillRect(0, y60, W, 1)
      sparkCtx.fillStyle = "rgba(223,176,106,0.25)"
      sparkCtx.fillRect(0, y30, W, 1)

      const bars = s.recentDt
      const n = bars.length
      if (n > 0) {
        const step = W / 48
        const startX = W - n * step
        for (let i = 0; i < n; i++) {
          const dt = bars[i]
          const norm = Math.min(1, dt / 50)
          const bh = Math.max(2, Math.round(norm * (H - 4)))
          sparkCtx.fillStyle = dt > 34 ? "#d9624c" : dt > 22 ? "#dfb06a" : "#789cf5"
          sparkCtx.fillRect(Math.round(startX + i * step), H - bh - 1, Math.max(2, Math.floor(step) - 1), bh)
        }
      }
    }
  }

  function destroy() {
    if (rootEl && rootEl.parentNode) rootEl.parentNode.removeChild(rootEl)
    rootEl = null
  }

  return { update, destroy }
}
