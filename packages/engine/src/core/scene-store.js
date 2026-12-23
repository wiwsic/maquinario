// ═══════════════════════════════════════════════════════════════════════════
// src/core/scene-store.js
//
// Persistência simples e transparente da Biblioteca de Cenas e Sets:
//   - Em modo servidor local (`node serve.js`): lê/salva JSONs reais em
//     `library/scenes/*.json` e `shows/*.json` via `/api/scenes` e `/api/sets`.
//   - Sempre espelha em `localStorage` como fallback offline / static web.
// ═══════════════════════════════════════════════════════════════════════════

import { createScene, createSetManifest, normalizeLegacyTrackToScene } from "./scene-schema.js"

const LS_SCENES_KEY = "apofenia:library:scenes:v1"
const LS_SETS_KEY = "apofenia:library:sets:v1"
const LS_LAYER_PRESETS_KEY = "apofenia:library:layer-presets:v1"

export const CURATED_SHOW_COLLECTIONS = {
  "acervo-wiw": "Acervo WiW",
  "curadoria-hydra": "Curadoria Hydra",
  "curadoria-p5": "Curadoria p5",
  "curadoria-shaders": "Shaders Planos",
  "physarium-v2": "PHYSARIUM-v2",
  "td-pointclouds": "TD Point Clouds 3D",
}

function canUseHttpApi() {
  return (
    typeof window !== "undefined" &&
    window.location &&
    window.location.protocol !== "file:" &&
    typeof fetch === "function"
  )
}

function readLS(key) {
  if (typeof window === "undefined" || !window.localStorage) return {}
  try {
    const raw = window.localStorage.getItem(key)
    const parsed = raw ? JSON.parse(raw) : {}
    return parsed && typeof parsed === "object" ? parsed : {}
  } catch {
    return {}
  }
}

function writeLS(key, obj) {
  if (typeof window === "undefined" || !window.localStorage) return
  try {
    window.localStorage.setItem(key, JSON.stringify(obj))
  } catch {}
}

export function createSceneStore() {
  const scenes = new Map()       // id → Scene v1
  const sets = new Map()         // id → Set v1
  const layerPresets = new Map() // id → Global Layer Preset

  function normalizeLayerPreset(raw) {
    if (!raw || typeof raw !== "object") return null
    const name = String(raw.name || "Camadas").trim() || "Camadas"
    const id = String(raw.id || `lp-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`)
      .toLowerCase()
      .replace(/[^a-z0-9_-]/g, "-")
      .replace(/-+/g, "-")
      .replace(/^-|-$/g, "") || `lp-${Date.now().toString(36)}`
    const layers = Array.isArray(raw.layers) ? JSON.parse(JSON.stringify(raw.layers)) : []
    return {
      id,
      name,
      scope: "global",
      updatedAt: raw.updatedAt || new Date().toISOString(),
      layers,
    }
  }

  function hydrateFromLS() {
    const saved = readLS(LS_SCENES_KEY)
    for (const raw of Object.values(saved)) {
      try {
        const s = createScene({ ...raw, builtin: false })
        scenes.set(s.id, s)
      } catch {}
    }
    const savedSets = readLS(LS_SETS_KEY)
    for (const raw of Object.values(savedSets)) {
      try {
        const st = createSetManifest(raw)
        sets.set(st.id, st)
      } catch {}
    }
    const savedPresets = readLS(LS_LAYER_PRESETS_KEY)
    for (const raw of Object.values(savedPresets)) {
      try {
        const lp = normalizeLayerPreset(raw)
        if (lp) layerPresets.set(lp.id, lp)
      } catch {}
    }
  }

  function syncScenesToLS() {
    const out = {}
    for (const [id, sc] of scenes.entries()) {
      if (!sc.builtin) out[id] = sc
    }
    writeLS(LS_SCENES_KEY, out)
  }

  function syncSetsToLS() {
    const out = {}
    for (const [id, st] of sets.entries()) out[id] = st
    writeLS(LS_SETS_KEY, out)
  }

  function syncLayerPresetsToLS() {
    const out = {}
    for (const [id, lp] of layerPresets.entries()) out[id] = lp
    writeLS(LS_LAYER_PRESETS_KEY, out)
  }

  async function fetchJsonTimed(url, timeoutMs = 2500) {
    const ctrl = typeof AbortController !== "undefined" ? new AbortController() : null
    const timer = ctrl ? setTimeout(() => { try { ctrl.abort() } catch {} }, timeoutMs) : null
    try {
      const r = await fetch(url, { cache: "no-store", ...(ctrl ? { signal: ctrl.signal } : {}) })
      if (!r.ok) return null
      return await r.json()
    } catch {
      return null
    } finally {
      if (timer) clearTimeout(timer)
    }
  }

  async function loadAll() {
    hydrateFromLS()
    if (!canUseHttpApi()) return listScenes()
    try {
      const [dataSc, dataSt, dataLp] = await Promise.all([
        fetchJsonTimed("/api/scenes", 2500),
        fetchJsonTimed("/api/sets", 2500),
        fetchJsonTimed("/api/layer-presets", 2500),
      ])
      if (dataSc && Array.isArray(dataSc.scenes)) {
        for (const raw of dataSc.scenes) {
          try {
            const s = createScene({ ...raw, builtin: false })
            scenes.set(s.id, s)
          } catch {}
        }
        syncScenesToLS()
      }
      if (dataSt && Array.isArray(dataSt.sets)) {
        for (const raw of dataSt.sets) {
          try {
            const st = createSetManifest(raw)
            sets.set(st.id, st)
          } catch {}
        }
      }
      if (dataLp && Array.isArray(dataLp.presets)) {
        for (const raw of dataLp.presets) {
          try {
            const lp = normalizeLayerPreset(raw)
            if (lp) layerPresets.set(lp.id, lp)
          } catch {}
        }
        syncLayerPresetsToLS()
      }
    } catch (err) {
      console.warn("[apofenia/store] usando fallback localStorage:", err && err.message)
    }
    return listScenes()
  }

  function seedBuiltin(scene) {
    const s = createScene({ ...scene, builtin: true })
    // Never overwrite a user-saved scene on disk/localStorage with a builtin seed!
    if (!scenes.has(s.id)) {
      scenes.set(s.id, s)
    } else {
      const prev = scenes.get(s.id)
      // Merge collection tags on existing builtin seeds so they show under curated collections too
      if (prev && prev.builtin && Array.isArray(s.tags) && s.tags.length > 0) {
        const merged = Array.from(new Set([...(prev.tags || []), ...s.tags]))
        prev.tags = merged
      }
    }
    return scenes.get(s.id)
  }

  function seedCuratedShows(extraSets = null) {
    const sourceSets = Array.isArray(extraSets) ? extraSets : listSets()
    let added = 0
    for (const st of sourceSets) {
      if (!st || !st.id || !CURATED_SHOW_COLLECTIONS[st.id]) continue
      const tracks = Array.isArray(st.tracks) ? st.tracks : []
      for (let i = 0; i < tracks.length; i++) {
        const tr = tracks[i]
        if (!tr) continue
        const norm = normalizeLegacyTrackToScene(tr, i)
        if (!norm) continue
        const tags = Array.from(new Set([...(norm.tags || []), st.id]))
        const had = scenes.has(norm.id)
        seedBuiltin({ ...norm, tags })
        if (!had) added++
      }
    }
    return added
  }

  async function saveScene(rawScene) {
    const scene = createScene({
      ...rawScene,
      builtin: false,
      updatedAt: new Date().toISOString(),
    })
    scenes.set(scene.id, scene)
    syncScenesToLS()
    if (canUseHttpApi()) {
      try {
        await fetch("/api/scenes", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(scene),
        })
      } catch (err) {
        console.warn("[apofenia/store] falha ao salvar cena no disco (salvo em localStorage):", err)
      }
    }
    return scene
  }

  async function deleteScene(id) {
    const key = String(id || "")
    const existed = scenes.delete(key)
    syncScenesToLS()
    if (canUseHttpApi()) {
      try {
        await fetch(`/api/scenes/${encodeURIComponent(key)}`, { method: "DELETE" })
      } catch {}
    }
    return existed
  }

  async function saveSet(rawSet) {
    const setObj = createSetManifest({
      ...rawSet,
      updatedAt: new Date().toISOString(),
    })
    sets.set(setObj.id, setObj)
    syncSetsToLS()
    if (canUseHttpApi()) {
      try {
        await fetch("/api/sets", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(setObj),
        })
      } catch (err) {
        console.warn("[apofenia/store] falha ao salvar set no disco:", err)
      }
    }
    return setObj
  }

  async function saveGlobalLayerPreset(rawPreset) {
    const preset = normalizeLayerPreset({
      ...rawPreset,
      updatedAt: new Date().toISOString(),
    })
    if (!preset) return null
    layerPresets.set(preset.id, preset)
    syncLayerPresetsToLS()
    if (canUseHttpApi()) {
      try {
        await fetch("/api/layer-presets", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(preset),
        })
      } catch (err) {
        console.warn("[apofenia/store] falha ao salvar preset de camadas global no disco:", err)
      }
    }
    return preset
  }

  async function deleteGlobalLayerPreset(id) {
    const key = String(id || "")
    const existed = layerPresets.delete(key)
    syncLayerPresetsToLS()
    if (canUseHttpApi()) {
      try {
        await fetch(`/api/layer-presets/${encodeURIComponent(key)}`, { method: "DELETE" })
      } catch {}
    }
    return existed
  }

  function listGlobalLayerPresets() {
    return Array.from(layerPresets.values()).sort((a, b) =>
      String(b.updatedAt || "").localeCompare(String(a.updatedAt || ""))
    )
  }

  function getScene(id) {
    return scenes.get(String(id || "")) || null
  }

  function listScenes() {
    return Array.from(scenes.values()).sort((a, b) => {
      if (Boolean(a.builtin) !== Boolean(b.builtin)) return a.builtin ? 1 : -1
      return a.name.localeCompare(b.name)
    })
  }

  function listSets() {
    return Array.from(sets.values()).sort((a, b) => a.name.localeCompare(b.name))
  }

  return {
    loadAll,
    seedBuiltin,
    seedCuratedShows,
    getScene,
    saveScene,
    deleteScene,
    saveSet,
    saveGlobalLayerPreset,
    deleteGlobalLayerPreset,
    listGlobalLayerPresets,
    listScenes,
    listSets,
    hasScene: id => scenes.has(String(id || "")),
    get ids() { return new Set(scenes.keys()) },
  }
}
