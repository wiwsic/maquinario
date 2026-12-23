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
    visionML,
    mediaCompositor: masterLayers,
    loadScriptOnce,
    resolvePresetUrl,
    getCC,
    keyPrefix: "mlt",
  })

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
    visionML.dispose()
    mixedRT.dispose()
    masterTreeRT.dispose()
    masterFxRT.dispose()
    frozenRT.dispose()
    if (readbackRT) readbackRT.dispose()
    finalMat.dispose()
    pvwBlitMat.dispose()
    renderer.dispose()
  }

  return {
    renderer,
    get domElement() { return renderer.domElement },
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
    estimateVramMb,
    getSnapshot,
    dispose,
  }
}
