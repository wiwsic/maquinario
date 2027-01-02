// ═══════════════════════════════════════════════════════════════════════════
// packages/engine/src/stage-runtime.js
//
// Runtime Completo do Palco Dual-Engine do Maquinário (Web + Electron Desktop):
//   - Instancia `createDualStage` (Deck A PGM + Deck B PVW + Mixer 16-bit HDR).
//   - Expõe TODAS as APIs do Cockpit completo:
//       · Deck A / B independentes + Mixer 8 transições + T-Bar + Random Cena/Cue
//       · Biblioteca de Cenas + Sets + Modos/Cues (com Padrão) + Salvar Cena Modal
//       · Camadas Unificadas (Cena + ★ Master) + Presets Salvos (No Set & ★ Global)
//       · Acervo / Upload Mídia (`/api/assets`) + Câmeras UVC (com ⇄ Espelhar)
//       · Áudio 5 Bandas FFT + Mesa de Som Focusrite + Click-to-Modulate + Matriz
//       · Virtual MIDI Auto-Map + XY Morph Pad + Hardware MIDI Learn (WebMIDI+Rust)
//       · ★ Master Templates (`Tudo` / `Só Camadas` / `Só FX`) + Live Code Hot-Reload
// ═══════════════════════════════════════════════════════════════════════════
import { createDualStage } from "./decks/dual-stage.js"
import { createSceneStore, CURATED_SHOW_COLLECTIONS } from "./core/scene-store.js"
import { listEngines } from "./core/engine-registry.js"
import { VISION_ML_EFFECTS } from "./core/vision-ml.js"
import {
  createScene,
  cloneSceneAsCopy,
  createSetManifest,
  normalizeLegacyTrackToScene,
  sceneToSetTrackEntry,
  slugifyId,
} from "./core/scene-schema.js"

const LS_MASTER_TEMPLATES_KEY = "maquinario:master-templates:v1"
const LS_MIDI_BINDINGS_KEY = "maquinario:midi-bindings:v1"

const loadedScripts = new Map()
function loadScriptOnce(url) {
  if (loadedScripts.has(url)) return loadedScripts.get(url)
  // Prevent p5.js v2.4.0 from firing 404 network fetches for missing i18n JSONs on load (100% offline-safe!)
  if (typeof window !== "undefined" && window.localStorage && /p5\.min\.js/i.test(url)) {
    try {
      const langs = new Set([
        ...(Array.isArray(navigator.languages) ? navigator.languages : []),
        navigator.language || "en-US",
        "en",
        "en-US",
        "pt-BR",
      ])
      for (const l of langs) {
        if (l && !window.localStorage.getItem(`${l}-2.4.0`)) {
          window.localStorage.setItem(`${l}-2.4.0`, "{}")
        }
      }
    } catch {}
  }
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

function deepClone(obj) {
  try { return JSON.parse(JSON.stringify(obj)) } catch { return obj }
}

function readLocalJson(key, fallback) {
  try {
    if (typeof window === "undefined" || !window.localStorage) return fallback
    const raw = window.localStorage.getItem(key)
    return raw ? JSON.parse(raw) : fallback
  } catch {
    return fallback
  }
}

function writeLocalJson(key, value) {
  try {
    if (typeof window === "undefined" || !window.localStorage) return
    window.localStorage.setItem(key, JSON.stringify(value))
  } catch {}
}

export async function mountMaquinarioStage({
  pgmCanvas,
  deckACanvas = null,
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
  let activeSetManifest = null
  let indexA = 0
  let indexB = 1
  let autoAdvanceB = true
  let rafId = 0
  let lastFrameTs = performance.now()
  let lastStatePushTs = 0
  let trailingStateTimer = null
  let lastPvwBlitTs = 0
  let autoAdvanceSeq = 0
  let persistQueue = Promise.resolve()
  function enqueuePersist(fn) {
    persistQueue = persistQueue.then(fn, fn)
    return persistQueue
  }

  // ─── Media Assets & Cameras ───────────────────────────────────────────────
  let mediaAssets = { images: [], videos: [], mediaFolders: [], userDataMedia: "" }
  let cameraDevices = []
  let activeCameraDeviceId = ""

  function normalizeAssetEntry(item, fallbackKind) {
    if (item && typeof item === "object" && item.src) {
      const name = String(item.name || decodeURIComponent(String(item.src).split("/").pop() || "midia"))
      const kind = item.kind || (fallbackKind === "video" ? "video" : /\.gif$/i.test(name) ? "gif" : "image")
      return { name, src: String(item.src), kind }
    }
    const src = String(item || "")
    const rawLast = src.split("/").pop() || "midia"
    let name = rawLast
    try { name = decodeURIComponent(rawLast) } catch {}
    const kind = fallbackKind === "video" ? "video" : /\.gif$/i.test(name) ? "gif" : "image"
    return { name, src, kind }
  }

  async function refreshMediaAssets() {
    try {
      const r = await fetch("/api/assets", { cache: "no-store" })
      if (r.ok) {
        const data = await r.json()
        mediaAssets = {
          images: Array.isArray(data.images) ? data.images.map(x => normalizeAssetEntry(x, "image")) : [],
          videos: Array.isArray(data.videos) ? data.videos.map(x => normalizeAssetEntry(x, "video")) : [],
          mediaFolders: Array.isArray(data.mediaFolders) ? data.mediaFolders : [],
          userDataMedia: typeof data.userDataMedia === "string" ? data.userDataMedia : "",
        }
        emitState(true)
      }
    } catch {}
  }

  async function refreshCameraDevices() {
    try {
      if (typeof navigator !== "undefined" && navigator.mediaDevices && navigator.mediaDevices.enumerateDevices) {
        const list = await navigator.mediaDevices.enumerateDevices()
        cameraDevices = list
          .filter(d => d.kind === "videoinput")
          .map((d, idx) => ({
            deviceId: d.deviceId || "",
            label: d.label || `Câmera ${idx + 1}`,
          }))
      }
    } catch {}
    emitState(true)
  }

  // ─── ★ Master Templates ───────────────────────────────────────────────────
  let masterTemplates = readLocalJson(LS_MASTER_TEMPLATES_KEY, [])
  if (!Array.isArray(masterTemplates)) masterTemplates = []
  let activeMasterTemplateId = ""

  function persistMasterTemplates() {
    writeLocalJson(LS_MASTER_TEMPLATES_KEY, masterTemplates)
    if (activeSetManifest) {
      activeSetManifest.masterTemplates = deepClone(masterTemplates)
    }
  }

  function captureMasterState() {
    const stackSnap = stage.masterFx.stack.snapshot()
    const fxParams = {}
    const fxColorsByEffect = {}
    for (const lyr of stackSnap.layers || []) {
      for (const p of stage.masterFx.getParamsList(lyr.effect, stage.masterSignalBus)) {
        fxParams[p.key] = p.value
      }
      const cols = stage.masterFx.getColors(lyr.effect)
      if (cols) fxColorsByEffect[lyr.effect] = { bg: cols.bg, fg: cols.fg, accent: cols.accent }
    }
    return {
      fxEnabled: stage.getSnapshot().master.fxEnabled,
      fxStack: stackSnap.layers || [],
      fxParams,
      fxColorsByEffect,
      colorFilter: stage.masterFx.getColorFilter(),
      layers: stage.masterLayers.getSnapshotState().global || [],
      layerTree: stage.masterLayerTree.tree.length > 0 ? deepClone(stage.masterLayerTree.tree) : [],
      globalEnabled: stage.masterLayers.globalEnabled,
    }
  }

  function applyMasterTemplate(tpl, scope = "all") {
    if (!tpl) return
    if (scope === "all" || scope === "fx") {
      stage.masterFx.resetAllParams()
      stage.masterFx.stack.setFromLegacyOrStack(tpl.fxStack || [], tpl.fx || "none")
      if (tpl.fxParams) {
        for (const [k, v] of Object.entries(tpl.fxParams)) stage.masterFx.setParam(k, v)
      }
      if (tpl.fxColorsByEffect) {
        for (const [eid, fc] of Object.entries(tpl.fxColorsByEffect)) {
          if (fc && fc.bg) stage.masterFx.setColor(eid, "bg", fc.bg)
          if (fc && fc.fg) stage.masterFx.setColor(eid, "fg", fc.fg)
          if (fc && fc.accent) stage.masterFx.setColor(eid, "accent", fc.accent)
        }
      }
      stage.masterFx.setColorFilter(typeof tpl.colorFilter === "string" ? tpl.colorFilter : "off")
      stage.setMasterFxEnabled(Boolean(tpl.fxEnabled && (tpl.fxStack || []).length > 0))
    }
    if (scope === "all" || scope === "layers") {
      if (Array.isArray(tpl.layerTree) && tpl.layerTree.length > 0) {
        stage.masterLayerTree.setTree(deepClone(tpl.layerTree))
        stage.masterLayers.setGlobalLayers([])
        stage.masterLayers.setGlobalEnabled(false)
      } else {
        stage.masterLayerTree.setTree([])
        const lyrs = Array.isArray(tpl.layers) ? deepClone(tpl.layers) : []
        stage.masterLayers.setGlobalLayers(lyrs)
        stage.masterLayers.setGlobalEnabled(lyrs.length > 0 || Boolean(tpl.globalEnabled))
      }
    }
    activeMasterTemplateId = tpl.id
    toast(`★ MASTER TEMPLATE: ${tpl.name}`, "purple")
    emitState(true)
  }

  // ─── Hardware MIDI Learn + Virtual MIDI + Live Monitor ────────────────────
  let midiBindings = readLocalJson(LS_MIDI_BINDINGS_KEY, [])
  if (!Array.isArray(midiBindings)) midiBindings = []
  let midiMuted = false
  let midiLearningKey = ""
  let midiLearningLabel = ""
  let midiPorts = []
  let midiAccess = null
  const midiMonitor = []
  const ccLive = new Array(128).fill(64)

  function persistMidiBindings() {
    writeLocalJson(LS_MIDI_BINDINGS_KEY, midiBindings)
  }

  function pushMidiMonitor(entry) {
    midiMonitor.unshift({ ...entry, ts: Date.now() })
    if (midiMonitor.length > 16) midiMonitor.length = 16
  }

  function applyParamByTargetKey(targetKey, norm01, deckOverride = null) {
    const n = Math.max(0, Math.min(1, Number(norm01) || 0))
    if (targetKey === "mixer:tbar") {
      stage.mixer.setMix(n)
      return true
    }
    if (targetKey === "master:dimmer") {
      stage.setDimmer(n)
      return true
    }
    if (targetKey.startsWith("mfx:")) {
      const p = stage.masterFx.getParamsList(null, stage.masterSignalBus).find(x => x.key === targetKey)
      if (p) {
        stage.masterFx.setParam(targetKey, p.min + n * (p.max - p.min))
        return true
      }
      return false
    }
    const dk = stage.getDeck(deckOverride || stage.editTarget)
    if (targetKey.startsWith("cc:")) {
      const ccNum = parseInt(targetKey.slice(3), 10)
      if (Number.isFinite(ccNum)) {
        dk.setDeckCC(ccNum, Math.round(n * 127))
        return true
      }
      return false
    }
    if (targetKey.startsWith("fx:")) {
      // Check active FX params on edited deck
      const parts = targetKey.split(":")
      const effId = parts[1] || null
      const p = dk.postFx.getParamsList(effId, dk.signalBus).find(x => x.key === targetKey)
      if (p) {
        dk.postFx.setParam(targetKey, p.min + n * (p.max - p.min))
        return true
      }
      return false
    }
    if (targetKey.startsWith("scene:")) {
      const prim = dk.layerTree.getPrimaryGenNode && dk.layerTree.getPrimaryGenNode()
      if (prim) {
        const info = dk.layerTree.getNodeRuntimeInfo(prim.id)
        const p = (info?.sceneParams || []).find(x => x.key === targetKey)
        if (p) {
          dk.layerTree.setNodeSourceParam(prim.id, targetKey, p.min + n * (p.max - p.min))
          return true
        }
      }
      const p = dk.signalBus.getSceneParamsList().find(x => x.key === targetKey)
      if (p) {
        dk.signalBus.setSceneParamValue(targetKey, p.min + n * (p.max - p.min))
        return true
      }
      return false
    }
    return false
  }

  function handleIncomingMidiCC(channel, cc, val127, sourceName = "MIDI", isVirtual = false) {
    const ccIdx = Math.max(0, Math.min(127, Math.round(Number(cc) || 0)))
    const v127 = Math.max(0, Math.min(127, Math.round(Number(val127) || 0)))
    const norm = v127 / 127
    ccLive[ccIdx] = v127
    stage.setCC(ccIdx, norm)
    stage.deckA.signalBus.setMidiCC(ccIdx, norm)
    stage.deckB.signalBus.setMidiCC(ccIdx, norm)
    stage.masterSignalBus.setMidiCC(ccIdx, norm)

    if (!isVirtual) {
      pushMidiMonitor({ source: sourceName, channel, cc: ccIdx, value: v127 })
      if (midiLearningKey) {
        // Bind this hardware CC to midiLearningKey
        midiBindings = midiBindings.filter(b => b.targetKey !== midiLearningKey)
        midiBindings.push({
          id: `cc-${channel}-${ccIdx}-${midiLearningKey}`,
          channel,
          cc: ccIdx,
          targetKey: midiLearningKey,
          label: midiLearningLabel || midiLearningKey,
        })
        persistMidiBindings()
        toast(`MIDI MAPEADO: CC ${ccIdx} → ${midiLearningLabel || midiLearningKey}`, "purple")
        midiLearningKey = ""
        midiLearningLabel = ""
        emitState(true)
        return
      }
      if (midiMuted) {
        emitState()
        return
      }
      for (const b of midiBindings) {
        if (b.cc === ccIdx && (b.channel === 0 || b.channel === channel)) {
          applyParamByTargetKey(b.targetKey, norm)
        }
      }
    }
    emitState()
  }

  async function initWebMidi() {
    if (typeof navigator === "undefined" || typeof navigator.requestMIDIAccess !== "function") return
    try {
      midiAccess = await navigator.requestMIDIAccess({ sysex: false })
      const bindInputs = () => {
        const list = []
        for (const inp of midiAccess.inputs.values()) {
          list.push({ id: inp.id, name: inp.name || "MIDI Input", state: inp.state })
          inp.onmidimessage = ev => {
            const d = ev.data
            if (!d || d.length < 3) return
            const status = d[0] & 0xf0
            const ch = (d[0] & 0x0f) + 1
            if (status === 0xb0) {
              handleIncomingMidiCC(ch, d[1], d[2], inp.name || "HW MIDI", false)
            }
          }
        }
        midiPorts = list
        emitState(true)
      }
      bindInputs()
      midiAccess.onstatechange = bindInputs
    } catch {}
  }

  // ─── Lightweight 2D mirror blitters so Deck A and Deck B ALWAYS animate live
  function makeDeckBlitter(canvasEl, deckId) {
    const ctx2d = canvasEl ? canvasEl.getContext("2d") : null
    let imgData = null
    let curW = 0
    let curH = 0
    return function blit() {
      if (!canvasEl || !ctx2d) return
      const W = Math.max(160, Math.min(480, canvasEl.width || 320))
      const H = Math.max(90, Math.min(270, canvasEl.height || 180))
      if (W !== curW || H !== curH || !imgData) {
        curW = W
        curH = H
        imgData = ctx2d.createImageData(W, H)
      }
      const px = stage.readDeckPixels(deckId, W, H)
      const dst = imgData.data
      const rowBytes = W * 4
      for (let y = 0; y < H; y++) {
        const srcOff = (H - 1 - y) * rowBytes
        dst.set(px.subarray(srcOff, srcOff + rowBytes), y * rowBytes)
      }
      ctx2d.putImageData(imgData, 0, 0)
    }
  }
  const blitDeckAToPreview = makeDeckBlitter(deckACanvas, "A")
  const blitDeckBToPreview = makeDeckBlitter(pvwCanvas, "B")

  function captureThumbnail(deckId = stage.editTarget) {
    try {
      const W = 320, H = 180
      const px = stage.readDeckPixels(deckId, W, H)
      const c = document.createElement("canvas")
      c.width = W
      c.height = H
      const ctx = c.getContext("2d")
      const img = ctx.createImageData(W, H)
      const rowBytes = W * 4
      for (let y = 0; y < H; y++) {
        img.data.set(px.subarray((H - 1 - y) * rowBytes, (H - y) * rowBytes), y * rowBytes)
      }
      ctx.putImageData(img, 0, 0)
      return c.toDataURL("image/jpeg", 0.78)
    } catch {
      return ""
    }
  }

  function toast(msg, accent = "blue") {
    if (typeof onToast === "function") onToast(msg, accent)
  }

  function getActiveDeckSceneObj(dk = stage.getDeck(stage.editTarget)) {
    const sid = dk && dk.entry ? dk.entry.sceneId : ""
    return (sid && store.getScene(sid)) || (dk && dk.entry && dk.entry._scene) || null
  }

  function buildFullState() {
    const snap = stage.getSnapshot()
    const editedDk = stage.getDeck(stage.editTarget)
    const editedSnap = stage.editTarget === "B" ? snap.deckB : snap.deckA
    const activeSc = getActiveDeckSceneObj(editedDk)
    const activeModes = activeSc && Array.isArray(activeSc.modes) ? activeSc.modes : []
    const setLayerPresets = activeSetManifest && Array.isArray(activeSetManifest.layerPresets)
      ? activeSetManifest.layerPresets
      : []

    const ah = stage.audioHub
    const tel = ah ? ah.telemetry : {}
    const ha = ah ? ah.hydraAudio : { fft: [0, 0, 0, 0, 0] }

    const allShows = Array.from(new Set([
      ...store.listSets().map(s => s.id),
      ...Object.keys(CURATED_SHOW_COLLECTIONS),
    ]))

    return {
      ...snap,
      showId: activeShowId,
      showName: activeShowName,
      shows: allShows,
      indexA,
      indexB,
      activeTrackIndex: stage.editTarget === "B" ? indexB : indexA,
      setIndex: stage.editTarget === "B" ? indexB : indexA,
      autoAdvanceB,
      engines: listEngines(),

      // Top-level aliases pointing to the currently edited Deck (for ported Apofenia components!)
      sourceMode: editedSnap.engineType,
      activeScene: activeSc
        ? {
            id: activeSc.id,
            name: activeSc.name,
            engineType: activeSc.engine?.type || editedSnap.engineType,
            builtin: Boolean(activeSc.builtin),
            thumbnail: activeSc.thumbnail || "",
            tags: activeSc.tags || [],
          }
        : {
            id: editedSnap.sceneId || "",
            name: editedSnap.name || "Vazio",
            engineType: editedSnap.engineType || "media",
            builtin: true,
            thumbnail: "",
            tags: [],
          },
      layers: {
        ...(editedSnap.layers || {}),
        scene: editedSnap.layers?.sceneLayers || editedSnap.layers?.scene || [],
        sceneLayers: editedSnap.layers?.sceneLayers || editedSnap.layers?.scene || [],
        global: snap.master.layers?.globalLayers || snap.master.layers?.global || [],
        globalLayers: snap.master.layers?.globalLayers || snap.master.layers?.global || [],
        globalEnabled: Boolean(stage.masterLayers.globalEnabled),
        presets: {
          set: setLayerPresets,
          global: store.listGlobalLayerPresets(),
        },
      },
      layerPresets: {
        set: setLayerPresets,
        global: store.listGlobalLayerPresets(),
      },
      media: {
        assets: mediaAssets,
      },
      mediaAssets,
      camera: {
        devices: cameraDevices,
        activeDeviceId: activeCameraDeviceId,
        active: Boolean(stage.cameraAdapter && stage.cameraAdapter.ready),
        mlConfig: stage.cameraAdapter ? stage.cameraAdapter.mlConfig : { effectId: "none" },
      },
      cameras: {
        devices: cameraDevices,
        activeDeviceId: activeCameraDeviceId,
        active: Boolean(stage.cameraAdapter && stage.cameraAdapter.ready),
        mlConfig: stage.cameraAdapter ? stage.cameraAdapter.mlConfig : { effectId: "none" },
      },
      visionML: {
        ...(stage.visionML ? stage.visionML.getTelemetry() : { active: false, activeEffect: "none", boostLight: false, models: {}, signals: {} }),
        sensor: stage.getVisionSensorState ? stage.getVisionSensorState() : { active: false, status: "off", deviceId: "", deviceLabel: "Desligada", sharingStageCam: false, usingDedicated: false, monitorMode: "off" },
        hud: stage.getVisionHudState ? stage.getVisionHudState() : { mode: "off", signalId: "ml_motion", camOpacity: 0.55, targetLabel: "" },
        effects: VISION_ML_EFFECTS,
      },
      audio: {
        active: Boolean(ah && ah.enabled),
        enabled: Boolean(ah && ah.enabled),
        muted: Boolean(ah && ah.muted),
        status: ah ? ah.status : "off",
        gain: ah ? ah.inputGain : 1.0,
        fft: Array.isArray(ha.fft) ? ha.fft.slice(0, 5) : [0, 0, 0, 0, 0],
        rms: tel.rms || 0,
        beat: tel.beat || 0,
        peak: tel.peak || 0,
        peakDb: tel.peakDb ?? -80,
        clipping: Boolean(tel.clipping),
        hardwareClip: Boolean(tel.hardwareClip),
        gated: Boolean(tel.gated),
        left: tel.left || 0,
        right: tel.right || 0,
        devices: ah ? ah.devices : [],
        activeDeviceId: ah ? ah.activeDeviceId : "",
        activeDeviceLabel: ah ? ah.activeDeviceLabel : "Padrão do sistema",
        profileId: ah ? ah.profileId : "mic",
        channelMode: ah ? ah.channelMode : "stereo",
        padDb: ah ? ah.padDb : 0,
        hpfHz: ah ? ah.hpfHz : 0,
        noiseGate: ah ? ah.noiseGate : 0,
        autoLevel: Boolean(ah && ah.autoLevel),
        calibrating: Boolean(ah && ah.calibrating),
      },
      signals: {
        scope: editedDk.signalBus.scope,
        routes: editedDk.signalBus.getEntries().map(e => ({
          ...e.config,
          raw: e.raw,
          norm: e.norm,
          value: e.value,
        })),
      },
      paramMods: {
        ...editedSnap.paramMods,
        ...stage.masterSignalBus.getAllParamMods(),
      },
      sceneParams: editedSnap.sceneParams,
      fx: editedSnap.fx,
      fxStack: editedSnap.fxStack,
      fxParams: editedSnap.fxParams,
      fxColors: editedSnap.fxColors,
      masterFx: {
        enabled: snap.master.fxEnabled,
        stack: snap.master.fxStack,
        params: snap.master.fxParams,
        colors: snap.master.fxColors,
      },
      sceneModes: {
        sceneId: activeSc ? activeSc.id : "",
        activeModeId: editedSnap.activeModeId || "",
        defaultModeId: activeSc ? activeSc.defaultModeId || "" : "",
        items: activeModes.map(m => ({
          id: m.id,
          name: m.name,
          fx: (m.render && m.render.fx) || "none",
          fxCount: Array.isArray(m.render?.fxStack) ? m.render.fxStack.length : 0,
          layersCount: Array.isArray(m.layers) ? m.layers.length : 0,
          updatedAt: m.updatedAt || "",
        })),
      },
      masterTemplates: {
        activeId: activeMasterTemplateId,
        items: masterTemplates.map(t => ({
          id: t.id,
          name: t.name,
          fxCount: Array.isArray(t.fxStack) ? t.fxStack.length : 0,
          layersCount: (Array.isArray(t.layerTree) && t.layerTree.length > 0) ? t.layerTree.length : (Array.isArray(t.layers) ? t.layers.length : 0),
          updatedAt: t.updatedAt || "",
        })),
      },
      midi: {
        muted: midiMuted,
        learningKey: midiLearningKey,
        learningLabel: midiLearningLabel,
        ports: midiPorts,
        bindings: midiBindings,
        monitor: midiMonitor.slice(0, 12),
        ccValues: ccLive.slice(),
      },
      liveCode: {
        supported: ["hydra", "p5", "three"].includes(editedSnap.engineType),
        mode: editedSnap.engineType,
        name: editedSnap.name,
        code: editedSnap.code || "",
        error: editedSnap.error || "",
      },
      setList: setList.map((t, i) => {
        const scObj = t.sceneId ? store.getScene(t.sceneId) : null
        return {
          index: i,
          sceneId: t.sceneId || "",
          name: t.name,
          type: t.type,
          preset: t.preset || "",
          autoAgents: t.autoAgents || null,
          fx: t.fx || (scObj && scObj.render && scObj.render.fx) || "none",
          thumbnail: (scObj && scObj.thumbnail) || t.thumbnail || "",
          modesCount: scObj && Array.isArray(scObj.modes) ? scObj.modes.length : 0,
        }
      }),
      library: store.listScenes().map(sc => ({
        id: sc.id,
        name: sc.name,
        engineType: sc.engine.type,
        tags: sc.tags || [],
        builtin: Boolean(sc.builtin),
        fx: (sc.render && sc.render.fx) || "none",
        thumbnail: sc.thumbnail || "",
        modesCount: Array.isArray(sc.modes) ? sc.modes.length : 0,
        updatedAt: sc.updatedAt || "",
      })),
      sets: store.listSets().map(st => ({
        id: st.id,
        name: st.name,
        count: (st.tracks || st.slots || []).length,
      })),
      curatedCollections: CURATED_SHOW_COLLECTIONS,
      fxOptions: stage.deckA.postFx.options,
      fxCatalog: stage.deckA.postFx.getCatalog(),
    }
  }

  function emitState(force = false) {
    if (typeof onState !== "function") return
    const now = performance.now()
    if (force) {
      if (trailingStateTimer) { clearTimeout(trailingStateTimer); trailingStateTimer = null }
      lastStatePushTs = now
      onState(buildFullState())
      return
    }
    const elapsed = now - lastStatePushTs
    if (elapsed >= 50) {
      if (trailingStateTimer) { clearTimeout(trailingStateTimer); trailingStateTimer = null }
      lastStatePushTs = now
      onState(buildFullState())
    } else if (!trailingStateTimer) {
      trailingStateTimer = setTimeout(() => {
        trailingStateTimer = null
        lastStatePushTs = performance.now()
        onState(buildFullState())
      }, Math.max(16, 50 - elapsed))
    }
  }

  async function loadCuratedCatalogs() {
    await store.loadAll()
    const curatedManifests = []
    for (const id of Object.keys(CURATED_SHOW_COLLECTIONS)) {
      try {
        const r = await fetch(`/presets/shows/${encodeURIComponent(id)}.json`, { cache: "no-store" })
        if (r.ok) curatedManifests.push(await r.json())
      } catch {}
    }
    store.seedCuratedShows(curatedManifests)
    await loadScriptOnce("/presets/setlist.js").catch(() => {})
    if (Array.isArray(window.VJ_SETLIST)) {
      window.VJ_SETLIST.forEach((tr, i) => {
        const norm = normalizeLegacyTrackToScene(tr, i)
        if (norm) store.seedBuiltin({ ...norm, tags: Array.from(new Set([...(norm.tags || []), "base"])) })
      })
    }
  }

  function resolveTracksFromManifest(manifest) {
    if (!manifest) return []
    const rawTracks = Array.isArray(manifest.tracks) && manifest.tracks.length > 0
      ? manifest.tracks
      : (Array.isArray(manifest.slots) ? manifest.slots : [])
    const out = []
    for (let i = 0; i < rawTracks.length; i++) {
      const t = rawTracks[i]
      if (!t) continue
      const existing = t.sceneId ? store.getScene(t.sceneId) : null
      if (existing) {
        out.push(sceneToSetTrackEntry(existing, t))
      } else {
        const norm = normalizeLegacyTrackToScene(t, i)
        if (!norm) continue
        const seeded = store.seedBuiltin({ ...norm, tags: Array.from(new Set([...(norm.tags || []), manifest.id || "custom"])) })
        out.push(sceneToSetTrackEntry(seeded))
      }
    }
    return out
  }

  async function persistCurrentSetManifest() {
    if (!activeShowId) return
    const nextManifest = createSetManifest({
      ...(activeSetManifest || {}),
      id: activeShowId,
      name: activeShowName || activeShowId,
      tracks: setList.map(t => ({
        sceneId: t.sceneId,
        name: t.name,
        type: t.type,
        fx: t.fx,
        script: t.script,
        sketch: t.sketch,
        preset: t.preset,
        autoAgents: t.autoAgents,
      })),
      slots: setList.map(t => ({ sceneId: t.sceneId })),
      layerPresets: activeSetManifest?.layerPresets || [],
      masterTemplates: deepClone(masterTemplates),
    })
    activeSetManifest = await store.saveSet(nextManifest)
  }

  function makeBlankEntry(name = "Nova Cena") {
    const sc = createScene({
      id: `blank-${Date.now().toString(36)}`,
      name,
      engine: { type: "media" },
      layerTree: [],
      builtin: false,
    })
    const entry = sceneToSetTrackEntry(sc)
    entry.layerTree = []
    return entry
  }

  async function startBlankScene(opts = {}) {
    const targetDeckId = opts && opts.deck === "B" ? "B" : "A"
    const entry = makeBlankEntry(String(opts?.name || "Nova Cena"))
    const dk = stage.getDeck(targetDeckId)
    await dk.loadScene(entry)
    // Guarantee 100% empty layer tree (0 layers!)
    if (dk.layerTree && typeof dk.layerTree.setTree === "function") {
      dk.layerTree.setTree([])
    }
    stage.setEditTarget(targetDeckId)
    if (targetDeckId === "A") stage.mixer.setMix(0)
    const firstKind = opts && typeof opts.firstLayerKind === "string" ? opts.firstLayerKind : ""
    if (firstKind && dk.layerTree) {
      const created = dk.layerTree.addNode({
        kind: firstKind,
        name: firstKind === "deriva" ? "DERIVA" : firstKind === "hydra" ? "Hydra" : firstKind === "physarum" ? "Physarum" : firstKind === "p5" ? "p5.js" : firstKind === "camera" ? "Câmera" : firstKind === "text" ? "Texto" : firstKind.toUpperCase(),
      })
      if (created && created.id && typeof dk.layerTree.setSelectedNodeId === "function") {
        dk.layerTree.setSelectedNodeId(created.id)
      }
    }
    if (!opts?.silent) {
      toast(firstKind ? `CENA LIMPA + ${firstKind.toUpperCase()}` : "CENA LIMPA · PRONTA PARA CRIAR", "blue")
    }
    emitState(true)
  }

  async function loadShow(showId) {
    if (!showId || showId === "blank" || showId === "__empty__") {
      activeShowId = ""
      activeShowName = "Sem Setlist"
      activeSetManifest = createSetManifest({ id: "blank", name: "Setlist Vazio" })
      setList = []
      indexA = -1
      indexB = -1
      const blankA = makeBlankEntry("Nova Cena")
      const blankB = makeBlankEntry("Deck B · Vazio")
      await stage.deckA.loadScene(blankA)
      if (stage.deckA.layerTree) stage.deckA.layerTree.setTree([])
      await stage.deckB.loadScene(blankB)
      if (stage.deckB.layerTree) stage.deckB.layerTree.setTree([])
      stage.mixer.setMix(0)
      stage.setEditTarget("A")
      emitState(true)
      return
    }

    let manifest = store.listSets().find(s => s.id === showId) || null
    if (!manifest && showId && showId !== "base") {
      try {
        const r = await fetch(`/presets/shows/${encodeURIComponent(showId)}.json`, { cache: "no-store" })
        if (r.ok) manifest = await r.json()
      } catch {}
    }
    if (!manifest) {
      activeShowId = "base"
      activeShowName = "Catálogo Base"
      activeSetManifest = createSetManifest({ id: "base", name: "Catálogo Base" })
      setList = (window.VJ_SETLIST || []).map((t, i) => sceneToSetTrackEntry(normalizeLegacyTrackToScene(t, i)))
    } else {
      activeSetManifest = createSetManifest(manifest)
      activeShowId = activeSetManifest.id
      activeShowName = activeSetManifest.name
      setList = resolveTracksFromManifest(manifest)
      if (Array.isArray(activeSetManifest.masterTemplates) && activeSetManifest.masterTemplates.length > 0 && masterTemplates.length === 0) {
        masterTemplates = deepClone(activeSetManifest.masterTemplates)
        persistMasterTemplates()
      }
    }

    writeLocalJson("maquinario:lastShowId", activeShowId)
    writeLocalJson("maquinario:lastShowName", activeShowName)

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
    // Always hydrate latest saved scene version from store if available
    const latest = entry.sceneId ? store.getScene(entry.sceneId) : null
    const hydrated = latest ? sceneToSetTrackEntry(latest) : entry
    if (deckId === "B") {
      indexB = idx
      await stage.deckB.loadScene(hydrated)
      toast(`DECK B (PRÉVIA): ${hydrated.name}`, "purple")
    } else {
      indexA = idx
      await stage.deckA.loadScene(hydrated)
      toast(`DECK A (NO AR): ${hydrated.name}`, "blue")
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
        const myAdv = ++autoAdvanceSeq
        const entry = setList[indexB]
        const latest = entry && entry.sceneId ? store.getScene(entry.sceneId) : null
        stage.deckB.loadScene(latest ? sceneToSetTrackEntry(latest) : entry).then(() => {
          if (myAdv === autoAdvanceSeq) emitState(true)
        })
      }
    }
    emitState(true)
  }

  async function handleSaveSceneModal(p) {
    const dk = stage.getDeck(stage.editTarget)
    const curSc = getActiveDeckSceneObj(dk)
    const captured = dk.captureRenderState()
    const thumb = p.thumbnail || captureThumbnail(stage.editTarget)
    const baseName = String(p.name || (curSc && curSc.name) || dk.entry?.name || "Minha Cena").trim()
    const existingIds = new Set(store.listScenes().map(s => s.id))

    const basePayload = curSc
      ? deepClone(curSc.engine.payload)
      : { code: dk.getSnapshot().code || "" }
    if (["hydra", "p5", "three"].includes(dk.engineType) && dk.getSnapshot().code) {
      basePayload.code = dk.getSnapshot().code
    }

    let savedScene
    if (p.action === "copy" || !curSc || curSc.builtin) {
      const template = curSc
        ? cloneSceneAsCopy(curSc, baseName, existingIds)
        : createScene({
            name: baseName,
            engine: { type: dk.engineType, payload: basePayload },
          })
      savedScene = await store.saveScene({
        ...template,
        name: baseName,
        thumbnail: thumb,
        engine: { type: dk.engineType, payload: basePayload },
        render: { ...(template.render || {}), ...captured.render },
        layers: captured.layers,
        layerTree: captured.layerTree || [],
        modes: curSc && Array.isArray(curSc.modes) ? deepClone(curSc.modes) : [],
        defaultModeId: curSc ? curSc.defaultModeId || "" : "",
      })
    } else {
      savedScene = await store.saveScene({
        ...curSc,
        name: baseName,
        thumbnail: thumb,
        engine: { type: dk.engineType, payload: basePayload },
        render: { ...(curSc.render || {}), ...captured.render },
        layers: captured.layers,
        layerTree: captured.layerTree || [],
      })
    }

    // Attach updated scene reference immediately after saving so queued Cues bind to the new scene!
    if (dk.entry) {
      dk.entry.sceneId = savedScene.id
      dk.entry.name = savedScene.name
      dk.entry._scene = savedScene
    }

    const trackEntry = sceneToSetTrackEntry(savedScene)
    const dest = p.destination || "current-set"
    if (dest === "current-set") {
      const curIdx = stage.editTarget === "B" ? indexB : indexA
      const existingSlot = setList.findIndex(t => t.sceneId === savedScene.id)
      if (existingSlot >= 0) {
        setList[existingSlot] = trackEntry
      } else if (p.replaceCurrentSlot && curIdx >= 0 && curIdx < setList.length) {
        setList[curIdx] = trackEntry
      } else {
        setList.push(trackEntry)
        if (stage.editTarget === "B") indexB = setList.length - 1
        else indexA = setList.length - 1
      }
      await persistCurrentSetManifest()
    } else if (dest === "existing-set" && p.targetSetId) {
      const target = store.listSets().find(s => s.id === p.targetSetId)
      if (target) {
        const nextTracks = Array.isArray(target.tracks) ? deepClone(target.tracks) : []
        if (!nextTracks.some(t => t.sceneId === savedScene.id)) {
          nextTracks.push({ sceneId: savedScene.id, name: savedScene.name, type: savedScene.engine.type })
        }
        await store.saveSet({ ...target, tracks: nextTracks })
      }
    } else if (dest === "new-set" && p.newSetName) {
      const newSet = createSetManifest({
        name: p.newSetName,
        tracks: [{ sceneId: savedScene.id, name: savedScene.name, type: savedScene.engine.type }],
        slots: [{ sceneId: savedScene.id }],
      })
      await store.saveSet(newSet)
      if (!p.stayInCurrentSet) {
        await loadShow(newSet.id)
        toast(`NOVO SET CRIADO: ${newSet.name}`, "purple")
        return
      }
    }

    toast(`CENA SALVA: ${savedScene.name}`, "blue")
    emitState(true)
  }

  function downloadJsonFile(filename, dataObj) {
    if (typeof document === "undefined") return
    const blob = new Blob([JSON.stringify(dataObj, null, 2) + "\n"], { type: "application/json" })
    const url = URL.createObjectURL(blob)
    const a = document.createElement("a")
    a.href = url
    a.download = filename
    document.body.appendChild(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  function dispatch(action, payload = null) {
    const targetDeckId = (payload && typeof payload === "object" && payload.deck) || stage.editTarget
    const dk = stage.getDeck(targetDeckId)

    switch (action) {
      // ─── Deck A/B & Mixer ─────────────────────────────────────────────────
      case "setEditTarget":
        stage.setEditTarget(String(payload || "A"))
        emitState(true)
        break
      case "loadShow":
        loadShow(String(payload || ""))
        break
      case "startBlankScene":
        startBlankScene(payload && typeof payload === "object" ? payload : {})
        break
      case "startEmptySetlist":
        loadShow("blank")
        break
      case "loadTrack":
        if (payload && typeof payload === "object") {
          const target = payload.deck || stage.editTarget
          if (payload.focus !== false) stage.setEditTarget(target)
          autoAdvanceSeq++
          loadTrackIntoDeck(target, Number(payload.index))
        }
        break
      case "goToTrack":
        autoAdvanceSeq++
        loadTrackIntoDeck(stage.editTarget, Number(payload))
        break
      case "loadScene":
        if (payload && typeof payload === "object") {
          const target = payload.deck || stage.editTarget
          if (payload.focus !== false) stage.setEditTarget(target)
          autoAdvanceSeq++
          loadSceneByIdIntoDeck(target, String(payload.sceneId || ""))
        }
        break
      case "scenePlay":
        autoAdvanceSeq++
        loadSceneByIdIntoDeck(stage.editTarget, String(payload || ""))
        break
      case "randomScene": {
        if (!setList.length) break
        const target = (payload && payload.deck) || "B"
        const randomMode = Boolean(payload && payload.randomMode)
        const currentIdx = target === "B" ? indexB : indexA
        let pick = Math.floor(Math.random() * setList.length)
        if (setList.length > 1 && pick === currentIdx) {
          pick = (pick + 1 + Math.floor(Math.random() * (setList.length - 1))) % setList.length
        }
        autoAdvanceSeq++
        loadTrackIntoDeck(target, pick).then(() => {
          if (randomMode) {
            const targetDk = stage.getDeck(target)
            const sc = getActiveDeckSceneObj(targetDk)
            if (sc && Array.isArray(sc.modes) && sc.modes.length > 0) {
              const mode = sc.modes[Math.floor(Math.random() * sc.modes.length)]
              targetDk.applyRenderState(mode.render, mode.layers, mode.layerTree)
              targetDk.setActiveModeId(mode.id)
              toast(`🎲 DECK ${target}: ${sc.name} · CUE "${mode.name}"`, "purple")
              emitState(true)
            }
          }
        })
        break
      }
      case "setMix":
        stage.mixer.setMix(Number(payload))
        emitState(true)
        break
      case "setTransition":
        stage.mixer.setTransition(String(payload || "crossfade"))
        emitState(true)
        break
      case "setTransitionSoftness":
        stage.mixer.setSoftness(Number(payload))
        emitState(true)
        break
      case "autoFade": {
        const ms = Number((payload && payload.durationMs) || payload || 650)
        stage.autoFadeToB(ms, info => {
          if (info && info.swapped) {
            afterSwapUpdateIndices()
            toast(`AUTO-FADE → NO AR: ${stage.deckA.entry?.name || ""}`, "blue")
          } else {
            toast(`AUTO-FADE → DECK A: ${stage.deckA.entry?.name || ""}`, "blue")
            emitState(true)
          }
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

      // ─── Post-FX (Deck A/B) ───────────────────────────────────────────────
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
      case "fxStackMove":
        if (payload && typeof payload.from === "number" && typeof payload.to === "number") {
          dk.postFx.stack.move(payload.from, payload.to)
          emitState(true)
        }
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
      case "setColorFilter":
        dk.postFx.setColorFilter(typeof payload === "string" ? payload : payload?.filter || "off")
        emitState(true)
        break
      case "resetFxParams":
        dk.postFx.resetEffectParams(payload && payload.effect)
        emitState(true)
        break

      // ─── ★ Master Post-FX & Templates ─────────────────────────────────────
      case "masterSetFx": {
        const eff = typeof payload === "object" ? payload.effect : String(payload || "none")
        const append = Boolean(payload && payload.append)
        if (eff === "none") {
          stage.masterFx.stack.clear()
          stage.setMasterFxEnabled(false)
        } else {
          if (append) stage.masterFx.stack.add(eff)
          else stage.masterFx.stack.replaceSelected(eff)
          stage.setMasterFxEnabled(true)
        }
        emitState(true)
        break
      }
      case "masterFxStackRemove":
        stage.masterFx.stack.remove(Number(payload && typeof payload === "object" ? payload.index : payload))
        if (stage.masterFx.stack.snapshot().layers.length === 0) stage.setMasterFxEnabled(false)
        emitState(true)
        break
      case "masterFxStackSelect":
        stage.masterFx.stack.select(Number(payload && typeof payload === "object" ? payload.index : payload))
        emitState(true)
        break
      case "masterFxStackToggle":
        stage.masterFx.stack.toggle(Number(payload && typeof payload === "object" ? payload.index : payload))
        emitState(true)
        break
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
      case "setMasterFxColor":
      case "masterSetFxColor":
        if (payload && payload.slot && payload.hex) {
          stage.masterFx.setColor(payload.effect || null, payload.slot, payload.hex)
          emitState(true)
        }
        break
      case "masterSetColorFilter":
        stage.masterFx.setColorFilter(typeof payload === "string" ? payload : payload?.filter || "off")
        emitState(true)
        break
      case "masterResetFxParams":
        stage.masterFx.resetEffectParams(payload && payload.effect)
        emitState(true)
        break
      case "masterAllOff":
        stage.masterFx.stack.clear()
        stage.masterFx.setColorFilter("off")
        stage.setMasterFxEnabled(false)
        stage.masterLayers.setGlobalEnabled(false)
        stage.masterLayerTree.setTree([])
        activeMasterTemplateId = ""
        toast("★ MASTER: FX + CAMADAS DESLIGADOS", "red")
        emitState(true)
        break
      case "masterTemplateSave": {
        const nm = String((payload && payload.name) || "").trim() || `Template ${masterTemplates.length + 1}`
        const tpl = {
          id: `mt-${Date.now().toString(36)}`,
          name: nm,
          updatedAt: new Date().toISOString(),
          ...captureMasterState(),
        }
        masterTemplates.push(tpl)
        activeMasterTemplateId = tpl.id
        persistMasterTemplates()
        toast(`★ TEMPLATE SALVO: ${nm}`, "purple")
        emitState(true)
        break
      }
      case "masterTemplateUpdate": {
        const id = String((payload && payload.id) || activeMasterTemplateId || "")
        const idx = masterTemplates.findIndex(t => t.id === id)
        if (idx >= 0) {
          masterTemplates[idx] = {
            ...masterTemplates[idx],
            ...(payload && payload.name ? { name: String(payload.name).trim() } : {}),
            updatedAt: new Date().toISOString(),
            ...captureMasterState(),
          }
          persistMasterTemplates()
          toast(`★ TEMPLATE ATUALIZADO: ${masterTemplates[idx].name}`, "blue")
          emitState(true)
        }
        break
      }
      case "masterTemplateRecall": {
        const id = typeof payload === "string" ? payload : String(payload && payload.id || "")
        const scope = (payload && payload.scope) || "all"
        const tpl = masterTemplates.find(t => t.id === id)
        if (tpl) applyMasterTemplate(tpl, scope)
        break
      }
      case "masterTemplateDelete": {
        const id = String(payload || "")
        masterTemplates = masterTemplates.filter(t => t.id !== id)
        if (activeMasterTemplateId === id) activeMasterTemplateId = ""
        persistMasterTemplates()
        emitState(true)
        break
      }

      // ─── Scene Params, Click-to-Modulate & Signal Matrix ──────────────────
      case "setSceneParam":
        if (payload && payload.key) {
          dk.signalBus.setSceneParamValue(payload.key, payload.value)
          const prim = dk.layerTree.getPrimaryGenNode && dk.layerTree.getPrimaryGenNode()
          if (prim) dk.layerTree.setNodeSourceParam(prim.id, payload.key, payload.value)
          emitState()
        }
        break
      case "setParamMod":
        if (payload && payload.key) {
          const k = String(payload.key)
          if (payload.ltNodeId) {
            const lt = payload.ltScope === "master" ? stage.masterLayerTree : dk.layerTree
            lt.setNodeParamMod(payload.ltNodeId, k, payload)
          } else if (k.startsWith("lt:") || k.startsWith("mlt:")) {
            const parts = k.split(":")
            const isMasterKey = parts[0] === "mlt"
            const nodeId = parts[1]
            const lt = isMasterKey ? stage.masterLayerTree : dk.layerTree
            if (nodeId) lt.setNodeParamMod(nodeId, k, payload)
          } else {
            const isMasterKey = k.startsWith("mfx:")
            const bus = isMasterKey ? stage.masterSignalBus : dk.signalBus
            bus.setParamMod(k, payload)
          }
          // Auto-start Vision Sensor Camera on first click if user binds any ml_* signal!
          if (typeof payload.source === "string" && payload.source.startsWith("ml_") && stage.startVisionSensor && stage.getVisionSensorState) {
            const vs = stage.getVisionSensorState()
            if (!vs.active && !vs.starting) {
              stage.startVisionSensor().then(ok => {
                if (ok) toast("📷 CÂMERA SENSOR ML ATIVA (CONTROLANDO PARÂMETROS)", "blue")
                emitState(true)
              })
            }
          }
          emitState(true)
        }
        break
      case "signalAddRoute":
        if (payload && payload.name) {
          dk.signalBus.addRoute(payload.name, payload)
          emitState(true)
        }
        break
      case "signalUpdateRoute":
        if (payload && payload.name) {
          dk.signalBus.updateRoute(payload.name, payload.patch || payload)
          emitState(true)
        }
        break
      case "signalRemoveRoute":
        if (payload) {
          dk.signalBus.removeRoute(String(payload))
          emitState(true)
        }
        break
      case "signalReset":
        dk.signalBus.resetScope()
        emitState(true)
        break

      // ─── Unified Layers + Saved Layer Presets (`No Set` & `★ Global`) ─────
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
          // Auto-release webcam hardware if no camera layers remain anywhere!
          const anyCam = [
            ...(stage.deckA.layers.getSnapshotState().scene || []),
            ...(stage.deckB.layers.getSnapshotState().scene || []),
            ...(stage.masterLayers.getSnapshotState().global || []),
          ].some(l => l.kind === "camera")
          if (!anyCam && stage.cameraAdapter && stage.cameraAdapter.ready) {
            try { stage.cameraAdapter.stop() } catch {}
          }
          emitState(true)
        }
        break
      case "layerMove":
        if (payload && payload.id) {
          const isMaster = payload.scope === "global"
          const comp = isMaster ? stage.masterLayers : dk.layers
          comp.moveLayer(payload.id, Number(payload.delta) || 0, isMaster ? "global" : "scene")
          emitState(true)
        }
        break
      case "layerDuplicate":
        if (payload && payload.id) {
          const isMaster = payload.scope === "global"
          const comp = isMaster ? stage.masterLayers : dk.layers
          comp.duplicateLayer(payload.id, isMaster ? "global" : "scene")
          emitState(true)
        }
        break
      case "layerClear": {
        const isMaster = payload && payload.scope === "global"
        const comp = isMaster ? stage.masterLayers : dk.layers
        comp.clearLayers(isMaster ? "global" : "scene")
        const anyCam = [
          ...(stage.deckA.layers.getSnapshotState().scene || []),
          ...(stage.deckB.layers.getSnapshotState().scene || []),
          ...(stage.masterLayers.getSnapshotState().global || []),
        ].some(l => l.kind === "camera")
        if (!anyCam && stage.cameraAdapter && stage.cameraAdapter.ready) {
          try { stage.cameraAdapter.stop() } catch {}
        }
        emitState(true)
        break
      }
      case "masterClearAll": {
        stage.masterLayers.clearLayers("global")
        stage.masterLayers.setGlobalEnabled(false)
        stage.masterLayerTree.setTree([])
        stage.setMasterFxEnabled(false)
        const anyCam = [
          ...(stage.deckA.layers.getSnapshotState().scene || []),
          ...(stage.deckB.layers.getSnapshotState().scene || []),
        ].some(l => l.kind === "camera")
        if (!anyCam && stage.cameraAdapter && stage.cameraAdapter.ready) {
          try { stage.cameraAdapter.stop() } catch {}
        }
        toast("★ MASTER LIMPO (CAMADAS + FX DESLIGADOS)", "gold")
        emitState(true)
        break
      }
      case "layersSetGlobalEnabled":
        stage.masterLayers.setGlobalEnabled(Boolean(payload))
        emitState(true)
        break
      case "layersPromoteToGlobal": {
        const sceneLyrs = dk.layers.getSnapshotState().scene || []
        const list = payload && payload.layerId
          ? sceneLyrs.filter(l => l.id === payload.layerId)
          : sceneLyrs
        if (payload && payload.replace) stage.masterLayers.clearLayers("global")
        for (const l of list) {
          const copy = deepClone(l)
          delete copy.id
          stage.masterLayers.addLayer(copy, "global")
        }
        stage.masterLayers.setGlobalEnabled(true)
        toast(`★ PROMOVIDO PARA MASTER (${list.length} camadas)`, "purple")
        emitState(true)
        break
      }
      case "layerPresetSave": {
        if (!payload) break
        const targetScope = payload.targetScope === "global" ? "global" : "set"
        const sourceBank = payload.sourceBank === "global" ? "global" : "scene"
        const sourceLayers = sourceBank === "global"
          ? stage.masterLayers.getSnapshotState().global || []
          : dk.layers.getSnapshotState().scene || []
        const layersToSave = payload.layerId
          ? sourceLayers.filter(l => l.id === payload.layerId)
          : sourceLayers
        if (!layersToSave.length) {
          toast("NENHUMA CAMADA PARA SALVAR", "red")
          break
        }
        const presetName = String(payload.name || "Camadas").trim() || "Camadas"
        if (targetScope === "global") {
          store.saveGlobalLayerPreset({ name: presetName, layers: deepClone(layersToSave) }).then(() => {
            toast(`★ CAMADAS SALVAS GLOBAL: ${presetName}`, "purple")
            emitState(true)
          })
        } else {
          if (!activeSetManifest) activeSetManifest = createSetManifest({ id: activeShowId || "custom", name: activeShowName || "Set" })
          if (!Array.isArray(activeSetManifest.layerPresets)) activeSetManifest.layerPresets = []
          activeSetManifest.layerPresets.unshift({
            id: `slp-${Date.now().toString(36)}`,
            name: presetName,
            scope: "set",
            updatedAt: new Date().toISOString(),
            layers: deepClone(layersToSave),
          })
          persistCurrentSetManifest().then(() => {
            toast(`CAMADAS SALVAS NO SET: ${presetName}`, "blue")
            emitState(true)
          })
        }
        break
      }
      case "layerPresetApply": {
        if (!payload || !payload.id) break
        const isGlobalPreset = payload.presetScope === "global"
        const preset = isGlobalPreset
          ? store.listGlobalLayerPresets().find(p => p.id === payload.id)
          : (activeSetManifest?.layerPresets || []).find(p => p.id === payload.id)
        if (!preset || !Array.isArray(preset.layers)) break
        const targetBank = payload.targetBank === "global" ? "global" : "scene"
        const comp = targetBank === "global" ? stage.masterLayers : dk.layers
        if (payload.mode === "replace") comp.clearLayers(targetBank)
        for (const l of preset.layers) {
          const copy = deepClone(l)
          delete copy.id
          comp.addLayer(copy, targetBank)
        }
        if (targetBank === "global") stage.masterLayers.setGlobalEnabled(true)
        toast(`CAMADAS APLICADAS: ${preset.name}`, "blue")
        emitState(true)
        break
      }
      case "layerPresetDelete": {
        if (!payload || !payload.id) break
        if (payload.presetScope === "global") {
          store.deleteGlobalLayerPreset(payload.id).then(() => emitState(true))
        } else if (activeSetManifest && Array.isArray(activeSetManifest.layerPresets)) {
          activeSetManifest.layerPresets = activeSetManifest.layerPresets.filter(p => p.id !== payload.id)
          persistCurrentSetManifest().then(() => emitState(true))
        }
        break
      }
      // ─── Unified Layer Tree v2 API (Deck A/B + ★ Master) ──────────────────
      case "ltMigrateActive":
        dk.migrateActiveToLayerTree()
        emitState(true)
        break
      case "ltSelectNode": {
        const lt = payload?.scope === "master" ? stage.masterLayerTree : dk.layerTree
        lt.setSelectedNodeId(payload?.id || "root")
        emitState(true)
        break
      }
      case "ltAddNode": {
        const isMaster = payload?.scope === "master"
        const lt = isMaster ? stage.masterLayerTree : dk.layerTree
        const created = lt.addNode(payload?.node || payload, payload?.parentId || null, payload?.index ?? null)
        if (created) toast(`+ CAMADA ${isMaster ? "★ MASTER" : `DECK ${dk.id}`}: ${created.name}`, "purple")
        emitState(true)
        break
      }
      case "ltAddCatalogScene": {
        const sc = store.getScene(String(payload?.sceneId || ""))
        if (!sc) break
        const isMaster = payload?.scope === "master"
        const lt = isMaster ? stage.masterLayerTree : dk.layerTree
        const engType = String(sc.engine?.type || "hydra").toLowerCase()
        const p = sc.engine?.payload || {}
        const created = lt.addNode({
          kind: ["hydra", "physarum", "p5", "three"].includes(engType) ? engType : "hydra",
          name: sc.name,
          blendMode: lt.tree.length > 0 ? "screen" : "normal",
          opacity: 1.0,
          source: {
            code: p.code || "",
            sketch: p.sketch || p.script || "",
            preset: p.preset || "",
            autoAgents: p.autoAgents || "",
            scriptPath: p.scriptPath || "",
            sourceName: sc.name,
          },
          sourceParams: sc.render?.sceneParams ? deepClone(sc.render.sceneParams) : {},
        }, payload?.parentId || null, payload?.index ?? null)
        if (created) toast(`+ CAMADA (${engType.toUpperCase()}): ${sc.name}`, "purple")
        emitState(true)
        break
      }
      case "ltUpdateNode": {
        const isMaster = payload?.scope === "master"
        const lt = isMaster ? stage.masterLayerTree : dk.layerTree
        if (payload?.id) lt.updateNode(payload.id, payload.patch || {})
        emitState(true)
        break
      }
      case "ltRemoveNode": {
        const isMaster = payload?.scope === "master"
        const lt = isMaster ? stage.masterLayerTree : dk.layerTree
        if (payload?.id) lt.removeNode(payload.id)
        emitState(true)
        break
      }
      case "ltDuplicateNode": {
        const isMaster = payload?.scope === "master"
        const lt = isMaster ? stage.masterLayerTree : dk.layerTree
        if (payload?.id) lt.duplicateNode(payload.id)
        emitState(true)
        break
      }
      case "ltMoveNode": {
        const isMaster = payload?.scope === "master"
        const lt = isMaster ? stage.masterLayerTree : dk.layerTree
        if (payload?.id) {
          if (payload.anchorId) {
            lt.moveRelative(payload.id, payload.anchorId, payload.position || "before")
          } else if (typeof payload.delta === "number" && payload.delta !== 0) {
            lt.moveByDelta(payload.id, payload.delta)
          } else {
            lt.moveNode(payload.id, payload.targetParentId || null, payload.targetIndex ?? null)
          }
        }
        emitState(true)
        break
      }
      case "ltWrapGroup": {
        const isMaster = payload?.scope === "master"
        const lt = isMaster ? stage.masterLayerTree : dk.layerTree
        lt.wrapInGroup(payload?.nodeIds || [], payload?.name || "Novo Grupo")
        toast(`📁 GRUPO CRIADO`, "blue")
        emitState(true)
        break
      }
      case "ltUngroup": {
        const lt = payload?.scope === "master" ? stage.masterLayerTree : dk.layerTree
        if (payload?.id) lt.ungroup(payload.id)
        emitState(true)
        break
      }
      case "ltSetNodeFx": {
        const lt = payload?.scope === "master" ? stage.masterLayerTree : dk.layerTree
        if (payload?.id) lt.setNodeFx(payload.id, payload.effect || "none", Boolean(payload.append))
        emitState(true)
        break
      }
      case "ltFxStackAction": {
        const lt = payload?.scope === "master" ? stage.masterLayerTree : dk.layerTree
        if (payload?.id && payload?.action) lt.setNodeFxStackAction(payload.id, payload.action, payload.index ?? 0)
        emitState(true)
        break
      }
      case "ltSetNodeColorFilter": {
        const lt = payload?.scope === "master" ? stage.masterLayerTree : dk.layerTree
        if (payload?.id) lt.setNodeColorFilter(payload.id, payload.filter || "off")
        emitState(true)
        break
      }
      case "ltResetNodeFx": {
        const lt = payload?.scope === "master" ? stage.masterLayerTree : dk.layerTree
        if (payload?.id) lt.resetNodeFx(payload.id)
        emitState(true)
        break
      }
      case "ltSetNodeFxParam": {
        const lt = payload?.scope === "master" ? stage.masterLayerTree : dk.layerTree
        if (payload?.id && payload?.key) lt.setNodeFxParam(payload.id, payload.key, payload.value)
        emitState()
        break
      }
      case "ltSetNodeFxColor": {
        const lt = payload?.scope === "master" ? stage.masterLayerTree : dk.layerTree
        if (payload?.id && payload?.slot && payload?.hex) {
          lt.setNodeFxColor(payload.id, payload.effect || null, payload.slot, payload.hex)
        }
        emitState(true)
        break
      }
      case "ltSetNodeSourceParam": {
        const lt = payload?.scope === "master" ? stage.masterLayerTree : dk.layerTree
        if (payload?.id && payload?.key) lt.setNodeSourceParam(payload.id, payload.key, payload.value)
        emitState()
        break
      }
      case "ltDerivaAction": {
        const lt = payload?.scope === "master"
          ? stage.masterLayerTree
          : (payload?.deck ? stage.getDeck(payload.deck).layerTree : dk.layerTree)
        if (payload?.id && payload?.action && typeof lt.derivaAction === "function") {
          lt.derivaAction(payload.id, payload.action, payload.data ?? payload.payload ?? null)
        }
        if (payload?.action !== "pointer") emitState(true)
        break
      }
      case "ltSetNodeLiveCode": {
        const lt = payload?.scope === "master" ? stage.masterLayerTree : dk.layerTree
        if (payload?.id) {
          lt.setNodeLiveCode(payload.id, payload.code || "")
          toast("LIVE CODE APLICADO NA CAMADA", "blue")
        }
        emitState(true)
        break
      }
      case "ltSetNodeCC": {
        const lt = payload?.scope === "master" ? stage.masterLayerTree : dk.layerTree
        if (payload?.id) lt.setNodeCC(payload.id, Number(payload.cc), Number(payload.value ?? 0))
        emitState()
        break
      }
      case "ltWakeNodeCCs": {
        const lt = payload?.scope === "master" ? stage.masterLayerTree : dk.layerTree
        if (payload?.id) lt.wakeNodeCCs(payload.id)
        emitState(true)
        break
      }
      case "ltResetNodeCCs": {
        const lt = payload?.scope === "master" ? stage.masterLayerTree : dk.layerTree
        if (payload?.id) lt.resetNodeCCs(payload.id)
        emitState(true)
        break
      }
      case "ltSetNodeParamMod": {
        const lt = payload?.scope === "master" ? stage.masterLayerTree : dk.layerTree
        if (payload?.id && payload?.key) lt.setNodeParamMod(payload.id, payload.key, payload.mod || payload)
        emitState(true)
        break
      }
      case "ltPromoteToMaster": {
        function findRec(list, id) {
          for (const n of list || []) {
            if (n.id === id) return n
            if (n.kind === "group" && Array.isArray(n.children)) {
              const h = findRec(n.children, id)
              if (h) return h
            }
          }
          return null
        }
        function stripIds(node) {
          const c = deepClone(node)
          delete c.id
          if (c.kind === "group" && Array.isArray(c.children)) {
            c.children = c.children.map(stripIds)
          }
          return c
        }
        const hit = findRec(dk.layerTree.tree, payload?.id)
        if (hit) {
          stage.masterLayerTree.addNode(stripIds(hit))
          toast(`★ CAMADA PROMOVIDA PARA MASTER: ${hit.name}`, "purple")
          emitState(true)
        }
        break
      }
      case "ltClearTree": {
        const lt = payload?.scope === "master" ? stage.masterLayerTree : dk.layerTree
        lt.setTree([])
        emitState(true)
        break
      }
      case "mediaRefreshAssets":
        refreshMediaAssets()
        break
      case "cameraRefreshDevices":
        refreshCameraDevices()
        break
      case "cameraSelectDevice":
        activeCameraDeviceId = String(payload || "")
        if (stage.cameraAdapter) {
          stage.cameraAdapter.start(activeCameraDeviceId || undefined).then(ok => {
            if (ok) {
              refreshCameraDevices()
              toast(`CÂMERA ATIVA: ${stage.cameraAdapter.status || "ok"}`, "blue")
            } else {
              toast(`ERRO NA CÂMERA: ${stage.cameraAdapter.status || "verifique permissão"}`, "red")
            }
            emitState(true)
          }).catch(err => {
            toast(`ERRO NA CÂMERA: ${err?.message || err}`, "red")
            emitState(true)
          })
        }
        emitState(true)
        break
      case "cameraStop":
        if (stage.cameraAdapter && typeof stage.cameraAdapter.stop === "function") {
          stage.cameraAdapter.stop()
          toast("CÂMERA DESLIGADA", "gold")
          emitState(true)
        }
        break
      case "cameraSetMl":
        if (stage.cameraAdapter && typeof stage.cameraAdapter.setMlConfig === "function") {
          stage.cameraAdapter.setMlConfig(payload || {})
          emitState(true)
        }
        break
      case "visionMLSetBoost":
        if (stage.visionML) {
          stage.visionML.setBoostLight(Boolean(payload))
          emitState(true)
        }
        break
      case "visionSensorStart":
        if (stage.startVisionSensor) {
          const devId = payload && typeof payload === "object" ? payload.deviceId : payload
          stage.startVisionSensor(devId !== undefined ? String(devId || "") : undefined).then(ok => {
            if (ok) {
              const vs = stage.getVisionSensorState()
              toast(vs.usingDedicated ? "📷 2ª CÂMERA DEDICADA AO SENSOR ML ATIVA" : "📷 CÂMERA SENSOR ML ATIVA (COMPARTILHADA)", "blue")
            } else {
              toast("NÃO FOI POSSÍVEL ABRIR A CÂMERA SENSOR ML", "red")
            }
            emitState(true)
          })
          emitState(true)
        }
        break
      case "visionSensorStop":
        if (stage.stopVisionSensor) {
          stage.stopVisionSensor()
          toast("SENSOR ML DESLIGADO", "gold")
          emitState(true)
        }
        break
      case "visionSensorMonitor":
        if (stage.setVisionSensorMonitor) {
          const mode = stage.setVisionSensorMonitor(payload)
          if (mode === "all" && stage.startVisionSensor && stage.getVisionSensorState) {
            const vs = stage.getVisionSensorState()
            if (!vs.active && !vs.starting) {
              stage.startVisionSensor().then(() => emitState(true))
            }
          }
          emitState(true)
        }
        break
      case "visionMLRetryModels":
        if (stage.visionML && typeof stage.visionML.retryFailedModels === "function") {
          stage.visionML.retryFailedModels()
          toast("↻ RECARREGANDO MODELOS ML…", "blue")
          emitState(true)
        }
        break
      case "visionHudSet":
        if (stage.setVisionHud) {
          stage.setVisionHud(payload || {})
          // If user enabled a HUD preview mode and camera isn't open yet, auto-start sensor camera!
          if (payload && payload.mode && payload.mode !== "off" && stage.startVisionSensor && stage.getVisionSensorState) {
            const vs = stage.getVisionSensorState()
            if (!vs.active && !vs.starting) {
              stage.startVisionSensor().then(() => emitState(true))
            }
          }
          emitState(true)
        }
        break

      // ─── AudioHub 5-Band FFT + Mesa de Som Focusrite ──────────────────────
      case "audioToggle":
        if (stage.audioHub.enabled) {
          stage.audioHub.setMuted(!stage.audioHub.muted)
          emitState(true)
        } else {
          stage.audioHub.enable().then(ok => {
            if (ok) toast("ÁUDIO ATIVO (5 BANDAS FFT + MESA)", "blue")
            else toast("NÃO FOI POSSÍVEL ABRIR O MICROFONE / MESA", "red")
            emitState(true)
          })
        }
        break
      case "audioMute":
        stage.audioHub.setMuted(Boolean(payload))
        emitState(true)
        break
      case "audioSetGain":
        stage.audioHub.setInputGain(Number(payload))
        emitState()
        break
      case "audioSelectDevice":
        stage.audioHub.selectDevice(String(payload || "")).then(() => emitState(true))
        break
      case "audioSetProfile":
        stage.audioHub.applyProfile(String(payload || "mic"))
        emitState(true)
        break
      case "audioSetChannel":
        stage.audioHub.setChannelMode(String(payload || "stereo"))
        emitState(true)
        break
      case "audioSetPad":
        stage.audioHub.setPadDb(Number(payload) || 0)
        emitState(true)
        break
      case "audioSetHpf":
        stage.audioHub.setHpfHz(Number(payload) || 0)
        emitState(true)
        break
      case "audioSetGate":
        stage.audioHub.setNoiseGate(Number(payload) || 0)
        emitState()
        break
      case "audioSetAutoLevel":
        stage.audioHub.setAutoLevel(Boolean(payload))
        emitState(true)
        break
      case "audioCalibrateNoise":
        stage.audioHub.calibrateNoiseFloor(2000).then(() => {
          toast("NOISE GATE CALIBRADO AUTOMATICAMENTE", "blue")
          emitState(true)
        })
        emitState(true)
        break
      case "audioRefreshDevices":
        stage.audioHub.refreshDevices().then(() => emitState(true))
        break

      // ─── Virtual MIDI + Per-Deck Legacy `_cc()` + Hardware MIDI Learn ─────
      case "scriptCCSet":
        if (payload && typeof payload === "object") {
          dk.setDeckCC(Number(payload.cc), Number(payload.value ?? 0))
          emitState()
        }
        break
      case "scriptCCWake":
        dk.wakeScriptCCs()
        toast(`⚡ DECK ${dk.id}: CONTROLES DO SCRIPT ATIVADOS`, "purple")
        emitState(true)
        break
      case "scriptCCReset":
        dk.resetScriptCCs()
        toast(`↺ DECK ${dk.id}: CONTROLES DO SCRIPT ZERADOS`, "blue")
        emitState(true)
        break
      case "virtualMidiCC":
        if (payload && typeof payload === "object") {
          const val127 = Number(payload.value ?? 64)
          const ccNum = Number(payload.cc ?? 0)
          dk.setDeckCC(ccNum, val127)
          handleIncomingMidiCC(1, ccNum, val127, "Virtual MIDI", true)
          if (payload.targetKey) applyParamByTargetKey(payload.targetKey, val127 / 127, payload.deck)
        }
        break
      case "virtualMidiBatch":
        if (Array.isArray(payload)) {
          for (const item of payload) {
            if (!item) continue
            const v127 = Number(item.value ?? 64)
            const ccNum = Number(item.cc ?? 0)
            const tdk = stage.getDeck(item.deck || stage.editTarget)
            tdk.setDeckCC(ccNum, v127)
            handleIncomingMidiCC(1, ccNum, v127, "Virtual MIDI", true)
            if (item.targetKey) applyParamByTargetKey(item.targetKey, v127 / 127, item.deck)
          }
          emitState()
        }
        break
      case "hardwareMidiCC":
        if (payload && typeof payload === "object") {
          handleIncomingMidiCC(
            Number(payload.channel || 1),
            Number(payload.cc || 0),
            Number(payload.value || 0),
            String(payload.source || "Rust MIDI"),
            false
          )
        }
        break
      case "midiLearnStart":
        if (payload && payload.targetKey) {
          midiLearningKey = String(payload.targetKey)
          midiLearningLabel = String(payload.label || payload.targetKey)
          toast(`MIDI LEARN: MOVA UM KNOB PARA "${midiLearningLabel}"`, "purple")
          emitState(true)
        }
        break
      case "midiLearnCancel":
        midiLearningKey = ""
        midiLearningLabel = ""
        emitState(true)
        break
      case "midiUnbind":
        midiBindings = midiBindings.filter(b => b.id !== payload && b.targetKey !== payload)
        persistMidiBindings()
        emitState(true)
        break
      case "midiClearAll":
        midiBindings = []
        persistMidiBindings()
        toast("TODOS OS MAPEAMENTOS MIDI HARDWARE ZERADOS (VIRTUAL INTACTO)", "red")
        emitState(true)
        break
      case "midiSetMuted":
        midiMuted = Boolean(payload)
        emitState(true)
        break
      case "midiRefreshPorts":
        initWebMidi()
        break

      // ─── Scenes, Sets, Cues/Modes, Save Modal, Live Code ──────────────────
      case "sceneSaveModal":
        if (payload && typeof payload === "object") enqueuePersist(() => handleSaveSceneModal(payload))
        break
      case "sceneSave":
        enqueuePersist(() => handleSaveSceneModal({ action: "overwrite", destination: "current-set" }))
        break
      case "sceneSaveCopy":
        enqueuePersist(() => handleSaveSceneModal({
          action: "copy",
          name: payload && payload.name,
          destination: "current-set",
          replaceCurrentSlot: false,
        }))
        break
      case "sceneCreate": {
        const engType = String((payload && payload.engineType) || "hydra").toLowerCase()
        const engLabels = {
          hydra: "HYDRA",
          physarum: "PHYSARUM",
          p5: "P5.JS",
          three: "3D",
          deriva: "DERIVA",
          camera: "CÂMERA",
          media: "CAMADAS",
        }
        const existingIds = new Set(store.listScenes().map(s => s.id))
        let baseName = String((payload && payload.name) || "").trim()
        if (!baseName) {
          const prefix = engLabels[engType] || engType.toUpperCase()
          let n = 1
          while (existingIds.has(slugifyId(`${prefix}-${String(n).padStart(2, "0")}`))) n++
          baseName = `${prefix} ${String(n).padStart(2, "0")}`
        }
        let candidateId = slugifyId(baseName, `${engType}-scene`)
        let suffix = 2
        while (existingIds.has(candidateId)) candidateId = `${slugifyId(baseName, engType)}-${suffix++}`

        const sc = createScene({
          id: candidateId,
          name: baseName,
          engine: { type: engType },
          builtin: false,
        })
        store.saveScene(sc).then(saved => {
          const entry = sceneToSetTrackEntry(saved)
          const addToSet = !(payload && payload.addToSet === false)
          if (addToSet) {
            setList.push(entry)
            const newIdx = setList.length - 1
            if (stage.editTarget === "B") indexB = newIdx
            else indexA = newIdx
            persistCurrentSetManifest()
          }
          loadSceneByIdIntoDeck(stage.editTarget, saved.id)
          toast(`+ NOVA CENA (${engLabels[engType] || engType.toUpperCase()}): ${saved.name}`, "purple")
        })
        break
      }
      case "sceneDelete": {
        const id = String(payload || "")
        if (!id) break
        store.deleteScene(id).then(() => {
          toast("CENA REMOVIDA DA BIBLIOTECA", "red")
          emitState(true)
        })
        break
      }
      case "sceneImport": {
        if (!payload || typeof payload !== "object") break
        const sc = createScene({ ...payload, builtin: false })
        store.saveScene(sc).then(saved => {
          toast(`CENA IMPORTADA: ${saved.name}`, "purple")
          emitState(true)
        })
        break
      }
      case "sceneExport": {
        const sc = payload ? store.getScene(String(payload)) : getActiveDeckSceneObj(dk)
        if (sc) {
          downloadJsonFile(`${sc.id}.json`, sc)
          toast(`EXPORTADO: ${sc.id}.json`, "blue")
        }
        break
      }
      case "reloadLibraryFromDisk":
        loadCuratedCatalogs().then(() => emitState(true))
        break
      case "setAddScene": {
        const sc = store.getScene(String(payload || ""))
        if (!sc) break
        setList.push(sceneToSetTrackEntry(sc))
        persistCurrentSetManifest().then(() => {
          toast(`+ SET: ${sc.name}`, "blue")
          emitState(true)
        })
        break
      }
      case "setRemoveSlot": {
        const idx = Number(payload)
        if (!Number.isInteger(idx) || idx < 0 || idx >= setList.length || setList.length <= 1) break
        setList.splice(idx, 1)
        if (indexA >= setList.length) indexA = setList.length - 1
        if (indexB >= setList.length) indexB = Math.max(0, setList.length - 1)
        persistCurrentSetManifest().then(() => emitState(true))
        break
      }
      case "setMoveSlot": {
        const from = Number(payload && payload.from)
        const to = Number(payload && payload.to)
        if (from < 0 || from >= setList.length || to < 0 || to >= setList.length || from === to) break
        const [item] = setList.splice(from, 1)
        setList.splice(to, 0, item)
        persistCurrentSetManifest().then(() => emitState(true))
        break
      }
      case "setSave": {
        const nm = String((payload && payload.name) || activeShowName || "Novo Set").trim()
        const id = slugifyId(nm, "custom-set")
        activeShowId = id
        activeShowName = nm
        persistCurrentSetManifest().then(() => {
          toast(`SET SALVO: ${nm}`, "blue")
          emitState(true)
        })
        break
      }
      case "setCreateCleanCopy": {
        const nm = String((payload && payload.name) || `${activeShowName} · Limpo`).trim()
        const cleanSet = createSetManifest({
          name: nm,
          config: { manualSaveOnly: true },
          tracks: setList.map(t => ({ sceneId: t.sceneId, name: t.name, type: t.type, fx: "none" })),
        })
        store.saveSet(cleanSet).then(saved => loadShow(saved.id))
        break
      }
      case "exportShow": {
        const bundle = {
          ...(activeSetManifest || createSetManifest({ id: activeShowId, name: activeShowName })),
          tracks: setList.map(t => ({ sceneId: t.sceneId, name: t.name, type: t.type })),
          scenes: setList.map(t => (t.sceneId ? store.getScene(t.sceneId) : null)).filter(Boolean),
        }
        downloadJsonFile(`${activeShowId || "set"}-pack.json`, bundle)
        toast(`PACOTE EXPORTADO: ${activeShowId}.json`, "blue")
        break
      }

      // ─── Scene Modes / Cues (per Scene, with Default Mode + Layer Tree!) ──
      case "sceneModeSave": {
        const cap = dk.captureRenderState()
        const rawName = String((payload && payload.name) || "").trim()
        enqueuePersist(async () => {
          const sc = getActiveDeckSceneObj(dk)
          if (!sc) return
          const nm = rawName || `Modo ${(sc.modes?.length || 0) + 1}`
          const mode = {
            id: `mode-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
            name: nm,
            updatedAt: new Date().toISOString(),
            render: cap.render,
            layers: cap.layers,
            layerTree: cap.layerTree || [],
          }
          const nextModes = [...(sc.modes || []), mode]
          const saved = await store.saveScene({ ...sc, modes: nextModes })
          if (dk.entry) dk.entry._scene = saved
          dk.setActiveModeId(mode.id)
          toast(`CUE SALVO: ${nm}`, "purple")
          emitState(true)
        })
        break
      }
      case "sceneModeUpdate": {
        const cap = dk.captureRenderState()
        const targetId = String((payload && payload.id) || dk.activeModeId || "")
        const nextName = payload && payload.name ? String(payload.name).trim() : ""
        enqueuePersist(async () => {
          const sc = getActiveDeckSceneObj(dk)
          if (!sc || !targetId) return
          const nextModes = (sc.modes || []).map(m =>
            m.id === targetId
              ? {
                  ...m,
                  ...(nextName ? { name: nextName } : {}),
                  updatedAt: new Date().toISOString(),
                  render: cap.render,
                  layers: cap.layers,
                  layerTree: cap.layerTree || [],
                }
              : m
          )
          const saved = await store.saveScene({ ...sc, modes: nextModes })
          if (dk.entry) dk.entry._scene = saved
          toast("CUE ATUALIZADO", "blue")
          emitState(true)
        })
        break
      }
      case "sceneModeRecall": {
        const sc = getActiveDeckSceneObj(dk)
        const id = String(typeof payload === "string" ? payload : payload && payload.id || "")
        const mode = sc && Array.isArray(sc.modes) ? sc.modes.find(m => m.id === id) : null
        if (!mode) break
        dk.applyRenderState(mode.render, mode.layers, mode.layerTree)
        dk.setActiveModeId(mode.id)
        toast(`CUE DECK ${dk.id}: ${mode.name}`, "purple")
        emitState(true)
        break
      }
      case "sceneModeDelete": {
        const id = String(payload || "")
        if (!id) break
        enqueuePersist(async () => {
          const sc = getActiveDeckSceneObj(dk)
          if (!sc) return
          const nextModes = (sc.modes || []).filter(m => m.id !== id)
          const nextDef = sc.defaultModeId === id ? "" : sc.defaultModeId
          const saved = await store.saveScene({ ...sc, modes: nextModes, defaultModeId: nextDef })
          if (dk.entry) dk.entry._scene = saved
          if (dk.activeModeId === id) dk.setActiveModeId("")
          emitState(true)
        })
        break
      }
      case "sceneModeSetDefault": {
        const id = String(payload || "")
        enqueuePersist(async () => {
          const sc = getActiveDeckSceneObj(dk)
          if (!sc) return
          const nextDef = sc.defaultModeId === id ? "" : id
          const saved = await store.saveScene({ ...sc, defaultModeId: nextDef })
          if (dk.entry) dk.entry._scene = saved
          toast(nextDef ? "CUE DEFINIDO COMO PADRÃO DA CENA" : "CUE PADRÃO REMOVIDO", "blue")
          emitState(true)
        })
        break
      }

      // ─── Live Code Hot-Reload ─────────────────────────────────────────────
      case "liveCodeApply": {
        const codeStr = typeof payload === "string" ? payload : String(payload && payload.code || "")
        const res = dk.applyLiveCode(codeStr)
        if (res.ok) toast(`LIVE CODE APLICADO NO DECK ${dk.id}`, "blue")
        else toast(`ERRO NO LIVE CODE: ${res.error}`, "red")
        emitState(true)
        break
      }

      // ─── Stage Master Controls & BPM ──────────────────────────────────────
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

  let renderClockPaused = false

  function loop(now) {
    rafId = requestAnimationFrame(loop)
    if (renderClockPaused) {
      lastFrameTs = now
      return
    }
    const dt = Math.min(100, Math.max(1, now - lastFrameTs))
    lastFrameTs = now
    stage.step(dt)
    if (now - lastPvwBlitTs >= 33) {
      lastPvwBlitTs = now
      if (deckACanvas) blitDeckAToPreview()
      if (pvwCanvas) blitDeckBToPreview()
    }
    emitState(false)
  }

  function setRenderClockPaused(paused) {
    renderClockPaused = Boolean(paused)
    if (!renderClockPaused) lastFrameTs = performance.now()
  }

  function stepDeterministicFrame(dtMs) {
    const dt = Math.max(1, Math.min(100, Number(dtMs) || 16.6667))
    stage.step(dt)
  }

  function readCaptureFrame(sourceId = "pgm", outW = stage.width, outH = stage.height) {
    return stage.readCaptureFrame(sourceId, outW, outH)
  }

  function getCaptureSourceCanvas(sourceId = "pgm") {
    if (sourceId === "deckA" && deckACanvas) {
      blitDeckAToPreview()
      return deckACanvas
    }
    if (sourceId === "deckB" && pvwCanvas) {
      blitDeckBToPreview()
      return pvwCanvas
    }
    return pgmCanvas
  }

  await loadCuratedCatalogs()
  await loadShow(initialShow)
  refreshMediaAssets()
  refreshCameraDevices()
  initWebMidi()
  lastFrameTs = performance.now()
  rafId = requestAnimationFrame(loop)

  const handle = {
    stage,
    store,
    dispatch,
    flushPersistence: () => persistQueue,
    refreshMediaAssets,
    getState: buildFullState,
    captureThumbnail,
    loadTrackIntoDeck,
    loadSceneByIdIntoDeck,
    loadShow,
    setRenderClockPaused,
    stepDeterministicFrame,
    getCaptureSourceCanvas,
    readCaptureFrame,
    dispose() {
      cancelAnimationFrame(rafId)
      if (trailingStateTimer) clearTimeout(trailingStateTimer)
      stage.dispose()
    },
  }
  if (typeof window !== "undefined") {
    window.__MAQUINARIO__ = handle
  }
  return handle
}

export { createPostFxRunner, ALL_POSTFX_OPTIONS, COLOR_FILTER_OPTIONS } from "./decks/postfx-runner.js"
export { createFboPool } from "./decks/fbo-pool.js"
export { createLayerTreeEngine } from "./decks/layer-tree-engine.js"
export {
  createDerivaRunner,
  DERIVA_MODES,
  DERIVA_MASKS,
  DERIVA_MORPH_SHAPES,
  DERIVA_GIF_MASK_CATS,
  DERIVA_CURATED_GIF_MASKS,
  DERIVA_BORDER_MODES,
  DERIVA_EDGE_DRIFTS,
  DERIVA_MASK_PATHS,
  DERIVA_EXTRA_MASK_KINDS,
  PERSONA_STYLES,
  PERSONA_BODY_TYPES,
  PERSONA_MOVE_MODES,
  DERIVA_SEEDS,
  DERIVA_SLOT_KINDS,
  DERIVA_WRAP_MODES,
  DERIVA_MOUSE_MODES,
  DERIVA_TINT_MODES,
  DERIVA_PRESETS,
  DEFAULT_DERIVA_CONFIG,
  DERIVA_PARAM_DEFS,
  makeDerivaSlotId,
  normalizeDerivaSlot,
  makeDefaultSourceSlots,
  makeExtraMaskId,
  normalizeExtraMask,
  normalizeDerivaConfig,
} from "./decks/deriva-runner.js"
export { createDerivaPersonaEngine, solve2BoneIK, evaluatePersonaPose } from "./core/deriva-persona-engine.js"
export {
  LAYER_TREE_SCHEMA_VERSION,
  GENERATIVE_LAYER_KINDS,
  LAYER_TREE_BLEND_MODES,
  HYDRA_MODULATE_MODES,
  normalizeLayerNode,
  normalizeLayerTree,
  dedupeTreeIds,
  hasActiveColorGrading,
  migrateLegacySceneToLayerTree,
  findNodeById,
  updateNodeInTree,
  removeNodeFromTree,
  insertNodeInTree,
  moveNodeInTree,
  moveNodeRelative,
  moveNodeByDelta,
  wrapNodesInGroup,
  ungroupNode,
  countGenerativeNodes,
  hasAnySoloInTree,
  subtreeHasActiveSolo,
  groupHasVisibleRenderableContent,
} from "./core/layer-tree-schema.js"
export { createScene } from "./core/scene-schema.js"
export {
  createRenderExporter,
  detectWebRenderCapabilities,
  computeBpmLoopDuration,
  resolveRenderDimensions,
  buildStoreZip,
  RENDER_SOURCES,
  RENDER_RESOLUTIONS,
  RENDER_FORMATS,
  RENDER_PRESETS,
  DEFAULT_RENDER_CONFIG,
} from "./core/render-exporter.js"
