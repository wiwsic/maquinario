<script lang="ts">
  /**
   * DerivaMaskPreview — Monitor animado em tempo real da Máscara, Borda,
   * Trajetória e Vetores de Derivação Direcional (com botão Expandir e arraste direto!).
   */
  import { onMount } from 'svelte';
  import MqIcon from './MqIcon.svelte';
  import { createDerivaPersonaEngine } from '../../../../engine/src/core/deriva-persona-engine.js';

  let {
    maskType = 1,
    maskBorderMode = 0,
    edgeDrift = 0,
    maskPath = 0,
    maskSize = 0.22,
    borderWidth = 0.035,
    edgeForce = 0.85,
    maskX = 0,
    maskY = 0,
    maskRot = 0,
    maskSides = 32,
    maskPix = 0.58,
    maskMove = 0.45,
    angleDeg = 90,
    frozen = false,
    maskStatic = false,
    gifMaskSrc = '/masks/gifs/01-cubo-wireframe.gif',
    gifMaskInvert = false,
    gifMaskSpeed = 1.0,
    personaStyle = 'hybrid',
    personaBody = 'auto',
    personaMove = 'autonomous',
    personaCount = 1,
    personaSpeed = 1.0,
    personaMutation = 0.2,
    personaInteract = true,
    personaAutoCycle = true,
    extraMasks = [],
    onMoveMask,
    onScaleMask,
    onToggleStatic,
  }: {
    maskType?: number;
    maskBorderMode?: number;
    edgeDrift?: number;
    maskPath?: number;
    maskSize?: number;
    borderWidth?: number;
    edgeForce?: number;
    maskX?: number;
    maskY?: number;
    maskRot?: number;
    maskSides?: number;
    maskPix?: number;
    maskMove?: number;
    angleDeg?: number;
    frozen?: boolean;
    maskStatic?: boolean;
    gifMaskSrc?: string;
    gifMaskInvert?: boolean;
    gifMaskSpeed?: number;
    personaStyle?: string;
    personaBody?: string;
    personaMove?: string;
    personaCount?: number;
    personaSpeed?: number;
    personaMutation?: number;
    personaInteract?: boolean;
    personaAutoCycle?: boolean;
    extraMasks?: any[];
    onMoveMask?: (mx: number, my: number) => void;
    onScaleMask?: (delta: number) => void;
    onToggleStatic?: () => void;
  } = $props();

  const previewPersona = createDerivaPersonaEngine();

  let expanded = $state(false);
  let showVectors = $state(true);
  let dragging = $state(false);
  let canvasEl = $state<HTMLCanvasElement | null>(null);

  // Live animated GIF frame cache for the 2D blueprint monitor (`maskType === 14`)
  let loadedGifSrc = '';
  let gifImg: HTMLImageElement | null = null;
  let gifFrames: { bmp: ImageBitmap; durMs: number }[] | null = null;
  let gifIdx = 0;
  let gifNextAt = 0;

  function ensurePreviewGif(src: string) {
    if (!src || src === loadedGifSrc) return;
    loadedGifSrc = src;
    if (gifFrames) {
      for (const f of gifFrames) try { f.bmp?.close?.(); } catch {}
      gifFrames = null;
    }
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.src = src;
    gifImg = img;
    if (typeof (globalThis as any).ImageDecoder !== 'undefined' && /\.gif(\?|$)/i.test(src)) {
      const targetSrc = src;
      fetch(src)
        .then(r => (r.ok ? r.arrayBuffer() : null))
        .then(async buf => {
          if (!buf || targetSrc !== loadedGifSrc) return;
          const Dec = (globalThis as any).ImageDecoder;
          const dec = new Dec({ data: buf, type: 'image/gif' });
          await dec.tracks.ready;
          const count = Math.min(120, dec.tracks.selectedTrack?.frameCount || 0);
          if (count <= 1) { dec.close(); return; }
          const frames: { bmp: ImageBitmap; durMs: number }[] = [];
          for (let i = 0; i < count; i++) {
            const res = await dec.decode({ frameIndex: i });
            const bmp = await createImageBitmap(res.image);
            const durMs = Math.max(30, Math.round((res.image.duration || 70000) / 1000));
            res.image.close();
            frames.push({ bmp, durMs });
          }
          dec.close();
          if (targetSrc !== loadedGifSrc) {
            for (const f of frames) try { f.bmp?.close?.(); } catch {}
            return;
          }
          gifFrames = frames;
          gifIdx = 0;
          gifNextAt = performance.now() + (frames[0]?.durMs || 70);
        })
        .catch(() => {});
    }
  }

  const SHAPE_NAMES: Record<number, string> = {
    0: 'TELA CHEIA', 1: 'PORTAL', 2: '5 PORTAIS', 3: 'FENDA', 4: 'ILHAS', 5: 'SÓ PINCEL',
    6: 'ANEL', 7: 'CRUZ', 8: 'PERSIANA', 9: 'ESTRELA',
    10: 'QUADRADO', 11: 'TRIÂNGULO', 12: 'REDONDO', 13: 'CUBO 3D', 14: 'GIF ALPHA', 15: 'PERSONA', 16: 'MORPHSVG',
  };
  const BORDER_NAMES = ['CHEIO', 'CONTORNO', 'DUPLA', 'TRACEJADO', 'SERRILHADO', 'SUAVE'];
  const DRIFT_NAMES = ['UNIFORME', 'RADIAL', 'IMPLOSÃO', 'TANGENCIAL', 'CUBO 3-EIXOS', '4-BORDAS', 'BORDA ⊥'];

  function evalAnchor(t: number): { x: number; y: number } {
    const bx = 0.5 + maskX;
    const by = 0.5 - maskY; // canvas Y is inverted vs UV Y
    if (maskStatic || maskPath === 1 || maskMove < 0.001) return { x: bx, y: by };
    if (maskPath === 0) return { x: bx + Math.sin(t * 0.85) * 0.24 * maskMove, y: by - Math.cos(t * 0.63) * 0.20 * maskMove };
    if (maskPath === 2) return { x: bx + Math.sin(t * 0.92) * 0.36 * maskMove, y: by };
    if (maskPath === 3) return { x: bx, y: by - Math.sin(t * 0.92) * 0.32 * maskMove };
    if (maskPath === 4) {
      const r = (0.06 + 0.26 * (0.5 + 0.5 * Math.sin(t * 0.45))) * maskMove;
      return { x: bx + Math.cos(t * 1.15) * r, y: by - Math.sin(t * 1.15) * r };
    }
    return {
      x: bx + Math.sin(t * 0.71 + 1.3) * Math.cos(t * 0.43) * 0.30 * maskMove,
      y: by - Math.cos(t * 0.59 + 2.1) * Math.sin(t * 0.37) * 0.26 * maskMove,
    };
  }

  function tracePolygon(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, sides: number, rotRad: number, serrated = false, t = 0) {
    const n = serrated ? Math.max(24, sides * 4) : Math.max(3, Math.round(sides));
    ctx.beginPath();
    for (let i = 0; i <= n; i++) {
      const a = (i / n) * Math.PI * 2 + rotRad;
      const rad = serrated ? r + (i % 2 === 0 ? 5 : -5) : r;
      const x = cx + Math.cos(a) * rad;
      const y = cy + Math.sin(a) * rad;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
  }

  function drawShapePath(ctx: CanvasRenderingContext2D, cx: number, cy: number, radPx: number, rotRad: number, t: number) {
    const serrated = maskBorderMode === 4;
    if (maskType === 10) {
      // Quadrado
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(rotRad);
      ctx.beginPath();
      if (serrated) {
        const s = radPx;
        const steps = 6;
        for (let side = 0; side < 4; side++) {
          for (let k = 0; k < steps; k++) {
            const f = (k / steps) * 2 - 1;
            const jag = (k % 2 === 0 ? 4 : -4);
            let px = 0, py = 0;
            if (side === 0) { px = f * s; py = -s + jag; }
            else if (side === 1) { px = s + jag; py = f * s; }
            else if (side === 2) { px = -f * s; py = s + jag; }
            else { px = -s + jag; py = -f * s; }
            if (side === 0 && k === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          }
        }
        ctx.closePath();
      } else {
        ctx.rect(-radPx, -radPx, radPx * 2, radPx * 2);
      }
      ctx.restore();
    } else if (maskType === 11) {
      // Triângulo equilátero
      tracePolygon(ctx, cx, cy, radPx * 1.08, 3, rotRad - Math.PI / 2, serrated, t);
    } else if (maskType === 12 || maskType === 6) {
      // Redondo / Anel
      tracePolygon(ctx, cx, cy, radPx, serrated ? 32 : 48, rotRad, serrated, t);
    } else if (maskType === 13) {
      // Cubo 3D isométrico (hexágono externo)
      tracePolygon(ctx, cx, cy, radPx, 6, rotRad - Math.PI / 2, serrated, t);
    } else if (maskType === 7) {
      // Cruz
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(rotRad + t * 0.18 * maskMove);
      const w = Math.max(5, radPx * 0.28);
      const l = radPx * 1.4;
      ctx.beginPath();
      ctx.moveTo(-w, -l); ctx.lineTo(w, -l); ctx.lineTo(w, -w);
      ctx.lineTo(l, -w); ctx.lineTo(l, w); ctx.lineTo(w, w);
      ctx.lineTo(w, l); ctx.lineTo(-w, l); ctx.lineTo(-w, w);
      ctx.lineTo(-l, w); ctx.lineTo(-l, -w); ctx.lineTo(-w, -w);
      ctx.closePath();
      ctx.restore();
    } else if (maskType === 9) {
      // Estrela
      const pts = Math.max(3, Math.min(16, Math.round(maskSides)));
      ctx.beginPath();
      const total = pts * 2;
      for (let i = 0; i <= total; i++) {
        const a = (i / total) * Math.PI * 2 + rotRad + t * 0.22 * maskMove;
        const rr = i % 2 === 0 ? radPx : radPx * 0.42;
        const x = cx + Math.cos(a) * rr;
        const y = cy + Math.sin(a) * rr;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.closePath();
    } else if (maskType === 3) {
      // Fenda Slit
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(rotRad + (angleDeg * Math.PI) / 180);
      const hw = Math.max(4, radPx * 0.22);
      ctx.beginPath();
      ctx.rect(-radPx * 3, -hw, radPx * 6, hw * 2);
      ctx.restore();
    } else if (maskType === 8) {
      // Persiana
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(rotRad);
      const count = Math.max(3, Math.min(8, Math.round(maskSides * 0.35)));
      const span = radPx * 2.2;
      const bw = Math.max(3, (span / count) * 0.42);
      ctx.beginPath();
      for (let i = 0; i < count; i++) {
        const x = -span * 0.5 + (i / Math.max(1, count - 1)) * span;
        ctx.rect(x - bw * 0.5, -radPx * 1.4, bw, radPx * 2.8);
      }
      ctx.restore();
    } else {
      // Portal / polígono N lados
      tracePolygon(ctx, cx, cy, radPx, Math.max(3, Math.round(maskSides)), rotRad, serrated, t);
    }
  }

  function drawArrow(ctx: CanvasRenderingContext2D, x: number, y: number, dx: number, dy: number, len: number, color: string) {
    const ex = x + dx * len;
    const ey = y + dy * len;
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(ex, ey);
    ctx.stroke();
    const ang = Math.atan2(dy, dx);
    ctx.beginPath();
    ctx.moveTo(ex, ey);
    ctx.lineTo(ex - Math.cos(ang - 0.55) * 4.5, ey - Math.sin(ang - 0.55) * 4.5);
    ctx.lineTo(ex - Math.cos(ang + 0.55) * 4.5, ey - Math.sin(ang + 0.55) * 4.5);
    ctx.closePath();
    ctx.fill();
  }

  onMount(() => {
    let raf = 0;
    let t = 0;
    let last = performance.now();

    function frame(now: number) {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      if (!frozen) t += dt;

      if (canvasEl) {
        const ctx = canvasEl.getContext('2d');
        if (ctx) {
          const W = canvasEl.width;
          const H = canvasEl.height;
          ctx.clearRect(0, 0, W, H);

          // Technical graphite blueprint grid
          ctx.fillStyle = '#0c0b0a';
          ctx.fillRect(0, 0, W, H);
          ctx.strokeStyle = 'rgba(237, 231, 220, 0.06)';
          ctx.lineWidth = 1;
          for (let gx = 0; gx <= W; gx += W / 8) {
            ctx.beginPath(); ctx.moveTo(gx, 0); ctx.lineTo(gx, H); ctx.stroke();
          }
          for (let gy = 0; gy <= H; gy += H / 4) {
            ctx.beginPath(); ctx.moveTo(0, gy); ctx.lineTo(W, gy); ctx.stroke();
          }

          // Anchor crosshair
          const ax = (0.5 + maskX) * W;
          const ay = (0.5 - maskY) * H;
          ctx.strokeStyle = 'rgba(237, 231, 220, 0.22)';
          ctx.beginPath();
          ctx.moveTo(ax - 7, ay); ctx.lineTo(ax + 7, ay);
          ctx.moveTo(ax, ay - 7); ctx.lineTo(ax, ay + 7);
          ctx.stroke();

          // Dotted animated trajectory path preview!
          if (!maskStatic && maskPath !== 1 && maskMove > 0.01 && maskType !== 0 && maskType !== 5) {
            ctx.save();
            ctx.strokeStyle = 'rgba(223, 176, 106, 0.28)';
            ctx.setLineDash([3, 3]);
            ctx.lineWidth = 1;
            ctx.beginPath();
            for (let i = 0; i <= 48; i++) {
              const pt = evalAnchor((i / 48) * Math.PI * 2.5);
              if (i === 0) ctx.moveTo(pt.x * W, pt.y * H);
              else ctx.lineTo(pt.x * W, pt.y * H);
            }
            ctx.stroke();
            ctx.restore();
          }

          const mt = maskStatic ? 0 : t;
          const ctr = evalAnchor(mt);
          const cx = ctr.x * W;
          const cy = ctr.y * H;
          const rotRad = -(maskRot * Math.PI) / 180;
          const isCalm = maskStatic || maskPath === 1 || maskMove <= 0.005;
          const pulse = isCalm ? 1.0 : (0.88 + 0.12 * Math.sin(mt * 1.25));
          const radPx = Math.max(8, maskSize * H * 0.85 * pulse);
          const bwPx = Math.max(1.5, borderWidth * H * 0.9);

          if (maskType === 0) {
            ctx.fillStyle = 'rgba(223, 176, 106, 0.18)';
            ctx.fillRect(6, 6, W - 12, H - 12);
            ctx.strokeStyle = '#dfb06a';
            ctx.lineWidth = 1.5;
            ctx.strokeRect(6, 6, W - 12, H - 12);
          } else if (maskType === 5) {
            ctx.fillStyle = 'rgba(237, 231, 220, 0.45)';
            ctx.font = '600 10px "IBM Plex Mono", monospace';
            ctx.textAlign = 'center';
            ctx.fillText('MODO SÓ PINCEL (SEM CARIMBO AUTOMÁTICO)', W * 0.5, H * 0.5);
          } else if (maskType === 4) {
            // Ilhas Ruído
            const cells = Math.round(14 - maskPix * 8);
            const cw = W / Math.max(5, cells);
            const ch = H / Math.max(4, Math.round(cells * 0.56));
            ctx.fillStyle = maskBorderMode === 1 ? 'transparent' : 'rgba(223, 176, 106, 0.25)';
            ctx.strokeStyle = '#dfb06a';
            ctx.lineWidth = 1.4;
            for (let iy = 0; iy < H / ch; iy++) {
              for (let ix = 0; ix < W / cw; ix++) {
                const v = Math.sin(ix * 1.7 + t * (0.4 + maskMove)) * Math.cos(iy * 1.9 - t * 0.3);
                if (v > 0.55 - maskSize * 0.9) {
                  if (maskBorderMode !== 1) ctx.fillRect(ix * cw + 2, iy * ch + 2, cw - 4, ch - 4);
                  ctx.strokeRect(ix * cw + 2, iy * ch + 2, cw - 4, ch - 4);
                }
              }
            }
          } else if (maskType === 16) {
            // MorphSVG live preview inside blueprint monitor
            const rad = Math.max(18, Math.min(H * 0.44, maskSize * H * 1.15 * pulse));
            const phase = maskStatic ? 0 : t * 0.45;
            const nSides = 3 + Math.round((Math.sin(phase) * 0.5 + 0.5) * 5);
            ctx.save();
            ctx.translate(cx, cy);
            ctx.rotate(rotRad + (maskStatic ? 0 : t * 0.25));
            ctx.beginPath();
            for (let i = 0; i < 48; i++) {
              const a = (i / 48) * Math.PI * 2;
              const morph = 0.72 + 0.28 * Math.cos(a * nSides + phase);
              const px = Math.cos(a) * rad * morph;
              const py = Math.sin(a) * rad * morph;
              if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
            }
            ctx.closePath();
            ctx.fillStyle = 'rgba(223, 176, 106, 0.22)';
            ctx.fill();
            ctx.strokeStyle = '#dfb06a';
            ctx.lineWidth = 2;
            ctx.stroke();
            ctx.restore();
          } else if (maskType === 15) {
            // Persona · Corpos Biomecânicos ao vivo no monitor!
            previewPersona.step(dt, {
              count: personaCount,
              bodyType: personaBody,
              moveMode: personaMove,
              speed: personaSpeed,
              mutation: personaMutation,
              interact: personaInteract,
              autoCycle: personaAutoCycle,
              frozen: frozen || maskStatic,
            });
            previewPersona.drawToCanvas(ctx, W, H, {
              style: personaStyle || 'hybrid',
              scale: Math.max(0.45, Math.min(1.6, (maskSize || 0.38) / 0.32)),
              mutation: personaMutation,
              offsetX: maskX,
              offsetY: -maskY,
              fillColor: '#dfb06a',
              clear: false,
            });
          } else if (maskType === 14) {
            // GIF Alpha live preview inside blueprint monitor!
            ensurePreviewGif(gifMaskSrc);
            let drawable: CanvasImageSource | null = null;
            let dw = 0, dh = 0;
            if (gifFrames && gifFrames.length > 0) {
              const spd = Math.max(0.1, Math.min(4.0, gifMaskSpeed || 1.0));
              if (!frozen && now >= gifNextAt) {
                gifIdx = (gifIdx + 1) % gifFrames.length;
                gifNextAt = now + Math.max(16, Math.round((gifFrames[gifIdx]?.durMs || 70) / spd));
              }
              const f = gifFrames[gifIdx];
              if (f && f.bmp) { drawable = f.bmp; dw = f.bmp.width; dh = f.bmp.height; }
            } else if (gifImg && gifImg.complete && gifImg.naturalWidth > 0) {
              drawable = gifImg; dw = gifImg.naturalWidth; dh = gifImg.naturalHeight;
            }
            const boxS = Math.max(24, maskSize * H * 2.45 * pulse);
            if (gifMaskInvert) {
              ctx.fillStyle = 'rgba(223, 176, 106, 0.16)';
              ctx.fillRect(0, 0, W, H);
            }
            ctx.save();
            ctx.translate(cx, cy);
            ctx.rotate(rotRad);
            // Subtle bounding frame around GIF alpha zone
            ctx.strokeStyle = 'rgba(223, 176, 106, 0.42)';
            ctx.setLineDash([4, 4]);
            ctx.lineWidth = 1;
            ctx.strokeRect(-boxS * 0.5, -boxS * 0.5, boxS, boxS);
            ctx.setLineDash([]);
            if (drawable && dw > 0 && dh > 0) {
              const sc = Math.min(boxS / dw, boxS / dh);
              const rw = dw * sc;
              const rh = dh * sc;
              if (maskBorderMode >= 1 && maskBorderMode <= 4) {
                ctx.shadowColor = '#dfb06a';
                ctx.shadowBlur = Math.max(4, bwPx * 1.1);
                ctx.globalAlpha = 0.88;
              }
              ctx.drawImage(drawable, -rw * 0.5, -rh * 0.5, rw, rh);
            } else {
              ctx.fillStyle = 'rgba(223, 176, 106, 0.45)';
              ctx.font = '600 9.5px "IBM Plex Mono", monospace';
              ctx.textAlign = 'center';
              ctx.fillText('CARREGANDO GIF ALPHA…', 0, 4);
            }
            ctx.restore();
          } else if (maskType === 2) {
            // 5 Portais
            for (let i = 0; i < 5; i++) {
              const ang = t * (0.35 + i * 0.14) * (0.3 + maskMove) + i * 1.2566 + rotRad;
              const orb = (0.14 + i * 0.065) * (0.35 + maskMove) * H;
              const px = cx + Math.cos(ang) * orb;
              const py = cy - Math.sin(ang * 1.3) * orb * 0.8;
              const r = Math.max(6, radPx * 0.46);
              tracePolygon(ctx, px, py, r, i === 4 ? 4 : maskSides, rotRad);
              if (maskBorderMode === 0 || maskBorderMode === 5) {
                ctx.fillStyle = 'rgba(223, 176, 106, 0.22)';
                ctx.fill();
              }
              ctx.strokeStyle = '#dfb06a';
              ctx.lineWidth = Math.max(1.2, bwPx * 0.55);
              ctx.stroke();
            }
          } else {
            // Single primary shape (Quadrado, Triângulo, Redondo, Cubo 3D, Portal, Anel, Cruz, Fenda, Persiana, Estrela)
            ctx.save();
            if (maskBorderMode === 5) {
              ctx.shadowColor = '#dfb06a';
              ctx.shadowBlur = Math.max(8, bwPx * 1.6);
            }
            if (maskBorderMode === 3) {
              ctx.setLineDash([7, 5]);
              ctx.lineDashOffset = -t * 28;
            }

            drawShapePath(ctx, cx, cy, radPx, rotRad, t);
            if (maskBorderMode === 0 || maskBorderMode === 5) {
              ctx.fillStyle = maskBorderMode === 5 ? 'rgba(223, 176, 106, 0.26)' : 'rgba(223, 176, 106, 0.20)';
              if (maskType !== 6) ctx.fill();
            }
            ctx.strokeStyle = '#dfb06a';
            ctx.lineWidth = maskBorderMode === 0 ? 1.8 : Math.min(12, Math.max(1.6, bwPx * 0.7));
            ctx.stroke();

            // Double border concentric inner stroke
            if (maskBorderMode === 2 && radPx > 14) {
              drawShapePath(ctx, cx, cy, Math.max(4, radPx - Math.max(7, bwPx * 1.4)), rotRad, t);
              ctx.strokeStyle = '#ede7dc';
              ctx.lineWidth = Math.max(1.2, bwPx * 0.45);
              ctx.stroke();
            }

            // Isometric 3D Cube interior Y-ribs + 3 subtle face tints!
            if (maskType === 13) {
              const vTop = [0, -radPx];
              const vBot = [0, radPx];
              const vTR = [radPx * 0.866, -radPx * 0.5];
              const vTL = [-radPx * 0.866, -radPx * 0.5];
              const vBR = [radPx * 0.866, radPx * 0.5];
              const vBL = [-radPx * 0.866, radPx * 0.5];
              ctx.save();
              ctx.translate(cx, cy);
              ctx.rotate(rotRad);
              if (maskBorderMode === 0) {
                // 3 faces with distinct tone so the 3D volume reads immediately!
                ctx.fillStyle = 'rgba(237, 231, 220, 0.22)';
                ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(vTL[0], vTL[1]); ctx.lineTo(vTop[0], vTop[1]); ctx.lineTo(vTR[0], vTR[1]); ctx.closePath(); ctx.fill();
                ctx.fillStyle = 'rgba(223, 176, 106, 0.22)';
                ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(vTR[0], vTR[1]); ctx.lineTo(vBR[0], vBR[1]); ctx.lineTo(vBot[0], vBot[1]); ctx.closePath(); ctx.fill();
                ctx.fillStyle = 'rgba(217, 98, 76, 0.20)';
                ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(vBot[0], vBot[1]); ctx.lineTo(vBL[0], vBL[1]); ctx.lineTo(vTL[0], vTL[1]); ctx.closePath(); ctx.fill();
              }
              ctx.strokeStyle = '#ede7dc';
              ctx.lineWidth = Math.max(1.5, bwPx * 0.55);
              ctx.beginPath();
              ctx.moveTo(0, 0); ctx.lineTo(vBot[0], vBot[1]);
              ctx.moveTo(0, 0); ctx.lineTo(vTR[0], vTR[1]);
              ctx.moveTo(0, 0); ctx.lineTo(vTL[0], vTL[1]);
              ctx.stroke();
              ctx.restore();
            }
            ctx.restore();
          }

          // Animated Directional Edge Drift Vectors (visualizes how borders push pixels!)
          if (showVectors && maskType !== 5) {
            const baseRad = -(angleDeg * Math.PI) / 180;
            const bdx = Math.cos(baseRad);
            const bdy = Math.sin(baseRad);
            const vecLen = 14 + edgeForce * 10;
            const pulseOff = ((t * 18) % 8);
            const samplePts =
              edgeDrift === 4
                ? [
                    { a: -Math.PI * 0.5, d: [0, -1], col: '#ede7dc' },
                    { a: Math.PI * 0.833, d: [-0.866, 0.5], col: '#d9624c' },
                    { a: Math.PI * 0.167, d: [0.866, 0.5], col: '#dfb06a' },
                  ]
                : edgeDrift === 5
                  ? [
                      { a: -Math.PI * 0.5, d: [0, -1], col: '#dfb06a' },
                      { a: Math.PI * 0.5,  d: [0, 1],  col: '#dfb06a' },
                      { a: 0,              d: [1, 0],  col: '#ede7dc' },
                      { a: Math.PI,        d: [-1, 0], col: '#ede7dc' },
                    ]
                  : [0, 1, 2, 3, 4, 5].map(i => {
                      const a = (i / 6) * Math.PI * 2;
                      let dx = bdx, dy = bdy;
                      if (edgeDrift === 1) { dx = Math.cos(a); dy = Math.sin(a); }
                      else if (edgeDrift === 2) { dx = -Math.cos(a); dy = -Math.sin(a); }
                      else if (edgeDrift === 3) { dx = -Math.sin(a); dy = Math.cos(a); }
                      else if (edgeDrift === 6) { dx = i % 2 === 0 ? -bdy : bdx; dy = i % 2 === 0 ? bdx : bdy; }
                      const mx = bdx * (1 - edgeForce) + dx * edgeForce;
                      const my = bdy * (1 - edgeForce) + dy * edgeForce;
                      const ml = Math.hypot(mx, my) || 1;
                      return { a, d: [mx / ml, my / ml], col: '#dfb06a' };
                    });

            for (const sp of samplePts) {
              const aa = sp.a + (edgeDrift === 4 || edgeDrift === 5 ? rotRad : 0);
              const px = cx + Math.cos(aa) * (radPx + 5 + pulseOff * 0.4);
              const py = cy + Math.sin(aa) * (radPx + 5 + pulseOff * 0.4);
              let vx = sp.d[0], vy = sp.d[1];
              if (edgeDrift === 4 || edgeDrift === 5) {
                const c = Math.cos(rotRad), s = Math.sin(rotRad);
                const rx = vx * c - vy * s;
                const ry = vx * s + vy * c;
                vx = bdx * (1 - edgeForce) + rx * edgeForce;
                vy = bdy * (1 - edgeForce) + ry * edgeForce;
                const ml = Math.hypot(vx, vy) || 1;
                vx /= ml; vy /= ml;
              }
              drawArrow(ctx, px, py, vx, vy, vecLen * 0.72, sp.col);
            }
          }

          // Extra Multi-Mask Layers Preview Overlay (+ SOMAR em papel/ouro · − RECORTAR em carmim!)
          const activeExtras = (extraMasks || []).filter((m: any) => m && m.enabled !== false);
          for (let ei = 0; ei < activeExtras.length; ei++) {
            const em = activeExtras[ei];
            const isSub = em.op === 'subtract';
            const anim = em.animate && !maskStatic;
            const ax = anim ? Math.sin(t * (0.7 + ei * 0.21) + ei) * 0.14 : 0;
            const ay = anim ? Math.cos(t * (0.55 + ei * 0.17) + ei * 1.7) * 0.12 : 0;
            const ex = (0.5 + (em.x || 0) + ax) * W;
            const ey = (0.5 - ((em.y || 0) + ay)) * H;
            const er = Math.max(8, (em.size || 0.24) * H * 0.5);
            const erot = -((em.rot || 0) * Math.PI) / 180 + (anim ? t * 0.35 * (ei % 2 === 0 ? 1 : -1) : 0);

            ctx.save();
            ctx.strokeStyle = isSub ? '#d9624c' : '#ede7dc';
            ctx.fillStyle = isSub ? 'rgba(217, 98, 76, 0.22)' : 'rgba(237, 231, 220, 0.18)';
            ctx.lineWidth = 1.5;
            if (isSub) ctx.setLineDash([4, 3]);

            if (em.kind === 'persona') {
              previewPersona.step(dt * 0.6, {
                count: em.personaCount || 1,
                bodyType: em.personaBody || 'auto',
                moveMode: em.personaMove || 'autonomous',
                speed: em.personaSpeed || 1.0,
                mutation: em.personaMutation ?? 0.2,
                interact: true,
                autoCycle: true,
                frozen: frozen || maskStatic,
              });
              previewPersona.drawToCanvas(ctx, W, H, {
                style: em.personaStyle || 'hybrid',
                scale: Math.max(0.4, Math.min(1.5, (em.size || 0.55) / 0.52)),
                mutation: em.personaMutation ?? 0.2,
                offsetX: em.x || 0,
                offsetY: -(em.y || 0),
                fillColor: isSub ? '#d9624c' : '#ede7dc',
                clear: false,
              });
            } else {
              ctx.translate(ex, ey);
              ctx.rotate(erot);
              ctx.beginPath();
              if (em.kind === 'rect' || em.kind === 'square') {
                const hw = er * (em.kind === 'rect' ? (em.aspect || 1.75) : 1);
                ctx.rect(-hw, -er, hw * 2, er * 2);
              } else if (em.kind === 'circle' || em.kind === 'ring') {
                ctx.arc(0, 0, er, 0, Math.PI * 2);
              } else if (em.kind === 'triangle') {
                for (let k = 0; k < 3; k++) {
                  const a = -Math.PI / 2 + (k * Math.PI * 2) / 3;
                  const px = Math.cos(a) * er * 1.15;
                  const py = Math.sin(a) * er * 1.15;
                  if (k === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
                }
                ctx.closePath();
              } else if (em.kind === 'cube') {
                for (let k = 0; k < 6; k++) {
                  const a = -Math.PI / 2 + (k * Math.PI * 2) / 6;
                  const px = Math.cos(a) * er;
                  const py = Math.sin(a) * er;
                  if (k === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
                }
                ctx.closePath();
              } else if (em.kind === 'gif') {
                ctx.rect(-er, -er, er * 2, er * 2);
              } else {
                ctx.arc(0, 0, er, 0, Math.PI * 2);
              }
              if (em.kind !== 'ring' && (em.borderMode || 0) === 0) ctx.fill();
              ctx.stroke();
            }
            ctx.restore();
          }
        }
      }

      raf = requestAnimationFrame(frame);
    }

    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      if (gifFrames) {
        for (const f of gifFrames) try { f.bmp?.close?.(); } catch {}
        gifFrames = null;
      }
    };
  });

  function updateFromPointer(e: PointerEvent) {
    if (!canvasEl || !onMoveMask) return;
    const r = canvasEl.getBoundingClientRect();
    if (r.width <= 1 || r.height <= 1) return;
    const nx = Math.max(-0.5, Math.min(0.5, (e.clientX - r.left) / r.width - 0.5));
    const ny = Math.max(-0.5, Math.min(0.5, 0.5 - (e.clientY - r.top) / r.height));
    onMoveMask(Number(nx.toFixed(3)), Number(ny.toFixed(3)));
  }

  function onPtrDown(e: PointerEvent) {
    dragging = true;
    try { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); } catch {}
    updateFromPointer(e);
  }
  function onPtrMove(e: PointerEvent) {
    if (!dragging) return;
    updateFromPointer(e);
  }
  function onPtrUp() {
    dragging = false;
  }
  function onWheel(e: WheelEvent) {
    if (!onScaleMask) return;
    e.preventDefault();
    onScaleMask(e.deltaY < 0 ? 0.025 : -0.025);
  }
</script>

<div class="dmp-wrap {expanded ? 'is-expanded' : ''}">
  <div class="dmp-head">
    <span class="dmp-tag">
      <span class="mq-led on"></span>
      {SHAPE_NAMES[maskType] || 'MÁSCARA'} · {BORDER_NAMES[maskBorderMode] || 'CHEIO'} · {DRIFT_NAMES[edgeDrift] || 'UNIFORME'}
    </span>
    <div class="mq-row" style="gap:3px;">
      {#if onToggleStatic}
        <button
          type="button"
          class="mq-btn mini {maskStatic ? 'gold-active' : ''}"
          onclick={onToggleStatic}
          title="Parar 100% movimento, pulsação e deformação da máscara"
        ><MqIcon name={maskStatic ? 'lock' : 'unlock'} size={10} /> {maskStatic ? 'Parada' : 'Parar'}</button>
      {/if}
      <button
        type="button"
        class="mq-btn mini {showVectors ? 'gold-active' : ''}"
        onclick={() => (showVectors = !showVectors)}
        title="Mostrar vetores de derivação nas bordas"
      >Vetores</button>
      <button
        type="button"
        class="mq-btn mini {expanded ? 'gold-active' : ''}"
        onclick={() => (expanded = !expanded)}
        title={expanded ? 'Recolher preview da máscara' : 'Expandir preview da máscara'}
      ><MqIcon name={expanded ? 'collapse' : 'expand'} size={11} /> {expanded ? 'Recolher' : 'Expandir'}</button>
    </div>
  </div>

  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div
    class="dmp-stage"
    onpointerdown={onPtrDown}
    onpointermove={onPtrMove}
    onpointerup={onPtrUp}
    onpointercancel={onPtrUp}
    onwheel={onWheel}
    title="Arraste para posicionar X/Y · Scroll ajusta abertura"
  >
    <canvas
      bind:this={canvasEl}
      width={expanded ? 520 : 380}
      height={expanded ? 280 : 148}
      class="dmp-canvas"
    ></canvas>
    <span class="dmp-hint">ARRASTE = POS X/Y · SCROLL = TAMANHO</span>
  </div>
</div>

<style>
  .dmp-wrap {
    display: flex;
    flex-direction: column;
    gap: 5px;
    padding: 7px 8px;
    border: 1px solid rgba(223, 176, 106, 0.35);
    border-radius: 2px;
    background: var(--void);
  }
  .dmp-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
    flex-wrap: wrap;
  }
  .dmp-tag {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    font-family: var(--mono);
    font-size: 9.5px;
    font-weight: 700;
    letter-spacing: 0.05em;
    color: var(--gold);
  }
  .dmp-stage {
    position: relative;
    width: 100%;
    height: 132px;
    border: 1px solid var(--line-strong);
    border-radius: 1px;
    overflow: hidden;
    cursor: crosshair;
    touch-action: none;
    background: #0c0b0a;
    transition: height 140ms ease;
  }
  .dmp-wrap.is-expanded .dmp-stage {
    height: 256px;
  }
  .dmp-canvas {
    width: 100%;
    height: 100%;
    display: block;
  }
  .dmp-hint {
    position: absolute;
    bottom: 4px;
    right: 6px;
    font-family: var(--mono);
    font-size: 8.5px;
    letter-spacing: 0.05em;
    color: var(--dim);
    pointer-events: none;
  }
</style>
