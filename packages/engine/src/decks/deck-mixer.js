// ═══════════════════════════════════════════════════════════════════════════
// packages/engine/src/decks/deck-mixer.js
//
// Mixer GPU A ↔ B estilo Resolume Arena (WebGL2 / 16-bit RGBA16F):
//   - Recebe as duas texturas VIVAS simultaneamente (`texA` do Deck A PGM e
//     `texB` do Deck B PVW) e mistura em tempo real sem pausar nenhuma cena.
//   - 8 transições GLSL de palco:
//       0: crossfade     — Dissolve suave (S-curve)
//       1: additive      — Additive Dissolve (pico luminoso clássico de VJ)
//       2: luma-wipe     — Luma Key Wipe (luzes de B invadem A)
//       3: difference    — Difference / Exclusion psicodélico
//       4: warp          — Displacement Warp (luminância de B distorce A)
//       5: rgb-split     — Aberração Cromática / RGB Split Cut
//       6: zoom-blur     — Zoom Blur Óptico direcional
//       7: dip-black     — Dip to Black cinematográfico
// ═══════════════════════════════════════════════════════════════════════════
import * as THREE from "three"

export const MIXER_TRANSITIONS = [
  { id: "crossfade",  idx: 0, label: "Crossfade",       short: "Fade" },
  { id: "additive",   idx: 1, label: "Additive Glow",   short: "Add" },
  { id: "luma-wipe",  idx: 2, label: "Luma Wipe",       short: "Luma" },
  { id: "difference", idx: 3, label: "Difference",      short: "Diff" },
  { id: "warp",       idx: 4, label: "Warp Morph",      short: "Warp" },
  { id: "rgb-split",  idx: 5, label: "RGB Split",       short: "RGB" },
  { id: "zoom-blur",  idx: 6, label: "Zoom Blur",       short: "Zoom" },
  { id: "dip-black",  idx: 7, label: "Dip Preto",       short: "Dip" },
]

const TRANSITION_IDX_MAP = new Map(MIXER_TRANSITIONS.map(t => [t.id, t.idx]))

export function getTransitionIndex(id) {
  const key = String(id || "crossfade").toLowerCase()
  return TRANSITION_IDX_MAP.has(key) ? TRANSITION_IDX_MAP.get(key) : 0
}

export function normalizeTransitionId(id) {
  const key = String(id || "crossfade").toLowerCase()
  return TRANSITION_IDX_MAP.has(key) ? key : "crossfade"
}

const MIXER_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`

const MIXER_FRAG = /* glsl */ `
precision highp float;

uniform sampler2D uTexA;
uniform sampler2D uTexB;
uniform float uMix;      // 0.0 = 100% Deck A, 1.0 = 100% Deck B
uniform int uMode;       // 0..7 (MIXER_TRANSITIONS)
uniform float uTime;
uniform float uSoftness; // suavidade do Luma Wipe / força de efeitos
uniform vec2 uTexel;

varying vec2 vUv;

float luma(vec3 c) {
  return dot(c, vec3(0.299, 0.587, 0.114));
}

void main() {
  float t = clamp(uMix, 0.0, 1.0);

  // Fast-path exact endpoints so Deck A (t=0) or Deck B (t=1) is bit-clean
  if (t <= 0.0005) {
    gl_FragColor = texture2D(uTexA, vUv);
    return;
  }
  if (t >= 0.9995) {
    gl_FragColor = texture2D(uTexB, vUv);
    return;
  }

  float bell = sin(t * 3.14159265); // 0 -> 1 -> 0 peak at mid-transition
  vec4 colA = texture2D(uTexA, vUv);
  vec4 colB = texture2D(uTexB, vUv);
  vec3 outRgb = mix(colA.rgb, colB.rgb, t);

  if (uMode == 0) {
    // 0: Smooth S-curve Crossfade
    float s = smoothstep(0.0, 1.0, t);
    outRgb = mix(colA.rgb, colB.rgb, s);
  } else if (uMode == 1) {
    // 1: Additive Dissolve (Resolume-style energetic VJ blend)
    float wA = clamp(1.0 - max(0.0, (t - 0.5) * 2.0), 0.0, 1.0);
    float wB = clamp(t * 2.0, 0.0, 1.0);
    // Soft tone compression so HDR peaks glow without harsh clipping
    vec3 summed = colA.rgb * wA + colB.rgb * wB;
    outRgb = summed / (1.0 + 0.35 * bell * max(vec3(0.0), summed - 0.65));
  } else if (uMode == 2) {
    // 2: Luma Key Wipe (bright areas of B break through A first)
    float lb = luma(colB.rgb);
    float soft = max(0.04, uSoftness * 0.25);
    float thresh = 1.0 - t * (1.0 + soft * 2.0) + soft;
    float mask = smoothstep(thresh - soft, thresh + soft, lb);
    outRgb = mix(colA.rgb, colB.rgb, mask);
  } else if (uMode == 3) {
    // 3: Difference / Exclusion Cross
    vec3 diffCol = abs(colA.rgb - colB.rgb);
    vec3 lin = mix(colA.rgb, colB.rgb, smoothstep(0.0, 1.0, t));
    outRgb = mix(lin, diffCol, bell * 0.85);
  } else if (uMode == 4) {
    // 4: Spatial Displacement Warp Morph
    float gx = luma(texture2D(uTexB, vUv + vec2(uTexel.x * 3.0, 0.0)).rgb) -
               luma(texture2D(uTexB, vUv - vec2(uTexel.x * 3.0, 0.0)).rgb);
    float gy = luma(texture2D(uTexB, vUv + vec2(0.0, uTexel.y * 3.0)).rgb) -
               luma(texture2D(uTexB, vUv - vec2(0.0, uTexel.y * 3.0)).rgb);
    vec2 disp = vec2(gx, gy) * (0.14 * bell * (0.5 + uSoftness));
    vec3 wA = texture2D(uTexA, clamp(vUv + disp * (1.0 - t), 0.001, 0.999)).rgb;
    vec3 wB = texture2D(uTexB, clamp(vUv - disp * t, 0.001, 0.999)).rgb;
    outRgb = mix(wA, wB, smoothstep(0.0, 1.0, t));
  } else if (uMode == 5) {
    // 5: RGB Split / Prismatic Glitch Cut
    vec2 shift = vec2(0.028 * bell, 0.008 * sin(uTime * 19.0 + vUv.y * 12.0) * bell);
    vec3 splitA = vec3(
      texture2D(uTexA, clamp(vUv + shift, 0.0, 1.0)).r,
      texture2D(uTexA, vUv).g,
      texture2D(uTexA, clamp(vUv - shift, 0.0, 1.0)).b
    );
    vec3 splitB = vec3(
      texture2D(uTexB, clamp(vUv - shift, 0.0, 1.0)).r,
      texture2D(uTexB, vUv).g,
      texture2D(uTexB, clamp(vUv + shift, 0.0, 1.0)).b
    );
    outRgb = mix(splitA, splitB, smoothstep(0.0, 1.0, t));
  } else if (uMode == 6) {
    // 6: Optical Zoom Blur Push
    vec2 dir = vUv - vec2(0.5);
    vec3 accA = vec3(0.0);
    vec3 accB = vec3(0.0);
    float strength = 0.16 * bell;
    for (int i = 0; i < 6; i++) {
      float fi = float(i) / 5.0;
      vec2 uvA = clamp(vec2(0.5) + dir * (1.0 - fi * strength), 0.0, 1.0);
      vec2 uvB = clamp(vec2(0.5) + dir * (1.0 + (1.0 - fi) * strength * 0.8), 0.0, 1.0);
      accA += texture2D(uTexA, uvA).rgb;
      accB += texture2D(uTexB, uvB).rgb;
    }
    outRgb = mix(accA / 6.0, accB / 6.0, smoothstep(0.0, 1.0, t));
  } else if (uMode == 7) {
    // 7: Dip to Black
    if (t < 0.5) {
      outRgb = colA.rgb * (1.0 - t * 2.0);
    } else {
      outRgb = colB.rgb * ((t - 0.5) * 2.0);
    }
  }

  gl_FragColor = vec4(outRgb, 1.0);
}
`

export function createDeckMixer() {
  let mixValue = 0.0 // 0 = Deck A, 1 = Deck B
  let transitionId = "crossfade"
  let softness = 0.65
  let autoFadeState = null // { from, to, elapsedMs, durationMs, onComplete }

  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1)
  const scene = new THREE.Scene()
  const material = new THREE.ShaderMaterial({
    vertexShader: MIXER_VERT,
    fragmentShader: MIXER_FRAG,
    depthTest: false,
    depthWrite: false,
    uniforms: {
      uTexA: { value: null },
      uTexB: { value: null },
      uMix: { value: 0.0 },
      uMode: { value: 0 },
      uTime: { value: 0.0 },
      uSoftness: { value: softness },
      uTexel: { value: new THREE.Vector2(1 / 1280, 1 / 720) },
    },
  })
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material)
  scene.add(quad)

  function setMix(val) {
    const n = Number(val)
    if (!Number.isFinite(n)) return
    autoFadeState = null
    mixValue = Math.max(0, Math.min(1, n))
    material.uniforms.uMix.value = mixValue
  }

  function setTransition(id) {
    transitionId = normalizeTransitionId(id)
    material.uniforms.uMode.value = getTransitionIndex(transitionId)
  }

  function setSoftness(val) {
    const n = Number(val)
    if (!Number.isFinite(n)) return
    softness = Math.max(0.05, Math.min(1.5, n))
    material.uniforms.uSoftness.value = softness
  }

  function startAutoFade(targetMix = 1.0, durationMs = 600, onComplete = null) {
    const to = Math.max(0, Math.min(1, Number(targetMix)))
    const dur = Math.max(0, Number(durationMs) || 0)
    if (dur <= 16) {
      mixValue = to
      material.uniforms.uMix.value = to
      autoFadeState = null
      if (typeof onComplete === "function") onComplete()
      return
    }
    autoFadeState = {
      from: mixValue,
      to,
      elapsedMs: 0,
      lastNow: typeof performance !== "undefined" ? performance.now() : 0,
      durationMs: dur,
      onComplete,
    }
  }

  function cancelAutoFade() {
    autoFadeState = null
  }

  function tick(dtMs) {
    if (!autoFadeState) return false
    const now = typeof performance !== "undefined" ? performance.now() : 0
    const wallDt = autoFadeState.lastNow && now > autoFadeState.lastNow ? now - autoFadeState.lastNow : 0
    autoFadeState.lastNow = now
    const stepMs = Math.max(Math.max(0, Number(dtMs) || 0), wallDt)
    autoFadeState.elapsedMs += stepMs
    const p = Math.min(1, autoFadeState.elapsedMs / autoFadeState.durationMs)
    // Smooth easeInOutCubic for Resolume-like silky T-Bar motion
    const eased = p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2
    mixValue = autoFadeState.from + (autoFadeState.to - autoFadeState.from) * eased
    material.uniforms.uMix.value = mixValue
    if (p >= 1) {
      const cb = autoFadeState.onComplete
      autoFadeState = null
      if (typeof cb === "function") cb()
      return true
    }
    return false
  }

  function render(renderer, texA, texB, targetRT, timeSec = 0, width = 1280, height = 720) {
    material.uniforms.uTexA.value = texA
    material.uniforms.uTexB.value = texB
    material.uniforms.uMix.value = mixValue
    material.uniforms.uMode.value = getTransitionIndex(transitionId)
    material.uniforms.uTime.value = timeSec
    material.uniforms.uSoftness.value = softness
    material.uniforms.uTexel.value.set(1 / Math.max(1, width), 1 / Math.max(1, height))
    renderer.setRenderTarget(targetRT || null)
    renderer.render(scene, camera)
  }

  function dispose() {
    quad.geometry.dispose()
    material.dispose()
  }

  return {
    get mix() { return mixValue },
    get transitionId() { return transitionId },
    get softness() { return softness },
    get fading() { return Boolean(autoFadeState) },
    transitions: MIXER_TRANSITIONS,
    setMix,
    setTransition,
    setSoftness,
    startAutoFade,
    cancelAutoFade,
    tick,
    render,
    dispose,
  }
}
