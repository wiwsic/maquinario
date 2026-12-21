// Pass-through vertex shader for any full-screen quad pass.
// PlaneGeometry(2, 2) gives position in NDC already (XY in [-1, 1]).

varying vec2 vUv;

void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
