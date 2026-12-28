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
    COLOR_FILTERS,
    SHADER_PALETTE_CATS,
    SHADER_COLOR_PRESETS,
  } from '$lib/apofenia/bridge.svelte';
  import MlEffectPicker from './MlEffectPicker.svelte';
  import ParamControlDeck, { type ParamItem, type ParamSection } from './ParamControlDeck.svelte';
  import XyMorphPad, { type MorphParamSlot } from './XyMorphPad.svelte';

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

  const DERIVA_PRESET_BTNS = [
    { id: 'chaos-portal',   label: 'Portal CHAOS + Sort' },
    { id: 'below-portal',   label: '⬇ Abaixo → Sort' },
    { id: 'chaos-5layers',  label: '5 Portais + Espiral' },
    { id: 'halo-melt',      label: 'Anel Halo + Melt' },
    { id: 'cross-monogrid', label: 'Cruz + Monogrid' },
    { id: 'blinds-sort',    label: 'Persiana + Sort' },
    { id: 'star-curl',      label: 'Estrela + Curl' },
    { id: 'asendorf-full',  label: 'Asendorf Cheio' },
  ];
  const DERIVA_MASK_BTNS = [
    { id: 1, label: '◎ Portal' },
    { id: 2, label: '✦ 5 Portais' },
    { id: 6, label: '◯ Anel / Halo' },
    { id: 7, label: '✚ Cruz / Mira' },
    { id: 3, label: '║ Fenda Slit' },
    { id: 8, label: '▤ Persiana' },
    { id: 9, label: '★ Estrela' },
    { id: 4, label: '❖ Ilhas Ruído' },
    { id: 0, label: '◻ Tela Cheia' },
    { id: 5, label: '✎ Só Pincel' },
  ];
  const DERIVA_MASK_PATH_BTNS = [
    { id: 0, label: '∞ Órbita' },
    { id: 1, label: '⊕ Fixo X/Y' },
    { id: 2, label: '↔ Varre H' },
    { id: 3, label: '↕ Varre V' },
    { id: 4, label: '◎ Espiral' },
    { id: 5, label: '〰 Errático' },
  ];
  const DERIVA_MODE_BTNS = [
    { id: 0, label: 'ASDF Sort' },
    { id: 1, label: 'Melt' },
    { id: 2, label: 'Monogrid' },
    { id: 3, label: 'CHAOS' },
    { id: 4, label: 'Areia' },
    { id: 5, label: 'Curl' },
  ];
  const DERIVA_SEED_BTNS = [
    { id: 'below',     label: '⬇ Abaixo' },
    { id: 'chaos',     label: '⚡ CHAOS' },
    { id: 'editorial', label: '◈ Editorial' },
    { id: 'brutalist', label: '▦ Brutal' },
    { id: 'typo',      label: 'T Tipo' },
    { id: 'rings',     label: '◎ Anéis' },
    { id: 'camera',    label: '📷 Câm' },
  ];
  const DERIVA_WRAP_BTNS = [
    { id: 0, label: '∞ Wrap' },
    { id: 1, label: '⇄ Espelho' },
    { id: 2, label: '⇥ Preto' },
  ];
  const DERIVA_MOUSE_BTNS = [
    { id: 0, label: '↗ Empurrar',     tip: 'Arraste no Preview para empurrar e deformar pixels' },
    { id: 1, label: '✎ Carimbar',     tip: 'Pinte matéria nova da fonte com pincel CHAOS' },
    { id: 2, label: '🧲 Retorno',     tip: 'Puxe pixels sob o cursor de volta à origem' },
    { id: 3, label: '✕ Apagar',       tip: 'Escave vazio transparente/preto sob o cursor' },
    { id: 4, label: '⊕ Mover Máscara',tip: 'Arraste p/ mover a máscara (ou use Botão Dir./Alt em qualquer modo!)' },
  ];
  const DERIVA_TINT_BTNS = [
    { id: 0, label: 'Original',  tip: 'Cores originais da fonte' },
    { id: 1, label: 'Tingir',    tip: 'Coloriza toda a camada com sua cor RGB' },
    { id: 2, label: 'Duotone',   tip: 'Mapeia sombras (fundo) → luzes (cor RGB)' },
    { id: 3, label: 'Só Rastro', tip: 'Pixels nascem originais e viram sua cor RGB conforme derivam!' },
  ];
  const DERIVA_RGB_SWATCHES = [
    { label: 'Ouro',     hex: '#dfb06a' },
    { label: 'Carmim',   hex: '#d9624c' },
    { label: 'Cobalto',  hex: '#789cf5' },
    { label: 'Violeta',  hex: '#b08af7' },
    { label: 'Ciano',    hex: '#4dc9e6' },
    { label: 'Magenta',  hex: '#f054b8' },
    { label: 'Rubi',     hex: '#ff384c' },
    { label: 'Papel',    hex: '#ede7dc' },
  ];
  const DERIVA_SPEED_PRESETS = [
    { v: 0.15, lbl: '0.15×' },
    { v: 0.5,  lbl: '0.5×' },
    { v: 1.0,  lbl: '1×' },
    { v: 2.0,  lbl: '2×' },
    { v: 3.5,  lbl: '3.5×' },
  ];

  function hexToRgb255(hex: string): { r: number; g: number; b: number } {
    const clean = String(hex || '#dfb06a').replace('#', '');
    if (!/^[0-9a-fA-F]{6}$/.test(clean)) return { r: 223, g: 176, b: 106 };
    return {
      r: parseInt(clean.slice(0, 2), 16),
      g: parseInt(clean.slice(2, 4), 16),
      b: parseInt(clean.slice(4, 6), 16),
    };
  }

  function rgb255ToHex(r: number, g: number, b: number): string {
    const ch = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');
    return `#${ch(r)}${ch(g)}${ch(b)}`;
  }

  function buildDerivaSections(sParams: any[]): ParamSection[] {
    const toItem = (sp: any, accent: string): ParamItem => ({
      key: sp.key,
      name: sp.name,
      label: sp.label || sp.name,
      min: sp.min,
      max: sp.max,
      step: sp.step || 0.01,
      value: sp.value,
      liveValue: sp.liveValue,
      defaultVal: sp.defaultVal,
      accent,
    });
    const byName = new Map(sParams.map((p: any) => [p.name, p]));
    const pick = (names: string[], accent: string) =>
      names.map((n) => byName.get(n)).filter(Boolean).map((sp) => toItem(sp, accent));
    return [
      { id: 'drift',  title: '⚡ Velocidade & Deslocamento', accent: 'var(--blue)',   items: pick(['speed', 'strength', 'steps', 'angleDeg', 'threshMin', 'threshMax', 'scaleDiv'], 'var(--blue)') },
      { id: 'mask',   title: '◎ Máscara, Posição & Rotação', accent: 'var(--gold)',   items: pick(['maskSize', 'maskX', 'maskY', 'maskRot', 'maskSides', 'maskPix', 'maskMove', 'inject'], 'var(--gold)') },
      { id: 'global', title: '⟳ Forças Globais (CHAOS)',     accent: 'var(--blue)',   items: pick(['scrollX', 'scrollY', 'zoom', 'rotate'], 'var(--blue)') },
      { id: 'memory', title: '🧲 Memória, Mouse & Cor',      accent: 'var(--purple)', items: pick(['returnAmt', 'decay', 'mouseRadius', 'tintAmt'], 'var(--purple)') },
    ];
  }

  function derivaCmd(action: string, data?: any) {
    if (!selectedNode) return;
    send('ltDerivaAction', { scope, id: selectedNode.id, action, data });
  }
  let isMediaNode = $derived(selectedNode && ['video', 'image', 'gif', 'camera', 'text'].includes(selectedNode.kind));
  let isLegacyBase = $derived(scope === 'scene' && tree.length === 0 && selectedId === '__legacy_base__');

  // Sub-tabs state
  let subTab = $state<'controls' | 'morph' | 'blend' | 'color' | 'fx' | 'ml' | 'code'>('controls');
  let fxCategory = $state('all');
  let fxAppendMode = $state(false);
  let palCategory = $state('all');
  let liveCodeDraft = $state('');
  let lastCodeKey = '';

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

  let filteredFx = $derived(
    FX_CATALOG.filter((item) => item.id !== 'none' && (fxCategory === 'all' || item.category === fxCategory))
  );
  let filteredPalettes = $derived(
    palCategory === 'all' ? SHADER_COLOR_PRESETS : SHADER_COLOR_PRESETS.filter((p) => p.cat === palCategory)
  );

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
        label: `${selectedNode.kind === 'group' ? '📁 Grupo' : 'Camada'}: ${selectedNode.name}`,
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
  <div class="mq-row" style="justify-content:space-between;">
    <span class="mq-pill {fxState.isMaster ? 'hdr' : editTarget === 'B' ? 'pvw' : 'pgm'}">{fxState.label}</span>
    <div class="mq-row" style="gap:4px;">
      <button type="button" class="mq-btn mini {fxAppendMode ? 'gold-active' : ''}" onclick={() => (fxAppendMode = !fxAppendMode)}>
        {fxAppendMode ? '+ Empilhar' : '↺ Trocar'}
      </button>
      <button type="button" class="mq-btn mini" onclick={resetTargetFx}>Reset</button>
    </div>
  </div>

  {#if fxState.layers.length > 0}
    <div class="mq-row" style="gap:4px;">
      {#each fxState.layers as sl, idx (idx)}
        <div class="mq-row" style="gap:2px; padding:2px 5px; border-radius:5px; background:var(--void); border:1px solid {idx === fxState.selectedIndex ? 'var(--gold)' : 'var(--line)'};">
          <button type="button" class="mq-btn mini" style="border:none; padding:1px 4px;" onclick={() => fxStackOp('toggle', idx)}>{sl.enabled !== false ? '●' : '○'}</button>
          <button type="button" class="mq-btn mini" style="border:none; padding:1px 4px;" onclick={() => fxStackOp('select', idx)}>{sl.effect}</button>
          <button type="button" class="mq-btn mini danger" style="border:none; padding:1px 4px;" onclick={() => fxStackOp('remove', idx)}>×</button>
        </div>
      {/each}
    </div>
  {/if}

  <div class="mq-row" style="gap:3px;">
    {#each FX_CATEGORIES as cat (cat.id)}
      <button type="button" class="mq-btn mini {fxCategory === cat.id ? 'gold-active' : ''}" onclick={() => (fxCategory = cat.id)}>{cat.label}</button>
    {/each}
  </div>

  <div class="mq-fx-grid">
    <button type="button" class="mq-btn mini {fxState.layers.length === 0 ? 'primary' : ''}" onclick={() => setTargetFx('none')}>NONE</button>
    {#each filteredFx as eff (eff.id)}
      <button
        type="button"
        class="mq-btn mini {fxState.layers.some((l: any) => l.effect === eff.id) ? (fxState.isMaster ? 'gold-active' : editTarget === 'B' ? 'pvw-active' : 'pgm-active') : ''}"
        onclick={() => setTargetFx(eff.id)}
      >{eff.label}</button>
    {/each}
  </div>

  {#if fxState.colors}
    <div class="mq-pal-box">
      <div class="mq-row" style="justify-content:space-between;">
        <span class="st-mono" style="font-size:10px; color:var(--gold);">CORES &amp; 40 PALETAS</span>
        <div class="mq-row" style="gap:3px;">
          <button type="button" class="mq-btn mini" onclick={() => swapBgFg(fxState.colors)}>⇄ Inv</button>
          <button type="button" class="mq-btn mini" onclick={randomPalette}>🎲 Paleta</button>
        </div>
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
      <div class="mq-row" style="gap:3px;">
        {#each SHADER_PALETTE_CATS as pc (pc.id)}
          <button type="button" class="mq-btn mini {palCategory === pc.id ? 'gold-active' : ''}" onclick={() => (palCategory = pc.id)}>{pc.label}</button>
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

  <!-- Filtro de Cor (10 opções · funciona em qualquer Post-FX ou NONE!) -->
  <div class="mq-pal-box" style="gap:4px;">
    <span class="st-mono" style="font-size:9.5px; color:var(--muted); text-transform:uppercase; letter-spacing:0.06em;">FILTRO DE COR</span>
    <div class="mq-row" style="gap:3px;">
      {#each COLOR_FILTERS as cf (cf.id)}
        <button
          type="button"
          class="mq-btn mini {fxState.colorFilter === cf.id ? 'gold-active' : ''}"
          onclick={() => setTargetColorFilter(cf.id)}
        >
          {#if cf.id !== 'off'}
            <i style="display:inline-block; width:7px; height:7px; border-radius:50%; background:{cf.dot}; margin-right:3px; vertical-align:middle;"></i>
          {/if}
          {cf.label}
        </button>
      {/each}
    </div>
  </div>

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
          title="Clique para modular Opacidade com Áudio, LFO ou Mãos/Boca ML"
        >{nodeMods[opKey] ? '⚡ OPACIDADE' : 'OPACIDADE'}</button>
        <input type="range" class="st-range" min="0" max="1" step="0.01" value={selectedNode.opacity ?? 1} oninput={(e) => patchNode({ opacity: Number((e.currentTarget as HTMLInputElement).value) })} />
        <span class="st-mono" style="text-align:right;">{Math.round((selectedNode.opacity ?? 1) * 100)}%</span>
      </div>

      <div class="insp-sec-lbl">BLEND MODE (10 MODOS · INCL. DIFFERENCE)</div>
      <div class="mq-row" style="gap:3px;">
        {#each blendModes as bm (bm.id)}
          <button
            type="button"
            class="mq-btn mini {selectedNode.blendMode === bm.id ? 'pvw-active' : ''}"
            onclick={() => patchNode({ blendMode: bm.id })}
          >{bm.label}</button>
        {/each}
      </div>

      <div class="insp-sec-lbl" style="margin-top:4px; color:var(--purple);">MODULATE ESTILO HYDRA (8 MODOS + 3 CHAVES)</div>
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
            class="mq-btn mini {selectedNode.modulateOnly ? 'purple-active' : ''}"
            onclick={() => patchNode({ modulateOnly: !selectedNode.modulateOnly })}
            title="Usa esta camada APENAS para deformar/modular o que está abaixo, sem desenhá-la por cima!"
          >✦ Só Modular</button>
        {/if}
      </div>

      {#if selectedNode.modulateMode && selectedNode.modulateMode !== 'none'}
        <div class="mq-param-row" style="grid-template-columns:92px 1fr 44px;">
          <button
            type="button"
            class="mq-param-lbl {nodeMods[modKey] ? 'is-mod' : ''}"
            style="color:var(--purple);"
            onclick={(e) => onOpenMod?.(e, modKey, `${selectedNode.name} · Modulate`, selectedNode.id, scope, { min: 0, max: 2, step: 0.02, value: selectedNode.modulateAmt ?? 0.35 })}
            title="Clique para modular a Intensidade do Modulate com ML/Áudio/LFO"
          >{nodeMods[modKey] ? '⚡ INTENSID.' : 'INTENSIDADE'}</button>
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

    <!-- 2D Transform (works on Groups, Generative AND Media!) -->
    <div class="insp-box">
      <div class="mq-row" style="justify-content:space-between;">
        <span class="insp-sec-lbl" style="margin:0;">TRANSFORM 2D</span>
        <div class="mq-row" style="gap:3px;">
          {#if onToggleTransform}
            <button type="button" class="mq-btn mini gold-active" onclick={() => onToggleTransform(selectedNode.id, scope)} title="Arrastar/escalar/girar direto no monitor">✥ Preview</button>
          {/if}
          <button type="button" class="mq-btn mini {selectedNode.flipX ? 'pvw-active' : ''}" onclick={() => patchNode({ flipX: !selectedNode.flipX })}>⇄ Espelhar</button>
          <button type="button" class="mq-btn mini {selectedNode.flipY ? 'pvw-active' : ''}" onclick={() => patchNode({ flipY: !selectedNode.flipY })}>⇅ Inv Y</button>
          <button type="button" class="mq-btn mini" onclick={() => patchNode({ x: 0, y: 0, scale: 1, rotation: 0, flipX: false, flipY: false })}>↺</button>
        </div>
      </div>
      <div class="insp-grid-2">
        <div class="mq-param-row" style="grid-template-columns:54px 1fr 34px;">
          <button
            type="button"
            class="mq-param-lbl {nodeMods[scKey] ? 'is-mod' : ''}"
            onclick={(e) => onOpenMod?.(e, scKey, `${selectedNode.name} · Escala`, selectedNode.id, scope, { min: 0.1, max: 3, step: 0.02, value: selectedNode.scale ?? 1 })}
            title="Clique para modular Escala com Mãos/Boca ML, Áudio ou LFO"
          >{nodeMods[scKey] ? '⚡ ESC.' : 'ESCALA'}</button>
          <input type="range" class="st-range" min="0.1" max="3" step="0.02" value={selectedNode.scale ?? 1} oninput={(e) => patchNode({ scale: Number((e.currentTarget as HTMLInputElement).value) })} />
          <span class="st-mono" style="font-size:10px; text-align:right;">{Math.round((selectedNode.scale ?? 1) * 100)}%</span>
        </div>
        <div class="mq-param-row" style="grid-template-columns:54px 1fr 34px;">
          <button
            type="button"
            class="mq-param-lbl {nodeMods[rotKey] ? 'is-mod' : ''}"
            onclick={(e) => onOpenMod?.(e, rotKey, `${selectedNode.name} · Rotação`, selectedNode.id, scope, { min: -180, max: 180, step: 1, value: selectedNode.rotation ?? 0 })}
            title="Clique para modular Rotação com Mãos/Boca ML, Áudio ou LFO"
          >{nodeMods[rotKey] ? '⚡ ROT' : 'ROT'}</button>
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
        <span class="insp-sec-lbl" style="margin:0; color:var(--gold);">◐ COR &amp; IMAGEM DA CAMADA (100% GPU)</span>
        <button
          type="button"
          class="mq-btn mini"
          onclick={() => patchNode({ brightness: 1, contrast: 1, saturation: 1, hue: 0, blur: 0, sepia: 0, invert: 0, tintAmt: 0 })}
        >↺ Resetar</button>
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

      <div class="st-muted" style="font-size:10px;">Clique no nome para modular com Som / BPM / LFO / ML · Duplo clique no slider reseta</div>

      <div class="mq-param-row" style="grid-template-columns:88px 1fr 44px;">
        <button type="button" class="mq-param-lbl {nodeMods[brKey] ? 'is-mod' : ''}" onclick={(e) => onOpenMod?.(e, brKey, `${selectedNode.name} · Brilho`, selectedNode.id, scope, { min: 0, max: 2.5, step: 0.02, value: selectedNode.brightness ?? 1 })}>
          {nodeMods[brKey] ? '⚡ BRILHO' : 'BRILHO'}
        </button>
        <input type="range" class="st-range" min="0" max="2.5" step="0.02" value={selectedNode.brightness ?? 1} oninput={(e) => patchNode({ brightness: Number((e.currentTarget as HTMLInputElement).value) })} ondblclick={() => patchNode({ brightness: 1 })} />
        <span class="st-mono" style="text-align:right;">{Math.round((selectedNode.brightness ?? 1) * 100)}%</span>
      </div>

      <div class="mq-param-row" style="grid-template-columns:88px 1fr 44px;">
        <button type="button" class="mq-param-lbl {nodeMods[coKey] ? 'is-mod' : ''}" onclick={(e) => onOpenMod?.(e, coKey, `${selectedNode.name} · Contraste`, selectedNode.id, scope, { min: 0, max: 3, step: 0.02, value: selectedNode.contrast ?? 1 })}>
          {nodeMods[coKey] ? '⚡ CONTRASTE' : 'CONTRASTE'}
        </button>
        <input type="range" class="st-range" min="0" max="3" step="0.02" value={selectedNode.contrast ?? 1} oninput={(e) => patchNode({ contrast: Number((e.currentTarget as HTMLInputElement).value) })} ondblclick={() => patchNode({ contrast: 1 })} />
        <span class="st-mono" style="text-align:right;">{Math.round((selectedNode.contrast ?? 1) * 100)}%</span>
      </div>

      <div class="mq-param-row" style="grid-template-columns:88px 1fr 44px;">
        <button type="button" class="mq-param-lbl {nodeMods[saKey] ? 'is-mod' : ''}" onclick={(e) => onOpenMod?.(e, saKey, `${selectedNode.name} · Saturação`, selectedNode.id, scope, { min: 0, max: 3, step: 0.02, value: selectedNode.saturation ?? 1 })}>
          {nodeMods[saKey] ? '⚡ SATURAÇÃO' : 'SATURAÇÃO'}
        </button>
        <input type="range" class="st-range" min="0" max="3" step="0.02" value={selectedNode.saturation ?? 1} oninput={(e) => patchNode({ saturation: Number((e.currentTarget as HTMLInputElement).value) })} ondblclick={() => patchNode({ saturation: 1 })} />
        <span class="st-mono" style="text-align:right;">{Math.round((selectedNode.saturation ?? 1) * 100)}%</span>
      </div>

      <div class="mq-param-row" style="grid-template-columns:88px 1fr 44px;">
        <button type="button" class="mq-param-lbl {nodeMods[huKey] ? 'is-mod' : ''}" onclick={(e) => onOpenMod?.(e, huKey, `${selectedNode.name} · Matiz (Hue)`, selectedNode.id, scope, { min: -180, max: 180, step: 1, value: selectedNode.hue ?? 0 })}>
          {nodeMods[huKey] ? '⚡ MATIZ' : 'MATIZ'}
        </button>
        <input type="range" class="st-range" min="-180" max="180" step="1" value={selectedNode.hue ?? 0} oninput={(e) => patchNode({ hue: Number((e.currentTarget as HTMLInputElement).value) })} ondblclick={() => patchNode({ hue: 0 })} />
        <span class="st-mono" style="text-align:right;">{Math.round(selectedNode.hue ?? 0)}°</span>
      </div>

      <div class="mq-param-row" style="grid-template-columns:88px 1fr 44px;">
        <button type="button" class="mq-param-lbl {nodeMods[blKey] ? 'is-mod' : ''}" onclick={(e) => onOpenMod?.(e, blKey, `${selectedNode.name} · Blur GPU`, selectedNode.id, scope, { min: 0, max: 20, step: 0.2, value: selectedNode.blur ?? 0 })}>
          {nodeMods[blKey] ? '⚡ BLUR' : 'BLUR'}
        </button>
        <input type="range" class="st-range" min="0" max="20" step="0.2" value={selectedNode.blur ?? 0} oninput={(e) => patchNode({ blur: Number((e.currentTarget as HTMLInputElement).value) })} ondblclick={() => patchNode({ blur: 0 })} />
        <span class="st-mono" style="text-align:right;">{Number(selectedNode.blur ?? 0).toFixed(1)}px</span>
      </div>

      <div class="mq-param-row" style="grid-template-columns:88px 1fr 44px;">
        <button type="button" class="mq-param-lbl {nodeMods[spKey] ? 'is-mod' : ''}" onclick={(e) => onOpenMod?.(e, spKey, `${selectedNode.name} · Sépia`, selectedNode.id, scope, { min: 0, max: 1, step: 0.02, value: selectedNode.sepia ?? 0 })}>
          {nodeMods[spKey] ? '⚡ SÉPIA' : 'SÉPIA'}
        </button>
        <input type="range" class="st-range" min="0" max="1" step="0.02" value={selectedNode.sepia ?? 0} oninput={(e) => patchNode({ sepia: Number((e.currentTarget as HTMLInputElement).value) })} ondblclick={() => patchNode({ sepia: 0 })} />
        <span class="st-mono" style="text-align:right;">{Math.round((selectedNode.sepia ?? 0) * 100)}%</span>
      </div>

      <div class="mq-param-row" style="grid-template-columns:88px 1fr 44px;">
        <button type="button" class="mq-param-lbl {nodeMods[ivKey] ? 'is-mod' : ''}" onclick={(e) => onOpenMod?.(e, ivKey, `${selectedNode.name} · Inverter`, selectedNode.id, scope, { min: 0, max: 1, step: 0.02, value: selectedNode.invert ?? 0 })}>
          {nodeMods[ivKey] ? '⚡ INVERTER' : 'INVERTER'}
        </button>
        <input type="range" class="st-range" min="0" max="1" step="0.02" value={selectedNode.invert ?? 0} oninput={(e) => patchNode({ invert: Number((e.currentTarget as HTMLInputElement).value) })} ondblclick={() => patchNode({ invert: 0 })} />
        <span class="st-mono" style="text-align:right;">{Math.round((selectedNode.invert ?? 0) * 100)}%</span>
      </div>
    </div>

    <div class="insp-box">
      <div class="mq-row" style="justify-content:space-between;">
        <span class="insp-sec-lbl" style="margin:0;">TINGIR COR (TINT) · ÓTIMO P/ GIFS P&amp;B E SILHUETAS</span>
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
            <i style="display:inline-block; width:7px; height:7px; border-radius:50%; background:{sw.hex}; margin-right:3px; vertical-align:middle;"></i>
            {sw.label}
          </button>
        {/each}
      </div>
      <div class="mq-param-row" style="grid-template-columns:88px 1fr 44px;">
        <button type="button" class="mq-param-lbl {nodeMods[tiKey] ? 'is-mod' : ''}" onclick={(e) => onOpenMod?.(e, tiKey, `${selectedNode.name} · Tint`, selectedNode.id, scope, { min: 0, max: 1, step: 0.02, value: selectedNode.tintAmt ?? 0 })}>
          {nodeMods[tiKey] ? '⚡ FORÇA TINT' : 'FORÇA TINT'}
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
        <button type="button" class="insp-tab {subTab === 'controls' ? 'active' : ''}" onclick={() => (subTab = 'controls')}>🎛 Controles</button>
        <button type="button" class="insp-tab {subTab === 'morph' ? 'active' : ''}" onclick={() => (subTab = 'morph')}>✦ XY Morph</button>
        <button type="button" class="insp-tab {subTab === 'blend' ? 'active' : ''}" onclick={() => (subTab = 'blend')}>◈ Blend &amp; Mod</button>
        <button type="button" class="insp-tab {subTab === 'color' ? 'active' : ''}" onclick={() => (subTab = 'color')}>◐ Cor{nodeHasColorGrade ? ' ●' : ''}</button>
        <button type="button" class="insp-tab {subTab === 'fx' ? 'active' : ''}" onclick={() => (subTab = 'fx')}>✦ Post-FX</button>
        {#if !isDeriva}
          <button type="button" class="insp-tab {subTab === 'code' ? 'active' : ''}" onclick={() => (subTab = 'code')}>&lt;&gt; Código</button>
        {/if}
      {:else if isGroup}
        <button type="button" class="insp-tab {subTab === 'blend' ? 'active' : ''}" onclick={() => (subTab = 'blend')}>◈ Blend &amp; Mod</button>
        <button type="button" class="insp-tab {subTab === 'color' ? 'active' : ''}" onclick={() => (subTab = 'color')}>◐ Cor{nodeHasColorGrade ? ' ●' : ''}</button>
        <button type="button" class="insp-tab {subTab === 'fx' ? 'active' : ''}" onclick={() => (subTab = 'fx')}>✦ Post-FX Grupo</button>
      {:else if isMediaNode}
        <button type="button" class="insp-tab {subTab === 'blend' ? 'active' : ''}" onclick={() => (subTab = 'blend')}>◈ Fonte &amp; Blend</button>
        <button type="button" class="insp-tab {subTab === 'color' ? 'active' : ''}" onclick={() => (subTab = 'color')}>◐ Cor{nodeHasColorGrade ? ' ●' : ''}</button>
        <button type="button" class="insp-tab {subTab === 'fx' ? 'active' : ''}" onclick={() => (subTab = 'fx')}>✦ Post-FX</button>
        <button type="button" class="insp-tab {subTab === 'ml' ? 'active' : ''}" onclick={() => (subTab = 'ml')}>🧠 ML (18)</button>
      {/if}
    </div>

    <div class="insp-body">
      {#if subTab === 'controls' && isGenerative}
        {@const sParams = selectedInfo?.sceneParams || []}
        {@const sCCs = selectedInfo?.scriptCCs || []}
        {#if isDeriva}
          {@const dCfg = selectedInfo?.derivaConfig || selectedNode.source?.derivaConfig || { seed: 'chaos', maskType: 1, mode: 0, wrapMode: 0, showMask: false, frozen: false, preset: 'chaos-portal', mouseMode: 0, tintMode: 0, tintColor: '#dfb06a', tintBg: '#12100e' }}
          {@const speedParam = sParams.find((p: any) => p.name === 'speed')}
          {@const curSpeed = Number(speedParam?.value ?? 1.0)}
          {@const tintAmtParam = sParams.find((p: any) => p.name === 'tintAmt')}
          {@const curTintAmt = Number(tintAmtParam?.value ?? 0)}
          {@const rgb = hexToRgb255(dCfg.tintColor || '#dfb06a')}

          <!-- CARD 1: AÇÕES RÁPIDAS + VELOCIDADE HERO + MOTOR -->
          <div class="insp-box" style="border-color:rgba(223,176,106,0.34); gap:8px;">
            <div class="mq-row" style="justify-content:space-between; gap:5px;">
              <span class="insp-sec-lbl" style="margin:0; color:var(--gold);">🌊 DERIVA · PING-PONG GPU</span>
              <div class="mq-row" style="gap:4px;">
                <button type="button" class="mq-btn mini primary" onclick={() => derivaCmd('clear')} title="Limpar para preto e deixar a máscara popular o canvas do zero">⬛ Popular</button>
                <button type="button" class="mq-btn mini" onclick={() => derivaCmd('stampFull')} title="Carimbar a fonte inteira no canvas agora">🖼 Cheio</button>
                <button type="button" class="mq-btn mini {dCfg.frozen ? 'danger' : ''}" onclick={() => derivaCmd('setConfig', { frozen: !dCfg.frozen })}>{dCfg.frozen ? '▶ Retomar' : '⏸ Pausar'}</button>
                <button type="button" class="mq-btn mini {dCfg.showMask ? 'gold-active' : ''}" onclick={() => derivaCmd('setConfig', { showMask: !dCfg.showMask })} title="Mostrar contorno da máscara CHAOS">👁</button>
              </div>
            </div>

            <!-- Hero Speed Control (0.00× glacial .. 4.00× turbo!) -->
            <div class="deriva-speed-strip">
              <div class="mq-row" style="justify-content:space-between; gap:6px;">
                <button
                  type="button"
                  class="mq-param-lbl {speedParam && selectedInfo?.paramMods?.[speedParam.key] ? 'is-mod' : ''}"
                  style="color:var(--blue); font-weight:700;"
                  onclick={(e) => speedParam && onOpenMod?.(e, speedParam.key, 'Velocidade Deriva', selectedNode.id, scope, { min: 0, max: 4, step: 0.02, value: curSpeed })}
                  title="Clique para modular a Velocidade com Áudio, BPM, LFO ou ML"
                >⚡ VELOCIDADE DESLOC.</button>
                <span class="st-mono" style="font-size:12px; font-weight:700; color:var(--ink);">{curSpeed.toFixed(2)}×</span>
              </div>
              <input
                type="range"
                class="st-range"
                aria-label="Velocidade do deslocamento de pixels"
                min="0"
                max="4"
                step="0.02"
                value={curSpeed}
                oninput={(e) => speedParam && send('ltSetNodeSourceParam', { scope, id: selectedNode.id, key: speedParam.key, value: Number((e.currentTarget as HTMLInputElement).value) })}
                ondblclick={() => speedParam && send('ltSetNodeSourceParam', { scope, id: selectedNode.id, key: speedParam.key, value: 1.0 })}
              />
              <div class="mq-row" style="gap:4px;">
                {#each DERIVA_SPEED_PRESETS as sp (sp.v)}
                  <button
                    type="button"
                    class="mq-btn mini {Math.abs(curSpeed - sp.v) < 0.05 ? 'pvw-active' : ''}"
                    style="flex:1;"
                    onclick={() => speedParam && send('ltSetNodeSourceParam', { scope, id: selectedNode.id, key: speedParam.key, value: sp.v })}
                  >{sp.lbl}</button>
                {/each}
              </div>
            </div>

            <div class="insp-sec-lbl" style="margin:2px 0 0;">PRESETS RÁPIDOS</div>
            <div class="mq-row" style="gap:4px; flex-wrap:wrap;">
              {#each DERIVA_PRESET_BTNS as pr (pr.id)}
                <button
                  type="button"
                  class="mq-btn mini {dCfg.preset === pr.id ? 'gold-active' : ''}"
                  onclick={() => derivaCmd('applyPreset', pr.id)}
                >{pr.label}</button>
              {/each}
            </div>

            <div class="mq-row" style="justify-content:space-between; margin-top:2px;">
              <span class="insp-sec-lbl" style="margin:0; color:var(--gold);">1 · MÁSCARA DE POPULAÇÃO (10 FORMAS)</span>
              <button
                type="button"
                class="mq-btn mini"
                onclick={() => {
                  send('ltSetNodeSourceParam', { scope, id: selectedNode.id, key: 'scene:maskX', value: 0 });
                  send('ltSetNodeSourceParam', { scope, id: selectedNode.id, key: 'scene:maskY', value: 0 });
                  send('ltSetNodeSourceParam', { scope, id: selectedNode.id, key: 'scene:maskRot', value: 0 });
                }}
                title="Centralizar posição X/Y e rotação da máscara"
              >⊕ Centro</button>
            </div>
            <div class="deriva-pill-grid cols-2">
              {#each DERIVA_MASK_BTNS as mk (mk.id)}
                <button
                  type="button"
                  class="mq-btn mini {Number(dCfg.maskType) === mk.id ? 'gold-active' : ''}"
                  onclick={() => derivaCmd('setConfig', { maskType: mk.id })}
                >{mk.label}</button>
              {/each}
            </div>

            <div class="insp-sec-lbl" style="margin:2px 0 0; color:var(--gold);">TRAJETÓRIA / DESLOCAMENTO DA MÁSCARA</div>
            <div class="deriva-pill-grid">
              {#each DERIVA_MASK_PATH_BTNS as mp (mp.id)}
                <button
                  type="button"
                  class="mq-btn mini {Number(dCfg.maskPath ?? 0) === mp.id ? 'gold-active' : ''}"
                  onclick={() => derivaCmd('setConfig', { maskPath: mp.id })}
                >{mp.label}</button>
              {/each}
            </div>

            <div class="insp-sec-lbl" style="margin:2px 0 0; color:var(--blue);">2 · ALGORITMO DE DESLOCAMENTO (ASENDORF)</div>
            <div class="deriva-pill-grid">
              {#each DERIVA_MODE_BTNS as md (md.id)}
                <button
                  type="button"
                  class="mq-btn mini {Number(dCfg.mode) === md.id ? 'pvw-active' : ''}"
                  onclick={() => derivaCmd('setConfig', { mode: md.id })}
                >{md.label}</button>
              {/each}
            </div>

            <div class="insp-sec-lbl" style="margin:2px 0 0;">3 · FONTE (SEED) &amp; BORDA</div>
            <div class="mq-row" style="gap:4px; flex-wrap:wrap;">
              {#each DERIVA_SEED_BTNS as sd (sd.id)}
                <button
                  type="button"
                  class="mq-btn mini {dCfg.seed === sd.id ? 'gold-active' : ''}"
                  onclick={() => derivaCmd('setConfig', { seed: sd.id })}
                >{sd.label}</button>
              {/each}
            </div>
            <div class="mq-row" style="justify-content:space-between; gap:4px;">
              <span class="st-mono" style="font-size:9.5px; color:var(--dim);">BORDA:</span>
              <div class="mq-row" style="gap:4px;">
                {#each DERIVA_WRAP_BTNS as wp (wp.id)}
                  <button
                    type="button"
                    class="mq-btn mini {Number(dCfg.wrapMode) === wp.id ? 'gold-active' : ''}"
                    onclick={() => derivaCmd('setConfig', { wrapMode: wp.id })}
                  >{wp.label}</button>
                {/each}
              </div>
            </div>
          </div>

          <!-- CARD 2: 🖱 MOUSE NO PREVIEW + 🎨 COR DA DERIVAÇÃO (RGB / PICKER) -->
          <div class="insp-box" style="border-color:rgba(176,138,247,0.34); gap:8px;">
            <div class="mq-row" style="justify-content:space-between; gap:4px;">
              <span class="insp-sec-lbl" style="margin:0; color:var(--purple);">🖱 MOUSE / TOUCH NO PREVIEW</span>
              <span class="st-mono" style="font-size:9px; color:var(--gold);">Botão Dir. ou Alt = Mover Máscara</span>
            </div>
            <div class="deriva-pill-grid cols-2">
              {#each DERIVA_MOUSE_BTNS as mb (mb.id)}
                <button
                  type="button"
                  class="mq-btn mini {Number(dCfg.mouseMode ?? 0) === mb.id ? (mb.id === 4 ? 'gold-active' : 'purple-active') : ''}"
                  style={mb.id === 4 ? 'grid-column: span 2;' : ''}
                  title={mb.tip}
                  onclick={() => derivaCmd('setConfig', { mouseMode: mb.id })}
                >{mb.label}</button>
              {/each}
            </div>
            <div class="st-muted" style="font-size:9.5px; line-height:1.35;">
              Sem conflito: <strong>Botão Esq.</strong> usa o pincel ativo · <strong>Botão Dir.</strong> (ou <strong>Alt+Arrastar</strong>) reposiciona a máscara · <strong>Alt+Scroll</strong> ajusta a abertura.
            </div>

            <div style="height:1px; background:var(--line); margin:1px 0;"></div>

            <div class="mq-row" style="justify-content:space-between; gap:6px;">
              <span class="insp-sec-lbl" style="margin:0; color:var(--gold);">🎨 COR DA DERIVAÇÃO (RGB / PICKER)</span>
              <span class="st-mono" style="font-size:10px; color:var(--muted);">{(dCfg.tintColor || '#dfb06a').toUpperCase()}</span>
            </div>

            <div class="deriva-pill-grid cols-2">
              {#each DERIVA_TINT_BTNS as tm (tm.id)}
                <button
                  type="button"
                  class="mq-btn mini {Number(dCfg.tintMode ?? 0) === tm.id ? 'gold-active' : ''}"
                  title={tm.tip}
                  onclick={() => derivaCmd('setConfig', { tintMode: tm.id })}
                >{tm.label}</button>
              {/each}
            </div>

            <!-- Color Picker + Duotone Bg Picker + Swatches -->
            <div class="mq-row" style="gap:6px; align-items:center;">
              <label class="mq-color-chip" style="padding:3px 7px; cursor:pointer;" title="Escolher cor principal da derivação">
                <input
                  type="color"
                  aria-label="Cor principal da derivação"
                  value={dCfg.tintColor || '#dfb06a'}
                  oninput={(e) => {
                    const hex = (e.currentTarget as HTMLInputElement).value;
                    derivaCmd('setConfig', {
                      tintColor: hex,
                      ...(Number(dCfg.tintMode ?? 0) === 0 ? { tintMode: 1 } : {}),
                    });
                  }}
                />
                <span>Cor</span>
              </label>
              {#if Number(dCfg.tintMode ?? 0) === 2}
                <label class="mq-color-chip" style="padding:3px 7px; cursor:pointer;" title="Cor de fundo/sombra para Duotone">
                  <input
                    type="color"
                    aria-label="Cor de sombra Duotone"
                    value={dCfg.tintBg || '#12100e'}
                    oninput={(e) => derivaCmd('setConfig', { tintBg: (e.currentTarget as HTMLInputElement).value })}
                  />
                  <span>Fundo</span>
                </label>
              {/if}
              <div class="mq-row" style="gap:4px; flex:1; justify-content:flex-end;">
                {#each DERIVA_RGB_SWATCHES as sw (sw.hex)}
                  <button
                    type="button"
                    class="deriva-swatch {(dCfg.tintColor || '').toLowerCase() === sw.hex ? 'active' : ''}"
                    style="background:{sw.hex};"
                    title="{sw.label} ({sw.hex})"
                    onclick={() => derivaCmd('setConfig', {
                      tintColor: sw.hex,
                      ...(Number(dCfg.tintMode ?? 0) === 0 ? { tintMode: 1 } : {}),
                    })}
                  ></button>
                {/each}
              </div>
            </div>

            <!-- RGB 0..255 Fine Sliders -->
            <div class="deriva-rgb-grid">
              <div class="deriva-rgb-row">
                <span class="st-mono" style="color:var(--red); font-weight:700;">R</span>
                <input
                  type="range"
                  class="st-range"
                  aria-label="Canal Vermelho (R)"
                  min="0"
                  max="255"
                  step="1"
                  value={rgb.r}
                  oninput={(e) => derivaCmd('setConfig', {
                    tintColor: rgb255ToHex(Number((e.currentTarget as HTMLInputElement).value), rgb.g, rgb.b),
                    ...(Number(dCfg.tintMode ?? 0) === 0 ? { tintMode: 1 } : {}),
                  })}
                />
                <span class="st-mono">{rgb.r}</span>
              </div>
              <div class="deriva-rgb-row">
                <span class="st-mono" style="color:var(--gold); font-weight:700;">G</span>
                <input
                  type="range"
                  class="st-range"
                  aria-label="Canal Verde (G)"
                  min="0"
                  max="255"
                  step="1"
                  value={rgb.g}
                  oninput={(e) => derivaCmd('setConfig', {
                    tintColor: rgb255ToHex(rgb.r, Number((e.currentTarget as HTMLInputElement).value), rgb.b),
                    ...(Number(dCfg.tintMode ?? 0) === 0 ? { tintMode: 1 } : {}),
                  })}
                />
                <span class="st-mono">{rgb.g}</span>
              </div>
              <div class="deriva-rgb-row">
                <span class="st-mono" style="color:var(--blue); font-weight:700;">B</span>
                <input
                  type="range"
                  class="st-range"
                  aria-label="Canal Azul (B)"
                  min="0"
                  max="255"
                  step="1"
                  value={rgb.b}
                  oninput={(e) => derivaCmd('setConfig', {
                    tintColor: rgb255ToHex(rgb.r, rgb.g, Number((e.currentTarget as HTMLInputElement).value)),
                    ...(Number(dCfg.tintMode ?? 0) === 0 ? { tintMode: 1 } : {}),
                  })}
                />
                <span class="st-mono">{rgb.b}</span>
              </div>
            </div>

            {#if Number(dCfg.tintMode ?? 0) !== 0 && tintAmtParam}
              <div class="mq-param-row" style="grid-template-columns:96px 1fr 42px;">
                <button
                  type="button"
                  class="mq-param-lbl {selectedInfo?.paramMods?.[tintAmtParam.key] ? 'is-mod' : ''}"
                  onclick={(e) => onOpenMod?.(e, tintAmtParam.key, 'Cor · Intensidade', selectedNode.id, scope, { min: 0, max: 1, step: 0.02, value: curTintAmt })}
                >FORÇA COR</button>
                <input
                  type="range"
                  class="st-range"
                  min="0"
                  max="1"
                  step="0.02"
                  value={curTintAmt}
                  oninput={(e) => send('ltSetNodeSourceParam', { scope, id: selectedNode.id, key: tintAmtParam.key, value: Number((e.currentTarget as HTMLInputElement).value) })}
                />
                <span class="st-mono" style="text-align:right;">{Math.round(curTintAmt * 100)}%</span>
              </div>
            {/if}
          </div>
        {/if}

        {#if selectedInfo?.error}
          <div class="insp-err">{selectedInfo.error}</div>
        {/if}
        {#if sCCs.length > 0}
          <div class="mq-row" style="justify-content:space-between;">
            <span class="st-mono" style="font-size:10px; color:var(--gold);">CONTROLES LEGADOS (_cc)</span>
            <div class="mq-row" style="gap:3px;">
              <button type="button" class="mq-btn mini gold-active" onclick={() => send('ltWakeNodeCCs', { scope, id: selectedNode.id })}>⚡ Ativar _cc</button>
              <button type="button" class="mq-btn mini" onclick={() => send('ltResetNodeCCs', { scope, id: selectedNode.id })}>↺ Zerar</button>
            </div>
          </div>
        {/if}
        {#if sParams.length === 0 && sCCs.length === 0}
          <div class="st-muted">Esta camada generativa não declara <code>vj.param</code> nem <code>_cc()</code>. Use <strong>Blend &amp; Mod</strong>, <strong>Post-FX</strong> ou <strong>Código</strong>!</div>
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
              sections={isDeriva ? buildDerivaSections(sParams) : null}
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
            <span class="insp-sec-lbl" style="margin:0; color:var(--purple);">✦ XY MORPH PAD · {selectedNode.name}</span>
            <span class="st-mono" style="font-size:9.5px; color:var(--muted);">{morphSlots.length} parâmetros</span>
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
              <span class="insp-sec-lbl" style="margin:0;">📷 CÂMERA UVC AO VIVO</span>
              <div class="mq-row" style="gap:4px;">
                <button type="button" class="mq-btn mini {selectedNode.flipX ? 'pvw-active' : ''}" onclick={() => patchNode({ flipX: !selectedNode.flipX })}>⇄ Espelhar</button>
                <button type="button" class="mq-btn mini" onclick={() => send('cameraRefreshDevices')}>↻</button>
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
              <button type="button" class="mq-btn mini primary" onclick={() => send('cameraSelectDevice', selectedNode.cameraDeviceId || '')}>▶ Abrir</button>
            </div>
          </div>
        {:else if selectedNode.kind === 'text'}
          <div class="insp-box">
            <div class="insp-sec-lbl" style="margin:0;">✎ TIPOGRAFIA AO VIVO (23 FONTES)</div>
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
                {selectedNode.playing !== false ? '⏸ Pausar' : '▶ Tocar'}
              </button>
              <button type="button" class="mq-btn mini {selectedNode.loop !== false ? 'pvw-active' : ''}" onclick={() => patchNode({ loop: selectedNode.loop === false })}>↺ Loop</button>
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
            ▶ Aplicar na Camada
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
      <button type="button" class="mq-btn mini gold-active" onclick={() => send('ltMigrateActive')} title="Converter para Camada Independente com Blend, Modulate e FX próprio">
        ✦ Modo Árvore
      </button>
    </div>

    <div class="insp-tabs">
      <button type="button" class="insp-tab {subTab === 'controls' ? 'active' : ''}" onclick={() => (subTab = 'controls')}>🎛 Controles ({(activeDeck?.sceneParams?.length || 0) + (activeDeck?.scriptCCs?.length || 0)})</button>
      <button type="button" class="insp-tab {subTab === 'fx' ? 'active' : ''}" onclick={() => (subTab = 'fx')}>✦ Post-FX Cena</button>
      {#if st?.liveCode?.supported}
        <button type="button" class="insp-tab {subTab === 'code' ? 'active' : ''}" onclick={() => (subTab = 'code')}>&lt;&gt; Live Code</button>
      {/if}
    </div>

    <div class="insp-body">
      {#if subTab === 'controls'}
        {#if (activeDeck?.scriptCCs?.length || 0) > 0}
          <div class="mq-row" style="justify-content:flex-end; gap:4px;">
            <button type="button" class="mq-btn mini gold-active" onclick={() => send('scriptCCWake', { deck: editTarget })}>⚡ Ativar _cc</button>
            <button type="button" class="mq-btn mini" onclick={() => send('scriptCCReset', { deck: editTarget })}>↺ Zerar</button>
          </div>
        {/if}
        {#if (activeDeck?.sceneParams?.length || 0) === 0 && (activeDeck?.scriptCCs?.length || 0) === 0}
          <div class="st-muted">Esta cena não declara <code>vj.param</code> nem <code>_cc()</code>. Use <strong>Post-FX Cena</strong> ou <strong>Live Code</strong>.</div>
        {:else}
          {#each activeDeck?.sceneParams || [] as sp (sp.key)}
            <div class="mq-param-row">
              <button type="button" class="mq-param-lbl {st?.paramMods?.[sp.key] ? 'is-mod' : ''}" onclick={(e) => onOpenMod?.(e, sp.key, sp.label || sp.name, '', 'scene', { min: sp.min, max: sp.max, step: sp.step, value: sp.value })}>
                {st?.paramMods?.[sp.key] ? `⚡ ${sp.label || sp.name}` : (sp.label || sp.name)}
              </button>
              <input type="range" class="st-range" min={sp.min} max={sp.max} step={sp.step || 0.01} value={sp.value} oninput={(e) => send('setSceneParam', { deck: editTarget, key: sp.key, value: Number((e.currentTarget as HTMLInputElement).value) })} />
              <span class="st-mono" style="text-align:right; color:var(--muted);">{Number(sp.liveValue ?? sp.value).toFixed(2)}</span>
              <button type="button" class="mq-btn mini {st?.midi?.learningKey === sp.key ? 'purple-active' : ''}" onclick={() => send('midiLearnStart', { targetKey: sp.key, label: sp.label || sp.name })}>+CC</button>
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
          <button type="button" class="mq-btn primary" onclick={() => send('liveCodeApply', liveCodeDraft)}>▶ Aplicar no Deck {editTarget}</button>
        </div>
      {:else}
        {@render renderPostFxEditor()}
      {/if}
    </div>

  {:else}
    <!-- ═══ ROOT NODE INSPECTOR (◉ SAÍDA DA CENA / ★ SAÍDA MASTER) ═════════ -->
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
    font-size: 12px;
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
    flex: 1;
    min-width: 78px;
    padding: 4px 7px;
    border-radius: 5px;
    border: 1px solid var(--line);
    background: var(--void);
    color: var(--muted);
    font-size: 10.5px;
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
    border-radius: 6px;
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
    border-radius: 5px;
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
    border-radius: 7px;
    background: linear-gradient(180deg, rgba(120, 156, 245, 0.1), rgba(20, 18, 16, 0.4));
    border: 1px solid rgba(120, 156, 245, 0.34);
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
    width: 18px;
    height: 18px;
    border-radius: 5px;
    border: 1.5px solid rgba(255, 255, 255, 0.18);
    cursor: pointer;
    padding: 0;
    transition: transform 90ms ease, border-color 90ms ease;
  }
  .deriva-swatch:hover { transform: scale(1.12); border-color: var(--ink); }
  .deriva-swatch.active {
    border-color: var(--ink);
    box-shadow: 0 0 0 2px var(--gold);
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
</style>
