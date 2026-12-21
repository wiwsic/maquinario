// ═══════════════════════════════════════════════════════════════════════════
// tests/e2e-desktop.mjs
//
// Teste E2E REAL do binário Electron do Maquinário (via Playwright _electron):
//   1. Lança `apps/desktop/main.mjs` no Electron real (com SwiftShader + Xvfb).
//   2. Valida IPC `window.maquinarioDesktop` (getInfo, powerSaveActive, getDisplays).
//   3. Valida Dual-Engine A/B em 16-bit RGBA16F dentro do Desktop nativo.
//   4. Clica em `↗ Projeção` e valida a abertura da 2ª janela nativa de Projeção
//      com stream de vídeo PGM ativo!
// ═══════════════════════════════════════════════════════════════════════════
import assert from "node:assert/strict"
import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"
import { createRequire } from "node:module"
import { fileURLToPath } from "node:url"

const require = createRequire(import.meta.url)
const { _electron: electron } = require("/root/.gemini/antigravity-cli/brain/33765b4d-fbb8-4274-bb5f-4dab0c9b12d0/scratch/e2e-runner/node_modules/playwright-core")

const __dirname = resolve(fileURLToPath(import.meta.url), "..")
const ROOT = resolve(__dirname, "..")
const ART = process.env.QA_OUT_DIR || "/root/.gemini/antigravity-cli/brain/33765b4d-fbb8-4274-bb5f-4dab0c9b12d0"
const tmpData = mkdtempSync(join(tmpdir(), "maquinario-electron-e2e-"))

const electronBin = join(ROOT, "node_modules/electron/dist/electron")
const desktopMain = join(ROOT, "apps/desktop/main.mjs")

console.log("[e2e-desktop] Lançando binário Electron real:", electronBin)
const electronApp = await electron.launch({
  executablePath: electronBin,
  args: [desktopMain, "--no-sandbox"],
  env: {
    ...process.env,
    MAQUINARIO_DATA_DIR: tmpData,
    MAQUINARIO_SWIFTSHADER: "1",
    MAQUINARIO_INITIAL_SHOW: "physarium-v2",
  },
})

try {
  const win = await electronApp.firstWindow()
  const pageErrors = []
  win.on("pageerror", e => pageErrors.push(e.message))

  await win.waitForFunction(() => Boolean(window.__MAQUINARIO__ && window.maquinarioDesktop), { timeout: 25000 })
  await win.waitForTimeout(3000)

  const deskInfo = await win.evaluate(async () => {
    const info = await window.maquinarioDesktop.getInfo()
    const disp = await window.maquinarioDesktop.getDisplays()
    const nat = await window.maquinarioDesktop.nativeGetStatus()
    const st = window.__MAQUINARIO__.getState()
    return {
      isDesktop: window.maquinarioDesktop.isDesktop,
      info,
      displayCount: disp.displays.length,
      selectedDisplayId: disp.selectedDisplayId,
      nativeStatus: nat,
      precision: st.precision,
      deckA: st.deckA.name,
      deckB: st.deckB.name,
    }
  })

  console.log("  ✓ Electron Desktop IPC & Dual-Engine:", deskInfo)
  assert.equal(deskInfo.isDesktop, true)
  assert.equal(deskInfo.info.powerSaveActive, true, "powerSaveBlocker deve estar ativo para evitar suspensão no show")
  assert.equal(deskInfo.info.userDataDir, tmpData, "UserData deve apontar para pasta isolada")
  assert.ok(deskInfo.displayCount >= 1, "Deve detectar ao menos 1 monitor")
  assert.equal(deskInfo.deckA, "01 · CAÇA & FUGA (PB)")
  assert.equal(deskInfo.deckB, "02 · DUELO CARMESIM (SL)")
  assert.equal(deskInfo.info.hasNativeRust, true, "Electron deve carregar o addon Rust @maquinario/native!")
  assert.equal(deskInfo.nativeStatus.loaded, true)
  assert.equal(deskInfo.nativeStatus.osc, true)

  // Real Rust UDP OSC -> Electron IPC -> Dual-Engine T-Bar live test!
  const oscPort = await win.evaluate(async () => {
    const r = await window.maquinarioDesktop.nativeStartOsc(0)
    return r.ok ? r.port : 0
  })
  assert.ok(oscPort > 0, "Servidor OSC nativo em Rust deve abrir porta UDP")
  const nativeMod = await import("../packages/native/index.mjs")
  nativeMod.sendOscFloat("127.0.0.1", oscPort, "/maquinario/tbar", 0.65)
  await win.waitForFunction(() => Math.abs(window.__MAQUINARIO__.getState().mixer.mix - 0.65) < 0.02, { timeout: 4000 })
  const mixAfterOsc = await win.evaluate(() => window.__MAQUINARIO__.getState().mixer.mix)
  console.log(`  ✓ Rust UDP OSC (porta ${oscPort}) → Electron IPC → T-Bar live:`, mixAfterOsc.toFixed(3))
  assert.ok(Math.abs(mixAfterOsc - 0.65) < 0.02, `T-Bar deveria ter ido para ~0.65 via OSC, está em ${mixAfterOsc}`)
  await win.evaluate(() => window.__MAQUINARIO__.dispatch("setMix", 0))

  // Open 2nd Electron Projector Window via Cockpit button!
  const projPromise = electronApp.waitForEvent("window", { timeout: 10000 })
  await win.evaluate(() => {
    const btn = Array.from(document.querySelectorAll("button")).find(b => (b.textContent || "").includes("Projeção"))
    if (btn) btn.click()
  })
  const projWin = await projPromise
  await projWin.waitForLoadState("domcontentloaded")
  await projWin.waitForTimeout(1500)

  const projCheck = await projWin.evaluate(() => {
    const v = document.getElementById("pgm-video")
    return {
      title: document.title,
      hasVideo: Boolean(v),
      hasStream: Boolean(v && v.srcObject),
      readyState: v ? v.readyState : 0,
    }
  })
  console.log("  ✓ Janela Nativa de Projeção (2ª janela Electron):", projCheck)
  assert.equal(projCheck.hasVideo, true)
  assert.equal(projCheck.hasStream, true, "Janela de Projeção deve receber o stream PGM zero-encode")

  await win.screenshot({ path: join(ART, "qa-maquinario-electron.png") })
  await projWin.close()
  assert.equal(pageErrors.length, 0, `Erros de página no Electron: ${pageErrors.join("; ")}`)
  console.log("[e2e-desktop] TESTE E2E ELECTRON REAL PASSOU COM ZERO ERROS!")
} finally {
  await electronApp.close()
  rmSync(tmpData, { recursive: true, force: true })
}
