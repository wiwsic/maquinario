<script lang="ts">
  import { workspace, PANEL_DEFS, DESK_DEFS, type ColMode } from '$lib/apofenia/workspace.svelte';

  const COL_MODES: { id: ColMode; label: string }[] = [
    { id: '2', label: '2 Col' },
    { id: '3', label: '3 Col' },
    { id: '4', label: '4 Col ↔' },
    { id: 'wide', label: 'Wide ↔' },
  ];

  let popEl = $state<HTMLElement | null>(null);

  $effect(() => {
    if (!workspace.popoverOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target) return;
      if (popEl && popEl.contains(target)) return;
      if (target.closest('#station-layout-btn')) return;
      workspace.popoverOpen = false;
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') workspace.popoverOpen = false;
    };
    document.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  });
</script>

{#if workspace.popoverOpen}
  <div
    bind:this={popEl}
    class="layout-popover"
    role="dialog"
    aria-label="Layout dos painéis do Cockpit"
  >
    <div class="sec-hdr">
      <span>Workspace · {DESK_DEFS[workspace.activeDesk].label}</span>
      <button
        type="button"
        class="mini-x"
        onclick={() => { workspace.popoverOpen = false; }}
        aria-label="Fechar"
      >✕</button>
    </div>

    <div class="st-row">
      {#each COL_MODES as m}
        <button
          type="button"
          class="st-btn {workspace.cols === m.id ? 'active' : ''}"
          style="flex:1"
          onclick={() => workspace.setCols(m.id)}
        >{m.label}</button>
      {/each}
    </div>

    <div class="st-row">
      <button
        type="button"
        class="st-btn {workspace.compact ? 'active' : ''}"
        style="flex:1"
        onclick={() => workspace.toggleCompact()}
      >Compacto</button>
      <button
        type="button"
        class="st-btn {workspace.pgmPreviewHidden ? 'active' : ''}"
        onclick={() => workspace.togglePgmPreviewHidden()}
        title="Ocultar ou mostrar a tela do meio (PGM)"
      >{workspace.pgmPreviewHidden ? '👁‍🗨 PGM Off' : '👁 PGM On'}</button>
      <button type="button" class="st-btn" onclick={() => workspace.setAllMinimized(true)}>− Todos</button>
      <button type="button" class="st-btn" onclick={() => workspace.setAllMinimized(false)}>+ Todos</button>
      <button type="button" class="st-btn danger" onclick={() => workspace.reset()}>↺ Padrão</button>
    </div>

    <div class="sec-hdr">
      <span>Painéis visíveis (clique para mostrar/ocultar)</span>
      <span class="st-muted">{PANEL_DEFS.length - workspace.hidden.length}/{PANEL_DEFS.length}</span>
    </div>

    <div class="panel-grid">
      {#each PANEL_DEFS.filter(p => p.id !== 'patcher') as p}
        {@const hidden = workspace.isHidden(p.id)}
        <button
          type="button"
          class="panel-chip {hidden ? 'off' : 'on'}"
          onclick={() => workspace.setHidden(p.id, !hidden)}
          title={hidden ? `Mostrar ${p.label}` : `Ocultar ${p.label}`}
        >
          <span class="dot">{hidden ? '○' : '●'}</span>
          <span class="p-idx">{p.idx}</span>
          <span class="p-lbl">{p.label}</span>
        </button>
      {/each}
    </div>

    <div class="st-muted tip">
      Arraste <strong>⋮⋮</strong> para reordenar · Arraste a <strong>borda direita (↔)</strong> ou use <strong>‹ 5c ›</strong> p/ largura horizontal · Puxe a <strong>borda inferior (↕)</strong> ou o <strong>canto (⤡)</strong> p/ altura &amp; 2D (2× clique = auto).
    </div>
  </div>
{/if}

<style>
  .layout-popover {
    position: fixed;
    top: 52px;
    left: 14px;
    z-index: 950;
    width: min(410px, 94vw);
    max-height: calc(100vh - 68px);
    overflow-y: auto;
    background: var(--panel);
    color: var(--ink);
    border: 1px solid var(--line-strong);
    border-radius: 10px;
    box-shadow: var(--shadow-lg);
    padding: 14px;
    display: flex;
    flex-direction: column;
    gap: 11px;
  }
  .sec-hdr {
    font-family: var(--mono);
    font-size: 10.5px;
    font-weight: 600;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: var(--gold);
    border-bottom: 1px solid var(--line);
    padding-bottom: 6px;
    display: flex;
    align-items: center;
    justify-content: space-between;
  }
  .mini-x {
    width: 22px;
    height: 22px;
    border-radius: 5px;
    background: var(--card);
    color: var(--muted);
    border: 1px solid var(--line);
    cursor: pointer;
    font-size: 11px;
  }
  .mini-x:hover { background: var(--red); color: #faf7f2; border-color: var(--red); }
  .panel-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 5px;
  }
  .panel-chip {
    display: flex;
    align-items: center;
    gap: 5px;
    padding: 6px 8px;
    border-radius: 6px;
    font-family: var(--sans);
    font-size: 11.5px;
    text-align: left;
    cursor: pointer;
    border: 1px solid var(--line);
    background: var(--card);
    color: var(--ink);
    min-width: 0;
  }
  .panel-chip.on { border-color: var(--line-strong); }
  .panel-chip.on .dot { color: var(--gold); }
  .panel-chip.off { opacity: 0.5; background: var(--void); color: var(--muted); }
  .p-idx { font-family: var(--mono); font-size: 10px; color: var(--muted); flex-shrink: 0; }
  .p-lbl { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .tip { line-height: 1.45; padding-top: 4px; border-top: 1px solid var(--line); }
</style>
