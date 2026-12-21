// ═══════════════════════════════════════════════════════════════════════════
// src/sources/hydra-node-adapter.js
//
// Source Adapter nativo de primeira classe para o Hydra-Node (`type: "hydra-node"`):
//   - Lê o HTMLCanvasElement WebGL vivo diretamente do `outputRegistry` do
//     Hydra-Node (o0, o1, o2, o3 ou MasterNode) — ZERO tradução para string JS,
//     ZERO perda de shaders customizados (advancedOsc, Image/Video/ASCII/HandTrack),
//     ZERO duplicação de instância Hydra.
//   - Alimenta `THREE.CanvasTexture` diretamente na cadeia de Post-FX, Filtros de Cor,
//     Blackout/Dimmer, Punch FX, Crossfade, Overlays DOM e Calibração do Apofenia.
//   - Controla o ciclo de vida GPU (`setEngineActive`) para pausar os OutputNodes
//     com 0% de custo WebGL quando o usuário troca para Physarum / p5 / Hydra Code.
// ═══════════════════════════════════════════════════════════════════════════
import * as THREE from "three"

export function createHydraNodeAdapter({ getBridge } = {}) {
  let activeCanvas = null
  let activeW = 0
  let activeH = 0
  let texture = null
  let fallbackCanvas = null
  let fallbackTexture = null
  let active = false
  let targetOutputId = ""
  const state = {
    status: "aguardando output…",
    outputLabel: "o0",
  }

  function resolveBridge() {
    if (typeof getBridge === "function") {
      try { return getBridge() } catch {}
    }
    if (typeof window !== "undefined" && window.__APOFENIA_HYDRA_NODE_BRIDGE__) {
      return window.__APOFENIA_HYDRA_NODE_BRIDGE__
    }
    return null
  }

  function ensureFallbackTexture() {
    if (fallbackTexture) return fallbackTexture
    if (typeof document === "undefined") return null
    fallbackCanvas = document.createElement("canvas")
    fallbackCanvas.width = 16
    fallbackCanvas.height = 16
    const ctx = fallbackCanvas.getContext("2d")
    if (ctx) {
      ctx.fillStyle = "#050505"
      ctx.fillRect(0, 0, 16, 16)
    }
    fallbackTexture = new THREE.CanvasTexture(fallbackCanvas)
    fallbackTexture.minFilter = THREE.LinearFilter
    fallbackTexture.magFilter = THREE.LinearFilter
    return fallbackTexture
  }

  function bindCanvas(canvas) {
    if (canvas === activeCanvas && texture && canvas && activeW === canvas.width && activeH === canvas.height) {
      return texture
    }
    if (texture) {
      try { texture.dispose() } catch {}
      texture = null
    }
    activeCanvas = canvas || null
    activeW = activeCanvas ? activeCanvas.width : 0
    activeH = activeCanvas ? activeCanvas.height : 0
    if (activeCanvas && activeW > 0 && activeH > 0) {
      texture = new THREE.CanvasTexture(activeCanvas)
      texture.minFilter = THREE.LinearFilter
      texture.magFilter = THREE.LinearFilter
      texture.generateMipmaps = false
    }
    return texture
  }

  function setTargetOutputId(outId) {
    targetOutputId = String(outId || "")
    const bridge = resolveBridge()
    if (bridge && typeof bridge.setTargetOutputId === "function") {
      try { bridge.setTargetOutputId(targetOutputId) } catch {}
    }
  }

  function setActive(want) {
    const next = Boolean(want)
    if (active === next) return
    active = next
    const bridge = resolveBridge()
    if (bridge && typeof bridge.setEngineActive === "function") {
      try { bridge.setEngineActive(active) } catch {}
    }
    if (!active) {
      state.status = "pausado (0% GPU)"
    }
  }

  function tick() {
    const bridge = resolveBridge()
    if (!bridge || typeof bridge.getActiveCanvas !== "function") {
      state.status = "hydra-node bridge ausente"
      return ensureFallbackTexture()
    }
    const info = bridge.getActiveCanvas(targetOutputId)
    const srcCanvas = info && info.canvas ? info.canvas : null
    if (!srcCanvas || srcCanvas.width < 2 || srcCanvas.height < 2) {
      state.status = "aguardando canvas Output…"
      return ensureFallbackTexture()
    }
    const tex = bindCanvas(srcCanvas)
    if (tex) {
      tex.needsUpdate = true
      state.outputLabel = (info && info.label) || "o0"
      state.status = `live: ${state.outputLabel} (${srcCanvas.width}×${srcCanvas.height})`
      return tex
    }
    return ensureFallbackTexture()
  }

  function pause() {
    setActive(false)
  }

  function resume() {
    setActive(true)
  }

  function dispose() {
    setActive(false)
    if (texture) {
      try { texture.dispose() } catch {}
      texture = null
    }
    if (fallbackTexture) {
      try { fallbackTexture.dispose() } catch {}
      fallbackTexture = null
    }
    activeCanvas = null
  }

  return {
    id: "hydra-node",
    state,
    get ready() { return Boolean(activeCanvas && texture) },
    get active() { return active },
    get canvas() { return activeCanvas },
    get texture() { return texture },
    get targetOutputId() { return targetOutputId },
    setTargetOutputId,
    setActive,
    tick,
    pause,
    resume,
    dispose,
  }
}
