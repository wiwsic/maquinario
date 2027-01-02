// ═══════════════════════════════════════════════════════════════════════════
// packages/engine/src/decks/dual-stage.js
//
// Orquestrador Dual-Engine do Maquinário (PGM Deck A + PVW Deck B + Mixer GPU):
//   - Deck A (No Ar / PGM) e Deck B (Prévia / Edição ao Vivo) rodam em paralelo
//     em 16-bit Half-Float (RGBA16F).
//   - Troca Instantânea Zero-Drop (`swapDecks`): ao concluir Auto-Fade ou Cut,
//     apenas troca as referências dos dois decks sem recompilar 1 shader!
//   - Edição Direcionada (`editTarget: "A" | "B"`): edite Post-FX, camadas,
//     knobs e código ao vivo no Deck B sem vazar 1 pixel para o telão (Deck A).
//   - Canal ★ Master 16-bit pós-mixer (Master FX Stack + ★ Camadas Master +
//     Dimmer, Blackout, Flash, Invert, Strobe, Freeze).
// ═══════════════════════════════════════════════════════════════════════════
import * as THREE from "three"
import { createAudioHub } from "../audio-hub.js"
import { createBpmClock } from "../bpm-clock.js"
import { createCameraAdapter } from "../sources/camera-adapter.js"
import { createPerfMonitor } from "../core/perf-monitor.js"
import { createLayerCompositor } from "../core/layer-compositor.js"
import { createVisionML } from "../core/vision-ml.js"
import { createSignalBus } from "../signal-bus.js"
import { detectHalfFloatSupport, createPipelineRenderTarget, estimateRenderTargetsVramMb } from "./hdr-targets.js"
import { createDeckMixer, MIXER_TRANSITIONS } from "./deck-mixer.js"
import { createPostFxRunner } from "./postfx-runner.js"
import { createLayerTreeEngine } from "./layer-tree-engine.js"
import { createDeckEngine } from "./deck-engine.js"

import quadVS from "../shaders/quadVS.glsl"

const FINAL_STAGE_FRAG = /* glsl */ `
precision highp float;
uniform sampler2D uSrc;
uniform float uDimmer;
uniform float uFlash;
uniform float uInvert;
uniform float uBlackout;
varying vec2 vUv;

void main() {
  if (uBlackout > 0.5) {
    gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0);
    return;
  }
  vec3 c = texture2D(uSrc, vUv).rgb;
  // Soft filmic tone-map for 16-bit HDR peaks > 1.0
  c = c / (1.0 + max(vec3(0.0), c - 1.0) * 0.45);
  if (uInvert > 0.5) c = vec3(1.0) - clamp(c, 0.0, 1.0);
  c = mix(c, vec3(1.0), clamp(uFlash, 0.0, 1.0));
  c *= clamp(uDimmer, 0.0, 1.0);
  gl_FragColor = vec4(c, 1.0);
}
`

const PREVIEW_BLIT_FRAG = /* glsl */ `
precision highp float;
uniform sampler2D uSrc;
varying vec2 vUv;
void main() {
  vec3 c = texture2D(uSrc, vUv).rgb;
  gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
}
`

// Dedicated GPU capture shader: reads retained FBOs directly (100% immune to
// WebGL preserveDrawingBuffer:false clearing!), performs aspect-correct
// cover-crop + top-down Y-flip directly on GPU for VideoFrame / GIF / FFmpeg.
const CAPTURE_BLIT_FRAG = /* glsl */ `
precision highp float;
uniform sampler2D uSrc;
uniform float uApplyFinal;
uniform float uDimmer;
uniform float uFlash;
uniform float uInvert;
uniform float uBlackout;
uniform vec2 uUvScale;
uniform vec2 uUvOffset;
varying vec2 vUv;

void main() {
  if (uApplyFinal > 0.5 && uBlackout > 0.5) {
    gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0);
    return;
  }
  // Flip Y so readRenderTargetPixels outputs top-down RGBA directly!
  vec2 uv = vec2(vUv.x, 1.0 - vUv.y) * uUvScale + uUvOffset;
  vec3 c = texture2D(uSrc, clamp(uv, 0.0, 1.0)).rgb;
  if (uApplyFinal > 0.5) {
    c = c / (1.0 + max(vec3(0.0), c - 1.0) * 0.45);
    if (uInvert > 0.5) c = vec3(1.0) - clamp(c, 0.0, 1.0);
    c = mix(c, vec3(1.0), clamp(uFlash, 0.0, 1.0));
    c *= clamp(uDimmer, 0.0, 1.0);
  }
  gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
}
`

export function createDualStage({
  canvas = null,
  width = 1280,
  height = 720,
  previewScaleB = 0.5, // Deck B runs at 50% res while editing, full res during mix!
  loadScriptOnce = null,
  resolvePresetUrl = p => p,
  resolveAssetUrl = u => u,
  preferHalfFloat = true,
} = {}) {
  const renderer = new THREE.WebGLRenderer({
    canvas: canvas || undefined,
    antialias: false,
    alpha: false,
    powerPreference: "high-performance",
    preserveDrawingBuffer: false,
  })
  renderer.setPixelRatio(1) // Strict 1:1 resolution (zero hidden DPI bloat!)
  renderer.setSize(width, height, false)

  const halfFloat = preferHalfFloat && detectHalfFloatSupport(renderer)
  const fsCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1)

  const audioHub = createAudioHub()
  const bpmClock = createBpmClock()
  const perfMonitor = createPerfMonitor({ windowMs: 1000 })
  const visionML = createVisionML()
  const masterSignalBus = createSignalBus({
    audioHub,
    bpmClock,
    getVisionSignal: id => visionML.getSignal(id),
  })
  const cameraAdapter = createCameraAdapter({
    signalBus: masterSignalBus,
    visionML,
    getDimensions: () => ({ w: pgmWidth, h: pgmHeight }),
    rendererDomElement: renderer.domElement,
    isDirectAllowed: () => false,
  })

  // CC table shared for Virtual MIDI & hardware controllers
  const ccValues = new Float32Array(128)
  ccValues.fill(0.5)
  const getCC = idx => ccValues[Math.max(0, Math.min(127, Math.round(idx)))] ?? 0.5

  let pgmWidth = Math.max(64, Math.round(width))
  let pgmHeight = Math.max(64, Math.round(height))
  let pvwScale = Math.max(0.25, Math.min(1.0, Number(previewScaleB) || 0.5))

  // Two physically independent Deck Engines — we swap pointers on transition completion!
  let deckA = createDeckEngine({
    id: "A",
    renderer,
    halfFloat,
    audioHub,
    bpmClock,
    cameraAdapter,
    visionML,
    loadScriptOnce,
    resolvePresetUrl,
    resolveAssetUrl,
    getCC,
    initialWidth: pgmWidth,
    initialHeight: pgmHeight,
  })

  let deckB = createDeckEngine({
    id: "B",
    renderer,
    halfFloat,
    audioHub,
    bpmClock,
    cameraAdapter,
    visionML,
    loadScriptOnce,
    resolvePresetUrl,
    resolveAssetUrl,
    getCC,
    // Keep Deck B at the EXACT same resolution as Deck A so transitions NEVER
    // dispose/reallocate FBOs or clear Hydra/p5 canvases mid-fade!
    initialWidth: pgmWidth,
    initialHeight: pgmHeight,
  })

  const mixer = createDeckMixer()
  const masterFx = createPostFxRunner({ halfFloat, keyPrefix: "mfx" })
  const masterLayers = createLayerCompositor({
    renderer,
    signalBus: masterSignalBus,
    cameraAdapter,
    visionML,
    resolveAssetUrl,
  })
  const masterLayerTree = createLayerTreeEngine({
    renderer,
    halfFloat,
    audioHub,
    bpmClock,
    cameraAdapter,
    visionML,
    mediaCompositor: masterLayers,
    loadScriptOnce,
    resolvePresetUrl,
    getCC,
    keyPrefix: "mlt",
  })

  // Auto-migrate any legacy localStorage globalLayers directly into masterLayerTree
  // so old hidden global layers can NEVER ghost-render outside the LayerTree UI!
  if (masterLayers.globalEnabled && Array.isArray(masterLayers.globalLayers) && masterLayers.globalLayers.length > 0) {
    masterLayerTree.setTree(masterLayers.globalLayers)
    masterLayers.setGlobalLayers([], false)
  }

  let mixedRT = createPipelineRenderTarget(pgmWidth, pgmHeight, { halfFloat })
  let masterTreeRT = createPipelineRenderTarget(pgmWidth, pgmHeight, { halfFloat })
  let masterFxRT = createPipelineRenderTarget(pgmWidth, pgmHeight, { halfFloat })
  let frozenRT = createPipelineRenderTarget(pgmWidth, pgmHeight, { halfFloat })

  const finalMat = new THREE.ShaderMaterial({
    vertexShader: quadVS,
    fragmentShader: FINAL_STAGE_FRAG,
    uniforms: {
      uSrc: { value: null },
      uDimmer: { value: 1.0 },
      uFlash: { value: 0.0 },
      uInvert: { value: 0.0 },
      uBlackout: { value: 0.0 },
    },
    depthTest: false,
    depthWrite: false,
  })
  const finalScene = new THREE.Scene()
  finalScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), finalMat))

  // Preview readback quad for lightweight Deck B PVW mirror
  const pvwBlitMat = new THREE.ShaderMaterial({
    vertexShader: quadVS,
    fragmentShader: PREVIEW_BLIT_FRAG,
    uniforms: { uSrc: { value: null } },
    depthTest: false,
    depthWrite: false,
  })
  const pvwBlitScene = new THREE.Scene()
  pvwBlitScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), pvwBlitMat))

  // Full-resolution capture quad (PGM / Alpha / Deck A / Deck B)
  const captureBlitMat = new THREE.ShaderMaterial({
    vertexShader: quadVS,
    fragmentShader: CAPTURE_BLIT_FRAG,
    uniforms: {
      uSrc: { value: null },
      uApplyFinal: { value: 1.0 },
      uDimmer: { value: 1.0 },
      uFlash: { value: 0.0 },
      uInvert: { value: 0.0 },
      uBlackout: { value: 0.0 },
      uUvScale: { value: new THREE.Vector2(1, 1) },
      uUvOffset: { value: new THREE.Vector2(0, 0) },
    },
    depthTest: false,
    depthWrite: false,
  })
  const captureBlitScene = new THREE.Scene()
  captureBlitScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), captureBlitMat))

  let editTarget = "A" // "A" (PGM) or "B" (PVW)
  let masterFxEnabled = false
  let dimmer = 1.0
  let blackout = false
  let flash = 0.0
  let invert = false
  let strobe = false
  let freeze = false
  let freezeCaptured = false
  let timeSec = 0
  let swapCount = 0

  // ─── Unified Vision ML Sensor Pipeline (Simultaneous Visual ML + Control ML) ─
  // Shares `cameraAdapter.videoEl` by default (zero UVC lock on Windows!) OR
  // optionally opens a lightweight 384×216 secondary camera exclusively for ML control!
  const ALL_ML_SIGNAL_IDS = [
    "ml_motion", "ml_body", "ml_spread",
    "ml_pinch_l", "ml_pinch_r", "ml_hand_dist",
    "ml_mouth", "ml_blink",
  ]
  let sensorDeviceId = "" // "" = reuse stage camera (cameraAdapter)
  let sensorMonitorMode = "off" // "off" | "all"
  let sensorVideoEl = null
  let sensorStream = null
  let sensorReady = false
  let sensorStarting = false
  let sensorStatus = "off"

  // Live ML Diagnostic HUD state (only active while ParamModPopover is open!)
  // mode: "off" | "box" | "proj-mini" | "proj-full"
  let visionHud = {
    mode: "off",
    signalId: "ml_motion",
    camOpacity: 0.55,
    targetLabel: "",
  }
  let hudTex = null
  let hudMat = null
  let hudMesh = null
  let hudScene = null

  function ensureHudOverlayPipeline(canvasEl) {
    if (hudScene && hudTex && hudTex.image === canvasEl) return
    if (hudTex) { try { hudTex.dispose() } catch {} }
    hudTex = new THREE.CanvasTexture(canvasEl)
    hudTex.minFilter = THREE.LinearFilter
    hudTex.magFilter = THREE.LinearFilter
    if (!hudMat) {
      hudMat = new THREE.MeshBasicMaterial({
        map: hudTex,
        transparent: true,
        depthTest: false,
        depthWrite: false,
      })
      hudMesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), hudMat)
      hudScene = new THREE.Scene()
      hudScene.add(hudMesh)
    } else {
      hudMat.map = hudTex
      hudMat.needsUpdate = true
    }
  }

  function setVisionHud(patch = {}) {
    if (!patch || typeof patch !== "object") return getVisionHudState()
    if (patch.mode !== undefined) {
      const m = String(patch.mode)
      visionHud.mode = ["off", "box", "proj-mini", "proj-full"].includes(m) ? m : "off"
    }
    if (typeof patch.signalId === "string" && patch.signalId.startsWith("ml_")) {
      visionHud.signalId = patch.signalId
    }
    if (patch.camOpacity !== undefined && Number.isFinite(Number(patch.camOpacity))) {
      visionHud.camOpacity = Math.max(0, Math.min(1, Number(patch.camOpacity)))
    }
    if (typeof patch.targetLabel === "string") {
      visionHud.targetLabel = patch.targetLabel
    }
    return getVisionHudState()
  }

  function getVisionHudState() {
    return { ...visionHud }
  }

  function renderVisionHudForBox() {
    if (visionHud.mode === "off") return null
    return visionML.renderSensorHud(getSensorVideoElement(), {
      signalId: visionHud.signalId,
      camOpacity: visionHud.camOpacity,
      flipX: true,
      boostLight: visionML.getTelemetry().boostLight,
      opaqueBg: true,
      miniMode: false,
      targetLabel: visionHud.targetLabel,
    })
  }

  function stopDedicatedSensorCam() {
    if (sensorStream) {
      try { sensorStream.getTracks().forEach(t => t.stop()) } catch {}
      sensorStream = null
    }
    if (sensorVideoEl) {
      try { sensorVideoEl.pause(); sensorVideoEl.srcObject = null } catch {}
      sensorVideoEl = null
    }
    sensorReady = false
    sensorStarting = false
    if (sensorDeviceId) sensorStatus = "off"
  }

  function hasVisibleCameraLayerInTree(nodes) {
    for (const n of nodes || []) {
      if (n.visible === false) continue
      if (n.kind === "camera") return true
      if (n.kind === "group" && hasVisibleCameraLayerInTree(n.children)) return true
    }
    return false
  }

  function isStageCameraUsedByVisualLayer() {
    return (
      hasVisibleCameraLayerInTree(deckA.layerTree.tree) ||
      hasVisibleCameraLayerInTree(deckB.layerTree.tree) ||
      hasVisibleCameraLayerInTree(masterLayerTree.tree)
    )
  }

  async function startVisionSensor(deviceId = undefined) {
    if (deviceId !== undefined) {
      sensorDeviceId = String(deviceId || "")
    }
    const wantShared = !sensorDeviceId || (cameraAdapter.ready && cameraAdapter.activeDeviceId === sensorDeviceId)
    if (wantShared) {
      stopDedicatedSensorCam()
      if (!cameraAdapter.ready && !cameraAdapter.starting) {
        sensorStatus = "abrindo câmera…"
        const ok = await cameraAdapter.start(sensorDeviceId || undefined)
        sensorStatus = ok ? "compartilhada (ao vivo)" : (cameraAdapter.status || "erro câmera")
        return ok
      }
      sensorStatus = cameraAdapter.ready ? "compartilhada (ao vivo)" : "abrindo câmera…"
      return Boolean(cameraAdapter.ready)
    }

    // Separate 2nd physical camera dedicated to ML parameter control (384×216 ultra-light!)
    stopDedicatedSensorCam()
    if (typeof navigator === "undefined" || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      sensorStatus = "sem mediaDevices"
      return false
    }
    sensorStarting = true
    sensorStatus = "abrindo sensor…"
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          deviceId: { exact: sensorDeviceId },
          width: { ideal: 384, max: 640 },
          height: { ideal: 216, max: 360 },
          frameRate: { ideal: 30 },
        },
        audio: false,
      })
      const v = document.createElement("video")
      v.muted = true
      v.playsInline = true
      v.autoplay = true
      v.srcObject = stream
      await v.play()
      v._apfFrameSeq = 0
      if (typeof v.requestVideoFrameCallback === "function") {
        const tickVfc = () => {
          if (sensorVideoEl !== v) return
          v._apfFrameSeq = (v._apfFrameSeq || 0) + 1
          v.requestVideoFrameCallback(tickVfc)
        }
        v.requestVideoFrameCallback(tickVfc)
      }
      sensorStream = stream
      sensorVideoEl = v
      sensorReady = true
      sensorStarting = false
      sensorStatus = "2ª câmera (ao vivo)"
      try { await cameraAdapter.refreshDevices() } catch {}
      return true
    } catch (err) {
      console.warn("[dual-stage/vision-sensor] Falha ao abrir 2ª câmera:", err)
      sensorStarting = false
      sensorReady = false
      sensorStatus = "erro 2ª câmera"
      return false
    }
  }

  function stopVisionSensor() {
    sensorMonitorMode = "off"
    stopDedicatedSensorCam()
    if (!sensorDeviceId && cameraAdapter.ready && !isStageCameraUsedByVisualLayer()) {
      cameraAdapter.stop()
    }
    sensorStatus = "off"
  }

  function setVisionSensorMonitor(mode) {
    sensorMonitorMode = mode === true || mode === "all" ? "all" : "off"
    return sensorMonitorMode
  }

  function getSensorVideoElement() {
    if (sensorVideoEl && sensorReady && sensorVideoEl.readyState >= 2 && sensorVideoEl.videoWidth > 0) {
      return sensorVideoEl
    }
    if (cameraAdapter && cameraAdapter.videoEl && cameraAdapter.videoEl.readyState >= 2 && cameraAdapter.videoEl.videoWidth > 0) {
      return cameraAdapter.videoEl
    }
    return null
  }

  function collectActiveMlSignals() {
    const set = new Set()
    if (visionHud.mode !== "off" && visionHud.signalId && visionHud.signalId.startsWith("ml_")) {
      set.add(visionHud.signalId)
    }
    if (sensorMonitorMode === "all") {
      for (const id of ALL_ML_SIGNAL_IDS) set.add(id)
      return Array.from(set)
    }
    const buses = [
      masterSignalBus,
      deckA.signalBus,
      deckB.signalBus,
      ...deckA.layerTree.getAllSignalBuses(),
      ...deckB.layerTree.getAllSignalBuses(),
      ...masterLayerTree.getAllSignalBuses(),
    ]
    for (const bus of buses) {
      if (!bus) continue
      if (typeof bus.getAllParamMods === "function") {
        const mods = bus.getAllParamMods()
        for (const key in mods) {
          const src = mods[key]?.source
          if (typeof src === "string" && src.startsWith("ml_")) set.add(src)
        }
      }
      if (Array.isArray(bus.routes)) {
        for (const r of bus.routes) {
          if (r && typeof r.source === "string" && r.source.startsWith("ml_")) set.add(r.source)
        }
      }
    }
    return Array.from(set)
  }

  function getVisionSensorState() {
    const vid = getSensorVideoElement()
    const usingDedicated = Boolean(sensorVideoEl && sensorReady && vid === sensorVideoEl)
    const sharingStageCam = Boolean(vid && !usingDedicated)
    const activeId = usingDedicated ? sensorDeviceId : (cameraAdapter.activeDeviceId || "")
    const devMatch = (cameraAdapter.devices || []).find(d => d.deviceId === activeId)
    return {
      active: Boolean(vid),
      starting: Boolean(sensorStarting || cameraAdapter.starting),
      status: usingDedicated ? sensorStatus : (cameraAdapter.ready ? "compartilhada (ao vivo)" : sensorStatus),
      deviceId: sensorDeviceId,
      activeDeviceId: activeId,
      deviceLabel: devMatch?.label || (vid ? "Câmera Padrão" : "Desligada"),
      sharingStageCam,
      usingDedicated,
      monitorMode: sensorMonitorMode,
    }
  }

  function getDeck(which = editTarget) {
    return which === "B" ? deckB : deckA
  }

  function setEditTarget(which) {
    editTarget = which === "B" ? "B" : "A"
    return editTarget
  }

  function syncDeckResolutions() {
    // Both decks stay locked to pgmWidth × pgmHeight (zero mid-fade reallocation!)
    deckA.resize(pgmWidth, pgmHeight)
    deckB.resize(pgmWidth, pgmHeight)
  }

  function resize(newW, newH) {
    const W = Math.max(64, Math.round(Number(newW) || 1280))
    const H = Math.max(64, Math.round(Number(newH) || 720))
    if (W === pgmWidth && H === pgmHeight) return
    pgmWidth = W
    pgmHeight = H
    renderer.setSize(W, H, false)
    mixedRT.dispose()
    masterTreeRT.dispose()
    masterFxRT.dispose()
    frozenRT.dispose()
    mixedRT = createPipelineRenderTarget(W, H, { halfFloat })
    masterTreeRT = createPipelineRenderTarget(W, H, { halfFloat })
    masterFxRT = createPipelineRenderTarget(W, H, { halfFloat })
    frozenRT = createPipelineRenderTarget(W, H, { halfFloat })
    masterLayers.resize(W, H)
    syncDeckResolutions()
  }

  /**
   * Troca instantânea Zero-Drop: Deck B (já quente na resolução exata!) vira o
   * novo Deck A (PGM), e o antigo Deck A passa para o Deck B (PVW), atualizando
   * os IDs de slot ("A"/"B") e zerando o T-Bar no mesmo frame.
   */
  function swapDecks() {
    mixer.cancelAutoFade()
    const prevA = deckA
    deckA = deckB
    deckB = prevA
    deckA.setSlotId("A")
    deckB.setSlotId("B")
    mixer.setMix(0.0)
    swapCount++
    return { swapCount, pgmName: deckA.entry?.name || "", pvwName: deckB.entry?.name || "" }
  }

  function autoFadeToB(durationMs = 650, onDone = null) {
    // Support BOTH directions seamlessly!
    // If T-Bar is already on Deck B (>= 0.5), fade smoothly BACK to Deck A (1 -> 0) without trapping A!
    if (mixer.mix >= 0.5) {
      mixer.startAutoFade(0.0, durationMs, () => {
        if (typeof onDone === "function") onDone({ swapped: false, toDeck: "A" })
      })
      return true
    }
    mixer.startAutoFade(1.0, durationMs, () => {
      const info = swapDecks()
      if (typeof onDone === "function") onDone({ ...info, swapped: true, toDeck: "B" })
    })
    return true
  }

  function cutToB() {
    return swapDecks()
  }

  function step(dtMs = 16.67) {
    const dt = Math.min(100, Math.max(1, Number(dtMs) || 16.67))
    timeSec += dt / 1000
    audioHub.tick && audioHub.tick(dt)
    bpmClock.tick && bpmClock.tick(dt)

    // 0. Demand-driven Vision ML Signal Extraction (runs BEFORE SignalBuses so every
    //    modulated parameter — including the same camera layer! — gets fresh ML signals!)
    const demandedMl = collectActiveMlSignals()
    if (demandedMl.length > 0) {
      const sVid = getSensorVideoElement()
      if (sVid) {
        const tagSeq = typeof sVid._apfFrameSeq === "number"
          ? sVid._apfFrameSeq
          : Math.round((sVid.currentTime || 0) * 1000)
        visionML.extractSignals(sVid, {
          signalIds: demandedMl,
          flipX: true,
          boostLight: visionML.getTelemetry().boostLight,
          frameTag: `c|${tagSeq}`,
        })
      } else {
        visionML.setDemandedSignals(demandedMl)
      }
    } else {
      visionML.setDemandedSignals([])
    }

    masterSignalBus.tick(dt)
    masterLayers.advanceClock(dt)
    mixer.tick(dt)

    if (freeze && freezeCaptured) {
      finalMat.uniforms.uSrc.value = frozenRT.texture
      finalMat.uniforms.uDimmer.value = dimmer
      finalMat.uniforms.uBlackout.value = blackout ? 1.0 : 0.0
      finalMat.uniforms.uInvert.value = invert ? 1.0 : 0.0
      finalMat.uniforms.uFlash.value = strobe ? (Math.sin(timeSec * 45) > 0 ? 1.0 : 0.0) : flash
      renderer.setRenderTarget(null)
      renderer.render(finalScene, fsCam)
      perfMonitor.recordFrame(performance.now())
      return
    }

    // 1. Render Deck A (PGM) & Deck B (PVW) in parallel isolation
    const texA = deckA.tickAndRender(dt, timeSec)
    const texB = deckB.tickAndRender(dt, timeSec)

    // 2. Mix A ↔ B in 16-bit GPU Mixer
    mixer.render(renderer, texA, texB, mixedRT, timeSec, pgmWidth, pgmHeight)
    let stageTex = mixedRT.texture

    // 3. ★ Master Bus: Unified Master Layer Tree (when active) OR legacy Global Layers + Master Post-FX
    const hasGlobalLayers = masterLayers.globalEnabled && masterLayers.globalLayers.some(l => l.visible && l.opacity > 0.001)
    if (masterLayerTree.tree.length > 0) {
      stageTex = masterLayerTree.render(pgmWidth, pgmHeight, dt, timeSec, masterTreeRT, stageTex)
    } else if (hasGlobalLayers) {
      stageTex = masterLayers.composeStage(stageTex, "pre", pgmWidth, pgmHeight, dt, true)
    }
    const masterHasColorFilter = masterFx.getColorFilter() !== "off"
    if ((masterFxEnabled && masterFx.stack.getActivePasses().length > 0) || masterHasColorFilter) {
      stageTex = masterFx.renderStack(stageTex, masterFxRT, renderer, pgmWidth, pgmHeight, dt, masterSignalBus)
    }
    if (masterLayerTree.tree.length === 0 && hasGlobalLayers) {
      stageTex = masterLayers.composeStage(stageTex, "post", pgmWidth, pgmHeight, dt, true)
    }

    if (freeze && !freezeCaptured) {
      pvwBlitMat.uniforms.uSrc.value = stageTex
      renderer.setRenderTarget(frozenRT)
      renderer.render(pvwBlitScene, fsCam)
      freezeCaptured = true
    }

    // 4. Final output pass (Dimmer / Blackout / Flash / Invert / Strobe + HDR soft tone-map)
    const liveFlash = strobe ? (Math.sin(timeSec * 45) > 0 ? 1.0 : 0.0) : flash
    finalMat.uniforms.uSrc.value = stageTex
    finalMat.uniforms.uDimmer.value = dimmer
    finalMat.uniforms.uBlackout.value = blackout ? 1.0 : 0.0
    finalMat.uniforms.uInvert.value = invert ? 1.0 : 0.0
    finalMat.uniforms.uFlash.value = liveFlash
    renderer.setRenderTarget(null)
    renderer.render(finalScene, fsCam)

    // 5. Optional Live ML Diagnostic HUD Overlay on Projection (ONLY while calibration box is open!)
    if (visionHud.mode === "proj-mini" || visionHud.mode === "proj-full") {
      const hCanvas = visionML.renderSensorHud(getSensorVideoElement(), {
        signalId: visionHud.signalId,
        camOpacity: visionHud.camOpacity,
        flipX: true,
        boostLight: visionML.getTelemetry().boostLight,
        opaqueBg: false,
        miniMode: visionHud.mode === "proj-mini",
        targetLabel: visionHud.targetLabel,
      })
      if (hCanvas) {
        ensureHudOverlayPipeline(hCanvas)
        hudTex.needsUpdate = true
        if (visionHud.mode === "proj-mini") {
          // Crisp Picture-in-Picture HUD in bottom-right corner (~32% width)
          hudMesh.scale.set(0.32, 0.32, 1)
          hudMesh.position.set(0.64, -0.63, 0)
        } else {
          // Full-screen HUD directly over projection!
          hudMesh.scale.set(1, 1, 1)
          hudMesh.position.set(0, 0, 0)
        }
        const prevAutoClear = renderer.autoClear
        renderer.autoClear = false
        renderer.render(hudScene, fsCam)
        renderer.autoClear = prevAutoClear
      }
    }

    // Decay momentary flash
    if (flash > 0.001) flash = Math.max(0, flash - dt / 180)
    perfMonitor.recordFrame(performance.now())
  }

  // Reusable readback target so live PVW mirror NEVER allocates/disposes FBOs per frame
  let readbackRT = null
  let readbackW = 0
  let readbackH = 0
  let readbackBuf = null

  function ensureReadbackRT(sampleW, sampleH) {
    if (readbackRT && readbackW === sampleW && readbackH === sampleH) return readbackRT
    if (readbackRT) readbackRT.dispose()
    readbackW = sampleW
    readbackH = sampleH
    readbackRT = new THREE.WebGLRenderTarget(sampleW, sampleH, {
      type: THREE.UnsignedByteType,
      format: THREE.RGBAFormat,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: false,
    })
    readbackBuf = new Uint8Array(sampleW * sampleH * 4)
    return readbackRT
  }

  /**
   * Captura um frame RGBA de um Deck específico (A ou B) ou da saída final —
   * útil para preview PVW/PGM no Cockpit e testes automatizados de isolamento A↔B!
   */
  function readDeckPixels(which = "A", sampleW = 32, sampleH = 18) {
    const dk = which === "B" ? deckB : deckA
    const rt = ensureReadbackRT(sampleW, sampleH)
    pvwBlitMat.uniforms.uSrc.value = dk.outputTexture
    renderer.setRenderTarget(rt)
    renderer.render(pvwBlitScene, fsCam)
    renderer.readRenderTargetPixels(rt, 0, 0, sampleW, sampleH, readbackBuf)
    renderer.setRenderTarget(null)
    return new Uint8Array(readbackBuf)
  }

  function readFinalPixels(sampleW = 32, sampleH = 18) {
    const rt = ensureReadbackRT(sampleW, sampleH)
    renderer.setRenderTarget(rt)
    renderer.render(finalScene, fsCam)
    renderer.readRenderTargetPixels(rt, 0, 0, sampleW, sampleH, readbackBuf)
    renderer.setRenderTarget(null)
    return new Uint8Array(readbackBuf)
  }

  // Dedicated reusable GPU RenderTarget for Render & Capture (never collides with 320x180 preview readback!)
  let captureRT = null
  let captureW = 0
  let captureH = 0
  let captureBuf = null

  function ensureCaptureRT(outW, outH) {
    if (captureRT && captureW === outW && captureH === outH) return captureRT
    if (captureRT) captureRT.dispose()
    captureW = outW
    captureH = outH
    captureRT = new THREE.WebGLRenderTarget(outW, outH, {
      type: THREE.UnsignedByteType,
      format: THREE.RGBAFormat,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: false,
    })
    captureBuf = new Uint8Array(outW * outH * 4)
    return captureRT
  }

  /**
   * Lê um frame RGBA top-down direto das texturas GPU retidas (PGM / Alpha / Deck A / Deck B),
   * com cover-crop e flip-Y em GPU — 100% imune a preserveDrawingBuffer:false no modo Ao Vivo
   * e captura Deck A / Deck B em resolução cheia (até 4K) sem usar os previews 320×180!
   */
  function readCaptureFrame(sourceId = "pgm", outW = pgmWidth, outH = pgmHeight) {
    const W = Math.max(16, Math.round(Number(outW) || pgmWidth))
    const H = Math.max(16, Math.round(Number(outH) || pgmHeight))
    if (!finalMat.uniforms.uSrc.value) {
      step(16.67)
    }

    const isDeckA = sourceId === "deckA"
    const isDeckB = sourceId === "deckB"
    const srcTex = isDeckA
      ? deckA.outputTexture
      : isDeckB
        ? deckB.outputTexture
        : (freeze && freezeCaptured ? frozenRT.texture : finalMat.uniforms.uSrc.value)

    if (!srcTex) return new Uint8Array(W * H * 4)

    const srcAspect = pgmWidth / Math.max(1, pgmHeight)
    const dstAspect = W / Math.max(1, H)
    let sx = 1.0
    let sy = 1.0
    let ox = 0.0
    let oy = 0.0
    if (srcAspect > dstAspect + 1e-4) {
      sx = dstAspect / srcAspect
      ox = (1.0 - sx) * 0.5
    } else if (srcAspect < dstAspect - 1e-4) {
      sy = srcAspect / dstAspect
      oy = (1.0 - sy) * 0.5
    }

    captureBlitMat.uniforms.uSrc.value = srcTex
    captureBlitMat.uniforms.uApplyFinal.value = (isDeckA || isDeckB) ? 0.0 : 1.0
    captureBlitMat.uniforms.uDimmer.value = finalMat.uniforms.uDimmer.value
    captureBlitMat.uniforms.uFlash.value = finalMat.uniforms.uFlash.value
    captureBlitMat.uniforms.uInvert.value = finalMat.uniforms.uInvert.value
    captureBlitMat.uniforms.uBlackout.value = finalMat.uniforms.uBlackout.value
    captureBlitMat.uniforms.uUvScale.value.set(sx, sy)
    captureBlitMat.uniforms.uUvOffset.value.set(ox, oy)

    const rt = ensureCaptureRT(W, H)
    renderer.setRenderTarget(rt)
    renderer.render(captureBlitScene, fsCam)
    renderer.readRenderTargetPixels(rt, 0, 0, W, H, captureBuf)
    renderer.setRenderTarget(null)
    return new Uint8Array(captureBuf)
  }

  function estimateVramMb() {
    const allRTs = [
      mixedRT, masterTreeRT, masterFxRT, frozenRT,
      ...deckA.getRenderTargets(),
      ...deckB.getRenderTargets(),
      ...masterFx.getRenderTargets(),
      ...masterLayerTree.getRenderTargets(),
    ]
    return estimateRenderTargetsVramMb(allRTs)
  }

  function getSnapshot() {
    const perf = perfMonitor.getSnapshot()
    return {
      precision: halfFloat ? "16-bit RGBA16F" : "8-bit RGBA8",
      halfFloat,
      width: pgmWidth,
      height: pgmHeight,
      vramMb: estimateVramMb(),
      fps: Math.round(perf.effectiveFps || 0),
      fps1Low: Math.round(perf.low1Fps || 0),
      frameMs: Number(perf.frameMsAvg || 0),
      editTarget,
      swapCount,
      mixer: {
        mix: mixer.mix,
        transitionId: mixer.transitionId,
        softness: mixer.softness,
        fading: mixer.fading,
        transitions: MIXER_TRANSITIONS,
      },
      deckA: deckA.getSnapshot(),
      deckB: deckB.getSnapshot(),
      master: {
        fxEnabled: masterFxEnabled,
        fxStack: masterFx.stack.snapshot(),
        fxParams: masterFx.getParamsList(null, masterSignalBus),
        fxColors: masterFx.getColors(),
        colorFilter: masterFx.getColorFilter(),
        layers: masterLayers.getSnapshotState(),
        layerTree: masterLayerTree.getSnapshot(),
        dimmer,
        blackout,
        invert,
        strobe,
        freeze,
      },
      bpm: bpmClock.bpm,
    }
  }

  function dispose() {
    deckA.dispose()
    deckB.dispose()
    mixer.dispose()
    masterFx.dispose()
    masterLayerTree.dispose()
    masterLayers.dispose()
    stopDedicatedSensorCam()
    visionML.dispose()
    mixedRT.dispose()
    masterTreeRT.dispose()
    masterFxRT.dispose()
    frozenRT.dispose()
    if (readbackRT) readbackRT.dispose()
    if (captureRT) captureRT.dispose()
    if (hudTex) hudTex.dispose()
    if (hudMat) hudMat.dispose()
    finalMat.dispose()
    pvwBlitMat.dispose()
    captureBlitMat.dispose()
    renderer.dispose()
  }

  return {
    renderer,
    get domElement() { return renderer.domElement },
    get width() { return pgmWidth },
    get height() { return pgmHeight },
    get halfFloat() { return halfFloat },
    get deckA() { return deckA },
    get deckB() { return deckB },
    get editTarget() { return editTarget },
    get swapCount() { return swapCount },
    mixer,
    masterFx,
    masterLayers,
    masterLayerTree,
    masterSignalBus,
    audioHub,
    bpmClock,
    cameraAdapter,
    visionML,
    startVisionSensor,
    stopVisionSensor,
    setVisionSensorMonitor,
    getVisionSensorState,
    setVisionHud,
    getVisionHudState,
    renderVisionHudForBox,
    collectActiveMlSignals,
    perfMonitor,
    getDeck,
    setEditTarget,
    setMasterFxEnabled(v) { masterFxEnabled = Boolean(v) },
    setDimmer(v) { dimmer = Math.max(0, Math.min(1, Number(v) || 0)) },
    setBlackout(v) { blackout = Boolean(v) },
    setInvert(v) { invert = Boolean(v) },
    setStrobe(v) { strobe = Boolean(v) },
    setFreeze(v) { freeze = Boolean(v); if (!freeze) freezeCaptured = false },
    triggerFlash(amt = 1.0) { flash = Math.max(0, Math.min(1, Number(amt) || 1)) },
    setCC(idx, normVal) {
      const i = Math.max(0, Math.min(127, Math.round(idx)))
      ccValues[i] = Math.max(0, Math.min(1, Number(normVal) || 0))
    },
    swapDecks,
    autoFadeToB,
    cutToB,
    resize,
    step,
    readDeckPixels,
    readFinalPixels,
    readCaptureFrame,
    estimateVramMb,
    getSnapshot,
    dispose,
  }
}
