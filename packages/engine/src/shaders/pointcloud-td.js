// ═══════════════════════════════════════════════════════════════════════════
// packages/engine/src/shaders/pointcloud-td.js
//
// 57 · Point Cloud TD (TouchDesigner GPU 3D Point Cloud Post-FX)
//
// Renderiza uma nuvem real de até 28.224 pontos 3D na GPU (THREE.Points +
// malha opcional de fios de profundidade THREE.LineSegments) amostrando o
// frame vivo (`uSrc`) direto no Vertex Shader:
//   - Extrusão real em profundidade Z a partir da luminância
//   - Câmera orbital 3D em perspectiva real (Yaw, Pitch, Zoom, Auto-Órbita)
//   - Turbulência Curl 3D orgânica estilo TouchDesigner Noise TOP
//   - Curvatura 3D (plano → cilindro/esfera holográfica)
//   - 4 formas de partícula (Orb Bokeh, Anel, Quadrado LiDAR, Cruz +)
//   - 3 modos de cor (Paleta 3-cores · Híbrido · RGB real da cena)
//   - Scanner Z laser + fios conectivos de profundidade
// ═══════════════════════════════════════════════════════════════════════════
import * as THREE from "three"
import quadVS from "./quadVS.glsl"

const GRID_W = 224
const GRID_H = 126
const LINE_W = 96
const LINE_H = 54

function hexToColor(hex) {
  const clean = String(hex || "#ffffff").replace(/^#/, "").trim()
  const full = clean.length === 3
    ? clean[0] + clean[0] + clean[1] + clean[1] + clean[2] + clean[2]
    : clean.padEnd(6, "0").slice(0, 6)
  const n = parseInt(full, 16)
  if (!Number.isFinite(n)) return new THREE.Vector3(1, 1, 1)
  return new THREE.Vector3(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255)
}

function colorToHex(c) {
  const r = Math.max(0, Math.min(255, Math.round((c?.x ?? c?.r ?? 0) * 255)))
  const g = Math.max(0, Math.min(255, Math.round((c?.y ?? c?.g ?? 0) * 255)))
  const b = Math.max(0, Math.min(255, Math.round((c?.z ?? c?.b ?? 0) * 255)))
  return "#" + ((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1)
}

const SHARED_PC_TRANSFORMS = `
float pcLuma(vec3 c) {
  return dot(c, vec3(0.2126, 0.7152, 0.0722));
}

vec3 pcCurl(vec3 p, float t) {
  float x = sin(p.y * 2.1 + t * 1.15) * cos(p.z * 1.8 - t * 0.8);
  float y = sin(p.z * 2.3 + t * 0.95) * cos(p.x * 1.9 + t * 0.7);
  float z = sin(p.x * 2.0 - t * 1.05) * cos(p.y * 2.2 + t * 0.85);
  return vec3(x, y, z);
}

mat2 pcRot2(float a) {
  float c = cos(a), s = sin(a);
  return mat2(c, -s, s, c);
}

vec3 computePointPos(vec2 uv, float luma, vec3 rnd, float aspect, float depthScale, float topoMode, float flySpeed, float curveAmt, float curlAmt, float t, float yaw, float pitch) {
  // 0: Classic 2.5D Sculptural Relief
  vec3 pRelief = vec3((uv.x - 0.5) * 2.2 * aspect, (uv.y - 0.5) * 2.2, (luma - 0.35) * depthScale);

  // 1: Immersive 3D TouchDesigner Flying Landscape / Terrain Valley
  float scrollY = fract(uv.y + t * flySpeed * 0.12);
  float wx = (uv.x - 0.5) * 4.4 * aspect;
  float wz = (scrollY - 0.5) * 5.2;
  // Combine live scene luma with multi-octave topographic ridges + subtle central canyon
  float valley = smoothstep(0.0, 1.3, abs(wx) * 0.42) * 0.45;
  float ridge = sin(wx * 1.4 + t * 0.25) * cos(wz * 1.2) * 0.18 + sin(wx * 3.1 - wz * 2.4) * 0.08;
  float wy = -0.82 + (luma * 1.15 + valley + ridge) * max(0.25, depthScale * 0.72);
  vec3 pLandscape = vec3(wx, wy, wz);

  // 2: Infinite 3D Hyperspace Point-Cloud Tunnel
  float angT = uv.x * 6.2831853;
  float tunZ = (scrollY - 0.5) * 6.0;
  float radT = 1.45 - luma * depthScale * 0.48 + sin(angT * 4.0 + tunZ * 1.3) * 0.12;
  vec3 pTunnel = vec3(cos(angT) * radT, sin(angT) * radT, tunZ);

  // 3: 3D Holographic Sphere / Planet
  float angX = (uv.x - 0.5) * 6.2831853;
  float angY = (uv.y - 0.5) * 3.14159265;
  float rSph = 1.12 + (luma - 0.3) * depthScale * 0.55;
  vec3 pSphere = vec3(
    sin(angX) * cos(angY) * rSph,
    sin(angY) * rSph,
    cos(angX) * cos(angY) * rSph
  );

  // Smooth morph between all 4 3D topologies
  vec3 p;
  if (topoMode < 1.0) {
    p = mix(pRelief, pLandscape, clamp(topoMode, 0.0, 1.0));
  } else if (topoMode < 2.0) {
    p = mix(pLandscape, pTunnel, clamp(topoMode - 1.0, 0.0, 1.0));
  } else {
    p = mix(pTunnel, pSphere, clamp(topoMode - 2.0, 0.0, 1.0));
  }

  // Extra spherical curve blend if user dials curveAmt
  if (curveAmt > 0.001) {
    p = mix(p, pSphere, clamp(curveAmt, 0.0, 1.0));
  }

  // TouchDesigner-style 3D curl turbulence
  if (curlAmt > 0.001) {
    vec3 n = pcCurl(p * 1.25 + rnd * 0.45, t);
    p += n * curlAmt * (0.28 + 0.72 * luma);
  }

  // Orbital rotation around origin (Yaw Y then Pitch X)
  p.xz = pcRot2(yaw) * p.xz;
  p.yz = pcRot2(pitch) * p.yz;
  return p;
}
`

const POINT_VS = `
precision highp float;
attribute vec2 aGridUv;
attribute vec2 aGridIdx;
attribute vec3 aRand;

uniform sampler2D uSrc;
uniform vec2 uResolution;
uniform float uTime;
uniform float uDepth;
uniform float uPointSize;
uniform float uDensity;
uniform float uThreshold;
uniform float uYaw;
uniform float uPitch;
uniform float uAutoOrbit;
uniform float uZoom;
uniform float uCurl;
uniform float uCurve;
uniform float uTopoMode;
uniform float uFlySpeed;
uniform float uInvert;
uniform float uScanAmt;

varying vec3 vSrcCol;
varying float vLuma;
varying float vDepthNorm;
varying float vScan;
varying float vDof;
varying float vAlpha;

${SHARED_PC_TRANSFORMS}

void main() {
  // Clean uniform grid subsampling controlled by uDensity (0.25..1.0)
  float stride = floor(mix(4.0, 1.0, clamp((uDensity - 0.25) / 0.75, 0.0, 1.0)) + 0.5);
  float mx = mod(aGridIdx.x, stride);
  float my = mod(aGridIdx.y, stride);
  if (mx > 0.5 || my > 0.5) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    gl_PointSize = 0.0;
    vAlpha = 0.0;
    return;
  }

  vec3 raw = texture2D(uSrc, aGridUv).rgb;
  vec3 col = mix(raw, 1.0 - raw, clamp(uInvert, 0.0, 1.0));
  float lum = pcLuma(col);

  if (lum < uThreshold) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    gl_PointSize = 0.0;
    vAlpha = 0.0;
    return;
  }

  float aspect = uResolution.x / max(1.0, uResolution.y);
  float activeYaw = uYaw + sin(uTime * 0.45 * uAutoOrbit) * 0.62 * min(1.0, uAutoOrbit) + uTime * 0.16 * max(0.0, uAutoOrbit - 0.6);
  float activePitch = uPitch + cos(uTime * 0.31 * uAutoOrbit) * 0.18 * min(1.0, uAutoOrbit);

  vec3 pos = computePointPos(aGridUv, lum, aRand, aspect, uDepth, uTopoMode, uFlySpeed, uCurve, uCurl, uTime, activeYaw, activePitch);

  // Perspective camera positioned at (0, 0, camZ)
  float camZ = max(0.9, 3.85 - uZoom * 0.92);
  vec3 viewPos = pos - vec3(0.0, 0.0, camZ);
  float dist = max(0.25, -viewPos.z);

  float fovScale = 1.65;
  vec2 ndc = vec2((viewPos.x * fovScale) / (aspect * dist), (viewPos.y * fovScale) / dist);
  float ndcZ = clamp((dist - 0.25) / 8.0 * 2.0 - 1.0, -0.999, 0.999);
  gl_Position = vec4(ndc, ndcZ, 1.0);

  // Depth-of-field bokeh factor based on distance from focal plane
  float dof = clamp(abs(dist - camZ) * 0.55, 0.0, 1.0);
  float resScale = uResolution.y / 720.0;
  float strideBoost = mix(1.0, 1.65, (stride - 1.0) / 3.0);
  float ptSize = (uPointSize * strideBoost * resScale * (1.85 / dist)) * (0.72 + 0.55 * lum) * (1.0 + dof * 0.65);
  gl_PointSize = clamp(ptSize, 1.2, 38.0);

  // Sweeping Z-laser scanner slice
  float scanZ = sin(uTime * 1.15) * (0.45 * max(0.5, uDepth));
  float scanHit = exp(-abs(pos.z - scanZ) * 8.5) * uScanAmt;

  vSrcCol = col;
  vLuma = lum;
  vDepthNorm = clamp(0.5 + pos.z * 0.42, 0.0, 1.0);
  vScan = clamp(scanHit, 0.0, 1.5);
  vDof = dof;
  vAlpha = smoothstep(uThreshold, uThreshold + 0.12, lum) * clamp(1.35 - dist * 0.14, 0.2, 1.0);
}
`

const POINT_FS = `
precision highp float;
uniform vec3 uColorBg;
uniform vec3 uColorFg;
uniform vec3 uColorAccent;
uniform float uShape;
uniform float uColorMode;

varying vec3 vSrcCol;
varying float vLuma;
varying float vDepthNorm;
varying float vScan;
varying float vDof;
varying float vAlpha;

void main() {
  if (vAlpha <= 0.005) discard;
  vec2 c = gl_PointCoord * 2.0 - 1.0;
  float r = length(c);

  float mask = 0.0;
  if (uShape < 0.75) {
    // 0: Soft glowing TouchDesigner bokeh orb
    float soft = mix(0.28, 0.78, vDof);
    float core = smoothstep(1.0, 1.0 - soft, r);
    float halo = exp(-r * r * mix(3.4, 1.8, vDof));
    mask = mix(core, halo, 0.55);
  } else if (uShape < 1.75) {
    // 1: Crisp circle + luminous ring
    float ring = smoothstep(0.95, 0.75, r) * (0.35 + 0.65 * smoothstep(0.32, 0.58, r));
    mask = ring;
  } else if (uShape < 2.75) {
    // 2: Sharp technical square (LiDAR / Data)
    float sq = max(abs(c.x), abs(c.y));
    mask = smoothstep(0.95, 0.72, sq);
  } else {
    // 3: Precision cross (+)
    float crossD = min(abs(c.x), abs(c.y));
    float bound = max(abs(c.x), abs(c.y));
    mask = smoothstep(0.32, 0.12, crossD) * smoothstep(0.98, 0.8, bound);
  }

  if (mask <= 0.01) discard;

  // 3-color palette ramp mapped by depth & luminance
  vec3 palCol = mix(uColorBg * 1.4 + uColorFg * 0.25, uColorFg, smoothstep(0.12, 0.78, vLuma * 0.6 + vDepthNorm * 0.4));
  palCol = mix(palCol, uColorAccent, smoothstep(0.55, 0.96, vDepthNorm * 0.55 + vLuma * 0.45));

  // Color Mode: 0 = Palette, 0.5 = Hybrid, 1.0 = True RGB Source
  vec3 hybridCol = mix(palCol, vSrcCol * (0.65 + 0.65 * uColorFg), 0.55);
  vec3 finalCol = uColorMode < 0.5
    ? mix(palCol, hybridCol, uColorMode * 2.0)
    : mix(hybridCol, vSrcCol, (uColorMode - 0.5) * 2.0);

  // Z-scanner laser highlight
  finalCol = mix(finalCol, uColorAccent * 1.45, clamp(vScan, 0.0, 1.0));

  float a = mask * vAlpha;
  gl_FragColor = vec4(finalCol * (0.75 + 0.55 * vLuma), a);
}
`

const LINE_VS = `
precision highp float;
attribute vec2 aGridUv;
attribute vec2 aPeerUv;
attribute vec3 aRand;

uniform sampler2D uSrc;
uniform vec2 uResolution;
uniform float uTime;
uniform float uDepth;
uniform float uThreshold;
uniform float uYaw;
uniform float uPitch;
uniform float uAutoOrbit;
uniform float uZoom;
uniform float uCurl;
uniform float uCurve;
uniform float uTopoMode;
uniform float uFlySpeed;
uniform float uInvert;
uniform float uLines;

varying float vLineAlpha;
varying float vDepthNorm;

${SHARED_PC_TRANSFORMS}

void main() {
  if (uLines <= 0.015) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    vLineAlpha = 0.0;
    return;
  }
  vec3 rawA = texture2D(uSrc, aGridUv).rgb;
  vec3 rawB = texture2D(uSrc, aPeerUv).rgb;
  vec3 colA = mix(rawA, 1.0 - rawA, clamp(uInvert, 0.0, 1.0));
  vec3 colB = mix(rawB, 1.0 - rawB, clamp(uInvert, 0.0, 1.0));
  float lumA = pcLuma(colA);
  float lumB = pcLuma(colB);

  // Drop segments below threshold or spanning huge depth jumps (clean silhouettes!)
  if (lumA < uThreshold || lumB < uThreshold || abs(lumA - lumB) > 0.24) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    vLineAlpha = 0.0;
    return;
  }

  float aspect = uResolution.x / max(1.0, uResolution.y);
  float activeYaw = uYaw + sin(uTime * 0.45 * uAutoOrbit) * 0.62 * min(1.0, uAutoOrbit) + uTime * 0.16 * max(0.0, uAutoOrbit - 0.6);
  float activePitch = uPitch + cos(uTime * 0.31 * uAutoOrbit) * 0.18 * min(1.0, uAutoOrbit);

  vec3 pos = computePointPos(aGridUv, lumA, aRand, aspect, uDepth, uTopoMode, uFlySpeed, uCurve, uCurl, uTime, activeYaw, activePitch);
  float camZ = max(0.9, 3.85 - uZoom * 0.92);
  vec3 viewPos = pos - vec3(0.0, 0.0, camZ);
  float dist = max(0.25, -viewPos.z);

  float fovScale = 1.65;
  vec2 ndc = vec2((viewPos.x * fovScale) / (aspect * dist), (viewPos.y * fovScale) / dist);
  float ndcZ = clamp((dist - 0.25) / 8.0 * 2.0 - 1.0, -0.999, 0.999);
  gl_Position = vec4(ndc, ndcZ, 1.0);

  vDepthNorm = clamp(0.5 + pos.z * 0.42, 0.0, 1.0);
  vLineAlpha = uLines * 0.42 * smoothstep(uThreshold, uThreshold + 0.15, min(lumA, lumB));
}
`

const LINE_FS = `
precision highp float;
uniform vec3 uColorFg;
uniform vec3 uColorAccent;
varying float vLineAlpha;
varying float vDepthNorm;

void main() {
  if (vLineAlpha <= 0.005) discard;
  vec3 c = mix(uColorFg * 0.7, uColorAccent, smoothstep(0.45, 0.92, vDepthNorm));
  gl_FragColor = vec4(c, vLineAlpha);
}
`

const BG_COMP_FS = `
precision highp float;
varying vec2 vUv;
uniform sampler2D uSrc;
uniform vec3 uColorBg;
uniform float uMix;

void main() {
  vec3 raw = texture2D(uSrc, vUv).rgb;
  // Subtle dark radial vignette around uColorBg when uMix = 1, or source ghost when uMix < 1
  float vig = 1.0 - 0.25 * dot((vUv - 0.5) * 1.4, (vUv - 0.5) * 1.4);
  vec3 bg = uColorBg * clamp(vig, 0.65, 1.05);
  gl_FragColor = vec4(mix(raw, bg, clamp(uMix, 0.0, 1.0)), 1.0);
}
`

function buildPointGeometry() {
  const count = GRID_W * GRID_H
  const positions = new Float32Array(count * 3)
  const uvs = new Float32Array(count * 2)
  const idxs = new Float32Array(count * 2)
  const rands = new Float32Array(count * 3)

  let ptr2 = 0
  let ptr3 = 0
  for (let y = 0; y < GRID_H; y++) {
    const v = (y + 0.5) / GRID_H
    for (let x = 0; x < GRID_W; x++) {
      const u = (x + 0.5) / GRID_W
      uvs[ptr2] = u
      uvs[ptr2 + 1] = v
      idxs[ptr2] = x
      idxs[ptr2 + 1] = y
      // Deterministic pseudo-random per point (no Math.random flicker across instances)
      const seed = x * 12.9898 + y * 78.233
      const r1 = Math.abs(Math.sin(seed) * 43758.5453) % 1
      const r2 = Math.abs(Math.sin(seed + 19.19) * 28461.123) % 1
      const r3 = Math.abs(Math.sin(seed + 47.73) * 19384.917) % 1
      rands[ptr3] = r1 * 2 - 1
      rands[ptr3 + 1] = r2 * 2 - 1
      rands[ptr3 + 2] = r3 * 2 - 1
      ptr2 += 2
      ptr3 += 3
    }
  }

  const geo = new THREE.BufferGeometry()
  geo.setAttribute("position", new THREE.BufferAttribute(positions, 3))
  geo.setAttribute("aGridUv", new THREE.BufferAttribute(uvs, 2))
  geo.setAttribute("aGridIdx", new THREE.BufferAttribute(idxs, 2))
  geo.setAttribute("aRand", new THREE.BufferAttribute(rands, 3))
  return geo
}

function buildLineGeometry() {
  // Horizontal connecting segments between adjacent points on LINE_W × LINE_H grid
  const segCount = (LINE_W - 1) * LINE_H
  const vCount = segCount * 2
  const positions = new Float32Array(vCount * 3)
  const uvs = new Float32Array(vCount * 2)
  const peers = new Float32Array(vCount * 2)
  const rands = new Float32Array(vCount * 3)

  let p2 = 0
  let p3 = 0
  for (let y = 0; y < LINE_H; y++) {
    const v = (y + 0.5) / LINE_H
    for (let x = 0; x < LINE_W - 1; x++) {
      const u0 = (x + 0.5) / LINE_W
      const u1 = (x + 1.5) / LINE_W
      const seed0 = x * 12.9898 + y * 78.233
      const seed1 = (x + 1) * 12.9898 + y * 78.233

      // Vertex 0
      uvs[p2] = u0; uvs[p2 + 1] = v
      peers[p2] = u1; peers[p2 + 1] = v
      rands[p3] = (Math.abs(Math.sin(seed0) * 43758.5453) % 1) * 2 - 1
      rands[p3 + 1] = (Math.abs(Math.sin(seed0 + 19.19) * 28461.123) % 1) * 2 - 1
      rands[p3 + 2] = (Math.abs(Math.sin(seed0 + 47.73) * 19384.917) % 1) * 2 - 1
      p2 += 2; p3 += 3

      // Vertex 1
      uvs[p2] = u1; uvs[p2 + 1] = v
      peers[p2] = u0; peers[p2 + 1] = v
      rands[p3] = (Math.abs(Math.sin(seed1) * 43758.5453) % 1) * 2 - 1
      rands[p3 + 1] = (Math.abs(Math.sin(seed1 + 19.19) * 28461.123) % 1) * 2 - 1
      rands[p3 + 2] = (Math.abs(Math.sin(seed1 + 47.73) * 19384.917) % 1) * 2 - 1
      p2 += 2; p3 += 3
    }
  }

  const geo = new THREE.BufferGeometry()
  geo.setAttribute("position", new THREE.BufferAttribute(positions, 3))
  geo.setAttribute("aGridUv", new THREE.BufferAttribute(uvs, 2))
  geo.setAttribute("aPeerUv", new THREE.BufferAttribute(peers, 2))
  geo.setAttribute("aRand", new THREE.BufferAttribute(rands, 3))
  return geo
}

export const POINTCLOUD_TD_DEFAULT_COLORS = {
  bg: "#07090f",
  fg: "#dce9ff",
  accent: "#dfb06a",
}

export const POINTCLOUD_TD_COLOR_LABELS = {
  bg: "Espaço 3D",
  fg: "Pontos",
  accent: "Scanner / Pico",
}

export function createPointCloudTdPass(keyPrefix = "fx") {
  const sharedUniforms = {
    uSrc: { value: null },
    uResolution: { value: new THREE.Vector2(1280, 720) },
    uTime: { value: 0 },
    uDepth: { value: 1.35 },
    uPointSize: { value: 4.8 },
    uDensity: { value: 0.78 },
    uThreshold: { value: 0.06 },
    uYaw: { value: 0.14 },
    uPitch: { value: 0.26 },
    uAutoOrbit: { value: 0.25 },
    uZoom: { value: 1.95 },
    uCurl: { value: 0.18 },
    uCurve: { value: 0.0 },
    uTopoMode: { value: 1.0 },
    uFlySpeed: { value: 0.65 },
    uShape: { value: 0.0 },
    uColorMode: { value: 0.35 },
    uLines: { value: 0.25 },
    uScanAmt: { value: 0.35 },
    uInvert: { value: 0.0 },
    uMix: { value: 1.0 },
    uColorBg: { value: hexToColor(POINTCLOUD_TD_DEFAULT_COLORS.bg) },
    uColorFg: { value: hexToColor(POINTCLOUD_TD_DEFAULT_COLORS.fg) },
    uColorAccent: { value: hexToColor(POINTCLOUD_TD_DEFAULT_COLORS.accent) },
  }

  const bgMat = new THREE.ShaderMaterial({
    vertexShader: quadVS,
    fragmentShader: BG_COMP_FS,
    uniforms: {
      uSrc: sharedUniforms.uSrc,
      uColorBg: sharedUniforms.uColorBg,
      uMix: sharedUniforms.uMix,
    },
    depthTest: false,
    depthWrite: false,
  })
  const bgScene = new THREE.Scene()
  bgScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), bgMat))

  const pointGeo = buildPointGeometry()
  const pointMat = new THREE.ShaderMaterial({
    vertexShader: POINT_VS,
    fragmentShader: POINT_FS,
    uniforms: sharedUniforms,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  })
  const pointsMesh = new THREE.Points(pointGeo, pointMat)
  pointsMesh.frustumCulled = false

  const lineGeo = buildLineGeometry()
  const lineMat = new THREE.ShaderMaterial({
    vertexShader: LINE_VS,
    fragmentShader: LINE_FS,
    uniforms: sharedUniforms,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  })
  const linesMesh = new THREE.LineSegments(lineGeo, lineMat)
  linesMesh.frustumCulled = false

  const cloudScene = new THREE.Scene()
  cloudScene.add(linesMesh)
  cloudScene.add(pointsMesh)

  let clockSec = 0

  function getParamDefs() {
    const u = sharedUniforms
    return [
      { key: `${keyPrefix}:pointcloud-td:topoMode`,  displayLabel: "AMBIENTE (REL/PAIS/TUN/ESF)", object: u.uTopoMode, property: "value", lo: 0.0, hi: 3.0, step: 0.05 },
      { key: `${keyPrefix}:pointcloud-td:flySpeed`,  displayLabel: "VELOCIDADE VOO 3D",  object: u.uFlySpeed,  property: "value", lo: 0.0,   hi: 2.5,  step: 0.05 },
      { key: `${keyPrefix}:pointcloud-td:depth`,     displayLabel: "PROFUNDIDADE Z",     object: u.uDepth,     property: "value", lo: 0.0,   hi: 3.5,  step: 0.05 },
      { key: `${keyPrefix}:pointcloud-td:pointSize`, displayLabel: "TAMANHO PONTO",      object: u.uPointSize, property: "value", lo: 1.0,   hi: 16.0, step: 0.2 },
      { key: `${keyPrefix}:pointcloud-td:density`,   displayLabel: "DENSIDADE NUVEM",    object: u.uDensity,   property: "value", lo: 0.25,  hi: 1.0,  step: 0.05 },
      { key: `${keyPrefix}:pointcloud-td:threshold`, displayLabel: "LIMIAR CORTE",       object: u.uThreshold, property: "value", lo: 0.0,   hi: 0.75, step: 0.01 },
      { key: `${keyPrefix}:pointcloud-td:yaw`,       displayLabel: "ÓRBITA Y (YAW)",     object: u.uYaw,       property: "value", lo: -3.14, hi: 3.14, step: 0.02 },
      { key: `${keyPrefix}:pointcloud-td:pitch`,     displayLabel: "INCLINAÇÃO X",       object: u.uPitch,     property: "value", lo: -1.35, hi: 1.35, step: 0.02 },
      { key: `${keyPrefix}:pointcloud-td:autoOrbit`, displayLabel: "AUTO-ÓRBITA",        object: u.uAutoOrbit, property: "value", lo: 0.0,   hi: 2.0,  step: 0.02 },
      { key: `${keyPrefix}:pointcloud-td:zoom`,      displayLabel: "ZOOM CÂMERA",        object: u.uZoom,      property: "value", lo: 0.5,   hi: 3.2,  step: 0.05 },
      { key: `${keyPrefix}:pointcloud-td:curl`,      displayLabel: "CAOS / CURL 3D",     object: u.uCurl,      property: "value", lo: 0.0,   hi: 1.5,  step: 0.02 },
      { key: `${keyPrefix}:pointcloud-td:curve`,     displayLabel: "CURVATURA ESFERA",   object: u.uCurve,     property: "value", lo: 0.0,   hi: 1.0,  step: 0.02 },
      { key: `${keyPrefix}:pointcloud-td:shape`,     displayLabel: "FORMA (ORB/SQ/+)",   object: u.uShape,     property: "value", lo: 0.0,   hi: 3.0,  step: 0.25 },
      { key: `${keyPrefix}:pointcloud-td:colorMode`, displayLabel: "COR (PALETA→RGB)",   object: u.uColorMode, property: "value", lo: 0.0,   hi: 1.0,  step: 0.05 },
      { key: `${keyPrefix}:pointcloud-td:lines`,     displayLabel: "FIOS / REDE TD",     object: u.uLines,     property: "value", lo: 0.0,   hi: 1.0,  step: 0.02 },
      { key: `${keyPrefix}:pointcloud-td:scanAmt`,   displayLabel: "SCANNER LASER Z",    object: u.uScanAmt,   property: "value", lo: 0.0,   hi: 1.5,  step: 0.02 },
      { key: `${keyPrefix}:pointcloud-td:invert`,    displayLabel: "INVERTER POLAR.",    object: u.uInvert,    property: "value", lo: 0.0,   hi: 1.0,  step: 0.05 },
      { key: `${keyPrefix}:pointcloud-td:mix`,       displayLabel: "MIX DRY/WET",        object: u.uMix,       property: "value", lo: 0.0,   hi: 1.0,  step: 0.02 },
    ]
  }

  function getColors() {
    return {
      bg: colorToHex(sharedUniforms.uColorBg.value),
      fg: colorToHex(sharedUniforms.uColorFg.value),
      accent: colorToHex(sharedUniforms.uColorAccent.value),
      labels: { ...POINTCLOUD_TD_COLOR_LABELS },
    }
  }

  function setColor(slot, hex) {
    if (slot === "bg") sharedUniforms.uColorBg.value.copy(hexToColor(hex))
    else if (slot === "fg") sharedUniforms.uColorFg.value.copy(hexToColor(hex))
    else if (slot === "accent") sharedUniforms.uColorAccent.value.copy(hexToColor(hex))
    else return false
    return true
  }

  function resetColors() {
    setColor("bg", POINTCLOUD_TD_DEFAULT_COLORS.bg)
    setColor("fg", POINTCLOUD_TD_DEFAULT_COLORS.fg)
    setColor("accent", POINTCLOUD_TD_DEFAULT_COLORS.accent)
  }

  function tick(dtMs) {
    const dt = Math.min(0.1, Math.max(0, (Number(dtMs) || 16.67) / 1000))
    clockSec = (clockSec + dt) % 10000
    sharedUniforms.uTime.value = clockSec
  }

  function setResolution(w, h) {
    sharedUniforms.uResolution.value.set(Math.max(1, w), Math.max(1, h))
  }

  function render(srcTex, renderer, outRT, fsCam) {
    sharedUniforms.uSrc.value = srcTex
    // Auto-select AdditiveBlending on dark space vs NormalBlending on bright/editorial paper palettes!
    const bg = sharedUniforms.uColorBg.value
    const bgLuma = bg.x * 0.299 + bg.y * 0.587 + bg.z * 0.114
    const targetBlend = bgLuma >= 0.45 ? THREE.NormalBlending : THREE.AdditiveBlending
    if (pointMat.blending !== targetBlend) {
      pointMat.blending = targetBlend
      pointMat.needsUpdate = true
    }
    if (lineMat.blending !== targetBlend) {
      lineMat.blending = targetBlend
      lineMat.needsUpdate = true
    }

    const prevAutoClear = renderer.autoClear
    renderer.setRenderTarget(outRT)
    renderer.autoClear = true
    renderer.render(bgScene, fsCam)
    // Overlay 3D Point Cloud + depth lines without clearing background
    if (sharedUniforms.uMix.value > 0.005) {
      renderer.autoClear = false
      renderer.render(cloudScene, fsCam)
    }
    renderer.autoClear = prevAutoClear
    return true
  }

  function dispose() {
    pointGeo.dispose()
    pointMat.dispose()
    lineGeo.dispose()
    lineMat.dispose()
    bgMat.dispose()
  }

  return {
    id: "pointcloud-td",
    getParamDefs,
    getColors,
    setColor,
    resetColors,
    tick,
    setResolution,
    render,
    dispose,
  }
}
