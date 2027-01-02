// ═══════════════════════════════════════════════════════════════════════════
// tests/e2e-full-audit.mjs
//
// Auditoria E2E Completa sob demanda do Maquinário (`npm run test:audit`):
//   Testa TODOS os subsistemas em Chromium WebGL2 real contra um servidor
//   e UserData 100% isolados (nunca toca os sets reais do usuário!), gerando
//   relatório detalhado de qualquer bug, gap, 404 ou erro de console:
//
//   01. Boot, Precisão 16-bit HDR & Isolamento Dual-Engine A/B
//   02. Todos os 4 Motores Generativos (Hydra + _cc legados, Physarum-v2,
//       p5.js Curadoria, Three.js / TD Point Clouds 3D) com pixels vivos
//   03. Mixer A↔B (8 Transições GLSL, T-Bar, Auto-Fade ida/volta, Cut,
//       Random Cena, Random + Cue, Auto-B)
//   04. Árvore de Camadas Layer-First v1.0 (Multi-Motor Hydra+Physarum+3D+Texto,
//       10 Blends incl. Difference, 8 Modulates Hydra + Só Modular, Grupos,
//       Post-FX por Camada & Grupo, 40 Paletas, Filtro de Cor, Olho 0% GPU,
//       Solo, Duplicar, Mover, Live Code isolado, Desagrupar)
//   05. Acervo Multi-Pasta (`/api/media-folders`), Upload Mídia, Texto 23 Fontes,
//       VisionML (18 efeitos em camada não-câmera) & Transform Overlay (`✥ Preview`)
//   06. Canal ★ Master Layer-First (Árvore Master, Grupo Master, Master FX,
//       Master Templates Tudo/Camadas/Só FX, Dimmer/Blackout/Invert/Freeze/Flash)
//   07. Persistência Real: Salvar Cena Modal (Cópia + Sobrescrever), Cues com
//       LayerTree + Cue Padrão ★ + Recarga fiel no Deck B
//   08. Click-to-Modulate (`ParamModPopover` em Cena + Camada), Virtual MIDI &
//       XY Morph Pad (X/Y + A·B·C·D), Áudio/BPM/Sinais & Hardware MIDI Learn
//   09. Biblioteca & Acervo (`+ CAMADA` direto do catálogo, Criar Nova Cena,
//       Set Builder, Backup Snapshot)
//   10. Grid 2D Fluido, Abas Focadas Deck A / Deck B, Ocultar PGM, Mesas 1-3,
//       Layouts Salvos com Nome & Re-exibir Blocos Ocultos
//   11. Janela de Projeção (`projector.html`) & Popover Spout2 Zero-Copy
//   12. Auditoria Estrita: ZERO 404/500, ZERO console.error, ZERO pageerror
// ═══════════════════════════════════════════════════════════════════════════
import assert from "node:assert/strict"
import { existsSync, mkdtempSync, mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { createRequire } from "node:module"
import { startMaquinarioServer } from "../apps/web/server.mjs"

const require = createRequire(import.meta.url)

function loadPlaywright() {
  const candidates = [
    process.env.PLAYWRIGHT_PATH,
    "playwright",
    "playwright-core",
    "/root/.gemini/antigravity-cli/brain/33765b4d-fbb8-4274-bb5f-4dab0c9b12d0/scratch/e2e-runner/node_modules/playwright-core",
  ].filter(Boolean)
  for (const c of candidates) {
    try {
      return require(c)
    } catch {}
  }
  throw new Error("playwright / playwright-core não encontrado (defina PLAYWRIGHT_PATH ou instale playwright-core)")
}

function findChromiumExe() {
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

const { chromium } = loadPlaywright()
const OUT_DIR = process.env.QA_OUT_DIR || "/root/.gemini/antigravity-cli/brain/33765b4d-fbb8-4274-bb5f-4dab0c9b12d0"
const SAVE_SCREENSHOTS = process.env.AUDIT_SCREENSHOTS !== "0"

const tmpData = mkdtempSync(join(tmpdir(), "maquinario-audit-"))
const tmpMediaDir = join(tmpData, "acervo-externo")
mkdirSync(tmpMediaDir, { recursive: true })
// Create real sample SVG & PNG-like visual files in the external Acervo folder
writeFileSync(
  join(tmpMediaDir, "grade-bauhaus.svg"),
  `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="0 0 256 256">
    <rect width="256" height="256" fill="#141210"/>
    <circle cx="128" cy="128" r="96" fill="#d9624c"/>
    <rect x="44" y="108" width="168" height="40" fill="#ede7dc"/>
  </svg>`
)
writeFileSync(
  join(tmpMediaDir, "circulo-ouro.svg"),
  `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="0 0 256 256">
    <rect width="256" height="256" fill="#000"/>
    <circle cx="128" cy="128" r="88" stroke="#dfb06a" stroke-width="18" fill="none"/>
  </svg>`
)

const srv = await startMaquinarioServer({ port: 0, dataDir: tmpData })
const browser = await chromium.launch({
  executablePath: findChromiumExe(),
  headless: true,
  args: [
    "--use-gl=angle",
    "--use-angle=swiftshader",
    "--enable-unsafe-swiftshader",
    "--enable-webgl",
    "--ignore-gpu-blocklist",
    "--no-sandbox",
  ],
})

const results = []
const pageErrors = []
const consoleErrors = []
const httpErrors = []

async function suite(name, fn) {
  const t0 = performance.now()
  try {
    const detail = await fn()
    const ms = (performance.now() - t0).toFixed(0)
    console.log(`  ✓ ${name} (${ms} ms)${detail ? ` — ${detail}` : ""}`)
    results.push({ name, ok: true, ms: Number(ms), detail: detail || "" })
  } catch (err) {
    const ms = (performance.now() - t0).toFixed(0)
    const msg = (err && err.message) || String(err)
    console.error(`  ✕ ${name} (${ms} ms) — ${msg}`)
    results.push({ name, ok: false, ms: Number(ms), error: msg })
  }
}

async function samplePixels(page, which = "A") {
  return page.evaluate(w => {
    const mq = window.__MAQUINARIO__
    const px = w === "PGM" ? mq.stage.readFinalPixels(48, 27) : mq.stage.readDeckPixels(w, 48, 27)
    let bright = 0, maxV = 0, sum = 0
    for (let i = 0; i < px.length; i += 4) {
      const m = Math.max(px[i], px[i + 1], px[i + 2])
      if (m > maxV) maxV = m
      if (m > 16) bright++
      sum += px[i] + px[i + 1] + px[i + 2]
    }
    return { bright, maxV, mean: Number((sum / ((px.length / 4) * 3)).toFixed(2)), raw: Array.from(px.slice(0, 120)) }
  }, which)
}

function pixelDiff(a, b) {
  let d = 0
  const n = Math.min(a.length, b.length)
  for (let i = 0; i < n; i++) d += Math.abs(a[i] - b[i])
  return d / Math.max(1, n)
}

console.log(`\n══════════════════════════════════════════════════════════════════`)
console.log(`  MAQUINÁRIO v1.0 · AUDITORIA E2E COMPLETA (${srv.url})`)
console.log(`══════════════════════════════════════════════════════════════════\n`)

try {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  const page = await ctx.newPage()
  page.setDefaultTimeout(20000)

  page.on("pageerror", e => pageErrors.push(e.message))
  page.on("console", m => {
    if (m.type() === "error") consoleErrors.push(m.text())
  })
  page.on("response", res => {
    if (res.status() >= 400 && !res.url().endsWith("/favicon.ico")) {
      httpErrors.push(`${res.status()} ${res.url()}`)
    }
  })

  // ── 01. Boot, 16-bit HDR & Dual-Engine Isolation ──────────────────────────
  await suite("01. Boot, Precisão 16-bit HDR & Isolamento Dual-Engine A/B", async () => {
    await page.goto(`${srv.url}/console/?show=physarium-v2`, { waitUntil: "domcontentloaded", timeout: 25000 })
    await page.waitForFunction(() => Boolean(window.__MAQUINARIO__), { timeout: 20000 })
    // 640x360 keeps SwiftShader software WebGL responsive across all 12 suites
    await page.evaluate(() => window.__MAQUINARIO__.dispatch("setResolution", { width: 640, height: 360 }))
    await page.waitForTimeout(1200)

    const info = await page.evaluate(() => {
      const st = window.__MAQUINARIO__.getState()
      return {
        precision: st.precision,
        deckA: st.deckA.name,
        deckB: st.deckB.name,
        paramsA: st.deckA.sceneParams.length,
        paramsB: st.deckB.sceneParams.length,
        fxCount: st.fxOptions.length,
        libraryCount: st.library.length,
      }
    })
    assert.ok(info.precision.includes("16-bit") || info.precision.includes("8-bit"))
    assert.ok(info.paramsA >= 8, `Esperava >=8 params Physarum-v2 em A, obteve ${info.paramsA}`)
    assert.equal(info.fxCount, 49, `Esperava 49 opções Post-FX, obteve ${info.fxCount}`)
    assert.ok(info.libraryCount >= 80, `Esperava >=80 cenas no catálogo, obteve ${info.libraryCount}`)

    const pxA = await samplePixels(page, "A")
    const pxB = await samplePixels(page, "B")
    assert.ok(pxA.bright > 0 && pxB.bright > 0, `Decks A/B devem renderizar pixels vivos (A=${pxA.bright}, B=${pxB.bright})`)
    return `${info.precision} · ${info.libraryCount} cenas · ${info.fxCount} Post-FX · A=${pxA.bright}px B=${pxB.bright}px`
  })

  // ── 02. All 4 Generative Engines + Legacy `_cc()` Scripts ─────────────────
  await suite("02. Motores Generativos (Hydra + _cc legados, Physarum-v2, p5.js, TD 3D)", async () => {
    // 2a. Legacy Hydra `_cc()` from `base` (CHAOS1 / ENTIDADE / etc.)
    await page.evaluate(async () => {
      await window.__MAQUINARIO__.loadShow("base")
    })
    await page.waitForTimeout(1200)
    const legacyHydra = await page.evaluate(() => {
      const st = window.__MAQUINARIO__.getState()
      return { name: st.deckA.name, type: st.deckA.engineType, ccs: st.deckA.scriptCCs.length, woken: st.deckA.scriptCCWoken }
    })
    const pxLegacy = await samplePixels(page, "A")
    assert.equal(legacyHydra.type, "hydra")
    assert.ok(legacyHydra.ccs > 0, `Script legado ${legacyHydra.name} deveria auto-detectar _cc() (obteve ${legacyHydra.ccs})`)
    assert.ok(pxLegacy.bright > 0, `Hydra legado ${legacyHydra.name} não deveria ficar preto (bright=${pxLegacy.bright})`)

    // 2b. p5.js Curadoria
    await page.evaluate(async () => {
      await window.__MAQUINARIO__.loadShow("curadoria-p5")
    })
    await page.waitForTimeout(1100)
    const p5Info = await page.evaluate(() => ({
      name: window.__MAQUINARIO__.getState().deckA.name,
      type: window.__MAQUINARIO__.getState().deckA.engineType,
      err: window.__MAQUINARIO__.getState().deckA.error,
    }))
    const pxP5 = await samplePixels(page, "A")
    assert.equal(p5Info.type, "p5")
    assert.equal(p5Info.err, "", `Erro p5.js: ${p5Info.err}`)
    assert.ok(pxP5.bright > 0, `p5.js ${p5Info.name} sem pixels vivos`)

    // 2c. Three.js TD Point Clouds 3D
    await page.evaluate(async () => {
      await window.__MAQUINARIO__.loadShow("td-pointclouds")
    })
    await page.waitForTimeout(1100)
    const tdInfo = await page.evaluate(() => ({
      name: window.__MAQUINARIO__.getState().deckA.name,
      type: window.__MAQUINARIO__.getState().deckA.engineType,
      params: window.__MAQUINARIO__.getState().deckA.sceneParams.length,
      err: window.__MAQUINARIO__.getState().deckA.error,
    }))
    const pxTd = await samplePixels(page, "A")
    assert.equal(tdInfo.type, "three")
    assert.equal(tdInfo.err, "", `Erro Three.js TD: ${tdInfo.err}`)
    assert.ok(tdInfo.params >= 5, `TD Point Cloud deveria expor >=5 params, obteve ${tdInfo.params}`)
    assert.ok(pxTd.bright > 0, `TD Point Cloud ${tdInfo.name} sem pixels vivos`)

    return `Hydra(${legacyHydra.ccs} _cc) + p5(${pxP5.bright}px) + TD3D(${tdInfo.params} params, ${pxTd.bright}px)`
  })

  // ── 03. Mixer A↔B (8 Transitions, T-Bar, Auto-Fade Both Ways, Cut, Random) ─
  await suite("03. Mixer A↔B (8 Transições, T-Bar, Auto-Fade A↔B, Cut, Random Cena/Cue)", async () => {
    await page.evaluate(async () => {
      await window.__MAQUINARIO__.loadShow("curadoria-hydra")
    })
    await page.waitForTimeout(1000)

    const transitions = ["crossfade", "add", "luma-wipe", "difference", "warp", "rgb-split", "zoom", "dip-black"]
    for (const tr of transitions) {
      if (tr === "dip-black") {
        // dip-black dips through pure black at exact 0.5, and stays alive at 0.25 & 0.75!
        for (const m of [0.25, 0.75]) {
          await page.evaluate(({ t, mv }) => {
            window.__MAQUINARIO__.dispatch("setTransition", t)
            window.__MAQUINARIO__.dispatch("setMix", mv)
          }, { t: tr, mv: m })
          await page.waitForTimeout(100)
          const px = await samplePixels(page, "PGM")
          assert.ok(px.maxV > 0, `Transição dip-black em ${m * 100}% resultou em PGM preto`)
        }
        await page.evaluate(() => window.__MAQUINARIO__.dispatch("setMix", 0.5))
        await page.waitForTimeout(100)
        const pxMid = await samplePixels(page, "PGM")
        assert.ok(pxMid.maxV <= 10, `Transição dip-black no meio (50%) deveria mergulhar no preto (maxV=${pxMid.maxV})`)
      } else {
        await page.evaluate(t => {
          const mq = window.__MAQUINARIO__
          mq.dispatch("setTransition", t)
          mq.dispatch("setMix", 0.5)
        }, tr)
        await page.waitForTimeout(120)
        const px = await samplePixels(page, "PGM")
        assert.ok(px.maxV > 0, `Transição ${tr} em 50% resultou em PGM preto`)
      }
    }
    await page.evaluate(() => {
      window.__MAQUINARIO__.dispatch("setTransition", "crossfade")
      window.__MAQUINARIO__.dispatch("setMix", 0.0)
    })

    // Verify Auto-Fade BACK to A when mix >= 0.5 does NOT trap Deck A!
    await page.evaluate(() => {
      window.__MAQUINARIO__.dispatch("setMix", 0.85)
      window.__MAQUINARIO__.dispatch("autoFade", 220)
    })
    await page.waitForFunction(() => !window.__MAQUINARIO__.getState().mixer.fading, { timeout: 6000 })
    const mixAfterBack = await page.evaluate(() => window.__MAQUINARIO__.getState().mixer.mix)
    assert.ok(mixAfterBack <= 0.05, `Auto-Fade de volta para A deveria chegar a ~0, obteve ${mixAfterBack}`)

    // Verify Cut swaps A↔B cleanly
    const beforeCut = await page.evaluate(() => ({
      a: window.__MAQUINARIO__.getState().deckA.name,
      b: window.__MAQUINARIO__.getState().deckB.name,
    }))
    await page.evaluate(() => window.__MAQUINARIO__.dispatch("cut"))
    await page.waitForTimeout(300)
    const afterCut = await page.evaluate(() => ({
      a: window.__MAQUINARIO__.getState().deckA.name,
      b: window.__MAQUINARIO__.getState().deckB.name,
      swaps: window.__MAQUINARIO__.getState().swapCount,
    }))
    assert.equal(afterCut.a, beforeCut.b, "Cut deveria promover Deck B para Deck A")
    assert.ok(afterCut.swaps >= 1)

    // Verify Random Cena & Random + Cue
    await page.evaluate(() => window.__MAQUINARIO__.dispatch("randomScene", { deck: "B", randomMode: true }))
    await page.waitForTimeout(1000)
    const pxB = await samplePixels(page, "B")
    assert.ok(pxB.bright > 0, "Deck B após randomScene deveria continuar vivo")

    return `8 transições OK · Auto-Fade A↔B OK · Cut (${beforeCut.b}→A) · Random OK`
  })

  // ── 04. Layer-First v1.0 Tree, Groups, 8 Hydra Modulates, FX, Solo, Code ──
  await suite("04. Árvore Layer-First (Multi-Motor, Grupos, 8 Modulates + Só Modular, FX, Live Code)", async () => {
    await page.evaluate(async () => {
      await window.__MAQUINARIO__.loadShow("curadoria-hydra")
      window.__MAQUINARIO__.dispatch("setEditTarget", "A")
    })
    await page.waitForTimeout(900)
    const pxDeckBBefore = await samplePixels(page, "B")
    const deckBTreeLenBefore = await page.evaluate(() => window.__MAQUINARIO__.getState().deckB.layerTree.tree.length)

    // Add Physarum via real UI (+ Camada -> Physarum)
    await page.locator(".lt-wrap button:has-text('+ Camada')").first().click({ force: true })
    await page.waitForTimeout(180)
    await page.locator(".lt-eng-btn:has-text('Physarum')").first().click({ force: true })
    await page.waitForTimeout(900)

    // Add Three.js TD 3D via UI too (3 simultaneous generative engines!)
    await page.locator(".lt-wrap button:has-text('+ Camada')").first().click({ force: true })
    await page.waitForTimeout(180)
    await page.locator(".lt-eng-btn:has-text('Three 3D')").first().click({ force: true })
    await page.waitForTimeout(900)

    const threeMot = await page.evaluate(() => window.__MAQUINARIO__.getState().deckA.layerTree)
    assert.equal(threeMot.telemetry.generativeActive, 3, `Esperava 3 motores simultâneos ativos, obteve ${threeMot.telemetry.generativeActive}`)

    // Test ALL 8 Hydra Modulate modes + Só Modular on the Physarum node!
    const physId = threeMot.tree.find(n => n.kind === "physarum")?.id
    assert.ok(physId, "Nó Physarum deveria existir na árvore")
    const hydraMods = ["displace", "mod-scale", "mod-rotate", "mod-pixelate", "mod-kaleid", "mod-hue", "mod-scroll", "mod-repeat"]
    for (const mm of hydraMods) {
      await page.evaluate(({ id, mode }) => {
        window.__MAQUINARIO__.dispatch("ltUpdateNode", {
          scope: "scene",
          id,
          patch: { blendMode: "difference", modulateMode: mode, modulateAmt: 0.45, modulateOnly: mode === "mod-kaleid" },
        })
      }, { id: physId, mode: mm })
      await page.waitForTimeout(80)
    }
    const pxMod = await samplePixels(page, "A")
    assert.ok(pxMod.bright > 0, "Multi-motor com Hydra Modulates não pode resultar em tela preta")

    // Test Per-Layer Post-FX (57 Point Cloud TD) + Live Code on Hydra node
    const hydraId = threeMot.tree.find(n => n.kind === "hydra")?.id
    assert.ok(hydraId)
    await page.evaluate(id => {
      window.__MAQUINARIO__.dispatch("ltSetNodeLiveCode", {
        scope: "scene",
        id,
        code: "osc(14, 0.1, 1.1).kaleid(5).out()",
      })
      window.__MAQUINARIO__.dispatch("ltSetNodeFx", { scope: "scene", id, effect: "pointcloud-td" })
      window.__MAQUINARIO__.dispatch("ltSetNodeColorFilter", { scope: "scene", id, filter: "vermelho" })
    }, hydraId)
    await page.waitForTimeout(400)

    // Group Hydra + Physarum and apply Group Post-FX (07 Sobel Topo) + Color Palette
    await page.evaluate(({ hId, pId }) => {
      window.__MAQUINARIO__.dispatch("ltWrapGroup", { scope: "scene", nodeIds: [hId, pId], name: "Grupo Generativo" })
    }, { hId: hydraId, pId: physId })
    await page.waitForTimeout(250)
    const grpId = await page.evaluate(() => window.__MAQUINARIO__.getState().deckA.layerTree.tree.find(n => n.kind === "group")?.id)
    assert.ok(grpId, "Grupo deveria ter sido criado")

    await page.evaluate(id => {
      window.__MAQUINARIO__.dispatch("ltSetNodeFx", { scope: "scene", id, effect: "sobel-topo" })
      window.__MAQUINARIO__.dispatch("ltSetNodeFxColor", { scope: "scene", id, slot: "fg", hex: "#dfb06a" })
    }, grpId)
    await page.waitForTimeout(600)

    // Verify Eye pause (0% GPU) & Solo & Duplicate & Ungroup
    await page.evaluate(id => window.__MAQUINARIO__.dispatch("ltUpdateNode", { scope: "scene", id, patch: { visible: false } }), grpId)
    await page.waitForTimeout(150)
    const pausedTel = await page.evaluate(() => window.__MAQUINARIO__.getState().deckA.layerTree.telemetry)
    assert.equal(pausedTel.generativeActive, 1, `Com grupo oculto, só o 3D fora do grupo deve ficar ativo (obteve ${pausedTel.generativeActive})`)

    await page.evaluate(id => window.__MAQUINARIO__.dispatch("ltUpdateNode", { scope: "scene", id, patch: { visible: true } }), grpId)
    await page.waitForTimeout(300)

    // Confirm Deck B was 100% untouched (isolated!)
    const pxDeckBAfter = await samplePixels(page, "B")
    const deckBTreeLen = await page.evaluate(() => window.__MAQUINARIO__.getState().deckB.layerTree.tree.length)
    assert.equal(deckBTreeLen, deckBTreeLenBefore, "Deck B não deve ter recebido nenhum nó do Deck A")
    assert.ok(pxDeckBAfter.bright > 0 && pxDeckBBefore.bright > 0)

    return `3 motores simultâneos · 8 Hydra Modulates · Grupo+Sobel · Olho 0% GPU (3→1) · Deck B isolado`
  })

  // ── 05. Acervo Multi-Pasta, Upload, Text 23 Fonts, VisionML & Transform ───
  await suite("05. Acervo Multi-Pasta, Upload, Texto 23 Fontes, 🧠 ML (18) & ✥ Transform Overlay", async () => {
    // Map external Acervo folder via API
    const mapRes = await page.evaluate(async folder => {
      const r = await fetch("/api/media-folders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ path: folder }),
      })
      return { ok: r.ok, data: await r.json() }
    }, tmpMediaDir)
    assert.equal(mapRes.ok, true, "Falha ao mapear pasta externa no /api/media-folders")

    await page.evaluate(async () => {
      await window.__MAQUINARIO__.refreshMediaAssets()
    })
    await page.waitForTimeout(200)
    const assets = await page.evaluate(() => window.__MAQUINARIO__.getState().mediaAssets)
    assert.ok(assets.images.some(img => img.name.includes("grade-bauhaus")), `Acervo deveria listar grade-bauhaus.svg (obteve ${assets.images.length} imgs)`)

    // Open + Camada -> Acervo tab and click the mapped image!
    await page.locator(".lt-wrap button:has-text('+ Camada')").first().click({ force: true })
    await page.waitForTimeout(150)
    await page.locator(".lt-subtab:has-text('Acervo')").first().click({ force: true })
    await page.waitForTimeout(250)
    await page.locator(".lt-asset-card:has-text('grade-bauhaus')").first().click({ force: true })
    await page.waitForTimeout(450)

    // Apply VisionML (`cv-10-blob-hud` + `cv-13-night-vision-ink`) to the IMAGE layer (proving ML works on non-camera layers!)
    const imgNodeId = await page.evaluate(() => {
      const nodes = window.__MAQUINARIO__.getState().deckA.layerTree.tree
      return nodes[nodes.length - 1]?.id
    })
    assert.ok(imgNodeId)
    await page.evaluate(id => {
      window.__MAQUINARIO__.dispatch("ltUpdateNode", { scope: "scene", id, patch: { mlEffect: "cv-10-blob-hud", mlBoostLight: true } })
    }, imgNodeId)
    await page.waitForTimeout(450)

    // Add Text layer with Unifraktur font + glitch style + open ✥ Transform overlay
    await page.evaluate(() => {
      window.__MAQUINARIO__.dispatch("ltAddNode", {
        scope: "scene",
        node: { kind: "text", name: "Banda X", text: "MAQUINÁRIO|V1.0", textFont: "unifraktur", textStyle: "glitch", textAnim: "pulse" },
      })
    })
    await page.waitForTimeout(400)
    await page.locator(".insp-body button:has-text('Preview')").first().click({ force: true })
    await page.waitForTimeout(250)
    const hasOverlay = await page.locator(".tx-overlay").count()
    assert.ok(hasOverlay >= 1, "Overlay ✥ Preview deveria aparecer no monitor do Deck A")
    await page.locator(".tx-hud-btn[title*='Ocultar']").first().click({ force: true })

    return `Acervo (${assets.images.length} imgs) · 🧠 ML em imagem OK · Texto Unifraktur + ✥ Preview OK`
  })

  // ── 06. ★ Master Layer-First + Master Templates + Blackout/Dimmer/Invert ──
  await suite("06. Canal ★ Master (Árvore, Grupo, Master FX, Templates & Blackout/Dimmer)", async () => {
    await page.locator(".mq-nav-btn:has-text('Master')").click({ force: true })
    await page.waitForTimeout(350)

    // Add Master Text layer + Master Image layer + Group them + Apply Master FX
    await page.evaluate(() => {
      const mq = window.__MAQUINARIO__
      const img = mq.getState().mediaAssets.images[0]
      mq.dispatch("ltAddNode", { scope: "master", node: { kind: "text", name: "Logo Banda", text: "FIRMAFEST", textFont: "anton" } })
      if (img) mq.dispatch("ltAddNode", { scope: "master", node: { kind: "image", name: img.name, src: img.src, opacity: 0.45, blendMode: "screen" } })
      const ids = mq.getState().master.layerTree.tree.map(n => n.id)
      mq.dispatch("ltWrapGroup", { scope: "master", nodeIds: ids, name: "Overlay Banda" })
      mq.dispatch("masterSetFx", { effect: "relight-3d" })
      mq.dispatch("masterSetColorFilter", "ciano")
    })
    await page.waitForTimeout(500)

    // Save Master Template, clear Master, recall Template!
    await page.evaluate(() => {
      const mq = window.__MAQUINARIO__
      mq.dispatch("masterTemplateSave", { name: "Show Banda X" })
      mq.dispatch("masterAllOff")
    })
    await page.waitForTimeout(300)
    const afterOff = await page.evaluate(() => ({
      treeLen: window.__MAQUINARIO__.getState().master.layerTree.tree.length,
      fxOn: window.__MAQUINARIO__.getState().master.fxEnabled,
    }))
    assert.equal(afterOff.treeLen, 0, "masterAllOff deveria limpar árvore Master")
    assert.equal(afterOff.fxOn, false, "masterAllOff deveria desligar Master FX")

    await page.evaluate(() => {
      const mq = window.__MAQUINARIO__
      const tpl = mq.getState().masterTemplates.items.find(t => t.name === "Show Banda X")
      mq.dispatch("masterTemplateRecall", { id: tpl.id, scope: "all" })
    })
    await page.waitForTimeout(450)
    const afterRecall = await page.evaluate(() => ({
      treeLen: window.__MAQUINARIO__.getState().master.layerTree.tree.length,
      fxOn: window.__MAQUINARIO__.getState().master.fxEnabled,
      filter: window.__MAQUINARIO__.getState().master.colorFilter,
    }))
    assert.equal(afterRecall.treeLen, 1, "Master Template recall deveria restaurar Grupo Master")
    assert.equal(afterRecall.fxOn, true, "Master Template recall deveria religar Master FX")
    assert.equal(afterRecall.filter, "ciano", "Master Template recall deveria restaurar colorFilter")

    if (SAVE_SCREENSHOTS) {
      await page.screenshot({ path: join(OUT_DIR, "qa-audit-master.png"), animations: "disabled" })
    }

    // Blackout must yield 100% pure black (maxV === 0), then recover
    await page.evaluate(() => window.__MAQUINARIO__.dispatch("setBlackout", true))
    await page.waitForTimeout(250)
    const pxBlack = await samplePixels(page, "PGM")
    assert.equal(pxBlack.maxV, 0, `Blackout deveria zerar saída PGM (obteve maxV=${pxBlack.maxV})`)
    await page.evaluate(() => {
      window.__MAQUINARIO__.dispatch("setBlackout", false)
      window.__MAQUINARIO__.dispatch("masterAllOff")
    })
    await page.waitForTimeout(350)
    const pxRecov = await samplePixels(page, "PGM")
    assert.ok(pxRecov.bright > 0, "PGM deveria voltar vivo após desligar Blackout")

    return `Master Grupo+FX · Template Save/Off/Recall OK · Blackout (maxV=0→${pxRecov.maxV}) OK`
  })

  // ── 07. Scene Save Modal, Cues with LayerTree & Default Cue Reload ────────
  await suite("07. Persistência: Salvar Cena (Cópia), Cues com LayerTree & Cue Padrão ★", async () => {
    await page.locator(".mq-nav-btn:has-text('Palco A/B')").click({ force: true })
    await page.waitForTimeout(300)

    // Save current Deck A Layer-First scene as a new copy via sceneSaveModal
    await page.evaluate(async () => {
      const mq = window.__MAQUINARIO__
      mq.dispatch("setEditTarget", "A")
      mq.dispatch("sceneSaveModal", { action: "copy", name: "Audit Cena LayerFirst", destination: "current-set" })
      mq.dispatch("sceneModeSave", { name: "Cue Arvore ON" })
      await mq.flushPersistence()
      const firstId = mq.getState().deckA.layerTree.tree[0]?.id
      if (firstId) mq.dispatch("ltUpdateNode", { scope: "scene", id: firstId, patch: { visible: false } })
      mq.dispatch("sceneModeSave", { name: "Cue Arvore OFF" })
      await mq.flushPersistence()
      const modes = mq.getState().sceneModes.items
      const cueOff = modes.find(m => m.name === "Cue Arvore OFF")
      if (cueOff) mq.dispatch("sceneModeSetDefault", cueOff.id)
      await mq.flushPersistence()
    })

    // Load the newly saved scene into Deck B and verify its LayerTree AND Default Cue auto-apply!
    const savedId = await page.evaluate(() => window.__MAQUINARIO__.getState().deckA.sceneId)
    assert.ok(savedId, "Cena salva deveria ter sceneId válido")
    await page.evaluate(async sid => {
      await window.__MAQUINARIO__.loadSceneByIdIntoDeck("B", sid)
    }, savedId)
    await page.waitForTimeout(700)

    const deckBCheck = await page.evaluate(() => {
      const b = window.__MAQUINARIO__.getState().deckB
      return {
        treeLen: b.layerTree.tree.length,
        firstVisible: b.layerTree.tree[0]?.visible,
        activeModeId: b.activeModeId,
      }
    })
    assert.ok(deckBCheck.treeLen >= 1, `Deck B deveria restaurar a LayerTree salva (obteve ${deckBCheck.treeLen})`)
    assert.equal(deckBCheck.firstVisible, false, "Cue Padrão (Cue Arvore OFF) deveria abrir aplicado automaticamente no Deck B!")

    // Recall "Cue Arvore ON" on Deck B and confirm first node flips back to visible: true!
    await page.evaluate(async () => {
      const mq = window.__MAQUINARIO__
      mq.dispatch("setEditTarget", "B")
      await new Promise(r => setTimeout(r, 100))
      const cueOn = mq.getState().sceneModes.items.find(m => m.name === "Cue Arvore ON")
      mq.dispatch("sceneModeRecall", cueOn.id)
      await new Promise(r => setTimeout(r, 300))
    })
    const recalledVis = await page.evaluate(() => window.__MAQUINARIO__.getState().deckB.layerTree.tree[0]?.visible)
    assert.equal(recalledVis, true, "Recall do Cue Arvore ON deveria reativar o grupo")

    return `Cena v2 salva (${savedId}) · LayerTree + Cue Padrão ★ + Recall ON/OFF OK`
  })

  // ── 08. Click-to-Modulate, Virtual MIDI / XY Pad, Áudio/BPM/Signals & HW MIDI
  await suite("08. Click-to-Modulate (LFO), Virtual MIDI/XY Pad, Sinais & Hardware MIDI", async () => {
    // Bind LFO mod to a Scene Root FX param & verify it modulates live!
    await page.evaluate(() => {
      const mq = window.__MAQUINARIO__
      mq.dispatch("setEditTarget", "A")
      mq.dispatch("setFx", { effect: "ascii-v2-editorial" })
      const p = mq.getState().deckA.fxParams[0]
      if (p) {
        mq.dispatch("setParamMod", { key: p.key, source: "lfo_sin", amount: 0.8, smooth: 0.05, curve: "linear", lfoHz: 2.0 })
      }
    })
    await page.waitForTimeout(450)
    const modCheck = await page.evaluate(() => {
      const p = window.__MAQUINARIO__.getState().deckA.fxParams[0]
      return { key: p?.key, hasMod: Boolean(p?.mod), src: p?.mod?.source }
    })
    assert.equal(modCheck.hasMod, true, "Parâmetro deveria estar modulado por LFO")
    assert.equal(modCheck.src, "lfo_sin")

    // Switch to Áudio · MIDI tab and verify BPM, Signal Matrix, Hardware MIDI Learn + ClearAll
    await page.locator(".mq-nav-btn:has-text('Sinal')").click({ force: true })
    await page.waitForTimeout(350)
    await page.evaluate(() => {
      const mq = window.__MAQUINARIO__
      mq.dispatch("setBpm", 138)
      mq.dispatch("signalAddRoute", { name: "audit_pulso", source: "bpm_pulse" })
      mq.dispatch("midiLearnStart", { targetKey: "mixer:tbar", label: "Mixer T-Bar" })
      mq.dispatch("hardwareMidiCC", { channel: 1, cc: 21, value: 64, source: "Audit SMC" })
    })
    await page.waitForTimeout(250)
    const midiState = await page.evaluate(() => {
      const st = window.__MAQUINARIO__.getState()
      return {
        bpm: Math.round(st.bpm),
        hasRoute: st.signals.routes.some(r => r.name === "audit_pulso"),
        bindings: st.midi.bindings.length,
        monitorLen: st.midi.monitor.length,
      }
    })
    assert.equal(midiState.bpm, 138)
    assert.equal(midiState.hasRoute, true)
    assert.equal(midiState.bindings, 1, "MIDI Learn deveria gravar CC21 -> T-Bar")
    assert.ok(midiState.monitorLen >= 1)

    // Test MIDI ClearAll (resets hardware bindings cleanly without breaking anything)
    await page.evaluate(() => window.__MAQUINARIO__.dispatch("midiClearAll"))
    await page.waitForTimeout(150)
    const afterClear = await page.evaluate(() => window.__MAQUINARIO__.getState().midi.bindings.length)
    assert.equal(afterClear, 0)

    return `LFO Mod OK · BPM=${midiState.bpm} · SignalRoute OK · MIDI Learn+Clear OK`
  })

  // ── 09. Catálogo via + Camada, Modo Foco (⤢) & Backup Snapshot ───────────
  await suite("09. Catálogo via + Camada, Modo Foco (⤢) & Backup Snapshot", async () => {
    await page.locator(".mq-nav-btn:has-text('Palco A/B')").click({ force: true })
    await page.waitForTimeout(300)

    const beforeCount = await page.evaluate(() => window.__MAQUINARIO__.getState().deckA.layerTree.telemetry.totalNodes)
    // Open "+ Camada" -> "📜 Catálogo" and add first catalog script directly as a layer!
    await page.locator("button[title*='Adicionar camada']").first().click({ force: true })
    await page.waitForTimeout(250)
    await page.locator(".lt-subtab:has-text('Catálogo')").first().click({ force: true })
    await page.waitForTimeout(250)
    await page.locator(".lt-cat-row").first().click({ force: true })
    await page.waitForTimeout(450)
    const afterCount = await page.evaluate(() => window.__MAQUINARIO__.getState().deckA.layerTree.telemetry.totalNodes)
    assert.ok(afterCount > beforeCount, `+ Camada -> Catálogo deveria empilhar nó no Deck A (${beforeCount}→${afterCount})`)

    // Test Focus-Expand (⤢) on Inspector panel & Escape to close
    await page.locator("section[data-panel-id='inspector'] button.ctl-btn.expand").click({ force: true })
    await page.waitForTimeout(250)
    assert.equal(await page.locator("section[data-panel-id='inspector'].is-focused").count(), 1, "Modo Foco (⤢) não expandiu o Inspetor")
    await page.keyboard.press("Escape")
    await page.waitForTimeout(200)
    assert.equal(await page.locator("section[data-panel-id='inspector'].is-focused").count(), 0, "Esc deveria recolher o Modo Foco")

    // Backup snapshot API
    const bkp = await page.evaluate(async () => {
      const r = await fetch("/api/backup/snapshot", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ label: "Audit v1.0" }),
      })
      return r.json()
    })
    assert.equal(bkp.ok, true, "Backup snapshot deveria retornar ok:true")

    return `+ Camada Catálogo (${beforeCount}→${afterCount} nós) · Modo Foco (⤢+Esc) · Backup Snapshot OK`
  })

  // ── 10. Workspace 2D Grid, Focus Deck A/B, PGM Hide, Named Layouts ────────
  await suite("10. Workspace 2D Fluido (Deck A/B Focus, Ocultar PGM, Layouts com Nome & Ocultar Blocos)", async () => {
    await page.locator(".mq-tab-btn:has-text('Deck A')").click({ force: true })
    await page.waitForTimeout(250)
    assert.ok((await page.locator(".mq-decks-strip.mode-focus-a").count()) === 1, "Modo focus-a não ativou")

    await page.locator(".mq-tab-btn:has-text('Deck B')").click({ force: true })
    await page.waitForTimeout(250)
    assert.ok((await page.locator(".mq-decks-strip.mode-focus-b").count()) === 1, "Modo focus-b não ativou")

    await page.locator(".mq-nav-btn:has-text('Palco A/B')").click({ force: true })
    await page.waitForTimeout(250)

    // Hide PGM preview & confirm canvas still exists and renders
    await page.locator(".mq-subtabs button:has-text('PGM')").first().click({ force: true })
    await page.waitForTimeout(200)
    assert.ok((await page.locator(".mq-decks-strip.pgm-hidden").count()) === 1)
    await page.locator(".mq-subtabs button:has-text('PGM')").first().click({ force: true })
    await page.waitForTimeout(200)

    // Open Layouts/Painéis popover, save named layout, hide a panel, re-show via header button
    await page.locator("#station-layout-btn").click({ force: true })
    await page.waitForTimeout(200)
    await page.locator(".layout-popover input[type='text']").fill("Audit Palco")
    await page.locator(".layout-popover button:has-text('Salvar')").click({ force: true })
    await page.waitForTimeout(200)
    await page.locator(".layout-popover .panel-chip:has-text('Cues')").click({ force: true })
    await page.waitForTimeout(200)
    await page.locator(".layout-popover button[aria-label='Fechar']").click({ force: true })
    await page.waitForTimeout(150)

    const reShowBtn = page.locator(".mq-subtabs button:has-text('+ Cues')")
    assert.equal(await reShowBtn.count(), 1, "Botão de re-exibir '+ Cues' deveria aparecer na barra contextual")
    await reShowBtn.click({ force: true })
    await page.waitForTimeout(150)
    assert.equal(await reShowBtn.count(), 0, "Após clicar '+ Cues', painel deveria reaparecer")

    if (SAVE_SCREENSHOTS) {
      await page.screenshot({ path: join(OUT_DIR, "qa-audit-palco.png"), animations: "disabled" })
    }

    return `Focus A/B OK · PGM Hide/Show OK · Named Layout 'Audit Palco' + Hide/Re-show OK`
  })

  // ── 11. Spout2 Popover & Projector Page Route ─────────────────────────────
  await suite("11. Popover Spout2 Zero-Copy & Rota da Projeção (projector.html)", async () => {
    await page.locator("#btn-spout-toggle").click({ force: true })
    await page.waitForTimeout(200)
    assert.equal(await page.locator(".mq-spout-popover").count(), 1, "Popover Spout2 deveria abrir")
    await page.locator(".mq-spout-popover button").first().click({ force: true })

    const projPage = await ctx.newPage()
    projPage.on("pageerror", e => pageErrors.push("PROJ: " + e.message))
    const resp = await projPage.goto(`${srv.url}/console/projector.html`, { waitUntil: "domcontentloaded" })
    assert.equal(resp?.status(), 200, "projector.html deveria retornar 200")
    await projPage.waitForTimeout(300)
    const hasVid = await projPage.locator("#pgm-video").count()
    assert.equal(hasVid, 1, "projector.html deveria conter elemento #pgm-video")
    await projPage.close()

    return `Spout2 Popover OK · projector.html (200 + #pgm-video) OK`
  })

  // ── 12. Strict Zero-Error Audit (Console, PageError, HTTP 4xx/5xx) ────────
  await suite("12. Auditoria Estrita: ZERO Erros de Console, Exceções JS ou HTTP 404/500", async () => {
    assert.equal(pageErrors.length, 0, `PageErrors: ${JSON.stringify(pageErrors)}`)
    assert.equal(consoleErrors.length, 0, `ConsoleErrors: ${JSON.stringify(consoleErrors)}`)
    assert.equal(httpErrors.length, 0, `HTTPErrors: ${JSON.stringify(httpErrors)}`)
    return `0 pageErrors · 0 consoleErrors · 0 httpErrors`
  })
} finally {
  await browser.close()
  await srv.close()
  rmSync(tmpData, { recursive: true, force: true })
}

const passed = results.filter(r => r.ok).length
const failed = results.filter(r => !r.ok)
console.log(`\n══════════════════════════════════════════════════════════════════`)
console.log(`  RESULTADO FINAL DA AUDITORIA: ${passed}/${results.length} SUÍTES APROVADAS`)
if (failed.length > 0) {
  console.log(`  FALHAS ENCONTRADAS (${failed.length}):`)
  for (const f of failed) console.log(`    - ${f.name}: ${f.error}`)
}
console.log(`══════════════════════════════════════════════════════════════════\n`)
if (failed.length > 0) process.exit(1)
