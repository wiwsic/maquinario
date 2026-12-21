// ═══════════════════════════════════════════════════════════════════════════
// Biblioteca de sketches p5.js (v2.4.0 — instance mode) do Apofenia.
//
// Contém:
//   - PELICULA_RINGS (legado clássico)
//   - 11 Estudos Curados Modulares (shader-first, cada um com 10 variáveis
//     `vj.param(...)` prontas para áudio-reatividade via clique no nome ou
//     MIDI `+CC` — zero áudio hardcoded!).
// ═══════════════════════════════════════════════════════════════════════════
;(function () {
  // Helper compartilhado para campos escalares suaves (Moiré, Voronoi, Chladni)
  let _fc = null
  let _fctx = null
  let _fimg = null

  function drawScalarField(ctx, w, h, fw, fh, evalFn, contrast = 1.0) {
    if (typeof document === "undefined" || !ctx || typeof ctx.drawImage !== "function") return
    if (!_fc || _fc.width !== fw || _fc.height !== fh) {
      _fc = document.createElement("canvas")
      _fc.width = fw
      _fc.height = fh
      _fctx = _fc.getContext("2d")
      _fimg = _fctx.createImageData(fw, fh)
    }
    const d = _fimg.data
    let idx = 0
    for (let y = 0; y < fh; y++) {
      const ny = (y + 0.5) / fh
      for (let x = 0; x < fw; x++) {
        const nx = (x + 0.5) / fw
        const raw = evalFn(nx, ny)
        const v = (raw - 0.5) * contrast + 0.5
        const g = Math.max(0, Math.min(255, Math.round(v * 255)))
        d[idx++] = g
        d[idx++] = g
        d[idx++] = g
        d[idx++] = 255
      }
    }
    _fctx.putImageData(_fimg, 0, 0)
    ctx.imageSmoothingEnabled = true
    ctx.drawImage(_fc, 0, 0, w, h)
  }

  function paramFn(vj, name, opts) {
    if (vj && typeof vj.param === "function") return vj.param(name, opts)
    const fallback = typeof opts.value === "number" ? opts.value : 1
    return () => fallback
  }

  function num(fn, fallback) {
    const v = typeof fn === "function" ? Number(fn()) : Number(fn)
    return Number.isFinite(v) ? v : fallback
  }

  function makeModularSketch(extraParamsFn, drawFn) {
    return {
      create(p, api) {
        const vj = api && api.vj
        const speed = paramFn(vj, "speed", { label: "Velocidade", min: 0.0, max: 3.5, step: 0.05, value: 1.0 })
        const density = paramFn(vj, "density", { label: "Densidade", min: 0.35, max: 2.2, step: 0.05, value: 1.0 })
        const scale = paramFn(vj, "scale", { label: "Escala", min: 0.4, max: 2.0, step: 0.05, value: 1.0 })
        const contrast = paramFn(vj, "contrast", { label: "Brilho / Contraste", min: 0.3, max: 2.0, step: 0.05, value: 1.0 })
        const extras = extraParamsFn ? extraParamsFn(vj) : {}
        let simT = 0

        p.setup = () => {
          p.pixelDensity(1)
          p.createCanvas(api.width, api.height)
          p.background(5)
        }

        p.draw = () => {
          const spd = Math.max(0, num(speed, 1))
          simT += (1 / 60) * spd
          const ctx = p.drawingContext
          const w = p.width || api.width || 640
          const h = p.height || api.height || 360
          if (!ctx) {
            p.background(5)
            return
          }
          const vals = {}
          for (const key of Object.keys(extras)) {
            vals[key] = num(extras[key], 0)
          }
          drawFn(ctx, w, h, simT, {
            speed: spd,
            density: Math.max(0.25, num(density, 1)),
            scale: Math.max(0.25, num(scale, 1)),
            contrast: Math.max(0.15, num(contrast, 1)),
            ...vals,
          })
        }
      },
    }
  }

  window.P5_SKETCHES = {
    // ── Legado clássico ───────────────────────────────────────────────────────
    PELICULA_RINGS: {
      signals: [
        { name: "pulse",  source: "fft0",    gain: 1.5, smooth: 0.45, curve: "exp",    min: 0,  max: 1 },
        { name: "orbit",  source: "fft1",    gain: 1.3, smooth: 0.6,  curve: "linear", min: 0,  max: 1 },
        { name: "shards", source: "fft2",    gain: 1.4, smooth: 0.5,  curve: "linear", min: 0,  max: 1 },
        { name: "kick",   source: "beat",    gain: 1.0, smooth: 0.2,  curve: "exp",    min: 0,  max: 1 },
        { name: "energy", source: "rms",     gain: 1.2, smooth: 0.7,  curve: "linear", min: 0,  max: 1 },
        { name: "drift",  source: "lfo_sin", lfoHz: 0.16, smooth: 0.1, curve: "linear", min: -1, max: 1 },
      ],
      create(p, api) {
        let phase = 0
        const RING_COUNT = 14
        const SHARD_COUNT = 36

        p.setup = () => {
          p.pixelDensity(1)
          p.createCanvas(api.width, api.height)
          p.background(0)
        }

        p.draw = () => {
          const vj = api.vj
          const cc = api.cc
          const pulse  = vj ? vj.v("pulse")  : 0
          const orbit  = vj ? vj.v("orbit")  : 0
          const shards = vj ? vj.v("shards") : 0
          const kick   = vj ? vj.v("kick")   : 0
          const energy = vj ? vj.v("energy") : 0
          const drift  = vj ? vj.v("drift")  : 0

          const fadeAlpha = Math.max(14, Math.min(72, 46 - energy * 26))
          p.background(0, fadeAlpha)

          const w = p.width
          const h = p.height
          const baseR = Math.min(w, h) * 0.42
          const offX = (cc(36) - cc(35)) * w * 0.25
          const offY = (cc(45) - cc(46)) * h * 0.25
          const zoom = 1.0 + cc(47) * 0.8 + kick * 0.12
          const spin = 0.008 + cc(37) * 0.06 + orbit * 0.03
          phase += spin

          p.push()
          p.translate(w * 0.5 + offX, h * 0.5 + offY)
          p.scale(zoom)
          p.rotate(phase * 0.35 + drift * 0.4)
          p.noFill()

          for (let i = 0; i < RING_COUNT; i++) {
            const t = i / (RING_COUNT - 1)
            const r = baseR * (0.14 + t * 0.92) * (1 + pulse * 0.22 * Math.sin(phase * 2 + i * 0.6))
            const sw = 1.0 + (1 - t) * 2.5 + kick * 2.2
            const bright = Math.min(255, Math.round(95 + (1 - t) * 145 + energy * 45))
            p.strokeWeight(sw)
            if (i % 4 === 0 && kick > 0.25) {
              p.stroke(255, Math.round(90 + (1 - kick) * 165), Math.round(110 + (1 - kick) * 145), 210)
            } else {
              p.stroke(bright, bright, Math.min(255, bright + 18), 185)
            }
            const squeeze = 1 + 0.18 * Math.sin(phase + i * 0.5 + drift * 2) * (0.3 + orbit)
            p.ellipse(0, 0, r * 2 * squeeze, (r * 2) / squeeze)
          }

          p.strokeWeight(1.2 + shards * 2.4)
          for (let j = 0; j < SHARD_COUNT; j++) {
            const a = (j / SHARD_COUNT) * Math.PI * 2 + phase * (j % 2 === 0 ? 0.6 : -0.45)
            const inner = baseR * (0.22 + 0.18 * Math.sin(phase * 1.7 + j))
            const outer = inner + baseR * (0.12 + shards * 0.52 + kick * 0.18)
            const alpha = Math.min(240, Math.round(70 + shards * 170))
            p.stroke(230, 240, 255, alpha)
            p.line(Math.cos(a) * inner, Math.sin(a) * inner, Math.cos(a) * outer, Math.sin(a) * outer)
          }

          const sides = 3 + (Math.floor(phase * 0.5) % 4)
          const coreR = baseR * (0.12 + pulse * 0.24 + kick * 0.18)
          p.stroke(255, 255, 255, 235)
          p.strokeWeight(1.8 + kick * 3.0)
          p.beginShape()
          for (let k = 0; k < sides; k++) {
            const a = (k / sides) * Math.PI * 2 - phase * 1.4
            p.vertex(Math.cos(a) * coreR, Math.sin(a) * coreR)
          }
          p.endShape(p.CLOSE)
          p.pop()
        }
      },
    },

    // ── 01 · METABALLS LÍQUIDAS (10 variáveis) ────────────────────────────────
    METABALLS: makeModularSketch(
      vj => ({
        orbit:    paramFn(vj, "orbit",    { label: "Raio Órbita", min: 0.05, max: 0.65, step: 0.02, value: 0.34 }),
        pulse:    paramFn(vj, "pulse",    { label: "Pulso",       min: 0.0,  max: 1.0,  step: 0.02, value: 0.35 }),
        softness: paramFn(vj, "softness", { label: "Difusão",     min: 0.15, max: 0.85, step: 0.02, value: 0.45 }),
        trail:    paramFn(vj, "trail",    { label: "Rastro",      min: 0.06, max: 1.0,  step: 0.02, value: 1.0 }),
        stretch:  paramFn(vj, "stretch",  { label: "Alongamento", min: 0.5,  max: 2.2,  step: 0.05, value: 1.0 }),
        spin:     paramFn(vj, "spin",     { label: "Rotação",     min: -2.0, max: 2.0,  step: 0.05, value: 0.0 }),
      }),
      (ctx, w, h, s, p) => {
        const count = Math.max(3, Math.round(7 * p.density))
        ctx.globalCompositeOperation = "source-over"
        ctx.fillStyle = `rgba(5, 5, 7, ${Math.max(0.05, Math.min(1, p.trail))})`
        ctx.fillRect(0, 0, w, h)
        ctx.globalCompositeOperation = "lighter"
        const baseR = Math.min(w, h) * 0.28 * p.scale
        const cGain = Math.min(1, 0.82 * p.contrast)
        const midStop = Math.max(0.1, Math.min(0.9, p.softness))
        ctx.save()
        ctx.translate(w * 0.5, h * 0.5)
        if (Math.abs(p.spin) > 0.001) ctx.rotate(s * p.spin * 0.4)
        for (let i = 0; i < count; i++) {
          const a = i * 2.13 + s * (0.42 + (i % 3) * 0.14)
          const b = i * 1.47 + s * (0.31 + (i % 2) * 0.19)
          const cx = w * p.orbit * Math.sin(a) * Math.cos(b * 0.5)
          const cy = h * (p.orbit * 0.94) * Math.cos(b)
          const r = baseR * (0.72 + p.pulse * Math.sin(s * 0.8 + i * 1.9))
          ctx.save()
          ctx.translate(cx, cy)
          if (Math.abs(p.stretch - 1) > 0.02) {
            ctx.rotate(a * 0.5)
            ctx.scale(p.stretch, 1 / Math.sqrt(Math.max(0.3, p.stretch)))
          }
          const g = ctx.createRadialGradient(0, 0, 0, 0, 0, Math.max(2, r))
          g.addColorStop(0.0, `rgba(255,255,255,${cGain})`)
          g.addColorStop(midStop, `rgba(180,180,195,${Math.min(1, 0.34 * p.contrast)})`)
          g.addColorStop(1.0, "rgba(0,0,0,0)")
          ctx.fillStyle = g
          ctx.beginPath()
          ctx.arc(0, 0, Math.max(2, r), 0, Math.PI * 2)
          ctx.fill()
          ctx.restore()
        }
        ctx.restore()
        ctx.globalCompositeOperation = "source-over"
      }
    ),

    // ── 03 · PÊNDULOS DE LISSAJOUS (10 variáveis) ─────────────────────────────
    LISSAJOUS: makeModularSketch(
      vj => ({
        trail:  paramFn(vj, "trail",  { label: "Rastro",       min: 0.03, max: 0.75, step: 0.02, value: 0.22 }),
        freqX:  paramFn(vj, "freqX",  { label: "Harmônica X",  min: 1,    max: 8,    step: 0.25, value: 2.0 }),
        freqY:  paramFn(vj, "freqY",  { label: "Harmônica Y",  min: 1,    max: 8,    step: 0.25, value: 3.0 }),
        stroke: paramFn(vj, "stroke", { label: "Espessura",    min: 0.3,  max: 3.0,  step: 0.05, value: 1.0 }),
        morph:  paramFn(vj, "morph",  { label: "Distorção",    min: 0.0,  max: 1.0,  step: 0.02, value: 0.25 }),
        spin:   paramFn(vj, "spin",   { label: "Rotação",      min: -2.0, max: 2.0,  step: 0.05, value: 0.0 }),
      }),
      (ctx, w, h, s, p) => {
        ctx.fillStyle = `rgba(6, 6, 8, ${Math.max(0.02, Math.min(1, p.trail))})`
        ctx.fillRect(0, 0, w, h)
        const ribbons = Math.max(2, Math.round(4 * p.density))
        const segs = 128
        const rx = w * 0.38 * p.scale
        const ry = h * 0.36 * p.scale
        ctx.save()
        ctx.translate(w * 0.5, h * 0.5)
        if (Math.abs(p.spin) > 0.001) ctx.rotate(s * p.spin * 0.35)
        ctx.lineCap = "round"
        for (let r = 0; r < ribbons; r++) {
          const fx = Math.max(0.5, p.freqX + (r % 3))
          const fy = Math.max(0.5, p.freqY + ((r + 1) % 3))
          const ph = s * (0.45 + r * 0.12) + r * 1.4
          for (const [lw, alpha] of [
            [18 * p.scale * p.stroke, Math.min(1, 0.12 * p.contrast)],
            [7 * p.scale * p.stroke,  Math.min(1, 0.35 * p.contrast)],
            [2.2 * p.stroke,          Math.min(1, 0.92 * p.contrast)],
          ]) {
            ctx.strokeStyle = `rgba(245, 242, 236, ${alpha})`
            ctx.lineWidth = Math.max(0.5, lw)
            ctx.beginPath()
            for (let i = 0; i <= segs; i++) {
              const u = (i / segs) * Math.PI * 2
              const mod = 0.75 + p.morph * Math.sin(s * 0.4 + r + u * 2)
              const x = Math.sin(u * fx + ph) * rx * mod
              const y = Math.cos(u * fy + ph * 0.7) * ry * (1 + p.morph * 0.25 * Math.cos(u * 3 - s))
              if (i === 0) ctx.moveTo(x, y)
              else ctx.lineTo(x, y)
            }
            ctx.stroke()
          }
        }
        ctx.restore()
      }
    ),

    // ── 04 · MONÓLITOS BRUTALISTAS (ADAPTADO: Destruição & Reconstrução · 10 variáveis)
    MONOLITHS: makeModularSketch(
      vj => ({
        fracture: paramFn(vj, "fracture", { label: "Destruição",   min: 0.0,  max: 1.8, step: 0.02, value: 0.85 }),
        cycle:    paramFn(vj, "cycle",    { label: "Ciclo Ruína",  min: 0.0,  max: 2.5, step: 0.05, value: 0.55 }),
        blocks:   paramFn(vj, "blocks",   { label: "Subdivisão",   min: 2,    max: 9,   step: 1,    value: 6 }),
        scatter:  paramFn(vj, "scatter",  { label: "Dispersão",    min: 0.2,  max: 2.2, step: 0.05, value: 0.85 }),
        tumble:   paramFn(vj, "tumble",   { label: "Giro Blocos",  min: 0.0,  max: 6.0, step: 0.1,  value: 3.4 }),
        sway:     paramFn(vj, "sway",     { label: "Oscilação",    min: 0.0,  max: 1.2, step: 0.02, value: 0.35 }),
      }),
      (ctx, w, h, s, p) => {
        ctx.fillStyle = "#070709"
        ctx.fillRect(0, 0, w, h)
        const n = Math.max(2, Math.round(5 * p.density))
        const subRows = Math.max(2, Math.min(10, Math.round(p.blocks)))
        const subCols = Math.max(2, Math.min(5, Math.round(subRows * 0.5)))

        for (let i = 0; i < n; i++) {
          const k = i / Math.max(1, n - 1)
          const cx = w * (0.16 + 0.68 * k) + Math.sin(s * 0.3 + i * 2.1) * w * 0.05 * (0.5 + p.sway)
          const cy = h * 0.5 + Math.cos(s * 0.26 + i * 1.7) * h * 0.14 * (0.5 + p.sway)
          const bw = w * (0.11 + (i % 3) * 0.04) * p.scale
          const bh = h * (0.46 + (i % 2) * 0.22) * p.scale
          const baseAng = Math.sin(s * 0.22 + i * 1.25) * p.sway + (i % 2 === 0 ? 0.1 : -0.1)

          const rawWave = p.cycle <= 0.01 ? 1.0 : 0.5 - 0.5 * Math.cos(s * p.cycle + i * 1.35)
          const shatter = Math.pow(rawWave, 1.65) * p.fracture

          const cellW = bw / subCols
          const cellH = bh / subRows

          ctx.save()
          ctx.translate(cx, cy)
          ctx.rotate(baseAng)

          for (let r = 0; r < subRows; r++) {
            for (let c = 0; c < subCols; c++) {
              const seed = i * 31.7 + r * 7.3 + c * 13.1
              const h1 = Math.sin(seed * 12.9898) * 43758.5453
              const rnd1 = h1 - Math.floor(h1)
              const h2 = Math.sin((seed + 4.2) * 78.233) * 19341.123
              const rnd2 = h2 - Math.floor(h2)

              const lx = -bw * 0.5 + (c + 0.5) * cellW
              const ly = -bh * 0.5 + (r + 0.5) * cellH

              const dirX = lx / (bw * 0.5 || 1) + (rnd1 - 0.5) * 1.4
              const dirY = ly / (bh * 0.5 || 1) + (rnd2 - 0.5) * 1.2
              const localShatter = Math.max(0, Math.min(2.0, shatter * (0.55 + rnd1 * 0.9)))
              const ox = lx + dirX * bw * p.scatter * localShatter
              const oy = ly + dirY * bh * (0.42 * p.scatter) * localShatter
              const rot = (rnd2 - 0.5) * p.tumble * localShatter
              const pieceScale = Math.max(0.16, 1 - localShatter * 0.35)
              const alpha = Math.max(0.15, Math.min(1, (1 - localShatter * 0.38) * p.contrast))

              ctx.save()
              ctx.translate(ox, oy)
              ctx.rotate(rot)
              ctx.scale(pieceScale, pieceScale)

              const hi = Math.min(255, Math.round((155 + k * 90) * (0.75 + 0.25 * (1 - r / subRows)) * p.contrast))
              const lo = Math.min(255, Math.round(hi * 0.34))
              const g = ctx.createLinearGradient(-cellW * 0.5, -cellH * 0.5, cellW * 0.5, cellH * 0.5)
              g.addColorStop(0, `rgba(${hi},${hi},${hi},${alpha})`)
              g.addColorStop(1, `rgba(${lo},${lo},${Math.min(255, lo + 8)},${alpha})`)
              ctx.fillStyle = g
              const gap = localShatter > 0.04 ? 1.2 : -0.4
              ctx.fillRect(-cellW * 0.5 + gap * 0.5, -cellH * 0.5 + gap * 0.5, cellW - gap, cellH - gap)
              if (localShatter > 0.08) {
                ctx.strokeStyle = `rgba(255,255,255,${Math.min(1, 0.55 * alpha)})`
                ctx.lineWidth = 1
                ctx.strokeRect(-cellW * 0.5 + gap * 0.5, -cellH * 0.5 + gap * 0.5, cellW - gap, cellH - gap)
              }
              ctx.restore()
            }
          }

          if (shatter < 0.22) {
            ctx.strokeStyle = `rgba(255,255,255,${Math.min(1, (1 - shatter / 0.22) * 0.72 * p.contrast)})`
            ctx.lineWidth = 1.6
            ctx.strokeRect(-bw * 0.5, -bh * 0.5, bw, bh)
          }
          ctx.restore()
        }
      }
    ),

    // ── 05 · INTERFERÊNCIA MOIRÉ (10 variáveis) ───────────────────────────────
    MOIRE_WAVES: makeModularSketch(
      vj => ({
        freq:      paramFn(vj, "freq",      { label: "Frequência",   min: 8,    max: 64,   step: 1,    value: 26 }),
        orbit:     paramFn(vj, "orbit",     { label: "Abertura Focos", min: 0.02, max: 0.5, step: 0.02, value: 0.26 }),
        waveSpeed: paramFn(vj, "waveSpeed", { label: "Fluxo Onda",   min: -5.0, max: 5.0,  step: 0.1,  value: 2.0 }),
        warp:      paramFn(vj, "warp",      { label: "Turbulência",  min: 0.0,  max: 2.0,  step: 0.05, value: 0.0 }),
        sharpness: paramFn(vj, "sharpness", { label: "Nitidez",      min: 0.4,  max: 3.0,  step: 0.05, value: 1.0 }),
        sources:   paramFn(vj, "sources",   { label: "Focos (2–4)",  min: 2,    max: 4,    step: 1,    value: 3 }),
      }),
      (ctx, w, h, s, p) => {
        const freq = p.freq * p.density * p.scale
        const nSrc = Math.max(2, Math.min(4, Math.round(p.sources)))
        const pts = [
          [0.5 + p.orbit * Math.cos(s * 0.45),       0.5 + p.orbit * 0.92 * Math.sin(s * 0.38),       -1.1],
          [0.5 + p.orbit * 1.08 * Math.cos(s * 0.33 + 2.2), 0.5 + p.orbit * Math.sin(s * 0.51 + 1.4), -0.9],
          [0.5 + p.orbit * 0.78 * Math.sin(s * 0.29 + 4.1), 0.5 + p.orbit * 0.85 * Math.cos(s * 0.42 + 3.0), 0.75],
          [0.5 + p.orbit * 0.9 * Math.cos(s * 0.52 + 5.1),  0.5 + p.orbit * 0.8 * Math.sin(s * 0.31 + 0.6),  -0.65],
        ]
        const aspect = w / Math.max(1, h)
        drawScalarField(ctx, w, h, 112, 63, (nx, ny) => {
          const wx = p.warp > 0.01 ? nx + Math.sin(ny * 7 + s) * 0.04 * p.warp : nx
          const wy = p.warp > 0.01 ? ny + Math.cos(nx * 7 - s) * 0.04 * p.warp : ny
          let sum = 0
          for (let i = 0; i < nSrc; i++) {
            const d = Math.hypot((wx - pts[i][0]) * aspect, wy - pts[i][1])
            sum += Math.sin(d * freq * (i === 2 ? 0.8 : 1.0) + s * p.waveSpeed * pts[i][2])
          }
          const v = sum / nSrc
          return 0.5 + 0.5 * Math.tanh(v * p.sharpness)
        }, p.contrast)
      }
    ),

    // ── 06 · ESPIRAL FILOTAXIA (10 variáveis) ─────────────────────────────────
    PHYLLOTAXIS: makeModularSketch(
      vj => ({
        divergence: paramFn(vj, "divergence", { label: "Ângulo Ouro",  min: 2.0,  max: 2.8,  step: 0.005, value: 2.40 }),
        pulse:      paramFn(vj, "pulse",      { label: "Pulso Radial", min: 0.0,  max: 1.0,  step: 0.02,  value: 0.45 }),
        dotSize:    paramFn(vj, "dotSize",    { label: "Tam. Pontos",  min: 0.3,  max: 2.6,  step: 0.05,  value: 1.0 }),
        twist:      paramFn(vj, "twist",      { label: "Torção",       min: 0.0,  max: 2.5,  step: 0.05,  value: 0.3 }),
        trail:      paramFn(vj, "trail",      { label: "Rastro",       min: 0.06, max: 1.0,  step: 0.02,  value: 1.0 }),
        spin:       paramFn(vj, "spin",       { label: "Rotação",      min: -2.0, max: 2.0,  step: 0.05,  value: 0.35 }),
      }),
      (ctx, w, h, s, p) => {
        ctx.fillStyle = `rgba(5, 5, 7, ${Math.max(0.05, Math.min(1, p.trail))})`
        ctx.fillRect(0, 0, w, h)
        const n = Math.max(24, Math.round(72 * p.density))
        const ga = p.divergence
        const maxR = Math.min(w, h) * 0.46 * p.scale
        ctx.globalCompositeOperation = "lighter"
        for (let i = 1; i <= n; i++) {
          const frac = i / n
          const r = Math.sqrt(frac) * maxR
          const ang = i * ga + s * p.spin + Math.sin(s * 0.5 + frac * 4) * p.twist
          const x = w * 0.5 + Math.cos(ang) * r
          const y = h * 0.5 + Math.sin(ang) * r
          const pulse = Math.max(0.15, (1 - p.pulse * 0.5) + p.pulse * 0.5 * Math.sin(s * 1.8 - frac * 9.0))
          const rad = (5 + frac * 18 * p.scale) * pulse * p.dotSize
          const g = ctx.createRadialGradient(x, y, 0, x, y, Math.max(1.5, rad * 1.8))
          g.addColorStop(0, `rgba(255,255,255,${Math.min(1, 0.88 * pulse * p.contrast)})`)
          g.addColorStop(0.5, `rgba(195,195,210,${Math.min(1, 0.32 * pulse * p.contrast)})`)
          g.addColorStop(1, "rgba(0,0,0,0)")
          ctx.fillStyle = g
          ctx.beginPath()
          ctx.arc(x, y, Math.max(1.5, rad * 1.8), 0, Math.PI * 2)
          ctx.fill()
        }
        ctx.globalCompositeOperation = "source-over"
      }
    ),

    // ── 07 · CORTINAS SLIT-SCAN (10 variáveis) ────────────────────────────────
    SLIT_CURTAINS: makeModularSketch(
      vj => ({
        width:   paramFn(vj, "width",   { label: "Largura Feixe", min: 0.25, max: 2.5, step: 0.05, value: 1.0 }),
        tilt:    paramFn(vj, "tilt",    { label: "Inclinação",    min: 0.0,  max: 1.2, step: 0.02, value: 0.22 }),
        shimmer: paramFn(vj, "shimmer", { label: "Cintilação",    min: 0.0,  max: 3.0, step: 0.05, value: 1.0 }),
        drift:   paramFn(vj, "drift",   { label: "Fluxo Lateral", min: -2.0, max: 2.0, step: 0.05, value: 1.0 }),
        trail:   paramFn(vj, "trail",   { label: "Rastro",        min: 0.06, max: 1.0, step: 0.02, value: 1.0 }),
        angle:   paramFn(vj, "angle",   { label: "Rotação Geral", min: -1.6, max: 1.6, step: 0.05, value: 0.0 }),
      }),
      (ctx, w, h, s, p) => {
        ctx.fillStyle = `rgba(5, 5, 7, ${Math.max(0.05, Math.min(1, p.trail))})`
        ctx.fillRect(0, 0, w, h)
        const count = Math.max(3, Math.round(9 * p.density))
        ctx.save()
        ctx.translate(w * 0.5, h * 0.5)
        if (Math.abs(p.angle) > 0.001) ctx.rotate(p.angle)
        ctx.translate(-w * 0.5, -h * 0.5)
        ctx.globalCompositeOperation = "lighter"
        for (let i = 0; i < count; i++) {
          const raw = (i / count) + s * p.drift * (0.09 + (i % 3) * 0.04)
          const u = (((raw % 1.4) + 1.4) % 1.4) - 0.2
          const cx = u * w
          const bw = w * (0.06 + 0.08 * Math.abs(Math.sin(s * 0.5 + i * 1.7))) * p.scale * p.width
          const tilt = Math.sin(s * 0.3 + i) * p.tilt
          const alpha = Math.max(0.08, Math.min(1, (0.55 + 0.35 * Math.sin(s * p.shimmer + i * 2)) * p.contrast))
          ctx.save()
          ctx.translate(cx, h * 0.5)
          ctx.rotate(tilt)
          const g = ctx.createLinearGradient(-bw, 0, bw, 0)
          g.addColorStop(0, "rgba(0,0,0,0)")
          g.addColorStop(0.5, `rgba(245,242,235,${alpha})`)
          g.addColorStop(1, "rgba(0,0,0,0)")
          ctx.fillStyle = g
          ctx.fillRect(-bw, -h * 0.85, bw * 2, h * 1.7)
          ctx.restore()
        }
        ctx.globalCompositeOperation = "source-over"
        ctx.restore()
      }
    ),

    // ── 08 · CÉLULAS DE VORONOI (10 variáveis) ────────────────────────────────
    VORONOI_CELLS: makeModularSketch(
      vj => ({
        ridge:     paramFn(vj, "ridge",     { label: "Arestas",    min: 0.0, max: 1.6, step: 0.05, value: 0.68 }),
        dome:      paramFn(vj, "dome",      { label: "Núcleos",    min: 0.0, max: 1.6, step: 0.05, value: 0.42 }),
        orbit:     paramFn(vj, "orbit",     { label: "Amplitude",  min: 0.1, max: 0.65, step: 0.02, value: 0.44 }),
        jitter:    paramFn(vj, "jitter",    { label: "Caos",       min: 0.0, max: 1.5, step: 0.05, value: 0.0 }),
        invert:    paramFn(vj, "invert",    { label: "Inverter",   min: 0.0, max: 1.0, step: 0.05, value: 0.0 }),
        sharpness: paramFn(vj, "sharpness", { label: "Nitidez",    min: 0.4, max: 2.5, step: 0.05, value: 1.0 }),
      }),
      (ctx, w, h, s, p) => {
        const aspect = w / Math.max(1, h)
        const n = Math.max(4, Math.round(12 * p.density))
        const pts = []
        for (let i = 0; i < n; i++) {
          const jx = p.jitter > 0.01 ? Math.sin(s * 2.1 + i * 7.1) * 0.08 * p.jitter : 0
          const jy = p.jitter > 0.01 ? Math.cos(s * 1.9 + i * 5.3) * 0.08 * p.jitter : 0
          pts.push([
            (0.5 + p.orbit * Math.sin(s * (0.31 + (i % 4) * 0.09) + i * 2.39) + jx) * aspect,
            0.5 + p.orbit * Math.cos(s * (0.27 + (i % 3) * 0.11) + i * 1.73) + jy,
          ])
        }
        const gain = (2.6 * p.sharpness) / Math.max(0.35, p.scale)
        drawScalarField(ctx, w, h, 96, 54, (nx, ny) => {
          const px = nx * aspect
          let d1 = 99, d2 = 99
          for (let i = 0; i < n; i++) {
            const d = Math.hypot(px - pts[i][0], ny - pts[i][1])
            if (d < d1) { d2 = d1; d1 = d }
            else if (d < d2) { d2 = d }
          }
          const ridge = Math.min(1, (d2 - d1) * gain * 1.4)
          const dome = Math.max(0, 1 - d1 * gain * 0.85)
          const raw = Math.max(0, Math.min(1, ridge * p.ridge + dome * p.dome))
          return raw * (1 - p.invert) + (1 - raw) * p.invert
        }, p.contrast)
      }
    ),

    // ── 11 · TÚNEL PERSPECTIVA 3D (10 variáveis) ──────────────────────────────
    PERSPECTIVE_TUNNEL: makeModularSketch(
      vj => ({
        twist:  paramFn(vj, "twist",  { label: "Torção",       min: 0.0, max: 2.5, step: 0.05, value: 0.55 }),
        depth:  paramFn(vj, "depth",  { label: "Perspectiva",  min: 1.0, max: 3.6, step: 0.05, value: 2.1 }),
        stroke: paramFn(vj, "stroke", { label: "Espessura",    min: 0.3, max: 3.0, step: 0.05, value: 1.0 }),
        wander: paramFn(vj, "wander", { label: "Deriva Foco",  min: 0.0, max: 0.4, step: 0.02, value: 0.16 }),
        sides:  paramFn(vj, "sides",  { label: "Lados (3–8)",  min: 3,   max: 8,   step: 1,    value: 4 }),
        trail:  paramFn(vj, "trail",  { label: "Rastro",       min: 0.06, max: 1.0, step: 0.02, value: 1.0 }),
      }),
      (ctx, w, h, s, p) => {
        ctx.fillStyle = `rgba(5, 5, 7, ${Math.max(0.05, Math.min(1, p.trail))})`
        ctx.fillRect(0, 0, w, h)
        const count = Math.max(6, Math.round(14 * p.density))
        const vx = w * (0.5 + p.wander * Math.sin(s * 0.45))
        const vy = h * (0.5 + p.wander * 0.88 * Math.cos(s * 0.36))
        const sides = Math.max(3, Math.min(8, Math.round(p.sides)))
        for (let i = 0; i < count; i++) {
          const z = (((i / count + s * 0.22) % 1) + 1) % 1
          const persp = Math.pow(z, p.depth)
          const rw = w * 1.15 * persp * p.scale
          const rh = h * 1.15 * persp * p.scale
          const cx = vx + (w * 0.5 - vx) * persp
          const cy = vy + (h * 0.5 - vy) * persp
          const ang = (1 - z) * Math.sin(s * 0.35) * p.twist
          const alpha = Math.min(1, Math.sin(z * Math.PI) * 0.92 * p.contrast)
          ctx.save()
          ctx.translate(cx, cy)
          ctx.rotate(ang)
          ctx.strokeStyle = `rgba(245,242,235,${alpha})`
          ctx.lineWidth = Math.max(0.8, (1.5 + persp * 11) * p.scale * p.stroke)
          if (sides === 4) {
            ctx.strokeRect(-rw * 0.5, -rh * 0.5, rw, rh)
          } else {
            const rx = rw * 0.58
            const ry = rh * 0.58
            ctx.beginPath()
            for (let k = 0; k <= sides; k++) {
              const a = (k / sides) * Math.PI * 2 - Math.PI * 0.5
              const px = Math.cos(a) * rx
              const py = Math.sin(a) * ry
              if (k === 0) ctx.moveTo(px, py)
              else ctx.lineTo(px, py)
            }
            ctx.stroke()
          }
          ctx.restore()
        }
      }
    ),

    // ── 13 · ENXAME MAGNÉTICO (10 variáveis) ──────────────────────────────────
    MAGNETIC_SWARM: makeModularSketch(
      vj => ({
        trail:    paramFn(vj, "trail",    { label: "Rastro",      min: 0.04, max: 0.85, step: 0.02, value: 0.26 }),
        spread:   paramFn(vj, "spread",   { label: "Abertura",    min: 0.15, max: 0.65, step: 0.02, value: 0.36 }),
        curl:     paramFn(vj, "curl",     { label: "Curvatura",   min: 0.0,  max: 2.5,  step: 0.05, value: 1.0 }),
        stretch:  paramFn(vj, "stretch",  { label: "Comprimento", min: 0.5,  max: 3.8,  step: 0.05, value: 1.9 }),
        dotSize:  paramFn(vj, "dotSize",  { label: "Espessura",   min: 0.35, max: 2.4,  step: 0.05, value: 1.0 }),
        harmonic: paramFn(vj, "harmonic", { label: "Harmônica",   min: 1.0,  max: 5.0,  step: 0.25, value: 2.0 }),
      }),
      (ctx, w, h, s, p) => {
        ctx.fillStyle = `rgba(5, 5, 7, ${Math.max(0.03, Math.min(1, p.trail))})`
        ctx.fillRect(0, 0, w, h)
        const count = Math.max(16, Math.round(48 * p.density))
        ctx.globalCompositeOperation = "lighter"
        for (let i = 0; i < count; i++) {
          const ph = (i / count) * Math.PI * 2
          const speedMul = 0.6 + (i % 5) * 0.14
          const u = s * speedMul + ph
          const sp = 0.72 + 0.28 * Math.sin(i * 3.1 + s * 0.4)
          const x = w * (0.5 + p.spread * Math.sin(u) * sp * p.scale)
          const y = h * (0.5 + (p.spread * 0.89) * Math.sin(u * p.harmonic + Math.cos(ph) * p.curl) * sp * p.scale)
          const dx = Math.cos(u) * p.spread
          const dy = Math.cos(u * p.harmonic + Math.cos(ph) * p.curl) * p.spread * p.harmonic
          const ang = Math.atan2(dy, dx)
          const rad = (7 + (i % 4) * 5) * p.scale * p.dotSize
          ctx.save()
          ctx.translate(x, y)
          ctx.rotate(ang)
          const g = ctx.createRadialGradient(0, 0, 0, 0, 0, Math.max(1.5, rad * 1.8))
          g.addColorStop(0, `rgba(255,255,255,${Math.min(1, 0.85 * p.contrast)})`)
          g.addColorStop(0.5, `rgba(180,185,205,${Math.min(1, 0.28 * p.contrast)})`)
          g.addColorStop(1, "rgba(0,0,0,0)")
          ctx.fillStyle = g
          ctx.scale(p.stretch, 0.75)
          ctx.beginPath()
          ctx.arc(0, 0, Math.max(1.5, rad * 1.6), 0, Math.PI * 2)
          ctx.fill()
          ctx.restore()
        }
        ctx.globalCompositeOperation = "source-over"
      }
    ),

    // ── 14 · DOBRAS DE ORIGAMI (10 variáveis) ─────────────────────────────────
    ORIGAMI_FACETS: makeModularSketch(
      vj => ({
        fold:     paramFn(vj, "fold",     { label: "Amplitude Dobra", min: 0.0, max: 0.75, step: 0.02, value: 0.34 }),
        lightAng: paramFn(vj, "lightAng", { label: "Ângulo Luz",      min: 0.0, max: 6.28, step: 0.05, value: 0.0 }),
        lightSpd: paramFn(vj, "lightSpd", { label: "Giro Luz",        min: 0.0, max: 2.5,  step: 0.05, value: 0.55 }),
        relief:   paramFn(vj, "relief",   { label: "Relevo",          min: 0.2, max: 2.4,  step: 0.05, value: 0.85 }),
        wire:     paramFn(vj, "wire",     { label: "Contorno",        min: 0.0, max: 1.0,  step: 0.05, value: 0.0 }),
        chaos:    paramFn(vj, "chaos",    { label: "Assimetria",      min: 0.2, max: 2.5,  step: 0.05, value: 1.0 }),
      }),
      (ctx, w, h, s, p) => {
        ctx.fillStyle = "#060608"
        ctx.fillRect(0, 0, w, h)
        const cols = Math.max(3, Math.round(6 * p.density))
        const rows = Math.max(2, Math.round(4 * p.density))
        const grid = []
        for (let r = 0; r <= rows; r++) {
          const row = []
          for (let c = 0; c <= cols; c++) {
            const edge = r === 0 || r === rows || c === 0 || c === cols
            const jx = edge ? 0 : Math.sin(s * 0.7 + r * 2.1 * p.chaos + c * 1.7) * (w / cols) * p.fold * p.scale
            const jy = edge ? 0 : Math.cos(s * 0.6 + r * 1.5 + c * 2.4 * p.chaos) * (h / rows) * p.fold * p.scale
            row.push([(c / cols) * w + jx, (r / rows) * h + jy])
          }
          grid.push(row)
        }
        const lx = Math.cos(s * p.lightSpd + p.lightAng)
        const ly = Math.sin(s * p.lightSpd * 0.87 + p.lightAng)
        const drawTri = (a, b, c) => {
          const mx = (a[0] + b[0] + c[0]) / 3 / w - 0.5
          const my = (a[1] + b[1] + c[1]) / 3 / h - 0.5
          const nx = (b[1] - a[1]) * 0.015 + mx
          const ny = (c[0] - a[0]) * 0.015 + my
          const rawShade = 0.5 + (nx * lx + ny * ly) * p.relief
          const shade = Math.max(0.04, Math.min(1, (rawShade - 0.5) * p.contrast + 0.5))
          const v = Math.round(shade * 245)
          ctx.fillStyle = `rgb(${v},${v},${v})`
          ctx.beginPath()
          ctx.moveTo(a[0], a[1])
          ctx.lineTo(b[0], b[1])
          ctx.lineTo(c[0], c[1])
          ctx.closePath()
          ctx.fill()
          if (p.wire > 0.03) {
            ctx.strokeStyle = `rgba(255,255,255,${Math.min(1, p.wire * 0.85)})`
            ctx.lineWidth = 0.8 + p.wire * 1.4
            ctx.stroke()
          }
        }
        for (let r = 0; r < rows; r++) {
          for (let c = 0; c < cols; c++) {
            drawTri(grid[r][c], grid[r][c + 1], grid[r + 1][c + 1])
            drawTri(grid[r][c], grid[r + 1][c + 1], grid[r + 1][c])
          }
        }
      }
    ),

    // ── 15 · PLACA DE CHLADNI (10 variáveis) ──────────────────────────────────
    CHLADNI_PLATE: makeModularSketch(
      vj => ({
        modeN:     paramFn(vj, "modeN",     { label: "Modo N",      min: 1.0, max: 9.0, step: 0.1,  value: 2.5 }),
        modeM:     paramFn(vj, "modeM",     { label: "Modo M",      min: 1.0, max: 9.0, step: 0.1,  value: 4.5 }),
        morph:     paramFn(vj, "morph",     { label: "Auto-Morph",  min: 0.0, max: 1.0, step: 0.05, value: 0.85 }),
        sharpness: paramFn(vj, "sharpness", { label: "Linha Nodal", min: 1.0, max: 9.0, step: 0.1,  value: 3.8 }),
        warp:      paramFn(vj, "warp",      { label: "Distorção",   min: 0.0, max: 1.5, step: 0.05, value: 0.0 }),
        spin:      paramFn(vj, "spin",      { label: "Rotação",     min: -2.0, max: 2.0, step: 0.05, value: 0.0 }),
      }),
      (ctx, w, h, s, p) => {
        const st = s * 0.35
        const pairs = [[2, 3], [3, 5], [2, 5], [4, 5], [3, 7], [1, 4]]
        const idx = Math.floor(st) % pairs.length
        const next = (idx + 1) % pairs.length
        const f = st - Math.floor(st)
        const sm = f * f * (3 - 2 * f)
        const autoN = pairs[idx][0] * (1 - sm) + pairs[next][0] * sm
        const autoM = pairs[idx][1] * (1 - sm) + pairs[next][1] * sm
        const n = (p.modeN * (1 - p.morph) + autoN * p.morph) * p.density
        const m = (p.modeM * (1 - p.morph) + autoM * p.morph) * p.density
        const PI = Math.PI * Math.max(0.4, p.scale)
        const ang = s * p.spin * 0.35
        const ca = Math.cos(ang)
        const sa = Math.sin(ang)
        const aspect = w / Math.max(1, h)
        drawScalarField(ctx, w, h, 112, 63, (nx, ny) => {
          const rx = (nx - 0.5) * aspect
          const ry = ny - 0.5
          let x = rx * ca - ry * sa
          let y = rx * sa + ry * ca
          if (p.warp > 0.01) {
            x += Math.sin(y * 6 + s) * 0.08 * p.warp
            y += Math.cos(x * 6 - s) * 0.08 * p.warp
          }
          const val = Math.cos(n * PI * x) * Math.cos(m * PI * y) - Math.cos(m * PI * x) * Math.cos(n * PI * y)
          const nodal = Math.exp(-Math.abs(val) * p.sharpness)
          const body = 0.5 + 0.5 * Math.sin(val * 1.4)
          return Math.min(1, nodal * 0.82 + body * 0.28)
        }, p.contrast)
      }
    ),
  }

  // ═════════════════════════════════════════════════════════════════════════
  // CURADORIA OPENPROCESSING · 16 SKETCHES p5.js APROVADOS (8 PARÂMETROS CADA)
  // Prontos para Cockpit, Virtual MIDI (CENA / SCRIPT), XY Morph A·B·C·D e Post-FX.
  // ═════════════════════════════════════════════════════════════════════════
  function makeRng(seed) {
    let s = (Math.floor(seed) || 1337) >>> 0
    return () => {
      s = (s + 0x6d2b79f5) >>> 0
      let t = Math.imul(s ^ (s >>> 15), 1 | s)
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296
    }
  }

  function hash2(ix, iy) {
    const h = Math.sin(ix * 127.1 + iy * 311.7) * 43758.5453123
    return h - Math.floor(h)
  }

  function noise2(x, y) {
    const ix = Math.floor(x), iy = Math.floor(y)
    const fx = x - ix, fy = y - iy
    const ux = fx * fx * (3 - 2 * fx)
    const uy = fy * fy * (3 - 2 * fy)
    const a = hash2(ix, iy), b = hash2(ix + 1, iy)
    const c = hash2(ix, iy + 1), d = hash2(ix + 1, iy + 1)
    return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy
  }

  function makeOpSketch(paramDefs, buildStateFn) {
    return {
      create(p, api) {
        const vj = api && api.vj
        const readers = {}
        for (const [k, cfg] of Object.entries(paramDefs)) {
          readers[k] = paramFn(vj, k, cfg)
        }
        const readAll = () => {
          const out = {}
          for (const [k, cfg] of Object.entries(paramDefs)) {
            out[k] = num(readers[k], cfg.value)
          }
          return out
        }
        let st = null
        let lastW = 0, lastH = 0, lastSeed = -1
        let simT = 0

        p.setup = () => {
          p.pixelDensity(1)
          p.createCanvas(api.width, api.height)
          p.background(12)
        }

        p.draw = () => {
          const ctx = p.drawingContext
          const w = Math.max(64, p.width || api.width || 640)
          const h = Math.max(64, p.height || api.height || 360)
          if (!ctx) { p.background(12); return }
          const v = readAll()
          const spd = Math.max(0, v.speed ?? 0.85)
          const seedVal = Math.round(v.seed ?? 1)
          if (!st || w !== lastW || h !== lastH || seedVal !== lastSeed) {
            lastW = w; lastH = h; lastSeed = seedVal
            st = buildStateFn(w, h, seedVal, v, ctx)
          }
          simT += (1 / 60) * spd
          if (st && typeof st.draw === "function") {
            ctx.save()
            st.draw(ctx, w, h, spd, simT, v, api)
            ctx.restore()
          }
        }
      },
    }
  }

  Object.assign(window.P5_SKETCHES, {
    // ── 01 · SUBSTRATO DE FISSURAS (Jared Tarbell) ──────────────────────────
    OP_01_SUBSTRATE: makeOpSketch(
      {
        speed:  { label: "Velocidade",    min: 0,    max: 3.0,  step: 0.05, value: 0.85 },
        dens:   { label: "Densidade",     min: 0.3,  max: 2.5,  step: 0.05, value: 1.0 },
        hatch:  { label: "Hachura",       min: 0.0,  max: 1.5,  step: 0.05, value: 0.8 },
        spread: { label: "Larg. Hachura", min: 4,    max: 48,   step: 1,    value: 18 },
        stroke: { label: "Espessura",     min: 0.5,  max: 3.2,  step: 0.1,  value: 1.2 },
        accent: { label: "Cor Acento",    min: 0.0,  max: 1.0,  step: 0.05, value: 0.7 },
        invert: { label: "Escuro/Papel",  min: 0.0,  max: 1.0,  step: 1,    value: 0 },
        seed:   { label: "Seed",          min: 1,    max: 32,   step: 1,    value: 3 },
      },
      (w, h, seed, initV) => {
        const rng = makeRng(seed * 911 + 17)
        const step = 2
        const gw = Math.max(60, Math.floor(w / step))
        const gh = Math.max(40, Math.floor(h / step))
        const grid = new Float32Array(gw * gh).fill(-1)
        const palette = [[24, 22, 20], [217, 75, 43], [43, 92, 230], [186, 134, 34]]
        let cracks = [], ticks = 0, initialized = false, lastInv = -1

        const spawnRand = () => {
          const angles = [0, 90, 45, 135]
          cracks.push({
            x: gw * (0.1 + rng() * 0.8),
            y: gh * (0.1 + rng() * 0.8),
            t: angles[Math.floor(rng() * 4)] + (rng() - 0.5) * 10,
            col: palette[Math.floor(rng() * palette.length)],
            sand: 0.4 + rng() * 0.6,
          })
        }
        const spawnHit = accProb => {
          for (let tries = 0; tries < 60; tries++) {
            const gx = 2 + Math.floor(rng() * (gw - 4))
            const gy = 2 + Math.floor(rng() * (gh - 4))
            const ang = grid[gy * gw + gx]
            if (ang >= 0) {
              const dir = rng() < 0.5 ? 90 : -90
              const col = rng() < 0.25 * accProb ? palette[1] : (rng() < 0.14 * accProb ? palette[2] : palette[0])
              cracks.push({ x: gx, y: gy, t: (ang + dir + (rng() - 0.5) * 6 + 360) % 360, col, sand: 0.35 + rng() * 0.65 })
              return
            }
          }
          spawnRand()
        }
        const resetCanvas = (ctx, inv) => {
          grid.fill(-1); cracks = []; ticks = 0
          ctx.fillStyle = inv ? "#100f0e" : "#f2ece1"
          ctx.fillRect(0, 0, w, h)
          for (let i = 0; i < 6; i++) spawnRand()
          lastInv = inv ? 1 : 0
          initialized = true
        }
        return {
          draw(ctx, _w, _h, spd, _t, v) {
            const inv = v.invert >= 0.5
            if (!initialized || (inv ? 1 : 0) !== lastInv) resetCanvas(ctx, inv)
            if (spd <= 0.001) return
            const maxC = Math.max(4, Math.floor(16 * v.dens))
            const steps = Math.max(1, Math.round(3 * spd))
            for (let s = 0; s < steps; s++) {
              ticks++
              if (ticks > 980) { resetCanvas(ctx, inv); return }
              while (cracks.length < maxC) spawnHit(v.accent)
              for (let i = cracks.length - 1; i >= 0; i--) {
                const c = cracks[i]
                const rad = (c.t * Math.PI) / 180
                c.x += Math.cos(rad) * 0.85
                c.y += Math.sin(rad) * 0.85
                const gx = Math.floor(c.x), gy = Math.floor(c.y)
                if (gx < 1 || gx >= gw - 1 || gy < 1 || gy >= gh - 1) { cracks.splice(i, 1); continue }
                const idx = gy * gw + gx
                const hit = grid[idx]
                if (hit >= 0 && Math.abs(hit - c.t) > 5) { cracks.splice(i, 1); continue }
                grid[idx] = c.t
                const px = c.x * step, py = c.y * step
                const isBase = c.col === palette[0]
                ctx.fillStyle = inv
                  ? (isBase ? "rgba(237,231,220,0.85)" : `rgba(${c.col[0]},${c.col[1]},${c.col[2]},0.88)`)
                  : `rgba(${c.col[0]},${c.col[1]},${c.col[2]},0.85)`
                ctx.fillRect(px, py, v.stroke, v.stroke)
                if (v.hatch > 0.04) {
                  const nx = -Math.sin(rad), ny = Math.cos(rad)
                  const grains = Math.round(5 * v.hatch)
                  ctx.fillStyle = inv
                    ? (isBase ? "rgba(225,215,198,0.14)" : `rgba(${c.col[0]},${c.col[1]},${c.col[2]},0.16)`)
                    : `rgba(${c.col[0]},${c.col[1]},${c.col[2]},0.13)`
                  for (let g = 0; g < grains; g++) {
                    const d = Math.pow(rng(), 2.1) * v.spread * c.sand
                    ctx.fillRect(px + nx * d, py + ny * d, 1.25, 1.25)
                  }
                }
              }
            }
          },
        }
      }
    ),

    // ── 02 · CRESCIMENTO DIFERENCIAL (Coral orgânico elástico) ──────────────
    OP_02_DIFF_GROWTH: makeOpSketch(
      {
        speed:  { label: "Velocidade",  min: 0,    max: 3.0, step: 0.05, value: 0.85 },
        repel:  { label: "Repulsão",    min: 0.4,  max: 2.2, step: 0.05, value: 1.0 },
        grow:   { label: "Brotamento",  min: 0.2,  max: 2.5, step: 0.05, value: 1.0 },
        stroke: { label: "Contorno",    min: 0.6,  max: 4.5, step: 0.1,  value: 1.6 },
        echoes: { label: "Ecos Int.",   min: 0,    max: 4,   step: 1,    value: 2 },
        scale:  { label: "Escala",      min: 0.5,  max: 1.6, step: 0.05, value: 1.0 },
        invert: { label: "Papel/Tinta", min: 0,    max: 1,   step: 1,    value: 0 },
        seed:   { label: "Seed",        min: 1,    max: 32,  step: 1,    value: 5 },
      },
      (w, h, seed) => {
        const rng = makeRng(seed * 733 + 11)
        let nodes = [], age = 0
        const reset = () => {
          nodes = []; age = 0
          const r = Math.min(w, h) * 0.22
          const n = 42
          for (let i = 0; i < n; i++) {
            const a = (i / n) * Math.PI * 2
            const rr = r * (0.78 + 0.26 * Math.sin(a * 5 + seed) + (rng() - 0.5) * 0.16)
            nodes.push({ x: w * 0.5 + Math.cos(a) * rr * 1.25, y: h * 0.5 + Math.sin(a) * rr, vx: 0, vy: 0 })
          }
        }
        reset()
        return {
          draw(ctx, _w, _h, spd, _t, v) {
            const light = v.invert >= 0.5
            ctx.fillStyle = light ? "#f2ede2" : "#0c0b0a"
            ctx.fillRect(0, 0, w, h)
            if (spd > 0.001) {
              age += spd
              const repDist = Math.min(w, h) * 0.068 * v.repel
              const repDist2 = repDist * repDist
              const maxEdge = Math.min(w, h) * 0.036
              if (nodes.length < 240 && rng() < 0.45 * v.grow * Math.min(1.5, spd)) {
                let bestI = 0, bestD = 0
                for (let i = 0; i < nodes.length; i++) {
                  const a = nodes[i], b = nodes[(i + 1) % nodes.length]
                  const d = Math.hypot(b.x - a.x, b.y - a.y)
                  if (d > bestD) { bestD = d; bestI = i }
                }
                if (bestD > maxEdge * 0.5) {
                  const a = nodes[bestI], b = nodes[(bestI + 1) % nodes.length]
                  nodes.splice(bestI + 1, 0, { x: (a.x + b.x) * 0.5 + (rng() - 0.5), y: (a.y + b.y) * 0.5 + (rng() - 0.5), vx: 0, vy: 0 })
                }
              }
              const N = nodes.length
              for (let i = 0; i < N; i++) {
                const a = nodes[i]
                let fx = 0, fy = 0
                const prev = nodes[(i - 1 + N) % N], next = nodes[(i + 1) % N]
                fx += ((prev.x + next.x) * 0.5 - a.x) * 0.24
                fy += ((prev.y + next.y) * 0.5 - a.y) * 0.24
                for (let j = 0; j < N; j++) {
                  if (j === i) continue
                  const b = nodes[j]
                  const dx = a.x - b.x, dy = a.y - b.y
                  const d2 = dx * dx + dy * dy
                  if (d2 > 0.1 && d2 < repDist2) {
                    const d = Math.sqrt(d2)
                    const push = (1 - d / repDist) * 1.15
                    fx += (dx / d) * push; fy += (dy / d) * push
                  }
                }
                const pad = 26
                if (a.x < pad) fx += (pad - a.x) * 0.15
                if (a.x > w - pad) fx -= (a.x - (w - pad)) * 0.15
                if (a.y < pad) fy += (pad - a.y) * 0.15
                if (a.y > h - pad) fy -= (a.y - (h - pad)) * 0.15
                a.vx = (a.vx + fx) * 0.55; a.vy = (a.vy + fy) * 0.55
              }
              const stp = Math.min(1.5, spd * 0.7)
              for (const n of nodes) { n.x += n.vx * stp; n.y += n.vy * stp }
              if (age > 850) reset()
            }
            let cx = 0, cy = 0
            for (const n of nodes) { cx += n.x; cy += n.y }
            cx /= nodes.length; cy /= nodes.length
            const trace = sc => {
              ctx.beginPath()
              for (let i = 0; i < nodes.length; i++) {
                const x = cx + (nodes[i].x - cx) * sc
                const y = cy + (nodes[i].y - cy) * sc
                if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y)
              }
              ctx.closePath()
            }
            trace(v.scale)
            ctx.fillStyle = light ? "#e6dfd1" : "#1a1816"
            ctx.fill()
            ctx.strokeStyle = light ? "#141311" : "#ede7dc"
            ctx.lineWidth = v.stroke * 1.35
            ctx.stroke()

            const ec = Math.round(v.echoes)
            for (let k = 1; k <= ec; k++) {
              trace(v.scale * (1 - k * 0.13))
              ctx.strokeStyle = k === 1 ? "#d95d39" : (light ? "rgba(20,19,17,0.45)" : "rgba(223,176,106,0.5)")
              ctx.lineWidth = Math.max(0.7, v.stroke * (0.9 - k * 0.14))
              ctx.stroke()
            }
          },
        }
      }
    ),

    // ── 03 · GRADE RÍTMICA (Okazz) ──────────────────────────────────────────
    OP_03_OKAZZ_RHYTHM: makeOpSketch(
      {
        speed:  { label: "Velocidade",  min: 0,    max: 3.0, step: 0.05, value: 0.85 },
        cols:   { label: "Colunas",     min: 3,    max: 16,  step: 1,    value: 8 },
        wave:   { label: "Onda Fase",   min: 0.1,  max: 3.0, step: 0.05, value: 1.0 },
        pad:    { label: "Margem Cél.", min: 0.0,  max: 0.28,step: 0.01, value: 0.08 },
        spin:   { label: "Giro Extra",  min: 0.0,  max: 2.0, step: 0.05, value: 1.0 },
        hue:    { label: "Paleta",      min: 0,    max: 2,   step: 1,    value: 0 },
        invert: { label: "Papel/Tinta", min: 0,    max: 1,   step: 1,    value: 0 },
        seed:   { label: "Seed",        min: 1,    max: 32,  step: 1,    value: 7 },
      },
      (_w, _h, seed) => {
        const rng = makeRng(seed * 521 + 3)
        const defs = Array.from({ length: 420 }, () => ({
          kind: Math.floor(rng() * 5),
          colA: Math.floor(rng() * 5),
          colB: Math.floor(rng() * 5),
        }))
        const ease = x => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2)
        const palsDark = [
          ["#ede7dc", "#d95d39", "#3b6ee8", "#dfb06a", "#524c45"],
          ["#ede7dc", "#ede7dc", "#d95d39", "#787166", "#2a2723"],
          ["#dfb06a", "#a58be3", "#ede7dc", "#3b6ee8", "#d95d39"],
        ]
        const palsLight = [
          ["#141311", "#d95d39", "#2b5ce6", "#c98e24", "#9e9688"],
          ["#141311", "#141311", "#d95d39", "#7a7368", "#cfc7b8"],
          ["#2b5ce6", "#d95d39", "#141311", "#c98e24", "#7b52c7"],
        ]
        return {
          draw(ctx, w, h, _spd, t, v) {
            const cols = Math.max(3, Math.round(v.cols))
            const cell = w / cols
            const rows = Math.ceil(h / cell)
            const light = v.invert >= 0.5
            const pIdx = Math.round(v.hue) % 3
            const pal = light ? palsLight[pIdx] : palsDark[pIdx]
            const bg = light ? "#f2ede2" : "#0e0d0c"
            ctx.fillStyle = bg
            ctx.fillRect(0, 0, w, h)

            let idx = 0
            for (let r = 0; r < rows; r++) {
              for (let c = 0; c < cols; c++) {
                const cd = defs[idx++ % defs.length]
                const dWave = (c * 0.28 + r * 0.34) * v.wave
                const raw = ((t * 0.58 - dWave * 0.25) % 2 + 2) % 2
                const e = raw < 1 ? ease(raw) : ease(2 - raw)
                const s = cell * (1 - v.pad * 2)
                const ca = pal[cd.colA], cb = pal[(cd.colB + 1) % 5]
                ctx.save()
                ctx.translate((c + 0.5) * cell, (r + 0.5) * cell)
                if (cd.kind === 0) {
                  ctx.rotate((Math.floor(e * 2) * 0.5 + e * 0.5) * Math.PI * v.spin)
                  ctx.fillStyle = ca
                  ctx.beginPath(); ctx.moveTo(-s * 0.5, -s * 0.5); ctx.arc(-s * 0.5, -s * 0.5, s, 0, Math.PI * 0.5); ctx.closePath(); ctx.fill()
                } else if (cd.kind === 1) {
                  ctx.fillStyle = ca
                  ctx.beginPath(); ctx.arc(0, 0, s * (0.18 + 0.31 * e), 0, Math.PI * 2); ctx.fill()
                  ctx.fillStyle = bg
                  ctx.beginPath(); ctx.arc(0, 0, s * (0.06 + 0.18 * (1 - e)), 0, Math.PI * 2); ctx.fill()
                } else if (cd.kind === 2) {
                  const w1 = s * (0.2 + 0.72 * e)
                  ctx.fillStyle = ca; ctx.fillRect(-s * 0.5, -s * 0.5, w1, s * 0.46)
                  ctx.fillStyle = cb; ctx.fillRect(s * 0.5 - (s - w1), s * 0.04, s - w1, s * 0.46)
                } else if (cd.kind === 3) {
                  ctx.rotate(e * Math.PI * v.spin)
                  ctx.fillStyle = ca
                  ctx.fillRect(-s * 0.44, -s * 0.12, s * 0.88, s * 0.24)
                } else {
                  const rad = s * (0.07 + 0.09 * e), rad2 = s * (0.07 + 0.09 * (1 - e)), off = s * 0.24
                  ctx.fillStyle = ca
                  ctx.beginPath(); ctx.arc(-off, -off, rad, 0, Math.PI * 2); ctx.arc(off, off, rad, 0, Math.PI * 2); ctx.fill()
                  ctx.fillStyle = cb
                  ctx.beginPath(); ctx.arc(off, -off, rad2, 0, Math.PI * 2); ctx.arc(-off, off, rad2, 0, Math.PI * 2); ctx.fill()
                }
                ctx.restore()
              }
            }
          },
        }
      }
    ),

    // ── 05 · FITAS DE TINTA (Flow Field) ────────────────────────────────────
    OP_05_FLOW_RIBBONS: makeOpSketch(
      {
        speed:  { label: "Velocidade",   min: 0,    max: 3.0,  step: 0.05,  value: 0.85 },
        scale:  { label: "Escala Campo", min: 0.3,  max: 3.2,  step: 0.05,  value: 1.1 },
        curl:   { label: "Turbulência",  min: 0.5,  max: 6.0,  step: 0.1,   value: 3.2 },
        stroke: { label: "Traço",        min: 0.4,  max: 4.5,  step: 0.1,   value: 1.4 },
        fade:   { label: "Rastro",       min: 0.01, max: 0.28, step: 0.005, value: 0.065 },
        count:  { label: "Agentes",      min: 60,   max: 320,  step: 10,    value: 180 },
        invert: { label: "Papel/Tinta",  min: 0,    max: 1,    step: 1,     value: 0 },
        seed:   { label: "Seed",         min: 1,    max: 32,   step: 1,     value: 11 },
      },
      (w, h, seed) => {
        const rng = makeRng(seed * 613 + 9)
        const colsDark = ["#ede7dc", "#ede7dc", "#d95d39", "#dfb06a", "#789cf5"]
        const colsLight = ["#141311", "#141311", "#d95d39", "#b57c1a", "#2b5ce6"]
        const agents = Array.from({ length: 320 }, () => ({
          x: rng() * w, y: rng() * h,
          ci: Math.floor(rng() * 5),
          wt: 0.6 + rng() * 1.8,
          life: 60 + rng() * 200,
        }))
        let cleared = false, lastInv = -1, z = 0
        return {
          draw(ctx, _w, _h, spd, _t, v) {
            const light = v.invert >= 0.5
            if (!cleared || (light ? 1 : 0) !== lastInv) {
              ctx.fillStyle = light ? "#f2ede2" : "#0d0c0b"
              ctx.fillRect(0, 0, w, h)
              cleared = true; lastInv = light ? 1 : 0
            }
            if (spd <= 0.001) return
            ctx.fillStyle = light ? `rgba(242,237,226,${v.fade})` : `rgba(13,12,11,${v.fade})`
            ctx.fillRect(0, 0, w, h)
            z += 0.003 * spd
            const sc = 0.0036 * v.scale
            const stepLen = 2.8 * spd
            const active = Math.min(agents.length, Math.round(v.count))
            const pal = light ? colsLight : colsDark
            ctx.lineCap = "round"
            for (let i = 0; i < active; i++) {
              const a = agents[i]
              const ox = a.x, oy = a.y
              const n1 = noise2(a.x * sc + z, a.y * sc - z * 0.7)
              const n2 = noise2(a.x * sc * 2.1 + 19, a.y * sc * 2.1 + 7 + z)
              const ang = n1 * Math.PI * v.curl + (n2 - 0.5) * 1.8
              a.x += Math.cos(ang) * stepLen
              a.y += Math.sin(ang) * stepLen
              a.life -= spd
              ctx.strokeStyle = pal[a.ci]
              ctx.lineWidth = a.wt * v.stroke
              ctx.beginPath(); ctx.moveTo(ox, oy); ctx.lineTo(a.x, a.y); ctx.stroke()
              if (a.x < 0 || a.x > w || a.y < 0 || a.y > h || a.life <= 0) {
                a.x = rng() * w; a.y = rng() * h; a.life = 70 + rng() * 220
              }
            }
          },
        }
      }
    ),

    // ── 06 · SUBDIVISÃO ELÁSTICA (Takawo BSP) ───────────────────────────────
    OP_06_TAKAWO_BSP: makeOpSketch(
      {
        speed:  { label: "Velocidade",  min: 0,    max: 3.0,  step: 0.05, value: 0.85 },
        depth:  { label: "Profund.",    min: 2,    max: 5,    step: 1,    value: 4 },
        amp:    { label: "Elástico",    min: 0.02, max: 0.42, step: 0.01, value: 0.26 },
        hatch:  { label: "Hachura",     min: 0.0,  max: 1.0,  step: 0.05, value: 0.7 },
        gap:    { label: "Borda",       min: 1.0,  max: 8.0,  step: 0.5,  value: 2.5 },
        dots:   { label: "Pontos",      min: 0.0,  max: 1.0,  step: 0.05, value: 0.8 },
        invert: { label: "Papel/Tinta", min: 0,    max: 1,    step: 1,    value: 0 },
        seed:   { label: "Seed",        min: 1,    max: 32,   step: 1,    value: 13 },
      },
      (_w, _h, seed) => {
        const rng = makeRng(seed * 829 + 5)
        const fills = ["#131210", "#1f1d1a", "#ede7dc", "#d95d39", "#dfb06a", "#2b5ce6", "#2c2824"]
        const makeNode = d => {
          const col = fills[Math.floor(rng() * fills.length)]
          const hatch = rng() < 0.35
          const dot = !hatch && rng() < 0.32
          if (d <= 0) return { leaf: true, col, hatch, dot }
          return {
            leaf: false, col, hatch, dot,
            vert: rng() < 0.5,
            base: 0.3 + rng() * 0.4,
            freq: 0.5 + rng() * 1.1,
            phase: rng() * Math.PI * 2,
            a: makeNode(d - 1), b: makeNode(d - 1),
          }
        }
        const tree = makeNode(5)
        return {
          draw(ctx, w, h, _spd, t, v) {
            const light = v.invert >= 0.5
            const bg = light ? "#f2ede2" : "#131210"
            ctx.fillStyle = bg; ctx.fillRect(0, 0, w, h)
            const maxD = Math.round(v.depth)
            const drawN = (nd, x, y, rw, rh, d) => {
              if (nd.leaf || d >= maxD || rw < 20 || rh < 20) {
                ctx.fillStyle = light && nd.col === "#131210" ? "#e4ddd0" : nd.col
                ctx.fillRect(x, y, rw, rh)
                ctx.strokeStyle = bg; ctx.lineWidth = v.gap
                ctx.strokeRect(x, y, rw, rh)
                if (nd.hatch && v.hatch > 0.08 && rw > 26 && rh > 22) {
                  ctx.strokeStyle = nd.col === "#ede7dc" ? "rgba(19,18,16,0.28)" : "rgba(237,231,220,0.24)"
                  ctx.lineWidth = 1
                  const step = Math.max(5, Math.round(13 - v.hatch * 7))
                  ctx.beginPath()
                  for (let gx = x + step; gx < x + rw - 3; gx += step) { ctx.moveTo(gx, y + 3); ctx.lineTo(gx, y + rh - 3) }
                  ctx.stroke()
                } else if (nd.dot && v.dots > 0.1 && rw > 24 && rh > 24) {
                  ctx.fillStyle = nd.col === "#ede7dc" ? "#131210" : "#ede7dc"
                  ctx.beginPath(); ctx.arc(x + rw * 0.5, y + rh * 0.5, Math.min(rw, rh) * 0.13 * v.dots, 0, Math.PI * 2); ctx.fill()
                }
                return
              }
              const r = Math.max(0.16, Math.min(0.84, nd.base + Math.sin(t * nd.freq + nd.phase) * v.amp))
              if (nd.vert) { const w1 = rw * r; drawN(nd.a, x, y, w1, rh, d + 1); drawN(nd.b, x + w1, y, rw - w1, rh, d + 1) }
              else { const h1 = rh * r; drawN(nd.a, x, y, rw, h1, d + 1); drawN(nd.b, x, y + h1, rw, rh - h1, d + 1) }
            }
            drawN(tree, 8, 8, w - 16, h - 16, 0)
          },
        }
      }
    ),

    // ── 07 · ATRATOR DE CLIFFORD (Paul Bourke) ──────────────────────────────
    OP_07_CLIFFORD: makeOpSketch(
      {
        speed:  { label: "Velocidade", min: 0,    max: 3.0,  step: 0.05, value: 0.85 },
        pts:    { label: "Pontos/Fr",  min: 600,  max: 5000, step: 200,  value: 2400 },
        drift:  { label: "Deriva",     min: 0.0,  max: 2.5,  step: 0.05, value: 0.8 },
        scale:  { label: "Escala",     min: 0.5,  max: 1.7,  step: 0.05, value: 1.0 },
        fade:   { label: "Persist.",   min: 0.02, max: 0.35, step: 0.01, value: 0.11 },
        paramA: { label: "Desvio A/B", min: -0.6, max: 0.6,  step: 0.02, value: 0.0 },
        size:   { label: "Grão",       min: 0.8,  max: 3.0,  step: 0.1,  value: 1.4 },
        seed:   { label: "Seed",       min: 1,    max: 16,   step: 1,    value: 1 },
      },
      (w, h, seed) => {
        const presets = [[-1.7, 1.8, -0.9, -0.4], [-1.4, 1.6, 1.0, 0.7], [1.7, 1.7, 0.6, 1.2], [-1.8, -2.0, -0.5, -0.9]]
        const pk = presets[(seed - 1) % presets.length]
        let x = 0.1, y = 0.1, cleared = false
        return {
          draw(ctx, _w, _h, _spd, t, v) {
            if (!cleared) { ctx.fillStyle = "#0b0a09"; ctx.fillRect(0, 0, w, h); cleared = true }
            ctx.fillStyle = `rgba(11,10,9,${v.fade})`
            ctx.fillRect(0, 0, w, h)
            const tt = t * 0.45 * v.drift
            const ca = pk[0] + v.paramA + Math.sin(tt * 0.9) * 0.22
            const cb = pk[1] - v.paramA + Math.cos(tt * 0.7) * 0.20
            const cc = pk[2] + Math.sin(tt * 0.5 + 1.2) * 0.24
            const cd = pk[3] + Math.cos(tt * 0.6 + 2.4) * 0.22
            const cx = w * 0.5, cy = h * 0.5, sc = Math.min(w, h) * 0.22 * v.scale
            const count = Math.round(v.pts), sz = v.size
            const b1 = [], b2 = [], b3 = []
            for (let i = 0; i < count; i++) {
              const nx = Math.sin(ca * y) + cc * Math.cos(ca * x)
              const ny = Math.sin(cb * x) + cd * Math.cos(cb * y)
              x = nx; y = ny
              const sx = cx + x * sc, sy = cy + y * sc
              if (i % 7 === 0) b2.push(sx, sy); else if (i % 19 === 0) b3.push(sx, sy); else b1.push(sx, sy)
            }
            ctx.fillStyle = "rgba(237,231,220,0.36)"
            for (let i = 0; i < b1.length; i += 2) ctx.fillRect(b1[i], b1[i + 1], sz, sz)
            ctx.fillStyle = "rgba(223,176,106,0.50)"
            for (let i = 0; i < b2.length; i += 2) ctx.fillRect(b2[i], b2[i + 1], sz * 1.1, sz * 1.1)
            ctx.fillStyle = "rgba(217,93,57,0.48)"
            for (let i = 0; i < b3.length; i += 2) ctx.fillRect(b3[i], b3[i + 1], sz * 1.1, sz * 1.1)
          },
        }
      }
    ),

    // ── 09 · HARMÔNICO DE PÊNDULO (Harmonograph Guilloché) ──────────────────
    OP_09_HARMONOGRAPH: makeOpSketch(
      {
        speed:  { label: "Velocidade",  min: 0,     max: 3.0,   step: 0.05,  value: 0.85 },
        freq:   { label: "Razão Freq.", min: 1.0,   max: 7.0,   step: 0.1,   value: 3.0 },
        detune: { label: "Desafinação", min: 0.0,   max: 0.2,   step: 0.005, value: 0.04 },
        damp:   { label: "Amortec.",    min: 0.001, max: 0.015, step: 0.0005,value: 0.0042 },
        stroke: { label: "Traço",       min: 0.4,   max: 2.8,   step: 0.1,   value: 1.0 },
        scale:  { label: "Escala",      min: 0.5,   max: 1.5,   step: 0.05,  value: 1.0 },
        invert: { label: "Papel/Tinta", min: 0,     max: 1,     step: 1,     value: 0 },
        seed:   { label: "Seed",        min: 1,     max: 32,    step: 1,     value: 9 },
      },
      (_w, _h, seed) => {
        const rng = makeRng(seed * 317 + 4)
        const ph = [rng() * 6.28, rng() * 6.28, rng() * 6.28, rng() * 6.28]
        return {
          draw(ctx, w, h, _spd, t, v) {
            const light = v.invert >= 0.5
            ctx.fillStyle = light ? "#f2ede2" : "#0c0b0a"
            ctx.fillRect(0, 0, w, h)
            const cx = w * 0.5, cy = h * 0.5
            const rx = w * 0.23 * v.scale, ry = h * 0.23 * v.scale
            const f1 = v.freq
            const f2 = v.freq * 1.5 + Math.sin(t * 0.35) * v.detune
            const f3 = v.freq * (1.0 - v.detune * 0.1)
            const f4 = v.freq * 2.0 + Math.cos(t * 0.28) * v.detune
            const drawCurve = (steps, off, sc, col, lw) => {
              ctx.strokeStyle = col; ctx.lineWidth = lw
              ctx.beginPath()
              for (let i = 0; i < steps; i++) {
                const s = i * 0.085
                const env = Math.exp(-v.damp * s * 6.5)
                const x = cx + (Math.sin(s * f1 + ph[0] + t * 0.5 + off) + Math.sin(s * f2 + ph[1] - t * 0.3)) * rx * sc * env
                const y = cy + (Math.sin(s * f3 + ph[2] + t * 0.4 - off) + Math.sin(s * f4 + ph[3] + t * 0.2)) * ry * sc * env
                if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y)
              }
              ctx.stroke()
            }
            drawCurve(680, 0, 1.0, light ? "rgba(20,19,17,0.78)" : "rgba(237,231,220,0.76)", v.stroke)
            drawCurve(460, 0.34, 0.86, light ? "rgba(217,93,57,0.72)" : "rgba(223,176,106,0.62)", v.stroke * 0.8)
          },
        }
      }
    ),

    // ── 11 · TIPOGRAFIA CINÉTICA (Swiss Brutalist Type) ─────────────────────
    OP_11_KINETIC_TYPE: makeOpSketch(
      {
        speed:   { label: "Velocidade",  min: 0,    max: 3.5, step: 0.05, value: 0.85 },
        rows:    { label: "Linhas",      min: 3,    max: 12,  step: 1,    value: 6 },
        stretch: { label: "Onda X",      min: 0.0,  max: 2.4, step: 0.05, value: 1.0 },
        shear:   { label: "Inclinação",  min: -0.6, max: 0.6, step: 0.02, value: 0.0 },
        bandIdx: { label: "Faixa Cor",   min: 0,    max: 11,  step: 1,    value: 3 },
        gap:     { label: "Grade Linha", min: 0.0,  max: 1.0, step: 0.05, value: 0.5 },
        invert:  { label: "Papel/Tinta", min: 0,    max: 1,   step: 1,    value: 0 },
        seed:    { label: "Palavras",    min: 1,    max: 12,  step: 1,    value: 1 },
      },
      (_w, _h, seed) => {
        const words = ["APOFENIA", "MODULAÇÃO", "MALHA·01", "ONDA·P5", "SINTAXE", "CAMADA", "PULSO", "TRAMA"]
        return {
          draw(ctx, w, h, _spd, t, v) {
            const light = v.invert >= 0.5
            const bg = light ? "#f2ede2" : "#0e0d0c"
            const fg = light ? "#11100f" : "#ede7dc"
            ctx.fillStyle = bg; ctx.fillRect(0, 0, w, h)
            const rows = Math.max(3, Math.round(v.rows))
            const rowH = h / rows
            const hiRow = Math.round(v.bandIdx) % rows
            ctx.textAlign = "center"; ctx.textBaseline = "middle"
            for (let r = 0; r < rows; r++) {
              const y = (r + 0.5) * rowH
              const isBand = r === hiRow
              if (isBand) {
                ctx.fillStyle = "#d95d39"
                ctx.fillRect(0, r * rowH + 1, w, rowH - 2)
              } else if (v.gap > 0.05) {
                ctx.strokeStyle = light ? `rgba(17,16,15,${0.25 * v.gap})` : `rgba(237,231,220,${0.22 * v.gap})`
                ctx.lineWidth = 1
                ctx.beginPath(); ctx.moveTo(0, r * rowH); ctx.lineTo(w, r * rowH); ctx.stroke()
              }
              const str = words[(r + seed) % words.length]
              const dir = r % 2 === 0 ? 1 : -1
              const drift = ((t * 54 * dir * (0.65 + (r % 3) * 0.25)) % w + w) % w
              const waveStretch = 1 + Math.sin(t * 1.6 + r * 0.9) * 0.42 * v.stretch
              ctx.save()
              ctx.translate(w * 0.5, y)
              if (Math.abs(v.shear) > 0.01 && typeof ctx.transform === "function") ctx.transform(1, 0, v.shear, 1, 0, 0)
              ctx.scale(waveStretch, 1)
              ctx.fillStyle = isBand ? "#0e0d0c" : fg
              ctx.font = `700 ${Math.round(rowH * 0.66)}px "JetBrains Mono", ui-monospace, monospace`
              if (typeof ctx.fillText === "function") {
                for (let rep = -1; rep <= 1; rep++) {
                  ctx.fillText(`${str}  ·  ${str}`, drift - w * 0.5 + rep * w, 0)
                }
              }
              ctx.restore()
            }
          },
        }
      }
    ),

    // ── 13 · AUTÔMATO TÊXTIL (Wolfram CA) ───────────────────────────────────
    OP_13_WOLFRAM_TEXTILE: makeOpSketch(
      {
        speed:  { label: "Velocidade",  min: 0,   max: 3.0, step: 0.05, value: 0.85 },
        rule:   { label: "Regra (0-3)", min: 0,   max: 3,   step: 1,    value: 0 },
        cols:   { label: "Células",     min: 19,  max: 55,  step: 2,    value: 33 },
        accent: { label: "Cor Acento",  min: 0.0, max: 1.0, step: 0.05, value: 0.85 },
        dots:   { label: "Grade Fundo", min: 0.0, max: 1.0, step: 0.05, value: 0.5 },
        pad:    { label: "Respiro",     min: 0.5, max: 3.5, step: 0.25, value: 1.2 },
        invert: { label: "Papel/Tinta", min: 0,   max: 1,   step: 1,    value: 0 },
        seed:   { label: "Seed",        min: 1,   max: 32,  step: 1,    value: 13 },
      },
      (_w, _h, seed, initV) => {
        const rules = [30, 90, 110, 150]
        const rng = makeRng(seed * 419 + 7)
        let cols = Math.max(19, Math.round(initV.cols))
        let history = [], accum = 0
        const stepRow = (prev, ruleNum) => {
          const n = prev.length, next = new Uint8Array(n)
          let alive = 0
          for (let i = 0; i < n; i++) {
            const bit = (prev[(i - 1 + n) % n] << 2) | (prev[i] << 1) | prev[(i + 1) % n]
            const val = (ruleNum >> bit) & 1
            next[i] = val; alive += val
          }
          if (alive < 2) { next[Math.floor(n / 2)] = 1; next[Math.floor(n / 3)] = 1 }
          return next
        }
        const reset = (n, ruleNum) => {
          cols = n
          const first = new Uint8Array(n)
          first[Math.floor(n / 2)] = 1
          for (let i = 0; i < n; i++) if (rng() < 0.24) first[i] = 1
          history = [first]
          for (let i = 0; i < 38; i++) history.push(stepRow(history[history.length - 1], ruleNum))
        }
        reset(cols, rules[Math.round(initV.rule) % 4])
        return {
          draw(ctx, w, h, spd, _t, v) {
            const wantC = Math.max(19, Math.round(v.cols))
            const ruleNum = rules[Math.round(v.rule) % 4]
            if (wantC !== cols) reset(wantC, ruleNum)
            accum += spd * 0.28
            while (accum >= 1) {
              accum -= 1
              history.push(stepRow(history[history.length - 1], ruleNum))
              if (history.length > 52) history.shift()
            }
            const light = v.invert >= 0.5
            ctx.fillStyle = light ? "#f2ede2" : "#0e0d0c"
            ctx.fillRect(0, 0, w, h)
            const cell = w / cols
            const visRows = Math.ceil(h / cell) + 1
            const startIdx = Math.max(0, history.length - visRows)
            const pd = v.pad
            const fg = light ? "#141311" : "#ede7dc"
            for (let r = 0; r < visRows; r++) {
              const row = history[startIdx + r]
              if (!row) continue
              const y = r * cell - accum * cell
              for (let c = 0; c < cols; c++) {
                const x = c * cell
                if (row[c]) {
                  const left = row[(c - 1 + cols) % cols], right = row[(c + 1) % cols]
                  if (left && right) {
                    ctx.fillStyle = v.accent > 0.2 ? "#d95d39" : fg
                    ctx.fillRect(x + pd, y + pd, cell - pd * 2, cell - pd * 2)
                  } else if (left) {
                    ctx.fillStyle = fg
                    ctx.beginPath(); ctx.moveTo(x + pd, y + pd); ctx.lineTo(x + cell - pd, y + pd); ctx.lineTo(x + pd, y + cell - pd); ctx.closePath(); ctx.fill()
                  } else if (right) {
                    ctx.fillStyle = v.accent > 0.1 ? "#dfb06a" : fg
                    ctx.beginPath(); ctx.moveTo(x + cell - pd, y + pd); ctx.lineTo(x + cell - pd, y + cell - pd); ctx.lineTo(x + pd, y + pd); ctx.closePath(); ctx.fill()
                  } else {
                    ctx.fillStyle = fg
                    ctx.beginPath(); ctx.arc(x + cell * 0.5, y + cell * 0.5, cell * 0.29, 0, Math.PI * 2); ctx.fill()
                  }
                } else if (v.dots > 0.05 && (c + r) % 4 === 0) {
                  ctx.fillStyle = light ? `rgba(20,19,17,${0.14 * v.dots})` : `rgba(237,231,220,${0.14 * v.dots})`
                  ctx.fillRect(x + cell * 0.44, y + cell * 0.44, cell * 0.12, cell * 0.12)
                }
              }
            }
          },
        }
      }
    ),

    // ── 15 · PLACA DE CHLADNI (Cimática) ────────────────────────────────────
    OP_15_CHLADNI_CYMATICS: makeOpSketch(
      {
        speed:  { label: "Velocidade",  min: 0,    max: 3.0, step: 0.05, value: 0.85 },
        modeN:  { label: "Modo N",      min: 1,    max: 8,   step: 0.1,  value: 3.0 },
        modeM:  { label: "Modo M",      min: 2,    max: 10,  step: 0.1,  value: 5.0 },
        morph:  { label: "Deriva Modo", min: 0.0,  max: 2.0, step: 0.05, value: 0.85 },
        vib:    { label: "Vibração",    min: 0.2,  max: 2.5, step: 0.05, value: 1.0 },
        grain:  { label: "Tam. Grão",   min: 1.0,  max: 4.0, step: 0.2,  value: 2.0 },
        invert: { label: "Papel/Tinta", min: 0,    max: 1,   step: 1,    value: 0 },
        seed:   { label: "Seed",        min: 1,    max: 32,  step: 1,    value: 15 },
      },
      (_w, _h, seed) => {
        const rng = makeRng(seed * 977 + 23)
        const grains = Array.from({ length: 1450 }, (_, i) => ({ x: rng() * 2 - 1, y: rng() * 2 - 1, warm: i % 9 === 0 }))
        return {
          draw(ctx, w, h, spd, t, v) {
            const light = v.invert >= 0.5
            ctx.fillStyle = light ? "#f2ede2" : "#0c0b0a"
            ctx.fillRect(0, 0, w, h)
            const cx = w * 0.5, cy = h * 0.5, halfW = w * 0.46, halfH = h * 0.44
            const n = v.modeN + Math.sin(t * 0.45) * v.morph
            const m = v.modeM + Math.cos(t * 0.35) * v.morph
            const PI = Math.PI
            ctx.strokeStyle = light ? "rgba(20,19,17,0.16)" : "rgba(237,231,220,0.14)"
            ctx.lineWidth = 1; ctx.strokeRect(cx - halfW, cy - halfH, halfW * 2, halfH * 2)
            ctx.fillStyle = light ? "rgba(20,19,17,0.85)" : "rgba(237,231,220,0.85)"
            const gs = v.grain
            for (const g of grains) {
              if (spd > 0.001) {
                const val = Math.cos(n * PI * g.x) * Math.cos(m * PI * g.y) - Math.cos(m * PI * g.x) * Math.cos(n * PI * g.y)
                const j = Math.abs(val) * 0.042 * v.vib * Math.min(1.8, spd) + 0.0012 * spd
                g.x += (Math.random() - 0.5) * j * 2
                g.y += (Math.random() - 0.5) * j * 2
                if (g.x < -1 || g.x > 1) g.x = Math.random() * 1.96 - 0.98
                if (g.y < -1 || g.y > 1) g.y = Math.random() * 1.96 - 0.98
              }
              if (!g.warm) ctx.fillRect(cx + g.x * halfW, cy + g.y * halfH, gs, gs)
            }
            ctx.fillStyle = "rgba(217,93,57,0.92)"
            for (const g of grains) {
              if (g.warm) ctx.fillRect(cx + g.x * halfW, cy + g.y * halfH, gs * 1.15, gs * 1.15)
            }
          },
        }
      }
    ),

    // ── 17 · EPICICLOS DE FOURIER (Harmonic Drawing Machine) ────────────────
    OP_17_FOURIER_EPICYCLES: makeOpSketch(
      {
        speed:   { label: "Velocidade", min: 0,   max: 3.0, step: 0.05, value: 0.85 },
        terms:   { label: "Harmônicos", min: 3,   max: 11,  step: 1,    value: 7 },
        trail:   { label: "Rastro",     min: 80,  max: 520, step: 20,   value: 300 },
        gears:   { label: "Engrenagem", min: 0.0, max: 1.0, step: 0.05, value: 0.85 },
        scale:   { label: "Escala",     min: 0.5, max: 1.4, step: 0.05, value: 1.0 },
        stroke:  { label: "Espessura",  min: 0.6, max: 4.0, step: 0.1,  value: 1.8 },
        invert:  { label: "Papel/Tinta",min: 0,   max: 1,   step: 1,    value: 0 },
        seed:    { label: "Seed",       min: 1,   max: 32,  step: 1,    value: 17 },
      },
      (_w, _h, seed) => {
        const rng = makeRng(seed * 641 + 19)
        const freqs = [1, -2, 3, -5, 4, -7, 6, -9, 8, -11, 13]
        const terms = freqs.map((f, i) => ({
          freq: f,
          amp: (i === 0 ? 0.44 : 0.42 / Math.pow(i + 1, 0.88)) * (0.75 + rng() * 0.4),
          phase: rng() * Math.PI * 2,
        }))
        let t = 0, trail = []
        return {
          draw(ctx, w, h, spd, _simT, v) {
            const light = v.invert >= 0.5
            ctx.fillStyle = light ? "#f2ede2" : "#0d0c0b"
            ctx.fillRect(0, 0, w, h)
            const count = Math.round(v.terms), maxTr = Math.round(v.trail)
            const baseR = Math.min(w, h) * 0.43 * v.scale
            let joints = [], tipX = w * 0.5, tipY = h * 0.5
            const sub = spd > 0.001 ? 2 : 1
            for (let s = 0; s < sub; s++) {
              t += 0.014 * spd
              let x = w * 0.5, y = h * 0.5
              joints = [{ x, y, r: 0 }]
              for (let i = 0; i < count; i++) {
                const tm = terms[i], r = tm.amp * baseR, ang = t * tm.freq + tm.phase
                x += Math.cos(ang) * r; y += Math.sin(ang) * r
                joints.push({ x, y, r })
              }
              tipX = x; tipY = y
              if (spd > 0.001) { trail.push({ x, y }); while (trail.length > maxTr) trail.shift() }
            }
            if (v.gears > 0.05) {
              for (let i = 1; i < joints.length; i++) {
                const pr = joints[i - 1], cu = joints[i]
                ctx.strokeStyle = light ? `rgba(20,19,17,${0.2 * v.gears})` : `rgba(237,231,220,${0.18 * v.gears})`
                ctx.lineWidth = 0.9
                ctx.beginPath(); ctx.arc(pr.x, pr.y, cu.r, 0, Math.PI * 2); ctx.stroke()
                ctx.strokeStyle = light ? `rgba(195,135,28,${0.65 * v.gears})` : `rgba(223,176,106,${0.6 * v.gears})`
                ctx.lineWidth = 1.1
                ctx.beginPath(); ctx.moveTo(pr.x, pr.y); ctx.lineTo(cu.x, cu.y); ctx.stroke()
              }
            }
            if (trail.length >= 2) {
              ctx.strokeStyle = light ? "#141311" : "#ede7dc"
              ctx.lineWidth = v.stroke
              ctx.beginPath()
              ctx.moveTo(trail[0].x, trail[0].y)
              for (let i = 1; i < trail.length; i++) ctx.lineTo(trail[i].x, trail[i].y)
              ctx.stroke()
            }
            ctx.fillStyle = "#d95d39"
            ctx.beginPath(); ctx.arc(tipX, tipY, 3.5, 0, Math.PI * 2); ctx.fill()
          },
        }
      }
    ),

    // ── 18 · QUASICRISTAL DE PENROSE (P2/P3 Tiling) ─────────────────────────
    OP_18_PENROSE: makeOpSketch(
      {
        speed:  { label: "Velocidade", min: 0,    max: 3.0, step: 0.05, value: 0.85 },
        depth:  { label: "Subdivisão", min: 3,    max: 5,   step: 1,    value: 4 },
        wave:   { label: "Onda Cor",   min: 0.2,  max: 3.0, step: 0.05, value: 1.0 },
        arcs:   { label: "Arcos Ouro", min: 0.0,  max: 1.0, step: 0.05, value: 0.85 },
        spin:   { label: "Rotação",    min: -1.0, max: 1.0, step: 0.05, value: 0.08 },
        scale:  { label: "Zoom",       min: 0.6,  max: 1.8, step: 0.05, value: 1.0 },
        invert: { label: "Papel/Tinta",min: 0,    max: 1,   step: 1,    value: 0 },
        seed:   { label: "Fase Base",  min: 1,    max: 16,  step: 1,    value: 1 },
      },
      (w, h, seed) => {
        const PHI = (1 + Math.sqrt(5)) / 2
        let tris = [], builtD = -1
        const subdivide = list => {
          const next = []
          for (const tr of list) {
            const { type, a, b, c } = tr
            if (type === 0) {
              const P = { x: a.x + (b.x - a.x) / PHI, y: a.y + (b.y - a.y) / PHI }
              next.push({ type: 0, a: c, b: P, c: b }, { type: 1, a: P, b: c, c: a })
            } else {
              const Q = { x: b.x + (a.x - b.x) / PHI, y: b.y + (a.y - b.y) / PHI }
              const R = { x: b.x + (c.x - b.x) / PHI, y: b.y + (c.y - b.y) / PHI }
              next.push({ type: 1, a: R, b: c, c: a }, { type: 1, a: Q, b: R, c: b }, { type: 0, a: R, b: Q, c: a })
            }
          }
          return next
        }
        const build = d => {
          const R = Math.hypot(w, h) * 0.58
          let cur = []
          for (let i = 0; i < 10; i++) {
            const a1 = ((2 * i - 1) * Math.PI) / 10, a2 = ((2 * i + 1) * Math.PI) / 10
            const B = { x: Math.cos(a1) * R, y: Math.sin(a1) * R }
            const C = { x: Math.cos(a2) * R, y: Math.sin(a2) * R }
            const A = { x: 0, y: 0 }
            cur.push(i % 2 === 0 ? { type: 0, a: A, b: C, c: B } : { type: 0, a: A, b: B, c: C })
          }
          for (let k = 0; k < d; k++) cur = subdivide(cur)
          tris = cur; builtD = d
        }
        build(4)
        return {
          draw(ctx, _w, _h, _spd, t, v) {
            const wantD = Math.max(3, Math.min(5, Math.round(v.depth)))
            if (wantD !== builtD) build(wantD)
            const light = v.invert >= 0.5
            ctx.fillStyle = light ? "#f2ede2" : "#11100f"
            ctx.fillRect(0, 0, w, h)
            ctx.save()
            ctx.translate(w * 0.5, h * 0.5)
            ctx.rotate(t * v.spin + seed * 0.2)
            ctx.scale(v.scale, v.scale)
            for (const tr of tris) {
              const mx = (tr.a.x + tr.b.x + tr.c.x) / 3, my = (tr.a.y + tr.b.y + tr.c.y) / 3
              const dist = Math.hypot(mx, my) * 0.025 * v.wave
              const ang = Math.atan2(my, mx)
              const pulse = Math.sin(dist - t * 1.4 + Math.cos(ang * 5) * 0.5)
              if (tr.type === 0) {
                ctx.fillStyle = pulse > 0.55 ? "#d95d39" : (pulse > 0 ? (light ? "#ddd5c7" : "#262320") : (light ? "#f2ede2" : "#181614"))
              } else {
                ctx.fillStyle = pulse > 0.35 ? (light ? "#141311" : "#ede7dc") : (pulse > -0.35 ? (light ? "#c4bbb0" : "#34302b") : "#234280")
              }
              ctx.beginPath(); ctx.moveTo(tr.a.x, tr.a.y); ctx.lineTo(tr.b.x, tr.b.y); ctx.lineTo(tr.c.x, tr.c.y); ctx.closePath()
              ctx.fill()
              ctx.strokeStyle = light ? "#f2ede2" : "#0e0d0c"; ctx.lineWidth = 0.9; ctx.stroke()
              if (v.arcs > 0.1) {
                ctx.strokeStyle = `rgba(223,176,106,${0.7 * v.arcs})`; ctx.lineWidth = 1
                ctx.beginPath()
                ctx.moveTo((tr.a.x + tr.b.x) * 0.5, (tr.a.y + tr.b.y) * 0.5)
                ctx.lineTo((tr.a.x + tr.c.x) * 0.5, (tr.a.y + tr.c.y) * 0.5)
                ctx.stroke()
              }
            }
            ctx.restore()
          },
        }
      }
    ),

    // ── 19 · CORDAS MODULARES / CARDIÓIDE (Times Table Envelopes) ───────────
    OP_19_TIMES_TABLE: makeOpSketch(
      {
        speed:  { label: "Velocidade", min: 0,    max: 3.0,  step: 0.05, value: 0.85 },
        chords: { label: "Cordas N",   min: 48,   max: 300,  step: 8,    value: 168 },
        factor: { label: "Fator M",    min: 2.0,  max: 16.0, step: 0.1,  value: 2.0 },
        layers: { label: "Camadas",    min: 1,    max: 3,    step: 1,    value: 2 },
        scale:  { label: "Raio",       min: 0.4,  max: 1.35, step: 0.05, value: 1.0 },
        stroke: { label: "Espessura",  min: 0.4,  max: 2.2,  step: 0.1,  value: 0.85 },
        invert: { label: "Papel/Tinta",min: 0,    max: 1,    step: 1,    value: 0 },
        seed:   { label: "Fase",       min: 1,    max: 16,   step: 1,    value: 1 },
      },
      (_w, _h, seed) => ({
        draw(ctx, w, h, _spd, t, v) {
          const light = v.invert >= 0.5
          ctx.fillStyle = light ? "#f2ede2" : "#0c0b0a"
          ctx.fillRect(0, 0, w, h)
          const cx = w * 0.5, cy = h * 0.5, R = Math.min(w, h) * 0.44 * v.scale
          const N = Math.round(v.chords), baseM = v.factor + t * 0.42 + (seed - 1) * 0.5
          const layers = Math.round(v.layers)
          ctx.strokeStyle = light ? "rgba(20,19,17,0.2)" : "rgba(237,231,220,0.22)"
          ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.stroke()
          const cols = light
            ? ["rgba(20,19,17,0.44)", "rgba(217,93,57,0.52)", "rgba(43,92,230,0.44)"]
            : ["rgba(237,231,220,0.42)", "rgba(217,93,57,0.46)", "rgba(223,176,106,0.40)"]
          for (let lv = 0; lv < layers; lv++) {
            const m = baseM + lv * 1.5, r = R * (1 - lv * 0.14)
            ctx.strokeStyle = cols[lv % 3]; ctx.lineWidth = v.stroke
            ctx.beginPath()
            for (let i = 0; i < N; i++) {
              const a1 = (i / N) * Math.PI * 2 + lv * 0.4 + t * 0.08
              const a2 = (((i * m) % N) / N) * Math.PI * 2 + lv * 0.4 + t * 0.08
              ctx.moveTo(cx + Math.cos(a1) * r, cy + Math.sin(a1) * r)
              ctx.lineTo(cx + Math.cos(a2) * r, cy + Math.sin(a2) * r)
            }
            ctx.stroke()
          }
        },
      })
    ),

    // ── 21 · REAÇÃO-DIFUSÃO TURING (Gray-Scott Woodcut) ─────────────────────
    OP_21_TURING_RD: makeOpSketch(
      {
        speed:  { label: "Velocidade", min: 0,     max: 3.0,   step: 0.05,  value: 0.85 },
        feed:   { label: "Taxa Feed",  min: 0.022, max: 0.062, step: 0.001, value: 0.037 },
        kill:   { label: "Taxa Kill",  min: 0.052, max: 0.068, step: 0.001, value: 0.060 },
        thresh: { label: "Corte P&B",  min: 0.14,  max: 0.38,  step: 0.01,  value: 0.26 },
        edge:   { label: "Borda Cor",  min: 0.0,   max: 1.0,   step: 0.05,  value: 0.85 },
        pulse:  { label: "Semente",    min: 0.0,   max: 1.0,   step: 0.05,  value: 0.2 },
        invert: { label: "Papel/Tinta",min: 0,     max: 1,     step: 1,     value: 0 },
        seed:   { label: "Seed",       min: 1,     max: 32,    step: 1,     value: 21 },
      },
      (_w, _h, seed) => {
        const GW = 128, GH = 72
        let U = new Float32Array(GW * GH).fill(1)
        let V = new Float32Array(GW * GH)
        let nU = new Float32Array(GW * GH)
        let nV = new Float32Array(GW * GH)
        const rng = makeRng(seed * 709 + 13)
        let offCvs = null, offCtx = null, imgData = null
        if (typeof document !== "undefined") {
          offCvs = document.createElement("canvas")
          offCvs.width = GW; offCvs.height = GH
          offCtx = offCvs.getContext("2d")
          if (offCtx && typeof offCtx.createImageData === "function") imgData = offCtx.createImageData(GW, GH)
        }
        const seedBlob = (cx, cy, r) => {
          for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) {
            if (x * x + y * y <= r * r) {
              const gx = ((cx + x) % GW + GW) % GW, gy = ((cy + y) % GH + GH) % GH
              U[gy * GW + gx] = 0.5; V[gy * GW + gx] = 0.25 + rng() * 0.1
            }
          }
        }
        const stepSim = (iters, f, k) => {
          for (let it = 0; it < iters; it++) {
            for (let y = 0; y < GH; y++) {
              const ym = ((y - 1 + GH) % GH) * GW, y0 = y * GW, yp = ((y + 1) % GH) * GW
              for (let x = 0; x < GW; x++) {
                const xm = (x - 1 + GW) % GW, xp = (x + 1) % GW, i = y0 + x
                const u = U[i], v = V[i]
                const lapU = (U[y0 + xm] + U[y0 + xp] + U[ym + x] + U[yp + x]) * 0.2 + (U[ym + xm] + U[ym + xp] + U[yp + xm] + U[yp + xp]) * 0.05 - u
                const lapV = (V[y0 + xm] + V[y0 + xp] + V[ym + x] + V[yp + x]) * 0.2 + (V[ym + xm] + V[ym + xp] + V[yp + xm] + V[yp + xp]) * 0.05 - v
                const uvv = u * v * v
                const uu = u + (lapU - uvv + f * (1 - u))
                const vv = v + (0.5 * lapV + uvv - (f + k) * v)
                nU[i] = uu < 0 ? 0 : (uu > 1 ? 1 : uu)
                nV[i] = vv < 0 ? 0 : (vv > 1 ? 1 : vv)
              }
            }
            const tU = U; U = nU; nU = tU
            const tV = V; V = nV; nV = tV
          }
        }
        for (let i = 0; i < 12; i++) seedBlob(12 + Math.floor(rng() * (GW - 24)), 8 + Math.floor(rng() * (GH - 16)), 3 + Math.floor(rng() * 3))
        stepSim(110, 0.037, 0.060)
        return {
          draw(ctx, w, h, spd, _t, v) {
            if (spd > 0.001) {
              stepSim(Math.max(1, Math.round(5 * spd)), v.feed, v.kill)
              if (v.pulse > 0.05 && rng() < 0.04 * v.pulse * spd) {
                seedBlob(Math.floor(rng() * GW), Math.floor(rng() * GH), 3)
              }
            }
            if (!imgData || !offCtx || typeof ctx.drawImage !== "function") {
              ctx.fillStyle = "#0e0d0c"; ctx.fillRect(0, 0, w, h); return
            }
            const light = v.invert >= 0.5
            const d = imgData.data, th = v.thresh, eTh = Math.max(0.05, th - 0.09)
            for (let i = 0; i < GW * GH; i++) {
              const val = V[i], o = i * 4
              if (val > th) {
                if (light) { d[o] = 20; d[o + 1] = 19; d[o + 2] = 17; d[o + 3] = 255 }
                else { d[o] = 237; d[o + 1] = 231; d[o + 2] = 220; d[o + 3] = 255 }
              } else if (val > eTh && v.edge > 0.15) {
                d[o] = 217; d[o + 1] = 93; d[o + 2] = 57; d[o + 3] = 255
              } else {
                if (light) { d[o] = 242; d[o + 1] = 237; d[o + 2] = 226; d[o + 3] = 255 }
                else { d[o] = 14; d[o + 1] = 13; d[o + 2] = 12; d[o + 3] = 255 }
              }
            }
            offCtx.putImageData(imgData, 0, 0)
            ctx.imageSmoothingEnabled = true
            ctx.drawImage(offCvs, 0, 0, w, h)
          },
        }
      }
    ),

    // ── 23 · AGREGAÇÃO FRACTAL DLA (Dendritic Coral Crystal) ────────────────
    OP_23_DLA_CORAL: makeOpSketch(
      {
        speed:  { label: "Velocidade", min: 0,    max: 3.0, step: 0.05, value: 0.85 },
        grain:  { label: "Raio Grão",  min: 1.8,  max: 6.5, step: 0.2,  value: 3.4 },
        rate:   { label: "Taxa Cresc", min: 1,    max: 16,  step: 1,    value: 6 },
        spin:   { label: "Rotação",    min: -1.0, max: 1.0, step: 0.05, value: 0.06 },
        scale:  { label: "Zoom",       min: 0.6,  max: 1.6, step: 0.05, value: 1.0 },
        accent: { label: "Cor Ponta",  min: 0.0,  max: 1.0, step: 0.05, value: 0.85 },
        invert: { label: "Papel/Tinta",min: 0,    max: 1,   step: 1,    value: 0 },
        seed:   { label: "Seed",       min: 1,    max: 32,  step: 1,    value: 23 },
      },
      (w, h, seed, initV) => {
        const rng = makeRng(seed * 887 + 31)
        let tree = [], maxR = 12
        const grow = (count, grainR) => {
          const limitR = Math.min(w, h) * 0.44
          const hitD2 = (grainR * 2.05) * (grainR * 2.05)
          for (let k = 0; k < count; k++) {
            if (tree.length > 760 || maxR > limitR) break
            const spawnR = Math.min(limitR + 14, maxR + 18)
            const a = rng() * Math.PI * 2
            let wx = Math.cos(a) * spawnR, wy = Math.sin(a) * spawnR
            for (let st = 0; st < 260; st++) {
              const ang = rng() * Math.PI * 2
              wx += Math.cos(ang) * grainR * 1.45 - wx * 0.015
              wy += Math.sin(ang) * grainR * 1.45 - wy * 0.015
              let stuck = false
              for (let i = tree.length - 1; i >= 0; i--) {
                const dx = wx - tree[i].x, dy = wy - tree[i].y
                if (dx * dx + dy * dy <= hitD2) {
                  const d = Math.hypot(wx, wy)
                  if (d > maxR) maxR = d
                  tree.push({ x: wx, y: wy, px: tree[i].x, py: tree[i].y })
                  stuck = true; break
                }
              }
              if (stuck) break
            }
          }
        }
        const reset = gR => { tree = [{ x: 0, y: 0, px: 0, py: 0 }]; maxR = 12; grow(95, gR) }
        reset(initV.grain)
        return {
          draw(ctx, _w, _h, spd, t, v) {
            if (spd > 0.001) {
              if (tree.length > 740 || maxR > Math.min(w, h) * 0.43) reset(v.grain)
              else grow(Math.max(1, Math.round(v.rate * spd)), v.grain)
            }
            const light = v.invert >= 0.5
            ctx.fillStyle = light ? "#f2ede2" : "#0e0d0c"
            ctx.fillRect(0, 0, w, h)
            ctx.save()
            ctx.translate(w * 0.5, h * 0.5)
            ctx.rotate(t * v.spin)
            ctx.scale(v.scale, v.scale)
            ctx.lineCap = "round"
            const total = Math.max(1, tree.length)
            for (let i = 1; i < tree.length; i++) {
              const nd = tree[i], age = i / total
              ctx.strokeStyle = age > 0.8 && v.accent > 0.15 ? "#d95d39" : (age > 0.52 && v.accent > 0.35 ? "#dfb06a" : (light ? "#141311" : "#ede7dc"))
              ctx.lineWidth = Math.max(0.8, v.grain * (0.95 - age * 0.42))
              ctx.beginPath(); ctx.moveTo(nd.px, nd.py); ctx.lineTo(nd.x, nd.y); ctx.stroke()
            }
            ctx.restore()
          },
        }
      }
    ),

    // ── 28 · VIDA ARQUITETÔNICA (Conway's Game of Life) ─────────────────────
    OP_28_CONWAY_ARCH: makeOpSketch(
      {
        speed:  { label: "Velocidade",  min: 0,    max: 3.0,  step: 0.05, value: 0.85 },
        cols:   { label: "Grade",       min: 16,   max: 52,   step: 2,    value: 30 },
        decay:  { label: "Memória",     min: 0.65, max: 0.97, step: 0.01, value: 0.86 },
        inject: { label: "Planadores",  min: 0.0,  max: 1.0,  step: 0.05, value: 0.5 },
        pad:    { label: "Espaço Cél.", min: 0.5,  max: 4.5,  step: 0.25, value: 1.5 },
        cobalt: { label: "Cor Colônia", min: 0.0,  max: 1.0,  step: 0.05, value: 0.85 },
        invert: { label: "Papel/Tinta", min: 0,    max: 1,    step: 1,    value: 0 },
        seed:   { label: "Seed",        min: 1,    max: 32,   step: 1,    value: 28 },
      },
      (w, h, seed, initV) => {
        const rng = makeRng(seed * 547 + 17)
        let cols = 30, rows = 17, cur = null, nxt = null, age = null, accum = 0
        const step = (decay, inject) => {
          let alive = 0
          for (let r = 0; r < rows; r++) {
            const rm = ((r - 1 + rows) % rows) * cols, r0 = r * cols, rp = ((r + 1) % rows) * cols
            for (let c = 0; c < cols; c++) {
              const cm = (c - 1 + cols) % cols, cp = (c + 1) % cols
              const nb = cur[rm + cm] + cur[rm + c] + cur[rm + cp] + cur[r0 + cm] + cur[r0 + cp] + cur[rp + cm] + cur[rp + c] + cur[rp + cp]
              const i = r0 + c, a = cur[i]
              const nextA = (a && (nb === 2 || nb === 3)) || (!a && nb === 3) ? 1 : 0
              nxt[i] = nextA; alive += nextA
              age[i] = nextA ? (a ? Math.min(2, age[i] + 0.25) : 1.0) : age[i] * decay
            }
          }
          const tmp = cur; cur = nxt; nxt = tmp
          if (alive < cols * rows * 0.06 || rng() < 0.08 * inject) {
            const rc = Math.floor(rng() * rows), cc = Math.floor(rng() * cols)
            for (const [dr, dc] of [[0, 1], [1, 2], [2, 0], [2, 1], [2, 2]]) {
              const idx = ((rc + dr) % rows) * cols + ((cc + dc) % cols)
              cur[idx] = 1; age[idx] = 1.0
            }
          }
        }
        const reset = cCount => {
          cols = Math.max(16, Math.round(cCount))
          rows = Math.max(10, Math.round(cols * (h / w)))
          cur = new Uint8Array(cols * rows); nxt = new Uint8Array(cols * rows); age = new Float32Array(cols * rows)
          for (let i = 0; i < cur.length; i++) { cur[i] = rng() < 0.28 ? 1 : 0; age[i] = cur[i] ? 1 : 0 }
          for (let g = 0; g < 14; g++) step(0.86, 0.5)
        }
        reset(initV.cols)
        return {
          draw(ctx, _w, _h, spd, _t, v) {
            if (Math.round(v.cols) !== cols) reset(v.cols)
            accum += spd * 0.24
            while (accum >= 1) { accum -= 1; step(v.decay, v.inject) }
            const light = v.invert >= 0.5
            ctx.fillStyle = light ? "#f2ede2" : "#0e0d0c"
            ctx.fillRect(0, 0, w, h)
            const cw = w / cols, ch = h / rows, pd = v.pad
            for (let r = 0; r < rows; r++) {
              for (let c = 0; c < cols; c++) {
                const i = r * cols + c, a = age[i]
                if (a < 0.08) continue
                const x = c * cw, y = r * ch
                if (cur[i]) {
                  if (a <= 1.05) {
                    ctx.fillStyle = "#d95d39"
                    ctx.beginPath(); ctx.arc(x + cw * 0.5, y + ch * 0.5, Math.min(cw, ch) * 0.36, 0, Math.PI * 2); ctx.fill()
                  } else if (a > 1.7 && v.cobalt > 0.15) {
                    ctx.fillStyle = "#3b6ee8"
                    ctx.fillRect(x + pd, y + pd, cw - pd * 2, ch - pd * 2)
                  } else {
                    ctx.fillStyle = light ? "#141311" : "#ede7dc"
                    ctx.fillRect(x + pd, y + pd, cw - pd * 2, ch - pd * 2)
                  }
                } else {
                  ctx.fillStyle = light ? `rgba(20,19,17,${a * 0.3})` : `rgba(237,231,220,${a * 0.3})`
                  const s = Math.min(cw, ch) * 0.45 * a
                  ctx.fillRect(x + (cw - s) * 0.5, y + (ch - s) * 0.5, s, s)
                }
              }
            }
          },
        }
      }
    ),

    // ═════════════════════════════════════════════════════════════════════════
    // ACERVO WiW · FXHASH (2 OBRAS p5.js ORIGINAIS ENRIQUECIDAS)
    // ═════════════════════════════════════════════════════════════════════════

    // 14 · ESTRUTURAS.14 (fxhash · WiW · 21 Paletas · Triângulos & Órbitas Cinéticas)
    WIW_14_ESTRUTURAS: makeOpSketch(
      {
        speed:   { label: "Velocidade",       min: 0,    max: 3.0, step: 0.05, value: 0.85 },
        seed:    { label: "Edição / Seed",    min: 1,    max: 100, step: 1,    value: 14 },
        palette: { label: "Paleta (1-21)",    min: 0,    max: 20,  step: 1,    value: 5 },
        count:   { label: "Triângulos",       min: 4,    max: 24,  step: 1,    value: 12 },
        orbits:  { label: "Escala Órbitas",   min: 0,    max: 2.2, step: 0.05, value: 1.0 },
        orbMode: { label: "Órbita (○/□)",     min: 0,    max: 1,   step: 1,    value: 0 },
        retract: { label: "Retorno Origem",   min: 0,    max: 1.0, step: 0.02, value: 0.0 },
        bgLight: { label: "Fundo (Esc/Cla)",  min: 0,    max: 1,   step: 1,    value: 0 },
        audio:   { label: "Reativ. Áudio",    min: 0,    max: 2.0, step: 0.05, value: 0.4 },
      },
      (w, h, seed, initV) => {
        const PALETTES = [
          ["#fceff9","#3a6ea5","#80ced7","#b75d69","#eacdc2"],
          ["#7a6c5d","#2a3d45","#ddc9b4","#bcac9b","#c17c74"],
          ["#001b2e","#0077b6","#00b4d8","#90e0ef","#caf0f8"],
          ["#0a0a0a","#8d99ae","#4a321c","#d77a61","#f97068"],
          ["#2b2d42","#8d99ae","#5d8798","#a30b37","#ea638c"],
          ["#2b2d42","#8d99ae","#2f444c","#cf5c36","#efc88b"],
          ["#151515","#8d99ae","#10422a","#a1e8cc","#a5ffd6"],
          ["#2b2d42","#8d99ae","#902923","#c08552","#895737"],
          ["#d05353","#36c9c6","#e4d6a7","#e9b44c","#191919"],
          ["#07beb8","#3dccc7","#68d8d6","#9ceaef","#c4fff9"],
          ["#21295c","#1b3b6f","#065a82","#1c7293","#9eb3c2"],
          ["#4f000b","#720026","#ce4257","#ff7f51","#ff9b54"],
          ["#23c9ff","#7cc6fe","#ccd5ff","#e7bbe3","#c884a6"],
          ["#bf3507","#cf4e1e","#df6736","#ef804d","#ff9964"],
          ["#027b7f","#ffa588","#d62957","#bf1e62","#572e4f"],
          ["#75727a","#997f87","#b88c87","#d39679","#f3a76d"],
          ["#281916","#e86786","#f4a1b5","#ffd2cb","#96b5ad"],
          ["#ed6464","#bf6370","#87586c","#574759","#1a1b1c"],
          ["#e6a06f","#9e9c71","#5e8271","#33454e","#242739"],
          ["#e63946","#f1faee","#a8dadc","#457b9d","#1d3557"],
          ["#adb5bd","#6c757d","#495057","#343a40","#212529"],
        ]
        const rng = makeRng(seed * 733 + 14)
        const rInt = (a, b) => Math.floor(rng() * (b - a + 1)) + a
        const tris = []
        const maxN = 24
        for (let i = 0; i < maxN; i++) {
          const pw1 = rng() * w, ph1 = rng() * h
          const pw2 = rng() * w, ph2 = rng() * h
          const pw3 = rng() * w, ph3 = rng() * h
          tris.push({
            pc: rInt(0, 4),
            ta1: Math.max(1.5, Math.min(w, h) * (0.004 + rng() * 0.012)),
            tm1: Math.max(1.5, Math.min(w, h) * (0.002 + rng() * 0.006)),
            pw1, ph1, pw2, ph2, pw3, ph3,
            opw1: pw1, oph1: ph1, opw2: pw2, oph2: ph2, opw3: pw3, oph3: ph3,
            strk: rInt(40, 235),
            opac1: rInt(35, 190),
            orb1: rInt(24, Math.round(Math.min(w, h) * 0.42)),
            oorb1: 0,
            phase: rng() * Math.PI * 2,
          })
          tris[i].oorb1 = tris[i].orb1
        }
        const frameColIdx = rInt(0, 4)

        // Pre-render subtle 5px dot-matrix background grid once per canvas size
        const hasOffscreen = typeof document !== "undefined" && typeof document.createElement === "function"
        const gridCanvas = hasOffscreen ? document.createElement("canvas") : null
        let gctx = null
        if (gridCanvas) {
          gridCanvas.width = w; gridCanvas.height = h
          const tmp = gridCanvas.getContext ? gridCanvas.getContext("2d") : null
          if (tmp && typeof tmp.fillRect === "function") gctx = tmp
        }
        const drawGridTo = (targetCtx, light) => {
          targetCtx.fillStyle = light ? "#f2efe9" : "#0b0b0c"
          targetCtx.fillRect(0, 0, w, h)
          targetCtx.fillStyle = light ? "rgba(40,40,44,0.22)" : "rgba(220,218,214,0.16)"
          const step = Math.max(8, Math.round(Math.min(w, h) / 72))
          for (let y = 0; y < h; y += step) {
            for (let x = 0; x < w; x += step) {
              targetCtx.fillRect(x, y, 1, 1)
            }
          }
        }
        let lastLight = -1

        return {
          draw(ctx, _w, _h, spd, simT, v, api) {
            const light = v.bgLight >= 0.5 ? 1 : 0
            if (gctx) {
              if (light !== lastLight) { lastLight = light; drawGridTo(gctx, light === 1) }
              ctx.drawImage(gridCanvas, 0, 0)
            } else {
              drawGridTo(ctx, light === 1)
            }

            const pal = PALETTES[Math.max(0, Math.min(PALETTES.length - 1, Math.round(v.palette)))]
            const activeN = Math.max(4, Math.min(maxN, Math.round(v.count)))
            const fft0 = (api && api.audio && api.audio.fft ? api.audio.fft[0] : 0) * v.audio
            const fft1 = (api && api.audio && api.audio.fft ? api.audio.fft[1] : 0) * v.audio
            const stepMag = spd * (1.2 + fft0 * 4.5)
            const pull = v.retract
            const rectOrb = v.orbMode >= 0.5

            for (let i = 0; i < activeN; i++) {
              const tr = tris[i]
              if (pull > 0.01) {
                const k = 0.04 + pull * 0.14
                tr.pw1 += (tr.opw1 - tr.pw1) * k
                tr.ph1 += (tr.oph1 - tr.ph1) * k
                tr.pw2 += (tr.opw2 - tr.pw2) * k
                tr.ph2 += (tr.oph2 - tr.ph2) * k
                tr.pw3 += (tr.opw3 - tr.pw3) * k
                tr.ph3 += (tr.oph3 - tr.ph3) * k
                tr.orb1 += (tr.oorb1 - tr.orb1) * k
              } else if (spd > 0.001) {
                const t = simT * 2.1 + tr.phase
                tr.pw1 += Math.sin(t * 1.13 + i) * stepMag
                tr.ph1 += Math.cos(t * 0.97 + i * 1.3) * stepMag
                tr.pw2 += Math.sin(t * 0.89 + i * 2.1) * stepMag
                tr.ph2 += Math.cos(t * 1.27 + i * 0.7) * stepMag
                tr.pw3 += Math.sin(t * 1.07 + i * 1.7) * stepMag
                tr.ph3 += Math.cos(t * 0.83 + i * 2.5) * stepMag
                tr.orb1 = Math.max(12, tr.orb1 + Math.sin(t * 0.7 + i) * stepMag * 0.8)
              }

              const col = pal[tr.pc % pal.length]
              // Triangle edges
              ctx.strokeStyle = col
              ctx.lineWidth = Math.max(1, tr.ta1 * 0.72)
              ctx.beginPath()
              ctx.moveTo(tr.pw1, tr.ph1)
              ctx.lineTo(tr.pw2, tr.ph2)
              ctx.lineTo(tr.pw3, tr.ph3)
              ctx.closePath()
              ctx.stroke()

              // Thick vertex anchor dots
              const ptR = Math.max(2, Math.min(28, tr.ta1 * tr.tm1 * 0.14 + fft0 * 8))
              ctx.fillStyle = col
              for (const [vx, vy] of [[tr.pw1, tr.ph1], [tr.pw2, tr.ph2], [tr.pw3, tr.ph3]]) {
                ctx.beginPath(); ctx.arc(vx, vy, ptR, 0, Math.PI * 2); ctx.fill()
              }

              // Orbits around vertices
              if (v.orbits > 0.02) {
                const rad = Math.max(4, tr.orb1 * 0.5 * v.orbits * (1 + fft1 * 0.35))
                const alpha = Math.max(0.06, Math.min(0.82, tr.opac1 / 255))
                const g = light ? Math.round(tr.strk * 0.45) : Math.min(255, Math.round(tr.strk + 40))
                ctx.strokeStyle = `rgba(${g},${g},${g},${alpha})`
                ctx.lineWidth = Math.max(0.8, tr.ta1 * 0.45)
                for (const [vx, vy] of [[tr.pw1, tr.ph1], [tr.pw2, tr.ph2], [tr.pw3, tr.ph3]]) {
                  if (rectOrb) {
                    ctx.strokeRect(vx - rad, vy - rad, rad * 2, rad * 2)
                  } else {
                    ctx.beginPath(); ctx.arc(vx, vy, rad, 0, Math.PI * 2); ctx.stroke()
                  }
                }
              }
            }

            // Signature WiW depth glaze + architectural border frame
            ctx.fillStyle = light ? "rgba(255,255,255,0.08)" : "rgba(0,0,0,0.16)"
            ctx.fillRect(0, 0, w, h)
            ctx.strokeStyle = pal[frameColIdx % pal.length]
            ctx.lineWidth = Math.max(4, Math.min(w, h) * 0.012)
            ctx.strokeRect(ctx.lineWidth * 0.5, ctx.lineWidth * 0.5, w - ctx.lineWidth, h - ctx.lineWidth)
          },
        }
      }
    ),

    // 15 · SISTEMAS.15 (fxhash · WiW · 21 Paletas · Arcos Concêntricos, Béziers & Blends)
    WIW_15_SISTEMAS: makeOpSketch(
      {
        speed:   { label: "Velocidade",       min: 0,    max: 3.0, step: 0.05, value: 0.8 },
        seed:    { label: "Edição / Seed",    min: 1,    max: 100, step: 1,    value: 15 },
        palette: { label: "Paleta (1-21)",    min: 0,    max: 20,  step: 1,    value: 12 },
        nodes:   { label: "Arcos / Nós",      min: 6,    max: 26,  step: 1,    value: 16 },
        geom:    { label: "Forma (0:R 1:Q 2:A)", min: 0, max: 2,   step: 1,    value: 0 },
        beziers: { label: "Linhas Bézier",    min: 0,    max: 1.5, step: 0.05, value: 1.0 },
        blend:   { label: "Blend (Dif/HL/SL)",min: 0,    max: 3,   step: 1,    value: 0 },
        decay:   { label: "Rastro / Decay",   min: 0.0,  max: 0.14,step: 0.005,value: 0.015 },
        audio:   { label: "Reativ. Áudio",    min: 0,    max: 2.0, step: 0.05, value: 0.45 },
      },
      (w, h, seed, initV) => {
        const PALETTES = [
          ["#470063","#3a6ea5","#80ced7","#b75d69","#eacdc2"],
          ["#7a6c5d","#2a3d45","#ddc9b4","#bcac9b","#c17c74"],
          ["#001b2e","#0077b6","#00b4d8","#90e0ef","#caf0f8"],
          ["#0a0a0a","#8d99ae","#4a321c","#d77a61","#f97068"],
          ["#2b2d42","#8d99ae","#5d8798","#a30b37","#ea638c"],
          ["#2b2d42","#8d99ae","#2f444c","#cf5c36","#efc88b"],
          ["#151515","#8d99ae","#10422a","#a1e8cc","#a5ffd6"],
          ["#2b2d42","#8d99ae","#902923","#c08552","#895737"],
          ["#d05353","#36c9c6","#464e47","#e9b44c","#191919"],
          ["#3c1518","#69140e","#a44200","#d58936","#f2f3ae"],
          ["#160f29","#246a73","#368f8b","#f3dfc1","#ddbea8"],
          ["#4f000b","#720026","#ce4257","#ff7f51","#ff9b54"],
          ["#f72585","#7209b7","#3a0ca3","#4361ee","#4cc9f0"],
          ["#3a2e39","#1e555c","#f4d8cd","#edb183","#f15152"],
          ["#027b7f","#ffa588","#d62957","#bf1e62","#572e4f"],
          ["#1e0a15","#b05c0e","#8a8580","#336647","#4e3d2c"],
          ["#281916","#e86786","#f4a1b5","#ffd2cb","#96b5ad"],
          ["#ed6464","#bf6370","#87586c","#574759","#1a1b1c"],
          ["#e6a06f","#9e9c71","#5e8271","#33454e","#242739"],
          ["#e63946","#f1faee","#a8dadc","#457b9d","#1d3557"],
          ["#adb5bd","#6c757d","#495057","#343a40","#212529"],
        ]
        const BLENDS = ["difference", "hard-light", "soft-light", "source-over"]
        const PI_ANGLES = [45, 90, 135, 180, 225, 270, 315, 360].map(d => (d * Math.PI) / 180)
        const rng = makeRng(seed * 977 + 15)
        const rInt = (a, b) => Math.floor(rng() * (b - a + 1)) + a

        const maxN = 26
        const arcs = []
        const lines = []
        const unit = Math.min(w, h)
        for (let i = 0; i < maxN; i++) {
          const ang0 = rng() * Math.PI * 2
          const span = PI_ANGLES[rInt(0, PI_ANGLES.length - 1)]
          arcs.push({
            x: rng() * w,
            y: rng() * h,
            tam: unit * (0.09 + rng() * 0.14),
            start: ang0,
            end: ang0 + span,
            colIdx: rInt(0, 4),
            lw: 0.6 + rng() * 1.4,
            vx: 0.35 + rng() * 1.4,
            vy: 0.35 + rng() * 1.4,
            dir: rng() < 0.5 ? 1 : -1,
            phase: rng() * Math.PI * 2,
          })
        }
        for (let i = 0; i < maxN - 1; i++) {
          lines.push({
            colIdx: rInt(0, 4),
            lw: 0.5 + rng() * 1.6,
            cp1x: w * (0.2 + rng() * 0.6),
            cp1y: h * (0.2 + rng() * 0.6),
            cp2x: w * (0.2 + rng() * 0.6),
            cp2y: h * (0.2 + rng() * 0.6),
            straight: rng() < 0.45,
          })
        }

        // Persistent accumulation buffer so blends + trails stay crisp
        const hasOffscreen = typeof document !== "undefined" && typeof document.createElement === "function"
        const acc = hasOffscreen ? document.createElement("canvas") : null
        let actx = null
        if (acc) {
          acc.width = w; acc.height = h
          const tmp = acc.getContext ? acc.getContext("2d") : null
          if (tmp && typeof tmp.fillRect === "function") actx = tmp
        }
        if (actx) {
          actx.fillStyle = "#101014"
          actx.fillRect(0, 0, w, h)
          // Subtle architectural texture lines on init
          actx.strokeStyle = "rgba(255,255,255,0.035)"
          actx.lineWidth = 1
          for (let i = 0; i < 60; i++) {
            const rx = rng() * w, ry = rng() * h, len = 20 + rng() * 120
            actx.beginPath(); actx.moveTo(rx, ry); actx.lineTo(rx + len, ry); actx.stroke()
          }
        }

        const hexRgba = (hex, a) => {
          const n = parseInt(hex.slice(1), 16)
          return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`
        }

        return {
          draw(ctx, _w, _h, spd, simT, v, api) {
            const dst = actx || ctx
            const pal = PALETTES[Math.max(0, Math.min(PALETTES.length - 1, Math.round(v.palette)))]
            const activeN = Math.max(6, Math.min(maxN, Math.round(v.nodes)))
            const geom = Math.round(v.geom)
            const blendIdx = Math.max(0, Math.min(BLENDS.length - 1, Math.round(v.blend)))
            const fft0 = (api && api.audio && api.audio.fft ? api.audio.fft[0] : 0) * v.audio
            const fft1 = (api && api.audio && api.audio.fft ? api.audio.fft[1] : 0) * v.audio

            // Gentle decay so trails evolve infinitely without saturating to pure white/black
            if (v.decay > 0.0005) {
              dst.globalCompositeOperation = "source-over"
              dst.fillStyle = `rgba(14, 14, 18, ${v.decay})`
              dst.fillRect(0, 0, w, h)
            }

            // Animate nodes along smooth harmonic trajectories
            const step = spd * (1.0 + fft0 * 2.5)
            for (let i = 0; i < activeN; i++) {
              const a = arcs[i]
              if (step > 0.001) {
                a.x = (a.x + Math.sin(simT * a.vx + a.phase) * 0.9 * step + w) % w
                a.y = (a.y + Math.cos(simT * a.vy + a.phase) * 0.9 * step + h) % h
                a.start += 0.008 * a.dir * step
                a.end += 0.008 * a.dir * step
              }
            }

            // Layer 1: Bézier & structural lines connecting consecutive arc centers
            if (v.beziers > 0.02) {
              dst.globalCompositeOperation = BLENDS[blendIdx]
              const lineAlpha = Math.min(0.45, 0.08 * v.beziers * (1 + fft1 * 1.2))
              for (let i = 0; i < activeN - 1; i++) {
                const ln = lines[i], a0 = arcs[i], a1 = arcs[i + 1]
                dst.strokeStyle = hexRgba(pal[ln.colIdx % pal.length], lineAlpha)
                dst.lineWidth = ln.lw * Math.max(0.5, v.beziers)
                dst.beginPath()
                dst.moveTo(a0.x, a0.y)
                if (typeof dst.bezierCurveTo === "function") {
                  dst.bezierCurveTo(ln.cp1x, ln.cp1y, ln.cp2x, ln.cp2y, a1.x, a1.y)
                } else {
                  dst.lineTo(a1.x, a1.y)
                }
                dst.stroke()
                if (ln.straight) {
                  dst.beginPath(); dst.moveTo(a0.x, a0.y); dst.lineTo(a1.x, a1.y); dst.stroke()
                }
              }
            }

            // Layer 2: Concentric arcs & orthogonal rectangles
            dst.globalCompositeOperation = blendIdx === 0 ? "soft-light" : BLENDS[blendIdx]
            const arcAlpha = Math.min(0.5, 0.09 + fft0 * 0.14)
            for (let i = 0; i < activeN; i++) {
              const a = arcs[i]
              const r = a.tam * (1 + fft1 * 0.25)
              dst.strokeStyle = hexRgba(pal[a.colIdx % pal.length], arcAlpha)
              dst.lineWidth = a.lw
              const mults = geom === 2 ? [0.25, 0.5, 1.0, 1.5, 2.0] : [0.25, 0.5, 1.0, 2.0]
              for (const m of mults) {
                dst.beginPath()
                dst.arc(a.x, a.y, Math.max(4, r * m), a.start, a.end)
                dst.stroke()
              }
              if (geom === 0) {
                dst.strokeRect(a.x - r * 0.5, a.y - r * 0.25, r, r * 0.5)
                dst.strokeRect(a.x - r, a.y - r * 0.5, r * 2, r)
                dst.strokeRect(a.x - r * 0.5, a.y - r, r, r * 2)
              } else if (geom === 1) {
                dst.strokeRect(a.x - r * 0.5, a.y - r * 0.5, r, r)
                dst.strokeRect(a.x - r, a.y - r, r * 2, r * 2)
                dst.strokeRect(a.x - r * 0.25, a.y - r * 0.25, r * 0.5, r * 0.5)
              }
            }

            dst.globalCompositeOperation = "source-over"
            if (actx) ctx.drawImage(acc, 0, 0)
          },
        }
      }
    ),
  })
})()
