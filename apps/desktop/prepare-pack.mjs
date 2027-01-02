// ═══════════════════════════════════════════════════════════════════════════
// apps/desktop/prepare-pack.mjs
//
// Prepara os ativos embarcados antes do `electron-builder`:
//   1. Copia `server.mjs` + `userdata.mjs` para `apps/desktop/server/`
//   2. Empacota o binário `ffmpeg(.exe)` do `ffmpeg-static` em `apps/desktop/bin/`
//   3. Baixa e empacota o binário oficial `gifski(.exe)` (Rust) em `apps/desktop/bin/`
//      para que o instalador `.exe` / `.dmg` / `.AppImage` funcione 100% zero-config!
// ═══════════════════════════════════════════════════════════════════════════
import { copyFileSync, chmodSync, existsSync, mkdirSync, writeFileSync, rmSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"
import { createRequire } from "node:module"
import { execFileSync } from "node:child_process"

const __dirname = dirname(fileURLToPath(import.meta.url))
const require = createRequire(import.meta.url)

// 1. Server files
const serverDst = join(__dirname, "server")
mkdirSync(serverDst, { recursive: true })
copyFileSync(join(__dirname, "..", "web", "server.mjs"), join(serverDst, "server.mjs"))
copyFileSync(join(__dirname, "..", "web", "userdata.mjs"), join(serverDst, "userdata.mjs"))
console.log("[desktop/prepare-pack] server.mjs + userdata.mjs copiados para apps/desktop/server/")

// 2. Embedded FFmpeg binary (from ffmpeg-static)
const binDir = join(__dirname, "bin")
mkdirSync(binDir, { recursive: true })
const isWin = process.platform === "win32"
const ffmpegName = isWin ? "ffmpeg.exe" : "ffmpeg"
const gifskiName = isWin ? "gifski.exe" : "gifski"

try {
  const ffmpegSrc = require("ffmpeg-static")
  if (ffmpegSrc && existsSync(ffmpegSrc)) {
    const dst = join(binDir, ffmpegName)
    copyFileSync(ffmpegSrc, dst)
    if (!isWin) chmodSync(dst, 0o755)
    console.log(`[desktop/prepare-pack] FFmpeg embarcado copiado para apps/desktop/bin/${ffmpegName}`)
  } else {
    console.warn("[desktop/prepare-pack] Aviso: ffmpeg-static não encontrado.")
  }
} catch (err) {
  console.warn("[desktop/prepare-pack] Aviso ao copiar ffmpeg-static:", err?.message || err)
}

// 3. Embedded Gifski binary (official ImageOptim/gifski release archive)
const gifskiDst = join(binDir, gifskiName)
async function ensureGifskiBinary() {
  if (existsSync(gifskiDst)) {
    console.log(`[desktop/prepare-pack] Gifski já presente em apps/desktop/bin/${gifskiName}`)
    return
  }
  const GIFSKI_VER = "1.32.0"
  const url = `https://github.com/ImageOptim/gifski/releases/download/${GIFSKI_VER}/gifski-${GIFSKI_VER}.tar.xz`
  const tmpDir = join(binDir, "_gifski_tmp")
  try {
    console.log(`[desktop/prepare-pack] Baixando Gifski ${GIFSKI_VER} (${process.platform})…`)
    const res = await fetch(url, { redirect: "follow" })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    const buf = Buffer.from(await res.arrayBuffer())
    mkdirSync(tmpDir, { recursive: true })
    const tarPath = join(tmpDir, "gifski.tar.xz")
    writeFileSync(tarPath, buf)
    execFileSync("tar", ["-xf", tarPath, "-C", tmpDir], { stdio: "ignore" })

    const sub = isWin ? "win" : process.platform === "darwin" ? "mac" : "linux"
    const candidate = join(tmpDir, sub, gifskiName)
    if (existsSync(candidate)) {
      copyFileSync(candidate, gifskiDst)
      if (!isWin) chmodSync(gifskiDst, 0o755)
      console.log(`[desktop/prepare-pack] Gifski embarcado copiado para apps/desktop/bin/${gifskiName}`)
    } else {
      console.warn(`[desktop/prepare-pack] Binário Gifski não localizado em ${sub}/${gifskiName}`)
    }
  } catch (err) {
    console.warn("[desktop/prepare-pack] Aviso: não foi possível baixar Gifski (fallback FFmpeg 2-Pass ativo):", err?.message || err)
  } finally {
    try { rmSync(tmpDir, { recursive: true, force: true }) } catch {}
  }
}

await ensureGifskiBinary()
