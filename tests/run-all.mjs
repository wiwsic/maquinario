// ═══════════════════════════════════════════════════════════════════════════
// tests/run-all.mjs — Suíte de Testes Unitários & Integração do Maquinário
// ═══════════════════════════════════════════════════════════════════════════
import assert from "node:assert/strict"
import { mkdtempSync, rmSync, existsSync, readFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"
import { fileURLToPath } from "node:url"

import { createPipelineRenderTarget, estimateRenderTargetsVramMb } from "../packages/engine/src/decks/hdr-targets.js"
import { createDeckMixer, MIXER_TRANSITIONS, normalizeTransitionId } from "../packages/engine/src/decks/deck-mixer.js"
import { CURATED_POSTFX_SPECS } from "../packages/engine/src/shaders/curated-postfx.js"
import { createPostFxStack } from "../packages/engine/src/core/postfx-stack.js"
import { LAYER_TEXT_FONTS, normalizeUnifiedLayer } from "../packages/engine/src/core/layer-compositor.js"
import { PHYSARUM_V2_LIST, createPhysarumAutoAgents } from "../packages/engine/src/core/physarum-auto-agents.js"
import { CURATED_SHOW_COLLECTIONS } from "../packages/engine/src/core/scene-store.js"
import { VISION_ML_EFFECTS, ML_SIGNAL_MODEL_MAP, getModelsForMlSignals, createVisionML, normalizeVisionMlEffect } from "../packages/engine/src/core/vision-ml.js"
import { SIGNAL_SOURCES, createSignalBus } from "../packages/engine/src/signal-bus.js"
import { startMaquinarioServer } from "../apps/web/server.mjs"

const __dirname = resolve(fileURLToPath(import.meta.url), "..")
const ROOT = resolve(__dirname, "..")

let passed = 0
async function test(name, fn) {
  const t0 = performance.now()
  await fn()
  console.log(`  ✓ ${name} (${(performance.now() - t0).toFixed(1)} ms)`)
  passed++
}

console.log("[maquinario/test] Iniciando suíte de testes…")

await test("16-bit HDR RenderTargets (RGBA16F) + estimativa de VRAM", () => {
  const rt16 = createPipelineRenderTarget(1280, 720, { halfFloat: true, depthBuffer: true })
  const rt8 = createPipelineRenderTarget(1280, 720, { halfFloat: false })
  assert.equal(rt16.userData.precision, "16-bit")
  assert.equal(rt16.userData.bytesPerPixel, 8)
  assert.equal(rt8.userData.precision, "8-bit")
  assert.equal(rt8.userData.bytesPerPixel, 4)
  const mb = estimateRenderTargetsVramMb([rt16, rt8])
  assert.ok(mb > 10 && mb < 25, `VRAM esperada ~14 MB, obteve ${mb} MB`)
})

await test("Mixer GPU A↔B: 8 transições Resolume + Auto-Fade cúbico suave", () => {
  assert.equal(MIXER_TRANSITIONS.length, 8)
  assert.equal(normalizeTransitionId("luma-wipe"), "luma-wipe")
  assert.equal(normalizeTransitionId("invalida"), "crossfade")

  const mixer = createDeckMixer()
  mixer.setTransition("warp")
  assert.equal(mixer.transitionId, "warp")
  assert.equal(mixer.mix, 0)

  let completed = false
  mixer.startAutoFade(1.0, 400, () => { completed = true })
  assert.equal(mixer.fading, true)
  mixer.tick(200)
  assert.ok(mixer.mix > 0.45 && mixer.mix < 0.55, `Meio do fade esperado ~0.5, obteve ${mixer.mix}`)
  assert.equal(completed, false)
  mixer.tick(200)
  assert.equal(mixer.mix, 1.0)
  assert.equal(mixer.fading, false)
  assert.equal(completed, true)
  mixer.dispose()
})

await test("Catálogo Post-FX (41 curados + 6 clássicos + Point Cloud TD = 49 opções), Paletas Universais & Filtro de Cor", async () => {
  assert.equal(CURATED_POSTFX_SPECS.length, 41)
  const { createPostFxRunner, ALL_POSTFX_OPTIONS, COLOR_FILTER_OPTIONS } = await import("../apps/web/public/stage/maquinario-engine.js")
  assert.equal(ALL_POSTFX_OPTIONS.length, 49)
  for (const sid of ["pointcloud-td", "voxel-dda", "brise-soleil", "basalt-hex", "canyon-strata", "lasercut-paper", "caustics-resin"]) {
    assert.ok(ALL_POSTFX_OPTIONS.includes(sid), `Falta Post-FX: ${sid}`)
  }
  assert.equal(COLOR_FILTER_OPTIONS.length, 10)

  const runner = createPostFxRunner({ halfFloat: false, keyPrefix: "fx" })
  // Point Cloud TD exposes 18 parameters (including 3D topoMode & flySpeed) + 3-color palette
  runner.stack.replaceSelected("pointcloud-td")
  const pcParams = runner.getParamsList("pointcloud-td")
  assert.equal(pcParams.length, 18)
  runner.setColor("pointcloud-td", "fg", "#78d5ff")
  runner.setColor("pointcloud-td", "accent", "#ffb347")
  assert.equal(runner.getColors("pointcloud-td").fg, "#78d5ff")
  assert.equal(runner.getColors("pointcloud-td").accent, "#ffb347")

  // Classic shaders (ascii, engrave, halftone, contours, relief, feedback) all support palettes!
  for (const cid of ["engrave", "ascii", "halftone", "contours", "relief", "feedback"]) {
    const c0 = runner.getColors(cid)
    assert.ok(c0 && c0.bg && c0.fg, `Shader clássico ${cid} deveria expor fxColors`)
    assert.equal(runner.setColor(cid, "fg", "#d9624c"), true)
    assert.equal(runner.getColors(cid).fg, "#d9624c")
  }

  // Color filter
  assert.equal(runner.setColorFilter("vermelho"), "vermelho")
  assert.equal(runner.getColorFilter(), "vermelho")
  runner.resetAllParams()
  assert.equal(runner.getColorFilter(), "off")
  runner.dispose()

  const stackA = createPostFxStack({ validOptions: ["none", "ascii", "feedback", "sobel-topo", "pointcloud-td"], maxLayers: 6 })
  const stackB = createPostFxStack({ validOptions: ["none", "ascii", "feedback", "sobel-topo", "pointcloud-td"], maxLayers: 6 })
  stackA.replaceSelected("feedback")
  stackB.replaceSelected("pointcloud-td")
  stackB.add("sobel-topo")
  assert.deepEqual(stackA.getActivePasses(), ["feedback"])
  assert.deepEqual(stackB.getActivePasses(), ["pointcloud-td", "sobel-topo"])
})

await test("23 Fontes Tipográficas + PHYSARIUM-v2 (10 ecossistemas) + Curated Collections", () => {
  assert.equal(LAYER_TEXT_FONTS.length, 23)
  const lyr = normalizeUnifiedLayer({ kind: "text", text: "MAQUINÁRIO", textFont: "unifraktur" })
  assert.equal(lyr.textFont, "unifraktur")
  assert.equal(PHYSARUM_V2_LIST.length, 10)
  assert.equal(CURATED_SHOW_COLLECTIONS["physarium-v2"], "PHYSARIUM-v2")

  const declared = new Map()
  const mockBus = {
    param(k, opts) { declared.set(k, opts.value); return () => declared.get(k) },
  }
  const agents = createPhysarumAutoAgents(mockBus)
  const prof = agents.activate("duelo-carmesim")
  assert.equal(prof.id, "duelo-carmesim")
  assert.equal(declared.size, 8)
})

await test("VisionML Engine (18 efeitos curados + persistência em camadas + 8 sinais ML no SignalBus)", () => {
  // none + 18 approved effects = 19 entries
  assert.equal(VISION_ML_EFFECTS.length, 19)
  assert.equal(normalizeVisionMlEffect("ml-01-body-aura"), "ml-01-body-aura")
  assert.equal(normalizeVisionMlEffect("ml-19-gesture-triggers"), "none")
  assert.equal(normalizeVisionMlEffect("invalid-id"), "none")

  const camLyr = normalizeUnifiedLayer({
    kind: "camera",
    mlEffect: "ml-new-01-topo-ripples",
    mlP1: 6,
    mlBoostLight: true,
  })
  assert.equal(camLyr.mlEffect, "ml-new-01-topo-ripples")
  assert.equal(camLyr.mlP1, 6)
  assert.equal(camLyr.mlBoostLight, true)

  const mlSources = SIGNAL_SOURCES.filter(s => s.id.startsWith("ml_"))
  assert.equal(mlSources.length, 8)

  const vml = createVisionML()
  const tel = vml.getTelemetry()
  assert.equal(tel.active, false)
  assert.equal(tel.models.seg, "idle") // strictly lazy: 0 models loaded until activated!

  const bus = createSignalBus({ getVisionSignal: id => (id === "ml_mouth" ? 0.8 : 0) })
  bus.setParamMod("fx:amount", { source: "ml_mouth", amount: 1.0, smooth: 0, curve: "linear" })
  bus.tick(16.67)
  const mod = bus.getAllParamMods()["fx:amount"]
  assert.ok(mod && mod.norm > 0.7, `Esperava sinal ml_mouth > 0.7, recebeu ${mod?.norm}`)

  // Demand-driven ML signal -> MediaPipe model mapping (simultaneous visual + control ML!)
  assert.equal(ML_SIGNAL_MODEL_MAP.ml_motion, null)
  assert.equal(ML_SIGNAL_MODEL_MAP.ml_body, "seg")
  assert.equal(ML_SIGNAL_MODEL_MAP.ml_spread, "pose")
  assert.equal(ML_SIGNAL_MODEL_MAP.ml_pinch_l, "hand")
  assert.equal(ML_SIGNAL_MODEL_MAP.ml_mouth, "face")
  assert.deepEqual(getModelsForMlSignals(["ml_motion"]).sort(), [])
  assert.deepEqual(getModelsForMlSignals(["ml_pinch_l", "ml_pinch_r", "ml_mouth", "ml_body"]).sort(), ["face", "hand", "seg"])

  vml.setDemandedSignals(["ml_pinch_l", "ml_mouth"])
  const telDemand = vml.getTelemetry()
  assert.deepEqual(telDemand.demandedSignals, ["ml_pinch_l", "ml_mouth"])
  assert.deepEqual(telDemand.demandedModels.sort(), ["face", "hand"])
  assert.equal(typeof vml.extractSignals, "function")
  assert.equal(typeof vml.renderSensorHud, "function")
  assert.equal(typeof vml.retryFailedModels, "function")
  assert.equal(typeof telDemand.offThread, "boolean")
  assert.ok(existsSync(join(ROOT, "apps/web/public/stage/vision-ml-worker.js")), "Worker off-thread vision-ml-worker.js ausente")

  // Every curated ML effect must have non-empty name & 3 named params (prevents empty squares!)
  for (const ef of VISION_ML_EFFECTS.filter(e => e.id !== "none")) {
    assert.ok(ef.name && ef.name.length > 3, `Efeito ML ${ef.id} sem nome`)
    assert.ok(Array.isArray(ef.params) && ef.params.length >= 2, `Efeito ML ${ef.id} sem params`)
  }
  vml.dispose()
})

await test("SignalBus Calibração Fina (LFO SIN/COS/SAW + Fase + S-Curve + Modo Faixa Exata & Bipolar)", () => {
  assert.ok(SIGNAL_SOURCES.some(s => s.id === "lfo_cos"), "Falta fonte lfo_cos")
  assert.ok(SIGNAL_SOURCES.some(s => s.id === "lfo_saw"), "Falta fonte lfo_saw")

  let audioVal = 0.5
  const bus = createSignalBus({
    audioHub: {
      hydraAudio: { fft: [audioVal, audioVal, audioVal, audioVal, audioVal] },
      telemetry: { rms: audioVal, peak: audioVal, beat: 0, left: audioVal, right: audioVal },
    },
  })

  // 1. LFO COS starts at 1.0 (phase 0°) while LFO SIN starts at 0.5 (phase 0°), and phase 180° inverts COS to 0.0
  bus.setParamMod("p:sin", { source: "lfo_sin", lfoHz: 0.01, lfoPhase: 0, smooth: 0, mode: "range", rangeMin: 10, rangeMax: 20 })
  bus.setParamMod("p:cos0", { source: "lfo_cos", lfoHz: 0.01, lfoPhase: 0, smooth: 0, mode: "range", rangeMin: 10, rangeMax: 20 })
  bus.setParamMod("p:cos180", { source: "lfo_cos", lfoHz: 0.01, lfoPhase: 180, smooth: 0, mode: "range", rangeMin: 10, rangeMax: 20 })
  bus.setParamMod("p:saw", { source: "lfo_saw", lfoHz: 1.0, lfoPhase: 90, smooth: 0, curve: "scurve" })
  // 2. Ultra-fine audio gain (0.05) + rawNorm telemetry + bipolar relative mode
  bus.setParamMod("p:fine", { source: "fft0", gain: 0.05, floor: 0.0, smooth: 0, amount: 0.1, bipolar: true, mode: "relative" })

  bus.tick(0.001)
  const mods = bus.getAllParamMods()
  assert.ok(Math.abs(mods["p:sin"].norm - 0.5) < 0.05, `SIN@0° esperado ~0.5, recebeu ${mods["p:sin"].norm}`)
  assert.ok(mods["p:cos0"].norm > 0.95, `COS@0° esperado ~1.0, recebeu ${mods["p:cos0"].norm}`)
  assert.ok(mods["p:cos180"].norm < 0.05, `COS@180° esperado ~0.0, recebeu ${mods["p:cos180"].norm}`)
  assert.ok(mods["p:saw"].norm > 0.1 && mods["p:saw"].norm < 0.3, `SAW@90° s-curve esperado ~0.16, recebeu ${mods["p:saw"].norm}`)

  // Exact range mode: COS@0° (norm ~1.0) maps directly to rangeMax=20; COS@180° maps to rangeMin=10
  const vCos0 = bus.getModulatedValue("p:cos0", 12, 0, 100)
  const vCos180 = bus.getModulatedValue("p:cos180", 12, 0, 100)
  assert.ok(Math.abs(vCos0 - 20) < 0.2, `Modo faixa COS@0° esperado ~20, recebeu ${vCos0}`)
  assert.ok(Math.abs(vCos180 - 10) < 0.2, `Modo faixa COS@180° esperado ~10, recebeu ${vCos180}`)

  // Ultra-fine gain 0.05 on audioVal=0.5 gives small subtle rawNorm (< 0.05) and exposes rawNorm
  assert.ok(mods["p:fine"].rawNorm > 0.005 && mods["p:fine"].rawNorm < 0.05, `rawNorm esperado sutil (0.005..0.05), recebeu ${mods["p:fine"].rawNorm}`)
  assert.equal(mods["p:fine"].gain, 0.05)
  const vFine = bus.getModulatedValue("p:fine", 0.5, 0, 1)
  assert.ok(vFine > 0.4 && vFine < 0.5, `Bipolar com sinal baixo deve puxar suavemente abaixo da base 0.5, recebeu ${vFine}`)
})

await test("Builds de produção existem (engine ESM + console Svelte 5)", () => {
  assert.ok(existsSync(join(ROOT, "apps/web/public/stage/maquinario-engine.js")), "Bundle engine ausente")
  assert.ok(existsSync(join(ROOT, "apps/web/public/console/index.html")), "Bundle console ausente")
})

await test("Servidor Web + Separação UserData (CRUD /api/scenes, /api/sets, /api/layer-presets + /presets)", async () => {
  const tmpData = mkdtempSync(join(tmpdir(), "maquinario-test-"))
  const srv = await startMaquinarioServer({ port: 0, dataDir: tmpData })
  try {
    // 1. UserData endpoint
    const rUd = await fetch(`${srv.url}/api/userdata`)
    assert.equal(rUd.status, 200)
    const jUd = await rUd.json()
    assert.equal(jUd.userData.root, tmpData)

    // 2. Open-source curated presets served read-only
    const rPre = await fetch(`${srv.url}/presets/shows/physarium-v2.json`)
    assert.equal(rPre.status, 200)
    const jPre = await rPre.json()
    assert.equal(jPre.tracks.length, 10)

    // 3. Console HTML served cleanly
    const rCon = await fetch(`${srv.url}/console/`)
    assert.equal(rCon.status, 200)
    const html = await rCon.text()
    assert.ok(html.includes("Maquinário"))

    // 4. CRUD Scene + Layer Preset isolated in UserData (never touching repo!)
    const rPost = await fetch(`${srv.url}/api/layer-presets`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: "lp-teste", name: "Teste", layers: [] }),
    })
    assert.equal(rPost.status, 200)
    const rList = await fetch(`${srv.url}/api/layer-presets`)
    const jList = await rList.json()
    assert.equal(jList.presets.length, 1)
    assert.equal(jList.presets[0].id, "lp-teste")

    const rDel = await fetch(`${srv.url}/api/layer-presets/lp-teste`, { method: "DELETE" })
    assert.equal(rDel.status, 200)

    // 5. Media Upload -> /api/assets -> Backup Snapshot & List (100% inside UserData!)
    const rUp = await fetch(`${srv.url}/api/media/upload`, {
      method: "POST",
      headers: { "Content-Type": "image/svg+xml", "X-File-Name": "logo-teste.svg" },
      body: "<svg xmlns='http://www.w3.org/2000/svg' width='16' height='16'></svg>",
    })
    assert.equal(rUp.status, 200)
    const jUp = await rUp.json()
    assert.equal(jUp.ok, true)
    assert.equal(jUp.src, "/userdata/media/logo-teste.svg")

    const rAssets = await fetch(`${srv.url}/api/assets`)
    const jAssets = await rAssets.json()
    assert.ok(jAssets.images.includes("/userdata/media/logo-teste.svg"))

    const rBkp = await fetch(`${srv.url}/api/backup/snapshot`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ label: "CI Test" }),
    })
    const jBkp = await rBkp.json()
    assert.equal(jBkp.ok, true)
    const rBkpList = await fetch(`${srv.url}/api/backup/list`)
    const jBkpList = await rBkpList.json()
    assert.equal(jBkpList.snapshots.length, 1)
  } finally {
    await srv.close()
    rmSync(tmpData, { recursive: true, force: true })
  }
})

await test("Addon Nativo Rust (napi-rs): Capabilities, MIDI CC, Link BPM/Fase e OSC UDP real", async () => {
  const native = await import("../packages/native/index.mjs")
  const caps = native.getCapabilities()
  assert.equal(caps.osc, true)
  assert.equal(caps.link, true)

  const cc = JSON.parse(native.parseMidiCcJson([0xB0, 74, 127]))
  assert.deepEqual(cc, { channel: 1, cc: 74, value: 127 })

  native.setLinkEnabled(true)
  native.setLinkBpm(136)
  const lState = native.getLinkState()
  assert.equal(lState.enabled, true)
  assert.equal(lState.bpm, 136)

  const port = native.startOscServer(0)
  assert.ok(port > 0, `Porta OSC esperada > 0, obteve ${port}`)
  native.sendOscFloat("127.0.0.1", port, "/maquinario/tbar", 0.42)
  await new Promise(r => setTimeout(r, 80))
  const msgs = native.pollOscMessages()
  native.stopOscServer()
  assert.equal(msgs.length, 1)
  assert.equal(msgs[0].address, "/maquinario/tbar")
  const args = JSON.parse(msgs[0].argsJson)
  assert.ok(Math.abs(args[0] - 0.42) < 1e-3)

  // Spout2 Zero-Copy API contract (real DX11 on Windows, graceful unsupported on Linux/macOS)
  const spInit = native.getSpoutState()
  assert.equal(spInit.senderName, "Maquinario PGM")
  assert.equal(typeof spInit.zeroCopy, "boolean")
  assert.equal(typeof native.publishSpoutSharedHandle, "function")
  assert.equal(typeof native.stopSpout, "function")
  const spCfg = native.setSpoutEnabled(true, "Maquinario Live", 1920, 1080)
  assert.equal(spCfg.senderName, "Maquinario Live")
  assert.equal(spCfg.width, 1920)
  assert.equal(spCfg.height, 1080)
  assert.equal(native.stopSpout(), true)
})

await test("Layer-First Engine v2 (Fase 1+2): Árvore, Grupos, 8 Modulates Hydra, FBO Pool Lazy & Migrador v1→v2", async () => {
  const {
    createFboPool,
    createLayerTreeEngine,
    LAYER_TREE_BLEND_MODES,
    HYDRA_MODULATE_MODES,
    migrateLegacySceneToLayerTree,
    countGenerativeNodes,
    hasAnySoloInTree,
  } = await import("../apps/web/public/stage/maquinario-engine.js")

  // 10 Blend Modes (incl. Difference & Darken) + 8 Hydra Modulates + 3 Keys = 12 modes
  assert.equal(LAYER_TREE_BLEND_MODES.length, 10)
  assert.ok(LAYER_TREE_BLEND_MODES.some(b => b.id === "difference"))
  assert.equal(HYDRA_MODULATE_MODES.length, 12)
  for (const mid of ["displace", "mod-scale", "mod-rotate", "mod-pixelate", "mod-kaleid", "mod-hue", "mod-scroll", "mod-repeat"]) {
    assert.ok(HYDRA_MODULATE_MODES.some(m => m.id === mid), `Falta modo Hydra Modulate: ${mid}`)
  }

  // Migrador automático v1 → v2
  const migrated = migrateLegacySceneToLayerTree({
    id: "legacy-hydra-1",
    name: "Horizonte Líquido",
    engine: { type: "hydra", payload: { code: "osc(6).out()" } },
    layers: [{ id: "gif-1", kind: "gif", name: "Esqueleto", src: "/images/esq.gif", stage: "post" }],
    render: { sceneParams: { speed: 0.45 } },
  })
  assert.equal(migrated.length, 2)
  assert.equal(migrated[0].kind, "hydra")
  assert.equal(migrated[0].source.code, "osc(6).out()")
  assert.equal(migrated[1].kind, "gif")

  // Pool de FBOs sob demanda (0 VRAM inicial, reutiliza sem vazar)
  const pool = createFboPool({ halfFloat: true })
  assert.equal(pool.getStats().total, 0)
  const f1 = pool.acquire(1280, 720)
  const f2 = pool.acquire(1280, 720)
  assert.equal(pool.getStats().total, 2)
  assert.equal(pool.getStats().inUse, 2)
  pool.release(f1)
  const f3 = pool.acquire(1280, 720)
  assert.equal(f3, f1, "FBO liberado deve ser reutilizado sem nova alocação")
  assert.equal(pool.getStats().total, 2)
  pool.dispose()
  assert.equal(pool.getStats().total, 0)

  // Árvore multi-fonte livre (sem trava de quantidade!) + Grupos + FX por Grupo + Pausa 0% GPU
  const lt = createLayerTreeEngine({ halfFloat: false })
  const nHydra = lt.addNode({ kind: "hydra", name: "Hydra Base", source: { code: "osc(8).out()" } })
  const nPhys  = lt.addNode({ kind: "physarum", name: "Physarum Diff", blendMode: "difference", modulateMode: "mod-scale", modulateOnly: true, source: { autoAgents: "caca-fuga" } })
  const n3d    = lt.addNode({ kind: "three", name: "TD Paisagem", source: { sketch: "TD_01_LIDAR_VALLEY" } })
  const nP5    = lt.addNode({ kind: "p5", name: "p5 Extra", visible: false, source: { sketch: "OP_01_SUBSTRATE" } })

  assert.equal(countGenerativeNodes(lt.tree, false), 4)
  assert.equal(countGenerativeNodes(lt.tree, true), 3, "Camada oculta não conta como ativa (0% GPU)")

  // Agrupar Hydra + Physarum e aplicar Post-FX no Grupo inteiro!
  const grp = lt.wrapInGroup([nHydra.id, nPhys.id], "Base Generativa")
  assert.equal(grp.kind, "group")
  assert.equal(grp.children.length, 2)
  assert.equal(lt.setNodeFx(grp.id, "sobel-topo"), true)
  assert.equal(lt.getTelemetry().activeFxNodes, 1)

  // Limpar FX do grupo libera imediatamente o PostFxRunner lazy
  assert.equal(lt.setNodeFx(grp.id, "none"), true)
  assert.equal(lt.getTelemetry().activeFxNodes, 0)

  // Solo detection, Duplicate, ColorFilter, LiveCode & Ungroup
  assert.equal(lt.setNodeColorFilter(grp.id, "vermelho"), true)
  assert.equal(lt.getTelemetry().activeFxNodes, 1)
  assert.equal(lt.setNodeColorFilter(grp.id, "off"), true)
  assert.equal(lt.getTelemetry().activeFxNodes, 0)
  assert.equal(lt.setNodeLiveCode(nHydra.id, "osc(14, 0.1, 1.2).out()"), true)
  const dup = lt.duplicateNode(n3d.id)
  assert.ok(dup && dup.id !== n3d.id && dup.kind === "three")
  lt.removeNode(dup.id)
  lt.updateNode(n3d.id, { solo: true })
  assert.equal(hasAnySoloInTree(lt.tree), true)
  assert.equal(lt.ungroup(grp.id), true)
  assert.equal(lt.tree.length, 4)

  // Camera node can modulate its own ML params & transform via ML/Audio signals simultaneously!
  const nCam = lt.addNode({ kind: "camera", name: "Câmera Palco", mlEffect: "ml-01-body-aura", mlP1: 3 })
  lt.setNodeParamMod(nCam.id, `lt:${nCam.id}:mlP1`, { source: "ml_pinch_l", mode: "range", rangeMin: 1, rangeMax: 6 })
  const buses = lt.getAllSignalBuses()
  assert.ok(buses.length >= 1, "getAllSignalBuses deve retornar ao menos o fxSignalBus")
  const hasPinch = buses.some(b => b.getAllParamMods()[`lt:${nCam.id}:mlP1`]?.source === "ml_pinch_l")
  assert.equal(hasPinch, true, "Modulação ml_pinch_l no parâmetro mlP1 da própria câmera deve estar registrada")

  lt.dispose()
})

await test("Stress de Árvore de Camadas (IDs Únicos, Move/Drag, Solo em Grupo Oculto, Nested Wrap & Cor GPU)", async () => {
  const {
    createLayerTreeEngine,
    dedupeTreeIds,
    hasActiveColorGrading,
    hasAnySoloInTree,
    subtreeHasActiveSolo,
    groupHasVisibleRenderableContent,
  } = await import("../apps/web/public/stage/maquinario-engine.js")

  const lt = createLayerTreeEngine({ halfFloat: false })

  // 1. Corrupted duplicate IDs auto-healed by setTree/dedupeTreeIds
  lt.setTree([
    { id: "dup-id", kind: "image", name: "Img 1", src: "/a.png" },
    { id: "dup-id", kind: "image", name: "Img 2", src: "/b.png" },
    {
      id: "grp-1",
      kind: "group",
      name: "G1",
      children: [
        { id: "dup-id", kind: "text", name: "Txt 1", text: "A" },
        { id: "dup-id", kind: "text", name: "Txt 2", text: "B" },
      ],
    },
  ])
  const collectIds = list => {
    const out = []
    for (const n of list || []) {
      out.push(n.id)
      if (n.kind === "group") out.push(...collectIds(n.children))
    }
    return out
  }
  const healedIds = collectIds(lt.tree)
  assert.equal(healedIds.length, 5)
  assert.equal(new Set(healedIds).size, 5, "dedupeTreeIds deve eliminar 100% das colisões de ID")

  // 2. Rapid burst duplication (including nested group duplication) -> zero ID collisions
  const grpNode = lt.tree.find(n => n.kind === "group")
  for (let i = 0; i < 15; i++) {
    const d = lt.duplicateNode(grpNode.id)
    assert.ok(d && d.id !== grpNode.id)
  }
  const burstIds = collectIds(lt.tree)
  assert.equal(new Set(burstIds).size, burstIds.length, "15 duplicações de grupo aninhado devem gerar 100% IDs únicos")

  // 3. Anchor-based Drag & Drop (moveRelative) + Delta buttons (moveByDelta) — ZERO off-by-one!
  lt.setTree([
    { id: "n0", kind: "text", name: "Base 0", text: "0" },
    { id: "n1", kind: "text", name: "Meio 1", text: "1" },
    { id: "n2", kind: "text", name: "Topo 2", text: "2" },
  ])
  // Drag n0 (bottom) AFTER (visually below) n2 (top): should land between n1 and n2 -> [n1, n0, n2]
  assert.equal(lt.moveRelative("n0", "n2", "after"), true)
  assert.deepEqual(lt.tree.map(n => n.id), ["n1", "n0", "n2"])
  // Drag n0 BEFORE (visually above) n2: should land on top -> [n1, n2, n0]
  assert.equal(lt.moveRelative("n0", "n2", "before"), true)
  assert.deepEqual(lt.tree.map(n => n.id), ["n1", "n2", "n0"])
  // Drag n0 AFTER n1 (visually below bottom): should land at bottom -> [n0, n1, n2]
  assert.equal(lt.moveRelative("n0", "n1", "after"), true)
  assert.deepEqual(lt.tree.map(n => n.id), ["n0", "n1", "n2"])
  // Delta up (+1) & down (-1)
  assert.equal(lt.moveByDelta("n0", 1), true)
  assert.deepEqual(lt.tree.map(n => n.id), ["n1", "n0", "n2"])
  assert.equal(lt.moveByDelta("n2", 1), false, "Não pode subir além do topo")
  assert.equal(lt.moveByDelta("n1", -1), false, "Não pode descer além da base")

  // 4. Nested wrapping + move into/out of groups + cycle rejection
  const gA = lt.wrapInGroup(["n1", "n0"], "Grupo A")
  assert.equal(gA.children.length, 2)
  // Wrap nested child inside gA -> creates subgroup inside gA (not empty group at root!)
  const gSub = lt.wrapInGroup(["n1"], "Subgrupo")
  assert.equal(gSub.children.length, 1)
  assert.equal(gSub.children[0].id, "n1")
  assert.ok(gA.children.some(c => c.id === gSub.id), "wrapInGroup deve funcionar em nós aninhados")
  // Cycle prevention: dropping gA inside its own child gSub MUST fail safely without losing gA
  assert.equal(lt.moveRelative(gA.id, gSub.id, "inside"), false)
  assert.ok(lt.tree.some(n => n.id === gA.id), "Rejeição de ciclo nunca pode perder o grupo")
  // Move nested child n0 OUT of gA back to root before n2
  assert.equal(lt.moveRelative("n0", "n2", "before"), true)
  assert.ok(lt.tree.some(n => n.id === "n0"))

  // 5. Hidden group with solo child MUST NOT activate global solo!
  lt.updateNode("n1", { solo: true })
  assert.equal(hasAnySoloInTree(lt.tree), true)
  assert.equal(subtreeHasActiveSolo(gA), true)
  lt.updateNode(gA.id, { visible: false })
  assert.equal(hasAnySoloInTree(lt.tree), false, "Solo dentro de grupo oculto não pode silenciar camadas visíveis!")
  const gAUpdated = lt.tree.find(n => n.id === gA.id)
  assert.equal(groupHasVisibleRenderableContent(gAUpdated, false), false)
  lt.updateNode(gA.id, { visible: true })
  lt.updateNode("n1", { solo: false })

  // 6. Per-layer GPU Color Grading defaults, normalization & dirty detection
  assert.equal(hasActiveColorGrading(lt.tree[0]), false, "Camada nova deve iniciar com cor neutra")
  lt.updateNode("n2", { brightness: 1.4, contrast: 1.8, saturation: 0, hue: 90, blur: 4, sepia: 0.5, invert: 1, tintColor: "#D9624C", tintAmt: 0.75 })
  const n2 = lt.tree.find(n => n.id === "n2")
  assert.equal(n2.brightness, 1.4)
  assert.equal(n2.contrast, 1.8)
  assert.equal(n2.saturation, 0)
  assert.equal(n2.hue, 90)
  assert.equal(n2.blur, 4)
  assert.equal(n2.sepia, 0.5)
  assert.equal(n2.invert, 1)
  assert.equal(n2.tintColor, "#d9624c")
  assert.equal(n2.tintAmt, 0.75)
  assert.equal(hasActiveColorGrading(n2), true)

  lt.dispose()
})

await test("Motor DERIVA v1.7: 15 Máscaras (incl. GIF Alpha), Curadoria 20 GIFs Transparentes, 6 Bordas, 7 Derivações & Fontes Multi-Slot", async () => {
  const {
    createScene,
    migrateLegacySceneToLayerTree,
    createLayerTreeEngine,
    GENERATIVE_LAYER_KINDS,
    DERIVA_MODES,
    DERIVA_MASKS,
    DERIVA_GIF_MASK_CATS,
    DERIVA_CURATED_GIF_MASKS,
    DERIVA_BORDER_MODES,
    DERIVA_EDGE_DRIFTS,
    DERIVA_MASK_PATHS,
    DERIVA_SEEDS,
    DERIVA_SLOT_KINDS,
    DERIVA_MOUSE_MODES,
    DERIVA_TINT_MODES,
    DERIVA_PRESETS,
    DERIVA_PARAM_DEFS,
  } = await import("../apps/web/public/stage/maquinario-engine.js")

  assert.ok(GENERATIVE_LAYER_KINDS.includes("deriva"), "deriva deve constar em GENERATIVE_LAYER_KINDS")
  assert.equal(DERIVA_MODES.length, 6)
  assert.equal(DERIVA_MASKS.length, 17, "17 formas de máscara (incl. Persona, MorphSVG, GIF Alpha, Quadrado, Triângulo, Redondo, Cubo 3D)")
  assert.ok(DERIVA_MASKS.some(m => m.id === 14 && m.key === "gif-alpha"), "Máscara GIF Alpha (id 14) obrigatória")
  assert.equal(DERIVA_GIF_MASK_CATS.length, 6)
  assert.equal(DERIVA_CURATED_GIF_MASKS.length, 20, "Curadoria oficial deve ter 20 GIFs sem fundo")
  for (const g of DERIVA_CURATED_GIF_MASKS) {
    const absPath = join(ROOT, "apps/web/public", g.src.replace(/^\//, ""))
    assert.ok(existsSync(absPath), `GIF curado ausente: ${g.src}`)
    const buf = readFileSync(absPath)
    assert.equal(buf.subarray(0, 6).toString("ascii"), "GIF89a", `${g.id} deve ser GIF89a`)
  }
  assert.equal(DERIVA_BORDER_MODES.length, 6, "6 tipos de borda (Cheio, Contorno, Dupla, Tracejado, Serrilhado, Suave)")
  assert.equal(DERIVA_EDGE_DRIFTS.length, 7, "7 modos de derivação multi-borda")
  assert.equal(DERIVA_MASK_PATHS.length, 6)
  assert.equal(DERIVA_SEEDS.length, 7)
  assert.ok(DERIVA_SLOT_KINDS.includes("below") && DERIVA_SLOT_KINDS.includes("video") && DERIVA_SLOT_KINDS.includes("gif") && DERIVA_SLOT_KINDS.includes("image") && DERIVA_SLOT_KINDS.includes("text") && DERIVA_SLOT_KINDS.includes("camera"))
  assert.equal(DERIVA_MOUSE_MODES.length, 5)
  assert.equal(DERIVA_TINT_MODES.length, 4)
  assert.equal(DERIVA_PRESETS.length, 10)
  assert.equal(DERIVA_PARAM_DEFS.length, 25)
  assert.ok(DERIVA_PARAM_DEFS.some(p => p.name === "borderWidth"), "Parâmetro borderWidth obrigatório")
  assert.ok(DERIVA_PARAM_DEFS.some(p => p.name === "edgeForce"), "Parâmetro edgeForce obrigatório")

  const sc = createScene({ name: "DERIVA TESTE", engine: { type: "deriva" } })
  assert.equal(sc.engine.type, "deriva")
  const migrated = migrateLegacySceneToLayerTree(sc)
  assert.equal(migrated.length, 1)
  assert.equal(migrated[0].kind, "deriva")
  assert.equal(migrated[0].source.derivaConfig.maskType, 1)
  assert.ok(Array.isArray(migrated[0].source.derivaConfig.sourceSlots) && migrated[0].source.derivaConfig.sourceSlots.length >= 2)

  const lt = createLayerTreeEngine({})
  const node = lt.addNode({ kind: "deriva", name: "DERIVA Layer" })
  assert.equal(node.kind, "deriva")

  // Preset Cubo 3D · 3 Eixos
  assert.equal(lt.derivaAction(node.id, "applyPreset", "cube-3axis"), true)
  let info = lt.getNodeRuntimeInfo(node.id)
  assert.equal(info.derivaConfig.preset, "cube-3axis")
  assert.equal(info.derivaConfig.maskType, 13)
  assert.equal(info.derivaConfig.maskBorderMode, 1)
  assert.equal(info.derivaConfig.edgeDrift, 4)
  assert.equal(info.sceneParams.length, 25, "DERIVA deve registrar todos os 25 parâmetros no SignalBus")

  // Multi-Slot Source Switcher (add, select, next, prev, random, update, remove)
  const initSlotsCount = info.derivaConfig.sourceSlots.length
  assert.equal(lt.derivaAction(node.id, "addSlot", { slot: { kind: "text", name: "Slot Palco", text: "WIW" }, selectNow: true }), true)
  info = lt.getNodeRuntimeInfo(node.id)
  assert.equal(info.derivaConfig.sourceSlots.length, initSlotsCount + 1)
  const newSlotId = info.derivaConfig.activeSlotId
  const added = info.derivaConfig.sourceSlots.find(s => s.id === newSlotId)
  assert.equal(added.kind, "text")
  assert.equal(added.text, "WIW")

  assert.equal(lt.derivaAction(node.id, "updateSlot", { id: newSlotId, patch: { text: "MAQUINARIO" } }), true)
  assert.equal(lt.getNodeRuntimeInfo(node.id).derivaConfig.sourceSlots.find(s => s.id === newSlotId).text, "MAQUINARIO")

  assert.equal(lt.derivaAction(node.id, "nextSlot"), true)
  assert.notEqual(lt.getNodeRuntimeInfo(node.id).derivaConfig.activeSlotId, newSlotId)
  assert.equal(lt.derivaAction(node.id, "prevSlot"), true)
  assert.equal(lt.getNodeRuntimeInfo(node.id).derivaConfig.activeSlotId, newSlotId)
  assert.equal(lt.derivaAction(node.id, "randomSlot"), true)

  assert.equal(lt.derivaAction(node.id, "selectSlot", "slot-below"), true)
  assert.equal(lt.getNodeRuntimeInfo(node.id).derivaConfig.activeSlotId, "slot-below")

  assert.equal(lt.derivaAction(node.id, "removeSlot", newSlotId), true)
  assert.equal(lt.getNodeRuntimeInfo(node.id).derivaConfig.sourceSlots.length, initSlotsCount)

  // Mouse MaskDrag + Duplicação preserva slots, bordas e direção
  assert.equal(lt.derivaAction(node.id, "setConfig", { seed: "below", showMask: true, frozen: true, mouseMode: 4, maskPath: 1, maskBorderMode: 2, edgeDrift: 5, tintMode: 1, tintColor: "#FF384C" }), true)
  assert.equal(lt.derivaAction(node.id, "pointer", { x: 0.75, y: 0.25, vx: 0, vy: 0, down: true, active: true, maskDrag: true }), true)
  info = lt.getNodeRuntimeInfo(node.id)
  assert.equal(info.derivaConfig.maskBorderMode, 2)
  assert.equal(info.derivaConfig.edgeDrift, 5)
  assert.equal(info.derivaConfig.tintColor, "#ff384c")
  const pMaskX = info.sceneParams.find(p => p.name === "maskX")
  const pMaskY = info.sceneParams.find(p => p.name === "maskY")
  assert.ok(Math.abs(pMaskX.value - 0.25) < 0.01)
  assert.ok(Math.abs(pMaskY.value - (-0.25)) < 0.01)

  const dup = lt.duplicateNode(node.id)
  assert.notEqual(dup.id, node.id)
  assert.equal(dup.kind, "deriva")
  assert.equal(dup.source.derivaConfig.maskBorderMode, 2)
  assert.equal(dup.source.derivaConfig.edgeDrift, 5)
  assert.equal(dup.source.derivaConfig.sourceSlots.length, initSlotsCount)
  lt.dispose()
})

await test("DERIVA v2.1: Multi-Máscara + 6 Corpos Biomecânicos (Saltos, Colisões, Acoplamentos & Mutação)", async () => {
  const {
    createLayerTreeEngine,
    DERIVA_MASKS,
    DERIVA_EXTRA_MASK_KINDS,
    PERSONA_BODY_TYPES,
    PERSONA_MOVE_MODES,
    createDerivaPersonaEngine,
    solve2BoneIK,
    evaluatePersonaPose,
  } = await import("../apps/web/public/stage/maquinario-engine.js")

  // 1. Mask #15 Persona + 7 body options (auto + 6 archetypes) + 5 movement modes
  assert.ok(DERIVA_MASKS.some(m => m.id === 15 && m.key === "persona"))
  assert.equal(PERSONA_BODY_TYPES.length, 7)
  assert.equal(PERSONA_MOVE_MODES.length, 5)
  assert.ok(DERIVA_EXTRA_MASK_KINDS.length >= 10)

  // 2. Analytic 2-Bone IK preserves exact segment lengths
  const ik = solve2BoneIK(0, 0, 0.25, 0.65, 0.45, 0.45, 1)
  assert.ok(Math.abs(Math.hypot(ik.jx, ik.jy) - 0.45) < 0.002)
  assert.ok(Math.abs(Math.hypot(ik.ex - ik.jx, ik.ey - ik.jy) - 0.45) < 0.002)

  // 3. All 6 body archetypes evaluate clean bones, joints & capsules
  for (const bt of ["human", "longlimb", "quadruped", "multiarm", "colossus", "mutant"]) {
    const pose = evaluatePersonaPose({
      bodyType: bt, x: 0.5, groundY: 0.84, depthScale: 1, facing: 1, gaitPhase: 0.9,
      strideLen: 0.3, armSwing: 1, breathPhase: 0.2, noiseSeed: 3, headLook: 0, speedBlend: 1,
    }, 0.66, 16 / 9, { mutation: bt === "mutant" ? 0.9 : 0.2 })
    assert.ok(pose.bones.length >= 14, `${bt} deve gerar ossos articulados (${pose.bones.length})`)
    assert.ok(pose.capsules.length >= 12, `${bt} deve gerar cápsulas anatômicas`)
  }

  // 4. Jump physics + Coupling + Mutation triggers
  let seed = 42
  const rng = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296 }
  const eng = createDerivaPersonaEngine({ rng })
  const s0 = eng.getSnapshot()[0]
  assert.equal(s0.state, "emerging")
  assert.ok(s0.buildProgress >= 0.3 && s0.buildProgress <= 0.6)

  for (let i = 0; i < 160; i++) eng.step(1 / 60, { count: 2, bodyType: "auto", moveMode: "autonomous", speed: 1.2, mutation: 0.35 })
  assert.equal(eng.getSnapshot().length, 2)

  // Trigger jump -> peak jumpY > 0.05!
  eng.triggerJumpAll()
  let maxJump = 0
  for (let i = 0; i < 45; i++) {
    eng.step(1 / 60, { count: 2, bodyType: "auto", moveMode: "walk", speed: 1.0 })
    maxJump = Math.max(maxJump, eng.getSnapshot()[0].jumpY)
  }
  assert.ok(maxJump > 0.05, `Salto deve atingir altura parabólica real (maxJump=${maxJump})`)

  // Trigger coupling -> both bodies coupled with active energy link!
  eng.triggerCouplePair()
  eng.step(1 / 60, { count: 2, interact: true })
  const snapsC = eng.getSnapshot()
  assert.equal(snapsC[0].coupledWithId, snapsC[1].id, "Corpos devem acoplar entre si")
  assert.ok(eng.getInteractionStats().activeCouplings >= 1)

  // 5. Multi-Mask CRUD + Persona triggers inside LayerTreeEngine
  const lt = createLayerTreeEngine({})
  const node = lt.addNode({ kind: "deriva", name: "DERIVA v2.1" })
  assert.equal(lt.derivaAction(node.id, "applyPreset", "persona-walk"), true)
  let cfg = lt.getNodeRuntimeInfo(node.id).derivaConfig
  assert.equal(cfg.maskType, 15)
  assert.equal(cfg.personaBody, "auto")
  assert.equal(lt.derivaAction(node.id, "triggerPersonaJump"), true)
  assert.equal(lt.derivaAction(node.id, "triggerPersonaMutate"), true)
  assert.equal(lt.derivaAction(node.id, "triggerPersonaCouple"), true)

  assert.equal(lt.derivaAction(node.id, "addExtraMask", { mask: { kind: "rect", op: "add", x: -0.2, y: 0.1 } }), true)
  assert.equal(lt.derivaAction(node.id, "addExtraMask", { mask: { kind: "gif", op: "add", gifSrc: "/masks/gifs/09-olho-cinetico.gif" } }), true)
  assert.equal(lt.derivaAction(node.id, "addExtraMask", { mask: { kind: "circle", op: "subtract", x: 0.15, y: 0 } }), true)
  cfg = lt.getNodeRuntimeInfo(node.id).derivaConfig
  assert.equal(cfg.extraMasks.length, 3)
  assert.equal(cfg.extraMasks[2].op, "subtract")

  const rectId = cfg.extraMasks[0].id
  assert.equal(lt.derivaAction(node.id, "updateExtraMask", { id: rectId, patch: { rot: 45, size: 0.38 } }), true)
  assert.equal(lt.derivaAction(node.id, "toggleExtraMask", rectId), true)
  assert.equal(lt.derivaAction(node.id, "removeExtraMask", rectId), true)
  assert.equal(lt.getNodeRuntimeInfo(node.id).derivaConfig.extraMasks.length, 2)
  lt.dispose()
})

await test("Design Engineering v2.2: DESIGN.md, Texto Cinético (5 SplitText) & DERIVA MorphSVG (maskType 16)", async () => {
  const designMdPath = resolve(ROOT, "DESIGN.md")
  assert.ok(existsSync(designMdPath), "DESIGN.md deve existir na raiz do repositório")
  const designMd = readFileSync(designMdPath, "utf8")
  assert.ok(designMd.includes("Zero Layout Shift") && designMd.includes("FLIP") && designMd.includes("MqIcon.svelte"))

  const { TEXT_ANIMS } = await import("../packages/engine/src/text-overlay.js")
  for (const ka of ["kinetic-wave", "kinetic-kick", "kinetic-stagger", "kinetic-slice", "kinetic-orbit"]) {
    assert.ok(TEXT_ANIMS.includes(ka), `TEXT_ANIMS deve incluir ${ka}`)
  }

  const {
    DERIVA_MASKS,
    DERIVA_MORPH_SHAPES,
    normalizeDerivaConfig,
    createLayerTreeEngine,
  } = await import("../apps/web/public/stage/maquinario-engine.js")
  assert.ok(DERIVA_MASKS.some((m) => m.id === 16 && m.key === "morph"), "DERIVA_MASKS deve conter MorphSVG (id 16)")
  assert.equal(DERIVA_MORPH_SHAPES.length, 5)

  const norm = normalizeDerivaConfig({ maskType: 16, morphShape: 3, morphAutoBeat: false, morphSpeed: 2.2 })
  assert.equal(norm.maskType, 16)
  assert.equal(norm.morphShape, 3)
  assert.equal(norm.morphAutoBeat, false)
  assert.equal(norm.morphSpeed, 2.2)

  const lt = createLayerTreeEngine({})
  const node = lt.addNode({ kind: "deriva", name: "DERIVA MorphSVG" })
  assert.equal(lt.derivaAction(node.id, "setConfig", { maskType: 16, morphShape: 2, morphAutoBeat: true }), true)
  const cfg = lt.getNodeRuntimeInfo(node.id).derivaConfig
  assert.equal(cfg.maskType, 16)
  assert.equal(cfg.morphShape, 2)
  assert.equal(cfg.morphAutoBeat, true)
  lt.dispose()
})

await test("Estúdio de Renderização v2.3: Catálogo, BPM Loop, ZIP Lossless, GIF Worker & FFmpeg/Gifski Nativo", async () => {
  const {
    RENDER_SOURCES,
    RENDER_RESOLUTIONS,
    RENDER_FORMATS,
    RENDER_PRESETS,
    computeBpmLoopDuration,
    resolveRenderDimensions,
    buildStoreZip,
  } = await import("../apps/web/public/stage/maquinario-engine.js")

  assert.equal(RENDER_SOURCES.length, 4)
  assert.ok(RENDER_RESOLUTIONS.length >= 6)
  assert.ok(RENDER_FORMATS.filter(f => f.tier === "web").length >= 5)
  assert.ok(RENDER_FORMATS.filter(f => f.tier === "desktop").length >= 7)
  assert.ok(RENDER_PRESETS.length >= 8)
  assert.equal(computeBpmLoopDuration(120, 4, 4), 8)
  assert.equal(computeBpmLoopDuration(128, 2, 4), 3.75)

  const dimHd = resolveRenderDimensions({ resolution: "hd720" }, 1280, 720)
  assert.deepEqual(dimHd, { width: 1280, height: 720 })
  const dimReels = resolveRenderDimensions({ resolution: "reels916" }, 1280, 720)
  assert.deepEqual(dimReels, { width: 1080, height: 1920 })
  const dimMask = resolveRenderDimensions({ resolution: "mask512" }, 1280, 720)
  assert.deepEqual(dimMask, { width: 512, height: 512 })

  // Zero-dep STORE ZIP integrity (PK\x03\x04 local header + PK\x05\x06 EOCD)
  const zipBlob = buildStoreZip([
    { name: "frame_00001.png", data: new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]) },
    { name: "frame_00002.png", data: new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]) },
  ])
  const zipBytes = new Uint8Array(await zipBlob.arrayBuffer())
  assert.equal(zipBytes[0], 0x50)
  assert.equal(zipBytes[1], 0x4b)
  assert.equal(zipBytes[2], 0x03)
  assert.equal(zipBytes[3], 0x04)

  // Off-thread GIF Web Worker bundle exists
  assert.ok(existsSync(join(ROOT, "apps/web/public/stage/gif-encoder-worker.js")), "Bundle gif-encoder-worker.js ausente")

  // Real Native Desktop Pipe test against embedded FFmpeg & Gifski!
  const { createNativeRenderManager } = await import("../apps/desktop/native-render.mjs")
  const tmpOut = mkdtempSync(join(tmpdir(), "maquinario-render-"))
  const mgr = createNativeRenderManager({ defaultOutputDir: tmpOut })
  try {
    const caps = mgr.getCapabilities()
    assert.equal(caps.available, true, "FFmpeg embarcado deve estar disponível para testes nativos")
    assert.ok(caps.ffmpegBin && existsSync(caps.ffmpegBin), "Caminho do FFmpeg embarcado inválido")

    const W = 160
    const H = 90
    const makeFrame = (idx) => {
      const buf = Buffer.allocUnsafe(W * H * 4)
      for (let y = 0; y < H; y++) {
        for (let x = 0; x < W; x++) {
          const i = (y * W + x) * 4
          buf[i] = (x * 2 + idx * 35) & 255
          buf[i + 1] = (y * 3 + idx * 20) & 255
          buf[i + 2] = 180
          buf[i + 3] = (x + y) % 16 === 0 ? 0 : 255
        }
      }
      return buf
    }

    const runPipe = async (formatId, extra = {}) => {
      const s = await mgr.startSession({ format: formatId, width: W, height: H, fps: 12, outputDir: tmpOut, fileNameBase: `test-${formatId}`, ...extra })
      assert.equal(s.ok, true, `startSession falhou para ${formatId}: ${s.error}`)
      for (let f = 0; f < 6; f++) {
        const w = await mgr.pushFrame(s.sessionId, makeFrame(f))
        assert.equal(w.ok, true, `pushFrame falhou para ${formatId}: ${w.error}`)
      }
      const fin = await mgr.finishSession(s.sessionId)
      assert.equal(fin.ok, true, `Falha no pipe ${formatId}: ${fin.error}`)
      assert.ok(existsSync(fin.outputPath), `Arquivo de saída ausente para ${formatId}`)
      assert.ok(fin.sizeBytes > 200, `Arquivo ${formatId} muito pequeno (${fin.sizeBytes} bytes)`)
      return readFileSync(fin.outputPath)
    }

    // 1. MP4 H.264 (ftyp)
    const mp4 = await runPipe("pro-h264", { bitrateMbps: 4 })
    assert.ok(mp4.subarray(4, 8).toString("ascii") === "ftyp", "MP4 H.264 deve conter cabeçalho ftyp")

    // 2. ProRes 4444 Alpha (.mov)
    const mov = await runPipe("pro-prores-4444")
    assert.ok(mov.length > 1000, "ProRes 4444 Alpha .mov deve ter tamanho válido")

    // 3. FFmpeg 2-Pass GIF (GIF89a)
    const gif2p = await runPipe("pro-gif-2pass", { maxColors: 64 })
    assert.equal(gif2p.subarray(0, 6).toString("ascii"), "GIF89a", "FFmpeg 2-Pass GIF deve ser GIF89a")

    // 4. Gifski Rust Cinema GIF (GIF89a) — when binary is present in apps/desktop/bin/
    if (caps.hasGifski) {
      const gifskiBuf = await runPipe("pro-gifski", { gifskiQuality: 85 })
      assert.equal(gifskiBuf.subarray(0, 6).toString("ascii"), "GIF89a", "Gifski GIF deve ser GIF89a")
    }
  } finally {
    mgr.disposeAll()
    rmSync(tmpOut, { recursive: true, force: true })
  }
})

console.log(`[maquinario/test] ${passed}/${passed} testes passaram!`)
