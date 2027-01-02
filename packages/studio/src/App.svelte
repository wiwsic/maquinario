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
    SIGNAL_SOURCES,
    getFxLabel,
  } from '$lib/apofenia/bridge.svelte';
  import {
    workspace,
    PANEL_DEFS,
    DESK_DEFS,
    CREATE_PRESET_DEFS,
    GRID_COLS,
    GRID_ROW_H,
    GRID_GAP,
    getPanelsForTab,
    type PanelMeta,
    type TabKey,
  } from '$lib/apofenia/workspace.svelte';
  import PanelShell from '$lib/station/PanelShell.svelte';
  import LayoutPopover from '$lib/station/LayoutPopover.svelte';
  import ThemePopover from '$lib/station/ThemePopover.svelte';
  import { themeStore, DEFAULT_THEME_ID, DEFAULT_COLOR_MODE } from '$lib/apofenia/theme.svelte';
  import MonographKnob from '$lib/station/MonographKnob.svelte';
  import ParamModPopover from '$lib/station/ParamModPopover.svelte';
  import LayerTreePanel from '$lib/station/LayerTreePanel.svelte';
  import LayerInspectorPanel from '$lib/station/LayerInspectorPanel.svelte';
  import MediaTransformOverlay from '$lib/station/MediaTransformOverlay.svelte';
  import SaveSceneModal from '$lib/station/SaveSceneModal.svelte';
  import SetlistExpandedModal from '$lib/station/SetlistExpandedModal.svelte';
  import StartHub from '$lib/station/StartHub.svelte';
  import MqIcon from '$lib/station/MqIcon.svelte';
  import RenderExporterModal from '$lib/station/RenderExporterModal.svelte';

  let pgmCanvas: HTMLCanvasElement;
  let pgmStageHost: HTMLElement;
  let createPreviewHost = $state<HTMLElement | null>(null);
  let focusPreviewHost = $state<HTMLElement | null>(null);
  let deckACanvas: HTMLCanvasElement;
  let pvwCanvas: HTMLCanvasElement;
  let gridHostEl = $state<HTMLElement | null>(null);
  let gridWidth = $state(1380);
  let projectorFps = $state<number | null>(null);
  let projectorRes = $state('');

  let runtime = $state.raw<any>(null);
  let engineApi = $state.raw<any>(null);
  let bootError = $state('');
  let renderModalOpen = $state(false);
  let renderRecState = $state({ active: false, elapsedSec: 0, frame: 0, status: '' });

  // Main Sub-Tabs & Modals (Maquinário v1.8 · Hub Inicial + Criação Limpa + Palco A/B!)
  type MainTab = 'home' | 'create' | 'controls' | 'deckA' | 'deckB' | 'master' | 'audio';
  const _hasExplicitShowParam =
    typeof window !== 'undefined' && Boolean(new URLSearchParams(window.location.search).get('show'));
  let activeTab = $state<MainTab>(_hasExplicitShowParam ? 'controls' : 'home');
  let stageActivated = $state<boolean>(_hasExplicitShowParam);
  let creationInitialized = $state<boolean>(false);
  let lastShowId = $state<string>('');
  let lastShowName = $state<string>('');
  let showAllMode = $state(false);
  let saveModalOpen = $state(false);
  let saveModalInitialAction = $state<'overwrite' | 'copy'>('overwrite');
  let expandedModalOpen = $state(false);
  let expandedModalFocus = $state<'all' | 'catalog' | 'backups'>('all');
  let newSceneModalOpen = $state(false);
  let newSceneAddToSet = $state(true);
  let createSafeGrid = $state(false);

  // Canvas Resolution & Aspect Ratio Presets (for Creation Mode & Projection!)
  const CANVAS_RES_PRESETS = [
    { id: 'hd',    label: '1280×720 · 16:9 HD',         w: 1280, h: 720 },
    { id: 'fhd',   label: '1920×1080 · 16:9 Full HD',   w: 1920, h: 1080 },
    { id: 'sq',    label: '1080×1080 · 1:1 Quadrado',   w: 1080, h: 1080 },
    { id: 'vert',  label: '1080×1920 · 9:16 Vertical',  w: 1080, h: 1920 },
    { id: 'ultra', label: '2560×1080 · 21:9 Ultrawide', w: 2560, h: 1080 },
    { id: 'uhd',   label: '3840×2160 · 4K UHD',         w: 3840, h: 2160 },
    { id: 'custom', label: 'Personalizado (W×H)…',      w: 1280, h: 720 },
  ];
  let canvasPresetId = $state<string>('hd');
  let customCanvasW = $state<number>(1280);
  let customCanvasH = $state<number>(720);
  let canvasRenderScale = $state<number>(1.0);

  let canvasBaseDims = $derived.by(() => {
    if (canvasPresetId === 'custom') {
      return {
        w: Math.max(160, Math.min(4096, Math.round(Number(customCanvasW) || 1280))),
        h: Math.max(160, Math.min(4096, Math.round(Number(customCanvasH) || 720))),
      };
    }
    const found = CANVAS_RES_PRESETS.find((p) => p.id === canvasPresetId) || CANVAS_RES_PRESETS[0];
    return { w: found.w, h: found.h };
  });

  function applyCanvasResolution(nextPresetId = canvasPresetId, nextScale = canvasRenderScale) {
    canvasPresetId = nextPresetId;
    canvasRenderScale = nextScale;
    let bw = 1280;
    let bh = 720;
    if (nextPresetId === 'custom') {
      bw = Math.max(160, Math.min(4096, Math.round(Number(customCanvasW) || 1280)));
      bh = Math.max(160, Math.min(4096, Math.round(Number(customCanvasH) || 720)));
    } else {
      const p = CANVAS_RES_PRESETS.find((x) => x.id === nextPresetId) || CANVAS_RES_PRESETS[0];
      bw = p.w;
      bh = p.h;
    }
    const effW = Math.max(160, Math.round((bw * nextScale) / 2) * 2);
    const effH = Math.max(160, Math.round((bh * nextScale) / 2) * 2);
    send('setResolution', { width: effW, height: effH });
    stageBridge.notify(`CANVAS: ${effW}×${effH} (${Math.round(nextScale * 100)}%)`, 'blue');
  }

  let setFilter = $state('');

  // Cues & Master Template drafts
  let newModeName = $state('');
  let newMasterTplName = $state('');
  let newSignalName = $state('');

  // Click-to-Modulate Popover (works for Scene, Master AND per-layer / per-group params!)
  let modPopover = $state<{
    open: boolean;
    key: string;
    label: string;
    ltNodeId?: string;
    ltScope?: 'scene' | 'master';
    paramMeta?: { min: number; max: number; step?: number; value: number } | null;
    x: number;
    y: number;
  }>({ open: false, key: '', label: '', ltNodeId: '', ltScope: 'scene', paramMeta: null, x: 200, y: 200 });

  // Interactive Layer Transform Overlay (`✥ Preview`)
  let transformNodeId = $state<string | null>(null);
  let transformScope = $state<'scene' | 'master'>('scene');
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
  let sceneModes = $derived<any[]>(st?.sceneModes?.items || []);
  let activeModeId = $derived<string>(st?.sceneModes?.activeModeId || '');
  let defaultModeId = $derived<string>(st?.sceneModes?.defaultModeId || '');
  let masterTemplates = $derived<any[]>(st?.masterTemplates?.items || []);
  let activeMasterTplId = $derived<string>(st?.masterTemplates?.activeId || '');
  let mixVal = $derived<number>(Number(st?.mixer?.mix ?? 0));

  function findTreeNode(list: any[], id: string): any {
    for (const n of list || []) {
      if (n.id === id) return n;
      if (n.kind === 'group' && Array.isArray(n.children)) {
        const hit = findTreeNode(n.children, id);
        if (hit) return hit;
      }
    }
    return null;
  }

  let selectedTreeNodeObj = $derived.by(() => {
    if (!transformNodeId) return null;
    const list = transformScope === 'master'
      ? (st?.master?.layerTree?.tree || [])
      : (activeDeck?.layerTree?.tree || []);
    return findTreeNode(list, transformNodeId);
  });

  // ── Live Mouse / Touch Interaction for DERIVA Layers on Preview Canvas ──
  const DERIVA_MOUSE_LABELS = ['EMPURRAR', 'CARIMBAR', 'RETORNO', 'APAGAR', 'MÁSCARA'];
  let derivaPtrDown = $state(false);
  let derivaMaskDrag = $state(false);
  let derivaLastUv = { x: 0.5, y: 0.5 };

  function findDerivaTarget(deckHint?: 'A' | 'B'): { scope: 'scene' | 'master'; deck?: 'A' | 'B'; id: string; mouseMode: number; maskStatic: boolean } | null {
    const scope: 'scene' | 'master' = (!deckHint && activeTab === 'master') ? 'master' : 'scene';
    const deckKey: 'A' | 'B' = deckHint || (isCreateMode ? 'A' : editTarget);
    const lt = scope === 'master'
      ? st?.master?.layerTree
      : (deckKey === 'B' ? st?.deckB?.layerTree : st?.deckA?.layerTree);
    const tree = lt?.tree || [];
    const selId = lt?.selectedNodeId;
    if (selId && selId !== 'root') {
      const hit = findTreeNode(tree, selId);
      if (hit && hit.kind === 'deriva' && hit.visible !== false) {
        const cfg = lt?.selectedInfo?.derivaConfig || hit.source?.derivaConfig || {};
        return { scope, deck: deckKey, id: hit.id, mouseMode: Number(cfg.mouseMode ?? 0), maskStatic: Boolean(cfg.maskStatic) };
      }
    }
    // Fallback: topmost visible DERIVA layer in this tree
    function findTopDeriva(list: any[]): any {
      for (let i = (list?.length || 0) - 1; i >= 0; i--) {
        const n = list[i];
        if (!n || n.visible === false) continue;
        if (n.kind === 'deriva') return n;
        if (n.kind === 'group' && Array.isArray(n.children)) {
          const hit = findTopDeriva(n.children);
          if (hit) return hit;
        }
      }
      return null;
    }
    const top = findTopDeriva(tree);
    if (!top) return null;
    return {
      scope,
      deck: deckKey,
      id: top.id,
      mouseMode: Number(top.source?.derivaConfig?.mouseMode ?? 0),
      maskStatic: Boolean(top.source?.derivaConfig?.maskStatic),
    };
  }

  function setDerivaQuickConfig(
    tgt: { scope: 'scene' | 'master'; deck?: 'A' | 'B'; id: string },
    patch: Record<string, any>
  ) {
    send('ltDerivaAction', {
      scope: tgt.scope,
      deck: tgt.deck,
      id: tgt.id,
      action: 'setConfig',
      data: patch,
    });
  }

  let activeCreateDeriva = $derived(findDerivaTarget('A'));
  let activeFocusDeriva = $derived(findDerivaTarget(editTarget));

  function handleDerivaPointer(ev: PointerEvent, phase: 'down' | 'move' | 'up' | 'leave', deckHint?: 'A' | 'B') {
    if (transformMode) return;
    const tgt = findDerivaTarget(deckHint);
    if (!tgt) return;
    const el = ev.currentTarget as HTMLElement;
    const canvasEl = el.querySelector('canvas') || el;
    const r = canvasEl.getBoundingClientRect();
    if (r.width <= 1 || r.height <= 1) return;
    const nx = Math.max(0, Math.min(1, (ev.clientX - r.left) / r.width));
    const ny = Math.max(0, Math.min(1, 1 - (ev.clientY - r.top) / r.height));

    if (phase === 'down') {
      ev.stopPropagation();
      const wantsMask = ev.button === 2 || ev.altKey || tgt.mouseMode === 4;
      if (wantsMask) ev.preventDefault();
      derivaPtrDown = true;
      derivaMaskDrag = wantsMask;
      derivaLastUv = { x: nx, y: ny };
      try { el.setPointerCapture(ev.pointerId); } catch {}
      send('ltDerivaAction', {
        scope: tgt.scope,
        deck: tgt.deck,
        id: tgt.id,
        action: 'pointer',
        data: { x: nx, y: ny, vx: 0, vy: 0, down: true, active: true, maskDrag: wantsMask },
      });
    } else if (phase === 'move') {
      const wantsMask = derivaPtrDown ? derivaMaskDrag : (ev.altKey || tgt.mouseMode === 4);
      const vx = (derivaPtrDown && !wantsMask) ? (nx - derivaLastUv.x) * 2.4 : 0;
      const vy = (derivaPtrDown && !wantsMask) ? (ny - derivaLastUv.y) * 2.4 : 0;
      derivaLastUv = { x: nx, y: ny };
      send('ltDerivaAction', {
        scope: tgt.scope,
        deck: tgt.deck,
        id: tgt.id,
        action: 'pointer',
        data: { x: nx, y: ny, vx, vy, down: derivaPtrDown, active: true, maskDrag: wantsMask },
      });
    } else if (phase === 'up' || phase === 'leave') {
      const wasMask = derivaMaskDrag;
      derivaPtrDown = false;
      derivaMaskDrag = false;
      send('ltDerivaAction', {
        scope: tgt.scope,
        deck: tgt.deck,
        id: tgt.id,
        action: 'pointer',
        data: { x: nx, y: ny, vx: 0, vy: 0, down: false, active: phase === 'up', maskDrag: phase === 'up' && (wasMask || tgt.mouseMode === 4) },
      });
    }
  }

  function handleDerivaContextMenu(ev: MouseEvent, deckHint?: 'A' | 'B') {
    if (transformMode) return;
    if (findDerivaTarget(deckHint)) ev.preventDefault();
  }

  function handleDerivaWheel(ev: WheelEvent, deckHint?: 'A' | 'B') {
    if (transformMode) return;
    const tgt = findDerivaTarget(deckHint);
    if (!tgt) return;
    if (!ev.altKey && tgt.mouseMode !== 4) return;
    ev.preventDefault();
    const delta = ev.deltaY < 0 ? 0.025 : -0.025;
    send('ltDerivaAction', {
      scope: tgt.scope,
      deck: tgt.deck,
      id: tgt.id,
      action: 'pointer',
      data: { maskSizeDelta: delta, active: true, maskDrag: true },
    });
  }

  const PANEL_BY_ID = new Map<string, PanelMeta>(PANEL_DEFS.map((p) => [p.id, p]));

  function openDeckTab(deck: 'A' | 'B') {
    showAllMode = false;
    activeTab = deck === 'A' ? 'deckA' : 'deckB';
    send('setEditTarget', deck);
  }

  function enterCreateMode(opts?: { forceBlank?: boolean; firstLayerKind?: string }) {
    showAllMode = false;
    activeTab = 'create';
    if (opts?.forceBlank || !creationInitialized || opts?.firstLayerKind) {
      creationInitialized = true;
      send('startBlankScene', {
        name: 'Nova Cena',
        firstLayerKind: opts?.firstLayerKind || '',
        silent: !opts?.forceBlank && !opts?.firstLayerKind,
      });
    } else {
      send('setEditTarget', 'A');
      if (mixVal > 0.01) send('setMix', 0);
    }
  }

  function pickSetlistForStage(showId: string) {
    showAllMode = false;
    stageActivated = true;
    activeTab = 'controls';
    send('loadShow', showId);
  }

  function startEmptyStage() {
    showAllMode = false;
    stageActivated = true;
    activeTab = 'controls';
    send('startEmptySetlist');
  }

  function useCreationInStage() {
    showAllMode = false;
    stageActivated = true;
    activeTab = 'controls';
    send('setEditTarget', 'A');
  }

  function addFirstLayerInCreate(kind: string) {
    creationInitialized = true;
    const labels: Record<string, string> = {
      deriva: 'DERIVA',
      hydra: 'Hydra',
      physarum: 'Physarum',
      p5: 'p5.js',
      camera: 'Câmera',
      text: 'Texto',
    };
    send('ltAddNode', {
      scope: 'scene',
      deck: 'A',
      node: { kind, name: labels[kind] || kind.toUpperCase() },
    });
  }

  let isHomeView = $derived(!showAllMode && activeTab === 'home');
  let isStageFamilyTab = $derived(activeTab === 'controls' || activeTab === 'deckA' || activeTab === 'deckB');
  let showStagePicker = $derived(!showAllMode && !stageActivated && isStageFamilyTab);
  let showHubOverlay = $derived(isHomeView || showStagePicker);
  let isCreateMode = $derived(!showAllMode && activeTab === 'create');
  let createLayerCount = $derived<number>(st?.deckA?.layerTree?.tree?.length || 0);
  // If user loads a scene from Catalog while on the Home Hub, open it straight in Criação!
  $effect(() => {
    if (activeTab === 'home' && !expandedModalOpen && createLayerCount > 0) {
      creationInitialized = true;
      activeTab = 'create';
    }
  });
  let focusSplitActive = $derived(
    Boolean(workspace.focusedPanelId && workspace.focusedPanelId !== 'create_preview' && workspace.focusPreviewVisible && !showHubOverlay)
  );

  // Zero-copy reparenting of the live WebGL2 `pgmCanvas` between Split Focus Preview,
  // Criação Hero Preview, and Palco PGM strip — NEVER resets WebGL2, HDMI or Spout2!
  $effect(() => {
    const wantFocus = focusSplitActive && focusPreviewHost;
    const wantCreate = !wantFocus && isCreateMode && !workspace.isHidden('create_preview') && createPreviewHost;
    const targetHost = wantFocus ? focusPreviewHost : wantCreate ? createPreviewHost : pgmStageHost;
    if (pgmCanvas && targetHost && pgmCanvas.parentElement !== targetHost) {
      targetHost.appendChild(pgmCanvas);
    }
  });

  function createSceneFromTemplate(tpl: 'media' | 'hydra' | 'physarum' | 'p5' | 'three' | 'deriva' | 'camera') {
    send('setEditTarget', 'A');
    send('sceneCreate', { engineType: tpl, addToSet: newSceneAddToSet });
    newSceneModalOpen = false;
  }

  let currentTabKey = $derived<TabKey>(
    showAllMode ? 'all' : activeTab === 'home' ? 'controls' : activeTab
  );

  // Auto-close expanded focus panel whenever user switches tabs
  $effect(() => {
    void currentTabKey;
    workspace.closeFocusPanel();
  });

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

  let deckStripMode = $derived<'create' | 'dual' | 'focus-a' | 'focus-b'>(
    isCreateMode
      ? 'create'
      : !showAllMode && activeTab === 'deckA'
        ? 'focus-a'
        : !showAllMode && activeTab === 'deckB'
          ? 'focus-b'
          : 'dual'
  );

  let masterTreeCount = $derived<number>(st?.master?.layerTree?.telemetry?.totalNodes || 0);
  let masterGlobalCount = $derived<number>(
    masterTreeCount > 0
      ? masterTreeCount
      : (st?.layers?.globalLayers?.length || st?.layers?.global?.length || 0)
  );
  let masterHasActiveOutput = $derived<boolean>(
    Boolean(st?.master?.fxEnabled || masterTreeCount > 0 || (st?.layers?.globalEnabled && masterGlobalCount > 0))
  );

  let filteredSetList = $derived.by(() => {
    const list: any[] = st?.setList || [];
    const q = setFilter.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (t) => String(t.name || '').toLowerCase().includes(q) || String(t.type || '').toLowerCase().includes(q)
    );
  });

  function send(action: string, payload?: any) {
    stageBridge.send(action, payload);
  }

  function openModPopover(
    ev: MouseEvent,
    key: string,
    label: string,
    ltNodeId = '',
    ltScope: 'scene' | 'master' = 'scene',
    paramMeta: { min: number; max: number; step?: number; value: number } | null = null
  ) {
    ev.preventDefault();
    ev.stopPropagation();
    modPopover = { open: true, key, label, ltNodeId, ltScope, paramMeta, x: ev.clientX + 8, y: ev.clientY + 8 };
  }

  let activePopoverMod = $derived.by(() => {
    if (!modPopover.open || !modPopover.key) return null;
    if (modPopover.ltNodeId) {
      const ltInfo = modPopover.ltScope === 'master'
        ? st?.master?.layerTree?.selectedInfo
        : activeDeck?.layerTree?.selectedInfo;
      if (ltInfo?.paramMods?.[modPopover.key]) return ltInfo.paramMods[modPopover.key];
    }
    return st?.paramMods?.[modPopover.key] || null;
  });

  function toggleTransformForNode(nodeId: string, scope: 'scene' | 'master') {
    if (transformMode && transformNodeId === nodeId && transformScope === scope) {
      transformMode = false;
    } else {
      transformNodeId = nodeId;
      transformScope = scope;
      transformMode = true;
    }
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

      try {
        const lsId = JSON.parse(window.localStorage.getItem('maquinario:lastShowId') || '""');
        const lsName = JSON.parse(window.localStorage.getItem('maquinario:lastShowName') || '""');
        if (typeof lsId === 'string' && lsId && lsId !== 'blank') {
          lastShowId = lsId;
          lastShowName = typeof lsName === 'string' ? lsName : lsId;
        }
      } catch {}

      const params = new URLSearchParams(window.location.search);
      const explicitShow = params.get('show');
      const initialShow = explicitShow || 'blank';
      const engineVer = typeof __MAQUINARIO_ENGINE_HASH__ !== 'undefined' ? __MAQUINARIO_ENGINE_HASH__ : String(Date.now());
      const engineUrl = `/stage/maquinario-engine.js?v=${engineVer}`;
      const engineMod = await import(/* @vite-ignore */ engineUrl);
      engineApi = engineMod;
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
  {#if panelId === 'create_preview'}
    <!-- Hero 1-Preview Bar: Canvas Resolution / Aspect Ratio / Render Scale / Grid / Gizmo / Projection / Spout2 -->
    <div class="mq-create-bar">
      <div class="mq-row" style="gap:5px;">
        <span class="st-mono" style="font-size:9.5px; color:var(--gold); font-weight:700;">CANVAS</span>
        <select
          class="mq-select"
          style="font-size:10.5px; padding:2px 6px;"
          aria-label="Tamanho e proporção do canvas"
          value={canvasPresetId}
          onchange={(e) => applyCanvasResolution((e.currentTarget as HTMLSelectElement).value, canvasRenderScale)}
        >
          {#each CANVAS_RES_PRESETS as rp (rp.id)}
            <option value={rp.id}>{rp.label}</option>
          {/each}
        </select>
        {#if canvasPresetId === 'custom'}
          <input
            type="number"
            class="mq-input"
            style="width:62px; font-size:10.5px; padding:2px 5px;"
            min="160"
            max="4096"
            step="2"
            bind:value={customCanvasW}
            aria-label="Largura customizada"
          />
          <span class="st-mono" style="font-size:10px; color:var(--muted);">×</span>
          <input
            type="number"
            class="mq-input"
            style="width:62px; font-size:10.5px; padding:2px 5px;"
            min="160"
            max="4096"
            step="2"
            bind:value={customCanvasH}
            aria-label="Altura customizada"
          />
          <button type="button" class="mq-btn mini primary" onclick={() => applyCanvasResolution('custom', canvasRenderScale)}>OK</button>
        {/if}
        <select
          class="mq-select"
          style="font-size:10.5px; padding:2px 6px;"
          aria-label="Escala interna de render GPU"
          value={canvasRenderScale}
          onchange={(e) => applyCanvasResolution(canvasPresetId, Number((e.currentTarget as HTMLSelectElement).value))}
        >
          <option value={1.0}>Render 100%</option>
          <option value={0.85}>Render 85%</option>
          <option value={0.75}>Render 75%</option>
          <option value={0.5}>Render 50%</option>
        </select>
      </div>

      <div class="mq-row" style="gap:4px;">
        <button
          type="button"
          class="mq-btn mini {createSafeGrid ? 'gold-active' : ''}"
          onclick={() => (createSafeGrid = !createSafeGrid)}
          title="Grade 3×3 e área segura"
        ><MqIcon name="grid" size={12} /> Grade</button>
        <button
          type="button"
          class="mq-btn mini {transformMode ? 'gold-active' : ''}"
          onclick={() => {
            const selId = activeDeck?.layerTree?.selectedNodeId;
            if (selId && selId !== 'root') toggleTransformForNode(selId, 'scene');
            else transformMode = !transformMode;
          }}
          title="Transformar camada no preview"
        ><MqIcon name="gizmo" size={12} /> Gizmo</button>
        <button
          type="button"
          class="mq-btn mini {projectorOpen ? 'gold-active' : 'pgm-active'}"
          onclick={() => (projectorOpen ? closeProjector() : openProjector())}
          title="Janela de Projeção HDMI"
        ><MqIcon name="projector" size={12} /> {projectorOpen ? 'PGM ON' : 'Projetar'}</button>
        <button
          type="button"
          class="mq-btn mini {spoutState?.enabled ? 'gold-active' : ''}"
          onclick={() => (spoutPopoverOpen = !spoutPopoverOpen)}
          title="Saída Spout2 Zero-Copy"
        ><MqIcon name="spout" size={12} /> Spout{spoutState?.enabled ? ' ON' : ''}</button>
        <button
          type="button"
          class="mq-btn mini {renderRecState.active ? 'danger on' : ''}"
          onclick={() => (renderModalOpen = true)}
          title="Renderizar / Capturar Vídeo, Loop BPM ou GIF Alpha"
        ><MqIcon name="rec" size={12} /> {renderRecState.active ? `REC ${renderRecState.elapsedSec.toFixed(0)}s` : 'Render'}</button>
      </div>
    </div>

    <!-- Centered Live Hero WebGL2 Canvas Frame (exact chosen Aspect Ratio!) -->
    <div class="mq-create-stage">
      <div class="mq-create-frame" style="aspect-ratio:{canvasBaseDims.w} / {canvasBaseDims.h}; --ar:{(canvasBaseDims.w / Math.max(1, canvasBaseDims.h)).toFixed(5)};">
        <!-- svelte-ignore a11y_no_static_element_interactions -->
        <div
          class="mq-create-canvas-host"
          style={activeCreateDeriva && !transformMode ? (activeCreateDeriva.mouseMode === 4 ? 'cursor:move; touch-action:none;' : 'cursor:crosshair; touch-action:none;') : ''}
          bind:this={createPreviewHost}
          onpointerdown={(e) => handleDerivaPointer(e, 'down', 'A')}
          onpointermove={(e) => handleDerivaPointer(e, 'move', 'A')}
          onpointerup={(e) => handleDerivaPointer(e, 'up', 'A')}
          onpointerleave={(e) => handleDerivaPointer(e, 'leave', 'A')}
          onpointercancel={(e) => handleDerivaPointer(e, 'leave', 'A')}
          oncontextmenu={(e) => handleDerivaContextMenu(e, 'A')}
          onwheel={(e) => handleDerivaWheel(e, 'A')}
        ></div>
        {#if activeCreateDeriva && !transformMode}
          <div class="mq-deriva-hud" role="group" aria-label="Interação do Mouse no DERIVA" onpointerdown={(e) => e.stopPropagation()}>
            <button
              type="button"
              class="mq-deriva-hud-btn {activeCreateDeriva.mouseMode !== 4 ? 'active' : ''}"
              onclick={() => setDerivaQuickConfig(activeCreateDeriva, { mouseMode: 0 })}
              title="Arrastar no canvas distorce / empurra pixels"
            ><MqIcon name="push" size={11} /> Distorcer</button>
            <button
              type="button"
              class="mq-deriva-hud-btn {activeCreateDeriva.mouseMode === 4 ? 'active' : ''}"
              onclick={() => setDerivaQuickConfig(activeCreateDeriva, { mouseMode: 4 })}
              title="Arrastar no canvas move a posição da máscara · Scroll muda tamanho"
            ><MqIcon name="mask" size={11} /> Mover Máscara</button>
            <span class="mq-deriva-hud-sep" aria-hidden="true"></span>
            <button
              type="button"
              class="mq-deriva-hud-btn is-static {activeCreateDeriva.maskStatic ? 'active' : ''}"
              onclick={() => setDerivaQuickConfig(activeCreateDeriva, { maskStatic: !activeCreateDeriva.maskStatic })}
              title="Travar 100% movimento, pulsação e deformação da máscara"
            ><MqIcon name={activeCreateDeriva.maskStatic ? 'lock' : 'unlock'} size={11} /> {activeCreateDeriva.maskStatic ? 'Máscara Parada' : 'Parar Máscara'}</button>
          </div>
        {/if}
        {#if createLayerCount === 0 && !transformMode}
          <div class="mq-empty-canvas">
            <div class="mq-empty-title">Canvas limpo · 0 camadas</div>
            <div class="mq-empty-sub">Adicione a primeira camada abaixo ou use o painel Camadas &amp; Grupos à esquerda.</div>
            <div class="mq-empty-actions">
              <button type="button" class="mq-empty-btn primary" onclick={() => addFirstLayerInCreate('deriva')}><MqIcon name="deriva" size={13} /> + DERIVA</button>
              <button type="button" class="mq-empty-btn" onclick={() => addFirstLayerInCreate('hydra')}><MqIcon name="hydra" size={13} /> + Hydra</button>
              <button type="button" class="mq-empty-btn" onclick={() => addFirstLayerInCreate('physarum')}><MqIcon name="physarum" size={13} /> + Physarum</button>
              <button type="button" class="mq-empty-btn" onclick={() => addFirstLayerInCreate('p5')}><MqIcon name="p5" size={13} /> + p5.js</button>
              <button type="button" class="mq-empty-btn" onclick={() => addFirstLayerInCreate('camera')}><MqIcon name="camera" size={13} /> + Câmera</button>
              <button type="button" class="mq-empty-btn" onclick={() => addFirstLayerInCreate('text')}><MqIcon name="text" size={13} /> + Texto</button>
              <button type="button" class="mq-empty-btn" onclick={() => { expandedModalFocus = 'catalog'; expandedModalOpen = true; }}><MqIcon name="blocks" size={13} /> Catálogo</button>
            </div>
          </div>
        {/if}
        {#if createSafeGrid}
          <div class="mq-create-safe-grid" aria-hidden="true"></div>
        {/if}
        {#if transformMode && selectedTreeNodeObj}
          <MediaTransformOverlay layer={selectedTreeNodeObj} scope={transformScope} isLayerTree={true} onClose={() => (transformMode = false)} />
        {/if}
        {#if projectorOpen}
          <span class="mq-proj-badge"><span class="mq-led ink"></span>NO PROJETOR {projectorFps !== null ? `· ${projectorFps} FPS` : ''}</span>
        {/if}
        <div class="mq-stage-tag">
          {st?.width || canvasBaseDims.w}×{st?.height || canvasBaseDims.h} · {st?.precision || '16-bit'} · {st?.fps ?? 0} FPS · {st?.deckA?.name || 'Cena'}{st?.deckA?.fx && st.deckA.fx !== 'none' ? ` · FX: ${getFxLabel(st.deckA.fx)}` : ''}
        </div>
      </div>
    </div>

  {:else if panelId === 'setlist'}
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
          { id: 'deriva',   label: '+ DERIVA',   tip: 'Criar cena DERIVA (Deslocamento de Pixels + Máscara CHAOS)' },
          { id: 'media',    label: '+ CAMADAS',  tip: 'Criar cena baseada em Camadas (Câmera, Vídeo, GIF, Imagem, Texto + ML)' },
        ] as eng (eng.id)}
          <button
            type="button"
            class="mq-btn mini {eng.id === 'media' || eng.id === 'deriva' ? 'gold-active' : ''}"
            title={eng.tip}
            onclick={() => {
              send('sceneCreate', { engineType: eng.id });
            }}
          >{eng.label}</button>
        {/each}
      </div>
    </div>

  {:else if panelId === 'layer_tree'}
    <LayerTreePanel scope="scene" />

  {:else if panelId === 'inspector'}
    <LayerInspectorPanel
      scope="scene"
      onOpenMod={openModPopover}
      onToggleTransform={toggleTransformForNode}
    />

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
          >{m.name} <span class="st-muted">· {getFxLabel(m.fx)}</span></button>
          <button type="button" class="mq-btn mini" onclick={() => send('sceneModeUpdate', { id: m.id })} title="Atualizar Cue">↺</button>
          <button type="button" class="mq-btn mini danger" onclick={() => send('sceneModeDelete', m.id)} title="Remover Cue">×</button>
        </div>
      {/each}
    {/if}

  {:else if panelId === 'camera'}
    <div class="mq-row" style="justify-content:space-between;">
      <span class="st-pill {st?.camera?.active ? 'ok' : ''}"><span class="mq-led {st?.camera?.active ? 'on' : ''}"></span>{st?.camera?.active ? 'CÂMERA ATIVA' : 'CÂMERA OFF'}</span>
      <div class="mq-row" style="gap:4px;">
        {#if st?.camera?.active}
          <button type="button" class="mq-btn mini danger" onclick={() => send('cameraStop')}>Desligar</button>
        {/if}
        <button type="button" class="mq-btn mini" onclick={() => send('cameraRefreshDevices')}><MqIcon name="reset" size={11} /> Atualizar</button>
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
      <button type="button" class="mq-btn primary" onclick={() => send('cameraSelectDevice', st?.camera?.activeDeviceId || '')}><MqIcon name="play" size={11} /> Abrir</button>
    </div>
    <div class="mq-row" style="gap:5px;">
      <button
        type="button"
        class="mq-btn gold-active"
        style="flex:1;"
        onclick={() => send('ltAddNode', { scope: 'scene', node: { kind: 'camera', name: 'Câmera Ao Vivo', visible: true, opacity: 1, flipX: true, mlEffect: 'none' } })}
      ><MqIcon name="camera" size={12} /> + Câmera (Deck {editTarget})</button>
      <button
        type="button"
        class="mq-btn"
        onclick={() => send('ltAddNode', { scope: 'scene', node: { kind: 'camera', name: 'Câmera ML', visible: true, opacity: 1, flipX: true, blendMode: 'normal', mlEffect: 'ml-01-body-aura' } })}
        title="Camada de câmera com ML Aura ativo"
      ><MqIcon name="ml" size={12} /> + ML</button>
    </div>

    <!-- Sensor ML · Câmera -> Parâmetros -->
    <div style="border-top:1px solid var(--line); padding-top:8px; margin-top:4px; display:flex; flex-direction:column; gap:7px;">
      <div class="mq-row" style="justify-content:space-between; flex-wrap:wrap; gap:4px;">
        <span class="st-mono" style="font-size:10px; color:var(--gold); text-transform:uppercase; letter-spacing:0.06em; display:inline-flex; align-items:center; gap:5px;">
          <MqIcon name="ml" size={12} /> SENSOR ML · PARÂMETROS
        </span>
        <div class="mq-row" style="gap:4px;">
          <button
            type="button"
            class="mq-btn mini {st?.visionML?.sensor?.monitorMode === 'all' ? 'gold-active' : ''}"
            onclick={() => send('visionSensorMonitor', st?.visionML?.sensor?.monitorMode === 'all' ? 'off' : 'all')}
          >{st?.visionML?.sensor?.monitorMode === 'all' ? 'Monitor ON' : 'Monitor 8x'}</button>
          <button
            type="button"
            class="mq-btn mini {st?.visionML?.boostLight ? 'gold-active' : ''}"
            onclick={() => send('visionMLSetBoost', !st?.visionML?.boostLight)}
          >Auto-Luz {st?.visionML?.boostLight ? 'ON' : 'OFF'}</button>
        </div>
      </div>

      <div class="mq-row" style="gap:4px;">
        <select
          class="mq-select"
          style="flex:1;"
          value={st?.visionML?.sensor?.deviceId || ''}
          onchange={(e) => send('visionSensorStart', (e.currentTarget as HTMLSelectElement).value)}
        >
          <option value="">Mesma câmera do palco</option>
          {#each st?.camera?.devices || [] as cam (cam.deviceId)}
            <option value={cam.deviceId}>Sensor 2: {cam.label}</option>
          {/each}
        </select>
        {#if st?.visionML?.sensor?.active}
          <button type="button" class="mq-btn mini danger" onclick={() => send('visionSensorStop')}>Parar</button>
        {:else}
          <button type="button" class="mq-btn mini primary" onclick={() => send('visionSensorStart', st?.visionML?.sensor?.deviceId || '')}><MqIcon name="camera" size={11} /> Ligar</button>
        {/if}
        <button type="button" class="mq-btn mini" onclick={() => send('cameraRefreshDevices')} title="Atualizar câmeras"><MqIcon name="reset" size={11} /></button>
      </div>

      <div class="mq-row" style="flex-wrap:wrap; gap:4px; align-items:center;">
        <span class="st-pill {st?.visionML?.sensor?.active ? 'ok' : ''}" style="font-size:9.5px; padding:2px 6px;">
          <span class="mq-led {st?.visionML?.sensor?.active ? 'on' : ''}"></span>
          {st?.visionML?.sensor?.active ? (st?.visionML?.sensor?.usingDedicated ? '2ª CÂMERA' : 'COMPARTILHADA') : 'SENSOR OFF'}
        </span>
        {#each ['seg', 'pose', 'hand', 'coco', 'face'] as mk}
          {@const ms = st?.visionML?.models?.[mk] || 'idle'}
          <span class="st-pill {ms === 'ok' ? 'ok' : ''}" style="font-size:9.5px; padding:2px 6px;">
            {mk.toUpperCase()}: {ms === 'ok' ? 'ON' : ms === 'loading' ? '...' : ms === 'err' ? 'ERR' : 'OFF'}
          </span>
        {/each}
        {#if Object.values(st?.visionML?.models || {}).includes('err')}
          <button type="button" class="mq-btn mini" onclick={() => send('visionMLRetryModels')}><MqIcon name="reset" size={11} /> Tentar</button>
        {/if}
      </div>

      <!-- 8 Live ML Signal Meters -->
      <div style="display:grid; grid-template-columns:repeat(4, minmax(0, 1fr)); gap:4px;">
        {#each [
          ['ml_motion', 'MOV'],
          ['ml_body', 'CORPO'],
          ['ml_spread', 'BRAÇOS'],
          ['ml_pinch_l', 'PINCH 1'],
          ['ml_pinch_r', 'PINCH 2'],
          ['ml_hand_dist', 'MÃOS'],
          ['ml_mouth', 'BOCA'],
          ['ml_blink', 'PISCAR'],
        ] as [sigId, sigLbl]}
          {@const pct = Math.round(Math.max(0, Math.min(1, st?.visionML?.signals?.[sigId] || 0)) * 100)}
          <div style="background:var(--bg); border:1px solid var(--line); border-radius:2px; padding:3px 5px; display:flex; flex-direction:column; gap:2px;">
            <div style="display:flex; justify-content:space-between; font-size:9px;" class="st-mono">
              <span style="color:var(--muted);">{sigLbl}</span>
              <span style="color:{pct > 5 ? 'var(--gold)' : 'var(--dim)'};">{pct}%</span>
            </div>
            <div style="height:3px; border-radius:0; background:rgba(237,231,220,0.08); overflow:hidden;">
              <div style="height:100%; width:{pct}%; background:var(--gold); transition:width 60ms linear;"></div>
            </div>
          </div>
        {/each}
      </div>
    </div>

    <a
      href="/curadoria-ml-final.html"
      target="_blank"
      rel="noopener"
      class="st-btn"
      style="text-align:center;"
    ><MqIcon name="ml" size={12} /> Laboratório ML (19 Labs)</a>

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
        <span class="st-mono" style="font-size:10px; color:var(--muted); text-align:center;">
          {masterGlobalCount > 0 ? `★ ${masterGlobalCount} camada(s) ativas` : 'Sem camadas Master'}
        </span>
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

  {:else if panelId === 'master_tree'}
    <LayerTreePanel scope="master" />

  {:else if panelId === 'master_inspector'}
    <LayerInspectorPanel
      scope="master"
      onOpenMod={openModPopover}
      onToggleTransform={toggleTransformForNode}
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
        <option value={dev.deviceId}>{dev.isLineInterface ? '[LINE] ' : '[MIC] '}{dev.label}</option>
      {/each}
    </select>
    <div class="mq-row" style="gap:4px;">
      {#each [['mic', 'Mic'], ['line', 'Mesa L/R'], ['aux-l', 'Aux L'], ['aux-r', 'Aux R']] as [pid, lbl]}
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
        RUST NATIVE ON · OSC UDP :9000 · MIDI: {nativeStatus.midi ? 'ON' : 'SIM'} · LINK: {nativeStatus.link ? 'ON' : 'OFF'}
      {:else}
        WEB MODE · WebMIDI ativo (Desktop ativa OSC :9000 + Ableton Link + MIDI nativo)
      {/if}
    </div>

  {:else if panelId === 'midi'}
    <div class="mq-row" style="justify-content:space-between;">
      <button type="button" class="mq-btn mini {st?.midi?.muted ? 'danger on' : 'gold-active'}" onclick={() => send('midiSetMuted', !st?.midi?.muted)}>
        {st?.midi?.muted ? 'MIDI MUTE' : 'MIDI ON'}
      </button>
      <button type="button" class="mq-btn mini danger" onclick={() => { if (window.confirm('Zerar todos os mapeamentos MIDI Hardware?')) send('midiClearAll'); }}>
        Zerar Todos
      </button>
    </div>
    {#if st?.midi?.learningKey}
      <div style="padding:6px 8px; border-radius:2px; background:var(--gold-bg); border:1px solid var(--gold); display:flex; justify-content:space-between; align-items:center;">
        <span class="st-mono" style="color:var(--gold);">LEARN: {st.midi.learningLabel}</span>
        <button type="button" class="mq-btn mini danger" onclick={() => send('midiLearnCancel')}>Cancelar</button>
      </div>
    {/if}
    <div class="mq-row" style="gap:4px;">
      <button type="button" class="mq-btn mini" onclick={() => send('midiLearnStart', { targetKey: 'mixer:tbar', label: 'Mixer T-Bar A/B' })}>+CC T-Bar</button>
      <button type="button" class="mq-btn mini" onclick={() => send('midiLearnStart', { targetKey: 'master:dimmer', label: 'Master Dimmer' })}>+CC Dimmer</button>
      <button type="button" class="mq-btn mini" onclick={() => send('midiRefreshPorts')}><MqIcon name="reset" size={11} /> Portas ({st?.midi?.ports?.length || 0})</button>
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
  <!-- ═══ TOPBAR REDESENHADA (HIERARQUIA LIMPA · SAÍDAS GRANDES) ═══════════ -->
  <header class="mq-topbar">
    <!-- ESQUERDA: Marca (abre Início) + Navegação Principal -->
    <div class="mq-top-left">
      <button
        type="button"
        class="mq-brand-btn {isHomeView ? 'active' : ''}"
        onclick={() => { showAllMode = false; activeTab = 'home'; }}
        title="Voltar ao Início / Hub do Maquinário"
      >
        <div class="mq-brand">
          <MqIcon name="mark-m" size={18} />
          <span class="mq-brand-sep" aria-hidden="true"></span>
          <h1>MAQUINÁRIO</h1>
          <span>v{typeof __MAQUINARIO_VERSION__ !== 'undefined' ? __MAQUINARIO_VERSION__ : '2.1'}</span>
        </div>
      </button>

      <nav class="mq-nav-seg" aria-label="Modos do Maquinário">
        <button
          type="button"
          class="mq-nav-btn {isHomeView ? 'active' : ''}"
          onclick={() => { showAllMode = false; activeTab = 'home'; }}
        >Início</button>
        <button
          type="button"
          class="mq-nav-btn is-create {isCreateMode ? 'active' : ''}"
          onclick={() => enterCreateMode()}
          title="Modo Criação: 1 Preview · Canvas limpo para montar cenas do zero"
        ><MqIcon name="create" size={13} /> Criação</button>
        <button
          type="button"
          class="mq-nav-btn {!showAllMode && isStageFamilyTab ? 'active' : ''}"
          onclick={() => { showAllMode = false; activeTab = 'controls'; }}
          title="Palco A/B: Mixer Dual-Engine e Setlists"
        ><MqIcon name="stage" size={13} /> Palco A/B</button>
        <button
          type="button"
          class="mq-nav-btn {!showAllMode && activeTab === 'master' ? 'active' : ''}"
          onclick={() => { showAllMode = false; activeTab = 'master'; }}
        ><MqIcon name="master" size={13} /> Master{#if masterHasActiveOutput}<span class="mq-tab-badge">{masterGlobalCount > 0 ? masterGlobalCount : 'FX'}</span>{/if}</button>
        <button
          type="button"
          class="mq-nav-btn {!showAllMode && activeTab === 'audio' ? 'active' : ''}"
          onclick={() => { showAllMode = false; activeTab = 'audio'; }}
        ><MqIcon name="audio" size={13} /> Sinal{#if (st?.midi?.bindings?.length || 0) > 0}<span class="mq-tab-badge">{st.midi.bindings.length}</span>{/if}</button>
      </nav>
    </div>

    <!-- DIREITA: SAÍDAS GRANDES (PROJETAR · SPOUT · BLACKOUT) + ÁUDIO + LAYOUT -->
    <div class="mq-top-right">
      <div class="mq-output-cluster" role="group" aria-label="Controles de Saída e Projeção">
        {#if isDesktop && displays.length > 1}
          <select
            class="mq-select"
            style="height:34px; max-width:160px; font-size:10.5px;"
            aria-label="Monitor de Projeção"
            value={selectedDisplayId}
            onchange={(e) => (selectedDisplayId = Number((e.currentTarget as HTMLSelectElement).value))}
          >
            {#each displays as d (d.id)}
              <option value={d.id}>{d.label}{d.primary ? ' · Principal' : ' · HDMI'}</option>
            {/each}
          </select>
        {/if}

        <button
          type="button"
          class="mq-out-btn proj {projectorOpen ? 'on' : ''}"
          onclick={() => (projectorOpen ? closeProjector() : openProjector())}
          title={projectorOpen ? `Fechar Projeção HDMI (${projectorRes || 'ao vivo'})` : 'Abrir Janela de Projeção HDMI em Tela Cheia'}
        >
          <span class="mq-led {projectorOpen ? 'air' : 'on'}"></span>
          <MqIcon name="projector" size={15} />
          <span>{projectorOpen ? (projectorFps !== null ? `PGM ${projectorFps}` : 'PGM ON') : 'PROJETAR'}</span>
        </button>

        <div style="position:relative; display:inline-flex;">
          <button
            id="btn-spout-toggle"
            type="button"
            class="mq-out-btn spout {spoutState?.enabled ? 'on' : ''}"
            onclick={() => (spoutPopoverOpen = !spoutPopoverOpen)}
            title={spoutState?.enabled
              ? `Spout2 ATIVO: ${spoutState.senderName} (${spoutState.width}×${spoutState.height})`
              : 'Configurar Saída Spout2 Zero-Copy (DX11)'}
          >
            <MqIcon name="spout" size={14} />
            <span>{spoutState?.enabled ? `SPOUT ${spoutState.liveFps || 60}` : 'SPOUT'}</span>
          </button>
          {#if spoutPopoverOpen}
            <div class="mq-spout-popover" role="dialog" aria-label="Saída Spout2 Zero-Copy">
              <div class="mq-row" style="justify-content:space-between; margin-bottom:6px;">
                <strong class="st-mono" style="font-size:10.5px; color:var(--gold); letter-spacing:0.06em; display:inline-flex; align-items:center; gap:5px;"><MqIcon name="spout" size={12} /> SPOUT2 DX11</strong>
                <button type="button" class="mq-btn mini" onclick={() => (spoutPopoverOpen = false)}><MqIcon name="close" size={11} /></button>
              </div>
              <div class="st-mono" style="font-size:10px; color:var(--muted); margin-bottom:8px; line-height:1.4;">
                Saída PGM direta da VRAM (DirectX 11) para OBS Studio, Resolume ou TouchDesigner.
              </div>
              <div style="display:flex; flex-direction:column; gap:6px;">
                <label class="mq-row" style="justify-content:space-between; gap:6px;">
                  <span class="st-mono" style="font-size:10px; color:var(--muted);">Sender:</span>
                  <input
                    class="mq-input"
                    style="flex:1; font-size:10.5px; padding:3px 7px;"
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
                      Requer Desktop Windows
                    {:else if spoutState?.enabled}
                      ATIVO · {spoutState.width}×{spoutState.height} · {spoutState.liveFps || 0} FPS
                    {:else if spoutState?.supported}
                      Pronto · {spoutState.backend}
                    {:else}
                      Windows DX11 apenas
                    {/if}
                  </span>
                  <button
                    type="button"
                    class="mq-btn {spoutState?.enabled ? 'danger on' : 'primary'}"
                    disabled={spoutBusy || !isDesktop}
                    onclick={() => setSpoutEnabled(!spoutState?.enabled)}
                  >
                    {spoutBusy ? '…' : spoutState?.enabled ? 'Desligar' : 'Ligar Spout2'}
                  </button>
                </div>
                {#if spoutState?.lastError}
                  <div class="st-mono" style="font-size:9.5px; color:var(--red); padding:4px 6px; border-radius:2px; background:rgba(217,98,76,0.12); border:1px solid rgba(217,98,76,0.35);">
                    {spoutState.lastError}
                  </div>
                {/if}
              </div>
            </div>
          {/if}
        </div>

        <button
          id="btn-render-rec"
          type="button"
          class="mq-out-btn rec {renderRecState.active ? 'on' : ''}"
          onclick={() => (renderModalOpen = !renderModalOpen)}
          title="Estúdio de Renderização & Captura (MP4 · WebM · GIF Alpha · ProRes · HAP · Gifski)"
        >
          <MqIcon name="rec" size={14} />
          <span>{renderRecState.active ? `REC ${renderRecState.elapsedSec.toFixed(0)}s` : 'REC'}</span>
        </button>

        <button
          type="button"
          class="mq-out-btn blackout {st?.master?.blackout ? 'on' : ''}"
          onclick={() => send('setBlackout', !st?.master?.blackout)}
          title="Corte de emergência para preto absoluto"
        >BLACKOUT</button>
      </div>

      <button
        type="button"
        class="mq-util-btn {st?.audio?.active ? (st?.audio?.muted ? 'danger' : 'gold-active') : ''}"
        onclick={() => send('audioToggle')}
        title="Ativar ou silenciar análise de Áudio"
      >
        <MqIcon name="audio" size={13} /> {st?.audio?.active ? (st?.audio?.muted ? 'Mudo' : 'Áudio') : 'Áudio'}
      </button>

      <button type="button" class="mq-util-btn" onclick={() => send('tapTempo')} title="Tap Tempo [T]">
        {Math.round(st?.bpm || 120)} BPM
      </button>

      {#if !showHubOverlay}
        <button
          id="station-layout-btn"
          type="button"
          class="mq-util-btn {workspace.popoverOpen || workspace.hidden.length > 0 ? 'gold-active' : ''}"
          onclick={() => { themeStore.popoverOpen = false; workspace.popoverOpen = !workspace.popoverOpen; }}
          title="Mesas, Layouts Salvos, Travar e Painéis"
        >
          <MqIcon name="layout" size={13} /> Layout{workspace.hidden.length > 0 ? ` (${workspace.hidden.length})` : ''}
        </button>
      {/if}

      <button
        id="station-theme-btn"
        type="button"
        class="mq-util-btn {themeStore.popoverOpen || themeStore.id !== DEFAULT_THEME_ID || themeStore.mode !== DEFAULT_COLOR_MODE ? 'gold-active' : ''}"
        onclick={() => { workspace.popoverOpen = false; themeStore.popoverOpen = !themeStore.popoverOpen; }}
        title="Trocar Tema e Modo Escuro / Claro ({themeStore.current.label})"
      >
        <span class="mq-led {themeStore.id !== DEFAULT_THEME_ID || themeStore.mode !== DEFAULT_COLOR_MODE ? 'on' : 'ink'}"></span>
        <span>Tema</span>
      </button>

      <span class="mq-telemetry-pill" title="FPS GPU WebGL2 · Precisão HDR · VRAM {st?.vramMb ?? 0} MB">
        <strong>{st?.fps ?? 0} FPS</strong>
        <span>·</span>
        <span>16b</span>
        {#if st?.audio?.clipping || st?.audio?.hardwareClip}
          <span class="mq-pill clip" style="padding:0 4px;">CLIP</span>
        {/if}
      </span>
    </div>
  </header>

  <!-- ═══ BARRA CONTEXTUAL LIMPA (OCULTA NO INÍCIO / SELETOR DE SETLIST) ════ -->
  {#if !showHubOverlay}
    <nav class="mq-subtabs" aria-label="Controles do Modo Ativo">
      <div class="mq-row" style="gap:6px;">
        {#if isCreateMode}
          {#each CREATE_PRESET_DEFS as cp (cp.id)}
            <button
              type="button"
              class="mq-btn mini {workspace.createPreset === cp.id ? 'gold-active' : ''}"
              onclick={() => workspace.applyCreatePreset(cp.id)}
              title={cp.label}
            >{cp.shortLabel}</button>
          {/each}
          <span class="st-mono" style="font-size:10px; color:var(--dim); margin-left:6px;">
            CENA: <strong style="color:var(--ink);">{st?.deckA?.name || 'Nova Cena'}</strong> ({createLayerCount} cam)
          </span>
        {:else if isStageFamilyTab}
          <button type="button" class="mq-tab-btn {activeTab === 'controls' && !showAllMode ? 'active' : ''}" onclick={() => { showAllMode = false; activeTab = 'controls'; }}>
            <MqIcon name="stage" size={12} /> Mixer A/B
          </button>
          <button type="button" class="mq-tab-btn deck-a {activeTab === 'deckA' && !showAllMode ? 'active' : ''}" onclick={() => openDeckTab('A')}>
            <span class="mq-led {mixVal < 0.5 ? 'air' : ''}"></span> Foco Deck A <span class="mq-tab-badge">{Math.round((1 - mixVal) * 100)}%</span>
          </button>
          <button type="button" class="mq-tab-btn deck-b {activeTab === 'deckB' && !showAllMode ? 'active' : ''}" onclick={() => openDeckTab('B')}>
            <span class="mq-led {mixVal >= 0.5 ? 'on' : ''}"></span> Foco Deck B <span class="mq-tab-badge">{Math.round(mixVal * 100)}%</span>
          </button>
        {:else if activeTab === 'master'}
          <span class="st-mono" style="font-size:10.5px; color:var(--gold); font-weight:700;">SAÍDA MASTER GLOBAL · POST-FX &amp; TEMPLATES</span>
        {:else}
          <span class="st-mono" style="font-size:10.5px; color:var(--gold); font-weight:700;">SINAL · ÁUDIO, BPM, MIDI &amp; VISÃO ML</span>
        {/if}

        {#if hiddenPanelsInTab.length > 0}
          {#each hiddenPanelsInTab as hp (hp.id)}
            <button
              type="button"
              class="mq-btn mini gold-active"
              onclick={() => workspace.setHidden(hp.id, false, currentTabKey)}
              title="Mostrar {hp.label}"
            >+ {hp.shortLabel}</button>
          {/each}
        {/if}
      </div>

      <div class="mq-row" style="gap:5px;">
        {#if !isCreateMode && stageActivated}
          <select
            class="mq-select"
            style="height:26px; max-width:190px; padding:2px 7px; font-size:10.5px;"
            aria-label="Selecionar Set ou Coleção"
            value={st?.showId || ''}
            onchange={(e) => {
              const v = (e.currentTarget as HTMLSelectElement).value;
              if (v) pickSetlistForStage(v);
            }}
          >
            <option value="">Setlist Vazio</option>
            <optgroup label="Coleções Open-Source">
              <option value="td-pointclouds">TD Point Clouds 3D (6)</option>
              <option value="physarium-v2">PHYSARIUM-v2 (10)</option>
              <option value="curadoria-hydra">Curadoria Hydra (6)</option>
              <option value="curadoria-p5">Curadoria p5.js</option>
              <option value="curadoria-shaders">Shaders Planos (4)</option>
              <option value="acervo-wiw">Acervo WiW (fxhash)</option>
              <option value="base">Catálogo Base</option>
            </optgroup>
            {#if (st?.sets || []).length > 0}
              <optgroup label="Meus Sets (UserData)">
                {#each st.sets as s (s.id)}
                  <option value={s.id}>{s.name} ({s.count})</option>
                {/each}
              </optgroup>
            {/if}
          </select>
        {/if}
        <button type="button" class="mq-btn mini gold-active" onclick={() => { saveModalInitialAction = 'overwrite'; saveModalOpen = true; }} title="Salvar cena atual">
          <MqIcon name="save" size={11} /> Salvar
        </button>
        <button type="button" class="mq-btn mini" onclick={() => { expandedModalFocus = 'catalog'; expandedModalOpen = true; }} title="Abrir Catálogo de Cenas">
          <MqIcon name="blocks" size={11} /> Catálogo
        </button>
        {#if isCreateMode}
          <button
            type="button"
            class="mq-btn mini primary"
            onclick={() => enterCreateMode({ forceBlank: true })}
            title="Zerar o canvas e começar uma nova cena limpa (0 camadas)"
          ><MqIcon name="plus" size={11} /> Nova Cena Limpa</button>
          <button
            type="button"
            class="mq-btn mini"
            onclick={() => (newSceneModalOpen = true)}
            title="Criar cena a partir de um motor pronto"
          >Templates</button>
        {:else if isStageFamilyTab}
          <button
            type="button"
            class="mq-btn mini"
            onclick={() => (stageActivated = false)}
            title="Abrir menu de escolha de Setlist"
          >Trocar Setlist</button>
          {#if deckStripMode === 'dual'}
            <button
              type="button"
              class="mq-btn mini {workspace.pgmPreviewHidden ? 'gold-active' : ''}"
              onclick={() => workspace.togglePgmPreviewHidden()}
              title="Ocultar ou mostrar preview central PGM"
            ><MqIcon name={workspace.pgmPreviewHidden ? 'eye-off' : 'eye'} size={12} /> PGM</button>
          {/if}
          <button type="button" class="mq-btn mini" onclick={() => workspace.cycleDecksScale()} title="Escala dos monitores">
            Monitores: {workspace.decksScale.toUpperCase()}
          </button>
          <button type="button" class="mq-btn mini" onclick={() => workspace.toggleDecksCollapsed()}>
            <MqIcon name={workspace.decksCollapsed ? 'down' : 'up'} size={11} /> {workspace.decksCollapsed ? 'Expandir' : 'Recolher'}
          </button>
        {/if}
        <button type="button" class="mq-btn mini {showAllMode ? 'gold-active' : ''}" onclick={() => (showAllMode = !showAllMode)}>
          <MqIcon name="blocks" size={11} /> {showAllMode ? 'Abas' : 'Ver tudo'}
        </button>
      </div>
    </nav>
  {/if}

  {#if bootError}
    <div style="padding:12px 16px; background:var(--red-bg); color:var(--red); font-family:var(--mono);">
      Erro ao inicializar o motor GPU: {bootError}
    </div>
  {/if}

  <!-- ═══ HUB INICIAL OU SELETOR DE SETLIST DO PALCO A/B ════════════════════ -->
  {#if showHubOverlay}
    <StartHub
      mode={isHomeView ? 'home' : 'stage-picker'}
      userSets={st?.sets || []}
      {lastShowId}
      {lastShowName}
      hasCreationLayers={createLayerCount > 0}
      creationSceneName={st?.deckA?.name || 'Nova Cena'}
      onStartBlankCreate={() => enterCreateMode({ forceBlank: true })}
      onStartCreateWithLayer={(kind) => enterCreateMode({ forceBlank: true, firstLayerKind: kind })}
      onPickSetlist={pickSetlistForStage}
      onStartEmptyStage={startEmptyStage}
      onUseCreationInStage={useCreationInStage}
      onOpenCatalog={() => { expandedModalFocus = 'catalog'; expandedModalOpen = true; }}
      onOpenTab={(t) => { showAllMode = false; activeTab = t; }}
    />
  {/if}

  <!-- ═══ DUAL-ENGINE / FOCUSED SINGLE-DECK MONITOR STRIP ═════════════════ -->
  <section class="mq-decks-strip mode-{deckStripMode} scale-{workspace.decksScale} {workspace.decksCollapsed ? 'is-collapsed' : ''} {workspace.pgmPreviewHidden || deckStripMode !== 'dual' ? 'pgm-hidden' : ''} {showHubOverlay ? 'is-hidden-view' : ''}">
    <!-- DECK A (SEMPRE VIVO & EDITÁVEL!) -->
    <!-- svelte-ignore a11y_click_events_have_key_events a11y_no_static_element_interactions -->
    <div class="mq-monitor-card card-deck-a {editTarget === 'A' ? 'is-editing-a' : ''}" onclick={() => send('setEditTarget', 'A')}>
      <div class="mq-monitor-head">
        <span class="mq-pill pgm"><span class="mq-led air"></span>DECK A {mixVal < 0.5 ? '· NO AR' : '· PRÉVIA'}</span>
        <span class="st-mono" style="font-size:10px; color:var(--ink); overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">
          {st?.deckA?.name || '—'}
        </span>
        <span class="mq-pill">{(st?.deckA?.engineType || '—').toUpperCase()}</span>
      </div>
      <!-- svelte-ignore a11y_no_static_element_interactions -->
      <div
        class="mq-monitor-stage"
        style={findDerivaTarget('A') && !transformMode ? 'cursor:crosshair; touch-action:none;' : ''}
        onpointerdown={(e) => handleDerivaPointer(e, 'down', 'A')}
        onpointermove={(e) => handleDerivaPointer(e, 'move', 'A')}
        onpointerup={(e) => handleDerivaPointer(e, 'up', 'A')}
        onpointerleave={(e) => handleDerivaPointer(e, 'leave', 'A')}
        onpointercancel={(e) => handleDerivaPointer(e, 'leave', 'A')}
        oncontextmenu={(e) => handleDerivaContextMenu(e, 'A')}
        onwheel={(e) => handleDerivaWheel(e, 'A')}
      >
        <canvas bind:this={deckACanvas} width="320" height="180"></canvas>
        <div class="mq-stage-tag">
          A · FX: {st?.deckA?.fx && st.deckA.fx !== 'none' ? getFxLabel(st.deckA.fx) : 'OFF'}{(st?.deckA?.layerTree?.telemetry?.totalNodes || st?.deckA?.layers?.scene?.length || 0) > 0 ? ` · ${st?.deckA?.layerTree?.telemetry?.totalNodes || st?.deckA?.layers?.scene?.length} cam` : ''}
        </div>
        {#if transformMode && selectedTreeNodeObj && transformScope === 'scene' && editTarget === 'A'}
          <MediaTransformOverlay layer={selectedTreeNodeObj} scope="scene" isLayerTree={true} onClose={() => (transformMode = false)} />
        {/if}
      </div>
    </div>

    <!-- CENTER: SAÍDA PGM + MIXER A/B -->
    <div class="mq-mixer-card">
      <div class="mq-row" style="justify-content:space-between; gap:6px;">
        <span class="st-mono" style="font-size:10px; color:var(--gold); font-weight:700; letter-spacing:0.06em; display:inline-flex; align-items:center; gap:5px;">
          <span class="mq-led on"></span>
          {deckStripMode === 'focus-a' ? 'DECK A → PGM' : deckStripMode === 'focus-b' ? 'DECK B → PGM' : 'SAÍDA PGM · MIXER A/B'}
        </span>
        <div class="mq-row" style="gap:5px;">
          {#if masterHasActiveOutput}
            <button
              type="button"
              class="mq-btn mini danger"
              onclick={() => send('masterClearAll')}
              title="Limpar Camadas Master e desligar Master FX"
            >Master ({masterGlobalCount}) <MqIcon name="close" size={10} /></button>
          {/if}
          {#if deckStripMode === 'dual'}
            <button
              type="button"
              class="mq-btn mini"
              onclick={() => workspace.togglePgmPreviewHidden()}
              title={workspace.pgmPreviewHidden ? 'Mostrar PGM' : 'Ocultar PGM'}
            ><MqIcon name={workspace.pgmPreviewHidden ? 'eye' : 'eye-off'} size={11} /> {workspace.pgmPreviewHidden ? 'PGM' : 'Ocultar'}</button>
          {/if}
          <label class="mq-row" style="font-size:10px; color:var(--muted); cursor:pointer;">
            <input type="checkbox" checked={Boolean(st?.autoAdvanceB)} onchange={(e) => send('setAutoAdvanceB', (e.currentTarget as HTMLInputElement).checked)} />
            Auto-B
          </label>
        </div>
      </div>

      <div class="mq-pgm-mini-stage">
        <div bind:this={pgmStageHost} style="width:100%; height:100%; display:flex; align-items:center; justify-content:center;">
          <canvas bind:this={pgmCanvas} width="1280" height="720"></canvas>
        </div>
        <div class="mq-stage-tag">
          PGM · A {Math.round((1 - mixVal) * 100)}% / B {Math.round(mixVal * 100)}%{st?.master?.fxEnabled ? ' · MFX' : ''}{masterGlobalCount > 0 ? ` · M:${masterGlobalCount}` : ''}
        </div>
        {#if transformMode && selectedTreeNodeObj && transformScope === 'master'}
          <MediaTransformOverlay layer={selectedTreeNodeObj} scope="master" isLayerTree={true} onClose={() => (transformMode = false)} />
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
        <button type="button" class="mq-btn {mixVal < 0.5 ? 'pgm-active' : 'pvw-active'}" style="flex:1;" onclick={() => send('autoFade', 650)} title="Auto-Fade (Espaço)">
          {mixVal < 0.5 ? 'FADE → B' : 'FADE → A'}
        </button>
        <button type="button" class="mq-btn primary" onclick={() => send('cut')} title="Corte instantâneo A/B">CUT</button>
        <button type="button" class="mq-btn" onclick={() => send('randomScene', { deck: editTarget === 'A' ? 'B' : 'A', randomMode: false })} title="Cena aleatória no deck livre"><MqIcon name="random" size={11} /> Cena</button>
        <button type="button" class="mq-btn gold-active" onclick={() => send('randomScene', { deck: editTarget === 'A' ? 'B' : 'A', randomMode: true })} title="Cena + Cue aleatório"><MqIcon name="random" size={11} /> + Cue</button>
      </div>

      <div class="mq-row" style="gap:4px; justify-content:space-between;">
        <button type="button" class="mq-btn mini" onclick={() => send('triggerFlash')}>Flash [Q]</button>
        <button type="button" class="mq-btn mini {st?.master?.invert ? 'gold-active' : ''}" onclick={() => send('setInvert', !st?.master?.invert)}>Invert [W]</button>
        <button type="button" class="mq-btn mini {st?.master?.strobe ? 'pgm-active' : ''}" onclick={() => send('setStrobe', !st?.master?.strobe)}>Strobe [E]</button>
        <button type="button" class="mq-btn mini {st?.master?.freeze ? 'pvw-active' : ''}" onclick={() => send('setFreeze', !st?.master?.freeze)}>Freeze [F]</button>
      </div>
    </div>

    <!-- DECK B -->
    <!-- svelte-ignore a11y_click_events_have_key_events a11y_no_static_element_interactions -->
    <div class="mq-monitor-card card-deck-b {editTarget === 'B' ? 'is-editing-b' : ''}" onclick={() => send('setEditTarget', 'B')}>
      <div class="mq-monitor-head">
        <span class="mq-pill pvw"><span class="mq-led {mixVal >= 0.5 ? 'air' : 'ink'}"></span>DECK B {mixVal >= 0.5 ? '· NO AR' : '· PRÉVIA'}</span>
        <span class="st-mono" style="font-size:10px; color:var(--ink); overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">
          {st?.deckB?.name || '—'}
        </span>
        <span class="mq-pill">{(st?.deckB?.engineType || '—').toUpperCase()}</span>
      </div>
      <!-- svelte-ignore a11y_no_static_element_interactions -->
      <div
        class="mq-monitor-stage"
        style={findDerivaTarget('B') && !transformMode ? 'cursor:crosshair; touch-action:none;' : ''}
        onpointerdown={(e) => handleDerivaPointer(e, 'down', 'B')}
        onpointermove={(e) => handleDerivaPointer(e, 'move', 'B')}
        onpointerup={(e) => handleDerivaPointer(e, 'up', 'B')}
        onpointerleave={(e) => handleDerivaPointer(e, 'leave', 'B')}
        onpointercancel={(e) => handleDerivaPointer(e, 'leave', 'B')}
        oncontextmenu={(e) => handleDerivaContextMenu(e, 'B')}
        onwheel={(e) => handleDerivaWheel(e, 'B')}
      >
        <canvas bind:this={pvwCanvas} width="320" height="180"></canvas>
        <div class="mq-stage-tag">
          B · FX: {st?.deckB?.fx && st.deckB.fx !== 'none' ? getFxLabel(st.deckB.fx) : 'OFF'}{(st?.deckB?.layerTree?.telemetry?.totalNodes || st?.deckB?.layers?.scene?.length || 0) > 0 ? ` · ${st?.deckB?.layerTree?.telemetry?.totalNodes || st?.deckB?.layers?.scene?.length} cam` : ''}
        </div>
        {#if transformMode && selectedTreeNodeObj && transformScope === 'scene' && editTarget === 'B'}
          <MediaTransformOverlay layer={selectedTreeNodeObj} scope="scene" isLayerTree={true} onClose={() => (transformMode = false)} />
        {/if}
      </div>
    </div>
  </section>

  <!-- ═══ 12-COLUMN MODULAR DRAGGABLE & 2D-RESIZABLE WORKSPACE ════════════ -->
  <main class="mq-workspace {activeTab === 'master' ? 'target-master' : editTarget === 'B' ? 'target-b' : 'target-a'} {showHubOverlay ? 'is-hidden-view' : ''}">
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
          <PanelShell id={p.id} idx={p.idx} label={p.label} tab={currentTabKey} containerWidth={gridWidth} keepMounted={p.id === 'create_preview'}>
            {@render renderPanelContent(p.id)}
          </PanelShell>
        {/each}
      </div>
    </div>
  </main>
</div>

<!-- ═══ SPLIT PREVIEW ALONGSIDE EXPANDED FOCUS PANEL ════════════════════════ -->
{#if focusSplitActive}
  <aside class="mq-focus-preview-pane" style="--fp-w:{workspace.focusPreviewWidthPct}vw;" aria-label="Preview em Modo Foco">
    <div class="mq-focus-preview-head">
      <div class="mq-row" style="gap:6px;">
        <span class="mq-pill pgm"><span class="mq-led air"></span>PREVIEW</span>
        <span class="st-mono" style="font-size:10px; color:var(--muted);">{st?.width || canvasBaseDims.w}×{st?.height || canvasBaseDims.h} · {st?.fps ?? 0} FPS</span>
      </div>
      <div class="mq-row" style="gap:4px;">
        {#each [38, 46, 56] as pct (pct)}
          <button
            type="button"
            class="mq-btn mini {workspace.focusPreviewWidthPct === pct ? 'gold-active' : ''}"
            onclick={() => workspace.setFocusPreviewWidthPct(pct)}
            title="Largura ({pct}%)"
          >{pct}%</button>
        {/each}
        <button
          type="button"
          class="mq-btn mini"
          onclick={() => workspace.setFocusPreviewVisible(false)}
          title="Usar 100% da tela nos controles"
        >Só Painel</button>
        <button
          type="button"
          class="mq-btn mini {projectorOpen ? 'gold-active' : 'pgm-active'}"
          onclick={() => (projectorOpen ? closeProjector() : openProjector())}
        ><MqIcon name="projector" size={11} /> {projectorOpen ? 'PGM ON' : 'Projetar'}</button>
        <button
          type="button"
          class="mq-btn mini danger"
          onclick={() => workspace.closeFocusPanel()}
          title="Sair (Esc)"
        ><MqIcon name="close" size={11} /></button>
      </div>
    </div>

    <div class="mq-focus-preview-stage">
      <div class="mq-create-frame" style="aspect-ratio:{canvasBaseDims.w} / {canvasBaseDims.h}; --ar:{(canvasBaseDims.w / Math.max(1, canvasBaseDims.h)).toFixed(5)};">
        <!-- svelte-ignore a11y_no_static_element_interactions -->
        <div
          class="mq-create-canvas-host"
          style={activeFocusDeriva && !transformMode ? (activeFocusDeriva.mouseMode === 4 ? 'cursor:move; touch-action:none;' : 'cursor:crosshair; touch-action:none;') : ''}
          bind:this={focusPreviewHost}
          onpointerdown={(e) => handleDerivaPointer(e, 'down', editTarget)}
          onpointermove={(e) => handleDerivaPointer(e, 'move', editTarget)}
          onpointerup={(e) => handleDerivaPointer(e, 'up', editTarget)}
          onpointerleave={(e) => handleDerivaPointer(e, 'leave', editTarget)}
          onpointercancel={(e) => handleDerivaPointer(e, 'leave', editTarget)}
          oncontextmenu={(e) => handleDerivaContextMenu(e, editTarget)}
          onwheel={(e) => handleDerivaWheel(e, editTarget)}
        ></div>
        {#if activeFocusDeriva && !transformMode}
          <div class="mq-deriva-hud" role="group" aria-label="Interação do Mouse no DERIVA" onpointerdown={(e) => e.stopPropagation()}>
            <button
              type="button"
              class="mq-deriva-hud-btn {activeFocusDeriva.mouseMode !== 4 ? 'active' : ''}"
              onclick={() => setDerivaQuickConfig(activeFocusDeriva, { mouseMode: 0 })}
              title="Arrastar no canvas distorce / empurra pixels"
            ><MqIcon name="push" size={11} /> Distorcer</button>
            <button
              type="button"
              class="mq-deriva-hud-btn {activeFocusDeriva.mouseMode === 4 ? 'active' : ''}"
              onclick={() => setDerivaQuickConfig(activeFocusDeriva, { mouseMode: 4 })}
              title="Arrastar no canvas move a posição da máscara · Scroll muda tamanho"
            ><MqIcon name="mask" size={11} /> Mover Máscara</button>
            <span class="mq-deriva-hud-sep" aria-hidden="true"></span>
            <button
              type="button"
              class="mq-deriva-hud-btn is-static {activeFocusDeriva.maskStatic ? 'active' : ''}"
              onclick={() => setDerivaQuickConfig(activeFocusDeriva, { maskStatic: !activeFocusDeriva.maskStatic })}
              title="Travar 100% movimento, pulsação e deformação da máscara"
            ><MqIcon name={activeFocusDeriva.maskStatic ? 'lock' : 'unlock'} size={11} /> {activeFocusDeriva.maskStatic ? 'Parada' : 'Parar'}</button>
          </div>
        {/if}
      </div>
    </div>

    <div class="mq-focus-preview-foot">
      <span>{activeDeck?.name || 'Cena'} · DECK {editTarget}</span>
      <span>{activeFocusDeriva ? 'DIR/ALT = MÁSCARA · ALT+SCROLL = ABERTURA' : 'ESC = SAIR'}</span>
    </div>
  </aside>
{/if}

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
  <ParamModPopover
    targetKey={modPopover.key}
    targetLabel={modPopover.label}
    ltNodeId={modPopover.ltNodeId || ''}
    ltScope={modPopover.ltScope || 'scene'}
    paramMeta={modPopover.paramMeta || null}
    mod={activePopoverMod}
    onClose={() => (modPopover = { ...modPopover, open: false })}
  />
{/if}

{#if newSceneModalOpen}
  <!-- svelte-ignore a11y_click_events_have_key_events a11y_no_static_element_interactions -->
  <div class="mq-newscene-backdrop" onclick={(e) => { if (e.target === e.currentTarget) newSceneModalOpen = false; }}>
    <div class="mq-newscene-card" role="dialog" aria-label="Nova Cena">
      <div class="mq-row" style="justify-content:space-between;">
        <div>
          <span class="st-mono" style="font-size:9.5px; color:var(--gold); letter-spacing:0.1em;">CRIAÇÃO</span>
          <h2 style="font-family:var(--serif); font-size:20px; font-weight:400; margin:2px 0 0;">Nova Cena</h2>
        </div>
        <button type="button" class="mq-btn mini" onclick={() => (newSceneModalOpen = false)}><MqIcon name="close" size={11} /></button>
      </div>
      <div class="mq-newscene-grid">
        <button type="button" class="mq-newscene-tpl" onclick={() => createSceneFromTemplate('media')}>
          <strong><MqIcon name="layers" size={13} /> TELA LIMPA</strong>
          <span>Camadas vazias para mídia, texto ou motores.</span>
        </button>
        <button type="button" class="mq-newscene-tpl" onclick={() => createSceneFromTemplate('hydra')}>
          <strong><MqIcon name="hydra" size={13} /> HYDRA</strong>
          <span>Síntese de vídeo modular + live code.</span>
        </button>
        <button type="button" class="mq-newscene-tpl" onclick={() => createSceneFromTemplate('physarum')}>
          <strong><MqIcon name="physarum" size={13} /> PHYSARUM-V2</strong>
          <span>Agentes autônomos em GPU.</span>
        </button>
        <button type="button" class="mq-newscene-tpl" onclick={() => createSceneFromTemplate('p5')}>
          <strong><MqIcon name="p5" size={13} /> P5.JS</strong>
          <span>Canvas generativo 2D com hot-reload.</span>
        </button>
        <button type="button" class="mq-newscene-tpl" onclick={() => createSceneFromTemplate('three')}>
          <strong><MqIcon name="three" size={13} /> THREE.JS 3D</strong>
          <span>Espaço 3D WebGL2 e nuvens de pontos.</span>
        </button>
        <button type="button" class="mq-newscene-tpl" style="border-color:rgba(223,176,106,0.45);" onclick={() => createSceneFromTemplate('deriva')}>
          <strong><MqIcon name="deriva" size={13} /> DERIVA</strong>
          <span>Deslocamento de pixels GPU + máscara.</span>
        </button>
        <button type="button" class="mq-newscene-tpl" onclick={() => createSceneFromTemplate('camera')}>
          <strong><MqIcon name="camera" size={13} /> CÂMERA + ML</strong>
          <span>Webcam UVC pronta para visão computacional.</span>
        </button>
      </div>
      <label class="mq-row" style="font-size:10.5px; color:var(--muted); cursor:pointer;">
        <input type="checkbox" bind:checked={newSceneAddToSet} />
        Adicionar ao Set ({st?.showName || 'Set'})
      </label>
    </div>
  </div>
{/if}

<ThemePopover />

<RenderExporterModal
  open={renderModalOpen}
  {runtime}
  {engineApi}
  onClose={() => (renderModalOpen = false)}
  onRecordingState={(info) => (renderRecState = info)}
/>

{#if stageBridge.toastMsg}
  <div class="mq-toast {stageBridge.toastAccent}">{stageBridge.toastMsg}</div>
{/if}
