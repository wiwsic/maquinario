// Halftone post-process.
//
// Classic print/newspaper effect: quantize the screen into a rotated grid of
// cells, each cell renders a single shape (circle / square / diamond) whose
// size is proportional to the local source intensity.
//
// The grid can be rotated (uAngle) so dots don't align with image features —
// this is what newspapers do to keep CMYK channels from moiré-ing.
//
// uShape: 0 = circle (L2), 1 = square (L∞), 2 = diamond (L1).
// uInvert: 0 = bright → big dot, 1 = bright → empty (negative space).

precision highp float;

uniform sampler2D uSrc;
uniform vec2 uResolution;
uniform float uCellSize;
uniform float uAngle;
uniform float uDotScale;
uniform float uShape;
uniform float uColorMode;
uniform vec3 uDotColor;
uniform vec3 uBgColor;
uniform float uInvert;
uniform float uContrast;
uniform float uCmykShift; // RGB/CMYK misregistration offset (neutral = 0.0)
uniform float uSoftness;  // edge anti-alias feathering (neutral = 0.0)
uniform float uRingHole;  // hollow ring center cutout (neutral = 0.0)

varying vec2 vUv;

float luma(vec3 c) {
  return dot(c, vec3(0.299, 0.587, 0.114));
}

mat2 rot(float a) {
  float c = cos(a);
  float s = sin(a);
  return mat2(c, -s, s, c);
}

void main() {
  vec2 px = vUv * uResolution;
  vec2 center = uResolution * 0.5;

  // Rotate into the dot-grid frame so cell math is axis-aligned there.
  vec2 rp = rot(uAngle) * (px - center) + center;
  vec2 cellOrigin = floor(rp / uCellSize) * uCellSize;
  vec2 cellCenter = cellOrigin + uCellSize * 0.5;

  // Sample the source at the cell center, but un-rotated (so the image
  // itself isn't tilted, only the dot pattern is).
  vec2 sampleCenter = rot(-uAngle) * (cellCenter - center) + center;
  vec2 baseUv = sampleCenter / uResolution;
  vec3 srcColor;
  if (uCmykShift > 0.0001) {
    vec2 sR = rot(0.26) * vec2(uCmykShift, 0.0);
    vec2 sB = rot(-0.52) * vec2(uCmykShift, 0.0);
    srcColor = vec3(
      texture2D(uSrc, clamp(baseUv + sR, 0.0, 1.0)).r,
      texture2D(uSrc, clamp(baseUv, 0.0, 1.0)).g,
      texture2D(uSrc, clamp(baseUv + sB, 0.0, 1.0)).b
    );
  } else {
    srcColor = texture2D(uSrc, baseUv).rgb;
  }

  float intensity = clamp(luma(srcColor) * uContrast, 0.0, 1.0);
  if (uInvert > 0.5) intensity = 1.0 - intensity;

  float maxR = uCellSize * 0.5 * uDotScale;
  float r = intensity * maxR;

  vec2 delta = rp - cellCenter;
  float d;
  if (uShape > 1.5) {
    d = abs(delta.x) + abs(delta.y);              // diamond (L1)
  } else if (uShape > 0.5) {
    d = max(abs(delta.x), abs(delta.y));          // square (L∞)
  } else {
    d = length(delta);                            // circle (L2)
  }

  // 1.0 inside dot, 0.0 outside, with ~1.4px anti-aliased fall-off (+ optional softness & ring cutout)
  float feather = 0.7 + clamp(uSoftness, 0.0, 1.0) * uCellSize * 0.35;
  float onDot = 1.0 - smoothstep(r - feather, r + feather, d);
  if (uRingHole > 0.001) {
    float innerR = r * clamp(uRingHole, 0.0, 0.9);
    float hole = 1.0 - smoothstep(innerR - feather, innerR + feather, d);
    onDot = max(0.0, onDot - hole);
  }

  vec3 fg = mix(uDotColor, srcColor, uColorMode);
  vec3 outColor = mix(uBgColor, fg, onDot);

  gl_FragColor = vec4(outColor, 1.0);
}
