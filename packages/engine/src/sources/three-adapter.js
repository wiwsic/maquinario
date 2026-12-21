// ═══════════════════════════════════════════════════════════════════════════
// src/sources/three-adapter.js
//
// Source Adapter modular para cenas Three.js 3D (`type: "three"`):
//   - Carrega scenes/three/scripts.js sob demanda (offline).
//   - Renderiza a cena 3D em um THREE.WebGLRenderTarget usando o próprio
//     WebGLRenderer principal do Apofenia (zero contexto WebGL extra, zero
//     cópia CPU→GPU), alimentando diretamente o pipeline de Shaders Post-FX
//     e o Canal Master.
//   - Suporta `vj.param(...)` (Click-to-Modulate + MIDI `+CC`) e edição Live Code.
// ═══════════════════════════════════════════════════════════════════════════
import * as THREE from "three"

export function formatThreeSource(fn) {
  if (typeof fn !== "function") return ""
  return fn.toString().replace(/^(async\s+)?[a-zA-Z_$][\w$]*\s*\(/, "$1function (")
}

export function compileThreeSketchSource(code) {
  const src = String(code || "").trim()
  if (!src) return { ok: false, error: "Código vazio" }
  const normalized = src.replace(/^(async\s+)?[a-zA-Z_$][\w$]*\s*\(/, "$1function (")
  const looksLikeFn = /^(async\s+)?function\b|^\(|^[a-zA-Z_$][\w$]*\s*=>/.test(normalized)
  try {
    let fn
    if (looksLikeFn) {
      fn = new Function("return (" + normalized + ")")()
    } else {
      fn = new Function("THREE", "api", "const { vj, cc, width, height } = api || {};\n" + src)
    }
    if (typeof fn !== "function") {
      return { ok: false, error: "O código deve resultar em uma função (THREE, api) => ({ scene, camera, update })" }
    }
    return { ok: true, create: fn, error: "" }
  } catch (err) {
    return { ok: false, error: "Sintaxe: " + (err.message || err) }
  }
}

function disposeSceneTree(scene) {
  if (!scene || typeof scene.traverse !== "function") return
  try {
    scene.traverse(obj => {
      if (obj.geometry && typeof obj.geometry.dispose === "function") {
        obj.geometry.dispose()
      }
      if (obj.material) {
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material]
        for (const m of mats) {
          if (m && typeof m.dispose === "function") m.dispose()
        }
      }
    })
  } catch {}
}

export function createThreeAdapter({
  renderer,
  signalBus,
  loadScriptOnce,
  getDimensions,
}) {
  let loaded = false
  let loadingPromise = null
  let rt = null
  let rtW = 0
  let rtH = 0
  let active = null
  let ready = false
  let names = []
  let index = 0
  let elapsed = 0
  const liveOverrides = new Map()
  let currentCode = ""
  let lastGoodCreate = null
  let lastGoodCode = ""
  let lastError = ""
  let rollbackCandidate = null
  let recordedParamDefs = []

  function makeRecordingVjProxy() {
    recordedParamDefs = []
    if (!signalBus) return signalBus
    return new Proxy(signalBus, {
      get(target, prop) {
        if (prop === "param") {
          return (pName, pOpts = {}) => {
            recordedParamDefs.push({ name: pName, opts: pOpts ? { ...pOpts } : {} })
            return target.param(pName, pOpts)
          }
        }
        const v = target[prop]
        return typeof v === "function" ? v.bind(target) : v
      },
    })
  }

  function replayRecordedParams() {
    if (!signalBus || typeof signalBus.param !== "function") return
    for (const def of recordedParamDefs) {
      try { signalBus.param(def.name, def.opts) } catch {}
    }
  }

  const state = {
    status: "idle",
    sketch: "",
  }

  function getOriginalDef(name) {
    return (window.THREE_SKETCHES || {})[name] || null
  }

  function readMidiCC(ccNum) {
    if (typeof window._cc === "function") return window._cc(ccNum, 0)
    const ms = window.midiState && window.midiState.ccValues
    if (ms) {
      const v = ms.get(`${ccNum}/*/*`)
      if (typeof v === "number") return v
    }
    return 0
  }

  function ensureRenderTarget(w, h) {
    const W = Math.max(64, Math.round(w || 640))
    const H = Math.max(64, Math.round(h || 360))
    if (!rt) {
      rt = new THREE.WebGLRenderTarget(W, H, {
        minFilter: THREE.LinearFilter,
        magFilter: THREE.LinearFilter,
        depthBuffer: true,
        stencilBuffer: false,
      })
      rtW = W
      rtH = H
    } else if (rtW !== W || rtH !== H) {
      rt.setSize(W, H)
      rtW = W
      rtH = H
    }
    return rt
  }

  async function ensureLoaded() {
    if (loaded) return true
    if (loadingPromise) return loadingPromise
    loadingPromise = (async () => {
      try {
        await loadScriptOnce("../three/scripts.js")
        const lib = window.THREE_SKETCHES || {}
        names = Object.keys(lib)
        loaded = true
        state.status = names.length ? "ready" : "no 3D scenes"
        return true
      } catch (err) {
        state.status = "load error: " + (err.message || err)
        console.error("[apofenia/three] failed to load:", err)
        return false
      }
    })()
    return loadingPromise
  }

  function unmount() {
    ready = false
    if (active) {
      try {
        if (typeof active.dispose === "function") active.dispose()
      } catch {}
      disposeSceneTree(active.scene)
      active = null
    }
  }

  function syncCameraAspect(w, h) {
    if (!active || !active.camera) return
    const aspect = Math.max(1, w) / Math.max(1, h)
    if (active.camera.isPerspectiveCamera && Math.abs(active.camera.aspect - aspect) > 1e-4) {
      active.camera.aspect = aspect
      active.camera.updateProjectionMatrix()
    }
  }

  function mountWithFactory(name, createFn, sourceText, isLiveEdit = false) {
    if (typeof createFn !== "function") {
      state.status = "cena 3D não encontrada: " + name
      return false
    }
    if (!isLiveEdit && ready && active && state.sketch === name && currentCode === sourceText && !lastError) {
      const { w, h } = getDimensions()
      signalBus.setScope(name)
      replayRecordedParams()
      resize(w, h)
      state.status = "running: " + name
      return true
    }
    const prevGoodCreate = lastGoodCreate
    const prevGoodCode = lastGoodCode
    unmount()

    const { w, h } = getDimensions()
    ensureRenderTarget(w, h)
    signalBus.setScope(name)
    state.sketch = name
    state.status = "running: " + name
    currentCode = sourceText
    elapsed = 0
    rollbackCandidate = isLiveEdit && prevGoodCreate ? { create: prevGoodCreate, code: prevGoodCode } : null

    try {
      const vjProxy = makeRecordingVjProxy()
      const built = createFn(THREE, { vj: vjProxy, cc: readMidiCC, width: w, height: h, renderer })
      if (!built || !built.scene || !built.camera) {
        throw new Error("A cena 3D precisa retornar { scene, camera, update }")
      }
      active = built
      syncCameraAspect(w, h)
      if (typeof active.resize === "function") active.resize(w, h)
      ready = true
      lastGoodCreate = createFn
      lastGoodCode = sourceText
      return true
    } catch (err) {
      lastError = "Setup 3D: " + (err.message || err)
      if (rollbackCandidate) {
        const rb = rollbackCandidate
        rollbackCandidate = null
        mountWithFactory(name, rb.create, rb.code, false)
      }
      return false
    }
  }

  function mount(name) {
    const ov = liveOverrides.get(name)
    if (ov) {
      lastError = ""
      mountWithFactory(name, ov.create, ov.code, false)
      return
    }
    const def = getOriginalDef(name)
    if (!def || typeof def.create !== "function") {
      state.status = "cena 3D não encontrada: " + name
      return
    }
    lastError = ""
    mountWithFactory(name, def.create, formatThreeSource(def.create), false)
  }

  function evalLiveCode(code) {
    if (!state.sketch) return { ok: false, error: "Nenhuma cena Three.js 3D ativa" }
    const compiled = compileThreeSketchSource(code)
    if (!compiled.ok) {
      lastError = compiled.error
      return { ok: false, error: lastError }
    }
    lastError = ""
    const ok = mountWithFactory(state.sketch, compiled.create, String(code), true)
    if (ok) {
      liveOverrides.set(state.sketch, { create: compiled.create, code: String(code) })
      return { ok: true, error: "" }
    }
    return { ok: false, error: lastError || "Falha ao montar cena 3D" }
  }

  function resetLiveCode() {
    if (!state.sketch) return { ok: false, error: "Nenhuma cena Three.js 3D ativa" }
    liveOverrides.delete(state.sketch)
    mount(state.sketch)
    return { ok: true, error: "", code: currentCode }
  }

  function getLiveCodeState() {
    return {
      mode: "three",
      name: state.sketch || "",
      code: currentCode,
      isCustom: Boolean(state.sketch && liveOverrides.has(state.sketch)),
      error: lastError,
    }
  }

  async function goToName(name, onUpdate, shouldContinue) {
    const ok = await ensureLoaded()
    if (!ok || !names.length) return
    if (typeof shouldContinue === "function" && !shouldContinue()) return
    const idx = names.indexOf(name)
    index = idx >= 0 ? idx : 0
    const chosen = names[index]
    if (onUpdate) onUpdate(chosen)
    mount(chosen)
  }

  function resize(w, h) {
    if (!w || !h) return
    ensureRenderTarget(w, h)
    syncCameraAspect(w, h)
    if (active && typeof active.resize === "function") {
      try { active.resize(w, h) } catch {}
    }
  }

  function tick(dtSec = 1 / 60) {
    if (!ready || !active || !renderer) return false
    const dt = Math.max(0.001, Math.min(0.1, Number(dtSec) || 1 / 60))
    elapsed += dt
    const { w, h } = getDimensions()
    const target = ensureRenderTarget(w, h)
    syncCameraAspect(w, h)

    try {
      if (typeof active.update === "function") {
        active.update(dt, elapsed, { width: w, height: h, renderer })
      }
      const prevTarget = renderer.getRenderTarget()
      const prevAutoClear = renderer.autoClear
      renderer.autoClear = true
      renderer.setRenderTarget(target)
      renderer.clear(true, true, true)
      renderer.render(active.scene, active.camera)
      renderer.setRenderTarget(prevTarget)
      renderer.autoClear = prevAutoClear
      rollbackCandidate = null
    } catch (e) {
      console.error("[apofenia/three] render error:", e)
      lastError = "Render 3D: " + (e.message || e)
      if (rollbackCandidate) {
        const rb = rollbackCandidate
        rollbackCandidate = null
        liveOverrides.delete(state.sketch)
        mountWithFactory(state.sketch, rb.create, rb.code, false)
      }
    }
    return false
  }

  function pause() {
    // RenderTarget is idle when sourceMode !== "three" — zero GPU work!
  }

  return {
    id: "three",
    state,
    get ready() { return ready },
    get canvas() { return null },
    get texture() { return rt ? rt.texture : null },
    get directVisible() { return false },
    get names() { return names },
    get index() { return index },
    ensureLoaded,
    mount,
    unmount,
    evalLiveCode,
    resetLiveCode,
    getLiveCodeState,
    goToName,
    resize,
    tick,
    pause,
  }
}
