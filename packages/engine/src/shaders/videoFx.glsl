// Video / media pre-processing pass. Takes the loaded media texture (1×1
// white when nothing is loaded) and applies a hydra-synth-inspired chain
// of geometry, color, and modulation operations. Output writes to videoFxRT
// which is then read by display / agentUpdate / depositFS instead of the
// raw media texture.
//
// Default uniform values produce an IDENTITY pass: white in → white out,
// so the sim is unchanged when no media is loaded and all knobs are at 0.
//
// Order of operations matters. Pipeline:
//   1. Scroll offset (animated)
//   2. Rotation around center
//   3. Scale around center
//   4. Repeat tiling
//   5. Kaleidoscope
//   6. UV modulation: simulation displaces video UVs (the hydra signature)
//   7. UV modulation: video displaces its own UVs (recursive feedback look)
//   8. Aspect handling (cover / contain / stretch)
//   9. Sample the media texture
//   10. Color: invert → contrast/brightness → posterize → threshold →
//       saturation → hue shift

precision highp float;

uniform sampler2D uMediaTex;
uniform sampler2D uSimTex;
uniform float uMediaAspect;
uniform int   uAspectMode;       // 0 cover, 1 contain, 2 stretch

// Geometry
uniform float uRotation;          // radians
uniform float uScale;             // 0.1 .. 5 (1 = identity)
uniform vec2  uRepeat;            // (1,1) = no repeat
uniform float uKaleidSegments;    // 0 = off, N >= 2 = N segments
uniform vec2  uScrollOffset;      // accumulated frame-by-frame in JS

// Color
uniform float uInvert;            // 0 / 1
uniform int   uPosterize;         // 0 = off, N > 1 = bins
uniform float uThreshold;         // 0 = off, 0.01..1 = bw threshold
uniform float uContrast;          // 0 .. 3 (1 = identity)
uniform float uBrightness;        // -1 .. 1 (0 = identity)
uniform float uSaturation;        // 0 .. 2 (1 = identity)
uniform float uHueShift;          // 0 .. 1 (1 = full cycle)

// Modulation (hydra-style)
uniform float uSelfMod;           // 0..1 — video distorts own UVs
uniform float uSimMod;            // 0..1 — sim distorts video UVs

varying vec2 vUv;

vec2 aspectUv(vec2 uv) {
  if (uAspectMode == 2) return uv;
  float ca = 1.0;
  float sa = uMediaAspect;
  vec2 scale = vec2(1.0);
  vec2 offset = vec2(0.0);
  if (uAspectMode == 0) {
    // cover: fill canvas, may crop
    if (sa > ca) { scale.x = ca / sa; offset.x = (1.0 - scale.x) * 0.5; }
    else         { scale.y = sa / ca; offset.y = (1.0 - scale.y) * 0.5; }
    return (uv - offset) / scale;
  }
  // contain: letterbox
  if (sa > ca) { scale.y = ca / sa; offset.y = (1.0 - scale.y) * 0.5; }
  else         { scale.x = sa / ca; offset.x = (1.0 - scale.x) * 0.5; }
  return (uv - offset) / scale;
}

vec2 rotate2D(vec2 uv, float a) {
  uv -= 0.5;
  float c = cos(a), s = sin(a);
  uv = mat2(c, -s, s, c) * uv;
  return uv + 0.5;
}

vec2 kaleidUv(vec2 uv, float segments) {
  uv -= 0.5;
  float r = length(uv);
  float a = atan(uv.y, uv.x);
  float seg = 6.28318530718 / segments;
  a = mod(a, seg);
  a = abs(a - seg * 0.5);
  return vec2(cos(a), sin(a)) * r + 0.5;
}

vec3 hueShiftRgb(vec3 c, float t) {
  // Hue rotation in RGB via the YIQ trick is heavier; we use the Rodrigues
  // rotation around (1,1,1)/sqrt(3) — cheap and visually correct.
  const vec3 k = vec3(0.57735, 0.57735, 0.57735);
  float ang = t * 6.28318530718;
  float ca = cos(ang);
  return c * ca + cross(k, c) * sin(ang) + k * dot(k, c) * (1.0 - ca);
}

void main() {
  vec2 uv = vUv;

  // ── Geometry ──
  uv += uScrollOffset;
  uv = rotate2D(uv, uRotation);
  uv = (uv - 0.5) / max(uScale, 0.0001) + 0.5;
  uv = fract(uv * uRepeat);
  if (uKaleidSegments > 1.5) uv = kaleidUv(uv, uKaleidSegments);

  // ── UV modulation: sim → video ──
  // Sample sim at current uv, use its RG (centered around 0.5) as a
  // displacement vector. This is the hydra .modulate(sim, amount) move.
  if (uSimMod > 0.0001) {
    vec3 simSample = texture2D(uSimTex, fract(uv)).rgb;
    uv += (simSample.rg - 0.5) * uSimMod;
  }

  // ── UV modulation: self (video displaces its own sample point) ──
  if (uSelfMod > 0.0001) {
    vec2 selfUv = aspectUv(fract(uv));
    vec3 selfSample = texture2D(uMediaTex, clamp(selfUv, 0.0, 1.0)).rgb;
    uv += (selfSample.rg - 0.5) * uSelfMod;
  }

  // ── Aspect-corrected sample ──
  vec2 aUv = aspectUv(fract(uv));
  bool inside = aUv.x >= 0.0 && aUv.x <= 1.0 && aUv.y >= 0.0 && aUv.y <= 1.0;
  vec3 col = inside ? texture2D(uMediaTex, clamp(aUv, 0.0, 1.0)).rgb : vec3(0.0);

  // ── Color ──
  col = mix(col, vec3(1.0) - col, uInvert);
  col = (col - 0.5) * uContrast + 0.5 + uBrightness;
  if (uPosterize > 1) {
    float bins = float(uPosterize);
    col = floor(col * bins) / max(bins - 1.0, 1.0);
  }
  if (uThreshold > 0.0001) {
    float l = dot(col, vec3(0.299, 0.587, 0.114));
    col = vec3(step(uThreshold, l));
  }
  if (abs(uSaturation - 1.0) > 0.0001) {
    float l = dot(col, vec3(0.299, 0.587, 0.114));
    col = mix(vec3(l), col, uSaturation);
  }
  if (abs(uHueShift) > 0.0001) {
    col = hueShiftRgb(col, uHueShift);
  }

  col = clamp(col, 0.0, 1.0);
  gl_FragColor = vec4(col, 1.0);
}
