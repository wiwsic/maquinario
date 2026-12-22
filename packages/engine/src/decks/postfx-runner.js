// ═══════════════════════════════════════════════════════════════════════════
// packages/engine/src/decks/postfx-runner.js
//
// Executor modular e isolado da cadeia de 42 Shaders Post-FX em 16-bit HDR:
//   - 35 Shaders Curados GLSL (src/shaders/curated-postfx.js)
//   - 6 Shaders Clássicos (engrave, feedback, ascii, halftone, contours, relief)
//   - Ping-pong em RenderTargets 16-bit Half-Float (RGBA16F) com fallback 8-bit
//   - 100% instanciável: Deck A, Deck B e Master Bus têm instâncias isoladas,
//     com seus próprios uniforms, paletas e buffers de feedback.
// ═══════════════════════════════════════════════════════════════════════════
import * as THREE from "three"
import { createCuratedPostFX, CURATED_POSTFX_IDS } from "../shaders/curated-postfx.js"
import { createPointCloudTdPass } from "../shaders/pointcloud-td.js"
import { createPostFxStack } from "../core/postfx-stack.js"
import { createPipelineRenderTarget } from "./hdr-targets.js"

import quadVS from "../shaders/quadVS.glsl"
import copyFS from "../shaders/copyFS.glsl"
import colorFS from "../shaders/colorFS.glsl"
import engraveFS from "../shaders/engraveFS.glsl"
import feedbackFS from "../shaders/feedbackFS.glsl"
import asciiFS from "../shaders/asciiFS.glsl"
import halftoneFS from "../shaders/halftoneFS.glsl"
import contoursFS from "../shaders/contoursFS.glsl"
import reliefFS from "../shaders/reliefFS.glsl"

export const CLASSIC_POSTFX_IDS = ["engrave", "feedback", "ascii", "halftone", "contours", "relief"]
export const SPECIAL_POSTFX_IDS = ["pointcloud-td"]
export const ALL_POSTFX_OPTIONS = ["none", ...CLASSIC_POSTFX_IDS, ...CURATED_POSTFX_IDS, ...SPECIAL_POSTFX_IDS]

export const COLOR_FILTER_MAP = {
  off:      null,
  "p&b":    "#ffffff",
  vermelho: "#ff3344",
  laranja:  "#ff8828",
  amarelo:  "#ffd24c",
  verde:    "#44e08a",
  ciano:    "#38d9f5",
  azul:     "#5b8dff",
  roxo:     "#b070ff",
  rosa:     "#ff5aa5",
}
export const COLOR_FILTER_OPTIONS = Object.keys(COLOR_FILTER_MAP)

function colorToHex(c) {
  if (c && typeof c.getHexString === "function") return "#" + c.getHexString()
  const r = Math.max(0, Math.min(255, Math.round((c?.r ?? c?.x ?? 0) * 255)))
  const g = Math.max(0, Math.min(255, Math.round((c?.g ?? c?.y ?? 0) * 255)))
  const b = Math.max(0, Math.min(255, Math.round((c?.b ?? c?.z ?? 0) * 255)))
  return "#" + ((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1)
}

function makeFSScene(mat) {
  const s = new THREE.Scene()
  s.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat))
  return s
}

function buildAsciiAtlasTexture() {
  if (typeof document === "undefined") {
    const data = new Uint8Array(64 * 8 * 4)
    const tex = new THREE.DataTexture(data, 64, 8)
    tex.needsUpdate = true
    return { tex, densityCount: 10, totalCount: 14 }
  }
  const density = " .:-=+*#%@"
  const edges = "|/-\\"
  const chars = density + edges
  const cell = 32
  const canvas = document.createElement("canvas")
  canvas.width = chars.length * cell
  canvas.height = cell
  const ctx = canvas.getContext("2d")
  ctx.fillStyle = "#000000"
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.fillStyle = "#ffffff"
  ctx.font = `bold ${Math.round(cell * 0.82)}px 'JetBrains Mono', monospace`
  ctx.textAlign = "center"
  ctx.textBaseline = "middle"
  for (let i = 0; i < chars.length; i++) {
    ctx.fillText(chars[i], i * cell + cell * 0.5, cell * 0.52)
  }
  const tex = new THREE.CanvasTexture(canvas)
  tex.minFilter = THREE.LinearFilter
  tex.magFilter = THREE.LinearFilter
  tex.needsUpdate = true
  return { tex, densityCount: density.length, totalCount: chars.length }
}

export function createPostFxRunner({ halfFloat = true, keyPrefix = "fx" } = {}) {
  const fsCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1)
  const stack = createPostFxStack({ validOptions: ALL_POSTFX_OPTIONS, maxLayers: 6 })
  const curated = createCuratedPostFX(THREE, quadVS, makeFSScene, keyPrefix)
  const pointCloudTd = createPointCloudTdPass(keyPrefix)

  // Copy pass
  const copyMat = new THREE.ShaderMaterial({
    vertexShader: quadVS,
    fragmentShader: copyFS,
    uniforms: { uSrc: { value: null } },
    depthTest: false,
    depthWrite: false,
  })
  const copyScene = makeFSScene(copyMat)

  // Color filter pass (legacy Apofenia 1-click monochrome/duotone tints: off, p&b, vermelho, ...)
  let activeColorFilter = "off"
  const colorFilterMat = new THREE.ShaderMaterial({
    vertexShader: quadVS,
    fragmentShader: colorFS,
    uniforms: {
      uSrc: { value: null },
      uTint: { value: new THREE.Color("#ffffff") },
    },
    depthTest: false,
    depthWrite: false,
  })
  const colorFilterScene = makeFSScene(colorFilterMat)

  // Optional 3-color palette grade pass for Feedback when user applies a palette
  const feedbackPalette = {
    active: false,
    bg: new THREE.Color("#08080a"),
    fg: new THREE.Color("#f4f2ec"),
    accent: new THREE.Color("#d9624c"),
  }
  const paletteGradeMat = new THREE.ShaderMaterial({
    vertexShader: quadVS,
    fragmentShader: `
      precision highp float;
      varying vec2 vUv;
      uniform sampler2D uSrc;
      uniform vec3 uBg;
      uniform vec3 uFg;
      uniform vec3 uAccent;
      void main() {
        vec3 c = texture2D(uSrc, vUv).rgb;
        float l = dot(c, vec3(0.299, 0.587, 0.114));
        vec3 ramp = l < 0.65
          ? mix(uBg, uFg, smoothstep(0.04, 0.65, l))
          : mix(uFg, uAccent, smoothstep(0.65, 0.98, l));
        gl_FragColor = vec4(mix(ramp, c * uFg * 1.15, 0.22), 1.0);
      }
    `,
    uniforms: {
      uSrc: { value: null },
      uBg: { value: feedbackPalette.bg },
      uFg: { value: feedbackPalette.fg },
      uAccent: { value: feedbackPalette.accent },
    },
    depthTest: false,
    depthWrite: false,
  })
  const paletteGradeScene = makeFSScene(paletteGradeMat)

  // Classic 6 shaders
  const asciiAtlas = buildAsciiAtlasTexture()

  const engraveMat = new THREE.ShaderMaterial({
    vertexShader: quadVS,
    fragmentShader: engraveFS,
    uniforms: {
      uSrc: { value: null },
      uResolution: { value: new THREE.Vector2(1280, 720) },
      uLineFreq: { value: 95.0 },
      uLayers: { value: 3.0 },
      uAngleStep: { value: 0.72 },
      uBaseAngle: { value: 0.35 },
      uContrast: { value: 1.6 },
      uGamma: { value: 1.0 },
      uWeight: { value: 0.72 },
      uWobble: { value: 0.35 },
      uInkBleed: { value: 0.14 },
      uInkColor: { value: new THREE.Color("#f2ece2") },
      uPaperColor: { value: new THREE.Color("#0b0a09") },
      uContourMix: { value: 0.55 },
      uInvert: { value: 0.0 },
      uEdgeBoost: { value: 0.25 },
    },
    depthTest: false,
    depthWrite: false,
  })
  const engraveScene = makeFSScene(engraveMat)

  const feedbackMat = new THREE.ShaderMaterial({
    vertexShader: quadVS,
    fragmentShader: feedbackFS,
    uniforms: {
      uSrc: { value: null },
      uFeedbackTex: { value: null },
      uZoom: { value: 1.015 },
      uRotate: { value: 0.008 },
      uOffset: { value: new THREE.Vector2(0, 0) },
      uFeedbackAmount: { value: 0.88 },
      uColorDecay: { value: 0.96 },
      uHueShift: { value: 0.0 },
      uChromaSplit: { value: 0.0 },
      uWarp: { value: 0.0 },
      uMirror: { value: 0.0 },
      uBlendMode: { value: 0.0 },
    },
    depthTest: false,
    depthWrite: false,
  })
  const feedbackScene = makeFSScene(feedbackMat)

  const asciiMat = new THREE.ShaderMaterial({
    vertexShader: quadVS,
    fragmentShader: asciiFS,
    uniforms: {
      uSrc: { value: null },
      uAtlas: { value: asciiAtlas.tex },
      uResolution: { value: new THREE.Vector2(1280, 720) },
      uCellSize: { value: 10.0 },
      uDensityChars: { value: asciiAtlas.densityCount },
      uTotalChars: { value: asciiAtlas.totalCount },
      uColorMode: { value: 1.0 },
      uMonoColor: { value: new THREE.Color("#f2ece2") },
      uBgColor: { value: new THREE.Color("#000000") },
      uEdgeColor: { value: new THREE.Color("#ffffff") },
      uEdgeThreshold: { value: 0.22 },
      uStratify: { value: 1.0 },
      uBgPattern: { value: 0.0 },
      uEdgeBoost: { value: 0.45 },
      uContrast: { value: 1.0 },
      uInvert: { value: 0.0 },
      uScanline: { value: 0.0 },
    },
    depthTest: false,
    depthWrite: false,
  })
  const asciiScene = makeFSScene(asciiMat)

  const halftoneMat = new THREE.ShaderMaterial({
    vertexShader: quadVS,
    fragmentShader: halftoneFS,
    uniforms: {
      uSrc: { value: null },
      uResolution: { value: new THREE.Vector2(1280, 720) },
      uCellSize: { value: 9.0 },
      uAngle: { value: 0.45 },
      uDotScale: { value: 1.15 },
      uShape: { value: 0.0 },
      uColorMode: { value: 0.0 },
      uDotColor: { value: new THREE.Color("#f2ece2") },
      uBgColor: { value: new THREE.Color("#0b0a09") },
      uInvert: { value: 0.0 },
      uContrast: { value: 1.0 },
      uCmykShift: { value: 0.0 },
      uSoftness: { value: 0.0 },
      uRingHole: { value: 0.0 },
    },
    depthTest: false,
    depthWrite: false,
  })
  const halftoneScene = makeFSScene(halftoneMat)

  const contoursMat = new THREE.ShaderMaterial({
    vertexShader: quadVS,
    fragmentShader: contoursFS,
    uniforms: {
      uSrc: { value: null },
      uResolution: { value: new THREE.Vector2(1280, 720) },
      uContours: { value: 12.0 },
      uLineWidth: { value: 0.14 },
      uLineColor: { value: new THREE.Color("#f2ece2") },
      uFillMode: { value: 0.0 },
      uLowColor: { value: new THREE.Color("#141218") },
      uHighColor: { value: new THREE.Color("#d9624c") },
      uAltColor: { value: new THREE.Color("#789cf5") },
      uBgColor: { value: new THREE.Color("#0b0a09") },
      uIntensityScale: { value: 1.0 },
      uBgMix: { value: 0.35 },
      uPhase: { value: 0.0 },
      uGamma: { value: 1.0 },
      uSmooth: { value: 0.0 },
      uMajorBoost: { value: 0.0 },
    },
    depthTest: false,
    depthWrite: false,
  })
  const contoursScene = makeFSScene(contoursMat)

  const reliefMat = new THREE.ShaderMaterial({
    vertexShader: quadVS,
    fragmentShader: reliefFS,
    uniforms: {
      uSrc: { value: null },
      uResolution: { value: new THREE.Vector2(1280, 720) },
      uHeightScale: { value: 4.5 },
      uSampleStride: { value: 2.0 },
      uLightDir: { value: new THREE.Vector3(0.45, 0.55, 0.7).normalize() },
      uAmbient: { value: 0.22 },
      uRimStrength: { value: 0.45 },
      uRimPower: { value: 3.0 },
      uSpecStrength: { value: 0.55 },
      uSpecPower: { value: 32.0 },
      uColorMode: { value: 0.0 },
      uMatColor: { value: new THREE.Color("#e8e2d8") },
      uLowColor: { value: new THREE.Color("#141218") },
      uHighColor: { value: new THREE.Color("#f2ece2") },
      uBgColor: { value: new THREE.Color("#08080a") },
      uBgFade: { value: 0.25 },
    },
    depthTest: false,
    depthWrite: false,
  })
  const reliefScene = makeFSScene(reliefMat)

  // Parameter registry for instant UI/MIDI/Audio modulation
  const paramDefs = new Map()
  const paramDefaults = new Map()

  function registerParam(def) {
    paramDefs.set(def.key, def)
    paramDefaults.set(def.key, Number(def.object[def.property]))
  }

  for (const def of curated.getMidiDefs()) {
    registerParam(def)
  }
  for (const def of pointCloudTd.getParamDefs()) {
    registerParam(def)
  }

  // Register classic shader params
  const classicDefs = [
    { key: `${keyPrefix}:engrave:lineFreq`, displayLabel: "DENSIDADE LINHAS", object: engraveMat.uniforms.uLineFreq, property: "value", lo: 20, hi: 260, step: 1 },
    { key: `${keyPrefix}:engrave:layers`, displayLabel: "CAMADAS HACHURA", object: engraveMat.uniforms.uLayers, property: "value", lo: 1, hi: 5, step: 1 },
    { key: `${keyPrefix}:engrave:contrast`, displayLabel: "CONTRASTE", object: engraveMat.uniforms.uContrast, property: "value", lo: 0.5, hi: 4.0, step: 0.05 },
    { key: `${keyPrefix}:engrave:weight`, displayLabel: "ESPESSURA TRAÇO", object: engraveMat.uniforms.uWeight, property: "value", lo: 0.1, hi: 1.0, step: 0.02 },
    { key: `${keyPrefix}:engrave:contourMix`, displayLabel: "CURVATURA CAMPO", object: engraveMat.uniforms.uContourMix, property: "value", lo: 0, hi: 1, step: 0.02 },
    { key: `${keyPrefix}:engrave:invert`, displayLabel: "INVERTER", object: engraveMat.uniforms.uInvert, property: "value", lo: 0, hi: 1, step: 0.05 },

    { key: `${keyPrefix}:feedback:zoom`, displayLabel: "ZOOM TÚNEL", object: feedbackMat.uniforms.uZoom, property: "value", lo: 0.9, hi: 1.15, step: 0.002 },
    { key: `${keyPrefix}:feedback:rotate`, displayLabel: "ROTAÇÃO / FRAME", object: feedbackMat.uniforms.uRotate, property: "value", lo: -0.15, hi: 0.15, step: 0.002 },
    { key: `${keyPrefix}:feedback:amount`, displayLabel: "PERSISTÊNCIA ECO", object: feedbackMat.uniforms.uFeedbackAmount, property: "value", lo: 0, hi: 0.99, step: 0.01 },
    { key: `${keyPrefix}:feedback:decay`, displayLabel: "DECAIMENTO COR", object: feedbackMat.uniforms.uColorDecay, property: "value", lo: 0.7, hi: 1.0, step: 0.005 },
    { key: `${keyPrefix}:feedback:chroma`, displayLabel: "ABERRAÇÃO RGB", object: feedbackMat.uniforms.uChromaSplit, property: "value", lo: 0, hi: 1, step: 0.02 },
    { key: `${keyPrefix}:feedback:warp`, displayLabel: "TORÇÃO ESPIRAL", object: feedbackMat.uniforms.uWarp, property: "value", lo: -1, hi: 1, step: 0.02 },

    { key: `${keyPrefix}:ascii:cellSize`, displayLabel: "TAMANHO CÉLULA", object: asciiMat.uniforms.uCellSize, property: "value", lo: 4, hi: 32, step: 0.5 },
    { key: `${keyPrefix}:ascii:edgeThreshold`, displayLabel: "LIMIAR DE BORDA", object: asciiMat.uniforms.uEdgeThreshold, property: "value", lo: 0.02, hi: 0.8, step: 0.01 },
    { key: `${keyPrefix}:ascii:edgeBoost`, displayLabel: "REALCE DE BORDA", object: asciiMat.uniforms.uEdgeBoost, property: "value", lo: 0, hi: 1, step: 0.02 },
    { key: `${keyPrefix}:ascii:contrast`, displayLabel: "CONTRASTE GLIFOS", object: asciiMat.uniforms.uContrast, property: "value", lo: 0.4, hi: 2.5, step: 0.05 },
    { key: `${keyPrefix}:ascii:invert`, displayLabel: "INVERTER", object: asciiMat.uniforms.uInvert, property: "value", lo: 0, hi: 1, step: 0.05 },
    { key: `${keyPrefix}:ascii:scanline`, displayLabel: "SCANLINES CRT", object: asciiMat.uniforms.uScanline, property: "value", lo: 0, hi: 1, step: 0.02 },

    { key: `${keyPrefix}:halftone:cellSize`, displayLabel: "TAMANHO PONTO", object: halftoneMat.uniforms.uCellSize, property: "value", lo: 3, hi: 28, step: 0.5 },
    { key: `${keyPrefix}:halftone:angle`, displayLabel: "ÂNGULO RETÍCULA", object: halftoneMat.uniforms.uAngle, property: "value", lo: 0, hi: 3.14, step: 0.02 },
    { key: `${keyPrefix}:halftone:dotScale`, displayLabel: "ESCALA PONTO", object: halftoneMat.uniforms.uDotScale, property: "value", lo: 0.4, hi: 2.0, step: 0.02 },
    { key: `${keyPrefix}:halftone:contrast`, displayLabel: "CONTRASTE", object: halftoneMat.uniforms.uContrast, property: "value", lo: 0.4, hi: 2.5, step: 0.05 },
    { key: `${keyPrefix}:halftone:cmykShift`, displayLabel: "DESALINHA CMYK", object: halftoneMat.uniforms.uCmykShift, property: "value", lo: 0, hi: 1, step: 0.02 },
    { key: `${keyPrefix}:halftone:invert`, displayLabel: "INVERTER", object: halftoneMat.uniforms.uInvert, property: "value", lo: 0, hi: 1, step: 0.05 },

    { key: `${keyPrefix}:contours:contours`, displayLabel: "NÍVEIS COTA", object: contoursMat.uniforms.uContours, property: "value", lo: 2, hi: 32, step: 1 },
    { key: `${keyPrefix}:contours:lineWidth`, displayLabel: "ESPESSURA LINHA", object: contoursMat.uniforms.uLineWidth, property: "value", lo: 0.02, hi: 0.45, step: 0.01 },
    { key: `${keyPrefix}:contours:bgMix`, displayLabel: "MISTURA FUNDO", object: contoursMat.uniforms.uBgMix, property: "value", lo: 0, hi: 1, step: 0.02 },
    { key: `${keyPrefix}:contours:phase`, displayLabel: "FASE ELEVAÇÃO", object: contoursMat.uniforms.uPhase, property: "value", lo: 0, hi: 1, step: 0.01 },
    { key: `${keyPrefix}:contours:gamma`, displayLabel: "CURVA RELEVO", object: contoursMat.uniforms.uGamma, property: "value", lo: 0.4, hi: 2.5, step: 0.05 },
    { key: `${keyPrefix}:contours:majorBoost`, displayLabel: "LINHA MESTRA", object: contoursMat.uniforms.uMajorBoost, property: "value", lo: 0, hi: 1, step: 0.05 },

    { key: `${keyPrefix}:relief:heightScale`, displayLabel: "ALTURA RELEVO", object: reliefMat.uniforms.uHeightScale, property: "value", lo: 0.5, hi: 14, step: 0.2 },
    { key: `${keyPrefix}:relief:stride`, displayLabel: "SUAVIDADE", object: reliefMat.uniforms.uSampleStride, property: "value", lo: 1, hi: 6, step: 0.25 },
    { key: `${keyPrefix}:relief:ambient`, displayLabel: "LUZ AMBIENTE", object: reliefMat.uniforms.uAmbient, property: "value", lo: 0, hi: 1, step: 0.02 },
    { key: `${keyPrefix}:relief:rimStrength`, displayLabel: "LUZ DE RECORT", object: reliefMat.uniforms.uRimStrength, property: "value", lo: 0, hi: 1, step: 0.02 },
    { key: `${keyPrefix}:relief:specStrength`, displayLabel: "BRILHO ESPECULAR", object: reliefMat.uniforms.uSpecStrength, property: "value", lo: 0, hi: 1.5, step: 0.02 },
    { key: `${keyPrefix}:relief:bgFade`, displayLabel: "FADE FUNDO", object: reliefMat.uniforms.uBgFade, property: "value", lo: 0, hi: 1, step: 0.02 },
  ]
  for (const def of classicDefs) registerParam(def)

  // 16-bit ping-pong + feedback RenderTargets
  let rtW = 0
  let rtH = 0
  let pingRT = null
  let pongRT = null
  let fbRead = null
  let fbWrite = null

  function ensureSize(w, h) {
    const W = Math.max(1, Math.round(w))
    const H = Math.max(1, Math.round(h))
    if (rtW === W && rtH === H && pingRT && pongRT) return
    if (pingRT) pingRT.dispose()
    if (pongRT) pongRT.dispose()
    if (fbRead) fbRead.dispose()
    if (fbWrite) fbWrite.dispose()
    rtW = W
    rtH = H
    pingRT = createPipelineRenderTarget(W, H, { halfFloat })
    pongRT = createPipelineRenderTarget(W, H, { halfFloat })
    fbRead = createPipelineRenderTarget(W, H, { halfFloat })
    fbWrite = createPipelineRenderTarget(W, H, { halfFloat })
    curated.setResolution(W, H)
    pointCloudTd.setResolution(W, H)
    engraveMat.uniforms.uResolution.value.set(W, H)
    asciiMat.uniforms.uResolution.value.set(W, H)
    halftoneMat.uniforms.uResolution.value.set(W, H)
    contoursMat.uniforms.uResolution.value.set(W, H)
    reliefMat.uniforms.uResolution.value.set(W, H)
  }

  function renderSingleEffect(effId, srcTex, renderer, outRT) {
    if (effId === "pointcloud-td") {
      return pointCloudTd.render(srcTex, renderer, outRT, fsCam)
    }
    if (curated.has(effId)) {
      return curated.render(effId, srcTex, renderer, outRT, fsCam)
    }
    if (effId === "engrave") {
      engraveMat.uniforms.uSrc.value = srcTex
      renderer.setRenderTarget(outRT)
      renderer.render(engraveScene, fsCam)
      return true
    }
    if (effId === "feedback") {
      feedbackMat.uniforms.uSrc.value = srcTex
      feedbackMat.uniforms.uFeedbackTex.value = fbRead.texture
      renderer.setRenderTarget(fbWrite)
      renderer.render(feedbackScene, fsCam)
      const tmp = fbRead; fbRead = fbWrite; fbWrite = tmp
      if (feedbackPalette.active) {
        paletteGradeMat.uniforms.uSrc.value = fbRead.texture
        renderer.setRenderTarget(outRT)
        renderer.render(paletteGradeScene, fsCam)
      } else {
        copyMat.uniforms.uSrc.value = fbRead.texture
        renderer.setRenderTarget(outRT)
        renderer.render(copyScene, fsCam)
      }
      return true
    }
    if (effId === "ascii") {
      asciiMat.uniforms.uSrc.value = srcTex
      renderer.setRenderTarget(outRT)
      renderer.render(asciiScene, fsCam)
      return true
    }
    if (effId === "halftone") {
      halftoneMat.uniforms.uSrc.value = srcTex
      renderer.setRenderTarget(outRT)
      renderer.render(halftoneScene, fsCam)
      return true
    }
    if (effId === "contours") {
      contoursMat.uniforms.uSrc.value = srcTex
      renderer.setRenderTarget(outRT)
      renderer.render(contoursScene, fsCam)
      return true
    }
    if (effId === "relief") {
      reliefMat.uniforms.uSrc.value = srcTex
      renderer.setRenderTarget(outRT)
      renderer.render(reliefScene, fsCam)
      return true
    }
    return false
  }

  function renderStack(inputTex, outputRT, renderer, width, height, dtMs = 16.67, signalBus = null) {
    ensureSize(width, height)
    curated.tick(dtMs)
    pointCloudTd.tick(dtMs)

    const activeEffects = stack.getActivePasses()
    const hasColorFilter = Boolean(COLOR_FILTER_MAP[activeColorFilter])

    if (!activeEffects.length) {
      if (hasColorFilter) {
        colorFilterMat.uniforms.uSrc.value = inputTex
        renderer.setRenderTarget(outputRT)
        renderer.render(colorFilterScene, fsCam)
        return outputRT ? outputRT.texture : null
      }
      copyMat.uniforms.uSrc.value = inputTex
      renderer.setRenderTarget(outputRT)
      renderer.render(copyScene, fsCam)
      return outputRT ? outputRT.texture : null
    }

    // Apply live audio/LFO modulations non-destructively for this frame
    const restores = []
    if (signalBus && typeof signalBus.getModulatedValue === "function") {
      for (const eff of activeEffects) {
        const pfx = `${keyPrefix}:${eff}:`
        for (const [k, def] of paramDefs.entries()) {
          if (!k.startsWith(pfx)) continue
          const base = Number(def.object[def.property])
          const modVal = signalBus.getModulatedValue(k, base, def.lo, def.hi)
          if (modVal !== base) {
            restores.push([def, base])
            def.object[def.property] = modVal
          }
        }
      }
    }

    let curTex = inputTex
    for (let i = 0; i < activeEffects.length; i++) {
      const isLast = i === activeEffects.length - 1
      const target = isLast && !hasColorFilter ? outputRT : (i % 2 === 0 ? pingRT : pongRT)
      const ok = renderSingleEffect(activeEffects[i], curTex, renderer, target)
      if (ok && target) curTex = target.texture
    }

    if (hasColorFilter) {
      colorFilterMat.uniforms.uSrc.value = curTex
      renderer.setRenderTarget(outputRT)
      renderer.render(colorFilterScene, fsCam)
    }

    // Restore base parameter values after render
    for (const [def, base] of restores) {
      def.object[def.property] = base
    }
    return outputRT ? outputRT.texture : curTex
  }

  function setParam(key, rawVal) {
    const def = paramDefs.get(String(key || ""))
    if (!def) return false
    const v = Number(rawVal)
    if (!Number.isFinite(v)) return false
    def.object[def.property] = Math.max(def.lo, Math.min(def.hi, v))
    return true
  }

  function getParam(key) {
    const def = paramDefs.get(String(key || ""))
    return def ? Number(def.object[def.property]) : null
  }

  function resetClassicColors(id) {
    if (id === "engrave") {
      engraveMat.uniforms.uPaperColor.value.set("#0b0a09")
      engraveMat.uniforms.uInkColor.value.set("#f2ece2")
    } else if (id === "ascii") {
      asciiMat.uniforms.uBgColor.value.set("#000000")
      asciiMat.uniforms.uMonoColor.value.set("#f2ece2")
      asciiMat.uniforms.uEdgeColor.value.set("#ffffff")
      asciiMat.uniforms.uColorMode.value = 1.0
    } else if (id === "halftone") {
      halftoneMat.uniforms.uBgColor.value.set("#0b0a09")
      halftoneMat.uniforms.uDotColor.value.set("#f2ece2")
      halftoneMat.uniforms.uColorMode.value = 0.0
    } else if (id === "contours") {
      contoursMat.uniforms.uBgColor.value.set("#0b0a09")
      contoursMat.uniforms.uLineColor.value.set("#f2ece2")
      contoursMat.uniforms.uHighColor.value.set("#d9624c")
    } else if (id === "relief") {
      reliefMat.uniforms.uBgColor.value.set("#08080a")
      reliefMat.uniforms.uMatColor.value.set("#e8e2d8")
      reliefMat.uniforms.uHighColor.value.set("#f2ece2")
    } else if (id === "feedback") {
      feedbackPalette.active = false
      feedbackPalette.bg.set("#08080a")
      feedbackPalette.fg.set("#f4f2ec")
      feedbackPalette.accent.set("#d9624c")
    }
  }

  function getColors(effId = null) {
    const id = effId || stack.getSelectedEffect()
    if (!id || id === "none") return null
    if (id === "pointcloud-td") return pointCloudTd.getColors()
    if (curated.has(id)) return curated.getColors(id)
    if (id === "engrave") {
      return {
        bg: colorToHex(engraveMat.uniforms.uPaperColor.value),
        fg: colorToHex(engraveMat.uniforms.uInkColor.value),
        accent: colorToHex(engraveMat.uniforms.uInkColor.value),
        labels: { bg: "Papel", fg: "Nanquim", accent: "Traço" },
      }
    }
    if (id === "ascii") {
      return {
        bg: colorToHex(asciiMat.uniforms.uBgColor.value),
        fg: colorToHex(asciiMat.uniforms.uMonoColor.value),
        accent: colorToHex(asciiMat.uniforms.uEdgeColor.value),
        labels: { bg: "Fundo", fg: "Glifos", accent: "Bordas" },
      }
    }
    if (id === "halftone") {
      return {
        bg: colorToHex(halftoneMat.uniforms.uBgColor.value),
        fg: colorToHex(halftoneMat.uniforms.uDotColor.value),
        accent: colorToHex(halftoneMat.uniforms.uDotColor.value),
        labels: { bg: "Papel", fg: "Pontos", accent: "Destaque" },
      }
    }
    if (id === "contours") {
      return {
        bg: colorToHex(contoursMat.uniforms.uBgColor.value),
        fg: colorToHex(contoursMat.uniforms.uLineColor.value),
        accent: colorToHex(contoursMat.uniforms.uHighColor.value),
        labels: { bg: "Fundo", fg: "Curvas", accent: "Pico" },
      }
    }
    if (id === "relief") {
      return {
        bg: colorToHex(reliefMat.uniforms.uBgColor.value),
        fg: colorToHex(reliefMat.uniforms.uMatColor.value),
        accent: colorToHex(reliefMat.uniforms.uHighColor.value),
        labels: { bg: "Fundo", fg: "Material", accent: "Luz Alta" },
      }
    }
    if (id === "feedback") {
      return {
        bg: colorToHex(feedbackPalette.bg),
        fg: colorToHex(feedbackPalette.fg),
        accent: colorToHex(feedbackPalette.accent),
        labels: { bg: "Sombra", fg: "Eco", accent: "Pico" },
      }
    }
    return null
  }

  function setColor(effId, slot, hex) {
    const id = effId || stack.getSelectedEffect()
    if (!id || id === "none" || !hex) return false
    if (id === "pointcloud-td") return pointCloudTd.setColor(slot, hex)
    if (curated.has(id)) return curated.setColor(id, slot, hex)
    try {
      if (id === "engrave") {
        if (slot === "bg") engraveMat.uniforms.uPaperColor.value.set(hex)
        else if (slot === "fg") engraveMat.uniforms.uInkColor.value.set(hex)
        return true
      }
      if (id === "ascii") {
        asciiMat.uniforms.uColorMode.value = 0.0
        if (slot === "bg") asciiMat.uniforms.uBgColor.value.set(hex)
        else if (slot === "fg") asciiMat.uniforms.uMonoColor.value.set(hex)
        else if (slot === "accent") asciiMat.uniforms.uEdgeColor.value.set(hex)
        return true
      }
      if (id === "halftone") {
        halftoneMat.uniforms.uColorMode.value = 0.0
        if (slot === "bg") halftoneMat.uniforms.uBgColor.value.set(hex)
        else if (slot === "fg") halftoneMat.uniforms.uDotColor.value.set(hex)
        return true
      }
      if (id === "contours") {
        if (slot === "bg") contoursMat.uniforms.uBgColor.value.set(hex)
        else if (slot === "fg") contoursMat.uniforms.uLineColor.value.set(hex)
        else if (slot === "accent") contoursMat.uniforms.uHighColor.value.set(hex)
        return true
      }
      if (id === "relief") {
        if (slot === "bg") reliefMat.uniforms.uBgColor.value.set(hex)
        else if (slot === "fg") reliefMat.uniforms.uMatColor.value.set(hex)
        else if (slot === "accent") reliefMat.uniforms.uHighColor.value.set(hex)
        return true
      }
      if (id === "feedback") {
        feedbackPalette.active = true
        if (slot === "bg") feedbackPalette.bg.set(hex)
        else if (slot === "fg") feedbackPalette.fg.set(hex)
        else if (slot === "accent") feedbackPalette.accent.set(hex)
        return true
      }
    } catch {}
    return false
  }

  function setColorFilter(name) {
    const k = String(name || "off").toLowerCase().trim()
    if (!Object.prototype.hasOwnProperty.call(COLOR_FILTER_MAP, k)) {
      activeColorFilter = "off"
      return activeColorFilter
    }
    activeColorFilter = k
    const tint = COLOR_FILTER_MAP[k]
    if (tint) colorFilterMat.uniforms.uTint.value.set(tint)
    return activeColorFilter
  }

  function getColorFilter() {
    return activeColorFilter
  }

  function resetEffectParams(effId = null) {
    const targetId = effId || stack.getSelectedEffect()
    if (!targetId || targetId === "none") return
    const pfx = `${keyPrefix}:${targetId}:`
    for (const [k, def] of paramDefs.entries()) {
      if (k.startsWith(pfx) && paramDefaults.has(k)) {
        def.object[def.property] = paramDefaults.get(k)
      }
    }
    if (targetId === "pointcloud-td") pointCloudTd.resetColors()
    else if (curated.has(targetId)) curated.resetColors(targetId)
    else resetClassicColors(targetId)
  }

  function resetAllParams() {
    for (const [k, def] of paramDefs.entries()) {
      if (paramDefaults.has(k)) def.object[def.property] = paramDefaults.get(k)
    }
    for (const id of curated.ids) curated.resetColors(id)
    pointCloudTd.resetColors()
    for (const id of CLASSIC_POSTFX_IDS) resetClassicColors(id)
    setColorFilter("off")
  }

  function getParamsList(effId = null, signalBus = null) {
    const targetId = effId || stack.getSelectedEffect()
    if (!targetId || targetId === "none") return []
    const pfx = `${keyPrefix}:${targetId}:`
    const out = []
    for (const [k, def] of paramDefs.entries()) {
      if (!k.startsWith(pfx)) continue
      const val = Number(def.object[def.property])
      const mod = signalBus && typeof signalBus.getParamMod === "function" ? signalBus.getParamMod(k) : null
      const liveValue = signalBus && typeof signalBus.getModulatedValue === "function"
        ? signalBus.getModulatedValue(k, val, def.lo, def.hi)
        : val
      out.push({
        key: k,
        label: def.displayLabel || def.label || k,
        min: def.lo,
        max: def.hi,
        step: def.step || (def.hi - def.lo >= 10 ? 0.1 : 0.01),
        value: val,
        liveValue,
        defaultVal: paramDefaults.get(k) ?? val,
        mod,
      })
    }
    return out
  }

  function getRenderTargets() {
    return [pingRT, pongRT, fbRead, fbWrite].filter(Boolean)
  }

  function dispose() {
    if (pingRT) pingRT.dispose()
    if (pongRT) pongRT.dispose()
    if (fbRead) fbRead.dispose()
    if (fbWrite) fbWrite.dispose()
    asciiAtlas.tex.dispose()
    pointCloudTd.dispose()
  }

  return {
    stack,
    curated,
    pointCloudTd,
    keyPrefix,
    options: ALL_POSTFX_OPTIONS,
    colorFilterOptions: COLOR_FILTER_OPTIONS,
    renderStack,
    setParam,
    getParam,
    resetEffectParams,
    resetAllParams,
    getParamsList,
    getColors,
    setColor,
    setColorFilter,
    getColorFilter,
    getCatalog: () => [
      ...curated.getCatalog(),
      { id: "pointcloud-td", num: "57", label: "Point Cloud TD", category: "relevo3d", family: "NUVEM DE PONTOS 3D (TOUCHDESIGNER)" },
    ],
    getRenderTargets,
    dispose,
  }
}
