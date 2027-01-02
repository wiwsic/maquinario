// ═══════════════════════════════════════════════════════════════════════════
// @maquinario/engine — Entry Point Público
// ═══════════════════════════════════════════════════════════════════════════
export { detectHalfFloatSupport, createPipelineRenderTarget, estimateRenderTargetsVramMb } from "./decks/hdr-targets.js"
export { createDeckMixer, MIXER_TRANSITIONS, getTransitionIndex, normalizeTransitionId } from "./decks/deck-mixer.js"
export { createPostFxRunner, CLASSIC_POSTFX_IDS, SPECIAL_POSTFX_IDS, ALL_POSTFX_OPTIONS, COLOR_FILTER_OPTIONS } from "./decks/postfx-runner.js"
export { createPhysarumRunner } from "./decks/physarum-runner.js"
export {
  createDerivaRunner,
  DERIVA_MODES,
  DERIVA_MASKS,
  DERIVA_MORPH_SHAPES,
  DERIVA_EXTRA_MASK_KINDS,
  PERSONA_STYLES,
  PERSONA_BODY_TYPES,
  PERSONA_MOVE_MODES,
  DERIVA_GIF_MASK_CATS,
  DERIVA_CURATED_GIF_MASKS,
  DERIVA_BORDER_MODES,
  DERIVA_EDGE_DRIFTS,
  DERIVA_MASK_PATHS,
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
export { createDeckEngine } from "./decks/deck-engine.js"
export { createDualStage } from "./decks/dual-stage.js"
export { createFboPool } from "./decks/fbo-pool.js"
export { createLayerTreeEngine } from "./decks/layer-tree-engine.js"
export {
  LAYER_TREE_SCHEMA_VERSION,
  GENERATIVE_LAYER_KINDS,
  MEDIA_LAYER_KINDS,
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

export { createSceneStore, CURATED_SHOW_COLLECTIONS } from "./core/scene-store.js"
export { createScene, cloneSceneAsCopy, normalizeLegacyTrackToScene, sceneToSetTrackEntry, createSetManifest } from "./core/scene-schema.js"
export { createLayerCompositor, LAYER_BLEND_MODES, LAYER_MODULATE_MODES, LAYER_TEXT_FONTS, normalizeUnifiedLayer } from "./core/layer-compositor.js"
export { createPostFxStack } from "./core/postfx-stack.js"
export { createPhysarumAutoAgents, PHYSARUM_V2_PROFILES, PHYSARUM_V2_LIST } from "./core/physarum-auto-agents.js"
export { createPerfMonitor } from "./core/perf-monitor.js"
export { createVisionML, VISION_ML_EFFECTS, VISION_ML_MAP, ML_SIGNAL_MODEL_MAP, getModelsForMlSignals, normalizeVisionMlEffect } from "./core/vision-ml.js"
export { CURATED_POSTFX_SPECS, CURATED_POSTFX_IDS, createCuratedPostFX } from "./shaders/curated-postfx.js"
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
