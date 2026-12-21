// Height-map relief post-process — fakes 3D from a 2D image.
//
// The source intensity becomes elevation. A surface normal is reconstructed
// per pixel by sampling 4 neighbors and computing the gradient. Lambertian
// shading + ambient + optional rim light makes the resulting normal-field
// look like a lit sculpture.
//
// The same physarum network you've been growing now reads as a 3D relief —
// the same data, rendered through a different metaphor.

precision highp float;

uniform sampler2D uSrc;
uniform vec2 uResolution;
uniform float uHeightScale;     // bigger → steeper sculpting
uniform float uSampleStride;    // pixels between neighbor samples (1..6)
uniform vec3 uLightDir;         // pre-normalized in JS
uniform float uAmbient;         // base lighting (0..1)
uniform float uRimStrength;     // (0..1) backlight halo around peaks
uniform float uRimPower;        // (1..8) sharpness of the rim
uniform float uSpecStrength;    // (0..1) Phong-style highlight
uniform float uSpecPower;       // (4..256) highlight tightness
uniform float uColorMode;       // 0 = source, 1 = mono material, 2 = gradient low→high by elevation
uniform vec3 uMatColor;
uniform vec3 uLowColor;
uniform vec3 uHighColor;
uniform vec3 uBgColor;          // shown where elevation ≈ 0
uniform float uBgFade;          // 0 = no fade, 1 = fade unlit areas to bg

varying vec2 vUv;

float luma(vec3 c) {
  return dot(c, vec3(0.299, 0.587, 0.114));
}

float sampleHeight(vec2 px) {
  return luma(texture2D(uSrc, px / uResolution).rgb);
}

void main() {
  vec2 px = vUv * uResolution;
  float s = uSampleStride;

  // Centered gradient for the surface normal.
  float hL = sampleHeight(px + vec2(-s,  0.0));
  float hR = sampleHeight(px + vec2( s,  0.0));
  float hT = sampleHeight(px + vec2( 0.0, -s));
  float hB = sampleHeight(px + vec2( 0.0,  s));
  float hC = sampleHeight(px);

  float dx = (hR - hL) * 0.5 * uHeightScale;
  float dy = (hB - hT) * 0.5 * uHeightScale;
  vec3 N = normalize(vec3(-dx, -dy, 1.0));

  vec3 L = normalize(uLightDir);
  vec3 V = vec3(0.0, 0.0, 1.0); // viewing straight on (orthographic)

  float diffuse = max(dot(N, L), 0.0);

  // Phong specular: reflect light around normal, dot with view.
  vec3 R = reflect(-L, N);
  float spec = pow(max(dot(R, V), 0.0), uSpecPower) * uSpecStrength;

  // Rim: brighter where the surface faces sideways (normal away from view).
  float rim = pow(1.0 - max(dot(N, V), 0.0), uRimPower) * uRimStrength;

  float lighting = uAmbient + diffuse + spec + rim;

  // Material color choice.
  vec3 srcColor = texture2D(uSrc, vUv).rgb;
  vec3 material;
  if (uColorMode < 0.5) {
    material = srcColor;
  } else if (uColorMode < 1.5) {
    material = uMatColor;
  } else {
    material = mix(uLowColor, uHighColor, clamp(hC, 0.0, 1.0));
  }

  vec3 lit = material * lighting;

  // Fade flat regions (no elevation) toward bg color so the relief reads
  // against an unlit backdrop instead of just a darker version of itself.
  float elevation = clamp(hC, 0.0, 1.0);
  lit = mix(uBgColor, lit, mix(1.0, elevation, uBgFade));

  gl_FragColor = vec4(lit, 1.0);
}
