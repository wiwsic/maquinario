<script lang="ts">
  import type { Snippet } from 'svelte';
  import { workspace } from '$lib/apofenia/workspace.svelte';

  let {
    id,
    idx,
    label,
    colIndex,
    keepMounted = false,
    headerRight,
    children,
  }: {
    id: string;
    idx: string;
    label: string;
    colIndex: number;
    keepMounted?: boolean;
    headerRight?: Snippet;
    children: Snippet;
  } = $props();

  let panelEl = $state<HTMLElement | null>(null);
  let canDrag = $state(false);
  let dropPos = $state<'before' | 'after' | null>(null);

  let minimized = $derived(workspace.isMinimized(id));
  let hidden = $derived(workspace.isHidden(id));
  let customHeight = $derived(workspace.heights[id]);
  let isDragging = $derived(workspace.draggedId === id);
  let isWide = $derived(workspace.getSpan(id) === 2);
  let locked = $derived(workspace.locked);

  function startResize(e: PointerEvent) {
    if (locked || !panelEl) return;
    e.preventDefault();
    e.stopPropagation();
    const startY = e.clientY;
    const startH = panelEl.getBoundingClientRect().height;
    const maxH = Math.max(280, window.innerHeight * 0.88);
    const onMove = (ev: PointerEvent) => {
      const next = Math.max(84, Math.min(maxH, startH + (ev.clientY - startY)));
      workspace.setHeight(id, next);
    };
    const onUp = () => {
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
    class:has-height={typeof customHeight === 'number' && !minimized}
    class:drop-before={dropPos === 'before'}
    class:drop-after={dropPos === 'after'}
    style={!minimized && typeof customHeight === 'number' ? `height:${customHeight}px;` : ''}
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
      dropPos = e.clientY < r.top + r.height * 0.5 ? 'before' : 'after';
    }}
    ondragleave={() => { dropPos = null; }}
    ondrop={(e) => {
      if (locked || !workspace.draggedId || workspace.draggedId === id) return;
      e.preventDefault();
      e.stopPropagation();
      const before = dropPos !== 'after';
      dropPos = null;
      workspace.movePanel(workspace.draggedId, colIndex, id, before);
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
            title="Arrastar para remanejar este bloco"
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
              class="ctl-btn span-btn {isWide ? 'active' : ''}"
              onclick={() => workspace.toggleSpan(id)}
              title={isWide ? 'Voltar para largura normal (1 coluna)' : 'Expandir este bloco no topo (2× largo)'}
              aria-label={isWide ? 'Largura 1x' : 'Expandir 2x'}
            >{isWide ? '1×' : '2×'}</button>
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
        <!-- svelte-ignore a11y_no_static_element_interactions -->
        <div
          class="panel-resizer"
          title="Arraste para fixar altura (scroll interno sutil) · 2× clique volta para altura automática"
          onpointerdown={startResize}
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
    padding: 12px 13px;
    display: flex;
    flex-direction: column;
    gap: 10px;
    flex: 0 0 auto;
    transition: border-color 140ms ease, box-shadow 140ms ease;
  }
  .st-panel:hover:not(.locked) {
    border-color: var(--line-strong);
  }
  .st-panel.wide {
    border-color: rgba(223, 176, 106, 0.45);
  }
  .st-panel.has-height {
    overflow: hidden;
  }
  .st-panel.has-height > .st-panel-body {
    overflow-y: auto;
    padding-right: 4px;
  }
  .st-panel.minimized {
    padding-top: 9px;
    padding-bottom: 9px;
    gap: 0;
  }
  .st-panel.dragging {
    opacity: 0.45;
    border: 1.5px dashed var(--gold);
  }
  .st-panel.drop-before {
    box-shadow: 0 -2px 0 var(--gold);
  }
  .st-panel.drop-after {
    box-shadow: 0 2px 0 var(--gold);
  }

  .st-panel-title {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding-bottom: 8px;
    border-bottom: 1px solid var(--line);
    user-select: none;
  }
  .st-panel.minimized .st-panel-title {
    border-bottom: 0;
    padding-bottom: 0;
  }

  .title-left {
    display: flex;
    align-items: center;
    gap: 7px;
    min-width: 0;
    flex: 1;
  }
  .title-right {
    display: flex;
    align-items: center;
    gap: 6px;
    flex-shrink: 0;
  }
  .lbl {
    font-family: var(--serif);
    font-size: 18px;
    font-weight: 400;
    line-height: 1.1;
    color: var(--ink);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .idx {
    font-family: var(--mono);
    font-size: 10px;
    font-weight: 600;
    color: var(--gold);
    background: var(--gold-bg);
    border: 1px solid rgba(223, 176, 106, 0.35);
    border-radius: 4px;
    padding: 1px 5px;
    flex-shrink: 0;
  }
  .drag-handle {
    cursor: grab;
    color: var(--dim);
    font-family: var(--mono);
    font-size: 12px;
    letter-spacing: -1px;
    padding: 2px 3px;
    line-height: 1;
    flex-shrink: 0;
    opacity: 0.55;
    transition: opacity 120ms ease, color 120ms ease;
  }
  .st-panel:hover .drag-handle {
    opacity: 1;
    color: var(--gold);
  }
  .drag-handle:active { cursor: grabbing; }

  .ctl-group {
    display: inline-flex;
    align-items: center;
    gap: 3px;
    opacity: 0.48;
    transition: opacity 120ms ease;
  }
  .st-panel:hover .ctl-group,
  .st-panel:focus-within .ctl-group,
  .st-panel.minimized .ctl-group {
    opacity: 1;
  }
  .ctl-btn {
    min-width: 22px;
    height: 22px;
    padding: 0 5px;
    border-radius: 5px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    font-family: var(--mono);
    font-size: 10.5px;
    font-weight: 600;
    background: var(--card);
    color: var(--muted);
    border: 1px solid var(--line);
    cursor: pointer;
    transition: all 100ms ease;
  }
  .ctl-btn:hover {
    background: var(--card-hi);
    color: var(--ink);
    border-color: var(--line-strong);
  }
  .ctl-btn.active {
    background: var(--gold-bg);
    color: var(--gold);
    border-color: var(--gold);
  }
  .ctl-btn.hide:hover {
    background: var(--red);
    color: #faf7f2;
    border-color: var(--red);
  }

  .st-panel-body {
    display: flex;
    flex-direction: column;
    gap: 9px;
    min-height: 0;
    flex: 1;
  }

  .panel-resizer {
    position: absolute;
    left: 10px;
    right: 10px;
    bottom: 0;
    height: 7px;
    cursor: ns-resize;
    z-index: 4;
  }
  .panel-resizer::after {
    content: "";
    position: absolute;
    left: 50%;
    bottom: 2px;
    transform: translateX(-50%);
    width: 34px;
    height: 2px;
    border-radius: 2px;
    background: var(--line-strong);
    opacity: 0;
    transition: opacity 120ms ease, background 120ms ease;
  }
  .st-panel:hover > .panel-resizer::after { opacity: 0.7; }
  .panel-resizer:hover::after { opacity: 1; background: var(--gold); }
</style>
