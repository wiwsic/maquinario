// ═══════════════════════════════════════════════════════════════════════════
// src/sources/hydra-adapter.js
//
// Source Adapter modular para Hydra (`type: "hydra"`):
//   - Carrega hydra-synth + hydra-midi + scripts.js localmente (offline-proof).
//   - Roda com detectAudio:false (usa a ponte AudioHub `window.a`) e autoLoop:false
//     (tick sincronizado no rAF principal — custo zero durante p5/Physarum).
//   - Fast path direto no canvas quando Post-FX e Cor estão desligados.
// ═══════════════════════════════════════════════════════════════════════════
import * as THREE from "three"

export function createHydraAdapter({
  audioHub,
  signalBus,
  loadScriptOnce,
  getDimensions,
  rendererDomElement,
  getHostContainer = null,
  isSetMode,
  isInIframe,
  isDirectAllowed,
  onMidiReady,
}) {
  let instance = null
  let canvas = null
  let texture = null
  let ready = false
  let initPromise = null
  let directVisible = false
  let lastTickAt = 0
  let lastPolledW = 0
  let lastPolledH = 0
  const origOutputTicks = new Map()
  const NOOP = () => {}
  let names = []
  let index = 0
  const liveOverrides = new Map()
  let currentCode = ""
  let lastGoodCode = ""
  let lastError = ""
  const state = {
    status: "loading…",
    script: "",
  }

  function getOriginalCode(name) {
    return (window.HYDRA_SCRIPTS || {})[name] || ""
  }

  function applyAudioDefaults() {
    const ha = window.a
    if (!ha) return
    if (!Array.isArray(ha.bins) || ha.bins.length !== 5) ha.setBins(5)
    ha.setSmooth(0.8)
    ha.setScale(4)
    ha.setCutoff(0.1)
  }

  function syncDebugUI() {
    const ha = window.a
    const hm = window.midi
    if (isSetMode()) {
      if (ha && typeof ha.hide === "function") ha.hide()
      if (hm && typeof hm.hide === "function") hm.hide()
    } else {
      if (ha && typeof ha.show === "function") ha.show()
      if (hm && typeof hm.show === "function") hm.show()
    }
  }

  function setDirectVisible(direct) {
    const want = Boolean(direct)
    if (want === directVisible) return
    directVisible = want
    const { w, h } = getDimensions()
    if (canvas) {
      const hostEl = typeof getHostContainer === "function" ? getHostContainer() : null
      if (want) {
        if (hostEl) {
          if (canvas.parentElement !== hostEl) hostEl.appendChild(canvas)
          canvas.style.cssText =
            "position:absolute; inset:0; width:100%; height:100%;" +
            " object-fit:contain; display:block; pointer-events:none;"
        } else {
          if (canvas.parentElement !== document.body) document.body.appendChild(canvas)
          canvas.style.cssText =
            "position:fixed; top:0; left:0; width:100vw; height:100vh;" +
            " object-fit:cover; display:block; pointer-events:none;"
        }
      } else {
        if (canvas.parentElement !== document.body) document.body.appendChild(canvas)
        canvas.style.cssText =
          "position:fixed; left:-99999px; top:0; pointer-events:none;" +
          ` width:${w}px; height:${h}px;`
      }
    }
    if (rendererDomElement) {
      rendererDomElement.style.display = want ? "none" : ""
      rendererDomElement.style.visibility = want ? "hidden" : "visible"
    }
  }

  function restoreAllOutputTicks() {
    if (!instance || !Array.isArray(instance.o)) return
    for (const out of instance.o) {
      if (out && origOutputTicks.has(out)) {
        out.tick = origOutputTicks.get(out)
      }
    }
  }

  function pruneUnusedOutputBuffers(src) {
    if (!instance || !Array.isArray(instance.o)) return
    const rendersAll = /\brender\s*\(\s*\)/.test(src)
    for (let i = 1; i < instance.o.length; i++) {
      const out = instance.o[i]
      if (!out) continue
      if (!origOutputTicks.has(out) && typeof out.tick === "function") {
        origOutputTicks.set(out, out.tick)
      }
      const used = rendersAll || new RegExp(`\\bo${i}\\b`).test(src)
      out.tick = used ? (origOutputTicks.get(out) || out.tick) : NOOP
    }
  }

  async function init() {
    if (ready) return true
    if (initPromise) return initPromise
    initPromise = (async () => {
      const { w, h } = getDimensions()
      canvas = document.createElement("canvas")
      canvas.width = w
      canvas.height = h
      canvas.style.cssText =
        "position:fixed; left:-99999px; top:0; pointer-events:none;" +
        ` width:${w}px; height:${h}px;`
      document.body.appendChild(canvas)

      try {
        // Clear stale sessionStorage CC cache from previous hydra-midi sessions so
        // old scrollX/scrollY values never linger across reloads; live hardware CCs
        // are immediately re-flushed below via onMidiReady().
        try { window.sessionStorage && window.sessionStorage.removeItem("hydra-midi_ccValues") } catch {}
        await loadScriptOnce("../vendor/hydra-synth.js").catch(() =>
          loadScriptOnce("https://unpkg.com/hydra-synth")
        )
        await loadScriptOnce("../vendor/hydra-midi.js").catch(() =>
          loadScriptOnce("https://cdn.jsdelivr.net/npm/hydra-midi@latest/dist/index.js")
        )
        await loadScriptOnce("../hydra/scripts.js")
      } catch (e) {
        state.status = "failed to load: " + (e.message || e)
        console.error("[apofenia/hydra]", e)
        initPromise = null
        return false
      }

      try {
        instance = new window.Hydra({
          canvas,
          detectAudio: false,
          width: Math.max(64, w || 640),
          height: Math.max(64, h || 360),
          autoLoop: false,
          makeGlobal: true,
        })
      } catch (e) {
        state.status = "hydra init error: " + (e && e.message ? e.message : e)
        console.error("[apofenia/hydra] new Hydra() failed:", e)
        initPromise = null
        return false
      }
      window.a = audioHub.hydraAudio
      if (instance && instance.synth) {
        instance.synth.a = audioHub.hydraAudio
      }
      lastTickAt = 0

      if (!isInIframe() && window.midi && typeof window.midi.start === "function") {
        try {
          Promise.resolve(window.midi.start({ channel: "*", input: "*" })).catch(err =>
            console.warn("[apofenia/hydra] midi.start failed:", err)
          )
        } catch (err) {
          console.warn("[apofenia/hydra] midi.start error:", err)
        }
      }
      if (typeof onMidiReady === "function") {
        try { onMidiReady() } catch {}
      }
      applyAudioDefaults()
      syncDebugUI()

      recreateTexture()

      names = Object.keys(window.HYDRA_SCRIPTS || {})
      ready = true
      if (!names.length) state.status = "no scripts found (scenes/hydra/scripts.js)"
      return true
    })()
    return initPromise
  }

  function recreateTexture() {
    if (!canvas) return
    if (texture) {
      try { texture.dispose() } catch {}
    }
    texture = new THREE.CanvasTexture(canvas)
    texture.minFilter = THREE.LinearFilter
    texture.magFilter = THREE.LinearFilter
    texture.needsUpdate = true
  }

  function runScript(code, { skipHush = false } = {}) {
    if (!ready) return { ok: false, error: "Hydra não inicializado" }
    const src = String(code || "")
    // 1. Validate syntax BEFORE touching current visual output
    try {
      new Function(src)
    } catch (err) {
      lastError = "Sintaxe: " + (err.message || err)
      state.status = "syntax error: " + (err.message || err)
      console.error("[apofenia/hydra] syntax error:", err)
      return { ok: false, error: lastError }
    }

    // 2. Evaluate with automatic rollback to last working code on runtime error
    const prevGood = lastGoodCode
    try {
      restoreAllOutputTicks()
      if (!skipHush && typeof window.hush === "function") {
        window.hush()
        // Flush stale feedback pixels from ALL 4 buffers (o0..o3) so multi-buffer src(o0/o1/o2) scenes start clean!
        if (typeof window.solid === "function" && instance && typeof instance.tick === "function") {
          try {
            for (const buf of [window.o0, window.o1, window.o2, window.o3]) {
              if (buf) window.solid(0, 0, 0, 1).out(buf)
            }
            if (typeof window.render === "function" && window.o0) window.render(window.o0)
            instance.tick(0)
          } catch {}
        }
      }
      applyAudioDefaults()
      ;(0, eval)("{\n" + src + "\n}")
      pruneUnusedOutputBuffers(src)
      if (isSetMode()) syncDebugUI()
      currentCode = src
      lastGoodCode = src
      lastError = ""
      state.status = "running: " + (state.script || "")
      return { ok: true, error: "" }
    } catch (err) {
      lastError = "Runtime: " + (err.message || err)
      state.status = "error (rollback): " + (err.message || err)
      console.error("[apofenia/hydra] script error (rolling back):", err)
      if (prevGood) {
        try {
          if (typeof window.hush === "function") window.hush()
          applyAudioDefaults()
          ;(0, eval)("{\n" + prevGood + "\n}")
          if (isSetMode()) syncDebugUI()
        } catch {}
      }
      return { ok: false, error: lastError }
    }
  }

  function evalLiveCode(code) {
    const res = runScript(code)
    if (res.ok && state.script) {
      const orig = getOriginalCode(state.script)
      if (String(code || "") === orig) liveOverrides.delete(state.script)
      else liveOverrides.set(state.script, String(code || ""))
    }
    return res
  }

  function resetLiveCode() {
    if (!state.script) return { ok: false, error: "Nenhum script ativo" }
    liveOverrides.delete(state.script)
    const orig = getOriginalCode(state.script)
    const res = runScript(orig)
    return { ...res, code: currentCode }
  }

  function getLiveCodeState() {
    return {
      mode: "hydra",
      name: state.script || "",
      code: currentCode,
      isCustom: Boolean(state.script && liveOverrides.has(state.script)),
      error: lastError,
    }
  }

  function goToIndex(i, onUpdate) {
    if (!names.length) return
    index = ((i % names.length) + names.length) % names.length
    const name = names[index]
    const prevName = state.script
    state.script = name
    signalBus.setScope(name)
    if (onUpdate) onUpdate(name)
    const code = liveOverrides.has(name) ? liveOverrides.get(name) : getOriginalCode(name)
    // Fast-path: if returning to the exact same compiled Hydra script (without vj.param declarations),
    // skip redundant hush() + GLSL shader recompilation so switching is instant (<2ms).
    if (prevName === name && currentCode === code && lastError === "" && !String(code || "").includes("vj.param")) {
      applyAudioDefaults()
      if (isSetMode()) syncDebugUI()
      state.status = "running: " + name
      return
    }
    runScript(code)
  }

  function goToName(name, onUpdate) {
    const idx = names.indexOf(name)
    goToIndex(idx >= 0 ? idx : 0, onUpdate)
  }

  function fallback() {
    runScript(window.HYDRA_FALLBACK || "gradient(1).out(o0)")
    state.status = "fallback"
  }

  function syncReglViewport(w, h) {
    if (!instance || !instance.regl) return
    try {
      if (typeof instance.regl.poll === "function") instance.regl.poll()
      if (instance.regl._gl && w > 0 && h > 0) {
        instance.regl._gl.viewport(0, 0, w, h)
      }
    } catch {}
  }

  function resize(w, h) {
    if (!canvas) return
    const nw = Math.max(64, Math.round(w || 640))
    const nh = Math.max(64, Math.round(h || 360))
    if (canvas.width === nw && canvas.height === nh) {
      syncReglViewport(nw, nh)
      return
    }
    if (instance && typeof instance.setResolution === "function") {
      instance.setResolution(nw, nh)
    } else {
      canvas.width = nw
      canvas.height = nh
    }
    if (!directVisible) {
      canvas.style.width = `${nw}px`
      canvas.style.height = `${nh}px`
    }
    syncReglViewport(nw, nh)
    lastPolledW = 0
    lastPolledH = 0
    if (instance && instance.regl && typeof instance.regl._refresh === "function") {
      try { instance.regl._refresh() } catch {}
    }
    recreateTexture()
    // Render one immediate frame at the new viewport so no stale pixels ever appear
    if (ready && instance && typeof instance.tick === "function") {
      try {
        syncReglViewport(nw, nh)
        instance.tick(0)
      } catch {}
    }
  }

  function tick(now) {
    if (ready && instance && typeof instance.tick === "function") {
      const dt = lastTickAt > 0 ? Math.min(100, Math.max(0, now - lastTickAt)) : 1000 / 60
      lastTickAt = now
      // Respect per-scene `vj.param("speed", ...)` so Hydra oscillators, noise & time
      // smoothly slow down to 0× (sculptural freeze) or accelerate up to 2.5× without frenzy!
      const speedMul =
        signalBus && typeof signalBus.paramVal === "function"
          ? Math.max(0, Math.min(4, Number(signalBus.paramVal("speed", 1))))
          : 1
      // Only call regl.poll() when canvas backing dimensions actually changed (never per-frame,
      // since regl.poll() queries gl.getParameter() and can stall GPU pipelines at 144+ FPS).
      if (canvas && (lastPolledW !== canvas.width || lastPolledH !== canvas.height)) {
        lastPolledW = canvas.width
        lastPolledH = canvas.height
        if (instance.regl && typeof instance.regl.poll === "function") {
          instance.regl.poll()
        }
      }
      instance.tick(dt * speedMul)
    }
    const useDirect = ready && canvas && isDirectAllowed()
    setDirectVisible(useDirect)
    return useDirect
  }

  function pause() {
    lastTickAt = 0
    setDirectVisible(false)
    // Note: Hydra runs with autoLoop:false so when paused it executes 0 ticks/frame (0% GPU/CPU).
    // Preserving the compiled GLSL pipeline avoids multi-second shader recompilation stalls when returning.
  }

  return {
    id: "hydra",
    state,
    get ready() { return ready },
    get canvas() { return canvas },
    get texture() { return texture },
    get directVisible() { return directVisible },
    get names() { return names },
    get index() { return index },
    init,
    ensureLoaded: init,
    runScript,
    evalLiveCode,
    resetLiveCode,
    getLiveCodeState,
    goToIndex,
    goToName,
    next: onUpdate => goToIndex(index + 1, onUpdate),
    prev: onUpdate => goToIndex(index - 1, onUpdate),
    fallback,
    resize,
    tick,
    pause,
    resetClock() { lastTickAt = 0 },
    setDirectVisible,
  }
}
