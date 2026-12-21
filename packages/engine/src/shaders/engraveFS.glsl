// Line Engraving (cross-hatch / burin) post-process.
// Re-renders the physarum density field as layered sets of ruled hatch lines at
// fixed angles. Each layer has its own brightness threshold: faint filaments get
// one direction of hatching, denser ones accumulate more directions and grow
// darker, like banknote / pen-and-ink engraving. Output is ink-on-paper.
//
// Anti-aliasing uses fwidth() on the line phase so strokes stay a constant
// screen width regardless of zoom. Requires OES_standard_derivatives (the
// material sets extensions:{derivatives:true}).

#ifdef GL_OES_standard_derivatives
#extension GL_OES_standard_derivatives : enable
#endif

precision highp float;

uniform sampler2D uSrc;        // physarum frame (bright net on black)
uniform vec2  uResolution;     // pixels (square)

uniform float uLineFreq;       // hatch lines across the frame (density of ruling)
uniform float uLayers;         // how many hatch directions stack (1..5)
uniform float uAngleStep;      // radians between successive hatch layers
uniform float uBaseAngle;      // rotation of the whole hatch set
uniform float uContrast;       // tone-curve steepness on density
uniform float uGamma;          // tone-curve gamma (shapes where layers fire)
uniform float uWeight;         // max stroke thickness (duty cycle 0..1)
uniform float uWobble;         // hand/burin tremble on the line phase
uniform float uInkBleed;       // softens stroke edges (ink soak)
uniform vec3  uInkColor;       // stroke color
uniform vec3  uPaperColor;     // background / paper color
uniform float uContourMix;     // 0 straight ruling .. 1 lines bend along the field
uniform float uInvert;         // 0 normal .. 1 invert input polarity (neutral = 0)
uniform float uEdgeBoost;      // 0..2 edge contour ink accent (neutral = 0.25)

varying vec2 vUv;

float luma(vec3 c) {
  return dot(c, vec3(0.299, 0.587, 0.114));
}

// cheap 2D value-noise hash for the burin tremble
float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 34.345);
  return fract(p.x * p.y);
}
float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = hash(i);
  float b = hash(i + vec2(1.0, 0.0));
  float c = hash(i + vec2(0.0, 1.0));
  float d = hash(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}

float sampleDensity(vec2 uv) {
  float l = luma(texture2D(uSrc, clamp(uv, vec2(0.0), vec2(1.0))).rgb);
  return mix(l, 1.0 - l, clamp(uInvert, 0.0, 1.0));
}

// One ruled hatch layer. Returns ink coverage 0..1 for this layer's stroke.
float hatchLayer(vec2 coord, float angle, float freq, float weight, float bend, float wob) {
  float ca = cos(angle), sa = sin(angle);
  float u = (coord.x * ca + coord.y * sa);
  float maxDim = max(uResolution.x, uResolution.y);
  float phase = u / maxDim * freq;
  phase += bend;
  phase += wob;

  float tri = abs(fract(phase) - 0.5) * 2.0;   // 0 at center .. 1 at midpoint
  float hw = clamp(weight, 0.0, 0.95) * 0.5;

  float aa = max(fwidth(phase), 1e-4);
  aa = clamp(aa, 1e-4, 0.5);
  aa += uInkBleed * 0.5;

  float ink = 1.0 - smoothstep(hw, hw + aa, tri);
  return clamp(ink, 0.0, 1.0);
}

void main() {
  vec2 px = vUv * uResolution;

  // tone curve on density
  float d0 = sampleDensity(vUv);
  float dens = clamp((d0 - 0.0) * uContrast, 0.0, 1.0);
  dens = pow(dens, max(uGamma, 0.01));

  // field gradient for contour-following hatching
  float e = 1.5;
  float gL = sampleDensity(vUv + vec2(-e, 0.0) / uResolution);
  float gR = sampleDensity(vUv + vec2( e, 0.0) / uResolution);
  float gT = sampleDensity(vUv + vec2(0.0, -e) / uResolution);
  float gB = sampleDensity(vUv + vec2(0.0,  e) / uResolution);
  vec2 grad = vec2(gR - gL, gB - gT);
  float gmag = length(grad);

  float wob = (vnoise(px * 0.012) - 0.5) * uWobble;

  float freq = max(uLineFreq, 8.0);
  int nLayers = int(clamp(floor(uLayers + 0.5), 1.0, 5.0));

  float ink = 0.0;

  for (int i = 0; i < 5; i++) {
    if (i >= nLayers) break;
    float fi = float(i);
    float fN = float(nLayers);

    float thr = (fi) / fN * 0.85 + 0.04;
    float over = clamp((dens - thr) / max(1.0 - thr, 1e-3), 0.0, 1.0);
    if (over <= 0.0) continue;

    float weight = uWeight * over;
    float angle = uBaseAngle + fi * uAngleStep;

    float ca = cos(angle), sa = sin(angle);
    float along = (grad.x * (-sa) + grad.y * (ca));
    float bend = uContourMix * along * 6.0;

    float layerInk = hatchLayer(px, angle, freq, weight, bend, wob);
    ink = ink + layerInk - ink * layerInk;
  }

  float edgeAccent = clamp(gmag * 6.0, 0.0, 1.0) * uEdgeBoost;
  ink = clamp(ink + edgeAccent * step(0.02, dens), 0.0, 1.0);

  vec3 outColor = mix(uPaperColor, uInkColor, ink);
  gl_FragColor = vec4(outColor, 1.0);
}
