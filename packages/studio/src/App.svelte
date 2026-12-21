<script lang="ts">
  // ═══════════════════════════════════════════════════════════════════════════
  // Maquinário — Dual-Engine A/B Complete Live Cockpit (Svelte 5)
  //
  // Une a arquitetura Dual-Engine 16-bit HDR (Deck A PGM + Deck B PVW + Mixer
  // GPU 8 transições) ao Cockpit completo Apofenia:
  //   1. Controles (Setlist + 42 Post-FX + 28 Paletas + Click-to-Modulate +
  //      Variáveis + Modos/Cues com Padrão + Virtual MIDI + XY Morph A·B·C·D +
  //      Live Code Hot-Reload)
  //   2. Camadas & Câmeras (Upload, Acervo, Câmera ⇄ Espelhar, 23 Fontes,
  //      Saved Layer Presets No Set & ★ Global, ✥ Preview Transform Overlay)
  //   3. ★ Master (Templates Tudo/Só Camadas/Só FX, Master Post-FX, ★ Camadas)
  //   4. Áudio & MIDI (5-Band FFT + Mesa Focusrite + Matriz de Sinais + BPM +
  //      Hardware MIDI Learn Global + Monitor + Rust OSC/Link)
  //   5. Biblioteca & Sets (PHYSARIUM-v2, Acervo WiW, Curadorias, Backups)
  // ═══════════════════════════════════════════════════════════════════════════
  import { onMount, onDestroy } from 'svelte';
  import {
    stageBridge,
    FX_CATALOG,
    FX_CATEGORIES,
    SIGNAL_SOURCES,
    SHADER_PALETTE_CATS,
    SHADER_COLOR_PRESETS,
  } from '$lib/apofenia/bridge.svelte';
  import MonographKnob from '$lib/station/MonographKnob.svelte';
  import ParamModPopover from '$lib/station/ParamModPopover.svelte';
  import MediaLayersPanel from '$lib/station/MediaLayersPanel.svelte';
  import MediaTransformOverlay from '$lib/station/MediaTransformOverlay.svelte';
  import SaveSceneModal from '$lib/station/SaveSceneModal.svelte';
  import SetlistExpandedModal from '$lib/station/SetlistExpandedModal.svelte';
  import ScenesLibraryTab from '$lib/station/ScenesLibraryTab.svelte';
  import VirtualMidiPad from '$lib/station/VirtualMidiPad.svelte';

  let pgmCanvas: HTMLCanvasElement;
  let pvwCanvas: HTMLCanvasElement;
  let pgmStageEl: HTMLDivElement;
  let pvwStageEl: HTMLDivElement;

  let runtime: any = null;
  let bootError = $state('');

  // Main Sub-Tabs & Modals
  type MainTab = 'controls' | 'layers' | 'master' | 'audio' | 'library';
  let activeTab = $state<MainTab>('controls');
  let showAllMode = $state(false);
  let saveModalOpen = $state(false);
  let saveModalInitialAction = $state<'overwrite' | 'copy'>('overwrite');
  let expandedModalOpen = $state(false);
  let expandedModalFocus = $state<'all' | 'catalog' | 'backups'>('all');

  // Post-FX & Palette UI State
  let fxCategory = $state('all');
  let fxAppendMode = $state(false);
  let palCategory = $state('all');
  let masterFxCategory = $state('all');
  let masterFxAppendMode = $state(false);
  let setFilter = $state('');
  let showLiveCode = $state(false);
  let liveCodeDraft = $state('');
  let liveCodeLoadedFor = '';

  // Cues & Master Template drafts
  let newModeName = $state('');
  let newMasterTplName = $state('');
  let newSignalName = $state('');

  // Click-to-Modulate Popover
  let modPopover = $state<{
    open: boolean;
    key: string;
    label: string;
    x: number;
    y: number;
  }>({ open: false, key: '', label: '', x: 200, y: 200 });

  // Interactive Layer Transform Overlay (`✥ Preview`)
  let selectedLayerId = $state<string | null>(null);
  let selectedLayerScope = $state<'scene' | 'global'>('scene');
  let transformMode = $state(false);
  let selectedLayerObj = $derived.by(() => {
    if (!selectedLayerId) return null;
    const list = selectedLayerScope === 'global'
      ? (st?.layers?.globalLayers || [])
      : (st?.layers?.sceneLayers || []);
    return list.find((l: any) => l.id === selectedLayerId) || null;
  });

  // Electron Desktop & Rust Native state
  let isDesktop = $state(false);
  let displays = $state<any[]>([]);
  let selectedDisplayId = $state<number>(0);
  let projectorOpen = $state(false);
  let nativeStatus = $state<any>(null);
  let webProjWin: Window | null = null;
  let desktopUnsubs: Array<() => void> = [];

  // Reactive derived state from stageBridge
  let st = $derived(stageBridge.state);
  let editTarget = $derived<'A' | 'B'>(st?.editTarget === 'B' ? 'B' : 'A');
  let activeDeck = $derived(editTarget === 'B' ? st?.deckB : st?.deckA);
  let fxStackLayers = $derived<any[]>(activeDeck?.fxStack?.layers || []);
  let fxStackSelected = $derived<number>(activeDeck?.fxStack?.selectedIndex ?? 0);
  let masterFxStackLayers = $derived<any[]>(st?.master?.fxStack?.layers || []);
  let masterFxStackSelected = $derived<number>(st?.master?.fxStack?.selectedIndex ?? 0);
  let sceneModes = $derived<any[]>(st?.sceneModes?.items || []);
  let activeModeId = $derived<string>(st?.sceneModes?.activeModeId || '');
  let defaultModeId = $derived<string>(st?.sceneModes?.defaultModeId || '');
  let masterTemplates = $derived<any[]>(st?.masterTemplates?.items || []);
  let activeMasterTplId = $derived<string>(st?.masterTemplates?.activeId || '');

  let filteredFx = $derived(
    FX_CATALOG.filter((item) => item.id !== 'none' && (fxCategory === 'all' || item.category === fxCategory))
  );
  let filteredMasterFx = $derived(
    FX_CATALOG.filter((item) => item.id !== 'none' && (masterFxCategory === 'all' || item.category === masterFxCategory))
  );
  let filteredPalettes = $derived(
    palCategory === 'all' ? SHADER_COLOR_PRESETS : SHADER_COLOR_PRESETS.filter((p) => p.cat === palCategory)
  );
  let filteredSetList = $derived.by(() => {
    const list: any[] = st?.setList || [];
    const q = setFilter.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (t) => String(t.name || '').toLowerCase().includes(q) || String(t.type || '').toLowerCase().includes(q)
    );
  });

  // Keep live code editor synced when switching scene or deck
  $effect(() => {
    const lc = st?.liveCode;
    const key = `${editTarget}:${activeDeck?.sceneId || ''}:${lc?.name || ''}`;
    if (lc && key !== liveCodeLoadedFor) {
      liveCodeLoadedFor = key;
      liveCodeDraft = lc.code || '';
    }
  });

  function send(action: string, payload?: any) {
    stageBridge.send(action, payload);
  }

  function openModPopover(ev: MouseEvent, key: string, label: string) {
    ev.preventDefault();
    ev.stopPropagation();
    modPopover = { open: true, key, label, x: ev.clientX + 8, y: ev.clientY + 8 };
  }

  function applyPalette(p: { bg: string; fg: string; accent: string }, forMaster = false) {
    const cmd = forMaster ? 'masterSetFxColor' : 'setFxColor';
    send(cmd, { slot: 'bg', hex: p.bg });
    send(cmd, { slot: 'fg', hex: p.fg });
    send(cmd, { slot: 'accent', hex: p.accent });
  }

  function swapBgFg(forMaster = false) {
    const cols = forMaster ? st?.master?.fxColors : activeDeck?.fxColors;
    if (!cols) return;
    const cmd = forMaster ? 'masterSetFxColor' : 'setFxColor';
    send(cmd, { slot: 'bg', hex: cols.fg });
    send(cmd, { slot: 'fg', hex: cols.bg });
  }

  function randomPalette(forMaster = false) {
    const pool = filteredPalettes.length ? filteredPalettes : SHADER_COLOR_PRESETS;
    const pick = pool[Math.floor(Math.random() * pool.length)];
    if (pick) applyPalette(pick, forMaster);
  }

  function openProjector() {
    const mq = (window as any).maquinarioDesktop;
    if (mq && typeof mq.setTargetDisplay === 'function' && selectedDisplayId) {
      mq.setTargetDisplay(selectedDisplayId).catch(() => {});
    }
    if (webProjWin && !webProjWin.closed) {
      webProjWin.focus();
      attachProjectorStream();
      return;
    }
    webProjWin = window.open('./projector.html', 'maquinario-projector', 'width=1280,height=720');
    if (webProjWin) {
      projectorOpen = true;
      stageBridge.notify(isDesktop ? 'PROJEÇÃO NATIVA 2ª TELA ABERTA' : 'JANELA DE PROJEÇÃO ABERTA', 'blue');
      setTimeout(() => attachProjectorStream(), 350);
      setTimeout(() => attachProjectorStream(), 1100);
    }
  }

  function closeProjector() {
    const mq = (window as any).maquinarioDesktop;
    if (mq && typeof mq.closeProjector === 'function') {
      mq.closeProjector().catch(() => {});
    }
    if (webProjWin && !webProjWin.closed) {
      webProjWin.close();
    }
    webProjWin = null;
    projectorOpen = false;
  }

  function attachProjectorStream() {
    if (!pgmCanvas || typeof pgmCanvas.captureStream !== 'function') return;
    if (webProjWin && !webProjWin.closed) {
      try {
        const stream = pgmCanvas.captureStream(60);
        if (typeof (webProjWin as any).__MAQUINARIO_ATTACH_STREAM__ === 'function') {
          (webProjWin as any).__MAQUINARIO_ATTACH_STREAM__(stream);
        } else {
          const vid = webProjWin.document.getElementById('pgm-video') as HTMLVideoElement | null;
          if (vid && vid.srcObject !== stream) {
            vid.srcObject = stream;
            vid.play().catch(() => {});
          }
        }
      } catch {}
    }
  }

  function selectLayer(id: string | null, scope: 'scene' | 'global' = 'scene') {
    selectedLayerId = id;
    selectedLayerScope = scope;
    if (!id) transformMode = false;
  }

  function toggleTransformOverlay() {
    transformMode = !transformMode;
  }

  function handleGlobalKeydown(e: KeyboardEvent) {
    const tag = (e.target as HTMLElement)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    if (e.key === 'q' || e.key === 'Q') send('triggerFlash');
    else if (e.key === 'w' || e.key === 'W') send('setInvert', !st?.master?.invert);
    else if (e.key === 'e' || e.key === 'E') send('setStrobe', !st?.master?.strobe);
    else if (e.key === 'f' || e.key === 'F') send('setFreeze', !st?.master?.freeze);
    else if (e.key === 't' || e.key === 'T') send('tapTempo');
    else if (e.key === ' ' && !e.ctrlKey && !e.metaKey) {
      e.preventDefault();
      send('autoFade', 650);
    }
  }

  onMount(async () => {
    try {
      const mqDesktop = (window as any).maquinarioDesktop;
      if (mqDesktop && mqDesktop.isDesktop) {
        isDesktop = true;
        const dispRes = await mqDesktop.getDisplays().catch(() => null);
        displays = Array.isArray(dispRes?.displays) ? dispRes.displays : [];
        selectedDisplayId = dispRes?.selectedDisplayId || (displays.find((d: any) => !d.primary) || displays[0])?.id || 0;
        nativeStatus = await mqDesktop.nativeGetStatus().catch(() => null);

        if (typeof mqDesktop.onDisplaysChanged === 'function') {
          desktopUnsubs.push(mqDesktop.onDisplaysChanged((list: any[]) => {
            if (Array.isArray(list)) displays = list;
          }));
        }
        if (typeof mqDesktop.onNativeOsc === 'function') {
          desktopUnsubs.push(
            mqDesktop.onNativeOsc((ev: any) => {
              const addr = String(ev?.address || '');
              const v = Number(Array.isArray(ev?.args) ? ev.args[0] : ev?.value);
              if (!Number.isFinite(v)) return;
              if (addr === '/maquinario/tbar' || addr === '/mixer/tbar' || addr === '/tbar') send('setMix', v);
              else if ((addr === '/maquinario/cut' || addr === '/mixer/cut') && v > 0.5) send('cut');
              else if ((addr === '/maquinario/autofade' || addr === '/mixer/autofade') && v > 0.5) send('autoFade', 650);
              else if (addr === '/maquinario/dimmer' || addr === '/master/dimmer') send('setDimmer', v);
              else if (addr === '/maquinario/blackout' || addr === '/master/blackout') send('setBlackout', v > 0.5);
              else if (addr === '/maquinario/bpm' || addr === '/bpm') send('setBpm', v);
            })
          );
        }
        if (typeof mqDesktop.onNativeMidiCC === 'function') {
          desktopUnsubs.push(
            mqDesktop.onNativeMidiCC((ev: any) => {
              send('hardwareMidiCC', {
                channel: ev?.ch ?? ev?.channel ?? 1,
                cc: ev?.cc ?? 0,
                value: ev?.val ?? ev?.value ?? 0,
                source: ev?.port || 'Rust MIDI',
              });
            })
          );
        }
        if (typeof mqDesktop.onNativeLinkBeat === 'function') {
          desktopUnsubs.push(
            mqDesktop.onNativeLinkBeat((ev: any) => {
              if (ev && Number.isFinite(ev.bpm) && ev.bpm > 20) send('setBpm', ev.bpm);
            })
          );
        }
      }

      const params = new URLSearchParams(window.location.search);
      const initialShow = params.get('show') || 'physarium-v2';
      const engineUrl = '/stage/maquinario-engine.js';
      const engineMod = await import(/* @vite-ignore */ engineUrl);
      runtime = await engineMod.mountMaquinarioStage({
        pgmCanvas,
        pvwCanvas,
        width: 1280,
        height: 720,
        initialShow,
        onState: (next: any) => stageBridge.setState(next),
        onToast: (msg: string, accent: 'blue' | 'red' | 'purple') => stageBridge.notify(msg, accent),
      });
      stageBridge.attachRuntime(runtime);

      // Expose stream getter for Electron zero-encode projector window
      (window as any).__MAQUINARIO_GET_PGM_STREAM__ = () =>
        pgmCanvas && typeof pgmCanvas.captureStream === 'function' ? pgmCanvas.captureStream(60) : null;
    } catch (err: any) {
      bootError = err?.message || String(err);
      console.error('[Maquinário] Erro ao montar motor:', err);
    }
  });

  onDestroy(() => {
    desktopUnsubs.forEach((u) => { try { u(); } catch {} });
    if (runtime && typeof runtime.dispose === 'function') runtime.dispose();
  });
</script>

<svelte:window onkeydown={handleGlobalKeydown} />

<div class="mq-shell">
  <!-- ═══ TOPBAR ═══════════════════════════════════════════════════════════ -->
  <header class="mq-topbar">
    <div class="mq-brand">
      <h1>Maquinário</h1>
      <span>Dual-Engine · 16-bit HDR</span>
    </div>

    <div class="mq-row">
      <!-- Set Selector -->
      <select
        class="mq-select"
        aria-label="Selecionar Set ou Coleção"
        value={st?.showId || ''}
        onchange={(e) => send('loadShow', (e.currentTarget as HTMLSelectElement).value)}
      >
        <optgroup label="Coleções Open-Source">
          <option value="physarium-v2">PHYSARIUM-v2 (10 ecossistemas)</option>
          <option value="curadoria-hydra">Curadoria Hydra (6 modulação)</option>
          <option value="curadoria-p5">Curadoria p5.js (OpenProcessing)</option>
          <option value="curadoria-shaders">Curadoria Shaders Planos (4)</option>
          <option value="acervo-wiw">Acervo WiW (fxhash)</option>
          <option value="base">Catálogo Base</option>
        </optgroup>
        {#if (st?.sets || []).length > 0}
          <optgroup label="Meus Sets (UserData)">
            {#each st.sets as s (s.id)}
              <option value={s.id}>★ {s.name} ({s.count})</option>
            {/each}
          </optgroup>
        {/if}
      </select>

      <button
        type="button"
        class="mq-btn primary"
        onclick={() => { saveModalInitialAction = 'overwrite'; saveModalOpen = true; }}
        title="Salvar cena atual do Deck em edição (sobrescrever ou nova versão)"
      >💾 Salvar Cena</button>

      <button
        type="button"
        class="mq-btn"
        onclick={() => { expandedModalFocus = 'catalog'; expandedModalOpen = true; }}
        title="Abrir Catálogo Completo & Backups"
      >+ Catálogo</button>

      <button
        type="button"
        class="mq-btn {st?.audio?.active ? (st?.audio?.muted ? 'danger' : 'pvw-active') : ''}"
        onclick={() => send('audioToggle')}
        title="Ativar / mutar captura de Áudio (Mic / Mesa Focusrite)"
      >{st?.audio?.active ? (st?.audio?.muted ? '🔇 Áudio Mudo' : '🎙 Áudio ON') : '🎙 Áudio OFF'}</button>

      <button
        type="button"
        class="mq-btn"
        onclick={() => send('tapTempo')}
        title="Tap Tempo (tecla T)"
      >{Math.round(st?.bpm || 120)} BPM</button>

      <select
        class="mq-select"
        aria-label="Resolução de Saída"
        value={`${st?.width || 1280}x${st?.height || 720}`}
        onchange={(e) => {
          const [w, h] = (e.currentTarget as HTMLSelectElement).value.split('x').map(Number);
          send('setResolution', { width: w, height: h });
        }}
      >
        <option value="1280x720">720p (1280×720)</option>
        <option value="1920x1080">1080p Full HD</option>
        <option value="2560x1080">21:9 UltraWide</option>
      </select>
    </div>

    <div class="mq-row">
      <span class="mq-pill hdr">{st?.precision || '16-bit'}</span>
      <span class="mq-pill">{st?.fps ?? 0} FPS · 1% {st?.fps1Low ?? 0}</span>
      <span class="mq-pill">{st?.vramMb ?? 0} MB</span>
      {#if st?.audio?.clipping || st?.audio?.hardwareClip}
        <span class="mq-pill clip">CLIP!</span>
      {/if}

      {#if isDesktop && displays.length > 0}
        <select
          class="mq-select"
          aria-label="Monitor de Projeção"
          value={selectedDisplayId}
          onchange={(e) => (selectedDisplayId = Number((e.currentTarget as HTMLSelectElement).value))}
        >
          {#each displays as d (d.id)}
            <option value={d.id}>{d.label} ({d.bounds?.width || 0}×{d.bounds?.height || 0}){d.primary ? ' · Principal' : ' · HDMI'}</option>
          {/each}
        </select>
      {/if}

      <button
        type="button"
        class="mq-btn {projectorOpen ? 'gold-active' : ''}"
        onclick={() => (projectorOpen ? closeProjector() : openProjector())}
      >{projectorOpen ? '■ Fechar Projeção' : '↗ Projeção'}</button>

      <button
        type="button"
        class="mq-btn danger {st?.master?.blackout ? 'on' : ''}"
        onclick={() => send('setBlackout', !st?.master?.blackout)}
      >Blackout</button>
    </div>
  </header>

  <!-- ═══ SUB-TABS BAR ═════════════════════════════════════════════════════ -->
  <nav class="mq-subtabs" aria-label="Abas do Cockpit">
    <div class="mq-row">
      <button type="button" class="mq-tab-btn {activeTab === 'controls' && !showAllMode ? 'active' : ''}" onclick={() => { showAllMode = false; activeTab = 'controls'; }}>
        🎛 Controles
      </button>
      <button type="button" class="mq-tab-btn {activeTab === 'layers' && !showAllMode ? 'active' : ''}" onclick={() => { showAllMode = false; activeTab = 'layers'; }}>
        ▣ Camadas & Câmeras
        {#if (st?.layers?.scene?.length || 0) > 0}
          <span class="mq-tab-badge">{st.layers.scene.length}</span>
        {/if}
      </button>
      <button type="button" class="mq-tab-btn master {activeTab === 'master' && !showAllMode ? 'active' : ''}" onclick={() => { showAllMode = false; activeTab = 'master'; }}>
        ★ Master
        {#if st?.master?.fxEnabled || (st?.layers?.globalEnabled && (st?.layers?.global?.length || 0) > 0)}
          <span class="mq-tab-badge">ON</span>
        {/if}
      </button>
      <button type="button" class="mq-tab-btn {activeTab === 'audio' && !showAllMode ? 'active' : ''}" onclick={() => { showAllMode = false; activeTab = 'audio'; }}>
        🎙 Áudio & MIDI
        {#if (st?.midi?.bindings?.length || 0) > 0}
          <span class="mq-tab-badge">{st.midi.bindings.length} CC</span>
        {/if}
      </button>
      <button type="button" class="mq-tab-btn {activeTab === 'library' && !showAllMode ? 'active' : ''}" onclick={() => { showAllMode = false; activeTab = 'library'; }}>
        📚 Biblioteca & Sets
        <span class="mq-tab-badge">{st?.library?.length || 0}</span>
      </button>
    </div>

    <div class="mq-row">
      <button
        type="button"
        class="mq-btn mini {editTarget === 'A' ? 'pgm-active' : ''}"
        onclick={() => send('setEditTarget', 'A')}
      >● Editando A · NO AR</button>
      <button
        type="button"
        class="mq-btn mini {editTarget === 'B' ? 'pvw-active' : ''}"
        onclick={() => send('setEditTarget', 'B')}
      >◎ Editando B · PRÉVIA</button>
      <button
        type="button"
        class="mq-btn mini {showAllMode ? 'gold-active' : ''}"
        onclick={() => (showAllMode = !showAllMode)}
        title="Alternar entre abas organizadas e visão panorâmica"
      >⊞ {showAllMode ? 'Abas' : 'Ver tudo'}</button>
    </div>
  </nav>

  {#if bootError}
    <div style="padding:12px 16px; background:var(--red-bg); color:var(--red); font-family:var(--mono);">
      Erro ao inicializar o motor GPU: {bootError}
    </div>
  {/if}

  <!-- ═══ DUAL-ENGINE MONITORS + 8-TRANSITION GPU MIXER ════════════════════ -->
  <section class="mq-decks-strip">
    <!-- DECK A (PGM · NO AR) -->
    <!-- svelte-ignore a11y_click_events_have_key_events a11y_no_static_element_interactions -->
    <div
      class="mq-monitor-card {editTarget === 'A' ? 'is-editing-a' : ''}"
      onclick={() => send('setEditTarget', 'A')}
    >
      <div class="mq-monitor-head">
        <span class="mq-pill pgm">● DECK A · NO AR (PGM)</span>
        <span class="st-mono" style="font-size:10.5px; color:var(--ink); overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">
          {st?.deckA?.name || '—'}
        </span>
        <span class="mq-pill">{(st?.deckA?.engineType || '—').toUpperCase()}</span>
      </div>
      <div class="mq-monitor-stage" bind:this={pgmStageEl}>
        <canvas bind:this={pgmCanvas} width="1280" height="720"></canvas>
        <div class="mq-stage-tag">
          A · FX: {st?.deckA?.fx || 'none'}{(st?.deckA?.layers?.scene?.length || 0) > 0 ? ` · ${st.deckA.layers.scene.length} cam` : ''}
        </div>
        {#if transformMode && selectedLayerObj && (selectedLayerScope === 'global' || editTarget === 'A')}
          <MediaTransformOverlay
            layer={selectedLayerObj}
            scope={selectedLayerScope}
            onClose={() => (transformMode = false)}
          />
        {/if}
      </div>
    </div>

    <!-- GPU MIXER A ↔ B (8 Transições Resolume + T-Bar + Random + Stage FX) -->
    <div class="mq-mixer-card">
      <div class="mq-row" style="justify-content:space-between;">
        <span class="st-mono" style="font-size:10.5px; color:var(--gold); font-weight:700;">MIXER GPU A ↔ B</span>
        <label class="mq-row" style="font-size:10.5px; color:var(--muted); cursor:pointer;">
          <input
            type="checkbox"
            checked={Boolean(st?.autoAdvanceB)}
            onchange={(e) => send('setAutoAdvanceB', (e.currentTarget as HTMLInputElement).checked)}
          />
          Auto-B
        </label>
      </div>

      <!-- 8 GLSL Transitions -->
      <div class="mq-row" style="gap:3px;">
        {#each st?.mixer?.transitions || [] as tr (tr.id)}
          <button
            type="button"
            class="mq-btn mini {st?.mixer?.transitionId === tr.id ? 'gold-active' : ''}"
            onclick={() => send('setTransition', tr.id)}
            title={tr.label}
          >{tr.short}</button>
        {/each}
      </div>

      <!-- T-Bar -->
      <div class="mq-tbar-wrap">
        <div class="mq-row" style="justify-content:space-between; font-family:var(--mono); font-size:10px; color:var(--muted);">
          <span style="color:var(--red);">A · {Math.round((1 - (st?.mixer?.mix || 0)) * 100)}%</span>
          <span>T-BAR {Math.round((st?.mixer?.mix || 0) * 100)}%</span>
          <span style="color:var(--blue);">B · {Math.round((st?.mixer?.mix || 0) * 100)}%</span>
        </div>
        <input
          type="range"
          class="mq-tbar"
          aria-label="T-Bar Mixer A para B"
          min="0"
          max="1"
          step="0.005"
          value={st?.mixer?.mix ?? 0}
          oninput={(e) => send('setMix', Number((e.currentTarget as HTMLInputElement).value))}
        />
      </div>

      <!-- Auto-Fade / Cut / Random Scene / Random Scene + Cue -->
      <div class="mq-row" style="gap:4px;">
        <button type="button" class="mq-btn pgm-active" style="flex:1;" onclick={() => send('autoFade', 650)} title="Auto-Fade suave A→B (Espaço)">
          ▶ Auto-Fade → B
        </button>
        <button type="button" class="mq-btn primary" onclick={() => send('cut')} title="Corte seco instantâneo A↔B">
          ⚡ Cut
        </button>
        <button type="button" class="mq-btn" onclick={() => send('randomScene', { deck: 'B', randomMode: false })} title="Carrega cena aleatória no Deck B">
          🎲 Cena
        </button>
        <button type="button" class="mq-btn purple-active" onclick={() => send('randomScene', { deck: 'B', randomMode: true })} title="Carrega cena + Cue aleatório no Deck B">
          🎲 + Cue
        </button>
      </div>

      <!-- Momentary Stage Performance FX -->
      <div class="mq-row" style="gap:4px; justify-content:space-between;">
        <button type="button" class="mq-btn mini" onclick={() => send('triggerFlash')}>Flash [Q]</button>
        <button type="button" class="mq-btn mini {st?.master?.invert ? 'gold-active' : ''}" onclick={() => send('setInvert', !st?.master?.invert)}>Invert [W]</button>
        <button type="button" class="mq-btn mini {st?.master?.strobe ? 'pgm-active' : ''}" onclick={() => send('setStrobe', !st?.master?.strobe)}>Strobe [E]</button>
        <button type="button" class="mq-btn mini {st?.master?.freeze ? 'pvw-active' : ''}" onclick={() => send('setFreeze', !st?.master?.freeze)}>Freeze [F]</button>
      </div>
    </div>

    <!-- DECK B (PVW · PRÉVIA VIVA) -->
    <!-- svelte-ignore a11y_click_events_have_key_events a11y_no_static_element_interactions -->
    <div
      class="mq-monitor-card {editTarget === 'B' ? 'is-editing-b' : ''}"
      onclick={() => send('setEditTarget', 'B')}
    >
      <div class="mq-monitor-head">
        <span class="mq-pill pvw">◎ DECK B · PRÉVIA (PVW)</span>
        <span class="st-mono" style="font-size:10.5px; color:var(--ink); overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">
          {st?.deckB?.name || '—'}
        </span>
        <span class="mq-pill">{(st?.deckB?.engineType || '—').toUpperCase()}</span>
      </div>
      <div class="mq-monitor-stage" bind:this={pvwStageEl}>
        <canvas bind:this={pvwCanvas} width="320" height="180"></canvas>
        <div class="mq-stage-tag">
          B · FX: {st?.deckB?.fx || 'none'}{(st?.deckB?.layers?.scene?.length || 0) > 0 ? ` · ${st.deckB.layers.scene.length} cam` : ''}
        </div>
        {#if transformMode && selectedLayerObj && selectedLayerScope === 'scene' && editTarget === 'B'}
          <MediaTransformOverlay
            layer={selectedLayerObj}
            scope="scene"
            onClose={() => (transformMode = false)}
          />
        {/if}
      </div>
    </div>
  </section>

  <!-- ═══ MAIN WORKSPACE (5 SUB-TABS OR PANORAMIC VIEW) ════════════════════ -->
  <main class="mq-workspace {activeTab === 'master' ? 'target-master' : editTarget === 'B' ? 'target-b' : 'target-a'}">

    <!-- ─── TAB 1: CONTROLES ──────────────────────────────────────────────── -->
    {#if activeTab === 'controls' || showAllMode}
      <div class="mq-grid-3" style={showAllMode ? 'min-height:420px; margin-bottom:10px;' : ''}>
        <!-- COL 1: SETLIST -->
        <section class="mq-panel">
          <div class="mq-panel-hdr">
            <span class="mq-panel-title">Setlist · {st?.showName || '—'}</span>
            <div class="mq-row">
              <button type="button" class="mq-btn mini" onclick={() => { expandedModalFocus = 'all'; expandedModalOpen = true; }} title="Expandir Setlist, Catálogo e Backups">⤢</button>
              <button type="button" class="mq-btn mini" onclick={() => send('setCreateCleanCopy')} title="Criar cópia zerada deste Set">+ Limpo</button>
            </div>
          </div>
          <div class="mq-panel-body">
            <input class="mq-input" placeholder="Filtrar cenas no set…" bind:value={setFilter} />
            {#each filteredSetList as tr (tr.index)}
              <div class="mq-track-row {tr.index === st?.indexA ? 'is-a' : ''} {tr.index === st?.indexB ? 'is-b' : ''}">
                <span class="st-mono" style="font-size:10px; color:var(--dim); width:18px;">{String(tr.index + 1).padStart(2, '0')}</span>
                <span class="mq-track-name" title={tr.name}>{tr.name}</span>
                {#if tr.modesCount > 0}
                  <span class="st-pill ok" title="{tr.modesCount} modos/cues salvos">{tr.modesCount}c</span>
                {/if}
                <button
                  type="button"
                  class="mq-btn mini {tr.index === st?.indexA ? 'pgm-active' : ''}"
                  onclick={() => send('loadTrack', { deck: 'A', index: tr.index })}
                  title="Carregar no Deck A (No Ar)"
                >A</button>
                <button
                  type="button"
                  class="mq-btn mini {tr.index === st?.indexB ? 'pvw-active' : ''}"
                  onclick={() => send('loadTrack', { deck: 'B', index: tr.index })}
                  title="Carregar no Deck B (Prévia)"
                >B</button>
              </div>
            {/each}
          </div>
        </section>

        <!-- COL 2: POST-FX (42 SHADERS + STACK + 28 PALETAS + CLICK-TO-MODULATE) -->
        <section class="mq-panel">
          <div class="mq-panel-hdr">
            <span class="mq-panel-title">Post-FX · Deck {editTarget} ({activeDeck?.name || '—'})</span>
            <div class="mq-row">
              <button
                type="button"
                class="mq-btn mini {fxAppendMode ? 'gold-active' : ''}"
                onclick={() => (fxAppendMode = !fxAppendMode)}
                title="Empilhar novo shader sobre os atuais ou trocar o selecionado"
              >{fxAppendMode ? '+ Empilhar' : '↺ Trocar'}</button>
              <button type="button" class="mq-btn mini" onclick={() => send('resetFxParams')}>Reset</button>
            </div>
          </div>
          <div class="mq-panel-body">
            <!-- Active FX Stack -->
            {#if fxStackLayers.length > 0}
              <div class="mq-row" style="gap:4px;">
                {#each fxStackLayers as sl, idx (idx)}
                  <div class="mq-row" style="gap:2px; padding:2px 5px; border-radius:5px; background:var(--void); border:1px solid {idx === fxStackSelected ? 'var(--gold)' : 'var(--line)'};">
                    <button type="button" class="mq-btn mini" style="border:none; padding:1px 4px;" onclick={() => send('fxStackToggle', idx)}>{sl.enabled ? '●' : '○'}</button>
                    <button type="button" class="mq-btn mini" style="border:none; padding:1px 4px;" onclick={() => send('fxStackSelect', idx)}>{sl.effect}</button>
                    <button type="button" class="mq-btn mini danger" style="border:none; padding:1px 4px;" onclick={() => send('fxStackRemove', idx)}>×</button>
                  </div>
                {/each}
              </div>
            {/if}

            <!-- Category Pills -->
            <div class="mq-row" style="gap:3px;">
              {#each FX_CATEGORIES as cat (cat.id)}
                <button
                  type="button"
                  class="mq-btn mini {fxCategory === cat.id ? 'primary' : ''}"
                  onclick={() => (fxCategory = cat.id)}
                >{cat.label}</button>
              {/each}
            </div>

            <!-- 42 Shaders Grid -->
            <div class="mq-fx-grid">
              <button
                type="button"
                class="mq-btn mini {fxStackLayers.length === 0 ? 'primary' : ''}"
                onclick={() => send('setFx', { effect: 'none' })}
              >NONE</button>
              {#each filteredFx as eff (eff.id)}
                <button
                  type="button"
                  class="mq-btn mini {fxStackLayers.some((l) => l.effect === eff.id) ? (editTarget === 'B' ? 'pvw-active' : 'pgm-active') : ''}"
                  onclick={() => send('setFx', { effect: eff.id, append: fxAppendMode })}
                >{eff.label}</button>
              {/each}
            </div>

            <!-- Curated Color Palettes (28 paletas + 3 pickers + inverter + sortear) -->
            {#if activeDeck?.fxColors}
              <div class="mq-pal-box">
                <div class="mq-row" style="justify-content:space-between;">
                  <span class="st-mono" style="font-size:10px; color:var(--gold);">CORES & PALETAS ({activeDeck.fx})</span>
                  <div class="mq-row" style="gap:3px;">
                    <button type="button" class="mq-btn mini" onclick={() => swapBgFg(false)} title="Inverter Fundo ↔ Principal">⇄ Inv</button>
                    <button type="button" class="mq-btn mini" onclick={() => randomPalette(false)} title="Sortear paleta curada">🎲 Paleta</button>
                  </div>
                </div>
                <div class="mq-pal-pickers">
                  <label class="mq-color-chip">
                    <input type="color" value={activeDeck.fxColors.bg} oninput={(e) => send('setFxColor', { slot: 'bg', hex: (e.currentTarget as HTMLInputElement).value })} />
                    <span>{activeDeck.fxColors.labels?.bg || 'Fundo'}</span>
                  </label>
                  <label class="mq-color-chip">
                    <input type="color" value={activeDeck.fxColors.fg} oninput={(e) => send('setFxColor', { slot: 'fg', hex: (e.currentTarget as HTMLInputElement).value })} />
                    <span>{activeDeck.fxColors.labels?.fg || 'Principal'}</span>
                  </label>
                  <label class="mq-color-chip">
                    <input type="color" value={activeDeck.fxColors.accent} oninput={(e) => send('setFxColor', { slot: 'accent', hex: (e.currentTarget as HTMLInputElement).value })} />
                    <span>{activeDeck.fxColors.labels?.accent || 'Destaque'}</span>
                  </label>
                </div>
                <div class="mq-row" style="gap:3px;">
                  {#each SHADER_PALETTE_CATS as pc (pc.id)}
                    <button type="button" class="mq-btn mini {palCategory === pc.id ? 'gold-active' : ''}" onclick={() => (palCategory = pc.id)}>{pc.label}</button>
                  {/each}
                </div>
                <div class="mq-pal-swatches">
                  {#each filteredPalettes as pal (pal.id)}
                    <button type="button" class="mq-pal-btn" onclick={() => applyPalette(pal, false)} title={pal.label}>
                      <span class="mq-pal-dots">
                        <i style="background:{pal.bg}"></i>
                        <i style="background:{pal.fg}"></i>
                        <i style="background:{pal.accent}"></i>
                      </span>
                      <span>{pal.label}</span>
                    </button>
                  {/each}
                </div>
              </div>
            {/if}

            <!-- Post-FX Params with Click-to-Modulate & +CC MIDI Learn -->
            {#if (activeDeck?.fxParams || []).length > 0}
              <div class="st-muted" style="font-size:10px;">Clique no nome de um controle para ligar ao Som / BPM / LFO · <code>+CC</code> para MIDI Hardware</div>
              {#each activeDeck.fxParams as p (p.key)}
                <div class="mq-param-row">
                  <button
                    type="button"
                    class="mq-param-lbl {p.mod ? 'is-mod' : ''}"
                    onclick={(e) => openModPopover(e, p.key, p.label)}
                    title="Clique para modular {p.label} com Áudio / BPM / LFO"
                  >{p.mod ? `⚡ ${p.label}` : p.label}</button>
                  <input
                    type="range"
                    class="st-range"
                    min={p.min}
                    max={p.max}
                    step={p.step}
                    value={p.value}
                    oninput={(e) => send('setFxParam', { key: p.key, value: Number((e.currentTarget as HTMLInputElement).value) })}
                  />
                  <span class="st-mono" style="text-align:right; color:var(--muted);">{Number(p.liveValue ?? p.value).toFixed(2)}</span>
                  <button
                    type="button"
                    class="mq-btn mini {st?.midi?.learningKey === p.key ? 'purple-active' : ''}"
                    onclick={() => send('midiLearnStart', { targetKey: p.key, label: `${activeDeck.fx}: ${p.label}` })}
                    title="Mapear no controlador MIDI Hardware"
                  >+CC</button>
                </div>
              {/each}
            {/if}
          </div>
        </section>

        <!-- COL 3: VARIÁVEIS + CUES/MODOS + VIRTUAL MIDI XY PAD + LIVE CODE -->
        <div class="mq-scroll-col">
          <!-- Variáveis da Cena -->
          <section class="mq-panel" style="flex:0 0 auto;">
            <div class="mq-panel-hdr">
              <span class="mq-panel-title">Variáveis da Cena · Deck {editTarget}</span>
              <span class="st-pill">{(activeDeck?.sceneParams || []).length}</span>
            </div>
            <div class="mq-panel-body" style="max-height:190px;">
              {#if (activeDeck?.sceneParams || []).length === 0}
                <div class="st-muted">Esta cena não declara <code>vj.param(...)</code>. Use o Post-FX ou Live Code.</div>
              {:else}
                {#each activeDeck.sceneParams as sp (sp.key)}
                  <div class="mq-param-row">
                    <button
                      type="button"
                      class="mq-param-lbl {st?.paramMods?.[sp.key] ? 'is-mod' : ''}"
                      onclick={(e) => openModPopover(e, sp.key, sp.label || sp.name)}
                      title="Clique para ligar {sp.label || sp.name} ao Som / BPM / LFO"
                    >{st?.paramMods?.[sp.key] ? `⚡ ${sp.label || sp.name}` : (sp.label || sp.name)}</button>
                    <input
                      type="range"
                      class="st-range"
                      min={sp.min}
                      max={sp.max}
                      step={sp.step || 0.01}
                      value={sp.value}
                      oninput={(e) => send('setSceneParam', { key: sp.key, value: Number((e.currentTarget as HTMLInputElement).value) })}
                    />
                    <span class="st-mono" style="text-align:right; color:var(--muted);">{Number(sp.liveValue ?? sp.value).toFixed(2)}</span>
                    <button
                      type="button"
                      class="mq-btn mini {st?.midi?.learningKey === sp.key ? 'purple-active' : ''}"
                      onclick={() => send('midiLearnStart', { targetKey: sp.key, label: sp.label || sp.name })}
                    >+CC</button>
                  </div>
                {/each}
              {/if}
            </div>
          </section>

          <!-- Modos / Cues da Cena (com Padrão!) -->
          <section class="mq-panel" style="flex:0 0 auto;">
            <div class="mq-panel-hdr">
              <span class="mq-panel-title">Modos / Cues da Cena</span>
              <span class="st-pill ok">{sceneModes.length}</span>
            </div>
            <div class="mq-panel-body">
              <div class="mq-row">
                <input
                  class="mq-input"
                  style="flex:1;"
                  placeholder="Nome do Modo/Cue (ex.: Clímax, Gravura)…"
                  bind:value={newModeName}
                  onkeydown={(e) => {
                    if (e.key === 'Enter' && newModeName.trim()) {
                      send('sceneModeSave', { name: newModeName.trim() });
                      newModeName = '';
                    }
                  }}
                />
                <button
                  type="button"
                  class="mq-btn primary"
                  onclick={() => {
                    send('sceneModeSave', { name: newModeName.trim() || `Modo ${sceneModes.length + 1}` });
                    newModeName = '';
                  }}
                >+ Salvar Cue</button>
              </div>
              {#if sceneModes.length === 0}
                <div class="st-muted">Salve variações de FX/parâmetros/camadas desta cena e marque ★ para abrir direto nela.</div>
              {:else}
                {#each sceneModes as m (m.id)}
                  <div class="mq-track-row {activeModeId === m.id ? 'is-b' : ''}">
                    <button
                      type="button"
                      class="mq-btn mini {defaultModeId === m.id ? 'gold-active' : ''}"
                      onclick={() => send('sceneModeSetDefault', m.id)}
                      title="Definir como Modo Padrão (abre automaticamente ao carregar esta cena)"
                    >★</button>
                    <button
                      type="button"
                      class="mq-track-name"
                      style="background:none; border:none; text-align:left; cursor:pointer; color:var(--ink);"
                      onclick={() => send('sceneModeRecall', m.id)}
                    >{m.name} <span class="st-muted">· {m.fx}</span></button>
                    <button type="button" class="mq-btn mini" onclick={() => send('sceneModeUpdate', { id: m.id })} title="Sobrescrever este Cue com o estado atual">↺</button>
                    <button type="button" class="mq-btn mini danger" onclick={() => send('sceneModeDelete', m.id)} title="Remover Cue">×</button>
                  </div>
                {/each}
              {/if}
            </div>
          </section>

          <!-- Virtual MIDI Auto-Map + XY Morph Pad A·B·C·D -->
          <section class="mq-panel" style="flex:0 0 auto;">
            <div class="mq-panel-hdr">
              <span class="mq-panel-title">Virtual MIDI · XY Morph Pad</span>
              <span class="st-pill">Cena + FX</span>
            </div>
            <div class="mq-panel-body">
              <VirtualMidiPad />
            </div>
          </section>

          <!-- Live Code Hot-Reload -->
          <section class="mq-panel" style="flex:0 0 auto;">
            <div class="mq-panel-hdr">
              <span class="mq-panel-title">Live Code · Hot-Reload ({st?.liveCode?.mode || '—'})</span>
              <button type="button" class="mq-btn mini" onclick={() => (showLiveCode = !showLiveCode)}>
                {showLiveCode ? 'Recolher' : 'Abrir Editor'}
              </button>
            </div>
            {#if showLiveCode}
              <div class="mq-panel-body">
                <textarea
                  class="st-textarea"
                  rows="7"
                  bind:value={liveCodeDraft}
                  placeholder="Código Hydra / p5.js / Three.js ao vivo…"
                ></textarea>
                <div class="mq-row" style="justify-content:space-between;">
                  <span class="st-muted" style="color:{st?.liveCode?.error ? 'var(--red)' : 'var(--muted)'};">
                    {st?.liveCode?.error || `Alvo: Deck ${editTarget}`}
                  </span>
                  <button type="button" class="mq-btn primary" onclick={() => send('liveCodeApply', liveCodeDraft)}>▶ Aplicar no Deck {editTarget}</button>
                </div>
              </div>
            {/if}
          </section>
        </div>
      </div>
    {/if}

    <!-- ─── TAB 2: CAMADAS & CÂMERAS ──────────────────────────────────────── -->
    {#if activeTab === 'layers' || showAllMode}
      <div class="mq-grid-2" style={showAllMode ? 'min-height:420px; margin-bottom:10px;' : ''}>
        <section class="mq-panel">
          <div class="mq-panel-hdr">
            <span class="mq-panel-title">Camadas da Cena · Deck {editTarget} ({activeDeck?.name || '—'})</span>
            <span class="mq-pill {editTarget === 'B' ? 'pvw' : 'pgm'}">Alvo: Deck {editTarget}</span>
          </div>
          <div class="mq-panel-body">
            <MediaLayersPanel
              lockedBank="scene"
              selectedLayerId={selectedLayerScope === 'scene' ? selectedLayerId : null}
              selectedScope={selectedLayerScope}
              {transformMode}
              onSelectLayer={(id, sc) => selectLayer(id, sc)}
              onToggleTransform={toggleTransformOverlay}
              onOpenMod={(key, label) => (modPopover = { open: true, key, label, x: 260, y: 200 })}
              onJumpToMaster={() => { showAllMode = false; activeTab = 'master'; }}
            />
          </div>
        </section>

        <section class="mq-panel">
          <div class="mq-panel-hdr">
            <span class="mq-panel-title">Câmeras UVC & Espelhamento</span>
            <button type="button" class="mq-btn mini" onclick={() => send('cameraRefreshDevices')}>↻ Atualizar Câmeras</button>
          </div>
          <div class="mq-panel-body">
            <div class="st-muted">
              Adicione camadas de câmera ao lado com <strong>+ Câmera</strong> — cada camada tem seu próprio botão <strong>⇄ Espelhar</strong>, blend mode, warp e chroma/luma key.
            </div>
            <div class="mq-row">
              <select
                class="mq-select"
                style="flex:1;"
                value={st?.cameras?.activeDeviceId || ''}
                onchange={(e) => send('cameraSelectDevice', (e.currentTarget as HTMLSelectElement).value)}
              >
                <option value="">Câmera padrão do sistema</option>
                {#each st?.cameras?.devices || [] as cam (cam.deviceId)}
                  <option value={cam.deviceId}>{cam.label}</option>
                {/each}
              </select>
              <button
                type="button"
                class="mq-btn primary"
                onclick={() => send('layerAdd', { scope: 'scene', layer: { kind: 'camera', name: 'Câmera Ao Vivo', visible: true, opacity: 1, flipX: false } })}
              >+ Add Câmera no Deck {editTarget}</button>
            </div>
            <div class="st-muted" style="margin-top:8px;">
              Dica: clique em <strong>✥ Preview</strong> em qualquer camada (Imagem, Vídeo, Câmera ou Texto) para arrastar, escalar e rotacionar diretamente no monitor do Deck {editTarget} acima.
            </div>
          </div>
        </section>
      </div>
    {/if}

    <!-- ─── TAB 3: ★ MASTER ───────────────────────────────────────────────── -->
    {#if activeTab === 'master' || showAllMode}
      <div class="mq-grid-3" style={showAllMode ? 'min-height:420px; margin-bottom:10px;' : ''}>
        <!-- COL 1: ★ MASTER TEMPLATES + DIMMER -->
        <section class="mq-panel">
          <div class="mq-panel-hdr">
            <span class="mq-panel-title">★ Master Templates & Dimmer</span>
            <button type="button" class="mq-btn mini danger" onclick={() => send('masterAllOff')}>⊘ Master OFF</button>
          </div>
          <div class="mq-panel-body">
            <div class="mq-row" style="justify-content:space-around; padding:6px 0; border-bottom:1px solid var(--line);">
              <MonographKnob
                label="Dimmer"
                value={st?.master?.dimmer ?? 1}
                min={0}
                max={1}
                step={0.01}
                accent="gold"
                format={(v) => `${Math.round(v * 100)}%`}
                onchange={(v) => send('setDimmer', v)}
              />
              <div style="display:flex; flex-direction:column; gap:5px;">
                <button
                  type="button"
                  class="mq-btn mini {st?.master?.fxEnabled ? 'gold-active' : ''}"
                  onclick={() => send('masterSetFxEnabled', !st?.master?.fxEnabled)}
                >★ Master FX: {st?.master?.fxEnabled ? 'ON' : 'OFF'}</button>
                <button
                  type="button"
                  class="mq-btn mini {st?.layers?.globalEnabled ? 'gold-active' : ''}"
                  onclick={() => send('layersSetGlobalEnabled', !st?.layers?.globalEnabled)}
                >★ Camadas Master: {st?.layers?.globalEnabled ? 'ON' : 'OFF'}</button>
              </div>
            </div>

            <div class="st-muted">Salve combinações de logo/nome de banda + Master Post-FX para trocar entre bandas sem perder as cenas!</div>
            <div class="mq-row">
              <input
                class="mq-input"
                style="flex:1;"
                placeholder="Nome do template (ex.: Banda X · Logo)…"
                bind:value={newMasterTplName}
              />
              <button
                type="button"
                class="mq-btn gold-active"
                onclick={() => {
                  send('masterTemplateSave', { name: newMasterTplName.trim() || `Master ${masterTemplates.length + 1}` });
                  newMasterTplName = '';
                }}
              >+ Salvar</button>
            </div>

            {#each masterTemplates as tpl (tpl.id)}
              <div class="mq-track-row {activeMasterTplId === tpl.id ? 'is-a' : ''}" style="flex-direction:column; align-items:stretch; gap:5px; padding:6px 7px;">
                <div class="mq-row" style="justify-content:space-between;">
                  <strong class="mq-track-name" title={tpl.name}>{tpl.name}</strong>
                  <span class="st-muted" style="font-size:10px;">{tpl.fxCount} FX · {tpl.layersCount} cam</span>
                </div>
                <div class="mq-row" style="gap:4px;">
                  <button type="button" class="mq-btn mini gold-active" onclick={() => send('masterTemplateRecall', { id: tpl.id, scope: 'all' })}>Tudo</button>
                  <button type="button" class="mq-btn mini" onclick={() => send('masterTemplateRecall', { id: tpl.id, scope: 'layers' })}>Camadas</button>
                  <button type="button" class="mq-btn mini" onclick={() => send('masterTemplateRecall', { id: tpl.id, scope: 'fx' })}>Só FX</button>
                  <button type="button" class="mq-btn mini" style="margin-left:auto;" onclick={() => send('masterTemplateUpdate', { id: tpl.id })} title="Atualizar template">↺</button>
                  <button type="button" class="mq-btn mini danger" onclick={() => send('masterTemplateDelete', tpl.id)}>×</button>
                </div>
              </div>
            {/each}
          </div>
        </section>

        <!-- COL 2: ★ MASTER POST-FX (42 SHADERS + PALETAS) -->
        <section class="mq-panel">
          <div class="mq-panel-hdr">
            <span class="mq-panel-title">★ Master Post-FX (Pós-Mixer 16-bit)</span>
            <div class="mq-row">
              <button type="button" class="mq-btn mini {masterFxAppendMode ? 'gold-active' : ''}" onclick={() => (masterFxAppendMode = !masterFxAppendMode)}>
                {masterFxAppendMode ? '+ Empilhar' : '↺ Trocar'}
              </button>
              <button type="button" class="mq-btn mini" onclick={() => send('masterResetFxParams')}>Reset</button>
            </div>
          </div>
          <div class="mq-panel-body">
            {#if masterFxStackLayers.length > 0}
              <div class="mq-row" style="gap:4px;">
                {#each masterFxStackLayers as sl, idx (idx)}
                  <div class="mq-row" style="gap:2px; padding:2px 5px; border-radius:5px; background:var(--void); border:1px solid {idx === masterFxStackSelected ? 'var(--gold)' : 'var(--line)'};">
                    <button type="button" class="mq-btn mini" style="border:none; padding:1px 4px;" onclick={() => send('masterFxStackToggle', idx)}>{sl.enabled ? '●' : '○'}</button>
                    <button type="button" class="mq-btn mini" style="border:none; padding:1px 4px;" onclick={() => send('masterFxStackSelect', idx)}>{sl.effect}</button>
                    <button type="button" class="mq-btn mini danger" style="border:none; padding:1px 4px;" onclick={() => send('masterFxStackRemove', idx)}>×</button>
                  </div>
                {/each}
              </div>
            {/if}

            <div class="mq-row" style="gap:3px;">
              {#each FX_CATEGORIES as cat (cat.id)}
                <button type="button" class="mq-btn mini {masterFxCategory === cat.id ? 'gold-active' : ''}" onclick={() => (masterFxCategory = cat.id)}>{cat.label}</button>
              {/each}
            </div>

            <div class="mq-fx-grid">
              <button type="button" class="mq-btn mini {masterFxStackLayers.length === 0 ? 'primary' : ''}" onclick={() => send('masterSetFx', { effect: 'none' })}>NONE</button>
              {#each filteredMasterFx as eff (eff.id)}
                <button
                  type="button"
                  class="mq-btn mini {masterFxStackLayers.some((l) => l.effect === eff.id) ? 'gold-active' : ''}"
                  onclick={() => send('masterSetFx', { effect: eff.id, append: masterFxAppendMode })}
                >{eff.label}</button>
              {/each}
            </div>

            {#if st?.master?.fxColors}
              <div class="mq-pal-box">
                <div class="mq-row" style="justify-content:space-between;">
                  <span class="st-mono" style="font-size:10px; color:var(--gold);">★ CORES MASTER</span>
                  <div class="mq-row" style="gap:3px;">
                    <button type="button" class="mq-btn mini" onclick={() => swapBgFg(true)}>⇄ Inv</button>
                    <button type="button" class="mq-btn mini" onclick={() => randomPalette(true)}>🎲 Paleta</button>
                  </div>
                </div>
                <div class="mq-pal-pickers">
                  <label class="mq-color-chip">
                    <input type="color" value={st.master.fxColors.bg} oninput={(e) => send('masterSetFxColor', { slot: 'bg', hex: (e.currentTarget as HTMLInputElement).value })} />
                    <span>Fundo</span>
                  </label>
                  <label class="mq-color-chip">
                    <input type="color" value={st.master.fxColors.fg} oninput={(e) => send('masterSetFxColor', { slot: 'fg', hex: (e.currentTarget as HTMLInputElement).value })} />
                    <span>Principal</span>
                  </label>
                  <label class="mq-color-chip">
                    <input type="color" value={st.master.fxColors.accent} oninput={(e) => send('masterSetFxColor', { slot: 'accent', hex: (e.currentTarget as HTMLInputElement).value })} />
                    <span>Destaque</span>
                  </label>
                </div>
              </div>
            {/if}

            {#each st?.master?.fxParams || [] as p (p.key)}
              <div class="mq-param-row">
                <button type="button" class="mq-param-lbl {p.mod ? 'is-mod' : ''}" onclick={(e) => openModPopover(e, p.key, p.label)}>
                  {p.mod ? `⚡ ${p.label}` : p.label}
                </button>
                <input
                  type="range"
                  class="st-range"
                  min={p.min}
                  max={p.max}
                  step={p.step}
                  value={p.value}
                  oninput={(e) => send('masterSetFxParam', { key: p.key, value: Number((e.currentTarget as HTMLInputElement).value) })}
                />
                <span class="st-mono" style="text-align:right; color:var(--muted);">{Number(p.liveValue ?? p.value).toFixed(2)}</span>
                <button type="button" class="mq-btn mini" onclick={() => send('midiLearnStart', { targetKey: p.key, label: `Master: ${p.label}` })}>+CC</button>
              </div>
            {/each}
          </div>
        </section>

        <!-- COL 3: ★ CAMADAS MASTER -->
        <section class="mq-panel">
          <div class="mq-panel-hdr">
            <span class="mq-panel-title">★ Camadas Master (Fixas no Telão)</span>
          </div>
          <div class="mq-panel-body">
            <MediaLayersPanel
              lockedBank="global"
              selectedLayerId={selectedLayerScope === 'global' ? selectedLayerId : null}
              selectedScope={selectedLayerScope}
              {transformMode}
              onSelectLayer={(id, sc) => selectLayer(id, sc)}
              onToggleTransform={toggleTransformOverlay}
              onOpenMod={(key, label) => (modPopover = { open: true, key, label, x: 260, y: 200 })}
            />
          </div>
        </section>
      </div>
    {/if}

    <!-- ─── TAB 4: ÁUDIO & MIDI ───────────────────────────────────────────── -->
    {#if activeTab === 'audio' || showAllMode}
      <div class="mq-grid-3" style={showAllMode ? 'min-height:420px; margin-bottom:10px;' : ''}>
        <!-- COL 1: AUDIOHUB 5-BAND FFT + MESA DE SOM FOCUSRITE -->
        <section class="mq-panel">
          <div class="mq-panel-hdr">
            <span class="mq-panel-title">Áudio In · Mesa & 5 Bandas</span>
            <div class="mq-row">
              <button type="button" class="mq-btn mini {st?.audio?.active ? 'pvw-active' : 'primary'}" onclick={() => send('audioToggle')}>
                {st?.audio?.active ? (st?.audio?.muted ? 'Desmutar' : 'Mutar') : 'Ativar Áudio'}
              </button>
              <button type="button" class="mq-btn mini" onclick={() => send('audioRefreshDevices')}>↻</button>
            </div>
          </div>
          <div class="mq-panel-body">
            <select
              class="mq-select"
              value={st?.audio?.activeDeviceId || ''}
              onchange={(e) => send('audioSelectDevice', (e.currentTarget as HTMLSelectElement).value)}
            >
              <option value="">Padrão do sistema</option>
              {#each st?.audio?.devices || [] as dev (dev.deviceId)}
                <option value={dev.deviceId}>{dev.isLineInterface ? '🎛 ' : '🎙 '}{dev.label}</option>
              {/each}
            </select>

            <!-- Perfis Mesa Focusrite -->
            <div class="mq-row" style="gap:4px;">
              {#each [['mic', '🎙 Mic'], ['line', '🎛 Mesa L/R'], ['aux-l', 'Aux L'], ['aux-r', 'Aux R']] as [pid, lbl]}
                <button type="button" class="mq-btn mini {st?.audio?.profileId === pid ? 'gold-active' : ''}" onclick={() => send('audioSetProfile', pid)}>{lbl}</button>
              {/each}
            </div>

            <!-- Ganho + VU Estéreo L/R -->
            <div class="mq-row" style="align-items:center; gap:10px;">
              <MonographKnob
                label="Ganho"
                value={st?.audio?.gain ?? 1}
                min={0.05}
                max={6}
                step={0.05}
                accent="gold"
                format={(v) => `${v.toFixed(2)}×`}
                onchange={(v) => send('audioSetGain', v)}
              />
              <div style="flex:1; display:flex; flex-direction:column; gap:5px;">
                <div class="mq-row"><span class="st-mono" style="width:14px;">L</span><div class="mq-vu-track"><div class="mq-vu-fill" style="width:{Math.min(100, (st?.audio?.left || 0) * 100)}%"></div></div></div>
                <div class="mq-row"><span class="st-mono" style="width:14px;">R</span><div class="mq-vu-track"><div class="mq-vu-fill" style="width:{Math.min(100, (st?.audio?.right || 0) * 100)}%"></div></div></div>
                <div class="st-mono" style="font-size:10px; color:var(--muted);">
                  Pico: {Math.round(st?.audio?.peakDb ?? -80)} dB · Beat: {st?.audio?.beat > 0.5 ? '● KICK' : '○'}
                </div>
              </div>
            </div>

            <!-- 5 Bandas FFT -->
            <div class="mq-fft-bars">
              {#each ['Sub', 'Bass', 'Mid', 'High', 'Air'] as lbl, idx}
                {@const lvl = Math.min(100, Math.round((st?.audio?.fft?.[idx] || 0) * 42))}
                <div class="mq-fft-col">
                  <div class="mq-fft-bar" style="height:{lvl}%"></div>
                  <span class="st-mono" style="font-size:9px; color:var(--dim);">{lbl}</span>
                </div>
              {/each}
            </div>

            <!-- DSP Mesa de Som: PAD / HPF / Gate / Auto-Nível -->
            <div class="mq-row" style="justify-content:space-between;">
              <span class="st-muted">PAD:</span>
              <div class="mq-row" style="gap:3px;">
                {#each [0, -12, -20] as db}
                  <button type="button" class="mq-btn mini {st?.audio?.padDb === db ? 'gold-active' : ''}" onclick={() => send('audioSetPad', db)}>{db} dB</button>
                {/each}
              </div>
            </div>
            <div class="mq-row" style="justify-content:space-between;">
              <span class="st-muted">HPF (Hum):</span>
              <div class="mq-row" style="gap:3px;">
                {#each [0, 40, 80, 120] as hz}
                  <button type="button" class="mq-btn mini {st?.audio?.hpfHz === hz ? 'gold-active' : ''}" onclick={() => send('audioSetHpf', hz)}>{hz === 0 ? 'OFF' : `${hz}Hz`}</button>
                {/each}
              </div>
            </div>
            <div class="mq-row" style="justify-content:space-between;">
              <span class="st-muted">Gate ({Math.round((st?.audio?.noiseGate || 0) * 100)}%):</span>
              <input type="range" class="st-range" style="flex:1;" min="0" max="0.35" step="0.01" value={st?.audio?.noiseGate || 0} oninput={(e) => send('audioSetGate', Number((e.currentTarget as HTMLInputElement).value))} />
              <button type="button" class="mq-btn mini" onclick={() => send('audioCalibrateNoise')}>{st?.audio?.calibrating ? 'Calibrando…' : 'Calibrar'}</button>
            </div>
            <div class="mq-row" style="justify-content:space-between;">
              <button type="button" class="mq-btn mini {st?.audio?.autoLevel ? 'gold-active' : ''}" onclick={() => send('audioSetAutoLevel', !st?.audio?.autoLevel)}>
                Auto-Nível: {st?.audio?.autoLevel ? 'ON' : 'OFF'}
              </button>
              <select class="mq-select" value={st?.audio?.channelMode || 'stereo'} onchange={(e) => send('audioSetChannel', (e.currentTarget as HTMLSelectElement).value)}>
                <option value="stereo">Estéreo (L/R)</option>
                <option value="mono">Mono (L+R)</option>
                <option value="left">Só Ch 1 (L)</option>
                <option value="right">Só Ch 2 (R)</option>
              </select>
            </div>
          </div>
        </section>

        <!-- COL 2: MATRIZ DE SINAIS + BPM / RUST LINK & OSC -->
        <div class="mq-scroll-col">
          <section class="mq-panel" style="flex:1;">
            <div class="mq-panel-hdr">
              <span class="mq-panel-title">Matriz de Sinais · Deck {editTarget}</span>
              <button type="button" class="mq-btn mini" onclick={() => send('signalReset')}>Reset</button>
            </div>
            <div class="mq-panel-body">
              <div class="mq-row">
                <input class="mq-input" style="flex:1;" placeholder="nova variável (ex.: pulso)…" bind:value={newSignalName} />
                <button
                  type="button"
                  class="mq-btn primary"
                  onclick={() => {
                    if (newSignalName.trim()) {
                      send('signalAddRoute', { name: newSignalName.trim(), source: 'fft0' });
                      newSignalName = '';
                    }
                  }}
                >+ Add</button>
              </div>
              {#each st?.signals?.routes || [] as rt (rt.name)}
                <div style="display:flex; flex-direction:column; gap:4px; padding:6px; border-radius:6px; background:var(--void); border:1px solid var(--line);">
                  <div class="mq-row" style="justify-content:space-between;">
                    <strong class="st-mono" style="font-size:11px;">{rt.name}</strong>
                    <div class="mq-vu-track" style="max-width:140px;"><div class="mq-vu-fill" style="width:{Math.min(100, Math.round((rt.norm || 0) * 100))}%"></div></div>
                    <span class="st-mono" style="font-size:10px; color:var(--gold);">{Number(rt.value || 0).toFixed(2)}</span>
                    <button type="button" class="mq-btn mini danger" onclick={() => send('signalRemoveRoute', rt.name)}>×</button>
                  </div>
                  <div class="mq-row">
                    <select class="mq-select" style="flex:1;" value={rt.source} onchange={(e) => send('signalUpdateRoute', { name: rt.name, patch: { source: (e.currentTarget as HTMLSelectElement).value } })}>
                      {#each SIGNAL_SOURCES as [sid, slbl]}
                        <option value={sid}>{slbl}</option>
                      {/each}
                    </select>
                    <input type="number" class="mq-input" style="width:54px;" step="0.1" value={rt.gain} onchange={(e) => send('signalUpdateRoute', { name: rt.name, patch: { gain: Number((e.currentTarget as HTMLInputElement).value) } })} title="Ganho" />
                  </div>
                </div>
              {/each}
            </div>
          </section>

          <section class="mq-panel" style="flex:0 0 auto;">
            <div class="mq-panel-hdr">
              <span class="mq-panel-title">BPM Clock · Rust Native (OSC / Link)</span>
            </div>
            <div class="mq-panel-body">
              <div class="mq-row">
                <button type="button" class="mq-btn primary" style="flex:1;" onclick={() => send('tapTempo')}>Tap Tempo [T]</button>
                <button type="button" class="mq-btn mini" onclick={() => send('setBpm', (st?.bpm || 120) - 1)}>-1</button>
                <span class="mq-pill hdr">{Math.round(st?.bpm || 120)} BPM</span>
                <button type="button" class="mq-btn mini" onclick={() => send('setBpm', (st?.bpm || 120) + 1)}>+1</button>
              </div>
              <div class="st-mono" style="font-size:10.5px; color:var(--muted);">
                {#if isDesktop && nativeStatus?.loaded}
                  🦀 Rust Native ON · OSC UDP :9000 (/maquinario/tbar, /maquinario/cut, /maquinario/bpm) · MIDI: {nativeStatus.midi ? 'Sim' : 'Simulado'} · Link: {nativeStatus.link ? 'Sim' : 'OFF'}
                {:else}
                  Web Mode · WebMIDI Nativo ativo (no app Desktop .exe, Rust ativa OSC UDP :9000 + Ableton Link + MIDI low-latency)
                {/if}
              </div>
            </div>
          </section>
        </div>

        <!-- COL 3: HARDWARE MIDI LEARN GLOBAL (SMC-MIXER SAFE!) -->
        <section class="mq-panel">
          <div class="mq-panel-hdr">
            <span class="mq-panel-title">Hardware MIDI Learn Global</span>
            <div class="mq-row">
              <button
                type="button"
                class="mq-btn mini {st?.midi?.muted ? 'danger on' : 'pvw-active'}"
                onclick={() => send('midiSetMuted', !st?.midi?.muted)}
              >{st?.midi?.muted ? 'MIDI MUTE' : 'MIDI ON'}</button>
              <button
                type="button"
                class="mq-btn mini danger"
                onclick={() => { if (window.confirm('Zerar todos os mapeamentos MIDI Hardware? (Virtual MIDI e XY Pad não são afetados)')) send('midiClearAll'); }}
              >Zerar Todos</button>
            </div>
          </div>
          <div class="mq-panel-body">
            {#if st?.midi?.learningKey}
              <div style="padding:7px 9px; border-radius:6px; background:rgba(176,138,247,0.18); border:1px solid var(--purple); display:flex; justify-content:space-between; align-items:center;">
                <span class="st-mono" style="color:var(--ink);">AGUARDANDO KNOB/FADER → {st.midi.learningLabel}</span>
                <button type="button" class="mq-btn mini danger" onclick={() => send('midiLearnCancel')}>Cancelar</button>
              </div>
            {/if}

            <div class="mq-row" style="gap:4px;">
              <button type="button" class="mq-btn mini" onclick={() => send('midiLearnStart', { targetKey: 'mixer:tbar', label: 'Mixer T-Bar A↔B' })}>+CC T-Bar</button>
              <button type="button" class="mq-btn mini" onclick={() => send('midiLearnStart', { targetKey: 'master:dimmer', label: 'Master Dimmer' })}>+CC Dimmer</button>
              <button type="button" class="mq-btn mini" onclick={() => send('midiRefreshPorts')}>↻ Portas ({st?.midi?.ports?.length || 0})</button>
            </div>

            <!-- Active Hardware Bindings -->
            <div class="st-mono" style="font-size:10px; color:var(--gold);">MAPEAMENTOS ATIVOS ({st?.midi?.bindings?.length || 0})</div>
            {#if (st?.midi?.bindings || []).length === 0}
              <div class="st-muted">Nenhum CC hardware mapeado (100% seguro ao plugar seu SMC-Mixer!). Clique em <code>+CC</code> em qualquer slider para mapear.</div>
            {:else}
              {#each st.midi.bindings as b (b.id)}
                <div class="mq-track-row">
                  <span class="st-pill ok">Ch{b.channel} CC{b.cc}</span>
                  <span class="mq-track-name">{b.label}</span>
                  <button type="button" class="mq-btn mini danger" onclick={() => send('midiUnbind', b.id)}>×</button>
                </div>
              {/each}
            {/if}

            <!-- Live MIDI Monitor -->
            <div class="st-mono" style="font-size:10px; color:var(--muted); margin-top:6px;">MONITOR MIDI AO VIVO</div>
            <div style="display:flex; flex-direction:column; gap:2px; max-height:140px; overflow-y:auto; padding:6px; border-radius:6px; background:var(--void); border:1px solid var(--line); font-family:var(--mono); font-size:10px;">
              {#if (st?.midi?.monitor || []).length === 0}
                <span class="st-muted">Mova um fader/knob no controlador para testar aqui…</span>
              {:else}
                {#each st.midi.monitor as ev (ev.ts + '-' + ev.cc)}
                  <div>{ev.source} · Ch{ev.channel} · <strong>CC{ev.cc}</strong> = {ev.value}</div>
                {/each}
              {/if}
            </div>
          </div>
        </section>
      </div>
    {/if}

    <!-- ─── TAB 5: BIBLIOTECA & SETS ──────────────────────────────────────── -->
    {#if activeTab === 'library'}
      <div class="mq-grid-1">
        <ScenesLibraryTab
          onOpenSaveModal={(mode) => { saveModalInitialAction = mode; saveModalOpen = true; }}
          onOpenBackups={() => { expandedModalFocus = 'backups'; expandedModalOpen = true; }}
        />
      </div>
    {/if}
  </main>
</div>

<!-- ═══ GLOBAL MODALS & CLICK-TO-MODULATE POPOVER ══════════════════════════ -->
<SaveSceneModal bind:open={saveModalOpen} initialAction={saveModalInitialAction} />
<SetlistExpandedModal
  bind:open={expandedModalOpen}
  initialFocus={expandedModalFocus}
  deckAIndex={st?.indexA ?? 0}
  deckBIndex={st?.indexB ?? 0}
  onQueueDeckB={(idx) => send('loadTrack', { deck: 'B', index: idx })}
  onOpenSaveModal={(mode) => { saveModalInitialAction = mode; saveModalOpen = true; }}
/>
{#if modPopover.open}
  <!-- svelte-ignore a11y_click_events_have_key_events a11y_no_static_element_interactions -->
  <div
    style="position:fixed; inset:0; background:rgba(10,9,8,0.62); z-index:2200; display:flex; align-items:center; justify-content:center; padding:16px;"
    onclick={() => (modPopover = { ...modPopover, open: false })}
  >
    <!-- svelte-ignore a11y_click_events_have_key_events a11y_no_static_element_interactions -->
    <div style="width:min(440px, 95vw); max-height:90vh; overflow:auto;" onclick={(e) => e.stopPropagation()}>
      <ParamModPopover
        targetKey={modPopover.key}
        targetLabel={modPopover.label}
        mod={st?.paramMods?.[modPopover.key] || null}
        onClose={() => (modPopover = { ...modPopover, open: false })}
      />
    </div>
  </div>
{/if}

{#if stageBridge.toastMsg}
  <div class="mq-toast {stageBridge.toastAccent}">{stageBridge.toastMsg}</div>
{/if}
