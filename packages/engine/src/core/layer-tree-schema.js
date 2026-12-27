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
import { normalizeDerivaConfig } from "../decks/deriva-runner.js"

export const LAYER_TREE_SCHEMA_VERSION = 2

export const GENERATIVE_LAYER_KINDS = ["hydra", "physarum", "p5", "three", "deriva"]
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

let _nodeIdSeq = 0

function clampNum(v, def, lo, hi) {
  const n = Number(v)
  return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : def
}

function normalizeHexColor(v, fallback = "#dfb06a") {
  const s = String(v || "").trim()
  return /^#[0-9a-fA-F]{6}$/.test(s) ? s.toLowerCase() : fallback
}

function deepClone(obj) {
  try { return JSON.parse(JSON.stringify(obj)) } catch { return obj }
}

export function makeNodeId(prefix = "node") {
  _nodeIdSeq = (_nodeIdSeq + 1) % 1_000_000_000
  return `${prefix}-${Date.now().toString(36)}-${_nodeIdSeq.toString(36)}-${Math.random().toString(36).slice(2, 6)}`
}

export function hasActiveColorGrading(node) {
  if (!node) return false
  return (
    Math.abs((Number(node.brightness) || 1) - 1) > 0.01 ||
    Math.abs((Number(node.contrast) || 1) - 1) > 0.01 ||
    Math.abs((Number(node.saturation) || 1) - 1) > 0.01 ||
    Math.abs(Number(node.hue) || 0) > 0.5 ||
    (Number(node.blur) || 0) > 0.05 ||
    (Number(node.sepia) || 0) > 0.01 ||
    (Number(node.invert) || 0) > 0.01 ||
    (Number(node.tintAmt) || 0) > 0.01
  )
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
    // Per-layer / per-group GPU Color Grading (100% neutral by default, 0 extra FBOs!)
    brightness: clampNum(raw.brightness, 1.0, 0.0, 2.5),
    contrast: clampNum(raw.contrast, 1.0, 0.0, 3.0),
    saturation: clampNum(raw.saturation, 1.0, 0.0, 3.0),
    hue: clampNum(raw.hue, 0, -180, 180),
    blur: clampNum(raw.blur, 0, 0, 20),
    sepia: clampNum(raw.sepia, 0, 0, 1),
    invert: clampNum(raw.invert, 0, 0, 1),
    tintColor: normalizeHexColor(raw.tintColor, "#dfb06a"),
    tintAmt: clampNum(raw.tintAmt, 0, 0, 1),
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
    else if (kind === "deriva") defaultName = srcIn.sourceName || "DERIVA"

    const rawDerivaCfg = srcIn.derivaConfig || raw.derivaConfig || null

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
        ...(kind === "deriva" ? { derivaConfig: normalizeDerivaConfig(rawDerivaCfg || {}) } : {}),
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

/**
 * Garante invariante absoluta de IDs únicos em toda a árvore (recursivamente).
 * Impede o bug clássico de dois nós dividirem o mesmo ID (o que faria
 * `findNodeById` editar/ocultar sempre o primeiro e travar o segundo!).
 */
export function dedupeTreeIds(list, seen = new Set()) {
  if (!Array.isArray(list)) return []
  for (const n of list) {
    if (!n || typeof n !== "object") continue
    if (!n.id || seen.has(n.id)) {
      n.id = makeNodeId(n.kind === "group" ? "grp" : "lyr")
    }
    seen.add(n.id)
    if (n.kind === "group" && Array.isArray(n.children)) {
      dedupeTreeIds(n.children, seen)
    }
  }
  return list
}

export function normalizeLayerTree(rawList) {
  if (!Array.isArray(rawList)) return []
  return dedupeTreeIds(rawList.map((n, i) => normalizeLayerNode(n, i)))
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
        ...(engType === "deriva" ? { derivaConfig: normalizeDerivaConfig(payload.derivaConfig || scene.derivaConfig || {}) } : {}),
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
  const existingIds = new Set(collectAllNodes(tree).map(n => n.id))
  const node = normalizeLayerNode(rawNode, tree.length)
  // Guarantee fresh unique IDs for the inserted node and any nested children
  dedupeTreeIds([node], existingIds)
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
  let destListBefore = tree
  if (targetParentId) {
    const pHitBefore = findNodeById(tree, targetParentId)
    if (!pHitBefore || pHitBefore.node.kind !== "group") return false
    destListBefore = pHitBefore.node.children
  }
  const [removed] = hit.list.splice(hit.index, 1)
  const destList = destListBefore
  const idx = typeof targetIndex === "number"
    ? Math.max(0, Math.min(destList.length, targetIndex))
    : destList.length
  destList.splice(idx, 0, removed)
  return true
}

/**
 * Move baseado em âncora visual (100% imune a erro de off-by-one no Drag & Drop!):
 * Remove `nodeId` PRIMEIRO e depois resolve a posição real de `anchorId`.
 *   - position === "before": visualmente ACIMA na lista top-down (= índice maior no array!)
 *   - position === "after":  visualmente ABAIXO na lista top-down (= índice menor no array!)
 *   - position === "inside": dentro do grupo `anchorId` (topo do grupo)
 */
export function moveNodeRelative(tree, nodeId, anchorId, position = "before") {
  if (!nodeId || !anchorId || nodeId === anchorId) return false
  const src = findNodeById(tree, nodeId)
  if (!src) return false
  // Prevent dropping a group onto or inside its own descendant
  if (containsNodeId(src.node, anchorId)) return false
  const [removed] = src.list.splice(src.index, 1)
  const anchor = findNodeById(tree, anchorId)
  if (!anchor) {
    // Fallback safety: never lose the node!
    src.list.splice(Math.min(src.index, src.list.length), 0, removed)
    return false
  }
  if (position === "inside" && anchor.node.kind === "group") {
    anchor.node.children.push(removed)
    return true
  }
  const insertIdx = position === "before" ? anchor.index + 1 : anchor.index
  anchor.list.splice(Math.max(0, Math.min(anchor.list.length, insertIdx)), 0, removed)
  return true
}

/**
 * Move um nó 1 passo para cima (+1 = frente/topo) ou para baixo (-1 = fundo)
 * dentro da sua própria lista pai (usado pelos botões ↑ e ↓).
 */
export function moveNodeByDelta(tree, nodeId, delta = 0) {
  const hit = findNodeById(tree, nodeId)
  if (!hit || !delta) return false
  const nextIdx = Math.max(0, Math.min(hit.list.length - 1, hit.index + delta))
  if (nextIdx === hit.index) return false
  const [removed] = hit.list.splice(hit.index, 1)
  hit.list.splice(nextIdx, 0, removed)
  return true
}

export function wrapNodesInGroup(tree, nodeIds = [], groupName = "Novo Grupo") {
  const rawIds = Array.isArray(nodeIds) ? nodeIds : [nodeIds]
  const idSet = new Set(rawIds.filter(Boolean))
  if (idSet.size === 0) {
    return insertNodeInTree(tree, { kind: "group", name: groupName, children: [] })
  }
  // Find first matching node so we insert the group in its parent list (works inside nested groups too!)
  let targetList = tree
  let insertAt = tree.length
  for (const id of idSet) {
    const hit = findNodeById(tree, id)
    if (hit) {
      targetList = hit.list
      insertAt = hit.index
      break
    }
  }
  // Do not wrap a descendant if its ancestor is already being wrapped
  const topIds = Array.from(idSet).filter(id => {
    for (const other of idSet) {
      if (other === id) continue
      const oHit = findNodeById(tree, other)
      if (oHit && containsNodeId(oHit.node, id)) return false
    }
    return true
  })
  // Collect nodes in compositing order (bottom -> top)
  const ordered = []
  function collectOrdered(list) {
    for (const n of list || []) {
      if (topIds.includes(n.id)) ordered.push(n.id)
      else if (n.kind === "group" && Array.isArray(n.children)) collectOrdered(n.children)
    }
  }
  collectOrdered(tree)

  const children = []
  for (const id of ordered) {
    const h = findNodeById(tree, id)
    if (!h) continue
    if (h.list === targetList && h.index < insertAt) insertAt--
    children.push(h.list.splice(h.index, 1)[0])
  }
  const existingIds = new Set(collectAllNodes(tree).map(n => n.id))
  const grp = normalizeLayerNode({
    kind: "group",
    name: groupName,
    children,
  }, Math.max(0, insertAt))
  dedupeTreeIds([grp], existingIds)
  targetList.splice(Math.max(0, Math.min(insertAt, targetList.length)), 0, grp)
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

/**
 * Retorna true apenas se existir algum nó com `solo: true` que esteja
 * EFETIVAMENTE visível (nenhum grupo ancestral oculto ou opacidade 0!).
 */
export function hasAnySoloInTree(tree) {
  function walk(list, parentVisible) {
    for (const n of list || []) {
      const vis = parentVisible && n.visible !== false && (n.opacity ?? 1) > 0.001
      if (!vis) continue
      if (n.solo) return true
      if (n.kind === "group" && walk(n.children, vis)) return true
    }
    return false
  }
  return walk(tree, true)
}

export function subtreeHasActiveSolo(node) {
  if (!node || node.visible === false || (node.opacity ?? 1) <= 0.001) return false
  if (node.solo) return true
  if (node.kind === "group" && Array.isArray(node.children)) {
    return node.children.some(ch => subtreeHasActiveSolo(ch))
  }
  return false
}

export function groupHasVisibleRenderableContent(node, soloMode = false) {
  if (!node || node.visible === false || (node.opacity ?? 1) <= 0.001) return false
  if (node.kind !== "group") return !soloMode || Boolean(node.solo)
  const childSolo = soloMode && !node.solo
  for (const ch of node.children || []) {
    if (groupHasVisibleRenderableContent(ch, childSolo)) return true
  }
  return false
}
