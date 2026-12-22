<script lang="ts">
  import type { Snippet } from 'svelte';
  import { workspace } from '$lib/apofenia/workspace.svelte';

  let {
    id,
    idx,
    label,
    keepMounted = false,
    headerRight,
    children,
  }: {
    id: string;
    idx: string;
    label: string;
    keepMounted?: boolean;
    headerRight?: Snippet;
    children: Snippet;
  } = $props();

  let panelEl = $state<HTMLElement | null>(null);
  let canDrag = $state(false);
  let dropPos = $state<'before' | 'after' | null>(null);
  let resizing = $state<false | 'x' | 'y' | 'xy'>(false);

  let minimized = $derived(workspace.isMinimized(id));
  let hidden = $derived(workspace.isHidden(id));
  let customHeight = $derived(workspace.heights[id]);
  let colSpan = $derived(workspace.getColSpan(id));
  let isDragging = $derived(workspace.draggedId === id);
  let isWide = $derived(colSpan >= 8);
  let locked = $derived(workspace.locked);

  function startResize(e: PointerEvent, mode: 'x' | 'y' | 'xy') {
    if (locked || !panelEl) return;
    e.preventDefault();
    e.stopPropagation();
    resizing = mode;

    const startX = e.clientX;
    const startY = e.clientY;
    const rect = panelEl.getBoundingClientRect();
    const startH = rect.height;
    const startSpan = workspace.getColSpan(id);
    const parentW = panelEl.parentElement?.getBoundingClientRect().width || window.innerWidth;
    const colUnit = Math.max(40, parentW / 12);
    const maxH = Math.max(320, window.innerHeight * 0.88);

    const onMove = (ev: PointerEvent) => {
      if (mode === 'y' || mode === 'xy') {
        const nextH = Math.max(110, Math.min(maxH, startH + (ev.clientY - startY)));
        workspace.setHeight(id, nextH);
      }
      if (mode === 'x' || mode === 'xy') {
        const deltaCols = Math.round((ev.clientX - startX) / colUnit);
        const nextSpan = Math.max(3, Math.min(12, startSpan + deltaCols));
        if (nextSpan !== workspace.getColSpan(id)) {
          workspace.setColSpan(id, nextSpan);
        }
      }
    };
    const onUp = () => {
      resizing = false;
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  }
</script>

{#if !hidden}
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <section
    bind:this={panelEl}
    class="st-panel"
    class:minimized
    class:locked
    class:wide={isWide}
    class:dragging={isDragging}
    class:resizing={Boolean(resizing)}
    class:has-height={typeof customHeight === 'number' && !minimized}
    class:drop-before={dropPos === 'before'}
    class:drop-after={dropPos === 'after'}
    style="grid-column: span {colSpan}; {!minimized && typeof customHeight === 'number' ? `height:${customHeight}px;` : ''}"
    draggable={!locked && canDrag}
    ondragstart={(e) => {
      if (locked || !canDrag) { e.preventDefault(); return; }
      workspace.draggedId = id;
      if (e.dataTransfer) {
        e.dataTransfer.effectAllowed = 'move';
        try { e.dataTransfer.setData('text/plain', id); } catch {}
      }
    }}
    ondragend={() => {
      canDrag = false;
      workspace.draggedId = null;
      dropPos = null;
    }}
    ondragover={(e) => {
      if (locked || !workspace.draggedId || workspace.draggedId === id) return;
      e.preventDefault();
      if (!panelEl) return;
      const r = panelEl.getBoundingClientRect();
      dropPos = e.clientX < r.left + r.width * 0.5 ? 'before' : 'after';
    }}
    ondragleave={() => { dropPos = null; }}
    ondrop={(e) => {
      if (locked || !workspace.draggedId || workspace.draggedId === id) return;
      e.preventDefault();
      e.stopPropagation();
      const before = dropPos !== 'after';
      dropPos = null;
      workspace.reorderPanel(workspace.draggedId, id, before);
      workspace.draggedId = null;
    }}
  >
    <div class="st-panel-title">
      <div class="title-left">
        {#if !locked}
          <span
            class="drag-handle"
            role="button"
            tabindex="-1"
            title="Arrastar para reordenar este bloco na grade"
            aria-label="Arrastar painel"
            onpointerdown={() => { canDrag = true; }}
            onpointerup={() => { canDrag = false; }}
          >⋮⋮</span>
        {/if}
        <span class="idx">{idx}</span>
        <span class="lbl">{label}</span>
      </div>

      <div class="title-right">
        {#if headerRight}
          {@render headerRight()}
        {/if}
        <div class="ctl-group">
          {#if !locked}
            <button
              type="button"
              class="ctl-btn"
              onclick={() => workspace.setColSpan(id, colSpan - 1)}
              disabled={colSpan <= 3}
              title="Diminuir largura ({colSpan}/12 colunas)"
              aria-label="Diminuir largura"
            >‹</button>
            <button
              type="button"
              class="ctl-btn span-btn {isWide ? 'active' : ''}"
              onclick={() => workspace.toggleWide(id)}
              title="Alternar largura ({colSpan}/12 colunas) · ou arraste a borda direita"
              aria-label="Alternar largura"
            >{colSpan}c</button>
            <button
              type="button"
              class="ctl-btn"
              onclick={() => workspace.setColSpan(id, colSpan + 1)}
              disabled={colSpan >= 12}
              title="Aumentar largura ({colSpan}/12 colunas)"
              aria-label="Aumentar largura"
            >›</button>
          {/if}
          {#if typeof customHeight === 'number' && !locked && !minimized}
            <button
              type="button"
              class="ctl-btn"
              onclick={() => workspace.setHeight(id, null)}
              title="Restaurar altura automática"
              aria-label="Altura automática"
            >↕</button>
          {/if}
          <button
            type="button"
            class="ctl-btn"
            onclick={() => workspace.setMinimized(id, !minimized)}
            title={minimized ? 'Expandir painel' : 'Recolher painel'}
            aria-label={minimized ? 'Expandir painel' : 'Recolher painel'}
          >{minimized ? '+' : '−'}</button>
          {#if !locked}
            <button
              type="button"
              class="ctl-btn hide"
              onclick={() => workspace.setHidden(id, true)}
              title="Ocultar painel (restaure em ⊞ Painéis)"
              aria-label="Ocultar painel"
            >✕</button>
          {/if}
        </div>
      </div>
    </div>

    {#if keepMounted || !minimized}
      <div class="st-panel-body" style={minimized ? 'display:none;' : ''}>
        {@render children()}
      </div>
      {#if !locked && !minimized}
        <!-- Horizontal Right-Edge Resizer (↔) -->
        <!-- svelte-ignore a11y_no_static_element_interactions -->
        <div
          class="panel-resizer-x"
          title="Arraste para aumentar/diminuir largura horizontal ({colSpan}/12 col)"
          onpointerdown={(e) => startResize(e, 'x')}
        ></div>
        <!-- Vertical Bottom-Edge Resizer (↕) -->
        <!-- svelte-ignore a11y_no_static_element_interactions -->
        <div
          class="panel-resizer-y"
          title="Arraste para aumentar/diminuir altura vertical · 2× clique = altura automática"
          onpointerdown={(e) => startResize(e, 'y')}
          ondblclick={() => workspace.setHeight(id, null)}
        ></div>
        <!-- Diagonal Corner 2D Resizer (⤡) -->
        <!-- svelte-ignore a11y_no_static_element_interactions -->
        <div
          class="panel-resizer-xy"
          title="Arraste para redimensionar largura + altura ao mesmo tempo"
          onpointerdown={(e) => startResize(e, 'xy')}
          ondblclick={() => workspace.setHeight(id, null)}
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
    position: relative;
    background: var(--panel);
    border: 1px solid var(--line);
    border-radius: 10px;
    padding: 11px 13px;
    display: flex;
    flex-direction: column;
    gap: 9px;
    min-width: 0;
    align-self: start;
    transition: border-color 140ms ease, box-shadow 140ms ease;
  }
  .st-panel:hover:not(.locked) {
    border-color: var(--line-strong);
  }
  .st-panel.resizing {
    border-color: var(--gold);
    box-shadow: 0 0 0 1px rgba(223, 176, 106, 0.35);
    user-select: none;
  }
  .st-panel.has-height {
    overflow: hidden;
  }
  .st-panel.has-height > .st-panel-body {
    overflow-y: auto;
    padding-right: 4px;
    flex: 1 1 auto;
    min-height: 0;
  }
  .st-panel.minimized {
    padding-top: 8px;
    padding-bottom: 8px;
    gap: 0;
  }
  .st-panel.dragging {
    opacity: 0.45;
    border: 1.5px dashed var(--gold);
  }
  .st-panel.drop-before {
    box-shadow: -3px 0 0 var(--gold);
  }
  .st-panel.drop-after {
    box-shadow: 3px 0 0 var(--gold);
  }

  .st-panel-title {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding-bottom: 7px;
    border-bottom: 1px solid var(--line);
    user-select: none;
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
    cursor: grab;
    padding: 0 2px;
    line-height: 1;
  }
  .drag-handle:hover { color: var(--gold); }
  .drag-handle:active { cursor: grabbing; }
  .idx {
    font-family: var(--mono);
    font-size: 9.5px;
    font-weight: 700;
    color: var(--gold);
    background: rgba(223, 176, 106, 0.12);
    border: 1px solid rgba(223, 176, 106, 0.25);
    padding: 1px 5px;
    border-radius: 4px;
    flex-shrink: 0;
  }
  .lbl {
    font-family: var(--serif);
    font-size: 15.5px;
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
    border-radius: 4px;
    font-family: var(--mono);
    font-size: 10px;
    font-weight: 600;
    min-width: 20px;
    height: 20px;
    padding: 0 4px;
    cursor: pointer;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    transition: all 100ms ease;
  }
  .ctl-btn:hover:not(:disabled) { border-color: var(--gold); color: var(--gold); }
  .ctl-btn:disabled { opacity: 0.3; cursor: default; }
  .ctl-btn.span-btn.active { border-color: var(--gold); color: var(--gold); background: rgba(223, 176, 106, 0.14); }
  .ctl-btn.hide:hover { border-color: var(--red); color: var(--red); }

  .st-panel-body {
    display: flex;
    flex-direction: column;
    gap: 8px;
    min-width: 0;
  }

  /* 2D Resizers: Right (X), Bottom (Y), Corner (XY) */
  .panel-resizer-x {
    position: absolute;
    top: 28px;
    right: -3px;
    bottom: 14px;
    width: 7px;
    cursor: ew-resize;
    z-index: 6;
  }
  .panel-resizer-x:hover::after {
    content: '';
    position: absolute;
    top: 25%;
    bottom: 25%;
    left: 2px;
    width: 2px;
    border-radius: 2px;
    background: var(--gold);
  }
  .panel-resizer-y {
    position: absolute;
    left: 14px;
    right: 16px;
    bottom: -3px;
    height: 7px;
    cursor: ns-resize;
    z-index: 6;
  }
  .panel-resizer-y:hover::after {
    content: '';
    position: absolute;
    left: 35%;
    right: 35%;
    top: 2px;
    height: 2px;
    border-radius: 2px;
    background: var(--gold);
  }
  .panel-resizer-xy {
    position: absolute;
    right: 2px;
    bottom: 2px;
    width: 14px;
    height: 14px;
    cursor: nwse-resize;
    z-index: 8;
    opacity: 0.45;
    background: linear-gradient(135deg, transparent 45%, var(--muted) 45%, var(--muted) 55%, transparent 55%, transparent 70%, var(--muted) 70%, var(--muted) 80%, transparent 80%);
    transition: opacity 120ms ease;
  }
  .panel-resizer-xy:hover {
    opacity: 1;
    background: linear-gradient(135deg, transparent 45%, var(--gold) 45%, var(--gold) 55%, transparent 55%, transparent 70%, var(--gold) 70%, var(--gold) 80%, transparent 80%);
  }

  @media (max-width: 1024px) {
    .st-panel { grid-column: span 12 !important; }
  }
</style>
