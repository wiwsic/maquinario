// Feedback / tunnel post-FX.
// Composites the fresh frame (uSrc) with a transformed copy of the PREVIOUS
// output (uFeedbackTex): zoom + rotate + pan + per-frame hue shift + decay.
// Zooming in each frame = infinite tunnel; amount<1 makes older echoes fade.
precision highp float;

uniform sampler2D uSrc;          // current display frame
uniform sampler2D uFeedbackTex;  // previous output frame
uniform float uZoom;             // >1 zooms IN (tunnel toward center)
uniform float uRotate;           // radians per frame
uniform vec2  uOffset;           // pan
uniform float uFeedbackAmount;   // 0..~0.99 how much of the past persists
uniform float uColorDecay;       // multiply feedback rgb (fade)
uniform float uHueShift;         // hue rotation per frame (turns)
uniform float uChromaSplit;      // radial RGB split on feedback echo (neutral = 0)
uniform float uWarp;             // spiral vortex twist proportional to radius (neutral = 0)
uniform float uMirror;           // kaleidoscopic mirror fold (neutral = 0)
uniform float uBlendMode;        // 0 = max (original), 1 = screen, 2 = diff (neutral = 0)

varying vec2 vUv;

// Hue rotation around the (1,1,1) axis (Rodrigues).
vec3 hueShift(vec3 c, float a) {
  vec3 k = vec3(0.57735026919);
  float ang = a * 6.28318530718;
  float ca = cos(ang), sa = sin(ang);
  return c * ca + cross(k, c) * sa + k * dot(k, c) * (1.0 - ca);
}

vec2 foldCoord(vec2 q, float m) {
  if (m <= 0.001) return q;
  vec2 mir = abs(fract(q * 0.5 + 0.5) * 2.0 - 1.0);
  return mix(q, mir, clamp(m, 0.0, 1.0));
}

void main() {
  vec2 p = vUv - 0.5;
  float r = length(p);
  float rotAng = uRotate + uWarp * r * 6.2831853;
  float s = sin(rotAng), co = cos(rotAng);
  p = mat2(co, -s, s, co) * p;
  p /= max(uZoom, 0.0001);
  p += 0.5 + uOffset;
  p = foldCoord(p, uMirror);

  vec3 fb = vec3(0.0);
  if (p.x >= 0.0 && p.x <= 1.0 && p.y >= 0.0 && p.y <= 1.0) {
    if (uChromaSplit > 0.0001) {
      vec2 dir = (p - 0.5) * uChromaSplit;
      float rC = texture2D(uFeedbackTex, clamp(p + dir, 0.0, 1.0)).r;
      float gC = texture2D(uFeedbackTex, p).g;
      float bC = texture2D(uFeedbackTex, clamp(p - dir, 0.0, 1.0)).b;
      fb = vec3(rC, gC, bC);
    } else {
      fb = texture2D(uFeedbackTex, p).rgb;
    }
    fb = hueShift(fb, uHueShift) * uColorDecay * uFeedbackAmount;
  }

  vec3 cur = texture2D(uSrc, vUv).rgb;
  vec3 outCol = max(cur, fb);
  if (uBlendMode > 1.5) {
    outCol = abs(cur - fb);
  } else if (uBlendMode > 0.5) {
    outCol = 1.0 - (1.0 - cur) * (1.0 - fb);
  }
  gl_FragColor = vec4(outCol, 1.0);
}
