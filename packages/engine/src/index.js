// ═══════════════════════════════════════════════════════════════════════════
// @maquinario/engine — Entry Point Público
// ═══════════════════════════════════════════════════════════════════════════
export { detectHalfFloatSupport, createPipelineRenderTarget, estimateRenderTargetsVramMb } from "./decks/hdr-targets.js"
export { createDeckMixer, MIXER_TRANSITIONS, getTransitionIndex, normalizeTransitionId } from "./decks/deck-mixer.js"
export { createPostFxRunner, CLASSIC_POSTFX_IDS, SPECIAL_POSTFX_IDS, ALL_POSTFX_OPTIONS, COLOR_FILTER_OPTIONS } from "./decks/postfx-runner.js"
export { createPhysarumRunner } from "./decks/physarum-runner.js"
export { createDeckEngine } from "./decks/deck-engine.js"
export { createDualStage } from "./decks/dual-stage.js"

export { createSceneStore, CURATED_SHOW_COLLECTIONS } from "./core/scene-store.js"
export { createScene, cloneSceneAsCopy, normalizeLegacyTrackToScene, sceneToSetTrackEntry, createSetManifest } from "./core/scene-schema.js"
export { createLayerCompositor, LAYER_BLEND_MODES, LAYER_MODULATE_MODES, LAYER_TEXT_FONTS, normalizeUnifiedLayer } from "./core/layer-compositor.js"
export { createPostFxStack } from "./core/postfx-stack.js"
export { createPhysarumAutoAgents, PHYSARUM_V2_PROFILES, PHYSARUM_V2_LIST } from "./core/physarum-auto-agents.js"
export { createPerfMonitor } from "./core/perf-monitor.js"
export { createVisionML, VISION_ML_EFFECTS, VISION_ML_MAP, normalizeVisionMlEffect } from "./core/vision-ml.js"
export { CURATED_POSTFX_SPECS, CURATED_POSTFX_IDS, createCuratedPostFX } from "./shaders/curated-postfx.js"
