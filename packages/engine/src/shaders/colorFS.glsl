// Color filter layer — runs AFTER the post-FX stage.
// Monochrome tint: collapse the frame to luminance, multiply by uTint.
// "p&b" = white tint (pure grayscale); colored tints give duotone-on-black.
// "off" is handled in JS by skipping this pass entirely.
precision highp float;

uniform sampler2D uSrc;
uniform vec3 uTint;

varying vec2 vUv;

void main() {
  vec3 c = texture2D(uSrc, vUv).rgb;
  float l = dot(c, vec3(0.299, 0.587, 0.114));
  gl_FragColor = vec4(l * uTint, 1.0);
}
