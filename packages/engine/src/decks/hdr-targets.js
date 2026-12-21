// ═══════════════════════════════════════════════════════════════════════════
// packages/engine/src/decks/hdr-targets.js
//
// Fábrica de RenderTargets 16-bit Half-Float (RGBA16F) para pipeline de
// qualidade Resolume (sem banding em escuros, feedback sedoso, brilho HDR)
// com fallback automático e seguro para UnsignedByteType em GPUs sem suporte.
// ═══════════════════════════════════════════════════════════════════════════
import * as THREE from "three"

/**
 * Detecta se o WebGLRenderer suporta renderização em RGBA16F (Half-Float).
 * Em WebGL2 exige `EXT_color_buffer_float` ou `EXT_color_buffer_half_float`.
 */
export function detectHalfFloatSupport(renderer) {
  if (!renderer || typeof renderer.getContext !== "function") return false
  try {
    const gl = renderer.getContext()
    if (!gl) return false
    const isWebGL2 =
      typeof WebGL2RenderingContext !== "undefined" &&
      gl instanceof WebGL2RenderingContext
    if (isWebGL2) {
      const extFloat = gl.getExtension("EXT_color_buffer_float")
      const extHalf = gl.getExtension("EXT_color_buffer_half_float")
      // Linear filtering on float/half-float textures (core in WebGL2 for HalfFloat!)
      gl.getExtension("OES_texture_half_float_linear")
      return Boolean(extFloat || extHalf)
    }
    const extHalfTex = gl.getExtension("OES_texture_half_float")
    const extHalfLin = gl.getExtension("OES_texture_half_float_linear")
    const extColorHalf = gl.getExtension("EXT_color_buffer_half_float")
    return Boolean(extHalfTex && extHalfLin && extColorHalf)
  } catch {
    return false
  }
}

/**
 * Cria um WebGLRenderTarget em 16-bit Half-Float (quando suportado e habilitado)
 * ou 8-bit RGBA padrão como fallback transparente.
 */
export function createPipelineRenderTarget(width, height, opts = {}) {
  const w = Math.max(1, Math.round(Number(width) || 1))
  const h = Math.max(1, Math.round(Number(height) || 1))
  const useHalfFloat = Boolean(opts.halfFloat)
  const depthBuffer = Boolean(opts.depthBuffer)
  const stencilBuffer = Boolean(opts.stencilBuffer)
  const samples = Number.isInteger(opts.samples) && opts.samples > 0 ? opts.samples : 0

  const rt = new THREE.WebGLRenderTarget(w, h, {
    type: useHalfFloat ? THREE.HalfFloatType : THREE.UnsignedByteType,
    format: THREE.RGBAFormat,
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    wrapS: THREE.ClampToEdgeWrapping,
    wrapT: THREE.ClampToEdgeWrapping,
    depthBuffer,
    stencilBuffer,
    samples,
  })
  rt.texture.generateMipmaps = false
  rt.userData = {
    ...(rt.userData || {}),
    precision: useHalfFloat ? "16-bit" : "8-bit",
    bytesPerPixel: useHalfFloat ? 8 : 4,
  }
  return rt
}

/**
 * Estima memória VRAM ocupada por uma lista de RenderTargets (em MB).
 */
export function estimateRenderTargetsVramMb(targets = []) {
  let totalBytes = 0
  for (const rt of targets) {
    if (!rt) continue
    const bpp = (rt.userData && rt.userData.bytesPerPixel) || 4
    const depthBpp = rt.depthBuffer ? 4 : 0
    totalBytes += Math.max(1, rt.width) * Math.max(1, rt.height) * (bpp + depthBpp)
  }
  return Math.round((totalBytes / (1024 * 1024)) * 10) / 10
}
