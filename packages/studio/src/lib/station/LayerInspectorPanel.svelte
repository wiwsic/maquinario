<script lang="ts">
  // ═══════════════════════════════════════════════════════════════════════════
  // packages/studio/src/lib/station/LayerInspectorPanel.svelte
  //
  // Inspetor Contextual Dinâmico (Maquinário v1.0 · Layer-First):
  //   - Reage automaticamente ao nó selecionado na `LayerTreePanel`:
  //       1. `root` (◉ Saída da Cena / ★ Saída Master): Post-FX + 40 Paletas +
  //          Filtro de Cor + Dimmer (Master).
  //       2. `__legacy_base__` (Cena v1 direta): Controles `vj.param` / `_cc`,
  //          Live Code e Post-FX da Cena.
  //       3. `📁 Grupo`: Opacidade, 10 Blends, 8 Modulates estilo Hydra +
  //          "Só Modular", Transform 2D e Post-FX compartilhado do Grupo!
  //       4. Camada Generativa (`hydra`, `physarum`, `p5`, `three`): Controles
  //          próprios, Blend & 8 Modulates, Post-FX da Camada e Live Code!
  //       5. Camada Mídia/Câmera/Texto: Fonte (Câmera+Espelho / Vídeo / 23 Fontes),
  //          Blend & 8 Modulates, Post-FX da Camada, 🧠 ML (18 efeitos) e Transform!
  // ═══════════════════════════════════════════════════════════════════════════
  import {
    stageBridge,
    FX_CATALOG,
    FX_CATEGORIES,
    FX_CATEGORY_TAG,
    getFxLabel,
    COLOR_FILTERS,
    SHADER_PALETTE_CATS,
    SHADER_COLOR_PRESETS,
  } from '$lib/apofenia/bridge.svelte';
  import MlEffectPicker from './MlEffectPicker.svelte';
  import ParamControlDeck, { type ParamItem, type ParamSection } from './ParamControlDeck.svelte';
  import XyMorphPad, { type MorphParamSlot } from './XyMorphPad.svelte';
  import DerivaPanel from './DerivaPanel.svelte';
  import MqIcon from './MqIcon.svelte';

  let {
    scope = 'scene',
    onOpenMod,
    onToggleTransform,
  }: {
    scope?: 'scene' | 'master';
    onOpenMod?: (
      ev: MouseEvent,
      key: string,
      label: string,
      ltNodeId?: string,
      ltScope?: 'scene' | 'master',
      paramMeta?: { min: number; max: number; step?: number; value: number }
    ) => void;
    onToggleTransform?: (nodeId: string, scope: 'scene' | 'master') => void;
  } = $props();

  let st = $derived(stageBridge.state);
  let editTarget = $derived<'A' | 'B'>(st?.editTarget === 'B' ? 'B' : 'A');
  let activeDeck = $derived(editTarget === 'B' ? st?.deckB : st?.deckA);
  let ltSnap = $derived(scope === 'master' ? st?.master?.layerTree : activeDeck?.layerTree);
  let tree = $derived<any[]>(ltSnap?.tree || []);
  let selectedId = $derived<string>(ltSnap?.selectedNodeId || 'root');
  let selectedInfo = $derived<any>(ltSnap?.selectedInfo || null);

  function findNode(list: any[], id: string): any {
    for (const n of list || []) {
      if (n.id === id) return n;
      if (n.kind === 'group' && Array.isArray(n.children)) {
        const hit = findNode(n.children, id);
        if (hit) return hit;
      }
    }
    return null;
  }

  let selectedNode = $derived<any>(
    selectedId && selectedId !== 'root' && selectedId !== '__legacy_base__' ? findNode(tree, selectedId) : null
  );
  let isGenerative = $derived(selectedNode && ['hydra', 'physarum', 'p5', 'three', 'deriva'].includes(selectedNode.kind));
  let isDeriva = $derived(selectedNode?.kind === 'deriva');
  let isGroup = $derived(selectedNode?.kind === 'group');
  let isMediaNode = $derived(selectedNode && ['video', 'image', 'gif', 'camera', 'text'].includes(selectedNode.kind));
  let isLegacyBase = $derived(scope === 'scene' && tree.length === 0 && selectedId === '__legacy_base__');

  // Sub-tabs state
  let subTab = $state<'controls' | 'morph' | 'blend' | 'color' | 'fx' | 'ml' | 'code'>('controls');
  let fxCategory = $state('all');
  let fxAppendMode = $state(false);
  let fxPickerOpen = $state(false);
  let fxQuery = $state('');
  let palCategory = $state('all');
  let palPickerOpen = $state(false);
  let liveCodeDraft = $state('');
  let lastCodeKey = '';

  const FX_FAVS_KEY = 'maquinario:fx-favs:v1';
  const DEFAULT_FX_FAVS = [
    'axonometric-terraces',
    'fluted-glass',
    'voxel-dda',
    'brise-soleil',
    'basalt-hex',
    'steel-engrave',
    'density-bars',
    'marching-iso',
    'lasercut-paper',
    'caustics-resin',
  ];
  function loadFxFavs(): string[] {
    if (typeof window === 'undefined') return [...DEFAULT_FX_FAVS];
    try {
      const raw = window.localStorage.getItem(FX_FAVS_KEY);
      if (!raw) return [...DEFAULT_FX_FAVS];
      const arr = JSON.parse(raw);
      return Array.isArray(arr) ? arr.filter((x) => typeof x === 'string') : [...DEFAULT_FX_FAVS];
    } catch {
      return [...DEFAULT_FX_FAVS];
    }
  }
  let fxFavs = $state<string[]>(loadFxFavs());
  function toggleFxFav(id: string) {
    if (fxFavs.includes(id)) fxFavs = fxFavs.filter((x) => x !== id);
    else fxFavs = [...fxFavs, id];
    if (typeof window !== 'undefined') {
      try { window.localStorage.setItem(FX_FAVS_KEY, JSON.stringify(fxFavs)); } catch {}
    }
  }
  function normText(s: string): string {
    return s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  }

  const LAYER_COLOR_PRESETS = [
    { id: 'orig',  label: 'Original',    patch: { brightness: 1, contrast: 1, saturation: 1, hue: 0, blur: 0, sepia: 0, invert: 0, tintAmt: 0 } },
    { id: 'bw',    label: 'P&B',         patch: { brightness: 1, contrast: 1.35, saturation: 0, hue: 0, blur: 0, sepia: 0, invert: 0, tintAmt: 0 } },
    { id: 'hi',    label: 'Alto Contr.', patch: { brightness: 1.05, contrast: 1.9, saturation: 1.25, hue: 0, blur: 0, sepia: 0, invert: 0, tintAmt: 0 } },
    { id: 'neg',   label: 'Negativo',    patch: { brightness: 1, contrast: 1.15, saturation: 0.3, hue: 0, blur: 0, sepia: 0, invert: 1, tintAmt: 0 } },
    { id: 'sepia', label: 'Sépia',       patch: { brightness: 0.96, contrast: 1.15, saturation: 0.8, hue: 0, blur: 0, sepia: 0.88, invert: 0, tintAmt: 0 } },
    { id: 'dream', label: 'Suave',       patch: { brightness: 1.1, contrast: 0.9, saturation: 0.78, hue: 0, blur: 3.5, sepia: 0.12, invert: 0, tintAmt: 0 } },
    { id: 'amber', label: 'Âmbar Tint',  patch: { brightness: 1.04, contrast: 1.25, saturation: 0.2, hue: 0, blur: 0, sepia: 0, invert: 0, tintColor: '#dfb06a', tintAmt: 0.8 } },
  ];

  const TINT_SWATCHES = [
    { label: 'Ouro',    hex: '#dfb06a' },
    { label: 'Carmim',  hex: '#d9624c' },
    { label: 'Cobalto', hex: '#789cf5' },
    { label: 'Violeta', hex: '#b08af7' },
    { label: 'Ciano',   hex: '#4dc9e6' },
    { label: 'Papel',   hex: '#ede7dc' },
  ];

  const LAYER_FIT_OPTIONS = [
    { id: 'cover',   label: 'Preencher (Cover)' },
    { id: 'contain', label: 'Inteiro (Contain)' },
    { id: 'stretch', label: 'Esticar (Stretch)' },
  ];

  let nodeHasColorGrade = $derived.by(() => {
    const n = selectedNode;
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
  });

  // Auto-select sensible sub-tab when switching node types
  let lastSelId = '';
  $effect(() => {
    const id = selectedNode?.id || selectedId;
    if (id !== lastSelId) {
      lastSelId = id;
      if (isGroup) subTab = 'blend';
      else if (isGenerative) subTab = 'controls';
      else if (isMediaNode) subTab = 'blend';
      else if (isLegacyBase) subTab = 'controls';
      else subTab = 'fx';
    }
  });

  $effect(() => {
    if (selectedNode && isGenerative) {
      const k = `${selectedNode.id}:${selectedInfo?.code?.length || 0}`;
      if (k !== lastCodeKey) {
        lastCodeKey = k;
        liveCodeDraft = selectedInfo?.code || selectedNode.source?.code || '';
      }
    } else if (isLegacyBase) {
      const k = `legacy:${activeDeck?.sceneId || ''}:${st?.liveCode?.code?.length || 0}`;
      if (k !== lastCodeKey) {
        lastCodeKey = k;
        liveCodeDraft = st?.liveCode?.code || '';
      }
    }
  });

  let blendModes = $derived<any[]>(ltSnap?.blendModes || st?.layers?.blendModes || []);
  let modulateModes = $derived<any[]>(ltSnap?.modulateModes || st?.layers?.modulateModes || []);
  let mlEffects = $derived<any[]>(st?.visionML?.effects || []);
  let textFonts = $derived<any[]>(st?.layers?.textFonts || []);
  let textStyles = $derived<any[]>(st?.layers?.textStyles || []);
  let textColors = $derived<any[]>(st?.layers?.textColors || []);
  let textAnims = $derived<string[]>(st?.layers?.textAnims || ['none', 'pulse', 'float', 'shake', 'strobe']);

  let filteredFx = $derived.by(() => {
    const q = normText(fxQuery.trim());
    return FX_CATALOG.filter((item) => {
      if (item.id === 'none') return false;
      if (q) {
        return (
          normText(item.label).includes(q) ||
          normText(item.id).includes(q) ||
          normText(FX_CATEGORY_TAG[item.category] || item.category).includes(q)
        );
      }
      if (fxCategory === 'fav') return fxFavs.includes(item.id);
      return fxCategory === 'all' || item.category === fxCategory;
    });
  });
  let filteredPalettes = $derived(
    palCategory === 'all' ? SHADER_COLOR_PRESETS : SHADER_COLOR_PRESETS.filter((p) => p.cat === palCategory)
  );
  let activeFxLabel = $derived.by(() => {
    const layers = fxState.layers;
    if (!layers || layers.length === 0) return 'Nenhum (OFF)';
    const cur = layers[fxState.selectedIndex] || layers[0];
    const base = getFxLabel(cur?.effect || 'none');
    return layers.length > 1 ? `${base} (+${layers.length - 1})` : base;
  });
  let activePaletteLabel = $derived.by(() => {
    const c = fxState.colors;
    if (!c) return '';
    const bg = (c.bg || '').toLowerCase();
    const fg = (c.fg || '').toLowerCase();
    const hit = SHADER_COLOR_PRESETS.find((p) => p.bg.toLowerCase() === bg && p.fg.toLowerCase() === fg);
    return hit ? hit.label : 'Personalizada';
  });

  function stepTargetFx(dir: -1 | 1) {
    const pool = filteredFx.length > 0 ? filteredFx : FX_CATALOG.filter((i) => i.id !== 'none');
    if (pool.length === 0) return;
    const curId = fxState.layers[fxState.selectedIndex]?.effect || fxState.layers[0]?.effect || '';
    const idx = pool.findIndex((i) => i.id === curId);
    const nextIdx = idx < 0 ? (dir > 0 ? 0 : pool.length - 1) : (idx + dir + pool.length) % pool.length;
    const prevAppend = fxAppendMode;
    fxAppendMode = false;
    setTargetFx(pool[nextIdx].id);
    fxAppendMode = prevAppend;
  }

  function send(action: string, payload?: any) {
    stageBridge.send(action, payload);
  }

  function patchNode(patch: Record<string, any>) {
    if (!selectedNode) return;
    send('ltUpdateNode', { scope, id: selectedNode.id, patch });
  }

  function applyPaletteToTarget(pal: { bg: string; fg: string; accent: string }) {
    if (selectedNode) {
      send('ltSetNodeFxColor', { scope, id: selectedNode.id, slot: 'bg', hex: pal.bg });
      send('ltSetNodeFxColor', { scope, id: selectedNode.id, slot: 'fg', hex: pal.fg });
      send('ltSetNodeFxColor', { scope, id: selectedNode.id, slot: 'accent', hex: pal.accent });
    } else if (scope === 'master') {
      send('masterSetFxColor', { slot: 'bg', hex: pal.bg });
      send('masterSetFxColor', { slot: 'fg', hex: pal.fg });
      send('masterSetFxColor', { slot: 'accent', hex: pal.accent });
    } else {
      send('setFxColor', { slot: 'bg', hex: pal.bg });
      send('setFxColor', { slot: 'fg', hex: pal.fg });
      send('setFxColor', { slot: 'accent', hex: pal.accent });
    }
  }

  function swapBgFg(cols: any) {
    if (!cols) return;
    applyPaletteToTarget({ bg: cols.fg, fg: cols.bg, accent: cols.accent });
  }

  function randomPalette() {
    const pool = filteredPalettes.length ? filteredPalettes : SHADER_COLOR_PRESETS;
    const pick = pool[Math.floor(Math.random() * pool.length)];
    if (pick) applyPaletteToTarget(pick);
  }

  // Unified Post-FX state for whichever target is active (Node, Scene Root, or Master Root)
  let fxState = $derived.by(() => {
    if (selectedNode) {
      return {
        label: `${selectedNode.kind === 'group' ? 'Grupo' : 'Camada'}: ${selectedNode.name}`,
        layers: selectedInfo?.fxStack?.layers || selectedNode.fxStack || [],
        selectedIndex: selectedInfo?.fxStack?.selectedIndex ?? 0,
        params: selectedInfo?.fxParams || [],
        colors: selectedInfo?.fxColors || null,
        colorFilter: selectedNode.colorFilter || 'off',
        isNode: true,
        isMaster: scope === 'master',
      };
    }
    if (scope === 'master') {
      return {
        label: '★ Post-FX Master (Pós-Mixer)',
        layers: st?.master?.fxStack?.layers || [],
        selectedIndex: st?.master?.fxStack?.selectedIndex ?? 0,
        params: st?.master?.fxParams || [],
        colors: st?.master?.fxColors || null,
        colorFilter: st?.master?.colorFilter || 'off',
        isNode: false,
        isMaster: true,
      };
    }
    return {
      label: `Post-FX da Cena (Deck ${editTarget})`,
      layers: activeDeck?.fxStack?.layers || [],
      selectedIndex: activeDeck?.fxStack?.selectedIndex ?? 0,
      params: activeDeck?.fxParams || [],
      colors: activeDeck?.fxColors || null,
      colorFilter: activeDeck?.colorFilter || 'off',
      isNode: false,
      isMaster: false,
    };
  });

  function setTargetFx(effect: string) {
    if (selectedNode) {
      send('ltSetNodeFx', { scope, id: selectedNode.id, effect, append: fxAppendMode });
    } else if (scope === 'master') {
      send('masterSetFx', { effect, append: fxAppendMode });
    } else {
      send('setFx', { effect, append: fxAppendMode });
    }
  }

  function setTargetFxParam(key: string, value: number) {
    if (selectedNode) {
      send('ltSetNodeFxParam', { scope, id: selectedNode.id, key, value });
    } else if (scope === 'master') {
      send('masterSetFxParam', { key, value });
    } else {
      send('setFxParam', { key, value });
    }
  }

  function setTargetFxColor(slot: 'bg' | 'fg' | 'accent', hex: string) {
    if (selectedNode) {
      send('ltSetNodeFxColor', { scope, id: selectedNode.id, slot, hex });
    } else if (scope === 'master') {
      send('masterSetFxColor', { slot, hex });
    } else {
      send('setFxColor', { slot, hex });
    }
  }

  function setTargetColorFilter(filter: string) {
    if (selectedNode) {
      send('ltSetNodeColorFilter', { scope, id: selectedNode.id, filter });
    } else if (scope === 'master') {
      send('masterSetColorFilter', filter);
    } else {
      send('setColorFilter', filter);
    }
  }

  function resetTargetFx() {
    if (selectedNode) send('ltResetNodeFx', { scope, id: selectedNode.id });
    else if (scope === 'master') send('masterResetFxParams');
    else send('resetFxParams');
  }

  function fxStackOp(op: 'toggle' | 'select' | 'remove', idx: number) {
    if (selectedNode) {
      send('ltFxStackAction', { scope, id: selectedNode.id, action: op, index: idx });
    } else if (scope === 'master') {
      const cmd = op === 'toggle' ? 'masterFxStackToggle' : op === 'select' ? 'masterFxStackSelect' : 'masterFxStackRemove';
      send(cmd, idx);
    } else {
      const cmd = op === 'toggle' ? 'fxStackToggle' : op === 'select' ? 'fxStackSelect' : 'fxStackRemove';
      send(cmd, idx);
    }
  }
</script>

{#snippet renderPostFxEditor()}
  <div class="mq-row" style="justify-content:space-between; gap:4px;">
    <span class="mq-pill {fxState.isMaster ? 'hdr' : editTarget === 'B' ? 'pvw' : 'pgm'}">{fxState.label}</span>
    <div class="mq-row" style="gap:3px;">
      <button
        type="button"
        class="mq-btn mini {fxAppendMode ? 'gold-active' : ''}"
        onclick={() => (fxAppendMode = !fxAppendMode)}
        title={fxAppendMode ? 'Clique em shaders para empilhar na cadeia' : 'Clique em shaders para trocar o efeito ativo'}
      >{fxAppendMode ? '+ Empilhar' : '↺ Trocar'}</button>
      <button type="button" class="mq-btn mini" onclick={resetTargetFx} title="Restaurar parâmetros padrão do shader">Reset</button>
    </div>
  </div>

  <!-- Compact 1-Line Post-FX Selector Bar + Anchored Zero-CLS Popover -->
  <div class="fx-anchor-wrap">
    <div class="fx-bar">
      <button
        type="button"
        class="fx-trigger {fxPickerOpen ? 'is-open' : ''} {fxState.layers.length > 0 ? 'has-fx' : ''}"
        onclick={() => { fxPickerOpen = !fxPickerOpen; if (fxPickerOpen) palPickerOpen = false; }}
        title="Abrir catálogo pesquisável de Post-FX (Zero Layout Shift)"
      >
        <span class="mq-led {fxState.layers.length > 0 ? 'on' : ''}"></span>
        <span class="fx-trigger-lbl">{activeFxLabel}</span>
        <span class="fx-trigger-caret">{fxPickerOpen ? '▴' : '▾'}</span>
      </button>
      <button type="button" class="mq-btn mini fx-step" onclick={() => stepTargetFx(-1)} title="Shader anterior">‹</button>
      <button type="button" class="mq-btn mini fx-step" onclick={() => stepTargetFx(1)} title="Próximo shader">›</button>
      {#if fxState.layers.length > 0}
        <button type="button" class="mq-btn mini danger" onclick={() => setTargetFx('none')} title="Desligar Post-FX">OFF</button>
      {/if}
    </div>

    <!-- Floating Zero-CLS Searchable Shader Catalog -->
    {#if fxPickerOpen}
      <div class="fx-drawer is-popover" role="dialog" aria-label="Catálogo Post-FX">
        <div class="fx-search-row">
          <input
            type="text"
            class="st-input fx-search-inp"
            placeholder="Buscar shader (ex.: terraços, vidro, barcode, riso)…"
            bind:value={fxQuery}
            onkeydown={(e) => { if (e.key === 'Escape') fxPickerOpen = false; }}
          />
          {#if fxQuery}
            <button type="button" class="mq-btn mini" onclick={() => (fxQuery = '')}>×</button>
          {/if}
          <button type="button" class="mq-btn mini" onclick={() => (fxPickerOpen = false)} title="Recolher catálogo">Fechar</button>
        </div>

        <div class="fx-cats-scroll">
          {#each FX_CATEGORIES as cat (cat.id)}
            <button
              type="button"
              class="fx-cat-pill {!fxQuery && fxCategory === cat.id ? 'active' : ''}"
              onclick={() => { fxQuery = ''; fxCategory = cat.id; }}
            >{cat.label}</button>
          {/each}
        </div>

        <div class="fx-list-scroll">
          {#if filteredFx.length === 0}
            <div class="st-muted" style="padding:10px 6px; text-align:center;">
              Nenhum shader encontrado{fxCategory === 'fav' && !fxQuery ? ' nos favoritos (clique em ★).' : '.'}
            </div>
          {:else}
            {#each filteredFx as eff (eff.id)}
              {@const isOn = fxState.layers.some((l: any) => l.effect === eff.id)}
              {@const isFav = fxFavs.includes(eff.id)}
              <div class="fx-item-row {isOn ? 'is-on' : ''}">
                <button
                  type="button"
                  class="fx-item-main"
                  onclick={() => setTargetFx(eff.id)}
                  title="{eff.label} · {FX_CATEGORY_TAG[eff.category]}"
                >
                  <span class="mq-led {isOn ? 'on' : ''}"></span>
                  <span class="fx-item-name">{eff.label}</span>
                  <span class="fx-item-cat">{FX_CATEGORY_TAG[eff.category]}</span>
                </button>
                <button
                  type="button"
                  class="fx-fav-btn {isFav ? 'is-fav' : ''}"
                  onclick={() => toggleFxFav(eff.id)}
                  title={isFav ? 'Remover dos favoritos' : 'Favoritar shader'}
                >{isFav ? '★' : '☆'}</button>
              </div>
            {/each}
          {/if}
        </div>
      </div>
    {/if}
  </div>

  <!-- Active FX Chain Pills (clean shader names, bypass & remove) -->
  {#if fxState.layers.length > 0}
    <div class="fx-stack-row">
      {#each fxState.layers as sl, idx (idx)}
        <div class="fx-stack-pill {idx === fxState.selectedIndex ? 'is-sel' : ''} {sl.enabled === false ? 'is-off' : ''}">
          <button type="button" class="fx-sp-btn" onclick={() => fxStackOp('toggle', idx)} title="Ligar/Bypass">
            <span class="mq-led {sl.enabled !== false ? 'on' : ''}"></span>
          </button>
          <button type="button" class="fx-sp-name" onclick={() => fxStackOp('select', idx)}>{getFxLabel(sl.effect)}</button>
          <button type="button" class="fx-sp-btn del" onclick={() => fxStackOp('remove', idx)} title="Remover">×</button>
        </div>
      {/each}
    </div>
  {/if}

  <!-- Compact 1-Line Color Filter Strip (10 options on ONE sleek row!) -->
  <div class="cf-bar" role="group" aria-label="Filtro de Cor">
    <span class="cf-lbl">COR</span>
    <button
      type="button"
      class="cf-off {fxState.colorFilter === 'off' ? 'active' : ''}"
      onclick={() => setTargetColorFilter('off')}
      title="Sem filtro de cor"
    >OFF</button>
    <div class="cf-swatches">
      {#each COLOR_FILTERS.filter((c) => c.id !== 'off') as cf (cf.id)}
        <button
          type="button"
          class="cf-chip {fxState.colorFilter === cf.id ? 'active' : ''}"
          style="--cf:{cf.dot};"
          onclick={() => setTargetColorFilter(cf.id)}
          title="Filtro: {cf.label}"
          aria-label="Filtro {cf.label}"
        ></button>
      {/each}
    </div>
    <span class="cf-val">{fxState.colorFilter === 'off' ? '—' : fxState.colorFilter.toUpperCase()}</span>
  </div>

  <!-- Collapsible 1-Line Shader Palettes Bar (40 Paletas) -->
  {#if fxState.colors}
    <div class="pal-compact-wrap">
      <div class="pal-compact-head">
        <button
          type="button"
          class="pal-trigger"
          onclick={() => { palPickerOpen = !palPickerOpen; if (palPickerOpen) fxPickerOpen = false; }}
          title="Abrir 40 paletas e seletor de cores do shader (Zero Layout Shift)"
        >
          <span class="mq-pal-dots">
            <i style="background:{fxState.colors.bg}"></i>
            <i style="background:{fxState.colors.fg}"></i>
            <i style="background:{fxState.colors.accent}"></i>
          </span>
          <span class="pal-trigger-lbl">{activePaletteLabel}</span>
          <span class="fx-trigger-caret">{palPickerOpen ? '▴' : '▾'}</span>
        </button>
        <button type="button" class="mq-btn mini" onclick={() => swapBgFg(fxState.colors)} title="Inverter Fundo e Principal">⇄</button>
        <button type="button" class="mq-btn mini" onclick={randomPalette} title="Sortear paleta"><MqIcon name="random" size={11} /></button>
      </div>

      {#if palPickerOpen}
        <div class="pal-drawer is-popover" role="dialog" aria-label="40 Paletas de Cor">
          <div class="mq-row" style="justify-content:space-between; margin-bottom:2px;">
            <span class="st-mono" style="font-size:9.5px; color:var(--gold); font-weight:700;">40 PALETAS</span>
            <button type="button" class="mq-btn mini" onclick={() => (palPickerOpen = false)}>Fechar</button>
          </div>
          <div class="mq-pal-pickers">
            <label class="mq-color-chip">
              <input type="color" value={fxState.colors.bg} oninput={(e) => setTargetFxColor('bg', (e.currentTarget as HTMLInputElement).value)} />
              <span>{fxState.colors.labels?.bg || 'Fundo'}</span>
            </label>
            <label class="mq-color-chip">
              <input type="color" value={fxState.colors.fg} oninput={(e) => setTargetFxColor('fg', (e.currentTarget as HTMLInputElement).value)} />
              <span>{fxState.colors.labels?.fg || 'Principal'}</span>
            </label>
            <label class="mq-color-chip">
              <input type="color" value={fxState.colors.accent} oninput={(e) => setTargetFxColor('accent', (e.currentTarget as HTMLInputElement).value)} />
              <span>{fxState.colors.labels?.accent || 'Destaque'}</span>
            </label>
          </div>
          <div class="fx-cats-scroll">
            {#each SHADER_PALETTE_CATS as pc (pc.id)}
              <button type="button" class="fx-cat-pill {palCategory === pc.id ? 'active' : ''}" onclick={() => (palCategory = pc.id)}>{pc.label}</button>
            {/each}
          </div>
          <div class="mq-pal-swatches">
            {#each filteredPalettes as pal (pal.id)}
              <button
                type="button"
                class="mq-pal-btn {fxState.colors.bg?.toLowerCase() === pal.bg.toLowerCase() && fxState.colors.fg?.toLowerCase() === pal.fg.toLowerCase() ? 'active' : ''}"
                onclick={() => applyPaletteToTarget(pal)}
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
    </div>
  {/if}

  {#if fxState.params.length > 0}
    {@const fxItems = fxState.params.map((p: any) => ({
      key: p.key,
      label: p.label,
      min: p.min,
      max: p.max,
      step: p.step || 0.01,
      value: p.value,
      liveValue: p.liveValue,
      defaultVal: p.defaultVal,
      accent: 'var(--gold)',
    }))}
    {@const fxModsMap = Object.fromEntries(fxState.params.filter((p: any) => p.mod).map((p: any) => [p.key, p.mod]))}
    <ParamControlDeck
      title="PARÂMETROS DO SHADER"
      items={fxItems}
      paramMods={fxModsMap}
      learningKey={st?.midi?.learningKey || ''}
      onChange={(k, v) => setTargetFxParam(k, v)}
      onOpenMod={(e, item) => onOpenMod?.(e, item.key, item.label, selectedNode?.id, scope, { min: item.min, max: item.max, step: item.step, value: item.value })}
      onMidiLearn={(item) => send('midiLearnStart', { targetKey: item.key, label: item.label })}
    />
  {/if}
{/snippet}

{#snippet renderBlendAndModulate()}
  {#if selectedNode}
    {@const nodeMods = selectedInfo?.paramMods || {}}
    {@const opKey = `lt:${selectedNode.id}:opacity`}
    {@const modKey = `lt:${selectedNode.id}:modAmt`}
    {@const scKey = `lt:${selectedNode.id}:scale`}
    {@const rotKey = `lt:${selectedNode.id}:rotation`}
    <div class="insp-box">
      <div class="mq-param-row" style="grid-template-columns:92px 1fr 44px;">
        <button
          type="button"
          class="mq-param-lbl {nodeMods[opKey] ? 'is-mod' : ''}"
          onclick={(e) => onOpenMod?.(e, opKey, `${selectedNode.name} · Opacidade`, selectedNode.id, scope, { min: 0, max: 1, step: 0.01, value: selectedNode.opacity ?? 1 })}
          title="Modular opacidade"
        >{nodeMods[opKey] ? '• OPACIDADE' : 'OPACIDADE'}</button>
        <input type="range" class="st-range" min="0" max="1" step="0.01" value={selectedNode.opacity ?? 1} oninput={(e) => patchNode({ opacity: Number((e.currentTarget as HTMLInputElement).value) })} />
        <span class="st-mono" style="text-align:right;">{Math.round((selectedNode.opacity ?? 1) * 100)}%</span>
      </div>

      <div class="insp-sec-lbl">BLEND MODE</div>
      <div class="mq-row" style="gap:3px;">
        {#each blendModes as bm (bm.id)}
          <button
            type="button"
            class="mq-btn mini {selectedNode.blendMode === bm.id ? 'gold-active' : ''}"
            onclick={() => patchNode({ blendMode: bm.id })}
          >{bm.label}</button>
        {/each}
      </div>

      <div class="insp-sec-lbl" style="margin-top:4px; color:var(--gold);">MODULATE</div>
      <div class="mq-row" style="gap:4px;">
        <select
          class="mq-select"
          style="flex:1;"
          value={selectedNode.modulateMode || 'none'}
          onchange={(e) => patchNode({ modulateMode: (e.currentTarget as HTMLSelectElement).value })}
        >
          {#each modulateModes as mm (mm.id)}
            <option value={mm.id}>{mm.label}</option>
          {/each}
        </select>
        {#if selectedNode.modulateMode && selectedNode.modulateMode !== 'none' && !['mask-luma', 'key-dark', 'key-light'].includes(selectedNode.modulateMode)}
          <button
            type="button"
            class="mq-btn mini {selectedNode.modulateOnly ? 'gold-active' : ''}"
            onclick={() => patchNode({ modulateOnly: !selectedNode.modulateOnly })}
            title="Modular abaixo sem desenhar camada"
          >Só Modular</button>
        {/if}
      </div>

      {#if selectedNode.modulateMode && selectedNode.modulateMode !== 'none'}
        <div class="mq-param-row" style="grid-template-columns:92px 1fr 44px;">
          <button
            type="button"
            class="mq-param-lbl {nodeMods[modKey] ? 'is-mod' : ''}"
            style="color:var(--gold);"
            onclick={(e) => onOpenMod?.(e, modKey, `${selectedNode.name} · Modulate`, selectedNode.id, scope, { min: 0, max: 2, step: 0.02, value: selectedNode.modulateAmt ?? 0.35 })}
            title="Modular intensidade"
          >{nodeMods[modKey] ? '• INTENSID.' : 'INTENSIDADE'}</button>
          <input type="range" class="st-range" min="0" max="2" step="0.02" value={selectedNode.modulateAmt ?? 0.35} oninput={(e) => patchNode({ modulateAmt: Number((e.currentTarget as HTMLInputElement).value) })} />
          <span class="st-mono" style="text-align:right;">{Math.round((selectedNode.modulateAmt ?? 0.35) * 100)}%</span>
        </div>
        {#if ['mask-luma', 'key-dark', 'key-light'].includes(selectedNode.modulateMode)}
          <div class="mq-param-row" style="grid-template-columns:84px 1fr 44px;">
            <span class="st-mono" style="font-size:10px; color:var(--muted);">LIMIAR KEY</span>
            <input type="range" class="st-range" min="0" max="1" step="0.01" value={selectedNode.keyThreshold ?? 0.18} oninput={(e) => patchNode({ keyThreshold: Number((e.currentTarget as HTMLInputElement).value) })} />
            <span class="st-mono" style="text-align:right;">{Math.round((selectedNode.keyThreshold ?? 0.18) * 100)}%</span>
          </div>
        {/if}
      {/if}
    </div>

    <!-- 2D Transform -->
    <div class="insp-box">
      <div class="mq-row" style="justify-content:space-between;">
        <span class="insp-sec-lbl" style="margin:0;">TRANSFORM 2D</span>
        <div class="mq-row" style="gap:3px;">
          {#if onToggleTransform}
            <button type="button" class="mq-btn mini gold-active" onclick={() => onToggleTransform(selectedNode.id, scope)} title="Transformar no monitor"><MqIcon name="gizmo" size={11} /> Preview</button>
          {/if}
          <button type="button" class="mq-btn mini {selectedNode.flipX ? 'gold-active' : ''}" onclick={() => patchNode({ flipX: !selectedNode.flipX })}><MqIcon name="mirror" size={11} /> Espelho</button>
          <button type="button" class="mq-btn mini {selectedNode.flipY ? 'gold-active' : ''}" onclick={() => patchNode({ flipY: !selectedNode.flipY })}>Inv Y</button>
          <button type="button" class="mq-btn mini" onclick={() => patchNode({ x: 0, y: 0, scale: 1, rotation: 0, flipX: false, flipY: false })} title="Resetar"><MqIcon name="reset" size={11} /></button>
        </div>
      </div>
      <div class="insp-grid-2">
        <div class="mq-param-row" style="grid-template-columns:54px 1fr 34px;">
          <button
            type="button"
            class="mq-param-lbl {nodeMods[scKey] ? 'is-mod' : ''}"
            onclick={(e) => onOpenMod?.(e, scKey, `${selectedNode.name} · Escala`, selectedNode.id, scope, { min: 0.1, max: 3, step: 0.02, value: selectedNode.scale ?? 1 })}
          >{nodeMods[scKey] ? '• ESC.' : 'ESCALA'}</button>
          <input type="range" class="st-range" min="0.1" max="3" step="0.02" value={selectedNode.scale ?? 1} oninput={(e) => patchNode({ scale: Number((e.currentTarget as HTMLInputElement).value) })} />
          <span class="st-mono" style="font-size:10px; text-align:right;">{Math.round((selectedNode.scale ?? 1) * 100)}%</span>
        </div>
        <div class="mq-param-row" style="grid-template-columns:54px 1fr 34px;">
          <button
            type="button"
            class="mq-param-lbl {nodeMods[rotKey] ? 'is-mod' : ''}"
            onclick={(e) => onOpenMod?.(e, rotKey, `${selectedNode.name} · Rotação`, selectedNode.id, scope, { min: -180, max: 180, step: 1, value: selectedNode.rotation ?? 0 })}
          >{nodeMods[rotKey] ? '• ROT' : 'ROT'}</button>
          <input type="range" class="st-range" min="-180" max="180" step="1" value={selectedNode.rotation ?? 0} oninput={(e) => patchNode({ rotation: Number((e.currentTarget as HTMLInputElement).value) })} />
          <span class="st-mono" style="font-size:10px; text-align:right;">{Math.round(selectedNode.rotation ?? 0)}°</span>
        </div>
        <div class="mq-param-row" style="grid-template-columns:46px 1fr 34px;">
          <span class="st-mono" style="font-size:10px;">POS X</span>
          <input type="range" class="st-range" min="-100" max="100" step="1" value={selectedNode.x ?? 0} oninput={(e) => patchNode({ x: Number((e.currentTarget as HTMLInputElement).value) })} />
          <span class="st-mono" style="font-size:10px; text-align:right;">{Math.round(selectedNode.x ?? 0)}</span>
        </div>
        <div class="mq-param-row" style="grid-template-columns:46px 1fr 34px;">
          <span class="st-mono" style="font-size:10px;">POS Y</span>
          <input type="range" class="st-range" min="-100" max="100" step="1" value={selectedNode.y ?? 0} oninput={(e) => patchNode({ y: Number((e.currentTarget as HTMLInputElement).value) })} />
          <span class="st-mono" style="font-size:10px; text-align:right;">{Math.round(selectedNode.y ?? 0)}</span>
        </div>
      </div>
    </div>
  {/if}
{/snippet}

{#snippet renderColorGrading()}
  {#if selectedNode}
    {@const nodeMods = selectedInfo?.paramMods || {}}
    {@const brKey = `lt:${selectedNode.id}:brightness`}
    {@const coKey = `lt:${selectedNode.id}:contrast`}
    {@const saKey = `lt:${selectedNode.id}:saturation`}
    {@const huKey = `lt:${selectedNode.id}:hue`}
    {@const blKey = `lt:${selectedNode.id}:blur`}
    {@const spKey = `lt:${selectedNode.id}:sepia`}
    {@const ivKey = `lt:${selectedNode.id}:invert`}
    {@const tiKey = `lt:${selectedNode.id}:tintAmt`}
    <div class="insp-box">
      <div class="mq-row" style="justify-content:space-between;">
        <span class="insp-sec-lbl" style="margin:0; color:var(--gold);">COR · CAMADA</span>
        <button
          type="button"
          class="mq-btn mini"
          onclick={() => patchNode({ brightness: 1, contrast: 1, saturation: 1, hue: 0, blur: 0, sepia: 0, invert: 0, tintAmt: 0 })}
        ><MqIcon name="reset" size={11} /> Reset</button>
      </div>
      <div class="mq-row" style="gap:3px; flex-wrap:wrap;">
        {#each LAYER_COLOR_PRESETS as fp (fp.id)}
          <button
            type="button"
            class="mq-btn mini"
            onclick={() => patchNode(fp.patch)}
          >{fp.label}</button>
        {/each}
      </div>

      <div class="mq-param-row" style="grid-template-columns:88px 1fr 44px;">
        <button type="button" class="mq-param-lbl {nodeMods[brKey] ? 'is-mod' : ''}" onclick={(e) => onOpenMod?.(e, brKey, `${selectedNode.name} · Brilho`, selectedNode.id, scope, { min: 0, max: 2.5, step: 0.02, value: selectedNode.brightness ?? 1 })}>
          {nodeMods[brKey] ? '• BRILHO' : 'BRILHO'}
        </button>
        <input type="range" class="st-range" min="0" max="2.5" step="0.02" value={selectedNode.brightness ?? 1} oninput={(e) => patchNode({ brightness: Number((e.currentTarget as HTMLInputElement).value) })} ondblclick={() => patchNode({ brightness: 1 })} />
        <span class="st-mono" style="text-align:right;">{Math.round((selectedNode.brightness ?? 1) * 100)}%</span>
      </div>

      <div class="mq-param-row" style="grid-template-columns:88px 1fr 44px;">
        <button type="button" class="mq-param-lbl {nodeMods[coKey] ? 'is-mod' : ''}" onclick={(e) => onOpenMod?.(e, coKey, `${selectedNode.name} · Contraste`, selectedNode.id, scope, { min: 0, max: 3, step: 0.02, value: selectedNode.contrast ?? 1 })}>
          {nodeMods[coKey] ? '• CONTRASTE' : 'CONTRASTE'}
        </button>
        <input type="range" class="st-range" min="0" max="3" step="0.02" value={selectedNode.contrast ?? 1} oninput={(e) => patchNode({ contrast: Number((e.currentTarget as HTMLInputElement).value) })} ondblclick={() => patchNode({ contrast: 1 })} />
        <span class="st-mono" style="text-align:right;">{Math.round((selectedNode.contrast ?? 1) * 100)}%</span>
      </div>

      <div class="mq-param-row" style="grid-template-columns:88px 1fr 44px;">
        <button type="button" class="mq-param-lbl {nodeMods[saKey] ? 'is-mod' : ''}" onclick={(e) => onOpenMod?.(e, saKey, `${selectedNode.name} · Saturação`, selectedNode.id, scope, { min: 0, max: 3, step: 0.02, value: selectedNode.saturation ?? 1 })}>
          {nodeMods[saKey] ? '• SATURAÇÃO' : 'SATURAÇÃO'}
        </button>
        <input type="range" class="st-range" min="0" max="3" step="0.02" value={selectedNode.saturation ?? 1} oninput={(e) => patchNode({ saturation: Number((e.currentTarget as HTMLInputElement).value) })} ondblclick={() => patchNode({ saturation: 1 })} />
        <span class="st-mono" style="text-align:right;">{Math.round((selectedNode.saturation ?? 1) * 100)}%</span>
      </div>

      <div class="mq-param-row" style="grid-template-columns:88px 1fr 44px;">
        <button type="button" class="mq-param-lbl {nodeMods[huKey] ? 'is-mod' : ''}" onclick={(e) => onOpenMod?.(e, huKey, `${selectedNode.name} · Matiz (Hue)`, selectedNode.id, scope, { min: -180, max: 180, step: 1, value: selectedNode.hue ?? 0 })}>
          {nodeMods[huKey] ? '• MATIZ' : 'MATIZ'}
        </button>
        <input type="range" class="st-range" min="-180" max="180" step="1" value={selectedNode.hue ?? 0} oninput={(e) => patchNode({ hue: Number((e.currentTarget as HTMLInputElement).value) })} ondblclick={() => patchNode({ hue: 0 })} />
        <span class="st-mono" style="text-align:right;">{Math.round(selectedNode.hue ?? 0)}°</span>
      </div>

      <div class="mq-param-row" style="grid-template-columns:88px 1fr 44px;">
        <button type="button" class="mq-param-lbl {nodeMods[blKey] ? 'is-mod' : ''}" onclick={(e) => onOpenMod?.(e, blKey, `${selectedNode.name} · Blur GPU`, selectedNode.id, scope, { min: 0, max: 20, step: 0.2, value: selectedNode.blur ?? 0 })}>
          {nodeMods[blKey] ? '• BLUR' : 'BLUR'}
        </button>
        <input type="range" class="st-range" min="0" max="20" step="0.2" value={selectedNode.blur ?? 0} oninput={(e) => patchNode({ blur: Number((e.currentTarget as HTMLInputElement).value) })} ondblclick={() => patchNode({ blur: 0 })} />
        <span class="st-mono" style="text-align:right;">{Number(selectedNode.blur ?? 0).toFixed(1)}px</span>
      </div>

      <div class="mq-param-row" style="grid-template-columns:88px 1fr 44px;">
        <button type="button" class="mq-param-lbl {nodeMods[spKey] ? 'is-mod' : ''}" onclick={(e) => onOpenMod?.(e, spKey, `${selectedNode.name} · Sépia`, selectedNode.id, scope, { min: 0, max: 1, step: 0.02, value: selectedNode.sepia ?? 0 })}>
          {nodeMods[spKey] ? '• SÉPIA' : 'SÉPIA'}
        </button>
        <input type="range" class="st-range" min="0" max="1" step="0.02" value={selectedNode.sepia ?? 0} oninput={(e) => patchNode({ sepia: Number((e.currentTarget as HTMLInputElement).value) })} ondblclick={() => patchNode({ sepia: 0 })} />
        <span class="st-mono" style="text-align:right;">{Math.round((selectedNode.sepia ?? 0) * 100)}%</span>
      </div>

      <div class="mq-param-row" style="grid-template-columns:88px 1fr 44px;">
        <button type="button" class="mq-param-lbl {nodeMods[ivKey] ? 'is-mod' : ''}" onclick={(e) => onOpenMod?.(e, ivKey, `${selectedNode.name} · Inverter`, selectedNode.id, scope, { min: 0, max: 1, step: 0.02, value: selectedNode.invert ?? 0 })}>
          {nodeMods[ivKey] ? '• INVERTER' : 'INVERTER'}
        </button>
        <input type="range" class="st-range" min="0" max="1" step="0.02" value={selectedNode.invert ?? 0} oninput={(e) => patchNode({ invert: Number((e.currentTarget as HTMLInputElement).value) })} ondblclick={() => patchNode({ invert: 0 })} />
        <span class="st-mono" style="text-align:right;">{Math.round((selectedNode.invert ?? 0) * 100)}%</span>
      </div>
    </div>

    <div class="insp-box">
      <div class="mq-row" style="justify-content:space-between;">
        <span class="insp-sec-lbl" style="margin:0;">TINGIR (TINT)</span>
        <label class="mq-color-chip" style="padding:2px 6px;">
          <input type="color" value={selectedNode.tintColor || '#dfb06a'} oninput={(e) => patchNode({ tintColor: (e.currentTarget as HTMLInputElement).value, tintAmt: (selectedNode.tintAmt ?? 0) > 0.01 ? selectedNode.tintAmt : 0.75 })} />
          <span>{selectedNode.tintColor || '#dfb06a'}</span>
        </label>
      </div>
      <div class="mq-row" style="gap:3px; flex-wrap:wrap;">
        {#each TINT_SWATCHES as sw (sw.hex)}
          <button
            type="button"
            class="mq-btn mini {(selectedNode.tintColor || '').toLowerCase() === sw.hex && (selectedNode.tintAmt ?? 0) > 0.01 ? 'gold-active' : ''}"
            onclick={() => patchNode({ tintColor: sw.hex, tintAmt: (selectedNode.tintAmt ?? 0) > 0.01 ? selectedNode.tintAmt : 0.75 })}
          >
            <i style="display:inline-block; width:6px; height:6px; border-radius:0; background:{sw.hex}; margin-right:3px; vertical-align:middle;"></i>
            {sw.label}
          </button>
        {/each}
      </div>
      <div class="mq-param-row" style="grid-template-columns:88px 1fr 44px;">
        <button type="button" class="mq-param-lbl {nodeMods[tiKey] ? 'is-mod' : ''}" onclick={(e) => onOpenMod?.(e, tiKey, `${selectedNode.name} · Tint`, selectedNode.id, scope, { min: 0, max: 1, step: 0.02, value: selectedNode.tintAmt ?? 0 })}>
          {nodeMods[tiKey] ? '• FORÇA TINT' : 'FORÇA TINT'}
        </button>
        <input type="range" class="st-range" min="0" max="1" step="0.02" value={selectedNode.tintAmt ?? 0} oninput={(e) => patchNode({ tintAmt: Number((e.currentTarget as HTMLInputElement).value) })} ondblclick={() => patchNode({ tintAmt: 0 })} />
        <span class="st-mono" style="text-align:right;">{Math.round((selectedNode.tintAmt ?? 0) * 100)}%</span>
      </div>
    </div>
  {/if}
{/snippet}

<div class="insp-wrap">
  {#if selectedNode}
    <!-- ═══ SELECTED NODE HEADER + CONTEXTUAL SUB-TABS ═════════════════════ -->
    <div class="insp-hdr">
      <div class="mq-row" style="gap:6px; min-width:0;">
        <span class="mq-pill {isGroup ? 'hdr' : 'pvw'}">{selectedNode.kind.toUpperCase()}</span>
        <strong class="insp-title" title={selectedNode.name}>{selectedNode.name}</strong>
      </div>
      {#if isGroup}
        <button type="button" class="mq-btn mini" onclick={() => send('ltUngroup', { scope, id: selectedNode.id })}>⇪ Desagrupar</button>
      {/if}
    </div>

    <div class="insp-tabs">
      {#if isGenerative}
        <button type="button" class="insp-tab {subTab === 'controls' ? 'active' : ''}" onclick={() => (subTab = 'controls')}><MqIcon name="knobs" size={11} /> Controles</button>
        <button type="button" class="insp-tab {subTab === 'morph' ? 'active' : ''}" onclick={() => (subTab = 'morph')}><MqIcon name="morph" size={11} /> XY Morph</button>
        <button type="button" class="insp-tab {subTab === 'blend' ? 'active' : ''}" onclick={() => (subTab = 'blend')}><MqIcon name="blend" size={11} /> Blend</button>
        <button type="button" class="insp-tab {subTab === 'color' ? 'active' : ''}" onclick={() => (subTab = 'color')}><MqIcon name="color" size={11} /> Cor{#if nodeHasColorGrade}<span class="mq-led on"></span>{/if}</button>
        <button type="button" class="insp-tab {subTab === 'fx' ? 'active' : ''}" onclick={() => (subTab = 'fx')}><MqIcon name="fx" size={11} /> Post-FX</button>
        {#if !isDeriva}
          <button type="button" class="insp-tab {subTab === 'code' ? 'active' : ''}" onclick={() => (subTab = 'code')}><MqIcon name="code" size={11} /> Código</button>
        {/if}
      {:else if isGroup}
        <button type="button" class="insp-tab {subTab === 'blend' ? 'active' : ''}" onclick={() => (subTab = 'blend')}><MqIcon name="blend" size={11} /> Blend</button>
        <button type="button" class="insp-tab {subTab === 'color' ? 'active' : ''}" onclick={() => (subTab = 'color')}><MqIcon name="color" size={11} /> Cor{#if nodeHasColorGrade}<span class="mq-led on"></span>{/if}</button>
        <button type="button" class="insp-tab {subTab === 'fx' ? 'active' : ''}" onclick={() => (subTab = 'fx')}><MqIcon name="fx" size={11} /> Post-FX</button>
      {:else if isMediaNode}
        <button type="button" class="insp-tab {subTab === 'blend' ? 'active' : ''}" onclick={() => (subTab = 'blend')}><MqIcon name="blend" size={11} /> Fonte</button>
        <button type="button" class="insp-tab {subTab === 'color' ? 'active' : ''}" onclick={() => (subTab = 'color')}><MqIcon name="color" size={11} /> Cor{#if nodeHasColorGrade}<span class="mq-led on"></span>{/if}</button>
        <button type="button" class="insp-tab {subTab === 'fx' ? 'active' : ''}" onclick={() => (subTab = 'fx')}><MqIcon name="fx" size={11} /> Post-FX</button>
        <button type="button" class="insp-tab {subTab === 'ml' ? 'active' : ''}" onclick={() => (subTab = 'ml')}><MqIcon name="ml" size={11} /> ML</button>
      {/if}
    </div>

    <div class="insp-body">
      {#if subTab === 'controls' && isGenerative}
        {@const sParams = selectedInfo?.sceneParams || []}
        {@const sCCs = selectedInfo?.scriptCCs || []}
        {#if isDeriva}
          <DerivaPanel
            {scope}
            node={selectedNode}
            {selectedInfo}
            {onOpenMod}
          />
        {:else}
          {#if selectedInfo?.error}
            <div class="insp-err">{selectedInfo.error}</div>
          {/if}
          {#if sCCs.length > 0}
            <div class="mq-row" style="justify-content:space-between;">
              <span class="st-mono" style="font-size:10px; color:var(--gold);">CONTROLES LEGADOS (_cc)</span>
              <div class="mq-row" style="gap:3px;">
                <button type="button" class="mq-btn mini gold-active" onclick={() => send('ltWakeNodeCCs', { scope, id: selectedNode.id })}>Ativar _cc</button>
                <button type="button" class="mq-btn mini" onclick={() => send('ltResetNodeCCs', { scope, id: selectedNode.id })}><MqIcon name="reset" size={11} /> Zerar</button>
              </div>
            </div>
          {/if}
          {#if sParams.length === 0 && sCCs.length === 0}
            <div class="st-muted">Esta camada generativa não declara <code>vj.param</code> nem <code>_cc()</code>. Use <strong>Blend</strong>, <strong>Post-FX</strong> ou <strong>Código</strong>.</div>
          {:else}
            {#if sParams.length > 0}
              {@const deckItems = sParams.map((sp: any) => ({
                key: sp.key,
                name: sp.name,
                label: sp.label || sp.name,
                min: sp.min,
                max: sp.max,
                step: sp.step || 0.01,
                value: sp.value,
                liveValue: sp.liveValue,
                defaultVal: sp.defaultVal,
                accent: 'var(--gold)',
              }))}
              <ParamControlDeck
                title="PARÂMETROS DA CAMADA"
                items={deckItems}
                sections={null}
                paramMods={selectedInfo?.paramMods || {}}
                learningKey={st?.midi?.learningKey || ''}
                onChange={(k, v) => send('ltSetNodeSourceParam', { scope, id: selectedNode.id, key: k, value: v })}
                onOpenMod={(e, item) => onOpenMod?.(e, item.key, item.label, selectedNode.id, scope, { min: item.min, max: item.max, step: item.step, value: item.value })}
                onMidiLearn={(item) => send('midiLearnStart', { targetKey: item.key, label: item.label })}
              />
            {/if}
            {#each sCCs as sc (sc.cc)}
              <div class="mq-param-row">
                <span class="mq-param-lbl" style="cursor:default; color:var(--ink);">
                  <span class="st-mono" style="color:var(--gold); font-size:9.5px;">CC{sc.cc}</span> {sc.label}
                </span>
                <input
                  type="range"
                  class="st-range"
                  min="0"
                  max="127"
                  step="1"
                  value={sc.value127}
                  oninput={(e) => send('ltSetNodeCC', { scope, id: selectedNode.id, cc: sc.cc, value: Number((e.currentTarget as HTMLInputElement).value) })}
                />
                <span class="st-mono" style="text-align:right; color:var(--muted);">{Math.round(sc.norm * 100)}%</span>
                <button type="button" class="mq-btn mini" onclick={() => send('midiLearnStart', { targetKey: `cc:${sc.cc}`, label: sc.label })}>+CC</button>
              </div>
            {/each}
          {/if}
        {/if}

      {:else if subTab === 'morph' && isGenerative}
        {@const mParams = selectedInfo?.sceneParams || []}
        {@const mCCs = selectedInfo?.scriptCCs || []}
        {@const mFx = selectedInfo?.fxParams || []}
        {@const morphSlots = [
          ...mParams.map((sp: any) => ({
            key: `p:${sp.key}`,
            label: sp.label || sp.name,
            min: sp.min,
            max: sp.max,
            step: sp.step || 0.01,
            value: sp.value,
            defaultVal: sp.defaultVal,
          })),
          ...mCCs.map((sc: any) => ({
            key: `cc:${sc.cc}`,
            label: `CC${sc.cc} ${sc.label}`,
            min: 0,
            max: 127,
            step: 1,
            value: sc.value127 ?? 0,
            defaultVal: 64,
          })),
          ...mFx.map((fp: any) => ({
            key: `fx:${fp.key}`,
            label: `FX · ${fp.label}`,
            min: fp.min,
            max: fp.max,
            step: fp.step || 0.01,
            value: fp.value,
            defaultVal: fp.defaultVal,
          })),
        ]}
        <div class="insp-box">
          <div class="mq-row" style="justify-content:space-between;">
            <span class="insp-sec-lbl" style="margin:0; color:var(--gold); display:inline-flex; align-items:center; gap:5px;"><MqIcon name="morph" size={12} /> XY MORPH · {selectedNode.name}</span>
            <span class="st-mono" style="font-size:9.5px; color:var(--muted);">{morphSlots.length} params</span>
          </div>
          <XyMorphPad
            contextKey={`${scope}:${selectedNode.id}`}
            contextLabel={selectedNode.name}
            slots={morphSlots}
            onBatchChange={(updates) => {
              for (const u of updates) {
                if (u.key.startsWith('p:')) {
                  send('ltSetNodeSourceParam', { scope, id: selectedNode.id, key: u.key.slice(2), value: u.value });
                } else if (u.key.startsWith('cc:')) {
                  send('ltSetNodeCC', { scope, id: selectedNode.id, cc: Number(u.key.slice(3)), value: Math.round(u.value) });
                } else if (u.key.startsWith('fx:')) {
                  send('ltSetNodeFxParam', { scope, id: selectedNode.id, key: u.key.slice(3), value: u.value });
                }
              }
            }}
          />
        </div>

      {:else if subTab === 'blend'}
        <!-- Media-specific Source Controls before Blend & Modulate -->
        {#if selectedNode.kind === 'camera'}
          <div class="insp-box">
            <div class="mq-row" style="justify-content:space-between;">
              <span class="insp-sec-lbl" style="margin:0; display:inline-flex; align-items:center; gap:5px;"><MqIcon name="camera" size={11} /> CÂMERA UVC</span>
              <div class="mq-row" style="gap:4px;">
                <button type="button" class="mq-btn mini {selectedNode.flipX ? 'gold-active' : ''}" onclick={() => patchNode({ flipX: !selectedNode.flipX })}><MqIcon name="mirror" size={11} /> Espelho</button>
                <button type="button" class="mq-btn mini" onclick={() => send('cameraRefreshDevices')}><MqIcon name="reset" size={11} /></button>
              </div>
            </div>
            <div class="mq-row" style="gap:4px;">
              <select
                class="mq-select"
                style="flex:1;"
                value={selectedNode.cameraDeviceId || ''}
                onchange={(e) => {
                  const dev = (e.currentTarget as HTMLSelectElement).value;
                  patchNode({ cameraDeviceId: dev });
                  send('cameraSelectDevice', dev);
                }}
              >
                <option value="">Câmera padrão do sistema</option>
                {#each st?.camera?.devices || [] as cam (cam.deviceId)}
                  <option value={cam.deviceId}>{cam.label}</option>
                {/each}
              </select>
              <button type="button" class="mq-btn mini primary" onclick={() => send('cameraSelectDevice', selectedNode.cameraDeviceId || '')}><MqIcon name="play" size={11} /> Abrir</button>
            </div>
          </div>
        {:else if selectedNode.kind === 'text'}
          <div class="insp-box">
            <div class="insp-sec-lbl" style="margin:0; display:inline-flex; align-items:center; gap:5px;"><MqIcon name="text" size={11} /> TIPOGRAFIA</div>
            <input class="mq-input" value={selectedNode.text || ''} placeholder="Texto no telão (use | para nova linha)…" oninput={(e) => patchNode({ text: (e.currentTarget as HTMLInputElement).value })} />
            <div class="insp-grid-2">
              <select class="mq-select" value={selectedNode.textFont || 'auto'} onchange={(e) => patchNode({ textFont: (e.currentTarget as HTMLSelectElement).value })}>
                {#each textFonts as f (f.id)}
                  <option value={f.id}>{f.label}</option>
                {/each}
              </select>
              <select class="mq-select" value={selectedNode.textStyle || 'pelicula'} onchange={(e) => patchNode({ textStyle: (e.currentTarget as HTMLSelectElement).value })}>
                {#each textStyles as ts (ts.id)}
                  <option value={ts.id}>{ts.label}</option>
                {/each}
              </select>
              <select class="mq-select" value={selectedNode.textColor || 'white'} onchange={(e) => patchNode({ textColor: (e.currentTarget as HTMLSelectElement).value })}>
                {#each textColors as tc (tc.id)}
                  <option value={tc.id}>{tc.label}</option>
                {/each}
              </select>
              <select class="mq-select" value={selectedNode.textAnim || 'none'} onchange={(e) => patchNode({ textAnim: (e.currentTarget as HTMLSelectElement).value })}>
                {#each textAnims as ta (ta)}
                  <option value={ta}>Anim: {ta}</option>
                {/each}
              </select>
            </div>
            <div class="mq-param-row" style="grid-template-columns:64px 1fr 40px;">
              <span class="st-mono" style="font-size:10px;">TAMANHO</span>
              <input type="range" class="st-range" min="0.3" max="3" step="0.05" value={selectedNode.textSize ?? 1} oninput={(e) => patchNode({ textSize: Number((e.currentTarget as HTMLInputElement).value) })} />
              <span class="st-mono" style="text-align:right;">{Number(selectedNode.textSize ?? 1).toFixed(2)}×</span>
            </div>
          </div>
        {:else if selectedNode.kind === 'video' || selectedNode.kind === 'gif'}
          <div class="insp-box">
            <div class="mq-row" style="justify-content:space-between;">
              <button type="button" class="mq-btn mini {selectedNode.playing !== false ? 'gold-active' : ''}" onclick={() => patchNode({ playing: selectedNode.playing === false })}>
                <MqIcon name={selectedNode.playing !== false ? 'pause' : 'play'} size={11} /> {selectedNode.playing !== false ? 'Pausar' : 'Tocar'}
              </button>
              <button type="button" class="mq-btn mini {selectedNode.loop !== false ? 'gold-active' : ''}" onclick={() => patchNode({ loop: selectedNode.loop === false })}>Loop</button>
              <span class="st-mono" style="font-size:10px;">Vel: {Number(selectedNode.speed ?? 1).toFixed(2)}×</span>
              <input type="range" class="st-range" style="flex:1; max-width:120px;" min="0.1" max="3" step="0.05" value={selectedNode.speed ?? 1} oninput={(e) => patchNode({ speed: Number((e.currentTarget as HTMLInputElement).value) })} />
            </div>
          </div>
        {/if}

        {#if ['video', 'gif', 'image', 'camera'].includes(selectedNode.kind)}
          <div class="insp-box">
            <div class="mq-row" style="justify-content:space-between; gap:4px;">
              <span class="insp-sec-lbl" style="margin:0;">ENQUADRAMENTO (FIT)</span>
              <div class="mq-row" style="gap:3px;">
                {#each LAYER_FIT_OPTIONS as fOpt (fOpt.id)}
                  <button
                    type="button"
                    class="mq-btn mini {(selectedNode.fit || (selectedNode.kind === 'gif' ? 'contain' : 'cover')) === fOpt.id ? 'gold-active' : ''}"
                    onclick={() => patchNode({ fit: fOpt.id })}
                  >{fOpt.label.split(' ')[0]}</button>
                {/each}
              </div>
            </div>
          </div>
        {/if}

        {@render renderBlendAndModulate()}

      {:else if subTab === 'color'}
        {@render renderColorGrading()}

      {:else if subTab === 'fx'}
        {@render renderPostFxEditor()}

      {:else if subTab === 'ml' && isMediaNode}
        <MlEffectPicker
          effectId={selectedNode.mlEffect || 'none'}
          mlP1={selectedNode.mlP1}
          mlP2={selectedNode.mlP2}
          mlP3={selectedNode.mlP3}
          mlBoostLight={Boolean(selectedNode.mlBoostLight)}
          nodeId={selectedNode.id}
          {scope}
          paramMods={selectedInfo?.paramMods || {}}
          onChange={(p) => patchNode(p)}
          {onOpenMod}
        />

      {:else if subTab === 'code' && isGenerative}
        <textarea
          class="st-textarea"
          rows="9"
          bind:value={liveCodeDraft}
          placeholder="Código ao vivo desta camada (Hydra / p5.js / Three.js)…"
        ></textarea>
        <div class="mq-row" style="justify-content:space-between;">
          <span class="st-muted" style="color:{selectedInfo?.error ? 'var(--red)' : 'var(--muted)'};">
            {selectedInfo?.error || `Motor: ${selectedNode.kind.toUpperCase()} · Camada isolada`}
          </span>
          <button type="button" class="mq-btn primary" onclick={() => send('ltSetNodeLiveCode', { scope, id: selectedNode.id, code: liveCodeDraft })}>
            <MqIcon name="play" size={11} /> Aplicar
          </button>
        </div>
      {/if}
    </div>

  {:else if isLegacyBase}
    <!-- ═══ VIRTUAL LEGACY BASE SCENE INSPECTOR ════════════════════════════ -->
    <div class="insp-hdr">
      <div class="mq-row" style="gap:6px;">
        <span class="mq-pill {editTarget === 'B' ? 'pvw' : 'pgm'}">{(activeDeck?.engineType || 'CENA').toUpperCase()}</span>
        <strong class="insp-title">{activeDeck?.name || '—'}</strong>
      </div>
      <button type="button" class="mq-btn mini gold-active" onclick={() => send('ltMigrateActive')}>
        Modo Árvore
      </button>
    </div>

    <div class="insp-tabs">
      <button type="button" class="insp-tab {subTab === 'controls' ? 'active' : ''}" onclick={() => (subTab = 'controls')}><MqIcon name="knobs" size={11} /> Controles ({(activeDeck?.sceneParams?.length || 0) + (activeDeck?.scriptCCs?.length || 0)})</button>
      <button type="button" class="insp-tab {subTab === 'fx' ? 'active' : ''}" onclick={() => (subTab = 'fx')}><MqIcon name="fx" size={11} /> Post-FX</button>
      {#if st?.liveCode?.supported}
        <button type="button" class="insp-tab {subTab === 'code' ? 'active' : ''}" onclick={() => (subTab = 'code')}><MqIcon name="code" size={11} /> Código</button>
      {/if}
    </div>

    <div class="insp-body">
      {#if subTab === 'controls'}
        {#if (activeDeck?.scriptCCs?.length || 0) > 0}
          <div class="mq-row" style="justify-content:flex-end; gap:4px;">
            <button type="button" class="mq-btn mini gold-active" onclick={() => send('scriptCCWake', { deck: editTarget })}>Ativar _cc</button>
            <button type="button" class="mq-btn mini" onclick={() => send('scriptCCReset', { deck: editTarget })}>Zerar</button>
          </div>
        {/if}
        {#if (activeDeck?.sceneParams?.length || 0) === 0 && (activeDeck?.scriptCCs?.length || 0) === 0}
          <div class="st-muted">Sem parâmetros declarados.</div>
        {:else}
          {#each activeDeck?.sceneParams || [] as sp (sp.key)}
            <div class="mq-param-row">
              <button type="button" class="mq-param-lbl {st?.paramMods?.[sp.key] ? 'is-mod' : ''}" onclick={(e) => onOpenMod?.(e, sp.key, sp.label || sp.name, '', 'scene', { min: sp.min, max: sp.max, step: sp.step, value: sp.value })}>
                {st?.paramMods?.[sp.key] ? `• ${sp.label || sp.name}` : (sp.label || sp.name)}
              </button>
              <input type="range" class="st-range" min={sp.min} max={sp.max} step={sp.step || 0.01} value={sp.value} oninput={(e) => send('setSceneParam', { deck: editTarget, key: sp.key, value: Number((e.currentTarget as HTMLInputElement).value) })} />
              <span class="st-mono" style="text-align:right; color:var(--muted);">{Number(sp.liveValue ?? sp.value).toFixed(2)}</span>
              <button type="button" class="mq-btn mini {st?.midi?.learningKey === sp.key ? 'gold-active' : ''}" onclick={() => send('midiLearnStart', { targetKey: sp.key, label: sp.label || sp.name })}>+CC</button>
            </div>
          {/each}
          {#each activeDeck?.scriptCCs || [] as sc (sc.cc)}
            <div class="mq-param-row">
              <span class="mq-param-lbl" style="cursor:default; color:var(--ink);">
                <span class="st-mono" style="color:var(--gold); font-size:9.5px;">CC{sc.cc}</span> {sc.label}
              </span>
              <input type="range" class="st-range" min="0" max="127" step="1" value={sc.value127} oninput={(e) => send('scriptCCSet', { deck: editTarget, cc: sc.cc, value: Number((e.currentTarget as HTMLInputElement).value) })} />
              <span class="st-mono" style="text-align:right; color:var(--muted);">{Math.round(sc.norm * 100)}%</span>
              <button type="button" class="mq-btn mini" onclick={() => send('midiLearnStart', { targetKey: `cc:${sc.cc}`, label: sc.label })}>+CC</button>
            </div>
          {/each}
        {/if}
      {:else if subTab === 'code'}
        <textarea class="st-textarea" rows="9" bind:value={liveCodeDraft} placeholder="Código Hydra / p5.js / Three.js…"></textarea>
        <div class="mq-row" style="justify-content:space-between;">
          <span class="st-muted" style="color:{st?.liveCode?.error ? 'var(--red)' : 'var(--muted)'};">{st?.liveCode?.error || `Deck ${editTarget}`}</span>
          <button type="button" class="mq-btn primary" onclick={() => send('liveCodeApply', liveCodeDraft)}><MqIcon name="play" size={11} /> Aplicar Deck {editTarget}</button>
        </div>
      {:else}
        {@render renderPostFxEditor()}
      {/if}
    </div>

  {:else}
    <div class="insp-body">
      {@render renderPostFxEditor()}
    </div>
  {/if}
</div>

<style>
  .insp-wrap {
    display: flex;
    flex-direction: column;
    gap: 7px;
    min-height: 0;
    height: 100%;
  }
  .insp-hdr {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
    padding-bottom: 5px;
    border-bottom: 1px solid var(--line);
  }
  .insp-title {
    font-size: 11.5px;
    color: var(--ink);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .insp-tabs {
    display: flex;
    gap: 4px;
    flex-wrap: wrap;
  }
  .insp-tab {
    appearance: none;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 4px;
    flex: 1;
    min-width: 70px;
    padding: 4px 6px;
    border-radius: 2px;
    border: 1px solid var(--line);
    background: var(--void);
    color: var(--muted);
    font-family: var(--mono);
    font-size: 10px;
    font-weight: 600;
    cursor: pointer;
  }
  .insp-tab:hover { color: var(--ink); border-color: var(--line-strong); }
  .insp-tab.active {
    background: var(--gold-bg);
    border-color: var(--gold);
    color: var(--gold);
  }
  .insp-body {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    display: flex;
    flex-direction: column;
    gap: 7px;
    padding-right: 2px;
  }
  .insp-box {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 7px 8px;
    border-radius: 2px;
    background: var(--void);
    border: 1px solid var(--line);
  }
  .insp-sec-lbl {
    font-family: var(--mono);
    font-size: 9.5px;
    font-weight: 700;
    letter-spacing: 0.06em;
    color: var(--muted);
    text-transform: uppercase;
  }
  .insp-grid-2 {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 5px 8px;
  }
  .insp-err {
    padding: 6px 8px;
    border-radius: 2px;
    background: var(--red-bg);
    border: 1px solid var(--red);
    color: var(--red);
    font-family: var(--mono);
    font-size: 10px;
  }
  .deriva-speed-strip {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 8px 9px;
    border-radius: 2px;
    background: rgba(223, 176, 106, 0.06);
    border: 1px solid rgba(223, 176, 106, 0.32);
  }
  .deriva-pill-grid {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 4px;
  }
  .deriva-pill-grid.cols-2 {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .deriva-swatch {
    width: 17px;
    height: 17px;
    border-radius: 1px;
    border: 1px solid rgba(237, 231, 220, 0.2);
    cursor: pointer;
    padding: 0;
    transition: border-color 90ms ease;
  }
  .deriva-swatch:hover { border-color: var(--ink); }
  .deriva-swatch.active {
    border-color: var(--ink);
    box-shadow: 0 0 0 1px var(--gold);
  }
  .deriva-rgb-grid {
    display: flex;
    flex-direction: column;
    gap: 4px;
  }
  .deriva-rgb-row {
    display: grid;
    grid-template-columns: 16px 1fr 28px;
    align-items: center;
    gap: 7px;
    font-size: 10.5px;
  }
  .deriva-rgb-row span:last-child {
    text-align: right;
    color: var(--muted);
  }

  /* ── Compact Post-FX Browser, Active Stack, Color Strip & Palettes ─────── */
  .fx-bar {
    display: flex;
    align-items: center;
    gap: 4px;
  }
  .fx-trigger {
    appearance: none;
    flex: 1;
    min-width: 0;
    height: 30px;
    padding: 0 9px;
    display: flex;
    align-items: center;
    gap: 7px;
    background: var(--void);
    border: 1px solid var(--line-strong);
    border-radius: var(--mq-radius-sm, 2px);
    color: var(--ink);
    font-family: var(--mono);
    font-size: 11px;
    font-weight: 600;
    cursor: pointer;
    text-align: left;
    transition: border-color 90ms ease, background 90ms ease;
  }
  .fx-trigger:hover { background: var(--card); border-color: var(--ink); }
  .fx-trigger.has-fx { border-color: var(--gold); background: var(--gold-bg); }
  .fx-trigger.is-open { border-color: var(--gold); }
  .fx-trigger-lbl {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .fx-trigger-caret {
    font-size: 10px;
    color: var(--muted);
    flex-shrink: 0;
  }
  .fx-step {
    width: 26px;
    height: 30px;
    padding: 0;
    font-size: 13px;
    font-weight: 700;
  }

  .fx-stack-row {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
  }
  .fx-stack-pill {
    display: inline-flex;
    align-items: center;
    gap: 2px;
    padding: 2px 5px;
    border-radius: var(--mq-radius-sm, 2px);
    background: var(--void);
    border: 1px solid var(--line);
  }
  .fx-stack-pill.is-sel { border-color: var(--gold); background: var(--gold-bg); }
  .fx-stack-pill.is-off { opacity: 0.55; }
  .fx-sp-btn {
    appearance: none;
    border: none;
    background: transparent;
    color: var(--muted);
    padding: 1px 3px;
    cursor: pointer;
    display: inline-flex;
    align-items: center;
  }
  .fx-sp-btn.del:hover { color: var(--red); }
  .fx-sp-name {
    appearance: none;
    border: none;
    background: transparent;
    color: var(--ink);
    font-family: var(--mono);
    font-size: 10px;
    font-weight: 600;
    padding: 1px 3px;
    cursor: pointer;
  }

  .fx-anchor-wrap {
    position: relative;
  }
  .fx-drawer {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 7px;
    flex-shrink: 0;
    background: var(--void);
    border: 1px solid var(--gold);
    border-radius: var(--mq-radius-sm, 2px);
  }
  .fx-drawer.is-popover {
    position: absolute;
    top: calc(100% + 4px);
    left: 0;
    right: 0;
    z-index: 60;
    box-shadow: 0 16px 38px rgba(0, 0, 0, 0.65);
    transform-origin: top right;
    animation: mqPopIn 140ms var(--ease-hw, cubic-bezier(0.2, 0.8, 0.2, 1));
  }
  .fx-search-row {
    display: flex;
    align-items: center;
    gap: 4px;
  }
  .fx-search-inp {
    flex: 1;
    min-width: 0;
    height: 26px;
    font-size: 10.5px;
    padding: 2px 7px;
  }
  .fx-cats-scroll {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 3px;
  }
  .fx-cat-pill {
    appearance: none;
    flex-shrink: 0;
    height: 21px;
    padding: 0 6px;
    border: 1px solid var(--line);
    border-radius: var(--mq-radius-sm, 2px);
    background: var(--panel);
    color: var(--muted);
    font-family: var(--mono);
    font-size: 9px;
    font-weight: 600;
    letter-spacing: 0.04em;
    cursor: pointer;
  }
  .fx-cat-pill:hover { color: var(--ink); border-color: var(--line-strong); }
  .fx-cat-pill.active {
    background: var(--gold-bg);
    border-color: var(--gold);
    color: var(--gold);
  }

  .fx-list-scroll {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    grid-auto-rows: 28px;
    align-content: start;
    gap: 4px;
    height: 224px;
    overflow-y: auto;
    padding-right: 3px;
  }
  @media (max-width: 420px) {
    .fx-list-scroll { grid-template-columns: 1fr; }
  }
  .fx-item-row {
    display: flex;
    align-items: center;
    height: 28px;
    min-height: 28px;
    background: var(--panel);
    border: 1px solid var(--line);
    border-radius: var(--mq-radius-sm, 2px);
    overflow: hidden;
  }
  .fx-item-row:hover { border-color: var(--line-strong); background: var(--card); }
  .fx-item-row.is-on { border-color: var(--gold); background: var(--gold-bg); }
  .fx-item-main {
    appearance: none;
    flex: 1;
    min-width: 0;
    display: flex;
    align-items: center;
    gap: 5px;
    padding: 5px 6px;
    border: none;
    background: transparent;
    color: var(--ink);
    font-family: var(--mono);
    font-size: 10px;
    font-weight: 500;
    text-align: left;
    cursor: pointer;
  }
  .fx-item-name {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .fx-item-cat {
    font-size: 8.5px;
    color: var(--dim);
    letter-spacing: 0.04em;
    flex-shrink: 0;
  }
  .fx-fav-btn {
    appearance: none;
    width: 22px;
    height: 100%;
    border: none;
    border-left: 1px solid var(--line);
    background: transparent;
    color: var(--dim);
    font-size: 10.5px;
    cursor: pointer;
    flex-shrink: 0;
  }
  .fx-fav-btn:hover { color: var(--gold); }
  .fx-fav-btn.is-fav { color: var(--gold); }

  /* Compact 1-Line Color Filter Strip */
  .cf-bar {
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 4px 7px;
    background: var(--void);
    border: 1px solid var(--line);
    border-radius: var(--mq-radius-sm, 2px);
  }
  .cf-lbl {
    font-family: var(--mono);
    font-size: 9px;
    font-weight: 700;
    letter-spacing: 0.06em;
    color: var(--muted);
    flex-shrink: 0;
  }
  .cf-off {
    appearance: none;
    height: 19px;
    padding: 0 5px;
    border: 1px solid var(--line-strong);
    border-radius: var(--mq-radius-sm, 2px);
    background: var(--card);
    color: var(--muted);
    font-family: var(--mono);
    font-size: 9px;
    font-weight: 700;
    cursor: pointer;
    flex-shrink: 0;
  }
  .cf-off.active {
    border-color: var(--gold);
    background: var(--gold-bg);
    color: var(--gold);
  }
  .cf-swatches {
    display: flex;
    align-items: center;
    gap: 4px;
    flex: 1;
    min-width: 0;
    flex-wrap: nowrap;
    overflow-x: auto;
    scrollbar-width: none;
  }
  .cf-swatches::-webkit-scrollbar { display: none; }
  .cf-chip {
    appearance: none;
    width: 17px;
    height: 17px;
    padding: 0;
    border: 1px solid rgba(255, 255, 255, 0.22);
    border-radius: var(--mq-radius-sm, 2px);
    background: var(--cf);
    cursor: pointer;
    flex-shrink: 0;
    transition: transform 80ms ease, box-shadow 80ms ease;
  }
  .cf-chip:hover { transform: scale(1.1); }
  .cf-chip.active {
    border-color: var(--ink);
    box-shadow: 0 0 0 1.5px var(--gold);
  }
  .cf-val {
    font-family: var(--mono);
    font-size: 9.5px;
    font-weight: 700;
    color: var(--gold);
    flex-shrink: 0;
    min-width: 44px;
    text-align: right;
  }

  /* Collapsible 1-Line Shader Palettes Bar (Zero-CLS Popover) */
  .pal-compact-wrap {
    position: relative;
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 5px 7px;
    background: var(--void);
    border: 1px solid var(--line);
    border-radius: var(--mq-radius-sm, 2px);
  }
  .pal-compact-head {
    display: flex;
    align-items: center;
    gap: 4px;
  }
  .pal-trigger {
    appearance: none;
    flex: 1;
    min-width: 0;
    height: 24px;
    padding: 0 6px;
    display: flex;
    align-items: center;
    gap: 7px;
    background: var(--panel);
    border: 1px solid var(--line);
    border-radius: var(--mq-radius-sm, 2px);
    color: var(--ink);
    font-family: var(--mono);
    font-size: 10px;
    font-weight: 600;
    cursor: pointer;
    text-align: left;
  }
  .pal-trigger:hover { border-color: var(--line-strong); }
  .pal-trigger-lbl {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .pal-drawer {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding-top: 4px;
    border-top: 1px solid var(--line);
  }
  .pal-drawer.is-popover {
    position: absolute;
    top: calc(100% + 4px);
    left: 0;
    right: 0;
    z-index: 60;
    padding: 8px;
    background: var(--void);
    border: 1px solid var(--gold);
    border-radius: var(--mq-radius-sm, 2px);
    box-shadow: 0 16px 38px rgba(0, 0, 0, 0.65);
    transform-origin: top right;
    animation: mqPopIn 140ms var(--ease-hw, cubic-bezier(0.2, 0.8, 0.2, 1));
  }
</style>
