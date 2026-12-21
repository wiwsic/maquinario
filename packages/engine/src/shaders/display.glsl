// Compose up to 4 family trails (one per RGBA channel) onto the background.
// Each family contributes its color × trail intensity × per-family exposure.
//
// Tonemap: `1 - exp(-x)` maps any positive input smoothly to [0, 1).
// Compresses high values gracefully — without sqrt(count) damping in
// deposit, trails can grow huge; this absorbs the overshoot so the canvas
// never saturates to white regardless of exposure / deposit choice.
// Mild gamma `pow(t, 0.85)` lifts the midrange slightly so faint emerging
// trails are visible without amplifying everything.

precision highp float;

uniform sampler2D uTrailTex;
uniform vec3 uColorBg;
uniform vec3 uColorF0;
uniform vec3 uColorF1;
uniform vec3 uColorF2;
uniform vec3 uColorF3;
uniform vec4 uExposures;
uniform float uGamma;
// Inter-family composition. 0 = additive (sum all contributions — colors
// blend, overlaps blow out toward white). 1 = winner-takes-all (each pixel
// shows ONLY the strongest family's color — overlaps stay one identity).
uniform float uBlendMode;

// Optional external media (video file / webcam / image). The texture bound
// here is the PROCESSED output of videoFx.glsl, not the raw media — all
// geometry / color ops happened upstream. Default is a 1×1 white texture
// + blend mode 0 + colorMix 0, so the sim looks identical to the pre-media
// version when nothing is loaded. Blend modes:
//   0 off, 1 background, 2 mix, 3 multiply, 4 screen, 5 add,
//   6 difference, 7 layer (alpha-weighted overlay).
// uVideoColorMix > 0 makes trails take their color from the video sample
// under them. uVideoModSim > 0 lets the video texture DISPLACE the UVs at
// which we sample the trail map — the hydra .modulate move applied in the
// other direction (video distorts the simulation).
uniform sampler2D uVideoTex;
uniform float uVideoOpacity;
uniform int uVideoBlendMode;
uniform float uVideoColorMix;
uniform float uVideoModSim;

varying vec2 vUv;

void main() {
  vec3 vid = texture2D(uVideoTex, vUv).rgb;

  // Hydra-style video-modulates-sim: shift the UV we use to sample the
  // trail map by the video's RG offset. Strong values bend trails into
  // shapes that follow the loaded media.
  vec2 trailUv = vUv;
  if (uVideoModSim > 0.0001) {
    trailUv += (vid.rg - 0.5) * uVideoModSim;
  }

  vec4 raw = max(texture2D(uTrailTex, fract(trailUv)), vec4(0.0)) * uExposures;
  vec4 t = vec4(1.0) - exp(-raw);
  t = pow(t, vec4(uGamma));

  vec3 col0 = mix(uColorF0, vid, uVideoColorMix);
  vec3 col1 = mix(uColorF1, vid, uVideoColorMix);
  vec3 col2 = mix(uColorF2, vid, uVideoColorMix);
  vec3 col3 = mix(uColorF3, vid, uVideoColorMix);

  vec3 ca = t.r * col0;
  vec3 cb = t.g * col1;
  vec3 cc = t.b * col2;
  vec3 cd = t.a * col3;

  vec3 bg = uColorBg;
  if (uVideoBlendMode == 1) {
    bg = mix(uColorBg, vid, uVideoOpacity);
  }

  vec3 c;
  if (uBlendMode > 0.5) {
    float maxI = max(max(t.r, t.g), max(t.b, t.a));
    vec3 winner = ca;
    if (t.g >= maxI - 1e-5) winner = cb;
    if (t.b >= maxI - 1e-5) winner = cc;
    if (t.a >= maxI - 1e-5) winner = cd;
    if (t.r >= maxI - 1e-5) winner = ca;
    c = bg + winner;
  } else {
    c = bg + ca + cb + cc + cd;
  }

  c = c / (1.0 + max(c - 1.0, 0.0));

  if (uVideoBlendMode == 2) {
    c = mix(c, vid, uVideoOpacity);
  } else if (uVideoBlendMode == 3) {
    c = mix(c, c * vid, uVideoOpacity);
  } else if (uVideoBlendMode == 4) {
    c = mix(c, vec3(1.0) - (vec3(1.0) - c) * (vec3(1.0) - vid), uVideoOpacity);
  } else if (uVideoBlendMode == 5) {
    c = c + vid * uVideoOpacity;
    c = c / (1.0 + max(c - 1.0, 0.0));
  } else if (uVideoBlendMode == 6) {
    c = mix(c, abs(c - vid), uVideoOpacity);
  } else if (uVideoBlendMode == 7) {
    // Layer: alpha-weighted overlay using video luma as alpha
    float a = dot(vid, vec3(0.299, 0.587, 0.114)) * uVideoOpacity;
    c = mix(c, vid, a);
  }

  gl_FragColor = vec4(c, 1.0);
}
