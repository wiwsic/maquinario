// ═══════════════════════════════════════════════════════════════════════════
// scripts/generate-gif-masks.mjs
//
// Gera a Curadoria Oficial de 20 GIFs Animados com Fundo 100% Transparente
// (GIF89a, disposal=2, loop infinito, 256×256) em `apps/web/public/masks/gifs/`
// para uso no Modo Máscara GIF Alpha do Motor DERIVA e em camadas do Maquinário.
// ═══════════════════════════════════════════════════════════════════════════
import { execFileSync } from "node:child_process"
import { mkdirSync, mkdtempSync, rmSync, statSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"
import { createRequire } from "node:module"

const require = createRequire(import.meta.url)
const { chromium } = require("/root/.gemini/antigravity-cli/brain/33765b4d-fbb8-4274-bb5f-4dab0c9b12d0/scratch/e2e-runner/node_modules/playwright-core")

const OUT_DIR = resolve(process.cwd(), "apps/web/public/masks/gifs")
mkdirSync(OUT_DIR, { recursive: true })

export const CURATED_GIFS = [
  // 01 · Sólidos 3D & Arquitetura
  { id: "01-cubo-wireframe",  cat: "3d",       name: "Cubo 3D Rotativo",       frames: 32, fps: 18 },
  { id: "02-octaedro-cristal",cat: "3d",       name: "Octaedro Cristalino",    frames: 32, fps: 18 },
  { id: "03-toroide-aneis",   cat: "3d",       name: "Toroide 3D (Whitney)",   frames: 32, fps: 18 },
  { id: "04-escada-escher",   cat: "3d",       name: "Escada Isométrica",      frames: 24, fps: 16 },
  // 02 · Op-Art & Cinética
  { id: "05-espiral-cinetica",cat: "opart",    name: "Espiral Cinética",       frames: 24, fps: 18 },
  { id: "06-ondas-radar",     cat: "opart",    name: "Ondas Concêntricas",     frames: 24, fps: 16 },
  { id: "07-iris-obturador",  cat: "opart",    name: "Íris Obturador 8×",      frames: 28, fps: 16 },
  { id: "08-tunel-quadrado",  cat: "opart",    name: "Túnel Perspectiva",      frames: 24, fps: 16 },
  // 03 · Corpo, Olhar & Bio
  { id: "09-olho-cinetico",   cat: "bio",      name: "Olho Cinético (Piscar)", frames: 32, fps: 16 },
  { id: "10-mao-aberta",      cat: "bio",      name: "Mão / Palma Brutal",     frames: 28, fps: 16 },
  { id: "11-medusa-bio",      cat: "bio",      name: "Medusa / Tentáculos",    frames: 28, fps: 16 },
  { id: "12-dupla-helice",    cat: "bio",      name: "Dupla Hélice (DNA)",     frames: 28, fps: 18 },
  // 04 · Brutalismo, Hardware & WiW
  { id: "13-wiw-maquinario",  cat: "hardware", name: "Monograma WiW / M",      frames: 28, fps: 16 },
  { id: "14-mira-tatica",     cat: "hardware", name: "Mira Tática HUD",        frames: 28, fps: 18 },
  { id: "15-raio-descarga",   cat: "hardware", name: "Raio / Descarga",        frames: 24, fps: 18 },
  { id: "16-engrenagem-12",   cat: "hardware", name: "Engrenagem 12 Dentes",   frames: 24, fps: 18 },
  // 05 · Pixel, Som & Morfose
  { id: "17-barras-codigo",   cat: "pixel",    name: "Código de Barras",       frames: 24, fps: 16 },
  { id: "18-cascata-pixels",  cat: "pixel",    name: "Cascata de Blocos",      frames: 24, fps: 14 },
  { id: "19-espectro-audio",  cat: "pixel",    name: "Espectro Equalizador",   frames: 24, fps: 18 },
  { id: "20-estrela-morfose", cat: "pixel",    name: "Estrela Morfose 3→8",    frames: 32, fps: 18 },
]

const RENDER_HTML = `<!doctype html><html><body style="margin:0;background:transparent;">
<canvas id="c" width="256" height="256"></canvas>
<script>
const canvas = document.getElementById("c");
const ctx = canvas.getContext("2d");
const W = 256, H = 256, CX = 128, CY = 128;
const TAU = Math.PI * 2;

const PAPER = "#ede7dc";
const GOLD  = "#dfb06a";
const CARM  = "#d9624c";
const WHITE = "#ffffff";

function rot3(p, ax, ay, az) {
  let [x, y, z] = p;
  // X
  let cy = Math.cos(ax), sy = Math.sin(ax);
  [y, z] = [y * cy - z * sy, y * sy + z * cy];
  // Y
  let cx = Math.cos(ay), sx = Math.sin(ay);
  [x, z] = [x * cx + z * sx, -x * sx + z * cx];
  // Z
  let cz = Math.cos(az), sz = Math.sin(az);
  [x, y] = [x * cz - y * sz, x * sz + y * cz];
  return [x, y, z];
}

function proj(p, scale = 215, dist = 3.2) {
  const f = scale / (dist - p[2]);
  return [CX + p[0] * f, CY + p[1] * f, p[2]];
}

function drawFrame(id, u) {
  ctx.clearRect(0, 0, W, H);
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  const a = u * TAU;

  if (id === "01-cubo-wireframe") {
    const verts = [
      [-1,-1,-1],[1,-1,-1],[1,1,-1],[-1,1,-1],
      [-1,-1, 1],[1,-1, 1],[1,1, 1],[-1,1, 1]
    ];
    const edges = [
      [0,1],[1,2],[2,3],[3,0],
      [4,5],[5,6],[6,7],[7,4],
      [0,4],[1,5],[2,6],[3,7]
    ];
    const pts = verts.map(v => proj(rot3(v, a * 0.5 + 0.52, a, 0.35), 178, 3.4));
    // Inner mini cube counter-rotating
    const iPts = verts.map(v => proj(rot3(v.map(n => n * 0.44), -a, a * 0.5, 0.2), 178, 3.4));
    ctx.strokeStyle = GOLD;
    ctx.lineWidth = 4.5;
    for (const [i,j] of edges) {
      ctx.beginPath(); ctx.moveTo(iPts[i][0], iPts[i][1]); ctx.lineTo(iPts[j][0], iPts[j][1]); ctx.stroke();
    }
    for (const [i,j] of edges) {
      const zMid = (pts[i][2] + pts[j][2]) * 0.5;
      ctx.strokeStyle = zMid > 0 ? WHITE : PAPER;
      ctx.lineWidth = zMid > 0 ? 10 : 6.5;
      ctx.beginPath(); ctx.moveTo(pts[i][0], pts[i][1]); ctx.lineTo(pts[j][0], pts[j][1]); ctx.stroke();
    }
    ctx.fillStyle = CARM;
    for (const p of pts) {
      ctx.beginPath(); ctx.arc(p[0], p[1], 6, 0, TAU); ctx.fill();
    }
  }
  else if (id === "02-octaedro-cristal") {
    const verts = [[0,-1.35,0],[1.05,0,0],[0,0,1.05],[-1.05,0,0],[0,0,-1.05],[0,1.35,0]];
    const faces = [
      [0,1,2],[0,2,3],[0,3,4],[0,4,1],
      [5,2,1],[5,3,2],[5,4,3],[5,1,4]
    ];
    const pts = verts.map(v => proj(rot3(v, Math.sin(a) * 0.35 + 0.28, a, 0.15), 205, 3.3));
    // Sort faces back-to-front
    const sorted = faces.map((f, idx) => ({
      f, idx, z: (pts[f[0]][2] + pts[f[1]][2] + pts[f[2]][2]) / 3
    })).sort((x, y) => x.z - y.z);
    for (const { f, idx } of sorted) {
      ctx.beginPath();
      ctx.moveTo(pts[f[0]][0], pts[f[0]][1]);
      ctx.lineTo(pts[f[1]][0], pts[f[1]][1]);
      ctx.lineTo(pts[f[2]][0], pts[f[2]][1]);
      ctx.closePath();
      ctx.fillStyle = idx % 2 === 0 ? PAPER : GOLD;
      ctx.fill();
      ctx.strokeStyle = "#141210";
      ctx.lineWidth = 4;
      ctx.stroke();
    }
    // Outer bright rim
    ctx.strokeStyle = WHITE;
    ctx.lineWidth = 4.5;
    for (const { f } of sorted.slice(4)) {
      ctx.beginPath();
      ctx.moveTo(pts[f[0]][0], pts[f[0]][1]);
      ctx.lineTo(pts[f[1]][0], pts[f[1]][1]);
      ctx.lineTo(pts[f[2]][0], pts[f[2]][1]);
      ctx.closePath();
      ctx.stroke();
    }
  }
  else if (id === "03-toroide-aneis") {
    const rings = 14;
    const R = 0.72, r = 0.36;
    const segs = 24;
    for (let i = 0; i < rings; i++) {
      const phi = (i / rings) * TAU + a * 0.5;
      ctx.beginPath();
      let zAvg = 0;
      for (let j = 0; j <= segs; j++) {
        const th = (j / segs) * TAU;
        const x = (R + r * Math.cos(th)) * Math.cos(phi);
        const y = (R + r * Math.cos(th)) * Math.sin(phi);
        const z = r * Math.sin(th);
        const rp = rot3([x, y, z], 0.95 + Math.sin(a) * 0.35, a * 0.5, 0.2);
        const p = proj(rp, 235, 3.0);
        zAvg += rp[2];
        if (j === 0) ctx.moveTo(p[0], p[1]);
        else ctx.lineTo(p[0], p[1]);
      }
      zAvg /= segs;
      ctx.strokeStyle = i % 3 === 0 ? GOLD : (zAvg > 0 ? WHITE : PAPER);
      ctx.lineWidth = zAvg > 0 ? 7.5 : 4.5;
      ctx.stroke();
    }
  }
  else if (id === "04-escada-escher") {
    const steps = 7;
    const sw = 28, sh = 24, depth = 34;
    const off = u;
    for (let i = -1; i <= steps; i++) {
      const t = i + off;
      const x = 30 + t * sw;
      const y = 216 - t * sh;
      if (x < 10 || x > 224 || y < 22 || y > 236) continue;
      // Top tread
      ctx.fillStyle = WHITE;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + depth, y - depth * 0.45);
      ctx.lineTo(x + depth + sw, y - depth * 0.45);
      ctx.lineTo(x + sw, y);
      ctx.closePath();
      ctx.fill();
      // Front riser
      ctx.fillStyle = GOLD;
      ctx.fillRect(x, y, sw + 1, sh + 2);
      // Side face
      ctx.fillStyle = CARM;
      ctx.beginPath();
      ctx.moveTo(x + sw, y);
      ctx.lineTo(x + sw + depth, y - depth * 0.45);
      ctx.lineTo(x + sw + depth, y - depth * 0.45 + sh + 2);
      ctx.lineTo(x + sw, y + sh + 2);
      ctx.closePath();
      ctx.fill();
    }
  }
  else if (id === "05-espiral-cinetica") {
    ctx.save();
    ctx.translate(CX, CY);
    ctx.rotate(a);
    for (let arm = 0; arm < 2; arm++) {
      ctx.beginPath();
      const base = arm * Math.PI;
      for (let i = 0; i <= 140; i++) {
        const t = i / 140;
        const ang = t * TAU * 2.6 + base;
        const rad = 10 + t * 102;
        const x = Math.cos(ang) * rad;
        const y = Math.sin(ang) * rad;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = arm === 0 ? WHITE : GOLD;
      ctx.lineWidth = 14;
      ctx.stroke();
    }
    ctx.restore();
  }
  else if (id === "06-ondas-radar") {
    const rings = 5;
    for (let i = 0; i < rings; i++) {
      const t = (i / rings + u) % 1;
      const rad = 12 + t * 106;
      const lw = Math.max(3, (1 - Math.abs(t - 0.5) * 1.5) * 15);
      ctx.strokeStyle = i % 2 === 0 ? WHITE : GOLD;
      ctx.lineWidth = lw;
      ctx.beginPath();
      ctx.arc(CX, CY, rad, 0, TAU);
      ctx.stroke();
    }
    ctx.fillStyle = CARM;
    ctx.beginPath(); ctx.arc(CX, CY, 11 + Math.sin(a) * 3, 0, TAU); ctx.fill();
  }
  else if (id === "07-iris-obturador") {
    const blades = 8;
    const open = 0.25 + 0.75 * (0.5 + 0.5 * Math.sin(a));
    const innerR = 16 + open * 52;
    const outerR = 112;
    ctx.save();
    ctx.translate(CX, CY);
    ctx.rotate(a * 0.25);
    for (let i = 0; i < blades; i++) {
      const a0 = (i / blades) * TAU;
      const a1 = ((i + 0.86) / blades) * TAU;
      const aTip = a0 + 0.45 + open * 0.35;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a0) * outerR, Math.sin(a0) * outerR);
      ctx.lineTo(Math.cos(a1) * outerR, Math.sin(a1) * outerR);
      ctx.lineTo(Math.cos(aTip) * innerR, Math.sin(aTip) * innerR);
      ctx.closePath();
      ctx.fillStyle = i % 2 === 0 ? PAPER : GOLD;
      ctx.fill();
      ctx.strokeStyle = WHITE;
      ctx.lineWidth = 2.5;
      ctx.stroke();
    }
    ctx.restore();
  }
  else if (id === "08-tunel-quadrado") {
    const count = 6;
    for (let i = 0; i < count; i++) {
      const t = (i / count + u) % 1;
      const s = 14 + Math.pow(t, 1.45) * 198;
      ctx.save();
      ctx.translate(CX, CY);
      ctx.rotate(t * Math.PI * 0.5);
      ctx.strokeStyle = i % 2 === 0 ? WHITE : GOLD;
      ctx.lineWidth = 4 + t * 9;
      ctx.strokeRect(-s * 0.5, -s * 0.5, s, s);
      ctx.restore();
    }
  }
  else if (id === "09-olho-cinetico") {
    // Blink curve: open most of cycle, quick crisp blink near u=0.82
    const blinkDist = Math.abs(((u - 0.82 + 1.5) % 1) - 0.5);
    const open = Math.min(1, Math.max(0.06, (blinkDist - 0.04) * 9.0));
    const eyeH = 74 * open;
    const lookX = Math.sin(a) * 20;
    const lookY = Math.cos(a * 2) * 5 * open;
    ctx.save();
    // Eye almond path
    ctx.beginPath();
    ctx.moveTo(18, CY);
    ctx.quadraticCurveTo(CX, CY - eyeH * 1.45, 238, CY);
    ctx.quadraticCurveTo(CX, CY + eyeH * 1.45, 18, CY);
    ctx.closePath();
    ctx.fillStyle = PAPER;
    ctx.fill();
    ctx.save();
    ctx.clip();
    // Iris ring
    ctx.fillStyle = GOLD;
    ctx.beginPath();
    ctx.arc(CX + lookX, CY + lookY, 44, 0, TAU);
    ctx.fill();
    // Pupil hole (cut out transparent!)
    ctx.globalCompositeOperation = "destination-out";
    ctx.beginPath();
    ctx.arc(CX + lookX, CY + lookY, 19 + Math.sin(a * 2) * 4, 0, TAU);
    ctx.fill();
    ctx.restore();
    // Crisp eye outline
    ctx.beginPath();
    ctx.moveTo(18, CY);
    ctx.quadraticCurveTo(CX, CY - eyeH * 1.45, 238, CY);
    ctx.quadraticCurveTo(CX, CY + eyeH * 1.45, 18, CY);
    ctx.closePath();
    ctx.strokeStyle = WHITE;
    ctx.lineWidth = 9;
    ctx.stroke();
    ctx.restore();
  }
  else if (id === "10-mao-aberta") {
    const spread = Math.sin(a) * 0.10;
    const pulse = 1 + Math.sin(a) * 0.04;
    ctx.save();
    ctx.translate(CX, CY + 24);
    ctx.scale(pulse, pulse);
    ctx.fillStyle = PAPER;
    ctx.strokeStyle = WHITE;
    ctx.lineWidth = 5;
    // Palm
    ctx.beginPath();
    ctx.roundRect(-42, -16, 84, 72, 22);
    ctx.fill(); ctx.stroke();
    // 5 fingers (thumb + 4)
    const fingers = [
      { x: -46, y: 18, len: 54, w: 18, ang: -0.95 - spread * 1.3 },
      { x: -32, y: -14, len: 74, w: 17, ang: -0.24 - spread },
      { x: -10, y: -18, len: 86, w: 18, ang: -0.05 - spread * 0.3 },
      { x:  13, y: -16, len: 80, w: 17, ang:  0.12 + spread * 0.5 },
      { x:  33, y: -8,  len: 62, w: 16, ang:  0.32 + spread * 1.1 },
    ];
    for (const f of fingers) {
      ctx.save();
      ctx.translate(f.x, f.y);
      ctx.rotate(f.ang);
      ctx.beginPath();
      ctx.roundRect(-f.w * 0.5, -f.len, f.w, f.len + 10, f.w * 0.5);
      ctx.fill(); ctx.stroke();
      ctx.restore();
    }
    // Palm eye/dot cutout
    ctx.fillStyle = GOLD;
    ctx.beginPath(); ctx.arc(0, 18, 14 + Math.sin(a) * 3, 0, TAU); ctx.fill();
    ctx.restore();
  }
  else if (id === "11-medusa-bio") {
    const breathe = Math.sin(a);
    const bellY = 82 + breathe * 10;
    const bellW = 78 - breathe * 8;
    const bellH = 54 + breathe * 6;
    // 7 flowing tentacles
    for (let t = 0; t < 7; t++) {
      const fx = (t - 3) / 3;
      const sx = CX + fx * (bellW * 0.72);
      ctx.beginPath();
      for (let k = 0; k <= 24; k++) {
        const f = k / 24;
        const px = sx + Math.sin(a - f * 5.2 + t * 0.9) * (10 + f * 18);
        const py = bellY + 12 + f * 126;
        if (k === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.strokeStyle = t % 2 === 0 ? GOLD : PAPER;
      ctx.lineWidth = t === 3 ? 10 : 7;
      ctx.stroke();
    }
    // Bell dome
    ctx.beginPath();
    ctx.moveTo(CX - bellW, bellY + 14);
    ctx.bezierCurveTo(CX - bellW, bellY - bellH * 1.25, CX + bellW, bellY - bellH * 1.25, CX + bellW, bellY + 14);
    ctx.quadraticCurveTo(CX, bellY + 26, CX - bellW, bellY + 14);
    ctx.closePath();
    ctx.fillStyle = WHITE;
    ctx.fill();
    ctx.fillStyle = CARM;
    ctx.beginPath(); ctx.ellipse(CX, bellY - 12, bellW * 0.45, bellH * 0.34, 0, 0, TAU); ctx.fill();
  }
  else if (id === "12-dupla-helice") {
    const pts = 26;
    const amp = 68;
    const s1 = [], s2 = [];
    for (let i = 0; i <= pts; i++) {
      const f = i / pts;
      const y = 20 + f * 216;
      const ph = f * TAU * 1.5 + a;
      s1.push([CX + Math.sin(ph) * amp, y, Math.cos(ph)]);
      s2.push([CX + Math.sin(ph + Math.PI) * amp, y, Math.cos(ph + Math.PI)]);
    }
    // Connecting rungs
    for (let i = 1; i < pts; i += 2) {
      ctx.strokeStyle = GOLD;
      ctx.lineWidth = 6;
      ctx.beginPath(); ctx.moveTo(s1[i][0], s1[i][1]); ctx.lineTo(s2[i][0], s2[i][1]); ctx.stroke();
    }
    // Strands
    const drawStrand = (arr, col) => {
      ctx.beginPath();
      arr.forEach((p, i) => i === 0 ? ctx.moveTo(p[0], p[1]) : ctx.lineTo(p[0], p[1]));
      ctx.strokeStyle = col;
      ctx.lineWidth = 13;
      ctx.stroke();
      for (let i = 0; i <= pts; i += 4) {
        ctx.fillStyle = arr[i][2] > 0 ? WHITE : CARM;
        ctx.beginPath(); ctx.arc(arr[i][0], arr[i][1], 8, 0, TAU); ctx.fill();
      }
    };
    drawStrand(s1, WHITE);
    drawStrand(s2, PAPER);
  }
  else if (id === "13-wiw-maquinario") {
    // Inverted WiW M emblem (Maquinário signature!) with kinetic breathing & chassis brackets
    const pulse = 1 + Math.sin(a) * 0.06;
    const scanY = 32 + ((u * 2) % 1) * 192;
    ctx.save();
    ctx.translate(CX, CY);
    ctx.scale(pulse, pulse);
    // Outer chassis corner brackets
    ctx.strokeStyle = GOLD;
    ctx.lineWidth = 7;
    const b = 96, arm = 28;
    for (const [sx, sy] of [[-1,-1],[1,-1],[1,1],[-1,1]]) {
      ctx.beginPath();
      ctx.moveTo(sx * b, sy * (b - arm));
      ctx.lineTo(sx * b, sy * b);
      ctx.lineTo(sx * (b - arm), sy * b);
      ctx.stroke();
    }
    // Signature M (inverted WiW): 3 verticals + V-valley + active dot!
    ctx.strokeStyle = WHITE;
    ctx.lineWidth = 18;
    ctx.lineCap = "square";
    ctx.lineJoin = "miter";
    ctx.beginPath();
    ctx.moveTo(-64, 58);
    ctx.lineTo(-64, -58);
    ctx.lineTo(0, 14);
    ctx.lineTo(64, -58);
    ctx.lineTo(64, 58);
    ctx.stroke();
    // Center dot (signature WiW active point!)
    ctx.fillStyle = CARM;
    ctx.fillRect(-10, 44, 20, 20);
    ctx.restore();
    // Scanning bar
    ctx.fillStyle = GOLD;
    ctx.fillRect(28, scanY, 200, 6);
  }
  else if (id === "14-mira-tatica") {
    ctx.save();
    ctx.translate(CX, CY);
    // Rotating dashed outer ring
    ctx.save();
    ctx.rotate(a);
    ctx.strokeStyle = WHITE;
    ctx.lineWidth = 10;
    ctx.setLineDash([34, 20]);
    ctx.beginPath(); ctx.arc(0, 0, 96, 0, TAU); ctx.stroke();
    ctx.restore();
    // Counter-rotating inner ring
    ctx.save();
    ctx.rotate(-a * 2);
    ctx.strokeStyle = GOLD;
    ctx.lineWidth = 7;
    ctx.setLineDash([22, 18]);
    ctx.beginPath(); ctx.arc(0, 0, 56, 0, TAU); ctx.stroke();
    ctx.restore();
    // Crosshair arms
    ctx.strokeStyle = PAPER;
    ctx.lineWidth = 8;
    const g = 22, L = 114;
    ctx.beginPath();
    ctx.moveTo(-L, 0); ctx.lineTo(-g, 0);
    ctx.moveTo(g, 0);  ctx.lineTo(L, 0);
    ctx.moveTo(0, -L); ctx.lineTo(0, -g);
    ctx.moveTo(0, g);  ctx.lineTo(0, L);
    ctx.stroke();
    // Center square LED
    ctx.fillStyle = CARM;
    ctx.fillRect(-8, -8, 16, 16);
    ctx.restore();
  }
  else if (id === "15-raio-descarga") {
    const jx = (k) => Math.sin(a * 2 + k * 2.1) * 14;
    const pts = [
      [148 + jx(1), 16],
      [78  + jx(2), 116],
      [130 + jx(3), 116],
      [94  + jx(4), 240],
      [182 + jx(5), 104],
      [128 + jx(6), 104],
      [164 + jx(7), 16],
    ];
    ctx.beginPath();
    pts.forEach((p, i) => i === 0 ? ctx.moveTo(p[0], p[1]) : ctx.lineTo(p[0], p[1]));
    ctx.closePath();
    ctx.fillStyle = GOLD;
    ctx.fill();
    ctx.strokeStyle = WHITE;
    ctx.lineWidth = 8;
    ctx.stroke();
    // Side sparks
    ctx.strokeStyle = PAPER;
    ctx.lineWidth = 6;
    for (let s = 0; s < 3; s++) {
      const sy = 56 + s * 68;
      const dir = s % 2 === 0 ? -1 : 1;
      const sx = CX + dir * (44 + Math.sin(a * 3 + s) * 16);
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(sx + dir * 24, sy - 10);
      ctx.lineTo(sx + dir * 36, sy + 8);
      ctx.stroke();
    }
  }
  else if (id === "16-engrenagem-12") {
    const teeth = 12;
    ctx.save();
    ctx.translate(CX, CY);
    ctx.rotate(a / 2);
    ctx.beginPath();
    const rIn = 76, rOut = 108;
    for (let i = 0; i < teeth * 4; i++) {
      const ang = (i / (teeth * 4)) * TAU;
      const phase = i % 4;
      const rad = (phase === 1 || phase === 2) ? rOut : rIn;
      const x = Math.cos(ang) * rad;
      const y = Math.sin(ang) * rad;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.fillStyle = PAPER;
    ctx.fill();
    ctx.strokeStyle = WHITE;
    ctx.lineWidth = 4;
    ctx.stroke();
    // Cut out center bore & 4 lightening holes (true transparency!)
    ctx.globalCompositeOperation = "destination-out";
    ctx.beginPath(); ctx.arc(0, 0, 28, 0, TAU); ctx.fill();
    for (let k = 0; k < 4; k++) {
      const ha = (k / 4) * TAU;
      ctx.beginPath(); ctx.arc(Math.cos(ha) * 52, Math.sin(ha) * 52, 13, 0, TAU); ctx.fill();
    }
    ctx.globalCompositeOperation = "source-over";
    ctx.strokeStyle = GOLD;
    ctx.lineWidth = 6;
    ctx.beginPath(); ctx.arc(0, 0, 32, 0, TAU); ctx.stroke();
    ctx.restore();
  }
  else if (id === "17-barras-codigo") {
    const widths = [12, 6, 18, 8, 22, 6, 14, 10, 20, 6, 16, 8];
    const span = 240;
    const shift = u * span;
    for (let rep = -1; rep <= 1; rep++) {
      let x = rep * span + shift;
      for (let i = 0; i < widths.length; i++) {
        const w = widths[i];
        const bx = x;
        if (bx + w > 12 && bx < 244) {
          const h = 160 + Math.sin(a + i * 0.9) * 38;
          ctx.fillStyle = i % 3 === 0 ? GOLD : WHITE;
          ctx.fillRect(Math.max(12, bx), CY - h * 0.5, Math.min(w, 244 - bx), h);
        }
        x += w + 8;
      }
    }
  }
  else if (id === "18-cascata-pixels") {
    const cols = 8, rows = 8;
    const cell = 26, pad = 24;
    for (let c = 0; c < cols; c++) {
      const colShift = ((u * rows + c * 1.37) % rows);
      for (let k = 0; k < 4; k++) {
        const r = Math.floor((colShift + k * 1.9) % rows);
        const x = pad + c * cell;
        const y = pad + r * cell;
        ctx.fillStyle = k === 0 ? CARM : (k === 1 ? GOLD : WHITE);
        ctx.fillRect(x + 2, y + 2, cell - 4, cell - 4);
      }
    }
  }
  else if (id === "19-espectro-audio") {
    const bars = 9;
    const bw = 18, gap = 7;
    const totalW = bars * bw + (bars - 1) * gap;
    const startX = (W - totalW) * 0.5;
    for (let i = 0; i < bars; i++) {
      const sym = 1 - Math.abs(i - 4) / 5;
      const v = 0.25 + 0.75 * Math.abs(Math.sin(a + i * 0.75)) * sym + 0.2 * Math.abs(Math.cos(a * 2 - i));
      const h = Math.min(200, 26 + v * 162);
      const x = startX + i * (bw + gap);
      const y = CY - h * 0.5;
      ctx.fillStyle = i === 4 ? CARM : (i % 2 === 0 ? WHITE : GOLD);
      ctx.fillRect(x, y, bw, h);
      // Peak cap blocks
      ctx.fillStyle = WHITE;
      ctx.fillRect(x, y - 10, bw, 5);
      ctx.fillRect(x, y + h + 5, bw, 5);
    }
  }
  else if (id === "20-estrela-morfose") {
    const spikes = 3 + 5 * (0.5 + 0.5 * Math.sin(a)); // 3 -> 8 -> 3 smoothly!
    const samples = 180;
    ctx.save();
    ctx.translate(CX, CY);
    ctx.rotate(a * 0.5);
    ctx.beginPath();
    for (let i = 0; i <= samples; i++) {
      const ang = (i / samples) * TAU;
      const wave = Math.pow(0.5 + 0.5 * Math.cos(ang * Math.round(spikes)), 1.6);
      const r = 34 + wave * 76;
      const x = Math.cos(ang) * r;
      const y = Math.sin(ang) * r;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.fillStyle = PAPER;
    ctx.fill();
    ctx.strokeStyle = GOLD;
    ctx.lineWidth = 8;
    ctx.stroke();
    // Hollow center star cutout!
    ctx.globalCompositeOperation = "destination-out";
    ctx.beginPath(); ctx.arc(0, 0, 22 + Math.sin(a) * 6, 0, TAU); ctx.fill();
    ctx.restore();
  }
}

window.__renderMaskFrame = (id, u) => {
  drawFrame(id, u);
  return canvas.toDataURL("image/png");
};
</script></body></html>`

async function main() {
  const browser = await chromium.launch({
    executablePath: "/root/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome",
    headless: true,
    args: ["--no-sandbox"],
  })
  const page = await browser.newPage({ viewport: { width: 256, height: 256 } })
  await page.setContent(RENDER_HTML)

  const workDir = mkdtempSync(join(tmpdir(), "mq-gif-gen-"))
  let totalBytes = 0

  try {
    for (const item of CURATED_GIFS) {
      const fDir = join(workDir, item.id)
      mkdirSync(fDir, { recursive: true })
      for (let i = 0; i < item.frames; i++) {
        const u = i / item.frames
        const dataUrl = await page.evaluate(([id, uu]) => window.__renderMaskFrame(id, uu), [item.id, u])
        const b64 = dataUrl.slice(dataUrl.indexOf(",") + 1)
        writeFileSync(join(fDir, `f_${String(i).padStart(3, "0")}.png`), Buffer.from(b64, "base64"))
      }

      const outGif = join(OUT_DIR, `${item.id}.gif`)
      execFileSync("ffmpeg", [
        "-y",
        "-framerate", String(item.fps),
        "-i", join(fDir, "f_%03d.png"),
        "-vf", "split[s0][s1];[s0]palettegen=max_colors=32:reserve_transparent=1:stats_mode=single[p];[s1][p]paletteuse=dither=none:alpha_threshold=96:new=1",
        "-gifflags", "-offsetting",
        "-loop", "0",
        outGif,
      ], { stdio: "ignore" })

      const sz = statSync(outGif).size
      totalBytes += sz
      console.log(`  ✓ ${item.id}.gif (${(sz / 1024).toFixed(1)} KB, ${item.frames}f @ ${item.fps}fps)`)
    }
  } finally {
    rmSync(workDir, { recursive: true, force: true })
    await browser.close()
  }

  console.log(`\n[generate-gif-masks] 20 GIFs transparentes gerados em ${OUT_DIR} (Total: ${(totalBytes / 1024).toFixed(1)} KB)`)
}

main().catch(err => {
  console.error(err)
  process.exit(1)
})
