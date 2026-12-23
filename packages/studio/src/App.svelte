<script lang="ts">
  // ═══════════════════════════════════════════════════════════════════════════
  // Maquinário — Dual-Engine A/B Complete Modular Cockpit (Svelte 5 · v0.2.1)
  //
  // • 3 Monitores Vivos simultâneos: Deck A (sempre vivo!) | SAÍDA PGM (60fps
  //   WebGL2 capturada pelo Projetor) + Mixer 8 transições | Deck B (sempre vivo!)
  // • Todos os blocos são arrastáveis (⋮⋮), redimensionáveis na altura,
  //   minimizáveis (−), expansíveis em 2× e organizáveis em 3 Mesas Salvas
  //   (1·Padrão, 2·Ensaio, 3·Palco) + Painéis + 🔒 Travar!
  // • Suporte completo a scripts Hydra legados (`_cc()`, `speed`, `time`),
  //   Webcam UVC (`cameraAdapter` + `⇄ Espelhar`), 42 Post-FX + 28 Paletas,
  //   Click-to-Modulate, 23 Fontes, Saved Layers, ★ Master Templates, Áudio
  //   Focusrite, Hardware MIDI Learn e Biblioteca de 84+ cenas.
  // ═══════════════════════════════════════════════════════════════════════════
  import { onMount, onDestroy } from 'svelte';
  import {
    stageBridge,
    FX_CATALOG,
    FX_CATEGORIES,
    COLOR_FILTERS,
    SIGNAL_SOURCES,
    SHADER_PALETTE_CATS,
    SHADER_COLOR_PRESETS,
  } from '$lib/apofenia/bridge.svelte';
  import {
    workspace,
    PANEL_DEFS,
    DESK_DEFS,
    GRID_COLS,
    GRID_ROW_H,
    GRID_GAP,
    getPanelsForTab,
    type PanelMeta,
    type TabKey,
  } from '$lib/apofenia/workspace.svelte';
  import PanelShell from '$lib/station/PanelShell.svelte';
  import LayoutPopover from '$lib/station/LayoutPopover.svelte';
  import MonographKnob from '$lib/station/MonographKnob.svelte';
  import ParamModPopover from '$lib/station/ParamModPopover.svelte';
  import MediaLayersPanel from '$lib/station/MediaLayersPanel.svelte';
  import MediaTransformOverlay from '$lib/station/MediaTransformOverlay.svelte';
  import SaveSceneModal from '$lib/station/SaveSceneModal.svelte';
  import SetlistExpandedModal from '$lib/station/SetlistExpandedModal.svelte';
  import ScenesLibraryTab from '$lib/station/ScenesLibraryTab.svelte';
  import VirtualMidiPad from '$lib/station/VirtualMidiPad.svelte';

  let pgmCanvas: HTMLCanvasElement;
  let deckACanvas: HTMLCanvasElement;
  let pvwCanvas: HTMLCanvasElement;
  let gridHostEl = $state<HTMLElement | null>(null);
  let gridWidth = $state(1380);
  let projectorFps = $state<number | null>(null);
  let projectorRes = $state('');

  let runtime: any = null;
  let bootError = $state('');

  // Main Sub-Tabs & Modals
  type MainTab = 'controls' | 'deckA' | 'deckB' | 'layers' | 'master' | 'audio' | 'library';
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

  // Electron Desktop & Rust Native state
  let isDesktop = $state(false);
  let displays = $state<any[]>([]);
  let selectedDisplayId = $state<number>(0);
  let projectorOpen = $state(false);
  let nativeStatus = $state<any>(null);
  let spoutState = $state<any>({
    enabled: false,
    supported: false,
    zeroCopy: false,
    backend: 'web',
    senderName: 'Maquinario PGM',
    width: 1280,
    height: 720,
    fps: 60,
    liveFps: 0,
    framesPublished: 0,
    lastError: null,
  });
  let spoutPopoverOpen = $state(false);
  let spoutRes = $state<'720p' | '1080p'>('720p');
  let spoutSenderNameDraft = $state('Maquinario PGM');
  let spoutBusy = $state(false);
  let spoutRtcBc: BroadcastChannel | null = null;
  let spoutRtcPc: RTCPeerConnection | null = null;
  let spoutCaptureStream: MediaStream | null = null;
  let webProjWin: Window | null = null;
  let desktopUnsubs: Array<() => void> = [];

  // Reactive derived state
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
  let activeScriptCCs = $derived<any[]>(activeDeck?.scriptCCs || []);
  let mixVal = $derived<number>(Number(st?.mixer?.mix ?? 0));

  let selectedLayerObj = $derived.by(() => {
    if (!selectedLayerId) return null;
    const list = selectedLayerScope === 'global'
      ? (st?.layers?.globalLayers || [])
      : (st?.layers?.sceneLayers || []);
    return list.find((l: any) => l.id === selectedLayerId) || null;
  });

  const PANEL_BY_ID = new Map<string, PanelMeta>(PANEL_DEFS.map((p) => [p.id, p]));

  function openDeckTab(deck: 'A' | 'B') {
    showAllMode = false;
    activeTab = deck === 'A' ? 'deckA' : 'deckB';
    send('setEditTarget', deck);
  }

  let currentTabKey = $derived<TabKey>(
    showAllMode ? 'all' : activeTab === 'library' ? 'controls' : activeTab
  );

  let visiblePanels = $derived.by(() => {
    const hiddenSet = new Set(workspace.hidden);
    return getPanelsForTab(currentTabKey).filter((p) => !hiddenSet.has(p.id));
  });

  let hiddenPanelsInTab = $derived.by(() => {
    const hiddenSet = new Set(workspace.hidden);
    return getPanelsForTab(currentTabKey).filter((p) => hiddenSet.has(p.id));
  });

  let gridColW = $derived(Math.max(18, (Math.max(900, gridWidth) - GRID_GAP * (GRID_COLS - 1)) / GRID_COLS));
  let gridTotalHeightPx = $derived(
    workspace.getTabTotalRows(currentTabKey) * (GRID_ROW_H + GRID_GAP) + 32
  );
  let ghostStyle = $derived.by(() => {
    const inter = workspace.interaction;
    if (!inter || inter.tab !== currentTabKey || gridWidth < 900) return '';
    const g = inter.ghost;
    const left = g.x * (gridColW + GRID_GAP);
    const top = g.y * (GRID_ROW_H + GRID_GAP);
    const width = g.w * gridColW + Math.max(0, g.w - 1) * GRID_GAP;
    const height = g.h * GRID_ROW_H + Math.max(0, g.h - 1) * GRID_GAP;
    return `left:${left}px; top:${top}px; width:${width}px; height:${height}px;`;
  });

  $effect(() => {
    const el = gridHostEl;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const measure = () => {
      const w = el.clientWidth;
      if (w > 100) gridWidth = w;
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  });

  let deckStripMode = $derived<'dual' | 'focus-a' | 'focus-b'>(
    !showAllMode && activeTab === 'deckA'
      ? 'focus-a'
      : !showAllMode && activeTab === 'deckB'
        ? 'focus-b'
        : 'dual'
  );

  let masterGlobalCount = $derived<number>((st?.layers?.globalLayers?.length || st?.layers?.global?.length || 0));
  let masterHasActiveOutput = $derived<boolean>(
    Boolean(st?.master?.fxEnabled || (st?.layers?.globalEnabled && masterGlobalCount > 0))
  );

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
    if (mq && typeof mq.closeProjector === 'function') mq.closeProjector().catch(() => {});
    if (webProjWin && !webProjWin.closed) webProjWin.close();
    webProjWin = null;
    projectorOpen = false;
    projectorFps = null;
    projectorRes = '';
  }

  function attachProjectorStream() {
    if (!pgmCanvas || typeof pgmCanvas.captureStream !== 'function') return;
    if (webProjWin && !webProjWin.closed) {
      try {
        const stream = pgmCanvas.captureStream(60);
        (window as any).__MAQUINARIO_PGM_STREAM__ = stream;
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

  // ── Spout2 Zero-Copy Local Loopback Streamer (0% overhead quando OFF) ──
  function stopSpoutStreamBridge() {
    if (spoutRtcPc) {
      try { spoutRtcPc.close(); } catch {}
      spoutRtcPc = null;
    }
    if (spoutCaptureStream) {
      try { spoutCaptureStream.getTracks().forEach((t) => t.stop()); } catch {}
      spoutCaptureStream = null;
    }
    if (spoutRtcBc) {
      try { spoutRtcBc.close(); } catch {}
      spoutRtcBc = null;
    }
  }

  function startSpoutStreamBridge() {
    stopSpoutStreamBridge();
    if (!pgmCanvas || typeof pgmCanvas.captureStream !== 'function' || typeof BroadcastChannel === 'undefined') return;
    spoutCaptureStream = pgmCanvas.captureStream(60);
    const vTrack = spoutCaptureStream.getVideoTracks()[0];
    if (vTrack && 'contentHint' in vTrack) {
      try { (vTrack as any).contentHint = 'motion'; } catch {}
    }
    spoutRtcBc = new BroadcastChannel('maquinario-spout-rtc');
    spoutRtcBc.onmessage = async (ev) => {
      const msg = ev.data;
      if (!msg || typeof msg !== 'object') return;
      try {
        if (msg.type === 'spout-hello') {
          if (spoutRtcPc) {
            try { spoutRtcPc.close(); } catch {}
          }
          spoutRtcPc = new RTCPeerConnection({ iceServers: [] });
          if (spoutCaptureStream) {
            for (const track of spoutCaptureStream.getVideoTracks()) {
              const sender = spoutRtcPc.addTrack(track, spoutCaptureStream);
              try {
                const p = sender.getParameters();
                if (!p.encodings || p.encodings.length === 0) p.encodings = [{}];
                p.encodings[0].maxBitrate = 25_000_000;
                p.encodings[0].maxFramerate = 60;
                (p as any).degradationPreference = 'maintain-framerate';
                await sender.setParameters(p);
              } catch {}
            }
          }
          spoutRtcPc.onicecandidate = (iceEv) => {
            if (iceEv.candidate && spoutRtcBc) {
              spoutRtcBc.postMessage({ type: 'spout-ice-tx', candidate: iceEv.candidate.toJSON() });
            }
          };
          const offer = await spoutRtcPc.createOffer();
          await spoutRtcPc.setLocalDescription(offer);
          spoutRtcBc?.postMessage({ type: 'spout-offer', sdp: spoutRtcPc.localDescription?.toJSON() });
        } else if (msg.type === 'spout-answer' && msg.sdp && spoutRtcPc) {
          await spoutRtcPc.setRemoteDescription(msg.sdp);
        } else if (msg.type === 'spout-ice-rx' && msg.candidate && spoutRtcPc) {
          await spoutRtcPc.addIceCandidate(msg.candidate);
        }
      } catch {}
    };
  }

  async function setSpoutEnabled(nextEnabled: boolean) {
    const mq = (window as any).maquinarioDesktop;
    if (!mq || !mq.isDesktop || typeof mq.nativeSetSpoutEnabled !== 'function') {
      stageBridge.notify('SPOUT2 REQUER O APP DESKTOP WINDOWS (.EXE)', 'red');
      return;
    }
    spoutBusy = true;
    try {
      const width = spoutRes === '1080p' ? 1920 : 1280;
      const height = spoutRes === '1080p' ? 1080 : 720;
      const senderName = (spoutSenderNameDraft || 'Maquinario PGM').trim() || 'Maquinario PGM';
      if (nextEnabled) startSpoutStreamBridge();
      const res = await mq.nativeSetSpoutEnabled({
        enabled: nextEnabled,
        senderName,
        width,
        height,
        fps: 60,
      });
      if (res?.state) spoutState = res.state;
      if (nextEnabled && res?.ok) {
        stageBridge.notify(`SPOUT2 ZERO-COPY ON · ${senderName} (${width}×${height})`, 'blue');
      } else if (nextEnabled && !res?.ok) {
        stopSpoutStreamBridge();
        stageBridge.notify(res?.state?.lastError || 'SPOUT2 DISPONÍVEL APENAS NO WINDOWS DX11', 'red');
      } else {
        stopSpoutStreamBridge();
        stageBridge.notify('SPOUT2 ZERO-COPY DESATIVADO', 'blue');
      }
    } catch (err: any) {
      stopSpoutStreamBridge();
      stageBridge.notify(`ERRO SPOUT2: ${err?.message || err}`, 'red');
    } finally {
      spoutBusy = false;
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
    // Listen for real wall-clock Projector FPS telemetry from projector.html
    if (typeof BroadcastChannel !== 'undefined') {
      try {
        const projBc = new BroadcastChannel('maquinario-projector');
        projBc.onmessage = (ev) => {
          const msg = ev.data;
          if (!msg || typeof msg !== 'object') return;
          if (msg.type === 'projector-fps') {
            projectorFps = Number(msg.fps) || 0;
            if (msg.w && msg.h) projectorRes = `${msg.w}×${msg.h}`;
            projectorOpen = true;
          } else if (msg.type === 'projector-ready') {
            projectorOpen = true;
          } else if (msg.type === 'projector-closed') {
            projectorOpen = false;
            projectorFps = null;
            projectorRes = '';
          }
        };
        desktopUnsubs.push(() => projBc.close());
      } catch {}
    }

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
        if (typeof mqDesktop.nativeGetSpoutState === 'function') {
          const sp = await mqDesktop.nativeGetSpoutState().catch(() => null);
          if (sp) {
            spoutState = sp;
            if (sp.senderName) spoutSenderNameDraft = sp.senderName;
          }
        }
        if (typeof mqDesktop.onSpoutStatus === 'function') {
          desktopUnsubs.push(
            mqDesktop.onSpoutStatus((sp: any) => {
              if (sp) spoutState = sp;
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
        deckACanvas,
        pvwCanvas,
        width: 1280,
        height: 720,
        initialShow,
        onState: (next: any) => stageBridge.setState(next),
        onToast: (msg: string, accent: 'blue' | 'red' | 'purple') => stageBridge.notify(msg, accent),
      });
      stageBridge.attachRuntime(runtime);

      (window as any).__MAQUINARIO_GET_PGM_STREAM__ = () =>
        pgmCanvas && typeof pgmCanvas.captureStream === 'function' ? pgmCanvas.captureStream(60) : null;
    } catch (err: any) {
      bootError = err?.message || String(err);
      console.error('[Maquinário] Erro ao montar motor:', err);
    }
  });

  onDestroy(() => {
    stopSpoutStreamBridge();
    desktopUnsubs.forEach((u) => { try { u(); } catch {} });
    if (runtime && typeof runtime.dispose === 'function') runtime.dispose();
  });
</script>

<svelte:window onkeydown={handleGlobalKeydown} />

{#snippet renderPanelContent(panelId: string)}
  {#if panelId === 'setlist'}
    <div class="mq-row" style="justify-content:space-between;">
      <input class="mq-input" style="flex:1;" placeholder="Filtrar cenas no set…" bind:value={setFilter} />
      <button type="button" class="mq-btn mini" onclick={() => { expandedModalFocus = 'all'; expandedModalOpen = true; }} title="Expandir Setlist, Catálogo e Backups">⤢</button>
      <button type="button" class="mq-btn mini" onclick={() => send('setCreateCleanCopy')} title="Criar cópia zerada deste Set">+ Limpo</button>
    </div>
    <div style="display:flex; flex-direction:column; gap:4px; max-height:360px; overflow-y:auto;">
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
            title="Carregar no Deck A"
          >A</button>
          <button
            type="button"
            class="mq-btn mini {tr.index === st?.indexB ? 'pvw-active' : ''}"
            onclick={() => send('loadTrack', { deck: 'B', index: tr.index })}
            title="Carregar no Deck B"
          >B</button>
        </div>
      {/each}
    </div>

    <!-- + Nova cena por motor (câmera é tratada exclusivamente como Camada!) -->
    <div style="margin-top:6px; padding-top:7px; border-top:1px solid var(--line); display:flex; flex-direction:column; gap:5px;">
      <div class="st-mono" style="font-size:9.5px; color:var(--gold); text-transform:uppercase; letter-spacing:0.06em;">
        + Adicionar nova cena ao Set (Deck {editTarget})
      </div>
      <div style="display:grid; grid-template-columns:repeat(3, minmax(0, 1fr)); gap:4px;">
        {#each [
          { id: 'hydra',    label: '+ HYDRA',    tip: 'Criar cena Hydra modular' },
          { id: 'physarum', label: '+ PHYSARUM', tip: 'Criar cena Physarum GPU' },
          { id: 'p5',       label: '+ P5.JS',    tip: 'Criar cena p5.js modular' },
          { id: 'three',    label: '+ 3D',       tip: 'Criar cena Three.js 3D' },
          { id: 'media',    label: '+ CAMADAS',  tip: 'Criar cena baseada em Camadas (Câmera, Vídeo, GIF, Imagem, Texto + ML)' },
        ] as eng (eng.id)}
          <button
            type="button"
            class="mq-btn mini {eng.id === 'media' ? 'gold-active' : ''}"
            style={eng.id === 'media' ? 'grid-column: span 2;' : ''}
            title={eng.tip}
            onclick={() => {
              send('sceneCreate', { engineType: eng.id });
              if (eng.id === 'media' && activeTab !== 'deckA' && activeTab !== 'deckB') {
                showAllMode = false;
                activeTab = 'layers';
              }
            }}
          >{eng.label}</button>
        {/each}
      </div>
    </div>

  {:else if panelId === 'fx'}
    <div class="mq-row" style="justify-content:space-between;">
      <span class="mq-pill {editTarget === 'B' ? 'pvw' : 'pgm'}">Alvo: Deck {editTarget} · {activeDeck?.name || '—'}</span>
      <div class="mq-row">
        <button type="button" class="mq-btn mini {fxAppendMode ? 'gold-active' : ''}" onclick={() => (fxAppendMode = !fxAppendMode)}>
          {fxAppendMode ? '+ Empilhar' : '↺ Trocar'}
        </button>
        <button type="button" class="mq-btn mini" onclick={() => send('resetFxParams')}>Reset</button>
      </div>
    </div>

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

    <div class="mq-row" style="gap:3px;">
      {#each FX_CATEGORIES as cat (cat.id)}
        <button type="button" class="mq-btn mini {fxCategory === cat.id ? 'primary' : ''}" onclick={() => (fxCategory = cat.id)}>{cat.label}</button>
      {/each}
    </div>

    <div class="mq-fx-grid">
      <button type="button" class="mq-btn mini {fxStackLayers.length === 0 ? 'primary' : ''}" onclick={() => send('setFx', { effect: 'none' })}>NONE</button>
      {#each filteredFx as eff (eff.id)}
        <button
          type="button"
          class="mq-btn mini {fxStackLayers.some((l) => l.effect === eff.id) ? (editTarget === 'B' ? 'pvw-active' : 'pgm-active') : ''}"
          onclick={() => send('setFx', { effect: eff.id, append: fxAppendMode })}
        >{eff.label}</button>
      {/each}
    </div>

    {#if activeDeck?.fxColors}
      <div class="mq-pal-box">
        <div class="mq-row" style="justify-content:space-between;">
          <span class="st-mono" style="font-size:10px; color:var(--gold);">CORES & PALETAS ({activeDeck.fx})</span>
          <div class="mq-row" style="gap:3px;">
            <button type="button" class="mq-btn mini" onclick={() => swapBgFg(false)}>⇄ Inv</button>
            <button type="button" class="mq-btn mini" onclick={() => randomPalette(false)}>🎲 Paleta</button>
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
            <button
              type="button"
              class="mq-pal-btn {activeDeck.fxColors.bg?.toLowerCase() === pal.bg.toLowerCase() && activeDeck.fxColors.fg?.toLowerCase() === pal.fg.toLowerCase() ? 'active' : ''}"
              onclick={() => applyPalette(pal, false)}
              title="{pal.label} ({pal.bg} · {pal.fg} · {pal.accent})"
            >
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

    <!-- Filtro de Cor (1-clique P&B / Duotone — funciona em TODOS os Post-FX ou mesmo em NONE!) -->
    <div class="mq-pal-box" style="gap:4px;">
      <span class="st-mono" style="font-size:9.5px; color:var(--muted); text-transform:uppercase; letter-spacing:0.06em;">FILTRO DE COR (DECK {editTarget})</span>
      <div class="mq-row" style="gap:3px;">
        {#each COLOR_FILTERS as cf (cf.id)}
          <button
            type="button"
            class="mq-btn mini {(activeDeck?.colorFilter || 'off') === cf.id ? (editTarget === 'B' ? 'pvw-active' : 'pgm-active') : ''}"
            onclick={() => send('setColorFilter', cf.id)}
          >
            {#if cf.id !== 'off'}
              <i style="display:inline-block; width:7px; height:7px; border-radius:50%; background:{cf.dot}; margin-right:3px; vertical-align:middle;"></i>
            {/if}
            {cf.label}
          </button>
        {/each}
      </div>
    </div>

    {#if (activeDeck?.fxParams || []).length > 0}
      <div class="st-muted" style="font-size:10px;">Clique no nome do controle p/ ligar ao Som/BPM/LFO · <code>+CC</code> p/ MIDI Hardware</div>
      {#each activeDeck.fxParams as p (p.key)}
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
            oninput={(e) => send('setFxParam', { key: p.key, value: Number((e.currentTarget as HTMLInputElement).value) })}
          />
          <span class="st-mono" style="text-align:right; color:var(--muted);">{Number(p.liveValue ?? p.value).toFixed(2)}</span>
          <button
            type="button"
            class="mq-btn mini {st?.midi?.learningKey === p.key ? 'purple-active' : ''}"
            onclick={() => send('midiLearnStart', { targetKey: p.key, label: `${activeDeck.fx}: ${p.label}` })}
          >+CC</button>
        </div>
      {/each}
    {/if}

  {:else if panelId === 'params'}
    <div class="mq-row" style="justify-content:space-between;">
      <span class="mq-pill {editTarget === 'B' ? 'pvw' : 'pgm'}">Deck {editTarget} · {(activeDeck?.sceneParams?.length || 0) + activeScriptCCs.length} controles</span>
      {#if activeScriptCCs.length > 0}
        <div class="mq-row" style="gap:3px;">
          <button type="button" class="mq-btn mini gold-active" onclick={() => send('scriptCCWake', { deck: editTarget })}>⚡ Ativar _cc</button>
          <button type="button" class="mq-btn mini" onclick={() => send('scriptCCReset', { deck: editTarget })}>↺ Zerar</button>
        </div>
      {/if}
    </div>

    {#if (activeDeck?.sceneParams || []).length === 0 && activeScriptCCs.length === 0}
      <div class="st-muted">Esta cena não declara <code>vj.param</code> nem <code>_cc()</code>. Use Post-FX ou Live Code.</div>
    {:else}
      {#each activeDeck?.sceneParams || [] as sp (sp.key)}
        <div class="mq-param-row">
          <button type="button" class="mq-param-lbl {st?.paramMods?.[sp.key] ? 'is-mod' : ''}" onclick={(e) => openModPopover(e, sp.key, sp.label || sp.name)}>
            {st?.paramMods?.[sp.key] ? `⚡ ${sp.label || sp.name}` : (sp.label || sp.name)}
          </button>
          <input
            type="range"
            class="st-range"
            min={sp.min}
            max={sp.max}
            step={sp.step || 0.01}
            value={sp.value}
            oninput={(e) => send('setSceneParam', { deck: editTarget, key: sp.key, value: Number((e.currentTarget as HTMLInputElement).value) })}
          />
          <span class="st-mono" style="text-align:right; color:var(--muted);">{Number(sp.liveValue ?? sp.value).toFixed(2)}</span>
          <button type="button" class="mq-btn mini {st?.midi?.learningKey === sp.key ? 'purple-active' : ''}" onclick={() => send('midiLearnStart', { targetKey: sp.key, label: sp.label || sp.name })}>+CC</button>
        </div>
      {/each}

      {#if activeScriptCCs.length > 0}
        <div class="st-mono" style="font-size:9.5px; color:var(--gold); margin-top:4px; border-top:1px solid var(--line); padding-top:4px;">
          CONTROLES LEGADOS DO SCRIPT (_cc / Película · {activeScriptCCs.length})
        </div>
        {#each activeScriptCCs as sc (sc.cc)}
          <div class="mq-param-row">
            <span class="mq-param-lbl" style="cursor:default; color:var(--ink);" title="{sc.group} · CC{sc.cc}">
              <span class="st-mono" style="color:var(--gold); font-size:9.5px;">CC{sc.cc}</span> {sc.label}
            </span>
            <input
              type="range"
              class="st-range"
              min="0"
              max="127"
              step="1"
              value={sc.value127}
              oninput={(e) => send('scriptCCSet', { deck: editTarget, cc: sc.cc, value: Number((e.currentTarget as HTMLInputElement).value) })}
            />
            <span class="st-mono" style="text-align:right; color:var(--muted);">{Math.round(sc.norm * 100)}%</span>
            <button type="button" class="mq-btn mini" onclick={() => send('midiLearnStart', { targetKey: `cc:${sc.cc}`, label: sc.label })}>+CC</button>
          </div>
        {/each}
      {/if}
    {/if}

  {:else if panelId === 'cues'}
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
          <button type="button" class="mq-btn mini {defaultModeId === m.id ? 'gold-active' : ''}" onclick={() => send('sceneModeSetDefault', m.id)} title="Modo Padrão">★</button>
          <button
            type="button"
            class="mq-track-name"
            style="background:none; border:none; text-align:left; cursor:pointer; color:var(--ink);"
            onclick={() => send('sceneModeRecall', m.id)}
          >{m.name} <span class="st-muted">· {m.fx}</span></button>
          <button type="button" class="mq-btn mini" onclick={() => send('sceneModeUpdate', { id: m.id })} title="Atualizar Cue">↺</button>
          <button type="button" class="mq-btn mini danger" onclick={() => send('sceneModeDelete', m.id)} title="Remover Cue">×</button>
        </div>
      {/each}
    {/if}

  {:else if panelId === 'vmidi'}
    <VirtualMidiPad />

  {:else if panelId === 'livecode'}
    <textarea
      class="st-textarea"
      rows="8"
      bind:value={liveCodeDraft}
      placeholder="Código Hydra / p5.js / Three.js ao vivo…"
    ></textarea>
    <div class="mq-row" style="justify-content:space-between;">
      <span class="st-muted" style="color:{st?.liveCode?.error ? 'var(--red)' : 'var(--muted)'};">
        {st?.liveCode?.error || `Motor: ${st?.liveCode?.mode || '—'} · Alvo: Deck ${editTarget}`}
      </span>
      <button type="button" class="mq-btn primary" onclick={() => send('liveCodeApply', liveCodeDraft)}>▶ Aplicar no Deck {editTarget}</button>
    </div>

  {:else if panelId === 'layers'}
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

  {:else if panelId === 'camera'}
    <div class="mq-row" style="justify-content:space-between;">
      <span class="st-pill {st?.camera?.active ? 'ok' : ''}">{st?.camera?.active ? '● Câmera Ativa' : '○ Câmera Desligada'}</span>
      <div class="mq-row" style="gap:4px;">
        {#if st?.camera?.active}
          <button type="button" class="mq-btn mini danger" onclick={() => send('cameraStop')} title="Desligar webcam / placa de captura">■ Desligar</button>
        {/if}
        <button type="button" class="mq-btn mini" onclick={() => send('cameraRefreshDevices')}>↻ Atualizar</button>
      </div>
    </div>
    <div class="mq-row">
      <select
        class="mq-select"
        style="flex:1;"
        value={st?.camera?.activeDeviceId || ''}
        onchange={(e) => send('cameraSelectDevice', (e.currentTarget as HTMLSelectElement).value)}
      >
        <option value="">Câmera padrão do sistema</option>
        {#each st?.camera?.devices || [] as cam (cam.deviceId)}
          <option value={cam.deviceId}>{cam.label}</option>
        {/each}
      </select>
      <button type="button" class="mq-btn primary" onclick={() => send('cameraSelectDevice', st?.camera?.activeDeviceId || '')}>▶ Abrir</button>
    </div>
    <div class="mq-row" style="gap:5px;">
      <button
        type="button"
        class="mq-btn gold-active"
        style="flex:1;"
        onclick={() => send('layerAdd', { scope: 'scene', layer: { kind: 'camera', name: 'Câmera Ao Vivo', visible: true, opacity: 1, flipX: true, mlEffect: 'none' } })}
      >+ Camada Câmera (Deck {editTarget})</button>
      <button
        type="button"
        class="mq-btn purple-active"
        onclick={() => send('layerAdd', { scope: 'scene', layer: { kind: 'camera', name: 'Câmera ML', visible: true, opacity: 1, flipX: true, blendMode: 'normal', mlEffect: 'ml-01-body-aura' } })}
        title="Adiciona camada de câmera já com Recorte de Corpo Aura ativo"
      >+ Camada ML</button>
    </div>

    <!-- Machine Learning · Status dos Modelos & Sinais -->
    <div style="border-top:1px solid var(--line); padding-top:8px; margin-top:4px; display:flex; flex-direction:column; gap:6px;">
      <div class="mq-row" style="justify-content:space-between;">
        <span class="st-mono" style="font-size:10px; color:var(--gold); text-transform:uppercase; letter-spacing:0.06em;">🧠 Machine Learning (Qualquer Camada)</span>
        <button
          type="button"
          class="mq-btn mini {st?.visionML?.boostLight ? 'gold-active' : ''}"
          onclick={() => send('visionMLSetBoost', !st?.visionML?.boostLight)}
          title="Clarear a imagem antes da IA em palcos escuros"
        >☀️ Auto-Luz {st?.visionML?.boostLight ? 'ON' : 'OFF'}</button>
      </div>
      <div class="mq-row" style="flex-wrap:wrap; gap:4px;">
        {#each ['seg', 'pose', 'hand', 'coco', 'face'] as mk}
          {@const ms = st?.visionML?.models?.[mk] || 'idle'}
          <span class="st-pill {ms === 'ok' ? 'ok' : ''}" style="font-size:9.5px; padding:2px 6px;">
            {mk.toUpperCase()}: {ms === 'ok' ? '● ON' : ms === 'loading' ? '⏳' : ms === 'err' ? '✕' : '○'}
          </span>
        {/each}
      </div>
      {#if st?.visionML?.active}
        <div class="mq-row" style="gap:6px; font-size:10px;" title="Sinais ML ao vivo disponíveis no Click-to-Modulate">
          <span class="st-mono st-muted">MOV {Math.round((st?.visionML?.signals?.ml_motion || 0) * 100)}%</span>
          <span class="st-mono st-muted">CORPO {Math.round((st?.visionML?.signals?.ml_body || 0) * 100)}%</span>
          <span class="st-mono st-muted">PINCH {Math.round((st?.visionML?.signals?.ml_pinch_l || 0) * 100)}%</span>
          <span class="st-mono st-muted">BOCA {Math.round((st?.visionML?.signals?.ml_mouth || 0) * 100)}%</span>
        </div>
      {/if}
    </div>

    <a
      href="/curadoria-ml-final.html"
      target="_blank"
      rel="noopener"
      class="st-btn"
      style="text-align:center;"
    >🧪 Abrir Laboratório ML (19 Labs em Tela Cheia) ↗</a>
    <div class="st-muted">
      Tudo de câmera é gerenciado por <strong>Camadas</strong>. Clique em <strong>🧠</strong> em <em>qualquer camada</em> (Câmera, Vídeo, GIF, Imagem ou Texto) para aplicar os 18 efeitos de ML!
    </div>

  {:else if panelId === 'master_tpl'}
    <div class="mq-row" style="justify-content:space-around; padding:4px 0; border-bottom:1px solid var(--line);">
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
        <button type="button" class="mq-btn mini {st?.master?.fxEnabled ? 'gold-active' : ''}" onclick={() => send('masterSetFxEnabled', !st?.master?.fxEnabled)}>
          ★ Master FX: {st?.master?.fxEnabled ? 'ON' : 'OFF'}
        </button>
        <button type="button" class="mq-btn mini {st?.layers?.globalEnabled ? 'gold-active' : ''}" onclick={() => send('layersSetGlobalEnabled', !st?.layers?.globalEnabled)}>
          ★ Camadas Master: {st?.layers?.globalEnabled ? 'ON' : 'OFF'}
        </button>
        <button type="button" class="mq-btn mini danger" onclick={() => send('masterAllOff')}>⊘ Master OFF</button>
      </div>
    </div>
    <div class="mq-row">
      <input class="mq-input" style="flex:1;" placeholder="Nome do template (ex.: Banda X · Logo)…" bind:value={newMasterTplName} />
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
          <button type="button" class="mq-btn mini" style="margin-left:auto;" onclick={() => send('masterTemplateUpdate', { id: tpl.id })} title="Atualizar">↺</button>
          <button type="button" class="mq-btn mini danger" onclick={() => send('masterTemplateDelete', tpl.id)}>×</button>
        </div>
      </div>
    {/each}

  {:else if panelId === 'master_fx'}
    <div class="mq-row" style="justify-content:space-between;">
      <button type="button" class="mq-btn mini {masterFxAppendMode ? 'gold-active' : ''}" onclick={() => (masterFxAppendMode = !masterFxAppendMode)}>
        {masterFxAppendMode ? '+ Empilhar' : '↺ Trocar'}
      </button>
      <button type="button" class="mq-btn mini" onclick={() => send('masterResetFxParams')}>Reset</button>
    </div>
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
        <button type="button" class="mq-btn mini {masterFxStackLayers.some((l) => l.effect === eff.id) ? 'gold-active' : ''}" onclick={() => send('masterSetFx', { effect: eff.id, append: masterFxAppendMode })}>
          {eff.label}
        </button>
      {/each}
    </div>
    {#if st?.master?.fxColors}
      <div class="mq-pal-box">
        <div class="mq-row" style="justify-content:space-between;">
          <span class="st-mono" style="font-size:10px; color:var(--gold);">★ CORES & PALETAS MASTER</span>
          <div class="mq-row" style="gap:3px;">
            <button type="button" class="mq-btn mini" onclick={() => swapBgFg(true)}>⇄ Inv</button>
            <button type="button" class="mq-btn mini" onclick={() => randomPalette(true)}>🎲 Paleta</button>
          </div>
        </div>
        <div class="mq-pal-pickers">
          <label class="mq-color-chip"><input type="color" value={st.master.fxColors.bg} oninput={(e) => send('masterSetFxColor', { slot: 'bg', hex: (e.currentTarget as HTMLInputElement).value })} /><span>{st.master.fxColors.labels?.bg || 'Fundo'}</span></label>
          <label class="mq-color-chip"><input type="color" value={st.master.fxColors.fg} oninput={(e) => send('masterSetFxColor', { slot: 'fg', hex: (e.currentTarget as HTMLInputElement).value })} /><span>{st.master.fxColors.labels?.fg || 'Principal'}</span></label>
          <label class="mq-color-chip"><input type="color" value={st.master.fxColors.accent} oninput={(e) => send('masterSetFxColor', { slot: 'accent', hex: (e.currentTarget as HTMLInputElement).value })} /><span>{st.master.fxColors.labels?.accent || 'Destaque'}</span></label>
        </div>
        <div class="mq-row" style="gap:3px;">
          {#each SHADER_PALETTE_CATS as pc (pc.id)}
            <button type="button" class="mq-btn mini {palCategory === pc.id ? 'gold-active' : ''}" onclick={() => (palCategory = pc.id)}>{pc.label}</button>
          {/each}
        </div>
        <div class="mq-pal-swatches">
          {#each filteredPalettes as pal (pal.id)}
            <button
              type="button"
              class="mq-pal-btn {st.master.fxColors.bg?.toLowerCase() === pal.bg.toLowerCase() && st.master.fxColors.fg?.toLowerCase() === pal.fg.toLowerCase() ? 'active' : ''}"
              onclick={() => applyPalette(pal, true)}
              title="{pal.label} ({pal.bg} · {pal.fg} · {pal.accent})"
            >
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
    <div class="mq-pal-box" style="gap:4px;">
      <span class="st-mono" style="font-size:9.5px; color:var(--muted); text-transform:uppercase; letter-spacing:0.06em;">★ FILTRO DE COR MASTER</span>
      <div class="mq-row" style="gap:3px;">
        {#each COLOR_FILTERS as cf (cf.id)}
          <button
            type="button"
            class="mq-btn mini {(st?.master?.colorFilter || 'off') === cf.id ? 'gold-active' : ''}"
            onclick={() => send('masterSetColorFilter', cf.id)}
          >
            {#if cf.id !== 'off'}
              <i style="display:inline-block; width:7px; height:7px; border-radius:50%; background:{cf.dot}; margin-right:3px; vertical-align:middle;"></i>
            {/if}
            {cf.label}
          </button>
        {/each}
      </div>
    </div>
    {#each st?.master?.fxParams || [] as p (p.key)}
      <div class="mq-param-row">
        <button type="button" class="mq-param-lbl {p.mod ? 'is-mod' : ''}" onclick={(e) => openModPopover(e, p.key, p.label)}>
          {p.mod ? `⚡ ${p.label}` : p.label}
        </button>
        <input type="range" class="st-range" min={p.min} max={p.max} step={p.step} value={p.value} oninput={(e) => send('masterSetFxParam', { key: p.key, value: Number((e.currentTarget as HTMLInputElement).value) })} />
        <span class="st-mono" style="text-align:right; color:var(--muted);">{Number(p.liveValue ?? p.value).toFixed(2)}</span>
        <button type="button" class="mq-btn mini" onclick={() => send('midiLearnStart', { targetKey: p.key, label: `Master: ${p.label}` })}>+CC</button>
      </div>
    {/each}

  {:else if panelId === 'master_layers'}
    <MediaLayersPanel
      lockedBank="global"
      selectedLayerId={selectedLayerScope === 'global' ? selectedLayerId : null}
      selectedScope={selectedLayerScope}
      {transformMode}
      onSelectLayer={(id, sc) => selectLayer(id, sc)}
      onToggleTransform={toggleTransformOverlay}
      onOpenMod={(key, label) => (modPopover = { open: true, key, label, x: 260, y: 200 })}
    />

  {:else if panelId === 'audio'}
    <div class="mq-row" style="justify-content:space-between;">
      <button type="button" class="mq-btn mini {st?.audio?.active ? 'pvw-active' : 'primary'}" onclick={() => send('audioToggle')}>
        {st?.audio?.active ? (st?.audio?.muted ? 'Desmutar' : 'Mutar') : 'Ativar Áudio'}
      </button>
      <button type="button" class="mq-btn mini" onclick={() => send('audioRefreshDevices')}>↻ Dispositivos</button>
    </div>
    <select class="mq-select" value={st?.audio?.activeDeviceId || ''} onchange={(e) => send('audioSelectDevice', (e.currentTarget as HTMLSelectElement).value)}>
      <option value="">Padrão do sistema</option>
      {#each st?.audio?.devices || [] as dev (dev.deviceId)}
        <option value={dev.deviceId}>{dev.isLineInterface ? '🎛 ' : '🎙 '}{dev.label}</option>
      {/each}
    </select>
    <div class="mq-row" style="gap:4px;">
      {#each [['mic', '🎙 Mic'], ['line', '🎛 Mesa L/R'], ['aux-l', 'Aux L'], ['aux-r', 'Aux R']] as [pid, lbl]}
        <button type="button" class="mq-btn mini {st?.audio?.profileId === pid ? 'gold-active' : ''}" onclick={() => send('audioSetProfile', pid)}>{lbl}</button>
      {/each}
    </div>
    <div class="mq-row" style="align-items:center; gap:10px;">
      <MonographKnob label="Ganho" value={st?.audio?.gain ?? 1} min={0.05} max={6} step={0.05} accent="gold" format={(v) => `${v.toFixed(2)}×`} onchange={(v) => send('audioSetGain', v)} />
      <div style="flex:1; display:flex; flex-direction:column; gap:5px;">
        <div class="mq-row"><span class="st-mono" style="width:14px;">L</span><div class="mq-vu-track"><div class="mq-vu-fill" style="width:{Math.min(100, (st?.audio?.left || 0) * 100)}%"></div></div></div>
        <div class="mq-row"><span class="st-mono" style="width:14px;">R</span><div class="mq-vu-track"><div class="mq-vu-fill" style="width:{Math.min(100, (st?.audio?.right || 0) * 100)}%"></div></div></div>
        <div class="st-mono" style="font-size:10px; color:var(--muted);">Pico: {Math.round(st?.audio?.peakDb ?? -80)} dB · Beat: {st?.audio?.beat > 0.5 ? '● KICK' : '○'}</div>
      </div>
    </div>
    <div class="mq-fft-bars">
      {#each ['Sub', 'Bass', 'Mid', 'High', 'Air'] as lbl, idx}
        <div class="mq-fft-col">
          <div class="mq-fft-bar" style="height:{Math.min(100, Math.round((st?.audio?.fft?.[idx] || 0) * 42))}%"></div>
          <span class="st-mono" style="font-size:9px; color:var(--dim);">{lbl}</span>
        </div>
      {/each}
    </div>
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

  {:else if panelId === 'signals'}
    <div class="mq-row">
      <input class="mq-input" style="flex:1;" placeholder="nova variável (ex.: pulso)…" bind:value={newSignalName} />
      <button type="button" class="mq-btn primary" onclick={() => { if (newSignalName.trim()) { send('signalAddRoute', { name: newSignalName.trim(), source: 'fft0' }); newSignalName = ''; } }}>+ Add</button>
      <button type="button" class="mq-btn mini" onclick={() => send('signalReset')}>Reset</button>
    </div>
    {#each st?.signals?.routes || [] as rt (rt.name)}
      <div style="display:flex; flex-direction:column; gap:4px; padding:6px; border-radius:6px; background:var(--void); border:1px solid var(--line);">
        <div class="mq-row" style="justify-content:space-between;">
          <strong class="st-mono" style="font-size:11px;">{rt.name}</strong>
          <div class="mq-vu-track" style="max-width:130px;"><div class="mq-vu-fill" style="width:{Math.min(100, Math.round((rt.norm || 0) * 100))}%"></div></div>
          <span class="st-mono" style="font-size:10px; color:var(--gold);">{Number(rt.value || 0).toFixed(2)}</span>
          <button type="button" class="mq-btn mini danger" onclick={() => send('signalRemoveRoute', rt.name)}>×</button>
        </div>
        <div class="mq-row">
          <select class="mq-select" style="flex:1;" value={rt.source} onchange={(e) => send('signalUpdateRoute', { name: rt.name, patch: { source: (e.currentTarget as HTMLSelectElement).value } })}>
            {#each SIGNAL_SOURCES as [sid, slbl]}
              <option value={sid}>{slbl}</option>
            {/each}
          </select>
          <input type="number" class="mq-input" style="width:54px;" step="0.1" value={rt.gain} onchange={(e) => send('signalUpdateRoute', { name: rt.name, patch: { gain: Number((e.currentTarget as HTMLInputElement).value) } })} />
        </div>
      </div>
    {/each}

  {:else if panelId === 'bpm'}
    <div class="mq-row">
      <button type="button" class="mq-btn primary" style="flex:1;" onclick={() => send('tapTempo')}>Tap Tempo [T]</button>
      <button type="button" class="mq-btn mini" onclick={() => send('setBpm', (st?.bpm || 120) - 1)}>-1</button>
      <span class="mq-pill hdr">{Math.round(st?.bpm || 120)} BPM</span>
      <button type="button" class="mq-btn mini" onclick={() => send('setBpm', (st?.bpm || 120) + 1)}>+1</button>
    </div>
    <div class="st-mono" style="font-size:10px; color:var(--muted);">
      {#if isDesktop && nativeStatus?.loaded}
        🦀 Rust Native ON · OSC UDP :9000 (/maquinario/tbar, /maquinario/cut, /maquinario/bpm) · MIDI: {nativeStatus.midi ? 'Sim' : 'Simulado'} · Link: {nativeStatus.link ? 'Sim' : 'OFF'}
      {:else}
        Web Mode · WebMIDI ativo (no Desktop .exe, Rust ativa OSC UDP :9000 + Ableton Link + MIDI low-latency)
      {/if}
    </div>

  {:else if panelId === 'midi'}
    <div class="mq-row" style="justify-content:space-between;">
      <button type="button" class="mq-btn mini {st?.midi?.muted ? 'danger on' : 'pvw-active'}" onclick={() => send('midiSetMuted', !st?.midi?.muted)}>
        {st?.midi?.muted ? 'MIDI MUTE' : 'MIDI ON'}
      </button>
      <button type="button" class="mq-btn mini danger" onclick={() => { if (window.confirm('Zerar todos os mapeamentos MIDI Hardware? (Virtual MIDI e XY Pad não são afetados)')) send('midiClearAll'); }}>
        Zerar Todos
      </button>
    </div>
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
    <div class="st-mono" style="font-size:10px; color:var(--gold);">MAPEAMENTOS ATIVOS ({st?.midi?.bindings?.length || 0})</div>
    {#if (st?.midi?.bindings || []).length === 0}
      <div class="st-muted">Nenhum CC hardware mapeado (100% seguro ao plugar SMC-Mixer!). Clique em <code>+CC</code> em qualquer controle.</div>
    {:else}
      {#each st.midi.bindings as b (b.id)}
        <div class="mq-track-row">
          <span class="st-pill ok">Ch{b.channel} CC{b.cc}</span>
          <span class="mq-track-name">{b.label}</span>
          <button type="button" class="mq-btn mini danger" onclick={() => send('midiUnbind', b.id)}>×</button>
        </div>
      {/each}
    {/if}
    <div class="st-mono" style="font-size:10px; color:var(--muted); margin-top:4px;">MONITOR MIDI AO VIVO</div>
    <div style="display:flex; flex-direction:column; gap:2px; max-height:130px; overflow-y:auto; padding:6px; border-radius:6px; background:var(--void); border:1px solid var(--line); font-family:var(--mono); font-size:10px;">
      {#if (st?.midi?.monitor || []).length === 0}
        <span class="st-muted">Mova um fader/knob no controlador para testar aqui…</span>
      {:else}
        {#each st.midi.monitor as ev (ev.ts + '-' + ev.cc)}
          <div>{ev.source} · Ch{ev.channel} · <strong>CC{ev.cc}</strong> = {ev.value}</div>
        {/each}
      {/if}
    </div>
  {/if}
{/snippet}

<div class="mq-shell">
  <!-- ═══ TOPBAR (DESKS + LOCK + LAYOUT POPOVER + SET + PROJEÇÃO) ══════════ -->
  <header class="mq-topbar">
    <div class="mq-row">
      <div class="mq-brand">
        <h1>Maquinário</h1>
        <span>Dual-Engine · 16-bit</span>
      </div>
      <!-- 3 Mesas Rápidas + Meus Layouts Salvos + Travar + Painéis Ocultos -->
      <div class="mq-row" style="gap:3px; margin-left:4px;">
        {#each DESK_DEFS as d (d.id)}
          <button
            type="button"
            class="mq-btn mini {workspace.activeDesk === d.id && !workspace.activeNamedId ? 'primary' : ''}"
            onclick={() => workspace.selectDesk(d.id)}
            title={d.label}
          >{d.shortLabel}</button>
        {/each}
        {#if workspace.namedLayouts.length > 0}
          <select
            class="mq-select"
            style="max-width:142px; padding:2px 6px; font-size:10.5px;"
            aria-label="Layouts Salvos"
            value={workspace.activeNamedId || ''}
            onchange={(e) => {
              const id = (e.currentTarget as HTMLSelectElement).value;
              if (id) workspace.loadNamedLayout(id);
            }}
          >
            <option value="">★ Layouts ({workspace.namedLayouts.length})</option>
            {#each workspace.namedLayouts as nl (nl.id)}
              <option value={nl.id}>★ {nl.name}</option>
            {/each}
          </select>
        {/if}
        <button
          type="button"
          class="mq-btn mini {workspace.locked ? 'gold-active' : ''}"
          onclick={() => workspace.toggleLocked()}
          title="Travar arrasto/redimensionamento dos blocos durante o show"
        >{workspace.locked ? '🔒 Travado' : '🔓 Livre'}</button>
        <button
          id="station-layout-btn"
          type="button"
          class="mq-btn mini {workspace.popoverOpen || workspace.hidden.length > 0 ? 'gold-active' : ''}"
          onclick={() => (workspace.popoverOpen = !workspace.popoverOpen)}
          title="Salvar layout com nome, restaurar padrão ou re-exibir blocos ocultos"
        >💾 Layouts / Painéis{workspace.hidden.length > 0 ? ` (${workspace.hidden.length} ocultos)` : ''}</button>
        {#if hiddenPanelsInTab.length > 0}
          {#each hiddenPanelsInTab as hp (hp.id)}
            <button
              type="button"
              class="mq-btn mini pvw-active"
              onclick={() => workspace.setHidden(hp.id, false, currentTabKey)}
              title="Re-exibir bloco oculto: {hp.label}"
            >+ {hp.shortLabel}</button>
          {/each}
        {/if}
      </div>
    </div>

    <div class="mq-row">
      <select
        class="mq-select"
        aria-label="Selecionar Set ou Coleção"
        value={st?.showId || ''}
        onchange={(e) => send('loadShow', (e.currentTarget as HTMLSelectElement).value)}
      >
        <optgroup label="Coleções Open-Source">
          <option value="td-pointclouds">TD Point Clouds 3D (6 paisagens)</option>
          <option value="physarium-v2">PHYSARIUM-v2 (10 ecossistemas)</option>
          <option value="curadoria-hydra">Curadoria Hydra (6 modulação)</option>
          <option value="curadoria-p5">Curadoria p5.js (OpenProcessing)</option>
          <option value="curadoria-shaders">Curadoria Shaders Planos (4)</option>
          <option value="acervo-wiw">Acervo WiW (fxhash)</option>
          <option value="base">Catálogo Base (A Película / CHAOS)</option>
        </optgroup>
        {#if (st?.sets || []).length > 0}
          <optgroup label="Meus Sets (UserData)">
            {#each st.sets as s (s.id)}
              <option value={s.id}>★ {s.name} ({s.count})</option>
            {/each}
          </optgroup>
        {/if}
      </select>

      <button type="button" class="mq-btn primary" onclick={() => { saveModalInitialAction = 'overwrite'; saveModalOpen = true; }}>💾 Salvar Cena</button>
      <button type="button" class="mq-btn" onclick={() => { expandedModalFocus = 'catalog'; expandedModalOpen = true; }}>+ Catálogo</button>
      <button type="button" class="mq-btn {st?.audio?.active ? (st?.audio?.muted ? 'danger' : 'pvw-active') : ''}" onclick={() => send('audioToggle')}>
        {st?.audio?.active ? (st?.audio?.muted ? '🔇 Mudo' : '🎙 Áudio ON') : '🎙 Áudio OFF'}
      </button>
      <button type="button" class="mq-btn" onclick={() => send('tapTempo')}>{Math.round(st?.bpm || 120)} BPM</button>
    </div>

    <div class="mq-row">
      <span class="mq-pill hdr">{st?.precision || '16-bit'}</span>
      <span class="mq-pill" title="FPS de renderização interna da GPU WebGL2 (Deck A + Deck B + Mixer no Cockpit)">GPU {st?.fps ?? 0} FPS</span>
      {#if projectorOpen}
        <span class="mq-pill hdr" title="FPS efetivo recebido e exibido na janela da Projeção HDMI ({projectorRes || 'ao vivo'})">
          PROJ {projectorFps !== null ? `${projectorFps} FPS` : '…'}
        </span>
      {/if}
      <span class="mq-pill">{st?.vramMb ?? 0} MB</span>
      {#if st?.audio?.clipping || st?.audio?.hardwareClip}
        <span class="mq-pill clip">CLIP!</span>
      {/if}
      {#if isDesktop && displays.length > 0}
        <select class="mq-select" aria-label="Monitor de Projeção" value={selectedDisplayId} onchange={(e) => (selectedDisplayId = Number((e.currentTarget as HTMLSelectElement).value))}>
          {#each displays as d (d.id)}
            <option value={d.id}>{d.label} ({d.bounds?.width || 0}×{d.bounds?.height || 0}){d.primary ? ' · Principal' : ' · HDMI'}</option>
          {/each}
        </select>
      {/if}
      <div style="position:relative; display:inline-flex;">
        <button
          id="btn-spout-toggle"
          type="button"
          class="mq-btn {spoutState?.enabled ? 'gold-active' : ''}"
          onclick={() => (spoutPopoverOpen = !spoutPopoverOpen)}
          title={spoutState?.enabled
            ? `Spout2 Zero-Copy ATIVO: ${spoutState.senderName} (${spoutState.width}×${spoutState.height} · ${spoutState.liveFps || spoutState.fps || 60} FPS)`
            : 'Saída Spout2 Zero-Copy (DirectX 11) para OBS Studio, Resolume e TouchDesigner'}
        >
          {#if spoutState?.enabled}
            📡 Spout ON · {spoutState.liveFps || 60}
          {:else}
            📡 Spout
          {/if}
        </button>
        {#if spoutPopoverOpen}
          <div class="mq-spout-popover" role="dialog" aria-label="Saída Spout2 Zero-Copy">
            <div class="mq-row" style="justify-content:space-between; margin-bottom:6px;">
              <strong class="st-mono" style="font-size:11px; color:var(--gold); letter-spacing:0.05em;">📡 SPOUT2 ZERO-COPY (DX11)</strong>
              <button type="button" class="mq-btn mini" onclick={() => (spoutPopoverOpen = false)}>✕</button>
            </div>
            <div class="st-mono" style="font-size:10px; color:var(--muted); margin-bottom:8px; line-height:1.45;">
              Compartilha o PGM direto da VRAM (DirectX 11) para <strong>OBS Studio</strong> (<code>obs-spout2-plugin</code>), Resolume ou TouchDesigner sem copiar quadros pela CPU.
            </div>
            <div style="display:flex; flex-direction:column; gap:6px;">
              <label class="mq-row" style="justify-content:space-between; gap:6px;">
                <span class="st-mono" style="font-size:10px; color:var(--muted);">Sender:</span>
                <input
                  class="mq-input"
                  style="flex:1; font-size:11px; padding:3px 7px;"
                  bind:value={spoutSenderNameDraft}
                  disabled={spoutState?.enabled}
                  placeholder="Maquinario PGM"
                />
              </label>
              <div class="mq-row" style="justify-content:space-between; gap:6px;">
                <span class="st-mono" style="font-size:10px; color:var(--muted);">Resolução:</span>
                <div class="mq-row" style="gap:4px;">
                  <button type="button" class="mq-btn mini {spoutRes === '720p' ? 'primary' : ''}" disabled={spoutState?.enabled} onclick={() => (spoutRes = '720p')}>1280×720</button>
                  <button type="button" class="mq-btn mini {spoutRes === '1080p' ? 'primary' : ''}" disabled={spoutState?.enabled} onclick={() => (spoutRes = '1080p')}>1920×1080</button>
                </div>
              </div>
              <div class="mq-row" style="justify-content:space-between; gap:6px; margin-top:2px;">
                <span class="st-mono" style="font-size:10px; color:{spoutState?.enabled ? 'var(--gold)' : 'var(--dim)'};">
                  {#if !isDesktop}
                    Modo Web (requer .exe Windows)
                  {:else if spoutState?.enabled}
                    ATIVO · {spoutState.width}×{spoutState.height} · {spoutState.liveFps || 0} FPS
                  {:else if spoutState?.supported}
                    Pronto · {spoutState.backend}
                  {:else}
                    Windows DX11 apenas ({spoutState?.backend || 'SO atual'})
                  {/if}
                </span>
                <button
                  type="button"
                  class="mq-btn {spoutState?.enabled ? 'danger on' : 'primary'}"
                  disabled={spoutBusy || !isDesktop}
                  onclick={() => setSpoutEnabled(!spoutState?.enabled)}
                >
                  {spoutBusy ? '…' : spoutState?.enabled ? '■ Desligar Spout' : '▶ Ligar Spout2'}
                </button>
              </div>
              {#if spoutState?.lastError}
                <div class="st-mono" style="font-size:9.5px; color:var(--red); padding:4px 6px; border-radius:4px; background:rgba(217,98,76,0.12); border:1px solid rgba(217,98,76,0.35);">
                  {spoutState.lastError}
                </div>
              {/if}
            </div>
          </div>
        {/if}
      </div>
      <button type="button" class="mq-btn {projectorOpen ? 'gold-active' : ''}" onclick={() => (projectorOpen ? closeProjector() : openProjector())}>
        {projectorOpen ? '■ Fechar Projeção' : '↗ Projeção'}
      </button>
      <button type="button" class="mq-btn danger {st?.master?.blackout ? 'on' : ''}" onclick={() => send('setBlackout', !st?.master?.blackout)}>Blackout</button>
    </div>
  </header>

  <!-- ═══ SUB-TABS BAR ═════════════════════════════════════════════════════ -->
  <nav class="mq-subtabs" aria-label="Abas do Cockpit">
    <div class="mq-row">
      <button type="button" class="mq-tab-btn {activeTab === 'controls' && !showAllMode ? 'active' : ''}" onclick={() => { showAllMode = false; activeTab = 'controls'; }}>🎛 Mixer A↔B</button>
      <button type="button" class="mq-tab-btn deck-a {activeTab === 'deckA' && !showAllMode ? 'active' : ''}" onclick={() => openDeckTab('A')} title="Aba exclusiva do Deck A: preview focado + todos os controles do Deck A">
        ● Deck A <span class="mq-tab-badge">{Math.round((1 - mixVal) * 100)}%</span>
      </button>
      <button type="button" class="mq-tab-btn deck-b {activeTab === 'deckB' && !showAllMode ? 'active' : ''}" onclick={() => openDeckTab('B')} title="Aba exclusiva do Deck B: preview focado + todos os controles do Deck B">
        ◎ Deck B <span class="mq-tab-badge">{Math.round(mixVal * 100)}%</span>
      </button>
      <button type="button" class="mq-tab-btn {activeTab === 'layers' && !showAllMode ? 'active' : ''}" onclick={() => { showAllMode = false; activeTab = 'layers'; }}>
        ▣ Camadas &amp; Câmeras {#if (st?.layers?.sceneLayers?.length || st?.layers?.scene?.length || 0) > 0}<span class="mq-tab-badge">{st?.layers?.sceneLayers?.length || st?.layers?.scene?.length}</span>{/if}
      </button>
      <button type="button" class="mq-tab-btn master {activeTab === 'master' && !showAllMode ? 'active' : ''}" onclick={() => { showAllMode = false; activeTab = 'master'; }}>
        ★ Master {#if masterHasActiveOutput}<span class="mq-tab-badge">ON</span>{/if}
      </button>
      <button type="button" class="mq-tab-btn {activeTab === 'audio' && !showAllMode ? 'active' : ''}" onclick={() => { showAllMode = false; activeTab = 'audio'; }}>
        🎙 Áudio &amp; MIDI {#if (st?.midi?.bindings?.length || 0) > 0}<span class="mq-tab-badge">{st.midi.bindings.length} CC</span>{/if}
      </button>
      <button type="button" class="mq-tab-btn {activeTab === 'library' && !showAllMode ? 'active' : ''}" onclick={() => { showAllMode = false; activeTab = 'library'; }}>
        📚 Biblioteca &amp; Sets <span class="mq-tab-badge">{st?.library?.length || 0}</span>
      </button>
    </div>

    <div class="mq-row">
      {#if deckStripMode === 'dual'}
        <button type="button" class="mq-btn mini {editTarget === 'A' ? 'pgm-active' : ''}" onclick={() => send('setEditTarget', 'A')}>
          ● Editando A
        </button>
        <button type="button" class="mq-btn mini {editTarget === 'B' ? 'pvw-active' : ''}" onclick={() => send('setEditTarget', 'B')}>
          ◎ Editando B
        </button>
        <button
          type="button"
          class="mq-btn mini {workspace.pgmPreviewHidden ? 'gold-active' : ''}"
          onclick={() => workspace.togglePgmPreviewHidden()}
          title="Ocultar ou mostrar a tela de preview do meio (PGM) — o Mixer A↔B e a Projeção continuam ativos!"
        >{workspace.pgmPreviewHidden ? '👁‍🗨 PGM Oculto' : '👁 PGM'}</button>
      {/if}
      <button type="button" class="mq-btn mini" onclick={() => workspace.cycleDecksScale()} title="Alterar tamanho dos monitores (P/M/G)">
        ⇕ Monitores: {workspace.decksScale.toUpperCase()}
      </button>
      <button type="button" class="mq-btn mini" onclick={() => workspace.toggleDecksCollapsed()} title="Mostrar ou recolher barra de monitores">
        {workspace.decksCollapsed ? '▼ Monitores' : '▲ Recolher'}
      </button>
      <button type="button" class="mq-btn mini {showAllMode ? 'gold-active' : ''}" onclick={() => (showAllMode = !showAllMode)}>
        ⊞ {showAllMode ? 'Abas' : 'Ver tudo'}
      </button>
    </div>
  </nav>

  {#if bootError}
    <div style="padding:12px 16px; background:var(--red-bg); color:var(--red); font-family:var(--mono);">
      Erro ao inicializar o motor GPU: {bootError}
    </div>
  {/if}

  <!-- ═══ DUAL-ENGINE / FOCUSED SINGLE-DECK MONITOR STRIP ═════════════════ -->
  <section class="mq-decks-strip mode-{deckStripMode} scale-{workspace.decksScale} {workspace.decksCollapsed ? 'is-collapsed' : ''} {workspace.pgmPreviewHidden || deckStripMode !== 'dual' ? 'pgm-hidden' : ''}">
    <!-- DECK A (SEMPRE VIVO & EDITÁVEL!) -->
    <!-- svelte-ignore a11y_click_events_have_key_events a11y_no_static_element_interactions -->
    <div class="mq-monitor-card card-deck-a {editTarget === 'A' ? 'is-editing-a' : ''}" onclick={() => send('setEditTarget', 'A')}>
      <div class="mq-monitor-head">
        <span class="mq-pill pgm">● DECK A {mixVal < 0.5 ? '· NO AR' : '· PRÉVIA'}</span>
        <span class="st-mono" style="font-size:10.5px; color:var(--ink); overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">
          {st?.deckA?.name || '—'}
        </span>
        <span class="mq-pill">{(st?.deckA?.engineType || '—').toUpperCase()}</span>
      </div>
      <div class="mq-monitor-stage">
        <canvas bind:this={deckACanvas} width="320" height="180"></canvas>
        <div class="mq-stage-tag">
          A · FX: {st?.deckA?.fx || 'none'}{(st?.deckA?.layers?.scene?.length || 0) > 0 ? ` · ${st.deckA.layers.scene.length} cam` : ''}
        </div>
        {#if transformMode && selectedLayerObj && selectedLayerScope === 'scene' && editTarget === 'A'}
          <MediaTransformOverlay layer={selectedLayerObj} scope="scene" onClose={() => (transformMode = false)} />
        {/if}
      </div>
    </div>

    <!-- CENTER: SAÍDA PGM REAL (60fps WebGL2 → Projetor!) + MIXER GPU 8 TRANSIÇÕES -->
    <div class="mq-mixer-card">
      <div class="mq-row" style="justify-content:space-between; gap:6px;">
        <span class="st-mono" style="font-size:10px; color:var(--gold); font-weight:700;">
          {deckStripMode === 'focus-a' ? '● CONTROLE DECK A → TELÃO' : deckStripMode === 'focus-b' ? '◎ CONTROLE DECK B → TELÃO' : '★ SAÍDA PGM · MIXER A ↔ B'}
        </span>
        <div class="mq-row" style="gap:5px;">
          {#if masterHasActiveOutput}
            <button
              type="button"
              class="mq-btn mini danger"
              onclick={() => send('masterClearAll')}
              title="Limpar todas as Camadas Master (ex.: câmera fixa no PGM) e desligar Master FX"
            >★ Master ({masterGlobalCount} cam) ✕</button>
          {/if}
          {#if deckStripMode === 'dual'}
            <button
              type="button"
              class="mq-btn mini"
              onclick={() => workspace.togglePgmPreviewHidden()}
              title={workspace.pgmPreviewHidden ? 'Mostrar preview do telão (PGM)' : 'Ocultar preview do meio (PGM)'}
            >{workspace.pgmPreviewHidden ? '👁 Mostrar PGM' : '✕ Ocultar'}</button>
          {/if}
          <label class="mq-row" style="font-size:10px; color:var(--muted); cursor:pointer;">
            <input type="checkbox" checked={Boolean(st?.autoAdvanceB)} onchange={(e) => send('setAutoAdvanceB', (e.currentTarget as HTMLInputElement).checked)} />
            Auto-B
          </label>
        </div>
      </div>

      <div class="mq-pgm-mini-stage">
        <canvas bind:this={pgmCanvas} width="1280" height="720"></canvas>
        <div class="mq-stage-tag">
          PGM · A {Math.round((1 - mixVal) * 100)}% / B {Math.round(mixVal * 100)}%{st?.master?.fxEnabled ? ' · ★ MFX' : ''}{masterGlobalCount > 0 && st?.layers?.globalEnabled ? ` · ★ ${masterGlobalCount} cam` : ''}
        </div>
        {#if transformMode && selectedLayerObj && selectedLayerScope === 'global'}
          <MediaTransformOverlay layer={selectedLayerObj} scope="global" onClose={() => (transformMode = false)} />
        {/if}
      </div>

      <div class="mq-row" style="gap:3px; justify-content:center;">
        {#each st?.mixer?.transitions || [] as tr (tr.id)}
          <button type="button" class="mq-btn mini {st?.mixer?.transitionId === tr.id ? 'gold-active' : ''}" onclick={() => send('setTransition', tr.id)} title={tr.label}>
            {tr.short}
          </button>
        {/each}
      </div>

      <div class="mq-tbar-wrap">
        <input
          type="range"
          class="mq-tbar"
          aria-label="T-Bar Mixer A para B"
          min="0"
          max="1"
          step="0.005"
          value={mixVal}
          oninput={(e) => send('setMix', Number((e.currentTarget as HTMLInputElement).value))}
        />
      </div>

      <div class="mq-row" style="gap:4px;">
        <button type="button" class="mq-btn {mixVal < 0.5 ? 'pgm-active' : 'pvw-active'}" style="flex:1;" onclick={() => send('autoFade', 650)} title="Auto-Fade suave (Espaço)">
          {mixVal < 0.5 ? '▶ Auto-Fade → B' : '◀ Auto-Fade → A'}
        </button>
        <button type="button" class="mq-btn primary" onclick={() => send('cut')} title="Troca instantânea A↔B">⚡ Cut</button>
        <button type="button" class="mq-btn" onclick={() => send('randomScene', { deck: editTarget === 'A' ? 'B' : 'A', randomMode: false })} title="Cena aleatória no deck livre">🎲 Cena</button>
        <button type="button" class="mq-btn purple-active" onclick={() => send('randomScene', { deck: editTarget === 'A' ? 'B' : 'A', randomMode: true })} title="Cena + Cue aleatório no deck livre">🎲 + Cue</button>
      </div>

      <div class="mq-row" style="gap:4px; justify-content:space-between;">
        <button type="button" class="mq-btn mini" onclick={() => send('triggerFlash')}>Flash [Q]</button>
        <button type="button" class="mq-btn mini {st?.master?.invert ? 'gold-active' : ''}" onclick={() => send('setInvert', !st?.master?.invert)}>Invert [W]</button>
        <button type="button" class="mq-btn mini {st?.master?.strobe ? 'pgm-active' : ''}" onclick={() => send('setStrobe', !st?.master?.strobe)}>Strobe [E]</button>
        <button type="button" class="mq-btn mini {st?.master?.freeze ? 'pvw-active' : ''}" onclick={() => send('setFreeze', !st?.master?.freeze)}>Freeze [F]</button>
      </div>
    </div>

    <!-- DECK B (SEMPRE VIVO & EDITÁVEL!) -->
    <!-- svelte-ignore a11y_click_events_have_key_events a11y_no_static_element_interactions -->
    <div class="mq-monitor-card card-deck-b {editTarget === 'B' ? 'is-editing-b' : ''}" onclick={() => send('setEditTarget', 'B')}>
      <div class="mq-monitor-head">
        <span class="mq-pill pvw">◎ DECK B {mixVal >= 0.5 ? '· NO AR' : '· PRÉVIA'}</span>
        <span class="st-mono" style="font-size:10.5px; color:var(--ink); overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">
          {st?.deckB?.name || '—'}
        </span>
        <span class="mq-pill">{(st?.deckB?.engineType || '—').toUpperCase()}</span>
      </div>
      <div class="mq-monitor-stage">
        <canvas bind:this={pvwCanvas} width="320" height="180"></canvas>
        <div class="mq-stage-tag">
          B · FX: {st?.deckB?.fx || 'none'}{(st?.deckB?.layers?.scene?.length || 0) > 0 ? ` · ${st.deckB.layers.scene.length} cam` : ''}
        </div>
        {#if transformMode && selectedLayerObj && selectedLayerScope === 'scene' && editTarget === 'B'}
          <MediaTransformOverlay layer={selectedLayerObj} scope="scene" onClose={() => (transformMode = false)} />
        {/if}
      </div>
    </div>
  </section>

  <!-- ═══ 12-COLUMN MODULAR DRAGGABLE & 2D-RESIZABLE WORKSPACE ════════════ -->
  <main class="mq-workspace {activeTab === 'master' ? 'target-master' : editTarget === 'B' ? 'target-b' : 'target-a'}">
    {#if activeTab === 'library' && !showAllMode}
      <div class="mq-grid-1">
        <ScenesLibraryTab
          onOpenSaveModal={(mode) => { saveModalInitialAction = mode; saveModalOpen = true; }}
          onOpenBackups={() => { expandedModalFocus = 'backups'; expandedModalOpen = true; }}
        />
      </div>
    {:else}
      <div class="cockpit-scroll">
        <div
          bind:this={gridHostEl}
          class="cockpit-grid-2d {gridWidth < 900 ? 'is-mobile' : ''}"
          style={gridWidth >= 900 ? `min-height:${gridTotalHeightPx}px;` : ''}
        >
          {#if ghostStyle}
            <div class="grid2d-ghost" style={ghostStyle} aria-hidden="true"></div>
          {/if}
          {#each visiblePanels as p (p.id)}
            <PanelShell id={p.id} idx={p.idx} label={p.label} tab={currentTabKey} containerWidth={gridWidth}>
              {@render renderPanelContent(p.id)}
            </PanelShell>
          {/each}
        </div>
      </div>
    {/if}
  </main>
</div>

<!-- ═══ GLOBAL MODALS & POPOVERS ═══════════════════════════════════════════ -->
<LayoutPopover />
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
