<script lang="ts">
  import { stageBridge } from '$lib/apofenia/bridge.svelte';

  const SHOW_HYDRA_NODE = false;
  let st = $derived(stageBridge.state);
  let activeScene = $derived(st?.activeScene || null);
  let engines = $derived(
    (
      st?.engines || [
        { id: 'hydra', label: 'Hydra Code', shortLabel: 'HYDRA CODE', accent: 'blue', description: 'Live-coding visual de shaders em JavaScript.' },
        { id: 'physarum', label: 'Three.js Physarum', shortLabel: 'PHYSARUM', accent: 'red', description: 'Simulação GPU multi-família Three.js + GLSL.' },
        { id: 'p5', label: 'p5.js v2.4.0', shortLabel: 'P5.JS', accent: 'purple', description: 'Sketches generativos Canvas com vj.param() e cc().' },
        { id: 'three', label: 'Three.js 3D', shortLabel: '3D', accent: 'blue', description: 'Cenas escultóricas e cinéticas 3D em Three.js + Post-FX.' },
        { id: 'media', label: 'Camadas · Mídia & Câmera', shortLabel: 'CAMADAS', accent: 'gold', description: 'Câmeras UVC, Vídeos, GIFs, Imagens e Textos com ML e Post-FX.' },
      ]
    ).filter((e: any) => (SHOW_HYDRA_NODE || e.id !== 'hydra-node') && e.id !== 'camera')
  );
  let library = $derived(
    (st?.library || []).filter(
      (sc: any) =>
        (SHOW_HYDRA_NODE || sc.engineType !== 'hydra-node') &&
        !(typeof sc.id === 'string' && sc.id.startsWith('limpo-') && sc.builtin)
    )
  );
  let setList = $derived((st?.setList || []).filter((slot: any) => SHOW_HYDRA_NODE || slot.type !== 'hydra-node'));

  const COLLECTION_FILTERS = [
    { id: 'all', label: 'TODAS COLEÇÕES' },
    { id: 'saved', label: '★ MINHAS SALVAS' },
    { id: 'td-pointclouds', label: 'TD Point Clouds 3D' },
    { id: 'physarium-v2', label: 'PHYSARIUM-v2' },
    { id: 'acervo-wiw', label: 'ACERVO WIW' },
    { id: 'curadoria-hydra', label: 'CURADORIA HYDRA' },
    { id: 'curadoria-p5', label: 'CURADORIA P5' },
    { id: 'curadoria-shaders', label: 'SHADERS PLANOS' },
    { id: 'base', label: 'BASE' },
  ];

  let filterEngine = $state('all');
  let filterCollection = $state('all');
  let searchQuery = $state('');
  let newSceneName = $state('');
  let newSceneEngine = $state('hydra');
  let copyName = $state('');
  let showCopyRow = $state(false);
  let setNameDraft = $state('');

  $effect(() => {
    if (st?.showId && !setNameDraft) setNameDraft = st.showId;
  });

  function sceneMatchesCollection(sc: any, colId: string): boolean {
    if (colId === 'all') return true;
    if (colId === 'saved') return !sc.builtin;
    const tags: string[] = Array.isArray(sc.tags) ? sc.tags : [];
    return tags.includes(colId);
  }

  function collectionBadge(sc: any): string {
    const tags: string[] = Array.isArray(sc.tags) ? sc.tags : [];
    if (tags.includes('td-pointclouds')) return 'TD 3D';
    if (tags.includes('physarium-v2')) return 'PHYSARIUM-v2';
    if (tags.includes('acervo-wiw')) return 'ACERVO WIW';
    if (tags.includes('curadoria-hydra')) return 'HYDRA CUR.';
    if (tags.includes('curadoria-p5')) return 'P5 CUR.';
    if (tags.includes('curadoria-shaders')) return 'SHADERS';
    return '';
  }

  let filteredLibrary = $derived(
    library.filter((sc: any) => {
      if (filterEngine !== 'all' && sc.engineType !== filterEngine) return false;
      if (!sceneMatchesCollection(sc, filterCollection)) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.trim().toLowerCase();
        const hay = `${sc.name} ${sc.id} ${sc.engineType} ${(sc.tags || []).join(' ')} ${collectionBadge(sc)}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    })
  );

  function createScene() {
    stageBridge.send('sceneCreate', {
      engineType: newSceneEngine,
      name: newSceneName.trim() || undefined,
    });
    newSceneName = '';
  }

  function saveActiveInPlace() {
    stageBridge.send('sceneSave', {});
  }

  function saveActiveCopy() {
    const nm = copyName.trim() || `${activeScene?.name || 'CENA'} (Cópia)`;
    stageBridge.send('sceneSaveCopy', { name: nm });
    copyName = '';
    showCopyRow = false;
  }

  function saveCurrentSet() {
    const nm = setNameDraft.trim() || st?.showId || 'Meu VJ Set';
    stageBridge.send('setSave', { name: nm });
  }

  function triggerImportScene() {
    const inp = document.createElement('input');
    inp.type = 'file';
    inp.accept = '.json,application/json';
    inp.onchange = () => {
      const f = inp.files?.[0];
      if (!f) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const parsed = JSON.parse(String(reader.result || '{}'));
          stageBridge.send('sceneImport', parsed);
        } catch (err: any) {
          stageBridge.notify('JSON DE CENA INVÁLIDO: ' + (err?.message || err), 'red');
        }
      };
      reader.readAsText(f);
    };
    inp.click();
  }
</script>

<div class="scenes-shell">
  <!-- TOP ACTIVE SCENE CONTEXT BAR -->
  <section class="active-banner">
    <div class="active-left">
      <span class="eng-pill eng-{activeScene?.engineType || st?.sourceMode || 'hydra'}">
        {(activeScene?.engineType || st?.sourceMode || 'HYDRA').toUpperCase()}
      </span>
      <div class="active-meta">
        <div class="active-title">
          CENA ATIVA: <strong>{activeScene?.name || '—'}</strong>
          {#if activeScene?.builtin}
            <span class="mini-badge">BASE</span>
          {:else if activeScene?.id}
            <span class="mini-badge saved">SALVA</span>
          {/if}
        </div>
        <div class="cap-row">
          {#if activeScene?.capabilities?.liveCode}<span class="cap-tag">LIVE CODE</span>{/if}
          {#if activeScene?.capabilities?.nodePatcher}<span class="cap-tag">NODE PATCHER</span>{/if}
          {#if activeScene?.capabilities?.autoMidiScan}<span class="cap-tag">AUTO-MIDI</span>{/if}
          {#if activeScene?.capabilities?.paramInspector}<span class="cap-tag">PARAMS GPU</span>{/if}
          {#if activeScene?.capabilities?.cameraInput}<span class="cap-tag">CAMERA</span>{/if}
          <span class="cap-tag">FX: {(st?.fx || 'none').toUpperCase()}</span>
          <span class="cap-tag">AUDIO: {activeScene?.audioMode === 'override' ? 'CENA' : 'HERDAR RIG'}</span>
        </div>
      </div>
    </div>

    <div class="active-actions">
      <button
        type="button"
        class="st-btn primary"
        onclick={() => window.dispatchEvent(new CustomEvent('apofenia:open-save-modal', { detail: { action: 'overwrite' } }))}
        title="Abrir janela de salvamento (sobrescrever, nova versão, thumb e escolher/criar Set)"
      >
        💾 SALVAR CENA
      </button>
      <button
        type="button"
        class="st-btn"
        onclick={() => window.dispatchEvent(new CustomEvent('apofenia:open-setlist-expanded', { detail: { focus: 'backups' } }))}
        title="Gerenciar Backups Automáticos, Snapshots no disco e baixar Backup Completo .JSON"
      >
        ⬇ BACKUPS
      </button>
      <button type="button" class="st-btn" onclick={() => stageBridge.send('sceneExport', '')} title="Baixar arquivo .json portátil desta cena">
        ⬇ EXPORTAR CENA
      </button>
      <button type="button" class="st-btn" onclick={triggerImportScene} title="Importar cena .json para a biblioteca">
        ⬆ IMPORTAR CENA
      </button>
    </div>

    {#if showCopyRow}
      <div class="copy-bar">
        <span class="st-muted">NOME DA CÓPIA:</span>
        <input
          class="st-input"
          style="flex:1; max-width:300px"
          bind:value={copyName}
          placeholder="Ex.: ENTIDADE (Show SP)"
          onkeydown={(e) => { if (e.key === 'Enter') saveActiveCopy(); }}
        />
        <button type="button" class="st-btn primary" onclick={saveActiveCopy}>CRIAR CÓPIA</button>
        <button type="button" class="st-btn" onclick={() => { showCopyRow = false; }}>CANCELAR</button>
      </div>
    {/if}
  </section>

  <!-- MAIN TWO-COLUMN WORKSPACE: LIBRARY (LEFT) + SET BUILDER (RIGHT) -->
  <div class="scenes-grid">
    <!-- LEFT: SCENE CREATOR + LIBRARY -->
    <section class="card-pane">
      <div class="pane-hdr">
        <span><span class="idx">A</span>BIBLIOTECA DE CENAS ({filteredLibrary.length}/{library.length})</span>
        <span class="st-muted">SALVO EM library/scenes/*.json</span>
      </div>

      <!-- NEW SCENE CREATOR -->
      <div class="creator-box">
        <div class="creator-label">+ CRIAR NOVA CENA (ESCOLHA O MOTOR VISUAL)</div>
        <div class="engine-picker">
          {#each engines as eng}
            <button
              type="button"
              class="eng-choice {newSceneEngine === eng.id ? 'selected' : ''}"
              onclick={() => { newSceneEngine = eng.id; }}
              title={eng.description}
            >
              <strong>{eng.shortLabel}</strong>
              <span>{eng.label}</span>
            </button>
          {/each}
        </div>
        <div class="st-row">
          <input
            class="st-input"
            style="flex:1"
            bind:value={newSceneName}
            placeholder="Nome da nova cena (ex.: TUNEL GLITCH 01)…"
            onkeydown={(e) => { if (e.key === 'Enter') createScene(); }}
          />
          <button type="button" class="st-btn primary" onclick={createScene}>+ CRIAR E ABRIR</button>
        </div>
      </div>

      <!-- FILTERS -->
      <div class="st-row">
        <input
          class="st-input"
          style="flex:1"
          bind:value={searchQuery}
          placeholder="Filtrar cenas por nome, motor ou tag…"
        />
        <div class="filter-chips">
          {#each ['all', 'hydra', 'physarum', 'p5', 'three', 'media'] as f}
            <button
              type="button"
              class="st-btn chip {filterEngine === f ? 'active' : ''}"
              onclick={() => { filterEngine = f; }}
            >{f === 'all' ? 'TODOS' : f === 'three' ? '3D' : f.toUpperCase()}</button>
          {/each}
        </div>
      </div>
      <div class="filter-chips" style="margin-top:-2px">
        {#each COLLECTION_FILTERS as col}
          {@const cnt = library.filter((s: any) => sceneMatchesCollection(s, col.id)).length}
          {#if col.id === 'all' || cnt > 0}
            <button
              type="button"
              class="st-btn chip {filterCollection === col.id ? 'active' : ''}"
              onclick={() => { filterCollection = col.id; }}
            >{col.label}{#if col.id !== 'all'} ({cnt}){/if}</button>
          {/if}
        {/each}
      </div>

      <!-- LIBRARY LIST -->
      <div class="lib-list">
        {#each filteredLibrary as sc (sc.id)}
          {@const cBadge = collectionBadge(sc)}
          <div class="lib-card {activeScene?.id === sc.id ? 'is-active' : ''}">
            {#if sc.thumbnail}
              <img src={sc.thumbnail} alt="Thumb de {sc.name}" class="lib-thumb" />
            {/if}
            <div class="lib-card-main">
              <div class="lib-card-top">
                <span class="eng-pill mini eng-{sc.engineType}">{sc.engineType.toUpperCase()}</span>
                <strong class="lib-name">{sc.name}</strong>
                {#if cBadge}<span class="mini-badge modes">{cBadge}</span>{/if}
                {#if !sc.builtin}<span class="mini-badge saved">SALVA</span>{/if}
                {#if sc.modesCount > 0}<span class="mini-badge modes">{sc.modesCount} {sc.modesCount === 1 ? 'MODO' : 'MODOS'}</span>{/if}
              </div>
              <div class="lib-meta">
                <span>ID: {sc.id}</span>
                <span>FX: {(sc.fx || 'none').toUpperCase()}</span>
                {#if sc.midiCount > 0}<span>MIDI: {sc.midiCount}</span>{/if}
                {#if sc.signalCount > 0}<span>SINAIS: {sc.signalCount}</span>{/if}
              </div>
            </div>
            <div class="lib-card-actions">
              <button type="button" class="st-btn primary mini-btn" onclick={() => stageBridge.send('scenePlay', sc.id)} title="Tocar esta cena no Deck ativo">▶</button>
              <button type="button" class="st-btn active mini-btn" onclick={() => stageBridge.send('ltAddCatalogScene', { scope: 'scene', sceneId: sc.id })} title="Inserir como nova Camada na cena atual (empilha sobre o que já está rodando!)">+ CAMADA</button>
              <button type="button" class="st-btn mini-btn" onclick={() => stageBridge.send('setAddScene', sc.id)} title="Adicionar esta cena ao Set atual">+ SET</button>
              <button type="button" class="st-btn mini-btn" onclick={() => stageBridge.send('sceneExport', sc.id)} title="Exportar cena .json">⬇</button>
              {#if !sc.builtin}
                <button type="button" class="st-btn danger mini-btn" onclick={() => stageBridge.send('sceneDelete', sc.id)} title="Remover cena da biblioteca">✕</button>
              {/if}
            </div>
          </div>
        {:else}
          <div class="empty-msg">NENHUMA CENA ENCONTRADA PARA ESTE FILTRO.</div>
        {/each}
      </div>
    </section>

    <!-- RIGHT: SET BUILDER -->
    <section class="card-pane">
      <div class="pane-hdr">
        <span><span class="idx">B</span>MONTADOR DE VJ SET ({setList.length} SLOTS)</span>
        <span class="st-muted">ATUAL: {st?.showId || 'setlist padrão'}</span>
      </div>

      <div class="st-row">
        <input
          class="st-input"
          style="flex:1"
          bind:value={setNameDraft}
          placeholder="Nome do VJ Set (ex.: festival-sp-2026)…"
          onkeydown={(e) => { if (e.key === 'Enter') saveCurrentSet(); }}
        />
        <button type="button" class="st-btn primary" onclick={saveCurrentSet} title="Salva o Set atual em shows/<nome>.json referenciando as cenas da biblioteca">
          💾 SALVAR SET
        </button>
        <button type="button" class="st-btn" onclick={() => stageBridge.send('exportShow')} title="Exporta pacote completo (.json) com o Set + todas as Cenas dentro para compartilhar">
          ⬇ PACK
        </button>
      </div>

      <div class="set-slots">
        {#each setList as slot, idx}
          <div class="slot-row {idx === st?.setIndex ? 'current' : ''}">
            <button
              type="button"
              class="slot-main"
              onclick={() => stageBridge.send('goToTrack', idx)}
            >
              <span class="slot-num">{String(idx + 1).padStart(2, '0')}</span>
              <span class="eng-pill mini eng-{slot.type}">{slot.type.toUpperCase()}</span>
              <strong class="slot-name">{slot.name}</strong>
            </button>
            <div class="slot-btns">
              <button
                type="button"
                class="st-btn mini-btn"
                disabled={idx === 0}
                onclick={() => stageBridge.send('setMoveSlot', { from: idx, to: idx - 1 })}
                title="Mover para cima"
              >▲</button>
              <button
                type="button"
                class="st-btn mini-btn"
                disabled={idx === setList.length - 1}
                onclick={() => stageBridge.send('setMoveSlot', { from: idx, to: idx + 1 })}
                title="Mover para baixo"
              >▼</button>
              <button
                type="button"
                class="st-btn danger mini-btn"
                disabled={setList.length <= 1}
                onclick={() => stageBridge.send('setRemoveSlot', idx)}
                title="Remover do Set (a cena continua salva na biblioteca)"
              >✕</button>
            </div>
          </div>
        {/each}
      </div>

      <div class="info-foot">
        <strong>RIG vs. CENA:</strong> Salvar uma cena grava código/parâmetros, Post-FX, perfil musical de áudio, Signal Matrix e MIDI virtual — sem amarrar placa de som USB ou calibração do projetor. Assim você reaproveita a mesma cena em qualquer set ou compartilha o <code>.json</code> com outros VJs.
      </div>
    </section>
  </div>
</div>

<style>
  .scenes-shell {
    flex: 1;
    min-height: 0;
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding: 10px;
    overflow: hidden;
  }
  .active-banner {
    background: var(--bg);
    border: 2px solid var(--ink);
    box-shadow: 4px 4px 0 var(--blue);
    padding: 10px 12px;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    flex-shrink: 0;
  }
  .active-left {
    display: flex;
    align-items: center;
    gap: 10px;
    flex-wrap: wrap;
  }
  .active-meta { display: flex; flex-direction: column; gap: 4px; }
  .active-title {
    font-size: 12px;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .cap-row { display: flex; flex-wrap: wrap; gap: 4px; }
  .cap-tag {
    font-size: 9px;
    font-weight: 800;
    letter-spacing: 0.08em;
    padding: 1px 5px;
    border: 1px solid var(--line-strong);
    background: var(--card);
    color: var(--muted);
  }
  .active-actions { display: flex; flex-wrap: wrap; gap: 5px; align-items: center; }
  .copy-bar {
    width: 100%;
    display: flex;
    align-items: center;
    gap: 6px;
    padding-top: 8px;
    border-top: 1px solid var(--line);
  }

  .scenes-grid {
    flex: 1;
    min-height: 0;
    display: grid;
    grid-template-columns: 1.25fr 1fr;
    gap: 10px;
    overflow: hidden;
  }
  @media (max-width: 960px) {
    .scenes-grid { grid-template-columns: 1fr; overflow-y: auto; }
  }
  .card-pane {
    background: var(--bg);
    border: 1px solid var(--line-strong);
    box-shadow: 4px 4px 0 var(--shadow);
    padding: 10px;
    display: flex;
    flex-direction: column;
    gap: 8px;
    min-height: 0;
    overflow: hidden;
  }
  .pane-hdr {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    font-size: 11px;
    font-weight: 900;
    letter-spacing: 0.1em;
    text-transform: uppercase;
    padding-bottom: 6px;
    border-bottom: 1px solid var(--line-strong);
  }
  .idx {
    display: inline-block;
    padding: 1px 5px;
    margin-right: 6px;
    background: var(--ink);
    color: var(--inv-ink);
    font-size: 10px;
  }

  .creator-box {
    background: var(--card);
    border: 1px solid var(--line-strong);
    padding: 8px;
    display: flex;
    flex-direction: column;
    gap: 7px;
  }
  .creator-label {
    font-size: 9.5px;
    font-weight: 900;
    letter-spacing: 0.1em;
    color: var(--muted);
  }
  .engine-picker {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 5px;
  }
  @media (max-width: 680px) {
    .engine-picker { grid-template-columns: repeat(2, 1fr); }
  }
  .eng-choice {
    font: inherit;
    text-align: left;
    padding: 6px 7px;
    background: var(--bg);
    color: var(--ink);
    border: 1px solid var(--line-strong);
    cursor: pointer;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
  .eng-choice strong { font-size: 10.5px; letter-spacing: 0.08em; }
  .eng-choice span { font-size: 9px; color: var(--muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .eng-choice.selected {
    background: var(--ink);
    color: var(--inv-ink);
    border-color: var(--ink);
    box-shadow: 2px 2px 0 var(--red);
  }
  .eng-choice.selected span { color: var(--inv-ink); opacity: 0.8; }

  .filter-chips { display: flex; gap: 3px; flex-wrap: wrap; }
  .lib-list, .set-slots {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    display: flex;
    flex-direction: column;
    gap: 5px;
  }
  .lib-card {
    background: var(--card);
    border: 1px solid var(--line);
    padding: 7px 8px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }
  .lib-card.is-active {
    border-color: var(--ink);
    box-shadow: inset 3px 0 0 var(--red);
  }
  .lib-card-main { min-width: 0; display: flex; flex-direction: column; gap: 3px; }
  .lib-card-top { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
  .lib-name { font-size: 11.5px; letter-spacing: 0.04em; }
  .lib-meta { display: flex; gap: 8px; flex-wrap: wrap; font-size: 9.5px; color: var(--muted); }
  .lib-card-actions { display: flex; gap: 4px; flex-shrink: 0; }

  .slot-row {
    display: flex;
    align-items: center;
    gap: 4px;
    background: var(--card);
    border: 1px solid var(--line);
    padding: 3px 4px;
  }
  .slot-row.current {
    background: var(--ink);
    color: var(--inv-ink);
    border-color: var(--ink);
    box-shadow: 2px 2px 0 var(--red);
  }
  .slot-main {
    flex: 1;
    min-width: 0;
    display: flex;
    align-items: center;
    gap: 7px;
    background: transparent;
    border: 0;
    color: inherit;
    font: inherit;
    text-align: left;
    padding: 4px 5px;
    cursor: pointer;
  }
  .slot-num { font-size: 10px; opacity: 0.7; font-variant-numeric: tabular-nums; }
  .slot-name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .slot-btns { display: flex; gap: 3px; flex-shrink: 0; }

  .eng-pill {
    padding: 4px 8px;
    font-size: 10px;
    font-weight: 900;
    letter-spacing: 0.1em;
    color: #fff;
    background: var(--blue);
    border: 1px solid transparent;
  }
  .eng-pill.mini { padding: 1px 5px; font-size: 9px; }
  .eng-pill.eng-hydra { background: var(--blue); }
  .eng-pill.eng-hydra-node { background: var(--wine-hi); }
  .eng-pill.eng-physarum { background: var(--red); }
  .eng-pill.eng-p5 { background: var(--purple); }
  .eng-pill.eng-three { background: var(--blue); }
  .eng-pill.eng-camera { background: var(--wine); }
  .eng-pill.eng-media { background: var(--accent); }

  .mini-badge {
    font-size: 8.5px;
    font-weight: 900;
    padding: 1px 4px;
    border: 1px solid var(--line-strong);
    color: var(--muted);
  }
  .mini-badge.saved { background: var(--purple); border-color: var(--purple); color: #fff; }
  .mini-badge.modes { background: rgba(154, 123, 219, 0.16); border-color: var(--purple); color: var(--ink); }
  .lib-thumb {
    width: 68px;
    height: 38px;
    object-fit: cover;
    border-radius: 5px;
    border: 1px solid var(--line-strong);
    background: var(--void);
    flex-shrink: 0;
  }
  .mini-btn { padding: 3px 6px; font-size: 10px; }
  .empty-msg {
    padding: 18px;
    text-align: center;
    color: var(--muted);
    border: 1px dashed var(--line-strong);
  }
  .info-foot {
    font-size: 10px;
    color: var(--muted);
    border-top: 1px solid var(--line);
    padding-top: 7px;
    line-height: 1.45;
  }
  .info-foot strong { color: var(--ink); }
</style>
