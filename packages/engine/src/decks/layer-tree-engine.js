// ═══════════════════════════════════════════════════════════════════════════
// packages/engine/src/decks/layer-tree-engine.js
//
// Motor Unificado de Árvore de Camadas & Multi-Fonte (Maquinário v1.0):
//   - Compõe QUALQUER combinação de camadas na mesma Cena (ou no ★ Master!):
//       * Motores generativos ilimitados por Deck: `hydra`, `physarum`, `p5`, `three`
//       * Mídia / Ao Vivo: `video`, `image`, `gif`, `camera`, `text` (+ 18 efeitos 🧠 ML)
//       * Pastas / Grupos (`group`) recursivos com Post-FX compartilhado
//   - FBOs 16-bit HDR alocados 100% sob demanda via `createFboPool` (zero
//     desperdício de VRAM quando uma camada ou grupo está limpo).
//   - Pausa automática (0% GPU) para camadas/grupos ocultos (`visible=false`,
//     `opacity=0` ou silenciados por `solo`).
//   - 10 Blend Modes (incl. Difference) + 8 Modulates estilo Hydra + "Só Modular".
// ═══════════════════════════════════════════════════════════════════════════
import * as THREE from "three"
import { createSignalBus } from "../signal-bus.js"
import { createPhysarumRunner } from "./physarum-runner.js"
import { createDerivaRunner, normalizeDerivaConfig } from "./deriva-runner.js"
import { createPostFxRunner } from "./postfx-runner.js"
import { createFboPool } from "./fbo-pool.js"
import { LAYER_COMP_VERT, LAYER_COMP_FRAG } from "../core/layer-blend-shader.js"
import { VISION_ML_MAP } from "../core/vision-ml.js"
import {
  LAYER_TREE_BLEND_MODES,
  HYDRA_MODULATE_MODES,
  isGenerativeKind,
  normalizeLayerTree,
  findNodeById,
  updateNodeInTree,
  removeNodeFromTree,
  insertNodeInTree,
  moveNodeInTree,
  moveNodeRelative,
  moveNodeByDelta,
  wrapNodesInGroup,
  ungroupNode,
  collectAllNodes,
  countGenerativeNodes,
  hasAnySoloInTree,
  subtreeHasActiveSolo,
  groupHasVisibleRenderableContent,
} from "../core/layer-tree-schema.js"
import { compileP5SketchSource } from "../sources/p5-adapter.js"
import { compileThreeSketchSource } from "../sources/three-adapter.js"
import { extractHydraCCs, extractP5CCs } from "../virtual-midi.js"
import quadVS from "../shaders/quadVS.glsl"
import copyFS from "../shaders/copyFS.glsl"

const BLEND_IDX = new Map(LAYER_TREE_BLEND_MODES.map(b => [b.id, b.idx]))
const MOD_IDX = new Map(HYDRA_MODULATE_MODES.map(m => [m.id, m.idx]))

function makeBlackTex() {
  const tex = new THREE.DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1)
  tex.needsUpdate = true
  return tex
}

export function createLayerTreeEngine({
  renderer = null,
  halfFloat = true,
  audioHub = null,
  bpmClock = null,
  cameraAdapter = null,
  visionML = null,
  mediaCompositor = null,
  loadScriptOnce = null,
  resolvePresetUrl = p => p,
  getCC = () => 0.5,
  keyPrefix = "lt",
} = {}) {
  const fboPool = createFboPool({ halfFloat })
  const fsCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1)
  const blackTex = makeBlackTex()

  const copyMat = new THREE.ShaderMaterial({
    vertexShader: quadVS,
    fragmentShader: copyFS,
    uniforms: { uSrc: { value: blackTex } },
    depthTest: false,
    depthWrite: false,
  })
  const copyScene = new THREE.Scene()
  copyScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), copyMat))

  const compMat = new THREE.ShaderMaterial({
    vertexShader: LAYER_COMP_VERT,
    fragmentShader: LAYER_COMP_FRAG,
    uniforms: {
      uBase:        { value: blackTex },
      uLayer:       { value: blackTex },
      uTexel:       { value: new THREE.Vector2(1 / 1280, 1 / 720) },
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
    depthTest: false,
    depthWrite: false,
  })
  const compScene = new THREE.Scene()
  compScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), compMat))

  let tree = []
  let selectedNodeId = "root"
  let lastWidth = 1280
  let lastHeight = 720

  // Shared SignalBus for group/media per-node FX Audio/BPM/LFO/ML modulation
  const fxSignalBus = createSignalBus({
    audioHub,
    bpmClock,
    getVisionSignal: visionML ? id => visionML.getSignal(id) : null,
  })

  // Lazy per-node generative runtimes (only created for visible generative layers; disposed on removal)
  const genRuntimes = new Map() // nodeId -> GenRuntime
  // Lazy per-node / per-group PostFxRunners (ONLY created when fxStack.length > 0 or colorFilter !== "off")
  const nodeFxRunners = new Map() // nodeId -> PostFxRunner
  // Track media node IDs previously rendered so we can dispose their mediaCompositor runtimes cleanly
  const knownMediaIds = new Set()

  // ─── Lazy Per-Node Post-FX Management ─────────────────────────────────────
  function nodeNeedsFx(node) {
    if (!node) return false
    const hasActivePass = Array.isArray(node.fxStack) && node.fxStack.some(l => l && l.enabled !== false && l.effect && l.effect !== "none")
    const hasFilter = typeof node.colorFilter === "string" && node.colorFilter !== "off"
    return hasActivePass || hasFilter
  }

  function ensureNodeFxRunner(node) {
    if (!nodeNeedsFx(node)) {
      const existing = nodeFxRunners.get(node.id)
      if (existing) {
        existing.dispose()
        nodeFxRunners.delete(node.id)
      }
      return null
    }
    let runner = nodeFxRunners.get(node.id)
    if (!runner) {
      runner = createPostFxRunner({ halfFloat, keyPrefix: `${keyPrefix}:${node.id}` })
      nodeFxRunners.set(node.id, runner)
    }
    // Sync stack, params, colors & colorFilter cleanly
    runner.stack.setFromLegacyOrStack(node.fxStack || [], "none")
    if (node.fxParams && typeof node.fxParams === "object") {
      for (const [k, v] of Object.entries(node.fxParams)) {
        runner.setParam(k, v)
      }
    }
    if (node.fxColorsByEffect && typeof node.fxColorsByEffect === "object") {
      for (const [eid, fc] of Object.entries(node.fxColorsByEffect)) {
        if (fc?.bg) runner.setColor(eid, "bg", fc.bg)
        if (fc?.fg) runner.setColor(eid, "fg", fc.fg)
        if (fc?.accent) runner.setColor(eid, "accent", fc.accent)
      }
    }
    runner.setColorFilter(node.colorFilter || "off")
    return runner
  }

  // ─── Isolated Generative Runtime Pool (Unlimited per Deck!) ───────────────
  function disposeGenRuntime(rt) {
    if (!rt) return
    rt.disposed = true
    try {
      if (rt.physarum) rt.physarum.dispose()
      if (rt.deriva) rt.deriva.dispose()
      if (rt.threeState && typeof rt.threeState.dispose === "function") rt.threeState.dispose()
      if (rt.p5Inst) rt.p5Inst.remove()
      if (rt.p5Host && rt.p5Host.parentNode) rt.p5Host.parentNode.removeChild(rt.p5Host)
      if (rt.canvasTex) rt.canvasTex.dispose()
      if (rt.hydraInst && rt.hydraInst.synth && typeof rt.hydraInst.synth.hush === "function") {
        rt.hydraInst.synth.hush()
      }
    } catch {}
  }

  function createGenRuntime(node) {
    const signalBus = createSignalBus({
      audioHub,
      bpmClock,
      getVisionSignal: visionML ? id => visionML.getSignal(id) : null,
    })
    const ccValues = new Float32Array(128)
    const ccTouched = new Uint8Array(128)
    const rt = {
      id: node.id,
      kind: node.kind,
      signalBus,
      ccValues,
      ccTouched,
      scriptCCDefs: [],
      sourceKey: "",
      loading: false,
      ready: false,
      error: "",
      // Engine handles
      hydraCanvas: null,
      hydraInst: null,
      p5Host: null,
      p5Inst: null,
      p5Canvas: null,
      threeState: null,
      physarum: null,
      deriva: null,
      canvasTex: null,
    }

    rt.readCC = idx => {
      const i = Math.max(0, Math.min(127, Math.round(Number(idx) || 0)))
      if (rt.ccTouched[i]) return rt.ccValues[i]
      const g = typeof getCC === "function" ? Number(getCC(i)) : 0
      return Number.isFinite(g) ? g : 0
    }
    rt.setCC = (idx, val127) => {
      const i = Math.max(0, Math.min(127, Math.round(Number(idx) || 0)))
      const norm = Math.max(0, Math.min(1, Number(val127) / 127))
      rt.ccValues[i] = norm
      rt.ccTouched[i] = 1
      rt.signalBus.setMidiCC(i, norm)
    }

    genRuntimes.set(node.id, rt)
    return rt
  }

  function applySavedSourceParams(rt, node) {
    if (!node.sourceParams || typeof node.sourceParams !== "object") return
    for (const [k, v] of Object.entries(node.sourceParams)) {
      rt.signalBus.setSceneParamValue(k, v)
    }
  }

  async function initGenerativeRuntime(rt, node, w, h) {
    const src = node.source || {}
    const sig = JSON.stringify([node.kind, src.code || "", src.sketch || "", src.preset || "", src.autoAgents || "", src.scriptPath || ""])
    if (rt.sourceKey === sig && (rt.ready || rt.loading)) return
    rt.sourceKey = sig
    rt.loading = true
    rt.error = ""
    rt.signalBus.clearSceneParams()

    try {
      if (node.kind === "hydra") {
        if (typeof window === "undefined") { rt.loading = false; return }
        if (typeof window.Hydra !== "function" && typeof loadScriptOnce === "function") {
          await loadScriptOnce("/presets/vendor/hydra-synth.js").catch(() => {})
        }
        if (!window.HYDRA_SCRIPTS && typeof loadScriptOnce === "function") {
          await loadScriptOnce("/presets/hydra/scripts.js").catch(() => {})
        }
        if (rt.disposed || genRuntimes.get(node.id) !== rt) return
        if (typeof window.Hydra !== "function") throw new Error("Hydra não carregado")

        let codeStr = src.code || ""
        if (!codeStr && src.scriptPath) {
          const url = /^https?:\/\/|^\//.test(src.scriptPath) ? src.scriptPath : `/presets/${src.scriptPath.replace(/^\/+/, "")}`
          const r = await fetch(url, { cache: "no-store" })
          if (r.ok) codeStr = await r.text()
          if (rt.disposed || genRuntimes.get(node.id) !== rt) return
        }
        const hydraMap = (typeof window !== "undefined" && (window.HYDRA_SCRIPTS || window.VJ_HYDRA_SCRIPTS)) || {}
        if (!codeStr && src.sketch && hydraMap[src.sketch]) {
          codeStr = hydraMap[src.sketch]
        }
        if (!codeStr && src.sourceName && hydraMap[src.sourceName]) {
          codeStr = hydraMap[src.sourceName]
        }
        if (!codeStr) codeStr = "osc(10, 0.08, 0.8).modulate(noise(3, 0.08), 0.35).out()"
        rt.activeCode = typeof codeStr === "function" ? codeStr.toString().replace(/^[^{]*\{/, "").replace(/\}[^}]*$/, "") : String(codeStr)
        codeStr = rt.activeCode

        if (!rt.hydraInst) {
          rt.hydraCanvas = document.createElement("canvas")
          rt.hydraCanvas.width = w
          rt.hydraCanvas.height = h
          rt.hydraInst = new window.Hydra({
            canvas: rt.hydraCanvas,
            detectAudio: false,
            autoLoop: false,
            makeGlobal: false,
            width: w,
            height: h,
          })
          rt.canvasTex = new THREE.CanvasTexture(rt.hydraCanvas)
          rt.canvasTex.minFilter = THREE.LinearFilter
          rt.canvasTex.magFilter = THREE.LinearFilter
          rt.canvasTex.generateMipmaps = false
        }

        const synth = rt.hydraInst.synth || rt.hydraInst
        try { synth.hush && synth.hush() } catch {}
        try { synth.speed = 1.0 } catch {}

        rt.scriptCCDefs = extractHydraCCs(codeStr)
        for (const d of rt.scriptCCDefs) rt.setCC(d.cc, typeof d.wakeVal === "number" ? d.wakeVal : 64)

        const hydraAudio = (audioHub && audioHub.hydraAudio) || {
          fft: [0, 0, 0, 0, 0],
          setBins() {}, setScale() {}, setSmooth() {}, setCutoff() {}, show() {}, hide() {},
        }
        const _ccFn = idx => rt.readCC(idx)
        const ccFn = (idx, scale = 1, offset = 0) => () => rt.readCC(idx) * scale + offset
        const makeABin = i => (scale = 1, offset = 0) => () => (hydraAudio.fft[i] || 0) * scale + offset
        const scope = {
          osc: synth.osc, noise: synth.noise, voronoi: synth.voronoi, shape: synth.shape,
          gradient: synth.gradient, src: synth.src, solid: synth.solid,
          o0: synth.o0, o1: synth.o1, o2: synth.o2, o3: synth.o3,
          s0: synth.s0, s1: synth.s1, s2: synth.s2, s3: synth.s3,
          render: synth.render, hush: synth.hush, setResolution: synth.setResolution, update: synth.update,
          get speed() { return synth.speed },
          set speed(v) { const n = Number(v); if (Number.isFinite(n)) synth.speed = n },
          get bpm() { return synth.bpm },
          set bpm(v) { const n = Number(v); if (Number.isFinite(n)) synth.bpm = n },
          get time() { return synth.time },
          width: w, height: h, mouse: { x: 0, y: 0 },
          a: hydraAudio, a0: makeABin(0), a1: makeABin(1), a2: makeABin(2), a3: makeABin(3), a4: makeABin(4),
          vj: rt.signalBus, _cc: _ccFn, cc: ccFn,
          midi: { start() {}, show() {}, hide() {}, cc: ccFn, _cc: _ccFn },
        }
        const fn = new Function("scope", `with (scope) {\n${codeStr}\n}`)
        fn(scope)
        const existing = rt.signalBus.getSceneParamsList()
        if (!existing.some(p => /vel|speed/i.test(p.name || p.label || ""))) {
          const initSpd = Number.isFinite(synth.speed) ? Math.max(0.05, Math.min(3.0, synth.speed)) : 1.0
          rt.signalBus.param("hydraSpeed", { label: "Velocidade Hydra", min: 0.05, max: 3.0, step: 0.05, value: initSpd })
        }
        applySavedSourceParams(rt, node)
        rt.ready = true
      } else if (node.kind === "physarum") {
        if (!rt.physarum) {
          rt.physarum = createPhysarumRunner({ signalBus: rt.signalBus, halfFloat })
        }
        let presetObj = null
        if (src.preset) {
          try {
            const r = await fetch(resolvePresetUrl(src.preset), { cache: "no-store" })
            if (r.ok) presetObj = await r.json()
          } catch {}
        }
        if (renderer) {
          rt.physarum.applyPreset(renderer, presetObj, src.autoAgents || null)
        }
        applySavedSourceParams(rt, node)
        rt.ready = true
      } else if (node.kind === "p5") {
        if (typeof window === "undefined") { rt.loading = false; return }
        if (typeof window.p5 !== "function" && typeof loadScriptOnce === "function") {
          await loadScriptOnce("/presets/vendor/p5.min.js").catch(() => {})
        }
        if (typeof window.p5 === "function") window.p5.disableFriendlyErrors = true
        if (typeof window.p5 !== "function") throw new Error("p5.js não carregado")
        if (!window.P5_SKETCHES && typeof loadScriptOnce === "function") {
          await loadScriptOnce("/presets/p5/scripts.js").catch(() => {})
        }
        if (rt.disposed || genRuntimes.get(node.id) !== rt) return
        const p5Map = (typeof window !== "undefined" && (window.P5_SKETCHES || window.VJ_P5_SCRIPTS)) || {}
        let sketchOrCode = src.code || (src.sketch && p5Map[src.sketch]) || (src.sourceName && p5Map[src.sourceName]) || null
        if (sketchOrCode && typeof sketchOrCode === "object" && typeof sketchOrCode.create === "function") {
          sketchOrCode = sketchOrCode.create
        }
        if (!sketchOrCode) throw new Error("Sketch p5.js não encontrado")
        rt.activeCode = typeof sketchOrCode === "string" ? sketchOrCode : sketchOrCode.toString()
        let createFn = typeof sketchOrCode === "function" ? sketchOrCode : null
        if (!createFn && typeof sketchOrCode === "string") {
          const comp = compileP5SketchSource(sketchOrCode)
          if (!comp.ok) throw new Error(comp.error)
          createFn = comp.create
        }
        if (rt.p5Inst) { try { rt.p5Inst.remove() } catch {}; rt.p5Inst = null }
        if (rt.canvasTex) { rt.canvasTex.dispose(); rt.canvasTex = null }
        if (!rt.p5Host) {
          rt.p5Host = document.createElement("div")
          rt.p5Host.style.cssText = "position:fixed;left:-9999px;top:-9999px;width:1px;height:1px;overflow:hidden;pointer-events:none;opacity:0;"
          document.body.appendChild(rt.p5Host)
        }
        rt.scriptCCDefs = extractP5CCs(typeof sketchOrCode === "string" ? sketchOrCode : createFn.toString())
        for (const d of rt.scriptCCDefs) rt.setCC(d.cc, typeof d.wakeVal === "number" ? d.wakeVal : 64)
        const env = { vj: rt.signalBus, _cc: idx => rt.readCC(idx), cc: (idx, s = 1, o = 0) => rt.readCC(idx) * s + o, width: w, height: h }
        rt.p5Inst = new window.p5(p => {
          const prevCreate = p.createCanvas.bind(p)
          p.createCanvas = (cw, ch, rMode) => {
            const c = prevCreate(cw || w, ch || h, rMode)
            rt.p5Canvas = c.elt || c.canvas
            return c
          }
          createFn(p, env)
          const origSetup = p.setup
          p.setup = () => {
            if (origSetup) origSetup()
            if (!rt.p5Canvas) {
              const c = p.createCanvas(w, h)
              rt.p5Canvas = c.elt || c.canvas
            }
            p.noLoop()
          }
        }, rt.p5Host)
        if (rt.p5Canvas) {
          rt.canvasTex = new THREE.CanvasTexture(rt.p5Canvas)
          rt.canvasTex.minFilter = THREE.LinearFilter
          rt.canvasTex.magFilter = THREE.LinearFilter
          rt.canvasTex.generateMipmaps = false
        }
        applySavedSourceParams(rt, node)
        rt.ready = true
      } else if (node.kind === "three") {
        if (typeof window !== "undefined" && !window.THREE_SKETCHES && typeof loadScriptOnce === "function") {
          await loadScriptOnce("/presets/three/scripts.js").catch(() => {})
        }
        if (rt.disposed || genRuntimes.get(node.id) !== rt) return
        const threeMap = (typeof window !== "undefined" && (window.THREE_SKETCHES || window.VJ_THREE_SCRIPTS)) || {}
        const rawDef = src.code || (src.sketch && threeMap[src.sketch]) || (src.sourceName && threeMap[src.sourceName]) || null
        let createFn = typeof rawDef === "function" ? rawDef : (rawDef && typeof rawDef.create === "function" ? rawDef.create : null)
        if (!createFn && typeof rawDef === "string") {
          const comp = compileThreeSketchSource(rawDef)
          if (!comp.ok) throw new Error(comp.error)
          createFn = comp.create
        }
        if (!createFn) throw new Error("Cena Three.js 3D não encontrada")
        rt.activeCode = typeof rawDef === "string" ? rawDef : createFn.toString()
        if (rt.threeState && typeof rt.threeState.dispose === "function") {
          try { rt.threeState.dispose() } catch {}
        }
        const api = { vj: rt.signalBus, cc: (idx, s = 1, o = 0) => rt.readCC(idx) * s + o, width: w, height: h, renderer }
        const st = createFn(THREE, api)
        if (!st || !st.scene || !st.camera) throw new Error("Cena Three.js não retornou { scene, camera }")
        rt.threeState = st
        applySavedSourceParams(rt, node)
        rt.ready = true
      } else if (node.kind === "deriva") {
        if (!rt.deriva) {
          rt.deriva = createDerivaRunner({
            signalBus: rt.signalBus,
            audioHub,
            cameraAdapter,
            width: Math.min(960, w),
            height: Math.min(540, h),
          })
        } else {
          rt.deriva.registerParams()
        }
        const cfg = normalizeDerivaConfig(src.derivaConfig || {})
        if (cfg.preset && (!node.sourceParams || Object.keys(node.sourceParams).length === 0)) {
          rt.deriva.applyPreset(cfg.preset)
        }
        rt.deriva.applyConfig(cfg)
        applySavedSourceParams(rt, node)
        rt.ready = true
      }
    } catch (err) {
      rt.error = (err && err.message) || String(err)
      rt.ready = false
    } finally {
      rt.loading = false
    }
  }

  function renderGenerativeNode(node, w, h, dtMs, timeSec, baseTex = null) {
    let rt = genRuntimes.get(node.id)
    if (!rt || rt.kind !== node.kind) {
      if (rt) disposeGenRuntime(rt)
      rt = createGenRuntime(node)
    }
    if (!rt.ready && !rt.loading) {
      initGenerativeRuntime(rt, node, w, h)
      return { tex: null, acquiredRT: null }
    }
    if (!rt.ready) return { tex: null, acquiredRT: null }

    rt.signalBus.tick(dtMs)

    if (node.kind === "deriva" && rt.deriva && renderer) {
      const dst = fboPool.acquire(w, h, { depthBuffer: false })
      rt.deriva.stepAndRender(renderer, dst, dtMs, timeSec, baseTex)
      return { tex: dst.texture, acquiredRT: dst }
    }

    if (node.kind === "hydra" && rt.hydraInst && rt.canvasTex) {
      try {
        const spd = rt.signalBus.getSceneParamsList().find(p => p.name === "hydraSpeed")
        if (spd && rt.hydraInst.synth) rt.hydraInst.synth.speed = rt.signalBus.paramVal("hydraSpeed", spd.value)
        rt.hydraInst.tick(dtMs)
        rt.canvasTex.needsUpdate = true
      } catch {}
      return { tex: rt.canvasTex, acquiredRT: null }
    }

    if (node.kind === "physarum" && rt.physarum && renderer) {
      const dst = fboPool.acquire(w, h, { depthBuffer: false })
      rt.physarum.stepAndRender(renderer, dst, dtMs)
      return { tex: dst.texture, acquiredRT: dst }
    }

    if (node.kind === "p5" && rt.p5Inst) {
      try {
        rt.p5Inst.redraw()
        if (!rt.canvasTex && rt.p5Canvas) {
          rt.canvasTex = new THREE.CanvasTexture(rt.p5Canvas)
          rt.canvasTex.minFilter = THREE.LinearFilter
          rt.canvasTex.magFilter = THREE.LinearFilter
          rt.canvasTex.generateMipmaps = false
        }
        if (rt.canvasTex) rt.canvasTex.needsUpdate = true
      } catch {}
      return { tex: rt.canvasTex, acquiredRT: null }
    }

    if (node.kind === "three" && rt.threeState && renderer) {
      const dst = fboPool.acquire(w, h, { depthBuffer: true })
      try {
        if (typeof rt.threeState.update === "function") rt.threeState.update(dtMs / 1000, timeSec)
        if (rt.threeState.camera && rt.threeState.camera.isPerspectiveCamera) {
          const asp = w / Math.max(1, h)
          if (Math.abs(rt.threeState.camera.aspect - asp) > 0.002) {
            rt.threeState.camera.aspect = asp
            rt.threeState.camera.updateProjectionMatrix()
          }
        }
        renderer.setRenderTarget(dst)
        renderer.clear()
        renderer.render(rt.threeState.scene, rt.threeState.camera)
      } catch (err) {
        rt.error = (err && err.message) || String(err)
      }
      return { tex: dst.texture, acquiredRT: dst }
    }

    return { tex: null, acquiredRT: null }
  }

  function applyNodePostFx(node, srcTex, w, h, dtMs) {
    const runner = ensureNodeFxRunner(node)
    if (!runner || !renderer) return { tex: srcTex, acquiredRT: null }
    const fxRT = fboPool.acquire(w, h, { depthBuffer: false })
    const genRt = genRuntimes.get(node.id)
    runner.renderStack(srcTex, fxRT, renderer, w, h, dtMs, genRt ? genRt.signalBus : fxSignalBus)
    return { tex: fxRT.texture, acquiredRT: fxRT }
  }

  function getNodeBus(nodeId) {
    const rt = genRuntimes.get(nodeId)
    return (rt && rt.signalBus) ? rt.signalBus : fxSignalBus
  }

  function resolveMediaNodeForFrame(node) {
    const bus = getNodeBus(node.id)
    const effScale = bus.getModulatedValue(`lt:${node.id}:scale`, node.scale || 1.0, 0.05, 5.0)
    const effRot = bus.getModulatedValue(`lt:${node.id}:rotation`, node.rotation || 0, -180, 180)
    let mlP1 = node.mlP1
    let mlP2 = node.mlP2
    let mlP3 = node.mlP3
    const mlDef = node.mlEffect && node.mlEffect !== "none" ? VISION_ML_MAP.get(node.mlEffect) : null
    if (mlDef && Array.isArray(mlDef.params)) {
      if (mlDef.params[0]) {
        const d0 = mlDef.params[0]
        const base0 = Number.isFinite(Number(node.mlP1)) ? Number(node.mlP1) : d0.val
        mlP1 = bus.getModulatedValue(`lt:${node.id}:mlP1`, base0, d0.min, d0.max)
      }
      if (mlDef.params[1]) {
        const d1 = mlDef.params[1]
        const base1 = Number.isFinite(Number(node.mlP2)) ? Number(node.mlP2) : d1.val
        mlP2 = bus.getModulatedValue(`lt:${node.id}:mlP2`, base1, d1.min, d1.max)
      }
      if (mlDef.params[2]) {
        const d2 = mlDef.params[2]
        const base2 = Number.isFinite(Number(node.mlP3)) ? Number(node.mlP3) : d2.val
        mlP3 = bus.getModulatedValue(`lt:${node.id}:mlP3`, base2, d2.min, d2.max)
      }
    }
    if (
      effScale === (node.scale || 1.0) &&
      effRot === (node.rotation || 0) &&
      mlP1 === node.mlP1 && mlP2 === node.mlP2 && mlP3 === node.mlP3
    ) {
      return node
    }
    return { ...node, scale: effScale, rotation: effRot, mlP1, mlP2, mlP3 }
  }

  function parseHexRgb(hexStr) {
    const h = String(hexStr || "#dfb06a").replace("#", "")
    if (!/^[0-9a-fA-F]{6}$/.test(h)) return [0.875, 0.69, 0.416]
    return [
      parseInt(h.slice(0, 2), 16) / 255,
      parseInt(h.slice(2, 4), 16) / 255,
      parseInt(h.slice(4, 6), 16) / 255,
    ]
  }

  function compositeOnto(baseTex, layerTex, node, w, h, dstRT, applyUvTransform = true) {
    const bus = getNodeBus(node.id)
    const effOpacity = bus.getModulatedValue(`lt:${node.id}:opacity`, node.opacity, 0, 1)
    const effModAmt = bus.getModulatedValue(`lt:${node.id}:modAmt`, node.modulateAmt, 0, 2)
    // Per-layer / per-group GPU Color Grading (Click-to-Modulate enabled!)
    const effBright = bus.getModulatedValue(`lt:${node.id}:brightness`, node.brightness ?? 1, 0, 2.5)
    const effContr  = bus.getModulatedValue(`lt:${node.id}:contrast`,   node.contrast ?? 1,   0, 3.0)
    const effSat    = bus.getModulatedValue(`lt:${node.id}:saturation`, node.saturation ?? 1, 0, 3.0)
    const effHueDeg = bus.getModulatedValue(`lt:${node.id}:hue`,        node.hue ?? 0,        -180, 180)
    const effBlur   = bus.getModulatedValue(`lt:${node.id}:blur`,       node.blur ?? 0,       0, 20)
    const effSepia  = bus.getModulatedValue(`lt:${node.id}:sepia`,      node.sepia ?? 0,      0, 1)
    const effInvert = bus.getModulatedValue(`lt:${node.id}:invert`,     node.invert ?? 0,     0, 1)
    const effTint   = bus.getModulatedValue(`lt:${node.id}:tintAmt`,    node.tintAmt ?? 0,    0, 1)
    const [tr, tg, tb] = parseHexRgb(node.tintColor)

    compMat.uniforms.uBase.value = baseTex || blackTex
    compMat.uniforms.uLayer.value = layerTex
    compMat.uniforms.uTexel.value.set(1 / Math.max(1, w), 1 / Math.max(1, h))
    compMat.uniforms.uOpacity.value = effOpacity
    compMat.uniforms.uBlendMode.value = BLEND_IDX.get(node.blendMode) ?? 0
    compMat.uniforms.uModMode.value = MOD_IDX.get(node.modulateMode) ?? 0
    compMat.uniforms.uModAmt.value = effModAmt
    compMat.uniforms.uModOnly.value = node.modulateOnly ? 1.0 : 0.0
    compMat.uniforms.uKeyThresh.value = node.keyThreshold
    compMat.uniforms.uColorGrade1.value.set(effBright, effContr, effSat, (effHueDeg * Math.PI) / 180)
    compMat.uniforms.uColorGrade2.value.set(effSepia, effInvert, effBlur, effTint)
    compMat.uniforms.uTintColor.value.set(tr, tg, tb)
    if (applyUvTransform) {
      const effScale = bus.getModulatedValue(`lt:${node.id}:scale`, node.scale || 1.0, 0.05, 5.0)
      const effRot = bus.getModulatedValue(`lt:${node.id}:rotation`, node.rotation || 0, -180, 180)
      compMat.uniforms.uOffsetScale.value.set(
        (node.x || 0) / 100,
        -(node.y || 0) / 100,
        effScale,
        (effRot * Math.PI) / 180
      )
      compMat.uniforms.uFlip.value.set(node.flipX ? 1.0 : 0.0, node.flipY ? 1.0 : 0.0)
    } else {
      compMat.uniforms.uOffsetScale.value.set(0, 0, 1, 0)
      compMat.uniforms.uFlip.value.set(0, 0)
    }
    renderer.setRenderTarget(dstRT)
    renderer.clear()
    renderer.render(compScene, fsCam)
  }

  /**
   * Compõe recursivamente uma lista de nós (Camadas e Grupos) num RenderTarget.
   * Qualquer camada ou grupo oculto (visible=false ou opacity=0 ou silenciado por solo)
   * é pulado 100% (0% custo de GPU!), e vídeos ocultos são pausados automaticamente.
   */
  function renderNodeList(nodes, w, h, dtMs, timeSec, dstRT, initialBaseTex = null, soloMode = false, isGroupPass = false) {
    const prevClearCol = new THREE.Color()
    renderer.getClearColor(prevClearCol)
    const prevClearAlpha = renderer.getClearAlpha()

    let accRT = fboPool.acquire(w, h, { depthBuffer: false })
    if (initialBaseTex) {
      copyMat.uniforms.uSrc.value = initialBaseTex
      renderer.setRenderTarget(accRT)
      renderer.setClearColor(0x000000, 1)
      renderer.clear()
      renderer.render(copyScene, fsCam)
    } else {
      renderer.setRenderTarget(accRT)
      // Root deck starts opaque black (a=1) so bottom-layer opacity blends cleanly to black;
      // Groups start transparent (a=0) so PNG/GIF/Text/ML preserve alpha over lower layers!
      renderer.setClearColor(0x000000, isGroupPass ? 0 : 1)
      renderer.clear()
    }

    for (const node of nodes || []) {
      // Auto-pause (0% GPU) when hidden or zero opacity
      if (node.visible === false || (node.opacity ?? 1) <= 0.001) {
        if (node.kind === "video" && mediaCompositor?.pauseNodeRuntime) mediaCompositor.pauseNodeRuntime(node.id)
        continue
      }
      if (soloMode && node.kind !== "group" && !node.solo) {
        if (node.kind === "video" && mediaCompositor?.pauseNodeRuntime) mediaCompositor.pauseNodeRuntime(node.id)
        continue
      }
      if (node.kind === "group") {
        // Skip empty, all-hidden, or non-solo groups completely (zero ghost FBO or Group Post-FX bleed!)
        if (soloMode && !node.solo && !subtreeHasActiveSolo(node)) continue
        if (!groupHasVisibleRenderableContent(node, soloMode)) continue
      }

      let layerTex = null
      let tempSrcRT = null
      let tempFxRT = null
      let applyUvXform = true

      if (node.kind === "group") {
        const grpSolo = soloMode && !node.solo
        const grpRT = fboPool.acquire(w, h, { depthBuffer: false })
        renderNodeList(node.children || [], w, h, dtMs, timeSec, grpRT, null, grpSolo, true)
        layerTex = grpRT.texture
        tempSrcRT = grpRT
      } else if (isGenerativeKind(node.kind)) {
        const res = renderGenerativeNode(node, w, h, dtMs, timeSec, accRT.texture)
        layerTex = res.tex
        tempSrcRT = res.acquiredRT
      } else if (mediaCompositor && typeof mediaCompositor.renderLayerToTexture === "function") {
        // Media/Camera/Text bakes 2D transform + VisionML onto its canvas texture,
        // while Color Grading (brightness/contrast/saturation/hue/blur/sepia/invert/tint)
        // runs 100% on GPU in compositeOnto() — zero CPU ctx.filter overhead and zero double-filter!
        knownMediaIds.add(node.id)
        const liveNode = resolveMediaNodeForFrame(node)
        layerTex = mediaCompositor.renderLayerToTexture({
          ...liveNode,
          brightness: 1,
          contrast: 1,
          saturation: 1,
          hue: 0,
          blur: 0,
          sepia: 0,
          invert: 0,
        }, w, h, dtMs)
        applyUvXform = false
      }

      if (layerTex) {
        // Apply per-layer or per-group Post-FX lazily if configured
        if (nodeNeedsFx(node)) {
          const fxRes = applyNodePostFx(node, layerTex, w, h, dtMs)
          layerTex = fxRes.tex
          tempFxRT = fxRes.acquiredRT
        }

        const nextAccRT = fboPool.acquire(w, h, { depthBuffer: false })
        compositeOnto(accRT.texture, layerTex, node, w, h, nextAccRT, applyUvXform)
        fboPool.release(accRT)
        accRT = nextAccRT
      }

      if (tempFxRT) fboPool.release(tempFxRT)
      if (tempSrcRT) fboPool.release(tempSrcRT)
    }

    // Copy final accumulated result into dstRT
    copyMat.uniforms.uSrc.value = accRT.texture
    renderer.setRenderTarget(dstRT)
    renderer.setClearColor(0x000000, isGroupPass ? 0 : 1)
    renderer.clear()
    renderer.render(copyScene, fsCam)

    fboPool.release(accRT)
    renderer.setClearColor(prevClearCol, prevClearAlpha)
    return dstRT.texture
  }

  function render(width, height, dtMs = 16.67, timeSec = 0, outRT = null, baseTex = null) {
    if (!renderer || !outRT) return baseTex
    lastWidth = Math.max(64, Math.round(Number(width) || 1280))
    lastHeight = Math.max(64, Math.round(Number(height) || 720))
    fxSignalBus.tick(dtMs)

    const prevTarget = renderer.getRenderTarget()
    const prevAutoClear = renderer.autoClear
    renderer.autoClear = true

    const soloActive = hasAnySoloInTree(tree)
    const outTex = renderNodeList(tree, lastWidth, lastHeight, dtMs, timeSec, outRT, baseTex, soloActive)

    fboPool.releaseAll()
    fboPool.trimUnused(8)
    renderer.setRenderTarget(prevTarget)
    renderer.autoClear = prevAutoClear
    return outTex
  }

  // ─── Pruning & Tree Mutation API ──────────────────────────────────────────
  function pruneOrphanResources() {
    const aliveIds = new Set(collectAllNodes(tree).map(n => n.id))
    for (const [id, rt] of genRuntimes.entries()) {
      if (!aliveIds.has(id)) {
        disposeGenRuntime(rt)
        genRuntimes.delete(id)
      }
    }
    for (const [id, runner] of nodeFxRunners.entries()) {
      if (!aliveIds.has(id)) {
        runner.dispose()
        nodeFxRunners.delete(id)
      }
    }
    for (const mid of Array.from(knownMediaIds)) {
      if (!aliveIds.has(mid)) {
        if (mediaCompositor && typeof mediaCompositor.disposeNodeRuntime === "function") {
          mediaCompositor.disposeNodeRuntime(mid)
        }
        knownMediaIds.delete(mid)
      }
    }
    if (selectedNodeId && selectedNodeId !== "root" && !aliveIds.has(selectedNodeId)) {
      selectedNodeId = tree.length ? tree[tree.length - 1].id : "root"
    }
  }

  function setTree(nextTree = []) {
    tree = normalizeLayerTree(nextTree)
    pruneOrphanResources()
    for (const n of collectAllNodes(tree)) {
      if (n.kind === "deriva") {
        const rt = genRuntimes.get(n.id)
        if (rt && rt.deriva) {
          if (n.source?.derivaConfig) rt.deriva.applyConfig(n.source.derivaConfig)
          applySavedSourceParams(rt, n)
        }
      }
    }
    return tree
  }

  function addNode(rawNode, parentId = null, index = null) {
    const created = insertNodeInTree(tree, rawNode, parentId, index)
    selectedNodeId = created.id
    return created
  }

  function updateNode(id, patch = {}) {
    const updated = updateNodeInTree(tree, id, patch)
    if (updated && !nodeNeedsFx(updated)) {
      const r = nodeFxRunners.get(id)
      if (r) { r.dispose(); nodeFxRunners.delete(id) }
    }
    return updated
  }

  function removeNode(id) {
    const removed = removeNodeFromTree(tree, id)
    pruneOrphanResources()
    return removed
  }

  function moveNode(id, targetParentId = null, targetIndex = null) {
    return moveNodeInTree(tree, id, targetParentId, targetIndex)
  }

  function moveRelative(id, anchorId, position = "before") {
    return moveNodeRelative(tree, id, anchorId, position)
  }

  function moveByDelta(id, delta = 0) {
    return moveNodeByDelta(tree, id, delta)
  }

  function wrapInGroup(nodeIds, name = "Novo Grupo") {
    const grp = wrapNodesInGroup(tree, nodeIds, name)
    selectedNodeId = grp.id
    return grp
  }

  function ungroup(groupId) {
    const ok = ungroupNode(tree, groupId)
    pruneOrphanResources()
    return ok
  }

  function cloneNodeWithFreshIds(node) {
    const copy = JSON.parse(JSON.stringify(node))
    delete copy.id
    copy.name = `${node.name || "Camada"} (2)`
    if (copy.kind === "group" && Array.isArray(copy.children)) {
      copy.children = copy.children.map(ch => cloneNodeWithFreshIds(ch))
    }
    return copy
  }

  function duplicateNode(nodeId) {
    const hit = findNodeById(tree, nodeId)
    if (!hit) return null
    const fresh = cloneNodeWithFreshIds(hit.node)
    return addNode(fresh, hit.parent ? hit.parent.id : null, hit.index + 1)
  }

  function derivaAction(nodeId, action, payload = null) {
    const hit = findNodeById(tree, nodeId)
    if (!hit || hit.node.kind !== "deriva") return false
    if (!hit.node.source) hit.node.source = {}
    let rt = genRuntimes.get(nodeId)
    if (!rt) rt = createGenRuntime(hit.node)
    if (!rt.deriva) {
      rt.deriva = createDerivaRunner({
        signalBus: rt.signalBus,
        audioHub,
        cameraAdapter,
        width: Math.min(960, lastWidth),
        height: Math.min(540, lastHeight),
      })
      const cfg = normalizeDerivaConfig(hit.node.source.derivaConfig || {})
      if (cfg.preset && (!hit.node.sourceParams || Object.keys(hit.node.sourceParams).length === 0)) {
        rt.deriva.applyPreset(cfg.preset)
      }
      rt.deriva.applyConfig(cfg)
      applySavedSourceParams(rt, hit.node)
      rt.ready = true
    }
    if (action === "pointer" && payload && typeof payload === "object") {
      rt.deriva.setPointer(payload)
      // Persist maskX/maskY/maskSize when user repositions mask via mouse!
      if (payload.maskDrag && payload.down) {
        if (!hit.node.sourceParams) hit.node.sourceParams = {}
        hit.node.sourceParams.maskX = Math.max(-0.5, Math.min(0.5, Number(payload.x ?? 0.5) - 0.5))
        hit.node.sourceParams.maskY = Math.max(-0.5, Math.min(0.5, Number(payload.y ?? 0.5) - 0.5))
      }
      return true
    }
    if (action === "clear") {
      rt.deriva.clear()
      return true
    }
    if (action === "stampFull") {
      rt.deriva.stampFull()
      return true
    }
    if (action === "setConfig" && payload && typeof payload === "object") {
      const nextCfg = rt.deriva.applyConfig(payload)
      hit.node.source.derivaConfig = nextCfg
      return true
    }
    if (action === "applyPreset") {
      const presetId = typeof payload === "string" ? payload : String(payload?.preset || "chaos-portal")
      const applied = rt.deriva.applyPreset(presetId)
      hit.node.source.derivaConfig = applied.config
      hit.node.sourceParams = { ...(hit.node.sourceParams || {}), ...(applied.params || {}) }
      return true
    }
    if (action === "selectSlot") {
      const target = payload && typeof payload === "object" ? (payload.id ?? payload.index) : payload
      hit.node.source.derivaConfig = rt.deriva.selectSlot(target)
      return true
    }
    if (action === "nextSlot") {
      hit.node.source.derivaConfig = rt.deriva.nextSlot()
      return true
    }
    if (action === "prevSlot") {
      hit.node.source.derivaConfig = rt.deriva.prevSlot()
      return true
    }
    if (action === "randomSlot") {
      hit.node.source.derivaConfig = rt.deriva.randomSlot()
      return true
    }
    if (action === "addSlot" && payload && typeof payload === "object") {
      const slotRaw = payload.slot || payload
      const selectNow = payload.selectNow !== false
      hit.node.source.derivaConfig = rt.deriva.addSlot(slotRaw, selectNow)
      return true
    }
    if (action === "updateSlot" && payload && typeof payload === "object") {
      hit.node.source.derivaConfig = rt.deriva.updateSlot(payload.id, payload.patch || {})
      return true
    }
    if (action === "removeSlot") {
      const id = payload && typeof payload === "object" ? payload.id : payload
      hit.node.source.derivaConfig = rt.deriva.removeSlot(id)
      return true
    }
    if (action === "addExtraMask") {
      const raw = payload && typeof payload === "object" ? (payload.mask || payload) : {}
      hit.node.source.derivaConfig = rt.deriva.addExtraMask(raw)
      return true
    }
    if (action === "updateExtraMask" && payload && typeof payload === "object") {
      hit.node.source.derivaConfig = rt.deriva.updateExtraMask(payload.id, payload.patch || {})
      return true
    }
    if (action === "toggleExtraMask") {
      const id = payload && typeof payload === "object" ? payload.id : payload
      hit.node.source.derivaConfig = rt.deriva.toggleExtraMask(id)
      return true
    }
    if (action === "removeExtraMask") {
      const id = payload && typeof payload === "object" ? payload.id : payload
      hit.node.source.derivaConfig = rt.deriva.removeExtraMask(id)
      return true
    }
    if (action === "rebuildPersona") {
      const maskId = payload && typeof payload === "object" ? (payload.maskId || null) : null
      hit.node.source.derivaConfig = rt.deriva.rebuildPersona(maskId)
      return true
    }
    if (action === "triggerPersonaJump") {
      const maskId = payload && typeof payload === "object" ? (payload.maskId || null) : null
      hit.node.source.derivaConfig = rt.deriva.triggerPersonaJump(maskId)
      return true
    }
    if (action === "triggerPersonaMutate") {
      const maskId = payload && typeof payload === "object" ? (payload.maskId || null) : null
      hit.node.source.derivaConfig = rt.deriva.triggerPersonaMutate(maskId)
      return true
    }
    if (action === "triggerPersonaCouple") {
      const maskId = payload && typeof payload === "object" ? (payload.maskId || null) : null
      hit.node.source.derivaConfig = rt.deriva.triggerPersonaCouple(maskId)
      return true
    }
    return false
  }

  function setNodeSourceParam(nodeId, key, val) {
    const hit = findNodeById(tree, nodeId)
    if (!hit) return false
    if (!hit.node.sourceParams) hit.node.sourceParams = {}
    hit.node.sourceParams[key] = val
    const rt = genRuntimes.get(nodeId)
    if (rt && rt.signalBus) rt.signalBus.setSceneParamValue(key, val)
    return true
  }

  function setNodeLiveCode(nodeId, codeStr) {
    const hit = findNodeById(tree, nodeId)
    if (!hit || !isGenerativeKind(hit.node.kind)) return false
    if (!hit.node.source) hit.node.source = {}
    hit.node.source.code = String(codeStr || "")
    const rt = genRuntimes.get(nodeId)
    if (rt) {
      rt.sourceKey = ""
      rt.ready = false
      initGenerativeRuntime(rt, hit.node, lastWidth, lastHeight)
    }
    return true
  }

  function setNodeCC(nodeId, cc, val127) {
    const rt = genRuntimes.get(nodeId)
    if (!rt) return false
    rt.setCC(cc, val127)
    return true
  }

  function wakeNodeCCs(nodeId) {
    const rt = genRuntimes.get(nodeId)
    if (!rt) return false
    for (const d of rt.scriptCCDefs || []) rt.setCC(d.cc, typeof d.wakeVal === "number" ? d.wakeVal : 64)
    return true
  }

  function resetNodeCCs(nodeId) {
    const rt = genRuntimes.get(nodeId)
    if (!rt) return false
    for (const d of rt.scriptCCDefs || []) rt.setCC(d.cc, typeof d.defaultVal === "number" ? d.defaultVal : 0)
    return true
  }

  function setNodeFx(nodeId, effect, append = false) {
    const hit = findNodeById(tree, nodeId)
    if (!hit) return false
    const stack = Array.isArray(hit.node.fxStack) ? [...hit.node.fxStack] : []
    if (!effect || effect === "none") {
      hit.node.fxStack = []
    } else if (append) {
      if (stack.length < 6) stack.push({ effect, enabled: true })
      hit.node.fxStack = stack
    } else {
      hit.node.fxStack = [{ effect, enabled: true }]
    }
    ensureNodeFxRunner(hit.node)
    return true
  }

  function setNodeFxStackAction(nodeId, action, idx = 0) {
    const hit = findNodeById(tree, nodeId)
    if (!hit) return false
    const stack = Array.isArray(hit.node.fxStack) ? [...hit.node.fxStack] : []
    const i = Math.max(0, Math.min(stack.length - 1, Number(idx) || 0))
    if (action === "toggle" && stack[i]) {
      stack[i] = { ...stack[i], enabled: stack[i].enabled === false }
      hit.node.fxStack = stack
    } else if (action === "remove" && stack[i]) {
      stack.splice(i, 1)
      hit.node.fxStack = stack
    }
    const runner = ensureNodeFxRunner(hit.node)
    if (runner && action === "select") runner.stack.select(i)
    return true
  }

  function setNodeColorFilter(nodeId, filter) {
    const hit = findNodeById(tree, nodeId)
    if (!hit) return false
    hit.node.colorFilter = typeof filter === "string" ? filter : "off"
    ensureNodeFxRunner(hit.node)
    return true
  }

  function resetNodeFx(nodeId) {
    const hit = findNodeById(tree, nodeId)
    if (!hit) return false
    hit.node.fxParams = {}
    const runner = nodeFxRunners.get(nodeId)
    if (runner) runner.resetAllParams()
    return true
  }

  function setNodeParamMod(nodeId, key, modCfg) {
    const rt = genRuntimes.get(nodeId)
    const bus = rt && rt.signalBus ? rt.signalBus : fxSignalBus
    bus.setParamMod(key, modCfg)
    return true
  }

  function setNodeFxParam(nodeId, paramKey, val) {
    const hit = findNodeById(tree, nodeId)
    if (!hit) return false
    if (!hit.node.fxParams) hit.node.fxParams = {}
    hit.node.fxParams[paramKey] = Number(val)
    const runner = nodeFxRunners.get(nodeId)
    if (runner) runner.setParam(paramKey, val)
    return true
  }

  function setNodeFxColor(nodeId, effectId, slot, hex) {
    const hit = findNodeById(tree, nodeId)
    if (!hit) return false
    const eid = effectId || (hit.node.fxStack?.[0]?.effect || "")
    if (!eid) return false
    if (!hit.node.fxColorsByEffect) hit.node.fxColorsByEffect = {}
    if (!hit.node.fxColorsByEffect[eid]) hit.node.fxColorsByEffect[eid] = {}
    hit.node.fxColorsByEffect[eid][slot] = hex
    const runner = nodeFxRunners.get(nodeId)
    if (runner) runner.setColor(eid, slot, hex)
    return true
  }

  function getNodeRuntimeInfo(nodeId) {
    if (!nodeId || nodeId === "root") return null
    const hit = findNodeById(tree, nodeId)
    const rt = genRuntimes.get(nodeId)
    const fx = nodeFxRunners.get(nodeId)
    const bus = rt && rt.signalBus ? rt.signalBus : fxSignalBus
    return {
      ready: rt ? rt.ready : true,
      error: rt ? rt.error : "",
      code: (rt && rt.activeCode) || (hit?.node?.source?.code) || "",
      derivaConfig: hit?.node?.kind === "deriva"
        ? (rt && rt.deriva ? rt.deriva.getConfig() : normalizeDerivaConfig(hit.node.source?.derivaConfig || {}))
        : null,
      sceneParams: rt && rt.signalBus ? rt.signalBus.getSceneParamsList() : [],
      scriptCCs: rt ? rt.scriptCCDefs.map(d => ({ ...d, norm: rt.readCC(d.cc), value127: Math.round(rt.readCC(d.cc) * 127) })) : [],
      fxStack: fx ? fx.stack.snapshot() : { layers: hit?.node?.fxStack || [], selectedIndex: 0 },
      fxParams: fx ? fx.getParamsList(null, bus) : [],
      fxColors: fx ? fx.getColors() : null,
      colorFilter: hit?.node?.colorFilter || "off",
      paramMods: bus ? bus.getAllParamMods() : {},
    }
  }

  function getTelemetry() {
    const all = collectAllNodes(tree)
    const fboStats = fboPool.getStats()
    return {
      totalNodes: all.length,
      generativeTotal: countGenerativeNodes(tree, false),
      generativeActive: countGenerativeNodes(tree, true),
      activeFxNodes: nodeFxRunners.size,
      fboCount: fboStats.total,
      fboVramMb: fboStats.vramMb,
    }
  }

  function getSnapshot() {
    return {
      schemaVersion: 2,
      selectedNodeId,
      tree: normalizeLayerTree(tree),
      selectedInfo: selectedNodeId ? getNodeRuntimeInfo(selectedNodeId) : null,
      telemetry: getTelemetry(),
      blendModes: LAYER_TREE_BLEND_MODES,
      modulateModes: HYDRA_MODULATE_MODES,
    }
  }

  function dispose() {
    for (const rt of genRuntimes.values()) disposeGenRuntime(rt)
    genRuntimes.clear()
    for (const runner of nodeFxRunners.values()) runner.dispose()
    nodeFxRunners.clear()
    fboPool.dispose()
    copyMat.dispose()
    compMat.dispose()
    blackTex.dispose()
  }

  return {
    get tree() { return tree },
    get selectedNodeId() { return selectedNodeId },
    setSelectedNodeId(id) { selectedNodeId = id || "root" },
    setTree,
    addNode,
    updateNode,
    removeNode,
    duplicateNode,
    moveNode,
    moveRelative,
    moveByDelta,
    wrapInGroup,
    ungroup,
    derivaAction,
    setNodeSourceParam,
    setNodeLiveCode,
    setNodeCC,
    wakeNodeCCs,
    resetNodeCCs,
    setNodeFx,
    setNodeFxStackAction,
    setNodeColorFilter,
    resetNodeFx,
    setNodeParamMod,
    setNodeFxParam,
    setNodeFxColor,
    getNodeRuntimeInfo,
    async preloadAllNodes(w = 1280, h = 720) {
      const all = collectAllNodes(tree)
      const tasks = []
      for (const node of all) {
        if (isGenerativeKind(node.kind)) {
          const rt = genRuntimes.get(node.id) || createGenRuntime(node)
          if (rt) tasks.push(initGenerativeRuntime(rt, node, w, h))
        }
      }
      if (tasks.length > 0) await Promise.all(tasks)
    },
    getPrimaryGenNode() {
      if (selectedNodeId && selectedNodeId !== "root") {
        const hit = findNodeById(tree, selectedNodeId)
        if (hit && isGenerativeKind(hit.node.kind)) return hit.node
      }
      const all = collectAllNodes(tree)
      return all.find(n => isGenerativeKind(n.kind)) || null
    },
    getAllSignalBuses() {
      const list = [fxSignalBus]
      for (const rt of genRuntimes.values()) {
        if (rt && rt.signalBus) list.push(rt.signalBus)
      }
      return list
    },
    getTelemetry,
    getSnapshot,
    render,
    getRenderTargets: () => fboPool.getRenderTargets(),
    dispose,
  }
}
