<script lang="ts">
  import { stageBridge } from '$lib/apofenia/bridge.svelte';

  let {
    layer,
    scope = 'scene',
    isLayerTree = false,
    aspectRatio = 16 / 9,
    onClose,
  }: {
    layer: any;
    scope?: 'scene' | 'global' | 'master';
    isLayerTree?: boolean;
    aspectRatio?: number;
    onClose?: () => void;
  } = $props();

  let overlayEl = $state<HTMLDivElement | null>(null);
  let dragMode = $state<'move' | 'scale' | 'rotate' | null>(null);
  let startClientX = 0;
  let startClientY = 0;
  let startX = 0;
  let startY = 0;
  let startScale = 1;
  let startRot = 0;
  let startDist = 1;
  let startAngle = 0;
  let centerPxX = 0;
  let centerPxY = 0;

  // Compute exact percentage box matching layer-compositor.js cover/contain/stretch math
  let boxDims = $derived.by(() => {
    const boxAspect = Number(aspectRatio) > 0.1 ? Number(aspectRatio) : 16 / 9;
    const srcAspect = typeof layer?.aspect === 'number' && layer.aspect > 0.05 ? layer.aspect : boxAspect;
    const fit = layer?.fit || 'cover';
    let baseW = 100;
    let baseH = 100;
    if (fit === 'cover') {
      if (srcAspect > boxAspect) {
        baseW = (srcAspect / boxAspect) * 100;
        baseH = 100;
      } else {
        baseW = 100;
        baseH = (boxAspect / srcAspect) * 100;
      }
    } else if (fit === 'contain') {
      if (srcAspect > boxAspect) {
        baseW = 100;
        baseH = (boxAspect / srcAspect) * 100;
      } else {
        baseW = (srcAspect / boxAspect) * 100;
        baseH = 100;
      }
    }
    const sc = Math.max(0.05, Number(layer?.scale) || 1);
    const rawW = baseW * sc;
    const rawH = baseH * sc;
    const rawLeft = 50 + (Number(layer?.x) || 0) * 0.5;
    const rawTop = 50 + (Number(layer?.y) || 0) * 0.5;
    // Keep interactive handles always reachable inside the preview frame even at cover / 100%+ scale
    return {
      wPct: Math.max(14, Math.min(82, rawW)),
      hPct: Math.max(14, Math.min(58, rawH)),
      leftPct: Math.max(12, Math.min(88, rawLeft)),
      topPct: Math.max(24, Math.min(84, rawTop)),
      rot: Number(layer?.rotation) || 0,
    };
  });

  function patch(p: Record<string, any>) {
    if (!layer?.id) return;
    if (isLayerTree) {
      stageBridge.send('ltUpdateNode', { scope: scope === 'master' || scope === 'global' ? 'master' : 'scene', id: layer.id, patch: p });
    } else {
      stageBridge.send('layerUpdate', { id: layer.id, patch: p, scope: scope === 'master' ? 'global' : scope });
    }
  }

  function startDrag(e: PointerEvent, mode: 'move' | 'scale' | 'rotate') {
    if (!overlayEl || !layer?.id) return;
    e.preventDefault();
    e.stopPropagation();
    const rect = overlayEl.getBoundingClientRect();
    dragMode = mode;
    startClientX = e.clientX;
    startClientY = e.clientY;
    startX = Number(layer.x) || 0;
    startY = Number(layer.y) || 0;
    startScale = Number(layer.scale) || 1;
    startRot = Number(layer.rotation) || 0;
    centerPxX = rect.left + rect.width * (boxDims.leftPct / 100);
    centerPxY = rect.top + rect.height * (boxDims.topPct / 100);
    startDist = Math.max(12, Math.hypot(e.clientX - centerPxX, e.clientY - centerPxY));
    startAngle = Math.atan2(e.clientY - centerPxY, e.clientX - centerPxX);

    const onMove = (ev: PointerEvent) => {
      if (!dragMode) return;
      if (dragMode === 'move') {
        const dxPct = ((ev.clientX - startClientX) / Math.max(1, rect.width * 0.5)) * 100;
        const dyPct = ((ev.clientY - startClientY) / Math.max(1, rect.height * 0.5)) * 100;
        const nx = Math.max(-150, Math.min(150, Math.round(startX + dxPct)));
        const ny = Math.max(-150, Math.min(150, Math.round(startY + dyPct)));
        patch({ x: nx, y: ny });
      } else if (dragMode === 'scale') {
        const curDist = Math.max(8, Math.hypot(ev.clientX - centerPxX, ev.clientY - centerPxY));
        const ratio = curDist / startDist;
        const nextScale = Math.max(0.05, Math.min(5.0, Math.round(startScale * ratio * 100) / 100));
        patch({ scale: nextScale });
      } else if (dragMode === 'rotate') {
        const curAngle = Math.atan2(ev.clientY - centerPxY, ev.clientX - centerPxX);
        let deg = startRot + ((curAngle - startAngle) * 180) / Math.PI;
        while (deg > 180) deg -= 360;
        while (deg < -180) deg += 360;
        if (ev.shiftKey) deg = Math.round(deg / 15) * 15;
        else deg = Math.round(deg);
        patch({ rotation: deg });
      }
    };
    const onUp = () => {
      dragMode = null;
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  }

  function onWheel(e: WheelEvent) {
    if (!layer?.id) return;
    e.preventDefault();
    const step = e.deltaY < 0 ? 1.06 : 1 / 1.06;
    const next = Math.max(0.05, Math.min(5.0, Math.round((Number(layer.scale) || 1) * step * 100) / 100));
    patch({ scale: next });
  }
</script>

<!-- svelte-ignore a11y_no_static_element_interactions -->
<div
  class="tx-overlay"
  class:is-dragging={Boolean(dragMode)}
  bind:this={overlayEl}
  onpointerdown={(e) => startDrag(e, 'move')}
  ondblclick={() => patch({ x: 0, y: 0 })}
  onwheel={onWheel}
  title="Arraste para mover · Cantos para escalar · Roda do mouse para zoom · Duplo clique centraliza"
>
  <!-- Crosshair guide when dragging -->
  {#if dragMode === 'move'}
    <div class="tx-guide-h"></div>
    <div class="tx-guide-v"></div>
  {/if}

  <!-- Interactive Bounding Frame -->
  <div
    class="tx-box"
    style="left:{boxDims.leftPct}%; top:{boxDims.topPct}%; width:{boxDims.wPct}%; height:{boxDims.hPct}%; transform:translate(-50%, -50%) rotate({boxDims.rot}deg);"
  >
    <div class="tx-center-dot"></div>
    <button
      type="button"
      class="tx-handle h-nw"
      aria-label="Escalar canto superior esquerdo"
      onpointerdown={(e) => startDrag(e, 'scale')}
    ></button>
    <button
      type="button"
      class="tx-handle h-ne"
      aria-label="Escalar canto superior direito"
      onpointerdown={(e) => startDrag(e, 'scale')}
    ></button>
    <button
      type="button"
      class="tx-handle h-sw"
      aria-label="Escalar canto inferior esquerdo"
      onpointerdown={(e) => startDrag(e, 'scale')}
    ></button>
    <button
      type="button"
      class="tx-handle h-se"
      aria-label="Escalar canto inferior direito"
      onpointerdown={(e) => startDrag(e, 'scale')}
    ></button>
    <div class="tx-rot-stem"></div>
    <button
      type="button"
      class="tx-rot-handle"
      aria-label="Rotacionar camada"
      title="Arraste para girar (Shift = 15°)"
      onpointerdown={(e) => startDrag(e, 'rotate')}
    >↻</button>
  </div>

  <!-- Compact HUD bar -->
  <div class="tx-hud" onpointerdown={(e) => e.stopPropagation()}>
    <span class="tx-hud-lbl">{scope === 'global' ? '★' : '✥'} {layer?.name || 'Camada'}</span>
    <span class="tx-hud-coords st-mono">
      X:{Math.round(layer?.x || 0)}% Y:{Math.round(layer?.y || 0)}% · {Math.round((layer?.scale || 1) * 100)}%
    </span>
    <button
      type="button"
      class="tx-hud-btn"
      onclick={() => patch({ x: 0, y: 0, scale: 1, rotation: 0 })}
      title="Centralizar e resetar escala"
    >↺</button>
    {#if onClose}
      <button type="button" class="tx-hud-btn" onclick={onClose} title="Ocultar alças do preview">✕</button>
    {/if}
  </div>
</div>

<style>
  .tx-overlay {
    position: absolute;
    inset: 0;
    z-index: 4;
    cursor: grab;
    touch-action: none;
    overflow: hidden;
    user-select: none;
  }
  .tx-overlay.is-dragging { cursor: grabbing; }

  .tx-guide-h {
    position: absolute;
    left: 0;
    right: 0;
    top: 50%;
    height: 1px;
    background: rgba(223, 176, 106, 0.35);
    pointer-events: none;
  }
  .tx-guide-v {
    position: absolute;
    top: 0;
    bottom: 0;
    left: 50%;
    width: 1px;
    background: rgba(223, 176, 106, 0.35);
    pointer-events: none;
  }

  .tx-box {
    position: absolute;
    border: 1.5px solid var(--gold);
    box-shadow: 0 0 0 1px rgba(20, 18, 16, 0.65);
    pointer-events: none;
  }
  .tx-center-dot {
    position: absolute;
    left: 50%;
    top: 50%;
    width: 6px;
    height: 6px;
    border-radius: 99px;
    background: var(--gold);
    transform: translate(-50%, -50%);
    pointer-events: none;
  }
  .tx-handle {
    appearance: none;
    position: absolute;
    width: 12px;
    height: 12px;
    border-radius: 3px;
    background: var(--ink);
    border: 2px solid var(--gold);
    padding: 0;
    pointer-events: auto;
    z-index: 2;
  }
  .h-nw { left: -6px; top: -6px; cursor: nwse-resize; }
  .h-ne { right: -6px; top: -6px; cursor: nesw-resize; }
  .h-sw { left: -6px; bottom: -6px; cursor: nesw-resize; }
  .h-se { right: -6px; bottom: -6px; cursor: nwse-resize; }

  .tx-rot-stem {
    position: absolute;
    left: 50%;
    top: -12px;
    width: 1px;
    height: 12px;
    background: var(--gold);
    transform: translateX(-50%);
    pointer-events: none;
  }
  .tx-rot-handle {
    appearance: none;
    position: absolute;
    left: 50%;
    top: -28px;
    width: 20px;
    height: 20px;
    border-radius: 99px;
    background: var(--bg);
    border: 1.5px solid var(--gold);
    color: var(--gold);
    font-size: 11px;
    line-height: 1;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    padding: 0;
    transform: translateX(-50%);
    cursor: alias;
    pointer-events: auto;
    z-index: 3;
  }

  .tx-hud {
    position: absolute;
    top: 6px;
    left: 6px;
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 3px 7px;
    border-radius: 5px;
    background: rgba(29, 27, 25, 0.88);
    border: 1px solid rgba(223, 176, 106, 0.55);
    backdrop-filter: blur(6px);
    font-size: 10.5px;
    color: var(--ink);
    cursor: default;
    max-width: calc(100% - 110px);
  }
  .tx-hud-lbl {
    font-weight: 600;
    color: var(--gold);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    max-width: 110px;
  }
  .tx-hud-coords { font-size: 10px; color: var(--muted); white-space: nowrap; }
  .tx-hud-btn {
    appearance: none;
    border: 1px solid var(--line-strong);
    background: var(--panel);
    color: var(--ink);
    border-radius: 4px;
    padding: 1px 5px;
    font-size: 10px;
    cursor: pointer;
  }
  .tx-hud-btn:hover { border-color: var(--gold); color: var(--gold); }
</style>
