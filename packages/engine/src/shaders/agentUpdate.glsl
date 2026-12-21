// 36p-style agent update.
// Adapted from Bleuje/physarum-36p (compute shader) to a WebGL2 fragment
// shader. One fragment = one agent. Reads previous (pos, heading, progress)
// from uAgentTex, writes new state.
//
// Sage Jenson modulation: classic physarum params (SD/SA/RA/MD) are not
// constant — they are computed each frame from the value sensed at the
// agent's own position, via `base + amp * pow(sensed, exp)`. That's what
// makes the 24 named "points" produce wildly different patterns even though
// the underlying movement rule is identical.
//
// Respawn: agent has a w-channel "progress" that ticks each frame. When it
// wraps, the agent teleports to a pseudo-random position derived from its
// current location. Keeps the system from collapsing into dead zones.

precision highp float;

uniform sampler2D uAgentTex;
uniform sampler2D uTrailTex;
uniform vec2 uTrailSize;
// Per-channel sensing weights. Default is the family's own channel = 1,
// others = 0 (identical to the old single-channel mask). Setting other
// channels to non-zero values is how families "see" each other: positive
// weights attract, negative weights repel. Magnitude scales the response.
uniform vec4 uSenseWeights;
// Optional external media (video / webcam / image). Adds an extra term to
// every sense sample: positive uVideoSenseStrength attracts agents toward
// bright video regions, negative repels. Channel = 0 luma, 1 R, 2 G, 3 B.
// Default 1×1 white texture + strength 0 → no effect when not loaded.
uniform sampler2D uVideoTex;
uniform float uVideoSenseStrength;
uniform int uVideoSenseChannel;
uniform float uFrame;

// 36p parameters (15 numbers — see shared/points.js for the modulation formula)
uniform float uSD0; uniform float uSDE; uniform float uSDA;
uniform float uSA0; uniform float uSAE; uniform float uSAA;
uniform float uRA0; uniform float uRAE; uniform float uRAA;
uniform float uMD0; uniform float uMDE; uniform float uMDA;
uniform float uSB1; uniform float uSB2;
uniform float uSF;

uniform float uReinitSegment; // 1/lifetime in frames — agent respawns when progress wraps

// Steering field forces — additive on top of the physarum heading rule.
// All zero by default → pure physarum behavior preserved.
uniform float uWindAngle;       // radians: direction the wind pushes toward
uniform float uWindStrength;    // weight vs the physarum heading vector
uniform float uCenterPull;      // + = attract to canvas center, − = repel
uniform float uWander;          // fraction of 2π added as random rotation each frame
uniform float uBoundaryRepel;   // weight of the inward push near the edges
uniform float uBoundaryMargin;  // pixels from edge where the boundary push starts

// Multi-touch GPU interactive force fields (up to 4 simultaneous fingers).
// uTouchCount == 0 → zero effect in normal stage/lab modes.
// uTouchForce[i] = vec4(radialStrength, swirlStrength, radiusPx, speedBoost)
uniform int  uTouchCount;
uniform vec2 uTouchPos[4];
uniform vec4 uTouchForce[4];

varying vec2 vUv;

// PCG hash for deterministic per-agent randomness.
// Same agent (same vUv texel) produces the same number across runs at the
// same frame, so the simulation reproduces from a hash.
uint pcg(uint v) {
  v = v * 747796405u + 2891336453u;
  uint word = ((v >> ((v >> 28u) + 4u)) ^ v) * 277803737u;
  return (word >> 22u) ^ word;
}

float randFloat(inout uint state) {
  state = pcg(state);
  return float(state) * (1.0 / 4294967296.0);
}

uint seedFromPos(vec2 pos) {
  ivec2 ip = ivec2(floor(pos));
  return (uint(ip.x) & 0xFFFFu) | ((uint(ip.y) & 0xFFFFu) << 16);
}

float getGridValue(vec2 pos) {
  vec2 wrapped = mod(pos + uTrailSize, uTrailSize);
  vec2 uv = wrapped / uTrailSize;
  float trailTerm = dot(texture2D(uTrailTex, uv), uSenseWeights);
  vec4 v = texture2D(uVideoTex, uv);
  float vSample =
    uVideoSenseChannel == 1 ? v.r :
    uVideoSenseChannel == 2 ? v.g :
    uVideoSenseChannel == 3 ? v.b :
                              dot(v.rgb, vec3(0.299, 0.587, 0.114));
  return trailTerm + uVideoSenseStrength * vSample;
}

float senseFromAngle(float angle, vec2 pos, float heading, float so) {
  return getGridValue(vec2(
    pos.x + so * cos(heading + angle),
    pos.y + so * sin(heading + angle)
  ));
}

void main() {
  vec4 agentData = texture2D(uAgentTex, vUv);
  vec2 particlePos = agentData.xy;
  float heading = agentData.z;
  float progress = agentData.w;

  vec2 direction = vec2(cos(heading), sin(heading));

  // Sense at agent position (with bias) to drive the param modulation.
  float currentSensed = getGridValue(particlePos + uSB2 * direction + vec2(0.0, uSB1));
  currentSensed *= uSF;
  currentSensed = clamp(currentSensed, 1e-9, 1.0);

  // Sage Jenson modulation — these multiply by 250 on the distances to put
  // them in pixel-scale (vs the angles which stay in radian-scale).
  float sensorDistance = uSD0 + uSDA * pow(currentSensed, uSDE) * 250.0;
  float moveDistance   = uMD0 + uMDA * pow(currentSensed, uMDE) * 250.0;
  float sensorAngle    = uSA0 + uSAA * pow(currentSensed, uSAE);
  float rotationAngle  = uRA0 + uRAA * pow(currentSensed, uRAE);

  // Classic 3-direction physarum sensing with modulated SD/SA.
  float sensedLeft   = senseFromAngle(-sensorAngle, particlePos, heading, sensorDistance);
  float sensedMiddle = senseFromAngle( 0.0,         particlePos, heading, sensorDistance);
  float sensedRight  = senseFromAngle( sensorAngle, particlePos, heading, sensorDistance);

  float newHeading = heading;
  if (sensedMiddle > sensedLeft && sensedMiddle > sensedRight) {
    // straight ahead is best — keep heading
  } else if (sensedMiddle < sensedLeft && sensedMiddle < sensedRight) {
    uint s = seedFromPos(particlePos) + uint(uFrame);
    float r = randFloat(s);
    newHeading = (r < 0.5) ? heading - rotationAngle : heading + rotationAngle;
  } else if (sensedRight < sensedLeft) {
    newHeading = heading - rotationAngle;
  } else if (sensedLeft < sensedRight) {
    newHeading = heading + rotationAngle;
  }

  // ── Steering forces (only matter if any uniform != 0) ─────────────────────
  // We blend the physarum heading direction with field forces by treating
  // each as a vec2 and computing atan of the sum. Wander adds raw rotation
  // after, so it always agitates regardless of force balance.
  {
    vec2 dir = vec2(cos(newHeading), sin(newHeading));

    vec2 wind = vec2(cos(uWindAngle), sin(uWindAngle)) * uWindStrength;

    vec2 toCenter = uTrailSize * 0.5 - particlePos;
    float dC = length(toCenter);
    vec2 centerForce = (dC > 0.5) ? (toCenter / dC) * uCenterPull : vec2(0.0);

    vec2 boundaryForce = vec2(0.0);
    float m = max(uBoundaryMargin, 1.0);
    if (particlePos.x < m)                       boundaryForce.x =  (m - particlePos.x) / m;
    else if (particlePos.x > uTrailSize.x - m)   boundaryForce.x = -(particlePos.x - (uTrailSize.x - m)) / m;
    if (particlePos.y < m)                       boundaryForce.y =  (m - particlePos.y) / m;
    else if (particlePos.y > uTrailSize.y - m)   boundaryForce.y = -(particlePos.y - (uTrailSize.y - m)) / m;
    boundaryForce *= uBoundaryRepel;

    vec2 total = dir + wind + centerForce + boundaryForce;

    // Interactive touch fields: attract (+radial), repel (-radial), vortex (swirl), speed boost
    float touchSpeedBoost = 0.0;
    if (uTouchCount > 0) {
      for (int i = 0; i < 4; i++) {
        if (i >= uTouchCount) break;
        vec2 toTouch = uTouchPos[i] - particlePos;
        float dist = length(toTouch);
        float radius = max(uTouchForce[i].z, 1.0);
        if (dist < radius) {
          float falloff = 1.0 - dist / radius;
          float w = falloff * falloff;
          vec2 radialDir = (dist > 0.5) ? (toTouch / dist) : vec2(0.0);
          vec2 tangDir = vec2(-radialDir.y, radialDir.x);
          total += radialDir * (uTouchForce[i].x * w);
          total += tangDir   * (uTouchForce[i].y * w);
          touchSpeedBoost = max(touchSpeedBoost, uTouchForce[i].w * w);
        }
      }
    }

    if (length(total) > 0.001) {
      newHeading = atan(total.y, total.x);
    }

    if (uWander > 0.0) {
      uint sw = seedFromPos(particlePos) * 17u + uint(uFrame) * 31u + 7u;
      float wn = (randFloat(sw) - 0.5) * 6.28318530718 * uWander;
      newHeading += wn;
    }

    moveDistance *= (1.0 + touchSpeedBoost);
  }
  // ──────────────────────────────────────────────────────────────────────────

  // Move with modulated distance.
  vec2 newPos = particlePos + moveDistance * vec2(cos(newHeading), sin(newHeading));
  newPos = mod(newPos + uTrailSize, uTrailSize);

  // Respawn when progress wraps past zero.
  float newProgress = fract(progress + uReinitSegment);
  if (progress < uReinitSegment) {
    uint s = seedFromPos(particlePos);
    float rx = randFloat(s);
    float ry = randFloat(s);
    newPos = vec2(rx * uTrailSize.x, ry * uTrailSize.y);
  }

  gl_FragColor = vec4(newPos.x, newPos.y, newHeading, newProgress);
}
