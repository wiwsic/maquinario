// ═══════════════════════════════════════════════════════════════════════════════
// APÓS - Deterministic PRNG (SFC32)
// ═══════════════════════════════════════════════════════════════════════════════

export function genTokenData(projectNum) {
  let data = {};
  let hash = "0x";
  for (let i = 0; i < 64; i++) {
    hash += Math.floor(Math.random() * 16).toString(16);
  }
  data.hash = hash;
  data.tokenId = (projectNum * 1000000 + Math.floor(Math.random() * 1000)).toString();
  return data;
}

export class Random {
  constructor(hash) {
    this.useA = false;
    const sfc32 = (uint128Hex) => {
      let a = parseInt(uint128Hex.substring(0, 8), 16);
      let b = parseInt(uint128Hex.substring(8, 16), 16);
      let c = parseInt(uint128Hex.substring(16, 24), 16);
      let d = parseInt(uint128Hex.substring(24, 32), 16);
      return () => {
        a |= 0; b |= 0; c |= 0; d |= 0;
        let t = (((a + b) | 0) + d) | 0;
        d = (d + 1) | 0;
        a = b ^ (b >>> 9);
        b = (c + (c << 3)) | 0;
        c = (c << 21) | (c >>> 11);
        c = (c + t) | 0;
        return (t >>> 0) / 4294967296;
      };
    };
    this.prngA = sfc32(hash.substr(2, 32));
    this.prngB = sfc32(hash.substr(34, 32));
    for (let i = 0; i < 1e6; i += 2) {
      this.prngA();
      this.prngB();
    }
  }

  dec() {
    this.useA = !this.useA;
    return this.useA ? this.prngA() : this.prngB();
  }

  num(a, b) {
    return a + (b - a) * this.dec();
  }

  int(a, b) {
    return Math.floor(this.num(a, b + 1));
  }

  bool(p = 0.5) {
    return this.dec() < p;
  }

  choice(list) {
    return list[this.int(0, list.length - 1)];
  }

  shuffle(array) {
    const shuffled = [...array];
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = this.int(0, i);
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
    return shuffled;
  }

  gaussian(mean = 0, sd = 1) {
    let u1 = this.dec();
    let u2 = this.dec();
    let z = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
    return z * sd + mean;
  }
}
