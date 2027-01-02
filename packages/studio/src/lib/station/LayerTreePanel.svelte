<script lang="ts">
  // ═══════════════════════════════════════════════════════════════════════════
  // packages/studio/src/lib/station/LayerTreePanel.svelte
  //
  // Painel Unificado de Árvore de Camadas & Grupos (Maquinário v1.0 · Layer-First):
  //   - Funciona de forma IDÊNTICA para Deck A, Deck B e canal ★ Master!
  //   - Qualquer motor generativo (Hydra, Physarum, p5.js, Three.js 3D), mídia
  //     (Vídeo, GIF, Imagem), Câmera + ML, Texto e 📁 Grupos recursivos vivem
  //     na mesma árvore ordenada (topo -> base, estilo Photoshop / Resolume).
  //   - Olho (0% GPU auto-pause), Solo (S), Opacidade, Badges de Blend/Modulate/FX,
  //     Drag-and-Drop (reordenar e soltar dentro/fora de Grupos), + Grupo, Ungroup
  //     e Picker unificado (+ Motores, + Catálogo de Scripts, + Acervo Visual).
  // ═══════════════════════════════════════════════════════════════════════════
  import { flip } from 'svelte/animate';
  import { cubicOut } from 'svelte/easing';
  import { stageBridge } from '$lib/apofenia/bridge.svelte';
  import MqIcon from './MqIcon.svelte';

  let {
    scope = 'scene',
    onSelectVirtualBase,
  }: {
    scope?: 'scene' | 'master';
    onSelectVirtualBase?: (selected: boolean) => void;
  } = $props();

  let st = $derived(stageBridge.state);
  let editTarget = $derived<'A' | 'B'>(st?.editTarget === 'B' ? 'B' : 'A');
  let activeDeck = $derived(editTarget === 'B' ? st?.deckB : st?.deckA);
  let ltSnap = $derived(scope === 'master' ? st?.master?.layerTree : activeDeck?.layerTree);
  let tree = $derived<any[]>(ltSnap?.tree || []);
  let selectedId = $derived<string>(ltSnap?.selectedNodeId || 'root');
  let telemetry = $derived(ltSnap?.telemetry || { totalNodes: 0, generativeTotal: 0, generativeActive: 0, fboVramMb: 0 });
  let isLegacySceneMode = $derived(false);
  let legacySceneLayers = $derived<any[]>([]);
  let legacyGlobalLayers = $derived<any[]>([]);

  function hasColorGrade(n: any): boolean {
    if (!n) return false;
    return (
      Math.abs((Number(n.brightness) || 1) - 1) > 0.01 ||
      Math.abs((Number(n.contrast) || 1) - 1) > 0.01 ||
      Math.abs((Number(n.saturation) || 1) - 1) > 0.01 ||
      Math.abs(Number(n.hue) || 0) > 0.5 ||
      (Number(n.blur) || 0) > 0.05 ||
      (Number(n.sepia) || 0) > 0.01 ||
      (Number(n.invert) || 0) > 0.01 ||
      (Number(n.tintAmt) || 0) > 0.01
    );
  }

  // Local UI state
  let addOpen = $state(false);
  let addTab = $state<'engines' | 'catalog' | 'acervo'>('engines');
  let catalogSearch = $state('');
  let catalogEngine = $state('all');
  let checkedIds = $state<string[]>([]);
  let renamingId = $state<string | null>(null);
  let renameDraft = $state('');
  let dragNodeId = $state<string | null>(null);
  let dropTargetId = $state<string | null>(null);
  let dropMode = $state<'before' | 'inside' | 'after' | null>(null);
  let uploading = $state(false);
  let mappingFolder = $state(false);

  const KIND_META: Record<string, { icon: string; badge: string; color: string }> = {
    group:    { icon: 'group',    badge: 'GRUPO',    color: 'var(--gold)' },
    hydra:    { icon: 'hydra',    badge: 'HYDRA',    color: 'var(--ink)' },
    physarum: { icon: 'physarum', badge: 'PHYSARUM', color: 'var(--ink)' },
    p5:       { icon: 'p5',       badge: 'P5.JS',    color: 'var(--ink)' },
    three:    { icon: 'three',    badge: '3D / TD',  color: 'var(--ink)' },
    deriva:   { icon: 'deriva',   badge: 'DERIVA',   color: 'var(--gold)' },
    camera:   { icon: 'camera',   badge: 'CÂMERA',   color: 'var(--red)' },
    video:    { icon: 'video',    badge: 'VÍDEO',    color: 'var(--muted)' },
    gif:      { icon: 'gif',      badge: 'GIF',      color: 'var(--muted)' },
    image:    { icon: 'image',    badge: 'IMG',      color: 'var(--muted)' },
    text:     { icon: 'text',     badge: 'TEXTO',    color: 'var(--ink)' },
  };

  const BLEND_SHORT: Record<string, string> = {
    normal: 'NORM', screen: 'SCRN', add: 'ADD', lighten: 'LGHT',
    multiply: 'MULT', overlay: 'OVRL', difference: 'DIFF',
    exclusion: 'EXCL', 'hard-light': 'HARD', darken: 'DARK',
  };

  const MOD_SHORT: Record<string, string> = {
    displace: 'WARP', 'mod-scale': 'SCALE', 'mod-rotate': 'ROT',
    'mod-pixelate': 'PIX', 'mod-kaleid': 'KALEID', 'mod-hue': 'HUE',
    'mod-scroll': 'SCRL', 'mod-repeat': 'REP',
    'mask-luma': 'LUMA', 'key-dark': 'KEY-', 'key-light': 'KEY+',
  };

  // Filtered library for "+ Catálogo"
  let catalogItems = $derived.by(() => {
    const lib: any[] = st?.library || [];
    const q = catalogSearch.trim().toLowerCase();
    return lib.filter((sc) => {
      if (!['hydra', 'physarum', 'p5', 'three', 'deriva'].includes(sc.engineType)) return false;
      if (catalogEngine !== 'all' && sc.engineType !== catalogEngine) return false;
      if (q && !`${sc.name} ${sc.id} ${(sc.tags || []).join(' ')}`.toLowerCase().includes(q)) return false;
      return true;
    }).slice(0, 60);
  });

  // Mapped Acervo assets (images, GIFs, videos)
  let acervoImages = $derived<any[]>(st?.mediaAssets?.images || []);
  let acervoVideos = $derived<any[]>(st?.mediaAssets?.videos || []);
  let acervoFolders = $derived<any[]>(st?.mediaAssets?.mediaFolders || []);

  // Flatten tree in Photoshop TOP-DOWN order (topmost index rendered last = shown first!)
  interface FlatRow {
    node: any;
    depth: number;
    parentId: string | null;
    indexInParent: number;
    siblingsCount: number;
  }

  let flatRows = $derived.by<FlatRow[]>(() => {
    const out: FlatRow[] = [];
    function walk(list: any[], depth: number, parentId: string | null) {
      for (let i = list.length - 1; i >= 0; i--) {
        const n = list[i];
        out.push({ node: n, depth, parentId, indexInParent: i, siblingsCount: list.length });
        if (n.kind === 'group' && !n.collapsed && Array.isArray(n.children)) {
          walk(n.children, depth + 1, n.id);
        }
      }
    }
    walk(tree, 0, null);
    return out;
  });

  let rootFxCount = $derived<number>(
    scope === 'master'
      ? (st?.master?.fxStack?.layers?.filter((l: any) => l.enabled !== false).length || 0)
      : (activeDeck?.fxStack?.layers?.filter((l: any) => l.enabled !== false).length || 0)
  );
  let rootColorFilter = $derived<string>(
    scope === 'master' ? (st?.master?.colorFilter || 'off') : (activeDeck?.colorFilter || 'off')
  );

  function send(action: string, payload?: any) {
    stageBridge.send(action, payload);
  }

  function selectNode(id: string) {
    onSelectVirtualBase?.(false);
    send('ltSelectNode', { scope, id });
  }

  function toggleChecked(id: string, ev: MouseEvent) {
    ev.stopPropagation();
    if (checkedIds.includes(id)) checkedIds = checkedIds.filter((x) => x !== id);
    else checkedIds = [...checkedIds, id];
  }

  function quickAddEngine(kind: string) {
    const hasExisting = tree.length > 0 || isLegacySceneMode;
    const defaults: Record<string, any> = {
      hydra: {
        kind: 'hydra',
        name: 'Hydra Layer',
        blendMode: hasExisting ? 'screen' : 'normal',
        source: { code: 'osc(10, 0.08, 0.9).kaleid(4).modulate(noise(3, 0.1), 0.35).out()' },
      },
      physarum: {
        kind: 'physarum',
        name: 'Physarum Caça & Fuga',
        blendMode: hasExisting ? 'difference' : 'normal',
        source: { preset: 'presets/pb1.json', autoAgents: 'caca-fuga' },
      },
      p5: {
        kind: 'p5',
        name: 'p5.js Sketch',
        blendMode: hasExisting ? 'screen' : 'normal',
        source: {
          code: `function setup(){ createCanvas(width, height); noStroke(); }\nfunction draw(){ background(0, 26); translate(width/2, height/2); const s = vj.param('escala', {label:'Escala', min:40, max:380, value:180}); for(let i=0;i<18;i++){ const a = frameCount*0.02 + i*0.35; fill(237, 231, 220, 180); circle(cos(a)*s, sin(a*1.3)*s*0.65, 14); } }`,
        },
      },
      three: {
        kind: 'three',
        name: 'TD Point Cloud 3D',
        blendMode: hasExisting ? 'add' : 'normal',
        source: { sketch: 'TD_01_LIDAR_VALLEY' },
      },
      deriva: {
        kind: 'deriva',
        name: hasExisting ? 'DERIVA (Camadas Abaixo)' : 'DERIVA · Portal CHAOS',
        blendMode: 'normal',
        source: {
          derivaConfig: {
            preset: hasExisting ? 'below-portal' : 'chaos-portal',
            seed: hasExisting ? 'below' : 'chaos',
            maskType: 1,
            mode: 0,
            wrapMode: 0,
            showMask: false,
            frozen: false,
          },
        },
      },
      camera: {
        kind: 'camera',
        name: 'Câmera + ML',
        blendMode: 'normal',
        flipX: true,
        mlEffect: 'none',
      },
      text: {
        kind: 'text',
        name: 'Texto Palco',
        text: 'MAQUINÁRIO',
        textStyle: 'pelicula',
        textFont: 'anton',
        blendMode: 'normal',
      },
      group: {
        kind: 'group',
        name: `Grupo ${tree.filter((n) => n.kind === 'group').length + 1}`,
        children: [],
      },
    };
    const node = defaults[kind] || defaults.hydra;
    send('ltAddNode', { scope, node });
    addOpen = false;
  }

  function addCatalogSceneAsLayer(sceneId: string) {
    send('ltAddCatalogScene', { scope, sceneId });
    addOpen = false;
  }

  function addAcervoAsLayer(asset: { name: string; src: string; kind: string }) {
    const k = asset.kind === 'video' ? 'video' : /\.gif$/i.test(asset.name || asset.src) ? 'gif' : 'image';
    send('ltAddNode', {
      scope,
      node: {
        kind: k,
        name: asset.name,
        src: asset.src,
        blendMode: k === 'video' ? 'screen' : 'normal',
        opacity: 1,
        visible: true,
      },
    });
    addOpen = false;
  }

  function createGroupFromSelection() {
    const targets = checkedIds.length > 0
      ? checkedIds
      : (selectedId && selectedId !== 'root' ? [selectedId] : []);
    if (targets.length > 0) {
      send('ltWrapGroup', { scope, nodeIds: targets, name: `Grupo ${tree.filter((n) => n.kind === 'group').length + 1}` });
      checkedIds = [];
    } else {
      quickAddEngine('group');
    }
  }

  // Prune stale checkedIds whenever nodes are deleted/changed
  $effect(() => {
    const alive = new Set(flatRows.map((r) => r.node.id));
    if (checkedIds.some((id) => !alive.has(id))) {
      checkedIds = checkedIds.filter((id) => alive.has(id));
    }
  });

  function moveRow(row: FlatRow, visualDelta: -1 | 1) {
    // Visual UP (-1) means HIGHER index in compositing array (+1)!
    const delta = -visualDelta;
    const nextIdx = row.indexInParent + delta;
    if (nextIdx < 0 || nextIdx >= row.siblingsCount) return;
    send('ltMoveNode', { scope, id: row.node.id, delta });
  }

  function startRename(node: any, ev: MouseEvent) {
    ev.stopPropagation();
    renamingId = node.id;
    renameDraft = node.name || '';
  }

  function commitRename(id: string) {
    if (renameDraft.trim()) {
      send('ltUpdateNode', { scope, id, patch: { name: renameDraft.trim() } });
    }
    renamingId = null;
  }

  // HTML5 Drag & Drop Reorder + Drop Inside Group
  function onDragStart(id: string, ev: DragEvent) {
    dragNodeId = id;
    if (ev.dataTransfer) {
      ev.dataTransfer.effectAllowed = 'move';
      ev.dataTransfer.setData('text/plain', id);
    }
  }

  function onDragOverRow(row: FlatRow, ev: DragEvent) {
    if (!dragNodeId || dragNodeId === row.node.id) return;
    ev.preventDefault();
    const rect = (ev.currentTarget as HTMLElement).getBoundingClientRect();
    const relY = (ev.clientY - rect.top) / Math.max(1, rect.height);
    dropTargetId = row.node.id;
    if (row.node.kind === 'group' && relY > 0.24 && relY < 0.76) {
      dropMode = 'inside';
    } else if (relY < 0.5) {
      dropMode = 'before';
    } else {
      dropMode = 'after';
    }
  }

  function onDropRow(row: FlatRow, ev: DragEvent) {
    ev.preventDefault();
    if (!dragNodeId || dragNodeId === row.node.id) {
      dragNodeId = null; dropTargetId = null; dropMode = null;
      return;
    }
    const pos = dropMode === 'inside' && row.node.kind === 'group'
      ? 'inside'
      : (dropMode === 'after' ? 'after' : 'before');
    // Anchor-based move (removes dragged node first, then resolves anchor's real index -> zero off-by-one!)
    send('ltMoveNode', { scope, id: dragNodeId, anchorId: row.node.id, position: pos });
    dragNodeId = null;
    dropTargetId = null;
    dropMode = null;
  }

  function onDragEnd() {
    dragNodeId = null;
    dropTargetId = null;
    dropMode = null;
  }

  async function mapMediaFolder() {
    mappingFolder = true;
    try {
      const mq = (window as any).maquinarioDesktop;
      let folderPath = '';
      if (mq && typeof mq.pickMediaFolder === 'function') {
        const res = await mq.pickMediaFolder();
        if (res?.ok && res.path) folderPath = res.path;
      } else {
        folderPath = window.prompt('Cole o caminho completo da pasta do seu acervo (imagens, GIFs, vídeos):', '') || '';
      }
      if (!folderPath.trim()) return;
      const r = await fetch('/api/media-folders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ path: folderPath.trim() }),
      });
      if (r.ok) {
        send('mediaRefreshAssets');
        stageBridge.notify('PASTA DO ACERVO MAPEADA!', 'blue');
      } else {
        const err = await r.json().catch(() => ({}));
        stageBridge.notify(err.error || 'Erro ao mapear pasta', 'red');
      }
    } finally {
      mappingFolder = false;
    }
  }

  async function uploadMediaFile(ev: Event) {
    const input = ev.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    uploading = true;
    try {
      const r = await fetch('/api/media/upload', {
        method: 'POST',
        headers: {
          'Content-Type': file.type || 'application/octet-stream',
          'X-File-Name': encodeURIComponent(file.name),
        },
        body: file,
      });
      if (r.ok) {
        const data = await r.json();
        send('mediaRefreshAssets');
        const srcUrl = data?.src || data?.url;
        if (srcUrl) {
          addAcervoAsLayer({ name: file.name, src: srcUrl, kind: file.type.startsWith('video/') ? 'video' : 'image' });
        }
      }
    } finally {
      uploading = false;
      input.value = '';
    }
  }
</script>

<div class="lt-wrap">
  <!-- ═══ HEADER TELEMETRY + QUICK ACTIONS ════════════════════════════════ -->
  <div class="lt-top">
    <div class="lt-top-left">
      <span class="mq-pill {scope === 'master' ? 'hdr' : editTarget === 'B' ? 'pvw' : 'pgm'}">
        <span class="mq-led {scope === 'master' ? 'on' : editTarget === 'B' ? 'ink' : 'air'}"></span>
        {scope === 'master' ? 'MASTER' : `DECK ${editTarget}`}
      </span>
      <span class="st-mono lt-tel" title="Motores ativos e VRAM FBO">
        {#if tree.length > 0}
          {telemetry.generativeActive} mot · {telemetry.fboVramMb || 0} MB
        {:else if scope === 'master'}
          {legacyGlobalLayers.length > 0 ? `${legacyGlobalLayers.length} cam` : 'Limpo'}
        {:else}
          1 motor · Direto
        {/if}
      </span>
    </div>
    <div class="mq-row" style="gap:4px;">
      <button
        type="button"
        class="mq-btn mini {addOpen ? 'gold-active' : 'primary'}"
        onclick={() => (addOpen = !addOpen)}
        title="Adicionar camada"
      >{addOpen ? 'Fechar' : '+ Camada'}</button>
      <button
        type="button"
        class="mq-btn mini"
        onclick={createGroupFromSelection}
        title={checkedIds.length > 0 ? `Agrupar ${checkedIds.length} camadas` : 'Criar grupo'}
      ><MqIcon name="group" size={12} /> {checkedIds.length > 0 ? `Agrupar (${checkedIds.length})` : '+ Grupo'}</button>
    </div>
  </div>

  <!-- ═══ UNIFIED ADD LAYER DRAWER ═════════════════════════════════════════ -->
  {#if addOpen}
    <div class="lt-add-drawer">
      <div class="lt-add-tabs">
        <button type="button" class="lt-subtab {addTab === 'engines' ? 'active' : ''}" onclick={() => (addTab = 'engines')}>Motores</button>
        <button type="button" class="lt-subtab {addTab === 'catalog' ? 'active' : ''}" onclick={() => (addTab = 'catalog')}>Catálogo ({catalogItems.length})</button>
        <button type="button" class="lt-subtab {addTab === 'acervo' ? 'active' : ''}" onclick={() => (addTab = 'acervo')}>Acervo ({acervoImages.length + acervoVideos.length})</button>
      </div>

      {#if addTab === 'engines'}
        <div class="lt-eng-grid">
          <button type="button" class="lt-eng-btn" onclick={() => quickAddEngine('hydra')}><MqIcon name="hydra" size={15} /><strong>Hydra</strong><small>Live Shader</small></button>
          <button type="button" class="lt-eng-btn" onclick={() => quickAddEngine('physarum')}><MqIcon name="physarum" size={15} /><strong>Physarum</strong><small>Agentes GPU</small></button>
          <button type="button" class="lt-eng-btn" onclick={() => quickAddEngine('p5')}><MqIcon name="p5" size={15} /><strong>p5.js</strong><small>Sketch 2D</small></button>
          <button type="button" class="lt-eng-btn" onclick={() => quickAddEngine('three')}><MqIcon name="three" size={15} /><strong>Three 3D</strong><small>Point Cloud</small></button>
          <button type="button" class="lt-eng-btn gold" onclick={() => quickAddEngine('deriva')}><MqIcon name="deriva" size={15} /><strong>DERIVA</strong><small>Pixels + Máscara</small></button>
          <button type="button" class="lt-eng-btn" onclick={() => quickAddEngine('camera')}><MqIcon name="camera" size={15} /><strong>Câmera</strong><small>UVC · 18 ML</small></button>
          <button type="button" class="lt-eng-btn" onclick={() => quickAddEngine('text')}><MqIcon name="text" size={15} /><strong>Texto</strong><small>23 Fontes</small></button>
          <button type="button" class="lt-eng-btn gold" onclick={() => quickAddEngine('group')}><MqIcon name="group" size={15} /><strong>Grupo</strong><small>Pasta c/ FX</small></button>
        </div>
      {:else if addTab === 'catalog'}
        <div class="mq-row" style="gap:4px;">
          <input class="mq-input" style="flex:1;" placeholder="Buscar script no catálogo…" bind:value={catalogSearch} />
          {#each ['all', 'hydra', 'physarum', 'p5', 'three', 'deriva'] as f}
            <button type="button" class="mq-btn mini {catalogEngine === f ? 'gold-active' : ''}" onclick={() => (catalogEngine = f)}>
              {f === 'all' ? 'Todos' : f === 'three' ? '3D' : f.toUpperCase()}
            </button>
          {/each}
        </div>
        <div class="lt-catalog-list">
          {#each catalogItems as sc (sc.id)}
            <button type="button" class="lt-cat-row" onclick={() => addCatalogSceneAsLayer(sc.id)}>
              <span class="lt-kind-pill" style="color:{KIND_META[sc.engineType]?.color || 'var(--muted)'}">{sc.engineType.toUpperCase()}</span>
              <span class="lt-cat-name">{sc.name}</span>
              <span class="st-mono" style="font-size:9.5px; color:var(--gold);">+ Camada</span>
            </button>
          {/each}
        </div>
      {:else}
        <div class="mq-row" style="justify-content:space-between; gap:4px;">
          <div class="mq-row" style="gap:4px;">
            <button type="button" class="mq-btn mini gold-active" disabled={mappingFolder} onclick={mapMediaFolder}>
              <MqIcon name="group" size={12} /> {mappingFolder ? 'Mapeando…' : 'Mapear Pasta'}
            </button>
            <label class="mq-btn mini" style="cursor:pointer;">
              <MqIcon name="upload" size={12} /> {uploading ? 'Enviando…' : 'Upload'}
              <input type="file" accept="image/*,video/*" style="display:none;" onchange={uploadMediaFile} />
            </label>
          </div>
          <button type="button" class="mq-btn mini" onclick={() => send('mediaRefreshAssets')} title="Recarregar acervo"><MqIcon name="reset" size={11} /></button>
        </div>
        {#if acervoFolders.length > 0}
          <div class="st-mono" style="font-size:9.5px; color:var(--dim); overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">
            Pastas: {acervoFolders.map((f: any) => f.label || f.path).join(' · ')}
          </div>
        {/if}
        {#if acervoImages.length === 0 && acervoVideos.length === 0}
          <div class="st-muted" style="padding:10px; text-align:center;">Nenhum arquivo mapeado. Use <strong>Mapear Pasta</strong> ou <strong>Upload</strong>.</div>
        {:else}
          <div class="lt-acervo-grid">
            {#each [...acervoImages, ...acervoVideos].slice(0, 48) as asset (asset.src)}
              <button type="button" class="lt-asset-card" onclick={() => addAcervoAsLayer(asset)} title={asset.name}>
                {#if asset.kind === 'video'}
                  <div class="lt-asset-vid"><MqIcon name="video" size={14} /></div>
                {:else}
                  <img src={asset.src} alt={asset.name} loading="lazy" />
                {/if}
                <span>{asset.name}</span>
              </button>
            {/each}
          </div>
        {/if}
      {/if}
    </div>
  {/if}

  <!-- ═══ ROOT COMPOSITION NODE ═════════════════════════════════════════════ -->
  <!-- svelte-ignore a11y_click_events_have_key_events a11y_no_static_element_interactions -->
  <div
    class="lt-node lt-root {selectedId === 'root' ? 'is-selected' : ''} {scope === 'master' ? 'is-master' : ''}"
    onclick={() => selectNode('root')}
  >
    <span class="lt-root-icon"><MqIcon name={scope === 'master' ? 'master' : 'create'} size={13} /></span>
    <div class="lt-node-main">
      <div class="lt-node-title">
        <strong>{scope === 'master' ? 'Saída Master' : `Saída · ${activeDeck?.name || '—'}`}</strong>
      </div>
      <div class="lt-node-meta">
        <span>{scope === 'master' ? 'Post-FX Master + Dimmer' : 'Post-FX Final'}</span>
        {#if rootFxCount > 0}
          <span class="lt-badge fx">FX·{rootFxCount}</span>
        {/if}
        {#if rootColorFilter !== 'off'}
          <span class="lt-badge mod">{rootColorFilter}</span>
        {/if}
      </div>
    </div>
  </div>

  <!-- ═══ LAYER & GROUP TREE ROWS (PHOTOSHOP TOP-DOWN ORDER) ═══════════════ -->
  <div class="lt-tree-list">
    {#if flatRows.length > 0}
      {#each flatRows as row (row.node.id)}
        {@const n = row.node}
        {@const meta = KIND_META[n.kind] || KIND_META.image}
        {@const fxCount = (n.fxStack || []).filter((l: any) => l.enabled !== false && l.effect && l.effect !== 'none').length}
        {@const isSel = selectedId === n.id}
        {@const isDropHere = dropTargetId === n.id}
        <!-- svelte-ignore a11y_click_events_have_key_events a11y_no_static_element_interactions -->
        <div
          animate:flip={{ duration: 220, easing: cubicOut }}
          class="lt-node {n.kind === 'group' ? 'is-group' : ''} {isSel ? 'is-selected' : ''} {n.visible === false || n.opacity <= 0.001 ? 'is-muted' : ''} {isDropHere ? `drop-${dropMode}` : ''}"
          style="margin-left:{row.depth * 14}px;"
          draggable="true"
          ondragstart={(e) => onDragStart(n.id, e)}
          ondragover={(e) => onDragOverRow(row, e)}
          ondrop={(e) => onDropRow(row, e)}
          ondragend={onDragEnd}
          onclick={() => selectNode(n.id)}
        >
          {#if row.depth > 0}
            <span class="lt-branch" aria-hidden="true">└</span>
          {/if}

          <input
            type="checkbox"
            class="lt-chk"
            checked={checkedIds.includes(n.id)}
            onclick={(e) => toggleChecked(n.id, e)}
            title="Marcar para agrupar"
          />

          <button
            type="button"
            class="lt-icon-btn {n.visible !== false ? 'on' : ''}"
            onclick={(e) => { e.stopPropagation(); send('ltUpdateNode', { scope, id: n.id, patch: { visible: n.visible === false } }); }}
            title={n.visible !== false ? 'Ocultar (0% GPU)' : 'Mostrar camada'}
          ><MqIcon name={n.visible !== false ? 'eye' : 'eye-off'} size={12} /></button>

          <button
            type="button"
            class="lt-icon-btn solo {n.solo ? 'on' : ''}"
            onclick={(e) => { e.stopPropagation(); send('ltUpdateNode', { scope, id: n.id, patch: { solo: !n.solo } }); }}
            title="Solo"
          >S</button>

          {#if n.kind === 'group'}
            <button
              type="button"
              class="lt-icon-btn"
              onclick={(e) => { e.stopPropagation(); send('ltUpdateNode', { scope, id: n.id, patch: { collapsed: !n.collapsed } }); }}
              title={n.collapsed ? 'Expandir grupo' : 'Recolher grupo'}
            >{n.collapsed ? '▸' : '▾'}</button>
          {/if}

          <span class="lt-kind-tag" style="color:{meta.color};"><MqIcon name={meta.icon} size={11} /> {meta.badge}</span>

          <div class="lt-node-main">
            {#if renamingId === n.id}
              <input
                class="mq-input lt-rename-input"
                bind:value={renameDraft}
                onclick={(e) => e.stopPropagation()}
                onblur={() => commitRename(n.id)}
                onkeydown={(e) => { if (e.key === 'Enter') commitRename(n.id); if (e.key === 'Escape') renamingId = null; }}
              />
            {:else}
              <div class="lt-node-title" ondblclick={(e) => startRename(n, e)} title="Duplo clique renomeia · Arraste reordena">
                <span>{n.name}</span>
                {#if n.kind === 'group'}
                  <span class="st-mono" style="font-size:9px; color:var(--dim);">({(n.children || []).length})</span>
                {/if}
              </div>
            {/if}
            <div class="lt-node-meta">
              <span class="st-mono">{Math.round((n.opacity ?? 1) * 100)}%</span>
              {#if n.blendMode && n.blendMode !== 'normal'}
                <span class="lt-badge blend">{BLEND_SHORT[n.blendMode] || n.blendMode.toUpperCase()}</span>
              {/if}
              {#if n.modulateMode && n.modulateMode !== 'none'}
                <span class="lt-badge mod">{n.modulateOnly ? 'SÓ ' : ''}{MOD_SHORT[n.modulateMode] || 'MOD'}</span>
              {/if}
              {#if fxCount > 0}
                <span class="lt-badge fx">FX·{fxCount}</span>
              {/if}
              {#if hasColorGrade(n)}
                <span class="lt-badge fx">COR</span>
              {/if}
              {#if n.mlEffect && n.mlEffect !== 'none'}
                <span class="lt-badge ml">ML</span>
              {/if}
            </div>
          </div>

          <div class="lt-node-actions" onclick={(e) => e.stopPropagation()}>
            <button type="button" class="lt-act" disabled={row.indexInParent >= row.siblingsCount - 1} onclick={() => moveRow(row, -1)} title="Subir"><MqIcon name="up" size={10} /></button>
            <button type="button" class="lt-act" disabled={row.indexInParent <= 0} onclick={() => moveRow(row, 1)} title="Descer"><MqIcon name="down" size={10} /></button>
            {#if n.kind === 'group'}
              <button type="button" class="lt-act" onclick={() => send('ltUngroup', { scope, id: n.id })} title="Desagrupar">⇪</button>
            {:else if scope === 'scene'}
              <button type="button" class="lt-act" onclick={() => send('ltPromoteToMaster', { id: n.id })} title="Enviar para Master"><MqIcon name="master" size={10} /></button>
            {/if}
            <button type="button" class="lt-act" onclick={() => send('ltDuplicateNode', { scope, id: n.id })} title="Duplicar"><MqIcon name="duplicate" size={10} /></button>
            <button type="button" class="lt-act danger" onclick={() => send('ltRemoveNode', { scope, id: n.id })} title="Remover"><MqIcon name="close" size={10} /></button>
          </div>
        </div>
      {/each}
    {:else if isLegacySceneMode}
      <!-- Seamless Virtual Base View for legacy v1 scenes (1-click auto-migration on any tree action!) -->
      {#each [...legacySceneLayers].reverse() as lyr (lyr.id)}
        {@const meta = KIND_META[lyr.kind] || KIND_META.image}
        <!-- svelte-ignore a11y_click_events_have_key_events a11y_no_static_element_interactions -->
        <div
          class="lt-node"
          onclick={() => { send('ltMigrateActive'); }}
          title="Camada da cena — clique para editar na Árvore Unificada v1.0"
        >
          <span class="lt-kind-tag" style="color:{meta.color}; border-color:{meta.color}44;">{meta.icon} {meta.badge}</span>
          <div class="lt-node-main">
            <div class="lt-node-title"><span>{lyr.name}</span></div>
            <div class="lt-node-meta">
              <span class="st-mono">{Math.round((lyr.opacity ?? 1) * 100)}%</span>
              <span class="lt-badge blend">{BLEND_SHORT[lyr.blendMode] || 'NORM'}</span>
            </div>
          </div>
        </div>
      {/each}

      {#if activeDeck && activeDeck.engineType !== 'media'}
        {@const meta = KIND_META[activeDeck.engineType] || KIND_META.hydra}
        <!-- svelte-ignore a11y_click_events_have_key_events a11y_no_static_element_interactions -->
        <div
          class="lt-node {selectedId === '__legacy_base__' ? 'is-selected' : ''}"
          onclick={() => {
            onSelectVirtualBase?.(true);
            send('ltSelectNode', { scope, id: '__legacy_base__' });
          }}
        >
          <span class="lt-icon-btn on" aria-hidden="true"><MqIcon name="eye" size={12} /></span>
          <span class="lt-kind-tag" style="color:{meta.color};"><MqIcon name={meta.icon} size={11} /> {meta.badge}</span>
          <div class="lt-node-main">
            <div class="lt-node-title">
              <strong>{activeDeck.name}</strong>
              <span class="st-mono" style="font-size:9px; color:var(--dim);">BASE</span>
            </div>
            <div class="lt-node-meta">
              <span class="st-mono">100%</span>
              <span>{(activeDeck.sceneParams?.length || 0) + (activeDeck.scriptCCs?.length || 0)} controles</span>
            </div>
          </div>
          <button
            type="button"
            class="mq-btn mini"
            onclick={(e) => { e.stopPropagation(); send('ltMigrateActive'); }}
            title="Promover cena para Árvore Editável (Blend, Modulate, Grupos e FX por camada)"
          >✦ Árvore</button>
        </div>
      {:else}
        <div class="lt-empty">
          Cena limpa — clique em <strong>+ Camada</strong> acima para adicionar Hydra, Physarum, p5.js, 3D, Acervo, Câmera ou Texto.
        </div>
      {/if}
    {:else}
      <div class="lt-empty">
        {#if scope === 'master'}
          Master sem camadas. Use <strong>+ Camada</strong> para adicionar texto, mídia, câmera ou grupo fixo acima das cenas.
        {:else}
          Sem camadas. Clique em <strong>+ Camada</strong>.
        {/if}
      </div>
    {/if}
  </div>
</div>

<style>
  .lt-wrap {
    display: flex;
    flex-direction: column;
    gap: 6px;
    min-height: 0;
    height: 100%;
  }
  .lt-top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
    flex-wrap: wrap;
  }
  .lt-top-left {
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .lt-tel {
    font-size: 9.5px;
    color: var(--muted);
  }

  /* Add Layer Drawer */
  .lt-add-drawer {
    background: var(--void);
    border: 1px solid var(--gold);
    border-radius: 2px;
    padding: 7px;
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .lt-add-tabs {
    display: flex;
    gap: 4px;
    border-bottom: 1px solid var(--line);
    padding-bottom: 5px;
  }
  .lt-subtab {
    flex: 1;
    appearance: none;
    background: var(--card);
    border: 1px solid var(--line);
    color: var(--muted);
    font-family: var(--mono);
    font-size: 10px;
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    padding: 4px 6px;
    border-radius: 2px;
    cursor: pointer;
  }
  .lt-subtab.active {
    background: var(--gold-bg);
    border-color: var(--gold);
    color: var(--gold);
  }
  .lt-eng-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(92px, 1fr));
    gap: 5px;
  }
  .lt-eng-btn {
    appearance: none;
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 3px;
    padding: 6px 7px;
    background: var(--card);
    border: 1px solid var(--line-strong);
    border-radius: 2px;
    color: var(--ink);
    cursor: pointer;
    text-align: left;
  }
  .lt-eng-btn:hover { background: var(--card-hi); border-color: var(--gold); }
  .lt-eng-btn.gold { border-color: rgba(223, 176, 106, 0.55); background: var(--gold-bg); }
  .lt-eng-btn strong { font-size: 10.5px; }
  .lt-eng-btn small { font-size: 9px; color: var(--muted); }

  .lt-catalog-list {
    max-height: 185px;
    overflow-y: auto;
    display: flex;
    flex-direction: column;
    gap: 3px;
  }
  .lt-cat-row {
    appearance: none;
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 4px 7px;
    background: var(--card);
    border: 1px solid var(--line);
    border-radius: 2px;
    color: var(--ink);
    font-size: 10.5px;
    cursor: pointer;
    text-align: left;
  }
  .lt-cat-row:hover { border-color: var(--gold); background: var(--card-hi); }
  .lt-cat-name { flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .lt-kind-pill { font-family: var(--mono); font-size: 9px; font-weight: 700; min-width: 52px; }

  .lt-acervo-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(74px, 1fr));
    gap: 5px;
    max-height: 180px;
    overflow-y: auto;
  }
  .lt-asset-card {
    appearance: none;
    display: flex;
    flex-direction: column;
    gap: 3px;
    padding: 3px;
    background: var(--card);
    border: 1px solid var(--line);
    border-radius: 2px;
    cursor: pointer;
    overflow: hidden;
  }
  .lt-asset-card:hover { border-color: var(--gold); }
  .lt-asset-card img { width: 100%; height: 42px; object-fit: cover; border-radius: 1px; background: #000; }
  .lt-asset-vid {
    width: 100%; height: 42px; display: flex; align-items: center; justify-content: center;
    background: #141210; color: var(--gold); font-family: var(--mono); font-size: 9.5px; border-radius: 1px;
  }
  .lt-asset-card span {
    font-size: 9px; color: var(--muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; width: 100%;
  }

  /* Tree List & Nodes */
  .lt-tree-list {
    display: flex;
    flex-direction: column;
    gap: 4px;
    overflow-y: auto;
    flex: 1;
    min-height: 0;
  }
  .lt-node {
    display: flex;
    align-items: center;
    gap: 5px;
    padding: 5px 7px;
    border-radius: 2px;
    background: var(--void);
    border: 1px solid var(--line);
    cursor: pointer;
    transition: border-color 90ms ease, background 90ms ease;
    position: relative;
  }
  .lt-node:hover { border-color: var(--line-strong); background: #1a1816; }
  .lt-node.is-group { background: rgba(223, 176, 106, 0.05); border-color: rgba(223, 176, 106, 0.25); }
  .lt-node.is-selected {
    border-color: var(--gold);
    background: rgba(223, 176, 106, 0.11);
    box-shadow: inset 2px 0 0 var(--gold);
  }
  .lt-node.is-muted { opacity: 0.45; }
  .lt-node.lt-root { background: var(--card); border-color: var(--line-strong); }
  .lt-node.lt-root.is-master { border-color: rgba(223, 176, 106, 0.45); }
  .lt-node.drop-before { border-top: 2px solid var(--gold); }
  .lt-node.drop-after { border-bottom: 2px solid var(--gold); }
  .lt-node.drop-inside { outline: 1px dashed var(--gold); background: rgba(223, 176, 106, 0.16); }

  .lt-root-icon { color: var(--gold); width: 18px; display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0; }
  .lt-branch { color: var(--dim); font-family: var(--mono); font-size: 11px; margin-right: -2px; }
  .lt-chk { accent-color: var(--gold); cursor: pointer; margin: 0; }
  .lt-icon-btn {
    appearance: none; background: transparent; border: 1px solid transparent; color: var(--dim);
    border-radius: 2px; width: 20px; height: 20px; padding: 0; font-size: 10px; cursor: pointer;
    display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0;
  }
  .lt-icon-btn.on { color: var(--ink); }
  .lt-icon-btn.solo { font-family: var(--mono); font-weight: 700; font-size: 9.5px; }
  .lt-icon-btn.solo.on { background: var(--gold); color: var(--inv-ink); border-color: var(--gold); }
  .lt-icon-btn:hover { border-color: var(--line-strong); color: var(--gold); }

  .lt-kind-tag {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    font-family: var(--mono);
    font-size: 8.5px;
    font-weight: 700;
    letter-spacing: 0.04em;
    padding: 2px 5px;
    border-radius: 2px;
    border: 1px solid var(--line);
    background: var(--card);
    white-space: nowrap;
    flex-shrink: 0;
  }
  .lt-node-main {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 1px;
  }
  .lt-node-title {
    display: flex;
    align-items: center;
    gap: 5px;
    font-size: 10.5px;
    font-weight: 600;
    color: var(--ink);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .lt-node-meta {
    display: flex;
    align-items: center;
    gap: 4px;
    flex-wrap: wrap;
    font-size: 9px;
    color: var(--muted);
  }
  .lt-badge {
    font-family: var(--mono);
    font-size: 8px;
    font-weight: 700;
    letter-spacing: 0.04em;
    padding: 0 4px;
    border-radius: 1px;
    border: 1px solid var(--line);
  }
  .lt-badge.blend { color: var(--ink); border-color: var(--line-strong); background: var(--card); }
  .lt-badge.mod { color: var(--gold); border-color: rgba(223, 176, 106, 0.45); background: var(--gold-bg); }
  .lt-badge.fx { color: var(--gold); border-color: rgba(223, 176, 106, 0.45); background: var(--gold-bg); }
  .lt-badge.ml { color: var(--red); border-color: rgba(217, 98, 76, 0.45); background: var(--red-bg); }

  .lt-node-actions {
    display: flex;
    align-items: center;
    gap: 2px;
    flex-shrink: 0;
  }
  .lt-act {
    appearance: none; background: var(--card); border: 1px solid var(--line); color: var(--muted);
    border-radius: 2px; width: 20px; height: 20px; padding: 0; font-size: 10px; cursor: pointer;
    display: inline-flex; align-items: center; justify-content: center;
  }
  .lt-act:hover:not(:disabled) { border-color: var(--gold); color: var(--ink); }
  .lt-act.danger:hover:not(:disabled) { border-color: var(--red); color: var(--red); }
  .lt-act:disabled { opacity: 0.3; cursor: not-allowed; }
  .lt-rename-input { padding: 2px 5px; font-size: 10.5px; width: 100%; }
  .lt-empty {
    padding: 12px 10px;
    border: 1px dashed var(--line-strong);
    border-radius: 2px;
    color: var(--muted);
    font-size: 10.5px;
    text-align: center;
    line-height: 1.45;
  }
</style>
