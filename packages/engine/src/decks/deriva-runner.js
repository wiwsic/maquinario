// ═══════════════════════════════════════════════════════════════════════════
// packages/engine/src/decks/deriva-runner.js
//
// Motor Generativo #5 do Maquinário: DERIVA (Deslocamento de Pixels + Máscara CHAOS)
//   - Inspirado em Kim Asendorf (ASDF Pixel Sort / Monogrid) + DNA CHAOS (máscaras
//     pixeladas que semeiam e populam o canvas do zero, frame a frame).
//   - Ping-Pong GPU (`stateA <-> stateB`) com `THREE.NearestFilter` (pixels 100%
//     nítidos mesmo após milhares de frames de deslocamento — zero borrão!).
//   - 6 Máscaras de População (`Portal CHAOS`, `5 Portais`, `Fenda Slit`,
//     `Ilhas Ruído`, `Tela Cheia`, `Manual / Pausar Carimbo`).
//   - 6 Motores de Deslocamento GPU (`ASDF Pixel Sort`, `Derretimento`, `Monogrid`,
//     `CHAOS Órbita`, `Areia & Erosão`, `Fluxo Curl`).
//   - 7 Fontes (Seeds), incluindo `"below"` (**Camadas Abaixo** — captura ao vivo
//     qualquer Hydra/Vídeo/GIF/Câmera abaixo no Layer Tree!) e `"camera"`.
//   - 17 parâmetros contínuos registrados no `SignalBus` → Click-to-Modulate
//     (Áudio FFT/BPM/LFO/ML), MIDI Learn (`+CC`), Virtual MIDI e Cues nativos!
// ═══════════════════════════════════════════════════════════════════════════
import * as THREE from "three"

const DERIVA_QUAD_VS = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`

export const DERIVA_MODES = [
  { id: 0, key: "sort",     label: "ASDF Pixel Sort", short: "Pixel Sort", desc: "Ordenação real GPU Odd-Even por luminância (Kim Asendorf)." },
  { id: 1, key: "melt",     label: "Derretimento",    short: "Melt",       desc: "Pixels claros e escuros escorrem em velocidades opostas." },
  { id: 2, key: "monogrid", label: "Monogrid Faixas", short: "Monogrid",   desc: "Faixas horizontais/verticais deslizam carregando a matéria." },
  { id: 3, key: "chaos",    label: "CHAOS Órbita",    short: "CHAOS",      desc: "Modulação harmônica + scroll + zoom + rotação contínua." },
  { id: 4, key: "sand",     label: "Areia & Erosão",  short: "Areia",      desc: "Bordas se desmancham em cascatas granulares de pixels." },
  { id: 5, key: "curl",     label: "Fluxo Curl",      short: "Curl",       desc: "Redemoinhos contínuos arrastam os pixels sem borrá-los." },
]

export const DERIVA_MASKS = [
  { id: 1, key: "portal",  label: "◎ Portal CHAOS",  desc: "Polígono pixelado pulsante no centro/órbita (DNA CHAOS)." },
  { id: 2, key: "portals", label: "✦ 5 Portais",     desc: "5 janelas orbitando em camadas com desvio cromático." },
  { id: 3, key: "slit",    label: "║ Fenda Slit",    desc: "Fenda varredora que imprime fitas ao cruzar o canvas." },
  { id: 4, key: "islands", label: "❖ Ilhas Ruído",   desc: "Ilhas celulares pixeladas brotando em manchas." },
  { id: 0, key: "full",    label: "◻ Tela Cheia",    desc: "Semeia toda a imagem e desloca o quadro inteiro." },
  { id: 5, key: "manual",  label: "◌ Sem Carimbo",   desc: "Pausa auto-carimbo — apenas evolui os pixels existentes." },
]

export const DERIVA_SEEDS = [
  { id: "below",     label: "⬇ Camadas Abaixo", desc: "Captura ao vivo o resultado das camadas abaixo no Layer Tree." },
  { id: "chaos",     label: "⚡ CHAOS Osc",      desc: "Osciladores cromáticos vivos de alto contraste." },
  { id: "editorial", label: "◈ Editorial",      desc: "Horizonte gráfico com colunas e disco luminoso." },
  { id: "brutalist", label: "▦ Brutalista",     desc: "Grade geométrica modular de alto contraste." },
  { id: "typo",      label: "T Tipografia",     desc: "Cartaz tipográfico DERIVA para derreter letras." },
  { id: "rings",     label: "◎ Anéis",          desc: "Círculos concêntricos ouro/carmim." },
  { id: "camera",    label: "📷 Câmera",        desc: "Feed ao vivo da câmera conectada no Maquinário." },
]

export const DERIVA_WRAP_MODES = [
  { id: 0, label: "∞ Wrap" },
  { id: 1, label: "⇄ Espelho" },
  { id: 2, label: "⇥ Preto" },
]

export const DERIVA_PRESETS = [
  {
    id: "chaos-portal",
    label: "Portal CHAOS + Sort",
    config: { seed: "chaos", maskType: 1, mode: 0, wrapMode: 0, showMask: false, frozen: false },
    params: {
      maskSize: 0.22, maskSides: 32, maskPix: 0.58, maskMove: 0.45, inject: 0.92,
      strength: 0.80, steps: 9, angleDeg: 90, threshMin: 0.08, threshMax: 0.96, scaleDiv: 16,
      scrollX: 0.002, scrollY: -0.0025, zoom: 1.005, rotate: 0.003, returnAmt: 0, decay: 0,
    },
  },
  {
    id: "below-portal",
    label: "Abaixo → Portal Sort",
    config: { seed: "below", maskType: 1, mode: 0, wrapMode: 0, showMask: false, frozen: false },
    params: {
      maskSize: 0.26, maskSides: 32, maskPix: 0.52, maskMove: 0.40, inject: 0.95,
      strength: 0.82, steps: 8, angleDeg: 90, threshMin: 0.06, threshMax: 0.96, scaleDiv: 16,
      scrollX: 0.0015, scrollY: -0.002, zoom: 1.004, rotate: 0.002, returnAmt: 0, decay: 0,
    },
  },
  {
    id: "chaos-5layers",
    label: "5 Portais + Espiral",
    config: { seed: "chaos", maskType: 2, mode: 3, wrapMode: 0, showMask: false, frozen: false },
    params: {
      maskSize: 0.24, maskSides: 32, maskPix: 0.65, maskMove: 0.72, inject: 0.95,
      strength: 0.55, steps: 4, angleDeg: 45, threshMin: 0.08, threshMax: 0.96, scaleDiv: 16,
      scrollX: 0.0015, scrollY: 0.0015, zoom: 1.006, rotate: 0.005, returnAmt: 0, decay: 0,
    },
  },
  {
    id: "slit-monogrid",
    label: "Fenda + Monogrid",
    config: { seed: "editorial", maskType: 3, mode: 2, wrapMode: 0, showMask: false, frozen: false },
    params: {
      maskSize: 0.16, maskSides: 4, maskPix: 0.25, maskMove: 0.65, inject: 0.98,
      strength: 0.72, steps: 4, angleDeg: 0, threshMin: 0.08, threshMax: 0.96, scaleDiv: 18,
      scrollX: 0.0025, scrollY: 0, zoom: 1.0, rotate: 0, returnAmt: 0, decay: 0,
    },
  },
  {
    id: "islands-melt",
    label: "Ilhas + Derretimento",
    config: { seed: "brutalist", maskType: 4, mode: 1, wrapMode: 0, showMask: false, frozen: false },
    params: {
      maskSize: 0.34, maskSides: 8, maskPix: 0.60, maskMove: 0.55, inject: 0.88,
      strength: 0.78, steps: 5, angleDeg: 90, threshMin: 0.08, threshMax: 0.96, scaleDiv: 14,
      scrollX: 0, scrollY: -0.002, zoom: 1.002, rotate: 0, returnAmt: 0, decay: 0,
    },
  },
  {
    id: "portal-curl",
    label: "Portal + Fluxo Curl",
    config: { seed: "editorial", maskType: 1, mode: 5, wrapMode: 1, showMask: false, frozen: false },
    params: {
      maskSize: 0.26, maskSides: 6, maskPix: 0.45, maskMove: 0.55, inject: 0.90,
      strength: 0.82, steps: 5, angleDeg: 30, threshMin: 0.08, threshMax: 0.96, scaleDiv: 14,
      scrollX: 0, scrollY: 0, zoom: 1.004, rotate: 0.002, returnAmt: 0, decay: 0.004,
    },
  },
  {
    id: "asendorf-full",
    label: "Asendorf Tela Cheia",
    config: { seed: "typo", maskType: 0, mode: 0, wrapMode: 0, showMask: false, frozen: false },
    params: {
      maskSize: 0.22, maskSides: 32, maskPix: 0.20, maskMove: 0.20, inject: 0.06,
      strength: 0.88, steps: 10, angleDeg: 90, threshMin: 0.14, threshMax: 0.92, scaleDiv: 16,
      scrollX: 0, scrollY: 0, zoom: 1.0, rotate: 0, returnAmt: 0, decay: 0,
    },
  },
]

export const DEFAULT_DERIVA_CONFIG = {
  preset: "chaos-portal",
  seed: "chaos",
  maskType: 1,
  mode: 0,
  wrapMode: 0,
  showMask: false,
  frozen: false,
}

export const DERIVA_PARAM_DEFS = [
  { name: "maskSize",  label: "Máscara · Abertura",   min: 0.02,   max: 0.85,  step: 0.01,   value: 0.22   },
  { name: "maskSides", label: "Máscara · Lados",      min: 3,      max: 32,    step: 1,      value: 32     },
  { name: "maskPix",   label: "Máscara · Pixelate",   min: 0.0,    max: 1.0,   step: 0.02,   value: 0.58   },
  { name: "maskMove",  label: "Máscara · Órbita",     min: 0.0,    max: 1.0,   step: 0.02,   value: 0.45   },
  { name: "inject",    label: "Máscara · Carimbo",    min: 0.0,    max: 1.0,   step: 0.02,   value: 0.92   },
  { name: "strength",  label: "Desloc. · Força",      min: 0.0,    max: 1.0,   step: 0.01,   value: 0.80   },
  { name: "steps",     label: "Desloc. · Passadas",   min: 1,      max: 14,    step: 1,      value: 9      },
  { name: "angleDeg",  label: "Desloc. · Ângulo (°)", min: -180,   max: 180,   step: 1,      value: 90     },
  { name: "threshMin", label: "Limiar Mínimo",        min: 0.0,    max: 0.9,   step: 0.01,   value: 0.08   },
  { name: "threshMax", label: "Limiar Máximo",        min: 0.1,    max: 1.0,   step: 0.01,   value: 0.96   },
  { name: "scaleDiv",  label: "Escala / Faixas",      min: 2,      max: 48,    step: 1,      value: 16     },
  { name: "scrollX",   label: "Global · Scroll X",    min: -0.02,  max: 0.02,  step: 0.0005, value: 0.002  },
  { name: "scrollY",   label: "Global · Scroll Y",    min: -0.02,  max: 0.02,  step: 0.0005, value: -0.0025},
  { name: "zoom",      label: "Global · Zoom",        min: 0.97,   max: 1.03,  step: 0.001,  value: 1.005  },
  { name: "rotate",    label: "Global · Rotação",     min: -0.03,  max: 0.03,  step: 0.0005, value: 0.003  },
  { name: "returnAmt", label: "Retorno Elástico",     min: 0.0,    max: 0.35,  step: 0.005,  value: 0.0    },
  { name: "decay",     label: "Decaimento Rastro",    min: 0.0,    max: 0.08,  step: 0.002,  value: 0.0    },
]

const DERIVA_STEP_FRAG = /* glsl */ `
precision highp float;
uniform sampler2D uStatePrev;
uniform sampler2D uOrigin;
uniform vec2 uRes;
uniform float uTime;
uniform float uBeat;
uniform int uMode;
uniform int uStepParity;
uniform int uIsFirstSub;
uniform float uStrength;
uniform float uAngle;
uniform float uThreshMin;
uniform float uThreshMax;
uniform float uScaleDiv;
uniform vec2 uScroll;
uniform float uZoom;
uniform float uRotate;
uniform int uWrapMode;
uniform int uMaskType;
uniform float uMaskSize;
uniform float uMaskSides;
uniform float uMaskPix;
uniform float uMaskMove;
uniform float uInject;
uniform float uReturn;
uniform float uDecay;
varying vec2 vUv;

const float PI = 3.14159265359;
const float TAU = 6.28318530718;

float luma(vec3 c) { return dot(c, vec3(0.299, 0.587, 0.114)); }

float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
    mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x),
    f.y
  );
}

vec3 hueShift(vec3 col, float angle) {
  const vec3 k = vec3(0.57735);
  float c = cos(angle);
  return col * c + cross(k, col) * sin(angle) + k * dot(k, col) * (1.0 - c);
}

bool outOfEdge(vec2 u) {
  return u.x < 0.0 || u.x > 1.0 || u.y < 0.0 || u.y > 1.0;
}

vec2 wrapUv(vec2 u) {
  if (uWrapMode == 0) return fract(u);
  if (uWrapMode == 1) {
    vec2 m = mod(u, 2.0);
    return mix(m, 2.0 - m, step(1.0, m));
  }
  return clamp(u, 0.0005, 0.9995);
}

vec4 sampleState(vec2 u) {
  if (uWrapMode == 2 && outOfEdge(u)) return vec4(0.0);
  return texture2D(uStatePrev, wrapUv(u));
}

float hydraShapeMask(vec2 uv, vec2 center, float radius, float sides, float pixAmt, float seedOff) {
  float asp = uRes.x / max(1.0, uRes.y);
  vec2 p = (uv - center) * vec2(asp, 1.0);
  if (pixAmt > 0.01) {
    float cells = mix(96.0, 14.0, pixAmt);
    vec2 q = floor(uv * cells) / cells;
    float n1 = noise(q * 6.5 + vec2(uTime * 0.45 + seedOff, -uTime * 0.32));
    float n2 = noise(q * 6.5 + vec2(-uTime * 0.38, uTime * 0.51 + seedOff));
    p += (vec2(n1, n2) - 0.5) * pixAmt * 0.42;
  }
  float a = atan(p.y, p.x) + PI;
  float r = TAU / max(3.0, sides);
  float d = cos(floor(0.5 + a / r) * r - a) * length(p);
  return 1.0 - smoothstep(radius - 0.008, radius + 0.008, d);
}

vec2 evalPopulationMask(vec2 uv) {
  float pulse = 1.0 + uBeat * 0.55;
  if (uMaskType == 0) {
    return vec2(uInject * 0.12, 0.0);
  }
  if (uMaskType == 1) {
    vec2 ctr = vec2(
      0.5 + sin(uTime * 0.85) * 0.24 * uMaskMove,
      0.5 + cos(uTime * 0.63) * 0.20 * uMaskMove
    );
    float rad = max(0.015, uMaskSize * (0.72 + 0.35 * sin(uTime * 1.4)) * pulse);
    float m = hydraShapeMask(uv, ctr, rad, uMaskSides, uMaskPix, 0.0);
    return vec2(m, 0.0);
  }
  if (uMaskType == 2) {
    float bestM = 0.0;
    float bestHue = 0.0;
    for (int i = 0; i < 5; i++) {
      float fi = float(i);
      float ang = uTime * (0.35 + fi * 0.14) * (0.3 + uMaskMove) + fi * 1.2566;
      float orbit = (0.14 + fi * 0.065) * (0.35 + uMaskMove);
      vec2 ctr = vec2(0.5 + cos(ang) * orbit, 0.5 + sin(ang * 1.3) * orbit * 0.8);
      float rad = max(0.012, uMaskSize * (0.42 + 0.28 * sin(uTime * (1.2 + fi * 0.4) + fi)) * pulse);
      float sides = (i == 4) ? 4.0 : uMaskSides;
      float m = hydraShapeMask(uv, ctr, rad, sides, uMaskPix, fi * 7.3);
      if (m > bestM) {
        bestM = m;
        bestHue = fi * 0.55;
      }
    }
    return vec2(bestM, bestHue);
  }
  if (uMaskType == 3) {
    vec2 dir = vec2(cos(uAngle + PI * 0.5), sin(uAngle + PI * 0.5));
    float pos = 0.5 + sin(uTime * (0.45 + uMaskMove * 1.1)) * 0.38 * uMaskMove;
    float proj = dot(uv - 0.5, dir) + 0.5;
    float jitter = uMaskPix > 0.01
      ? (noise(floor(uv * mix(80.0, 16.0, uMaskPix)) * 0.25 + uTime) - 0.5) * uMaskPix * 0.18
      : 0.0;
    float halfW = max(0.006, uMaskSize * 0.18 * pulse);
    float m = 1.0 - smoothstep(halfW - 0.004, halfW + 0.004, abs(proj + jitter - pos));
    return vec2(m, 0.0);
  }
  if (uMaskType == 4) {
    float cells = mix(56.0, 10.0, uMaskPix);
    vec2 q = floor(uv * cells) / cells;
    float n = noise(q * (5.0 + uMaskSides * 0.25) + vec2(uTime * (0.25 + uMaskMove * 0.8), -uTime * 0.2));
    float cut = clamp(1.0 - uMaskSize * 1.05 * pulse, 0.12, 0.96);
    float m = smoothstep(cut, cut + 0.03, n);
    return vec2(m, 0.0);
  }
  return vec2(0.0);
}

void main() {
  vec2 texel = 1.0 / max(vec2(1.0), uRes);
  vec2 dir = vec2(cos(uAngle), sin(uAngle));
  vec2 uv = vUv;

  if (uIsFirstSub == 1) {
    vec2 p = uv - 0.5;
    float effZoom = uReturn > 0.01 ? mix(uZoom, 0.988, clamp(uReturn * 4.0, 0.0, 1.0)) : uZoom;
    p /= max(0.5, effZoom);
    if (abs(uRotate) > 0.00001) {
      float ca = cos(-uRotate), sa = sin(-uRotate);
      p = mat2(ca, -sa, sa, ca) * p;
    }
    uv = p + 0.5 - uScroll;
  }

  vec4 res = sampleState(uv);

  if (uMode == 0 && uStrength > 0.02) {
    vec2 stepDir = vec2(
      abs(dir.x) > 0.38 ? sign(dir.x) : 0.0,
      abs(dir.y) > 0.38 ? sign(dir.y) : 0.0
    );
    if (length(stepDir) < 0.5) stepDir = vec2(0.0, 1.0);
    vec2 px = floor(vUv * uRes);
    float axisCoord = (abs(stepDir.x) > 0.5 && abs(stepDir.y) < 0.5)
      ? px.x
      : ((abs(stepDir.y) > 0.5 && abs(stepDir.x) < 0.5) ? px.y : (px.x + px.y));
    float isSecond = mod(axisCoord + float(uStepParity), 2.0);
    vec2 nUv = uv + (isSecond < 0.5 ? stepDir : -stepDir) * texel;
    vec4 nbr = sampleState(nUv);

    float lSelf = luma(res.rgb) * res.a;
    float lNbr  = luma(nbr.rgb) * nbr.a;
    bool activePair = (res.a > 0.05 || nbr.a > 0.05);
    bool inRange = (lSelf <= uThreshMax && lNbr <= uThreshMax) &&
                   (max(lSelf, lNbr) >= uThreshMin);
    if (activePair && inRange) {
      bool swap = (isSecond < 0.5) ? (lSelf > lNbr) : (lSelf < lNbr);
      if (swap) res = nbr;
    }
  } else if (uMode == 1 && uStrength > 0.01) {
    vec4 probe = sampleState(uv - dir * texel * 2.0);
    float lum = luma(probe.rgb) * probe.a;
    float inBand = step(uThreshMin, lum) * step(lum, uThreshMax);
    float spd = mix(0.35, 3.2, lum) * inBand * uStrength;
    float wob = (noise(vec2(vUv.x * uScaleDiv * 1.4, uTime * 0.4)) - 0.5) * 0.6;
    vec2 shift = (dir * spd + vec2(-dir.y, dir.x) * wob * inBand * uStrength) * texel * 1.6;
    vec4 melted = sampleState(uv - shift);
    if (melted.a > 0.02 || res.a > 0.02) res = melted;
  } else if (uMode == 2 && uStrength > 0.01) {
    float bandIdx = floor(dot(vUv, vec2(-dir.y, dir.x)) * uScaleDiv + 40.0);
    float rnd = hash(vec2(bandIdx, floor(uScaleDiv)));
    float sgn = rnd > 0.5 ? 1.0 : -1.0;
    float spd = (0.4 + rnd * 2.1) * sgn * uStrength;
    res = sampleState(uv - dir * spd * texel * 2.2);
  } else if (uMode == 3 && uStrength > 0.01) {
    float lum = luma(res.rgb) * res.a;
    float w1 = sin(vUv.y * uScaleDiv * 2.0 + uTime * 1.5 + lum * 6.2831);
    float w2 = cos(vUv.x * uScaleDiv * 1.8 - uTime * 1.2 + res.r * 5.0);
    vec2 shift = (vec2(w1, w2) * 0.8 + dir * (0.4 + lum)) * uStrength * texel * 2.2;
    res = sampleState(uv - shift);
  } else if (uMode == 4 && uStrength > 0.01) {
    vec4 sU = sampleState(uv - dir * texel);
    float g = hash(floor(vUv * uRes) + fract(uTime * 19.0));
    float slip = step(1.0 - uStrength * 0.85, g);
    if (sU.a > 0.1 && (res.a < 0.1 || luma(sU.rgb) > luma(res.rgb) + uThreshMin * 0.35)) {
      if (slip > 0.5) res = sU;
    }
  } else if (uMode == 5 && uStrength > 0.01) {
    vec2 np = vUv * (uScaleDiv * 0.32) + vec2(uTime * 0.16, -uTime * 0.12);
    float eps = 0.04;
    float n1 = noise(np + vec2(0.0, eps)) - noise(np - vec2(0.0, eps));
    float n2 = noise(np + vec2(eps, 0.0)) - noise(np - vec2(eps, 0.0));
    vec2 curl = vec2(n1, -n2) / (2.0 * eps);
    res = sampleState(uv - (curl * 0.8 + dir * 0.25) * uStrength * texel * 2.4);
  }

  if (uIsFirstSub == 1) {
    if (uDecay > 0.0005) {
      res.rgb *= (1.0 - uDecay);
      res.a *= (1.0 - uDecay * 0.65);
    }

    if (uReturn > 0.001) {
      vec4 origSample = texture2D(uOrigin, vUv);
      vec2 mInfo = evalPopulationMask(vUv);
      vec4 targetHome = (uMaskType == 0)
        ? vec4(origSample.rgb, 1.0)
        : mix(vec4(0.0, 0.0, 0.0, 0.0), vec4(origSample.rgb, 1.0), mInfo.x);
      res = mix(res, targetHome, clamp(uReturn * 0.75, 0.0, 1.0));
    }

    vec2 mInfo = evalPopulationMask(vUv);
    float stamp = clamp(mInfo.x * uInject, 0.0, 1.0);
    if (stamp > 0.001) {
      vec3 srcCol = texture2D(uOrigin, vUv).rgb;
      if (abs(mInfo.y) > 0.01) srcCol = clamp(hueShift(srcCol, mInfo.y), 0.0, 1.0);
      res = mix(res, vec4(srcCol, 1.0), stamp);
    }
  }

  gl_FragColor = res;
}
`

const DERIVA_DISPLAY_FRAG = /* glsl */ `
precision highp float;
uniform sampler2D uState;
uniform vec2 uRes;
uniform float uTime;
uniform float uBeat;
uniform int uMaskType;
uniform float uMaskSize;
uniform float uMaskSides;
uniform float uMaskPix;
uniform float uMaskMove;
uniform int uShowMask;
varying vec2 vUv;

const float PI = 3.14159265359;
const float TAU = 6.28318530718;

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
    mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x),
    f.y
  );
}

float maskOutline(vec2 uv) {
  if (uMaskType != 1) return 0.0;
  float asp = uRes.x / max(1.0, uRes.y);
  float pulse = 1.0 + uBeat * 0.55;
  vec2 ctr = vec2(
    0.5 + sin(uTime * 0.85) * 0.24 * uMaskMove,
    0.5 + cos(uTime * 0.63) * 0.20 * uMaskMove
  );
  vec2 p = (uv - ctr) * vec2(asp, 1.0);
  if (uMaskPix > 0.01) {
    float cells = mix(96.0, 14.0, uMaskPix);
    vec2 q = floor(uv * cells) / cells;
    p += (vec2(
      noise(q * 6.5 + vec2(uTime * 0.45, -uTime * 0.32)),
      noise(q * 6.5 + vec2(-uTime * 0.38, uTime * 0.51))
    ) - 0.5) * uMaskPix * 0.42;
  }
  float a = atan(p.y, p.x) + PI;
  float r = TAU / max(3.0, uMaskSides);
  float d = cos(floor(0.5 + a / r) * r - a) * length(p);
  float rad = max(0.015, uMaskSize * (0.72 + 0.35 * sin(uTime * 1.4)) * pulse);
  return 1.0 - smoothstep(0.004, 0.013, abs(d - rad));
}

void main() {
  vec4 s = texture2D(uState, vUv);
  vec3 col = s.rgb;
  float alpha = s.a;
  if (uShowMask == 1 && uMaskType == 1) {
    float edge = maskOutline(vUv);
    if (edge > 0.01) {
      col = mix(col, vec3(0.875, 0.69, 0.416), edge * 0.88);
      alpha = max(alpha, edge * 0.88);
    }
  }
  gl_FragColor = vec4(col, alpha);
}
`

const DERIVA_COPY_FRAG = /* glsl */ `
precision highp float;
uniform sampler2D uOrigin;
varying vec2 vUv;
void main() {
  vec4 c = texture2D(uOrigin, vUv);
  gl_FragColor = vec4(c.rgb, 1.0);
}
`

function makeStateTarget(w, h) {
  return new THREE.WebGLRenderTarget(Math.max(64, w), Math.max(64, h), {
    type: THREE.UnsignedByteType,
    format: THREE.RGBAFormat,
    minFilter: THREE.NearestFilter,
    magFilter: THREE.NearestFilter,
    wrapS: THREE.ClampToEdgeWrapping,
    wrapT: THREE.ClampToEdgeWrapping,
    depthBuffer: false,
    stencilBuffer: false,
    generateMipmaps: false,
  })
}

function makeDummyTex() {
  const tex = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1)
  tex.needsUpdate = true
  return tex
}

export function normalizeDerivaConfig(raw = {}) {
  const cfg = raw && typeof raw === "object" ? raw : {}
  const validSeeds = new Set(DERIVA_SEEDS.map(s => s.id))
  const modeNum = Number(cfg.mode)
  const maskNum = Number(cfg.maskType)
  const wrapNum = Number(cfg.wrapMode)
  return {
    preset: typeof cfg.preset === "string" ? cfg.preset : DEFAULT_DERIVA_CONFIG.preset,
    seed: validSeeds.has(cfg.seed) ? cfg.seed : DEFAULT_DERIVA_CONFIG.seed,
    mode: Number.isFinite(modeNum) ? Math.max(0, Math.min(5, Math.round(modeNum))) : DEFAULT_DERIVA_CONFIG.mode,
    maskType: Number.isFinite(maskNum) ? Math.max(0, Math.min(5, Math.round(maskNum))) : DEFAULT_DERIVA_CONFIG.maskType,
    wrapMode: Number.isFinite(wrapNum) ? Math.max(0, Math.min(2, Math.round(wrapNum))) : DEFAULT_DERIVA_CONFIG.wrapMode,
    showMask: Boolean(cfg.showMask),
    frozen: Boolean(cfg.frozen),
  }
}

export function createDerivaRunner({
  signalBus = null,
  audioHub = null,
  cameraAdapter = null,
  width = 960,
  height = 540,
} = {}) {
  const fsCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1)
  const dummyTex = makeDummyTex()

  let simW = Math.max(64, Math.min(1280, Math.round(width)))
  let simH = Math.max(64, Math.min(720, Math.round(height)))
  let stateA = null
  let stateB = null
  let stepMat = null
  let stepScene = null
  let displayMat = null
  let displayScene = null
  let copyMat = null
  let copyScene = null
  let quadGeo = null
  let initialized = false
  let pendingClear = true
  let pendingStampFull = false
  let paritySeq = 0
  let lastStaticSeedDrawn = ""

  const config = { ...DEFAULT_DERIVA_CONFIG }
  const paramValues = {}
  for (const def of DERIVA_PARAM_DEFS) paramValues[def.name] = def.value

  // Procedural 2D seed canvas (for chaos / editorial / brutalist / typo / rings)
  const seedW = 960
  const seedH = 540
  let seedCanvas = null
  let seedCtx = null
  let seedTex = null

  function ensureSeedCanvas() {
    if (seedTex) return true
    if (typeof document === "undefined") return false
    seedCanvas = document.createElement("canvas")
    seedCanvas.width = seedW
    seedCanvas.height = seedH
    seedCtx = seedCanvas.getContext("2d")
    seedTex = new THREE.CanvasTexture(seedCanvas)
    seedTex.minFilter = THREE.LinearFilter
    seedTex.magFilter = THREE.LinearFilter
    seedTex.generateMipmaps = false
    return true
  }

  function registerParams() {
    if (!signalBus) return
    for (const def of DERIVA_PARAM_DEFS) {
      signalBus.param(def.name, {
        label: def.label,
        min: def.min,
        max: def.max,
        step: def.step,
        value: paramValues[def.name] ?? def.value,
      })
    }
  }

  function pVal(name, fallback) {
    if (signalBus) return signalBus.paramVal(name, paramValues[name] ?? fallback)
    return paramValues[name] ?? fallback
  }

  function drawProceduralSeed(seedId, tSec) {
    if (!ensureSeedCanvas() || !seedCtx) return
    const W = seedW
    const H = seedH
    const ctx = seedCtx

    if (seedId === "chaos") {
      ctx.fillStyle = "#090807"
      ctx.fillRect(0, 0, W, H)
      for (let i = 0; i < 24; i++) {
        const y = (i / 24) * H
        const wave = Math.sin(tSec * 2.2 + i * 0.5) * 45
        const h = (i * 19 + tSec * 48) % 360
        ctx.fillStyle = i % 4 === 0 ? "#ede7dc" : `hsl(${h}, 82%, 54%)`
        ctx.beginPath()
        ctx.moveTo(0, y + wave)
        for (let x = 0; x <= W; x += 64) {
          ctx.lineTo(x, y + Math.sin(x * 0.012 + tSec * 2.4 + i * 0.6) * 28 + wave * 0.5)
        }
        ctx.lineTo(W, y + 36)
        ctx.lineTo(0, y + 36)
        ctx.closePath()
        ctx.fill()
      }
      seedTex.needsUpdate = true
      lastStaticSeedDrawn = ""
      return
    }

    if (lastStaticSeedDrawn === seedId) return
    lastStaticSeedDrawn = seedId

    if (seedId === "editorial") {
      const g = ctx.createLinearGradient(0, 0, 0, H)
      g.addColorStop(0, "#101420")
      g.addColorStop(0.32, "#2d3f6b")
      g.addColorStop(0.56, "#d9624c")
      g.addColorStop(0.76, "#dfb06a")
      g.addColorStop(1, "#12100e")
      ctx.fillStyle = g
      ctx.fillRect(0, 0, W, H)
      ctx.fillStyle = "#f5efe6"
      ctx.beginPath()
      ctx.arc(W * 0.5, H * 0.36, 94, 0, Math.PI * 2)
      ctx.fill()
      ctx.fillStyle = "#ede7dc"
      ctx.fillRect(W * 0.16, H * 0.22, 40, 260)
      ctx.fillStyle = "#789cf5"
      ctx.fillRect(W * 0.78, H * 0.18, 52, 290)
    } else if (seedId === "brutalist") {
      ctx.fillStyle = "#141210"
      ctx.fillRect(0, 0, W, H)
      const cols = ["#ede7dc", "#dfb06a", "#d9624c", "#789cf5", "#2a2621", "#f4efe6"]
      for (let gy = 0; gy < 6; gy++) {
        for (let gx = 0; gx < 10; gx++) {
          ctx.fillStyle = cols[(gx * 7 + gy * 13) % cols.length]
          ctx.fillRect(gx * (W / 10) + 6, gy * (H / 6) + 6, W / 10 - 12, H / 6 - 12)
        }
      }
    } else if (seedId === "typo") {
      ctx.fillStyle = "#100e0c"
      ctx.fillRect(0, 0, W, H)
      ctx.fillStyle = "#d9624c"
      ctx.fillRect(70, 95, W - 140, 14)
      ctx.fillStyle = "#dfb06a"
      ctx.fillRect(70, H - 110, W - 140, 14)
      ctx.font = "700 132px Georgia, serif"
      ctx.textAlign = "center"
      ctx.textBaseline = "middle"
      ctx.fillStyle = "#ede7dc"
      ctx.fillText("DERIVA", W * 0.5, H * 0.42)
      ctx.font = "700 44px monospace"
      ctx.fillStyle = "#789cf5"
      ctx.fillText("MAQUINARIO · PIXEL DRIFT", W * 0.5, H * 0.64)
    } else {
      ctx.fillStyle = "#0c0a09"
      ctx.fillRect(0, 0, W, H)
      for (let r = 14; r >= 1; r--) {
        ctx.fillStyle = r % 3 === 0 ? "#dfb06a" : r % 3 === 1 ? "#d9624c" : "#181512"
        ctx.beginPath()
        ctx.arc(W * 0.5, H * 0.5, r * 30, 0, Math.PI * 2)
        ctx.fill()
      }
    }
    seedTex.needsUpdate = true
  }

  function resolveOriginTexture(tSec, baseTex) {
    if (config.seed === "below" && baseTex) {
      return baseTex
    }
    if (config.seed === "camera" && cameraAdapter && cameraAdapter.texture) {
      return cameraAdapter.texture
    }
    const fallbackSeed = config.seed === "below" || config.seed === "camera" ? "chaos" : config.seed
    drawProceduralSeed(fallbackSeed, tSec)
    return seedTex || dummyTex
  }

  function initGpu(w, h) {
    if (initialized) return
    initialized = true
    simW = Math.max(64, Math.min(1280, Math.round(w || simW)))
    simH = Math.max(64, Math.min(720, Math.round(h || simH)))

    stateA = makeStateTarget(simW, simH)
    stateB = makeStateTarget(simW, simH)
    quadGeo = new THREE.PlaneGeometry(2, 2)

    stepMat = new THREE.ShaderMaterial({
      vertexShader: DERIVA_QUAD_VS,
      fragmentShader: DERIVA_STEP_FRAG,
      uniforms: {
        uStatePrev:  { value: dummyTex },
        uOrigin:     { value: dummyTex },
        uRes:        { value: new THREE.Vector2(simW, simH) },
        uTime:       { value: 0 },
        uBeat:       { value: 0 },
        uMode:       { value: 0 },
        uStepParity: { value: 0 },
        uIsFirstSub: { value: 1 },
        uStrength:   { value: 0.8 },
        uAngle:      { value: Math.PI * 0.5 },
        uThreshMin:  { value: 0.08 },
        uThreshMax:  { value: 0.96 },
        uScaleDiv:   { value: 16 },
        uScroll:     { value: new THREE.Vector2(0.002, -0.0025) },
        uZoom:       { value: 1.005 },
        uRotate:     { value: 0.003 },
        uWrapMode:   { value: 0 },
        uMaskType:   { value: 1 },
        uMaskSize:   { value: 0.22 },
        uMaskSides:  { value: 32 },
        uMaskPix:    { value: 0.58 },
        uMaskMove:   { value: 0.45 },
        uInject:     { value: 0.92 },
        uReturn:     { value: 0.0 },
        uDecay:      { value: 0.0 },
      },
      depthTest: false,
      depthWrite: false,
    })
    stepScene = new THREE.Scene()
    stepScene.add(new THREE.Mesh(quadGeo, stepMat))

    displayMat = new THREE.ShaderMaterial({
      vertexShader: DERIVA_QUAD_VS,
      fragmentShader: DERIVA_DISPLAY_FRAG,
      uniforms: {
        uState:     { value: dummyTex },
        uRes:       { value: new THREE.Vector2(simW, simH) },
        uTime:      { value: 0 },
        uBeat:      { value: 0 },
        uMaskType:  { value: 1 },
        uMaskSize:  { value: 0.22 },
        uMaskSides: { value: 32 },
        uMaskPix:   { value: 0.58 },
        uMaskMove:  { value: 0.45 },
        uShowMask:  { value: 0 },
      },
      depthTest: false,
      depthWrite: false,
    })
    displayScene = new THREE.Scene()
    displayScene.add(new THREE.Mesh(quadGeo, displayMat))

    copyMat = new THREE.ShaderMaterial({
      vertexShader: DERIVA_QUAD_VS,
      fragmentShader: DERIVA_COPY_FRAG,
      uniforms: { uOrigin: { value: dummyTex } },
      depthTest: false,
      depthWrite: false,
    })
    copyScene = new THREE.Scene()
    copyScene.add(new THREE.Mesh(quadGeo, copyMat))
  }

  function clearInternal(renderer) {
    if (!renderer || !stateA || !stateB) return
    const prevColor = new THREE.Color()
    renderer.getClearColor(prevColor)
    const prevAlpha = renderer.getClearAlpha()
    renderer.setClearColor(0x000000, 0)
    renderer.setRenderTarget(stateA)
    renderer.clear()
    renderer.setRenderTarget(stateB)
    renderer.clear()
    renderer.setClearColor(prevColor, prevAlpha)
  }

  function stampFullInternal(renderer, originTex) {
    if (!renderer || !stateA || !stateB || !copyMat) return
    copyMat.uniforms.uOrigin.value = originTex || dummyTex
    renderer.setRenderTarget(stateA)
    renderer.render(copyScene, fsCam)
    renderer.setRenderTarget(stateB)
    renderer.render(copyScene, fsCam)
  }

  function resizeIfNeeded(w, h) {
    const nw = Math.max(64, Math.min(1280, Math.round(w || simW)))
    const nh = Math.max(64, Math.min(720, Math.round(h || simH)))
    if (nw === simW && nh === simH) return
    simW = nw
    simH = nh
    if (stateA) stateA.dispose()
    if (stateB) stateB.dispose()
    stateA = makeStateTarget(simW, simH)
    stateB = makeStateTarget(simW, simH)
    pendingClear = config.maskType !== 0
    pendingStampFull = config.maskType === 0
  }

  function applyConfig(patch = {}, opts = {}) {
    const next = normalizeDerivaConfig({ ...config, ...patch })
    const maskChangedToFull = next.maskType === 0 && config.maskType !== 0
    Object.assign(config, next)
    if (opts.clear || patch.clear) {
      pendingClear = true
      pendingStampFull = false
    } else if (maskChangedToFull || opts.stampFull) {
      pendingStampFull = true
      pendingClear = false
    }
    return { ...config }
  }

  function applyPreset(presetId) {
    const found = DERIVA_PRESETS.find(p => p.id === presetId) || DERIVA_PRESETS[0]
    Object.assign(config, normalizeDerivaConfig({ ...found.config, preset: found.id }))
    for (const [k, v] of Object.entries(found.params || {})) {
      paramValues[k] = v
      if (signalBus) signalBus.setSceneParamValue(k, v)
    }
    pendingClear = config.maskType !== 0
    pendingStampFull = config.maskType === 0
    return { config: { ...config }, params: { ...found.params } }
  }

  function requestClear() {
    pendingClear = true
    pendingStampFull = false
  }

  function requestStampFull() {
    pendingStampFull = true
    pendingClear = false
  }

  function stepAndRender(renderer, outRT, dtMs = 16.67, timeSec = 0, baseTex = null) {
    if (!renderer || !outRT) return
    const targetW = outRT.width || simW
    const targetH = outRT.height || simH
    if (!initialized) {
      initGpu(targetW, targetH)
      pendingClear = config.maskType !== 0
      pendingStampFull = config.maskType === 0
    } else {
      resizeIfNeeded(targetW, targetH)
    }

    const originTex = resolveOriginTexture(timeSec, baseTex)

    if (pendingClear) {
      pendingClear = false
      clearInternal(renderer)
    }
    if (pendingStampFull) {
      pendingStampFull = false
      stampFullInternal(renderer, originTex)
    }

    // Live audio beat impulse if audio is active
    let beat = 0
    if (audioHub && audioHub.hydraAudio && Array.isArray(audioHub.hydraAudio.fft)) {
      const f0 = Number(audioHub.hydraAudio.fft[0]) || 0
      beat = Math.max(0, Math.min(1.2, f0 * 0.45))
    }

    const maskSize  = pVal("maskSize",  0.22)
    const maskSides = pVal("maskSides", 32)
    const maskPix   = pVal("maskPix",   0.58)
    const maskMove  = pVal("maskMove",  0.45)
    const inject    = pVal("inject",    0.92)
    const strength  = pVal("strength",  0.80)
    const stepsRaw  = Math.round(pVal("steps", 8))
    const angleRad  = (pVal("angleDeg", 90) * Math.PI) / 180
    const threshMin = pVal("threshMin", 0.08)
    const threshMax = pVal("threshMax", 0.96)
    const scaleDiv  = pVal("scaleDiv",  16)
    const scrollX   = pVal("scrollX",   0.002)
    const scrollY   = pVal("scrollY",   -0.0025)
    const zoom      = pVal("zoom",      1.005)
    const rotate    = pVal("rotate",    0.003)
    const returnAmt = pVal("returnAmt", 0.0)
    const decay     = pVal("decay",     0.0)

    if (!config.frozen) {
      const u = stepMat.uniforms
      u.uOrigin.value = originTex
      u.uRes.value.set(simW, simH)
      u.uTime.value = timeSec
      u.uBeat.value = beat
      u.uMode.value = config.mode
      u.uStrength.value = strength
      u.uAngle.value = angleRad
      u.uThreshMin.value = threshMin
      u.uThreshMax.value = threshMax
      u.uScaleDiv.value = scaleDiv
      u.uScroll.value.set(scrollX, scrollY)
      u.uZoom.value = zoom
      u.uRotate.value = rotate
      u.uWrapMode.value = config.wrapMode
      u.uMaskType.value = config.maskType
      u.uMaskSize.value = maskSize
      u.uMaskSides.value = maskSides
      u.uMaskPix.value = maskPix
      u.uMaskMove.value = maskMove
      u.uInject.value = inject
      u.uReturn.value = returnAmt
      u.uDecay.value = decay

      const iters = config.mode === 0
        ? Math.max(1, Math.min(14, stepsRaw))
        : Math.max(1, Math.min(4, Math.ceil(stepsRaw / 3)))

      for (let s = 0; s < iters; s++) {
        u.uStatePrev.value = stateA.texture
        u.uStepParity.value = (paritySeq++) & 1
        u.uIsFirstSub.value = s === 0 ? 1 : 0
        renderer.setRenderTarget(stateB)
        renderer.render(stepScene, fsCam)
        const tmp = stateA
        stateA = stateB
        stateB = tmp
      }
    }

    // Blit stateA (+ optional mask contour HUD) to outRT with preserved alpha
    const du = displayMat.uniforms
    du.uState.value = stateA.texture
    du.uRes.value.set(simW, simH)
    du.uTime.value = timeSec
    du.uBeat.value = beat
    du.uMaskType.value = config.maskType
    du.uMaskSize.value = maskSize
    du.uMaskSides.value = maskSides
    du.uMaskPix.value = maskPix
    du.uMaskMove.value = maskMove
    du.uShowMask.value = config.showMask ? 1 : 0

    const prevColor = new THREE.Color()
    renderer.getClearColor(prevColor)
    const prevAlpha = renderer.getClearAlpha()
    renderer.setClearColor(0x000000, 0)
    renderer.setRenderTarget(outRT)
    renderer.clear()
    renderer.render(displayScene, fsCam)
    renderer.setClearColor(prevColor, prevAlpha)
  }

  function dispose() {
    try {
      if (stateA) stateA.dispose()
      if (stateB) stateB.dispose()
      if (stepMat) stepMat.dispose()
      if (displayMat) displayMat.dispose()
      if (copyMat) copyMat.dispose()
      if (quadGeo) quadGeo.dispose()
      if (seedTex) seedTex.dispose()
      dummyTex.dispose()
    } catch {}
    stateA = null
    stateB = null
    initialized = false
  }

  registerParams()

  return {
    getConfig: () => ({ ...config }),
    applyConfig,
    applyPreset,
    clear: requestClear,
    stampFull: requestStampFull,
    registerParams,
    stepAndRender,
    getRenderTargets: () => [stateA, stateB].filter(Boolean),
    dispose,
  }
}
