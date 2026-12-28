// ═══════════════════════════════════════════════════════════════════════════
// tests/e2e-layers-stress.mjs
//
// Batalhão de Testes E2E + Pixel GPU (Chromium WebGL2) sobre a Árvore de
// Camadas, Grupos, Duplicação, Reordenação, Ocultação (zero ghost layers!),
// Solo, Enquadramento (Fit) e Cor/Grading 100% GPU por Camada!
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

const tmpData = mkdtempSync(join(tmpdir(), "maquinario-e2e-layers-"))
const srv = await startMaquinarioServer({ port: 0, dataDir: tmpData })
const browser = await chromium.launch({
  executablePath: "/root/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome",
  headless: true,
  args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist", "--no-sandbox"],
})

// Generate a colorful solid-quadrants SVG data URI so image layer tests are 100% deterministic & offline
const COLOR_IMG_SVG =
  "data:image/svg+xml;base64," +
  Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256">` +
    `<rect x="0" y="0" width="256" height="256" fill="#2070d8"/>` +
    `<circle cx="128" cy="128" r="88" fill="#e89a3c"/>` +
    `<rect x="84" y="84" width="88" height="88" fill="#d94444"/>` +
    `</svg>`
  ).toString("base64")

try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  const pageErrors = []
  const consoleErrors = []
  page.on("pageerror", e => pageErrors.push(e.message))
  page.on("console", m => {
    if (m.type() === "error") consoleErrors.push(m.text())
  })

  console.log(`[e2e-layers] Abrindo ${srv.url}/console/?show=curadoria-hydra …`)
  await page.goto(`${srv.url}/console/?show=curadoria-hydra`, { waitUntil: "domcontentloaded", timeout: 25000 })
  await page.waitForFunction(() => Boolean(window.__MAQUINARIO__), { timeout: 15000 })
  await page.waitForTimeout(2400)

  // Helper injected into page to compute mean RGB and channel stats of Deck A / B / Final
  async function readDeckStats(which = "A") {
    return page.evaluate(w => {
      const mq = window.__MAQUINARIO__
      const buf = w === "FINAL" ? mq.stage.readFinalPixels(32, 18) : mq.stage.readDeckPixels(w, 32, 18)
      let r = 0, g = 0, b = 0, n = buf.length / 4
      for (let i = 0; i < buf.length; i += 4) {
        r += buf[i]; g += buf[i + 1]; b += buf[i + 2]
      }
      return {
        r: r / n,
        g: g / n,
        b: b / n,
        luma: (r * 0.299 + g * 0.587 + b * 0.114) / n,
        mean: (r + g + b) / (n * 3),
      }
    }, which)
  }

  async function waitFrames(ms = 420) {
    const minFrames = ms >= 1000 ? 6 : 3
    await page.evaluate(n => new Promise(res => {
      let c = 0
      function tick() {
        if (++c >= n) res()
        else requestAnimationFrame(tick)
      }
      requestAnimationFrame(tick)
    }), minFrames)
    await page.waitForTimeout(Math.min(300, Math.round(ms * 0.3)))
  }

  // ── TEST 1: Ocultar TODAS as camadas -> ZERO ghost layer (preto absoluto!) ──
  const baseStats = await readDeckStats("A")
  console.log("  [1] Base Deck A:", baseStats)
  assert.ok(baseStats.mean > 15, `Cena base deveria ter visual ativo (obteve mean=${baseStats.mean.toFixed(1)})`)

  await page.evaluate(() => {
    const mq = window.__MAQUINARIO__
    const tree = mq.getState().deckA.layerTree.tree
    for (const n of tree) mq.dispatch("ltUpdateNode", { scope: "scene", id: n.id, patch: { visible: false } })
  })
  await waitFrames()
  const hiddenAll = await readDeckStats("A")
  console.log("  [1] Todas ocultas -> Deck A:", hiddenAll)
  assert.ok(hiddenAll.mean < 0.5, `GHOST LAYER DETECTADO! Ocultar tudo deveria dar preto 0 (obteve ${hiddenAll.mean.toFixed(2)})`)

  // Re-exibir -> visual volta!
  await page.evaluate(() => {
    const mq = window.__MAQUINARIO__
    const tree = mq.getState().deckA.layerTree.tree
    for (const n of tree) mq.dispatch("ltUpdateNode", { scope: "scene", id: n.id, patch: { visible: true } })
  })
  await waitFrames()
  const restored = await readDeckStats("A")
  assert.ok(restored.mean > 15, `Re-exibir camada deveria restaurar visual (obteve ${restored.mean.toFixed(1)})`)
  console.log("  ✓ Teste 1 PASS: Ocultar/re-exibir sem ghost layer!")

  // ── TEST 2: Remover TODAS as camadas -> preto absoluto (nunca ressuscita motor legado!) ──
  await page.evaluate(() => {
    const mq = window.__MAQUINARIO__
    mq.dispatch("ltClearTree", { scope: "scene" })
  })
  await waitFrames()
  const emptied = await readDeckStats("A")
  console.log("  [2] Árvore limpa (0 camadas) -> Deck A:", emptied)
  assert.ok(emptied.mean < 0.5, `GHOST LEGADO DETECTADO! Árvore vazia deveria ser preta 0 (obteve ${emptied.mean.toFixed(2)})`)
  console.log("  ✓ Teste 2 PASS: Árvore vazia não ressuscita motor legado!")

  // ── TEST 3: Tortura de Duplicar + Mover + Agrupar + Ocultar 1-a-1 ──
  const tortureReport = await page.evaluate(imgSrc => {
    const mq = window.__MAQUINARIO__
    // Adicionar 3 camadas distintas: Imagem colorida + Texto + Hydra
    mq.dispatch("ltAddNode", { scope: "scene", node: { kind: "image", name: "Card Azul", src: imgSrc, fit: "cover", opacity: 1 } })
    mq.dispatch("ltAddNode", { scope: "scene", node: { kind: "text", name: "Titulo 1", text: "MAQUINARIO", textSize: 1.5, textColor: "white" } })
    mq.dispatch("ltAddNode", { scope: "scene", node: { kind: "hydra", name: "Hydra Extra", blendMode: "screen", source: { code: "solid(0.1, 0.85, 0.3, 1).out()" } } })

    // Duplicar várias vezes (incluindo duplicar a própria duplicata!)
    for (let i = 0; i < 4; i++) {
      const tr = mq.getState().deckA.layerTree.tree
      const target = tr[i % tr.length]
      mq.dispatch("ltDuplicateNode", { scope: "scene", id: target.id })
    }

    // Agrupar 2 nós e duplicar o GRUPO inteiro (com filhos!)
    let tr = mq.getState().deckA.layerTree.tree
    mq.dispatch("ltWrapGroup", { scope: "scene", nodeIds: [tr[0].id, tr[1].id], name: "Grupo Teste" })
    tr = mq.getState().deckA.layerTree.tree
    const grp = tr.find(n => n.kind === "group")
    mq.dispatch("ltDuplicateNode", { scope: "scene", id: grp.id })

    // Embaralhar ordens com moveRelative (before/after/inside) e delta (+1/-1)
    tr = mq.getState().deckA.layerTree.tree
    const rootIds = tr.map(n => n.id)
    mq.dispatch("ltMoveNode", { scope: "scene", id: rootIds[0], anchorId: rootIds[rootIds.length - 1], position: "before" })
    mq.dispatch("ltMoveNode", { scope: "scene", id: rootIds[rootIds.length - 1], anchorId: rootIds[0], position: "after" })
    mq.dispatch("ltMoveNode", { scope: "scene", id: rootIds[1], delta: 1 })
    mq.dispatch("ltMoveNode", { scope: "scene", id: rootIds[1], delta: -1 })

    // Coletar TODOS os IDs recursivamente e verificar 100% unicidade
    const finalTree = mq.getState().deckA.layerTree.tree
    const allIds = []
    function walk(list) {
      for (const n of list || []) {
        allIds.push(n.id)
        if (n.kind === "group") walk(n.children)
      }
    }
    walk(finalTree)
    return {
      totalNodes: allIds.length,
      uniqueIds: new Set(allIds).size,
      rootCount: finalTree.length,
    }
  }, COLOR_IMG_SVG)
  console.log("  [3] Pós-tortura duplicação/movimentação:", tortureReport)
  assert.equal(tortureReport.totalNodes, tortureReport.uniqueIds, "Colisão de ID após duplicar/mover grupos!")
  assert.ok(tortureReport.totalNodes >= 10, `Esperado >= 10 nós após duplicações, obteve ${tortureReport.totalNodes}`)
  await waitFrames(1500)

  const busyStats = await readDeckStats("A")
  assert.ok(busyStats.mean > 15, `Cena carregada de camadas deveria renderizar (obteve ${busyStats.mean.toFixed(1)})`)

  // Agora ocultar CADA camada raiz uma a uma -> ao ocultar todas, TEM QUE ZERAR 100% (nenhuma travada!)
  await page.evaluate(() => {
    const mq = window.__MAQUINARIO__
    const tr = mq.getState().deckA.layerTree.tree
    for (const n of tr) {
      mq.dispatch("ltUpdateNode", { scope: "scene", id: n.id, patch: { visible: false } })
    }
  })
  await waitFrames(450)
  const afterTortureHide = await readDeckStats("A")
  console.log("  [3] Pós-ocultar tudo após tortura -> Deck A:", afterTortureHide)
  assert.ok(afterTortureHide.mean < 0.5, `CAMADA PRESA/INOCULTÁVEL DETECTADA! Esperado 0, obteve ${afterTortureHide.mean.toFixed(2)}`)
  console.log("  ✓ Teste 3 PASS: Duplicar + Mover + Grupos + Ocultar 1-a-1 -> ZERO camada presa!")

  // ── TEST 4: Solo dentro de Grupo Oculto + Grupo Vazio com Post-FX ──
  await page.evaluate(imgSrc => {
    const mq = window.__MAQUINARIO__
    mq.dispatch("ltClearTree", { scope: "scene" })
    // Fundo claro (imagem colorida)
    mq.dispatch("ltAddNode", { scope: "scene", node: { kind: "image", name: "Fundo", src: imgSrc, fit: "cover", opacity: 1 } })
    // Grupo com filho em SOLO
    mq.dispatch("ltAddNode", { scope: "scene", node: { kind: "text", name: "Texto Solo", text: "X", textSize: 0.6 } })
    const tr1 = mq.getState().deckA.layerTree.tree
    const txtId = tr1[1].id
    mq.dispatch("ltWrapGroup", { scope: "scene", nodeIds: [txtId], name: "Grp Solo" })
    const grpId = mq.getState().deckA.layerTree.tree.find(n => n.kind === "group").id
    mq.dispatch("ltUpdateNode", { scope: "scene", id: txtId, patch: { solo: true } })
    // Agora ocultar o grupo que contém o filho solo!
    mq.dispatch("ltUpdateNode", { scope: "scene", id: grpId, patch: { visible: false } })
    // E adicionar um grupo VAZIO com Post-FX pesado por cima — NÃO deve pintar fundo fantasma!
    mq.dispatch("ltAddNode", { scope: "scene", node: { kind: "group", name: "Grupo Vazio FX", children: [] } })
    const emptyGrpId = mq.getState().deckA.layerTree.tree.find(n => n.name === "Grupo Vazio FX").id
    mq.dispatch("ltSetNodeFx", { scope: "scene", id: emptyGrpId, effect: "axonometric-terraces" })
  }, COLOR_IMG_SVG)
  await waitFrames(600)
  const soloHiddenStats = await readDeckStats("A")
  console.log("  [4] Solo em grupo oculto + Grupo vazio FX -> Deck A:", soloHiddenStats)
  assert.ok(soloHiddenStats.mean > 40, `Fundo deveria aparecer normalmente quando grupo do solo está oculto (obteve ${soloHiddenStats.mean.toFixed(1)})`)
  console.log("  ✓ Teste 4 PASS: Solo em grupo oculto não trava a cena e grupo vazio com FX não vaza!")

  // ── TEST 5: Cor & Imagem 100% GPU por Camada (Brilho, P&B, Invert, Tint, Hue, Blur, Fit + Grupo!) ──
  const imgId = await page.evaluate(imgSrc => {
    const mq = window.__MAQUINARIO__
    mq.dispatch("ltClearTree", { scope: "scene" })
    mq.dispatch("ltAddNode", {
      scope: "scene",
      node: { kind: "image", name: "Teste Cor GPU", src: imgSrc, fit: "cover", opacity: 1 },
    })
    return mq.getState().deckA.layerTree.tree[0].id
  }, COLOR_IMG_SVG)
  await waitFrames(500)

  const cOrig = await readDeckStats("A")
  console.log("  [5] Cor Original:", cOrig)
  assert.ok(cOrig.mean > 60 && Math.abs(cOrig.b - cOrig.r) > 5, "Imagem base colorida deve ter cor viva")

  // 5a. Brightness = 0 -> preto
  await page.evaluate(id => window.__MAQUINARIO__.dispatch("ltUpdateNode", { scope: "scene", id, patch: { brightness: 0 } }), imgId)
  await waitFrames(250)
  const cDark = await readDeckStats("A")
  assert.ok(cDark.mean < 1.5, `Brightness 0 deveria escurecer totalmente (obteve ${cDark.mean.toFixed(1)})`)

  // 5b. P&B (saturation = 0) -> R == G == B
  await page.evaluate(id => window.__MAQUINARIO__.dispatch("ltUpdateNode", { scope: "scene", id, patch: { brightness: 1, saturation: 0 } }), imgId)
  await waitFrames(250)
  const cBw = await readDeckStats("A")
  console.log("  [5] P&B (Sat=0):", cBw)
  assert.ok(Math.abs(cBw.r - cBw.g) < 3.5 && Math.abs(cBw.g - cBw.b) < 3.5, `P&B deveria ter R≈G≈B (obteve ${cBw.r.toFixed(1)}/${cBw.g.toFixed(1)}/${cBw.b.toFixed(1)})`)

  // 5c. Negativo (invert = 1) -> inverte RGB
  await page.evaluate(id => window.__MAQUINARIO__.dispatch("ltUpdateNode", { scope: "scene", id, patch: { saturation: 1, invert: 1 } }), imgId)
  await waitFrames(250)
  const cInv = await readDeckStats("A")
  console.log("  [5] Negativo (Invert=1):", cInv)
  assert.ok(Math.abs(cInv.r - (255 - cOrig.r)) < 18, `Invert deveria inverter canal R (${cOrig.r.toFixed(0)} -> ${cInv.r.toFixed(0)})`)

  // 5d. Tint Vermelho Puro (#ff0000, tintAmt = 1) -> R domina fortemente B
  await page.evaluate(id => window.__MAQUINARIO__.dispatch("ltUpdateNode", { scope: "scene", id, patch: { invert: 0, tintColor: "#ff0000", tintAmt: 1.0 } }), imgId)
  await waitFrames(250)
  const cTint = await readDeckStats("A")
  console.log("  [5] Tint Carmim (#ff0000):", cTint)
  assert.ok(cTint.r > cTint.b + 55, `Tint vermelho deveria fazer R >> B (R=${cTint.r.toFixed(1)}, B=${cTint.b.toFixed(1)})`)

  // 5e. Hue +120° + Blur 8px -> muda cor e não dá erro WebGL
  await page.evaluate(id => window.__MAQUINARIO__.dispatch("ltUpdateNode", { scope: "scene", id, patch: { tintAmt: 0, hue: 120, blur: 8 } }), imgId)
  await waitFrames(250)
  const cHue = await readDeckStats("A")
  console.log("  [5] Hue 120° + Blur 8px:", cHue)
  const hueDiff = Math.abs(cHue.r - cOrig.r) + Math.abs(cHue.g - cOrig.g) + Math.abs(cHue.b - cOrig.b)
  assert.ok(hueDiff > 25, `Hue 120° deveria rotacionar as cores (diff=${hueDiff.toFixed(1)})`)

  // 5f. Reset para neutro + testar Tint aplicado no GRUPO inteiro!
  await page.evaluate(id => {
    const mq = window.__MAQUINARIO__
    mq.dispatch("ltUpdateNode", { scope: "scene", id, patch: { brightness: 1, contrast: 1, saturation: 1, hue: 0, blur: 0, sepia: 0, invert: 0, tintAmt: 0 } })
    mq.dispatch("ltWrapGroup", { scope: "scene", nodeIds: [id], name: "Grupo Tint" })
    const g = mq.getState().deckA.layerTree.tree.find(n => n.kind === "group")
    mq.dispatch("ltUpdateNode", { scope: "scene", id: g.id, patch: { tintColor: "#00ff44", tintAmt: 1.0 } })
  }, imgId)
  await waitFrames(300)
  const cGrpTint = await readDeckStats("A")
  console.log("  [5] Tint no GRUPO (#00ff44):", cGrpTint)
  assert.ok(cGrpTint.g > cGrpTint.r + 40 && cGrpTint.g > cGrpTint.b + 30, `Tint no Grupo deveria dominar G (R=${cGrpTint.r.toFixed(1)} G=${cGrpTint.g.toFixed(1)} B=${cGrpTint.b.toFixed(1)})`)

  // ── TEST 6: Promover camada aninhada para ★ Master & testar UI aba ◐ Cor ──
  await page.evaluate(id => {
    const mq = window.__MAQUINARIO__
    mq.dispatch("ltPromoteToMaster", { id })
    mq.dispatch("ltSelectNode", { scope: "scene", id })
  }, imgId)
  await waitFrames(350)
  const masterCheck = await page.evaluate(() => {
    const st = window.__MAQUINARIO__.getState()
    return {
      masterCount: st.master.layerTree.tree.length,
      masterFirstId: st.master.layerTree.tree[0]?.id || "",
      deckFirstId: st.deckA.layerTree.tree[0]?.children?.[0]?.id || "",
    }
  })
  assert.equal(masterCheck.masterCount, 1, "Promover camada aninhada dentro de grupo para ★ Master deve funcionar!")
  assert.notEqual(masterCheck.masterFirstId, masterCheck.deckFirstId, "Camada promovida ao Master deve receber ID novo!")

  // Limpar Master e clicar na aba "◐ Cor" da UI real para capturar screenshot de QA!
  await page.evaluate(id => {
    const mq = window.__MAQUINARIO__
    mq.dispatch("ltClearTree", { scope: "master" })
    const grp = mq.getState().deckA.layerTree.tree.find(n => n.kind === "group")
    if (grp) mq.dispatch("ltUngroup", { scope: "scene", id: grp.id })
    mq.dispatch("ltSelectNode", { scope: "scene", id })
    mq.dispatch("ltUpdateNode", { scope: "scene", id, patch: { tintColor: "#dfb06a", tintAmt: 0.65, contrast: 1.25 } })
  }, imgId)
  await waitFrames(350)

  const corTabBtn = page.locator("button.insp-tab", { hasText: "Cor" }).first()
  await corTabBtn.click({ noWaitAfter: true })
  await waitFrames(350)

  // Verify preset button click inside Cor works via UI
  const pbBtn = page.locator("button", { hasText: /^P&B$/ }).first()
  assert.ok(await pbBtn.isVisible(), "Botão de preset P&B deveria estar visível na aba Cor")
  const amberBtn = page.locator("button", { hasText: /Âmbar Tint/ }).first()
  await amberBtn.click({ noWaitAfter: true })
  await waitFrames(250)

  await page.screenshot({ path: `${ART}/qa-v111-layer-color.png` })

  // ── TEST 7: Motor DERIVA GPU Ping-Pong (Máscara CHAOS + Camadas Abaixo + Presets + Modo Criação) ──
  const derivaId = await page.evaluate(() => {
    const mq = window.__MAQUINARIO__
    mq.dispatch("ltClearTree", { scope: "scene" })
    mq.dispatch("ltAddNode", {
      scope: "scene",
      node: {
        kind: "deriva",
        name: "DERIVA · Portal CHAOS",
        source: {
          derivaConfig: { preset: "chaos-portal", seed: "chaos", maskType: 1, mode: 0, wrapMode: 0, showMask: true, frozen: false },
        },
      },
    })
    return mq.getState().deckA.layerTree.tree[0].id
  })
  await waitFrames(1600)
  const derivaPortalStats = await readDeckStats("A")
  console.log("  [7] DERIVA Portal CHAOS populado:", derivaPortalStats)
  assert.ok(derivaPortalStats.mean > 8, `DERIVA Portal CHAOS deveria popular o canvas (obteve mean=${derivaPortalStats.mean.toFixed(1)})`)

  // Testar seed "below" (Camadas Abaixo) empilhado sobre imagem colorida + Modo Criação visual QA
  await page.evaluate(({ dId, imgSrc }) => {
    const mq = window.__MAQUINARIO__
    mq.dispatch("ltClearTree", { scope: "scene" })
    mq.dispatch("ltAddNode", { scope: "scene", node: { kind: "image", name: "Fundo Fonte", src: imgSrc, fit: "cover", opacity: 1 } })
    mq.dispatch("ltAddNode", {
      scope: "scene",
      node: {
        kind: "deriva",
        name: "DERIVA (Camadas Abaixo)",
        source: {
          derivaConfig: { preset: "below-portal", seed: "below", maskType: 2, mode: 0, wrapMode: 0, showMask: false, frozen: false },
        },
      },
    })
    const tr = mq.getState().deckA.layerTree.tree
    const topId = tr[tr.length - 1].id
    mq.dispatch("ltSelectNode", { scope: "scene", id: topId })
  }, { dId: derivaId, imgSrc: COLOR_IMG_SVG })
  await waitFrames(1200)
  const derivaBelowStats = await readDeckStats("A")
  console.log("  [7] DERIVA seed='below' (Camadas Abaixo):", derivaBelowStats)
  assert.ok(derivaBelowStats.mean > 20, `DERIVA sobre Camadas Abaixo deveria renderizar vivo (obteve ${derivaBelowStats.mean.toFixed(1)})`)

  // Mudar para Modo Criação, testar Cor RGB da Derivação + Pincel Mouse + Views Blocos/Knobs!
  const derivaTintId = await page.evaluate(() => {
    const mq = window.__MAQUINARIO__
    mq.dispatch("ltClearTree", { scope: "scene" })
    mq.dispatch("ltAddNode", {
      scope: "scene",
      node: {
        kind: "deriva",
        name: "DERIVA · 5 Portais",
        source: {
          derivaConfig: {
            preset: "chaos-5layers",
            seed: "chaos",
            maskType: 2,
            mode: 3,
            wrapMode: 0,
            showMask: false,
            frozen: false,
            mouseMode: 1,
            tintMode: 1,
            tintColor: "#ff2030",
          },
        },
      },
    })
    const id = mq.getState().deckA.layerTree.tree[0].id
    mq.dispatch("ltSetNodeSourceParam", { scope: "scene", id, key: "scene:tintAmt", value: 1.0 })
    mq.dispatch("ltSetNodeSourceParam", { scope: "scene", id, key: "scene:speed", value: 2.2 })
    // Simular pincelada de mouse no centro do canvas
    mq.dispatch("ltDerivaAction", { scope: "scene", id, action: "pointer", data: { x: 0.5, y: 0.5, vx: 0.04, vy: -0.02, down: true, active: true } })
    const btn = Array.from(document.querySelectorAll("button.mq-tab-btn")).find(b => b.textContent?.includes("Criação"))
    if (btn) btn.click()
    return id
  })
  await waitFrames(1800)
  const derivaTintStats = await readDeckStats("A")
  console.log("  [7] DERIVA Cor RGB (#ff2030) + Mouse:", derivaTintStats)
  assert.ok(derivaTintStats.r > derivaTintStats.g * 1.4 && derivaTintStats.r > derivaTintStats.b * 1.3, `Cor RGB #ff2030 deveria dominar R (R=${derivaTintStats.r.toFixed(1)} G=${derivaTintStats.g.toFixed(1)} B=${derivaTintStats.b.toFixed(1)})`)

  // Voltar p/ Cubo 3D + Contorno + 3 Eixos + testar Live Mask Preview + Fontes Multi-Slot!
  await page.evaluate(id => {
    const mq = window.__MAQUINARIO__
    mq.dispatch("ltDerivaAction", { scope: "scene", id, action: "applyPreset", data: "cube-3axis" })
    mq.dispatch("ltDerivaAction", { scope: "scene", id, action: "addSlot", data: { slot: { kind: "text", name: "Texto · WIW", text: "WIW | DERIVA", textColor: "#dfb06a", bgColor: "#100f0e" }, selectNow: false } })
    mq.dispatch("ltDerivaAction", { scope: "scene", id, action: "addSlot", data: { slot: { kind: "editorial", name: "Editorial" }, selectNow: false } })
    mq.dispatch("ltDerivaAction", { scope: "scene", id, action: "pointer", data: { x: 0.5, y: 0.5, vx: 0, vy: 0, down: false, active: false } })
  }, derivaTintId)
  await waitFrames(1400)

  const cubeStats = await readDeckStats("A")
  console.log("  [7] DERIVA Cubo 3D + Contorno + 3 Eixos:", cubeStats)
  assert.ok(cubeStats.mean > 5, `DERIVA Cubo 3D + 3 Eixos deveria popular o canvas (obteve ${cubeStats.mean.toFixed(1)})`)

  // Congelar p/ screenshots limpos de QA: 1) Aba Máscara & Bordas com Preview Expandido!
  await page.evaluate(id => {
    window.__MAQUINARIO__.dispatch("ltDerivaAction", { scope: "scene", id, action: "setConfig", data: { frozen: true } })
    const expBtn = Array.from(document.querySelectorAll(".dmp-wrap button")).find(b => b.textContent?.includes("Expandir"))
    if (expBtn) expBtn.click()
  }, derivaTintId)
  await waitFrames(300)
  await page.screenshot({ path: `${ART}/qa-v160-deriva-mask-preview.png`, animations: "disabled" })

  // 2) Trocar p/ aba Fontes (Slots), clicar num slot e capturar QA screenshot!
  await page.evaluate(() => {
    const tabBtn = Array.from(document.querySelectorAll("button.dp-tab")).find(b => b.textContent?.includes("Fontes"))
    if (tabBtn) tabBtn.click()
  })
  await waitFrames(250)
  await page.evaluate(() => {
    const slotBtns = Array.from(document.querySelectorAll("button.dp-slot-btn"))
    const txtSlot = slotBtns.find(b => b.textContent?.includes("WIW"))
    if (txtSlot) txtSlot.click()
  })
  await waitFrames(250)
  await page.screenshot({ path: `${ART}/qa-v160-deriva-slots.png`, animations: "disabled" })

  // 3) Trocar p/ aba Motor & Vel. + visualização Knobs e validar ParamControlDeck!
  await page.evaluate(() => {
    const motorTab = Array.from(document.querySelectorAll("button.dp-tab")).find(b => b.textContent?.includes("Motor"))
    if (motorTab) motorTab.click()
  })
  await waitFrames(200)
  await page.evaluate(() => {
    const kBtn = Array.from(document.querySelectorAll("button.pcd-mode-btn")).find(b => b.textContent?.includes("Knobs"))
    if (kBtn) kBtn.click()
    const inspBody = document.querySelector(".insp-body")
    if (inspBody) inspBody.scrollTop = 480
  })
  await waitFrames(250)
  await page.screenshot({ path: `${ART}/qa-v160-deriva-motor-knobs.png`, animations: "disabled" })

  assert.equal(pageErrors.length, 0, `Page errors encontrados: ${pageErrors.join(" | ")}`)
  assert.equal(consoleErrors.length, 0, `Console errors encontrados: ${consoleErrors.join(" | ")}`)

  console.log("[e2e-layers] TODOS OS 7 BLOCOS DE STRESS + PIXEL GPU + DERIVA PASSARAM COM 0 ERROS!")
} finally {
  await browser.close()
  await srv.close()
  rmSync(tmpData, { recursive: true, force: true })
}
