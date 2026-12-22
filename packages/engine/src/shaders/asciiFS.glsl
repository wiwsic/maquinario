// Enriched ASCII post-process.
//
// Atlas layout: uDensityChars density glyphs (varies per charset) + 4
// directional line glyphs (-, |, /, \) always at indices [N..N+3].
//
// Per cell:
//   1. sample source color at cell center → intensity (Rec.709 luma)
//   2. Sobel-ish gradient from 4 cell-scale neighbors
//   3. if |grad| > uEdgeThreshold: pick directional glyph by gradient angle;
//      strength linearly scales fg brightness toward white
//   4. else: pick density glyph by intensity (uDensityChars-step ramp)
//   5. off-pixels get a subtle dot pattern (uBgPattern) using source color,
//      so the negative space isn't pure black

precision highp float;

uniform sampler2D uSrc;
uniform sampler2D uAtlas;
uniform vec2 uResolution;
uniform float uCellSize;
uniform float uDensityChars;
uniform float uTotalChars;
uniform float uColorMode;
uniform vec3 uMonoColor;
uniform vec3 uBgColor;
uniform vec3 uEdgeColor;
uniform float uEdgeThreshold;
uniform float uStratify;
uniform float uBgPattern;
uniform float uEdgeBoost; // 0..1, how much edge strength brightens the char
uniform float uContrast;  // glyph density contrast (neutral = 1.0)
uniform float uInvert;    // invert density polarity (neutral = 0.0)
uniform float uScanline;  // subtle CRT scanline modulation (neutral = 0.0)

varying vec2 vUv;

const float PI = 3.14159265358979;

float luma(vec3 c) {
  return dot(c, vec3(0.299, 0.587, 0.114));
}

vec3 sampleSrc(vec2 px) {
  return texture2D(uSrc, px / uResolution).rgb;
}

void main() {
  vec2 px = vUv * uResolution;
  vec2 cellOrigin = floor(px / uCellSize) * uCellSize;
  vec2 cellCenter = cellOrigin + uCellSize * 0.5;

  vec3 srcColor = sampleSrc(cellCenter);
  float intensity = luma(srcColor);
  if (abs(uContrast - 1.0) > 0.001) {
    intensity = clamp((intensity - 0.5) * uContrast + 0.5, 0.0, 1.0);
  }
  if (uInvert > 0.001) {
    intensity = mix(intensity, 1.0 - intensity, clamp(uInvert, 0.0, 1.0));
  }

  // Sobel on 4 cell-scale neighbors.
  float lL = luma(sampleSrc(cellCenter + vec2(-uCellSize, 0.0)));
  float lR = luma(sampleSrc(cellCenter + vec2( uCellSize, 0.0)));
  float lT = luma(sampleSrc(cellCenter + vec2(0.0, -uCellSize)));
  float lB = luma(sampleSrc(cellCenter + vec2(0.0,  uCellSize)));
  float gx = lR - lL;
  float gy = lB - lT;
  float edgeMag = length(vec2(gx, gy));

  // Charset is always laid out as: [0..uDensityChars-1] density, then 4 edges.
  // Edges live at uDensityChars, +1, +2, +3 for −, |, /, \ respectively.
  float charIdx;
  bool isEdge = edgeMag > uEdgeThreshold;
  float edgeStrength = 0.0;

  if (isEdge) {
    edgeStrength = clamp((edgeMag - uEdgeThreshold) * 4.0, 0.0, 1.0);
    float angle = atan(gy, gx);
    float a = mod(angle + PI, PI);
    float step = PI / 4.0;
    float edgeBase = uDensityChars;
    if      (a < step * 0.5)        charIdx = edgeBase + 1.0; // "|"
    else if (a < step * 1.5)        charIdx = edgeBase + 2.0; // "/"
    else if (a < step * 2.5)        charIdx = edgeBase + 0.0; // "-"
    else if (a < step * 3.5)        charIdx = edgeBase + 3.0; // "\"
    else                            charIdx = edgeBase + 1.0;
  } else {
    charIdx = clamp(floor(intensity * uDensityChars), 0.0, uDensityChars - 1.0);
  }

  // 7×7 subcell coords → atlas pixel.
  vec2 cellUv = (px - cellOrigin) / uCellSize;
  vec2 sub = floor(cellUv * 7.0);
  sub = clamp(sub, vec2(0.0), vec2(6.0));
  vec2 atlasPx = vec2(charIdx * 7.0 + sub.x, sub.y);
  vec2 atlasUv = (atlasPx + 0.5) / vec2(uTotalChars * 7.0, 7.0);
  float on = texture2D(uAtlas, atlasUv).r;

  // Stratification (subtle cool/warm tint by intensity).
  vec3 stratified = srcColor;
  if (uStratify > 0.5) {
    vec3 shadowTint = srcColor * vec3(0.55, 0.6, 0.85);
    vec3 highlightTint = srcColor * vec3(1.15, 1.05, 0.85);
    float mid = smoothstep(0.0, 1.0, intensity);
    stratified = mix(shadowTint, mix(srcColor, highlightTint, mid), mid);
  }

  vec3 fg = mix(uMonoColor, stratified, uColorMode);
  if (isEdge) fg = mix(fg, uEdgeColor, uEdgeBoost * edgeStrength);

  // Background pattern in off-pixels: a small dot every 4 px, tinted by
  // the source color. Subtle atmospheric depth instead of pure black.
  vec3 bgFill = uBgColor;
  if (uBgPattern > 0.001) {
    vec2 mp = mod(px, 4.0);
    float dotMask = (mp.x < 1.0 && mp.y < 1.0) ? 1.0 : 0.0;
    bgFill = mix(uBgColor, srcColor * uBgPattern, dotMask);
  }

  vec3 outColor = on > 0.5 ? fg : bgFill;
  if (uScanline > 0.001) {
    float sl = 0.5 + 0.5 * sin(px.y * 3.14159265);
    outColor *= mix(1.0, 0.45 + 0.55 * sl, clamp(uScanline, 0.0, 1.0));
  }
  gl_FragColor = vec4(outColor, 1.0);
}
