// Each vertex represents one agent. We read the agent's position from the
// agent texture by mapping its `aIndex` attribute to a texel and place a
// small point at that position in trail-map NDC space.

precision highp float;

attribute float aIndex;

uniform sampler2D uAgentTex;
uniform vec2 uAgentTexSize;
uniform vec2 uTrailSize;

// Agent world position in canvas UV (0..1). Used by the fragment shader to
// sample the optional external media texture at the agent's footprint.
varying vec2 vWorldUv;

void main() {
  float idx = aIndex;
  float x = mod(idx, uAgentTexSize.x);
  float y = floor(idx / uAgentTexSize.x);
  vec2 texUv = (vec2(x, y) + 0.5) / uAgentTexSize;

  vec4 agentData = texture2D(uAgentTex, texUv);
  vec2 pos = agentData.xy;

  vWorldUv = pos / uTrailSize;

  vec2 ndc = vWorldUv * 2.0 - 1.0;
  gl_Position = vec4(ndc, 0.0, 1.0);
  gl_PointSize = 2.0;
}
