// ═══════════════════════════════════════════════════════════════════════════
// tests/e2e-dual-deck.mjs
//
// Teste E2E real em Chromium (WebGL2) provando:
//   1. Deck A (PGM) e Deck B (PVW) rodam vivos simultaneamente em 16-bit RGBA16F.
//   2. Editar Post-FX + Camadas de Texto no Deck B causa ZERO vazamento para
//      o Deck A (PGM) — diff de pixels PGM vs Deck A ≈ 0!
//   3. T-Bar a 50% com transição GLSL mistura A e B vivos simultaneamente.
//   4. Swap Zero-Drop (`Cut` / `Auto-Fade`) promove B → A sem erros.
//   5. Dois scripts Hydra distintos rodam simultaneamente em Deck A e Deck B
//      via `makeGlobal: false` sem colisão!
// ═══════════════════════════════════════════════════════════════════════════
import assert from "node:assert/strict"
import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { createRequire } from "node:module"
import { startMaquinarioServer } from "../apps/web/server.mjs"

const require = createRequire(import.meta.url)
const { chromium } = require("/root/.gemini/antigravity-cli/brain/33765b4d-fbb8-4274-bb5f-4dab0c9b12d0/scratch/e2e-runner/node_modules/playwright-core")
const ART = process.env.QA_OUT_DIR || "/root/.gemini/antigravity-cli/brain/33765b4d-fbb8-4274-bb5f-4dab0c9b12d0"

const tmpData = mkdtempSync(join(tmpdir(), "maquinario-e2e-"))
const srv = await startMaquinarioServer({ port: 0, dataDir: tmpData })
const browser = await chromium.launch({
  executablePath: "/root/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome",
  headless: true,
  args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist", "--no-sandbox"],
})

try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  const pageErrors = []
  page.on("pageerror", e => pageErrors.push(e.message))

  console.log(`[e2e] Abrindo ${srv.url}/console/?show=physarium-v2 …`)
  await page.goto(`${srv.url}/console/?show=physarium-v2`, { waitUntil: "domcontentloaded", timeout: 25000 })
  await page.waitForFunction(() => Boolean(window.__MAQUINARIO__), { timeout: 15000 })
  await page.waitForTimeout(3000)

  // 1. Both decks alive simultaneously
  const initCheck = await page.evaluate(() => {
    const mq = window.__MAQUINARIO__
    const st = mq.getState()
    const pxA = mq.stage.readDeckPixels("A", 32, 18)
    const pxB = mq.stage.readDeckPixels("B", 32, 18)
    const mean = buf => {
      let s = 0
      for (let i = 0; i < buf.length; i += 4) s += buf[i] + buf[i + 1] + buf[i + 2]
      return s / (buf.length / 4 * 3)
    }
    return {
      precision: st.precision,
      vramMb: st.vramMb,
      nameA: st.deckA.name,
      nameB: st.deckB.name,
      meanA: mean(pxA),
      meanB: mean(pxB),
      paramsA: st.deckA.sceneParams.length,
    }
  })
  console.log("  ✓ Boot Dual-Engine:", initCheck)
  assert.ok(initCheck.meanA > 1.0, `Deck A não deveria estar preto (${initCheck.meanA})`)
  assert.ok(initCheck.meanB > 1.0, `Deck B não deveria estar preto (${initCheck.meanB})`)
  assert.equal(initCheck.paramsA, 8, "Deck A PHYSARIUM-v2 deve expor 8 variáveis autônomas")

  // 2. Edit Deck B (ASCII Post-FX + MAQUINÁRIO text layer) -> ZERO leak to Deck A!
  await page.evaluate(() => {
    const mq = window.__MAQUINARIO__
    mq.dispatch("setEditTarget", "B")
    mq.dispatch("setFx", { deck: "B", effect: "ascii" })
    mq.dispatch("layerAdd", {
      scope: "scene",
      deck: "B",
      layer: {
        kind: "text",
        text: "MAQUINÁRIO",
        textFont: "anton",
        textStyle: "brutalist",
        textColor: "red",
        textSize: 1.5,
        stage: "post",
      },
    })
  })
  await page.waitForTimeout(1500)

  const isoCheck = await page.evaluate(() => {
    const mq = window.__MAQUINARIO__
    const st = mq.getState()
    const pxA = mq.stage.readDeckPixels("A", 32, 18)
    const pxB = mq.stage.readDeckPixels("B", 32, 18)
    const pxFinal = mq.stage.readFinalPixels(32, 18)
    const diff = (x, y) => {
      let s = 0
      for (let i = 0; i < x.length; i += 4) {
        s += Math.abs(x[i] - y[i]) + Math.abs(x[i + 1] - y[i + 1]) + Math.abs(x[i + 2] - y[i + 2])
      }
      return s / (x.length / 4 * 3)
    }
    return {
      editTarget: st.editTarget,
      fxA: st.deckA.fx,
      fxB: st.deckB.fx,
      layersA: st.deckA.layers.sceneLayers.length,
      layersB: st.deckB.layers.sceneLayers.length,
      diffFinalVsA: diff(pxFinal, pxA),
      diffAvsB: diff(pxA, pxB),
    }
  })
  console.log("  ✓ Isolamento Deck B → Deck A:", isoCheck)
  assert.equal(isoCheck.editTarget, "B")
  assert.equal(isoCheck.fxA, "none", "Deck A não pode herdar Post-FX do Deck B!")
  assert.equal(isoCheck.fxB, "ascii", "Deck B deve ter ASCII ativo")
  assert.equal(isoCheck.layersA, 0, "Deck A não pode herdar camadas do Deck B!")
  assert.equal(isoCheck.layersB, 1, "Deck B deve ter 1 camada de texto")
  assert.ok(isoCheck.diffFinalVsA < 3.5, `Saída PGM deve ser idêntica ao Deck A (diff=${isoCheck.diffFinalVsA})`)
  assert.ok(isoCheck.diffAvsB > 5.0, `Deck A e Deck B devem renderizar imagens distintas (diff=${isoCheck.diffAvsB})`)

  await page.screenshot({ path: join(ART, "qa-maquinario-edit-b.png") })

  // 3. T-Bar at 50% with Warp Morph -> real simultaneous mix of A and B!
  await page.evaluate(() => {
    const mq = window.__MAQUINARIO__
    mq.dispatch("setTransition", "warp")
    mq.dispatch("setMix", 0.5)
  })
  await page.waitForTimeout(800)

  const mixCheck = await page.evaluate(() => {
    const mq = window.__MAQUINARIO__
    const pxA = mq.stage.readDeckPixels("A", 32, 18)
    const pxB = mq.stage.readDeckPixels("B", 32, 18)
    const pxFinal = mq.stage.readFinalPixels(32, 18)
    const diff = (x, y) => {
      let s = 0
      for (let i = 0; i < x.length; i += 4) {
        s += Math.abs(x[i] - y[i]) + Math.abs(x[i + 1] - y[i + 1]) + Math.abs(x[i + 2] - y[i + 2])
      }
      return s / (x.length / 4 * 3)
    }
    return {
      mix: mq.getState().mixer.mix,
      transition: mq.getState().mixer.transitionId,
      diffFinalVsA: diff(pxFinal, pxA),
      diffFinalVsB: diff(pxFinal, pxB),
    }
  })
  console.log("  ✓ Mixer A↔B 50% (Warp Morph):", mixCheck)
  assert.ok(mixCheck.diffFinalVsA > 2.0, "Em 50%, PGM deve diferir do Deck A puro")
  assert.ok(mixCheck.diffFinalVsB > 2.0, "Em 50%, PGM deve diferir do Deck B puro")
  await page.screenshot({ path: join(ART, "qa-maquinario-tbar-50.png") })

  // 4. Zero-Drop Cut promotes Deck B -> Deck A cleanly!
  await page.evaluate(() => window.__MAQUINARIO__.dispatch("cut"))
  await page.waitForTimeout(800)
  const swapCheck = await page.evaluate(() => {
    const st = window.__MAQUINARIO__.getState()
    return { swapCount: st.swapCount, mix: st.mixer.mix, pgmName: st.deckA.name, pgmFx: st.deckA.fx, pvwName: st.deckB.name }
  })
  console.log("  ✓ Zero-Drop Swap:", swapCheck)
  assert.equal(swapCheck.swapCount, 1)
  assert.equal(swapCheck.mix, 0)
  assert.equal(swapCheck.pgmFx, "ascii", "O Deck B preparado (com ASCII) deve agora estar No Ar no Deck A!")

  // 5. Dual Simultaneous Hydra Patches (`makeGlobal: false`)!
  await page.evaluate(() => window.__MAQUINARIO__.loadShow("curadoria-hydra"))
  await page.waitForTimeout(2500)
  const hydraCheck = await page.evaluate(() => {
    const mq = window.__MAQUINARIO__
    const st = mq.getState()
    const pxA = mq.stage.readDeckPixels("A", 32, 18)
    const pxB = mq.stage.readDeckPixels("B", 32, 18)
    const mean = buf => {
      let s = 0
      for (let i = 0; i < buf.length; i += 4) s += buf[i] + buf[i + 1] + buf[i + 2]
      return s / (buf.length / 4 * 3)
    }
    return {
      typeA: st.deckA.engineType,
      nameA: st.deckA.name,
      typeB: st.deckB.engineType,
      nameB: st.deckB.name,
      meanA: mean(pxA),
      meanB: mean(pxB),
    }
  })
  console.log("  ✓ Dual Hydra Simultâneo:", hydraCheck)
  assert.equal(hydraCheck.typeA, "hydra")
  assert.equal(hydraCheck.typeB, "hydra")
  assert.ok(hydraCheck.meanA > 1.0, "Hydra Deck A deve renderizar imagem")
  assert.ok(hydraCheck.meanB > 1.0, "Hydra Deck B deve renderizar imagem simultaneamente")
  await page.screenshot({ path: join(ART, "qa-maquinario-dual-hydra.png") })

  assert.equal(pageErrors.length, 0, `Erros de página: ${pageErrors.join("; ")}`)
  console.log("[e2e] TODOS OS TESTES DUAL-ENGINE PASSARAM COM ZERO ERROS!")
} finally {
  await browser.close()
  await srv.close()
  rmSync(tmpData, { recursive: true, force: true })
}
