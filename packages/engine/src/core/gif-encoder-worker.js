// ═══════════════════════════════════════════════════════════════════════════
// packages/engine/src/core/gif-encoder-worker.js
//
// Off-thread High-Quality GIF Encoder Web Worker (gifenc + Dithering + Alpha)
//   - Suporta Quantização perceptual (até 256 cores)
//   - 3 modos de Dithering: "floyd" (Floyd-Steinberg), "bayer" (4×4 ordenado), "none"
//   - Transparência real 1-bit (para máscaras GIF Alpha do próprio DERIVA!)
// ═══════════════════════════════════════════════════════════════════════════
import { GIFEncoder, quantize, applyPalette } from "gifenc"

const BAYER_4X4 = [
   0,  8,  2, 10,
  12,  4, 14,  6,
   3, 11,  1,  9,
  15,  7, 13,  5,
]

function clamp255(v) {
  return v < 0 ? 0 : v > 255 ? 255 : v | 0
}

function applyBayerDither(rgba, width, height, strength = 22) {
  const out = new Uint8ClampedArray(rgba)
  for (let y = 0; y < height; y++) {
    const row = (y & 3) * 4
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4
      if (out[idx + 3] < 128) continue
      const b = (BAYER_4X4[row + (x & 3)] / 16 - 0.5) * strength
      out[idx] = clamp255(out[idx] + b)
      out[idx + 1] = clamp255(out[idx + 1] + b)
      out[idx + 2] = clamp255(out[idx + 2] + b)
    }
  }
  return out
}

function applyFloydSteinberg(rgba, width, height, palette, hasAlpha, transparentIndex) {
  const buf = new Float32Array(rgba.length)
  for (let i = 0; i < rgba.length; i++) buf[i] = rgba[i]
  const indexed = new Uint8Array(width * height)
  const palLen = palette.length

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const p = y * width + x
      const i = p * 4
      if (hasAlpha && buf[i + 3] < 128) {
        indexed[p] = transparentIndex
        continue
      }
      const r = clamp255(buf[i])
      const g = clamp255(buf[i + 1])
      const b = clamp255(buf[i + 2])

      let best = 0
      let bestDist = Infinity
      for (let k = 0; k < palLen; k++) {
        if (hasAlpha && k === transparentIndex) continue
        const c = palette[k]
        const dr = r - c[0]
        const dg = g - c[1]
        const db = b - c[2]
        const d = dr * dr * 0.299 + dg * dg * 0.587 + db * db * 0.114
        if (d < bestDist) {
          bestDist = d
          best = k
        }
      }

      indexed[p] = best
      const c = palette[best]
      const er = r - c[0]
      const eg = g - c[1]
      const eb = b - c[2]

      const spread = (nx, ny, w) => {
        if (nx < 0 || nx >= width || ny >= height) return
        const ni = (ny * width + nx) * 4
        if (hasAlpha && buf[ni + 3] < 128) return
        buf[ni] += er * w
        buf[ni + 1] += eg * w
        buf[ni + 2] += eb * w
      }
      spread(x + 1, y, 7 / 16)
      spread(x - 1, y + 1, 3 / 16)
      spread(x, y + 1, 5 / 16)
      spread(x + 1, y + 1, 1 / 16)
    }
  }
  return indexed
}

let gif = null
let cfg = { width: 512, height: 512, delayMs: 42, maxColors: 256, dither: "floyd", transparent: false }
let frameCount = 0

self.onmessage = (ev) => {
  const msg = ev.data
  if (!msg || typeof msg !== "object") return
  try {
    if (msg.type === "init") {
      cfg = {
        width: msg.width || 512,
        height: msg.height || 512,
        delayMs: Math.max(16, Math.round(1000 / Math.max(1, msg.fps || 24))),
        maxColors: Math.max(16, Math.min(256, Math.round(msg.maxColors || 256))),
        dither: msg.dither || "floyd",
        transparent: Boolean(msg.transparent),
      }
      gif = GIFEncoder()
      frameCount = 0
      self.postMessage({ type: "ready" })
      return
    }

    if (msg.type === "frame") {
      if (!gif) throw new Error("GIF worker não inicializado")
      const rgba = new Uint8ClampedArray(msg.rgba)
      const { width, height, delayMs, maxColors, dither, transparent } = cfg
      const quantFormat = transparent ? "rgba4444" : "rgb565"
      const palette = quantize(rgba, maxColors, {
        format: quantFormat,
        oneBitAlpha: transparent,
        clearAlpha: transparent,
      })

      let transparentIndex = -1
      if (transparent) {
        transparentIndex = palette.findIndex((c) => c.length >= 4 && c[3] === 0)
        if (transparentIndex < 0) {
          if (palette.length < 256) {
            transparentIndex = palette.length
            palette.push([0, 0, 0, 0])
          } else {
            transparentIndex = palette.length - 1
            palette[transparentIndex] = [0, 0, 0, 0]
          }
        }
      }

      let index
      if (dither === "floyd") {
        index = applyFloydSteinberg(rgba, width, height, palette, transparent, transparentIndex)
      } else if (dither === "bayer") {
        const dithered = applyBayerDither(rgba, width, height, 24)
        index = applyPalette(dithered, palette, quantFormat)
      } else {
        index = applyPalette(rgba, palette, quantFormat)
      }

      gif.writeFrame(index, width, height, {
        palette,
        delay: delayMs,
        repeat: 0,
        transparent,
        transparentIndex: transparent ? transparentIndex : 0,
        dispose: transparent ? 2 : 1,
      })
      frameCount++
      self.postMessage({ type: "progress", frameCount })
      return
    }

    if (msg.type === "finish") {
      if (!gif) throw new Error("GIF worker não inicializado")
      gif.finish()
      const bytes = gif.bytes()
      const copy = new Uint8Array(bytes)
      gif = null
      self.postMessage({ type: "done", buffer: copy.buffer, frameCount }, [copy.buffer])
    }
  } catch (err) {
    self.postMessage({ type: "error", message: err?.message || String(err) })
  }
}
