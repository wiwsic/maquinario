<script lang="ts">
  import type { Snippet } from 'svelte';
  import {
    workspace,
    GRID_COLS,
    GRID_ROW_H,
    GRID_GAP,
    type TabKey,
  } from '$lib/apofenia/workspace.svelte';
  import MqIcon from './MqIcon.svelte';

  let {
    id,
    idx,
    label,
    tab,
    containerWidth,
    keepMounted = false,
    headerRight,
    children,
  }: {
    id: string;
    idx: string;
    label: string;
    tab: TabKey;
    containerWidth: number;
    keepMounted?: boolean;
    headerRight?: Snippet;
    children: Snippet;
  } = $props();

  let minimized = $derived(workspace.isMinimized(id));
  let hidden = $derived(workspace.isHidden(id));
  let locked = $derived(workspace.locked);
  let focused = $derived(workspace.focusedPanelId === id);
  let focusSplit = $derived(focused && id !== 'create_preview' && workspace.focusPreviewVisible);
  let rect = $derived(workspace.getRect(tab, id));

  let isMobile = $derived(containerWidth > 0 && containerWidth < 900);
  let colW = $derived(Math.max(18, (Math.max(900, containerWidth) - GRID_GAP * (GRID_COLS - 1)) / GRID_COLS));

  // Local smooth visual offset while dragging / resizing this panel
  let dragDelta = $state<{ x: number; y: number } | null>(null);
  let resizePx = $state<{ w: number; h: number } | null>(null);
  let activeMode = $state<'drag' | 'resize' | null>(null);

  let pxLeft = $derived(rect.x * (colW + GRID_GAP));
  let pxTop = $derived(rect.y * (GRID_ROW_H + GRID_GAP));
  let pxW = $derived(rect.w * colW + Math.max(0, rect.w - 1) * GRID_GAP);
  let pxH = $derived(rect.h * GRID_ROW_H + Math.max(0, rect.h - 1) * GRID_GAP);

  let styleStr = $derived.by(() => {
    if (focusSplit) return `--fp-w:${workspace.focusPreviewWidthPct}vw;`;
    if (isMobile || focused) return '';
    const w = resizePx ? resizePx.w : pxW;
    const h = resizePx ? resizePx.h : pxH;
    const tx = dragDelta ? dragDelta.x : 0;
    const ty = dragDelta ? dragDelta.y : 0;
    return `left:${pxLeft}px; top:${pxTop}px; width:${w}px; height:${h}px; transform:translate3d(${tx}px, ${ty}px, 0);`;
  });

  function onWindowKeydown(e: KeyboardEvent) {
    if (!focused || e.key !== 'Escape') return;
    // Let higher modals (e.g. ParamModPopover / SaveSceneModal) handle Escape first!
    if (document.querySelector('.mod-backdrop, .sm-backdrop, .se-backdrop')) return;
    e.preventDefault();
    workspace.closeFocusPanel();
  }

  function startDrag(e: PointerEvent) {
    if (locked || isMobile || focused || e.button !== 0) return;
    // Don't hijack clicks on buttons inside header
    if ((e.target as HTMLElement)?.closest('button, input, select')) return;
    e.preventDefault();
    e.stopPropagation();

    const startClientX = e.clientX;
    const startClientY = e.clientY;
    const startRect = { ...workspace.getRect(tab, id) };
    const startLeft = startRect.x * (colW + GRID_GAP);
    const startTop = startRect.y * (GRID_ROW_H + GRID_GAP);
    const stepX = colW + GRID_GAP;
    const stepY = GRID_ROW_H + GRID_GAP;

    let lastGridX = startRect.x;
    let lastGridY = startRect.y;

    activeMode = 'drag';
    dragDelta = { x: 0, y: 0 };
    workspace.interaction = { id, tab, mode: 'drag', ghost: { ...startRect } };

    const onMove = (ev: PointerEvent) => {
      const dxPx = ev.clientX - startClientX;
      const dyPx = ev.clientY - startClientY;
      const curRect = workspace.getRect(tab, id);
      const curLeft = curRect.x * stepX;
      const curTop = curRect.y * stepY;

      // Visual floating delta relative to live snapped cell so panel tracks pointer 1:1
      dragDelta = {
        x: (startLeft + dxPx) - curLeft,
        y: (startTop + dyPx) - curTop,
      };

      const targetX = Math.max(0, Math.min(GRID_COLS - curRect.w, Math.round((startLeft + dxPx) / stepX)));
      const targetY = Math.max(0, Math.round((startTop + dyPx) / stepY));

      if (targetX !== lastGridX || targetY !== lastGridY) {
        const dir = { dx: targetX - lastGridX, dy: targetY - lastGridY };
        lastGridX = targetX;
        lastGridY = targetY;
        workspace.updatePanelRect(tab, id, { x: targetX, y: targetY, w: curRect.w, h: curRect.h }, dir, false);
        // Re-sync floating delta after snap
        const updated = workspace.getRect(tab, id);
        dragDelta = {
          x: (startLeft + dxPx) - updated.x * stepX,
          y: (startTop + dyPx) - updated.y * stepY,
        };
      }
    };

    const onUp = () => {
      activeMode = null;
      dragDelta = null;
      workspace.commitInteraction();
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  }

  function startResize(e: PointerEvent, axis: 'x' | 'y' | 'xy') {
    if (locked || isMobile || e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();

    const startClientX = e.clientX;
    const startClientY = e.clientY;
    const startRect = { ...workspace.getRect(tab, id) };
    const startWpx = startRect.w * colW + Math.max(0, startRect.w - 1) * GRID_GAP;
    const startHpx = startRect.h * GRID_ROW_H + Math.max(0, startRect.h - 1) * GRID_GAP;
    const stepX = colW + GRID_GAP;
    const stepY = GRID_ROW_H + GRID_GAP;

    let lastW = startRect.w;
    let lastH = startRect.h;

    activeMode = 'resize';
    resizePx = { w: startWpx, h: startHpx };
    workspace.interaction = { id, tab, mode: 'resize', ghost: { ...startRect } };

    const onMove = (ev: PointerEvent) => {
      const dxPx = axis === 'y' ? 0 : ev.clientX - startClientX;
      const dyPx = axis === 'x' ? 0 : ev.clientY - startClientY;
      const curRect = workspace.getRect(tab, id);

      const liveWpx = Math.max(150, Math.min(containerWidth - curRect.x * stepX, startWpx + dxPx));
      const liveHpx = Math.max(110, Math.min(1400, startHpx + dyPx));
      resizePx = { w: liveWpx, h: liveHpx };

      const nextW = axis === 'y' ? curRect.w : Math.max(4, Math.min(GRID_COLS - curRect.x, Math.round((liveWpx + GRID_GAP) / stepX)));
      const nextH = axis === 'x' ? curRect.h : Math.max(4, Math.min(44, Math.round((liveHpx + GRID_GAP) / stepY)));

      if (nextW !== lastW || nextH !== lastH) {
        const dir = { dx: nextW - lastW, dy: nextH - lastH };
        lastW = nextW;
        lastH = nextH;
        workspace.updatePanelRect(tab, id, { x: curRect.x, y: curRect.y, w: nextW, h: nextH }, dir, false);
      }
    };

    const onUp = () => {
      activeMode = null;
      resizePx = null;
      workspace.commitInteraction();
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  }
</script>

<svelte:window onkeydown={onWindowKeydown} />

{#if !hidden}
  {#if focused}
    <!-- svelte-ignore a11y_click_events_have_key_events a11y_no_static_element_interactions -->
    <div
      class="panel-focus-backdrop"
      onclick={() => workspace.closeFocusPanel()}
      aria-hidden="true"
    ></div>
  {/if}
  <section
    class="st-panel {focused ? 'is-focused' : isMobile ? 'is-mobile' : 'is-grid2d'} {focusSplit ? 'with-split-preview' : ''} {minimized && !focused ? 'minimized' : ''} {locked ? 'locked' : ''} {activeMode === 'drag' ? 'is-dragging' : ''} {activeMode === 'resize' ? 'is-resizing' : ''}"
    style={styleStr}
    data-panel-id={id}
  >
    <!-- svelte-ignore a11y_no_static_element_interactions -->
    <div
      class="st-panel-title {!locked && !isMobile && !focused ? 'is-draggable' : ''}"
      onpointerdown={startDrag}
      title={!locked && !focused ? 'Arraste a barra de título para mover para qualquer linha/coluna (empurra outros blocos!)' : ''}
    >
      <div class="title-left">
        {#if !locked && !focused}
          <span class="drag-handle" aria-hidden="true">⋮⋮</span>
        {/if}
        <span class="idx">{idx}</span>
        <span class="lbl">{label}</span>
        {#if focused}
          <span class="focus-pill">MODO FOCO</span>
        {/if}
      </div>

      <div class="title-right">
        {#if headerRight}
          {@render headerRight()}
        {/if}
        <div class="ctl-group">
          {#if focused && id !== 'create_preview' && !workspace.focusPreviewVisible}
            <button
              type="button"
              class="ctl-btn expand is-active"
              onclick={() => workspace.setFocusPreviewVisible(true)}
              title="Mostrar Preview ao lado"
            ><MqIcon name="focus" size={12} /> Preview</button>
          {/if}
          <button
            type="button"
            class="ctl-btn expand {focused ? 'is-active' : ''}"
            onclick={() => workspace.toggleFocusPanel(id)}
            title={focused ? 'Recolher Modo Foco (Esc)' : 'Expandir com Preview ao lado'}
            aria-label={focused ? 'Recolher Modo Foco' : 'Expandir bloco em Modo Foco'}
          >
            {#if focused}
              <MqIcon name="collapse" size={11} /> Recolher
            {:else}
              <MqIcon name="expand" size={11} />
            {/if}
          </button>
          {#if !focused}
            {#if !locked}
              <button
                type="button"
                class="ctl-btn"
                onclick={() => workspace.resetPanelSize(tab, id)}
                title="Restaurar tamanho padrão"
                aria-label="Restaurar tamanho padrão"
              ><MqIcon name="reset" size={11} /></button>
            {/if}
            <button
              type="button"
              class="ctl-btn"
              onclick={() => workspace.setMinimized(id, !minimized, tab)}
              title={minimized ? 'Expandir bloco' : 'Recolher bloco'}
              aria-label={minimized ? 'Expandir bloco' : 'Recolher bloco'}
            ><MqIcon name={minimized ? 'plus' : 'minus'} size={11} /></button>
            {#if !locked}
              <button
                type="button"
                class="ctl-btn hide"
                onclick={() => workspace.setHidden(id, true, tab)}
                title="Ocultar bloco (re-exibir em Layouts)"
                aria-label="Ocultar bloco"
              ><MqIcon name="close" size={11} /></button>
            {/if}
          {/if}
        </div>
      </div>
    </div>

    {#if keepMounted || !minimized || focused}
      <div class="st-panel-body" style={minimized && !focused ? 'display:none;' : ''}>
        {@render children()}
      </div>
      {#if !locked && !minimized && !isMobile && !focused}
        <!-- Horizontal Right-Edge Resizer -->
        <!-- svelte-ignore a11y_no_static_element_interactions -->
        <div
          class="panel-resizer-x"
          title="Redimensionar largura"
          onpointerdown={(e) => startResize(e, 'x')}
        ></div>
        <!-- Vertical Bottom-Edge Resizer -->
        <!-- svelte-ignore a11y_no_static_element_interactions -->
        <div
          class="panel-resizer-y"
          title="Redimensionar altura · 2× clique restaura"
          onpointerdown={(e) => startResize(e, 'y')}
          ondblclick={() => workspace.resetPanelSize(tab, id)}
        ></div>
        <!-- Diagonal Corner 2D Resizer -->
        <!-- svelte-ignore a11y_no_static_element_interactions -->
        <div
          class="panel-resizer-xy"
          title="Redimensionar largura + altura · 2× clique restaura"
          onpointerdown={(e) => startResize(e, 'xy')}
          ondblclick={() => workspace.resetPanelSize(tab, id)}
        ></div>
      {/if}
    {/if}
  </section>
{:else if keepMounted}
  <div style="display:none;" aria-hidden="true">
    {@render children()}
  </div>
{/if}

<style>
  .st-panel {
    background: var(--panel);
    border: 1px solid var(--line);
    border-radius: 2px;
    padding: 9px 11px;
    display: flex;
    flex-direction: column;
    gap: 8px;
    min-width: 0;
    overflow: hidden;
  }
  .st-panel.is-grid2d {
    position: absolute;
    transition:
      left 170ms cubic-bezier(0.22, 1, 0.36, 1),
      top 170ms cubic-bezier(0.22, 1, 0.36, 1),
      width 170ms cubic-bezier(0.22, 1, 0.36, 1),
      height 170ms cubic-bezier(0.22, 1, 0.36, 1),
      border-color 140ms ease,
      box-shadow 140ms ease;
    will-change: left, top, width, height, transform;
  }
  .st-panel.is-mobile {
    position: relative;
    width: 100%;
    margin-bottom: 9px;
  }
  .panel-focus-backdrop {
    position: fixed;
    inset: 0;
    z-index: 6400;
    background: rgba(9, 8, 7, 0.78);
    backdrop-filter: blur(5px);
    animation: pf-fade-in 140ms ease;
  }
  .st-panel.is-focused {
    position: fixed;
    top: 50%;
    left: 50%;
    transform: translate(-50%, -50%);
    width: min(92vw, 980px);
    height: min(86vh, 840px);
    z-index: 6500;
    padding: 14px 16px;
    gap: 10px;
    border: 1px solid rgba(223, 176, 106, 0.58);
    box-shadow: 0 28px 80px rgba(0, 0, 0, 0.85), 0 0 0 1px rgba(223, 176, 106, 0.18);
    background: var(--panel);
    animation: pf-pop-in 150ms cubic-bezier(0.22, 1, 0.36, 1);
  }
  .st-panel.is-focused.with-split-preview {
    top: 16px;
    bottom: 16px;
    right: 16px;
    left: calc(var(--fp-w, 46vw) + 10px);
    width: auto;
    height: auto;
    transform: none;
    animation: pf-fade-in 140ms ease;
  }
  @media (max-width: 900px) {
    .st-panel.is-focused.with-split-preview {
      left: 10px;
      right: 10px;
      top: calc(38vh + 16px);
      bottom: 10px;
    }
  }
  @keyframes pf-fade-in {
    from { opacity: 0; }
    to { opacity: 1; }
  }
  @keyframes pf-pop-in {
    from { opacity: 0; transform: translate(-50%, -48%) scale(0.97); }
    to { opacity: 1; transform: translate(-50%, -50%) scale(1); }
  }
  .focus-pill {
    font-family: var(--mono);
    font-size: 9px;
    font-weight: 700;
    letter-spacing: 0.08em;
    color: var(--gold);
    background: rgba(223, 176, 106, 0.14);
    border: 1px solid var(--gold);
    padding: 1px 5px;
    border-radius: 2px;
    flex-shrink: 0;
  }
  .ctl-btn.expand {
    color: var(--muted);
    gap: 4px;
  }
  .ctl-btn.expand.is-active {
    background: rgba(223, 176, 106, 0.14);
    border-color: var(--gold);
    color: var(--gold);
    padding: 0 7px;
    height: 21px;
    font-size: 10px;
  }
  .st-panel:hover:not(.locked) {
    border-color: var(--line-strong);
  }
  .st-panel.is-dragging {
    transition: none;
    z-index: 45;
    border-color: var(--gold);
    box-shadow: 0 14px 36px rgba(0, 0, 0, 0.65), 0 0 0 1px rgba(223, 176, 106, 0.55);
    opacity: 0.96;
    user-select: none;
  }
  .st-panel.is-resizing {
    transition: none;
    z-index: 45;
    border-color: var(--gold);
    box-shadow: 0 10px 28px rgba(0, 0, 0, 0.55), 0 0 0 1px rgba(223, 176, 106, 0.5);
    user-select: none;
  }
  .st-panel.minimized {
    padding-top: 8px;
    padding-bottom: 8px;
    gap: 0;
  }

  .st-panel-title {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding-bottom: 7px;
    border-bottom: 1px solid var(--line);
    user-select: none;
    flex-shrink: 0;
  }
  .st-panel-title.is-draggable {
    cursor: grab;
  }
  .st-panel.is-dragging .st-panel-title {
    cursor: grabbing;
  }
  .st-panel.minimized .st-panel-title {
    padding-bottom: 0;
    border-bottom: none;
  }
  .title-left {
    display: flex;
    align-items: center;
    gap: 6px;
    min-width: 0;
  }
  .drag-handle {
    color: var(--dim);
    font-family: var(--mono);
    font-size: 12px;
    padding: 0 2px;
    line-height: 1;
  }
  .st-panel-title.is-draggable:hover .drag-handle { color: var(--gold); }
  .idx {
    font-family: var(--mono);
    font-size: 9px;
    font-weight: 700;
    color: var(--gold);
    background: rgba(223, 176, 106, 0.10);
    border: 1px solid rgba(223, 176, 106, 0.30);
    padding: 1px 4px;
    border-radius: 2px;
    flex-shrink: 0;
  }
  .lbl {
    font-family: var(--serif);
    font-size: 14.5px;
    font-weight: 400;
    color: var(--ink);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .title-right {
    display: flex;
    align-items: center;
    gap: 5px;
    flex-shrink: 0;
  }
  .ctl-group {
    display: inline-flex;
    align-items: center;
    gap: 2px;
  }
  .ctl-btn {
    appearance: none;
    background: transparent;
    border: 1px solid var(--line);
    color: var(--muted);
    border-radius: 2px;
    font-family: var(--mono);
    font-size: 10px;
    font-weight: 600;
    min-width: 21px;
    height: 21px;
    padding: 0 4px;
    cursor: pointer;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    transition: border-color 90ms ease, color 90ms ease;
  }
  .ctl-btn:hover { border-color: var(--gold); color: var(--gold); }
  .ctl-btn.hide:hover { border-color: var(--red); color: var(--red); }

  .st-panel-body {
    display: flex;
    flex-direction: column;
    gap: 8px;
    min-width: 0;
    min-height: 0;
    flex: 1 1 auto;
    overflow-y: auto;
    overflow-x: hidden;
    padding-right: 3px;
  }
  .st-panel-body::-webkit-scrollbar { width: 5px; }
  .st-panel-body::-webkit-scrollbar-thumb { background: rgba(237, 231, 220, 0.16); border-radius: 99px; }

  /* 2D Resizers: Right (X), Bottom (Y), Corner (XY) */
  .panel-resizer-x {
    position: absolute;
    top: 30px;
    right: -2px;
    bottom: 16px;
    width: 8px;
    cursor: ew-resize;
    z-index: 6;
  }
  .panel-resizer-x:hover::after {
    content: '';
    position: absolute;
    top: 22%;
    bottom: 22%;
    left: 3px;
    width: 2px;
    border-radius: 2px;
    background: var(--gold);
  }
  .panel-resizer-y {
    position: absolute;
    left: 16px;
    right: 18px;
    bottom: -2px;
    height: 8px;
    cursor: ns-resize;
    z-index: 6;
  }
  .panel-resizer-y:hover::after {
    content: '';
    position: absolute;
    left: 32%;
    right: 32%;
    top: 3px;
    height: 2px;
    border-radius: 2px;
    background: var(--gold);
  }
  .panel-resizer-xy {
    position: absolute;
    right: 2px;
    bottom: 2px;
    width: 15px;
    height: 15px;
    cursor: nwse-resize;
    z-index: 8;
    opacity: 0.5;
    background: linear-gradient(135deg, transparent 45%, var(--muted) 45%, var(--muted) 55%, transparent 55%, transparent 70%, var(--muted) 70%, var(--muted) 80%, transparent 80%);
    transition: opacity 120ms ease;
  }
  .panel-resizer-xy:hover {
    opacity: 1;
    background: linear-gradient(135deg, transparent 45%, var(--gold) 45%, var(--gold) 55%, transparent 55%, transparent 70%, var(--gold) 70%, var(--gold) 80%, transparent 80%);
  }
</style>
