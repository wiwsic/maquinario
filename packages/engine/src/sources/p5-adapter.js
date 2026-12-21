// ═══════════════════════════════════════════════════════════════════════════
// src/sources/p5-adapter.js
//
// Source Adapter modular para p5.js v2.4.0 (`type: "p5"`):
//   - Carrega scenes/vendor/p5.min.js + scenes/p5/scripts.js sob demanda (offline).
//   - Executa em instance mode com p.noLoop() + p.redraw() em lockstep com o rAF
//     principal — custo zero quando Hydra ou Physarum está ativo.
//   - Fast path direto no canvas quando Post-FX e Cor estão desligados.
// ═══════════════════════════════════════════════════════════════════════════
import * as THREE from "three"

export function formatP5Source(fn) {
  if (typeof fn !== "function") return ""
  return fn.toString().replace(/^(async\s+)?[a-zA-Z_$][\w$]*\s*\(/, "$1function (")
}

export function compileP5SketchSource(code) {
  const src = String(code || "").trim()
  if (!src) return { ok: false, error: "Código vazio" }
  // Normalize object method shorthand e.g. `create(p, env) { ... }` → `function (p, env) { ... }`
  const normalized = src.replace(/^(async\s+)?[a-zA-Z_$][\w$]*\s*\(/, "$1function (")
  const looksLikeFn = /^(async\s+)?function\b|^\(|^[a-zA-Z_$][\w$]*\s*=>/.test(normalized)
  try {
    let fn
    if (looksLikeFn) {
      fn = new Function("return (" + normalized + ")")()
    } else {
      fn = new Function("p", "env", "const { vj, cc, width, height } = env || {};\n" + src)
    }
    if (typeof fn !== "function") {
      return { ok: false, error: "O código deve resultar em uma função (p, env) => { ... }" }
    }
    return { ok: true, create: fn, error: "" }
  } catch (err) {
    return { ok: false, error: "Sintaxe: " + (err.message || err) }
  }
}

export function createP5Adapter({
  signalBus,
  loadScriptOnce,
  getDimensions,
  rendererDomElement,
  getHostContainer = null,
  isDirectAllowed,
}) {
  let loaded = false
  let loadingPromise = null
  let hostEl = null
  let instance = null
  let canvas = null
  let texture = null
  let ready = false
  let mountToken = 0
  let directVisible = false
  let names = []
  let index = 0
  const liveOverrides = new Map()
  let currentCode = ""
  let lastGoodCreate = null
  let lastGoodCode = ""
  let lastError = ""
  let rollbackCandidate = null
  let recordedParamDefs = []
  const state = {
    status: "idle",
    sketch: "",
  }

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

  function getOriginalDef(name) {
    return (window.P5_SKETCHES || {})[name] || null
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

  function setDirectVisible(direct) {
    const want = Boolean(direct)
    if (want === directVisible) return
    directVisible = want
    const { w, h } = getDimensions()
    if (canvas) {
      const targetHost = typeof getHostContainer === "function" ? getHostContainer() : null
      if (want) {
        if (targetHost) {
          if (canvas.parentElement !== targetHost) targetHost.appendChild(canvas)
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
        if (hostEl && canvas.parentElement !== hostEl) hostEl.appendChild(canvas)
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

  async function ensureLoaded() {
    if (loaded) return true
    if (loadingPromise) return loadingPromise
    loadingPromise = (async () => {
      try {
        await loadScriptOnce("../vendor/p5.min.js").catch(() =>
          loadScriptOnce("https://cdn.jsdelivr.net/npm/p5@2.4.0/lib/p5.min.js")
        )
        await loadScriptOnce("../p5/scripts.js")
        const lib = window.P5_SKETCHES || {}
        names = Object.keys(lib)
        window.HYDRA_SIGNAL_PRESETS = window.HYDRA_SIGNAL_PRESETS || {}
        for (const name of names) {
          if (lib[name] && Array.isArray(lib[name].signals) && !window.HYDRA_SIGNAL_PRESETS[name]) {
            window.HYDRA_SIGNAL_PRESETS[name] = lib[name].signals
          }
        }
        loaded = true
        state.status = names.length ? "ready" : "no sketches"
        return true
      } catch (err) {
        state.status = "load error: " + (err.message || err)
        console.error("[apofenia/p5] failed to load:", err)
        return false
      }
    })()
    return loadingPromise
  }

  function unmount() {
    mountToken++
    setDirectVisible(false)
    ready = false
    if (texture) {
      try { texture.dispose() } catch {}
      texture = null
    }
    if (instance) {
      try { instance.remove() } catch {}
      instance = null
    }
    if (canvas && canvas.parentElement) {
      try { canvas.remove() } catch {}
    }
    canvas = null
  }

  function mountWithFactory(name, createFn, sourceText, isLiveEdit = false) {
    if (typeof createFn !== "function" || typeof window.p5 !== "function") {
      state.status = "sketch não encontrado: " + name
      return false
    }
    // Fast-resume if the exact same p5 sketch is already mounted and healthy
    if (!isLiveEdit && ready && instance && canvas && state.sketch === name && currentCode === sourceText && !lastError) {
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
    const myToken = ++mountToken
    if (!hostEl) {
      hostEl = document.createElement("div")
      hostEl.id = "p5-host"
      hostEl.style.cssText = "position:fixed; left:-99999px; top:0; pointer-events:none;"
      document.body.appendChild(hostEl)
    }
    const { w, h } = getDimensions()
    signalBus.setScope(name)
    state.sketch = name
    state.status = "running: " + name
    currentCode = sourceText
    rollbackCandidate = isLiveEdit && prevGoodCreate ? { create: prevGoodCreate, code: prevGoodCode } : null

    const finishMount = p => {
      // Abort stale async p5 v2 setup() if another scene superseded this mount
      if (myToken !== mountToken) {
        try { p.remove() } catch {}
        try { if (p.canvas && p.canvas.parentElement) p.canvas.remove() } catch {}
        return
      }
      try { if (typeof p.noLoop === "function") p.noLoop() } catch {}
      canvas = p.canvas || (hostEl ? hostEl.querySelector("canvas") : null)
      if (canvas) {
        canvas.style.cssText =
          "position:fixed; left:-99999px; top:0; pointer-events:none;" +
          ` width:${w}px; height:${h}px;`
        if (canvas.parentElement !== document.body) {
          document.body.appendChild(canvas)
        }
        texture = new THREE.CanvasTexture(canvas)
        texture.minFilter = THREE.LinearFilter
        texture.magFilter = THREE.LinearFilter
        ready = true
        lastGoodCreate = createFn
        lastGoodCode = sourceText
      }
    }

    try {
      const vjProxy = makeRecordingVjProxy()
      instance = new window.p5(p => {
        createFn(p, { vj: vjProxy, cc: readMidiCC, width: w, height: h })
        const origSetup = p.setup
        p.setup = (...args) => {
          try {
            const res = origSetup ? origSetup.apply(p, args) : undefined
            if (res && typeof res.then === "function") {
              return res.then(() => finishMount(p))
            }
            finishMount(p)
            return res
          } catch (err) {
            lastError = "Setup: " + (err.message || err)
            if (rollbackCandidate) {
              const rb = rollbackCandidate
              rollbackCandidate = null
              mountWithFactory(name, rb.create, rb.code, false)
            }
          }
        }
      }, hostEl)
      return true
    } catch (err) {
      lastError = "Runtime: " + (err.message || err)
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
      state.status = "sketch não encontrado: " + name
      return
    }
    lastError = ""
    mountWithFactory(name, def.create, formatP5Source(def.create), false)
  }

  function evalLiveCode(code) {
    if (!state.sketch) return { ok: false, error: "Nenhum sketch p5 ativo" }
    const compiled = compileP5SketchSource(code)
    if (!compiled.ok) {
      lastError = compiled.error
      return { ok: false, error: lastError }
    }
    // Dry-run registration check BEFORE unmounting the running sketch
    try {
      const dryP = {}
      compiled.create(dryP, { vj: signalBus, cc: readMidiCC, width: 640, height: 360 })
      if (typeof dryP.draw !== "function") {
        lastError = "O sketch precisa definir p.draw = () => { ... }"
        return { ok: false, error: lastError }
      }
    } catch (err) {
      lastError = "Validação: " + (err.message || err)
      return { ok: false, error: lastError }
    }

    lastError = ""
    const ok = mountWithFactory(state.sketch, compiled.create, String(code), true)
    if (ok) {
      liveOverrides.set(state.sketch, { create: compiled.create, code: String(code) })
      return { ok: true, error: "" }
    }
    return { ok: false, error: lastError || "Falha ao montar sketch" }
  }

  function resetLiveCode() {
    if (!state.sketch) return { ok: false, error: "Nenhum sketch p5 ativo" }
    liveOverrides.delete(state.sketch)
    mount(state.sketch)
    return { ok: true, error: "", code: currentCode }
  }

  function getLiveCodeState() {
    return {
      mode: "p5",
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
    if (!ready || !instance || !canvas) return
    const nw = Math.max(64, Math.round(w || 640))
    const nh = Math.max(64, Math.round(h || 360))
    if (canvas.width === nw && canvas.height === nh) return
    if (typeof instance.resizeCanvas === "function") {
      instance.resizeCanvas(nw, nh)
    } else {
      canvas.width = nw
      canvas.height = nh
    }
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
    if (typeof instance.redraw === "function") {
      try { instance.redraw() } catch {}
    }
  }

  function tick() {
    if (ready && instance && typeof instance.redraw === "function") {
      try {
        instance.redraw()
        rollbackCandidate = null
      } catch (e) {
        console.error("[apofenia/p5] draw error:", e)
        lastError = "Draw: " + (e.message || e)
        if (rollbackCandidate) {
          const rb = rollbackCandidate
          rollbackCandidate = null
          liveOverrides.delete(state.sketch)
          mountWithFactory(state.sketch, rb.create, rb.code, false)
        }
      }
    }
    const useDirect = ready && canvas && isDirectAllowed()
    setDirectVisible(useDirect)
    return useDirect
  }

  function pause() {
    setDirectVisible(false)
  }

  return {
    id: "p5",
    state,
    get ready() { return ready },
    get canvas() { return canvas },
    get texture() { return texture },
    get directVisible() { return directVisible },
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
    setDirectVisible,
  }
}
