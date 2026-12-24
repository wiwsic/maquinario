// ═══════════════════════════════════════════════════════════════════════════
// packages/engine/src/decks/deck-engine.js
//
// Motor Instanciável de Deck (Deck A = PGM No Ar | Deck B = PVW Edição Viva):
//   - Isolamento 100% real: cada Deck possui seu próprio SignalBus, PostFxRunner
//     (42 shaders em 16-bit RGBA16F), LayerCompositor (camadas da cena),
//     Hydra (`makeGlobal: false`), p5.js (instance mode), Three.js 3D e Physarum.
//   - Permite rodar DUAS cenas pesadas simultaneamente (ex.: Hydra + Physarum,
//     ou 2 Hydras diferentes, ou 2 p5.js diferentes) e editar livremente no
//     Deck B sem vazar 1 único pixel ou uniform para o Deck A.
// ═══════════════════════════════════════════════════════════════════════════
import * as THREE from "three"
import { createSignalBus } from "../signal-bus.js"
import { createLayerCompositor } from "../core/layer-compositor.js"
import { compileP5SketchSource } from "../sources/p5-adapter.js"
import { compileThreeSketchSource } from "../sources/three-adapter.js"
import { extractHydraCCs, extractP5CCs } from "../virtual-midi.js"
import { createPipelineRenderTarget } from "./hdr-targets.js"
import { createPostFxRunner } from "./postfx-runner.js"
import { createPhysarumRunner } from "./physarum-runner.js"
import { createLayerTreeEngine } from "./layer-tree-engine.js"
import { migrateLegacySceneToLayerTree } from "../core/layer-tree-schema.js"

import quadVS from "../shaders/quadVS.glsl"
import copyFS from "../shaders/copyFS.glsl"

function makeDummyTexture() {
  const tex = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1)
  tex.needsUpdate = true
  return tex
}

export function createDeckEngine({
  id = "A",
  renderer,
  halfFloat = true,
  audioHub = null,
  bpmClock = null,
  cameraAdapter = null,
  visionML = null,
  loadScriptOnce = null,
  resolvePresetUrl = p => p,
  resolveAssetUrl = u => u,
  getCC = () => 0.5,
  initialWidth = 1280,
  initialHeight = 720,
} = {}) {
  const fsCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1)
  const dummyTex = makeDummyTexture()
  let slotId = id === "B" ? "B" : "A"

  // Isolated per-deck SignalBus, PostFxRunner (16-bit), CC table and Scene LayerCompositor
  const signalBus = createSignalBus({
    audioHub,
    bpmClock,
    getVisionSignal: visionML ? id => visionML.getSignal(id) : null,
  })
  const postFx = createPostFxRunner({ halfFloat, keyPrefix: "fx" })
  const layers = createLayerCompositor({
    renderer,
    signalBus,
    cameraAdapter,
    visionML,
    resolveAssetUrl,
  })
  const physarum = createPhysarumRunner({ signalBus, halfFloat })
  const layerTree = createLayerTreeEngine({
    renderer,
    halfFloat,
    audioHub,
    bpmClock,
    visionML,
    mediaCompositor: layers,
    loadScriptOnce,
    resolvePresetUrl,
    getCC,
    keyPrefix: "lt",
  })

  // Per-deck isolated CC values (0..1) so Deck A and Deck B legacy Hydra `_cc()` / p5 `cc()`
  // scripts NEVER collide with each other!
  const deckCCValues = new Float32Array(128)
  const deckCCTouched = new Uint8Array(128)
  let scriptCCDefs = [] // Auto-detected `_cc(N)` / `cc(N)` controls from active script
  let scriptCCWoken = false

  function readDeckCC(idx) {
    const i = Math.max(0, Math.min(127, Math.round(Number(idx) || 0)))
    if (deckCCTouched[i]) return deckCCValues[i]
    const g = typeof getCC === "function" ? Number(getCC(i)) : 0
    return Number.isFinite(g) ? g : 0
  }

  function setDeckCC(idx, val127) {
    const i = Math.max(0, Math.min(127, Math.round(Number(idx) || 0)))
    const norm = Math.max(0, Math.min(1, Number(val127) / 127))
    deckCCValues[i] = norm
    deckCCTouched[i] = 1
    signalBus.setMidiCC(i, norm)
    const prim = layerTree.getPrimaryGenNode && layerTree.getPrimaryGenNode()
    if (prim) layerTree.setNodeCC(prim.id, i, val127)
  }

  function wakeScriptCCs() {
    const prim = layerTree.getPrimaryGenNode && layerTree.getPrimaryGenNode()
    if (prim) {
      layerTree.wakeNodeCCs(prim.id)
      scriptCCWoken = true
      return
    }
    for (const def of scriptCCDefs) {
      const w = typeof def.wakeVal === "number" ? def.wakeVal : 64
      setDeckCC(def.cc, w)
    }
    scriptCCWoken = true
  }

  function resetScriptCCs() {
    const prim = layerTree.getPrimaryGenNode && layerTree.getPrimaryGenNode()
    if (prim) {
      layerTree.resetNodeCCs(prim.id)
      scriptCCWoken = false
      return
    }
    for (const def of scriptCCDefs) {
      const d = typeof def.defaultVal === "number" ? def.defaultVal : 0
      setDeckCC(def.cc, d)
    }
    scriptCCWoken = false
  }

  function getScriptCCsSnapshot() {
    const prim = layerTree.getPrimaryGenNode && layerTree.getPrimaryGenNode()
    if (prim) {
      const info = layerTree.getNodeRuntimeInfo(prim.id)
      if (info && Array.isArray(info.scriptCCs)) return info.scriptCCs
    }
    return scriptCCDefs.map(def => {
      const norm = readDeckCC(def.cc)
      return {
        ...def,
        norm,
        value127: Math.round(norm * 127),
      }
    })
  }

  // Quad blit helper for 2D canvas textures (Hydra / p5 / Camera) → 16-bit sourceRT
  const blitMat = new THREE.ShaderMaterial({
    vertexShader: quadVS,
    fragmentShader: copyFS,
    uniforms: { uSrc: { value: dummyTex } },
    depthTest: false,
    depthWrite: false,
  })
  const blitScene = new THREE.Scene()
  blitScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), blitMat))

  let width = Math.max(1, Math.round(initialWidth))
  let height = Math.max(1, Math.round(initialHeight))
  let sourceRT = createPipelineRenderTarget(width, height, { halfFloat, depthBuffer: true })
  let postPreRT = createPipelineRenderTarget(width, height, { halfFloat })
  let postFxRT = createPipelineRenderTarget(width, height, { halfFloat })
  let outputRT = createPipelineRenderTarget(width, height, { halfFloat })

  let activeEntry = null
  let activeModeId = ""
  let engineType = "media"
  let loadSeq = 0
  let lastError = ""
  let activeCode = ""
  let running = true

  // ─── Isolated Hydra Runtime (`makeGlobal: false`) ─────────────────────────
  let hydraCanvas = null
  let hydraInst = null
  let hydraTex = null
  let hydraReady = false

  function ensureHydraInstance() {
    if (hydraReady && hydraInst && hydraCanvas) return true
    if (typeof window === "undefined" || typeof window.Hydra !== "function") return false
    hydraCanvas = document.createElement("canvas")
    hydraCanvas.width = width
    hydraCanvas.height = height
    hydraInst = new window.Hydra({
      canvas: hydraCanvas,
      detectAudio: false,
      autoLoop: false,
      makeGlobal: false,
      width,
      height,
    })
    hydraTex = new THREE.CanvasTexture(hydraCanvas)
    hydraTex.minFilter = THREE.LinearFilter
    hydraTex.magFilter = THREE.LinearFilter
    hydraTex.generateMipmaps = false
    hydraReady = true
    return true
  }

  function runHydraCode(codeStr) {
    if (!ensureHydraInstance()) return { ok: false, error: "Hydra ainda não carregado" }
    const synth = hydraInst.synth || hydraInst
    try {
      if (typeof synth.hush === "function") synth.hush()
    } catch {}
    // Reset synth.speed to neutral 1.0 before evaluating new patch
    try { synth.speed = 1.0 } catch {}

    // Auto-discover ALL legacy `_cc(N)` controls from this Hydra script (Película / CHAOS / Base!)
    scriptCCDefs = extractHydraCCs(codeStr)
    deckCCValues.fill(0)
    deckCCTouched.fill(0)
    scriptCCWoken = false
    if (scriptCCDefs.length > 0) {
      // Auto-wake legacy `_cc()` scripts with their musical defaults so CHAOS1..4, ENTIDADE,
      // NEON1, TRIANGLES1, SIGNAL1 render alive & controllable immediately!
      wakeScriptCCs()
    }

    const hydraAudio = (audioHub && audioHub.hydraAudio) || {
      fft: [0, 0, 0, 0, 0],
      setBins() {}, setScale() {}, setSmooth() {}, setCutoff() {}, show() {}, hide() {},
    }
    // Live `_cc(idx, channel)` returning normalized 0..1 (exact hydra-midi.js contract!)
    const _ccFn = (idx, _ch = 0) => readDeckCC(idx)
    // Function-style `cc(idx, scale, offset)` returning thunk `() => val`
    const ccFn = (idx, scale = 1, offset = 0) => () => readDeckCC(idx) * scale + offset
    const makeABin = i => (scale = 1, offset = 0) => () => (hydraAudio.fft[i] || 0) * scale + offset
    const midiShim = {
      start() {},
      show() {},
      hide() {},
      cc: ccFn,
      _cc: _ccFn,
    }

    // Use a live scope object with getters/setters so `time` ALWAYS advances live
    // and `speed = 0.25` in legacy scripts updates THIS deck's `synth.speed`!
    const scope = {
      osc: synth.osc,
      noise: synth.noise,
      voronoi: synth.voronoi,
      shape: synth.shape,
      gradient: synth.gradient,
      src: synth.src,
      solid: synth.solid,
      o0: synth.o0, o1: synth.o1, o2: synth.o2, o3: synth.o3,
      s0: synth.s0, s1: synth.s1, s2: synth.s2, s3: synth.s3,
      render: synth.render,
      hush: synth.hush,
      setResolution: synth.setResolution,
      update: synth.update,
      get speed() { return synth.speed },
      set speed(v) { const n = Number(v); if (Number.isFinite(n)) synth.speed = n },
      get bpm() { return synth.bpm },
      set bpm(v) { const n = Number(v); if (Number.isFinite(n)) synth.bpm = n },
      get time() { return synth.time },
      width,
      height,
      mouse: { x: 0, y: 0 },
      a: hydraAudio,
      a0: makeABin(0), a1: makeABin(1), a2: makeABin(2), a3: makeABin(3), a4: makeABin(4),
      vj: signalBus,
      _cc: _ccFn,
      cc: ccFn,
      midi: midiShim,
    }
    try {
      const fn = new Function("scope", `with (scope) {\n${codeStr}\n}`)
      fn(scope)
      activeCode = codeStr
      // Expose a universal Speed slider for any Hydra script that doesn't declare its own speed param
      const existing = signalBus.getSceneParamsList()
      const hasSpeedParam = existing.some(p => /vel|speed/i.test(p.name || p.label || ""))
      if (!hasSpeedParam) {
        const initSpd = Number.isFinite(synth.speed) ? Math.max(0.05, Math.min(3.0, synth.speed)) : 1.0
        signalBus.param("hydraSpeed", { label: "Velocidade Hydra", min: 0.05, max: 3.0, step: 0.05, value: initSpd })
      }
      return { ok: true, error: "" }
    } catch (err) {
      return { ok: false, error: (err && err.message) || String(err) }
    }
  }

  // ─── Isolated p5.js Runtime (instance mode) ───────────────────────────────
  let p5Host = null
  let p5Inst = null
  let p5Canvas = null
  let p5Tex = null

  function disposeP5() {
    if (p5Inst) {
      try { p5Inst.remove() } catch {}
      p5Inst = null
    }
    if (p5Tex) { p5Tex.dispose(); p5Tex = null }
    p5Canvas = null
    if (p5Host && p5Host.parentNode) p5Host.parentNode.removeChild(p5Host)
    p5Host = null
  }

  function runP5Code(sketchOrCode) {
    disposeP5()
    if (typeof window === "undefined" || typeof window.p5 !== "function") {
      return { ok: false, error: "p5.js ainda não carregado" }
    }
    let createFn = typeof sketchOrCode === "function" ? sketchOrCode : null
    if (!createFn && typeof sketchOrCode === "string") {
      const comp = compileP5SketchSource(sketchOrCode)
      if (!comp.ok) return comp
      createFn = comp.create
      activeCode = sketchOrCode
    }
    if (!createFn) return { ok: false, error: "Sketch p5 inválido" }

    p5Host = document.createElement("div")
    p5Host.style.cssText = "position:fixed;left:-9999px;top:-9999px;width:1px;height:1px;overflow:hidden;pointer-events:none;opacity:0;"
    document.body.appendChild(p5Host)

    const env = {
      vj: signalBus,
      _cc: idx => readDeckCC(idx),
      cc: (idx, scale = 1, offset = 0) => readDeckCC(idx) * scale + offset,
      width,
      height,
    }
    const rawCodeSrc = typeof sketchOrCode === "string" ? sketchOrCode : (createFn ? createFn.toString() : "")
    scriptCCDefs = extractP5CCs(rawCodeSrc)
    deckCCValues.fill(0)
    deckCCTouched.fill(0)
    scriptCCWoken = false
    if (scriptCCDefs.length > 0) wakeScriptCCs()
    try {
      p5Inst = new window.p5(p => {
        const prevCreate = p.createCanvas.bind(p)
        p.createCanvas = (cw, ch, r) => {
          const c = prevCreate(cw || width, ch || height, r)
          p5Canvas = c.elt || c.canvas
          return c
        }
        createFn(p, env)
        const origSetup = p.setup
        p.setup = () => {
          if (origSetup) origSetup()
          if (!p5Canvas) {
            const c = p.createCanvas(width, height)
            p5Canvas = c.elt || c.canvas
          }
          p.noLoop()
        }
      }, p5Host)
      if (p5Canvas) {
        p5Tex = new THREE.CanvasTexture(p5Canvas)
        p5Tex.minFilter = THREE.LinearFilter
        p5Tex.magFilter = THREE.LinearFilter
        p5Tex.generateMipmaps = false
      }
      return { ok: true, error: "" }
    } catch (err) {
      disposeP5()
      return { ok: false, error: (err && err.message) || String(err) }
    }
  }

  // ─── Isolated Three.js 3D / Flat Shaders Runtime ──────────────────────────
  let threeState = null // { scene, camera, update, resize, dispose }

  function disposeThree() {
    if (threeState && typeof threeState.dispose === "function") {
      try { threeState.dispose() } catch {}
    }
    threeState = null
  }

  function runThreeCode(sketchOrCode) {
    disposeThree()
    let createFn = typeof sketchOrCode === "function" ? sketchOrCode : null
    if (!createFn && typeof sketchOrCode === "string") {
      const comp = compileThreeSketchSource(sketchOrCode)
      if (!comp.ok) return comp
      createFn = comp.create
      activeCode = sketchOrCode
    }
    if (!createFn) return { ok: false, error: "Cena Three.js inválida" }
    try {
      const api = {
        vj: signalBus,
        cc: (idx, scale = 1, offset = 0) => getCC(idx) * scale + offset,
        width,
        height,
        renderer,
      }
      const built = createFn(THREE, api)
      if (!built || !built.scene || !built.camera) {
        return { ok: false, error: "Cena 3D deve retornar { scene, camera, update }" }
      }
      threeState = built
      if (typeof threeState.resize === "function") threeState.resize(width, height)
      return { ok: true, error: "" }
    } catch (err) {
      disposeThree()
      return { ok: false, error: (err && err.message) || String(err) }
    }
  }

  // ─── Resize & Lifecycle ───────────────────────────────────────────────────
  function resize(newW, newH) {
    const W = Math.max(64, Math.round(Number(newW) || 1280))
    const H = Math.max(64, Math.round(Number(newH) || 720))
    if (W === width && H === height) return
    width = W
    height = H
    sourceRT.dispose()
    postPreRT.dispose()
    postFxRT.dispose()
    outputRT.dispose()
    sourceRT = createPipelineRenderTarget(W, H, { halfFloat, depthBuffer: true })
    postPreRT = createPipelineRenderTarget(W, H, { halfFloat })
    postFxRT = createPipelineRenderTarget(W, H, { halfFloat })
    outputRT = createPipelineRenderTarget(W, H, { halfFloat })
    layers.resize(W, H)
    if (hydraReady && hydraInst && hydraCanvas) {
      try { hydraInst.setResolution(W, H) } catch {}
      if (hydraCanvas.width !== W) hydraCanvas.width = W
      if (hydraCanvas.height !== H) hydraCanvas.height = H
      if (hydraTex) hydraTex.dispose()
      hydraTex = new THREE.CanvasTexture(hydraCanvas)
      hydraTex.minFilter = THREE.LinearFilter
      hydraTex.magFilter = THREE.LinearFilter
      hydraTex.generateMipmaps = false
    }
    if (p5Inst && typeof p5Inst.resizeCanvas === "function") {
      try { p5Inst.resizeCanvas(W, H) } catch {}
    }
    if (threeState && typeof threeState.resize === "function") {
      try { threeState.resize(W, H) } catch {}
    }
  }

  async function loadScene(entry) {
    const mySeq = ++loadSeq
    activeEntry = entry ? JSON.parse(JSON.stringify(entry)) : null
    lastError = ""
    activeCode = ""

    // Clean previous deck state (100% isolated from the other deck!)
    disposeP5()
    disposeThree()
    layerTree.setTree([])
    layerTree.setSelectedNodeId("root")
    signalBus.clearSceneParams()
    signalBus.clearParamMods()
    postFx.resetAllParams()
    scriptCCDefs = []
    scriptCCWoken = false

    if (!entry) {
      engineType = "media"
      postFx.stack.clear()
      layers.setSceneLayers([])
      return { ok: true }
    }

    engineType = String(entry.type || "media").toLowerCase()
    signalBus.setScope(entry.sceneId || entry.name || `${slotId}-${engineType}`)

    // Restore scene layers & Post-FX stack
    layers.setSceneLayers(Array.isArray(entry.layers) ? entry.layers : [])
    const fxStackIn = entry.fxStack || (entry._scene && entry._scene.render && entry._scene.render.fxStack)
    const fxSingle = entry.fx || (entry._scene && entry._scene.render && entry._scene.render.fx) || "none"
    postFx.stack.setFromLegacyOrStack(fxStackIn, fxSingle)

    // Restore saved fxParams & fxColors
    const savedRender = (entry._scene && entry._scene.render) || {}
    if (savedRender.fxParams && typeof savedRender.fxParams === "object") {
      for (const [k, v] of Object.entries(savedRender.fxParams)) postFx.setParam(k, v)
    }
    if (savedRender.fxColorsByEffect && typeof savedRender.fxColorsByEffect === "object") {
      for (const [eid, fc] of Object.entries(savedRender.fxColorsByEffect)) {
        if (fc && fc.bg) postFx.setColor(eid, "bg", fc.bg)
        if (fc && fc.fg) postFx.setColor(eid, "fg", fc.fg)
        if (fc && fc.accent) postFx.setColor(eid, "accent", fc.accent)
      }
    }
    if (typeof savedRender.colorFilter === "string") {
      postFx.setColorFilter(savedRender.colorFilter)
    }

    // 100% Unified Layer-First Engine (Maquinário v1.1):
    // EVERY scene (both native Layer-Tree v2 AND legacy v1 Hydra/Physarum/p5/3D/Camera)
    // opens transparently as real editable nodes in `layerTree`!
    const savedLayerTree = Array.isArray(entry.layerTree) && entry.layerTree.length > 0
      ? entry.layerTree
      : (Array.isArray(entry._scene?.layerTree) && entry._scene.layerTree.length > 0 ? entry._scene.layerTree : null)

    let targetTree = savedLayerTree
    if (!targetTree) {
      targetTree = migrateLegacySceneToLayerTree({
        id: entry.sceneId || entry.id || `${slotId}-${engineType}`,
        name: entry.name || engineType.toUpperCase(),
        engine: {
          type: engineType,
          payload: {
            code: entry.code || "",
            sketch: entry.sketch || "",
            script: entry.script || "",
            preset: entry.preset || "",
            autoAgents: entry.autoAgents || "",
            scriptPath: entry.scriptPath || "",
            deviceId: entry.deviceId || "",
          },
        },
        layers: Array.isArray(entry.layers) ? entry.layers : [],
        render: savedRender,
      })
    }

    if (targetTree && targetTree.length > 0) {
      layerTree.setTree(targetTree)
      await layerTree.preloadAllNodes(width, height)
      if (mySeq !== loadSeq) return { ok: false, aborted: true }
      // Select the top-most layer by default (or base generative layer) so controls are 1 click away
      const selTarget = savedLayerTree ? targetTree[targetTree.length - 1]?.id : targetTree[0]?.id
      layerTree.setSelectedNodeId(selTarget || "root")
      // Clear legacy sceneLayers since they are now real nodes in layerTree!
      layers.setSceneLayers([])
      const prim = layerTree.getPrimaryGenNode()
      if (prim) {
        const info = layerTree.getNodeRuntimeInfo(prim.id)
        if (info && info.error) lastError = info.error
        if (info && info.code) activeCode = info.code
      }
    }

    // Apply saved declarative scene params (vj.param values) to both primary layer & deck bus
    const primNode = layerTree.getPrimaryGenNode && layerTree.getPrimaryGenNode()
    if (savedRender.sceneParams && typeof savedRender.sceneParams === "object") {
      for (const [k, v] of Object.entries(savedRender.sceneParams)) {
        signalBus.setSceneParamValue(k, v)
        if (primNode) layerTree.setNodeSourceParam(primNode.id, k, v)
      }
    }
    if (savedRender.paramMods && typeof savedRender.paramMods === "object") {
      for (const [k, modCfg] of Object.entries(savedRender.paramMods)) {
        if (!k.startsWith("mfx:") && modCfg && modCfg.source) {
          if (k.startsWith("fx:")) {
            signalBus.setParamMod(k, modCfg)
          } else if (primNode) {
            layerTree.setNodeParamMod(primNode.id, k, modCfg)
          } else {
            signalBus.setParamMod(k, modCfg)
          }
        }
      }
    }

    // Auto-apply default Mode/Cue if the scene defines one
    activeModeId = ""
    const sc = entry._scene
    if (sc && sc.defaultModeId && Array.isArray(sc.modes)) {
      const defMode = sc.modes.find(m => m.id === sc.defaultModeId)
      if (defMode) {
        applyRenderState(defMode.render, defMode.layers, defMode.layerTree)
        activeModeId = defMode.id
      }
    }

    return { ok: !lastError, error: lastError }
  }

  function captureRenderState() {
    const stackSnap = postFx.stack.snapshot()
    const fxParams = {}
    const fxColorsByEffect = {}
    for (const lyr of stackSnap.layers || []) {
      const params = postFx.getParamsList(lyr.effect, signalBus)
      for (const p of params) fxParams[p.key] = p.value
      const cols = postFx.getColors(lyr.effect)
      if (cols) fxColorsByEffect[lyr.effect] = { bg: cols.bg, fg: cols.fg, accent: cols.accent }
    }
    const selEff = postFx.stack.getSelectedEffect()
    const selCols = selEff && selEff !== "none" ? postFx.getColors(selEff) : null
    const sceneParams = {}
    const prim = layerTree.getPrimaryGenNode && layerTree.getPrimaryGenNode()
    const primInfo = prim ? layerTree.getNodeRuntimeInfo(prim.id) : null
    const paramList = (primInfo && primInfo.sceneParams && primInfo.sceneParams.length > 0)
      ? primInfo.sceneParams
      : signalBus.getSceneParamsList()
    for (const sp of paramList) sceneParams[sp.key] = sp.value
    const mergedMods = {
      ...(primInfo && primInfo.paramMods ? primInfo.paramMods : {}),
      ...signalBus.getAllParamMods(),
    }
    return {
      render: {
        fx: selEff || "none",
        fxStack: stackSnap.layers || [],
        fxParams,
        fxColors: selCols ? { bg: selCols.bg, fg: selCols.fg, accent: selCols.accent } : null,
        fxColorsByEffect,
        colorFilter: postFx.getColorFilter(),
        sceneParams,
        paramMods: mergedMods,
      },
      layers: layers.getSnapshotState().scene || [],
      layerTree: layerTree.tree.length > 0 ? JSON.parse(JSON.stringify(layerTree.tree)) : [],
    }
  }

  function applyRenderState(render = null, layerList = null, treeNodes = null) {
    if (render && typeof render === "object") {
      postFx.resetAllParams()
      if (Array.isArray(render.fxStack) || render.fx !== undefined) {
        postFx.stack.setFromLegacyOrStack(render.fxStack, render.fx || "none")
      }
      if (render.fxParams && typeof render.fxParams === "object") {
        for (const [k, v] of Object.entries(render.fxParams)) postFx.setParam(k, v)
      }
      if (render.fxColorsByEffect && typeof render.fxColorsByEffect === "object") {
        for (const [eid, fc] of Object.entries(render.fxColorsByEffect)) {
          if (fc && fc.bg) postFx.setColor(eid, "bg", fc.bg)
          if (fc && fc.fg) postFx.setColor(eid, "fg", fc.fg)
          if (fc && fc.accent) postFx.setColor(eid, "accent", fc.accent)
        }
      } else if (render.fxColors && typeof render.fxColors === "object") {
        const eid = postFx.stack.getSelectedEffect()
        if (eid && eid !== "none") {
          if (render.fxColors.bg) postFx.setColor(eid, "bg", render.fxColors.bg)
          if (render.fxColors.fg) postFx.setColor(eid, "fg", render.fxColors.fg)
          if (render.fxColors.accent) postFx.setColor(eid, "accent", render.fxColors.accent)
        }
      }
      if (typeof render.colorFilter === "string") {
        postFx.setColorFilter(render.colorFilter)
      }
      const prim = layerTree.getPrimaryGenNode && layerTree.getPrimaryGenNode()
      if (render.sceneParams && typeof render.sceneParams === "object") {
        for (const [k, v] of Object.entries(render.sceneParams)) {
          signalBus.setSceneParamValue(k, v)
          if (prim) layerTree.setNodeSourceParam(prim.id, k, v)
        }
      }
      if (render.paramMods && typeof render.paramMods === "object") {
        signalBus.clearParamMods()
        for (const [k, modCfg] of Object.entries(render.paramMods)) {
          if (!k.startsWith("mfx:") && modCfg && modCfg.source) {
            if (k.startsWith("fx:")) signalBus.setParamMod(k, modCfg)
            else if (prim) layerTree.setNodeParamMod(prim.id, k, modCfg)
            else signalBus.setParamMod(k, modCfg)
          }
        }
      }
    }
    if (Array.isArray(layerList)) {
      layers.setSceneLayers(layerList)
    }
    const nextTree = Array.isArray(treeNodes) ? treeNodes : (Array.isArray(render?.layerTree) ? render.layerTree : null)
    if (nextTree && nextTree.length > 0) {
      layerTree.setTree(nextTree)
    }
  }

  function renderSource(dtMs, timeSec) {
    if (engineType === "three" && threeState) {
      try {
        if (typeof threeState.update === "function") {
          threeState.update(dtMs / 1000, timeSec)
        }
        renderer.setRenderTarget(sourceRT)
        renderer.clear()
        renderer.render(threeState.scene, threeState.camera)
      } catch (err) {
        lastError = (err && err.message) || String(err)
      }
      return sourceRT.texture
    }

    if (engineType === "physarum") {
      physarum.stepAndRender(renderer, sourceRT, dtMs)
      return sourceRT.texture
    }

    if (engineType === "hydra" && hydraReady && hydraInst && hydraTex) {
      try {
        const spdParam = signalBus.getSceneParamsList().find(p => p.name === "hydraSpeed")
        if (spdParam && hydraInst.synth) {
          hydraInst.synth.speed = signalBus.paramVal("hydraSpeed", spdParam.value)
        }
        hydraInst.tick(dtMs)
        hydraTex.needsUpdate = true
      } catch {}
      blitMat.uniforms.uSrc.value = hydraTex
      renderer.setRenderTarget(sourceRT)
      renderer.render(blitScene, fsCam)
      return sourceRT.texture
    }

    if (engineType === "p5" && p5Inst) {
      try {
        p5Inst.redraw()
        if (!p5Tex && p5Canvas) {
          p5Tex = new THREE.CanvasTexture(p5Canvas)
          p5Tex.minFilter = THREE.LinearFilter
          p5Tex.magFilter = THREE.LinearFilter
          p5Tex.generateMipmaps = false
        }
        if (p5Tex) p5Tex.needsUpdate = true
      } catch {}
      blitMat.uniforms.uSrc.value = p5Tex || dummyTex
      renderer.setRenderTarget(sourceRT)
      renderer.render(blitScene, fsCam)
      return sourceRT.texture
    }

    if (engineType === "camera" && cameraAdapter && cameraAdapter.texture) {
      cameraAdapter.tick && cameraAdapter.tick()
      blitMat.uniforms.uSrc.value = cameraAdapter.texture
      renderer.setRenderTarget(sourceRT)
      renderer.render(blitScene, fsCam)
      return sourceRT.texture
    }

    // Media / empty dark base
    const prevCol = new THREE.Color()
    renderer.getClearColor(prevCol)
    const prevAlpha = renderer.getClearAlpha()
    renderer.setClearColor(0x000000, 1)
    renderer.setRenderTarget(sourceRT)
    renderer.clear()
    renderer.setClearColor(prevCol, prevAlpha)
    return sourceRT.texture
  }

  function tickAndRender(dtMs = 16.67, timeSec = 0) {
    if (!running) return outputRT.texture
    signalBus.tick(dtMs)
    layers.advanceClock(dtMs)

    // Layer-First Tree Mode (Maquinário v1.0): when layerTree has nodes,
    // the entire scene is composed from the unified multi-source Layer Tree!
    if (layerTree.tree.length > 0) {
      let curTex = layerTree.render(width, height, dtMs, timeSec, sourceRT, null)
      curTex = postFx.renderStack(curTex, postFxRT, renderer, width, height, dtMs, signalBus)
      blitMat.uniforms.uSrc.value = curTex
      renderer.setRenderTarget(outputRT)
      renderer.render(blitScene, fsCam)
      return outputRT.texture
    }

    // Legacy v1 single-engine pipeline (100% preserved!)
    // 1. Base visual source -> sourceRT (16-bit)
    let curTex = renderSource(dtMs, timeSec)

    // 2. Scene Pré-FX GPU layers
    const hasSceneLayers = layers.sceneLayers.some(l => l.visible && l.opacity > 0.001)
    if (hasSceneLayers) {
      curTex = layers.composeStage(curTex, "pre", width, height, dtMs, false)
    }

    // 3. Scene Post-FX Stack (16-bit ping-pong) -> postFxRT
    curTex = postFx.renderStack(curTex, postFxRT, renderer, width, height, dtMs, signalBus)

    // 4. Scene Pós-FX GPU layers -> outputRT
    if (hasSceneLayers) {
      curTex = layers.composeStage(curTex, "post", width, height, dtMs, false)
    }

    blitMat.uniforms.uSrc.value = curTex
    renderer.setRenderTarget(outputRT)
    renderer.render(blitScene, fsCam)
    return outputRT.texture
  }

  function getRenderTargets() {
    return [
      sourceRT, postPreRT, postFxRT, outputRT,
      ...postFx.getRenderTargets(),
      ...physarum.getRenderTargets(),
      ...layerTree.getRenderTargets(),
    ]
  }

  function getSnapshot() {
    const prim = layerTree.getPrimaryGenNode && layerTree.getPrimaryGenNode()
    const primInfo = prim ? layerTree.getNodeRuntimeInfo(prim.id) : null
    const mergedParams = (primInfo && primInfo.sceneParams && primInfo.sceneParams.length > 0)
      ? primInfo.sceneParams
      : signalBus.getSceneParamsList()
    const mergedMods = {
      ...(primInfo && primInfo.paramMods ? primInfo.paramMods : {}),
      ...signalBus.getAllParamMods(),
    }
    return {
      id: slotId,
      engineType,
      name: activeEntry ? activeEntry.name : "Vazio",
      sceneId: activeEntry ? activeEntry.sceneId || "" : "",
      activeModeId,
      width,
      height,
      precision: halfFloat ? "16-bit" : "8-bit",
      error: (primInfo && primInfo.error) || lastError,
      fx: postFx.stack.getSelectedEffect(),
      fxStack: postFx.stack.snapshot(),
      fxParams: postFx.getParamsList(null, signalBus),
      fxColors: postFx.getColors(),
      colorFilter: postFx.getColorFilter(),
      sceneParams: mergedParams,
      scriptCCs: getScriptCCsSnapshot(),
      scriptCCWoken,
      paramMods: mergedMods,
      signalRoutes: typeof signalBus.getRoutesSnapshot === "function" ? signalBus.getRoutesSnapshot() : signalBus.routes || [],
      layers: layers.getSnapshotState(),
      layerTree: layerTree.getSnapshot(),
      code: (primInfo && primInfo.code) || activeCode,
      running,
    }
  }

  function setSlotId(nextId) {
    slotId = nextId === "B" ? "B" : "A"
  }

  function applyLiveCode(codeStr) {
    const clean = String(codeStr || "")
    const prim = layerTree.getPrimaryGenNode && layerTree.getPrimaryGenNode()
    if (prim) {
      const ok = layerTree.setNodeLiveCode(prim.id, clean)
      if (ok && activeEntry) activeEntry.code = clean
      return { ok, error: ok ? "" : "Falha ao aplicar Live Code na camada" }
    }
    if (engineType === "hydra") {
      const res = runHydraCode(clean)
      lastError = res.ok ? "" : res.error
      if (res.ok && activeEntry) activeEntry.code = clean
      return res
    }
    if (engineType === "p5") {
      const res = runP5Code(clean)
      lastError = res.ok ? "" : res.error
      if (res.ok && activeEntry) activeEntry.code = clean
      return res
    }
    if (engineType === "three") {
      const res = runThreeCode(clean)
      lastError = res.ok ? "" : res.error
      if (res.ok && activeEntry) activeEntry.code = clean
      return res
    }
    return { ok: false, error: `Motor ${engineType} não usa Live Code` }
  }

  function dispose() {
    disposeP5()
    disposeThree()
    physarum.dispose()
    postFx.dispose()
    layerTree.dispose()
    layers.dispose()
    if (hydraTex) hydraTex.dispose()
    sourceRT.dispose()
    postPreRT.dispose()
    postFxRT.dispose()
    outputRT.dispose()
    blitMat.dispose()
    dummyTex.dispose()
  }

  return {
    get id() { return slotId },
    get engineType() { return engineType },
    get entry() { return activeEntry },
    get outputTexture() { return outputRT.texture },
    get outputRT() { return outputRT },
    get width() { return width },
    get height() { return height },
    get running() { return running },
    set running(v) { running = Boolean(v) },
    signalBus,
    postFx,
    layers,
    layerTree,
    physarum,
    migrateActiveToLayerTree: () => {
      if (layerTree.tree.length > 0) return layerTree.tree
      const snap = captureRenderState()
      const migrated = migrateLegacySceneToLayerTree({
        id: activeEntry?.sceneId || slotId,
        name: activeEntry?.name || "Cena",
        engine: {
          type: engineType,
          payload: {
            code: activeCode,
            sketch: activeEntry?.sketch || "",
            preset: activeEntry?.preset || "",
            autoAgents: activeEntry?.autoAgents || "",
            script: activeEntry?.script || "",
          },
        },
        layers: snap.layers,
        render: snap.render,
      })
      return layerTree.setTree(migrated)
    },
    get activeModeId() { return activeModeId },
    setActiveModeId(id) { activeModeId = String(id || "") },
    setDeckCC,
    wakeScriptCCs,
    resetScriptCCs,
    getScriptCCsSnapshot,
    setSlotId,
    loadScene,
    captureRenderState,
    applyRenderState,
    applyLiveCode,
    runHydraCode,
    runP5Code,
    runThreeCode,
    resize,
    tickAndRender,
    getRenderTargets,
    getSnapshot,
    dispose,
  }
}
