// ═══════════════════════════════════════════════════════════════════════════
// packages/engine/src/core/layer-blend-shader.js
//
// Shader GLSL Unificado de Composição & Modulação (Maquinário v1.0):
//   - 10 Blend Modes: Normal, Screen, Add, Lighten, Multiply, Overlay,
//     Difference, Exclusion, Hard Light, Darken.
//   - 8 Modulates estilo Hydra (atuam da camada superior sobre a inferior):
//       1: Warp XY (Displace)    5: Modulate Scale    6: Modulate Rotate
//       7: Modulate Pixelate     8: Modulate Kaleid   9: Modulate Hue / RGB
//      10: Modulate Scroll XY   11: Modulate Repeat
//   - `uModOnly`: modo "Só Modular" (oculta a camada moduladora e aplica
//     100% da distorção/modulação na base abaixo, igual `a.modulate(b)`!)
//   - 3 Chaves/Máscaras Luma: 2 = Máscara Luma, 3 = Recorte Escuro, 4 = Claro
//   - Transform 2D opcional via UV (`x, y, scale, rotation, flipX, flipY`)
// ═══════════════════════════════════════════════════════════════════════════

export const LAYER_COMP_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`

export const LAYER_COMP_FRAG = /* glsl */ `
precision highp float;
uniform sampler2D uBase;
uniform sampler2D uLayer;
uniform vec2 uTexel;
uniform float uOpacity;
uniform int uBlendMode;
uniform int uModMode;
uniform float uModAmt;
uniform float uModOnly;
uniform float uKeyThresh;
// Optional 2D layer transform: uOffsetScale = (tx, ty, scale, rotRad), uFlip = (flipX, flipY)
uniform vec4 uOffsetScale;
uniform vec2 uFlip;
varying vec2 vUv;

const float PI = 3.14159265359;
const float TAU = 6.28318530718;

float luma(vec3 c) {
  return dot(c, vec3(0.299, 0.587, 0.114));
}

vec2 transformLayerUv(vec2 uv) {
  vec2 p = uv - 0.5 - uOffsetScale.xy;
  float sc = max(0.05, uOffsetScale.z);
  p /= sc;
  float a = -uOffsetScale.w;
  if (abs(a) > 0.0001) {
    float c = cos(a), s = sin(a);
    p = mat2(c, -s, s, c) * p;
  }
  if (uFlip.x > 0.5) p.x = -p.x;
  if (uFlip.y > 0.5) p.y = -p.y;
  return p + 0.5;
}

vec4 sampleLayerSafe(vec2 uv) {
  vec2 tuv = transformLayerUv(uv);
  if (tuv.x < 0.0 || tuv.x > 1.0 || tuv.y < 0.0 || tuv.y > 1.0) {
    return vec4(0.0);
  }
  return texture2D(uLayer, tuv);
}

vec3 hueShift(vec3 col, float angle) {
  const vec3 k = vec3(0.57735, 0.57735, 0.57735);
  float c = cos(angle);
  return col * c + cross(k, col) * sin(angle) + k * dot(k, col) * (1.0 - c);
}

vec3 blendColor(vec3 b, vec3 f, int mode) {
  if (mode == 1) return 1.0 - (1.0 - b) * (1.0 - f);                                // screen
  if (mode == 2) return min(vec3(1.0), b + f);                                      // add
  if (mode == 3) return max(b, f);                                                  // lighten
  if (mode == 4) return b * f;                                                      // multiply
  if (mode == 5) {                                                                  // overlay
    return mix(2.0 * b * f, 1.0 - 2.0 * (1.0 - b) * (1.0 - f), step(0.5, b));
  }
  if (mode == 6) return abs(b - f);                                                 // difference
  if (mode == 7) return b + f - 2.0 * b * f;                                        // exclusion
  if (mode == 8) {                                                                  // hard-light
    return mix(2.0 * b * f, 1.0 - 2.0 * (1.0 - b) * (1.0 - f), step(0.5, f));
  }
  if (mode == 9) return min(b, f);                                                  // darken
  return f;                                                                         // normal
}

void main() {
  vec4 lyr = sampleLayerSafe(vUv);
  float lyrLum = luma(lyr.rgb);
  float amt = uModAmt * lyr.a;
  vec2 baseUv = vUv;
  bool isHydraMod = false;

  // ── 8 Hydra-Style Modulate Modes ─────────────────────────────────────────
  if (uModMode == 1 && amt > 0.001) {
    // 1: Modulate Warp XY (gradient + RG flow)
    isHydraMod = true;
    vec2 stepUv = uTexel * 3.0;
    vec4 sL = sampleLayerSafe(vUv - vec2(stepUv.x, 0.0));
    vec4 sR = sampleLayerSafe(vUv + vec2(stepUv.x, 0.0));
    vec4 sD = sampleLayerSafe(vUv - vec2(0.0, stepUv.y));
    vec4 sU = sampleLayerSafe(vUv + vec2(0.0, stepUv.y));
    float dx = luma(sR.rgb) * sR.a - luma(sL.rgb) * sL.a;
    float dy = luma(sU.rgb) * sU.a - luma(sD.rgb) * sD.a;
    vec2 flow = vec2(dx, dy) * 0.65 + (lyr.rg - 0.5) * 0.45 * lyr.a;
    baseUv = clamp(vUv + flow * amt * 0.22, 0.001, 0.999);
  } else if (uModMode == 5 && amt > 0.001) {
    // 5: Modulate Scale (spatial zoom breathing)
    isHydraMod = true;
    float sc = max(0.2, 1.0 + (lyrLum - 0.5) * amt * 1.45);
    baseUv = fract((vUv - 0.5) / sc + 0.5);
  } else if (uModMode == 6 && amt > 0.001) {
    // 6: Modulate Rotate (vortex twist by modulator luma)
    isHydraMod = true;
    float ang = (lyrLum - 0.5) * amt * PI * 1.35;
    float c = cos(ang), s = sin(ang);
    vec2 p = vUv - 0.5;
    baseUv = clamp(mat2(c, -s, s, c) * p + 0.5, 0.001, 0.999);
  } else if (uModMode == 7 && amt > 0.001) {
    // 7: Modulate Pixelate (selective mosaic controlled by modulator brightness)
    isHydraMod = true;
    float strength = clamp(lyrLum * amt, 0.0, 1.0);
    float cells = mix(240.0, 8.0, strength);
    baseUv = (floor(vUv * cells) + 0.5) / cells;
  } else if (uModMode == 8 && amt > 0.001) {
    // 8: Modulate Kaleid (radial mirror symmetry modulated by texture)
    isHydraMod = true;
    vec2 p = vUv - 0.5;
    float r = length(p);
    float a = atan(p.y, p.x);
    float sides = max(2.0, 2.0 + floor(lyrLum * amt * 8.0));
    float seg = TAU / sides;
    a = abs(mod(a + lyr.r * amt * 1.2, seg) - seg * 0.5);
    baseUv = clamp(vec2(cos(a), sin(a)) * r + 0.5, 0.001, 0.999);
  } else if (uModMode == 10 && amt > 0.001) {
    // 10: Modulate Scroll XY (slit-scan / horizontal-vertical shear)
    isHydraMod = true;
    vec2 shift = vec2(lyr.r - 0.5, lyr.g - 0.5) * amt * 0.85;
    baseUv = fract(vUv + shift);
  } else if (uModMode == 11 && amt > 0.001) {
    // 11: Modulate Repeat (local tiling driven by modulator luma)
    isHydraMod = true;
    float rep = 1.0 + lyrLum * amt * 3.0;
    baseUv = fract(vUv * rep);
  }

  vec4 origBase = texture2D(uBase, vUv);
  vec4 base = texture2D(uBase, baseUv);

  // 9: Modulate Hue / RGB Split (operates on base colors!)
  if (uModMode == 9 && amt > 0.001) {
    isHydraMod = true;
    float split = (lyrLum - 0.5) * amt * 0.025;
    vec3 rgbSplit = vec3(
      texture2D(uBase, clamp(baseUv + vec2(split, 0.0), 0.001, 0.999)).r,
      base.g,
      texture2D(uBase, clamp(baseUv - vec2(split, 0.0), 0.001, 0.999)).b
    );
    base.rgb = clamp(hueShift(rgbSplit, lyrLum * amt * TAU * 0.65), 0.0, 1.0);
  }

  // "Só Modular" mode: output the modulated base WITHOUT compositing the modulating layer visually!
  if (isHydraMod && uModOnly > 0.5) {
    gl_FragColor = vec4(mix(origBase.rgb, base.rgb, clamp(uOpacity, 0.0, 1.0)), 1.0);
    return;
  }

  // ── 3 Luma Mask & Key Modes ──────────────────────────────────────────────
  if (uModMode == 2) {
    float soft = max(0.02, uModAmt * 0.45);
    float m = smoothstep(uKeyThresh - soft, uKeyThresh + soft, lyrLum) * lyr.a;
    vec3 masked = base.rgb * mix(1.0, m, clamp(uOpacity, 0.0, 1.0));
    gl_FragColor = vec4(masked, 1.0);
    return;
  }

  float effAlpha = lyr.a;
  if (uModMode == 3) {
    float soft = max(0.02, uModAmt * 0.4);
    effAlpha *= smoothstep(uKeyThresh - soft, uKeyThresh + soft, lyrLum);
  } else if (uModMode == 4) {
    float soft = max(0.02, uModAmt * 0.4);
    effAlpha *= (1.0 - smoothstep(uKeyThresh - soft, uKeyThresh + soft, lyrLum));
  }

  float a = clamp(effAlpha * uOpacity, 0.0, 1.0);
  if (a <= 0.0005) {
    gl_FragColor = base;
    return;
  }

  vec3 blended = blendColor(base.rgb, lyr.rgb, uBlendMode);
  gl_FragColor = vec4(mix(base.rgb, blended, a), 1.0);
}
`
