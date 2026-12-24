// ═══════════════════════════════════════════════════════════════════════════
// packages/engine/src/core/layer-tree-schema.js
//
// Schema Unificado de Árvore de Camadas (Maquinário v1.0 · Layer-First):
//   - Toda cena (e o canal ★ Master!) é uma árvore ordenada de nós:
//       * Grupos (`kind: "group"`) com `children[]` + Post-FX próprio
//       * Camadas Generativas (`hydra`, `physarum`, `p5`, `three`) — SEM trava fixa!
//       * Camadas de Mídia/Ao Vivo (`video`, `image`, `gif`, `camera`, `text`)
//   - Todo nó (Camada ou Grupo) suporta:
//       * Olho (`visible`), Solo (`solo`), Opacidade, 10 Blend Modes (incl. Difference)
//       * 8 Modulates estilo Hydra + 3 Luma Keys + `modulateOnly` ("Só Modular")
//       * Post-FX individual (`fxStack`, `fxParams`, `fxColorsByEffect`, `colorFilter`)
//       * Transform 2D (`x, y, scale, rotation, flipX, flipY`) & 🧠 ML (`mlEffect`)
//   - Migrador automático 100% retrocompatível v1 → v2 para cenas/sets salvos!
// ═══════════════════════════════════════════════════════════════════════════
import { normalizeUnifiedLayer } from "./layer-compositor.js"

export const LAYER_TREE_SCHEMA_VERSION = 2

export const GENERATIVE_LAYER_KINDS = ["hydra", "physarum", "p5", "three"]
export const MEDIA_LAYER_KINDS = ["video", "image", "gif", "camera", "text"]
export const ALL_LAYER_NODE_KINDS = ["group", ...GENERATIVE_LAYER_KINDS, ...MEDIA_LAYER_KINDS]

export const LAYER_TREE_BLEND_MODES = [
  { id: "normal",     label: "Normal",     idx: 0 },
  { id: "screen",     label: "Screen",     idx: 1 },
  { id: "add",        label: "Add (Soma)", idx: 2 },
  { id: "lighten",    label: "Lighten",    idx: 3 },
  { id: "multiply",   label: "Multiply",   idx: 4 },
  { id: "overlay",    label: "Overlay",    idx: 5 },
  { id: "difference", label: "Difference", idx: 6 },
  { id: "exclusion",  label: "Exclusion",  idx: 7 },
  { id: "hard-light", label: "Hard Light", idx: 8 },
  { id: "darken",     label: "Darken",     idx: 9 },
]

export const HYDRA_MODULATE_MODES = [
  { id: "none",         label: "Off (Só Blend)",       cat: "off",   idx: 0  },
  // 8 Modulates estilo Hydra (atuam sobre as camadas abaixo!)
  { id: "displace",     label: "Modulate · Warp XY",   cat: "hydra", idx: 1  },
  { id: "mod-scale",    label: "Modulate · Scale",     cat: "hydra", idx: 5  },
  { id: "mod-rotate",   label: "Modulate · Rotate",    cat: "hydra", idx: 6  },
  { id: "mod-pixelate", label: "Modulate · Pixelate",  cat: "hydra", idx: 7  },
  { id: "mod-kaleid",   label: "Modulate · Kaleid",    cat: "hydra", idx: 8  },
  { id: "mod-hue",      label: "Modulate · Hue / RGB", cat: "hydra", idx: 9  },
  { id: "mod-scroll",   label: "Modulate · Scroll XY", cat: "hydra", idx: 10 },
  { id: "mod-repeat",   label: "Modulate · Repeat",    cat: "hydra", idx: 11 },
  // 3 Chaves / Máscaras de Luminância
  { id: "mask-luma",    label: "Máscara Luma",         cat: "key",   idx: 2  },
  { id: "key-dark",     label: "Recorte Escuro",       cat: "key",   idx: 3  },
  { id: "key-light",    label: "Recorte Claro",        cat: "key",   idx: 4  },
]

const VALID_BLENDS = new Set(LAYER_TREE_BLEND_MODES.map(b => b.id))
const VALID_MODS = new Set(HYDRA_MODULATE_MODES.map(m => m.id))

function clampNum(v, def, lo, hi) {
  const n = Number(v)
  return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : def
}

function deepClone(obj) {
  try { return JSON.parse(JSON.stringify(obj)) } catch { return obj }
}

export function makeNodeId(prefix = "node") {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`
}

export function isGenerativeKind(kind) {
  return GENERATIVE_LAYER_KINDS.includes(String(kind || "").toLowerCase())
}

export function normalizeLayerNode(raw = {}, idx = 0) {
  const kindRaw = String(raw.kind || "image").toLowerCase()
  const kind = ALL_LAYER_NODE_KINDS.includes(kindRaw) ? kindRaw : "image"

  // Common composition & per-node FX attributes (identical for Layer AND Group!)
  const fxStack = Array.isArray(raw.fxStack)
    ? raw.fxStack
        .filter(item => item && typeof item === "object" && typeof item.effect === "string" && item.effect !== "none")
        .slice(0, 6)
        .map(item => ({ effect: String(item.effect), enabled: item.enabled !== false }))
    : []

  const common = {
    id: String(raw.id || makeNodeId(kind === "group" ? "grp" : "lyr")),
    kind,
    name: String(raw.name || "").trim(),
    visible: raw.visible !== false,
    solo: Boolean(raw.solo),
    opacity: clampNum(raw.opacity, 1.0, 0, 1),
    blendMode: VALID_BLENDS.has(raw.blendMode) ? raw.blendMode : "normal",
    modulateMode: VALID_MODS.has(raw.modulateMode) ? raw.modulateMode : "none",
    modulateAmt: clampNum(raw.modulateAmt, raw.modulateMode && raw.modulateMode !== "none" ? 0.35 : 0.3, 0, 2.0),
    modulateOnly: Boolean(raw.modulateOnly),
    keyThreshold: clampNum(raw.keyThreshold, 0.18, 0, 1),
    // 2D Transform (works on media, generative AND groups!)
    scale: clampNum(raw.scale, 1.0, 0.05, 5.0),
    x: clampNum(raw.x, 0, -150, 150),
    y: clampNum(raw.y, 0, -150, 150),
    rotation: clampNum(raw.rotation, 0, -180, 180),
    flipX: Boolean(raw.flipX),
    flipY: Boolean(raw.flipY),
    // Per-node Post-FX stack (lazy FBO allocated only when non-empty or colorFilter !== "off")
    fxStack,
    fxParams: raw.fxParams && typeof raw.fxParams === "object" ? deepClone(raw.fxParams) : {},
    fxColorsByEffect: raw.fxColorsByEffect && typeof raw.fxColorsByEffect === "object" ? deepClone(raw.fxColorsByEffect) : {},
    colorFilter: typeof raw.colorFilter === "string" ? raw.colorFilter : "off",
  }

  if (kind === "group") {
    const children = Array.isArray(raw.children)
      ? raw.children.map((ch, ci) => normalizeLayerNode(ch, ci))
      : []
    return {
      ...common,
      name: common.name || `Grupo ${idx + 1}`,
      collapsed: Boolean(raw.collapsed),
      children,
    }
  }

  if (isGenerativeKind(kind)) {
    const srcIn = raw.source && typeof raw.source === "object" ? raw.source : {}
    let defaultName = `Camada ${kind.toUpperCase()}`
    if (kind === "hydra") defaultName = srcIn.sourceName || "Hydra"
    else if (kind === "physarum") defaultName = srcIn.sourceName || srcIn.autoAgents || "Physarum"
    else if (kind === "p5") defaultName = srcIn.sourceName || srcIn.sketch || "p5.js"
    else if (kind === "three") defaultName = srcIn.sourceName || srcIn.sketch || "Three.js 3D"

    return {
      ...common,
      name: common.name || defaultName,
      source: {
        code: typeof srcIn.code === "string" ? srcIn.code : (typeof raw.code === "string" ? raw.code : ""),
        sketch: typeof srcIn.sketch === "string" ? srcIn.sketch : (typeof raw.sketch === "string" ? raw.sketch : ""),
        preset: typeof srcIn.preset === "string" ? srcIn.preset : (typeof raw.preset === "string" ? raw.preset : ""),
        autoAgents: typeof srcIn.autoAgents === "string" ? srcIn.autoAgents : (typeof raw.autoAgents === "string" ? raw.autoAgents : ""),
        scriptPath: typeof srcIn.scriptPath === "string" ? srcIn.scriptPath : (typeof raw.scriptPath === "string" ? raw.scriptPath : ""),
        sourceName: String(srcIn.sourceName || raw.sourceName || defaultName),
      },
      sourceParams: raw.sourceParams && typeof raw.sourceParams === "object" ? deepClone(raw.sourceParams) : {},
      mlEffect: typeof raw.mlEffect === "string" ? raw.mlEffect : "none",
      mlP1: raw.mlP1 ?? null,
      mlP2: raw.mlP2 ?? null,
      mlP3: raw.mlP3 ?? null,
    }
  }

  // Media / Camera / Text node — delegate base defaults to normalizeUnifiedLayer so nothing is lost
  const baseMedia = normalizeUnifiedLayer(raw, idx)
  return {
    ...baseMedia,
    ...common,
    name: common.name || baseMedia.name,
  }
}

export function normalizeLayerTree(rawList) {
  if (!Array.isArray(rawList)) return []
  return rawList.map((n, i) => normalizeLayerNode(n, i))
}

/**
 * Migrador automático 100% retrocompatível (Schema v1 → Layer Tree v2):
 * Converte qualquer cena legada (`engine` único + `layers` pré/pós) numa
 * árvore de camadas ordenada de baixo para cima (`0` = base, topo = último).
 */
export function migrateLegacySceneToLayerTree(scene = {}) {
  if (Array.isArray(scene.layerTree) && scene.layerTree.length > 0) {
    return normalizeLayerTree(scene.layerTree)
  }

  const out = []
  const legacyLayers = Array.isArray(scene.layers) ? scene.layers : []
  const preLayers = legacyLayers.filter(l => (l?.stage || (l?.kind === "text" ? "post" : "pre")) === "pre")
  const postLayers = legacyLayers.filter(l => (l?.stage || (l?.kind === "text" ? "post" : "pre")) === "post")

  const engType = String(scene?.engine?.type || scene?.type || "media").toLowerCase()
  const payload = scene?.engine?.payload || {}

  // 1. Base generative engine (or legacy camera) becomes Layer #1 (bottom of the stack)
  if (isGenerativeKind(engType)) {
    out.push(normalizeLayerNode({
      id: `base-${scene.id || engType}`,
      kind: engType,
      name: scene.name || `${engType.toUpperCase()} Base`,
      visible: true,
      opacity: 1.0,
      blendMode: "normal",
      source: {
        code: typeof payload.code === "string" ? payload.code : (typeof scene.code === "string" ? scene.code : ""),
        sketch: typeof payload.sketch === "string" && payload.sketch ? payload.sketch : (typeof payload.script === "string" && payload.script ? payload.script : (typeof scene.sketch === "string" && scene.sketch ? scene.sketch : (typeof scene.script === "string" ? scene.script : ""))),
        preset: typeof payload.preset === "string" ? payload.preset : (typeof scene.preset === "string" ? scene.preset : ""),
        autoAgents: typeof payload.autoAgents === "string" ? payload.autoAgents : (typeof scene.autoAgents === "string" ? scene.autoAgents : ""),
        scriptPath: typeof payload.scriptPath === "string" ? payload.scriptPath : (typeof scene.scriptPath === "string" ? scene.scriptPath : ""),
        sourceName: scene.name || engType.toUpperCase(),
      },
      sourceParams: scene?.render?.sceneParams ? deepClone(scene.render.sceneParams) : {},
    }, 0))
  } else if (engType === "camera") {
    out.push(normalizeLayerNode({
      id: `base-cam-${scene.id || "1"}`,
      kind: "camera",
      name: scene.name || "Câmera",
      visible: true,
      opacity: 1.0,
      blendMode: "normal",
      flipX: true,
      cameraDeviceId: String(payload.deviceId || scene.deviceId || ""),
    }, 0))
  }

  // 2. Legacy pre-FX and post-FX media/camera/text layers compose above the base
  for (const l of preLayers) out.push(normalizeLayerNode(l, out.length))
  for (const l of postLayers) out.push(normalizeLayerNode(l, out.length))

  return out
}

// ─── Tree Manipulation Helpers (Pure / Predictable) ──────────────────────────

export function findNodeById(tree, id) {
  if (!Array.isArray(tree) || !id) return null
  for (let i = 0; i < tree.length; i++) {
    const n = tree[i]
    if (n.id === id) return { node: n, parent: null, list: tree, index: i }
    if (n.kind === "group" && Array.isArray(n.children)) {
      const hit = findNodeInGroup(n, id)
      if (hit) return hit
    }
  }
  return null
}

function findNodeInGroup(group, id) {
  for (let i = 0; i < group.children.length; i++) {
    const ch = group.children[i]
    if (ch.id === id) return { node: ch, parent: group, list: group.children, index: i }
    if (ch.kind === "group" && Array.isArray(ch.children)) {
      const hit = findNodeInGroup(ch, id)
      if (hit) return hit
    }
  }
  return null
}

export function updateNodeInTree(tree, id, patch = {}) {
  const hit = findNodeById(tree, id)
  if (!hit) return null
  const updated = normalizeLayerNode({
    ...hit.node,
    ...patch,
    id: hit.node.id,
    kind: hit.node.kind,
    source: patch.source && hit.node.source ? { ...hit.node.source, ...patch.source } : (patch.source || hit.node.source),
    children: hit.node.kind === "group" ? (Array.isArray(patch.children) ? patch.children : hit.node.children) : undefined,
  }, hit.index)
  hit.list[hit.index] = updated
  return updated
}

export function removeNodeFromTree(tree, id) {
  const hit = findNodeById(tree, id)
  if (!hit) return null
  const [removed] = hit.list.splice(hit.index, 1)
  return removed
}

export function insertNodeInTree(tree, rawNode, targetParentId = null, targetIndex = null) {
  const node = normalizeLayerNode(rawNode, tree.length)
  let destList = tree
  if (targetParentId) {
    const hit = findNodeById(tree, targetParentId)
    if (hit && hit.node.kind === "group") {
      destList = hit.node.children
    }
  }
  if (typeof targetIndex === "number" && targetIndex >= 0 && targetIndex <= destList.length) {
    destList.splice(targetIndex, 0, node)
  } else {
    destList.push(node)
  }
  return node
}

function containsNodeId(node, id) {
  if (!node) return false
  if (node.id === id) return true
  if (node.kind === "group" && Array.isArray(node.children)) {
    return node.children.some(ch => containsNodeId(ch, id))
  }
  return false
}

export function moveNodeInTree(tree, nodeId, targetParentId = null, targetIndex = null) {
  const hit = findNodeById(tree, nodeId)
  if (!hit) return false
  // Guard against dropping a group inside itself or its own descendant!
  if (targetParentId && containsNodeId(hit.node, targetParentId)) return false
  const [removed] = hit.list.splice(hit.index, 1)
  let destList = tree
  if (targetParentId) {
    const pHit = findNodeById(tree, targetParentId)
    if (pHit && pHit.node.kind === "group") destList = pHit.node.children
  }
  const idx = typeof targetIndex === "number"
    ? Math.max(0, Math.min(destList.length, targetIndex))
    : destList.length
  destList.splice(idx, 0, removed)
  return true
}

export function wrapNodesInGroup(tree, nodeIds = [], groupName = "Novo Grupo") {
  const idSet = new Set(Array.isArray(nodeIds) ? nodeIds : [nodeIds])
  const children = []
  let insertAt = tree.length
  for (let i = tree.length - 1; i >= 0; i--) {
    if (idSet.has(tree[i].id)) {
      insertAt = Math.min(insertAt, i)
      children.unshift(tree.splice(i, 1)[0])
    }
  }
  const grp = normalizeLayerNode({
    kind: "group",
    name: groupName,
    children,
  }, insertAt)
  tree.splice(Math.min(insertAt, tree.length), 0, grp)
  return grp
}

export function ungroupNode(tree, groupId) {
  const hit = findNodeById(tree, groupId)
  if (!hit || hit.node.kind !== "group") return false
  const children = Array.isArray(hit.node.children) ? hit.node.children : []
  hit.list.splice(hit.index, 1, ...children)
  return true
}

export function collectAllNodes(tree, out = []) {
  if (!Array.isArray(tree)) return out
  for (const n of tree) {
    out.push(n)
    if (n.kind === "group" && Array.isArray(n.children)) {
      collectAllNodes(n.children, out)
    }
  }
  return out
}

export function countGenerativeNodes(tree, onlyVisible = false) {
  let count = 0
  function walk(list, parentVisible) {
    for (const n of list || []) {
      const vis = parentVisible && n.visible !== false && n.opacity > 0.001
      if (n.kind === "group") {
        walk(n.children, vis)
      } else if (isGenerativeKind(n.kind)) {
        if (!onlyVisible || vis) count++
      }
    }
  }
  walk(tree, true)
  return count
}

export function hasAnySoloInTree(tree) {
  return collectAllNodes(tree).some(n => Boolean(n.solo) && n.visible !== false)
}
