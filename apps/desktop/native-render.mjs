// ═══════════════════════════════════════════════════════════════════════════
// apps/desktop/native-render.mjs
//
// Engine Nativo de Renderização Pro para Maquinário Desktop (Electron):
//   - Resolve binários embarcados `ffmpeg(.exe)` e `gifski(.exe)` em
//     `resources/bin/` (instalador) → `apps/desktop/bin/` (dev) → `ffmpeg-static` → PATH.
//   - Auto-detecta aceleradores GPU (`h264_nvenc`, `h264_videotoolbox`,
//     `h264_amf`, `h264_qsv`) + `prores_ks`, `hap`, `ffv1`, `libwebp_anim`, `gifski`.
//   - Streaming `rawvideo rgba` via stdin com backpressure real (`drain`) —
//     ZERO frames perdidos e RAM constante mesmo em 4K 60fps!
// ═══════════════════════════════════════════════════════════════════════════
import { spawn, execFileSync } from "node:child_process"
import { existsSync, mkdirSync, statSync, unlinkSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"
import { createRequire } from "node:module"

const __dirname = dirname(fileURLToPath(import.meta.url))
const require = createRequire(import.meta.url)

const isWin = process.platform === "win32"
const FFMPEG_NAME = isWin ? "ffmpeg.exe" : "ffmpeg"
const GIFSKI_NAME = isWin ? "gifski.exe" : "gifski"

function resolveBinary(name, staticFallback = null) {
  const candidates = []
  if (process.resourcesPath) {
    candidates.push(join(process.resourcesPath, "bin", name))
  }
  candidates.push(join(__dirname, "bin", name))
  if (staticFallback) candidates.push(staticFallback)

  for (const p of candidates) {
    if (p && existsSync(p)) return p
  }
  // Try system PATH
  try {
    execFileSync(name, ["-version"], { stdio: "ignore", timeout: 2500 })
    return name
  } catch {
    try {
      execFileSync(name, ["--version"], { stdio: "ignore", timeout: 2500 })
      return name
    } catch {
      return null
    }
  }
}

let cachedCaps = null

export function probeNativeRenderCapabilities({ force = false } = {}) {
  if (cachedCaps && !force) return cachedCaps

  let ffmpegStaticPath = null
  try {
    ffmpegStaticPath = require("ffmpeg-static")
  } catch {}

  const ffmpegBin = resolveBinary(FFMPEG_NAME, ffmpegStaticPath)
  const gifskiBin = resolveBinary(GIFSKI_NAME, null)
  const encoders = new Set()

  if (ffmpegBin) {
    try {
      const out = execFileSync(ffmpegBin, ["-hide_banner", "-encoders"], {
        encoding: "utf8",
        timeout: 4000,
        maxBuffer: 4 * 1024 * 1024,
      })
      for (const line of out.split("\n")) {
        const m = /^\s*[A-Z.]{6}\s+([a-zA-Z0-9_-]+)\s+/.exec(line)
        if (m) encoders.add(m[1])
      }
    } catch {}
  }

  // Actually test-encode 1 synthetic frame for hardware encoders so we NEVER pick
  // a compiled-in encoder (e.g. h264_nvenc on an Intel/AMD Windows laptop) that fails at runtime!
  const testEncoderWorks = (enc) => {
    if (!ffmpegBin || !encoders.has(enc)) return false
    try {
      execFileSync(
        ffmpegBin,
        [
          "-hide_banner", "-loglevel", "error",
          "-f", "lavfi", "-i", "color=c=blue:s=128x128:d=0.05",
          "-frames:v", "1", "-c:v", enc, "-pix_fmt", "yuv420p", "-f", "null", "-",
        ],
        { stdio: "ignore", timeout: 4000, windowsHide: true }
      )
      return true
    } catch {
      return false
    }
  }

  const nvencReal = testEncoderWorks("h264_nvenc")
  const vtReal = !nvencReal && testEncoderWorks("h264_videotoolbox")
  const amfReal = !nvencReal && !vtReal && testEncoderWorks("h264_amf")
  const qsvReal = !nvencReal && !vtReal && !amfReal && testEncoderWorks("h264_qsv")

  const hwH264 =
    (nvencReal && "h264_nvenc") ||
    (vtReal && "h264_videotoolbox") ||
    (amfReal && "h264_amf") ||
    (qsvReal && "h264_qsv") ||
    (encoders.has("libx264") && "libx264") ||
    null

  cachedCaps = {
    available: Boolean(ffmpegBin),
    ffmpegBin,
    gifskiBin,
    hasGifski: Boolean(gifskiBin),
    hwH264,
    hasNvenc: nvencReal,
    hasProRes: encoders.has("prores_ks"),
    hasHap: encoders.has("hap"),
    hasFfv1: encoders.has("ffv1"),
    hasWebpAnim: encoders.has("libwebp_anim") || encoders.has("libwebp"),
    supportedFormats: [
      ...(hwH264 ? ["pro-h264"] : []),
      ...(encoders.has("prores_ks") ? ["pro-prores-4444", "pro-prores-422"] : []),
      ...(encoders.has("hap") ? ["pro-hap-qa"] : []),
      ...(encoders.has("ffv1") ? ["pro-ffv1"] : []),
      ...(ffmpegBin ? ["pro-gif-2pass"] : []),
      ...(gifskiBin && ffmpegBin ? ["pro-gifski"] : []),
      ...((encoders.has("libwebp_anim") || encoders.has("libwebp")) ? ["pro-webp-anim"] : []),
    ],
  }
  return cachedCaps
}

function buildCodecArgs(format, caps, opts) {
  const fps = Math.max(10, Math.min(60, Number(opts.fps) || 60))
  const bitrateK = Math.max(2000, Math.round((Number(opts.bitrateMbps) || 20) * 1000))
  const dither = ["sierra2_4a", "floyd_steinberg", "bayer", "none"].includes(opts.gifDither)
    ? opts.gifDither
    : "sierra2_4a"

  switch (format) {
    case "pro-h264": {
      const enc = caps.hwH264 || "libx264"
      if (enc === "h264_nvenc") {
        return {
          engine: "FFmpeg (h264_nvenc GPU)",
          args: ["-c:v", "h264_nvenc", "-preset", "p4", "-rc", "vbr", "-b:v", `${bitrateK}k`, "-pix_fmt", "yuv420p", "-g", String(fps), "-movflags", "+faststart"],
        }
      }
      if (enc === "h264_videotoolbox") {
        return {
          engine: "FFmpeg (VideoToolbox GPU)",
          args: ["-c:v", "h264_videotoolbox", "-b:v", `${bitrateK}k`, "-pix_fmt", "yuv420p", "-g", String(fps), "-movflags", "+faststart"],
        }
      }
      return {
        engine: `FFmpeg (${enc})`,
        args: ["-c:v", enc, "-crf", "16", "-preset", "medium", "-pix_fmt", "yuv420p", "-g", String(fps), "-movflags", "+faststart"],
      }
    }
    case "pro-prores-4444":
      return {
        engine: "FFmpeg (Apple ProRes 4444 10-bit Alpha)",
        args: ["-c:v", "prores_ks", "-profile:v", "4444", "-pix_fmt", "yuva444p10le", "-vendor", "apl0"],
      }
    case "pro-prores-422":
      return {
        engine: "FFmpeg (Apple ProRes 422 HQ 10-bit)",
        args: ["-c:v", "prores_ks", "-profile:v", "3", "-pix_fmt", "yuv422p10le", "-vendor", "apl0"],
      }
    case "pro-hap-qa":
      if (caps.hasHap) {
        return {
          engine: "FFmpeg (HAP Q Alpha GPU)",
          args: ["-c:v", "hap", "-format", opts.alpha ? "hap_qa" : "hap_q"],
        }
      }
      return {
        engine: "FFmpeg (ProRes 4444 fallback · HAP ausente)",
        args: ["-c:v", "prores_ks", "-profile:v", "4444", "-pix_fmt", "yuva444p10le", "-vendor", "apl0"],
      }
    case "pro-ffv1":
      return {
        engine: "FFmpeg (FFV1 Lossless RGBA)",
        args: ["-c:v", "ffv1", "-level", "3", "-pix_fmt", "rgba"],
      }
    case "pro-webp-anim":
      return {
        engine: "FFmpeg (Animated WebP Alpha 8-bit)",
        args: ["-c:v", caps.hasWebpAnim ? "libwebp_anim" : "libwebp", "-lossless", "0", "-quality", "84", "-compression_level", "5", "-loop", "0"],
      }
    case "pro-gif-2pass":
    default: {
      const bayerOpt = dither === "bayer" ? ":bayer_scale=3" : ""
      const vf = `split[s0][s1];[s0]palettegen=max_colors=256:stats_mode=diff:reserve_transparent=${opts.alpha ? 1 : 0}[p];[s1][p]paletteuse=dither=${dither}${bayerOpt}:diff_mode=rectangle`
      return {
        engine: `FFmpeg 2-Pass GIF (${dither})`,
        args: ["-lavfi", vf, "-loop", "0"],
      }
    }
  }
}

function defaultExtForFormat(format) {
  switch (format) {
    case "pro-prores-4444":
    case "pro-prores-422":
    case "pro-hap-qa":
      return "mov"
    case "pro-ffv1":
      return "mkv"
    case "pro-webp-anim":
      return "webp"
    case "pro-gif-2pass":
    case "pro-gifski":
      return "gif"
    default:
      return "mp4"
  }
}

export function createNativeRenderManager({ defaultOutputDir }) {
  const sessions = new Map()
  let seq = 1

  function ensureOutputDir(dir) {
    const target = dir || defaultOutputDir
    mkdirSync(target, { recursive: true })
    return target
  }

  async function startSession(opts = {}) {
    const caps = probeNativeRenderCapabilities()
    if (!caps.ffmpegBin) {
      return { ok: false, error: "FFmpeg não encontrado no instalador ou PATH." }
    }

    const width = Math.max(64, Math.round((Number(opts.width) || 1280) / 2) * 2)
    const height = Math.max(64, Math.round((Number(opts.height) || 720) / 2) * 2)
    const fps = Math.max(10, Math.min(60, Number(opts.fps) || 60))
    const outDir = ensureOutputDir(opts.outputDir)
    const ext = defaultExtForFormat(opts.format)
    const fallbackName = opts.fileNameBase ? `${opts.fileNameBase}.${ext}` : `maquinario-${Date.now()}.${ext}`
    const safeName = String(opts.fileName || fallbackName).replace(/[^a-zA-Z0-9._-]+/g, "_")
    const outputPath = join(outDir, safeName)
    const sessionId = `nr-${Date.now()}-${seq++}`

    const baseInputArgs = [
      "-y",
      "-hide_banner",
      "-loglevel", "error",
      "-f", "rawvideo",
      "-vcodec", "rawvideo",
      "-s", `${width}x${height}`,
      "-pix_fmt", "rgba",
      "-r", String(fps),
      "-i", "pipe:0",
    ]

    let ffmpegProc = null
    let gifskiProc = null
    let engineLabel = "FFmpeg Nativo"
    let stderrText = ""

    if (opts.format === "pro-gifski" && caps.gifskiBin) {
      engineLabel = "Gifski (Rust · pngquant temporal)"
      const q = Math.max(40, Math.min(100, Math.round(Number(opts.gifskiQuality) || 90)))
      ffmpegProc = spawn(
        caps.ffmpegBin,
        [...baseInputArgs, "-f", "yuv4mpegpipe", "-pix_fmt", "yuv444p", "pipe:1"],
        { stdio: ["pipe", "pipe", "pipe"] }
      )
      gifskiProc = spawn(
        caps.gifskiBin,
        ["--fps", String(fps), "--quality", String(q), "-o", outputPath, "-"],
        { stdio: ["pipe", "ignore", "pipe"] }
      )
      ffmpegProc.stdout.pipe(gifskiProc.stdin)
      ffmpegProc.stderr.on("data", (d) => { stderrText += String(d) })
      gifskiProc.stderr.on("data", (d) => { stderrText += String(d) })
    } else {
      const effectiveFormat = opts.format === "pro-gifski" ? "pro-gif-2pass" : opts.format
      const { engine, args } = buildCodecArgs(effectiveFormat, caps, opts)
      engineLabel = engine
      ffmpegProc = spawn(
        caps.ffmpegBin,
        [...baseInputArgs, ...args, "-an", outputPath],
        { stdio: ["pipe", "ignore", "pipe"] }
      )
      ffmpegProc.stderr.on("data", (d) => { stderrText += String(d) })
    }

    const exitPromise = new Promise((resolve) => {
      const targetProc = gifskiProc || ffmpegProc
      let done = false
      const finish = (code, err) => {
        if (done) return
        done = true
        resolve({ code, err, stderr: stderrText.trim() })
      }
      targetProc.on("close", (code) => finish(code, null))
      targetProc.on("error", (err) => finish(-1, err))
      if (gifskiProc) {
        ffmpegProc.on("error", (err) => finish(-1, err))
      }
    })

    sessions.set(sessionId, {
      sessionId,
      outputPath,
      fileName: safeName,
      engineLabel,
      ffmpegProc,
      gifskiProc,
      exitPromise,
      frames: 0,
      expectedByteLen: width * height * 4,
    })

    return { ok: true, sessionId, outputPath, fileName: safeName, engine: engineLabel }
  }

  async function pushFrame(sessionId, rawBytes) {
    const s = sessions.get(sessionId)
    if (!s || !s.ffmpegProc || !s.ffmpegProc.stdin || !s.ffmpegProc.stdin.writable) {
      return { ok: false, error: "Sessão de render encerrada ou inválida" }
    }
    const buf = Buffer.isBuffer(rawBytes)
      ? rawBytes
      : ArrayBuffer.isView(rawBytes)
        ? Buffer.from(rawBytes.buffer, rawBytes.byteOffset, rawBytes.byteLength)
        : Buffer.from(rawBytes)

    if (buf.length !== s.expectedByteLen) {
      return { ok: false, error: `Frame RGBA inválido (${buf.length} != ${s.expectedByteLen})` }
    }

    const canContinue = s.ffmpegProc.stdin.write(buf)
    s.frames++
    if (!canContinue) {
      await new Promise((resolve) => {
        const onDone = () => {
          s.ffmpegProc.stdin.off("drain", onDone)
          s.ffmpegProc.stdin.off("close", onDone)
          resolve()
        }
        s.ffmpegProc.stdin.once("drain", onDone)
        s.ffmpegProc.stdin.once("close", onDone)
      })
    }
    return { ok: true, frames: s.frames }
  }

  async function finishSession(sessionId) {
    const s = sessions.get(sessionId)
    if (!s) return { ok: false, error: "Sessão não encontrada" }
    sessions.delete(sessionId)
    try {
      if (s.ffmpegProc.stdin && s.ffmpegProc.stdin.writable) s.ffmpegProc.stdin.end()
    } catch {}
    const res = await s.exitPromise
    if (res.code !== 0) {
      return { ok: false, error: res.stderr || res.err?.message || `FFmpeg saiu com código ${res.code}` }
    }
    let sizeBytes = 0
    try { sizeBytes = statSync(s.outputPath).size } catch {}
    return {
      ok: true,
      outputPath: s.outputPath,
      fileName: s.fileName,
      sizeBytes,
      frames: s.frames,
      engine: s.engineLabel,
    }
  }

  async function abortSession(sessionId) {
    const s = sessions.get(sessionId)
    if (!s) return { ok: true }
    sessions.delete(sessionId)
    try { s.ffmpegProc?.kill("SIGKILL") } catch {}
    try { s.gifskiProc?.kill("SIGKILL") } catch {}
    try { if (existsSync(s.outputPath)) unlinkSync(s.outputPath) } catch {}
    return { ok: true }
  }

  function disposeAll() {
    for (const id of Array.from(sessions.keys())) {
      abortSession(id).catch(() => {})
    }
  }

  return {
    getCapabilities: () => probeNativeRenderCapabilities(),
    startSession,
    pushFrame,
    finishSession,
    abortSession,
    disposeAll,
  }
}
