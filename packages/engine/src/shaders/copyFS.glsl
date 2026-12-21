// Sample input texture and pass through. Used once at boot to copy the
// initial agent DataTexture into the ping-pong render target.

precision highp float;

uniform sampler2D uSrc;
varying vec2 vUv;

void main() {
  gl_FragColor = texture2D(uSrc, vUv);
}
