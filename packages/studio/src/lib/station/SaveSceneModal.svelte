<script lang="ts">
  import { untrack } from 'svelte';
  import { stageBridge } from '$lib/apofenia/bridge.svelte';

  let {
    open = $bindable(false),
    initialAction = 'overwrite' as 'overwrite' | 'copy',
  }: {
    open: boolean;
    initialAction?: 'overwrite' | 'copy';
  } = $props();

  let st = $derived(stageBridge.state);
  let activeScene = $derived(st?.activeScene || null);
  let activeEngine = $derived(activeScene?.engineType || st?.sourceMode || 'hydra');
  let showsList = $derived<string[]>(Array.isArray(st?.shows) ? st.shows : []);
  let currentShowId = $derived(st?.showId || '');
  let currentShowName = $derived(st?.showName || currentShowId || 'Set atual');
  let sceneModesCount = $derived(st?.sceneModes?.items?.length || 0);

  let action = $state<'overwrite' | 'copy'>('overwrite');
  let sceneName = $state('');
  let destination = $state<'current-set' | 'existing-set' | 'new-set' | 'library-only'>('current-set');
  let targetSetId = $state('');
  let newSetName = $state('');
  let stayInCurrentSet = $state(true);
  let replaceCurrentSlot = $state(true);
  let thumbDataUrl = $state('');
  let capturingThumb = $state(false);
  let saving = $state(false);

  async function captureThumb() {
    capturingThumb = true;
    try {
      const url = await stageBridge.requestThumbnail();
      if (url) thumbDataUrl = url;
    } finally {
      capturingThumb = false;
    }
  }

  let wasOpen = false;
  $effect(() => {
    const isOpen = open;
    if (!isOpen) {
      wasOpen = false;
      return;
    }
    if (wasOpen) return;
    wasOpen = true;
    untrack(() => {
      action = initialAction === 'copy' ? 'copy' : 'overwrite';
      const baseName = activeScene?.name || 'Minha Cena';
      sceneName = action === 'copy' ? `${baseName} · v2` : baseName;
      destination = currentShowId ? 'current-set' : 'library-only';
      targetSetId = showsList.find((s) => s !== currentShowId) || currentShowId || showsList[0] || '';
      newSetName = '';
      stayInCurrentSet = true;
      replaceCurrentSlot = true;
      thumbDataUrl = activeScene?.thumbnail || '';
      saving = false;
      captureThumb();
    });
  });

  function switchAction(next: 'overwrite' | 'copy') {
    action = next;
    const baseName = activeScene?.name || 'Minha Cena';
    if (next === 'copy') {
      if (!sceneName.trim() || sceneName.trim() === baseName) {
        sceneName = `${baseName} · v2`;
      }
    } else {
      sceneName = baseName;
    }
  }

  function confirmSave() {
    if (saving) return;
    if (destination === 'new-set' && !newSetName.trim()) {
      stageBridge.notify('DIGITE UM NOME PARA O NOVO SET', 'red');
      return;
    }
    saving = true;
    stageBridge.send('sceneSaveModal', {
      action,
      name: sceneName.trim() || activeScene?.name || 'Cena',
      thumbnail: thumbDataUrl,
      destination,
      targetSetId: destination === 'existing-set' ? targetSetId : undefined,
      newSetName: destination === 'new-set' ? newSetName.trim() : undefined,
      stayInCurrentSet,
      replaceCurrentSlot: action === 'copy' && destination === 'current-set' ? replaceCurrentSlot : false,
    });
    open = false;
    saving = false;
  }

  function handleKeydown(e: KeyboardEvent) {
    if (!open) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      open = false;
    }
  }
</script>

<svelte:window onkeydown={handleKeydown} />

{#if open}
  <!-- svelte-ignore a11y_click_events_have_key_events a11y_no_static_element_interactions -->
  <div class="save-modal-backdrop" onclick={() => { open = false; }}>
    <!-- svelte-ignore a11y_click_events_have_key_events a11y_no_noninteractive_element_interactions -->
    <div
      class="save-modal"
      role="dialog"
      tabindex="-1"
      aria-modal="true"
      aria-label="Salvar Cena"
      onclick={(e) => e.stopPropagation()}
    >
      <div class="sm-head">
        <div class="sm-head-left">
          <span class="sm-eyebrow">SALVAR CENA</span>
          <span class="sm-eng-tag eng-{activeEngine}">{activeEngine.toUpperCase()}</span>
          {#if sceneModesCount > 0}
            <span class="sm-modes-pill">{sceneModesCount} {sceneModesCount === 1 ? 'modo' : 'modos'} inclusos</span>
          {/if}
        </div>
        <button
          type="button"
          class="st-btn mini-btn"
          aria-label="Fechar janela de salvamento"
          onclick={() => { open = false; }}
        >✕</button>
      </div>

      <!-- Thumbnail + Ação (Sobrescrever vs Nova Versão) -->
      <div class="sm-top-grid">
        <div class="sm-thumb-col">
          <div class="sm-thumb-frame">
            {#if thumbDataUrl}
              <img src={thumbDataUrl} alt="Miniatura da cena" class="sm-thumb-img" />
            {:else}
              <div class="sm-thumb-empty">{capturingThumb ? 'Capturando…' : 'Sem prévia'}</div>
            {/if}
          </div>
          <button
            type="button"
            class="st-btn mini-btn sm-recap-btn"
            onclick={captureThumb}
            disabled={capturingThumb}
          >{capturingThumb ? 'Capturando…' : '↻ Recapturar thumb'}</button>
        </div>

        <div class="sm-action-col">
          <span class="sm-label">COMO SALVAR</span>
          <div class="sm-choice-row">
            <button
              type="button"
              class="sm-choice {action === 'overwrite' ? 'active' : ''}"
              onclick={() => switchAction('overwrite')}
            >
              <strong>↺ Sobrescrever atual</strong>
              <span>Atualiza esta cena mantendo o mesmo slot</span>
            </button>
            <button
              type="button"
              class="sm-choice {action === 'copy' ? 'active purple' : ''}"
              onclick={() => switchAction('copy')}
            >
              <strong>✦ Nova versão</strong>
              <span>Cria uma variação independente sem alterar a original</span>
            </button>
          </div>

          <label class="sm-field">
            <span class="sm-label">NOME DA CENA</span>
            <input
              class="st-input sm-name-input"
              bind:value={sceneName}
              placeholder="Ex.: Horizonte Líquido · Gravura"
              onkeydown={(e) => { if (e.key === 'Enter') { e.preventDefault(); confirmSave(); } }}
            />
          </label>
        </div>
      </div>

      <!-- Destino: Set atual / Outro Set / Novo Set / Só Biblioteca -->
      <div class="sm-dest-block">
        <span class="sm-label">ONDE GUARDAR</span>
        <div class="sm-dest-grid">
          <button
            type="button"
            class="sm-dest-btn {destination === 'current-set' ? 'active' : ''}"
            onclick={() => { destination = 'current-set'; }}
            disabled={!currentShowId}
          >
            <strong>No Set atual</strong>
            <span>{currentShowId ? currentShowName : 'Nenhum set ativo'}</span>
          </button>
          <button
            type="button"
            class="sm-dest-btn {destination === 'existing-set' ? 'active' : ''}"
            onclick={() => { destination = 'existing-set'; }}
            disabled={showsList.length === 0}
          >
            <strong>Outro Set</strong>
            <span>Escolher na lista</span>
          </button>
          <button
            type="button"
            class="sm-dest-btn {destination === 'new-set' ? 'active purple' : ''}"
            onclick={() => { destination = 'new-set'; }}
          >
            <strong>+ Novo Set</strong>
            <span>Criar e colocar lá</span>
          </button>
          <button
            type="button"
            class="sm-dest-btn {destination === 'library-only' ? 'active' : ''}"
            onclick={() => { destination = 'library-only'; }}
          >
            <strong>Só Biblioteca</strong>
            <span>Fora dos sets</span>
          </button>
        </div>

        {#if destination === 'existing-set'}
          <div class="sm-subrow">
            <label class="sm-sublabel" for="sm-target-set">Escolher Set:</label>
            <select id="sm-target-set" class="st-select" style="flex:1" bind:value={targetSetId}>
              {#each showsList as sid}
                <option value={sid}>{sid}{sid === currentShowId ? ' (atual)' : ''}</option>
              {/each}
            </select>
          </div>
        {:else if destination === 'new-set'}
          <div class="sm-subrow">
            <label class="sm-sublabel" for="sm-new-set">Nome do novo Set:</label>
            <input
              id="sm-new-set"
              class="st-input"
              style="flex:1"
              bind:value={newSetName}
              placeholder="Ex.: Meu Set · Show Sexta"
              onkeydown={(e) => { if (e.key === 'Enter') { e.preventDefault(); confirmSave(); } }}
            />
          </div>
        {/if}

        {#if destination === 'current-set' && action === 'copy'}
          <div class="sm-slot-mode" role="group" aria-label="Comportamento no Set atual">
            <button
              type="button"
              class="sm-slot-btn {replaceCurrentSlot ? 'active' : ''}"
              onclick={() => { replaceCurrentSlot = true; }}
            >
              <strong>↺ Substituir este slot no Set</strong>
              <span>Troca "{activeScene?.name || 'cena atual'}" pela nova versão (sem alterar a original do catálogo)</span>
            </button>
            <button
              type="button"
              class="sm-slot-btn {!replaceCurrentSlot ? 'active purple' : ''}"
              onclick={() => { replaceCurrentSlot = false; }}
            >
              <strong>+ Adicionar como slot extra</strong>
              <span>Mantém as duas entradas no Setlist</span>
            </button>
          </div>
        {/if}

        {#if destination === 'existing-set' || destination === 'new-set' || (destination === 'current-set' && action === 'copy' && !replaceCurrentSlot)}
          <label class="sm-check">
            <input type="checkbox" bind:checked={stayInCurrentSet} />
            <span>Continuar na cena atual após salvar (ideal para ir garimpando visuais)</span>
          </label>
        {/if}
      </div>

      <div class="sm-foot">
        <span class="sm-hint">Salva parâmetros, Post-FX, camadas, áudio, thumb e modos em disco.</span>
        <div class="sm-foot-actions">
          <button type="button" class="st-btn" onclick={() => { open = false; }}>Cancelar</button>
          <button type="button" class="st-btn primary" onclick={confirmSave} disabled={saving}>
            {action === 'copy' ? '✦ Salvar Nova Versão' : '💾 Salvar Cena'}
          </button>
        </div>
      </div>
    </div>
  </div>
{/if}

<style>
  .save-modal-backdrop {
    position: fixed;
    inset: 0;
    z-index: 950;
    background: rgba(8, 7, 6, 0.78);
    backdrop-filter: blur(4px);
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 16px;
  }
  .save-modal {
    width: min(640px, 100%);
    max-height: 92vh;
    overflow-y: auto;
    background: var(--panel);
    border: 1px solid var(--line-strong);
    border-radius: 10px;
    box-shadow: 0 24px 60px rgba(0, 0, 0, 0.65);
    padding: 16px 18px;
    display: flex;
    flex-direction: column;
    gap: 14px;
    color: var(--ink);
  }
  .sm-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding-bottom: 10px;
    border-bottom: 1px solid var(--line);
  }
  .sm-head-left {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
  }
  .sm-eyebrow {
    font-size: 12px;
    font-weight: 700;
    letter-spacing: 0.12em;
    color: var(--gold);
  }
  .sm-eng-tag {
    font-family: var(--mono);
    font-size: 10px;
    padding: 2px 7px;
    border-radius: 4px;
    background: var(--card);
    border: 1px solid var(--line-strong);
    color: var(--blue);
  }
  .sm-modes-pill {
    font-family: var(--mono);
    font-size: 10px;
    padding: 2px 7px;
    border-radius: 4px;
    background: rgba(154, 123, 219, 0.16);
    border: 1px solid var(--purple);
    color: var(--ink);
  }
  .sm-top-grid {
    display: grid;
    grid-template-columns: 190px 1fr;
    gap: 14px;
    align-items: start;
  }
  @media (max-width: 580px) {
    .sm-top-grid { grid-template-columns: 1fr; }
  }
  .sm-thumb-col {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .sm-thumb-frame {
    width: 100%;
    aspect-ratio: 16 / 9;
    background: var(--void);
    border: 1px solid var(--line-strong);
    border-radius: 7px;
    overflow: hidden;
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .sm-thumb-img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    display: block;
  }
  .sm-thumb-empty {
    font-size: 11px;
    color: var(--muted);
    font-family: var(--mono);
  }
  .sm-recap-btn {
    width: 100%;
    justify-content: center;
  }
  .sm-action-col {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }
  .sm-label {
    font-size: 10px;
    font-weight: 700;
    letter-spacing: 0.1em;
    color: var(--muted);
    text-transform: uppercase;
  }
  .sm-choice-row {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 8px;
  }
  .sm-choice {
    text-align: left;
    padding: 9px 10px;
    border-radius: 7px;
    background: var(--card);
    border: 1px solid var(--line);
    color: var(--ink);
    cursor: pointer;
    display: flex;
    flex-direction: column;
    gap: 3px;
    transition: border-color 120ms ease, background 120ms ease;
  }
  .sm-choice strong { font-size: 12px; }
  .sm-choice span { font-size: 10.5px; color: var(--muted); line-height: 1.3; }
  .sm-choice:hover { border-color: var(--line-strong); }
  .sm-choice.active {
    border-color: var(--gold);
    background: rgba(212, 175, 114, 0.12);
  }
  .sm-choice.active.purple {
    border-color: var(--purple);
    background: rgba(154, 123, 219, 0.15);
  }
  .sm-field {
    display: flex;
    flex-direction: column;
    gap: 4px;
  }
  .sm-name-input {
    width: 100%;
    font-size: 13px;
    font-weight: 600;
  }
  .sm-dest-block {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding-top: 10px;
    border-top: 1px solid var(--line);
  }
  .sm-dest-grid {
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: 6px;
  }
  @media (max-width: 580px) {
    .sm-dest-grid { grid-template-columns: repeat(2, 1fr); }
  }
  .sm-dest-btn {
    text-align: left;
    padding: 8px 9px;
    border-radius: 7px;
    background: var(--card);
    border: 1px solid var(--line);
    color: var(--ink);
    cursor: pointer;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
  .sm-dest-btn:disabled { opacity: 0.42; cursor: not-allowed; }
  .sm-dest-btn strong { font-size: 11.5px; }
  .sm-dest-btn span {
    font-size: 10px;
    color: var(--muted);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .sm-dest-btn.active {
    border-color: var(--gold);
    background: rgba(212, 175, 114, 0.12);
  }
  .sm-dest-btn.active.purple {
    border-color: var(--purple);
    background: rgba(154, 123, 219, 0.15);
  }
  .sm-subrow {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 8px 10px;
    background: var(--void);
    border: 1px solid var(--line);
    border-radius: 7px;
  }
  .sm-sublabel {
    font-size: 11px;
    color: var(--muted);
    white-space: nowrap;
  }
  .sm-check {
    display: flex;
    align-items: center;
    gap: 7px;
    font-size: 11.5px;
    color: var(--muted);
    cursor: pointer;
  }
  .sm-slot-mode {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 8px;
  }
  .sm-slot-btn {
    text-align: left;
    padding: 8px 10px;
    border-radius: 7px;
    background: var(--void);
    border: 1px solid var(--line);
    color: var(--ink);
    cursor: pointer;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
  .sm-slot-btn strong { font-size: 11.5px; }
  .sm-slot-btn span { font-size: 10px; color: var(--muted); line-height: 1.3; }
  .sm-slot-btn.active {
    border-color: var(--gold);
    background: rgba(212, 175, 114, 0.12);
  }
  .sm-slot-btn.active.purple {
    border-color: var(--purple);
    background: rgba(154, 123, 219, 0.14);
  }
  .sm-foot {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    padding-top: 10px;
    border-top: 1px solid var(--line);
    flex-wrap: wrap;
  }
  .sm-hint {
    font-size: 10.5px;
    color: var(--muted);
  }
  .sm-foot-actions {
    display: flex;
    align-items: center;
    gap: 8px;
  }
</style>
