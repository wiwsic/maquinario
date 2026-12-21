// ═══════════════════════════════════════════════════════════════════════════
// packages/engine/src/decks/physarum-runner.js
//
// Instância isolada da simulação GPU Physarum (+ PHYSARIUM-v2 agentes autônomos)
// por Deck — permite rodar um Physarum no Deck A e outro (ou qualquer outro motor)
// no Deck B simultaneamente, sem qualquer estado global compartilhado.
// ═══════════════════════════════════════════════════════════════════════════
import * as THREE from "three"
import { createPhysarumAutoAgents } from "../core/physarum-auto-agents.js"
import { createPipelineRenderTarget } from "./hdr-targets.js"

import quadVS from "../shaders/quadVS.glsl"
import agentUpdateFS from "../shaders/agentUpdate.glsl"
import depositVS from "../shaders/depositVS.glsl"
import depositFS from "../shaders/depositFS.glsl"
import diffuseDecayFS from "../shaders/diffuseDecay.glsl"
import displayFS from "../shaders/display.glsl"

const CHANNEL_MASKS = [
  new THREE.Vector4(1, 0, 0, 0),
  new THREE.Vector4(0, 1, 0, 0),
  new THREE.Vector4(0, 0, 1, 0),
  new THREE.Vector4(0, 0, 0, 1),
]

function makeDummyTex() {
  const tex = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1)
  tex.needsUpdate = true
  return tex
}

export function createPhysarumRunner({ signalBus = null, halfFloat = true, trailW = 768, trailH = 768, agentSide = 256 } = {}) {
  const fsCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1)
  const dummyTex = makeDummyTex()
  const autoAgents = createPhysarumAutoAgents(signalBus)

  let W = trailW
  let H = trailH
  let familyCount = 1
  let frameCount = 0
  let initialized = false

  let trailRead = null
  let trailWrite = null
  let diffuseMat = null
  let diffuseScene = null
  let displayMat = null
  let displayScene = null
  const families = []

  function buildFamily(idx) {
    const posA = new THREE.WebGLRenderTarget(agentSide, agentSide, {
      type: THREE.FloatType,
      format: THREE.RGBAFormat,
      minFilter: THREE.NearestFilter,
      magFilter: THREE.NearestFilter,
      depthBuffer: false,
      stencilBuffer: false,
    })
    const posB = posA.clone()

    const agentMat = new THREE.ShaderMaterial({
      vertexShader: quadVS,
      fragmentShader: agentUpdateFS,
      uniforms: {
        uAgentTex: { value: posA.texture },
        uTrailTex: { value: null },
        uTrailSize: { value: new THREE.Vector2(W, H) },
        uSenseWeights: { value: new THREE.Vector4(idx === 0 ? 1 : 0, idx === 1 ? 1 : 0, idx === 2 ? 1 : 0, idx === 3 ? 1 : 0) },
        uVideoTex: { value: dummyTex },
        uVideoSenseStrength: { value: 0 },
        uVideoSenseChannel: { value: 0 },
        uFrame: { value: 0 },
        uSD0: { value: 12.0 }, uSDE: { value: 0.0 }, uSDA: { value: 0.0 },
        uSA0: { value: 0.55 }, uSAE: { value: 0.0 }, uSAA: { value: 0.0 },
        uRA0: { value: 0.72 }, uRAE: { value: 0.0 }, uRAA: { value: 0.0 },
        uMD0: { value: 1.85 }, uMDE: { value: 0.0 }, uMDA: { value: 0.0 },
        uSB1: { value: 0.25 }, uSB2: { value: 0.5 }, uSF: { value: 1.0 },
        uReinitSegment: { value: 0.0 },
        uWindAngle: { value: 0.0 }, uWindStrength: { value: 0.0 },
        uCenterPull: { value: 0.0 }, uWander: { value: 0.04 },
        uBoundaryRepel: { value: 0.25 }, uBoundaryMargin: { value: 24.0 },
        uTouchCount: { value: 0 },
        uTouchPos: { value: [new THREE.Vector2(), new THREE.Vector2(), new THREE.Vector2(), new THREE.Vector2()] },
        uTouchForce: { value: [new THREE.Vector4(), new THREE.Vector4(), new THREE.Vector4(), new THREE.Vector4()] },
      },
      depthTest: false,
      depthWrite: false,
    })
    const agentScene = new THREE.Scene()
    agentScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), agentMat))

    // Point-cloud geometry referencing every texel of the agent state texture via `aIndex`
    const count = agentSide * agentSide
    const positions = new Float32Array(count * 3)
    const indices = new Float32Array(count)
    for (let i = 0; i < count; i++) {
      indices[i] = i
    }
    const geo = new THREE.BufferGeometry()
    geo.setAttribute("position", new THREE.BufferAttribute(positions, 3))
    geo.setAttribute("aIndex", new THREE.BufferAttribute(indices, 1))

    const depositMat = new THREE.ShaderMaterial({
      vertexShader: depositVS,
      fragmentShader: depositFS,
      uniforms: {
        uAgentTex: { value: posA.texture },
        uAgentTexSize: { value: new THREE.Vector2(agentSide, agentSide) },
        uTrailSize: { value: new THREE.Vector2(W, H) },
        uDeposit: { value: 0.14 },
        uChannelMask: { value: CHANNEL_MASKS[idx] },
        uVideoTex: { value: dummyTex },
        uVideoDepositInfluence: { value: 0.0 },
      },
      transparent: true,
      blending: THREE.CustomBlending,
      blendEquation: THREE.AddEquation,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneFactor,
      depthTest: false,
      depthWrite: false,
    })
    const depositScene = new THREE.Scene()
    depositScene.add(new THREE.Points(geo, depositMat))

    return {
      idx,
      read: posA,
      write: posB,
      agentMat,
      agentScene,
      depositMat,
      depositScene,
      color: idx === 0 ? "#f2ece2" : idx === 1 ? "#d9624c" : idx === 2 ? "#789cf5" : "#dfb06a",
      exposure: 1.25,
      initMode: "ring",
    }
  }

  function initGpu() {
    if (initialized) return
    initialized = true
    trailRead = createPipelineRenderTarget(W, H, { halfFloat })
    trailWrite = createPipelineRenderTarget(W, H, { halfFloat })

    diffuseMat = new THREE.ShaderMaterial({
      vertexShader: quadVS,
      fragmentShader: diffuseDecayFS,
      uniforms: {
        uTrailTex: { value: null },
        uTexelSize: { value: new THREE.Vector2(1 / W, 1 / H) },
        uDecay: { value: 0.93 },
        uTouchBrush: { value: new THREE.Vector4(0, 0, 0.01, 0) },
        uTouchBrushMode: { value: new THREE.Vector4(0, 0, 1, 0) },
        uTouchBrushMask: { value: new THREE.Vector4(1, 1, 1, 1) },
      },
      depthTest: false,
      depthWrite: false,
    })
    diffuseScene = new THREE.Scene()
    diffuseScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), diffuseMat))

    displayMat = new THREE.ShaderMaterial({
      vertexShader: quadVS,
      fragmentShader: displayFS,
      uniforms: {
        uTrailTex: { value: null },
        uColorBg: { value: new THREE.Color("#060608") },
        uColorF0: { value: new THREE.Color("#f2ece2") },
        uColorF1: { value: new THREE.Color("#d9624c") },
        uColorF2: { value: new THREE.Color("#789cf5") },
        uColorF3: { value: new THREE.Color("#dfb06a") },
        uExposures: { value: new THREE.Vector4(1.3, 0, 0, 0) },
        uGamma: { value: 0.85 },
        uBlendMode: { value: 0.0 },
        uVideoTex: { value: dummyTex },
        uVideoOpacity: { value: 0.0 },
        uVideoBlendMode: { value: 0 },
        uVideoColorMix: { value: 0.0 },
        uVideoModSim: { value: 0.0 },
      },
      depthTest: false,
      depthWrite: false,
    })
    displayScene = new THREE.Scene()
    displayScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), displayMat))

    for (let i = 0; i < 4; i++) families.push(buildFamily(i))
  }

  function seedAgents(renderer, fam, mode = "ring") {
    const count = agentSide * agentSide
    const data = new Float32Array(count * 4)
    const cx = W * 0.5
    const cy = H * 0.5
    const rad = Math.min(W, H) * 0.34
    for (let i = 0; i < count; i++) {
      let x = Math.random() * W
      let y = Math.random() * H
      let ang = Math.random() * Math.PI * 2
      if (mode === "ring") {
        const a = Math.random() * Math.PI * 2
        const r = rad * (0.85 + Math.random() * 0.25)
        x = cx + Math.cos(a) * r
        y = cy + Math.sin(a) * r
        ang = a + Math.PI + (Math.random() - 0.5) * 0.4
      } else if (mode === "disc" || mode === "center") {
        const a = Math.random() * Math.PI * 2
        const r = Math.sqrt(Math.random()) * rad
        x = cx + Math.cos(a) * r
        y = cy + Math.sin(a) * r
        ang = a + (Math.random() - 0.5) * 0.6
      } else if (mode === "spiral") {
        const t = i / count
        const a = t * Math.PI * 16 + Math.random() * 0.2
        const r = t * rad * 1.15
        x = cx + Math.cos(a) * r
        y = cy + Math.sin(a) * r
        ang = a + Math.PI * 0.5
      }
      data[i * 4] = x
      data[i * 4 + 1] = y
      data[i * 4 + 2] = ang
      data[i * 4 + 3] = Math.random()
    }
    const seedTex = new THREE.DataTexture(data, agentSide, agentSide, THREE.RGBAFormat, THREE.FloatType)
    seedTex.needsUpdate = true
    const copyMat = new THREE.ShaderMaterial({
      vertexShader: quadVS,
      fragmentShader: `precision highp float; uniform sampler2D uS; varying vec2 vUv; void main(){ gl_FragColor = texture2D(uS, vUv); }`,
      uniforms: { uS: { value: seedTex } },
      depthTest: false,
      depthWrite: false,
    })
    const sc = new THREE.Scene()
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), copyMat)
    sc.add(mesh)
    renderer.setRenderTarget(fam.read)
    renderer.render(sc, fsCam)
    renderer.setRenderTarget(fam.write)
    renderer.render(sc, fsCam)
    renderer.setRenderTarget(null)
    mesh.geometry.dispose()
    copyMat.dispose()
    seedTex.dispose()
  }

  function clearTrail(renderer) {
    if (!trailRead || !trailWrite) return
    const prevColor = new THREE.Color()
    renderer.getClearColor(prevColor)
    const prevAlpha = renderer.getClearAlpha()
    renderer.setClearColor(0x000000, 0)
    renderer.setRenderTarget(trailRead)
    renderer.clear()
    renderer.setRenderTarget(trailWrite)
    renderer.clear()
    renderer.setRenderTarget(null)
    renderer.setClearColor(prevColor, prevAlpha)
  }

  function syncDisplayColors() {
    if (!displayMat) return
    displayMat.uniforms.uColorF0.value.set(families[0].color)
    displayMat.uniforms.uColorF1.value.set(families[1].color)
    displayMat.uniforms.uColorF2.value.set(families[2].color)
    displayMat.uniforms.uColorF3.value.set(families[3].color)
    displayMat.uniforms.uExposures.value.set(
      familyCount > 0 ? families[0].exposure : 0,
      familyCount > 1 ? families[1].exposure : 0,
      familyCount > 2 ? families[2].exposure : 0,
      familyCount > 3 ? families[3].exposure : 0
    )
  }

  const autoApi = {
    setTouchForces(list) {
      const count = Math.min(4, list ? list.length : 0)
      for (let f = 0; f < familyCount && f < families.length; f++) {
        const u = families[f].agentMat.uniforms
        u.uTouchCount.value = count
        for (let i = 0; i < count; i++) {
          const it = list[i]
          u.uTouchPos.value[i].set(it.px, it.py)
          u.uTouchForce.value[i].set(it.radial, it.swirl, it.radius, it.speedBoost)
        }
      }
    },
    setTouchBrush({ u, v, radiusUv, intensity, ringWidthUv, eraseStrength, aspect, mask }) {
      if (!diffuseMat) return
      diffuseMat.uniforms.uTouchBrush.value.set(u, v, radiusUv, intensity)
      diffuseMat.uniforms.uTouchBrushMode.value.set(ringWidthUv || 0, eraseStrength || 0, aspect || 1, 0)
      if (mask && mask.length === 4) {
        diffuseMat.uniforms.uTouchBrushMask.value.set(mask[0], mask[1], mask[2], mask[3])
      }
    },
    clearTouchBrush() {
      if (!diffuseMat) return
      diffuseMat.uniforms.uTouchBrush.value.set(0, 0, 0.01, 0)
      diffuseMat.uniforms.uTouchBrushMode.value.set(0, 0, 1, 0)
    },
    setDecay(val) {
      if (diffuseMat && typeof val === "number" && Number.isFinite(val)) {
        diffuseMat.uniforms.uDecay.value = val
      }
    },
  }

  function applyPreset(renderer, presetJson = null, autoAgentsId = null) {
    initGpu()
    const g = (presetJson && (presetJson.global || presetJson)) || {}
    familyCount = Math.max(1, Math.min(4, Number(g.familyCount) || (Array.isArray(presetJson?.families) ? presetJson.families.length : 1) || 1))
    if (typeof g.decay === "number") diffuseMat.uniforms.uDecay.value = g.decay
    if (typeof g.gamma === "number") displayMat.uniforms.uGamma.value = g.gamma
    if (typeof g.bgColor === "string") displayMat.uniforms.uColorBg.value.set(g.bgColor)

    const famSrc = Array.isArray(presetJson?.families) ? presetJson.families : []
    for (let i = 0; i < familyCount; i++) {
      const f = families[i]
      const src = famSrc[i] || famSrc[0] || {}
      const p = src.params || src
      const u = f.agentMat.uniforms
      if (typeof p.SD0 === "number") u.uSD0.value = p.SD0
      if (typeof p.SA0 === "number") u.uSA0.value = p.SA0
      if (typeof p.RA0 === "number") u.uRA0.value = p.RA0
      if (typeof p.MD0 === "number") u.uMD0.value = p.MD0
      if (typeof p.deposit === "number") f.depositMat.uniforms.uDeposit.value = p.deposit
      if (typeof p.exposure === "number") f.exposure = p.exposure
      if (typeof p.color === "string") f.color = p.color
      f.initMode = p.initMode || "ring"
      u.uTouchCount.value = 0
    }

    autoAgents.deactivate(autoApi)
    let initModeOverride = null
    if (autoAgentsId) {
      const prof = autoAgents.activate(autoAgentsId)
      if (prof) {
        if (prof.bgColor) displayMat.uniforms.uColorBg.value.set(prof.bgColor)
        if (Array.isArray(prof.colors) && prof.colors.length) {
          for (let i = 0; i < familyCount; i++) {
            families[i].color = prof.colors[i % prof.colors.length]
          }
        }
        initModeOverride = prof.initMode || null
      }
    }

    syncDisplayColors()
    clearTrail(renderer)
    for (let i = 0; i < familyCount; i++) {
      seedAgents(renderer, families[i], initModeOverride || families[i].initMode)
    }
    frameCount = 0
  }

  function stepAndRender(renderer, targetRT, dtMs = 16.67) {
    if (!initialized) applyPreset(renderer, null, null)
    const dtSec = Math.min(0.05, Math.max(0.001, dtMs / 1000))
    if (autoAgents.active) {
      autoAgents.tick(dtSec, W, H, autoApi)
    }

    // 1. Update agents
    for (let i = 0; i < familyCount; i++) {
      const f = families[i]
      const u = f.agentMat.uniforms
      u.uAgentTex.value = f.read.texture
      u.uTrailTex.value = trailRead.texture
      u.uFrame.value = frameCount
      renderer.setRenderTarget(f.write)
      renderer.render(f.agentScene, fsCam)
    }

    // 2. Diffuse + decay trail
    diffuseMat.uniforms.uTrailTex.value = trailRead.texture
    renderer.setRenderTarget(trailWrite)
    renderer.render(diffuseScene, fsCam)

    // 3. Deposit into trailWrite
    for (let i = 0; i < familyCount; i++) {
      const f = families[i]
      f.depositMat.uniforms.uAgentTex.value = f.write.texture
      renderer.setRenderTarget(trailWrite)
      renderer.autoClear = false
      renderer.render(f.depositScene, fsCam)
      renderer.autoClear = true
    }

    // 4. Display into deck's targetRT
    displayMat.uniforms.uTrailTex.value = trailWrite.texture
    renderer.setRenderTarget(targetRT)
    renderer.render(displayScene, fsCam)

    // 5. Swap buffers
    for (let i = 0; i < familyCount; i++) {
      const tmp = families[i].read
      families[i].read = families[i].write
      families[i].write = tmp
    }
    const tt = trailRead; trailRead = trailWrite; trailWrite = tt
    frameCount++
  }

  function getRenderTargets() {
    const rts = []
    if (trailRead) rts.push(trailRead)
    if (trailWrite) rts.push(trailWrite)
    for (const f of families) rts.push(f.read, f.write)
    return rts
  }

  function dispose() {
    autoAgents.deactivate(autoApi)
    for (const rt of getRenderTargets()) rt.dispose()
    dummyTex.dispose()
  }

  return {
    get activeAutoAgents() { return autoAgents.active },
    get autoProfileId() { return autoAgents.profileId },
    applyPreset,
    stepAndRender,
    getRenderTargets,
    dispose,
  }
}
