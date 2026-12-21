// ═══════════════════════════════════════════════════════════════════════════
// packages/engine/src/stage-runtime.js
//
// Runtime do Palco Dual-Engine do Maquinário (usado tanto no Web quanto no
// Electron Desktop):
//   - Instancia `createDualStage` (Deck A PGM + Deck B PVW + Mixer 16-bit).
//   - Carrega biblioteca de cenas + sets do UserData (`/api/sets`, `/api/scenes`,
//     `/api/layer-presets`) + coleções curadas em `/presets/shows/`.
//   - Expõe `mountMaquinarioStage({ pgmCanvas, pvwCanvas, onState })` com API
//     de comandos unificada para o Cockpit Svelte 5 e para testes E2E.
// ═══════════════════════════════════════════════════════════════════════════
import { createDualStage } from "./decks/dual-stage.js"
import { createSceneStore, CURATED_SHOW_COLLECTIONS } from "./core/scene-store.js"
import { normalizeLegacyTrackToScene, sceneToSetTrackEntry } from "./core/scene-schema.js"

const loadedScripts = new Map()
function loadScriptOnce(url) {
  if (loadedScripts.has(url)) return loadedScripts.get(url)
  const p = new Promise((resolve, reject) => {
    const s = document.createElement("script")
    s.src = url
    s.async = true
    s.onload = () => resolve(true)
    s.onerror = () => reject(new Error(`Falha ao carregar script: ${url}`))
    document.head.appendChild(s)
  })
  loadedScripts.set(url, p)
  return p
}

export async function mountMaquinarioStage({
  pgmCanvas,
  pvwCanvas = null,
  width = 1280,
  height = 720,
  initialShow = "physarium-v2",
  onState = null,
  onToast = null,
} = {}) {
  const stage = createDualStage({
    canvas: pgmCanvas,
    width,
    height,
    previewScaleB: 0.5,
    loadScriptOnce,
    resolvePresetUrl: p => {
      if (!p) return ""
      if (/^https?:\/\/|^\//.test(p)) return p
      const clean = p.replace(/^presets\//, "")
      return `/presets/physarum/${clean}`
    },
    resolveAssetUrl: u => {
      if (!u) return ""
      if (/^https?:\/\/|^blob:|^data:|^\//.test(u)) return u
      return `/userdata/media/${u}`
    },
    preferHalfFloat: true,
  })

  const store = createSceneStore()
  let setList = []
  let activeShowId = ""
  let activeShowName = ""
  let indexA = 0
  let indexB = 1
  let autoAdvanceB = true
  let rafId = 0
  let lastFrameTs = performance.now()
  let lastStatePushTs = 0
  let lastPvwBlitTs = 0

  // Lightweight 2D context for live Deck B PVW mirror
  const pvwCtx = pvwCanvas ? pvwCanvas.getContext("2d") : null
  let pvwBuf = null
  let pvwImgData = null
  let pvwW = 0
  let pvwH = 0

  function blitDeckBToPreview() {
    if (!pvwCanvas || !pvwCtx) return
    const W = Math.max(160, Math.min(480, pvwCanvas.width || 320))
    const H = Math.max(90, Math.min(270, pvwCanvas.height || 180))
    if (W !== pvwW || H !== pvwH || !pvwBuf) {
      pvwW = W
      pvwH = H
      pvwBuf = new Uint8Array(W * H * 4)
      pvwImgData = pvwCtx.createImageData(W, H)
    }
    const px = stage.readDeckPixels("B", W, H)
    // WebGL readPixels is bottom-up; flip Y cleanly into ImageData
    const dst = pvwImgData.data
    const rowBytes = W * 4
    for (let y = 0; y < H; y++) {
      const srcOff = (H - 1 - y) * rowBytes
      dst.set(px.subarray(srcOff, srcOff + rowBytes), y * rowBytes)
    }
    pvwCtx.putImageData(pvwImgData, 0, 0)
  }

  function toast(msg, accent = "blue") {
    if (typeof onToast === "function") onToast(msg, accent)
  }

  function buildFullState() {
    const snap = stage.getSnapshot()
    return {
      ...snap,
      showId: activeShowId,
      showName: activeShowName,
      indexA,
      indexB,
      autoAdvanceB,
      setList: setList.map((t, i) => ({
        index: i,
        sceneId: t.sceneId || "",
        name: t.name,
        type: t.type,
        preset: t.preset || "",
        autoAgents: t.autoAgents || null,
        fx: t.fx || "none",
      })),
      library: store.listScenes().map(sc => ({
        id: sc.id,
        name: sc.name,
        engineType: sc.engine.type,
        tags: sc.tags || [],
        builtin: Boolean(sc.builtin),
        fx: (sc.render && sc.render.fx) || "none",
      })),
      sets: store.listSets().map(st => ({
        id: st.id,
        name: st.name,
        count: (st.tracks || st.slots || []).length,
      })),
      curatedCollections: CURATED_SHOW_COLLECTIONS,
      fxOptions: stage.deckA.postFx.options,
      fxCatalog: stage.deckA.postFx.getCatalog(),
      layerPresets: {
        global: store.listGlobalLayerPresets(),
      },
    }
  }

  function emitState(force = false) {
    if (typeof onState !== "function") return
    const now = performance.now()
    if (!force && now - lastStatePushTs < 120) return
    lastStatePushTs = now
    onState(buildFullState())
  }

  async function loadCuratedCatalogs() {
    await store.loadAll()
    // Seed all curated open-source collections from /presets/shows/*.json
    const curatedManifests = []
    for (const id of Object.keys(CURATED_SHOW_COLLECTIONS)) {
      try {
        const r = await fetch(`/presets/shows/${encodeURIComponent(id)}.json`, { cache: "no-store" })
        if (r.ok) curatedManifests.push(await r.json())
      } catch {}
    }
    store.seedCuratedShows(curatedManifests)
    // Ensure base setlist scripts are loaded in background if needed
    await loadScriptOnce("/presets/setlist.js").catch(() => {})
    if (Array.isArray(window.VJ_SETLIST)) {
      window.VJ_SETLIST.forEach((tr, i) => {
        const norm = normalizeLegacyTrackToScene(tr, i)
        if (norm) store.seedBuiltin({ ...norm, tags: Array.from(new Set([...(norm.tags || []), "base"])) })
      })
    }
  }

  async function loadShow(showId) {
    let manifest = store.listSets().find(s => s.id === showId) || null
    if (!manifest && showId) {
      try {
        const r = await fetch(`/presets/shows/${encodeURIComponent(showId)}.json`, { cache: "no-store" })
        if (r.ok) manifest = await r.json()
      } catch {}
    }
    if (!manifest) {
      activeShowId = "base"
      activeShowName = "Catálogo Base"
      setList = (window.VJ_SETLIST || []).map((t, i) => sceneToSetTrackEntry(normalizeLegacyTrackToScene(t, i)))
    } else {
      activeShowId = manifest.id || showId
      activeShowName = manifest.name || activeShowId
      const rawTracks = Array.isArray(manifest.tracks) ? manifest.tracks : []
      setList = rawTracks.map((t, i) => {
        const norm = normalizeLegacyTrackToScene(t, i)
        const seeded = store.seedBuiltin({ ...norm, tags: Array.from(new Set([...(norm.tags || []), activeShowId])) })
        return sceneToSetTrackEntry(seeded)
      })
    }

    indexA = 0
    indexB = setList.length > 1 ? 1 : 0
    if (setList[indexA]) await stage.deckA.loadScene(setList[indexA])
    if (setList[indexB]) await stage.deckB.loadScene(setList[indexB])
    toast(`SET CARREGADO: ${activeShowName} (${setList.length} cenas)`, "blue")
    emitState(true)
  }

  async function loadTrackIntoDeck(deckId, trackIndex) {
    if (!setList.length) return
    const idx = ((trackIndex % setList.length) + setList.length) % setList.length
    const entry = setList[idx]
    if (deckId === "B") {
      indexB = idx
      await stage.deckB.loadScene(entry)
      toast(`DECK B (PRÉVIA): ${entry.name}`, "purple")
    } else {
      indexA = idx
      await stage.deckA.loadScene(entry)
      toast(`DECK A (NO AR): ${entry.name}`, "blue")
    }
    emitState(true)
  }

  async function loadSceneByIdIntoDeck(deckId, sceneId) {
    const sc = store.getScene(sceneId)
    if (!sc) return
    const entry = sceneToSetTrackEntry(sc)
    if (deckId === "B") {
      await stage.deckB.loadScene(entry)
      toast(`DECK B (PRÉVIA): ${entry.name}`, "purple")
    } else {
      await stage.deckA.loadScene(entry)
      toast(`DECK A (NO AR): ${entry.name}`, "blue")
    }
    emitState(true)
  }

  function afterSwapUpdateIndices() {
    const prevA = indexA
    indexA = indexB
    indexB = prevA
    if (autoAdvanceB && setList.length > 1) {
      const nextIdx = (indexA + 1) % setList.length
      if (nextIdx !== indexB) {
        indexB = nextIdx
        stage.deckB.loadScene(setList[indexB]).then(() => emitState(true))
      }
    }
    emitState(true)
  }

  function dispatch(action, payload = null) {
    const targetDeckId = (payload && typeof payload === "object" && payload.deck) || stage.editTarget
    const dk = stage.getDeck(targetDeckId)

    switch (action) {
      case "setEditTarget":
        stage.setEditTarget(String(payload || "A"))
        emitState(true)
        break
      case "loadShow":
        loadShow(String(payload || ""))
        break
      case "loadTrack":
        if (payload && typeof payload === "object") {
          loadTrackIntoDeck(payload.deck || stage.editTarget, Number(payload.index))
        }
        break
      case "loadScene":
        if (payload && typeof payload === "object") {
          loadSceneByIdIntoDeck(payload.deck || stage.editTarget, String(payload.sceneId || ""))
        }
        break
      case "setMix":
        stage.mixer.setMix(Number(payload))
        emitState()
        break
      case "setTransition":
        stage.mixer.setTransition(String(payload || "crossfade"))
        emitState(true)
        break
      case "setTransitionSoftness":
        stage.mixer.setSoftness(Number(payload))
        emitState()
        break
      case "autoFade": {
        const ms = Number((payload && payload.durationMs) || payload || 650)
        stage.autoFadeToB(ms, () => {
          afterSwapUpdateIndices()
          toast(`AUTO-FADE → NO AR: ${stage.deckA.entry?.name || ""}`, "blue")
        })
        emitState(true)
        break
      }
      case "cut":
        stage.cutToB()
        afterSwapUpdateIndices()
        toast(`CUT → NO AR: ${stage.deckA.entry?.name || ""}`, "blue")
        break
      case "setAutoAdvanceB":
        autoAdvanceB = Boolean(payload)
        emitState(true)
        break
      case "setFx": {
        const eff = typeof payload === "object" ? payload.effect : String(payload || "none")
        const append = Boolean(payload && payload.append)
        if (eff === "none") dk.postFx.stack.clear()
        else if (append) dk.postFx.stack.add(eff)
        else dk.postFx.stack.replaceSelected(eff)
        emitState(true)
        break
      }
      case "fxStackRemove":
        dk.postFx.stack.remove(Number(payload && typeof payload === "object" ? payload.index : payload))
        emitState(true)
        break
      case "fxStackSelect":
        dk.postFx.stack.select(Number(payload && typeof payload === "object" ? payload.index : payload))
        emitState(true)
        break
      case "fxStackToggle":
        dk.postFx.stack.toggle(Number(payload && typeof payload === "object" ? payload.index : payload))
        emitState(true)
        break
      case "setFxParam":
        if (payload && payload.key) {
          dk.postFx.setParam(payload.key, payload.value)
          emitState()
        }
        break
      case "setFxColor":
        if (payload && payload.slot && payload.hex) {
          dk.postFx.setColor(payload.effect || null, payload.slot, payload.hex)
          emitState(true)
        }
        break
      case "resetFxParams":
        dk.postFx.resetEffectParams(payload && payload.effect)
        emitState(true)
        break
      case "setSceneParam":
        if (payload && payload.key) {
          dk.signalBus.setSceneParamValue(payload.key, payload.value)
          emitState()
        }
        break
      case "layerAdd":
        if (payload && typeof payload === "object") {
          const isMaster = payload.scope === "global"
          const comp = isMaster ? stage.masterLayers : dk.layers
          comp.addLayer(payload.layer || payload, isMaster ? "global" : "scene")
          if (isMaster) stage.masterLayers.setGlobalEnabled(true)
          emitState(true)
        }
        break
      case "layerUpdate":
        if (payload && payload.id) {
          const isMaster = payload.scope === "global"
          const comp = isMaster ? stage.masterLayers : dk.layers
          comp.updateLayer(payload.id, payload.patch || {}, isMaster ? "global" : "scene")
          emitState(true)
        }
        break
      case "layerRemove":
        if (payload && payload.id) {
          const isMaster = payload.scope === "global"
          const comp = isMaster ? stage.masterLayers : dk.layers
          comp.removeLayer(payload.id, isMaster ? "global" : "scene")
          emitState(true)
        }
        break
      case "layerClear": {
        const isMaster = payload && payload.scope === "global"
        const comp = isMaster ? stage.masterLayers : dk.layers
        comp.clearLayers(isMaster ? "global" : "scene")
        emitState(true)
        break
      }
      case "masterSetFx": {
        const eff = typeof payload === "object" ? payload.effect : String(payload || "none")
        if (eff === "none") {
          stage.masterFx.stack.clear()
          stage.setMasterFxEnabled(false)
        } else {
          stage.masterFx.stack.replaceSelected(eff)
          stage.setMasterFxEnabled(true)
        }
        emitState(true)
        break
      }
      case "masterSetFxEnabled":
        stage.setMasterFxEnabled(Boolean(payload))
        emitState(true)
        break
      case "masterSetFxParam":
        if (payload && payload.key) {
          stage.masterFx.setParam(payload.key, payload.value)
          emitState()
        }
        break
      case "setDimmer": stage.setDimmer(payload); emitState(); break
      case "setBlackout": stage.setBlackout(payload); emitState(true); break
      case "setInvert": stage.setInvert(payload); emitState(true); break
      case "setStrobe": stage.setStrobe(payload); emitState(true); break
      case "setFreeze": stage.setFreeze(payload); emitState(true); break
      case "triggerFlash": stage.triggerFlash(1.0); break
      case "setBpm": stage.bpmClock.setBpm(Number(payload)); emitState(true); break
      case "tapTempo": stage.bpmClock.tap(); emitState(true); break
      case "setResolution":
        if (payload && payload.width && payload.height) {
          stage.resize(payload.width, payload.height)
          emitState(true)
        }
        break
      default:
        break
    }
  }

  function loop(now) {
    rafId = requestAnimationFrame(loop)
    const dt = Math.min(100, Math.max(1, now - lastFrameTs))
    lastFrameTs = now
    stage.step(dt)
    if (pvwCanvas && now - lastPvwBlitTs >= 33) {
      lastPvwBlitTs = now
      blitDeckBToPreview()
    }
    emitState(false)
  }

  await loadCuratedCatalogs()
  await loadShow(initialShow)
  lastFrameTs = performance.now()
  rafId = requestAnimationFrame(loop)

  // Expose debug handle for automated Chromium QA (pixel isolation tests!)
  const handle = {
    stage,
    store,
    dispatch,
    getState: buildFullState,
    loadTrackIntoDeck,
    loadSceneByIdIntoDeck,
    loadShow,
    dispose() {
      cancelAnimationFrame(rafId)
      stage.dispose()
    },
  }
  if (typeof window !== "undefined") {
    window.__MAQUINARIO__ = handle
  }
  return handle
}
