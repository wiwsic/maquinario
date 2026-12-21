// Each rasterized point fragment emits the family's deposit only into the
// channel it owns. Other channels emit 0, so the additive blend leaves them
// untouched. uChannelMask is e.g. vec4(1,0,0,0) for family 0.
//
// Optional external media: when uVideoDepositInfluence > 0, the deposit
// amount is multiplied by mix(1, mediaLuma, influence), so bright pixels
// of the loaded video / image strengthen the pheromone drop and dark
// pixels weaken it. Default texture is 1×1 white → no-op when not loaded.

precision highp float;

uniform float uDeposit;
uniform vec4 uChannelMask;
uniform sampler2D uVideoTex;
uniform float uVideoDepositInfluence;

varying vec2 vWorldUv;

void main() {
  float vid = texture2D(uVideoTex, vWorldUv).r;
  float modu = mix(1.0, vid, uVideoDepositInfluence);
  gl_FragColor = uChannelMask * uDeposit * modu;
}
