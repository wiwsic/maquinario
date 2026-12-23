// ═══════════════════════════════════════════════════════════════════════════
// packages/engine/src/decks/fbo-pool.js
//
// Pool Sob Demanda (Lazy) de FBOs 16-bit HDR (`WebGLRenderTarget`):
//   - FBO = "tela invisível" na VRAM da placa de vídeo usada apenas quando
//     uma camada ou grupo realmente precisa de isolamento (ex.: Post-FX no
//     Grupo, Post-FX na Camada, ou aninhamento de Grupos).
//   - ZERO alocação de VRAM para camadas/grupos limpos sem FX.
//   - Reutiliza alvos entre frames sem GC churn nem vazamento de memória.
// ═══════════════════════════════════════════════════════════════════════════
import { createPipelineRenderTarget, estimateRenderTargetsVramMb } from "./hdr-targets.js"

export function createFboPool({ halfFloat = true } = {}) {
  const entries = [] // { rt, w, h, depthBuffer, inUse }

  function acquire(width, height, { depthBuffer = false } = {}) {
    const W = Math.max(1, Math.round(Number(width) || 1280))
    const H = Math.max(1, Math.round(Number(height) || 720))

    // Reuse an existing free target with matching dimensions & depth config
    for (const e of entries) {
      if (!e.inUse && e.w === W && e.h === H && e.depthBuffer === Boolean(depthBuffer)) {
        e.inUse = true
        return e.rt
      }
    }

    // Resize an existing free target with matching depth config instead of allocating anew
    for (const e of entries) {
      if (!e.inUse && e.depthBuffer === Boolean(depthBuffer)) {
        e.rt.setSize(W, H)
        e.w = W
        e.h = H
        e.inUse = true
        return e.rt
      }
    }

    // Allocate lazily on demand
    const rt = createPipelineRenderTarget(W, H, { halfFloat, depthBuffer: Boolean(depthBuffer) })
    const entry = { rt, w: W, h: H, depthBuffer: Boolean(depthBuffer), inUse: true }
    entries.push(entry)
    return rt
  }

  function release(rt) {
    if (!rt) return
    for (const e of entries) {
      if (e.rt === rt) {
        e.inUse = false
        return
      }
    }
  }

  function releaseAll() {
    for (const e of entries) e.inUse = false
  }

  function trimUnused(keepMax = 6) {
    let unused = 0
    for (let i = entries.length - 1; i >= 0; i--) {
      if (!entries[i].inUse) {
        unused++
        if (unused > keepMax) {
          try { entries[i].rt.dispose() } catch {}
          entries.splice(i, 1)
        }
      }
    }
  }

  function getStats() {
    let inUse = 0
    for (const e of entries) if (e.inUse) inUse++
    return {
      total: entries.length,
      inUse,
      vramMb: estimateRenderTargetsVramMb(entries.map(e => e.rt)),
    }
  }

  function getRenderTargets() {
    return entries.map(e => e.rt)
  }

  function dispose() {
    for (const e of entries) {
      try { e.rt.dispose() } catch {}
    }
    entries.length = 0
  }

  return {
    acquire,
    release,
    releaseAll,
    trimUnused,
    getStats,
    getRenderTargets,
    dispose,
  }
}
