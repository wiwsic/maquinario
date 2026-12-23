<script lang="ts">
  import { stageBridge } from '$lib/apofenia/bridge.svelte';

  let {
    selectedLayerId = null,
    selectedScope = 'scene',
    transformMode = false,
    lockedBank = null,
    onSelectLayer,
    onToggleTransform,
    onOpenMod,
    onJumpToMaster,
  }: {
    selectedLayerId?: string | null;
    selectedScope?: 'scene' | 'global';
    transformMode?: boolean;
    lockedBank?: 'scene' | 'global' | null;
    onSelectLayer?: (id: string | null, scope: 'scene' | 'global') => void;
    onToggleTransform?: () => void;
    onOpenMod?: (key: string, label: string) => void;
    onJumpToMaster?: () => void;
  } = $props();

  let st = $derived(stageBridge.state);
  let layersState = $derived(st?.layers || null);
  let sceneLayers = $derived(Array.isArray(layersState?.sceneLayers) ? layersState.sceneLayers : []);
  let globalLayers = $derived(Array.isArray(layersState?.globalLayers) ? layersState.globalLayers : []);
  let globalEnabled = $derived(layersState?.globalEnabled !== false);
  let paramMods = $derived(st?.paramMods || {});
  let cameraDevices = $derived(st?.camera?.devices || []);
  let mlEffects = $derived(Array.isArray(st?.visionML?.effects) ? st.visionML.effects : []);
  let mlModels = $derived(st?.visionML?.models || {});

  // Two explicit independent banks: Cena (belongs to active scene) vs ★ Master/Global (persists across scene changes)
  let bankState = $state<'scene' | 'global'>('scene');
  let activeBank = $derived<'scene' | 'global'>(lockedBank ?? bankState);
  let activeList = $derived(activeBank === 'global' ? globalLayers : sceneLayers);
  // Top-most (foreground) layer first, just like Photoshop/Resolume
  let displayLayers = $derived([...activeList].reverse());

  let blendModes = $derived(
    layersState?.blendModes || [
      { id: 'normal',     label: 'Normal' },
      { id: 'screen',     label: 'Screen' },
      { id: 'add',        label: 'Add (Brilho)' },
      { id: 'lighten',    label: 'Lighten' },
      { id: 'multiply',   label: 'Multiply' },
      { id: 'overlay',    label: 'Overlay' },
      { id: 'difference', label: 'Difference' },
      { id: 'exclusion',  label: 'Exclusion' },
      { id: 'hard-light', label: 'Hard Light' },
    ]
  );

  let modulateModes = $derived(
    layersState?.modulateModes || [
      { id: 'none',         label: 'Off (Só Blend)' },
      { id: 'displace',     label: 'Modulate · Warp XY' },
      { id: 'mod-scale',    label: 'Modulate · Scale' },
      { id: 'mod-rotate',   label: 'Modulate · Rotate' },
      { id: 'mod-pixelate', label: 'Modulate · Pixelate' },
      { id: 'mod-kaleid',   label: 'Modulate · Kaleid' },
      { id: 'mod-hue',      label: 'Modulate · Hue / RGB' },
      { id: 'mod-scroll',   label: 'Modulate · Scroll XY' },
      { id: 'mod-repeat',   label: 'Modulate · Repeat' },
      { id: 'mask-luma',    label: 'Máscara de Luma' },
      { id: 'key-dark',     label: 'Recorte Escuro' },
      { id: 'key-light',    label: 'Recorte Claro' },
    ]
  );

  let fitModes = $derived(
    layersState?.fitModes || [
      { id: 'cover',   label: 'Preencher (Cover)' },
      { id: 'contain', label: 'Inteiro (Contain)' },
      { id: 'stretch', label: 'Esticar (Stretch)' },
    ]
  );

  let textStyles = $derived(
    layersState?.textStyles || [
      { id: 'pelicula',   label: 'Película (Serif)' },
      { id: 'brutalist',  label: 'Editorial Bold' },
      { id: 'glitch',     label: 'Glitch (Chroma)' },
      { id: 'marquee',    label: 'Letreiro (Marquee)' },
      { id: 'outline',    label: 'Contorno (Stroke)' },
      { id: 'kinetic',    label: 'Cinético' },
      { id: 'typewriter', label: 'Terminal (Type)' },
      { id: 'stamp',      label: 'Carimbo (Stamp)' },
    ]
  );

  let textAnims = $derived(
    layersState?.textAnims || [
      { id: 'pulse',  label: 'Pulse' },
      { id: 'none',   label: 'Fixo' },
      { id: 'shake',  label: 'Shake' },
      { id: 'float',  label: 'Float' },
      { id: 'strobe', label: 'Strobe' },
    ]
  );

  let textColors = $derived(
    layersState?.textColors || [
      { id: 'white', label: 'Branco',   hex: '#f2ece2' },
      { id: 'red',   label: 'Vermelho', hex: '#d9624c' },
      { id: 'blue',  label: 'Azul',     hex: '#789cf5' },
      { id: 'gold',  label: 'Ouro',     hex: '#dfb06a' },
    ]
  );

  let textFonts = $derived(
    layersState?.textFonts || [
      { id: 'auto',             label: 'Auto (do Estilo)',          category: 'Padrão',     family: '' },
      { id: 'anton',            label: 'Anton · Poster Impacto',    category: 'Poster',     family: "'Anton', Impact, sans-serif" },
      { id: 'bebas',            label: 'Bebas Neue · Cinema',       category: 'Poster',     family: "'Bebas Neue', Impact, sans-serif" },
      { id: 'syne',             label: 'Syne · Avant-Garde',        category: 'Poster',     family: "'Syne', sans-serif" },
      { id: 'bungee-shade',     label: 'Bungee Shade · Letreiro',   category: 'Poster',     family: "'Bungee Shade', Impact, sans-serif" },
      { id: 'space-grotesk',    label: 'Space Grotesk · Neo-Club',  category: 'Poster',     family: "'Space Grotesk', sans-serif" },
      { id: 'unifraktur',       label: 'Unifraktur · Gótica Metal', category: 'Gótica',     family: "'UnifrakturMaguntia', Georgia, serif" },
      { id: 'pirata',           label: 'Pirata One · Blackletter',  category: 'Gótica',     family: "'Pirata One', Georgia, serif" },
      { id: 'metal-mania',      label: 'Metal Mania · Heavy',       category: 'Gótica',     family: "'Metal Mania', Impact, serif" },
      { id: 'permanent-marker', label: 'Permanent Marker · Punk',   category: 'Expressiva', family: "'Permanent Marker', cursive" },
      { id: 'rubik-glitch',     label: 'Rubik Glitch · Distorcida', category: 'Cyber',      family: "'Rubik Glitch', Impact, monospace" },
      { id: 'orbitron',         label: 'Orbitron · Sci-Fi HUD',     category: 'Cyber',      family: "'Orbitron', sans-serif" },
      { id: 'audiowide',        label: 'Audiowide · Techno',        category: 'Cyber',      family: "'Audiowide', sans-serif" },
      { id: 'silkscreen',       label: 'Silkscreen · Pixel 8-Bit',  category: 'Pixel',      family: "'Silkscreen', monospace" },
      { id: 'press-start',      label: 'Press Start 2P · Arcade',   category: 'Pixel',      family: "'Press Start 2P', monospace" },
      { id: 'vt323',            label: 'VT323 · CRT Fósforo',       category: 'Mono',       family: "'VT323', monospace" },
      { id: 'jetbrains',        label: 'JetBrains Mono · Código',   category: 'Mono',       family: "'JetBrains Mono', monospace" },
      { id: 'special-elite',    label: 'Special Elite · Zine',      category: 'Mono',       family: "'Special Elite', monospace" },
      { id: 'instrument-serif', label: 'Instrument Serif · Galeria',category: 'Editorial',  family: "'Instrument Serif', Georgia, serif" },
      { id: 'playfair',         label: 'Playfair Display · Clássica',category: 'Editorial', family: "'Playfair Display', Georgia, serif" },
      { id: 'cinzel',           label: 'Cinzel · Monumental',       category: 'Editorial',  family: "'Cinzel', Georgia, serif" },
      { id: 'abril',            label: 'Abril Fatface · Didone',    category: 'Editorial',  family: "'Abril Fatface', Georgia, serif" },
      { id: 'cormorant',        label: 'Cormorant · Poética',       category: 'Editorial',  family: "'Cormorant Garamond', Georgia, serif" },
    ]
  );

  let setLayerPresets = $derived(Array.isArray(layersState?.presets?.set) ? layersState.presets.set : []);
  let globalLayerPresets = $derived(Array.isArray(layersState?.presets?.global) ? layersState.presets.global : []);
  let totalLayerPresets = $derived(setLayerPresets.length + globalLayerPresets.length);
  let activeShowLabel = $derived(st?.showName || st?.showId || 'Set padrão');

  let assetImages = $derived(layersState?.assets?.images || st?.media?.assets?.images || []);
  let assetVideos = $derived(layersState?.assets?.videos || st?.media?.assets?.videos || []);
  let mediaFolders = $derived(st?.media?.assets?.mediaFolders || st?.mediaAssets?.mediaFolders || []);
  let userDataMediaDir = $derived(st?.media?.assets?.userDataMedia || st?.mediaAssets?.userDataMedia || '');
  let showFolderPathBox = $state(false);
  let folderPathDraft = $state('');
  let folderBusy = $state(false);

  async function mapMediaFolders(paths: string[]) {
    if (!paths.length) return;
    folderBusy = true;
    try {
      const r = await fetch('/api/media-folders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'add', paths }),
      });
      const data = await r.json();
      if (data?.ok) {
        stageBridge.send('mediaRefreshAssets');
        stageBridge.notify(`PASTA MAPEADA NO ACERVO (${paths.length})`, 'blue');
        folderPathDraft = '';
        showFolderPathBox = false;
      } else {
        stageBridge.notify(data?.error || 'PASTA NÃO ENCONTRADA', 'red');
      }
    } catch (err: any) {
      stageBridge.notify(`ERRO AO MAPEAR PASTA: ${err?.message || err}`, 'red');
    } finally {
      folderBusy = false;
    }
  }

  async function pickAndMapFolder() {
    const mq = (window as any).maquinarioDesktop;
    if (mq && typeof mq.pickMediaFolder === 'function') {
      const res = await mq.pickMediaFolder().catch(() => null);
      if (res?.ok && Array.isArray(res.paths) && res.paths.length > 0) {
        await mapMediaFolders(res.paths);
      }
      return;
    }
    showFolderPathBox = !showFolderPathBox;
  }

  async function removeMappedFolder(pathStr: string) {
    try {
      await fetch('/api/media-folders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'remove', path: pathStr }),
      });
      stageBridge.send('mediaRefreshAssets');
      stageBridge.notify('PASTA DESVINCULADA DO ACERVO', 'blue');
    } catch {}
  }

  function openDefaultMediaDir() {
    const mq = (window as any).maquinarioDesktop;
    if (mq && typeof mq.openMediaDir === 'function') {
      mq.openMediaDir().catch(() => {});
    } else if (userDataMediaDir) {
      stageBridge.notify(`PASTA PADRÃO: ${userDataMediaDir}`, 'blue');
    }
  }

  const FILTER_PRESETS = [
    { id: 'orig',  label: 'Original',    patch: { brightness: 1, contrast: 1, saturation: 1, hue: 0, blur: 0, sepia: 0, invert: 0 } },
    { id: 'bw',    label: 'P&B',         patch: { brightness: 1, contrast: 1.35, saturation: 0, hue: 0, blur: 0, sepia: 0, invert: 0 } },
    { id: 'hi',    label: 'Alto Contr.', patch: { brightness: 1.05, contrast: 1.9, saturation: 1.2, hue: 0, blur: 0, sepia: 0, invert: 0 } },
    { id: 'neg',   label: 'Negativo',    patch: { brightness: 1, contrast: 1.15, saturation: 0.2, hue: 0, blur: 0, sepia: 0, invert: 1 } },
    { id: 'sepia', label: 'Sépia',       patch: { brightness: 0.95, contrast: 1.15, saturation: 0.8, hue: 0, blur: 0, sepia: 0.85, invert: 0 } },
    { id: 'dream', label: 'Suave',       patch: { brightness: 1.12, contrast: 0.88, saturation: 0.75, hue: 0, blur: 3.5, sepia: 0.15, invert: 0 } },
  ];

  type DrawerType = 'mod' | 'transform' | 'filters' | 'text' | 'camera' | 'ml' | null;

  function mlEffectFor(id: string) {
    return mlEffects.find((e: any) => e.id === id) || null;
  }

  function mlModelLabel(status: string | undefined) {
    if (status === 'ok') return '✅ ATIVO';
    if (status === 'loading') return '⏳ Carregando…';
    if (status === 'err') return '✕ Erro';
    return '○ Sob demanda';
  }

  let fileInputEl = $state<HTMLInputElement | null>(null);
  let showAssets = $state(false);
  let showSavedPresets = $state(false);
  let savePresetName = $state('');
  let savePresetScope = $state<'set' | 'global'>('set');
  let presetFilterScope = $state<'all' | 'set' | 'global'>('all');
  let assetFilter = $state<'all' | 'gif' | 'video' | 'image'>('all');
  let assetSearch = $state('');
  let showUrlBox = $state(false);
  let urlDraft = $state('');
  let uploading = $state(false);
  let dragOver = $state(false);
  let drawerMode = $state<Record<string, DrawerType>>({});
  let promoteNotice = $state<string>('');
  let promoteNoticeTimer: ReturnType<typeof setTimeout> | null = null;

  let visibleLayerPresets = $derived.by(() => {
    const taggedSet = setLayerPresets.map((p: any) => ({ ...p, scope: 'set' as const }));
    const taggedGlobal = globalLayerPresets.map((p: any) => ({ ...p, scope: 'global' as const }));
    if (presetFilterScope === 'set') return taggedSet;
    if (presetFilterScope === 'global') return taggedGlobal;
    return [...taggedSet, ...taggedGlobal];
  });

  function saveCurrentLayersAsPreset() {
    if (!activeList.length) return;
    const nm = savePresetName.trim() || activeList[0]?.name || `Camadas ${totalLayerPresets + 1}`;
    stageBridge.send('layerPresetSave', {
      name: nm,
      scope: savePresetScope,
      bank: activeBank,
    });
    savePresetName = '';
    showSavedPresets = true;
  }

  function applySavedPreset(preset: any, mode: 'replace' | 'append') {
    stageBridge.send('layerPresetApply', {
      id: preset.id,
      scope: preset.scope,
      bank: activeBank,
      mode,
    });
  }

  function overwriteSavedPreset(preset: any) {
    if (!activeList.length) return;
    stageBridge.send('layerPresetSave', {
      id: preset.id,
      name: preset.name,
      scope: preset.scope,
      bank: activeBank,
    });
  }

  function deleteSavedPreset(preset: any) {
    stageBridge.send('layerPresetDelete', {
      id: preset.id,
      scope: preset.scope,
    });
  }

  function summarizePresetLayers(layers: any[]): string {
    if (!Array.isArray(layers) || !layers.length) return 'vazio';
    const kinds = Array.from(new Set(layers.map((l: any) => kindBadge(l.kind)))).slice(0, 3).join('+');
    return `${layers.length} cam · ${kinds}`;
  }

  function cycleLayerFont(lyr: any, delta: number) {
    const idx = Math.max(0, textFonts.findIndex((f: any) => f.id === (lyr.textFont || 'auto')));
    const next = textFonts[(idx + delta + textFonts.length) % textFonts.length];
    if (next) updateLayer(lyr.id, { textFont: next.id });
  }

  function fontSpecFor(fontId: string) {
    return textFonts.find((f: any) => f.id === (fontId || 'auto')) || textFonts[0];
  }

  let filteredAssets = $derived.by(() => {
    const norm = (a: any, defKind: 'image' | 'video') => {
      if (typeof a === 'string') {
        let name = a.split('/').pop() || 'midia';
        try { name = decodeURIComponent(name); } catch {}
        return { name, src: a, kind: defKind === 'video' ? 'video' : (/\.gif$/i.test(name) ? 'gif' : 'image') };
      }
      const name = String(a?.name || (a?.src ? String(a.src).split('/').pop() : 'midia'));
      const kind = a?.kind || (defKind === 'video' ? 'video' : (/\.gif$/i.test(name) ? 'gif' : 'image'));
      return { ...a, name, kind };
    };
    const all = [
      ...assetImages.map((a: any) => norm(a, 'image')),
      ...assetVideos.map((a: any) => norm(a, 'video')),
    ];
    const q = assetSearch.trim().toLowerCase();
    return all.filter((a: any) => {
      if (assetFilter !== 'all' && a.kind !== assetFilter) return false;
      if (q && !(a.name || '').toLowerCase().includes(q)) return false;
      return true;
    });
  });

  function switchBank(bank: 'scene' | 'global') {
    if (lockedBank) {
      if (bank === 'global' && onJumpToMaster) onJumpToMaster();
      return;
    }
    bankState = bank;
    const list = bank === 'global' ? globalLayers : sceneLayers;
    if (list.length > 0) {
      onSelectLayer?.(list[list.length - 1].id, bank);
    }
  }

  function showPromoteFeedback(msg: string) {
    promoteNotice = msg;
    if (promoteNoticeTimer) clearTimeout(promoteNoticeTimer);
    promoteNoticeTimer = setTimeout(() => { promoteNotice = ''; }, 7000);
  }

  function promoteGroupToGlobal(replace: boolean) {
    if (!sceneLayers.length) return;
    stageBridge.send('layersPromoteToGlobal', { replace });
    showPromoteFeedback(
      replace
        ? `Composição (${sceneLayers.length} cam.) agora está em ★ Global (NO AR). Ela permanece fixa ao trocar de cena!`
        : `+${sceneLayers.length} cam. somada(s) ao banco ★ Global (NO AR).`
    );
  }

  function promoteSingleToGlobal(lyr: any) {
    stageBridge.send('layersPromoteToGlobal', { layerId: lyr.id, replace: false });
    showPromoteFeedback(`"${lyr.name || 'Camada'}" copiada para ★ Global (NO AR).`);
  }

  function toggleDrawer(id: string, mode: Exclude<DrawerType, null>) {
    const cur = drawerMode[id] || null;
    drawerMode = { ...drawerMode, [id]: cur === mode ? null : mode };
    onSelectLayer?.(id, activeBank);
  }

  function hasActiveFilters(l: any): boolean {
    return (
      Math.abs((l.brightness ?? 1) - 1) > 0.01 ||
      Math.abs((l.contrast ?? 1) - 1) > 0.01 ||
      Math.abs((l.saturation ?? 1) - 1) > 0.01 ||
      Math.abs(l.hue ?? 0) > 0.5 ||
      (l.blur ?? 0) > 0.05 ||
      (l.sepia ?? 0) > 0.01 ||
      (l.invert ?? 0) > 0.01
    );
  }

  function hasActiveModulation(l: any): boolean {
    return Boolean(l.modulateMode && l.modulateMode !== 'none');
  }

  function isParamModded(layerId: string, field: string): boolean {
    const m = paramMods[`layer:${layerId}:${field}`];
    return Boolean(m && m.source);
  }

  function kindBadge(kind: string): string {
    if (kind === 'video') return 'VID';
    if (kind === 'gif') return 'GIF';
    if (kind === 'camera') return 'CAM';
    if (kind === 'text') return 'TXT';
    return 'IMG';
  }

  function detectKind(name: string, mime = ''): 'video' | 'gif' | 'image' {
    const m = mime.toLowerCase();
    const s = name.toLowerCase().split('?')[0];
    if (m.startsWith('video/') || /\.(mp4|webm|mov|m4v|ogv)$/.test(s)) return 'video';
    if (m === 'image/gif' || /\.gif$/.test(s)) return 'gif';
    return 'image';
  }

  function sendAddLayer(layer: Record<string, any>) {
    stageBridge.send('layerAdd', { layer, scope: activeBank });
    if (activeBank === 'global' && !globalEnabled) {
      stageBridge.send('layersSetGlobalEnabled', true);
    }
  }

  async function addFiles(fileList: FileList | File[]) {
    const files = Array.from(fileList || []);
    if (!files.length) return;
    uploading = true;
    try {
      for (const file of files) {
        const kind = detectKind(file.name, file.type);
        let src = '';
        let name = file.name;
        try {
          const res = await fetch('/api/media/upload', {
            method: 'POST',
            headers: {
              'Content-Type': file.type || 'application/octet-stream',
              'X-File-Name': encodeURIComponent(file.name),
            },
            body: file,
          });
          if (res.ok) {
            const data = await res.json();
            if (data?.ok && data.src) {
              src = data.src;
              name = data.name || file.name;
            }
          }
        } catch {}
        if (!src) src = URL.createObjectURL(file);
        sendAddLayer({
          name,
          kind,
          src,
          stage: 'pre',
          blendMode: kind === 'gif' ? 'normal' : 'screen',
          fit: kind === 'gif' ? 'contain' : 'cover',
        });
      }
      stageBridge.send('mediaRefreshAssets');
    } finally {
      uploading = false;
    }
  }

  function onFileInputChange(e: Event) {
    const inp = e.currentTarget as HTMLInputElement;
    if (inp.files && inp.files.length) {
      addFiles(inp.files);
      inp.value = '';
    }
  }

  function addFromUrl() {
    const u = urlDraft.trim();
    if (!u) return;
    const cleanName = decodeURIComponent(u.split('/').pop()?.split('?')[0] || 'Mídia URL');
    const kind = detectKind(u);
    sendAddLayer({
      name: cleanName,
      kind,
      src: u,
      stage: 'pre',
      blendMode: kind === 'gif' ? 'normal' : 'screen',
      fit: kind === 'gif' ? 'contain' : 'cover',
    });
    urlDraft = '';
    showUrlBox = false;
  }

  function addFromAsset(item: { name: string; src: string; kind: string }) {
    const isGif = item.kind === 'gif';
    sendAddLayer({
      name: item.name,
      kind: item.kind,
      src: item.src,
      stage: 'pre',
      blendMode: isGif ? 'normal' : 'screen',
      fit: isGif ? 'contain' : 'cover',
      scale: isGif ? 0.65 : 1,
    });
  }

  function addCameraLayer() {
    const id = `lyr_cam_${Date.now().toString(36)}`;
    stageBridge.send('cameraRefreshDevices');
    sendAddLayer({
      id,
      name: 'Câmera ao Vivo',
      kind: 'camera',
      stage: 'pre',
      blendMode: 'screen',
      opacity: 0.9,
      fit: 'cover',
      flipX: false,
    });
    drawerMode = { ...drawerMode, [id]: 'camera' };
    onSelectLayer?.(id, activeBank);
  }

  function addTextLayer() {
    const id = `lyr_txt_${Date.now().toString(36)}`;
    sendAddLayer({
      id,
      name: 'Texto',
      kind: 'text',
      stage: 'post',
      blendMode: 'normal',
      text: 'APOFENIA',
      textStyle: 'pelicula',
      textAnim: 'pulse',
      textColor: 'white',
      textSize: 1.0,
      textTracking: 0.08,
      textAudioReactive: true,
    });
    drawerMode = { ...drawerMode, [id]: 'text' };
    onSelectLayer?.(id, activeBank);
  }

  function updateLayer(id: string, patch: Record<string, any>) {
    stageBridge.send('layerUpdate', { id, patch, scope: activeBank });
  }
</script>

<!-- svelte-ignore a11y_no_static_element_interactions -->
<div
  class="layers-wrap"
  class:is-drag-over={dragOver}
  ondragover={(e) => {
    if (e.dataTransfer?.types?.includes('Files')) {
      e.preventDefault();
      dragOver = true;
    }
  }}
  ondragleave={() => { dragOver = false; }}
  ondrop={(e) => {
    dragOver = false;
    if (e.dataTransfer?.files?.length) {
      e.preventDefault();
      addFiles(e.dataTransfer.files);
    }
  }}
>
  <input
    bind:this={fileInputEl}
    type="file"
    accept="video/*,image/*,.gif"
    multiple
    style="display:none"
    onchange={onFileInputChange}
  />

  <!-- Explicit Bank Header: Locked Mode (Cena OR ★ Master) or Combined Two-Bank Switcher -->
  <div class="bank-bar">
    {#if lockedBank === 'scene'}
      <div class="bank-tabs" role="status" aria-label="Banco de Camadas da Cena">
        <span class="bank-tab active" style="cursor:default">Camadas da Cena <span class="tab-cnt">{sceneLayers.length}</span></span>
      </div>
      {#if onJumpToMaster}
        <button
          type="button"
          class="st-btn mini-btn global-power {globalEnabled && globalLayers.length > 0 ? 'is-on' : ''}"
          onclick={onJumpToMaster}
          title="Abrir a aba ★ Master para gerenciar camadas persistentes (logos, nomes de banda, templates)"
        >★ Master: {globalLayers.length} cam. {globalEnabled && globalLayers.length > 0 ? '· NO AR' : ''} →</button>
      {/if}
    {:else if lockedBank === 'global'}
      <div class="bank-tabs" role="status" aria-label="Banco de Camadas do Master">
        <span class="bank-tab is-global active" style="cursor:default">★ Camadas Master <span class="tab-cnt">{globalLayers.length}</span></span>
      </div>
      <button
        type="button"
        class="st-btn mini-btn global-power {globalEnabled && globalLayers.length > 0 ? 'is-on' : ''}"
        onclick={() => stageBridge.send('layersSetGlobalEnabled', !globalEnabled)}
        title={globalEnabled
          ? 'Camadas do Master ATIVAS sobre todas as cenas — clique para pausar sem apagar'
          : 'Camadas do Master PAUSADAS (fora do ar) — clique para ligar sobre todas as cenas'}
      >★ Camadas: {globalEnabled ? 'NO AR' : 'PAUSADO'}</button>
    {:else}
      <div class="bank-tabs" role="tablist" aria-label="Banco de Camadas">
        <button
          type="button"
          role="tab"
          aria-selected={activeBank === 'scene'}
          class="bank-tab {activeBank === 'scene' ? 'active' : ''}"
          onclick={() => switchBank('scene')}
          title="Camadas exclusivas da cena ativa (salvas dentro desta cena)"
        >Cena <span class="tab-cnt">{sceneLayers.length}</span></button>
        <button
          type="button"
          role="tab"
          aria-selected={activeBank === 'global'}
          class="bank-tab is-global {activeBank === 'global' ? 'active' : ''}"
          onclick={() => switchBank('global')}
          title="Banco independente de camadas que permanecem ativas ao trocar de cena"
        >★ Master <span class="tab-cnt">{globalLayers.length}</span></button>
      </div>

      <button
        type="button"
        class="st-btn mini-btn global-power {globalEnabled && globalLayers.length > 0 ? 'is-on' : ''}"
        onclick={() => stageBridge.send('layersSetGlobalEnabled', !globalEnabled)}
        title={globalEnabled
          ? 'Banco ★ Master ATIVO sobre todas as cenas — clique para pausar sem apagar as camadas'
          : 'Banco ★ Master PAUSADO (fora do ar) — clique para ativar em todas as cenas'}
      >★ Master: {globalEnabled ? 'NO AR' : 'PAUSADO'}</button>
    {/if}
  </div>

  <!-- Clear contextual feedback banner for Cena <-> Master flow -->
  {#if promoteNotice}
    <div class="promote-notice">
      <span>★ {promoteNotice}</span>
      <div style="display:flex;gap:4px;flex-shrink:0">
        {#if activeBank === 'scene'}
          <button type="button" class="st-btn mini-btn" onclick={() => switchBank('global')}>Abrir ★ Master →</button>
        {/if}
        <button type="button" class="st-btn mini-x" onclick={() => { promoteNotice = ''; }}>✕</button>
      </div>
    </div>
  {/if}

  {#if activeBank === 'global'}
    <div class="global-status-bar {globalEnabled && globalLayers.length > 0 ? 'is-live' : ''}">
      <div class="global-status-copy">
        {#if globalLayers.length === 0}
          <strong>Banco ★ Global vazio</strong> — camadas daqui ficam fixas sobre qualquer troca de cena.
        {:else if globalEnabled}
          <strong>● NO AR EM TODAS AS CENAS</strong> — estas {globalLayers.length} camada(s) seguem ativas ao trocar de cena.
        {:else}
          <strong>○ PAUSADO (FORA DO AR)</strong> — {globalLayers.length} camada(s) guardada(s). Clique em Ativar para exibir.
        {/if}
      </div>
      <div class="global-status-acts">
        {#if globalLayers.length > 0 && !globalEnabled}
          <button type="button" class="st-btn mini-btn primary" onclick={() => stageBridge.send('layersSetGlobalEnabled', true)}>Ativar</button>
        {/if}
        {#if sceneLayers.length > 0}
          <button
            type="button"
            class="st-btn mini-btn promote-btn"
            onclick={() => promoteGroupToGlobal(true)}
            title="Trazer todas as camadas da cena ativa para este banco ★ Global e ativar NO AR"
          >↓ Trazer da Cena ({sceneLayers.length})</button>
        {/if}
      </div>
    </div>
  {/if}

  <!-- Quick-Add Bar (adds directly into active tab: Cena or ★ Global) -->
  <div class="layers-add-bar">
    <button
      type="button"
      class="st-btn primary mini-btn"
      disabled={uploading}
      onclick={() => fileInputEl?.click()}
      title="Carregar Vídeo, Imagem ou GIF do computador"
    >{uploading ? 'Enviando…' : '+ Arquivo'}</button>
    <button
      type="button"
      class="st-btn mini-btn {showAssets ? 'active' : ''}"
      onclick={() => { showAssets = !showAssets; if (showAssets) stageBridge.send('mediaRefreshAssets'); }}
      title="Abrir galeria com preview visual de GIFs transparentes, imagens e vídeos"
    >🖼 Acervo ({assetVideos.length + assetImages.length})</button>
    <button
      type="button"
      class="st-btn mini-btn"
      onclick={addCameraLayer}
      title="Adicionar Câmera ao Vivo (UVC) como camada com Blend, Warp/Modulate e Luma Key"
    >+ Câmera</button>
    <button
      type="button"
      class="st-btn mini-btn"
      onclick={addTextLayer}
      title="Adicionar camada de Tipografia Reativa (Pós-FX por padrão)"
    >+ Texto</button>
    <button
      type="button"
      class="st-btn mini-btn {showSavedPresets ? 'active has-fx-dot' : ''}"
      onclick={() => { showSavedPresets = !showSavedPresets; }}
      title="Salvar ou carregar composições de camadas (no Set atual ou Global p/ todos os Sets)"
    >💾 Salvas ({totalLayerPresets})</button>
    <button
      type="button"
      class="st-btn mini-btn {showUrlBox ? 'active' : ''}"
      onclick={() => { showUrlBox = !showUrlBox; }}
      title="Adicionar mídia por URL externa"
    >🔗</button>
  </div>

  {#if showSavedPresets}
    <div class="layer-presets-box">
      <div class="layer-presets-hdr">
        <span class="fx-params-title">Camadas Salvas · No Set &amp; ★ Global</span>
        <div class="asset-filter-row">
          <button
            type="button"
            class="flt-chip {presetFilterScope === 'all' ? 'active' : ''}"
            onclick={() => { presetFilterScope = 'all'; }}
          >Todas ({totalLayerPresets})</button>
          <button
            type="button"
            class="flt-chip {presetFilterScope === 'set' ? 'active' : ''}"
            onclick={() => { presetFilterScope = 'set'; }}
          >No Set ({setLayerPresets.length})</button>
          <button
            type="button"
            class="flt-chip {presetFilterScope === 'global' ? 'active' : ''}"
            onclick={() => { presetFilterScope = 'global'; }}
          >★ Global ({globalLayerPresets.length})</button>
        </div>
      </div>

      <div class="layer-preset-save-row">
        <input
          class="st-input"
          style="flex:1; min-width:110px"
          placeholder={activeList.length ? 'Nome p/ salvar estas camadas (ex.: Nome Banda)…' : 'Adicione camadas abaixo para salvar'}
          bind:value={savePresetName}
          disabled={!activeList.length}
          onkeydown={(e) => { if (e.key === 'Enter') saveCurrentLayersAsPreset(); }}
        />
        <div class="lp-scope-toggle" role="group" aria-label="Destino do salvamento">
          <button
            type="button"
            class="lp-scope-btn {savePresetScope === 'set' ? 'active' : ''}"
            onclick={() => { savePresetScope = 'set'; }}
            title="Salva dentro do Set atual ({activeShowLabel})"
          >No Set</button>
          <button
            type="button"
            class="lp-scope-btn is-global {savePresetScope === 'global' ? 'active' : ''}"
            onclick={() => { savePresetScope = 'global'; }}
            title="Salva globalmente — disponível em TODOS os Sets"
          >★ Global</button>
        </div>
        <button
          type="button"
          class="st-btn primary mini-btn"
          disabled={!activeList.length}
          onclick={saveCurrentLayersAsPreset}
          title="Salvar as {activeList.length} camada(s) atuais em {savePresetScope === 'global' ? '★ Global (todos os sets)' : activeShowLabel}"
        >Salvar</button>
      </div>

      {#if visibleLayerPresets.length > 0}
        <div class="lp-list">
          {#each visibleLayerPresets as pr (`${pr.scope}:${pr.id}`)}
            <div class="lp-row {pr.scope === 'global' ? 'is-global' : ''}">
              <span class="lp-badge {pr.scope === 'global' ? 'is-global' : ''}">
                {pr.scope === 'global' ? '★ GLOBAL' : 'SET'}
              </span>
              <div class="lp-info">
                <strong class="lp-name" title={pr.name}>{pr.name}</strong>
                <span class="lp-meta">{summarizePresetLayers(pr.layers)}</span>
              </div>
              <div class="lp-acts">
                <button
                  type="button"
                  class="st-btn primary mini-btn"
                  onclick={() => applySavedPreset(pr, 'replace')}
                  title="Carregar estas camadas em {activeBank === 'global' ? '★ Master' : 'Cena'} (substitui as atuais)"
                >▶ Usar</button>
                <button
                  type="button"
                  class="st-btn mini-btn"
                  onclick={() => applySavedPreset(pr, 'append')}
                  title="Somar estas camadas por cima das atuais"
                >+ Somar</button>
                <button
                  type="button"
                  class="st-btn mini-x"
                  disabled={!activeList.length}
                  onclick={() => overwriteSavedPreset(pr)}
                  title="Atualizar este preset com as camadas atuais"
                >↻</button>
                <button
                  type="button"
                  class="st-btn danger mini-x"
                  onclick={() => deleteSavedPreset(pr)}
                  title="Excluir preset salvo"
                >✕</button>
              </div>
            </div>
          {/each}
        </div>
      {:else}
        <div class="lp-empty">
          Nenhum preset salvo {presetFilterScope === 'set' ? `neste Set (${activeShowLabel})` : presetFilterScope === 'global' ? 'em ★ Global' : 'ainda'}. Monte suas camadas e clique em <strong>Salvar</strong> acima.
        </div>
      {/if}
    </div>
  {/if}

  {#if showUrlBox}
    <div class="st-row">
      <input
        class="st-input"
        style="flex:1"
        placeholder="https://… (.mp4, .webm, .gif, .png, .jpg)"
        bind:value={urlDraft}
        onkeydown={(e) => { if (e.key === 'Enter') addFromUrl(); }}
      />
      <button type="button" class="st-btn primary mini-btn" onclick={addFromUrl}>Add</button>
    </div>
  {/if}

  <!-- Visual Thumbnail Gallery for Acervo (/images & /videos) -->
  {#if showAssets}
    <div class="media-assets-box">
      <div class="media-assets-hdr">
        <span class="fx-params-title">Acervo · Clique p/ adicionar em {activeBank === 'global' ? '★ Global' : 'Cena'}</span>
        <div class="asset-filter-row">
          <button
            type="button"
            class="flt-chip active"
            disabled={folderBusy}
            onclick={pickAndMapFolder}
            title="Mapear qualquer pasta de Imagens, GIFs e Vídeos do seu PC (lê subpastas sem copiar arquivos!)"
          >📁 Mapear Pasta…</button>
          <button
            type="button"
            class="flt-chip"
            onclick={openDefaultMediaDir}
            title="Abrir pasta padrão de mídia ({userDataMediaDir || 'Documents/Maquinario/media'})"
          >📂 Pasta Media</button>
          {#each [
            { id: 'all', label: 'Todos' },
            { id: 'gif', label: 'GIFs' },
            { id: 'video', label: 'Vídeos' },
            { id: 'image', label: 'Img' },
          ] as f}
            <button
              type="button"
              class="flt-chip {assetFilter === f.id ? 'active' : ''}"
              onclick={() => { assetFilter = f.id as any; }}
            >{f.label}</button>
          {/each}
          <button
            type="button"
            class="st-btn mini-x"
            onclick={() => stageBridge.send('mediaRefreshAssets')}
            title="Recarregar pastas"
          >↻</button>
        </div>
      </div>
      {#if showFolderPathBox}
        <div class="media-url-row" style="margin-bottom:5px;">
          <input
            class="st-input"
            placeholder="Caminho da pasta (ex.: D:\\Acervo\\Gifs ou /root/github/vjset-pelicula/images)…"
            bind:value={folderPathDraft}
            onkeydown={(e) => { if (e.key === 'Enter' && folderPathDraft.trim()) mapMediaFolders([folderPathDraft.trim()]); }}
          />
          <button
            type="button"
            class="st-btn primary mini-btn"
            disabled={folderBusy || !folderPathDraft.trim()}
            onclick={() => mapMediaFolders([folderPathDraft.trim()])}
          >Vincular</button>
        </div>
      {/if}
      {#if mediaFolders.length > 0}
        <div class="asset-filter-row" style="margin-bottom:4px; flex-wrap:wrap; gap:4px;">
          {#each mediaFolders as mf (mf.path)}
            <span class="flt-chip" title={mf.path} style="display:inline-flex; align-items:center; gap:4px;">
              📁 {mf.name} ({mf.count})
              <button
                type="button"
                style="background:none; border:none; color:var(--red); cursor:pointer; padding:0 2px; font-weight:700;"
                onclick={() => removeMappedFolder(mf.path)}
                title="Desvincular pasta {mf.path}"
              >×</button>
            </span>
          {/each}
        </div>
      {/if}
      <input
        class="st-input asset-search"
        placeholder="Filtrar acervo (ex.: esqueleto, mickey, caverna, mp4)…"
        bind:value={assetSearch}
      />
      {#if filteredAssets.length > 0}
        <div class="asset-thumb-grid">
          {#each filteredAssets as item (item.src)}
            <button
              type="button"
              class="asset-thumb-card kind-{item.kind}"
              onclick={() => addFromAsset(item)}
              title="Adicionar {item.name} em {activeBank === 'global' ? '★ Global' : 'Cena'}"
            >
              <div class="thumb-stage">
                {#if item.kind === 'video'}
                  <video
                    src={`${item.src}#t=0.4`}
                    muted
                    playsinline
                    loop
                    preload="metadata"
                    class="thumb-media"
                    onmouseenter={(e) => { (e.currentTarget as HTMLVideoElement).play().catch(() => {}); }}
                    onmouseleave={(e) => { (e.currentTarget as HTMLVideoElement).pause(); }}
                  ></video>
                {:else}
                  <img src={item.src} alt={item.name} loading="lazy" class="thumb-media" />
                {/if}
                <span class="thumb-badge kind-{item.kind}">{kindBadge(item.kind)}</span>
              </div>
              <span class="thumb-name">{item.name}</span>
            </button>
          {/each}
        </div>
      {:else}
        <div class="st-muted" style="font-size:11px">Nenhum item neste filtro. Arraste arquivos ou clique em "+ Arquivo".</div>
      {/if}
    </div>
  {/if}

  <!-- Stack Header + Unmistakable Promote Comp -> ★ Global Strip -->
  {#if displayLayers.length > 0}
    {#if activeBank === 'scene'}
      <div class="scene-promote-strip">
        <div class="promote-copy">
          <span class="st-mono" style="font-size:10px;color:var(--gold);font-weight:700">FIXAR ENTRE CENAS?</span>
          <span class="st-muted" style="font-size:10.5px">Copia estas {sceneLayers.length} cam. para ★ Global e liga NO AR (mantém na cena).</span>
        </div>
        <div style="display:flex;gap:4px;flex-shrink:0">
          <button
            type="button"
            class="st-btn mini-btn promote-cta"
            onclick={() => promoteGroupToGlobal(true)}
            title="Transformar esta composição de camadas na composição ★ Global ativa (substitui o banco Global anterior e liga NO AR)"
          >★ Tornar Comp. Global</button>
          {#if globalLayers.length > 0}
            <button
              type="button"
              class="st-btn mini-btn promote-btn"
              onclick={() => promoteGroupToGlobal(false)}
              title="Somar estas camadas por cima das camadas que já estão em ★ Global"
            >+ Somar</button>
          {/if}
        </div>
      </div>
    {/if}

    <div class="layer-stack-hdr">
      <span class="st-mono st-muted" style="font-size:10px">
        {activeBank === 'global' ? '★ GLOBAL' : 'CENA'} ({activeList.length}) · TOPO → FUNDO
      </span>
      <div style="display:flex;align-items:center;gap:4px;flex-wrap:wrap">
        {#if onToggleTransform}
          <button
            type="button"
            class="st-btn mini-btn {transformMode ? 'active' : ''}"
            onclick={onToggleTransform}
            title="Mostrar/ocultar alças de mover, escalar e girar direto sobre o Monitor"
          >✥ Preview {transformMode ? 'ON' : 'OFF'}</button>
        {/if}
        <button
          type="button"
          class="st-btn mini-btn"
          onclick={() => { showSavedPresets = true; savePresetScope = activeBank === 'global' ? 'global' : 'set'; }}
          title="Salvar estas camadas no Set atual ou em ★ Global"
        >💾 Salvar</button>
        <button
          type="button"
          class="st-btn danger mini-btn"
          onclick={() => stageBridge.send('layerClear', { scope: activeBank })}
          title="Remover todas as camadas desta aba ({activeBank === 'global' ? 'Global' : 'Cena'})"
        >Limpar</button>
      </div>
    </div>

    <div class="layer-list">
      {#each displayLayers as lyr, di (lyr.id)}
        {@const isTop = di === 0}
        {@const isBottom = di === displayLayers.length - 1}
        {@const curDrawer = drawerMode[lyr.id] || null}
        {@const isSelected = selectedLayerId === lyr.id && selectedScope === activeBank}
        {@const filtered = hasActiveFilters(lyr)}
        {@const modded = hasActiveModulation(lyr)}
        <!-- svelte-ignore a11y_click_events_have_key_events a11y_no_static_element_interactions -->
        <div
          class="layer-card {!lyr.visible ? 'is-hidden' : ''} {isSelected ? 'is-selected' : ''} {activeBank === 'global' ? 'is-global-card' : ''}"
          onclick={() => onSelectLayer?.(lyr.id, activeBank)}
        >
          <div class="layer-top">
            <span class="lyr-kind kind-{lyr.kind}">{kindBadge(lyr.kind)}</span>
            <span class="lyr-name" title={lyr.kind === 'text' ? lyr.text : lyr.src}>
              {lyr.kind === 'text' ? (lyr.text || lyr.name || 'Texto') : lyr.name}
            </span>
            {#if lyr.kind === 'camera'}
              <span
                class="cam-status-pill {lyr.ready ? 'is-ready' : /erro/i.test(lyr.status || '') ? 'is-err' : ''}"
                title={lyr.status || 'aguardando câmera'}
              >{lyr.ready ? '● Live' : /erro/i.test(lyr.status || '') ? '⚠ Erro' : 'Abrindo…'}</span>
            {/if}
            <div class="lyr-acts" onclick={(e) => e.stopPropagation()}>
              <button
                type="button"
                class="stage-pill {lyr.stage === 'post' ? 'is-post' : 'is-pre'}"
                onclick={() => updateLayer(lyr.id, { stage: lyr.stage === 'post' ? 'pre' : 'post' })}
                title={lyr.stage === 'post'
                  ? 'Pós-FX: renderizada LIMPA por cima do Post-FX da cena e do Master — clique para mover para Pré-FX'
                  : 'Pré-FX: passa pelos shaders de Post-FX da cena e do Master — clique para mover para Pós-FX (limpa)'}
              >{lyr.stage === 'post' ? 'Pós-FX' : 'Pré-FX'}</button>
              <button
                type="button"
                class="st-btn mini-x {lyr.visible ? 'active' : ''}"
                onclick={() => updateLayer(lyr.id, { visible: !lyr.visible })}
                title={lyr.visible ? 'Ocultar camada' : 'Mostrar camada'}
              >{lyr.visible ? '👁' : '◌'}</button>
              {#if lyr.kind === 'video' || lyr.kind === 'gif'}
                <button
                  type="button"
                  class="st-btn mini-x {lyr.playing ? 'active' : ''}"
                  onclick={() => updateLayer(lyr.id, { playing: !lyr.playing })}
                  title={lyr.playing ? 'Pausar' : 'Reproduzir'}
                >{lyr.playing ? '⏸' : '▶'}</button>
              {/if}
              {#if activeBank === 'scene'}
                <button
                  type="button"
                  class="st-btn mini-x"
                  onclick={() => promoteSingleToGlobal(lyr)}
                  title="Copiar só esta camada para o banco ★ Global"
                >+★</button>
              {/if}
              <button
                type="button"
                class="st-btn mini-x"
                disabled={isTop}
                onclick={() => stageBridge.send('layerMove', { id: lyr.id, delta: 1, scope: activeBank })}
                title="Trazer camada para frente"
              >▲</button>
              <button
                type="button"
                class="st-btn mini-x"
                disabled={isBottom}
                onclick={() => stageBridge.send('layerMove', { id: lyr.id, delta: -1, scope: activeBank })}
                title="Enviar camada para trás"
              >▼</button>
              <button
                type="button"
                class="st-btn mini-x"
                onclick={() => stageBridge.send('layerDuplicate', { id: lyr.id, scope: activeBank })}
                title="Duplicar camada"
              >⎘</button>
              <button
                type="button"
                class="st-btn danger mini-x"
                onclick={() => stageBridge.send('layerRemove', { id: lyr.id, scope: activeBank })}
                title="Remover camada"
              >✕</button>
            </div>
          </div>

          <!-- Always visible: Click-to-Modulate Opacity + Blend Mode + Drawers -->
          <div class="layer-quick" onclick={(e) => e.stopPropagation()}>
            <button
              type="button"
              class="mod-lbl {isParamModded(lyr.id, 'opacity') ? 'is-modded' : ''}"
              onclick={() => onOpenMod?.(`layer:${lyr.id}:opacity`, `${lyr.name} · Opacidade`)}
              title="Clique para conectar Opacidade ao Áudio / BPM / LFO"
            >Opac.{isParamModded(lyr.id, 'opacity') ? ' ⚡' : ''}</button>
            <input
              type="range"
              class="st-range"
              min="0"
              max="1"
              step="0.01"
              value={lyr.opacity}
              oninput={(e) => updateLayer(lyr.id, { opacity: parseFloat((e.currentTarget as HTMLInputElement).value) })}
              style="flex:1"
            />
            <span class="st-mono st-muted" style="width:28px;text-align:right;font-size:10px">{Math.round(lyr.opacity * 100)}%</span>
            <select
              class="st-select lyr-blend"
              value={lyr.blendMode}
              onchange={(e) => updateLayer(lyr.id, { blendMode: (e.currentTarget as HTMLSelectElement).value })}
              title="Modo de mistura GPU (Blend Mode)"
            >
              {#each blendModes as bm}
                <option value={bm.id}>{bm.label}</option>
              {/each}
            </select>
            <button
              type="button"
              class="st-btn mini-x {curDrawer === 'mod' ? 'active' : ''} {modded ? 'has-fx-dot' : ''}"
              onclick={() => toggleDrawer(lyr.id, 'mod')}
              title="Modulação entre camadas (Warp/Displace, Máscara de Luma, Luma Key Preto/Branco)"
            >⚡</button>
            {#if lyr.kind === 'text'}
              <button
                type="button"
                class="st-btn mini-x {curDrawer === 'text' ? 'active' : ''}"
                onclick={() => toggleDrawer(lyr.id, 'text')}
                title="Editar texto, fonte, estilo, animação e cor"
              >Aa</button>
            {:else if lyr.kind === 'camera'}
              <button
                type="button"
                class="st-btn mini-x {curDrawer === 'camera' ? 'active' : ''}"
                onclick={() => { toggleDrawer(lyr.id, 'camera'); stageBridge.send('cameraRefreshDevices'); }}
                title="Selecionar dispositivo de câmera UVC"
              >📷</button>
              <button
                type="button"
                class="st-btn mini-x {lyr.flipX ? 'active has-fx-dot' : ''}"
                onclick={() => updateLayer(lyr.id, { flipX: !lyr.flipX })}
                title={lyr.flipX ? 'Espelho horizontal ativo — clique para voltar ao normal' : 'Espelhar câmera horizontalmente (inverter esquerda ↔ direita)'}
              >⇄</button>
              <button
                type="button"
                class="st-btn mini-x {curDrawer === 'filters' ? 'active' : ''} {filtered ? 'has-fx-dot' : ''}"
                onclick={() => toggleDrawer(lyr.id, 'filters')}
                title="Filtros de cor desta câmera"
              >◐</button>
            {:else}
              <button
                type="button"
                class="st-btn mini-x {curDrawer === 'filters' ? 'active' : ''} {filtered ? 'has-fx-dot' : ''}"
                onclick={() => toggleDrawer(lyr.id, 'filters')}
                title="Filtros de cor e imagem desta camada"
              >◐</button>
            {/if}
            <button
              type="button"
              class="st-btn mini-x {curDrawer === 'ml' ? 'active' : ''} {lyr.mlEffect && lyr.mlEffect !== 'none' ? 'has-fx-dot' : ''}"
              onclick={() => toggleDrawer(lyr.id, 'ml')}
              title={lyr.mlEffect && lyr.mlEffect !== 'none' ? `Machine Learning ativo (${lyr.mlEffect}) — clique para ajustar` : 'Aplicar Machine Learning / Visão IA nesta camada (18 efeitos)'}
            >🧠</button>
            <button
              type="button"
              class="st-btn mini-x {curDrawer === 'transform' ? 'active' : ''}"
              onclick={() => toggleDrawer(lyr.id, 'transform')}
              title="Posição, Escala, Rotação, Espelhar e Velocidade"
            >✥</button>
          </div>

          <!-- Drawer 1: Inter-Layer Modulation & Keying (GPU GLSL) -->
          {#if curDrawer === 'mod'}
            <div class="layer-adv" onclick={(e) => e.stopPropagation()}>
              <div class="lyr-adv-row">
                <span class="st-muted">Modo</span>
                <select
                  class="st-select"
                  style="flex:1; font-size:11px; padding:3px 6px"
                  value={lyr.modulateMode || 'none'}
                  onchange={(e) => updateLayer(lyr.id, { modulateMode: (e.currentTarget as HTMLSelectElement).value })}
                >
                  {#each modulateModes as mm}
                    <option value={mm.id}>{mm.label}</option>
                  {/each}
                </select>
              </div>
              {#if lyr.modulateMode && lyr.modulateMode !== 'none' && lyr.modulateMode !== 'key-dark' && lyr.modulateMode !== 'key-light'}
                <div class="lyr-adv-row">
                  <button
                    type="button"
                    class="mod-lbl {isParamModded(lyr.id, 'modulateAmt') ? 'is-modded' : ''}"
                    onclick={() => onOpenMod?.(`layer:${lyr.id}:modulateAmt`, `${lyr.name} · Intensidade Mod.`)}
                    title="Clique para modular a força do Modulate com Áudio"
                  >Força{isParamModded(lyr.id, 'modulateAmt') ? '⚡' : ''}</button>
                  <input
                    type="range"
                    class="st-range"
                    min="0"
                    max="2.0"
                    step="0.02"
                    value={lyr.modulateAmt ?? 0.35}
                    oninput={(e) => updateLayer(lyr.id, { modulateAmt: parseFloat((e.currentTarget as HTMLInputElement).value) })}
                    ondblclick={() => updateLayer(lyr.id, { modulateAmt: 0.35 })}
                  />
                  <span class="st-mono st-muted">{Math.round((lyr.modulateAmt ?? 0.35) * 100)}%</span>
                </div>
                {#if lyr.modulateMode !== 'mask-luma'}
                  <div class="lyr-adv-row">
                    <button
                      type="button"
                      class="st-btn mini-btn {lyr.modulateOnly ? 'active' : ''}"
                      onclick={() => updateLayer(lyr.id, { modulateOnly: !lyr.modulateOnly })}
                      title="Estilo Hydra: usa esta camada APENAS para distorcer/modular a base sem desenhá-la por cima!"
                    >{lyr.modulateOnly ? '● Só Modular (Camada Oculta)' : '○ Só Modular (estilo Hydra)'}</button>
                  </div>
                {/if}
              {:else if lyr.modulateMode === 'key-dark' || lyr.modulateMode === 'key-light'}
                <div class="lyr-adv-row">
                  <button
                    type="button"
                    class="mod-lbl {isParamModded(lyr.id, 'keyThreshold') ? 'is-modded' : ''}"
                    onclick={() => onOpenMod?.(`layer:${lyr.id}:keyThreshold`, `${lyr.name} · Corte Luma Key`)}
                    title="Clique para modular o corte de Luma Key com Áudio"
                  >Corte{isParamModded(lyr.id, 'keyThreshold') ? '⚡' : ''}</button>
                  <input
                    type="range"
                    class="st-range"
                    min="0"
                    max="1"
                    step="0.01"
                    value={lyr.keyThreshold ?? 0.25}
                    oninput={(e) => updateLayer(lyr.id, { keyThreshold: parseFloat((e.currentTarget as HTMLInputElement).value) })}
                    ondblclick={() => updateLayer(lyr.id, { keyThreshold: 0.25 })}
                  />
                  <span class="st-mono st-muted">{Math.round((lyr.keyThreshold ?? 0.25) * 100)}%</span>
                </div>
              {/if}
              <div class="mod-hint">
                {#if lyr.modulateMode === 'displace'}
                  A luminância desta camada distorce (warp) o visual de baixo em GPU.
                {:else if lyr.modulateMode === 'mask-luma'}
                  Áreas claras desta camada revelam o motor de baixo; áreas escuras recortam.
                {:else if lyr.modulateMode === 'key-dark'}
                  Recorta automaticamente o fundo escuro/preto desta camada (ótimo para câmera e vídeos).
                {:else if lyr.modulateMode === 'key-light'}
                  Recorta automaticamente o fundo claro/branco desta camada.
                {:else}
                  Escolha Warp/Modulate ou Luma Key para esta camada interagir com o motor de baixo.
                {/if}
              </div>
            </div>

          <!-- Drawer 2: Typography Controls -->
          {:else if curDrawer === 'text' && lyr.kind === 'text'}
            {@const curFont = fontSpecFor(lyr.textFont || 'auto')}
            <div class="layer-adv" onclick={(e) => e.stopPropagation()}>
              <div class="st-row">
                <input
                  class="st-input"
                  style="flex:1"
                  placeholder="Frase no telão (use | p/ quebrar linha)…"
                  value={lyr.text || ''}
                  oninput={(e) => updateLayer(lyr.id, { text: (e.currentTarget as HTMLInputElement).value })}
                />
              </div>
              <div class="lyr-adv-row">
                <span class="st-muted">Fonte</span>
                <button
                  type="button"
                  class="st-btn mini-x"
                  onclick={() => cycleLayerFont(lyr, -1)}
                  title="Fonte anterior"
                >‹</button>
                <select
                  class="st-select"
                  style="flex:1; font-size:11px; padding:3px 6px"
                  value={lyr.textFont || 'auto'}
                  onchange={(e) => updateLayer(lyr.id, { textFont: (e.currentTarget as HTMLSelectElement).value })}
                  title="Escolher tipografia ({textFonts.length} fontes disponíveis)"
                >
                  {#each textFonts as tf}
                    <option value={tf.id}>{tf.label}</option>
                  {/each}
                </select>
                <button
                  type="button"
                  class="st-btn mini-x"
                  onclick={() => cycleLayerFont(lyr, 1)}
                  title="Próxima fonte"
                >›</button>
              </div>
              {#if curFont && curFont.id !== 'auto'}
                <div
                  class="font-specimen-preview"
                  style="font-family: {curFont.family};"
                >{(lyr.text || 'APOFENIA').split('|')[0].trim() || 'APOFENIA'}</div>
              {/if}
              <div class="st-row" style="gap:4px">
                <select
                  class="st-select"
                  style="flex:1; font-size:11px; padding:3px 6px"
                  value={lyr.textStyle || 'pelicula'}
                  onchange={(e) => updateLayer(lyr.id, { textStyle: (e.currentTarget as HTMLSelectElement).value })}
                  title="Estilo tipográfico"
                >
                  {#each textStyles as ts}
                    <option value={ts.id}>{ts.label}</option>
                  {/each}
                </select>
                <select
                  class="st-select"
                  style="width:86px; font-size:11px; padding:3px 6px"
                  value={lyr.textAnim || 'pulse'}
                  onchange={(e) => updateLayer(lyr.id, { textAnim: (e.currentTarget as HTMLSelectElement).value })}
                  title="Animação"
                >
                  {#each textAnims as ta}
                    <option value={ta.id}>{ta.label}</option>
                  {/each}
                </select>
                <button
                  type="button"
                  class="st-btn mini-btn {lyr.textAudioReactive !== false ? 'active' : ''}"
                  onclick={() => updateLayer(lyr.id, { textAudioReactive: !(lyr.textAudioReactive !== false) })}
                  title="Reagir ao grave/batida do Áudio"
                >Áudio</button>
              </div>
              <div class="st-row" style="gap:4px">
                {#each textColors as sw}
                  <button
                    type="button"
                    class="st-btn mini-btn {(lyr.textColor || 'white') === sw.id ? 'active' : ''}"
                    style="flex:1; border-bottom:3px solid {sw.hex}; padding:3px 5px"
                    onclick={() => updateLayer(lyr.id, { textColor: sw.id })}
                  >{sw.label}</button>
                {/each}
              </div>
              <div class="lyr-adv-row">
                <span class="st-muted">Tam.</span>
                <input
                  type="range"
                  class="st-range"
                  min="0.3"
                  max="2.6"
                  step="0.05"
                  value={lyr.textSize ?? 1}
                  oninput={(e) => updateLayer(lyr.id, { textSize: parseFloat((e.currentTarget as HTMLInputElement).value) })}
                  ondblclick={() => updateLayer(lyr.id, { textSize: 1 })}
                />
                <span class="st-mono st-muted">{(lyr.textSize ?? 1).toFixed(1)}×</span>
              </div>
              <div class="lyr-adv-row">
                <span class="st-muted">Espaç.</span>
                <input
                  type="range"
                  class="st-range"
                  min="-0.04"
                  max="0.4"
                  step="0.02"
                  value={lyr.textTracking ?? 0.08}
                  oninput={(e) => updateLayer(lyr.id, { textTracking: parseFloat((e.currentTarget as HTMLInputElement).value) })}
                  ondblclick={() => updateLayer(lyr.id, { textTracking: 0.08 })}
                />
                <span class="st-mono st-muted">{(lyr.textTracking ?? 0.08).toFixed(2)}</span>
              </div>
            </div>

          <!-- Drawer 3: Camera Device Picker -->
          {:else if curDrawer === 'camera' && lyr.kind === 'camera'}
            <div class="layer-adv" onclick={(e) => e.stopPropagation()}>
              <div class="lyr-adv-row">
                <span class="st-muted">UVC</span>
                <select
                  class="st-select"
                  style="flex:1; font-size:11px; padding:3px 6px"
                  value={lyr.cameraDeviceId || ''}
                  onchange={(e) => updateLayer(lyr.id, { cameraDeviceId: (e.currentTarget as HTMLSelectElement).value })}
                >
                  <option value="">Câmera padrão (compartilhada)</option>
                  {#each cameraDevices as dev}
                    <option value={dev.deviceId}>{dev.label || dev.deviceId}</option>
                  {/each}
                </select>
                <button
                  type="button"
                  class="st-btn mini-x"
                  onclick={() => {
                    stageBridge.send('cameraRefreshDevices');
                    stageBridge.send('cameraSelectDevice', lyr.cameraDeviceId || '');
                  }}
                  title="Reconectar e re-escanear webcams / placas de captura"
                >↻</button>
              </div>
              <div class="lyr-adv-row">
                <span class="st-muted">Espelho</span>
                <button
                  type="button"
                  class="st-btn mini-btn {lyr.flipX ? 'active has-fx-dot' : ''}"
                  style="flex:1"
                  onclick={() => updateLayer(lyr.id, { flipX: !lyr.flipX })}
                  title="Inverter a imagem da câmera horizontalmente (efeito espelho)"
                >⇄ Espelhar Câmera: {lyr.flipX ? 'ON' : 'OFF'}</button>
              </div>
              <div class="mod-hint">
                Status: <strong>{lyr.status || 'aguardando câmera'}</strong> · Clique em <strong>🧠</strong> para ligar os 18 efeitos de Machine Learning, ou use Blend <em>Screen</em> / ⚡ <em>Warp</em>.
              </div>
            </div>

          <!-- Drawer 3B: Machine Learning / Vision AI (18 Curated Effects — ANY layer kind!) -->
          {:else if curDrawer === 'ml'}
            {@const activeMl = mlEffectFor(lyr.mlEffect || 'none')}
            <div class="layer-adv" onclick={(e) => e.stopPropagation()}>
              <div class="lyr-adv-row">
                <span class="st-muted">ML IA</span>
                <select
                  class="st-select"
                  style="flex:1; font-size:11px; padding:3px 6px"
                  value={lyr.mlEffect || 'none'}
                  onchange={(e) => {
                    const nextId = (e.currentTarget as HTMLSelectElement).value;
                    updateLayer(lyr.id, { mlEffect: nextId, mlP1: null, mlP2: null, mlP3: null });
                  }}
                >
                  {#each mlEffects as eff (eff.id)}
                    <option value={eff.id}>
                      {eff.id === 'none' ? eff.name : `${eff.num} · ${eff.name}`}
                    </option>
                  {/each}
                </select>
              </div>
              <div class="lyr-adv-row" style="gap:6px;">
                <button
                  type="button"
                  class="st-btn mini-btn {lyr.mlBoostLight ? 'active has-fx-dot' : ''}"
                  style="flex:1"
                  onclick={() => updateLayer(lyr.id, { mlBoostLight: !lyr.mlBoostLight })}
                  title="Clareia o vídeo antes de enviar à rede neural (essencial em palco/quarto escuro)"
                >☀️ Auto-Luz IA: {lyr.mlBoostLight ? 'ON' : 'OFF'}</button>
                {#if lyr.mlEffect && lyr.mlEffect !== 'none'}
                  <button
                    type="button"
                    class="st-btn mini-btn"
                    onclick={() => updateLayer(lyr.id, { mlEffect: 'none', mlP1: null, mlP2: null, mlP3: null })}
                    title="Desligar Machine Learning nesta camada (0ms CPU/GPU)"
                  >✕ Off</button>
                {/if}
              </div>

              {#if activeMl && activeMl.id !== 'none'}
                {#if activeMl.need && activeMl.need.length > 0}
                  <div class="st-row" style="gap:5px; flex-wrap:wrap;">
                    {#each activeMl.need as mKey}
                      <span class="st-pill {mlModels[mKey] === 'ok' ? 'ok' : ''}" style="font-size:10px; padding:2px 6px;">
                        {mKey.toUpperCase()}: {mlModelLabel(mlModels[mKey])}
                      </span>
                    {/each}
                  </div>
                {/if}
                {#each activeMl.params || [] as mp, pi}
                  {@const propKey = pi === 0 ? 'mlP1' : pi === 1 ? 'mlP2' : 'mlP3'}
                  {@const curVal = lyr[propKey] !== null && lyr[propKey] !== undefined ? Number(lyr[propKey]) : mp.val}
                  <div class="lyr-adv-row">
                    <span class="st-muted" style="min-width:74px;">{mp.label}</span>
                    <input
                      type="range"
                      class="st-range"
                      min={mp.min}
                      max={mp.max}
                      step={mp.step}
                      value={curVal}
                      oninput={(e) => updateLayer(lyr.id, { [propKey]: parseFloat((e.currentTarget as HTMLInputElement).value) })}
                      ondblclick={() => updateLayer(lyr.id, { [propKey]: mp.val })}
                    />
                    <span class="st-mono st-muted">{Number(curVal).toFixed(mp.step < 1 ? 2 : 0)}</span>
                  </div>
                {/each}
                <div class="mod-hint">
                  Recortes e esqueletos saem com fundo transparente (alfa) para compor direto sobre Hydra, Physarum, p5.js ou 3D. Os 8 sinais ML também estão disponíveis no <strong>Click-to-Modulate</strong> de qualquer knob!
                </div>
              {:else}
                <div class="mod-hint">
                  Escolha um dos <strong>18 efeitos de Machine Learning</strong> acima — o modelo MediaPipe correspondente baixa sob demanda só quando ativado (zero peso quando desligado).
                </div>
              {/if}
            </div>

          <!-- Drawer 4: Color Filters -->
          {:else if curDrawer === 'filters'}
            <div class="layer-adv" onclick={(e) => e.stopPropagation()}>
              <div class="lyr-presets-row">
                {#each FILTER_PRESETS as fp}
                  <button
                    type="button"
                    class="lyr-preset-btn"
                    onclick={() => updateLayer(lyr.id, fp.patch)}
                  >{fp.label}</button>
                {/each}
              </div>
              <div class="lyr-adv-row">
                <span class="st-muted">Brilho</span>
                <input
                  type="range"
                  class="st-range"
                  min="0"
                  max="2.5"
                  step="0.02"
                  value={lyr.brightness ?? 1}
                  oninput={(e) => updateLayer(lyr.id, { brightness: parseFloat((e.currentTarget as HTMLInputElement).value) })}
                  ondblclick={() => updateLayer(lyr.id, { brightness: 1 })}
                />
                <span class="st-mono st-muted">{Math.round((lyr.brightness ?? 1) * 100)}%</span>
              </div>
              <div class="lyr-adv-row">
                <span class="st-muted">Contr.</span>
                <input
                  type="range"
                  class="st-range"
                  min="0"
                  max="3"
                  step="0.02"
                  value={lyr.contrast ?? 1}
                  oninput={(e) => updateLayer(lyr.id, { contrast: parseFloat((e.currentTarget as HTMLInputElement).value) })}
                  ondblclick={() => updateLayer(lyr.id, { contrast: 1 })}
                />
                <span class="st-mono st-muted">{Math.round((lyr.contrast ?? 1) * 100)}%</span>
              </div>
              <div class="lyr-adv-row">
                <span class="st-muted">Satur.</span>
                <input
                  type="range"
                  class="st-range"
                  min="0"
                  max="3"
                  step="0.02"
                  value={lyr.saturation ?? 1}
                  oninput={(e) => updateLayer(lyr.id, { saturation: parseFloat((e.currentTarget as HTMLInputElement).value) })}
                  ondblclick={() => updateLayer(lyr.id, { saturation: 1 })}
                />
                <span class="st-mono st-muted">{Math.round((lyr.saturation ?? 1) * 100)}%</span>
              </div>
              <div class="lyr-adv-row">
                <span class="st-muted">Matiz</span>
                <input
                  type="range"
                  class="st-range"
                  min="-180"
                  max="180"
                  step="1"
                  value={lyr.hue ?? 0}
                  oninput={(e) => updateLayer(lyr.id, { hue: parseFloat((e.currentTarget as HTMLInputElement).value) })}
                  ondblclick={() => updateLayer(lyr.id, { hue: 0 })}
                />
                <span class="st-mono st-muted">{Math.round(lyr.hue ?? 0)}°</span>
              </div>
              <div class="lyr-adv-row">
                <span class="st-muted">Blur</span>
                <input
                  type="range"
                  class="st-range"
                  min="0"
                  max="20"
                  step="0.2"
                  value={lyr.blur ?? 0}
                  oninput={(e) => updateLayer(lyr.id, { blur: parseFloat((e.currentTarget as HTMLInputElement).value) })}
                  ondblclick={() => updateLayer(lyr.id, { blur: 0 })}
                />
                <span class="st-mono st-muted">{(lyr.blur ?? 0).toFixed(1)}px</span>
              </div>
              <div class="lyr-adv-row">
                <span class="st-muted">Sépia</span>
                <input
                  type="range"
                  class="st-range"
                  min="0"
                  max="1"
                  step="0.02"
                  value={lyr.sepia ?? 0}
                  oninput={(e) => updateLayer(lyr.id, { sepia: parseFloat((e.currentTarget as HTMLInputElement).value) })}
                  ondblclick={() => updateLayer(lyr.id, { sepia: 0 })}
                />
                <span class="st-mono st-muted">{Math.round((lyr.sepia ?? 0) * 100)}%</span>
              </div>
              <div class="lyr-adv-row">
                <span class="st-muted">Invert</span>
                <input
                  type="range"
                  class="st-range"
                  min="0"
                  max="1"
                  step="0.02"
                  value={lyr.invert ?? 0}
                  oninput={(e) => updateLayer(lyr.id, { invert: parseFloat((e.currentTarget as HTMLInputElement).value) })}
                  ondblclick={() => updateLayer(lyr.id, { invert: 0 })}
                />
                <span class="st-mono st-muted">{Math.round((lyr.invert ?? 0) * 100)}%</span>
              </div>
              <div class="st-row" style="justify-content:flex-end; gap:5px; margin-top:2px">
                <button
                  type="button"
                  class="st-btn mini-btn"
                  onclick={() => updateLayer(lyr.id, { brightness: 1, contrast: 1, saturation: 1, hue: 0, blur: 0, sepia: 0, invert: 0 })}
                >↺ Resetar Filtros</button>
              </div>
            </div>

          <!-- Drawer 5: Transform -->
          {:else if curDrawer === 'transform'}
            <div class="layer-adv" onclick={(e) => e.stopPropagation()}>
              <div class="lyr-adv-row">
                <button
                  type="button"
                  class="mod-lbl {isParamModded(lyr.id, 'scale') ? 'is-modded' : ''}"
                  onclick={() => onOpenMod?.(`layer:${lyr.id}:scale`, `${lyr.name} · Escala`)}
                  title="Clique para conectar Escala ao Áudio / BPM"
                >Escala{isParamModded(lyr.id, 'scale') ? '⚡' : ''}</button>
                <input
                  type="range"
                  class="st-range"
                  min="0.05"
                  max="4"
                  step="0.02"
                  value={lyr.scale}
                  oninput={(e) => updateLayer(lyr.id, { scale: parseFloat((e.currentTarget as HTMLInputElement).value) })}
                  ondblclick={() => updateLayer(lyr.id, { scale: 1 })}
                />
                <span class="st-mono st-muted">{Math.round(lyr.scale * 100)}%</span>
              </div>
              <div class="lyr-adv-row">
                <span class="st-muted">Pos X</span>
                <input
                  type="range"
                  class="st-range"
                  min="-150"
                  max="150"
                  step="1"
                  value={lyr.x}
                  oninput={(e) => updateLayer(lyr.id, { x: parseFloat((e.currentTarget as HTMLInputElement).value) })}
                  ondblclick={() => updateLayer(lyr.id, { x: 0 })}
                />
                <span class="st-mono st-muted">{Math.round(lyr.x)}%</span>
              </div>
              <div class="lyr-adv-row">
                <span class="st-muted">Pos Y</span>
                <input
                  type="range"
                  class="st-range"
                  min="-150"
                  max="150"
                  step="1"
                  value={lyr.y}
                  oninput={(e) => updateLayer(lyr.id, { y: parseFloat((e.currentTarget as HTMLInputElement).value) })}
                  ondblclick={() => updateLayer(lyr.id, { y: 0 })}
                />
                <span class="st-mono st-muted">{Math.round(lyr.y)}%</span>
              </div>
              <div class="lyr-adv-row">
                <span class="st-muted">Giro</span>
                <input
                  type="range"
                  class="st-range"
                  min="-180"
                  max="180"
                  step="1"
                  value={lyr.rotation}
                  oninput={(e) => updateLayer(lyr.id, { rotation: parseFloat((e.currentTarget as HTMLInputElement).value) })}
                  ondblclick={() => updateLayer(lyr.id, { rotation: 0 })}
                />
                <span class="st-mono st-muted">{Math.round(lyr.rotation)}°</span>
              </div>
              {#if lyr.kind === 'video' || lyr.kind === 'gif'}
                <div class="lyr-adv-row">
                  <span class="st-muted">Veloc.</span>
                  <input
                    type="range"
                    class="st-range"
                    min="0.1"
                    max="3"
                    step="0.05"
                    value={lyr.speed}
                    oninput={(e) => updateLayer(lyr.id, { speed: parseFloat((e.currentTarget as HTMLInputElement).value) })}
                    ondblclick={() => updateLayer(lyr.id, { speed: 1 })}
                  />
                  <span class="st-mono st-muted">{(lyr.speed ?? 1).toFixed(2)}×</span>
                </div>
              {/if}
              <div class="st-row" style="gap:4px; margin-top:2px; flex-wrap:wrap">
                {#if lyr.kind !== 'text'}
                  <select
                    class="st-select"
                    style="flex:1; min-width:105px; font-size:11px; padding:3px 6px"
                    value={lyr.fit}
                    onchange={(e) => updateLayer(lyr.id, { fit: (e.currentTarget as HTMLSelectElement).value })}
                  >
                    {#each fitModes as fm}
                      <option value={fm.id}>{fm.label}</option>
                    {/each}
                  </select>
                {/if}
                <button
                  type="button"
                  class="st-btn mini-btn {lyr.flipX ? 'active' : ''}"
                  onclick={() => updateLayer(lyr.id, { flipX: !lyr.flipX })}
                  title="Espelhar horizontal"
                >Flip H</button>
                <button
                  type="button"
                  class="st-btn mini-btn {lyr.flipY ? 'active' : ''}"
                  onclick={() => updateLayer(lyr.id, { flipY: !lyr.flipY })}
                  title="Espelhar vertical"
                >Flip V</button>
                {#if lyr.kind === 'video' || lyr.kind === 'gif'}
                  <button
                    type="button"
                    class="st-btn mini-btn {lyr.loop ? 'active' : ''}"
                    onclick={() => updateLayer(lyr.id, { loop: !lyr.loop })}
                  >Loop</button>
                {/if}
                <button
                  type="button"
                  class="st-btn mini-btn"
                  onclick={() => updateLayer(lyr.id, { scale: 1, x: 0, y: 0, rotation: 0, flipX: false, flipY: false })}
                  title="Centralizar e restaurar escala/rotação"
                >↺ Centro</button>
              </div>
            </div>
          {/if}
        </div>
      {/each}
    </div>
  {:else}
    <div class="media-empty-drop">
      {#if activeBank === 'global'}
        <div><strong>Banco ★ Global vazio</strong></div>
        <div class="st-muted">Monte camadas direto aqui ou clique em <strong>★ Tornar Comp. Global</strong> na aba <em>Cena</em> para fixá-las sobre qualquer troca de cena.</div>
      {:else}
        <div><strong>Arraste vídeos, imagens ou GIFs aqui</strong></div>
        <div class="st-muted">Componha GIFs transparentes, Câmera ao vivo ou Tipografia sobre qualquer motor (Hydra, p5, 3D, Physarum) com Blend, Warp e Luma Key.</div>
      {/if}
    </div>
  {/if}
</div>

<style>
  .layers-wrap {
    display: flex;
    flex-direction: column;
    gap: 8px;
    border-radius: 8px;
    transition: outline-color 120ms ease, background 120ms ease;
  }
  .layers-wrap.is-drag-over {
    outline: 1.5px dashed var(--gold);
    outline-offset: 4px;
    background: var(--gold-bg);
  }

  .bank-bar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
    flex-wrap: wrap;
  }
  .bank-tabs {
    display: inline-flex;
    background: var(--void);
    border: 1px solid var(--line);
    border-radius: 6px;
    padding: 2px;
    gap: 2px;
  }
  .bank-tab {
    appearance: none;
    border: none;
    background: transparent;
    color: var(--muted);
    font-family: var(--sans);
    font-size: 11px;
    font-weight: 600;
    padding: 4px 9px;
    border-radius: 4px;
    cursor: pointer;
    display: inline-flex;
    align-items: center;
    gap: 5px;
    transition: all 110ms ease;
  }
  .bank-tab:hover { color: var(--ink); background: var(--card); }
  .bank-tab.active {
    background: var(--ink);
    color: var(--inv-ink);
  }
  .bank-tab.is-global.active {
    background: var(--gold);
    color: #1a1816;
  }
  .tab-cnt {
    font-family: var(--mono);
    font-size: 10px;
    opacity: 0.8;
  }
  .global-power {
    font-family: var(--mono);
    font-size: 10.5px;
    font-weight: 700;
  }
  .global-power.is-on {
    border-color: var(--gold);
    color: var(--gold);
    background: var(--gold-bg);
  }

  .promote-notice {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding: 6px 9px;
    border-radius: 6px;
    background: var(--gold-bg);
    border: 1px solid var(--gold);
    font-size: 11px;
    color: var(--ink);
  }

  .global-status-bar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    flex-wrap: wrap;
    padding: 7px 9px;
    border-radius: 6px;
    background: var(--void);
    border: 1px dashed var(--line-strong);
    font-size: 11px;
    color: var(--muted);
  }
  .global-status-bar.is-live {
    border-style: solid;
    border-color: rgba(223, 176, 106, 0.55);
    background: rgba(223, 176, 106, 0.08);
    color: var(--ink);
  }
  .global-status-copy { flex: 1; min-width: 150px; line-height: 1.35; }
  .global-status-acts { display: flex; gap: 4px; align-items: center; flex-shrink: 0; }

  .scene-promote-strip {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    flex-wrap: wrap;
    padding: 6px 8px;
    border-radius: 7px;
    background: rgba(223, 176, 106, 0.08);
    border: 1px solid rgba(223, 176, 106, 0.35);
  }
  .promote-copy {
    display: flex;
    flex-direction: column;
    gap: 1px;
    min-width: 140px;
    flex: 1;
  }
  .promote-cta {
    background: var(--gold);
    color: #1a1816;
    border-color: var(--gold);
    font-weight: 700;
  }
  .promote-cta:hover {
    filter: brightness(1.08);
  }
  .promote-btn {
    border-color: rgba(223, 176, 106, 0.55);
    color: var(--gold);
  }
  .promote-btn:hover {
    border-color: var(--gold);
    background: var(--gold-bg);
  }

  .layers-add-bar {
    display: flex;
    gap: 4px;
    flex-wrap: wrap;
  }

  .media-assets-box {
    display: flex;
    flex-direction: column;
    gap: 7px;
    padding: 8px 9px;
    background: var(--void);
    border: 1px solid var(--line);
    border-radius: 8px;
  }
  .media-assets-hdr {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
    flex-wrap: wrap;
  }
  .asset-filter-row {
    display: inline-flex;
    align-items: center;
    gap: 3px;
  }
  .flt-chip {
    appearance: none;
    border: 1px solid var(--line);
    background: var(--card);
    color: var(--muted);
    font-family: var(--mono);
    font-size: 9.5px;
    padding: 2px 6px;
    border-radius: 4px;
    cursor: pointer;
  }
  .flt-chip.active {
    border-color: var(--gold);
    color: var(--gold);
    background: var(--gold-bg);
  }
  .fx-params-title {
    font-family: var(--mono);
    font-size: 10px;
    font-weight: 600;
    letter-spacing: 0.05em;
    text-transform: uppercase;
    color: var(--gold);
  }
  .asset-search {
    width: 100%;
    font-size: 11px;
    padding: 4px 8px;
  }
  .asset-thumb-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(84px, 1fr));
    gap: 6px;
    max-height: 240px;
    overflow-y: auto;
    padding-right: 2px;
  }
  .asset-thumb-card {
    appearance: none;
    display: flex;
    flex-direction: column;
    padding: 0;
    border-radius: 6px;
    border: 1px solid var(--line);
    background: var(--card);
    color: var(--ink);
    cursor: pointer;
    overflow: hidden;
    text-align: left;
    transition: border-color 110ms ease, transform 100ms ease;
  }
  .asset-thumb-card:hover {
    border-color: var(--gold);
    transform: translateY(-1px);
  }
  .thumb-stage {
    position: relative;
    width: 100%;
    aspect-ratio: 4 / 3;
    display: flex;
    align-items: center;
    justify-content: center;
    overflow: hidden;
    /* Subtle neutral dark checkerboard so transparent GIFs/PNGs read clearly */
    background-color: #191715;
    background-image:
      linear-gradient(45deg, #24211e 25%, transparent 25%),
      linear-gradient(-45deg, #24211e 25%, transparent 25%),
      linear-gradient(45deg, transparent 75%, #24211e 75%),
      linear-gradient(-45deg, transparent 75%, #24211e 75%);
    background-size: 12px 12px;
    background-position: 0 0, 0 6px, 6px -6px, -6px 0;
  }
  .thumb-media {
    width: 100%;
    height: 100%;
    object-fit: contain;
    display: block;
    pointer-events: none;
  }
  .thumb-badge {
    position: absolute;
    top: 3px;
    left: 3px;
    font-family: var(--mono);
    font-size: 8.5px;
    font-weight: 700;
    padding: 1px 4px;
    border-radius: 3px;
    background: rgba(20, 18, 16, 0.82);
    border: 1px solid currentColor;
  }
  .thumb-name {
    font-family: var(--sans);
    font-size: 9.5px;
    color: var(--muted);
    padding: 3px 5px;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    border-top: 1px solid var(--line);
    background: var(--card);
  }
  .asset-thumb-card:hover .thumb-name {
    color: var(--ink);
  }

  .lyr-kind {
    font-family: var(--mono);
    font-size: 9px;
    font-weight: 700;
    padding: 1px 4px;
    border-radius: 4px;
    border: 1px solid currentColor;
    flex-shrink: 0;
  }
  .kind-video  { color: var(--accent); }
  .kind-gif    { color: var(--gold); }
  .kind-image  { color: var(--blue); }
  .kind-camera { color: var(--wine-hi); }
  .kind-text   { color: var(--purple); }

  .cam-status-pill {
    font-family: var(--mono);
    font-size: 9px;
    font-weight: 700;
    padding: 1px 5px;
    border-radius: 4px;
    border: 1px solid var(--line-strong);
    color: var(--muted);
    white-space: nowrap;
    flex-shrink: 0;
  }
  .cam-status-pill.is-ready {
    border-color: var(--blue);
    color: var(--blue);
  }
  .cam-status-pill.is-err {
    border-color: var(--red);
    color: var(--red);
  }

  .stage-pill {
    appearance: none;
    border: 1px solid var(--line-strong);
    background: var(--void);
    color: var(--muted);
    font-family: var(--mono);
    font-size: 9.5px;
    font-weight: 700;
    padding: 1px 5px;
    border-radius: 4px;
    cursor: pointer;
    white-space: nowrap;
  }
  .stage-pill.is-pre {
    border-color: rgba(120, 156, 245, 0.45);
    color: var(--blue);
  }
  .stage-pill.is-post {
    border-color: rgba(223, 176, 106, 0.55);
    color: var(--gold);
    background: var(--gold-bg);
  }

  .layer-stack-hdr {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
    flex-wrap: wrap;
  }
  .layer-list {
    display: flex;
    flex-direction: column;
    gap: 6px;
    max-height: 430px;
    overflow-y: auto;
    padding-right: 2px;
  }
  .layer-card {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 7px 8px;
    background: var(--card);
    border: 1px solid var(--line);
    border-left: 3px solid var(--line-strong);
    border-radius: 7px;
    cursor: pointer;
    transition: border-color 110ms ease, background 110ms ease;
  }
  .layer-card.is-global-card {
    border-left-color: rgba(223, 176, 106, 0.65);
  }
  .layer-card:hover { border-color: var(--line-strong); }
  .layer-card.is-selected {
    border-color: rgba(223, 176, 106, 0.6);
    border-left-color: var(--gold);
    background: var(--card-hi);
  }
  .layer-card.is-hidden { opacity: 0.48; }
  .layer-top {
    display: flex;
    align-items: center;
    gap: 5px;
    min-width: 0;
  }
  .lyr-name {
    flex: 1;
    min-width: 0;
    font-size: 11.5px;
    font-weight: 600;
    color: var(--ink);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .lyr-acts {
    display: inline-flex;
    align-items: center;
    gap: 2.5px;
    flex-shrink: 0;
  }
  .layer-quick {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 3px;
  }
  .layer-quick input[type='range'] {
    min-width: 44px;
  }
  .mod-lbl {
    appearance: none;
    border: none;
    background: transparent;
    color: var(--muted);
    font-family: var(--sans);
    font-size: 10.5px;
    padding: 1px 3px;
    border-radius: 4px;
    cursor: pointer;
    text-align: left;
    white-space: nowrap;
  }
  .mod-lbl:hover { color: var(--ink); background: var(--void); }
  .mod-lbl.is-modded {
    color: var(--gold);
    background: var(--gold-bg);
    font-weight: 600;
  }
  .lyr-blend {
    width: 72px;
    padding: 2px 4px;
    font-size: 10.5px;
  }
  .has-fx-dot {
    border-color: var(--gold);
    box-shadow: inset 0 0 0 1px rgba(223, 176, 106, 0.35);
  }
  .layer-presets-box {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 8px;
    border-radius: 6px;
    border: 1px solid var(--line-strong);
    background: var(--void);
  }
  .layer-presets-hdr {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
    flex-wrap: wrap;
  }
  .layer-preset-save-row {
    display: flex;
    align-items: center;
    gap: 4px;
    flex-wrap: wrap;
  }
  .lp-scope-toggle {
    display: inline-flex;
    border: 1px solid var(--line);
    border-radius: 5px;
    overflow: hidden;
    background: var(--card);
  }
  .lp-scope-btn {
    appearance: none;
    border: none;
    background: transparent;
    color: var(--muted);
    font-family: var(--sans);
    font-size: 10.5px;
    font-weight: 600;
    padding: 4px 7px;
    cursor: pointer;
    white-space: nowrap;
  }
  .lp-scope-btn:hover { color: var(--ink); }
  .lp-scope-btn.active {
    background: var(--ink);
    color: var(--inv-ink);
  }
  .lp-scope-btn.is-global.active {
    background: var(--gold);
    color: #1a1816;
  }
  .lp-list {
    display: flex;
    flex-direction: column;
    gap: 4px;
    max-height: 210px;
    overflow-y: auto;
  }
  .lp-row {
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 5px 7px;
    border-radius: 5px;
    border: 1px solid var(--line);
    border-left: 3px solid var(--blue);
    background: var(--card);
  }
  .lp-row.is-global {
    border-left-color: var(--gold);
  }
  .lp-badge {
    font-family: var(--mono);
    font-size: 9px;
    font-weight: 700;
    padding: 1px 5px;
    border-radius: 3px;
    border: 1px solid var(--line-strong);
    color: var(--blue);
    flex-shrink: 0;
  }
  .lp-badge.is-global {
    color: var(--gold);
    border-color: rgba(223, 176, 106, 0.5);
    background: var(--gold-bg);
  }
  .lp-info {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 1px;
  }
  .lp-name {
    font-size: 11px;
    color: var(--ink);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .lp-meta {
    font-family: var(--mono);
    font-size: 9.5px;
    color: var(--dim);
  }
  .lp-acts {
    display: inline-flex;
    align-items: center;
    gap: 3px;
    flex-shrink: 0;
  }
  .lp-empty {
    font-size: 10.5px;
    color: var(--dim);
    padding: 6px 4px;
    text-align: center;
  }
  .font-specimen-preview {
    padding: 6px 10px;
    border-radius: 5px;
    border: 1px solid var(--line);
    background: var(--void);
    color: var(--ink);
    font-size: 18px;
    line-height: 1.15;
    text-align: center;
    letter-spacing: 0.04em;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .layer-adv {
    display: flex;
    flex-direction: column;
    gap: 5px;
    padding-top: 6px;
    border-top: 1px solid var(--line);
  }
  .mod-hint {
    font-size: 10.5px;
    color: var(--dim);
    line-height: 1.35;
  }
  .lyr-presets-row {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
    margin-bottom: 2px;
  }
  .lyr-preset-btn {
    appearance: none;
    padding: 2px 7px;
    border-radius: 4px;
    border: 1px solid var(--line);
    background: var(--void);
    color: var(--muted);
    font-family: var(--sans);
    font-size: 10.5px;
    cursor: pointer;
  }
  .lyr-preset-btn:hover { border-color: var(--gold); color: var(--ink); }
  .lyr-adv-row {
    display: flex;
    align-items: center;
    gap: 6px;
    font-size: 11px;
  }
  .lyr-adv-row > span:first-child,
  .lyr-adv-row > button:first-child {
    width: 44px;
    flex-shrink: 0;
  }
  .lyr-adv-row > input[type="range"] { flex: 1; }
  .lyr-adv-row > span:last-child {
    width: 40px;
    text-align: right;
    font-size: 10.5px;
    flex-shrink: 0;
  }
  .media-empty-drop {
    padding: 14px 12px;
    border: 1px dashed var(--line-strong);
    border-radius: 8px;
    background: var(--void);
    text-align: center;
    font-size: 11.5px;
    line-height: 1.45;
    display: flex;
    flex-direction: column;
    gap: 4px;
  }
</style>
