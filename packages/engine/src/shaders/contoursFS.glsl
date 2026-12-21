// Topographic contour lines post-process.
//
// Treats source intensity as elevation. Draws anti-aliased iso-contour
// lines at uContours equal intervals. The bands between contours can be
// filled three ways:
//   uFillMode = 0  source     — show the original color (no banding)
//   uFillMode = 1  gradient   — interpolate uLowColor → uHighColor per band
//   uFillMode = 2  alternating — flip between uLowColor and uAltColor
//
// Anti-aliasing via fwidth() — the contour stays exactly one screen pixel
// wide regardless of how steep the intensity gradient is. Requires the
// OES_standard_derivatives extension (set on the material in JS).

#ifdef GL_OES_standard_derivatives
#extension GL_OES_standard_derivatives : enable
#endif

precision highp float;

uniform sampler2D uSrc;
uniform vec2 uResolution;
uniform float uContours;
uniform float uLineWidth;       // fraction of band (0..0.4 sensible)
uniform vec3 uLineColor;
uniform float uFillMode;        // 0 source, 1 gradient, 2 alternating
uniform vec3 uLowColor;
uniform vec3 uHighColor;
uniform vec3 uAltColor;
uniform vec3 uBgColor;
uniform float uIntensityScale;
uniform float uBgMix;           // 0 = full fill, 1 = bg only
uniform float uPhase;           // contour elevation phase shift (neutral = 0.0)
uniform float uGamma;           // terrain curve exponent (neutral = 1.0)
uniform float uSmooth;          // pre-blur radius in px (neutral = 0.0)
uniform float uMajorBoost;      // thicker index contour every 4th band (neutral = 0.0)

varying vec2 vUv;

float luma(vec3 c) {
  return dot(c, vec3(0.299, 0.587, 0.114));
}

void main() {
  vec3 srcColor = texture2D(uSrc, vUv).rgb;
  float rawLuma = luma(srcColor);
  if (uSmooth > 0.01) {
    vec2 spx = (uSmooth * 2.0) / max(uResolution, vec2(1.0));
    rawLuma = (
      rawLuma * 2.0 +
      luma(texture2D(uSrc, clamp(vUv + vec2(spx.x, 0.0), 0.0, 1.0)).rgb) +
      luma(texture2D(uSrc, clamp(vUv - vec2(spx.x, 0.0), 0.0, 1.0)).rgb) +
      luma(texture2D(uSrc, clamp(vUv + vec2(0.0, spx.y), 0.0, 1.0)).rgb) +
      luma(texture2D(uSrc, clamp(vUv - vec2(0.0, spx.y), 0.0, 1.0)).rgb)
    ) / 6.0;
  }
  float intensity = clamp(rawLuma * uIntensityScale, 0.0, 1.0);
  if (abs(uGamma - 1.0) > 0.001) {
    intensity = pow(intensity, max(0.1, uGamma));
  }

  float scaled = intensity * uContours + uPhase;
  float band = floor(scaled);
  float distToContour = min(fract(scaled), 1.0 - fract(scaled));

  // fwidth gives ~ per-pixel rate of change of 'scaled', which is what we
  // need to make the line a constant screen width irrespective of slope.
  float aa = max(fwidth(scaled) * 0.5, 0.0005);
  float effWidth = uLineWidth;
  if (uMajorBoost > 0.001 && mod(abs(band), 4.0) < 0.5) {
    effWidth = uLineWidth + uMajorBoost * 0.14;
  }
  float lineMask = 1.0 - smoothstep(effWidth, effWidth + aa, distToContour);

  vec3 fillColor;
  if (uFillMode < 0.5) {
    fillColor = srcColor;
  } else if (uFillMode < 1.5) {
    float t = (band + 0.5) / max(uContours, 1.0);
    fillColor = mix(uLowColor, uHighColor, t);
  } else {
    fillColor = (mod(band, 2.0) < 0.5) ? uLowColor : uAltColor;
  }

  fillColor = mix(fillColor, uBgColor, uBgMix);
  vec3 outColor = mix(fillColor, uLineColor, lineMask);

  gl_FragColor = vec4(outColor, 1.0);
}
