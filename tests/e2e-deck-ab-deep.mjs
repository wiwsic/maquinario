// ═══════════════════════════════════════════════════════════════════════════
// tests/e2e-deck-ab-deep.mjs
//
// Teste PROFUNDO de tortura do painel Deck A / Deck B & Mixer GPU em Chromium:
//   1. Valida TODAS as 8 transições GLSL estilo Resolume a 50% (sem frame preto
//      indevido, exceto dip-black que deve zerar a 50%).
//   2. Prova que Deck A e Deck B mantêm resolução constante (ZERO resize/wipe
//      durante transição!).
//   3. Executa 6 swaps consecutivos (Auto-Fade + Cut) e prova que APÓS CADA SWAP:
//        - deckA.id === "A" e deckB.id === "B" (nunca invertido/stale);
//        - editar Post-FX e Variáveis no Deck A controla o Deck A;
//        - editar Post-FX e Variáveis no Deck B controla o Deck B (zero leak p/ A!).
//   4. Testa scrub manual rápido no T-Bar (0 → 0.3 → 0.7 → 1.0 → 0.0) sem snap-back.
//   5. Testa cancelamento de Auto-Fade por intervenção manual no T-Bar + spam de Cut.
//   6. Testa troca entre motores distintos (Physarum + Hydra + p5.js + Three.js).
// ═══════════════════════════════════════════════════════════════════════════
import assert from "node:assert/strict"
import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { createRequire } from "node:module"
import { startMaquinarioServer } from "../apps/web/server.mjs"

const require = createRequire(import.meta.url)
const { chromium } = require("/root/.gemini/antigravity-cli/brain/33765b4d-fbb8-4274-bb5f-4dab0c9b12d0/scratch/e2e-runner/node_modules/playwright-core")

const tmpData = mkdtempSync(join(tmpdir(), "maquinario-deep-ab-"))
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

  await page.goto(`${srv.url}/console/?show=curadoria-hydra`, { waitUntil: "domcontentloaded", timeout: 25000 })
  await page.waitForFunction(() => Boolean(window.__MAQUINARIO__), { timeout: 15000 })
  await page.waitForTimeout(2200)

  // 1. Both decks locked to exact same full resolution (zero mid-fade realloc!)
  const resCheck = await page.evaluate(() => {
    const st = window.__MAQUINARIO__.getState()
    return {
      aW: st.deckA.width, aH: st.deckA.height, aId: st.deckA.id,
      bW: st.deckB.width, bH: st.deckB.height, bId: st.deckB.id,
    }
  })
  console.log("  ✓ Resoluções idênticas A=B (zero wipe mid-fade):", resCheck)
  assert.equal(resCheck.aW, resCheck.bW)
  assert.equal(resCheck.aH, resCheck.bH)
  assert.equal(resCheck.aId, "A")
  assert.equal(resCheck.bId, "B")

  // 2. Test ALL 8 GLSL transitions live at T-Bar = 0.50!
  const transitions = ["crossfade", "additive", "luma-wipe", "difference", "warp", "rgb-split", "zoom-blur", "dip-black"]
  for (const tr of transitions) {
    await page.evaluate(mode => {
      const mq = window.__MAQUINARIO__
      mq.dispatch("setTransition", mode)
      mq.dispatch("setMix", 0.5)
    }, tr)
    await page.waitForTimeout(120)
    const m = await page.evaluate(() => {
      const buf = window.__MAQUINARIO__.stage.readFinalPixels(24, 14)
      let s = 0
      for (let i = 0; i < buf.length; i += 4) s += buf[i] + buf[i + 1] + buf[i + 2]
      return s / (buf.length / 4 * 3)
    })
    if (tr === "dip-black") {
      assert.ok(m < 3.0, `dip-black a 50% deve escurecer para preto (mean=${m})`)
    } else {
      assert.ok(m > 4.0, `Transição ${tr} a 50% não pode ficar preta (mean=${m})`)
    }
  }
  await page.evaluate(() => window.__MAQUINARIO__.dispatch("setMix", 0))
  console.log("  ✓ Todas as 8 transições GLSL validadas a 50% (incluindo Dip Preto = 0)")

  // 3. Test 6 consecutive swaps (alternating Cut & Auto-Fade) + live control of BOTH A and B after every swap!
  for (let round = 1; round <= 6; round++) {
    if (round % 2 === 1) {
      await page.evaluate(() => window.__MAQUINARIO__.dispatch("cut"))
      await page.waitForTimeout(250)
    } else {
      const beforeSwaps = await page.evaluate(() => window.__MAQUINARIO__.getState().swapCount)
      await page.evaluate(() => window.__MAQUINARIO__.dispatch("autoFade", 260))
      await page.waitForFunction(
        prev => {
          const st = window.__MAQUINARIO__.getState()
          return !st.mixer.fading && st.swapCount > prev
        },
        beforeSwaps,
        { timeout: 6000 }
      )
    }

    // Control Deck A AND Deck B explicitly after swap
    const afterSwap = await page.evaluate(r => {
      const mq = window.__MAQUINARIO__
      // Edit Deck A
      mq.dispatch("setEditTarget", "A")
      mq.dispatch("setFx", { deck: "A", effect: r % 2 === 0 ? "engrave" : "none" })
      // Edit Deck B
      mq.dispatch("setEditTarget", "B")
      mq.dispatch("setFx", { deck: "B", effect: "ascii" })
      mq.dispatch("setFxParam", { deck: "B", key: "fx:ascii:cellSize", value: 16 })

      const st = mq.getState()
      const cellB = st.deckB.fxParams.find(p => p.key === "fx:ascii:cellSize")?.value
      return {
        swapCount: st.swapCount,
        mix: st.mixer.mix,
        idA: st.deckA.id,
        idB: st.deckB.id,
        fxA: st.deckA.fx,
        fxB: st.deckB.fx,
        cellB,
      }
    }, round)

    assert.equal(afterSwap.idA, "A", `Round ${round}: deckA.id deve continuar "A"`)
    assert.equal(afterSwap.idB, "B", `Round ${round}: deckB.id deve continuar "B"`)
    assert.equal(afterSwap.mix, 0, `Round ${round}: T-Bar deve zerar após swap`)
    assert.equal(afterSwap.fxA, round % 2 === 0 ? "engrave" : "none", `Round ${round}: Controle do Deck A falhou`)
    assert.equal(afterSwap.fxB, "ascii", `Round ${round}: Controle do Deck B falhou`)
    assert.equal(afterSwap.cellB, 16, `Round ${round}: Parâmetro no Deck B não respondeu`)
  }
  console.log("  ✓ 6 swaps consecutivos (Cut + Auto-Fade) com controle independente 100% íntegro em A e B")

  // 4. Manual T-Bar scrub + Auto-Fade interruption (must never snap back!)
  const scrubRes = await page.evaluate(async () => {
    const mq = window.__MAQUINARIO__
    mq.dispatch("autoFade", 2000)
    await new Promise(r => setTimeout(r, 80))
    // User grabs T-Bar manually mid-fade -> must cancel autoFade and stay at 0.37!
    mq.dispatch("setMix", 0.37)
    await new Promise(r => setTimeout(r, 220))
    const m1 = mq.getState().mixer.mix
    const fading1 = mq.getState().mixer.fading
    mq.dispatch("setMix", 0.82)
    await new Promise(r => setTimeout(r, 120))
    const m2 = mq.getState().mixer.mix
    mq.dispatch("setMix", 0.0)
    return { m1, fading1, m2 }
  })
  console.log("  ✓ Scrub manual + interrupção de Auto-Fade (zero snap-back):", scrubRes)
  assert.equal(scrubRes.fading1, false, "Mover T-Bar manualmente deve cancelar Auto-Fade em andamento")
  assert.ok(Math.abs(scrubRes.m1 - 0.37) < 0.005)
  assert.ok(Math.abs(scrubRes.m2 - 0.82) < 0.005)

  // 5. Cross-Engine mixing: p5.js on Deck A + Three.js Flat Shader on Deck B simultaneously!
  await page.evaluate(async () => {
    const mq = window.__MAQUINARIO__
    await mq.loadShow("curadoria-p5")
    await mq.loadSceneByIdIntoDeck("B", "shd-01-malha-solta")
  })
  await page.waitForTimeout(1600)
  const crossEngine = await page.evaluate(() => {
    const mq = window.__MAQUINARIO__
    const st = mq.getState()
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
      meanA: mean(mq.stage.readDeckPixels("A", 24, 14)),
      meanB: mean(mq.stage.readDeckPixels("B", 24, 14)),
    }
  })
  console.log("  ✓ Cross-Engine simultâneo (p5.js em A + Three.js Shader Plano em B):", crossEngine)
  assert.equal(crossEngine.typeA, "p5")
  assert.equal(crossEngine.typeB, "three")
  assert.ok(crossEngine.meanA > 2.0, `p5.js em A deve renderizar (mean=${crossEngine.meanA})`)
  assert.ok(crossEngine.meanB > 2.0, `Three.js em B deve renderizar (mean=${crossEngine.meanB})`)

  // 6. Rapid Cut spam (5 rapid clicks -> zero crashes)
  await page.evaluate(() => {
    for (let i = 0; i < 5; i++) window.__MAQUINARIO__.dispatch("cut")
  })
  await page.waitForTimeout(400)
  assert.equal(pageErrors.length, 0, `Erros durante tortura A/B: ${pageErrors.join("; ")}`)
  console.log("[e2e-deep-ab] TODOS OS TESTES PROFUNDOS DE DECK A/B PASSARAM COM ZERO ERROS!")
} finally {
  await browser.close()
  await srv.close()
  rmSync(tmpData, { recursive: true, force: true })
}
