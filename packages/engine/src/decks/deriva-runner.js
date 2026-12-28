// ═══════════════════════════════════════════════════════════════════════════
// packages/engine/src/decks/deriva-runner.js
//
// Motor Generativo #5 do Maquinário: DERIVA (Deslocamento de Pixels + Máscara CHAOS)
//   - Inspirado em Kim Asendorf (ASDF Pixel Sort / Monogrid) + DNA CHAOS (máscaras
//     pixeladas que semeiam e populam o canvas do zero, frame a frame).
//   - Ping-Pong GPU (`stateA <-> stateB`) com `THREE.NearestFilter` (pixels 100%
//     nítidos mesmo após milhares de frames — zero borrão!).
//   - 10 Formas de Máscara (Portal, 5 Portais, Fenda Slit, Ilhas Ruído, Anel/Halo,
//     Cruz/Mira, Persiana/Grade, Estrela, Tela Cheia, Só Pincel).
//   - 6 Padrões de Movimento da Máscara (Órbita, Fixo X/Y, Varredura H/V, Espiral,
//     Errático) + Posição X/Y & Rotação movíveis sem conflito por Botão Direito /
//     Alt+Arrastar ou modo dedicado `⊕ Mover Máscara`!
//   - Controle amplo de Velocidade (`speed` 0.00×..4.00× + até 24 passadas GPU).
//   - Cor da Derivação (RGB / Color Picker + Original, Tingir, Duotone, Só Rastro).
//   - 23 parâmetros contínuos registrados no `SignalBus` → Click-to-Modulate
//     (Áudio FFT/BPM/LFO/ML), MIDI Learn (`+CC`), XY Morph Pad e Cues nativos!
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
  { id: 1, key: "portal",  label: "◎ Portal",     desc: "Polígono/círculo pixelado clássico (DNA CHAOS)." },
  { id: 2, key: "portals", label: "✦ 5 Portais",  desc: "5 janelas orbitando ao redor da âncora com desvio cromático." },
  { id: 6, key: "ring",    label: "◯ Anel / Halo",desc: "Borda oca — pixels escorrem para dentro e para fora!" },
  { id: 7, key: "cross",   label: "✚ Cruz / Mira",desc: "Duas faixas perpendiculares rotacionáveis (estética suíça)." },
  { id: 3, key: "slit",    label: "║ Fenda Slit", desc: "Fenda varredora que imprime fitas ao cruzar o canvas." },
  { id: 8, key: "blinds",  label: "▤ Persiana",   desc: "Múltiplas fendas paralelas que semeiam colunas inteiras." },
  { id: 9, key: "star",    label: "★ Estrela",    desc: "Estrela/flor geométrica de N pontas com borda pixelada." },
  { id: 4, key: "islands", label: "❖ Ilhas Ruído",desc: "Ilhas celulares pixeladas brotando em manchas." },
  { id: 0, key: "full",    label: "◻ Tela Cheia", desc: "Semeia toda a imagem e desloca o quadro inteiro." },
  { id: 5, key: "manual",  label: "✎ Só Pincel",  desc: "Sem auto-carimbo — pinte com o mouse ou evolua os pixels." },
]

export const DERIVA_MASK_PATHS = [
  { id: 0, key: "orbit",   label: "∞ Órbita",     desc: "Trajetória Lissajous suave ao redor de X/Y." },
  { id: 1, key: "fixed",   label: "⊕ Fixo (X/Y)", desc: "Ancorado exatamente na posição X/Y (ideal p/ mover com mouse)." },
  { id: 2, key: "sweep-h", label: "↔ Varre H",    desc: "Varredura horizontal contínua pela tela." },
  { id: 3, key: "sweep-v", label: "↕ Varre V",    desc: "Varredura vertical contínua pela tela." },
  { id: 4, key: "spiral",  label: "◎ Espiral",    desc: "Abre e fecha em espiral ao redor da âncora." },
  { id: 5, key: "drift",   label: "〰 Errático",  desc: "Deriva orgânica pseudo-aleatória contínua." },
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

export const DERIVA_MOUSE_MODES = [
  { id: 0, key: "push",   label: "↗ Empurrar",     desc: "Botão esquerdo empurra pixels · Botão direito/Alt move a máscara." },
  { id: 1, key: "stamp",  label: "✎ Carimbar",     desc: "Botão esquerdo pinta matéria nova · Botão direito/Alt move a máscara." },
  { id: 2, key: "return", label: "🧲 Retorno",     desc: "Botão esquerdo puxa pixels de volta à origem · Botão direito/Alt move máscara." },
  { id: 3, key: "erase",  label: "✕ Apagar",       desc: "Botão esquerdo escava vazio · Botão direito/Alt move a máscara." },
  { id: 4, key: "mask",   label: "⊕ Mover Máscara",desc: "Arraste com botão esquerdo p/ posicionar a máscara · Scroll muda abertura!" },
]

export const DERIVA_TINT_MODES = [
  { id: 0, key: "orig",    label: "Original",  desc: "Mantém as cores originais da fonte." },
  { id: 1, key: "tint",    label: "Tingir",    desc: "Coloriza toda a derivação com a cor RGB escolhida." },
  { id: 2, key: "duotone", label: "Duotone",   desc: "Mapeia sombras (cor fundo) e luzes (cor principal)." },
  { id: 3, key: "trail",   label: "Só Rastro", desc: "Pixels nascem originais e viram sua cor RGB conforme derivam!" },
]

export const DERIVA_PRESETS = [
  {
    id: "chaos-portal",
    label: "Portal CHAOS + Sort",
    config: { seed: "chaos", maskType: 1, maskPath: 0, mode: 0, wrapMode: 0, showMask: false, frozen: false, mouseMode: 0, tintMode: 0 },
    params: {
      speed: 1.0, maskSize: 0.22, maskSides: 32, maskPix: 0.58, maskMove: 0.45, maskX: 0, maskY: 0, maskRot: 0, inject: 0.92,
      strength: 0.80, steps: 9, angleDeg: 90, threshMin: 0.08, threshMax: 0.96, scaleDiv: 16,
      scrollX: 0.002, scrollY: -0.0025, zoom: 1.005, rotate: 0.003, returnAmt: 0, decay: 0,
      mouseRadius: 0.18, tintAmt: 0.0,
    },
  },
  {
    id: "below-portal",
    label: "Abaixo → Portal Sort",
    config: { seed: "below", maskType: 1, maskPath: 0, mode: 0, wrapMode: 0, showMask: false, frozen: false, mouseMode: 0, tintMode: 0 },
    params: {
      speed: 1.0, maskSize: 0.26, maskSides: 32, maskPix: 0.52, maskMove: 0.40, maskX: 0, maskY: 0, maskRot: 0, inject: 0.95,
      strength: 0.82, steps: 8, angleDeg: 90, threshMin: 0.06, threshMax: 0.96, scaleDiv: 16,
      scrollX: 0.0015, scrollY: -0.002, zoom: 1.004, rotate: 0.002, returnAmt: 0, decay: 0,
      mouseRadius: 0.18, tintAmt: 0.0,
    },
  },
  {
    id: "chaos-5layers",
    label: "5 Portais + Espiral",
    config: { seed: "chaos", maskType: 2, maskPath: 0, mode: 3, wrapMode: 0, showMask: false, frozen: false, mouseMode: 0, tintMode: 0 },
    params: {
      speed: 1.15, maskSize: 0.24, maskSides: 32, maskPix: 0.65, maskMove: 0.72, maskX: 0, maskY: 0, maskRot: 0, inject: 0.95,
      strength: 0.55, steps: 4, angleDeg: 45, threshMin: 0.08, threshMax: 0.96, scaleDiv: 16,
      scrollX: 0.0015, scrollY: 0.0015, zoom: 1.006, rotate: 0.005, returnAmt: 0, decay: 0,
      mouseRadius: 0.18, tintAmt: 0.0,
    },
  },
  {
    id: "halo-melt",
    label: "Anel Halo + Melt",
    config: { seed: "editorial", maskType: 6, maskPath: 4, mode: 1, wrapMode: 0, showMask: false, frozen: false, mouseMode: 0, tintMode: 0 },
    params: {
      speed: 1.2, maskSize: 0.28, maskSides: 32, maskPix: 0.35, maskMove: 0.50, maskX: 0, maskY: 0, maskRot: 0, inject: 0.94,
      strength: 0.82, steps: 6, angleDeg: 90, threshMin: 0.06, threshMax: 0.96, scaleDiv: 14,
      scrollX: 0, scrollY: -0.0015, zoom: 1.004, rotate: 0.002, returnAmt: 0, decay: 0,
      mouseRadius: 0.18, tintAmt: 0.0,
    },
  },
  {
    id: "cross-monogrid",
    label: "Cruz + Monogrid",
    config: { seed: "brutalist", maskType: 7, maskPath: 1, mode: 2, wrapMode: 0, showMask: false, frozen: false, mouseMode: 4, tintMode: 0 },
    params: {
      speed: 1.1, maskSize: 0.24, maskSides: 4, maskPix: 0.28, maskMove: 0.25, maskX: 0, maskY: 0, maskRot: 18, inject: 0.96,
      strength: 0.76, steps: 5, angleDeg: 0, threshMin: 0.08, threshMax: 0.96, scaleDiv: 18,
      scrollX: 0.002, scrollY: 0, zoom: 1.0, rotate: 0, returnAmt: 0, decay: 0,
      mouseRadius: 0.18, tintAmt: 0.0,
    },
  },
  {
    id: "blinds-sort",
    label: "Persiana + Sort",
    config: { seed: "typo", maskType: 8, maskPath: 2, mode: 0, wrapMode: 0, showMask: false, frozen: false, mouseMode: 0, tintMode: 0 },
    params: {
      speed: 1.3, maskSize: 0.26, maskSides: 12, maskPix: 0.22, maskMove: 0.60, maskX: 0, maskY: 0, maskRot: 0, inject: 0.92,
      strength: 0.85, steps: 10, angleDeg: 90, threshMin: 0.08, threshMax: 0.96, scaleDiv: 16,
      scrollX: 0.001, scrollY: -0.002, zoom: 1.0, rotate: 0, returnAmt: 0, decay: 0,
      mouseRadius: 0.18, tintAmt: 0.0,
    },
  },
  {
    id: "star-curl",
    label: "Estrela + Curl",
    config: { seed: "editorial", maskType: 9, maskPath: 0, mode: 5, wrapMode: 1, showMask: false, frozen: false, mouseMode: 0, tintMode: 0 },
    params: {
      speed: 1.05, maskSize: 0.30, maskSides: 6, maskPix: 0.42, maskMove: 0.55, maskX: 0, maskY: 0, maskRot: 0, inject: 0.92,
      strength: 0.82, steps: 5, angleDeg: 30, threshMin: 0.08, threshMax: 0.96, scaleDiv: 14,
      scrollX: 0, scrollY: 0, zoom: 1.004, rotate: 0.003, returnAmt: 0, decay: 0.004,
      mouseRadius: 0.18, tintAmt: 0.0,
    },
  },
  {
    id: "asendorf-full",
    label: "Asendorf Tela Cheia",
    config: { seed: "typo", maskType: 0, maskPath: 1, mode: 0, wrapMode: 0, showMask: false, frozen: false, mouseMode: 0, tintMode: 0 },
    params: {
      speed: 1.4, maskSize: 0.22, maskSides: 32, maskPix: 0.20, maskMove: 0.20, maskX: 0, maskY: 0, maskRot: 0, inject: 0.06,
      strength: 0.88, steps: 12, angleDeg: 90, threshMin: 0.14, threshMax: 0.92, scaleDiv: 16,
      scrollX: 0, scrollY: 0, zoom: 1.0, rotate: 0, returnAmt: 0, decay: 0,
      mouseRadius: 0.18, tintAmt: 0.0,
    },
  },
]

export const DEFAULT_DERIVA_CONFIG = {
  preset: "chaos-portal",
  seed: "chaos",
  maskType: 1,
  maskPath: 0,           // 0=Órbita, 1=Fixo X/Y, 2=Varre H, 3=Varre V, 4=Espiral, 5=Errático
  mode: 0,
  wrapMode: 0,
  showMask: false,
  frozen: false,
  mouseMode: 0,          // 0=Empurrar, 1=Carimbar, 2=Retorno Local, 3=Apagar, 4=Mover Máscara
  tintMode: 0,           // 0=Original, 1=Tingir RGB, 2=Duotone, 3=Só Rastro
  tintColor: "#dfb06a",
  tintBg: "#12100e",
}

export const DERIVA_PARAM_DEFS = [
  { name: "speed",       group: "drift",  label: "Velocidade Deriva",    min: 0.0,    max: 4.0,   step: 0.02,   value: 1.0    },
  { name: "strength",    group: "drift",  label: "Força Desloc.",        min: 0.0,    max: 1.0,   step: 0.01,   value: 0.80   },
  { name: "steps",       group: "drift",  label: "Passadas / Frame",     min: 1,      max: 24,    step: 1,      value: 9      },
  { name: "angleDeg",    group: "drift",  label: "Ângulo (°)",           min: -180,   max: 180,   step: 1,      value: 90     },
  { name: "threshMin",   group: "drift",  label: "Limiar Mínimo",        min: 0.0,    max: 0.9,   step: 0.01,   value: 0.08   },
  { name: "threshMax",   group: "drift",  label: "Limiar Máximo",        min: 0.1,    max: 1.0,   step: 0.01,   value: 0.96   },
  { name: "scaleDiv",    group: "drift",  label: "Escala / Faixas",      min: 2,      max: 48,    step: 1,      value: 16     },
  { name: "maskSize",    group: "mask",   label: "Máscara · Abertura",   min: 0.02,   max: 0.85,  step: 0.01,   value: 0.22   },
  { name: "maskX",       group: "mask",   label: "Máscara · Pos X",      min: -0.5,   max: 0.5,   step: 0.01,   value: 0.0    },
  { name: "maskY",       group: "mask",   label: "Máscara · Pos Y",      min: -0.5,   max: 0.5,   step: 0.01,   value: 0.0    },
  { name: "maskRot",     group: "mask",   label: "Máscara · Rotação (°)",min: -180,   max: 180,   step: 1,      value: 0      },
  { name: "maskSides",   group: "mask",   label: "Máscara · Lados/Pts",  min: 3,      max: 32,    step: 1,      value: 32     },
  { name: "maskPix",     group: "mask",   label: "Máscara · Pixelate",   min: 0.0,    max: 1.0,   step: 0.02,   value: 0.58   },
  { name: "maskMove",    group: "mask",   label: "Máscara · Amplitude",  min: 0.0,    max: 1.0,   step: 0.02,   value: 0.45   },
  { name: "inject",      group: "mask",   label: "Máscara · Carimbo",    min: 0.0,    max: 1.0,   step: 0.02,   value: 0.92   },
  { name: "scrollX",     group: "global", label: "Global · Scroll X",    min: -0.02,  max: 0.02,  step: 0.0005, value: 0.002  },
  { name: "scrollY",     group: "global", label: "Global · Scroll Y",    min: -0.02,  max: 0.02,  step: 0.0005, value: -0.0025},
  { name: "zoom",        group: "global", label: "Global · Zoom",        min: 0.97,   max: 1.03,  step: 0.001,  value: 1.005  },
  { name: "rotate",      group: "global", label: "Global · Rotação",     min: -0.03,  max: 0.03,  step: 0.0005, value: 0.003  },
  { name: "returnAmt",   group: "memory", label: "Retorno Elástico",     min: 0.0,    max: 0.35,  step: 0.005,  value: 0.0    },
  { name: "decay",       group: "memory", label: "Decaimento Rastro",    min: 0.0,    max: 0.08,  step: 0.002,  value: 0.0    },
  { name: "mouseRadius", group: "mouse",  label: "Mouse · Raio Pincel",  min: 0.04,   max: 0.55,  step: 0.01,   value: 0.18   },
  { name: "tintAmt",     group: "color",  label: "Cor · Intensidade",    min: 0.0,    max: 1.0,   step: 0.02,   value: 0.0    },
]

// Shared GLSL mask library used by BOTH Step pass and Display Contour HUD!
const MASK_GLSL_COMMON = /* glsl */ `
const float PI = 3.14159265359;
const float TAU = 6.28318530718;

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

vec2 rot2(vec2 p, float a) {
  float c = cos(a), s = sin(a);
  return vec2(p.x * c - p.y * s, p.x * s + p.y * c);
}

vec2 evalMaskAnchor() {
  vec2 base = vec2(0.5 + uMaskPos.x, 0.5 + uMaskPos.y);
  if (uMaskPath == 1 || uMaskMove < 0.001) return base;
  if (uMaskPath == 0) {
    return base + vec2(sin(uTime * 0.85) * 0.24, cos(uTime * 0.63) * 0.20) * uMaskMove;
  }
  if (uMaskPath == 2) {
    return base + vec2(sin(uTime * 0.92) * 0.36, 0.0) * uMaskMove;
  }
  if (uMaskPath == 3) {
    return base + vec2(0.0, sin(uTime * 0.92) * 0.32) * uMaskMove;
  }
  if (uMaskPath == 4) {
    float r = (0.06 + 0.26 * (0.5 + 0.5 * sin(uTime * 0.45))) * uMaskMove;
    return base + vec2(cos(uTime * 1.15), sin(uTime * 1.15)) * r;
  }
  // 5: Erratic smooth drift
  vec2 j = vec2(
    noise(vec2(uTime * 0.38, 1.7)) - 0.5,
    noise(vec2(3.1, uTime * 0.38)) - 0.5
  );
  return base + j * 0.68 * uMaskMove;
}

vec2 applyChaosPix(vec2 p, vec2 uv, float pixAmt, float seedOff) {
  if (pixAmt <= 0.01) return p;
  float cells = mix(96.0, 14.0, pixAmt);
  vec2 q = floor(uv * cells) / cells;
  float n1 = noise(q * 6.5 + vec2(uTime * 0.45 + seedOff, -uTime * 0.32));
  float n2 = noise(q * 6.5 + vec2(-uTime * 0.38, uTime * 0.51 + seedOff));
  return p + (vec2(n1, n2) - 0.5) * pixAmt * 0.42;
}

float polyDist(vec2 p, float sides) {
  float a = atan(p.y, p.x) + PI;
  float r = TAU / max(3.0, sides);
  return cos(floor(0.5 + a / r) * r - a) * length(p);
}

float hydraShapeMask(vec2 uv, vec2 center, float radius, float sides, float pixAmt, float rotRad, float seedOff) {
  float asp = uRes.x / max(1.0, uRes.y);
  vec2 p = (uv - center) * vec2(asp, 1.0);
  p = rot2(p, rotRad);
  p = applyChaosPix(p, uv, pixAmt, seedOff);
  float d = polyDist(p, sides);
  return 1.0 - smoothstep(radius - 0.008, radius + 0.008, d);
}

vec2 evalPopulationMask(vec2 uv) {
  float pulse = 1.0 + uBeat * 0.55;
  float asp = uRes.x / max(1.0, uRes.y);
  vec2 ctr = evalMaskAnchor();

  if (uMaskType == 0) {
    return vec2(uInject * 0.12, 0.0);
  }
  if (uMaskType == 1) {
    // 1 · Portal CHAOS
    float rad = max(0.015, uMaskSize * (0.76 + 0.28 * sin(uTime * 1.4)) * pulse);
    return vec2(hydraShapeMask(uv, ctr, rad, uMaskSides, uMaskPix, uMaskRot, 0.0), 0.0);
  }
  if (uMaskType == 2) {
    // 2 · 5 Portais orbitando ao redor da âncora
    float bestM = 0.0;
    float bestHue = 0.0;
    for (int i = 0; i < 5; i++) {
      float fi = float(i);
      float ang = uTime * (0.35 + fi * 0.14) * (0.3 + uMaskMove) + fi * 1.2566 + uMaskRot;
      float orbit = (0.14 + fi * 0.065) * (0.35 + uMaskMove);
      vec2 pCtr = ctr + vec2(cos(ang) * orbit, sin(ang * 1.3) * orbit * 0.8);
      float rad = max(0.012, uMaskSize * (0.42 + 0.28 * sin(uTime * (1.2 + fi * 0.4) + fi)) * pulse);
      float sides = (i == 4) ? 4.0 : uMaskSides;
      float m = hydraShapeMask(uv, pCtr, rad, sides, uMaskPix, uMaskRot, fi * 7.3);
      if (m > bestM) {
        bestM = m;
        bestHue = fi * 0.55;
      }
    }
    return vec2(bestM, bestHue);
  }
  if (uMaskType == 3) {
    // 3 · Fenda Slit-Scan
    float ang = uAngle + uMaskRot + PI * 0.5;
    vec2 dir = vec2(cos(ang), sin(ang));
    float proj = dot(uv - ctr, dir);
    float jitter = uMaskPix > 0.01
      ? (noise(floor(uv * mix(80.0, 16.0, uMaskPix)) * 0.25 + uTime) - 0.5) * uMaskPix * 0.18
      : 0.0;
    float halfW = max(0.006, uMaskSize * 0.18 * pulse);
    float m = 1.0 - smoothstep(halfW - 0.004, halfW + 0.004, abs(proj + jitter));
    return vec2(m, 0.0);
  }
  if (uMaskType == 4) {
    // 4 · Ilhas Celulares Pixeladas
    float cells = mix(56.0, 10.0, uMaskPix);
    vec2 shifted = uv - (ctr - 0.5);
    vec2 q = floor(shifted * cells) / cells;
    float n = noise(q * (5.0 + uMaskSides * 0.25) + vec2(uTime * (0.25 + uMaskMove * 0.8), -uTime * 0.2));
    float cut = clamp(1.0 - uMaskSize * 1.05 * pulse, 0.12, 0.96);
    return vec2(smoothstep(cut, cut + 0.03, n), 0.0);
  }
  if (uMaskType == 6) {
    // 6 · Anel / Halo Oco (pixels nascem na borda e escorrem pra dentro e pra fora!)
    vec2 p = rot2((uv - ctr) * vec2(asp, 1.0), uMaskRot);
    p = applyChaosPix(p, uv, uMaskPix, 2.3);
    float rad = max(0.04, uMaskSize * (0.82 + 0.20 * sin(uTime * 1.25)) * pulse);
    float d = polyDist(p, uMaskSides);
    float thick = max(0.014, rad * 0.24);
    float m = 1.0 - smoothstep(thick - 0.006, thick + 0.006, abs(d - rad));
    return vec2(m, 0.0);
  }
  if (uMaskType == 7) {
    // 7 · Cruz / Mira Suíça (duas faixas perpendiculares rotacionáveis!)
    vec2 p = rot2((uv - ctr) * vec2(asp, 1.0), uMaskRot + uTime * 0.18 * uMaskMove);
    p = applyChaosPix(p, uv, uMaskPix, 4.1);
    float barW = max(0.012, uMaskSize * 0.22 * pulse);
    float armLen = max(0.14, uMaskSize * 1.95 * pulse);
    float crossD = min(abs(p.x), abs(p.y));
    float boxD = max(abs(p.x), abs(p.y));
    float m = (1.0 - smoothstep(barW - 0.006, barW + 0.006, crossD)) *
              (1.0 - smoothstep(armLen - 0.01, armLen + 0.01, boxD));
    return vec2(m, 0.0);
  }
  if (uMaskType == 8) {
    // 8 · Persiana / Grade de Fendas Paralelas
    vec2 p = rot2((uv - ctr) * vec2(asp, 1.0), uMaskRot);
    p = applyChaosPix(p, uv, uMaskPix * 0.6, 6.2);
    float bands = max(2.0, floor(uMaskSides * 0.45));
    float phase = p.x * bands + uTime * 0.35 * uMaskMove;
    float stripe = abs(fract(phase) - 0.5);
    float duty = clamp(uMaskSize * 0.52 * pulse, 0.04, 0.44);
    float m = 1.0 - smoothstep(duty - 0.015, duty + 0.015, stripe);
    return vec2(m, 0.0);
  }
  if (uMaskType == 9) {
    // 9 · Estrela / Raio Geométrico de N Pontas
    vec2 p = rot2((uv - ctr) * vec2(asp, 1.0), uMaskRot + uTime * 0.22 * uMaskMove);
    p = applyChaosPix(p, uv, uMaskPix, 8.7);
    float a = atan(p.y, p.x);
    float pts = max(3.0, min(16.0, floor(uMaskSides)));
    float rad = max(0.03, uMaskSize * (0.85 + 0.18 * sin(uTime * 1.3)) * pulse);
    float starR = rad * (0.50 + 0.50 * cos(a * pts));
    float m = 1.0 - smoothstep(starR - 0.009, starR + 0.009, length(p));
    return vec2(m, 0.0);
  }
  return vec2(0.0);
}
`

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
uniform int uDoDisplace;
uniform float uSpeed;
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
uniform int uMaskPath;
uniform vec2 uMaskPos;
uniform float uMaskRot;
uniform float uMaskSize;
uniform float uMaskSides;
uniform float uMaskPix;
uniform float uMaskMove;
uniform float uInject;
uniform float uReturn;
uniform float uDecay;
uniform vec4 uPointer;
uniform float uPtrDown;
uniform int uPtrMode;
uniform float uPtrRadius;
uniform int uTintMode;
uniform vec3 uTintColor;
uniform float uTintAmt;
varying vec2 vUv;

float luma(vec3 c) { return dot(c, vec3(0.299, 0.587, 0.114)); }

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

${MASK_GLSL_COMMON}

void main() {
  vec2 texel = 1.0 / max(vec2(1.0), uRes);
  vec2 dir = vec2(cos(uAngle), sin(uAngle));
  vec2 uv = vUv;
  float asp = uRes.x / max(1.0, uRes.y);
  float spdMul = max(0.0, uSpeed);

  if (uIsFirstSub == 1) {
    if (spdMul > 0.001) {
      vec2 p = uv - 0.5;
      float targetZoom = 1.0 + (uZoom - 1.0) * min(3.0, spdMul);
      float effZoom = uReturn > 0.01 ? mix(targetZoom, 0.988, clamp(uReturn * 4.0, 0.0, 1.0)) : targetZoom;
      p /= max(0.5, effZoom);
      float effRot = uRotate * min(3.0, spdMul);
      if (abs(effRot) > 0.00001) {
        float ca = cos(-effRot), sa = sin(-effRot);
        p = mat2(ca, -sa, sa, ca) * p;
      }
      uv = p + 0.5 - uScroll * min(3.5, spdMul);
    }

    if (uPtrMode == 0 && length(uPointer.zw) > 0.00005) {
      vec2 dp = (vUv - uPointer.xy) * vec2(asp, 1.0);
      float rad = max(0.03, uPtrRadius);
      float falloff = exp(-dot(dp, dp) / max(0.0008, rad * rad * 0.55));
      uv -= uPointer.zw * falloff * 0.85;
    }
  }

  vec4 res = sampleState(uv);

  if (uDoDisplace == 1) {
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
      float stride = max(0.15, min(3.5, spdMul));
      vec4 probe = sampleState(uv - dir * texel * 2.0);
      float lum = luma(probe.rgb) * probe.a;
      float inBand = step(uThreshMin, lum) * step(lum, uThreshMax);
      float spd = mix(0.35, 3.4, lum) * inBand * uStrength * stride;
      float wob = (noise(vec2(vUv.x * uScaleDiv * 1.4, uTime * 0.4)) - 0.5) * 0.6;
      vec2 shift = (dir * spd + vec2(-dir.y, dir.x) * wob * inBand * uStrength * stride) * texel * 1.8;
      vec4 melted = sampleState(uv - shift);
      if (melted.a > 0.02 || res.a > 0.02) res = melted;
    } else if (uMode == 2 && uStrength > 0.01) {
      float stride = max(0.15, min(3.5, spdMul));
      float bandIdx = floor(dot(vUv, vec2(-dir.y, dir.x)) * uScaleDiv + 40.0);
      float rnd = hash(vec2(bandIdx, floor(uScaleDiv)));
      float sgn = rnd > 0.5 ? 1.0 : -1.0;
      float spd = (0.4 + rnd * 2.3) * sgn * uStrength * stride;
      res = sampleState(uv - dir * spd * texel * 2.4);
    } else if (uMode == 3 && uStrength > 0.01) {
      float stride = max(0.15, min(3.5, spdMul));
      float lum = luma(res.rgb) * res.a;
      float w1 = sin(vUv.y * uScaleDiv * 2.0 + uTime * 1.5 + lum * 6.2831);
      float w2 = cos(vUv.x * uScaleDiv * 1.8 - uTime * 1.2 + res.r * 5.0);
      vec2 shift = (vec2(w1, w2) * 0.8 + dir * (0.4 + lum)) * uStrength * stride * texel * 2.4;
      res = sampleState(uv - shift);
    } else if (uMode == 4 && uStrength > 0.01) {
      vec4 sU = sampleState(uv - dir * texel);
      float g = hash(floor(vUv * uRes) + fract(uTime * 19.0));
      float slip = step(1.0 - clamp(uStrength * 0.85 * max(0.25, spdMul), 0.0, 0.99), g);
      if (sU.a > 0.1 && (res.a < 0.1 || luma(sU.rgb) > luma(res.rgb) + uThreshMin * 0.35)) {
        if (slip > 0.5) res = sU;
      }
    } else if (uMode == 5 && uStrength > 0.01) {
      float stride = max(0.15, min(3.5, spdMul));
      vec2 np = vUv * (uScaleDiv * 0.32) + vec2(uTime * 0.16, -uTime * 0.12);
      float eps = 0.04;
      float n1 = noise(np + vec2(0.0, eps)) - noise(np - vec2(0.0, eps));
      float n2 = noise(np + vec2(eps, 0.0)) - noise(np - vec2(eps, 0.0));
      vec2 curl = vec2(n1, -n2) / (2.0 * eps);
      res = sampleState(uv - (curl * 0.8 + dir * 0.25) * uStrength * stride * texel * 2.6);
    }
  }

  if (uIsFirstSub == 1) {
    if (uTintMode == 3 && uTintAmt > 0.005 && res.a > 0.02 && spdMul > 0.001) {
      float rl = luma(res.rgb);
      vec3 dyed = clamp(uTintColor * (0.25 + rl * 1.25), 0.0, 1.0);
      res.rgb = mix(res.rgb, dyed, clamp(uTintAmt * 0.08 * min(2.5, spdMul), 0.0, 0.35));
    }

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

    // Mouse Interactive Brush Tools (Carimbar=1 / Retorno=2 / Apagar=3; 0=Push; 4=MoveMask)
    if (uPtrDown > 0.5 && uPtrMode >= 1 && uPtrMode <= 3) {
      float bMask = hydraShapeMask(vUv, uPointer.xy, max(0.02, uPtrRadius), uMaskSides, uMaskPix * 0.75, uMaskRot, 3.1);
      if (bMask > 0.005) {
        if (uPtrMode == 1) {
          vec3 srcCol = texture2D(uOrigin, vUv).rgb;
          res = mix(res, vec4(srcCol, 1.0), clamp(bMask * max(0.35, uInject), 0.0, 1.0));
        } else if (uPtrMode == 2) {
          vec3 srcCol = texture2D(uOrigin, vUv).rgb;
          res = mix(res, vec4(srcCol, 1.0), clamp(bMask * 0.35, 0.0, 1.0));
        } else if (uPtrMode == 3) {
          res = mix(res, vec4(0.0, 0.0, 0.0, 0.0), clamp(bMask * 0.92, 0.0, 1.0));
        }
      }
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
uniform float uAngle;
uniform int uMaskType;
uniform int uMaskPath;
uniform vec2 uMaskPos;
uniform float uMaskRot;
uniform float uMaskSize;
uniform float uMaskSides;
uniform float uMaskPix;
uniform float uMaskMove;
uniform float uInject;
uniform int uShowMask;
uniform int uTintMode;
uniform vec3 uTintColor;
uniform vec3 uTintBg;
uniform float uTintAmt;
uniform vec4 uPointer;
uniform float uPtrActive;
uniform float uPtrMaskDrag;
uniform float uPtrRadius;
varying vec2 vUv;

float luma(vec3 c) { return dot(c, vec3(0.299, 0.587, 0.114)); }

${MASK_GLSL_COMMON}

void main() {
  vec4 s = texture2D(uState, vUv);
  vec3 col = s.rgb;
  float alpha = s.a;
  float asp = uRes.x / max(1.0, uRes.y);

  if (uTintAmt > 0.005 && alpha > 0.01) {
    float lum = clamp(luma(col), 0.0, 1.0);
    if (uTintMode == 1) {
      vec3 tinted = clamp(uTintColor * (0.12 + lum * 1.42), 0.0, 1.0);
      col = mix(col, tinted, uTintAmt);
    } else if (uTintMode == 2) {
      vec3 duo = mix(uTintBg, uTintColor, smoothstep(0.06, 0.94, lum));
      col = mix(col, duo, uTintAmt);
    }
  }

  // Universal Mask Contour HUD (works for ALL 10 mask shapes + shows while dragging mask!)
  if ((uShowMask == 1 || uPtrMaskDrag > 0.5) && uMaskType != 0 && uMaskType != 5) {
    vec2 stepUv = vec2(2.0) / max(vec2(1.0), uRes);
    float mC = evalPopulationMask(vUv).x;
    float mR = evalPopulationMask(vUv + vec2(stepUv.x, 0.0)).x;
    float mU = evalPopulationMask(vUv + vec2(0.0, stepUv.y)).x;
    float edge = clamp((abs(mC - mR) + abs(mC - mU)) * 1.6, 0.0, 1.0);
    if (edge > 0.02) {
      col = mix(col, vec3(0.875, 0.69, 0.416), edge * 0.88);
      alpha = max(alpha, edge * 0.88);
    }
    // Anchor crosshair ⊕ at (0.5 + uMaskPos)
    vec2 anc = vec2(0.5 + uMaskPos.x, 0.5 + uMaskPos.y);
    vec2 da = abs((vUv - anc) * vec2(asp, 1.0));
    float ch = ((da.x < 0.0025 && da.y < 0.022) || (da.y < 0.0025 && da.x < 0.022)) ? 1.0 : 0.0;
    if (ch > 0.5) {
      col = mix(col, vec3(0.875, 0.69, 0.416), 0.9);
      alpha = max(alpha, 0.9);
    }
  }

  // Brush ring when interacting with pixels (not when dragging mask!)
  if (uPtrActive > 0.5 && uPtrMaskDrag < 0.5) {
    float dPtr = length((vUv - uPointer.xy) * vec2(asp, 1.0));
    float ring = 1.0 - smoothstep(0.003, 0.009, abs(dPtr - max(0.02, uPtrRadius)));
    if (ring > 0.01) {
      col = mix(col, vec3(0.875, 0.69, 0.416), ring * 0.78);
      alpha = max(alpha, ring * 0.78);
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

function normalizeHex(v, fallback) {
  const s = String(v || "").trim()
  return /^#[0-9a-fA-F]{6}$/.test(s) ? s.toLowerCase() : fallback
}

function hexToRgbVec(hex, outVec) {
  const h = normalizeHex(hex, "#dfb06a").slice(1)
  outVec.set(
    parseInt(h.slice(0, 2), 16) / 255,
    parseInt(h.slice(2, 4), 16) / 255,
    parseInt(h.slice(4, 6), 16) / 255
  )
}

export function normalizeDerivaConfig(raw = {}) {
  const cfg = raw && typeof raw === "object" ? raw : {}
  const validSeeds = new Set(DERIVA_SEEDS.map(s => s.id))
  const modeNum = Number(cfg.mode)
  const maskNum = Number(cfg.maskType)
  const pathNum = Number(cfg.maskPath)
  const wrapNum = Number(cfg.wrapMode)
  const mouseNum = Number(cfg.mouseMode)
  const tintNum = Number(cfg.tintMode)
  return {
    preset: typeof cfg.preset === "string" ? cfg.preset : DEFAULT_DERIVA_CONFIG.preset,
    seed: validSeeds.has(cfg.seed) ? cfg.seed : DEFAULT_DERIVA_CONFIG.seed,
    mode: Number.isFinite(modeNum) ? Math.max(0, Math.min(5, Math.round(modeNum))) : DEFAULT_DERIVA_CONFIG.mode,
    maskType: Number.isFinite(maskNum) ? Math.max(0, Math.min(9, Math.round(maskNum))) : DEFAULT_DERIVA_CONFIG.maskType,
    maskPath: Number.isFinite(pathNum) ? Math.max(0, Math.min(5, Math.round(pathNum))) : DEFAULT_DERIVA_CONFIG.maskPath,
    wrapMode: Number.isFinite(wrapNum) ? Math.max(0, Math.min(2, Math.round(wrapNum))) : DEFAULT_DERIVA_CONFIG.wrapMode,
    showMask: Boolean(cfg.showMask),
    frozen: Boolean(cfg.frozen),
    mouseMode: Number.isFinite(mouseNum) ? Math.max(0, Math.min(4, Math.round(mouseNum))) : DEFAULT_DERIVA_CONFIG.mouseMode,
    tintMode: Number.isFinite(tintNum) ? Math.max(0, Math.min(3, Math.round(tintNum))) : DEFAULT_DERIVA_CONFIG.tintMode,
    tintColor: normalizeHex(cfg.tintColor, DEFAULT_DERIVA_CONFIG.tintColor),
    tintBg: normalizeHex(cfg.tintBg, DEFAULT_DERIVA_CONFIG.tintBg),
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
  let stepAccum = 0
  let lastStaticSeedDrawn = ""

  const pointer = { x: 0.5, y: 0.5, vx: 0, vy: 0, down: false, active: false, maskDrag: false }
  const config = { ...DEFAULT_DERIVA_CONFIG }
  const paramValues = {}
  for (const def of DERIVA_PARAM_DEFS) paramValues[def.name] = def.value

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
    if (config.seed === "below" && baseTex) return baseTex
    if (config.seed === "camera" && cameraAdapter && cameraAdapter.texture) return cameraAdapter.texture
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
        uDoDisplace: { value: 1 },
        uSpeed:      { value: 1.0 },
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
        uMaskPath:   { value: 0 },
        uMaskPos:    { value: new THREE.Vector2(0, 0) },
        uMaskRot:    { value: 0 },
        uMaskSize:   { value: 0.22 },
        uMaskSides:  { value: 32 },
        uMaskPix:    { value: 0.58 },
        uMaskMove:   { value: 0.45 },
        uInject:     { value: 0.92 },
        uReturn:     { value: 0.0 },
        uDecay:      { value: 0.0 },
        uPointer:    { value: new THREE.Vector4(0.5, 0.5, 0, 0) },
        uPtrDown:    { value: 0.0 },
        uPtrMode:    { value: 0 },
        uPtrRadius:  { value: 0.18 },
        uTintMode:   { value: 0 },
        uTintColor:  { value: new THREE.Vector3(0.875, 0.69, 0.416) },
        uTintAmt:    { value: 0.0 },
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
        uState:       { value: dummyTex },
        uRes:         { value: new THREE.Vector2(simW, simH) },
        uTime:        { value: 0 },
        uBeat:        { value: 0 },
        uAngle:       { value: Math.PI * 0.5 },
        uMaskType:    { value: 1 },
        uMaskPath:    { value: 0 },
        uMaskPos:     { value: new THREE.Vector2(0, 0) },
        uMaskRot:     { value: 0 },
        uMaskSize:    { value: 0.22 },
        uMaskSides:   { value: 32 },
        uMaskPix:     { value: 0.58 },
        uMaskMove:    { value: 0.45 },
        uInject:      { value: 0.92 },
        uShowMask:    { value: 0 },
        uTintMode:    { value: 0 },
        uTintColor:   { value: new THREE.Vector3(0.875, 0.69, 0.416) },
        uTintBg:      { value: new THREE.Vector3(0.07, 0.063, 0.055) },
        uTintAmt:     { value: 0.0 },
        uPointer:     { value: new THREE.Vector4(0.5, 0.5, 0, 0) },
        uPtrActive:   { value: 0.0 },
        uPtrMaskDrag: { value: 0.0 },
        uPtrRadius:   { value: 0.18 },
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
    const prevTintMode = config.tintMode
    const next = normalizeDerivaConfig({ ...config, ...patch })
    const maskChangedToFull = next.maskType === 0 && config.maskType !== 0
    Object.assign(config, next)
    if (prevTintMode === 0 && next.tintMode !== 0 && pVal("tintAmt", 0) < 0.02) {
      paramValues.tintAmt = 0.85
      if (signalBus) signalBus.setSceneParamValue("tintAmt", 0.85)
    }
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
    Object.assign(config, normalizeDerivaConfig({
      ...config,
      ...found.config,
      preset: found.id,
    }))
    for (const [k, v] of Object.entries(found.params || {})) {
      paramValues[k] = v
      if (signalBus) signalBus.setSceneParamValue(k, v)
    }
    pendingClear = config.maskType !== 0
    pendingStampFull = config.maskType === 0
    return { config: { ...config }, params: { ...found.params } }
  }

  function setPointer(p = {}) {
    if (!p || typeof p !== "object") return
    if (Number.isFinite(Number(p.x))) pointer.x = Math.max(0, Math.min(1, Number(p.x)))
    if (Number.isFinite(Number(p.y))) pointer.y = Math.max(0, Math.min(1, Number(p.y)))
    if (Number.isFinite(Number(p.vx))) pointer.vx = Math.max(-0.5, Math.min(0.5, Number(p.vx)))
    if (Number.isFinite(Number(p.vy))) pointer.vy = Math.max(-0.5, Math.min(0.5, Number(p.vy)))
    if (typeof p.down === "boolean") pointer.down = p.down
    if (typeof p.active === "boolean") pointer.active = p.active
    else if (pointer.down) pointer.active = true
    if (typeof p.maskDrag === "boolean") pointer.maskDrag = p.maskDrag

    // Conflict-free Mask Dragging (Right-Click / Alt+Drag / mouseMode === 4)!
    if (pointer.maskDrag && pointer.down) {
      const mx = Math.max(-0.5, Math.min(0.5, pointer.x - 0.5))
      const my = Math.max(-0.5, Math.min(0.5, pointer.y - 0.5))
      paramValues.maskX = mx
      paramValues.maskY = my
      if (signalBus) {
        signalBus.setSceneParamValue("maskX", mx)
        signalBus.setSceneParamValue("maskY", my)
      }
    }
    if (Number.isFinite(Number(p.maskSizeDelta)) && Number(p.maskSizeDelta) !== 0) {
      const nextSz = Math.max(0.02, Math.min(0.85, pVal("maskSize", 0.22) + Number(p.maskSizeDelta)))
      paramValues.maskSize = nextSz
      if (signalBus) signalBus.setSceneParamValue("maskSize", nextSz)
    }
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

    let beat = 0
    if (audioHub && audioHub.hydraAudio && Array.isArray(audioHub.hydraAudio.fft)) {
      const f0 = Number(audioHub.hydraAudio.fft[0]) || 0
      beat = Math.max(0, Math.min(1.2, f0 * 0.45))
    }

    const speed       = Math.max(0, pVal("speed", 1.0))
    const maskSize    = pVal("maskSize", 0.22)
    const maskX       = pVal("maskX", 0.0)
    const maskY       = pVal("maskY", 0.0)
    const maskRotRad  = (pVal("maskRot", 0) * Math.PI) / 180
    const maskSides   = pVal("maskSides", 32)
    const maskPix     = pVal("maskPix", 0.58)
    const maskMove    = pVal("maskMove", 0.45)
    const inject      = pVal("inject", 0.92)
    const strength    = pVal("strength", 0.80)
    const stepsRaw    = Math.round(pVal("steps", 9))
    const angleRad    = (pVal("angleDeg", 90) * Math.PI) / 180
    const threshMin   = pVal("threshMin", 0.08)
    const threshMax   = pVal("threshMax", 0.96)
    const scaleDiv    = pVal("scaleDiv", 16)
    const scrollX     = pVal("scrollX", 0.002)
    const scrollY     = pVal("scrollY", -0.0025)
    const zoom        = pVal("zoom", 1.005)
    const rotate      = pVal("rotate", 0.003)
    const returnAmt   = pVal("returnAmt", 0.0)
    const decay       = pVal("decay", 0.0)
    const mouseRadius = pVal("mouseRadius", 0.18)
    const tintAmt     = pVal("tintAmt", 0.0)

    if (!config.frozen) {
      let doDisplace = speed > 0.005
      let iters = 1
      if (config.mode === 0 || config.mode === 4) {
        const desiredSteps = stepsRaw * speed
        if (desiredSteps < 1.0) {
          stepAccum += desiredSteps
          if (stepAccum >= 1.0) {
            stepAccum -= 1.0
            iters = 1
            doDisplace = true
          } else {
            iters = 1
            doDisplace = false
          }
        } else {
          stepAccum = 0
          const maxCap = config.mode === 0 ? 24 : 8
          iters = Math.max(1, Math.min(maxCap, Math.round(desiredSteps)))
          doDisplace = true
        }
      } else {
        const baseSubs = Math.max(1, Math.ceil(stepsRaw / 4))
        iters = speed <= 0.005 ? 1 : Math.max(1, Math.min(8, Math.round(baseSubs * Math.max(0.5, Math.min(2.0, speed)))))
      }

      const effPtrMode = pointer.maskDrag ? 4 : config.mouseMode
      const u = stepMat.uniforms
      u.uOrigin.value = originTex
      u.uRes.value.set(simW, simH)
      u.uTime.value = timeSec
      u.uBeat.value = beat
      u.uMode.value = config.mode
      u.uDoDisplace.value = doDisplace ? 1 : 0
      u.uSpeed.value = speed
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
      u.uMaskPath.value = config.maskPath
      u.uMaskPos.value.set(maskX, maskY)
      u.uMaskRot.value = maskRotRad
      u.uMaskSize.value = maskSize
      u.uMaskSides.value = maskSides
      u.uMaskPix.value = maskPix
      u.uMaskMove.value = maskMove
      u.uInject.value = inject
      u.uReturn.value = returnAmt
      u.uDecay.value = decay
      u.uPointer.value.set(pointer.x, pointer.y, pointer.vx, pointer.vy)
      u.uPtrDown.value = (pointer.down && !pointer.maskDrag) ? 1.0 : 0.0
      u.uPtrMode.value = effPtrMode
      u.uPtrRadius.value = mouseRadius
      u.uTintMode.value = config.tintMode
      hexToRgbVec(config.tintColor, u.uTintColor.value)
      u.uTintAmt.value = tintAmt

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

      pointer.vx *= 0.62
      pointer.vy *= 0.62
      if (Math.abs(pointer.vx) < 0.00002) pointer.vx = 0
      if (Math.abs(pointer.vy) < 0.00002) pointer.vy = 0
    }

    const du = displayMat.uniforms
    du.uState.value = stateA.texture
    du.uRes.value.set(simW, simH)
    du.uTime.value = timeSec
    du.uBeat.value = beat
    du.uAngle.value = angleRad
    du.uMaskType.value = config.maskType
    du.uMaskPath.value = config.maskPath
    du.uMaskPos.value.set(maskX, maskY)
    du.uMaskRot.value = maskRotRad
    du.uMaskSize.value = maskSize
    du.uMaskSides.value = maskSides
    du.uMaskPix.value = maskPix
    du.uMaskMove.value = maskMove
    du.uInject.value = inject
    du.uShowMask.value = config.showMask ? 1 : 0
    du.uTintMode.value = config.tintMode
    hexToRgbVec(config.tintColor, du.uTintColor.value)
    hexToRgbVec(config.tintBg, du.uTintBg.value)
    du.uTintAmt.value = tintAmt
    du.uPointer.value.set(pointer.x, pointer.y, pointer.vx, pointer.vy)
    du.uPtrActive.value = (pointer.down || pointer.active) ? 1.0 : 0.0
    du.uPtrMaskDrag.value = (pointer.maskDrag || config.mouseMode === 4) && (pointer.down || pointer.active) ? 1.0 : 0.0
    du.uPtrRadius.value = mouseRadius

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
    setPointer,
    clear: requestClear,
    stampFull: requestStampFull,
    registerParams,
    stepAndRender,
    getRenderTargets: () => [stateA, stateB].filter(Boolean),
    dispose,
  }
}
