// ═══════════════════════════════════════════════════════════════════════════
// src/shaders/curated-postfx.js
//
// Catálogo curado de 20 Post-FX GLSL (Apofenia — zero movimentos ondulares):
//   Eixo Gravura / Print:  film-erosion, kuwahara, turing-morph, steel-engrave,
//                          mezzotint, weighted-stipple
//   Eixo Dither / Grão:    bayer-1bit, atkinson-1bit, stipple-grain
//   Eixo Dados / Visão:    pixel-sort, sobel-topo, glyph-matrix, quadtree,
//                          ridgeline, vector-field, feature-mesh, density-bars,
//                          marching-iso
//   Eixo 3D / Relevo:      relight-3d, lidar-3d
//
// Todos os 20 shaders expõem 8 controles numéricos ao vivo (MIDI / Áudio / UI)
// + 3 cores editáveis (Fundo · Principal · Feixe/Destaque):
//   • uAmount      — intensidade do efeito
//   • uScale       — escala / densidade / detalhe
//   • uParam       — parâmetro-assinatura dedicado de cada shader
//   • uAccentAmt   — intensidade do feixe / scanner / destaque (0 = DESABILITADO!)
//   • uAccentSize  — espessura / largura / tamanho do feixe ou destaque
//   • uSpeed       — velocidade do pulso interno (0 = reage 100% puro à cena)
//   • uInvert      — inverte polaridade da fonte (0..1)
//   • uMix         — mistura Dry/Wet (0 = original, 1 = 100% shader)
//   • uColorBg / uColorFg / uColorAccent — paleta editável por shader
// ═══════════════════════════════════════════════════════════════════════════

const GLSL_PREAMBLE = `
precision highp float;
varying vec2 vUv;
uniform sampler2D uSrc;
uniform vec2 uResolution;
uniform float uTime;
uniform float uAmount;
uniform float uSpeed;
uniform float uScale;
uniform float uInvert;
uniform float uMix;
uniform float uParam;
uniform float uAccentAmt;
uniform float uAccentSize;
uniform float uExtraA;
uniform float uExtraB;
uniform float uExtraC;
uniform vec3 uColorBg;
uniform vec3 uColorFg;
uniform vec3 uColorAccent;

vec3 sampleSrc(vec2 uv) {
  vec3 c = texture2D(uSrc, clamp(uv, 0.001, 0.999)).rgb;
  return mix(c, 1.0 - c, clamp(uInvert, 0.0, 1.0));
}

float luma(vec3 c) {
  return dot(c, vec3(0.299, 0.587, 0.114));
}

float tri(float t) {
  return 1.0 - abs(2.0 * fract(t) - 1.0);
}

float hash21(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}

vec2 hash22(vec2 p) {
  return vec2(hash21(p), hash21(p + vec2(37.2, 17.9)));
}

float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x),
    mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x),
    f.y
  );
}

float fbm2(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  float fr = 1.0;
  for (int i = 0; i < 4; i++) {
    v += a * vnoise(p * fr);
    fr *= 2.03;
    a *= 0.5;
  }
  return v;
}

vec2 sobelGrad(vec2 uv, vec2 px) {
  float tl = luma(sampleSrc(uv + vec2(-px.x,  px.y)));
  float tc = luma(sampleSrc(uv + vec2( 0.0,   px.y)));
  float tr = luma(sampleSrc(uv + vec2( px.x,  px.y)));
  float ml = luma(sampleSrc(uv + vec2(-px.x,  0.0 )));
  float mr = luma(sampleSrc(uv + vec2( px.x,  0.0 )));
  float bl = luma(sampleSrc(uv + vec2(-px.x, -px.y)));
  float bc = luma(sampleSrc(uv + vec2( 0.0,  -px.y)));
  float br = luma(sampleSrc(uv + vec2( px.x, -px.y)));
  return vec2(
    -tl - 2.0 * ml - bl + tr + 2.0 * mr + br,
    -bl - 2.0 * bc - br + tl + 2.0 * tc + tr
  );
}

float localBlur(vec2 uv, vec2 px) {
  float s = 0.0;
  for (int oy = -1; oy <= 1; oy++) {
    for (int ox = -1; ox <= 1; ox++) {
      s += luma(sampleSrc(uv + vec2(float(ox), float(oy)) * px * 2.0));
    }
  }
  return s / 9.0;
}

vec4 finishFx(vec3 fxCol) {
  vec3 raw = texture2D(uSrc, vUv).rgb;
  return vec4(mix(raw, clamp(fxCol, 0.0, 1.0), clamp(uMix, 0.0, 1.0)), 1.0);
}
`

function hexToRgb01(hex) {
  const clean = String(hex || "#ffffff").replace(/^#/, "").trim()
  const full = clean.length === 3
    ? clean[0] + clean[0] + clean[1] + clean[1] + clean[2] + clean[2]
    : clean.padEnd(6, "0").slice(0, 6)
  const n = parseInt(full, 16)
  if (!Number.isFinite(n)) return [1, 1, 1]
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]
}

function rgb01ToHex(c) {
  const r = Math.max(0, Math.min(255, Math.round((c?.r ?? c?.x ?? 0) * 255)))
  const g = Math.max(0, Math.min(255, Math.round((c?.g ?? c?.y ?? 0) * 255)))
  const b = Math.max(0, Math.min(255, Math.round((c?.b ?? c?.z ?? 0) * 255)))
  return "#" + ((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1)
}

export const CURATED_POSTFX_SPECS = [
  // ── 01 · EROSÃO MINERAL ────────────────────────────────────────────────────
  {
    id: "film-erosion",
    num: "01",
    label: "Erosão Mineral",
    category: "gravura",
    family: "CORROSÃO / PELÍCULA",
    defaults: { amount: 1.0, scale: 1.0, param: 0.45, accentAmt: 1.0, accentSize: 1.0, speed: 0.35, invert: 0, mix: 1.0 },
    colors: { bg: "#08070a", fg: "#f0e8e6", accent: "#f21f2e" },
    colorLabels: { bg: "Fundo", fg: "Película", accent: "Brasa" },
    accentLabel: "BRASA / BORDA",
    accentSizeLabel: "LARGURA BRASA",
    paramLabel: "CORTE QUEIMA",
    paramRange: [0.05, 0.92],
    extras: [
      { id: "contrast", uniform: "uExtraA", label: "CONTRASTE PELÍCULA", lo: 0.4, hi: 2.4, step: 0.02, default: 1.0 },
      { id: "grain",    uniform: "uExtraB", label: "GRÃO HALETO 35MM",   lo: 0.0, hi: 1.5, step: 0.02, default: 0.0 },
      { id: "warp",     uniform: "uExtraC", label: "DERRETIMENTO CALOR", lo: 0.0, hi: 1.0, step: 0.02, default: 0.0 },
    ],
    frag: `${GLSL_PREAMBLE}
void main() {
  float autoCut = uSpeed > 0.01 ? mix(0.18, 0.78, tri(uTime * uSpeed * 0.25)) : uParam;
  float cut = mix(uParam, autoCut, uSpeed > 0.01 ? 0.65 : 0.0);
  vec2 uvW = vUv;
  if (uExtraC > 0.001) {
    uvW += (vec2(vnoise(vUv * 14.0 + uTime * 0.4), vnoise(vUv * 14.0 + 9.7)) - 0.5) * 0.035 * uExtraC;
  }
  vec3 c0 = sampleSrc(uvW);
  float lv = luma(c0);
  float field = lv * 0.66 + fbm2(uvW * 9.5 * max(0.3, uScale)) * 0.34;
  float alive = smoothstep(cut - 0.035, cut + 0.035, field);
  float w = max(0.08, uAccentSize);
  float ember = smoothstep(0.068 * max(0.3, uAmount) * w, 0.0, abs(field - cut));
  float ash = smoothstep(0.14 * max(0.3, uAmount) * w, 0.0, abs(field - cut)) * (1.0 - alive);
  float silver = pow(clamp(lv * 1.12, 0.0, 1.0), 1.08 / max(0.25, uExtraA));
  vec3 m = mix(c0, uColorFg * silver, 0.55);
  vec3 col = mix(uColorBg, m, alive)
           + ember * uColorAccent * uAmount * uAccentAmt
           + ash * (uColorAccent * 0.38) * uAmount * uAccentAmt;
  if (uExtraB > 0.001) {
    float g = (hash21(gl_FragCoord.xy + floor(uTime * 24.0) * 17.3) - 0.5) * 0.24 * uExtraB;
    col += g * alive;
  }
  gl_FragColor = finishFx(col);
}`,
  },

  // ── 02 · KUWAHARA ANISOTRÓPICO ─────────────────────────────────────────────
  {
    id: "kuwahara",
    num: "02",
    label: "Kuwahara Óleo",
    category: "gravura",
    family: "PICTÓRICO / NPR",
    defaults: { amount: 1.0, scale: 1.0, param: 1.35, accentAmt: 0.25, accentSize: 1.0, speed: 0.0, invert: 0, mix: 1.0 },
    colors: { bg: "#141210", fg: "#fff7f0", accent: "#d9624c" },
    colorLabels: { bg: "Sombra", fg: "Pigmento", accent: "Contorno" },
    accentLabel: "CONTORNO TINTA",
    accentSizeLabel: "ESPESS. PINCEL",
    paramLabel: "SATURAÇÃO",
    paramRange: [0.4, 2.2],
    extras: [
      { id: "aniso",     uniform: "uExtraA", label: "ALONGAM. PINCEL", lo: 0.3, hi: 2.5, step: 0.02, default: 1.0 },
      { id: "posterize", uniform: "uExtraB", label: "QUANTIZAR CORES", lo: 0.0, hi: 1.0, step: 0.02, default: 0.0 },
      { id: "canvasTex", uniform: "uExtraC", label: "TRAMA DA TELA",   lo: 0.0, hi: 1.0, step: 0.02, default: 0.0 },
    ],
    frag: `${GLSL_PREAMBLE}
void main() {
  vec2 px = (1.0 / max(uResolution, vec2(1.0))) * max(0.5, uScale);
  vec2 gr = sobelGrad(vUv, px);
  float ang = atan(gr.y, gr.x) + 1.570796;
  mat2 rot = mat2(cos(ang), -sin(ang), sin(ang), cos(ang));
  float pulse = uSpeed > 0.01 ? (0.75 + 1.15 * tri(uTime * uSpeed * 0.25)) : 1.0;
  float radMul = 1.35 * max(0.25, uAmount) * pulse;
  vec2 anisoVec = vec2(1.45 * max(0.3, uExtraA), 0.8 / max(0.3, sqrt(max(0.09, uExtraA))));
  vec3 bestCol = vec3(0.0);
  float bestVar = 1e9;
  for (int q = 0; q < 4; q++) {
    vec2 sgn = vec2((q == 1 || q == 3) ? 1.0 : -1.0, (q >= 2) ? 1.0 : -1.0);
    vec3 m = vec3(0.0);
    float ml = 0.0, ml2 = 0.0;
    for (int iy = 0; iy < 3; iy++) {
      for (int ix = 0; ix < 3; ix++) {
        vec2 o = rot * (vec2(float(ix), float(iy)) * sgn * radMul * anisoVec);
        vec3 s = sampleSrc(vUv + o * px * 2.1);
        float lv = luma(s);
        m += s; ml += lv; ml2 += lv * lv;
      }
    }
    m /= 9.0; ml /= 9.0;
    float v = max(0.0, ml2 / 9.0 - ml * ml);
    if (v < bestVar) { bestVar = v; bestCol = m; }
  }
  float avg = (bestCol.r + bestCol.g + bestCol.b) / 3.0;
  vec3 col = (vec3(avg) + (bestCol - avg) * uParam) * uColorFg;
  col = mix(uColorBg, col, smoothstep(0.0, 0.25, luma(bestCol) + 0.18));
  if (uExtraB > 0.001) {
    float stp = mix(14.0, 3.0, clamp(uExtraB, 0.0, 1.0));
    col = mix(col, floor(col * stp + 0.5) / stp, clamp(uExtraB, 0.0, 1.0));
  }
  float edge = smoothstep(0.35 / max(0.2, uAccentSize), 0.85, length(gr));
  col = mix(col, uColorAccent, edge * clamp(uAccentAmt * 0.65, 0.0, 1.0));
  if (uExtraC > 0.001) {
    float weave = sin(gl_FragCoord.x * 1.4) * sin(gl_FragCoord.y * 1.4) * 0.08 * uExtraC;
    col += weave;
  }
  gl_FragColor = finishFx(col);
}`,
  },

  // ── 03 · PIXEL SORT VERTICAL ───────────────────────────────────────────────
  {
    id: "pixel-sort",
    num: "03",
    label: "Pixel Sort V",
    category: "dados",
    family: "GLITCH / SORT",
    defaults: { amount: 1.0, scale: 1.0, param: 0.26, accentAmt: 0.6, accentSize: 1.0, speed: 0.25, invert: 0, mix: 1.0 },
    colors: { bg: "#0c0b0e", fg: "#f4f2ee", accent: "#e84a3c" },
    colorLabels: { bg: "Base", fg: "Brilho", accent: "Rastro" },
    accentLabel: "COR DO RASTRO",
    accentSizeLabel: "FAIXA RASTRO",
    paramLabel: "LIMIAR SORT",
    paramRange: [0.05, 0.80],
    extras: [
      { id: "angle",     uniform: "uExtraA", label: "ÂNGULO DO SORT",  lo: -1.57, hi: 1.57, step: 0.02, default: 0.0 },
      { id: "bandWidth", uniform: "uExtraB", label: "JANELA DE CORTE", lo: 0.10,  hi: 0.95, step: 0.02, default: 0.48 },
      { id: "jitter",    uniform: "uExtraC", label: "CAOS DE BLOCOS",  lo: 0.0,   hi: 1.0,  step: 0.02, default: 0.0 },
    ],
    frag: `${GLSL_PREAMBLE}
void main() {
  float sweep = uSpeed > 0.01 ? tri(uTime * uSpeed * 0.25) : 0.0;
  float lowTh = clamp(uParam + sweep * 0.24, 0.02, 0.78);
  float highTh = min(0.98, lowTh + max(0.08, uExtraB));
  vec3 base = sampleSrc(vUv);
  float lv = luma(base);
  if (lv < lowTh || lv > highTh) {
    gl_FragColor = finishFx(base);
    return;
  }
  vec2 sortDir = vec2(sin(uExtraA), cos(uExtraA));
  vec2 perpDir = vec2(cos(uExtraA), -sin(uExtraA));
  float colCoord = abs(uExtraA) > 0.001 ? dot(vUv - 0.5, perpDir) + 0.5 : vUv.x;
  float rowJ = uExtraC > 0.001 ? floor(dot(vUv, sortDir) * 18.0 * uExtraC) * 7.3 : 0.0;
  float colSeed = hash21(vec2(floor(colCoord * 84.0 * max(0.3, uScale)), 13.7 + rowJ));
  float span = (0.10 + 0.26 * fract(colSeed + sweep)) * max(0.1, uAmount);
  vec3 acc = base;
  float bestL = lv;
  for (int i = 1; i <= 16; i++) {
    float fi = float(i) / 16.0;
    vec3 s = sampleSrc(vUv + sortDir * (fi * span));
    float sl = luma(s);
    if (sl >= lowTh && sl <= highTh && sl > bestL) {
      bestL = sl;
      acc = mix(acc, s, 0.62);
    }
  }
  float edge = smoothstep(max(0.15, 0.75 - 0.25 * uAccentSize), 0.96, bestL) * 0.45 * uAmount * uAccentAmt;
  acc = mix(acc * uColorFg, uColorAccent, clamp(edge, 0.0, 0.85));
  gl_FragColor = finishFx(acc);
}`,
  },

  // ── 06 · MORFOLOGIA DE TURING (DoG) ────────────────────────────────────────
  {
    id: "turing-morph",
    num: "06",
    label: "Turing DoG",
    category: "gravura",
    family: "BIO-GENERATIVO / DoG",
    defaults: { amount: 1.0, scale: 1.0, param: 0.42, accentAmt: 1.0, accentSize: 1.0, speed: 0.25, invert: 0, mix: 1.0 },
    colors: { bg: "#0a090d", fg: "#f0e8e0", accent: "#d91438" },
    colorLabels: { bg: "Fundo", fg: "Células", accent: "Membrana" },
    accentLabel: "MEMBRANA",
    accentSizeLabel: "ESPESS. BORDA",
    paramLabel: "LIMIAR CÉLULA",
    paramRange: [0.15, 0.78],
    extras: [
      { id: "bioMix",   uniform: "uExtraA", label: "PESO ORGÂNICO",  lo: 0.0, hi: 2.2, step: 0.02, default: 1.0 },
      { id: "softness", uniform: "uExtraB", label: "SUAVIDADE TINTA", lo: 0.0, hi: 1.0, step: 0.02, default: 0.0 },
      { id: "drift",    uniform: "uExtraC", label: "DERIVA CELULAR",  lo: 0.0, hi: 1.5, step: 0.02, default: 0.0 },
    ],
    frag: `${GLSL_PREAMBLE}
void main() {
  float growth = uSpeed > 0.01 ? tri(uTime * uSpeed * 0.25) : 0.0;
  vec2 px = (1.5 / max(uResolution, vec2(1.0))) * max(0.4, uScale);
  float lv = luma(sampleSrc(vUv));
  float dog = (localBlur(vUv, px * 0.5) - localBlur(vUv, px * 2.0)) * 5.0 * uAmount;
  vec2 bioUv = vUv * 22.0 * max(0.4, uScale) + vec2(uTime * uExtraC * 0.35, -uTime * uExtraC * 0.22);
  float bio = fbm2(bioUv) - 0.5;
  float field = lv * 0.74 + dog * 0.52 + bio * (0.38 + 0.22 * growth) * uExtraA;
  float th = clamp(uParam + (growth - 0.5) * (uSpeed > 0.01 ? 0.24 : 0.0), 0.10, 0.85);
  float sw = 0.03 + clamp(uExtraB, 0.0, 1.0) * 0.22;
  float ink = smoothstep(th - sw, th + sw, field);
  float seam = smoothstep(0.06 * max(0.1, uAccentSize), 0.0, abs(field - th));
  vec3 col = mix(uColorBg, uColorFg, ink) + seam * uColorAccent * uAmount * uAccentAmt;
  gl_FragColor = finishFx(col);
}`,
  },

  // ── 07 · TOPOGRAFIA SOBEL NEON ─────────────────────────────────────────────
  {
    id: "sobel-topo",
    num: "07",
    label: "Sobel Topo",
    category: "dados",
    family: "CARTOGRAFIA / SOBEL",
    defaults: { amount: 1.0, scale: 1.0, param: 10.0, accentAmt: 1.0, accentSize: 1.0, speed: 0.35, invert: 0, mix: 1.0 },
    colors: { bg: "#14121c", fg: "#3864ff", accent: "#f51f2e" },
    colorLabels: { bg: "Mapa Base", fg: "Isolinhas", accent: "Feixe / Borda" },
    accentLabel: "FEIXE & BORDA",
    accentSizeLabel: "LARGURA FEIXE",
    paramLabel: "ISOLINHAS",
    paramRange: [3.0, 28.0],
    extras: [
      { id: "lineThick",  uniform: "uExtraA", label: "ESPESS. ISOLINHA", lo: 0.25,  hi: 3.0,  step: 0.02, default: 1.0 },
      { id: "edgeThresh", uniform: "uExtraB", label: "CORTE DE BORDA",   lo: -0.20, hi: 0.35, step: 0.01, default: 0.0 },
      { id: "elevFill",   uniform: "uExtraC", label: "PREENCHER RELEVO", lo: 0.0,   hi: 1.0,  step: 0.02, default: 0.0 },
    ],
    frag: `${GLSL_PREAMBLE}
void main() {
  float t = uTime * uSpeed * 0.30;
  float scanElev = 0.14 + 0.74 * tri(t);
  vec2 px = (1.25 / max(uResolution, vec2(1.0))) * max(0.4, uScale);
  float mc = localBlur(vUv, px);
  float mag = length(sobelGrad(vUv, px));
  float f = fract(mc * uParam - t * 1.8);
  float iso = smoothstep(0.085 * max(0.2, uExtraA), 0.0, min(f, 1.0 - f));
  float bw = 0.075 * max(0.1, uAccentSize);
  float band = (uSpeed > 0.01 && uAccentAmt > 0.005) ? smoothstep(bw, 0.0, abs(mc - scanElev)) : 0.0;
  vec3 col = uColorBg * (0.45 + mc * 0.95);
  if (uExtraC > 0.001) {
    col = mix(col, sampleSrc(vUv), clamp(uExtraC, 0.0, 1.0) * smoothstep(0.15, 0.85, mc));
  }
  float edge = smoothstep(max(0.01, 0.08 + uExtraB), max(0.12, 0.55 + uExtraB), mag) * uAmount;
  col += edge * mix(uColorFg, uColorAccent, clamp(uAccentAmt, 0.0, 1.0)) * (0.45 + 0.65 * clamp(uAccentAmt, 0.0, 1.5));
  col += iso * (0.28 + 0.72 * smoothstep(0.10, 0.85, mc)) * uColorFg * uAmount;
  col += band * uColorAccent * uAmount * uAccentAmt;
  gl_FragColor = finishFx(col);
}`,
  },

  // ── 10 · GRAVURA EM AÇO & HALFTONE RISOGRAPH ──────────────────────────────
  {
    id: "steel-engrave",
    num: "10",
    label: "Gravura Riso",
    category: "gravura",
    family: "GRAVURA / RISOGRAPH",
    defaults: { amount: 1.0, scale: 1.0, param: 0.78, accentAmt: 1.0, accentSize: 1.0, speed: 0.25, invert: 0, mix: 1.0 },
    colors: { bg: "#f2ede3", fg: "#0b0a0d", accent: "#e01a2e" },
    colorLabels: { bg: "Papel", fg: "Gravura", accent: "Tinta Riso" },
    accentLabel: "CAMADA RISO",
    accentSizeLabel: "PONTO RISO",
    paramLabel: "TINTA RISO",
    paramRange: [0.0, 1.5],
    extras: [
      { id: "hatchAng",   uniform: "uExtraA", label: "ÂNGULO HACHURA", lo: -1.57, hi: 1.57, step: 0.02, default: 0.0 },
      { id: "regOffset",  uniform: "uExtraB", label: "DESALINHAR RISO", lo: -1.5,  hi: 1.5,  step: 0.02, default: 0.0 },
      { id: "paperGrain", uniform: "uExtraC", label: "FIBRA DO PAPEL",  lo: 0.0,   hi: 1.0,  step: 0.02, default: 0.0 },
    ],
    frag: `${GLSL_PREAMBLE}
void main() {
  float t = uTime * uSpeed * 0.25;
  float press = uSpeed > 0.01 ? tri(t) : 0.5;
  vec2 reg = (vec2(press - 0.5, 0.5 - press) + vec2(uExtraB * 0.6, -uExtraB * 0.4)) * vec2(0.016, 0.010) * uAmount;
  float lv = luma(sampleSrc(vUv));
  float lv2 = luma(sampleSrc(vUv + reg));
  float sc = max(0.3, uScale);
  vec2 rv = abs(uExtraA) > 0.001
    ? mat2(cos(uExtraA), -sin(uExtraA), sin(uExtraA), cos(uExtraA)) * (vUv - 0.5) + 0.5
    : vUv;
  float h1 = abs(fract((rv.x + rv.y) * 42.0 * sc) - 0.5) * 2.0;
  float h2 = abs(fract((rv.x - rv.y) * 42.0 * sc) - 0.5) * 2.0;
  float ink1 = smoothstep(lv * 0.95 - 0.05, lv * 0.95 + 0.05, h1);
  float ink2 = smoothstep(lv * 1.45 - 0.05, lv * 1.45 + 0.05, h2) * smoothstep(0.55, 0.15, lv);
  float blackInk = clamp(max(ink1, ink2), 0.0, 1.0);
  float ang = 0.45 + t * 1.570796 + uExtraA;
  vec2 g = mat2(cos(ang), -sin(ang), sin(ang), cos(ang)) * vUv * 46.0 * sc;
  float dotRad = (1.0 - lv2) * 0.84 * max(0.15, uAccentSize);
  float redDot = smoothstep(dotRad + 0.06, dotRad - 0.06, length(fract(g) - 0.5) * 1.42);
  vec3 col = uColorBg;
  col = mix(col, uColorAccent, clamp(redDot * smoothstep(0.16, 0.78, lv2) * clamp(uParam, 0.0, 1.5) * uAmount * uAccentAmt, 0.0, 1.0));
  col = mix(col, uColorFg, blackInk);
  if (uExtraC > 0.001) {
    col += (vnoise(gl_FragCoord.xy * 0.35) - 0.5) * 0.14 * uExtraC;
  }
  gl_FragColor = finishFx(col);
}`,
  },

  // ── 11 · DITHER ORDENADO BAYER 1-BIT ───────────────────────────────────────
  {
    id: "bayer-1bit",
    num: "11",
    label: "Bayer 1-Bit",
    category: "dither",
    family: "QUANTIZAÇÃO / 1-BIT",
    defaults: { amount: 1.0, scale: 1.0, param: 0.24, accentAmt: 1.0, accentSize: 1.0, speed: 0.0, invert: 0, mix: 1.0 },
    colors: { bg: "#09090c", fg: "#f5f0e8", accent: "#e61c2b" },
    colorLabels: { bg: "Fundo", fg: "Luz 1-Bit", accent: "Faixa Cor" },
    accentLabel: "FAIXA ACENTO",
    accentSizeLabel: "LARGURA FAIXA",
    paramLabel: "FAIXA CARMIM",
    paramRange: [0.0, 0.65],
    extras: [
      { id: "contrast", uniform: "uExtraA", label: "CONTRASTE 1-BIT", lo: 0.4, hi: 2.5, step: 0.02, default: 1.0 },
      { id: "levels",   uniform: "uExtraB", label: "NÍVEIS DE TOM",   lo: 0.0, hi: 1.0, step: 0.02, default: 0.0 },
      { id: "scanline", uniform: "uExtraC", label: "LINHAS MONITOR",  lo: 0.0, hi: 1.0, step: 0.02, default: 0.0 },
    ],
    frag: `${GLSL_PREAMBLE}
float bayer4(vec2 p) {
  vec2 c = mod(floor(p), 4.0);
  int idx = int(c.y) * 4 + int(c.x);
  if (idx == 0)  return 0.0 / 16.0;  if (idx == 1)  return 8.0 / 16.0;
  if (idx == 2)  return 2.0 / 16.0;  if (idx == 3)  return 10.0 / 16.0;
  if (idx == 4)  return 12.0 / 16.0; if (idx == 5)  return 4.0 / 16.0;
  if (idx == 6)  return 14.0 / 16.0; if (idx == 7)  return 6.0 / 16.0;
  if (idx == 8)  return 3.0 / 16.0;  if (idx == 9)  return 11.0 / 16.0;
  if (idx == 10) return 1.0 / 16.0;  if (idx == 11) return 9.0 / 16.0;
  if (idx == 12) return 15.0 / 16.0; if (idx == 13) return 7.0 / 16.0;
  if (idx == 14) return 13.0 / 16.0;
  return 5.0 / 16.0;
}
void main() {
  float expSweep = uSpeed > 0.01 ? (0.76 + 0.52 * tri(uTime * uSpeed * 0.28)) : 1.0;
  float rawL = luma(sampleSrc(vUv));
  if (abs(uExtraA - 1.0) > 0.001) rawL = clamp((rawL - 0.5) * uExtraA + 0.5, 0.0, 1.0);
  float lv = clamp(pow(rawL, 1.08) * expSweep * uAmount, 0.0, 1.0);
  float th = bayer4(gl_FragCoord.xy / max(1.0, 2.0 / max(0.3, uScale)));
  vec3 col = uColorBg;
  if (lv > th + 0.10) col = uColorFg;
  else if (uAccentAmt > 0.01 && lv > th - uParam * uAccentSize && lv > 0.20) {
    col = mix(uColorBg, uColorAccent, clamp(uAccentAmt, 0.0, 1.0));
  }
  if (uExtraB > 0.001) {
    float q = floor(lv * 4.0 + th) / 4.0;
    col = mix(col, mix(uColorBg, uColorFg, q), clamp(uExtraB, 0.0, 1.0));
  }
  if (uExtraC > 0.001) {
    float sl = 0.5 + 0.5 * sin(gl_FragCoord.y * 3.14159265);
    col *= mix(1.0, 0.55 + 0.45 * sl, clamp(uExtraC, 0.0, 1.0));
  }
  gl_FragColor = finishFx(col);
}`,
  },

  // ── 12 · MATRIZ DE GLIFOS (RYOJI IKEDA) ────────────────────────────────────
  {
    id: "glyph-matrix",
    num: "12",
    label: "Matriz Glifos",
    category: "dados",
    family: "TIPOGRAFIA / DATA",
    defaults: { amount: 1.0, scale: 1.0, param: 52.0, accentAmt: 1.0, accentSize: 1.0, speed: 0.35, invert: 0, mix: 1.0 },
    colors: { bg: "#08080a", fg: "#f4f6ff", accent: "#e61c2b" },
    colorLabels: { bg: "Fundo", fg: "Glifos", accent: "Feixe Scanner" },
    accentLabel: "FEIXE SCANNER",
    accentSizeLabel: "ESPESS. FEIXE",
    paramLabel: "COLUNAS",
    paramRange: [18.0, 96.0],
    extras: [
      { id: "threshold", uniform: "uExtraA", label: "CORTE SILÊNCIO",  lo: -0.25, hi: 0.35, step: 0.01, default: 0.0 },
      { id: "srcTint",   uniform: "uExtraB", label: "COR DA FONTE",    lo: 0.0,   hi: 1.0,  step: 0.02, default: 0.0 },
      { id: "gridLines", uniform: "uExtraC", label: "GRADE DE CÉLULAS", lo: 0.0,  hi: 1.0,  step: 0.02, default: 0.0 },
    ],
    frag: `${GLSL_PREAMBLE}
void main() {
  float cells = floor(max(12.0, uParam * max(0.4, uScale)));
  float aspect = uResolution.x / max(1.0, uResolution.y);
  vec2 grid = vec2(cells * aspect, cells);
  vec2 cid = floor(vUv * grid);
  vec2 loc = fract(vUv * grid);
  float scanRow = floor(fract(uTime * uSpeed * 0.24) * grid.y);
  float bandRows = max(0.35, 1.2 * uAccentSize);
  bool isScan = uSpeed > 0.01 && uAccentAmt > 0.01 && abs(cid.y - scanRow) <= bandRows;
  vec3 srcC = sampleSrc((cid + 0.5) / grid);
  float lv = clamp((luma(srcC) - uExtraA) * (isScan ? (1.0 + 0.32 * uAccentAmt) : 1.0) * uAmount, 0.0, 1.0);
  vec2 a = abs(loc - 0.5);
  bool on = false;
  if (lv > 0.80)      on = (loc.x > 0.12 && loc.x < 0.88 && loc.y > 0.12 && loc.y < 0.88);
  else if (lv > 0.62) on = (((a.x > 0.24 || a.y > 0.24) && a.x < 0.42 && a.y < 0.42) || (a.x < 0.12 && a.y < 0.12));
  else if (lv > 0.44) on = ((a.x < 0.11 && a.y < 0.42) || (a.y < 0.11 && a.x < 0.42));
  else if (lv > 0.28) on = (a.y < 0.10 && a.x < 0.36);
  else if (lv > 0.15) on = (a.x < 0.13 && a.y < 0.13);
  vec3 col = uColorBg;
  if (on) {
    vec3 baseFg = uExtraB > 0.001 ? mix(uColorFg, srcC * 1.25, clamp(uExtraB, 0.0, 1.0)) : uColorFg;
    vec3 glyphCol = mix(baseFg * 0.55, baseFg, smoothstep(0.25, 0.80, lv));
    col = isScan ? mix(glyphCol, uColorAccent, clamp(uAccentAmt, 0.0, 1.0)) : glyphCol;
  } else if (uExtraC > 0.001 && (loc.x < 0.06 || loc.y < 0.06)) {
    col = mix(col, uColorFg * 0.35, clamp(uExtraC, 0.0, 1.0));
  }
  gl_FragColor = finishFx(col);
}`,
  },

  // ── 14 · RELIGHTING 3D ANAMÓRFICO ──────────────────────────────────────────
  {
    id: "relight-3d",
    num: "14",
    label: "Relight 3D",
    category: "relevo3d",
    family: "CINEMA / ILUMINAÇÃO",
    defaults: { amount: 1.0, scale: 1.0, param: 0.85, accentAmt: 1.0, accentSize: 1.0, speed: 0.45, invert: 0, mix: 1.0 },
    colors: { bg: "#1c1826", fg: "#ffd8cc", accent: "#f252e0" },
    colorLabels: { bg: "Ambiente", fg: "Luz Principal", accent: "Feixe Anamórf." },
    accentLabel: "FEIXE ANAMÓRF.",
    accentSizeLabel: "ALCANCE FEIXE",
    paramLabel: "ÂNGULO LUZ",
    paramRange: [0.0, 6.283],
    extras: [
      { id: "specPow",   uniform: "uExtraA", label: "BRILHO METÁLICO", lo: 0.25,  hi: 3.0,  step: 0.02, default: 1.0 },
      { id: "elev",      uniform: "uExtraB", label: "ALTURA DA LUZ",   lo: 0.10,  hi: 1.25, step: 0.02, default: 0.55 },
      { id: "streakAng", uniform: "uExtraC", label: "ÂNGULO ANAMÓRF.", lo: -1.57, hi: 1.57, step: 0.02, default: 0.0 },
    ],
    frag: `${GLSL_PREAMBLE}
void main() {
  float ang = uParam + uTime * uSpeed * 1.1;
  vec3 L1 = normalize(vec3(cos(ang) * 0.85, sin(ang) * 0.65, max(0.08, uExtraB)));
  vec3 L2 = normalize(vec3(-cos(ang) * 0.9, -sin(ang) * 0.4, 0.35));
  vec2 px = (1.4 / max(uResolution, vec2(1.0))) * max(0.4, uScale);
  vec3 base = sampleSrc(vUv);
  float lv = luma(base);
  vec2 gr = sobelGrad(vUv, px) * 5.2 * uAmount;
  vec3 N = normalize(vec3(-gr.x, -gr.y, 1.0));
  float d1 = max(0.0, dot(N, L1));
  float d2 = max(0.0, dot(N, L2));
  vec3 H = normalize(L1 + vec3(0.0, 0.0, 1.0));
  float spec = pow(max(0.0, dot(N, H)), 16.0 / max(0.25, uExtraA)) * lv * uAmount * (0.5 + 0.5 * uExtraA);
  float streak = 0.0;
  float reach = 0.10 * max(0.1, uAccentSize);
  vec2 sDir = vec2(cos(uExtraC), sin(uExtraC));
  if (uAccentAmt > 0.005) {
    for (int i = -5; i <= 5; i++) {
      float fi = float(i) / 5.0;
      float sl = luma(sampleSrc(vUv + sDir * (fi * reach)));
      float w = 1.0 - abs(fi);
      streak += smoothstep(0.68, 0.98, sl) * w * w;
    }
    streak = streak * 0.045 * uAmount * uAccentAmt;
  }
  vec3 col = base * (uColorBg + d1 * uColorFg * 1.25 + d2 * (uColorBg * 2.2 + vec3(0.10, 0.20, 0.55)))
           + spec * mix(uColorFg, uColorAccent, 0.65) * max(0.2, uAccentAmt)
           + streak * uColorAccent;
  gl_FragColor = finishFx(col);
}`,
  },

  // ── 17 · PONTILHISMO GRÃO DE PRATA (BLUE-NOISE) ────────────────────────────
  {
    id: "stipple-grain",
    num: "17",
    label: "Grão de Prata",
    category: "dither",
    family: "STIPPLING / 16MM",
    defaults: { amount: 1.0, scale: 1.0, param: 1.35, accentAmt: 1.0, accentSize: 1.0, speed: 1.0, invert: 0, mix: 1.0 },
    colors: { bg: "#08080a", fg: "#f5f2eb", accent: "#ada3b8" },
    colorLabels: { bg: "Fundo", fg: "Prata Alta", accent: "Meio-Tom" },
    accentLabel: "MEIO-TOM GRÃO",
    accentSizeLabel: "FAIXA MEIO-TOM",
    paramLabel: "CONTRASTE",
    paramRange: [0.5, 2.6],
    extras: [
      { id: "bias",      uniform: "uExtraA", label: "EXPOSIÇÃO / BIAS", lo: -0.35, hi: 0.35, step: 0.01, default: 0.0 },
      { id: "softGrain", uniform: "uExtraB", label: "GRÃO ANALÓGICO",   lo: 0.0,   hi: 1.0,  step: 0.02, default: 0.0 },
      { id: "srcColor",  uniform: "uExtraC", label: "COR PELÍCULA",     lo: 0.0,   hi: 1.0,  step: 0.02, default: 0.0 },
    ],
    frag: `${GLSL_PREAMBLE}
void main() {
  float fIdx = uSpeed > 0.01 ? floor(uTime * uSpeed * 14.0) : 0.0;
  vec3 srcC = sampleSrc(vUv);
  float lv = clamp((luma(srcC) - 0.5) * uParam * uAmount + 0.5 + uExtraA, 0.0, 1.0);
  vec2 sp = floor(gl_FragCoord.xy / max(1.0, 1.0 / max(0.3, uScale)));
  float ign = fract(52.9829189 * fract(dot(sp + vec2(fIdx * 13.0, fIdx * 29.0), vec2(0.06711056, 0.00583715))));
  float th = mix(ign, hash21(sp + vec2(fIdx * 7.1, -fIdx * 11.3)), 0.35);
  vec3 col = uColorBg;
  if (lv > th * 0.85 + 0.25) col = uColorFg;
  else if (uAccentAmt > 0.01 && lv > th - (uAccentSize - 1.0) * 0.15) {
    col = mix(uColorBg, uColorAccent, clamp(uAccentAmt, 0.0, 1.0));
  }
  if (uExtraB > 0.001) {
    float soft = clamp(lv + (th - 0.5) * 0.45, 0.0, 1.0);
    col = mix(col, mix(uColorBg, uColorFg, soft), clamp(uExtraB, 0.0, 1.0));
  }
  if (uExtraC > 0.001) {
    col = mix(col, col * (srcC / max(0.08, luma(srcC))), clamp(uExtraC, 0.0, 1.0));
  }
  gl_FragColor = finishFx(col);
}`,
  },

  // ── 20 · DECOMPOSIÇÃO QUADTREE BLUEPRINT ───────────────────────────────────
  {
    id: "quadtree",
    num: "20",
    label: "Quadtree HUD",
    category: "dados",
    family: "VISÃO COMP. / HUD",
    defaults: { amount: 1.0, scale: 1.0, param: 0.09, accentAmt: 1.0, accentSize: 1.0, speed: 0.0, invert: 0, mix: 1.0 },
    colors: { bg: "#181822", fg: "#2962ff", accent: "#e61c2b" },
    colorLabels: { bg: "Base Grade", fg: "Malha Média", accent: "Célula Quente" },
    accentLabel: "CÉLULA QUENTE",
    accentSizeLabel: "ESPESS. GRADE",
    paramLabel: "LIMIAR DETALHE",
    paramRange: [0.02, 0.32],
    extras: [
      { id: "wireOnly",  uniform: "uExtraA", label: "MODO BLUEPRINT", lo: 0.0, hi: 1.0, step: 0.02, default: 0.0 },
      { id: "crosshair", uniform: "uExtraB", label: "MIRAS / CRUCETA", lo: 0.0, hi: 1.0, step: 0.02, default: 0.0 },
      { id: "contrast",  uniform: "uExtraC", label: "CONTRASTE CÉLULA", lo: 0.4, hi: 2.2, step: 0.02, default: 1.0 },
    ],
    frag: `${GLSL_PREAMBLE}
float cellContrast(vec2 uv, vec2 n) {
  vec2 b = floor(uv * n) / n;
  vec2 h = 0.5 / n;
  float a = luma(sampleSrc(b + vec2(h.x * 0.5, h.y * 0.5)));
  float c = luma(sampleSrc(b + vec2(h.x * 1.5, h.y * 0.5)));
  float d = luma(sampleSrc(b + vec2(h.x * 0.5, h.y * 1.5)));
  float e = luma(sampleSrc(b + vec2(h.x * 1.5, h.y * 1.5)));
  return max(max(a, c), max(d, e)) - min(min(a, c), min(d, e));
}
void main() {
  float autoTh = uSpeed > 0.01 ? (0.04 + 0.16 * tri(uTime * uSpeed * 0.24)) : uParam;
  float th = clamp(autoTh / max(0.3, uAmount), 0.015, 0.45);
  float aspect = uResolution.x / max(1.0, uResolution.y);
  vec2 n = vec2(floor(4.0 * max(0.5, uScale) * aspect), floor(4.0 * max(0.5, uScale)));
  int depth = 1;
  if (cellContrast(vUv, n) > th)                 { n *= 2.0; depth = 2; }
  if (depth == 2 && cellContrast(vUv, n) > th * 0.95) { n *= 2.0; depth = 3; }
  if (depth == 3 && cellContrast(vUv, n) > th * 0.90) { n *= 2.0; depth = 4; }
  if (depth == 4 && cellContrast(vUv, n) > th * 0.85) { n *= 2.0; depth = 5; }
  vec2 cid = floor(vUv * n);
  vec2 fl = fract(vUv * n);
  vec3 c = sampleSrc((cid + 0.5) / n);
  vec3 cAdj = abs(uExtraC - 1.0) > 0.001 ? clamp((c - 0.5) * uExtraC + 0.5, 0.0, 1.0) : c;
  vec2 bw = max(vec2(0.016), n / max(uResolution, vec2(1.0)) * 1.4) * max(0.25, uAccentSize);
  vec3 col = cAdj * (depth >= 4 ? vec3(1.08, 1.08, 1.12) : vec3(0.76, 0.76, 0.82));
  if (uExtraA > 0.001) col = mix(col, uColorBg, clamp(uExtraA, 0.0, 1.0));
  if (uExtraB > 0.001 && depth >= 3) {
    vec2 cd = abs(fl - 0.5);
    if ((cd.x < bw.x * 0.8 && cd.y < 0.18) || (cd.y < bw.y * 0.8 && cd.x < 0.18)) {
      col = mix(col, uColorAccent, clamp(uExtraB, 0.0, 1.0));
    }
  }
  if (fl.x < bw.x || fl.y < bw.y) {
    if (depth >= 4 && luma(c) > 0.48 && uAccentAmt > 0.01) {
      col = mix(uColorFg, uColorAccent, clamp(uAccentAmt, 0.0, 1.0));
    } else if (depth >= 3) {
      col = uColorFg;
    } else {
      col = uColorBg + vec3(0.16);
    }
  }
  gl_FragColor = finishFx(col);
}`,
  },

  // ── 21 · MEZZOTINTA & COBRE RASPADO ────────────────────────────────────────
  {
    id: "mezzotint",
    num: "21",
    label: "Mezzotinta",
    category: "gravura",
    family: "GRAVURA / METAL",
    defaults: { amount: 1.0, scale: 1.0, param: 1.05, accentAmt: 0.65, accentSize: 1.0, speed: 0.0, invert: 0, mix: 1.0 },
    colors: { bg: "#0a0809", fg: "#f2e3d4", accent: "#c98653" },
    colorLabels: { bg: "Cobre Escuro", fg: "Brunido", accent: "Brilho Cobre" },
    accentLabel: "TOM COBRE",
    accentSizeLabel: "GRANULAÇÃO",
    paramLabel: "BRUNIMENTO",
    paramRange: [0.45, 1.80],
    extras: [
      { id: "angle",    uniform: "uExtraA", label: "ÂNGULO RASPAGEM", lo: -1.57, hi: 1.57, step: 0.02, default: 0.0 },
      { id: "softness", uniform: "uExtraB", label: "MACIEZ DO COBRE", lo: 0.15,  hi: 2.5,  step: 0.02, default: 1.0 },
      { id: "vignette", uniform: "uExtraC", label: "VINHETA PRENSA",  lo: 0.0,   hi: 1.0,  step: 0.02, default: 0.0 },
    ],
    frag: `${GLSL_PREAMBLE}
void main() {
  float burnish = uParam * (uSpeed > 0.01 ? (0.78 + 0.44 * tri(uTime * uSpeed * 0.26)) : 1.0) * uAmount;
  float lv = clamp(pow(luma(sampleSrc(vUv)), 1.12) * burnish, 0.0, 1.0);
  vec2 fc = abs(uExtraA) > 0.001
    ? mat2(cos(uExtraA), -sin(uExtraA), sin(uExtraA), cos(uExtraA)) * gl_FragCoord.xy
    : gl_FragCoord.xy;
  vec2 p = fc * max(0.3, uScale * max(0.35, uAccentSize));
  float n1 = hash21(floor(vec2(p.x * 0.9 + p.y * 0.35, p.y * 1.1)));
  float n2 = hash21(floor(vec2(p.x * 1.1, p.y * 0.9 - p.x * 0.35)));
  float burr = n1 * 0.42 + n2 * 0.38 + hash21(floor(p)) * 0.20;
  float sw = 0.14 * max(0.1, uExtraB);
  float lit = smoothstep(burr - sw, burr + sw, lv);
  float mid = smoothstep(0.18, 0.78, lv);
  vec3 tint = mix(uColorFg, uColorAccent, clamp(uAccentAmt * 0.55 * (1.0 - mid * 0.5), 0.0, 0.85));
  vec3 col = mix(uColorBg, tint, lit);
  if (uExtraC > 0.001) {
    float vd = length(vUv - 0.5) * 1.42;
    col = mix(col, uColorBg, clamp(smoothstep(0.45, 1.15, vd) * uExtraC, 0.0, 1.0));
  }
  gl_FragColor = finishFx(col);
}`,
  },

  // ── 24 · DIFUSÃO ATKINSON 1984 (1-BIT) ─────────────────────────────────────
  {
    id: "atkinson-1bit",
    num: "24",
    label: "Atkinson 1-Bit",
    category: "dither",
    family: "DITHER / 1-BIT",
    defaults: { amount: 1.0, scale: 1.0, param: 1.05, accentAmt: 0.0, accentSize: 1.0, speed: 0.0, invert: 0, mix: 1.0 },
    colors: { bg: "#0a0a0d", fg: "#f4f2ec", accent: "#d9624c" },
    colorLabels: { bg: "Tinta", fg: "Papel 1-Bit", accent: "Realce Borda" },
    accentLabel: "HALO BORDA",
    accentSizeLabel: "ESPESS. HALO",
    paramLabel: "EXPOSIÇÃO",
    paramRange: [0.45, 1.85],
    extras: [
      { id: "sharpen",   uniform: "uExtraA", label: "NITIDEZ ATKINSON", lo: 0.0,  hi: 2.5, step: 0.02, default: 0.95 },
      { id: "bias",      uniform: "uExtraB", label: "LIMIAR TINTA",     lo: -0.3, hi: 0.3, step: 0.01, default: 0.0 },
      { id: "paperTint", uniform: "uExtraC", label: "COR DA FONTE",     lo: 0.0,  hi: 1.0, step: 0.02, default: 0.0 },
    ],
    frag: `${GLSL_PREAMBLE}
void main() {
  float expV = uParam * (uSpeed > 0.01 ? (0.75 + 0.50 * tri(uTime * uSpeed * 0.26)) : 1.0) * uAmount;
  vec2 px = 1.2 / max(uResolution, vec2(1.0));
  vec3 srcC = sampleSrc(vUv);
  float lv = luma(srcC);
  float bl = localBlur(vUv, px);
  float sharp = clamp(pow(max(0.0, lv + (lv - bl) * uExtraA + uExtraB), 1.06) * expV, 0.0, 1.0);
  vec2 sp = floor(gl_FragCoord.xy / max(1.0, 1.0 / max(0.3, uScale)));
  float ign = fract(52.9829189 * fract(dot(sp, vec2(0.06711056, 0.00583715))));
  vec3 col = sharp > ign ? uColorFg : uColorBg;
  if (uExtraC > 0.001 && sharp > ign) {
    col = mix(col, srcC * 1.15, clamp(uExtraC, 0.0, 1.0));
  }
  if (uAccentAmt > 0.01) {
    float edge = smoothstep(0.18 / max(0.2, uAccentSize), 0.55, abs(lv - bl) * 2.5);
    col = mix(col, uColorAccent, edge * clamp(uAccentAmt, 0.0, 1.0));
  }
  gl_FragColor = finishFx(col);
}`,
  },

  // ── 28 · RIDGELINE PLOT (JOY DIVISION) ─────────────────────────────────────
  {
    id: "ridgeline",
    num: "28",
    label: "Ridgeline 3D",
    category: "dados",
    family: "DADOS / PERFIL 3D",
    defaults: { amount: 1.0, scale: 1.0, param: 44.0, accentAmt: 1.0, accentSize: 1.0, speed: 0.30, invert: 0, mix: 1.0 },
    colors: { bg: "#08080c", fg: "#f5f5fa", accent: "#eb1f2e" },
    colorLabels: { bg: "Fundo", fg: "Linhas", accent: "Feixe Scanner" },
    accentLabel: "FEIXE SCANNER",
    accentSizeLabel: "LARGURA FEIXE",
    paramLabel: "LINHAS",
    paramRange: [18.0, 78.0],
    extras: [
      { id: "lineThick", uniform: "uExtraA", label: "ESPESSURA LINHA",  lo: 0.35, hi: 3.5, step: 0.05, default: 1.0 },
      { id: "curveExp",  uniform: "uExtraB", label: "CURVA DOS PICOS",  lo: 0.40, hi: 3.0, step: 0.02, default: 1.25 },
      { id: "fillGlow",  uniform: "uExtraC", label: "BRILHO SOB PICOS", lo: 0.0,  hi: 1.0, step: 0.02, default: 0.0 },
    ],
    frag: `${GLSL_PREAMBLE}
void main() {
  float amp = 0.092 * max(0.15, uAmount);
  float rows = floor(max(14.0, uParam * max(0.5, uScale)));
  float scanR = floor(fract(uTime * uSpeed * 0.24) * rows);
  float scanW = max(0.25, 1.1 * uAccentSize);
  vec3 col = uColorBg;
  vec2 px = 1.5 / max(uResolution, vec2(1.0));
  float lineH = (1.6 * max(0.25, uExtraA)) / max(1.0, uResolution.y);

  float curRow = floor(vUv.y * rows);
  for (int dr = 3; dr >= -4; dr--) {
    float r = curRow + float(dr);
    if (r < 0.0 || r >= rows) continue;
    float baseY = (r + 0.5) / rows;
    float elev = localBlur(vec2(vUv.x, clamp(baseY, 0.01, 0.99)), px);
    float ridgeY = baseY + pow(elev, max(0.25, uExtraB)) * amp;
    if (vUv.y < ridgeY) {
      if (uExtraC > 0.001) {
        float depthFill = clamp(1.0 - (ridgeY - vUv.y) / max(0.005, amp), 0.0, 1.0);
        col = mix(uColorBg, uColorFg * 0.42, depthFill * clamp(uExtraC, 0.0, 1.0));
      } else {
        col = uColorBg;
      }
    }
    if (abs(vUv.y - ridgeY) < lineH) {
      float bVal = clamp(0.32 + elev * 0.88, 0.0, 1.0);
      bool isHot = uSpeed > 0.01 && uAccentAmt > 0.01 && abs(r - scanR) <= scanW;
      vec3 lineCol = isHot ? mix(uColorFg, uColorAccent, clamp(uAccentAmt, 0.0, 1.0)) : uColorFg;
      col = lineCol * bVal;
    }
  }
  gl_FragColor = finishFx(col);
}`,
  },

  // ── 29 · CAMPO VETORIAL DE GRADIENTE ───────────────────────────────────────
  {
    id: "vector-field",
    num: "29",
    label: "Campo Vetorial",
    category: "dados",
    family: "CIÊNCIA / VETORES",
    defaults: { amount: 1.0, scale: 1.0, param: 42.0, accentAmt: 1.0, accentSize: 1.0, speed: 0.0, invert: 0, mix: 1.0 },
    colors: { bg: "#08080c", fg: "#3d75ff", accent: "#eb2130" },
    colorLabels: { bg: "Fundo", fg: "Agulhas", accent: "Pico Vetor" },
    accentLabel: "AGULHAS PICO",
    accentSizeLabel: "ESPESS. AGULHA",
    paramLabel: "DENSIDADE",
    paramRange: [16.0, 84.0],
    extras: [
      { id: "rotOffset", uniform: "uExtraA", label: "ROTAÇÃO AGULHAS", lo: -3.14, hi: 3.14, step: 0.02, default: 0.0 },
      { id: "tipSize",   uniform: "uExtraB", label: "PONTA DA SETA",   lo: 0.0,   hi: 2.5,  step: 0.02, default: 1.0 },
      { id: "bgGhost",   uniform: "uExtraC", label: "FUNDO FANTASMA",  lo: 0.0,   hi: 0.85, step: 0.02, default: 0.0 },
    ],
    frag: `${GLSL_PREAMBLE}
void main() {
  float aspect = uResolution.x / max(1.0, uResolution.y);
  vec2 cells = floor(vec2(uParam * aspect, uParam) * max(0.4, uScale));
  vec2 cid = floor(vUv * cells);
  vec2 loc = fract(vUv * cells) - 0.5;
  vec2 suv = (cid + 0.5) / cells;
  float lv = luma(sampleSrc(suv));
  vec2 gr = sobelGrad(suv, 1.5 / max(uResolution, vec2(1.0)));
  float gMag = length(gr);
  vec3 col = uExtraC > 0.001 ? mix(uColorBg, sampleSrc(vUv), clamp(uExtraC, 0.0, 0.85)) : uColorBg;
  if (lv < 0.07 && gMag < 0.07) {
    gl_FragColor = finishFx(col);
    return;
  }
  float ang = atan(gr.y, gr.x) + 1.570796 + uExtraA;
  vec2 p = mat2(cos(ang), sin(ang), -sin(ang), cos(ang)) * loc;
  float pulse = uSpeed > 0.01 ? (0.65 + 0.45 * tri(uTime * uSpeed * 0.28)) : 1.0;
  float halfL = clamp(0.16 + lv * 0.36, 0.10, 0.48) * pulse * uAmount;
  float thick = 0.088 * max(0.25, uAccentSize);
  if (abs(p.y) < thick && abs(p.x) < halfL) {
    vec3 baseCol = lv > 0.55 ? mix(uColorFg, vec3(0.97), 0.6) : uColorFg;
    col = (gMag > 0.28 && uAccentAmt > 0.01) ? mix(baseCol, uColorAccent, clamp(uAccentAmt, 0.0, 1.0)) : baseCol;
  }
  if (uExtraB > 0.01 && length(p - vec2(halfL, 0.0)) < 0.10 * max(0.4, uAccentSize) * uExtraB) {
    col = mix(uColorFg, vec3(1.0), 0.75);
  }
  gl_FragColor = finishFx(col);
}`,
  },

  // (Desabilitado a pedido: 30 · feature-mesh / Malha de Nós)

  // ── 33 · BARRAS DE DENSIDADE VERTICAL (BARCODE) ────────────────────────────
  {
    id: "density-bars",
    num: "33",
    label: "Barcode Barras",
    category: "dados",
    family: "MINIMAL / BARCODE",
    defaults: { amount: 1.0, scale: 1.0, param: 56.0, accentAmt: 1.0, accentSize: 1.0, speed: 0.30, invert: 0, mix: 1.0 },
    colors: { bg: "#08080a", fg: "#f5f2eb", accent: "#e61c2b" },
    colorLabels: { bg: "Fundo", fg: "Barras", accent: "Feixe Scanner" },
    accentLabel: "FEIXE SCANNER",
    accentSizeLabel: "LARGURA FEIXE",
    paramLabel: "BARRAS",
    paramRange: [16.0, 128.0],
    extras: [
      { id: "angle",   uniform: "uExtraA", label: "ÂNGULO BARRAS",  lo: -1.57, hi: 1.57, step: 0.02, default: 0.0 },
      { id: "duty",    uniform: "uExtraB", label: "LARGURA MÁXIMA", lo: 0.25,  hi: 1.40, step: 0.02, default: 0.94 },
      { id: "srcTint", uniform: "uExtraC", label: "COR DA FONTE",   lo: 0.0,   hi: 1.0,  step: 0.02, default: 0.0 },
    ],
    frag: `${GLSL_PREAMBLE}
void main() {
  float cols = floor(max(12.0, uParam * max(0.4, uScale)));
  vec2 buv = abs(uExtraA) > 0.001
    ? mat2(cos(uExtraA), -sin(uExtraA), sin(uExtraA), cos(uExtraA)) * (vUv - 0.5) + 0.5
    : vUv;
  float colId = floor(buv.x * cols);
  float local = abs(fract(buv.x * cols) - 0.5) * 2.0;
  float redCol = floor(fract(uTime * uSpeed * 0.24) * cols);
  float beamCols = max(0.25, 1.2 * uAccentSize);
  vec2 sampleUv = abs(uExtraA) > 0.001
    ? mat2(cos(-uExtraA), -sin(-uExtraA), sin(-uExtraA), cos(-uExtraA)) * (vec2((colId + 0.5) / cols, buv.y) - 0.5) + 0.5
    : vec2((colId + 0.5) / cols, vUv.y);
  vec3 srcC = sampleSrc(sampleUv);
  float lv = clamp(luma(srcC) * 1.12 * uAmount, 0.0, 1.0);
  vec3 col = uColorBg;
  if (local < lv * uExtraB) {
    vec3 barFg = uExtraC > 0.001 ? mix(uColorFg, srcC * 1.2, clamp(uExtraC, 0.0, 1.0)) : uColorFg;
    bool isHot = uSpeed > 0.01 && uAccentAmt > 0.01 && abs(colId - redCol) <= beamCols;
    col = isHot ? mix(barFg, uColorAccent, clamp(uAccentAmt, 0.0, 1.0)) : barFg;
  }
  gl_FragColor = finishFx(col);
}`,
  },

  // ── 34 · ISOLINHAS MARCHING SQUARES (CARTOGRAFIA) ──────────────────────────
  {
    id: "marching-iso",
    num: "34",
    label: "Marching Mapa",
    category: "dados",
    family: "CARTOGRAFIA / GIS",
    defaults: { amount: 1.0, scale: 1.0, param: 12.0, accentAmt: 1.0, accentSize: 1.0, speed: 0.25, invert: 0, mix: 1.0 },
    colors: { bg: "#f4f1eb", fg: "#0d0d12", accent: "#e01a29" },
    colorLabels: { bg: "Papel Mapa", fg: "Curvas Finas", accent: "Curva Mestra" },
    accentLabel: "CURVA MESTRA",
    accentSizeLabel: "ESPESS. LINHA",
    paramLabel: "NÍVEIS COTA",
    paramRange: [4.0, 28.0],
    extras: [
      { id: "majorFreq", uniform: "uExtraA", label: "PASSO MESTRA",   lo: 2.0, hi: 10.0, step: 1.0,  default: 4.0 },
      { id: "shadeAmt",  uniform: "uExtraB", label: "SOMBRA TERRENO", lo: 0.0, hi: 3.0,  step: 0.05, default: 1.0 },
      { id: "srcTint",   uniform: "uExtraC", label: "COR NO MAPA",    lo: 0.0, hi: 1.0,  step: 0.02, default: 0.0 },
    ],
    frag: `${GLSL_PREAMBLE}
void main() {
  float levels = uParam * max(0.4, uScale);
  float shift = uTime * uSpeed * 0.65;
  vec2 px = (1.25 * max(0.4, uAccentSize)) / max(uResolution, vec2(1.0));
  float b00 = localBlur(vUv, px);
  float f00 = floor(b00 * levels + shift);
  float f10 = floor(localBlur(vUv + vec2(px.x, 0.0), px) * levels + shift);
  float f01 = floor(localBlur(vUv + vec2(0.0, px.y), px) * levels + shift);
  bool contour = (f00 != f10) || (f00 != f01);
  float mStep = max(2.0, floor(uExtraA + 0.5));
  bool major = contour && (mod(abs(f00), mStep) < 0.5);
  vec3 col = uColorBg - (1.0 - b00) * vec3(0.14) * uAmount * uExtraB;
  if (uExtraC > 0.001) {
    col = mix(col, sampleSrc(vUv), clamp(uExtraC, 0.0, 1.0) * 0.75);
  }
  if (major && uAccentAmt > 0.01) col = mix(uColorFg, uColorAccent, clamp(uAccentAmt, 0.0, 1.0));
  else if (contour) col = uColorFg;
  gl_FragColor = finishFx(col);
}`,
  },

  // ── 39 · NUVEM DE PONTOS LIDAR 3D ──────────────────────────────────────────
  {
    id: "lidar-3d",
    num: "39",
    label: "LiDAR 3D",
    category: "relevo3d",
    family: "3D / LIDAR SCAN",
    defaults: { amount: 1.0, scale: 1.0, param: 92.0, accentAmt: 1.0, accentSize: 1.0, speed: 0.35, invert: 0, mix: 1.0 },
    colors: { bg: "#060609", fg: "#3875ff", accent: "#e01f33" },
    colorLabels: { bg: "Espaço", fg: "Pontos Méd.", accent: "Profundidade" },
    accentLabel: "COR DISTANTE",
    accentSizeLabel: "TAM. PONTOS",
    paramLabel: "PONTOS",
    paramRange: [36.0, 150.0],
    extras: [
      { id: "tiltY",    uniform: "uExtraA", label: "INCLINAÇÃO 3D (Y)", lo: -0.35, hi: 0.35, step: 0.01, default: 0.0 },
      { id: "cutoff",   uniform: "uExtraB", label: "CORTE DE FUNDO",    lo: 0.0,   hi: 0.55, step: 0.01, default: 0.12 },
      { id: "ringMode", uniform: "uExtraC", label: "PONTOS EM ANEL",    lo: 0.0,   hi: 1.0,  step: 0.02, default: 0.0 },
    ],
    frag: `${GLSL_PREAMBLE}
void main() {
  float yaw = (uSpeed > 0.01 ? (tri(uTime * uSpeed * 0.24) - 0.5) : 0.16) * 0.22 * uAmount;
  float aspect = uResolution.x / max(1.0, uResolution.y);
  vec2 grid = floor(vec2(uParam * aspect, uParam) * max(0.4, uScale));
  vec2 cid = floor(vUv * grid);
  vec2 loc = fract(vUv * grid) - 0.5;
  vec2 suv = (cid + 0.5) / grid;
  float d0 = luma(sampleSrc(suv));
  float depth = luma(sampleSrc(vec2(suv.x - (d0 - 0.40) * yaw, suv.y - (d0 - 0.40) * uExtraA)));
  vec3 col = uColorBg;
  float ptRad = (0.18 + depth * 0.28) * max(0.25, uAccentSize);
  float distC = length(loc);
  bool inRing = uExtraC <= 0.01 || distC > ptRad * clamp(uExtraC * 0.78, 0.0, 0.82);
  if (depth > uExtraB && distC < ptRad && inRing) {
    if (depth > 0.65) col = mix(uColorFg, vec3(0.98), 0.72);
    else if (depth > 0.34) col = uColorFg;
    else col = mix(uColorFg, uColorAccent, clamp(uAccentAmt, 0.0, 1.0));
  }
  gl_FragColor = finishFx(col);
}`,
  },

  // ── 40 · PONTILHISMO DE CENTRÓIDES (WEIGHTED STIPPLE) ──────────────────────
  {
    id: "weighted-stipple",
    num: "40",
    label: "Stipple Editorial",
    category: "gravura",
    family: "EDITORIAL / STIPPLE",
    defaults: { amount: 1.0, scale: 1.0, param: 40.0, accentAmt: 1.0, accentSize: 1.0, speed: 0.0, invert: 0, mix: 1.0 },
    colors: { bg: "#f4f0e7", fg: "#0b0b0e", accent: "#e01c2e" },
    colorLabels: { bg: "Papel", fg: "Pontos Tinta", accent: "Pontos Cor" },
    accentLabel: "PONTOS COR",
    accentSizeLabel: "TAM. PONTO",
    paramLabel: "CÉLULAS",
    paramRange: [18.0, 76.0],
    extras: [
      { id: "jitter",   uniform: "uExtraA", label: "CAOS POSIÇÃO",   lo: 0.0,  hi: 1.5, step: 0.02, default: 1.0 },
      { id: "softEdge", uniform: "uExtraB", label: "SUAVIDADE PONTO", lo: 0.2, hi: 4.0, step: 0.05, default: 1.0 },
      { id: "srcColor", uniform: "uExtraC", label: "COR DA FONTE",   lo: 0.0,  hi: 1.0, step: 0.02, default: 0.0 },
    ],
    frag: `${GLSL_PREAMBLE}
void main() {
  float aspect = uResolution.x / max(1.0, uResolution.y);
  vec2 cells = floor(vec2(uParam * aspect, uParam) * max(0.4, uScale));
  float dotScale = (uSpeed > 0.01 ? (0.76 + 0.42 * tri(uTime * uSpeed * 0.28)) : 1.0) * uAmount * max(0.25, uAccentSize);
  vec2 p = vUv * cells;
  vec2 ip = floor(p);
  float minD = 1e9;
  float cLum = 0.0;
  vec3 cRgb = vec3(0.0);
  for (int oy = -1; oy <= 1; oy++) {
    for (int ox = -1; ox <= 1; ox++) {
      vec2 c = ip + vec2(float(ox), float(oy));
      vec2 rnd = (vec2(hash21(c), hash21(c + vec2(31.7, 17.3))) - 0.5) * 0.6 * uExtraA;
      vec2 f = c + 0.5 + rnd;
      float d = length(f - p);
      if (d < minD) {
        minD = d;
        cRgb = sampleSrc(f / cells);
        cLum = luma(cRgb);
      }
    }
  }
  float rad = clamp((1.0 - cLum) * 0.56 * dotScale, 0.0, 0.52);
  float sw = 0.05 * max(0.15, uExtraB);
  float ink = smoothstep(rad + sw, rad - sw, minD);
  vec3 inkCol = (cLum > 0.42 && cLum < 0.62 && uAccentAmt > 0.01)
    ? mix(uColorFg, uColorAccent, clamp(uAccentAmt, 0.0, 1.0))
    : uColorFg;
  if (uExtraC > 0.001) {
    inkCol = mix(inkCol, cRgb * 1.15, clamp(uExtraC, 0.0, 1.0));
  }
  gl_FragColor = finishFx(mix(uColorBg, inkCol, ink));
}`,
  },

  // ═══════════════════════════════════════════════════════════════════════════
  // CURADORIA RODADAS 2 & 3 · 16 NOVOS SHADERS TRANSFORMADORES (#41 – #56)
  // ═══════════════════════════════════════════════════════════════════════════

  // ── 41 · SUBPIXEL CRT TRÍADE (SONY TRINITRON) ──────────────────────────────
  {
    id: "crt-subpixel",
    num: "41",
    label: "Subpixel CRT",
    category: "mosaico",
    family: "HARDWARE / TRINITRON",
    defaults: { amount: 1.0, scale: 1.0, param: 9.0, accentAmt: 0.35, accentSize: 0.65, speed: 0.0, invert: 0, mix: 1.0 },
    colors: { bg: "#050507", fg: "#f4f2ec", accent: "#789cf5" },
    colorLabels: { bg: "Máscara", fg: "Brilho Tubo", accent: "Halation" },
    accentLabel: "HALATION BLOOM",
    accentSizeLabel: "LINHAS SCAN",
    paramLabel: "TRÍADE (PX)",
    paramRange: [4.0, 24.0],
    extras: [
      { id: "phosphorGain", uniform: "uExtraA", label: "GANHO FÓSFORO",  lo: 0.8, hi: 2.8,  step: 0.05, default: 1.75 },
      { id: "tubeCurve",    uniform: "uExtraB", label: "CURVATURA TUBO", lo: 0.0, hi: 0.45, step: 0.01, default: 0.14 },
      { id: "slotRatio",    uniform: "uExtraC", label: "ALTURA FENDA",   lo: 0.7, hi: 2.0,  step: 0.05, default: 1.15 },
    ],
    frag: `${GLSL_PREAMBLE}
void main() {
  vec2 uv = vUv;
  if (uExtraB > 0.005) {
    vec2 cc = uv - 0.5;
    float d2 = dot(cc, cc);
    uv = cc * (1.0 + d2 * uExtraB * 2.2) + 0.5;
  }
  if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) {
    gl_FragColor = finishFx(uColorBg);
    return;
  }
  float pulse = uSpeed > 0.01 ? (0.92 + 0.16 * sin(uTime * uSpeed * 8.0 + uv.y * 18.0)) : 1.0;
  float cellW = max(3.0, uParam / max(0.35, uScale));
  float cellH = cellW * max(0.5, uExtraC);
  vec2 px = uv * uResolution;
  vec2 cid = floor(vec2(px.x / cellW, px.y / cellH));
  vec2 loc = fract(vec2(px.x / cellW, px.y / cellH));
  vec2 sampleUv = (cid + 0.5) * vec2(cellW, cellH) / uResolution;
  vec3 src = sampleSrc(sampleUv);

  float sub = loc.x * 3.0;
  vec3 mask = vec3(
    smoothstep(0.04, 0.16, sub) * smoothstep(0.96, 0.84, sub),
    smoothstep(1.04, 1.16, sub) * smoothstep(1.96, 1.84, sub),
    smoothstep(2.04, 2.16, sub) * smoothstep(2.96, 2.84, sub)
  );
  float scanAmt = clamp(uAccentSize, 0.0, 1.0);
  float vMask = mix(1.0, smoothstep(0.05, 0.22, loc.y) * smoothstep(0.95, 0.78, loc.y), scanAmt);
  vec3 phosphor = mix(uColorBg, src * mask * vMask * uExtraA * 1.45 * pulse, clamp(uAmount, 0.0, 1.5));
  vec3 bloom = src * src * clamp(uAccentAmt, 0.0, 2.0) * uExtraA * mix(vec3(1.0), uColorAccent, 0.28);
  vec3 col = phosphor + bloom;
  gl_FragColor = finishFx(col);
}`,
  },

  // ── 42 · PIXELIZAÇÃO VORONOI CRISTAL ───────────────────────────────────────
  {
    id: "voronoi-crystal",
    num: "42",
    label: "Voronoi Cristal",
    category: "mosaico",
    family: "MOSAICO / CELULAR",
    defaults: { amount: 1.0, scale: 1.0, param: 28.0, accentAmt: 0.65, accentSize: 0.65, speed: 0.0, invert: 0, mix: 1.0 },
    colors: { bg: "#09090d", fg: "#f4f2ec", accent: "#dfb06a" },
    colorLabels: { bg: "Fenda", fg: "Brilho Faceta", accent: "Borda Cristal" },
    accentLabel: "FORÇA BORDA",
    accentSizeLabel: "ESPESS. BORDA",
    paramLabel: "DENSIDADE",
    paramRange: [8.0, 72.0],
    extras: [
      { id: "jitter",    uniform: "uExtraA", label: "CAOS FACETA",   lo: 0.0, hi: 1.0, step: 0.02, default: 0.85 },
      { id: "bevelLit",  uniform: "uExtraB", label: "CHANFRO LUZ",   lo: 0.0, hi: 1.6, step: 0.02, default: 0.55 },
      { id: "palTint",   uniform: "uExtraC", label: "TINT PALETA",   lo: 0.0, hi: 1.0, step: 0.02, default: 0.0 },
    ],
    frag: `${GLSL_PREAMBLE}
void main() {
  float asp = uResolution.x / max(1.0, uResolution.y);
  float dens = max(4.0, uParam * max(0.35, uScale));
  vec2 grid = vec2(dens * asp, dens);
  vec2 p = vUv * grid;
  vec2 ip = floor(p);
  float d1 = 8.0, d2 = 8.0;
  vec2 bestPt = vec2(0.0);
  vec2 bestDiff = vec2(0.0);
  for (int y = -1; y <= 1; y++) {
    for (int x = -1; x <= 1; x++) {
      vec2 nb = ip + vec2(float(x), float(y));
      vec2 rnd = hash22(nb);
      vec2 anim = uSpeed > 0.01 ? (0.5 + 0.5 * sin(uTime * uSpeed * 1.8 + 6.2831 * rnd)) : rnd;
      vec2 pt = nb + 0.5 + (anim - 0.5) * 0.88 * uExtraA;
      vec2 diff = pt - p;
      float d = length(diff);
      if (d < d1) {
        d2 = d1; d1 = d;
        bestPt = pt; bestDiff = diff;
      } else if (d < d2) {
        d2 = d;
      }
    }
  }
  vec3 cellCol = sampleSrc(bestPt / grid);
  float lv = luma(cellCol);
  if (uExtraC > 0.01) {
    vec3 palCol = mix(uColorBg, mix(uColorFg, uColorAccent, smoothstep(0.55, 0.95, lv)), lv);
    cellCol = mix(cellCol, palCol, clamp(uExtraC, 0.0, 1.0));
  }
  float bevel = 1.0 + dot(normalize(bestDiff + 1e-4), normalize(vec2(0.6, 0.8))) * 0.28 * uExtraB * uAmount;
  vec3 col = cellCol * bevel;
  float edge = smoothstep(0.065 * max(0.12, uAccentSize), 0.0, d2 - d1) * clamp(uAccentAmt, 0.0, 1.0);
  col = mix(col, mix(uColorBg, uColorAccent, lv), edge);
  gl_FragColor = finishFx(col);
}`,
  },

  // ── 43 · HEXÁGONO ISOMÉTRICO (VASARELY) ────────────────────────────────────
  {
    id: "hex-vasarely",
    num: "43",
    label: "Hex Vasarely",
    category: "mosaico",
    family: "OP-ART / VASARELY",
    defaults: { amount: 1.0, scale: 1.0, param: 24.0, accentAmt: 0.35, accentSize: 0.92, speed: 0.0, invert: 0, mix: 1.0 },
    colors: { bg: "#0a0a0e", fg: "#ede7dc", accent: "#789cf5" },
    colorLabels: { bg: "Fenda", fg: "Topo Cubo", accent: "Acento Luz" },
    accentLabel: "ARESTA Y",
    accentSizeLabel: "TAM. HEXÁGONO",
    paramLabel: "COLUNAS HEX",
    paramRange: [8.0, 68.0],
    extras: [
      { id: "cubeRelief", uniform: "uExtraA", label: "RELEVO CUBO 3D", lo: 0.0, hi: 1.5, step: 0.02, default: 0.90 },
      { id: "palBlend",   uniform: "uExtraB", label: "COR FONTE→PAL",  lo: 0.0, hi: 1.0, step: 0.02, default: 0.30 },
      { id: "rotAngle",   uniform: "uExtraC", label: "ROTAÇÃO GRADE",  lo: 0.0, hi: 3.14,step: 0.05, default: 0.0 },
    ],
    frag: `${GLSL_PREAMBLE}
vec4 hexCoords(vec2 uv) {
  vec2 r = vec2(1.0, 1.7320508);
  vec2 h = r * 0.5;
  vec2 a = mod(uv, r) - h;
  vec2 b = mod(uv - h, r) - h;
  vec2 gv = dot(a, a) < dot(b, b) ? a : b;
  vec2 id = uv - gv;
  return vec4(gv.x, gv.y, id.x, id.y);
}
void main() {
  float asp = uResolution.x / max(1.0, uResolution.y);
  float cols = max(4.0, uParam * max(0.35, uScale));
  float rot = uExtraC + (uSpeed > 0.01 ? uTime * uSpeed * 0.15 : 0.0);
  float cr = cos(rot), sr = sin(rot);
  vec2 p = mat2(cr, -sr, sr, cr) * ((vUv - 0.5) * vec2(asp, 1.0));
  vec4 hc = hexCoords(p * cols);
  vec2 centerP = mat2(cr, sr, -sr, cr) * (hc.zw / cols);
  vec2 centerUv = centerP / vec2(asp, 1.0) + 0.5;
  vec3 src = sampleSrc(centerUv);
  float lv = luma(src);
  vec2 g = hc.xy;
  vec2 ag = abs(g);
  float hd = max(dot(ag, normalize(vec2(1.0, 1.7320508))), ag.x);

  float rel = uExtraA * uAmount;
  float ang = atan(g.y, g.x);
  float faceShade = 1.0;
  if (ang > 0.5236 && ang < 2.6180) faceShade = 1.0 + 0.35 * rel;
  else if (ang <= 0.5236 && ang > -1.5708) faceShade = 1.0 - 0.18 * rel;
  else faceShade = 1.0 - 0.48 * rel;

  vec3 palCol = mix(uColorBg, mix(uColorFg, uColorAccent, smoothstep(0.55, 0.95, lv)), lv);
  vec3 baseCol = mix(src, palCol, clamp(uExtraB, 0.0, 1.0));
  float hexRad = 0.5 * clamp(uAccentSize, 0.45, 1.05);
  float inside = smoothstep(hexRad, hexRad - 0.03, hd);
  vec3 col = mix(uColorBg, baseCol * faceShade, inside);

  float yEdge = smoothstep(0.03, 0.0, abs(g.x)) * step(g.y, 0.0);
  float diag1 = smoothstep(0.03, 0.0, abs(g.y - g.x * 0.57735)) * step(0.0, g.x);
  float diag2 = smoothstep(0.03, 0.0, abs(g.y + g.x * 0.57735)) * step(g.x, 0.0);
  float ridge = clamp(max(yEdge, max(diag1, diag2)), 0.0, 1.0) * inside * clamp(uAccentAmt, 0.0, 1.5);
  col += ridge * uColorFg;
  gl_FragColor = finishFx(col);
}`,
  },

  // ── 44 · ASCII EDITORIAL V2 (MICRO-TIPOGRAFIA + BORDAS SOBEL) ──────────────
  {
    id: "ascii-v2-editorial",
    num: "44",
    label: "ASCII Editorial v2",
    category: "dados",
    family: "TIPOGRAFIA / SWISS",
    defaults: { amount: 1.0, scale: 1.0, param: 68.0, accentAmt: 1.0, accentSize: 0.48, speed: 0.0, invert: 0, mix: 1.0 },
    colors: { bg: "#08080a", fg: "#f4f2ec", accent: "#e61c2b" },
    colorLabels: { bg: "Papel / Fundo", fg: "Glifos", accent: "Traços Aresta" },
    accentLabel: "COR ARESTAS",
    accentSizeLabel: "LIMIAR ARESTA",
    paramLabel: "COLUNAS",
    paramRange: [24.0, 140.0],
    extras: [
      { id: "edgeGain",  uniform: "uExtraA", label: "FORÇA ARESTAS", lo: 0.0, hi: 2.2, step: 0.05, default: 1.0 },
      { id: "srcColor",  uniform: "uExtraB", label: "COR DA FONTE",  lo: 0.0, hi: 1.0, step: 0.02, default: 0.35 },
      { id: "swissGrid", uniform: "uExtraC", label: "GRADE SUÍÇA",   lo: 0.0, hi: 1.0, step: 0.02, default: 0.18 },
    ],
    frag: `${GLSL_PREAMBLE}
float glyphShape(int idx, vec2 p) {
  vec2 a = abs(p);
  if (idx == 0) return 0.0;
  if (idx == 1) return step(length(p), 0.11);
  if (idx == 2) return step(length(p - vec2(0.0, 0.18)), 0.10) + step(length(p + vec2(0.0, 0.18)), 0.10);
  if (idx == 3) return step(a.y, 0.07) * step(a.x, 0.34);
  if (idx == 4) return step(abs(a.y - 0.14), 0.06) * step(a.x, 0.34);
  if (idx == 5) return max(step(a.x, 0.07) * step(a.y, 0.35), step(a.y, 0.07) * step(a.x, 0.35));
  if (idx == 6) { float d = length(p); return step(0.18, d) * step(d, 0.33); }
  if (idx == 7) return step(abs(abs(p.x) - abs(p.y)), 0.09) * step(max(a.x, a.y), 0.36);
  if (idx == 8) { float v = step(abs(a.x - 0.15), 0.065) * step(a.y, 0.38); float h = step(abs(a.y - 0.15), 0.065) * step(a.x, 0.38); return max(v, h); }
  if (idx == 9) return max(step(0.16, max(a.x, a.y)) * step(max(a.x, a.y), 0.39), step(length(p), 0.12));
  if (idx == 10) return step(max(a.x, a.y), 0.41);
  if (idx == 11) return step(a.x, 0.08) * step(a.y, 0.44);
  if (idx == 12) return step(a.y, 0.08) * step(a.x, 0.44);
  if (idx == 13) return step(abs(p.x - p.y), 0.10) * step(max(a.x, a.y), 0.42);
  return step(abs(p.x + p.y), 0.10) * step(max(a.x, a.y), 0.42);
}
void main() {
  float asp = uResolution.x / max(1.0, uResolution.y);
  float cols = max(14.0, uParam * max(0.35, uScale));
  vec2 grid = floor(vec2(cols * asp * 0.72, cols));
  vec2 cid = floor(vUv * grid);
  vec2 loc = fract(vUv * grid) - 0.5;
  vec2 suv = (cid + 0.5) / grid;

  vec3 src = sampleSrc(suv);
  float lv = clamp(luma(src) * uAmount, 0.0, 1.0);
  vec2 gr = sobelGrad(suv, 1.2 / grid);
  float mag = length(gr) * uExtraA;

  float shift = uSpeed > 0.01 ? floor(tri(uTime * uSpeed * 0.4 + hash21(cid)) * 2.0) : 0.0;
  int gIdx = int(clamp(floor(lv * 11.0 + shift * 0.35), 0.0, 10.0));
  float edgeThr = max(0.12, uAccentSize);
  bool isEdge = mag > edgeThr;
  if (isEdge) {
    float ang = mod(atan(gr.y, gr.x) + 3.14159265, 3.14159265);
    if (ang < 0.39 || ang > 2.75) gIdx = 11;
    else if (ang < 1.18) gIdx = 14;
    else if (ang < 1.96) gIdx = 12;
    else gIdx = 13;
  }

  float ink = clamp(glyphShape(gIdx, loc), 0.0, 1.0);
  vec3 fg = mix(uColorFg, src * 1.3, clamp(uExtraB, 0.0, 1.0));
  if (isEdge && uAccentAmt > 0.01) {
    fg = mix(fg, uColorAccent, clamp((mag - edgeThr) * 1.4 * uAccentAmt, 0.0, 1.0));
  }
  vec3 col = mix(uColorBg, fg, ink);
  if (uExtraC > 0.01 && ink < 0.5 && (abs(loc.x) > 0.46 || abs(loc.y) > 0.46)) {
    col = mix(col, uColorFg * 0.28, clamp(uExtraC, 0.0, 1.0));
  }
  gl_FragColor = finishFx(col);
}`,
  },

  // ── 45 · LABIRINTO TRUCHET (THE BOOK OF SHADERS CAP. 10) ───────────────────
  {
    id: "truchet-labyrinth",
    num: "45",
    label: "Labirinto Truchet",
    category: "gravura",
    family: "OP-ART / TRUCHET",
    defaults: { amount: 1.0, scale: 1.0, param: 26.0, accentAmt: 0.50, accentSize: 0.17, speed: 0.0, invert: 0, mix: 1.0 },
    colors: { bg: "#141210", fg: "#ede7dc", accent: "#dfb06a" },
    colorLabels: { bg: "Fundo", fg: "Arcos", accent: "Fio Interno" },
    accentLabel: "TUBO DUPLO",
    accentSizeLabel: "ESPESS. ARCO",
    paramLabel: "DENSIDADE",
    paramRange: [10.0, 68.0],
    extras: [
      { id: "flipThresh", uniform: "uExtraA", label: "GIRO LIMIAR",    lo: 0.1, hi: 0.9, step: 0.02, default: 0.46 },
      { id: "gradBias",   uniform: "uExtraB", label: "INFLUÊNCIA GRAD",lo: 0.0, hi: 1.0, step: 0.02, default: 0.22 },
      { id: "srcColor",   uniform: "uExtraC", label: "COR DA FONTE",   lo: 0.0, hi: 1.0, step: 0.02, default: 0.0 },
    ],
    frag: `${GLSL_PREAMBLE}
void main() {
  float asp = uResolution.x / max(1.0, uResolution.y);
  float dens = max(6.0, uParam * max(0.35, uScale));
  vec2 grid = floor(vec2(dens * asp, dens));
  vec2 cid = floor(vUv * grid);
  vec2 st = fract(vUv * grid);
  vec2 suv = (cid + 0.5) / grid;

  vec3 src = sampleSrc(suv);
  float lv = luma(src);
  vec2 gr = sobelGrad(suv, 1.0 / grid);
  float drift = uSpeed > 0.01 ? (sin(uTime * uSpeed * 1.4 + hash21(cid) * 6.283) * 0.18) : 0.0;
  float flip = step(uExtraA, lv + (gr.x - gr.y) * uExtraB + drift);
  if (flip > 0.5) st.x = 1.0 - st.x;

  float d1 = abs(length(st) - 0.5);
  float d2 = abs(length(st - 1.0) - 0.5);
  float d = min(d1, d2);

  float thick = max(0.02, uAccentSize) * (0.28 + lv * 1.15 * uAmount);
  float aa = 1.8 / min(uResolution.x, uResolution.y) * dens;
  float arc = 1.0 - smoothstep(thick - aa, thick + aa, d);
  float inner = uAccentAmt > 0.01 ? (1.0 - smoothstep(thick * 0.28 - aa, thick * 0.28 + aa, d)) * clamp(uAccentAmt, 0.0, 1.0) : 0.0;

  vec3 arcCol = mix(uColorFg, src * 1.25, clamp(uExtraC, 0.0, 1.0));
  vec3 col = mix(uColorBg, arcCol, arc);
  col = mix(col, uColorAccent, inner * smoothstep(0.28, 0.85, lv));
  gl_FragColor = finishFx(col);
}`,
  },

  // ── 46 · RUTT-ETRA 3D (SINTETIZADOR DE VÍDEO 3D) ───────────────────────────
  {
    id: "rutt-etra-3d",
    num: "46",
    label: "Rutt-Etra 3D",
    category: "relevo3d",
    family: "3D / VIDEO SYNTH",
    defaults: { amount: 1.0, scale: 1.0, param: 44.0, accentAmt: 1.0, accentSize: 1.0, speed: 0.0, invert: 0, mix: 1.0 },
    colors: { bg: "#06070a", fg: "#edf2ff", accent: "#e61c2b" },
    colorLabels: { bg: "Vazio 3D", fg: "Fósforo", accent: "Picos Z" },
    accentLabel: "COR PICOS Z",
    accentSizeLabel: "ESPESS. FEIXE",
    paramLabel: "LINHAS SCAN",
    paramRange: [18.0, 86.0],
    extras: [
      { id: "extrudeZ", uniform: "uExtraA", label: "EXTRUSÃO Z",    lo: 0.04, hi: 0.42, step: 0.01, default: 0.24 },
      { id: "pitch3d",  uniform: "uExtraB", label: "INCLINAÇÃO 3D", lo: 0.0,  hi: 0.85, step: 0.02, default: 0.42 },
      { id: "srcColor", uniform: "uExtraC", label: "COR DA FONTE",  lo: 0.0,  hi: 1.0,  step: 0.02, default: 0.55 },
    ],
    frag: `${GLSL_PREAMBLE}
void main() {
  float rows = clamp(floor(uParam * max(0.45, uScale)), 12.0, 86.0);
  float tilt = clamp(uExtraB + (uSpeed > 0.01 ? sin(uTime * uSpeed * 0.8) * 0.12 : 0.0), 0.0, 0.9);
  vec3 col = uColorBg;
  float lineH = (2.4 / max(1.0, uResolution.y)) * max(0.35, uAccentSize);

  // Back-to-front painter's algorithm for clean 3D ridge occlusion
  for (int i = 0; i < 86; i++) {
    if (float(i) >= rows) break;
    float t = 1.0 - float(i) / max(1.0, rows - 1.0);
    float persp = mix(1.16, 0.58, t * tilt);
    float sx = (vUv.x - 0.5) / persp + 0.5;
    if (sx < 0.0 || sx > 1.0) continue;
    float baseY = mix(0.06, 0.78, pow(t, mix(1.0, 0.82, tilt)));
    vec3 sCol = sampleSrc(vec2(sx, t));
    float elev = luma(sCol);
    float py = baseY + elev * uExtraA * uAmount * persp;
    if (vUv.y < py && vUv.y >= baseY - 0.03) {
      float bodyFade = smoothstep(baseY - 0.03, py, vUv.y);
      col = mix(uColorBg, uColorBg + sCol * 0.16, bodyFade * 0.55);
    }
    float dist = abs(vUv.y - py);
    float beamR = lineH * (1.35 + (1.0 - t) * 0.55);
    if (dist < beamR * 2.2) {
      float core = smoothstep(beamR, 0.0, dist);
      float halo = exp(-dist / max(0.0005, beamR * 0.9)) * 0.38;
      vec3 lc = mix(uColorFg, max(sCol * 1.45, uColorFg * 0.35), clamp(uExtraC, 0.0, 1.0));
      if (elev > 0.72 && uAccentAmt > 0.01) {
        lc = mix(lc, uColorAccent, clamp((elev - 0.72) * 3.0 * uAccentAmt, 0.0, 1.0));
      }
      float depthLight = mix(1.0, 0.45, t * 0.65);
      col = mix(col, lc * (0.38 + 0.82 * elev) * depthLight, clamp(core + halo * elev, 0.0, 1.0));
    }
  }
  gl_FragColor = finishFx(col);
}`,
  },

  // ── 47 · OSCILOSCÓPIO FM (PAIK-ABE VIDEO SYNTH) ────────────────────────────
  {
    id: "fm-oscilloscope",
    num: "47",
    label: "Osciloscópio FM",
    category: "dados",
    family: "SYNTH / ANALÓGICO",
    defaults: { amount: 1.0, scale: 1.0, param: 32.0, accentAmt: 1.0, accentSize: 1.0, speed: 1.0, invert: 0, mix: 1.0 },
    colors: { bg: "#05070a", fg: "#78c8ff", accent: "#ff3855" },
    colorLabels: { bg: "Tubo", fg: "Feixe FM", accent: "Sobretensão" },
    accentLabel: "COR PICOS",
    accentSizeLabel: "ESPESS. FEIXE",
    paramLabel: "LINHAS FEIXE",
    paramRange: [12.0, 72.0],
    extras: [
      { id: "fmFreq",    uniform: "uExtraA", label: "FREQUÊNCIA FM", lo: 2.0,  hi: 36.0, step: 0.5,  default: 16.0 },
      { id: "fmAmp",     uniform: "uExtraB", label: "AMPLITUDE ONDA",lo: 0.08, hi: 0.65, step: 0.02, default: 0.36 },
      { id: "srcColor",  uniform: "uExtraC", label: "COR DA FONTE",  lo: 0.0,  hi: 1.0,  step: 0.02, default: 0.0 },
    ],
    frag: `${GLSL_PREAMBLE}
void main() {
  float rows = clamp(floor(uParam * max(0.4, uScale)), 8.0, 96.0);
  float rowId = floor(vUv.y * rows);
  float localY = fract(vUv.y * rows) - 0.5;
  float rowUvY = (rowId + 0.5) / rows;
  vec3 src = sampleSrc(vec2(vUv.x, rowUvY));
  float lv = luma(src);

  float phase = vUv.x * 6.2831853 * uExtraA * (0.35 + lv * 1.45) + uTime * uSpeed * 3.2 + rowId * 1.7;
  float waveY = sin(phase) * lv * uExtraB * uAmount;
  float dist = abs(localY - waveY);

  float bw = 0.085 * max(0.3, uAccentSize);
  float beam = smoothstep(bw, 0.0, dist);
  float halo = exp(-dist * (9.5 / max(0.35, uAccentSize))) * 0.42 * lv;
  vec3 baseBeam = mix(uColorFg, max(src * 1.4, uColorFg * 0.35), clamp(uExtraC, 0.0, 1.0));
  vec3 beamCol = mix(baseBeam, uColorAccent, smoothstep(0.65, 0.96, lv) * clamp(uAccentAmt, 0.0, 1.0));
  vec3 col = uColorBg + beamCol * (beam + halo) * (0.9 + 0.35 * uAmount);
  gl_FragColor = finishFx(col);
}`,
  },

  // ── 48 · ESPIRAL GUILLOCHÉ (SULCO DE VINIL / GRAVURA POLAR) ────────────────
  {
    id: "spiral-guilloche",
    num: "48",
    label: "Espiral Guilloché",
    category: "gravura",
    family: "GRAVURA / POLAR",
    defaults: { amount: 1.0, scale: 1.0, param: 42.0, accentAmt: 1.0, accentSize: 0.55, speed: 0.35, invert: 0, mix: 1.0 },
    colors: { bg: "#f2ede2", fg: "#0e0d10", accent: "#d92638" },
    colorLabels: { bg: "Papel / Disco", fg: "Sulco Tinta", accent: "Brilho Alto" },
    accentLabel: "COR DESTAQUE",
    accentSizeLabel: "ESPESS. SULCO",
    paramLabel: "ANÉIS ESPIRAL",
    paramRange: [14.0, 96.0],
    extras: [
      { id: "grooveMod", uniform: "uExtraA", label: "ONDULAÇÃO SULCO", lo: 0.0,  hi: 1.5,  step: 0.02, default: 0.55 },
      { id: "centerX",   uniform: "uExtraB", label: "CENTRO X",        lo: -0.4, hi: 0.4,  step: 0.01, default: 0.0 },
      { id: "centerY",   uniform: "uExtraC", label: "CENTRO Y",        lo: -0.4, hi: 0.4,  step: 0.01, default: 0.0 },
    ],
    frag: `${GLSL_PREAMBLE}
void main() {
  float asp = uResolution.x / max(1.0, uResolution.y);
  vec2 p = (vUv - vec2(0.5 + uExtraB, 0.5 + uExtraC)) * vec2(asp, 1.0);
  float r = length(p);
  float a = atan(p.y, p.x);
  vec3 src = sampleSrc(vUv);
  float lv = luma(src);

  float rings = max(8.0, uParam * max(0.35, uScale));
  float wave = sin(a * 12.0 + r * 24.0 - uTime * uSpeed * 3.0) * lv * 0.008 * uExtraA * uAmount;
  float spiralPhase = (r + wave) * rings + (a / 6.2831853) - uTime * uSpeed * 0.25;
  float groove = abs(fract(spiralPhase) - 0.5) * 2.0;

  float width = clamp((1.0 - lv) * clamp(uAccentSize, 0.12, 0.95) * uAmount + 0.04, 0.03, 0.94);
  float aa = 0.06;
  float ink = 1.0 - smoothstep(width - aa, width + aa, groove);
  vec3 inkCol = (lv > 0.68 && uAccentAmt > 0.01) ? mix(uColorFg, uColorAccent, clamp(uAccentAmt, 0.0, 1.0)) : uColorFg;
  vec3 col = mix(uColorBg, inkCol, ink);
  gl_FragColor = finishFx(col);
}`,
  },

  // ── 49 · VIDRO CANELADO (REFRAÇÃO SNELL + DISPERSÃO RGB) ───────────────────
  {
    id: "fluted-glass",
    num: "49",
    label: "Vidro Canelado",
    category: "optica",
    family: "ÓPTICA / VIDRO",
    defaults: { amount: 1.0, scale: 1.0, param: 28.0, accentAmt: 0.28, accentSize: 0.32, speed: 0.0, invert: 0, mix: 1.0 },
    colors: { bg: "#0a0a0d", fg: "#ffffff", accent: "#789cf5" },
    colorLabels: { bg: "Junta", fg: "Brilho Vidro", accent: "Reflexo Cor" },
    accentLabel: "BRILHO VIDRO",
    accentSizeLabel: "SOMBRA JUNTA",
    paramLabel: "CANELURAS",
    paramRange: [8.0, 80.0],
    extras: [
      { id: "refract",  uniform: "uExtraA", label: "REFRAÇÃO SNELL", lo: 0.0,   hi: 0.14, step: 0.005, default: 0.045 },
      { id: "dispRgb",  uniform: "uExtraB", label: "DISPERSÃO RGB",  lo: 0.0,   hi: 0.06, step: 0.002, default: 0.018 },
      { id: "glassAng", uniform: "uExtraC", label: "ÂNGULO VIDRO",   lo: -1.57, hi: 1.57, step: 0.02,  default: 0.0 },
    ],
    frag: `${GLSL_PREAMBLE}
void main() {
  float ang = uExtraC + (uSpeed > 0.01 ? sin(uTime * uSpeed * 0.4) * 0.25 : 0.0);
  float c = cos(ang), s = sin(ang);
  mat2 R = mat2(c, -s, s, c);
  mat2 Ri = mat2(c, s, -s, c);
  vec2 rp = R * (vUv - 0.5);
  float flutes = max(4.0, uParam * max(0.35, uScale));
  float fluteX = fract(rp.x * flutes) * 2.0 - 1.0;
  float nz = sqrt(max(0.05, 1.0 - fluteX * fluteX));
  float bend = fluteX * (1.0 - nz * 0.45);
  vec2 refrDir = Ri * vec2(bend, 0.0);

  float refAmt = uExtraA * uAmount;
  float dispAmt = uExtraB * uAmount;
  float rC = sampleSrc(vUv + refrDir * (refAmt - dispAmt)).r;
  float gC = sampleSrc(vUv + refrDir * refAmt).g;
  float bC = sampleSrc(vUv + refrDir * (refAmt + dispAmt)).b;
  vec3 col = vec3(rC, gC, bC);

  float spec = pow(max(0.0, 1.0 - abs(fluteX - 0.35) * 3.2), 5.0) * clamp(uAccentAmt, 0.0, 1.5);
  float seam = smoothstep(0.86, 1.0, abs(fluteX)) * clamp(uAccentSize, 0.0, 1.0);
  col = mix(col, uColorBg, seam * 0.72) + vec3(spec) * mix(uColorFg, uColorAccent, 0.35);
  gl_FragColor = finishFx(col);
}`,
  },

  // ── 50 · DOMAIN WARP LÍQUIDO (INIGO QUILEZ · BOOK OF SHADERS CAP. 13) ──────
  {
    id: "domain-warp-liquid",
    num: "50",
    label: "Domain Warp",
    category: "optica",
    family: "ÓPTICA / FLUÍDO",
    defaults: { amount: 1.0, scale: 1.0, param: 4.2, accentAmt: 0.45, accentSize: 3.5, speed: 0.35, invert: 0, mix: 1.0 },
    colors: { bg: "#09080c", fg: "#f4ede2", accent: "#dfb06a" },
    colorLabels: { bg: "Base", fg: "Crista Clara", accent: "Óleo Dourado" },
    accentLabel: "CRISTA ÓLEO",
    accentSizeLabel: "LINHAS CRISTA",
    paramLabel: "ESCALA FLUIDO",
    paramRange: [1.5, 10.0],
    extras: [
      { id: "warpForce", uniform: "uExtraA", label: "FORÇA WARP",     lo: 0.0, hi: 0.32, step: 0.01, default: 0.13 },
      { id: "chromaSp",  uniform: "uExtraB", label: "SEPARAÇÃO RGB",  lo: 0.0, hi: 0.04, step: 0.002,default: 0.012 },
      { id: "turbulence",uniform: "uExtraC", label: "TURBULÊNCIA Q",  lo: 1.0, hi: 5.5,  step: 0.1,  default: 3.2 },
    ],
    frag: `${GLSL_PREAMBLE}
void main() {
  float t = uTime * uSpeed;
  vec2 p = vUv * max(0.8, uParam * max(0.35, uScale));
  vec2 q = vec2(fbm2(p + vec2(0.0, 0.0) + t * 0.3), fbm2(p + vec2(5.2, 1.3) - t * 0.25));
  vec2 r = vec2(fbm2(p + uExtraC * q + vec2(1.7, 9.2) + t * 0.2), fbm2(p + uExtraC * q + vec2(8.3, 2.8) - t * 0.18));
  float f = fbm2(p + 2.5 * r);

  vec2 warpUv = vUv + (r - 0.5) * uExtraA * uAmount * 1.6;
  vec2 chOff = (q - 0.5) * uExtraB * max(0.4, uAmount);
  vec3 col = vec3(
    sampleSrc(warpUv + chOff).r,
    sampleSrc(warpUv).g,
    sampleSrc(warpUv - chOff).b
  );
  float ridgeFreq = max(1.0, uAccentSize);
  float ridge = smoothstep(0.045, 0.0, abs(fract(f * ridgeFreq) - 0.5));
  col = mix(col, mix(uColorFg, uColorAccent, clamp(length(q), 0.0, 1.0)), ridge * clamp(uAccentAmt, 0.0, 1.5) * 0.65);
  gl_FragColor = finishFx(col);
}`,
  },

  // ── 51 · MOIRÉ OP-ART (BRIDGET RILEY / SOTO) ───────────────────────────────
  {
    id: "moire-opart",
    num: "51",
    label: "Moiré Op-Art",
    category: "optica",
    family: "OP-ART / RILEY",
    defaults: { amount: 1.0, scale: 1.0, param: 54.0, accentAmt: 0.85, accentSize: 0.16, speed: 0.35, invert: 0, mix: 1.0 },
    colors: { bg: "#08080a", fg: "#f4f2ec", accent: "#e61c2b" },
    colorLabels: { bg: "Fundo", fg: "Retícula", accent: "Franja Acento" },
    accentLabel: "FRANJA ACENTO",
    accentSizeLabel: "ÂNGULO CRUZ.",
    paramLabel: "FREQ. GRADE",
    paramRange: [18.0, 110.0],
    extras: [
      { id: "phaseFold", uniform: "uExtraA", label: "DOBRA FASE",     lo: 0.2, hi: 4.5, step: 0.1,  default: 1.9 },
      { id: "radialMode",uniform: "uExtraB", label: "MODO RADIAL",    lo: 0.0, hi: 1.0, step: 1.0,  default: 0.0 },
      { id: "sharpness", uniform: "uExtraC", label: "NITIDEZ FRANJA", lo: 0.02,hi: 0.45,step: 0.01, default: 0.12 },
    ],
    frag: `${GLSL_PREAMBLE}
void main() {
  float asp = uResolution.x / max(1.0, uResolution.y);
  vec2 p = (vUv - 0.5) * vec2(asp, 1.0);
  float lv = luma(sampleSrc(vUv));
  float freq = max(8.0, uParam * max(0.35, uScale));
  float fold = uExtraA * uAmount;
  float crossA = uAccentSize;

  float g1, g2;
  if (uExtraB < 0.5) {
    g1 = sin((p.x * freq + lv * fold) * 6.2831853);
    vec2 rp = mat2(cos(crossA), -sin(crossA), sin(crossA), cos(crossA)) * p;
    g2 = sin((rp.x * freq * 1.03 - lv * fold * 0.7 + uTime * uSpeed) * 6.2831853);
  } else {
    g1 = sin((length(p) * freq + lv * fold) * 6.2831853);
    g2 = sin((length(p - vec2(crossA * 0.25, 0.0)) * freq - lv * fold * 0.6 + uTime * uSpeed * 0.5) * 6.2831853);
  }
  float sw = max(0.01, uExtraC);
  float moire = smoothstep(-sw, sw, g1 * g2);
  float accentBand = smoothstep(0.18, 0.0, abs(g1 + g2)) * smoothstep(0.45, 0.9, lv);
  vec3 col = mix(uColorBg, uColorFg, moire);
  col = mix(col, uColorAccent, accentBand * clamp(uAccentAmt, 0.0, 1.2));
  gl_FragColor = finishFx(col);
}`,
  },

  // ── 52 · PLACAR FLIP-DOT 3D ELETROMECÂNICO ─────────────────────────────────
  {
    id: "flipdot-3d",
    num: "52",
    label: "Flip-Dot 3D",
    category: "mosaico",
    family: "HARDWARE / FLIP-DISC",
    defaults: { amount: 1.0, scale: 1.0, param: 28.0, accentAmt: 1.0, accentSize: 0.78, speed: 0.0, invert: 0, mix: 1.0 },
    colors: { bg: "#0d0d10", fg: "#f3e27a", accent: "#e64a35" },
    colorLabels: { bg: "Cavidade", fg: "Disco Claro", accent: "Pico Quente" },
    accentLabel: "COR PICOS",
    accentSizeLabel: "ÂNGULO EIXO",
    paramLabel: "LINHAS DISCOS",
    paramRange: [12.0, 56.0],
    extras: [
      { id: "flipThresh", uniform: "uExtraA", label: "LIMIAR FLIP",  lo: 0.15, hi: 0.85, step: 0.02, default: 0.42 },
      { id: "srcColor",   uniform: "uExtraB", label: "COR DA FONTE", lo: 0.0,  hi: 1.0,  step: 0.02, default: 0.35 },
      { id: "flipSoft",   uniform: "uExtraC", label: "SUAVIDADE GIRO",lo: 0.04,hi: 0.45, step: 0.02, default: 0.24 },
    ],
    frag: `${GLSL_PREAMBLE}
void main() {
  float asp = uResolution.x / max(1.0, uResolution.y);
  float rows = max(8.0, floor(uParam * max(0.35, uScale)));
  vec2 grid = vec2(floor(rows * asp), rows);
  vec2 cid = floor(vUv * grid);
  vec2 loc = fract(vUv * grid) * 2.0 - 1.0;
  vec2 suv = (cid + 0.5) / grid;

  vec3 src = sampleSrc(suv);
  float lv = clamp(luma(src) * uAmount, 0.0, 1.0);

  float band = max(0.03, uExtraC);
  float flipT = smoothstep(uExtraA - band, uExtraA + band, lv);
  float theta = flipT * 3.14159265;

  float hinge = uAccentSize + (uSpeed > 0.01 ? uTime * uSpeed * 0.4 : 0.0);
  float c = cos(hinge), s = sin(hinge);
  vec2 rp = mat2(c, -s, s, c) * loc;

  float rCavity = length(loc);
  vec3 housing = uColorBg * 0.65;
  float rimCavity = smoothstep(0.86, 0.96, rCavity) * (1.0 - smoothstep(0.96, 1.04, rCavity));
  housing += vec3(0.06) * rimCavity;

  float cosT = cos(theta);
  float sinT = sin(theta);
  float squash = max(0.11, abs(cosT));
  vec2 dp = vec2(rp.x / squash, rp.y);
  float rDisc = length(dp);
  float aa = 2.4 * rows / min(uResolution.x, uResolution.y);

  vec2 shP = vec2((rp.x - sinT * 0.14) / squash, rp.y + 0.08);
  float shadow = (1.0 - smoothstep(0.76, 0.92, length(shP))) * 0.55;
  vec3 col = housing * (1.0 - shadow);

  vec2 edgeP = vec2((rp.x - sign(cosT + 0.001) * sinT * 0.07) / squash, rp.y);
  float edgeMask = 1.0 - smoothstep(0.80 - aa, 0.80 + aa, length(edgeP));
  if (edgeMask > 0.01) {
    col = mix(col, vec3(0.45, 0.43, 0.40), edgeMask * sinT);
  }

  float discMask = 1.0 - smoothstep(0.80 - aa, 0.80 + aa, rDisc);
  if (discMask > 0.01) {
    bool isLitSide = cosT < 0.0;
    vec3 litCol = mix(uColorFg, max(src * 1.35, uColorFg * 0.45), clamp(uExtraB, 0.0, 1.0));
    if (lv > 0.82 && uAccentAmt > 0.01) {
      litCol = mix(litCol, uColorAccent, clamp((lv - 0.82) * 3.5 * uAccentAmt, 0.0, 1.0));
    }
    vec3 darkCol = uColorBg + vec3(0.075, 0.075, 0.085);
    float tiltShade = 0.55 + 0.45 * abs(cosT);
    float domeSheen = pow(max(0.0, 1.0 - rDisc * 0.9), 2.0) * 0.18;
    vec3 face = (isLitSide ? litCol : darkCol) * tiltShade + vec3(domeSheen) * (isLitSide ? 1.0 : 0.35);
    col = mix(col, face, discMask);
  }

  float pin1 = 1.0 - smoothstep(0.06, 0.11, length(rp - vec2(0.0,  0.84)));
  float pin2 = 1.0 - smoothstep(0.06, 0.11, length(rp - vec2(0.0, -0.84)));
  col = mix(col, vec3(0.32, 0.31, 0.30), max(pin1, pin2) * 0.75);
  gl_FragColor = finishFx(col);
}`,
  },

  // ── 53 · FACETAS ORIGAMI TRIANGULARES (MOSAICO BAUHAUS) ────────────────────
  {
    id: "origami-tri-facets",
    num: "53",
    label: "Facetas Origami",
    category: "mosaico",
    family: "BAUHAUS / LOW-POLY",
    defaults: { amount: 1.0, scale: 1.0, param: 16.0, accentAmt: 0.45, accentSize: 0.065, speed: 0.25, invert: 0, mix: 1.0 },
    colors: { bg: "#0c0c10", fg: "#f4f2ec", accent: "#dfb06a" },
    colorLabels: { bg: "Vinco Escuro", fg: "Brilho Faceta", accent: "Vinco Ouro" },
    accentLabel: "FORÇA VINCOS",
    accentSizeLabel: "LARGURA VINCO",
    paramLabel: "ESCALA MALHA",
    paramRange: [6.0, 38.0],
    extras: [
      { id: "facetRel", uniform: "uExtraA", label: "RELEVO FACETA", lo: 0.0, hi: 2.4,  step: 0.05, default: 1.25 },
      { id: "lightAng", uniform: "uExtraB", label: "ÂNGULO LUZ",    lo: 0.0, hi: 6.28, step: 0.1,  default: 0.85 },
      { id: "palBlend", uniform: "uExtraC", label: "TINT PALETA",   lo: 0.0, hi: 1.0,  step: 0.02, default: 0.0 },
    ],
    frag: `${GLSL_PREAMBLE}
void main() {
  float asp = uResolution.x / max(1.0, uResolution.y);
  float sc = max(4.0, uParam * max(0.35, uScale));
  vec2 scale = vec2(sc * asp, sc);
  vec2 p = vUv * scale;
  float skewX = p.x - p.y * 0.57735027;
  float skewY = p.y * 1.15470054;
  vec2 cell = floor(vec2(skewX, skewY));
  vec2 f = fract(vec2(skewX, skewY));

  vec2 v0, v1, v2;
  float edgeDist;
  if (f.x + f.y < 1.0) {
    v0 = cell; v1 = cell + vec2(1.0, 0.0); v2 = cell + vec2(0.0, 1.0);
    edgeDist = min(min(f.x, f.y), 1.0 - f.x - f.y);
  } else {
    v0 = cell + vec2(1.0, 1.0); v1 = cell + vec2(1.0, 0.0); v2 = cell + vec2(0.0, 1.0);
    edgeDist = min(min(1.0 - f.x, 1.0 - f.y), f.x + f.y - 1.0);
  }

  vec2 uv0 = vec2(v0.x + v0.y * 0.5, v0.y * 0.8660254) / scale;
  vec2 uv1 = vec2(v1.x + v1.y * 0.5, v1.y * 0.8660254) / scale;
  vec2 uv2 = vec2(v2.x + v2.y * 0.5, v2.y * 0.8660254) / scale;
  vec2 uvC = (uv0 + uv1 + uv2) / 3.0;

  vec3 c0 = sampleSrc(uv0);
  vec3 c1 = sampleSrc(uv1);
  vec3 c2 = sampleSrc(uv2);
  vec3 cC = sampleSrc(uvC);

  float rel = uExtraA * uAmount;
  float h0 = luma(c0), h1 = luma(c1), h2 = luma(c2);
  vec3 e1 = vec3(0.08, 0.0, (h1 - h0) * rel * 0.14);
  vec3 e2 = vec3(0.04, 0.07, (h2 - h0) * rel * 0.14);
  vec3 n = normalize(cross(e1, e2));
  if (n.z < 0.0) n = -n;

  float la = uExtraB + uTime * uSpeed;
  vec3 lightDir = normalize(vec3(cos(la) * 0.72, sin(la) * 0.72, 0.65));
  float diff = clamp(dot(n, lightDir), 0.0, 1.0);
  float spec = pow(clamp(dot(reflect(-lightDir, n), vec3(0.0, 0.0, 1.0)), 0.0, 1.0), 14.0);

  vec3 baseCol = mix(cC, (c0 + c1 + c2) / 3.0, 0.35);
  if (uExtraC > 0.01) {
    float lv = luma(baseCol);
    baseCol = mix(baseCol, mix(uColorBg, mix(uColorFg, uColorAccent, smoothstep(0.55, 0.95, lv)), lv), clamp(uExtraC, 0.0, 1.0));
  }
  vec3 col = baseCol * (0.58 + 0.68 * diff) + uColorFg * spec * 0.42 * rel;
  float cw = clamp(uAccentSize, 0.015, 0.18);
  float crease = 1.0 - smoothstep(cw * 0.25, cw, edgeDist);
  col = mix(col, mix(uColorBg, uColorAccent, luma(baseCol)), crease * clamp(uAccentAmt, 0.0, 1.0));
  gl_FragColor = finishFx(col);
}`,
  },

  // ── 54 · MATRIZ LISSAJOUS X-Y (BEN LAPOSKY / TEKTRONIX) ────────────────────
  {
    id: "lissajous-xy-grid",
    num: "54",
    label: "Matriz Lissajous",
    category: "dados",
    family: "SYNTH / OSCILLONS",
    defaults: { amount: 1.0, scale: 1.0, param: 8.0, accentAmt: 1.0, accentSize: 0.055, speed: 1.0, invert: 0, mix: 1.0 },
    colors: { bg: "#050709", fg: "#8be9ff", accent: "#e63946" },
    colorLabels: { bg: "Tubo CRT", fg: "Feixe X-Y", accent: "Pico Harm." },
    accentLabel: "COR PICOS",
    accentSizeLabel: "ESPESS. FEIXE",
    paramLabel: "GRADE SCOPES",
    paramRange: [4.0, 18.0],
    extras: [
      { id: "harmonics", uniform: "uExtraA", label: "HARMÔNICOS",    lo: 1.0, hi: 6.0, step: 0.25, default: 3.0 },
      { id: "srcColor",  uniform: "uExtraB", label: "COR DA FONTE",  lo: 0.0, hi: 1.0, step: 0.02, default: 0.55 },
      { id: "reticle",   uniform: "uExtraC", label: "GRADE RETÍCULA",lo: 0.0, hi: 1.0, step: 0.02, default: 0.35 },
    ],
    frag: `${GLSL_PREAMBLE}
float segDist(vec2 p, vec2 a, vec2 b) {
  vec2 pa = p - a, ba = b - a;
  float h = clamp(dot(pa, ba) / max(1e-5, dot(ba, ba)), 0.0, 1.0);
  return length(pa - ba * h);
}
void main() {
  float asp = uResolution.x / max(1.0, uResolution.y);
  float rows = max(3.0, floor(uParam * max(0.4, uScale)));
  vec2 grid = vec2(floor(rows * asp), rows);
  vec2 cid = floor(vUv * grid);
  vec2 loc = fract(vUv * grid) * 2.0 - 1.0;
  vec2 suv = (cid + 0.5) / grid;

  vec3 src = sampleSrc(suv);
  float lv = clamp(luma(src) * uAmount, 0.0, 1.0);
  vec2 gr = sobelGrad(suv, 1.2 / grid);

  vec3 col = uColorBg;
  float reticle = (smoothstep(0.025, 0.0, abs(loc.x)) + smoothstep(0.025, 0.0, abs(loc.y))) * 0.16 * uExtraC;
  float frame = smoothstep(0.92, 0.98, max(abs(loc.x), abs(loc.y)));
  col += uColorFg * reticle * (1.0 - frame);
  col = mix(col, uColorBg * 0.35 + vec3(0.06), frame * 0.65 * max(0.3, uExtraC));

  if (lv > 0.03) {
    float fx = 1.0 + floor(lv * uExtraA + 0.5);
    float fy = 1.0 + floor(clamp(length(gr) * 1.4 + lv * 0.8, 0.0, 1.0) * uExtraA);
    float phase = uTime * uSpeed * (1.1 + lv * 1.4) + hash21(cid) * 6.283;
    float rad = 0.22 + 0.62 * pow(lv, 0.72);

    float minD = 9.0;
    vec2 prevPt = vec2(sin(phase), sin(phase * 0.5)) * rad;
    for (int i = 1; i <= 32; i++) {
      float a = float(i) * (6.2831853 / 32.0);
      vec2 pt = vec2(sin(a * fx + phase), sin(a * fy + phase * 0.5)) * rad;
      minD = min(minD, segDist(loc, prevPt, pt));
      prevPt = pt;
    }

    float bw = max(0.015, uAccentSize);
    float beam = smoothstep(bw * 1.35, 0.0, minD);
    float halo = exp(-minD / max(0.02, bw * 2.4)) * 0.55;
    vec3 beamCol = mix(uColorFg, max(src * 1.5, uColorFg * 0.4), clamp(uExtraB, 0.0, 1.0));
    if (lv > 0.78 && uAccentAmt > 0.01) {
      beamCol = mix(beamCol, uColorAccent, clamp((lv - 0.78) * 3.0 * uAccentAmt, 0.0, 1.0));
    }
    col += beamCol * (beam + halo) * (0.4 + 0.95 * lv);
  }
  gl_FragColor = finishFx(col);
}`,
  },

  // ── 55 · CROMO LÍQUIDO MATCAP (SORAYAMA / IRIDESCÊNCIA METÁLICA) ───────────
  {
    id: "liquid-chrome-matcap",
    num: "55",
    label: "Cromo Líquido",
    category: "optica",
    family: "METAL / MATCAP",
    defaults: { amount: 1.0, scale: 1.0, param: 2.4, accentAmt: 0.52, accentSize: 0.48, speed: 0.28, invert: 0, mix: 1.0 },
    colors: { bg: "#090a0e", fg: "#f4f6fc", accent: "#dfb06a" },
    colorLabels: { bg: "Horizonte", fg: "Softbox", accent: "Ouro Metal" },
    accentLabel: "IRIDESCÊNCIA",
    accentSizeLabel: "BRILHO FRESNEL",
    paramLabel: "ALTURA RELEVO",
    paramRange: [0.4, 5.0],
    extras: [
      { id: "domeAngle", uniform: "uExtraA", label: "GIRO ESTÚDIO",  lo: 0.0, hi: 6.28, step: 0.1,  default: 0.60 },
      { id: "srcColor",  uniform: "uExtraB", label: "COR DA FONTE",  lo: 0.0, hi: 1.0,  step: 0.02, default: 0.30 },
      { id: "bandFreq",  uniform: "uExtraC", label: "BANDAS REFLEXO",lo: 2.0, hi: 12.0, step: 0.25, default: 6.5 },
    ],
    frag: `${GLSL_PREAMBLE}
float smoothLumaC(vec2 uv, float sc) {
  vec2 e = (2.6 / max(0.35, sc)) / uResolution;
  float s = luma(sampleSrc(uv)) * 0.4;
  s += luma(sampleSrc(uv + vec2( e.x,  0.0))) * 0.15;
  s += luma(sampleSrc(uv + vec2(-e.x,  0.0))) * 0.15;
  s += luma(sampleSrc(uv + vec2( 0.0,  e.y))) * 0.15;
  s += luma(sampleSrc(uv + vec2( 0.0, -e.y))) * 0.15;
  return s;
}
void main() {
  vec2 e = (3.2 / max(0.35, uScale)) / uResolution;
  float hL = smoothLumaC(vUv - vec2(e.x, 0.0), uScale);
  float hR = smoothLumaC(vUv + vec2(e.x, 0.0), uScale);
  float hD = smoothLumaC(vUv - vec2(0.0, e.y), uScale);
  float hU = smoothLumaC(vUv + vec2(0.0, e.y), uScale);

  float rel = uParam * uAmount * 3.8;
  vec3 N = normalize(vec3((hL - hR) * rel, (hD - hU) * rel, 1.0));
  vec3 V = vec3(0.0, 0.0, 1.0);
  vec3 R = reflect(-V, N);

  float ang = uExtraA + uTime * uSpeed;
  float ca = cos(ang), sa = sin(ang);
  vec2 rxy = mat2(ca, -sa, sa, ca) * R.xy;

  float horizon = smoothstep(-0.18, 0.18, rxy.y);
  float band1 = smoothstep(0.62, 0.88, sin(rxy.y * uExtraC + rxy.x * 2.2));
  float band2 = smoothstep(0.74, 0.96, cos(rxy.x * 5.0 - rxy.y * 3.0));
  vec3 chrome = mix(uColorBg + vec3(0.03), mix(uColorBg, uColorFg, 0.88), horizon);
  chrome = mix(chrome, uColorFg * 1.15, band1 * 0.85);
  chrome += uColorAccent * band2 * 0.42;

  float ndotv = clamp(dot(N, V), 0.0, 1.0);
  float fresnel = pow(1.0 - ndotv, 2.2);
  vec3 irid = 0.52 + 0.48 * cos(6.28318 * (ndotv * 1.85 + uTime * uSpeed * 0.35 + vec3(0.0, 0.33, 0.67)));
  chrome = mix(chrome, chrome * (0.45 + 1.15 * irid), clamp(uAccentAmt, 0.0, 1.0) * (0.35 + 0.65 * fresnel));

  vec3 src = sampleSrc(vUv);
  vec3 col = mix(chrome, chrome * (0.4 + 1.1 * src), clamp(uExtraB, 0.0, 1.0));
  col += uColorFg * fresnel * clamp(uAccentSize, 0.0, 1.5);
  gl_FragColor = finishFx(col);
}`,
  },

  // ── 56 · TERRAÇOS AXONOMÉTRICOS 3D (M.C. ESCHER · MAQUETE TOPOGRÁFICA) ─────
  {
    id: "axonometric-terraces",
    num: "56",
    label: "Terraços 3D",
    category: "relevo3d",
    family: "3D / AXONOMETRIA",
    defaults: { amount: 1.0, scale: 1.0, param: 7.0, accentAmt: 0.72, accentSize: 0.095, speed: 0.0, invert: 0, mix: 1.0 },
    colors: { bg: "#101218", fg: "#ebe5d8", accent: "#d9624c" },
    colorLabels: { bg: "Paredes / Base", fg: "Terraços", accent: "Topo / Traço" },
    accentLabel: "CONTORNO TÉCN.",
    accentSizeLabel: "ALTURA PAREDES",
    paramLabel: "DEGRAUS (NÍVEIS)",
    paramRange: [3.0, 14.0],
    extras: [
      { id: "srcColor",   uniform: "uExtraA", label: "COR DA FONTE",  lo: 0.0,  hi: 1.0,  step: 0.02, default: 0.35 },
      { id: "obliqueX",   uniform: "uExtraB", label: "INCLINAÇÃO X",  lo: -0.9, hi: 0.9,  step: 0.05, default: -0.32 },
      { id: "castShadow", uniform: "uExtraC", label: "SOMBRA PROJET.",lo: 0.0,  hi: 1.0,  step: 0.02, default: 0.68 },
    ],
    frag: `${GLSL_PREAMBLE}
float sampleTerraceLevel(vec2 uv, float steps, float sc) {
  vec2 e = (2.0 / max(0.35, sc)) / uResolution;
  float l = luma(sampleSrc(uv)) * 0.44;
  l += (luma(sampleSrc(uv + vec2(e.x, 0.0))) + luma(sampleSrc(uv - vec2(e.x, 0.0))) +
        luma(sampleSrc(uv + vec2(0.0, e.y))) + luma(sampleSrc(uv - vec2(0.0, e.y)))) * 0.14;
  return floor(clamp(l, 0.0, 0.999) * steps) / steps;
}
void main() {
  float steps = max(2.0, floor(uParam));
  float maxH = clamp(uAccentSize, 0.015, 0.24) * uAmount;
  float tiltX = uExtraB + (uSpeed > 0.01 ? sin(uTime * uSpeed * 0.6) * 0.25 : 0.0);
  vec2 extrudeDir = vec2(tiltX, 1.0);

  float hitHeight = 0.0;
  float isWall = 0.0;
  vec2 hitUv = vUv;

  for (int i = 0; i < 24; i++) {
    float frac = 1.0 - float(i) / 23.0;
    vec2 probeUv = vUv - extrudeDir * (frac * maxH);
    if (probeUv.x < 0.0 || probeUv.x > 1.0 || probeUv.y < 0.0 || probeUv.y > 1.0) continue;
    float lvl = sampleTerraceLevel(probeUv, steps, uScale);
    if (lvl >= frac - 0.02) {
      hitHeight = lvl;
      hitUv = probeUv;
      float roofGap = lvl - frac;
      isWall = smoothstep(0.015, 0.085, roofGap);
      break;
    }
  }

  vec3 src = sampleSrc(hitUv);
  vec3 roofPal = mix(uColorBg * 1.4 + uColorFg * 0.12, uColorFg, 0.22 + hitHeight * 0.78);
  if (hitHeight > 0.78) roofPal = mix(roofPal, uColorAccent, 0.55);
  vec3 roofCol = mix(roofPal, max(src * 1.2, roofPal * 0.35), clamp(uExtraA, 0.0, 1.0));

  float wallRib = 0.88 + 0.12 * sin(hitUv.x * uResolution.x * 0.6);
  vec3 wallCol = mix(uColorBg, roofCol * 0.36, 0.65) * wallRib;
  vec3 col = mix(roofCol, wallCol, isWall);

  if (uExtraC > 0.01 && isWall < 0.5) {
    float shProbe = sampleTerraceLevel(hitUv + vec2(-0.018, 0.018), steps, uScale);
    if (shProbe > hitHeight + 0.04) {
      col *= mix(1.0, 0.50, clamp(uExtraC, 0.0, 1.0));
    }
  }

  vec2 e = 1.6 / uResolution;
  float lC = sampleTerraceLevel(hitUv, steps, uScale);
  float edge = abs(lC - sampleTerraceLevel(hitUv + vec2(e.x, 0.0), steps, uScale)) +
               abs(lC - sampleTerraceLevel(hitUv + vec2(0.0, e.y), steps, uScale));
  float line = smoothstep(0.02, 0.08, edge);
  col = mix(col, mix(uColorBg, uColorAccent, hitHeight * 0.65), line * clamp(uAccentAmt, 0.0, 1.0) * (1.0 - isWall * 0.5));
  gl_FragColor = finishFx(col);
}`,
  },

  // ── 58. CIDADE VOXEL DDA · BRUTALISMO (Inigo Quilez · 3D Column Raycast) ──
  {
    id: "voxel-dda",
    num: "58",
    label: "Cidade Voxel 3D",
    category: "relevo3d",
    family: "3D / ARQUITETURA",
    defaults: { amount: 1.0, scale: 1.0, param: 10.0, accentAmt: 0.55, accentSize: 0.14, speed: 0.0, invert: 0, mix: 1.0 },
    colors: { bg: "#101218", fg: "#ebe5d8", accent: "#d9624c" },
    colorLabels: { bg: "Becos / Base", fg: "Torres / Teto", accent: "Topo / Janelas" },
    accentLabel: "JANELAS / LAJES",
    accentSizeLabel: "ALTURA TORRES",
    paramLabel: "ANDARES (QUANT.)",
    paramRange: [4.0, 20.0],
    extras: [
      { id: "srcColor",   uniform: "uExtraA", label: "COR DA FONTE",  lo: 0.0,  hi: 1.0,  step: 0.02, default: 0.32 },
      { id: "obliqueX",   uniform: "uExtraB", label: "INCLINAÇÃO X",  lo: -0.9, hi: 0.9,  step: 0.05, default: 0.25 },
      { id: "alleyAO",    uniform: "uExtraC", label: "OCLUSÃO BECOS", lo: 0.0,  hi: 1.0,  step: 0.02, default: 0.65 },
    ],
    frag: `${GLSL_PREAMBLE}
void main() {
  float gridN = floor(mix(16.0, 64.0, clamp((uScale - 0.35) / 2.2, 0.0, 1.0)));
  float aspect = uResolution.x / max(1.0, uResolution.y);
  vec2 gridDim = vec2(gridN * aspect, gridN);
  float tiltX = uExtraB + (uSpeed > 0.01 ? sin(uTime * uSpeed * 0.55) * 0.28 : 0.0);
  vec2 dir = vec2(tiltX * 0.65, 1.0);
  float maxH = clamp(uAccentSize, 0.02, 0.28) * uAmount;
  float floorsN = max(3.0, floor(uParam));

  vec2 hitCell = floor(vUv * gridDim);
  float hitH = 0.0;
  int hitFace = 0;
  float hitFrac = 0.0;
  vec2 hitLocal = vec2(0.5);

  for (int i = 0; i < 28; i++) {
    float frac = 1.0 - float(i) / 27.0;
    vec2 pUv = vUv - dir * (frac * maxH);
    if (pUv.x < 0.0 || pUv.x > 1.0 || pUv.y < 0.0 || pUv.y > 1.0) continue;
    vec2 g = pUv * gridDim;
    vec2 cell = floor(g);
    vec2 local = fract(g);
    vec2 cUv = (cell + 0.5) / gridDim;
    float h = floor(clamp(luma(sampleSrc(cUv)), 0.0, 0.999) * floorsN) / floorsN;
    if (h >= frac - 0.015) {
      hitCell = cell;
      hitH = h;
      hitFrac = frac;
      hitLocal = local;
      float gap = h - frac;
      if (gap < 0.045) {
        hitFace = 0;
      } else {
        vec2 prevUv = vUv - dir * ((frac + 1.0 / 27.0) * maxH);
        vec2 prevCell = floor(prevUv * gridDim);
        hitFace = (prevCell.x != cell.x && prevCell.y == cell.y) ? 2 : 1;
      }
      break;
    }
  }

  vec2 cUv = (hitCell + 0.5) / gridDim;
  vec3 src = sampleSrc(cUv);
  vec3 baseRoof = mix(uColorBg * 1.25 + uColorFg * 0.12, uColorFg, 0.25 + hitH * 0.75);
  if (hitH > 0.78) baseRoof = mix(baseRoof, uColorAccent, 0.65);
  baseRoof = mix(baseRoof, max(src * 1.15, baseRoof * 0.3), clamp(uExtraA, 0.0, 1.0));

  vec3 col = baseRoof;
  if (hitFace == 1) col = mix(uColorBg, baseRoof * 0.56, 0.72);
  else if (hitFace == 2) col = mix(uColorBg, baseRoof * 0.34, 0.62);

  if (hitFace > 0 && uAccentAmt > 0.02) {
    float slab = smoothstep(0.74, 0.88, fract(hitFrac * 18.0));
    float win = step(0.18, hitLocal.x) * step(hitLocal.x, 0.82);
    col = mix(col, mix(uColorAccent, uColorFg, 0.5), slab * win * clamp(uAccentAmt, 0.0, 1.0) * 0.65 * step(0.22, hitH));
  }

  float aoAmt = clamp(uExtraC, 0.0, 1.0);
  if (hitFace == 0) {
    float bevel = smoothstep(0.0, 0.08, min(min(hitLocal.x, 1.0 - hitLocal.x), min(hitLocal.y, 1.0 - hitLocal.y)));
    col *= mix(1.0 - aoAmt * 0.42, 1.04, bevel);
    vec2 nUv = (hitCell + vec2(tiltX >= 0.0 ? -1.0 : 1.0, 1.0) + 0.5) / gridDim;
    float nH = luma(sampleSrc(nUv));
    if (nH > hitH + 0.12) col *= mix(1.0, 0.54, aoAmt);
  } else {
    col *= mix(1.0 - aoAmt * 0.55, 1.05, clamp(hitFrac / max(0.05, hitH), 0.0, 1.0));
  }
  gl_FragColor = finishFx(col);
}`,
  },

  // ── 59. BRISE-SOLEIL · PERSIANAS CINÉTICAS 3D (Athos Bulcão / Niemeyer) ──
  {
    id: "brise-soleil",
    num: "59",
    label: "Brise-Soleil 3D",
    category: "relevo3d",
    family: "3D / ARQUITETURA",
    defaults: { amount: 1.0, scale: 1.0, param: 0.0, accentAmt: 0.72, accentSize: 0.055, speed: 0.0, invert: 0, mix: 1.0 },
    colors: { bg: "#101218", fg: "#ebe5d8", accent: "#d9624c" },
    colorLabels: { bg: "Frestas / Fundo", fg: "Face Frontal", accent: "Verso Lâmina" },
    accentLabel: "COR VERSO",
    accentSizeLabel: "ESPESS. QUINA",
    paramLabel: "ORIENTAÇÃO (°)",
    paramRange: [-90.0, 90.0],
    extras: [
      { id: "srcColor",   uniform: "uExtraA", label: "COR DA FONTE",  lo: 0.0,  hi: 1.0,  step: 0.02, default: 0.32 },
      { id: "lightTilt",  uniform: "uExtraB", label: "DIREÇÃO LUZ",   lo: -1.0, hi: 1.0,  step: 0.05, default: 0.25 },
      { id: "slitGlow",   uniform: "uExtraC", label: "LUZ NAS FREST.",lo: 0.0,  hi: 1.0,  step: 0.02, default: 0.35 },
    ],
    frag: `${GLSL_PREAMBLE}
void main() {
  float rotAng = (uParam * 0.0174533) + (uSpeed > 0.01 ? uTime * uSpeed * 0.15 : 0.0);
  float cR = cos(rotAng), sR = sin(rotAng);
  mat2 R = mat2(cR, -sR, sR, cR);
  mat2 Rinv = mat2(cR, sR, -sR, cR);
  float aspect = uResolution.x / max(1.0, uResolution.y);

  vec2 p = (vUv - 0.5) * vec2(aspect, 1.0);
  vec2 pr = R * p;

  float slats = floor(mix(12.0, 68.0, clamp((uScale - 0.35) / 2.2, 0.0, 1.0)));
  float yScaled = pr.y * slats;
  float slatIdx = floor(yScaled);
  float localY = fract(yScaled) - 0.5;

  vec2 centerRot = vec2(pr.x, (slatIdx + 0.5) / slats);
  vec2 centerUv = (Rinv * centerRot) / vec2(aspect, 1.0) + 0.5;
  vec3 sCol = sampleSrc(centerUv);
  float lum = luma(sCol);

  float tilt = (lum - 0.5) * 2.35 * clamp(uAmount, 0.15, 1.8) + uExtraB * 0.45;
  float cosT = max(0.14, abs(cos(tilt)));
  float sinT = sin(tilt);
  float halfW = 0.47 * cosT;
  float edgeThick = clamp(uAccentSize, 0.01, 0.14) * abs(sinT);

  vec3 col = uColorBg * 0.34;
  float slit = smoothstep(0.45, 0.05, abs(localY)) * (1.0 - cosT);
  col += mix(uColorBg, uColorAccent, 0.45) * slit * clamp(uExtraC, 0.0, 1.0) * 0.55;

  if (abs(localY) < halfW + edgeThick) {
    vec3 N = normalize(vec3(0.0, sinT, cosT));
    vec3 L = normalize(vec3(uExtraB * 0.7, 0.65, 0.75));
    float diff = max(dot(N, L), 0.0);
    float spec = pow(max(dot(N, normalize(L + vec3(0.0, 0.0, 1.0))), 0.0), 22.0);

    bool isBack = tilt < -0.15;
    vec3 matCol = isBack
      ? mix(uColorFg * 0.7, uColorAccent, clamp(uAccentAmt, 0.0, 1.0))
      : mix(uColorBg * 1.4 + uColorFg * 0.25, uColorFg, 0.35 + lum * 0.65);
    matCol = mix(matCol, max(sCol * 1.2, matCol * 0.3), clamp(uExtraA, 0.0, 1.0));

    if (abs(localY) > halfW) {
      col = mix(uColorFg, uColorAccent, 0.4) * (0.65 + diff * 0.45);
    } else {
      float slatGrad = smoothstep(-halfW, halfW, localY);
      float castSh = mix(0.60, 1.05, slatGrad);
      col = matCol * (0.24 + diff * 0.85) * castSh + vec3(1.0, 0.96, 0.9) * spec * 0.28;
    }
  }
  gl_FragColor = finishFx(col);
}`,
  },

  // ── 60. COLUNAS DE BASALTO · HEX 3D (Giant's Causeway · Prismas) ─────────
  {
    id: "basalt-hex",
    num: "60",
    label: "Basalto Hex 3D",
    category: "relevo3d",
    family: "3D / ARQUITETURA",
    defaults: { amount: 1.0, scale: 1.0, param: 0.45, accentAmt: 0.58, accentSize: 0.13, speed: 0.0, invert: 0, mix: 1.0 },
    colors: { bg: "#101218", fg: "#ebe5d8", accent: "#d9624c" },
    colorLabels: { bg: "Fendas / Base", fg: "Basalto / Topo", accent: "Cristas Altas" },
    accentLabel: "TOPO DESTAQUE",
    accentSizeLabel: "ALTURA PRISMAS",
    paramLabel: "FENDA MINERAL",
    paramRange: [0.0, 1.0],
    extras: [
      { id: "srcColor",   uniform: "uExtraA", label: "COR DA FONTE",  lo: 0.0,  hi: 1.0,  step: 0.02, default: 0.32 },
      { id: "obliqueX",   uniform: "uExtraB", label: "INCLINAÇÃO X",  lo: -0.9, hi: 0.9,  step: 0.05, default: 0.22 },
      { id: "rockGrain",  uniform: "uExtraC", label: "GRÃO MINERAL",  lo: 0.0,  hi: 1.0,  step: 0.02, default: 0.45 },
    ],
    frag: `${GLSL_PREAMBLE}
vec4 hexCoords60(vec2 uv) {
  vec2 r = vec2(1.0, 1.7320508);
  vec2 h = r * 0.5;
  vec2 a = mod(uv, r) - h;
  vec2 b = mod(uv - h, r) - h;
  vec2 gv = dot(a, a) < dot(b, b) ? a : b;
  vec2 id = uv - gv;
  return vec4(gv.x, gv.y, id.x, id.y);
}
float hexDist60(vec2 p) {
  p = abs(p);
  return max(dot(p, normalize(vec2(1.0, 1.7320508))), p.x);
}
void main() {
  float aspect = uResolution.x / max(1.0, uResolution.y);
  float hexScale = mix(8.0, 36.0, clamp((uScale - 0.35) / 2.2, 0.0, 1.0));
  float tiltX = uExtraB + (uSpeed > 0.01 ? sin(uTime * uSpeed * 0.5) * 0.25 : 0.0);
  vec2 extDir = vec2(tiltX * 0.55, 1.0);
  float maxH = clamp(uAccentSize, 0.02, 0.26) * uAmount;
  float fissure = mix(0.496, 0.40, clamp(uParam, 0.0, 1.0));

  vec3 col = uColorBg * 0.5;
  for (int i = 0; i < 24; i++) {
    float frac = 1.0 - float(i) / 23.0;
    vec2 pUv = vUv - extDir * (frac * maxH);
    if (pUv.x < 0.0 || pUv.x > 1.0 || pUv.y < 0.0 || pUv.y > 1.0) continue;
    vec2 p = pUv * vec2(aspect, 1.0) * hexScale;
    vec4 hc = hexCoords60(p);
    float d = hexDist60(hc.xy);
    if (d > fissure) continue;

    vec2 cUv = (hc.zw / hexScale) / vec2(aspect, 1.0);
    vec3 sCol = sampleSrc(cUv);
    float h = luma(sCol);
    if (h >= frac - 0.02) {
      float gap = h - frac;
      float grain = (hash21(floor(p * 12.0)) - 0.5) * 0.14 * clamp(uExtraC, 0.0, 1.0);
      vec3 stone = mix(uColorBg * 1.3 + uColorFg * 0.12, uColorFg, 0.22 + h * 0.78);
      if (h > 0.74) stone = mix(stone, uColorAccent, clamp(uAccentAmt, 0.0, 1.0));
      stone = mix(stone, max(sCol * 1.15, stone * 0.35), clamp(uExtraA, 0.0, 1.0)) + grain;

      if (gap < 0.05) {
        float bevel = smoothstep(fissure, fissure - 0.075, d);
        float tiltLight = 0.92 + (hc.x * -0.22 + hc.y * 0.18);
        col = stone * tiltLight * mix(0.64, 1.06, bevel);
      } else {
        float facet = hc.x < 0.0 ? 0.64 : 0.33;
        float vertAO = mix(0.40, 1.0, clamp(frac / max(0.05, h), 0.0, 1.0));
        float seam = smoothstep(0.02, 0.06, abs(hc.x));
        col = mix(uColorBg * 0.5, stone * facet * vertAO, 0.86) * mix(0.74, 1.0, seam);
      }
      break;
    }
  }
  gl_FragColor = finishFx(col);
}`,
  },

  // ── 61. FENDAS TECTÔNICAS · CÂNION ESCAVADO (Profundidade Negativa) ──────
  {
    id: "canyon-strata",
    num: "61",
    label: "Fendas Cânion",
    category: "relevo3d",
    family: "3D / GEOLOGIA",
    defaults: { amount: 1.0, scale: 1.0, param: 0.55, accentAmt: 0.68, accentSize: 0.13, speed: 0.0, invert: 0, mix: 1.0 },
    colors: { bg: "#101218", fg: "#ebe5d8", accent: "#d9624c" },
    colorLabels: { bg: "Abismo / Névoa", fg: "Platô / Rocha", accent: "Estratos / Borda" },
    accentLabel: "COR ESTRATOS",
    accentSizeLabel: "PROFUND. ABISMO",
    paramLabel: "FREQ. ESTRATOS",
    paramRange: [0.0, 1.0],
    extras: [
      { id: "srcColor",   uniform: "uExtraA", label: "COR DA FONTE",  lo: 0.0,  hi: 1.0,  step: 0.02, default: 0.32 },
      { id: "cliffCut",   uniform: "uExtraB", label: "CORTE PENHASCO",lo: 0.25, hi: 0.85, step: 0.02, default: 0.58 },
      { id: "abyssFog",   uniform: "uExtraC", label: "NÉVOA ABISMO",  lo: 0.0,  hi: 1.0,  step: 0.02, default: 0.85 },
    ],
    frag: `${GLSL_PREAMBLE}
float canyonField(vec2 uv, float sc) {
  vec2 e = (1.8 / max(0.4, sc)) / uResolution;
  float l = luma(sampleSrc(uv)) * 0.52;
  l += (luma(sampleSrc(uv + vec2(e.x, 0.0))) + luma(sampleSrc(uv - vec2(e.x, 0.0))) +
        luma(sampleSrc(uv + vec2(0.0, e.y))) + luma(sampleSrc(uv - vec2(0.0, e.y)))) * 0.12;
  return l;
}
void main() {
  float drift = uSpeed > 0.01 ? sin(uTime * uSpeed * 0.5) * 0.25 : 0.0;
  vec2 rayDir = (vUv - 0.5) * 0.65 + vec2(0.22 + drift, -0.45);
  float maxDepth = clamp(uAccentSize, 0.02, 0.26) * uAmount;
  float cliffThr = clamp(uExtraB, 0.22, 0.88);

  float hitDepth = 1.0;
  vec2 hitUv = vUv;
  bool isSurface = true;
  float surfL = canyonField(vUv, uScale);

  if (surfL >= cliffThr) {
    hitDepth = 0.0;
    isSurface = true;
  } else {
    isSurface = false;
    for (int i = 1; i <= 24; i++) {
      float d = float(i) / 24.0;
      vec2 pUv = vUv + rayDir * (d * maxDepth);
      if (pUv.x < 0.0 || pUv.x > 1.0 || pUv.y < 0.0 || pUv.y > 1.0) { hitDepth = d; break; }
      float l = canyonField(pUv, uScale);
      float needed = cliffThr * (1.0 - d * 0.92);
      if (l >= needed) {
        hitDepth = d;
        hitUv = pUv;
        break;
      }
    }
  }

  vec3 src = sampleSrc(hitUv);
  vec3 col;
  if (isSurface) {
    float rim = smoothstep(cliffThr + 0.10, cliffThr, surfL);
    col = mix(uColorFg * 0.85, uColorFg, surfL);
    col = mix(col, max(src * 1.15, col * 0.4), clamp(uExtraA, 0.0, 1.0));
    col = mix(col, uColorAccent * 1.15, rim * clamp(uAccentAmt, 0.0, 1.0) * 0.8);
  } else {
    float strataFreq = mix(8.0, 38.0, clamp(uParam, 0.0, 1.0));
    float band = sin(hitDepth * strataFreq * 3.14159 + sin(hitUv.x * 16.0) * 0.8) * 0.5 + 0.5;
    float fine = fract(hitDepth * strataFreq * 0.5);
    vec3 rockA = mix(uColorBg * 1.4, uColorFg * 0.68, band);
    vec3 rockB = mix(rockA, uColorAccent, smoothstep(0.75, 0.95, fine) * clamp(uAccentAmt, 0.0, 1.0));
    rockB = mix(rockB, src * 0.85, clamp(uExtraA, 0.0, 1.0) * 0.7);
    float fog = pow(hitDepth, 1.2) * clamp(uExtraC, 0.0, 1.0);
    col = mix(rockB, uColorBg * 0.35, fog * 0.94);
  }
  gl_FragColor = finishFx(col);
}`,
  },

  // ── 62. MAQUETE CORTE A LASER · PAPEL (Paper-Cut Lightbox) ───────────────
  {
    id: "lasercut-paper",
    num: "62",
    label: "Corte a Laser",
    category: "gravura",
    family: "GRAVURA / MAQUETE",
    defaults: { amount: 1.0, scale: 1.0, param: 7.0, accentAmt: 0.65, accentSize: 0.012, speed: 0.0, invert: 0, mix: 1.0 },
    colors: { bg: "#14100d", fg: "#ede5d4", accent: "#d9624c" },
    colorLabels: { bg: "Sombra / Base", fg: "Papel / Folhas", accent: "Luz Fundo / Queima" },
    accentLabel: "BORDA QUEIMADA",
    accentSizeLabel: "LARG. PENUMBRA",
    paramLabel: "Nº DE FOLHAS",
    paramRange: [3.0, 12.0],
    extras: [
      { id: "srcColor",   uniform: "uExtraA", label: "COR DA FONTE",  lo: 0.0,  hi: 1.0,  step: 0.02, default: 0.28 },
      { id: "lightAngle", uniform: "uExtraB", label: "ÂNGULO LUZ",    lo: -1.0, hi: 1.0,  step: 0.05, default: 0.25 },
      { id: "paperGrain", uniform: "uExtraC", label: "FIBRA PAPEL",   lo: 0.0,  hi: 1.0,  step: 0.02, default: 0.60 },
    ],
    frag: `${GLSL_PREAMBLE}
float paperLayer62(vec2 uv, float nLayers, float sc) {
  vec2 e = (2.6 / max(0.4, sc)) / uResolution;
  float l = luma(sampleSrc(uv)) * 0.40;
  l += (luma(sampleSrc(uv + vec2(e.x, 0.0))) + luma(sampleSrc(uv - vec2(e.x, 0.0))) +
        luma(sampleSrc(uv + vec2(0.0, e.y))) + luma(sampleSrc(uv - vec2(0.0, e.y)))) * 0.15;
  return floor(clamp(l, 0.0, 0.999) * nLayers);
}
void main() {
  float nLayers = max(3.0, floor(uParam));
  float myL = paperLayer62(vUv, nLayers, uScale);
  float normL = myL / max(1.0, nLayers - 1.0);

  float gAmt = clamp(uExtraC, 0.0, 1.0);
  float fiber = ((hash21(floor(vUv * uResolution * 0.7)) - 0.5) * 0.075
               + (hash21(floor(vUv * vec2(uResolution.x * 0.15, uResolution.y * 0.9))) - 0.5) * 0.04) * gAmt;

  vec3 paperCol = mix(uColorBg * 0.85 + uColorAccent * 0.35, uColorFg, 0.25 + normL * 0.75) + fiber;
  paperCol = mix(paperCol, max(sampleSrc(vUv) * 1.1, paperCol * 0.45), clamp(uExtraA, 0.0, 1.0));

  float ang = uExtraB + (uSpeed > 0.01 ? sin(uTime * uSpeed * 0.5) * 0.35 : 0.0);
  vec2 lightOff = vec2(-0.008 + ang * 0.012, clamp(uAccentSize, 0.004, 0.032)) * uAmount;
  float shadow = 0.0;
  for (int k = 1; k <= 6; k++) {
    float t = float(k) / 6.0;
    float w = 1.15 - t * 0.7;
    vec2 sUv = vUv + lightOff * (t * 1.45);
    float nL = paperLayer62(sUv, nLayers, uScale);
    if (nL > myL) shadow += w * clamp((nL - myL) * 0.65, 0.35, 1.0);
  }
  shadow = clamp(shadow / 4.2, 0.0, 1.0);

  vec2 e = (1.6 * max(0.5, uAmount)) / uResolution;
  float lR = paperLayer62(vUv + vec2(e.x, 0.0), nLayers, uScale);
  float lL = paperLayer62(vUv - vec2(e.x, 0.0), nLayers, uScale);
  float lU = paperLayer62(vUv + vec2(0.0, e.y), nLayers, uScale);
  float lD = paperLayer62(vUv - vec2(0.0, e.y), nLayers, uScale);
  float cutEdge = step(0.5, max(max(abs(myL - lR), abs(myL - lL)), max(abs(myL - lU), abs(myL - lD))));

  vec3 col = paperCol * mix(1.0, 0.42, shadow * 0.90);
  vec3 burnCol = mix(uColorBg * 0.35, uColorAccent * 0.42, 0.45);
  col = mix(col, burnCol, cutEdge * clamp(uAccentAmt, 0.0, 1.0));
  if (myL < 0.5) col += uColorAccent * 0.16 * (1.0 - shadow);
  gl_FragColor = finishFx(col);
}`,
  },

  // ── 63. RESINA & CÁUSTICAS SUBMERSAS (Evan Wallace · WebGL Caustics) ─────
  {
    id: "caustics-resin",
    num: "63",
    label: "Cáusticas Resina",
    category: "optica",
    family: "ÓPTICA / LÍQUIDO",
    defaults: { amount: 1.0, scale: 1.0, param: 0.55, accentAmt: 0.78, accentSize: 0.045, speed: 0.65, invert: 0, mix: 1.0 },
    colors: { bg: "#0c1218", fg: "#e2f0f5", accent: "#dfb06a" },
    colorLabels: { bg: "Fundo Resina", fg: "Cáusticas", accent: "Reflexo Prisma" },
    accentLabel: "BRILHO CÁUSTICA",
    accentSizeLabel: "REFRAÇÃO LENTE",
    paramLabel: "DISPERSÃO RGB",
    paramRange: [0.0, 1.0],
    extras: [
      { id: "srcColor",   uniform: "uExtraA", label: "COR DA FONTE",  lo: 0.0,  hi: 1.0,  step: 0.02, default: 0.45 },
      { id: "lightAngle", uniform: "uExtraB", label: "ÂNGULO LUZ",    lo: -1.0, hi: 1.0,  step: 0.05, default: 0.25 },
      { id: "wetSpec",    uniform: "uExtraC", label: "BRILHO MOLHADO",lo: 0.0,  hi: 1.2,  step: 0.02, default: 0.72 },
    ],
    frag: `${GLSL_PREAMBLE}
float resinH63(vec2 uv, float sc, float spd) {
  float l = luma(sampleSrc(uv));
  float t = uTime * max(0.0, spd);
  float w = sin(uv.x * 16.0 * sc + t * 1.15) * cos(uv.y * 14.0 * sc - t * 0.85) * 0.085;
  return l + w;
}
void main() {
  float sc = max(0.4, uScale);
  vec2 e = (3.2 / sc) / uResolution;
  float hC = resinH63(vUv, sc, uSpeed);
  float hL = resinH63(vUv - vec2(e.x, 0.0), sc, uSpeed);
  float hR = resinH63(vUv + vec2(e.x, 0.0), sc, uSpeed);
  float hD = resinH63(vUv - vec2(0.0, e.y), sc, uSpeed);
  float hU = resinH63(vUv + vec2(0.0, e.y), sc, uSpeed);

  vec2 grad = vec2(hR - hL, hU - hD);
  float lap = (hL + hR + hD + hU - 4.0 * hC);
  float caustic = pow(clamp(-lap * 7.5 * uAmount + 0.14, 0.0, 1.8), 2.1);

  vec2 refr = grad * (clamp(uAccentSize, 0.005, 0.12) * uAmount);
  float disp = 0.009 * clamp(uParam, 0.0, 1.0) * uAmount;
  vec3 subCol = vec3(
    sampleSrc(vUv + refr + vec2(disp, 0.0)).r,
    sampleSrc(vUv + refr).g,
    sampleSrc(vUv + refr - vec2(disp, 0.0)).b
  );
  float subL = luma(subCol);
  vec3 deepCol = mix(uColorBg * 0.9, mix(uColorFg * 0.65, uColorAccent * 0.8, subL), 0.25 + subL * 0.75);
  deepCol = mix(deepCol, subCol * 1.15, clamp(uExtraA, 0.0, 1.0));

  vec3 N = normalize(vec3(-grad.x * 5.0 * uAmount, -grad.y * 5.0 * uAmount, 0.45));
  vec3 L = normalize(vec3(uExtraB * 0.85, 0.65, 0.7));
  float spec = pow(max(dot(N, normalize(L + vec3(0.0, 0.0, 1.0))), 0.0), 42.0);

  vec3 cRgb = vec3(
    caustic * (1.0 + uParam * 0.35),
    caustic * 0.95,
    caustic * (0.85 + uParam * 0.45)
  );
  vec3 col = deepCol * (0.55 + max(dot(N, L), 0.0) * 0.55)
           + mix(uColorFg, uColorAccent, 0.35) * cRgb * clamp(uAccentAmt, 0.0, 1.5)
           + vec3(1.0, 0.98, 0.94) * spec * clamp(uExtraC, 0.0, 1.4);
  gl_FragColor = finishFx(col / (1.0 + col * 0.22));
}`,
  },
]

export const CURATED_POSTFX_IDS = CURATED_POSTFX_SPECS.map(s => s.id)

function makeColorValue(THREE, hex) {
  const [r, g, b] = hexToRgb01(hex)
  if (THREE && typeof THREE.Vector3 === "function") {
    return new THREE.Vector3(r, g, b)
  }
  return {
    x: r, y: g, z: b,
    set(nr, ng, nb) {
      this.x = nr; this.y = ng; this.z = nb
      return this
    },
  }
}

export function createCuratedPostFX(THREE, quadVS, makeFSScene, keyPrefix = "fx") {
  const entries = new Map()
  let clockSec = 0

  for (const spec of CURATED_POSTFX_SPECS) {
    const d = spec.defaults
    const c = spec.colors || { bg: "#08080a", fg: "#f4f2ec", accent: "#e61c2b" }
    const extras = Array.isArray(spec.extras) ? spec.extras : []
    const extraDefault = (uName) => {
      const found = extras.find(ex => ex.uniform === uName)
      return found && typeof found.default === "number" ? found.default : 0.0
    }
    const material = new THREE.ShaderMaterial({
      vertexShader: quadVS,
      fragmentShader: spec.frag,
      uniforms: {
        uSrc: { value: null },
        uResolution: { value: new THREE.Vector2(1, 1) },
        uTime: { value: 0 },
        uAmount: { value: d.amount },
        uSpeed: { value: d.speed },
        uScale: { value: d.scale },
        uInvert: { value: d.invert },
        uMix: { value: d.mix },
        uParam: { value: d.param },
        uAccentAmt: { value: d.accentAmt ?? 1.0 },
        uAccentSize: { value: d.accentSize ?? 1.0 },
        uExtraA: { value: extraDefault("uExtraA") },
        uExtraB: { value: extraDefault("uExtraB") },
        uExtraC: { value: extraDefault("uExtraC") },
        uColorBg: { value: makeColorValue(THREE, c.bg) },
        uColorFg: { value: makeColorValue(THREE, c.fg) },
        uColorAccent: { value: makeColorValue(THREE, c.accent) },
      },
      depthTest: false,
      depthWrite: false,
    })
    const scene = makeFSScene(material)
    entries.set(spec.id, { spec, material, scene })
  }

  function getColors(id) {
    const entry = entries.get(id)
    if (!entry) return null
    const u = entry.material.uniforms
    const def = entry.spec.colors || { bg: "#08080a", fg: "#f4f2ec", accent: "#e61c2b" }
    const labels = entry.spec.colorLabels || { bg: "Fundo", fg: "Principal", accent: "Feixe / Cor" }
    return {
      bg: rgb01ToHex(u.uColorBg.value),
      fg: rgb01ToHex(u.uColorFg.value),
      accent: rgb01ToHex(u.uColorAccent.value),
      defaults: { ...def },
      labels: { ...labels },
    }
  }

  function setColor(id, slot, hex) {
    const entry = entries.get(id)
    if (!entry || typeof hex !== "string") return false
    const u = entry.material.uniforms
    const map = { bg: u.uColorBg, fg: u.uColorFg, accent: u.uColorAccent }
    const target = map[slot]
    if (!target || !target.value) return false
    try {
      const [r, g, b] = hexToRgb01(hex)
      if (typeof target.value.set === "function") target.value.set(r, g, b)
      else {
        target.value.x = r; target.value.y = g; target.value.z = b
      }
      return true
    } catch {
      return false
    }
  }

  function resetColors(id) {
    const entry = entries.get(id)
    if (!entry) return
    const def = entry.spec.colors || { bg: "#08080a", fg: "#f4f2ec", accent: "#e61c2b" }
    setColor(id, "bg", def.bg)
    setColor(id, "fg", def.fg)
    setColor(id, "accent", def.accent)
  }

  return {
    ids: CURATED_POSTFX_IDS,
    has(id) {
      return entries.has(id)
    },
    tick(dtMs) {
      const dt = Math.min(0.1, Math.max(0, (Number(dtMs) || 16.67) / 1000))
      clockSec = (clockSec + dt) % 10000
    },
    setResolution(w, h) {
      for (const { material } of entries.values()) {
        material.uniforms.uResolution.value.set(Math.max(1, w), Math.max(1, h))
      }
    },
    render(id, srcTex, renderer, outTarget, fsCam) {
      const entry = entries.get(id)
      if (!entry) return false
      entry.material.uniforms.uSrc.value = srcTex
      entry.material.uniforms.uTime.value = clockSec
      renderer.setRenderTarget(outTarget)
      renderer.clear()
      renderer.render(entry.scene, fsCam)
      return true
    },
    getColors,
    setColor,
    resetColors,
    getMidiDefs() {
      const defs = []
      for (const { spec, material } of entries.values()) {
        const U = name => material.uniforms[name]
        const [pLo, pHi] = spec.paramRange || [0, 1]
        defs.push(
          { key: `${keyPrefix}:${spec.id}:amount`,     label: `${spec.id}·amount`,     displayLabel: "INTENSIDADE",             object: U("uAmount"),     property: "value", lo: 0,    hi: 2 },
          { key: `${keyPrefix}:${spec.id}:scale`,      label: `${spec.id}·scale`,      displayLabel: "ESCALA / DETALHE",        object: U("uScale"),      property: "value", lo: 0.35, hi: 2.2 },
          { key: `${keyPrefix}:${spec.id}:param`,      label: `${spec.id}·param`,      displayLabel: spec.paramLabel || "PARÂMETRO", object: U("uParam"), property: "value", lo: pLo, hi: pHi },
          { key: `${keyPrefix}:${spec.id}:accentAmt`,  label: `${spec.id}·accentAmt`,  displayLabel: spec.accentLabel || "FEIXE / DESTAQUE", object: U("uAccentAmt"), property: "value", lo: 0, hi: 2 },
          { key: `${keyPrefix}:${spec.id}:accentSize`, label: `${spec.id}·accentSize`, displayLabel: spec.accentSizeLabel || "ESPESS. FEIXE", object: U("uAccentSize"), property: "value", lo: 0.1, hi: 2.5 },
          { key: `${keyPrefix}:${spec.id}:speed`,      label: `${spec.id}·speed`,      displayLabel: "VELOCIDADE PULSO",        object: U("uSpeed"),      property: "value", lo: 0,    hi: 2.5 },
          { key: `${keyPrefix}:${spec.id}:invert`,     label: `${spec.id}·invert`,     displayLabel: "INVERTER POLARIDADE",     object: U("uInvert"),     property: "value", lo: 0,    hi: 1 },
          { key: `${keyPrefix}:${spec.id}:mix`,        label: `${spec.id}·mix`,        displayLabel: "MIX DRY/WET",             object: U("uMix"),        property: "value", lo: 0,    hi: 1 }
        )
        if (Array.isArray(spec.extras)) {
          for (const ex of spec.extras) {
            defs.push({
              key: `${keyPrefix}:${spec.id}:${ex.id}`,
              label: `${spec.id}·${ex.id}`,
              displayLabel: ex.label,
              object: U(ex.uniform),
              property: "value",
              lo: ex.lo,
              hi: ex.hi,
              step: ex.step,
            })
          }
        }
      }
      return defs
    },
    getCatalog() {
      return CURATED_POSTFX_SPECS.map(s => ({
        id: s.id,
        num: s.num,
        label: s.label,
        category: s.category,
        family: s.family,
      }))
    },
    attachGuiFolders(fFx, fxFoldersMap) {
      if (!fFx) return
      for (const { spec, material } of entries.values()) {
        const folder = fFx.addFolder(`${spec.num} · ${spec.label}`)
        const [pLo, pHi] = spec.paramRange || [0, 1]
        const pStep = (pHi - pLo) >= 20 ? 1 : (pHi - pLo) >= 2 ? 0.05 : 0.01
        folder.add(material.uniforms.uAmount, "value", 0, 2, 0.01).name("intensidade")
        folder.add(material.uniforms.uScale, "value", 0.35, 2.2, 0.02).name("escala / detalhe")
        folder.add(material.uniforms.uParam, "value", pLo, pHi, pStep).name((spec.paramLabel || "param").toLowerCase())
        folder.add(material.uniforms.uAccentAmt, "value", 0, 2, 0.01).name((spec.accentLabel || "feixe").toLowerCase())
        folder.add(material.uniforms.uAccentSize, "value", 0.1, 2.5, 0.02).name((spec.accentSizeLabel || "espessura").toLowerCase())
        folder.add(material.uniforms.uSpeed, "value", 0, 2.5, 0.05).name("velocidade pulso")
        folder.add(material.uniforms.uInvert, "value", 0, 1, 1).name("inverter polaridade")
        folder.add(material.uniforms.uMix, "value", 0, 1, 0.01).name("mix dry/wet")
        if (Array.isArray(spec.extras)) {
          for (const ex of spec.extras) {
            folder.add(material.uniforms[ex.uniform], "value", ex.lo, ex.hi, ex.step || 0.02).name(ex.label.toLowerCase())
          }
        }
        folder.close()
        if (fxFoldersMap) fxFoldersMap[spec.id] = folder
      }
    },
    getParamsSnapshot(id) {
      const entry = entries.get(id)
      if (!entry) return null
      const u = entry.material.uniforms
      const snap = {
        amount: u.uAmount.value,
        scale: u.uScale.value,
        param: u.uParam.value,
        accentAmt: u.uAccentAmt.value,
        accentSize: u.uAccentSize.value,
        speed: u.uSpeed.value,
        invert: u.uInvert.value,
        mix: u.uMix.value,
        colorBg: rgb01ToHex(u.uColorBg.value),
        colorFg: rgb01ToHex(u.uColorFg.value),
        colorAccent: rgb01ToHex(u.uColorAccent.value),
      }
      if (Array.isArray(entry.spec.extras)) {
        for (const ex of entry.spec.extras) {
          snap[ex.id] = u[ex.uniform].value
        }
      }
      return snap
    },
    applyParamsSnapshot(id, obj) {
      const entry = entries.get(id)
      if (!entry || !obj || typeof obj !== "object") return
      const u = entry.material.uniforms
      if (typeof obj.amount === "number") u.uAmount.value = obj.amount
      if (typeof obj.scale === "number") u.uScale.value = obj.scale
      if (typeof obj.param === "number") u.uParam.value = obj.param
      if (typeof obj.accentAmt === "number") u.uAccentAmt.value = obj.accentAmt
      if (typeof obj.accentSize === "number") u.uAccentSize.value = obj.accentSize
      if (typeof obj.speed === "number") u.uSpeed.value = obj.speed
      if (typeof obj.invert === "number") u.uInvert.value = obj.invert
      if (typeof obj.mix === "number") u.uMix.value = obj.mix
      if (Array.isArray(entry.spec.extras)) {
        for (const ex of entry.spec.extras) {
          if (typeof obj[ex.id] === "number") u[ex.uniform].value = obj[ex.id]
        }
      }
      if (typeof obj.colorBg === "string") setColor(id, "bg", obj.colorBg)
      if (typeof obj.colorFg === "string") setColor(id, "fg", obj.colorFg)
      if (typeof obj.colorAccent === "string") setColor(id, "accent", obj.colorAccent)
    },
  }
}
