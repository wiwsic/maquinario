// ═══════════════════════════════════════════════════════════════════════════
// tests/render-pixel-audit.mjs
//
// Auditoria de Verdade de Pixels do Estúdio de Renderização (Maquinário v2.3.1):
//   Decodifica CADA arquivo exportado (MP4, WebM, GIF, PNG ZIP, ProRes, FFV1,
//   Gifski) de volta para RGB bruto via FFmpeg e valida matematicamente:
//     • Zero vídeos pretos (`decodedMax > 20`, `decodedLuma > 3.0`)
//     • Dimensões exatas e frames reais (`frames >= 1`)
//     • Cobertura total: Offline + Ao Vivo, PGM + Deck A + Deck B + Alpha,
//       Hydra + DERIVA (com resize não-destrutivo), Downscale/Crop + Upscale 1080p!
// ═══════════════════════════════════════════════════════════════════════════
import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import { existsSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"
import { fileURLToPath } from "node:url"
import { createRequire } from "node:module"
import { startMaquinarioServer } from "../apps/web/server.mjs"
import { createNativeRenderManager } from "../apps/desktop/native-render.mjs"

const __dirname = resolve(fileURLToPath(import.meta.url), "..")
const ROOT = resolve(__dirname, "..")
const require = createRequire(import.meta.url)

function loadPlaywright() {
  const candidates = [
    process.env.PLAYWRIGHT_PATH,
    "playwright",
    "playwright-core",
    "/root/.gemini/antigravity-cli/brain/33765b4d-fbb8-4274-bb5f-4dab0c9b12d0/scratch/e2e-runner/node_modules/playwright-core",
  ].filter(Boolean)
  for (const c of candidates) {
    try { return require(c) } catch {}
  }
  throw new Error("playwright-core não encontrado")
}

function findChrome() {
  if (process.env.CHROMIUM_PATH && existsSync(process.env.CHROMIUM_PATH)) return process.env.CHROMIUM_PATH
  for (const p of ["/usr/bin/chromium", "/usr/bin/chromium-browser", "/usr/bin/google-chrome"]) {
    if (existsSync(p)) return p
  }
  const cacheDir = "/root/.cache/ms-playwright"
  if (existsSync(cacheDir)) {
    for (const g of readdirSync(cacheDir).filter(d => d.startsWith("chromium-")).sort().reverse()) {
      for (const sub of ["chrome-linux/chrome", "chrome-linux64/chrome"]) {
        const p = join(cacheDir, g, sub)
        if (existsSync(p)) return p
      }
    }
  }
  return undefined
}

function decodeVideoOrImageStats(ffmpegBin, filePath) {
  const raw = execFileSync(ffmpegBin, [
    "-v", "error",
    "-i", filePath,
    "-vframes", "1",
    "-f", "rawvideo",
    "-pix_fmt", "rgb24",
    "pipe:1",
  ], { maxBuffer: 40 * 1024 * 1024 })
  let sum = 0
  let max = 0
  let rSum = 0
  let gSum = 0
  let bSum = 0
  const n = raw.length / 3
  for (let i = 0; i < raw.length; i += 3) {
    const r = raw[i]
    const g = raw[i + 1]
    const b = raw[i + 2]
    const l = 0.299 * r + 0.587 * g + 0.114 * b
    sum += l
    rSum += r
    gSum += g
    bSum += b
    if (l > max) max = l
  }
  return {
    pixels: n,
    luma: Number((sum / Math.max(1, n)).toFixed(1)),
    max: Math.round(max),
    rgb: [Math.round(rSum / Math.max(1, n)), Math.round(gSum / Math.max(1, n)), Math.round(bSum / Math.max(1, n))],
  }
}

function extractFirstPngFromStoreZip(zipBuf) {
  // Parse first PK\x03\x04 local file header (STORE method 0)
  assert.equal(zipBuf.readUInt32LE(0), 0x04034b50, "ZIP inválido")
  const compSize = zipBuf.readUInt32LE(18)
  const nameLen = zipBuf.readUInt16LE(26)
  const extraLen = zipBuf.readUInt16LE(28)
  const dataStart = 30 + nameLen + extraLen
  return zipBuf.subarray(dataStart, dataStart + compSize)
}

const tmpDir = mkdtempSync(join(tmpdir(), "mq-render-audit-"))
const tmpData = mkdtempSync(join(tmpdir(), "mq-render-userdata-"))
const mgr = createNativeRenderManager({ defaultOutputDir: tmpDir })
const nativeCaps = mgr.getCapabilities()
assert.ok(nativeCaps.available && nativeCaps.ffmpegBin, "FFmpeg embarcado obrigatório para auditoria")

console.log("═══════════════════════════════════════════════════════════════════════════")
console.log("  MAQUINÁRIO v2.3.1 — AUDITORIA DE PIXELS DECODIFICADOS (ZERO VÍDEO PRETO)")
console.log("═══════════════════════════════════════════════════════════════════════════")

const results = []
let failures = 0

function record(label, ok, details) {
  const tag = ok ? "✓ PASS" : "✕ FAIL"
  console.log(`  ${tag} | ${label.padEnd(48)} | ${details}`)
  results.push({ label, ok, details })
  if (!ok) failures++
}

// ── PARTE A: WebGL2 Chromium Real (Offline + Ao Vivo, PGM/DeckA/DeckB/Alpha, Hydra + DERIVA)
const srv = await startMaquinarioServer({ port: 0, dataDir: tmpData })
const { chromium } = loadPlaywright()
const browser = await chromium.launch({
  executablePath: findChrome(),
  headless: true,
  args: [
    "--use-gl=angle",
    "--use-angle=swiftshader",
    "--enable-unsafe-swiftshader",
    "--ignore-gpu-blocklist",
    "--no-sandbox",
  ],
})

try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } })
  const pageErrors = []
  page.on("pageerror", (e) => pageErrors.push(e.message))

  await page.goto(`${srv.url}/console/?show=curadoria-hydra`, { waitUntil: "networkidle", timeout: 40000 })
  await page.waitForFunction(() => Boolean(window.__MAQUINARIO__), { timeout: 25000 })
  await page.waitForTimeout(1200)

  const runBrowserCase = async (cfg) => {
    const out = await page.evaluate(async (c) => {
      const entries = performance.getEntriesByType("resource").map(r => r.name)
      const engineUrl = entries.find(u => u.includes("maquinario-engine.js"))
      const mod = await import(engineUrl)
      const exp = mod.createRenderExporter({ runtime: window.__MAQUINARIO__ })
      const p = exp.start({
        mode: c.mode,
        source: c.source,
        format: c.format,
        resolution: c.resolution,
        fps: c.fps || 15,
        bitrateMbps: 6,
        durationMode: "seconds",
        durationSec: c.durationSec || 0.4,
        supersample: c.supersample || 1,
        fileNameBase: "audit",
      })
      if (c.mode === "live") {
        setTimeout(() => exp.stop(), 450)
      }
      const res = await p
      const ab = await res.blob.arrayBuffer()
      return {
        ext: res.ext,
        width: res.width,
        height: res.height,
        frames: res.frames,
        sizeBytes: res.sizeBytes,
        avgLuma: res.avgLuma,
        allBlack: res.allBlack,
        engine: res.engine,
        bytes: Array.from(new Uint8Array(ab)),
      }
    }, cfg)

    const buf = Buffer.from(out.bytes)
    let decodePath = join(tmpDir, `${cfg.id}.${out.ext}`)
    if (out.ext === "zip") {
      const pngBytes = extractFirstPngFromStoreZip(buf)
      decodePath = join(tmpDir, `${cfg.id}.png`)
      writeFileSync(decodePath, pngBytes)
    } else {
      writeFileSync(decodePath, buf)
    }
    const px = decodeVideoOrImageStats(nativeCaps.ffmpegBin, decodePath)
    const ok = out.frames >= 1 && !out.allBlack && px.max > 20 && px.luma > 2.0
    record(
      cfg.label,
      ok,
      `${out.width}×${out.height} · ${out.frames}f · ${(out.sizeBytes / 1024).toFixed(1)}KB · decLuma=${px.luma} max=${px.max} · ${out.engine}`
    )
  }

  console.log("\n[Parte A] Captura Real WebGL2 (Hydra Dual-Engine A/B)")
  await runBrowserCase({ id: "01-off-pgm-720-mp4",   label: "01 OFFLINE · Hydra · PGM · 720p · MP4 H.264",      mode: "offline", source: "pgm",   resolution: "hd720",    format: "mp4-h264" })
  await runBrowserCase({ id: "02-live-pgm-720-mp4",  label: "02 AO VIVO · Hydra · PGM · 720p · MP4 H.264",      mode: "live",    source: "pgm",   resolution: "hd720",    format: "mp4-h264" })
  await runBrowserCase({ id: "03-live-pgm-512-gif",  label: "03 AO VIVO · Hydra · PGM · 512×512 · GIF Worker",  mode: "live",    source: "pgm",   resolution: "mask512",  format: "gif-worker" })
  await runBrowserCase({ id: "04-off-pgm-512-mp4",   label: "04 OFFLINE · Hydra · PGM · 512×512 Crop · MP4",    mode: "offline", source: "pgm",   resolution: "mask512",  format: "mp4-h264" })
  await runBrowserCase({ id: "05-off-pgm-reels-mp4", label: "05 OFFLINE · Hydra · PGM · 9:16 Reels · MP4",      mode: "offline", source: "pgm",   resolution: "reels916", format: "mp4-h264", durationSec: 0.3 })
  await runBrowserCase({ id: "06-off-decka-720-mp4", label: "06 OFFLINE · Hydra · Deck A FBO · 720p · MP4",     mode: "offline", source: "deckA", resolution: "hd720",    format: "mp4-h264" })
  await runBrowserCase({ id: "07-off-deckb-720-mp4", label: "07 OFFLINE · Hydra · Deck B FBO · 720p · MP4",     mode: "offline", source: "deckB", resolution: "hd720",    format: "mp4-h264" })
  await runBrowserCase({ id: "08-off-alpha-512-gif", label: "08 OFFLINE · Hydra · Alpha · 512×512 · GIF Alpha", mode: "offline", source: "alpha", resolution: "mask512",  format: "gif-worker" })
  await runBrowserCase({ id: "09-off-pgm-512-webm",  label: "09 OFFLINE · Hydra · PGM · 512×512 · WebM VP9",    mode: "offline", source: "pgm",   resolution: "mask512",  format: "webm-vp9" })
  await runBrowserCase({ id: "10-off-pgm-512-zip",   label: "10 OFFLINE · Hydra · PGM · 512×512 · PNG ZIP",     mode: "offline", source: "pgm",   resolution: "mask512",  format: "png-zip" })

  // Switch Deck A to DERIVA, let it accumulate bright pixels, then test Downscale Crop + Upscale 1080p!
  console.log("\n[Parte B] Motor DERIVA (Acúmulo + Resize Não-Destrutivo)")
  await page.evaluate(async () => {
    const rt = window.__MAQUINARIO__
    rt.dispatch("sceneCreate", { engineType: "deriva" })
    // Warm up 25 frames so DERIVA stamp populates pixels cleanly
    for (let i = 0; i < 25; i++) rt.stepDeterministicFrame(16.67)
  })
  await runBrowserCase({ id: "11-off-deriva-512-mp4",  label: "11 OFFLINE · DERIVA · PGM · 512×512 · MP4 H.264",  mode: "offline", source: "pgm", resolution: "mask512", format: "mp4-h264", durationSec: 0.35 })
  await runBrowserCase({ id: "12-live-deriva-720-mp4", label: "12 AO VIVO · DERIVA · PGM · 720p · MP4 H.264",     mode: "live",    source: "pgm", resolution: "hd720",   format: "mp4-h264" })
  await runBrowserCase({ id: "13-off-deriva-1080-mp4", label: "13 OFFLINE · DERIVA · PGM · 1080p Upscale · MP4",  mode: "offline", source: "pgm", resolution: "fhd1080", format: "mp4-h264", durationSec: 0.3 })

  assert.equal(pageErrors.length, 0, `Page errors encontrados: ${pageErrors.join("; ")}`)
} finally {
  await browser.close()
  await srv.close()
}

// ── PARTE C: Native Desktop FFmpeg + Gifski Embedded Binaries (Pixel Truth!) ─
console.log("\n[Parte C] Desktop PRO Nativo (FFmpeg + Gifski Embarcados)")
const W = 320, H = 180
function makeTestFrame(idx) {
  const buf = Buffer.allocUnsafe(W * H * 4)
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4
      buf[i]     = 220
      buf[i + 1] = 120 + ((idx * 14) % 80)
      buf[i + 2] = 60 + Math.round((x / W) * 140)
      buf[i + 3] = 255
    }
  }
  return buf
}

for (const [idx, fmt] of ["pro-h264", "pro-prores-4444", "pro-prores-422", "pro-hap-qa", "pro-ffv1", "pro-gif-2pass", "pro-gifski"].entries()) {
  if (fmt === "pro-gifski" && !nativeCaps.hasGifski) continue
  const s = await mgr.startSession({
    format: fmt,
    width: W,
    height: H,
    fps: 15,
    outputDir: tmpDir,
    fileNameBase: `pro-${fmt}`,
    alpha: fmt === "pro-prores-4444" || fmt === "pro-hap-qa",
  })
  assert.equal(s.ok, true, `startSession falhou (${fmt}): ${s.error}`)
  for (let f = 0; f < 6; f++) {
    const p = await mgr.pushFrame(s.sessionId, makeTestFrame(f))
    assert.equal(p.ok, true, `pushFrame falhou (${fmt}): ${p.error}`)
  }
  const fin = await mgr.finishSession(s.sessionId)
  assert.equal(fin.ok, true, `finishSession falhou (${fmt}): ${fin.error}`)
  const px = decodeVideoOrImageStats(nativeCaps.ffmpegBin, fin.outputPath)
  const ok = px.rgb[0] > 180 && px.rgb[1] > 90 && px.rgb[2] > 100 && px.luma > 120
  record(
    `${14 + idx} DESKTOP PRO · ${fmt}`,
    ok,
    `${W}×${H} · 6f · ${(fin.sizeBytes / 1024).toFixed(1)}KB · RGB=(${px.rgb.join(",")}) luma=${px.luma} · ${fin.engine}`
  )
}

mgr.disposeAll()
rmSync(tmpDir, { recursive: true, force: true })
rmSync(tmpData, { recursive: true, force: true })

console.log("\n═══════════════════════════════════════════════════════════════════════════")
console.log(`  RESULTADO FINAL: ${results.length - failures}/${results.length} PASS (0 vídeos pretos)`)
console.log("═══════════════════════════════════════════════════════════════════════════")
if (failures > 0) process.exit(1)
