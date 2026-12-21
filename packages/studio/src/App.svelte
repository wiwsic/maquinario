<script lang="ts">
  import { onMount, onDestroy } from 'svelte';

  let pgmCanvasEl = $state<HTMLCanvasElement | null>(null);
  let pvwCanvasEl = $state<HTMLCanvasElement | null>(null);
  let runtime: any = null;
  let st = $state<any>(null);
  let bootError = $state('');
  let toastMsg = $state('');
  let toastAccent = $state('blue');
  let toastTimer: any = null;

  let fadeDurationMs = $state(650);
  let workspaceTab = $state<'deck' | 'master'>('deck');
  let fxCategory = $state('all');
  let fxAppendMode = $state(false);
  let textDraft = $state('MAQUINÁRIO');
  let selectedFont = $state('anton');

  // Desktop Electron & Multi-Monitor Projector state
  let isDesktop = $state(false);
  let displays = $state<any[]>([]);
  let selectedDisplayId = $state<number | null>(null);
  let projectorOpen = $state(false);
  let projectorFps = $state(0);
  let projectorWinRef: Window | null = null;
  let projectorChannel: BroadcastChannel | null = null;
  let nativeStatus = $state<any>({ loaded: false });
  let unsubDesktop: Array<() => void> = [];

  let editTarget = $derived<'A' | 'B'>(st?.editTarget === 'B' ? 'B' : 'A');
  let activeDeckSnap = $derived(editTarget === 'B' ? st?.deckB : st?.deckA);
  let fxCatalog = $derived<any[]>(Array.isArray(st?.fxCatalog) ? st.fxCatalog : []);
  let fxStackLayers = $derived<any[]>(activeDeckSnap?.fxStack?.layers || []);
  let fxParams = $derived<any[]>(activeDeckSnap?.fxParams || []);
  let sceneParams = $derived<any[]>(activeDeckSnap?.sceneParams || []);
  let deckLayers = $derived<any[]>(activeDeckSnap?.layers?.sceneLayers || []);
  let textFonts = $derived<any[]>(activeDeckSnap?.layers?.textFonts || st?.deckA?.layers?.textFonts || []);
  let masterLayers = $derived<any[]>(st?.master?.layers?.globalLayers || []);
  let activeParams = $derived<any[]>(workspaceTab === 'master' ? (st?.master?.fxParams || []) : fxParams);
  let activeLyrList = $derived<any[]>(workspaceTab === 'master' ? masterLayers : deckLayers);

  const FX_CATS = [
    { id: 'all', label: 'Todos' },
    { id: 'classicos', label: 'Clássicos' },
    { id: 'gravura', label: 'Gravura' },
    { id: 'dither', label: 'Dither' },
    { id: 'dados', label: 'Dados' },
    { id: 'mosaico', label: 'Mosaico' },
    { id: 'optica', label: 'Óptica' },
    { id: '3d', label: '3D' },
  ];

  const CLASSIC_LIST = [
    { id: 'engrave', label: 'Engrave' },
    { id: 'feedback', label: 'Feedback' },
    { id: 'ascii', label: 'ASCII' },
    { id: 'halftone', label: 'Halftone' },
    { id: 'contours', label: 'Contours' },
    { id: 'relief', label: 'Relief' },
  ];

  let filteredFx = $derived.by(() => {
    if (fxCategory === 'classicos') return CLASSIC_LIST;
    if (fxCategory === 'all') {
      return [...CLASSIC_LIST, ...fxCatalog.map((c: any) => ({ id: c.id, label: c.label }))];
    }
    return fxCatalog
      .filter((c: any) => String(c.category || '').toLowerCase() === fxCategory)
      .map((c: any) => ({ id: c.id, label: c.label }));
  });

  function showToast(msg: string, accent = 'blue') {
    toastMsg = msg;
    toastAccent = accent;
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { toastMsg = ''; }, 2400);
  }

  function send(action: string, payload?: any) {
    if (runtime) runtime.dispatch(action, payload);
  }

  function toggleEditTarget() {
    workspaceTab = 'deck';
    send('setEditTarget', editTarget === 'A' ? 'B' : 'A');
  }

  function handleKeydown(e: KeyboardEvent) {
    const tag = (e.target as HTMLElement)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    if (e.key === 'Tab') {
      e.preventDefault();
      toggleEditTarget();
    } else if (e.key === ' ') {
      e.preventDefault();
      send('autoFade', fadeDurationMs);
    } else if (e.key === 'Enter' && e.shiftKey) {
      e.preventDefault();
      send('cut');
    }
  }

  onMount(async () => {
    window.addEventListener('keydown', handleKeydown);
    const desk = (window as any).maquinarioDesktop;
    if (desk && desk.isDesktop) {
      isDesktop = true;
      try {
        const dRes = await desk.getDisplays();
        displays = dRes.displays || [];
        selectedDisplayId = dRes.selectedDisplayId ?? null;
        nativeStatus = await desk.nativeGetStatus();
      } catch {}
      unsubDesktop.push(
        desk.onDisplaysChanged((next: any[]) => { displays = next || []; }),
        desk.onNativeMidiCC((msg: any) => {
          if (runtime && msg && typeof msg.cc === 'number') {
            runtime.stage.setCC(msg.cc, (msg.val || 0) / 127);
          }
        }),
        desk.onNativeOsc((msg: any) => {
          if (!runtime || !msg) return;
          if (msg.address === '/maquinario/tbar' && typeof msg.args?.[0] === 'number') {
            send('setMix', msg.args[0]);
          } else if (msg.address === '/maquinario/autofade') {
            send('autoFade', Number(msg.args?.[0]) || fadeDurationMs);
          } else if (msg.address === '/maquinario/cut') {
            send('cut');
          } else if (msg.address === '/maquinario/bpm' && typeof msg.args?.[0] === 'number') {
            send('setBpm', msg.args[0]);
          }
        }),
        desk.onNativeLinkBeat((msg: any) => {
          if (runtime && msg && typeof msg.bpm === 'number') {
            send('setBpm', msg.bpm);
          }
        })
      );
    }

    if (typeof BroadcastChannel !== 'undefined') {
      projectorChannel = new BroadcastChannel('maquinario-projector');
      projectorChannel.onmessage = (ev) => {
        const d = ev.data || {};
        if (d.type === 'projector-ready') {
          projectorOpen = true;
        } else if (d.type === 'projector-fps') {
          projectorOpen = true;
          projectorFps = d.fps || 0;
        } else if (d.type === 'projector-closed') {
          projectorOpen = false;
          projectorFps = 0;
          projectorWinRef = null;
        }
      };
    }

    try {
      const qs = new URLSearchParams(window.location.search);
      const initialShow = qs.get('show') || 'physarium-v2';
      // Load the compiled engine ESM bundle served at /stage/maquinario-engine.js
      const modUrl = '/stage/maquinario-engine.js';
      const mod = await import(/* @vite-ignore */ modUrl);
      runtime = await mod.mountMaquinarioStage({
        pgmCanvas: pgmCanvasEl,
        pvwCanvas: pvwCanvasEl,
        width: 1280,
        height: 720,
        initialShow,
        onState: (nextState: any) => { st = nextState; },
        onToast: (msg: string, acc: string) => showToast(msg, acc),
      });
      if (pgmCanvasEl && typeof pgmCanvasEl.captureStream === 'function') {
        (window as any).__MAQUINARIO_PGM_STREAM__ = pgmCanvasEl.captureStream(60);
      }
      st = runtime.getState();
    } catch (err: any) {
      bootError = (err && err.message) || String(err);
    }
  });

  onDestroy(() => {
    window.removeEventListener('keydown', handleKeydown);
    for (const fn of unsubDesktop) { try { fn(); } catch {} }
    if (projectorChannel) projectorChannel.close();
    if (projectorWinRef && !projectorWinRef.closed) projectorWinRef.close();
    if (runtime) runtime.dispose();
  });

  function toggleProjector() {
    if (projectorOpen && projectorWinRef && !projectorWinRef.closed) {
      projectorWinRef.close();
      projectorWinRef = null;
      projectorOpen = false;
      projectorFps = 0;
      const desk = (window as any).maquinarioDesktop;
      if (desk?.closeProjector) desk.closeProjector();
      return;
    }
    if (pgmCanvasEl && typeof pgmCanvasEl.captureStream === 'function' && !(window as any).__MAQUINARIO_PGM_STREAM__) {
      (window as any).__MAQUINARIO_PGM_STREAM__ = pgmCanvasEl.captureStream(60);
    }
    projectorWinRef = window.open('./projector.html', 'maquinario-projector', 'width=1280,height=720');
    if (projectorWinRef) {
      projectorOpen = true;
      showToast(isDesktop ? 'PROJEÇÃO MULTI-MONITOR ABERTA' : 'JANELA DE PROJEÇÃO ABERTA', 'blue');
    } else {
      showToast('POPUP BLOQUEADO — PERMITA JANELAS PARA PROJEÇÃO', 'purple');
    }
  }

  function changeTargetDisplay(idVal: string) {
    const id = Number(idVal);
    selectedDisplayId = id;
    const desk = (window as any).maquinarioDesktop;
    if (desk?.setTargetDisplay) {
      desk.setTargetDisplay(id);
      showToast('MONITOR DE PROJEÇÃO ATUALIZADO', 'blue');
    }
  }

  function openUserDataFolder() {
    const desk = (window as any).maquinarioDesktop;
    if (desk?.openUserDataDir) desk.openUserDataDir();
  }

  function addQuickText(scope: 'scene' | 'global') {
    send('layerAdd', {
      scope,
      deck: editTarget,
      layer: {
        kind: 'text',
        text: textDraft || 'MAQUINÁRIO',
        textFont: selectedFont || 'anton',
        textStyle: 'pelicula',
        textColor: 'white',
        textAnim: 'pulse',
        textSize: 1.15,
        stage: 'post',
        blendMode: 'normal',
        opacity: 1.0,
      },
    });
  }
</script>

<div class="mq-shell">
  <!-- TOPBAR -->
  <header class="mq-topbar">
    <div class="mq-brand">
      <h1>Maquinário</h1>
      <span>Estação Visual Modular · Dual-Engine A/B</span>
    </div>

    <div class="mq-row">
      <select
        class="mq-select"
        value={st?.showId || 'physarium-v2'}
        onchange={(e) => send('loadShow', (e.currentTarget as HTMLSelectElement).value)}
        aria-label="Selecionar Set ou Coleção"
      >
        <option value="physarium-v2">Coleção: PHYSARIUM-v2 (10)</option>
        <option value="curadoria-hydra">Coleção: Curadoria Hydra (6)</option>
        <option value="curadoria-p5">Coleção: Curadoria p5.js (16)</option>
        <option value="curadoria-shaders">Coleção: Shaders Planos (4)</option>
        <option value="acervo-wiw">Coleção: Acervo WiW (18)</option>
        {#each (st?.sets || []) as s}
          <option value={s.id}>Meu Set: {s.name} ({s.count})</option>
        {/each}
      </select>

      <span class="mq-pill hdr">{st?.precision || '16-bit RGBA16F'}</span>
      <span class="mq-pill">{st?.fps ?? 0} FPS · 1%L {st?.fps1Low ?? 0} · {(st?.frameMs ?? 0).toFixed(1)}ms</span>
      <span class="mq-pill">VRAM ~{st?.vramMb ?? 0} MB</span>
      <button type="button" class="mq-btn mini" onclick={() => send('tapTempo')}>
        {Math.round(st?.bpm ?? 120)} BPM
      </button>

      {#if isDesktop && displays.length > 0}
        <select
          class="mq-select"
          value={String(selectedDisplayId ?? '')}
          onchange={(e) => changeTargetDisplay((e.currentTarget as HTMLSelectElement).value)}
          title="Escolher monitor de saída para a Projeção"
        >
          {#each displays as d}
            <option value={String(d.id)}>{d.label} ({d.bounds.width}×{d.bounds.height})</option>
          {/each}
        </select>
      {/if}
      <button
        type="button"
        class="mq-btn mini {projectorOpen ? 'gold-active' : 'primary'}"
        onclick={toggleProjector}
        title="Abrir / fechar janela de projeção dedicada (borderless fullscreen no 2º monitor no Desktop)"
      >{projectorOpen ? `■ Proj ON${projectorFps ? ` · ${projectorFps} FPS` : ''}` : '↗ Projeção'}</button>
      {#if isDesktop}
        <button
          type="button"
          class="mq-btn mini"
          onclick={openUserDataFolder}
          title="Abrir pasta de Sets, Cenas e Mídias (Documentos/Maquinario)"
        >📁 Sets</button>
      {/if}
    </div>

    <div class="mq-row">
      <button
        type="button"
        class="mq-btn mini {workspaceTab === 'deck' && editTarget === 'A' ? 'pgm-active' : ''}"
        onclick={() => { workspaceTab = 'deck'; send('setEditTarget', 'A'); }}
        title="Editar Deck A (No Ar) [Tab]"
      >● Editando A · NO AR</button>
      <button
        type="button"
        class="mq-btn mini {workspaceTab === 'deck' && editTarget === 'B' ? 'pvw-active' : ''}"
        onclick={() => { workspaceTab = 'deck'; send('setEditTarget', 'B'); }}
        title="Editar Deck B (Prévia ao Vivo — sem o público ver!) [Tab]"
      >◎ Editando B · PRÉVIA</button>
      <button
        type="button"
        class="mq-btn mini {workspaceTab === 'master' ? 'gold-active' : ''}"
        onclick={() => { workspaceTab = 'master'; }}
        title="Canal ★ Master (Pós-Mixer)"
      >★ Master</button>
    </div>
  </header>

  {#if bootError}
    <div style="padding:14px; color: var(--red); font-family: var(--mono);">
      ERRO DE INICIALIZAÇÃO: {bootError}
    </div>
  {/if}

  <!-- DUAL MONITORS + RESOLUME MIXER STRIP -->
  <section class="mq-decks-strip">
    <!-- DECK A (PGM) -->
    <!-- svelte-ignore a11y_click_events_have_key_events a11y_no_static_element_interactions -->
    <div
      class="mq-monitor-card {workspaceTab === 'deck' && editTarget === 'A' ? 'is-editing-a' : ''}"
      onclick={() => { workspaceTab = 'deck'; send('setEditTarget', 'A'); }}
    >
      <div class="mq-monitor-head">
        <span class="mq-pill pgm">● DECK A · PGM (NO AR)</span>
        <span class="mq-pill">{st?.deckA?.engineType?.toUpperCase() || '—'} · {st?.deckA?.width || 1280}×{st?.deckA?.height || 720}</span>
      </div>
      <div class="mq-monitor-stage">
        <canvas bind:this={pgmCanvasEl} width="1280" height="720"></canvas>
        <div class="mq-stage-tag">
          {st?.deckA?.name || 'Carregando…'}
          {#if st?.deckA?.fx && st.deckA.fx !== 'none'} · FX: {st.deckA.fx}{/if}
        </div>
      </div>
    </div>

    <!-- GPU MIXER A <-> B -->
    <div class="mq-mixer-card">
      <div class="mq-row" style="justify-content:space-between">
        <span class="mq-pill">MIXER GPU A ↔ B</span>
        <span class="mq-pill" style="color:var(--ink)">
          {Math.round((1 - (st?.mixer?.mix ?? 0)) * 100)}% A · {Math.round((st?.mixer?.mix ?? 0) * 100)}% B
        </span>
      </div>

      <div class="mq-tbar-wrap">
        <input
          type="range"
          class="mq-tbar"
          min="0"
          max="1"
          step="0.005"
          value={st?.mixer?.mix ?? 0}
          oninput={(e) => send('setMix', parseFloat((e.currentTarget as HTMLInputElement).value))}
          aria-label="Crossfader T-Bar A para B"
        />
      </div>

      <div class="mq-fx-grid">
        {#each (st?.mixer?.transitions || []) as tr}
          <button
            type="button"
            class="mq-btn mini {st?.mixer?.transitionId === tr.id ? 'primary' : ''}"
            onclick={() => send('setTransition', tr.id)}
            title={tr.label}
          >{tr.short}</button>
        {/each}
      </div>

      <div class="mq-row">
        {#each [300, 650, 1200, 2500] as ms}
          <button
            type="button"
            class="mq-btn mini {fadeDurationMs === ms ? 'gold-active' : ''}"
            onclick={() => { fadeDurationMs = ms; }}
          >{ms < 1000 ? `${ms}ms` : `${(ms / 1000).toFixed(1)}s`}</button>
        {/each}
      </div>

      <div class="mq-row">
        <button
          type="button"
          class="mq-btn pgm-active"
          style="flex:1.4"
          onclick={() => send('autoFade', fadeDurationMs)}
          title="Transição GPU suave A ↔ B com swap zero-drop [Espaço]"
        >▶ Auto-Fade A ↔ B</button>
        <button
          type="button"
          class="mq-btn"
          style="flex:0.8"
          onclick={() => send('cut')}
          title="Corte seco instantâneo 0ms A ↔ B [Shift+Enter]"
        >⚡ Cut</button>
      </div>

      <div class="mq-row">
        <button type="button" class="mq-btn mini" onclick={() => send('triggerFlash')}>Flash</button>
        <button type="button" class="mq-btn mini {st?.master?.invert ? 'pgm-active' : ''}" onclick={() => send('setInvert', !st?.master?.invert)}>Invert</button>
        <button type="button" class="mq-btn mini {st?.master?.strobe ? 'pgm-active' : ''}" onclick={() => send('setStrobe', !st?.master?.strobe)}>Strobe</button>
        <button type="button" class="mq-btn mini {st?.master?.freeze ? 'pvw-active' : ''}" onclick={() => send('setFreeze', !st?.master?.freeze)}>Freeze</button>
        <button type="button" class="mq-btn mini danger {st?.master?.blackout ? 'pgm-active' : ''}" onclick={() => send('setBlackout', !st?.master?.blackout)}>Blackout</button>
      </div>
    </div>

    <!-- DECK B (PVW - LIVE EDITING!) -->
    <!-- svelte-ignore a11y_click_events_have_key_events a11y_no_static_element_interactions -->
    <div
      class="mq-monitor-card {workspaceTab === 'deck' && editTarget === 'B' ? 'is-editing-b' : ''}"
      onclick={() => { workspaceTab = 'deck'; send('setEditTarget', 'B'); }}
    >
      <div class="mq-monitor-head">
        <span class="mq-pill pvw">◎ DECK B · PVW (PRÉVIA VIVA)</span>
        <span class="mq-pill">{st?.deckB?.engineType?.toUpperCase() || '—'} · {st?.deckB?.width || 640}×{st?.deckB?.height || 360}</span>
      </div>
      <div class="mq-monitor-stage">
        <canvas bind:this={pvwCanvasEl} width="320" height="180"></canvas>
        <div class="mq-stage-tag">
          {st?.deckB?.name || 'Vazio'}
          {#if st?.deckB?.fx && st.deckB.fx !== 'none'} · FX: {st.deckB.fx}{/if}
        </div>
      </div>
    </div>
  </section>

  <!-- TARGETED EDIT WORKSPACE -->
  <main class="mq-workspace {workspaceTab === 'master' ? 'target-master' : editTarget === 'B' ? 'target-b' : 'target-a'}">
    <!-- COL 1: SETLIST (DISPATCH -> A OR -> B) -->
    <section class="mq-panel">
      <div class="mq-panel-hdr">
        <span class="mq-panel-title">01 · Setlist ({st?.setList?.length || 0})</span>
        <button
          type="button"
          class="mq-btn mini {st?.autoAdvanceB ? 'pvw-active' : ''}"
          onclick={() => send('setAutoAdvanceB', !st?.autoAdvanceB)}
          title="Após Auto-Fade, já carrega a próxima cena do Set no Deck B"
        >Auto-B: {st?.autoAdvanceB ? 'ON' : 'OFF'}</button>
      </div>
      <div class="mq-panel-body">
        {#each (st?.setList || []) as tr (tr.index)}
          <div class="mq-track-row {st?.indexA === tr.index ? 'is-a' : st?.indexB === tr.index ? 'is-b' : ''}">
            <span class="mq-pill" style="padding:1px 5px">{String(tr.index + 1).padStart(2, '0')}</span>
            <span class="mq-track-name" title={tr.name}>{tr.name}</span>
            <button
              type="button"
              class="mq-btn mini {st?.indexA === tr.index ? 'pgm-active' : ''}"
              onclick={() => send('loadTrack', { deck: 'A', index: tr.index })}
              title="Carregar direto no Deck A (No Ar)"
            >A</button>
            <button
              type="button"
              class="mq-btn mini {st?.indexB === tr.index ? 'pvw-active' : ''}"
              onclick={() => send('loadTrack', { deck: 'B', index: tr.index })}
              title="Preparar ao vivo no Deck B (Prévia)"
            >B</button>
          </div>
        {/each}
      </div>
    </section>

    <!-- COL 2: POST-FX STACK (TARGETED TO DECK A, DECK B OR ★ MASTER) -->
    <section class="mq-panel">
      <div class="mq-panel-hdr">
        <span class="mq-panel-title">
          {#if workspaceTab === 'master'}
            02 · ★ Post-FX do Master (Pós-Mixer)
          {:else}
            02 · Post-FX · Deck {editTarget} ({editTarget === 'A' ? 'NO AR' : 'PRÉVIA'})
          {/if}
        </span>
        <div class="mq-row">
          {#if workspaceTab === 'deck'}
            <button
              type="button"
              class="mq-btn mini {fxAppendMode ? 'gold-active' : ''}"
              onclick={() => { fxAppendMode = !fxAppendMode; }}
              title="Empilhar múltiplos shaders na cadeia GPU (até 6)"
            >{fxAppendMode ? '+ Empilhar' : '⇄ Trocar'}</button>
            <button type="button" class="mq-btn mini danger" onclick={() => send('setFx', { deck: editTarget, effect: 'none' })}>
              Limpar
            </button>
          {:else}
            <button
              type="button"
              class="mq-btn mini {st?.master?.fxEnabled ? 'gold-active' : ''}"
              onclick={() => send('masterSetFxEnabled', !st?.master?.fxEnabled)}
            >Master FX: {st?.master?.fxEnabled ? 'ON' : 'OFF'}</button>
          {/if}
        </div>
      </div>

      <div class="mq-panel-body">
        {#if workspaceTab === 'deck' && fxStackLayers.length > 0}
          <div class="mq-row">
            {#each fxStackLayers as lyr, li}
              <button
                type="button"
                class="mq-btn mini {activeDeckSnap?.fxStack?.selectedIdx === li ? (editTarget === 'B' ? 'pvw-active' : 'pgm-active') : ''}"
                onclick={() => send('fxStackSelect', { deck: editTarget, index: li })}
              >{li + 1}. {lyr.effect}</button>
              <button
                type="button"
                class="mq-btn mini danger"
                onclick={() => send('fxStackRemove', { deck: editTarget, index: li })}
                title="Remover shader da cadeia"
              >✕</button>
            {/each}
          </div>
        {/if}

        <div class="mq-row">
          {#each FX_CATS as cat}
            <button
              type="button"
              class="mq-btn mini {fxCategory === cat.id ? 'primary' : ''}"
              onclick={() => { fxCategory = cat.id; }}
            >{cat.label}</button>
          {/each}
        </div>

        <div class="mq-fx-grid">
          <button
            type="button"
            class="mq-btn mini {(workspaceTab === 'master' ? !st?.master?.fxEnabled : activeDeckSnap?.fx === 'none') ? 'primary' : ''}"
            onclick={() => workspaceTab === 'master' ? send('masterSetFx', 'none') : send('setFx', { deck: editTarget, effect: 'none' })}
          >NONE (OFF)</button>
          {#each filteredFx as eff (eff.id)}
            {@const isOn = workspaceTab === 'master'
              ? (st?.master?.fxStack?.layers || []).some((l: any) => l.effect === eff.id)
              : fxStackLayers.some((l: any) => l.effect === eff.id)}
            <button
              type="button"
              class="mq-btn mini {isOn ? (workspaceTab === 'master' ? 'gold-active' : editTarget === 'B' ? 'pvw-active' : 'pgm-active') : ''}"
              onclick={() =>
                workspaceTab === 'master'
                  ? send('masterSetFx', { effect: eff.id })
                  : send('setFx', { deck: editTarget, effect: eff.id, append: fxAppendMode })
              }
            >{eff.label}</button>
          {/each}
        </div>

        <!-- ACTIVE SHADER PARAMETERS -->
        {#if activeParams.length > 0}
          <div style="border-top:1px solid var(--line); padding-top:8px; display:flex; flex-direction:column; gap:5px;">
            <div class="mq-row" style="justify-content:space-between">
              <span class="mq-pill">PARÂMETROS DO SHADER ({activeParams.length})</span>
              {#if workspaceTab === 'deck'}
                <button type="button" class="mq-btn mini" onclick={() => send('resetFxParams', { deck: editTarget })}>↻ Padrão</button>
              {/if}
            </div>
            {#each activeParams as p (p.key)}
              <div class="mq-slider-row">
                <span style="color:var(--muted); overflow:hidden; text-overflow:ellipsis; white-space:nowrap">{p.label}</span>
                <input
                  type="range"
                  min={p.min}
                  max={p.max}
                  step={p.step}
                  value={p.value}
                  oninput={(e) =>
                    workspaceTab === 'master'
                      ? send('masterSetFxParam', { key: p.key, value: parseFloat((e.currentTarget as HTMLInputElement).value) })
                      : send('setFxParam', { deck: editTarget, key: p.key, value: parseFloat((e.currentTarget as HTMLInputElement).value) })
                  }
                />
                <span style="font-family:var(--mono); font-size:10px; text-align:right; color:var(--muted)">{Number(p.value).toFixed(2)}</span>
              </div>
            {/each}
          </div>
        {/if}
      </div>
    </section>

    <!-- COL 3: SCENE PARAMS + LAYERS (TARGETED TO DECK A, DECK B OR ★ MASTER) -->
    <section class="mq-panel">
      <div class="mq-panel-hdr">
        <span class="mq-panel-title">
          {#if workspaceTab === 'master'}
            03 · ★ Camadas & Dimmer Master
          {:else}
            03 · Variáveis & Camadas · Deck {editTarget}
          {/if}
        </span>
      </div>
      <div class="mq-panel-body">
        {#if workspaceTab === 'master'}
          <div class="mq-slider-row">
            <span style="color:var(--muted)">Master Dimmer</span>
            <input
              type="range"
              min="0"
              max="1"
              step="0.01"
              value={st?.master?.dimmer ?? 1}
              oninput={(e) => send('setDimmer', parseFloat((e.currentTarget as HTMLInputElement).value))}
            />
            <span style="font-family:var(--mono); font-size:10px; text-align:right">{Math.round((st?.master?.dimmer ?? 1) * 100)}%</span>
          </div>
        {:else if sceneParams.length > 0}
          <span class="mq-pill">VARIÁVEIS DA CENA ({sceneParams.length})</span>
          {#each sceneParams as sp (sp.key)}
            <div class="mq-slider-row">
              <span style="color:var(--muted); overflow:hidden; text-overflow:ellipsis; white-space:nowrap" title={sp.label}>{sp.label}</span>
              <input
                type="range"
                min={sp.min}
                max={sp.max}
                step={sp.step}
                value={sp.value}
                oninput={(e) => send('setSceneParam', { deck: editTarget, key: sp.key, value: parseFloat((e.currentTarget as HTMLInputElement).value) })}
              />
              <span style="font-family:var(--mono); font-size:10px; text-align:right; color:var(--muted)">{Number(sp.value).toFixed(2)}</span>
            </div>
          {/each}
        {/if}

        <!-- QUICK LAYER / TYPOGRAPHY COMPOSITOR -->
        <div style="border-top:1px solid var(--line); padding-top:8px; display:flex; flex-direction:column; gap:6px;">
          <span class="mq-pill">
            {workspaceTab === 'master' ? '★ CAMADAS MASTER (FIXAS ENTRE CENAS)' : `CAMADAS GPU · DECK ${editTarget}`}
          </span>
          <div class="mq-row">
            <input class="mq-input" style="flex:1; min-width:100px" bind:value={textDraft} placeholder="Texto no telão…" />
            <select class="mq-select" style="max-width:130px" bind:value={selectedFont}>
              {#each textFonts as f}
                <option value={f.id}>{f.label}</option>
              {/each}
            </select>
            <button type="button" class="mq-btn mini primary" onclick={() => addQuickText(workspaceTab === 'master' ? 'global' : 'scene')}>
              + Texto
            </button>
          </div>

          {#each activeLyrList as lyr (lyr.id)}
            <div class="mq-track-row">
              <span class="mq-pill" style="padding:1px 5px">{lyr.kind.toUpperCase()}</span>
              <span class="mq-track-name">{lyr.name}</span>
              <button
                type="button"
                class="mq-btn mini danger"
                onclick={() => send('layerRemove', { scope: workspaceTab === 'master' ? 'global' : 'scene', deck: editTarget, id: lyr.id })}
              >✕</button>
            </div>
          {:else}
            <div style="font-size:10.5px; color:var(--dim);">
              Nenhuma camada ativa {workspaceTab === 'master' ? 'no ★ Master' : `no Deck ${editTarget}`}.
            </div>
          {/each}
        </div>
      </div>
    </section>
  </main>

  {#if toastMsg}
    <div class="mq-toast {toastAccent}">{toastMsg}</div>
  {/if}
</div>
