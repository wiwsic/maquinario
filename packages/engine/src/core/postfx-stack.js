// ═══════════════════════════════════════════════════════════════════════════
// src/core/postfx-stack.js
//
// Gerenciador de Cadeia Empilhável de Post-FX (Cena & Master):
//   - Permite empilhar múltiplos shaders em sequência GPU (ping-pong RT)
//     com ordem editável (↑/↓), bypass individual (ON/OFF), remoção e foco
//     de edição de parâmetros/cores por camada.
//   - Retrocompatível 100% com cenas/presets legados que usam apenas `fx: "id"`.
// ═══════════════════════════════════════════════════════════════════════════

export const MAX_POSTFX_STACK = 6

export function normalizeFxStack(rawStack, validOptions, fallbackFx = "none") {
  const valid = new Set(Array.isArray(validOptions) ? validOptions : [])
  const out = []
  const seen = new Set()

  if (Array.isArray(rawStack)) {
    for (const item of rawStack) {
      if (out.length >= MAX_POSTFX_STACK) break
      const eff = typeof item === "string" ? item : item && typeof item.effect === "string" ? item.effect : ""
      if (!eff || eff === "none" || eff === "feature-mesh" || !valid.has(eff) || seen.has(eff)) continue
      seen.add(eff)
      out.push({
        effect: eff,
        enabled: typeof item === "object" && item !== null && typeof item.enabled === "boolean" ? item.enabled : true,
      })
    }
    return out
  }

  if (typeof fallbackFx === "string" && fallbackFx && fallbackFx !== "none" && fallbackFx !== "feature-mesh" && valid.has(fallbackFx)) {
    return [{ effect: fallbackFx, enabled: true }]
  }
  return []
}

export function createPostFxStack({ validOptions = [], maxLayers = MAX_POSTFX_STACK } = {}) {
  const valid = new Set(validOptions)
  let layers = [] // Array<{ id: string, effect: string, enabled: boolean }>
  let selectedIdx = -1
  let nextSeq = 1

  function makeLayer(effect, enabled = true) {
    return { id: `fxl_${nextSeq++}_${effect}`, effect, enabled: Boolean(enabled) }
  }

  function isValidEffect(effect) {
    return typeof effect === "string" && effect !== "" && effect !== "none" && effect !== "feature-mesh" && valid.has(effect)
  }

  function clampSelected() {
    if (layers.length === 0) {
      selectedIdx = -1
    } else if (selectedIdx < 0 || selectedIdx >= layers.length) {
      selectedIdx = layers.length - 1
    }
  }

  function getSelectedEffect() {
    clampSelected()
    if (selectedIdx >= 0 && layers[selectedIdx]) return layers[selectedIdx].effect
    return "none"
  }

  function getActivePasses() {
    const out = []
    for (let i = 0; i < layers.length; i++) {
      const l = layers[i]
      if (l && l.enabled && isValidEffect(l.effect)) out.push(l.effect)
    }
    return out
  }

  function clear() {
    layers = []
    selectedIdx = -1
    return snapshot()
  }

  function setFromLegacyOrStack(rawStack, fallbackFx = "none", preferredSelectedIdx = null) {
    const norm = normalizeFxStack(rawStack, validOptions, fallbackFx).slice(0, maxLayers)
    layers = norm.map(item => makeLayer(item.effect, item.enabled))
    if (typeof preferredSelectedIdx === "number" && preferredSelectedIdx >= 0 && preferredSelectedIdx < layers.length) {
      selectedIdx = preferredSelectedIdx
    } else {
      selectedIdx = layers.length > 0 ? layers.length - 1 : -1
    }
    return snapshot()
  }

  // Add a shader layer on top of the stack (if already present, selects & enables it)
  function add(effect) {
    if (effect === "none") return clear()
    if (!isValidEffect(effect)) return snapshot()
    const existingIdx = layers.findIndex(l => l.effect === effect)
    if (existingIdx >= 0) {
      layers[existingIdx].enabled = true
      selectedIdx = existingIdx
      return snapshot()
    }
    if (layers.length >= maxLayers) {
      // Replace oldest layer if at cap so operator is never blocked live
      layers[layers.length - 1] = makeLayer(effect, true)
      selectedIdx = layers.length - 1
      return snapshot()
    }
    layers.push(makeLayer(effect, true))
    selectedIdx = layers.length - 1
    return snapshot()
  }

  // Replace currently selected layer (or set single layer if empty).
  // Used for classic 1-click "Trocar" auditioning & legacy setFxByName().
  function replaceSelected(effect) {
    if (effect === "none") return clear()
    if (!isValidEffect(effect)) return snapshot()
    const existingIdx = layers.findIndex(l => l.effect === effect)
    if (existingIdx >= 0) {
      layers[existingIdx].enabled = true
      selectedIdx = existingIdx
      return snapshot()
    }
    clampSelected()
    if (selectedIdx >= 0 && layers[selectedIdx]) {
      layers[selectedIdx] = makeLayer(effect, true)
    } else {
      layers = [makeLayer(effect, true)]
      selectedIdx = 0
    }
    return snapshot()
  }

  function remove(index) {
    const idx = Number(index)
    if (!Number.isInteger(idx) || idx < 0 || idx >= layers.length) return snapshot()
    layers.splice(idx, 1)
    if (layers.length === 0) selectedIdx = -1
    else if (selectedIdx >= layers.length) selectedIdx = layers.length - 1
    else if (selectedIdx > idx) selectedIdx--
    return snapshot()
  }

  function toggle(index, forceEnabled) {
    const idx = Number(index)
    if (!Number.isInteger(idx) || idx < 0 || idx >= layers.length) return snapshot()
    layers[idx].enabled = typeof forceEnabled === "boolean" ? forceEnabled : !layers[idx].enabled
    return snapshot()
  }

  function move(from, to) {
    const a = Number(from)
    const b = Number(to)
    if (!Number.isInteger(a) || !Number.isInteger(b)) return snapshot()
    if (a < 0 || a >= layers.length || b < 0 || b >= layers.length || a === b) return snapshot()
    const [moved] = layers.splice(a, 1)
    layers.splice(b, 0, moved)
    if (selectedIdx === a) selectedIdx = b
    else if (a < selectedIdx && selectedIdx <= b) selectedIdx--
    else if (b <= selectedIdx && selectedIdx < a) selectedIdx++
    return snapshot()
  }

  function select(index) {
    const idx = Number(index)
    if (Number.isInteger(idx) && idx >= 0 && idx < layers.length) {
      selectedIdx = idx
    }
    return snapshot()
  }

  function serialize() {
    return layers.map(l => ({ effect: l.effect, enabled: Boolean(l.enabled) }))
  }

  function snapshot() {
    clampSelected()
    return {
      layers: layers.map((l, idx) => ({
        id: l.id,
        effect: l.effect,
        enabled: Boolean(l.enabled),
        selected: idx === selectedIdx,
      })),
      selectedIdx,
      selectedEffect: getSelectedEffect(),
      activePasses: getActivePasses(),
    }
  }

  return {
    get layers() { return layers },
    get selectedIdx() { return selectedIdx },
    getSelectedEffect,
    getActivePasses,
    clear,
    setFromLegacyOrStack,
    add,
    replaceSelected,
    remove,
    toggle,
    move,
    select,
    serialize,
    snapshot,
  }
}
