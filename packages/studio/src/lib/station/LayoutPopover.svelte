<script lang="ts">
  import { workspace, PANEL_DEFS, DESK_DEFS } from '$lib/apofenia/workspace.svelte';
  import MqIcon from './MqIcon.svelte';

  let popEl = $state<HTMLElement | null>(null);
  let saveName = $state('');
  let saveFeedback = $state('');

  let hiddenCount = $derived(workspace.hidden.length);

  function handleSaveNamed() {
    const trimmed = saveName.trim();
    if (!trimmed) return;
    const saved = workspace.saveNamedLayout(trimmed);
    if (saved) {
      saveFeedback = `Salvo: ${saved.name}`;
      saveName = '';
      setTimeout(() => (saveFeedback = ''), 2400);
    }
  }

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
    aria-label="Layouts e Painéis"
  >
    <div class="sec-hdr">
      <span>MESA DE TRABALHO · {DESK_DEFS[workspace.activeDesk].label}</span>
      <button
        type="button"
        class="mini-x"
        onclick={() => { workspace.popoverOpen = false; }}
        aria-label="Fechar"
      ><MqIcon name="close" size={11} /></button>
    </div>

    <div class="desk-row">
      {#each DESK_DEFS as d (d.id)}
        <button
          type="button"
          class="st-btn {workspace.activeDesk === d.id && !workspace.activeNamedId ? 'gold-btn' : ''}"
          style="flex:1;"
          onclick={() => workspace.selectDesk(d.id)}
          title={d.label}
        >{d.shortLabel}</button>
      {/each}
      <button
        type="button"
        class="st-btn {workspace.locked ? 'gold-btn' : ''}"
        onclick={() => workspace.toggleLocked()}
        title="Travar arrasto e redimensionamento dos blocos"
      ><MqIcon name={workspace.locked ? 'lock' : 'unlock'} size={12} /> {workspace.locked ? 'Travado' : 'Livre'}</button>
    </div>

    <div class="save-box">
      <div class="sub-lbl">Salvar layout</div>
      <div class="st-row">
        <input
          type="text"
          class="st-input"
          style="flex:1; font-size:11px; padding:4px 7px;"
          placeholder="Nome do layout…"
          bind:value={saveName}
          onkeydown={(e) => { if (e.key === 'Enter') handleSaveNamed(); }}
        />
        <button
          type="button"
          class="st-btn gold-btn"
          onclick={handleSaveNamed}
          disabled={!saveName.trim()}
        ><MqIcon name="save" size={12} /> Salvar</button>
      </div>
      {#if saveFeedback}
        <div class="save-ok">{saveFeedback}</div>
      {/if}
    </div>

    {#if workspace.namedLayouts.length > 0}
      <div class="sec-hdr">
        <span>LAYOUTS SALVOS</span>
        <span class="st-muted">{workspace.namedLayouts.length}</span>
      </div>
      <div class="named-list">
        {#each workspace.namedLayouts as nl (nl.id)}
          <div class="named-row {workspace.activeNamedId === nl.id ? 'is-active' : ''}">
            <button
              type="button"
              class="named-load"
              onclick={() => workspace.loadNamedLayout(nl.id)}
            >
              <span class="mq-led {workspace.activeNamedId === nl.id ? 'on' : ''}"></span>
              <span>{nl.name}</span>
            </button>
            <button
              type="button"
              class="mini-x"
              onclick={() => workspace.saveNamedLayout(nl.name)}
              title="Sobrescrever"
            ><MqIcon name="save" size={11} /></button>
            <button
              type="button"
              class="mini-x danger"
              onclick={() => workspace.deleteNamedLayout(nl.id)}
              title="Excluir"
            ><MqIcon name="close" size={11} /></button>
          </div>
        {/each}
      </div>
    {/if}

    <div class="st-row" style="flex-wrap:wrap;">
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
      ><MqIcon name={workspace.pgmPreviewHidden ? 'eye-off' : 'eye'} size={12} /> {workspace.pgmPreviewHidden ? 'PGM Off' : 'PGM On'}</button>
      <button type="button" class="st-btn" onclick={() => workspace.setAllMinimized(true)}>− Todos</button>
      <button type="button" class="st-btn" onclick={() => workspace.setAllMinimized(false)}>+ Todos</button>
      <button type="button" class="st-btn danger" onclick={() => workspace.reset()} title="Restaurar fábrica"><MqIcon name="reset" size={11} /> Padrão</button>
    </div>

    <div class="sec-hdr">
      <span>PAINÉIS</span>
      <div style="display:flex; align-items:center; gap:6px;">
        {#if hiddenCount > 0}
          <button type="button" class="st-btn gold-btn" style="padding:2px 6px; font-size:9.5px;" onclick={() => workspace.showAllPanels()}>
            Mostrar todos ({hiddenCount})
          </button>
        {/if}
        <span class="st-muted">{PANEL_DEFS.length - hiddenCount}/{PANEL_DEFS.length}</span>
      </div>
    </div>

    <div class="panel-grid">
      {#each PANEL_DEFS as p (p.id)}
        {@const hidden = workspace.isHidden(p.id)}
        <button
          type="button"
          class="panel-chip {hidden ? 'off' : 'on'}"
          onclick={() => workspace.setHidden(p.id, !hidden)}
          title={hidden ? `Mostrar ${p.label}` : `Ocultar ${p.label}`}
        >
          <span class="mq-led {hidden ? '' : 'on'}"></span>
          <span class="p-idx">{p.idx}</span>
          <span class="p-lbl">{p.shortLabel}</span>
        </button>
      {/each}
    </div>

    <div class="st-muted tip">
      Arraste a barra superior para mover · bordas direita/inferior/canto redimensionam.
    </div>
  </div>
{/if}

<style>
  .layout-popover {
    position: fixed;
    top: 56px;
    right: 12px;
    z-index: 950;
    width: min(420px, 95vw);
    max-height: calc(100vh - 70px);
    overflow-y: auto;
    background: var(--panel);
    color: var(--ink);
    border: 1px solid var(--line-strong);
    border-radius: 2px;
    box-shadow: 0 18px 44px rgba(0, 0, 0, 0.78);
    padding: 12px;
    display: flex;
    flex-direction: column;
    gap: 10px;
  }
  .desk-row {
    display: flex;
    align-items: center;
    gap: 5px;
    flex-wrap: wrap;
  }
  .sec-hdr {
    font-family: var(--mono);
    font-size: 10px;
    font-weight: 600;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: var(--gold);
    border-bottom: 1px solid var(--line);
    padding-bottom: 5px;
    display: flex;
    align-items: center;
    justify-content: space-between;
  }
  .sub-lbl {
    font-family: var(--mono);
    font-size: 9.5px;
    color: var(--muted);
    text-transform: uppercase;
    letter-spacing: 0.06em;
    margin-bottom: 5px;
  }
  .save-box {
    background: var(--void);
    border: 1px solid var(--line);
    border-radius: 2px;
    padding: 8px;
  }
  .save-ok {
    margin-top: 5px;
    font-family: var(--mono);
    font-size: 10px;
    color: var(--gold);
  }
  .gold-btn {
    background: var(--gold-bg);
    border-color: var(--gold);
    color: var(--gold);
  }
  .named-list {
    display: flex;
    flex-direction: column;
    gap: 4px;
  }
  .named-row {
    display: flex;
    align-items: center;
    gap: 4px;
    padding: 4px 6px;
    border-radius: 2px;
    background: var(--void);
    border: 1px solid var(--line);
  }
  .named-row.is-active {
    border-color: var(--gold);
    background: var(--gold-bg);
  }
  .named-load {
    appearance: none;
    background: transparent;
    border: none;
    color: var(--ink);
    font-family: var(--mono);
    font-size: 11px;
    display: flex;
    align-items: center;
    gap: 6px;
    flex: 1;
    text-align: left;
    cursor: pointer;
  }
  .mini-x {
    appearance: none;
    background: transparent;
    border: 1px solid var(--line);
    color: var(--muted);
    border-radius: 2px;
    width: 22px;
    height: 22px;
    cursor: pointer;
    display: inline-flex;
    align-items: center;
    justify-content: center;
  }
  .mini-x:hover { border-color: var(--gold); color: var(--gold); }
  .mini-x.danger:hover { border-color: var(--red); color: var(--red); }

  .panel-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 5px;
  }
  .panel-chip {
    appearance: none;
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 5px 7px;
    border-radius: 2px;
    background: var(--void);
    border: 1px solid var(--line);
    color: var(--ink);
    font-family: var(--mono);
    font-size: 10.5px;
    cursor: pointer;
    text-align: left;
    transition: border-color 90ms ease;
  }
  .panel-chip.on { border-color: rgba(223, 176, 106, 0.35); }
  .panel-chip.off { opacity: 0.5; color: var(--muted); border-style: dashed; }
  .panel-chip:hover { border-color: var(--gold); opacity: 1; }
  .p-idx {
    font-family: var(--mono);
    font-size: 9px;
    color: var(--gold);
    background: rgba(223, 176, 106, 0.12);
    padding: 1px 4px;
    border-radius: 2px;
  }
  .p-lbl { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .tip { font-size: 10px; line-height: 1.4; }
</style>
