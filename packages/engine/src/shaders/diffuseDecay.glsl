// Fused diffuse + decay pass on the trail map.
//   diffuse: 3x3 box blur (cheap, looks fine for physarum)
//   decay:   multiply by uDecay (e.g. 0.97 per frame)

precision highp float;

uniform sampler2D uTrailTex;
uniform vec2 uTexelSize;   // (1.0 / W_trail, 1.0 / H_trail)
uniform float uDecay;

// Optional GPU touch pheromone brush / shockwave ring (zero cost when intensity == 0)
// uTouchBrush = vec4(uvX, uvY, radiusUv, intensity)
// uTouchBrushMode = vec4(ringWidthUv, eraseStrength, aspectRatio, 0.0)
uniform vec4 uTouchBrush;
uniform vec4 uTouchBrushMode;
uniform vec4 uTouchBrushMask;

varying vec2 vUv;

void main() {
  vec4 sum = vec4(0.0);
  for (int dy = -1; dy <= 1; dy++) {
    for (int dx = -1; dx <= 1; dx++) {
      vec2 offset = vec2(float(dx), float(dy)) * uTexelSize;
      sum += texture2D(uTrailTex, vUv + offset);
    }
  }
  vec4 outTrail = (sum / 9.0) * uDecay;

  if (uTouchBrush.w > 0.001 || uTouchBrushMode.y > 0.001) {
    vec2 diff = vUv - uTouchBrush.xy;
    diff.x *= max(uTouchBrushMode.z, 0.1);
    float d = length(diff);
    float r = max(uTouchBrush.z, 0.001);

    if (uTouchBrushMode.x > 0.0005) {
      // Shockwave ring injection
      float ring = exp(-pow((d - r) / uTouchBrushMode.x, 2.0));
      outTrail += uTouchBrushMask * (ring * uTouchBrush.w);
    } else if (d < r) {
      float falloff = 1.0 - d / r;
      float soft = falloff * falloff;
      if (uTouchBrushMode.y > 0.001) {
        outTrail *= max(0.0, 1.0 - soft * uTouchBrushMode.y);
      } else {
        outTrail += uTouchBrushMask * (soft * uTouchBrush.w);
      }
    }
  }

  gl_FragColor = clamp(outTrail, 0.0, 4.0);
}
