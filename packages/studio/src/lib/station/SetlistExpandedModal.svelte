<script lang="ts">
  import { untrack } from 'svelte';
  import { stageBridge } from '$lib/apofenia/bridge.svelte';

  let {
    open = $bindable(false),
    initialFocus = 'all' as 'all' | 'catalog' | 'backups',
    deckAIndex = 0,
    deckBIndex = 0,
    onQueueDeckB,
    onOpenSaveModal,
  }: {
    open: boolean;
    initialFocus?: 'all' | 'catalog' | 'backups';
    deckAIndex?: number;
    deckBIndex?: number;
    onQueueDeckB?: (idx: number) => void;
    onOpenSaveModal?: (mode: 'overwrite' | 'copy') => void;
  } = $props();

  let st = $derived(stageBridge.state);
  let setList = $derived<any[]>(Array.isArray(st?.setList) ? st.setList : []);
  let currentShowName = $derived(st?.showName || st?.showId || 'Set atual');
  let rawLibrary = $derived<any[]>(Array.isArray(st?.library) ? st.library : []);

  const COLLECTION_META: Array<{ id: string; label: string }> = [
    { id: 'all', label: 'Todas' },
    { id: 'saved', label: '★ Minhas Salvas' },
    { id: 'acervo-wiw', label: 'Acervo WiW' },
    { id: 'curadoria-hydra', label: 'Curadoria Hydra' },
    { id: 'curadoria-p5', label: 'Curadoria p5' },
    { id: 'curadoria-shaders', label: 'Shaders Planos' },
    { id: 'td-pointclouds', label: 'TD Point Clouds 3D' },
    { id: 'physarium-v2', label: 'PHYSARIUM-v2' },
    { id: 'base', label: 'Base' },
  ];

  const ENGINE_FILTERS: Array<{ id: string; label: string }> = [
    { id: 'all', label: 'Todos' },
    { id: 'hydra', label: 'Hydra' },
    { id: 'p5', label: 'p5.js' },
    { id: 'three', label: '3D' },
    { id: 'physarum', label: 'Physarum' },
    { id: 'media', label: 'Camadas' },
  ];

  let catalogSearch = $state('');
  let collectionFilter = $state('all');
  let engineFilter = $state('all');
  let setFilter = $state('');
  let showBackupsDrawer = $state(false);
  let snapshots = $state<Array<{ file: string; label: string; createdAt: string; setsCount: number; scenesCount: number; sizeKb: number }>>([]);
  let loadingBackups = $state(false);
  let busyBackup = $state(false);
  let snapshotLabelDraft = $state('');
  let catalogSearchEl = $state<HTMLInputElement | null>(null);

  let setSceneIndexMap = $derived.by(() => {
    const map = new Map<string, number>();
    for (let i = 0; i < setList.length; i++) {
      const sid = setList[i]?.sceneId;
      if (sid && !map.has(sid)) map.set(sid, i);
    }
    return map;
  });

  function sceneMatchesCollection(sc: any, colId: string): boolean {
    if (colId === 'all') return true;
    if (colId === 'saved') return !sc.builtin;
    const tags: string[] = Array.isArray(sc.tags) ? sc.tags : [];
    return tags.includes(colId);
  }

  function collectionBadgeFor(sc: any): string {
    if (!sc.builtin) return 'Salva';
    const tags: string[] = Array.isArray(sc.tags) ? sc.tags : [];
    if (tags.includes('acervo-wiw')) return 'Acervo WiW';
    if (tags.includes('curadoria-hydra')) return 'Curadoria Hydra';
    if (tags.includes('curadoria-p5')) return 'Curadoria p5';
    if (tags.includes('curadoria-shaders')) return 'Shaders Planos';
    if (tags.includes('td-pointclouds')) return 'TD 3D';
    if (tags.includes('physarium-v2')) return 'PHYSARIUM-v2';
    return 'Base';
  }

  let cleanCatalog = $derived.by(() =>
    rawLibrary.filter((sc: any) => {
      if (!sc || sc.engineType === 'hydra-node') return false;
      // Hide redundant temporary limpo-* copies if a clean builtin already exists
      if (typeof sc.id === 'string' && sc.id.startsWith('limpo-') && sc.builtin) return false;
      return true;
    })
  );

  let collectionCounts = $derived.by(() => {
    const counts: Record<string, number> = { all: cleanCatalog.length };
    for (const c of COLLECTION_META) {
      if (c.id === 'all') continue;
      counts[c.id] = cleanCatalog.filter((sc: any) => sceneMatchesCollection(sc, c.id)).length;
    }
    return counts;
  });

  let filteredCatalog = $derived.by(() => {
    const q = catalogSearch.trim().toLowerCase();
    return cleanCatalog.filter((sc: any) => {
      if (!sceneMatchesCollection(sc, collectionFilter)) return false;
      if (engineFilter !== 'all' && sc.engineType !== engineFilter) return false;
      if (!q) return true;
      const hay = `${sc.name || ''} ${sc.id || ''} ${sc.engineType || ''} ${(sc.tags || []).join(' ')} ${collectionBadgeFor(sc)}`.toLowerCase();
      return hay.includes(q);
    });
  });

  let filteredSet = $derived.by(() => {
    const q = setFilter.trim().toLowerCase();
    const out: Array<{ tr: any; index: number }> = [];
    for (let i = 0; i < setList.length; i++) {
      const tr = setList[i];
      if (!tr) continue;
      if (q && !String(tr.name || '').toLowerCase().includes(q) && !String(tr.type || '').toLowerCase().includes(q)) continue;
      out.push({ tr, index: i });
    }
    return out;
  });

  async function refreshBackupsList() {
    loadingBackups = true;
    try {
      const r = await fetch('/api/backup/list', { cache: 'no-store' });
      if (r.ok) {
        const data = await r.json();
        snapshots = Array.isArray(data.snapshots) ? data.snapshots : [];
      }
    } catch {
      // Offline / static fallback
    } finally {
      loadingBackups = false;
    }
  }

  async function saveSnapshotNow() {
    if (busyBackup) return;
    busyBackup = true;
    try {
      const label = snapshotLabelDraft.trim() || currentShowName || 'Snapshot';
      const r = await fetch('/api/backup/snapshot', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ label }),
      });
      const data = await r.json();
      if (r.ok && data.ok) {
        snapshotLabelDraft = '';
        stageBridge.notify(`SNAPSHOT SALVO (${data.counts?.sets || 0} sets · ${data.counts?.scenes || 0} cenas)`, 'blue');
        await refreshBackupsList();
      } else {
        stageBridge.notify('FALHA AO CRIAR SNAPSHOT: ' + (data.error || 'erro'), 'red');
      }
    } catch (err: any) {
      stageBridge.notify('ERRO NO SNAPSHOT: ' + (err?.message || err), 'red');
    } finally {
      busyBackup = false;
    }
  }

  function downloadBackupBundle() {
    const a = document.createElement('a');
    a.href = `/api/backup/bundle?ts=${Date.now()}`;
    a.download = `apofenia-backup.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    stageBridge.notify('BAIXANDO BACKUP COMPLETO (.JSON)', 'blue');
  }

  async function restoreSnapshotFile(file: string, label: string) {
    if (busyBackup) return;
    if (!window.confirm(`Restaurar o backup "${label}"?\n\nUm snapshot de segurança do estado atual será gravado antes da restauração.`)) return;
    busyBackup = true;
    try {
      const r = await fetch('/api/backup/restore', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ file }),
      });
      const data = await r.json();
      if (r.ok && data.ok) {
        stageBridge.send('reloadLibraryFromDisk');
        if (st?.showId) stageBridge.send('loadShow', st.showId);
        stageBridge.notify(`BACKUP RESTAURADO (${data.restoredSets} sets · ${data.restoredScenes} cenas)`, 'purple');
        await refreshBackupsList();
      } else {
        stageBridge.notify('ERRO AO RESTAURAR: ' + (data.error || 'erro'), 'red');
      }
    } catch (err: any) {
      stageBridge.notify('ERRO AO RESTAURAR: ' + (err?.message || err), 'red');
    } finally {
      busyBackup = false;
    }
  }

  function triggerRestoreFromFile() {
    const inp = document.createElement('input');
    inp.type = 'file';
    inp.accept = '.json,application/json';
    inp.onchange = async () => {
      const f = inp.files?.[0];
      if (!f) return;
      try {
        const parsed = JSON.parse(await f.text());
        if (!Array.isArray(parsed.sets) && !Array.isArray(parsed.scenes)) {
          stageBridge.notify('ARQUIVO NÃO É UM BACKUP COMPLETO DO APOFENIA', 'red');
          return;
        }
        if (!window.confirm(`Restaurar backup do arquivo "${f.name}" (${parsed.sets?.length || 0} sets e ${parsed.scenes?.length || 0} cenas)?\n\nUm snapshot de segurança atual será criado antes.`)) return;
        const r = await fetch('/api/backup/restore', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(parsed),
        });
        const data = await r.json();
        if (r.ok && data.ok) {
          stageBridge.send('reloadLibraryFromDisk');
          if (st?.showId) stageBridge.send('loadShow', st.showId);
          stageBridge.notify(`BACKUP IMPORTADO (${data.restoredSets} sets · ${data.restoredScenes} cenas)`, 'purple');
          await refreshBackupsList();
        } else {
          stageBridge.notify('FALHA AO IMPORTAR BACKUP: ' + (data.error || 'erro'), 'red');
        }
      } catch (err: any) {
        stageBridge.notify('JSON INVÁLIDO: ' + (err?.message || err), 'red');
      }
    };
    inp.click();
  }

  function toggleSceneInSet(sc: any) {
    const idx = setSceneIndexMap.get(sc.id);
    if (idx !== undefined) {
      if (setList.length <= 1) {
        stageBridge.notify('O SETLIST PRECISA TER AO MENOS 1 CENA', 'red');
        return;
      }
      stageBridge.send('setRemoveSlot', idx);
    } else {
      stageBridge.send('setAddScene', sc.id);
    }
  }

  function formatDateShort(iso: string): string {
    try {
      const d = new Date(iso);
      return d.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
    } catch {
      return iso;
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
      showBackupsDrawer = initialFocus === 'backups';
      if (initialFocus === 'catalog') {
        collectionFilter = 'all';
        engineFilter = 'all';
        catalogSearch = '';
      }
      refreshBackupsList();
      if (initialFocus === 'catalog') {
        setTimeout(() => catalogSearchEl?.focus(), 60);
      }
    });
  });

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
  <div class="set-exp-backdrop" onclick={() => { open = false; }}>
    <!-- svelte-ignore a11y_click_events_have_key_events a11y_no_noninteractive_element_interactions -->
    <div
      class="set-exp-modal"
      role="dialog"
      tabindex="-1"
      aria-modal="true"
      aria-label="Setlist e Catálogo Expandido"
      onclick={(e) => e.stopPropagation()}
    >
      <div class="se-head">
        <div class="se-head-left">
          <span class="se-eyebrow">SETLIST &amp; CATÁLOGO</span>
          <span class="se-pill">{currentShowName} · {setList.length} {setList.length === 1 ? 'cena' : 'cenas'}</span>
          <span class="se-pill muted">{cleanCatalog.length} no catálogo</span>
        </div>
        <div class="se-head-actions">
          <button
            type="button"
            class="st-btn mini-btn"
            onclick={saveSnapshotNow}
            disabled={busyBackup}
            title="Gravar um snapshot de backup agora na pasta backups/snapshots/ do servidor"
          >📸 Snapshot</button>
          <button
            type="button"
            class="st-btn mini-btn"
            onclick={downloadBackupBundle}
            title="Baixar arquivo .json com TODOS os seus Sets, Cenas, Modos e Thumbs"
          >⬇ Backup JSON</button>
          <button
            type="button"
            class="st-btn mini-btn {showBackupsDrawer ? 'active' : ''}"
            onclick={() => { showBackupsDrawer = !showBackupsDrawer; if (showBackupsDrawer) refreshBackupsList(); }}
            title="Ver snapshots salvos e restaurar backups"
          >↺ Backups ({snapshots.length})</button>
          <button
            type="button"
            class="st-btn mini-btn"
            aria-label="Fechar Setlist Expandido"
            onclick={() => { open = false; }}
          >✕</button>
        </div>
      </div>

      {#if showBackupsDrawer}
        <div class="se-backups-box">
          <div class="se-backups-top">
            <div>
              <strong>Backups Automáticos &amp; Snapshots</strong>
              <span class="se-bkp-hint">Toda vez que você salva ou apaga um Set/Cena, uma cópia automática vai para <code>backups/auto/</code>. Aqui você gerencia backups completos.</span>
            </div>
            <div class="se-bkp-btns">
              <input
                class="st-input"
                style="width:185px"
                bind:value={snapshotLabelDraft}
                placeholder="Rótulo do snapshot (ex.: pré-show)…"
                onkeydown={(e) => { if (e.key === 'Enter') saveSnapshotNow(); }}
              />
              <button type="button" class="st-btn primary mini-btn" onclick={saveSnapshotNow} disabled={busyBackup}>📸 Salvar Snapshot</button>
              <button type="button" class="st-btn mini-btn" onclick={downloadBackupBundle}>⬇ Baixar .JSON</button>
              <button type="button" class="st-btn mini-btn" onclick={triggerRestoreFromFile}>⬆ Restaurar .JSON</button>
            </div>
          </div>

          {#if loadingBackups}
            <div class="se-empty">Carregando snapshots…</div>
          {:else if snapshots.length === 0}
            <div class="se-empty">Nenhum snapshot manual ainda. Clique em <strong>📸 Salvar Snapshot</strong> para gravar o primeiro ponto de restauração.</div>
          {:else}
            <div class="se-snap-list">
              {#each snapshots as sn (sn.file)}
                <div class="se-snap-row">
                  <div class="se-snap-info">
                    <strong>{sn.label}</strong>
                    <span class="st-mono">{formatDateShort(sn.createdAt)} · {sn.setsCount} sets · {sn.scenesCount} cenas · {sn.sizeKb} KB</span>
                  </div>
                  <button
                    type="button"
                    class="st-btn mini-btn"
                    disabled={busyBackup}
                    onclick={() => restoreSnapshotFile(sn.file, sn.label)}
                  >↺ Restaurar</button>
                </div>
              {/each}
            </div>
          {/if}
        </div>
      {/if}

      <div class="se-body">
        <!-- COLUNA ESQUERDA: SET ATUAL -->
        <section class="se-col se-col-set">
          <div class="se-col-head">
            <div>
              <h2>Set Atual · {currentShowName}</h2>
              <span class="se-col-sub">{setList.length} {setList.length === 1 ? 'cena na ordem do show' : 'cenas na ordem do show'}</span>
            </div>
            <button
              type="button"
              class="st-btn primary mini-btn"
              onclick={() => { open = false; onOpenSaveModal?.('overwrite'); }}
              title="Abrir janela de salvamento para a cena ativa"
            >💾 Salvar Cena</button>
          </div>

          <input
            class="st-input se-search"
            bind:value={setFilter}
            placeholder="Filtrar no Set atual…"
          />

          <div class="se-set-list">
            {#each filteredSet as item (item.tr.sceneId ? `${item.tr.sceneId}-${item.index}` : item.index)}
              {@const tr = item.tr}
              {@const i = item.index}
              {@const isA = i === deckAIndex}
              {@const isB = i === deckBIndex && !isA}
              <div class="se-set-card {isA ? 'is-a' : isB ? 'is-b' : ''}">
                <button
                  type="button"
                  class="se-set-main"
                  onclick={() => stageBridge.send('goToTrack', i)}
                  title="Tocar esta cena no Deck A (No Ar)"
                >
                  <span class="se-idx st-mono">{String(i + 1).padStart(2, '0')}</span>
                  {#if tr.thumbnail}
                    <img src={tr.thumbnail} alt="" class="se-thumb" />
                  {:else}
                    <div class="se-thumb se-thumb-ph">{tr.type === 'three' ? '3D' : String(tr.type || 'FX').toUpperCase().slice(0, 4)}</div>
                  {/if}
                  <div class="se-card-txt">
                    <strong class="se-card-name">{tr.name}</strong>
                    <div class="se-card-meta">
                      <span class="tag {tr.type}">{tr.type === 'three' ? '3d' : tr.type}</span>
                      {#if tr.modesCount > 0}
                        <span class="se-modes-tag st-mono">{tr.modesCount} {tr.modesCount === 1 ? 'modo' : 'modos'}</span>
                      {/if}
                      {#if isA}
                        <span class="se-state-tag is-a">NO AR</span>
                      {:else if isB}
                        <span class="se-state-tag is-b">PRÓX B</span>
                      {/if}
                    </div>
                  </div>
                </button>
                <div class="se-set-acts">
                  <button
                    type="button"
                    class="st-btn mini-x"
                    onclick={() => onQueueDeckB?.(i)}
                    title="Carregar no Deck B (Próxima)"
                  >→B</button>
                  <button
                    type="button"
                    class="st-btn mini-x"
                    disabled={i === 0}
                    onclick={() => stageBridge.send('setMoveSlot', { from: i, to: i - 1 })}
                    aria-label="Mover cena para cima"
                    title="Mover para cima"
                  >↑</button>
                  <button
                    type="button"
                    class="st-btn mini-x"
                    disabled={i >= setList.length - 1}
                    onclick={() => stageBridge.send('setMoveSlot', { from: i, to: i + 1 })}
                    aria-label="Mover cena para baixo"
                    title="Mover para baixo"
                  >↓</button>
                  <button
                    type="button"
                    class="st-btn danger mini-x"
                    disabled={setList.length <= 1}
                    onclick={() => stageBridge.send('setRemoveSlot', i)}
                    aria-label="Tirar cena do Set"
                    title="Tirar esta cena do Setlist (continua no catálogo)"
                  >✕</button>
                </div>
              </div>
            {:else}
              <div class="se-empty">Nenhuma cena corresponde ao filtro.</div>
            {/each}
          </div>
        </section>

        <!-- COLUNA DIREITA: CATÁLOGO COMPLETO -->
        <section class="se-col se-col-cat">
          <div class="se-col-head">
            <div>
              <h2>Catálogo Completo · Acervo &amp; Curadorias</h2>
              <span class="se-col-sub">{filteredCatalog.length} de {cleanCatalog.length} cenas — clique em <strong>▶ Abrir</strong> para testar ou <strong>+ No Set</strong> para montar</span>
            </div>
          </div>

          <input
            bind:this={catalogSearchEl}
            class="st-input se-search"
            bind:value={catalogSearch}
            placeholder="Buscar em todo o acervo (ex.: paralelas, origami, horizonte, wiw, p5, 3d)…"
          />

          <div class="se-filter-row" role="group" aria-label="Filtrar por coleção">
            {#each COLLECTION_META as col}
              {@const cnt = collectionCounts[col.id] || 0}
              {#if col.id === 'all' || cnt > 0}
                <button
                  type="button"
                  class="se-chip {collectionFilter === col.id ? 'active' : ''}"
                  onclick={() => { collectionFilter = col.id; }}
                >{col.label} <span class="st-mono">{cnt}</span></button>
              {/if}
            {/each}
          </div>

          <div class="se-filter-row engines" role="group" aria-label="Filtrar por motor">
            {#each ENGINE_FILTERS as ef}
              <button
                type="button"
                class="se-chip sm {engineFilter === ef.id ? 'active blue' : ''}"
                onclick={() => { engineFilter = ef.id; }}
              >{ef.label}</button>
            {/each}
          </div>

          <div class="se-cat-grid">
            {#each filteredCatalog as sc (sc.id)}
              {@const inSet = setSceneIndexMap.has(sc.id)}
              {@const badge = collectionBadgeFor(sc)}
              <div class="se-cat-card {inSet ? 'in-set' : ''}">
                <div class="se-cat-top">
                  {#if sc.thumbnail}
                    <img src={sc.thumbnail} alt="" class="se-thumb" />
                  {:else}
                    <div class="se-thumb se-thumb-ph">{sc.engineType === 'three' ? '3D' : String(sc.engineType || '').toUpperCase().slice(0, 4)}</div>
                  {/if}
                  <div class="se-card-txt">
                    <strong class="se-card-name" title={sc.name}>{sc.name}</strong>
                    <div class="se-card-meta">
                      <span class="tag {sc.engineType}">{sc.engineType === 'three' ? '3d' : sc.engineType}</span>
                      <span class="se-col-tag {!sc.builtin ? 'is-saved' : ''}">{badge}</span>
                      {#if sc.modesCount > 0}
                        <span class="se-modes-tag st-mono">{sc.modesCount}M</span>
                      {/if}
                    </div>
                  </div>
                </div>
                <div class="se-cat-acts">
                  <button
                    type="button"
                    class="st-btn mini-btn"
                    style="flex:1"
                    onclick={() => stageBridge.send('scenePlay', sc.id)}
                    title="Abrir e tocar esta cena agora"
                  >▶ Abrir</button>
                  <button
                    type="button"
                    class="st-btn mini-btn {inSet ? 'active' : 'primary'}"
                    style="flex:1"
                    disabled={inSet && setList.length <= 1}
                    onclick={() => toggleSceneInSet(sc)}
                    title={inSet ? 'Tirar esta cena do Set atual' : 'Adicionar esta cena ao Set atual'}
                  >{inSet ? '✓ No Set' : '+ No Set'}</button>
                </div>
              </div>
            {:else}
              <div class="se-empty" style="grid-column:1 / -1">Nenhuma cena encontrada para esse filtro.</div>
            {/each}
          </div>
        </section>
      </div>
    </div>
  </div>
{/if}

<style>
  .set-exp-backdrop {
    position: fixed;
    inset: 0;
    z-index: 940;
    background: rgba(8, 7, 6, 0.8);
    backdrop-filter: blur(5px);
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 18px;
  }
  .set-exp-modal {
    width: min(1160px, 96vw);
    height: min(86vh, 800px);
    background: var(--panel);
    border: 1px solid var(--line-strong);
    border-radius: 12px;
    box-shadow: 0 28px 70px rgba(0, 0, 0, 0.72);
    display: flex;
    flex-direction: column;
    overflow: hidden;
    color: var(--ink);
  }
  .se-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    padding: 12px 16px;
    border-bottom: 1px solid var(--line);
    background: var(--void);
    flex-wrap: wrap;
  }
  .se-head-left {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
  }
  .se-eyebrow {
    font-size: 12px;
    font-weight: 700;
    letter-spacing: 0.12em;
    color: var(--gold);
  }
  .se-pill {
    font-family: var(--mono);
    font-size: 10.5px;
    padding: 3px 8px;
    border-radius: 99px;
    background: var(--card);
    border: 1px solid var(--line-strong);
    color: var(--ink);
  }
  .se-pill.muted { color: var(--muted); }
  .se-head-actions {
    display: flex;
    align-items: center;
    gap: 6px;
    flex-wrap: wrap;
  }
  .se-backups-box {
    padding: 12px 16px;
    border-bottom: 1px solid var(--line);
    background: rgba(212, 175, 114, 0.06);
    display: flex;
    flex-direction: column;
    gap: 10px;
    max-height: 230px;
    overflow-y: auto;
  }
  .se-backups-top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    flex-wrap: wrap;
  }
  .se-bkp-hint {
    display: block;
    font-size: 11px;
    color: var(--muted);
    margin-top: 2px;
  }
  .se-bkp-hint code {
    font-family: var(--mono);
    color: var(--gold);
  }
  .se-bkp-btns {
    display: flex;
    align-items: center;
    gap: 6px;
    flex-wrap: wrap;
  }
  .se-snap-list {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(290px, 1fr));
    gap: 6px;
  }
  .se-snap-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding: 7px 10px;
    background: var(--card);
    border: 1px solid var(--line);
    border-radius: 7px;
  }
  .se-snap-info {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
  }
  .se-snap-info strong {
    font-size: 11.5px;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .se-snap-info span {
    font-size: 10px;
    color: var(--muted);
  }
  .se-body {
    flex: 1;
    min-height: 0;
    display: grid;
    grid-template-columns: minmax(310px, 41%) 1fr;
    overflow: hidden;
  }
  @media (max-width: 820px) {
    .se-body {
      grid-template-columns: 1fr;
      overflow-y: auto;
    }
  }
  .se-col {
    display: flex;
    flex-direction: column;
    min-height: 0;
    padding: 14px 16px;
    gap: 10px;
    overflow: hidden;
  }
  .se-col-set {
    border-right: 1px solid var(--line);
    background: rgba(0, 0, 0, 0.12);
  }
  .se-col-head {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 8px;
  }
  .se-col-head h2 {
    margin: 0;
    font-family: var(--serif);
    font-size: 18px;
    font-weight: 400;
    color: var(--ink);
  }
  .se-col-sub {
    font-size: 11px;
    color: var(--muted);
  }
  .se-search {
    width: 100%;
    font-size: 12.5px;
  }
  .se-filter-row {
    display: flex;
    flex-wrap: wrap;
    gap: 5px;
  }
  .se-chip {
    appearance: none;
    background: var(--card);
    border: 1px solid var(--line);
    color: var(--muted);
    border-radius: 99px;
    padding: 4px 9px;
    font-size: 11px;
    cursor: pointer;
    display: inline-flex;
    align-items: center;
    gap: 5px;
    transition: all 120ms ease;
  }
  .se-chip.sm {
    padding: 3px 8px;
    font-size: 10.5px;
  }
  .se-chip:hover { border-color: var(--line-strong); color: var(--ink); }
  .se-chip.active {
    border-color: var(--gold);
    background: rgba(212, 175, 114, 0.15);
    color: var(--ink);
    font-weight: 600;
  }
  .se-chip.active.blue {
    border-color: var(--blue);
    background: rgba(120, 156, 245, 0.16);
  }
  .se-set-list {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    display: flex;
    flex-direction: column;
    gap: 7px;
    padding-right: 2px;
  }
  .se-set-card {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding: 7px 9px;
    background: var(--card);
    border: 1px solid var(--line);
    border-radius: 8px;
    transition: border-color 120ms ease;
  }
  .se-set-card.is-a {
    border-color: var(--red);
    background: rgba(217, 98, 76, 0.1);
  }
  .se-set-card.is-b {
    border-color: var(--blue);
    background: rgba(120, 156, 245, 0.09);
  }
  .se-set-main {
    flex: 1;
    min-width: 0;
    appearance: none;
    background: transparent;
    border: none;
    color: inherit;
    display: flex;
    align-items: center;
    gap: 9px;
    text-align: left;
    cursor: pointer;
    padding: 0;
  }
  .se-idx {
    font-size: 11px;
    color: var(--muted);
    width: 20px;
    flex-shrink: 0;
  }
  .se-thumb {
    width: 56px;
    height: 32px;
    border-radius: 5px;
    object-fit: cover;
    border: 1px solid var(--line-strong);
    background: var(--void);
    flex-shrink: 0;
  }
  .se-thumb-ph {
    display: flex;
    align-items: center;
    justify-content: center;
    font-family: var(--mono);
    font-size: 9.5px;
    color: var(--muted);
    letter-spacing: 0.06em;
  }
  .se-card-txt {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 3px;
  }
  .se-card-name {
    font-size: 12.5px;
    font-weight: 600;
    color: var(--ink);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .se-card-meta {
    display: flex;
    align-items: center;
    gap: 5px;
    flex-wrap: wrap;
  }
  .se-modes-tag {
    font-size: 9.5px;
    padding: 1px 5px;
    border-radius: 4px;
    background: rgba(154, 123, 219, 0.16);
    border: 1px solid var(--purple);
    color: var(--ink);
  }
  .se-state-tag {
    font-family: var(--mono);
    font-size: 9px;
    font-weight: 700;
    padding: 1px 5px;
    border-radius: 4px;
  }
  .se-state-tag.is-a { background: var(--red); color: #fff; }
  .se-state-tag.is-b { background: var(--blue); color: #fff; }
  .se-col-tag {
    font-size: 9.5px;
    padding: 1px 6px;
    border-radius: 4px;
    background: var(--void);
    border: 1px solid var(--line);
    color: var(--muted);
  }
  .se-col-tag.is-saved {
    border-color: var(--gold);
    color: var(--gold);
  }
  .se-set-acts {
    display: flex;
    align-items: center;
    gap: 3px;
    flex-shrink: 0;
  }
  .se-cat-grid {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(240px, 1fr));
    gap: 8px;
    align-content: start;
    padding-right: 2px;
  }
  .se-cat-card {
    background: var(--card);
    border: 1px solid var(--line);
    border-radius: 8px;
    padding: 9px 10px;
    display: flex;
    flex-direction: column;
    gap: 8px;
    transition: border-color 120ms ease;
  }
  .se-cat-card:hover { border-color: var(--line-strong); }
  .se-cat-card.in-set {
    border-color: var(--gold);
    background: rgba(212, 175, 114, 0.08);
  }
  .se-cat-top {
    display: flex;
    align-items: center;
    gap: 9px;
    min-width: 0;
  }
  .se-cat-acts {
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .se-empty {
    padding: 20px 12px;
    text-align: center;
    font-size: 12px;
    color: var(--muted);
  }
  .tag {
    font-family: var(--mono);
    font-size: 9px;
    font-weight: 700;
    text-transform: uppercase;
    padding: 1px 5px;
    border-radius: 4px;
    background: var(--void);
    border: 1px solid var(--line-strong);
    color: var(--muted);
  }
  .tag.hydra { color: var(--blue); border-color: rgba(120, 156, 245, 0.45); }
  .tag.p5 { color: var(--gold); border-color: rgba(212, 175, 114, 0.45); }
  .tag.three { color: var(--purple); border-color: rgba(154, 123, 219, 0.45); }
  .tag.physarum { color: var(--red); border-color: rgba(217, 98, 76, 0.45); }
  .tag.camera { color: var(--ink); }
</style>
