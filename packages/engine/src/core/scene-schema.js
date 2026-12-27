// ═══════════════════════════════════════════════════════════════════════════
// src/core/scene-schema.js
//
// Contrato canônico de Dados do Apofenia:
//   - Scene v1 (unidade atômica reutilizável entre múltiplos VJ sets):
//       salva motor + payload, Post-FX/cor/escala, perfil musical de áudio,
//       rotas SignalBus, bindings MIDI + defaults Virtual MIDI e tipografia.
//       Separa RIG (hardware local) de SCENE (identidade artística portátil).
//   - Set v1 (montagem/show): referencia cenas da Biblioteca por `sceneId`
//       + ordem de slots + overrides opcionais + cues.
//   - Retrocompatibilidade 100% com faixas legadas (`scenes/setlist.js` e
//       `shows/pelicula-19dez.json`).
// ═══════════════════════════════════════════════════════════════════════════

import { createDefaultEnginePayload, getEngineMeta } from "./engine-registry.js"

export const SCENE_SCHEMA_VERSION = 1
export const SET_SCHEMA_VERSION = 1

export function slugifyId(input, fallback = "scene") {
  const cleaned = String(input || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 56)
  return cleaned || fallback
}

export function createScene(input = {}) {
  const engineType = String(
    (input.engine && input.engine.type) || input.engineType || input.type || "hydra"
  ).toLowerCase()
  const meta = getEngineMeta(engineType)
  const name = String(input.name || `NOVA ${meta.shortLabel}`).trim() || `NOVA ${meta.shortLabel}`
  const id = slugifyId(input.id || name, `${meta.id}-scene`)
  const rawPayload =
    (input.engine && input.engine.payload && typeof input.engine.payload === "object"
      ? input.engine.payload
      : input.payload) || createDefaultEnginePayload(meta.id)

  const renderIn = input.render && typeof input.render === "object" ? input.render : {}
  const audioIn = input.audio && typeof input.audio === "object" ? input.audio : {}
  const midiIn = input.midi && typeof input.midi === "object" ? input.midi : {}
  const overlaysIn = input.overlays && typeof input.overlays === "object" ? input.overlays : {}
  // Camadas GPU unificadas da cena (com migração retrocompatível de cenas `media` legadas)
  const rawLayers = Array.isArray(input.layers)
    ? input.layers
    : (meta.id === "media" && Array.isArray(rawPayload?.layers) ? rawPayload.layers : [])

  // Modos / Templates salvos dentro da própria cena (presets rápidos de parâmetros + Post-FX + camadas)
  const rawModes = Array.isArray(input.modes)
    ? input.modes
        .filter(m => m && typeof m === "object")
        .map((m, idx) => ({
          id: String(m.id || `mode-${idx + 1}`),
          name: String(m.name || `Modo ${idx + 1}`).trim() || `Modo ${idx + 1}`,
          updatedAt: m.updatedAt || new Date().toISOString(),
          render: m.render && typeof m.render === "object" ? deepClone(m.render) : {},
          layers: Array.isArray(m.layers) ? deepClone(m.layers) : [],
          layerTree: Array.isArray(m.layerTree) ? deepClone(m.layerTree) : undefined,
          ccDefaults: m.ccDefaults && typeof m.ccDefaults === "object" ? deepClone(m.ccDefaults) : {},
        }))
    : []

  const rawDefaultModeId = typeof input.defaultModeId === "string" ? input.defaultModeId.trim() : ""
  const defaultModeId = rawDefaultModeId && rawModes.some(m => m.id === rawDefaultModeId) ? rawDefaultModeId : ""

  return {
    schemaVersion: SCENE_SCHEMA_VERSION,
    id,
    name,
    author: String(input.author || "apofenia"),
    thumbnail: typeof input.thumbnail === "string" ? input.thumbnail : "",
    modes: rawModes,
    defaultModeId,
    tags: Array.isArray(input.tags)
      ? input.tags.map(t => String(t).trim()).filter(Boolean)
      : [meta.id],
    builtin: Boolean(input.builtin),
    updatedAt: input.updatedAt || new Date().toISOString(),
    engine: {
      type: meta.id,
      payload: deepClone(rawPayload),
    },
    layers: deepClone(rawLayers),
    layerTree: Array.isArray(input.layerTree) ? deepClone(input.layerTree) : undefined,
    render: {
      scale: typeof renderIn.scale === "number" ? clamp(renderIn.scale, 0.25, 1.0) : null,
      fx: typeof renderIn.fx === "string" ? renderIn.fx : undefined,
      fxStack: Array.isArray(renderIn.fxStack) ? deepClone(renderIn.fxStack) : undefined,
      fxParams: renderIn.fxParams && typeof renderIn.fxParams === "object" ? deepClone(renderIn.fxParams) : {},
      fxColors: renderIn.fxColors && typeof renderIn.fxColors === "object" ? deepClone(renderIn.fxColors) : null,
      fxColorsByEffect: renderIn.fxColorsByEffect && typeof renderIn.fxColorsByEffect === "object" ? deepClone(renderIn.fxColorsByEffect) : null,
      colorFilter: typeof renderIn.colorFilter === "string" ? renderIn.colorFilter : "off",
      sceneParams: renderIn.sceneParams && typeof renderIn.sceneParams === "object" ? deepClone(renderIn.sceneParams) : {},
      paramMods: renderIn.paramMods && typeof renderIn.paramMods === "object" ? deepClone(renderIn.paramMods) : {},
      followMasterFx: renderIn.followMasterFx !== false,
      colorIndex: typeof renderIn.colorIndex === "number" ? Math.max(0, Math.round(renderIn.colorIndex)) : undefined,
    },
    audio: {
      mode: audioIn.mode === "override" ? "override" : "inherit",
      inputGain: typeof audioIn.inputGain === "number" ? clamp(audioIn.inputGain, 0.1, 6.0) : 1.0,
      bins: typeof audioIn.bins === "number" ? Math.round(audioIn.bins) : 5,
      scale: typeof audioIn.scale === "number" ? audioIn.scale : 4,
      smooth: typeof audioIn.smooth === "number" ? audioIn.smooth : 0.8,
      cutoff: typeof audioIn.cutoff === "number" ? audioIn.cutoff : 0.1,
      binScale: Array.isArray(audioIn.binScale) ? audioIn.binScale.slice(0, 16) : [1, 1, 1, 1, 1],
      bindings: Array.isArray(audioIn.bindings) ? deepClone(audioIn.bindings) : [],
    },
    signals: Array.isArray(input.signals) ? deepClone(input.signals) : [],
    midi: {
      paramBindings: Array.isArray(midiIn.paramBindings) ? deepClone(midiIn.paramBindings) : [],
      ccDefaults: midiIn.ccDefaults && typeof midiIn.ccDefaults === "object" ? deepClone(midiIn.ccDefaults) : {},
    },
    overlays: {
      text: overlaysIn.text && typeof overlaysIn.text === "object" ? deepClone(overlaysIn.text) : null,
    },
  }
}

export function cloneSceneAsCopy(scene, newName, existingIds = new Set()) {
  const base = createScene(scene)
  const label = String(newName || `${base.name} (Cópia)`).trim()
  let candidate = slugifyId(label, `${base.id}-copy`)
  let n = 2
  while (existingIds.has(candidate)) {
    candidate = `${slugifyId(label, base.id)}-${n++}`
  }
  return createScene({
    ...base,
    id: candidate,
    name: label,
    builtin: false,
    updatedAt: new Date().toISOString(),
  })
}

export function normalizeLegacyTrackToScene(track, index = 0) {
  if (!track || typeof track !== "object") return null
  if (track.schemaVersion === SCENE_SCHEMA_VERSION && track.engine) {
    return createScene(track)
  }
  const type = String(track.type || "hydra").toLowerCase()
  const name = String(track.name || `CENA ${index + 1}`)
  const id = slugifyId(track.sceneId || track.id || `${type}-${name}`, `scene-${index + 1}`)

  let payload = {}
  if (type === "hydra" || type === "hydra-node") {
    payload = {
      scriptRef: track.script || name,
      code: track.code || "",
      ...(type === "hydra-node" ? { graph: track.graph || null, targetOutputId: track.targetOutputId || "" } : {}),
    }
  } else if (type === "p5") {
    payload = { sketchRef: track.sketch || track.script || name, code: track.code || "" }
  } else if (type === "three") {
    payload = { sketchRef: track.sketch || track.script || name, code: track.code || "" }
  } else if (type === "physarum") {
    payload = {
      presetRef: track.preset || "",
      presetState: track._json || null,
      autoAgents: track.autoAgents || null,
    }
  } else if (type === "deriva") {
    payload = {
      derivaConfig: track.derivaConfig ? deepClone(track.derivaConfig) : undefined,
    }
  } else if (type === "camera") {
    payload = { style: track.style || "pelicula-bw", deviceId: track.deviceId || "" }
  } else if (type === "media") {
    payload = { layers: Array.isArray(track.layers) ? deepClone(track.layers) : [] }
  }

  return createScene({
    id,
    name,
    builtin: true,
    tags: [type],
    engine: { type, payload },
    layers: Array.isArray(track.layers) ? deepClone(track.layers) : [],
    render: {
      scale: typeof track.scale === "number" ? track.scale : null,
      fx: track.fx !== undefined ? track.fx : undefined,
      followMasterFx: track.followMasterFx !== false,
      colorIndex: typeof track.colorIndex === "number" ? track.colorIndex : undefined,
    },
  })
}

export function sceneToSetTrackEntry(scene, overrides = null) {
  const s = createScene(scene)
  const ovRender = overrides && overrides.render ? overrides.render : {}
  const type = s.engine.type
  const entry = {
    sceneId: s.id,
    name: (overrides && overrides.name) || s.name,
    type,
    followMasterFx: ovRender.followMasterFx !== undefined ? ovRender.followMasterFx !== false : s.render.followMasterFx !== false,
    layers: Array.isArray(s.layers) ? deepClone(s.layers) : [],
    layerTree: Array.isArray(s.layerTree) ? deepClone(s.layerTree) : undefined,
    thumbnail: s.thumbnail || "",
    modesCount: Array.isArray(s.modes) ? s.modes.length : 0,
    _scene: s,
  }
  const scale = typeof ovRender.scale === "number" ? ovRender.scale : s.render.scale
  const fx = ovRender.fx !== undefined ? ovRender.fx : s.render.fx
  const fxStack = Array.isArray(ovRender.fxStack) ? ovRender.fxStack : s.render.fxStack
  if (typeof scale === "number") entry.scale = scale
  if (fx !== undefined) entry.fx = fx
  if (Array.isArray(fxStack)) entry.fxStack = deepClone(fxStack)

  if (type === "hydra" || type === "hydra-node") {
    entry.script = s.engine.payload.scriptRef || s.name
    if (s.engine.payload.code) entry.code = s.engine.payload.code
    if (type === "hydra-node") {
      entry.graph = s.engine.payload.graph || null
      entry.targetOutputId = s.engine.payload.targetOutputId || ""
    }
  } else if (type === "p5") {
    entry.sketch = s.engine.payload.sketchRef || s.name
    if (s.engine.payload.code) entry.code = s.engine.payload.code
  } else if (type === "three") {
    entry.sketch = s.engine.payload.sketchRef || s.name
    if (s.engine.payload.code) entry.code = s.engine.payload.code
  } else if (type === "physarum") {
    if (s.engine.payload.presetRef) entry.preset = s.engine.payload.presetRef
    if (s.engine.payload.presetState) entry._json = deepClone(s.engine.payload.presetState)
    if (s.engine.payload.autoAgents) entry.autoAgents = deepClone(s.engine.payload.autoAgents)
  } else if (type === "deriva") {
    if (s.engine.payload.derivaConfig) entry.derivaConfig = deepClone(s.engine.payload.derivaConfig)
  } else if (type === "camera") {
    entry.style = s.engine.payload.style || "pelicula-bw"
    if (s.engine.payload.deviceId) entry.deviceId = s.engine.payload.deviceId
  } else if (type === "media") {
    if (!entry.layers.length && Array.isArray(s.engine.payload.layers)) {
      entry.layers = deepClone(s.engine.payload.layers)
    }
  }
  return entry
}

export function createSetManifest(input = {}) {
  const name = String(input.name || "Novo VJ Set").trim() || "Novo VJ Set"
  const id = slugifyId(input.id || name, "custom-set")
  const slots = Array.isArray(input.slots)
    ? input.slots.map(sl => (typeof sl === "string" ? { sceneId: sl } : deepClone(sl)))
    : []
  const tracks = Array.isArray(input.tracks) ? deepClone(input.tracks) : []
  return {
    schemaVersion: SET_SCHEMA_VERSION,
    id,
    name,
    updatedAt: input.updatedAt || new Date().toISOString(),
    config: {
      hydraScale: typeof input.config?.hydraScale === "number" ? input.config.hydraScale : 0.65,
      crossfadeMs: typeof input.config?.crossfadeMs === "number" ? input.config.crossfadeMs : 280,
      bpm: typeof input.config?.bpm === "number" ? input.config.bpm : 120,
      manualSaveOnly: Boolean(input.config?.manualSaveOnly),
    },
    slots,
    tracks,
    cues: Array.isArray(input.cues) ? deepClone(input.cues) : [],
    masterTemplates: Array.isArray(input.masterTemplates) ? deepClone(input.masterTemplates) : [],
    layerPresets: Array.isArray(input.layerPresets) ? deepClone(input.layerPresets) : [],
    scenes: Array.isArray(input.scenes) ? deepClone(input.scenes) : undefined,
  }
}

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v))
}

function deepClone(obj) {
  if (obj === null || obj === undefined) return obj
  try {
    return JSON.parse(JSON.stringify(obj))
  } catch {
    return obj
  }
}
