// ═══════════════════════════════════════════════════════════════════════════
// packages/engine/src/core/render-exporter.js
//
// Motor Unificado de Renderização & Captura do Maquinário (v2.3.0):
//   - Fase 1 (Web + Desktop):
//       • MP4 H.264 / H.265 / AV1 via WebCodecs (`CanvasSource`) + Mediabunny
//         (hardware-accelerated GPU, faststart, keyframes 1s, StreamTarget em disco)
//       • Fallback automático para MediaRecorder (WebM VP9/VP8) se WebCodecs ausente
//       • GIF de Alta Qualidade em Web Worker (`gifenc`: Floyd-Steinberg, Bayer 4×4,
//         Nenhum + Transparência real 1-bit Alpha para gerar máscaras do DERIVA!)
//       • Sequência PNG / WebP empacotada em `.zip` (STORE lossless zero-dep)
//       • Modo Ao Vivo (rAF) E Modo Offline Determinístico Frame-a-Frame (`dt` exato)
//         com calculadora de Loop Perfeito em Compassos BPM (2/4/8/16 compassos!)
//   - Base Fase 2 (Desktop Electron `.exe` com FFmpeg + Gifski embarcados):
//       • Pipe `rawvideo rgba` → FFmpeg (H.264 NVENC/VideoToolbox/libx264,
//         ProRes 4444 10-bit Alpha, ProRes 422 HQ, HAP Q / HAP Q Alpha p/ Resolume,
//         FFV1 Lossless, WebP Animado, 2-Pass GIF `palettegen=stats_mode=diff`)
//       • Pipe `rawvideo rgba` → FFmpeg → `Gifski` (Rust / pngquant temporal dither)
// ═══════════════════════════════════════════════════════════════════════════
import {
  Output,
  Mp4OutputFormat,
  WebMOutputFormat,
  BufferTarget,
  StreamTarget,
  CanvasSource,
  MediaStreamAudioTrackSource,
} from "mediabunny"

export const RENDER_SOURCES = [
  { id: "pgm",    label: "Saída PGM (Telão)",        desc: "Saída final com Mixer A/B, Master FX e Camadas Master." },
  { id: "deckA",  label: "Deck A Isolado",           desc: "Apenas o Deck A com sua árvore de camadas e FX." },
  { id: "deckB",  label: "Deck B Isolado",           desc: "Apenas o Deck B (prévia) com suas camadas e FX." },
  { id: "alpha",  label: "PGM · Fundo Transparente", desc: "Extrai fundo preto como Canal Alpha real (ideal p/ Máscara GIF ou ProRes 4444)." },
]

export const RENDER_RESOLUTIONS = [
  { id: "canvas",    label: "Canvas Atual",          w: 0,    h: 0 },
  { id: "hd720",     label: "1280×720 · 16:9 HD",    w: 1280, h: 720 },
  { id: "fhd1080",   label: "1920×1080 · 16:9 FHD",  w: 1920, h: 1080 },
  { id: "uhd4k",     label: "3840×2160 · 16:9 4K",   w: 3840, h: 2160 },
  { id: "reels916",  label: "1080×1920 · 9:16 Reels",w: 1080, h: 1920 },
  { id: "feed45",    label: "1080×1350 · 4:5 IG",    w: 1080, h: 1350 },
  { id: "square1080",label: "1080×1080 · 1:1 Feed",  w: 1080, h: 1080 },
  { id: "gif720",    label: "720×405 · GIF HD",      w: 720,  h: 405 },
  { id: "mask512",   label: "512×512 · Máscara GIF", w: 512,  h: 512 },
]

export const RENDER_FORMATS = [
  // Fase 1 — Web + Desktop (WebCodecs / Worker / Zero-install)
  { id: "mp4-h264",       label: "MP4 · H.264 (WebCodecs GPU)", ext: "mp4",  mime: "video/mp4",        tier: "web",     alpha: false, desc: "Compatibilidade total (Reels, X, YouTube, Portfólio) com faststart e GPU." },
  { id: "webm-vp9",       label: "WebM · VP9 (WebCodecs)",      ext: "webm", mime: "video/webm",       tier: "web",     alpha: false, desc: "Alta eficiência para web moderna e portfólio." },
  { id: "gif-worker",     label: "GIF · Alta Qualidade (Web)",  ext: "gif",  mime: "image/gif",        tier: "web",     alpha: true,  desc: "Quantização 256 cores + Floyd-Steinberg / Bayer + Alpha 1-bit no Worker." },
  { id: "png-zip",        label: "Sequência PNG · Lossless ZIP",ext: "zip",  mime: "application/zip",  tier: "web",     alpha: true,  desc: "Frames PNG 100% sem perda com canal Alpha real empacotados em .zip." },
  { id: "webp-zip",       label: "Sequência WebP · ZIP",        ext: "zip",  mime: "application/zip",  tier: "web",     alpha: true,  desc: "Frames WebP 24-bit + Alpha 8-bit suave empacotados em .zip." },

  // Fase 2 — Desktop Electron Pro (FFmpeg + Gifski embarcados)
  { id: "pro-h264",       label: "PRO · MP4 H.264 (NVENC / x264)", ext: "mp4",  mime: "video/mp4",        tier: "desktop", alpha: false, desc: "FFmpeg nativo com GPU NVENC/VideoToolbox/AMF ou libx264 CRF 16." },
  { id: "pro-prores-4444",label: "PRO · Apple ProRes 4444 (Alpha)",ext: "mov",  mime: "video/quicktime",  tier: "desktop", alpha: true,  desc: "Master 10-bit com Canal Alpha real (DaVinci Resolve, After Effects, Bienal)." },
  { id: "pro-prores-422", label: "PRO · Apple ProRes 422 HQ",      ext: "mov",  mime: "video/quicktime",  tier: "desktop", alpha: false, desc: "Master broadcast 10-bit 4:2:2 para edição e projeção de galeria." },
  { id: "pro-hap-qa",     label: "PRO · HAP Q Alpha (Resolume/VJ)",ext: "mov",  mime: "video/quicktime",  tier: "desktop", alpha: true,  desc: "Decodificado direto na GPU — padrão ouro p/ Resolume, TouchDesigner e VDMX." },
  { id: "pro-ffv1",       label: "PRO · FFV1 Lossless (Arquivo)",  ext: "mkv",  mime: "video/x-matroska", tier: "desktop", alpha: true,  desc: "Compressão 100% sem perdas (RGBA) para arquivamento museológico." },
  { id: "pro-gifski",     label: "PRO · GIF Cinema (Gifski Rust)", ext: "gif",  mime: "image/gif",        tier: "desktop", alpha: false, desc: "Paleta por frame + dithering temporal (pngquant): zero banding em shaders." },
  { id: "pro-gif-2pass",  label: "PRO · GIF 2-Pass FFmpeg",        ext: "gif",  mime: "image/gif",        tier: "desktop", alpha: true,  desc: "palettegen=stats_mode=diff + sierra2_4a/bayer — máximo controle de peso MB." },
  { id: "pro-webp-anim",  label: "PRO · Animated WebP (Alpha 8b)", ext: "webp", mime: "image/webp",       tier: "desktop", alpha: true,  desc: "24-bit + Alpha suave em arquivo único — 5×–8× menor que GIF." },
]

export const RENDER_PRESETS = [
  {
    id: "reels-60",
    label: "Reels / Shorts 9:16",
    tag: "SOCIAL",
    config: { mode: "live", source: "pgm", format: "mp4-h264", resolution: "reels916", fps: 60, bitrateMbps: 16, supersample: 1, audio: false },
  },
  {
    id: "portfolio-1080",
    label: "Portfólio 1080p MP4",
    tag: "WEB",
    config: { mode: "offline", source: "pgm", format: "mp4-h264", resolution: "fhd1080", fps: 60, bitrateMbps: 14, durationMode: "bars", bpmBars: 4, supersample: 1, audio: false },
  },
  {
    id: "bpm-loop",
    label: "Loop Perfeito BPM",
    tag: "LOOP",
    config: { mode: "offline", source: "pgm", format: "mp4-h264", resolution: "hd720", fps: 60, bitrateMbps: 12, durationMode: "bars", bpmBars: 4, supersample: 1, audio: false },
  },
  {
    id: "gif-art",
    label: "GIF Arte Generativa",
    tag: "GIF",
    config: { mode: "offline", source: "pgm", format: "gif-worker", resolution: "gif720", fps: 24, durationMode: "bars", bpmBars: 2, gifDither: "floyd", gifMaxColors: 256, alphaLumaCut: false },
  },
  {
    id: "gif-alpha-deriva",
    label: "Máscara GIF Alpha (DERIVA)",
    tag: "ALPHA",
    config: { mode: "offline", source: "alpha", format: "gif-worker", resolution: "mask512", fps: 24, durationMode: "bars", bpmBars: 2, gifDither: "bayer", gifMaxColors: 128, alphaLumaCut: true, alphaThreshold: 22 },
  },
  {
    id: "prores-master",
    label: "ProRes 4444 Alpha (4K/FHD)",
    tag: "PRO",
    config: { mode: "offline", source: "alpha", format: "pro-prores-4444", resolution: "fhd1080", fps: 60, durationMode: "bars", bpmBars: 4, supersample: 1 },
  },
  {
    id: "hap-resolume",
    label: "HAP Q Alpha (Resolume)",
    tag: "VJ",
    config: { mode: "offline", source: "pgm", format: "pro-hap-qa", resolution: "fhd1080", fps: 60, durationMode: "bars", bpmBars: 4, supersample: 1 },
  },
  {
    id: "gifski-cinema",
    label: "GIF Cinema (Gifski)",
    tag: "PRO GIF",
    config: { mode: "offline", source: "pgm", format: "pro-gifski", resolution: "gif720", fps: 30, durationMode: "bars", bpmBars: 2, gifskiQuality: 90 },
  },
]

export const DEFAULT_RENDER_CONFIG = {
  mode: "offline",          // "live" | "offline"
  source: "pgm",            // "pgm" | "deckA" | "deckB" | "alpha"
  format: "mp4-h264",       // id from RENDER_FORMATS
  resolution: "hd720",      // id from RENDER_RESOLUTIONS
  customW: 1280,
  customH: 720,
  fps: 60,
  bitrateMbps: 14,
  durationMode: "bars",     // "bars" | "seconds"
  bpmBars: 4,               // 1, 2, 4, 8, 16 compassos (4 beats/bar)
  durationSec: 8,
  supersample: 1,           // 1 | 2
  audio: false,
  gifDither: "floyd",       // "floyd" | "bayer" | "none"
  gifMaxColors: 256,
  gifskiQuality: 90,
  alphaLumaCut: false,      // extrai fundo preto como transparência real
  alphaThreshold: 20,       // 0..120
  fileNameBase: "maquinario-render",
}

export function computeBpmLoopDuration(bpm, bars = 4, beatsPerBar = 4) {
  const safeBpm = Math.max(30, Math.min(300, Number(bpm) || 120))
  const safeBars = Math.max(1, Math.min(64, Number(bars) || 4))
  return (60 / safeBpm) * beatsPerBar * safeBars
}

export function resolveRenderDimensions(cfg, fallbackW = 1280, fallbackH = 720) {
  const preset = RENDER_RESOLUTIONS.find((r) => r.id === cfg.resolution)
  let w = preset && preset.w > 0 ? preset.w : (Number(cfg.customW) || fallbackW || 1280)
  let h = preset && preset.h > 0 ? preset.h : (Number(cfg.customH) || fallbackH || 720)
  if (cfg.resolution === "canvas") {
    w = fallbackW || 1280
    h = fallbackH || 720
  }
  // H.264 / YUV420 requires even dimensions!
  w = Math.max(64, Math.round(w / 2) * 2)
  h = Math.max(64, Math.round(h / 2) * 2)
  return { width: w, height: h }
}

// ── Zero-dependency STORE ZIP builder (for Lossless PNG/WebP sequences) ─────
const CRC_TABLE = (() => {
  const t = new Uint32Array(256)
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1)
    t[n] = c >>> 0
  }
  return t
})()

function crc32(bytes) {
  let c = 0xffffffff
  for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

export function buildStoreZip(entries) {
  const enc = new TextEncoder()
  const parts = []
  const central = []
  let offset = 0

  for (const { name, data } of entries) {
    const nameBytes = enc.encode(name)
    const crc = crc32(data)
    const size = data.length

    const local = new Uint8Array(30 + nameBytes.length)
    const lv = new DataView(local.buffer)
    lv.setUint32(0, 0x04034b50, true)
    lv.setUint16(4, 20, true)
    lv.setUint16(8, 0, true) // STORE
    lv.setUint32(14, crc, true)
    lv.setUint32(18, size, true)
    lv.setUint32(22, size, true)
    lv.setUint16(26, nameBytes.length, true)
    local.set(nameBytes, 30)
    parts.push(local, data)

    const cd = new Uint8Array(46 + nameBytes.length)
    const cv = new DataView(cd.buffer)
    cv.setUint32(0, 0x02014b50, true)
    cv.setUint16(4, 20, true)
    cv.setUint16(6, 20, true)
    cv.setUint16(10, 0, true)
    cv.setUint32(16, crc, true)
    cv.setUint32(20, size, true)
    cv.setUint32(24, size, true)
    cv.setUint16(28, nameBytes.length, true)
    cv.setUint32(42, offset, true)
    cd.set(nameBytes, 46)
    central.push(cd)

    offset += local.length + size
  }

  let cdSize = 0
  for (const c of central) cdSize += c.length
  const eocd = new Uint8Array(22)
  const ev = new DataView(eocd.buffer)
  ev.setUint32(0, 0x06054b50, true)
  ev.setUint16(8, entries.length, true)
  ev.setUint16(10, entries.length, true)
  ev.setUint32(12, cdSize, true)
  ev.setUint32(16, offset, true)

  return new Blob([...parts, ...central, eocd], { type: "application/zip" })
}

// ── Alpha Key helper (converts black/near-black void into clean transparency) ─
function applyLumaAlphaKey(imageData, threshold = 20) {
  const d = imageData.data
  const tLo = Math.max(2, threshold)
  const tHi = tLo + 18
  for (let i = 0; i < d.length; i += 4) {
    const luma = d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114
    if (luma <= tLo) {
      d[i + 3] = 0
    } else if (luma < tHi) {
      const f = (luma - tLo) / (tHi - tLo)
      d[i + 3] = Math.round(d[i + 3] * f)
    }
  }
}

export async function detectWebRenderCapabilities() {
  const hasWebCodecs = typeof VideoEncoder !== "undefined" && typeof VideoFrame !== "undefined"
  let h264Hw = false
  let vp9Ok = false
  if (hasWebCodecs && typeof VideoEncoder.isConfigSupported === "function") {
    try {
      const r1 = await VideoEncoder.isConfigSupported({
        codec: "avc1.4d0034",
        width: 1280,
        height: 720,
        bitrate: 8_000_000,
        framerate: 60,
        hardwareAcceleration: "prefer-hardware",
      })
      h264Hw = Boolean(r1?.supported)
    } catch {}
    try {
      const r2 = await VideoEncoder.isConfigSupported({
        codec: "vp09.00.41.08",
        width: 1280,
        height: 720,
        bitrate: 8_000_000,
        framerate: 60,
      })
      vp9Ok = Boolean(r2?.supported)
    } catch {}
  }
  const hasFileSystemAccess = typeof window !== "undefined" && typeof window.showSaveFilePicker === "function"
  const desktop = typeof window !== "undefined" ? window.maquinarioDesktop : null
  let nativeCaps = null
  if (desktop && typeof desktop.nativeGetRenderCapabilities === "function") {
    try {
      nativeCaps = await desktop.nativeGetRenderCapabilities()
    } catch {}
  }
  return {
    hasWebCodecs,
    h264Hw,
    vp9Ok,
    hasFileSystemAccess,
    hasMediaRecorder: typeof MediaRecorder !== "undefined",
    desktopPro: nativeCaps,
  }
}

/**
 * Cria o controlador de Renderização & Captura acoplado ao `runtime` do Maquinário.
 */
export function createRenderExporter({ runtime, onProgress, onDone, onError }) {
  let active = false
  let cancelled = false
  let stopRequested = false

  function emitProgress(patch) {
    if (typeof onProgress === "function") onProgress(patch)
  }

  function blitSourceToCaptureCanvas(srcCanvas, dstCanvas, dstCtx, alphaKey, alphaThresh) {
    const sw = srcCanvas.width || 1280
    const sh = srcCanvas.height || 720
    const dw = dstCanvas.width
    const dh = dstCanvas.height
    dstCtx.clearRect(0, 0, dw, dh)
    if (!alphaKey) {
      dstCtx.fillStyle = "#000000"
      dstCtx.fillRect(0, 0, dw, dh)
    }
    // Cover-crop cleanly when aspect ratio differs (e.g. 16:9 canvas -> 9:16 Reels or 1:1 Feed)
    const scale = Math.max(dw / sw, dh / sh)
    const rw = sw * scale
    const rh = sh * scale
    const dx = (dw - rw) * 0.5
    const dy = (dh - rh) * 0.5
    dstCtx.imageSmoothingEnabled = true
    dstCtx.imageSmoothingQuality = "high"
    dstCtx.drawImage(srcCanvas, dx, dy, rw, rh)
    if (alphaKey) {
      const img = dstCtx.getImageData(0, 0, dw, dh)
      applyLumaAlphaKey(img, alphaThresh)
      dstCtx.putImageData(img, 0, 0)
    }
  }

  async function start(rawCfg = {}) {
    if (active) throw new Error("Já existe uma renderização em andamento")
    active = true
    cancelled = false
    stopRequested = false

    const cfg = { ...DEFAULT_RENDER_CONFIG, ...rawCfg }
    const fmtDef = RENDER_FORMATS.find((f) => f.id === cfg.format) || RENDER_FORMATS[0]
    const st = runtime.getState ? runtime.getState() : {}
    const bpm = st?.bpm || 120

    const srcCanvasInit = runtime.getCaptureSourceCanvas(cfg.source)
    if (!srcCanvasInit) {
      active = false
      throw new Error("Canvas de origem indisponível para captura")
    }

    const { width, height } = resolveRenderDimensions(cfg, srcCanvasInit.width, srcCanvasInit.height)
    const fps = Math.max(10, Math.min(60, Number(cfg.fps) || 60))
    const alphaKey = cfg.source === "alpha" || Boolean(cfg.alphaLumaCut)
    const alphaThresh = Number(cfg.alphaThreshold ?? 20)
    const durationSec = cfg.mode === "offline"
      ? (cfg.durationMode === "bars" ? computeBpmLoopDuration(bpm, cfg.bpmBars) : Math.max(0.5, Number(cfg.durationSec) || 6))
      : 0
    const totalFrames = cfg.mode === "offline" ? Math.max(1, Math.round(durationSec * fps)) : 0

    const capCanvas = document.createElement("canvas")
    capCanvas.width = width
    capCanvas.height = height
    const capCtx = capCanvas.getContext("2d", { willReadFrequently: true, alpha: true })

    const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19)
    const safeBase = String(cfg.fileNameBase || "maquinario-render").replace(/[^a-zA-Z0-9_-]+/g, "-").slice(0, 48) || "maquinario-render"
    const fileName = `${safeBase}-${width}x${height}-${fps}fps-${stamp}.${fmtDef.ext}`

    const startWall = performance.now()
    let prevStageSize = null

    try {
      // Optional supersampling / resolution match during Offline Deterministic render
      const ss = cfg.mode === "offline" && Number(cfg.supersample) === 2 ? 2 : 1
      if (cfg.mode === "offline" && runtime.stage && typeof runtime.stage.resize === "function") {
        const curW = runtime.stage.width || srcCanvasInit.width
        const curH = runtime.stage.height || srcCanvasInit.height
        const targetStageW = Math.min(3840, width * ss)
        const targetStageH = Math.min(2160, height * ss)
        if (targetStageW !== curW || targetStageH !== curH) {
          prevStageSize = { width: curW, height: curH }
          runtime.stage.resize(targetStageW, targetStageH)
        }
      }

      emitProgress({
        active: true,
        mode: cfg.mode,
        format: cfg.format,
        fileName,
        frame: 0,
        totalFrames,
        pct: 0,
        elapsedSec: 0,
        status: cfg.mode === "offline" ? "Preparando render determinístico…" : "Gravando ao vivo…",
      })

      let result = null

      if (fmtDef.tier === "desktop") {
        result = await runDesktopNativePipe({
          cfg, fmtDef, capCanvas, capCtx, width, height, fps, totalFrames, alphaKey, alphaThresh, fileName, startWall,
        })
      } else if (cfg.format === "gif-worker") {
        result = await runGifWorkerPipeline({
          cfg, capCanvas, capCtx, width, height, fps, totalFrames, alphaKey, alphaThresh, fileName, startWall,
        })
      } else if (cfg.format === "png-zip" || cfg.format === "webp-zip") {
        result = await runImageSequenceZipPipeline({
          cfg, capCanvas, capCtx, width, height, fps, totalFrames, alphaKey, alphaThresh, fileName, startWall,
        })
      } else {
        result = await runWebCodecsVideoPipeline({
          cfg, fmtDef, capCanvas, capCtx, width, height, fps, totalFrames, alphaKey, alphaThresh, fileName, startWall,
        })
      }

      if (cancelled) {
        emitProgress({ active: false, status: "Cancelado" })
        return null
      }

      emitProgress({
        active: false,
        frame: result.frames,
        totalFrames: result.frames,
        pct: 100,
        elapsedSec: (performance.now() - startWall) / 1000,
        status: "Concluído",
      })
      if (typeof onDone === "function") onDone(result)
      return result
    } catch (err) {
      if (!cancelled && typeof onError === "function") onError(err)
      emitProgress({ active: false, status: "Erro: " + (err?.message || String(err)) })
      throw err
    } finally {
      if (cfg.mode === "offline" && typeof runtime.setRenderClockPaused === "function") {
        runtime.setRenderClockPaused(false)
      }
      if (prevStageSize && runtime.stage && typeof runtime.stage.resize === "function") {
        runtime.stage.resize(prevStageSize.width, prevStageSize.height)
      }
      active = false
    }
  }

  // ── Pipeline 1: WebCodecs + Mediabunny (MP4 H.264 / WebM VP9) ────────────
  async function runWebCodecsVideoPipeline({
    cfg, fmtDef, capCanvas, capCtx, width, height, fps, totalFrames, alphaKey, alphaThresh, fileName, startWall,
  }) {
    const canWebCodecs = typeof VideoEncoder !== "undefined" && typeof VideoFrame !== "undefined"
    if (!canWebCodecs) {
      return runMediaRecorderFallback({ cfg, capCanvas, capCtx, fps, alphaKey, alphaThresh, fileName, startWall })
    }

    const bitrate = Math.max(1_000_000, Math.round((Number(cfg.bitrateMbps) || 14) * 1_000_000))
    let isWebm = cfg.format === "webm-vp9"
    let engineLabel = "WebCodecs + Mediabunny"
    let hwMode = "prefer-hardware"

    // Probe real codec support (e.g., open-source Chromium without proprietary H.264 falls back cleanly to VP9!)
    const probeCodec = async (codecStr, hw) => {
      try {
        const res = await VideoEncoder.isConfigSupported({
          codec: codecStr,
          width,
          height,
          bitrate,
          framerate: fps,
          hardwareAcceleration: hw,
        })
        return Boolean(res?.supported)
      } catch {
        return false
      }
    }

    if (!isWebm) {
      const avcHw = (await probeCodec("avc1.640028", "prefer-hardware")) || (await probeCodec("avc1.42001f", "prefer-hardware"))
      const avcSw = avcHw || (await probeCodec("avc1.640028", "prefer-software")) || (await probeCodec("avc1.42001f", "prefer-software"))
      if (!avcSw) {
        const vp9Ok = (await probeCodec("vp09.00.41.08", "prefer-hardware")) || (await probeCodec("vp09.00.41.08", "prefer-software"))
        if (vp9Ok) {
          isWebm = true
          hwMode = "no-preference"
          engineLabel = "WebCodecs VP9 (fallback · H.264 ausente)"
        } else {
          return runMediaRecorderFallback({ cfg, capCanvas, capCtx, fps, alphaKey, alphaThresh, fileName, startWall })
        }
      } else if (!avcHw) {
        hwMode = "prefer-software"
        engineLabel = "WebCodecs H.264 (software)"
      }
    } else {
      const vp9Hw = await probeCodec("vp09.00.41.08", "prefer-hardware")
      const vp9Sw = vp9Hw || (await probeCodec("vp09.00.41.08", "prefer-software"))
      if (!vp9Sw) {
        return runMediaRecorderFallback({ cfg, capCanvas, capCtx, fps, alphaKey, alphaThresh, fileName, startWall })
      }
      if (!vp9Hw) hwMode = "prefer-software"
    }

    const effectiveExt = isWebm ? "webm" : "mp4"
    const effectiveMime = isWebm ? "video/webm" : "video/mp4"
    const effectiveFileName = fileName.replace(/\.(mp4|webm)$/i, `.${effectiveExt}`)
    const format = isWebm ? new WebMOutputFormat() : new Mp4OutputFormat({ fastStart: "in-memory" })

    let fileHandle = null
    let writable = null
    let target = new BufferTarget()
    if (cfg.streamToDisk && typeof window !== "undefined" && typeof window.showSaveFilePicker === "function") {
      try {
        fileHandle = await window.showSaveFilePicker({
          suggestedName: effectiveFileName,
          types: [{ description: fmtDef.label, accept: { [effectiveMime]: [`.${effectiveExt}`] } }],
        })
        writable = await fileHandle.createWritable()
        target = new StreamTarget(writable)
      } catch {
        target = new BufferTarget()
      }
    }

    const output = new Output({ format, target })
    const videoSource = new CanvasSource(capCanvas, {
      codec: isWebm ? "vp9" : "avc",
      bitrate,
      hardwareAcceleration: hwMode,
      keyFrameInterval: 1,
    })
    output.addVideoTrack(videoSource, { frameRate: fps })

    // Optional live audio track from stage AudioHub / mic
    let audioStream = null
    if (cfg.mode === "live" && cfg.audio && typeof navigator !== "undefined" && navigator.mediaDevices?.getUserMedia) {
      try {
        audioStream = await navigator.mediaDevices.getUserMedia({ audio: true })
        const audioTrack = audioStream.getAudioTracks()[0]
        if (audioTrack) {
          const audioSrc = new MediaStreamAudioTrackSource(audioTrack, {
            codec: isWebm ? "opus" : "aac",
            bitrate: 256_000,
          })
          output.addAudioTrack(audioSrc)
        }
      } catch {}
    }

    await output.start()
    const frameDurSec = 1 / fps
    let frame = 0

    if (cfg.mode === "offline") {
      runtime.setRenderClockPaused(true)
      const dtMs = 1000 / fps
      for (frame = 0; frame < totalFrames; frame++) {
        if (cancelled || stopRequested) break
        runtime.stepDeterministicFrame(dtMs)
        const src = runtime.getCaptureSourceCanvas(cfg.source)
        blitSourceToCaptureCanvas(src, capCanvas, capCtx, alphaKey, alphaThresh)
        await videoSource.add(frame * frameDurSec, frameDurSec, { keyFrame: frame % fps === 0 })
        if (frame % 4 === 0 || frame === totalFrames - 1) {
          emitProgress({
            active: true,
            frame: frame + 1,
            totalFrames,
            pct: Math.round(((frame + 1) / totalFrames) * 100),
            elapsedSec: (performance.now() - startWall) / 1000,
            status: `Renderizando frame ${frame + 1} / ${totalFrames}…`,
          })
          await new Promise((r) => setTimeout(r, 0))
        }
      }
    } else {
      // Live Realtime Capture
      const intervalMs = 1000 / fps
      let nextTick = performance.now()
      while (!cancelled && !stopRequested) {
        const now = performance.now()
        if (now < nextTick) {
          await new Promise((r) => setTimeout(r, Math.max(1, nextTick - now)))
          continue
        }
        nextTick = Math.max(nextTick + intervalMs, performance.now())
        const src = runtime.getCaptureSourceCanvas(cfg.source)
        blitSourceToCaptureCanvas(src, capCanvas, capCtx, alphaKey, alphaThresh)
        await videoSource.add(frame * frameDurSec, frameDurSec, { keyFrame: frame % fps === 0 })
        frame++
        if (frame % 6 === 0) {
          emitProgress({
            active: true,
            frame,
            totalFrames: 0,
            pct: 0,
            elapsedSec: (performance.now() - startWall) / 1000,
            status: `Gravando ao vivo · ${frame} frames (${(frame / fps).toFixed(1)}s)`,
          })
        }
      }
    }

    if (audioStream) {
      audioStream.getTracks().forEach((t) => { try { t.stop() } catch {} })
    }

    if (cancelled) {
      try { await output.cancel() } catch {}
      return { cancelled: true, frames: frame }
    }

    emitProgress({ active: true, status: "Finalizando muxer MP4/WebM…" })
    await output.finalize()

    const blob = target instanceof BufferTarget
      ? new Blob([target.buffer], { type: effectiveMime })
      : null
    const sizeBytes = blob ? blob.size : 0
    return {
      fileName: effectiveFileName,
      mime: effectiveMime,
      ext: effectiveExt,
      width,
      height,
      fps,
      frames: frame,
      durationSec: frame / fps,
      sizeBytes,
      blob,
      url: blob ? URL.createObjectURL(blob) : null,
      savedToDisk: Boolean(fileHandle),
      engine: engineLabel,
    }
  }

  // Fallback for browsers without WebCodecs
  async function runMediaRecorderFallback({ cfg, capCanvas, capCtx, fps, alphaKey, alphaThresh, fileName, startWall }) {
    const stream = capCanvas.captureStream(fps)
    const mime = MediaRecorder.isTypeSupported("video/webm;codecs=vp9")
      ? "video/webm;codecs=vp9"
      : "video/webm"
    const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: (Number(cfg.bitrateMbps) || 12) * 1_000_000 })
    const chunks = []
    rec.ondataavailable = (e) => { if (e.data && e.data.size > 0) chunks.push(e.data) }
    const doneP = new Promise((res) => { rec.onstop = res })
    rec.start(250)

    let frame = 0
    const maxFrames = cfg.mode === "offline" ? Math.max(1, Math.round((Number(cfg.durationSec) || 6) * fps)) : Infinity
    while (!cancelled && !stopRequested && frame < maxFrames) {
      const src = runtime.getCaptureSourceCanvas(cfg.source)
      blitSourceToCaptureCanvas(src, capCanvas, capCtx, alphaKey, alphaThresh)
      frame++
      emitProgress({
        active: true,
        frame,
        totalFrames: Number.isFinite(maxFrames) ? maxFrames : 0,
        pct: Number.isFinite(maxFrames) ? Math.round((frame / maxFrames) * 100) : 0,
        elapsedSec: (performance.now() - startWall) / 1000,
        status: `Gravando (MediaRecorder Fallback) · ${frame} frames`,
      })
      await new Promise((r) => setTimeout(r, Math.round(1000 / fps)))
    }
    rec.stop()
    await doneP
    const blob = new Blob(chunks, { type: "video/webm" })
    const fallbackName = fileName.replace(/\.\w+$/, ".webm")
    return {
      fileName: fallbackName,
      mime: "video/webm",
      ext: "webm",
      width: capCanvas.width,
      height: capCanvas.height,
      fps,
      frames: frame,
      durationSec: frame / fps,
      sizeBytes: blob.size,
      blob,
      url: URL.createObjectURL(blob),
      engine: "MediaRecorder Fallback",
    }
  }

  // ── Pipeline 2: High-Quality GIF Web Worker (`gifenc` + Dithering + Alpha) ─
  async function runGifWorkerPipeline({
    cfg, capCanvas, capCtx, width, height, fps, totalFrames, alphaKey, alphaThresh, fileName, startWall,
  }) {
    const workerVer = typeof __GIF_WORKER_HASH__ !== "undefined" ? __GIF_WORKER_HASH__ : "dev"
    const worker = new Worker(`/stage/gif-encoder-worker.js?v=${workerVer}`, { type: "module" })

    const waitReady = new Promise((resolve, reject) => {
      const onMsg = (ev) => {
        if (ev.data?.type === "ready") { worker.removeEventListener("message", onMsg); resolve() }
        else if (ev.data?.type === "error") { worker.removeEventListener("message", onMsg); reject(new Error(ev.data.message)) }
      }
      worker.addEventListener("message", onMsg)
    })

    worker.postMessage({
      type: "init",
      width,
      height,
      fps,
      maxColors: Number(cfg.gifMaxColors) || 256,
      dither: cfg.gifDither || "floyd",
      transparent: alphaKey,
    })
    await waitReady

    let encodedFrames = 0
    const donePromise = new Promise((resolve, reject) => {
      worker.onmessage = (ev) => {
        if (ev.data?.type === "progress") {
          encodedFrames = ev.data.frameCount
          emitProgress({
            active: true,
            frame: encodedFrames,
            totalFrames,
            pct: totalFrames > 0 ? Math.min(99, Math.round((encodedFrames / totalFrames) * 100)) : 0,
            elapsedSec: (performance.now() - startWall) / 1000,
            status: `Quantizando GIF (${cfg.gifDither || "floyd"}${alphaKey ? " · Alpha" : ""}) · ${encodedFrames}${totalFrames ? "/" + totalFrames : ""}`,
          })
        } else if (ev.data?.type === "done") {
          resolve(ev.data)
        } else if (ev.data?.type === "error") {
          reject(new Error(ev.data.message))
        }
      }
      worker.onerror = (e) => reject(new Error(e.message || "GIF worker erro"))
    })

    let captured = 0
    if (cfg.mode === "offline") {
      runtime.setRenderClockPaused(true)
      const dtMs = 1000 / fps
      for (let i = 0; i < totalFrames; i++) {
        if (cancelled || stopRequested) break
        runtime.stepDeterministicFrame(dtMs)
        const src = runtime.getCaptureSourceCanvas(cfg.source)
        blitSourceToCaptureCanvas(src, capCanvas, capCtx, alphaKey, alphaThresh)
        const rgba = capCtx.getImageData(0, 0, width, height).data
        const copy = new Uint8ClampedArray(rgba)
        worker.postMessage({ type: "frame", rgba: copy.buffer }, [copy.buffer])
        captured++
        // Yield slightly to prevent worker queue saturation
        while (captured - encodedFrames > 6 && !cancelled) {
          await new Promise((r) => setTimeout(r, 8))
        }
      }
    } else {
      const intervalMs = 1000 / fps
      while (!cancelled && !stopRequested && captured < fps * 20) {
        const src = runtime.getCaptureSourceCanvas(cfg.source)
        blitSourceToCaptureCanvas(src, capCanvas, capCtx, alphaKey, alphaThresh)
        const rgba = capCtx.getImageData(0, 0, width, height).data
        const copy = new Uint8ClampedArray(rgba)
        worker.postMessage({ type: "frame", rgba: copy.buffer }, [copy.buffer])
        captured++
        await new Promise((r) => setTimeout(r, intervalMs))
      }
    }

    if (cancelled) {
      worker.terminate()
      return { cancelled: true, frames: captured }
    }

    emitProgress({ active: true, status: "Finalizando paleta e arquivo GIF…" })
    worker.postMessage({ type: "finish" })
    const res = await donePromise
    worker.terminate()

    const blob = new Blob([res.buffer], { type: "image/gif" })
    return {
      fileName,
      mime: "image/gif",
      ext: "gif",
      width,
      height,
      fps,
      frames: res.frameCount,
      durationSec: res.frameCount / fps,
      sizeBytes: blob.size,
      blob,
      url: URL.createObjectURL(blob),
      engine: `gifenc Worker (${cfg.gifDither || "floyd"}${alphaKey ? " + Alpha" : ""})`,
    }
  }

  // ── Pipeline 3: Lossless PNG / WebP Sequence ZIP ──────────────────────────
  async function runImageSequenceZipPipeline({
    cfg, capCanvas, capCtx, width, height, fps, totalFrames, alphaKey, alphaThresh, fileName, startWall,
  }) {
    const isWebp = cfg.format === "webp-zip"
    const imgMime = isWebp ? "image/webp" : "image/png"
    const imgExt = isWebp ? "webp" : "png"
    const entries = []
    const targetCount = cfg.mode === "offline" ? totalFrames : fps * 10
    if (cfg.mode === "offline") runtime.setRenderClockPaused(true)
    const dtMs = 1000 / fps

    for (let i = 0; i < targetCount; i++) {
      if (cancelled || stopRequested) break
      if (cfg.mode === "offline") runtime.stepDeterministicFrame(dtMs)
      else await new Promise((r) => setTimeout(r, dtMs))
      const src = runtime.getCaptureSourceCanvas(cfg.source)
      blitSourceToCaptureCanvas(src, capCanvas, capCtx, alphaKey, alphaThresh)
      const frameBlob = await new Promise((res) => capCanvas.toBlob(res, imgMime, isWebp ? 0.92 : undefined))
      const buf = new Uint8Array(await frameBlob.arrayBuffer())
      entries.push({ name: `frame_${String(i + 1).padStart(5, "0")}.${imgExt}`, data: buf })
      if (i % 3 === 0 || i === targetCount - 1) {
        emitProgress({
          active: true,
          frame: i + 1,
          totalFrames: targetCount,
          pct: Math.round(((i + 1) / targetCount) * 100),
          elapsedSec: (performance.now() - startWall) / 1000,
          status: `Exportando ${imgExt.toUpperCase()} ${i + 1}/${targetCount}…`,
        })
      }
    }

    if (cancelled) return { cancelled: true, frames: entries.length }
    emitProgress({ active: true, status: "Empacotando sequência ZIP…" })
    const blob = buildStoreZip(entries)
    return {
      fileName,
      mime: "application/zip",
      ext: "zip",
      width,
      height,
      fps,
      frames: entries.length,
      durationSec: entries.length / fps,
      sizeBytes: blob.size,
      blob,
      url: URL.createObjectURL(blob),
      engine: `Sequência ${imgExt.toUpperCase()} ZIP`,
    }
  }

  // ── Pipeline 4 (Base Fase 2): Desktop Electron Native Pipe → FFmpeg / Gifski
  async function runDesktopNativePipe({
    cfg, fmtDef, capCanvas, capCtx, width, height, fps, totalFrames, alphaKey, alphaThresh, fileName, startWall,
  }) {
    const desktop = typeof window !== "undefined" ? window.maquinarioDesktop : null
    if (!desktop || typeof desktop.nativeRenderStart !== "function") {
      throw new Error("Codecs PRO (ProRes 4444, HAP Q, NVENC, Gifski) requerem o app Desktop (.exe).")
    }

    const session = await desktop.nativeRenderStart({
      format: cfg.format,
      fileName,
      width,
      height,
      fps,
      bitrateMbps: Number(cfg.bitrateMbps) || 20,
      alpha: alphaKey,
      gifDither: cfg.gifDither || "sierra2_4a",
      gifskiQuality: Number(cfg.gifskiQuality) || 90,
    })
    if (!session?.ok) {
      throw new Error(session?.error || "Falha ao iniciar sessão nativa FFmpeg/Gifski")
    }

    let frame = 0
    if (cfg.mode === "offline") {
      runtime.setRenderClockPaused(true)
      const dtMs = 1000 / fps
      for (frame = 0; frame < totalFrames; frame++) {
        if (cancelled || stopRequested) break
        runtime.stepDeterministicFrame(dtMs)
        const src = runtime.getCaptureSourceCanvas(cfg.source)
        blitSourceToCaptureCanvas(src, capCanvas, capCtx, alphaKey, alphaThresh)
        const rgba = capCtx.getImageData(0, 0, width, height).data
        const pushRes = await desktop.nativeRenderFrame(session.sessionId, rgba)
        if (!pushRes?.ok) throw new Error(pushRes?.error || "Erro ao enviar frame ao FFmpeg")
        if (frame % 3 === 0 || frame === totalFrames - 1) {
          emitProgress({
            active: true,
            frame: frame + 1,
            totalFrames,
            pct: Math.round(((frame + 1) / totalFrames) * 100),
            elapsedSec: (performance.now() - startWall) / 1000,
            status: `FFmpeg/Gifski Nativo · Frame ${frame + 1}/${totalFrames}…`,
          })
        }
      }
    } else {
      const intervalMs = 1000 / fps
      while (!cancelled && !stopRequested) {
        const t0 = performance.now()
        const src = runtime.getCaptureSourceCanvas(cfg.source)
        blitSourceToCaptureCanvas(src, capCanvas, capCtx, alphaKey, alphaThresh)
        const rgba = capCtx.getImageData(0, 0, width, height).data
        const pushRes = await desktop.nativeRenderFrame(session.sessionId, rgba)
        if (!pushRes?.ok) throw new Error(pushRes?.error || "Erro ao enviar frame ao FFmpeg")
        frame++
        if (frame % 6 === 0) {
          emitProgress({
            active: true,
            frame,
            totalFrames: 0,
            pct: 0,
            elapsedSec: (performance.now() - startWall) / 1000,
            status: `Gravando PRO (${fmtDef.ext.toUpperCase()}) · ${frame} frames`,
          })
        }
        const wait = Math.max(1, intervalMs - (performance.now() - t0))
        await new Promise((r) => setTimeout(r, wait))
      }
    }

    if (cancelled) {
      await desktop.nativeRenderAbort(session.sessionId).catch(() => {})
      return { cancelled: true, frames: frame }
    }

    emitProgress({ active: true, status: "Finalizando codificação FFmpeg / Gifski…" })
    const fin = await desktop.nativeRenderFinish(session.sessionId)
    if (!fin?.ok) throw new Error(fin?.error || "Erro ao finalizar render nativo")
    return {
      fileName: fin.fileName || fileName,
      outputPath: fin.outputPath,
      mime: fmtDef.mime,
      ext: fmtDef.ext,
      width,
      height,
      fps,
      frames: frame,
      durationSec: frame / fps,
      sizeBytes: fin.sizeBytes || 0,
      blob: null,
      url: null,
      savedToDisk: true,
      engine: fin.engine || "FFmpeg Nativo",
    }
  }

  return {
    start,
    stop() { stopRequested = true },
    cancel() { cancelled = true; stopRequested = true },
    isActive: () => active,
  }
}
