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
  import MonographKnob from './MonographKnob.svelte';

  let {
    scope = 'scene',
    onOpenMod,
    onToggleTransform,
  }: {
    scope?: 'scene' | 'master';
    onOpenMod?: (ev: MouseEvent, key: string, label: string, ltNodeId?: string, ltScope?: 'scene' | 'master') => void;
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
  let isGenerative = $derived(selectedNode && ['hydra', 'physarum', 'p5', 'three'].includes(selectedNode.kind));
  let isGroup = $derived(selectedNode?.kind === 'group');
  let isMediaNode = $derived(selectedNode && ['video', 'image', 'gif', 'camera', 'text'].includes(selectedNode.kind));
  let isLegacyBase = $derived(scope === 'scene' && tree.length === 0 && selectedId === '__legacy_base__');

  // Sub-tabs state
  let subTab = $state<'controls' | 'blend' | 'fx' | 'ml' | 'code'>('controls');
  let fxCategory = $state('all');
  let fxAppendMode = $state(false);
  let palCategory = $state('all');
  let liveCodeDraft = $state('');
  let lastCodeKey = '';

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
    <div class="st-muted" style="font-size:10px;">Clique no nome p/ ligar ao Som/BPM/LFO/ML · <code>+CC</code> p/ MIDI Hardware</div>
    {#each fxState.params as p (p.key)}
      <div class="mq-param-row">
        <button
          type="button"
          class="mq-param-lbl {p.mod ? 'is-mod' : ''}"
          onclick={(e) => onOpenMod?.(e, p.key, p.label, selectedNode?.id, scope)}
        >
          {p.mod ? `⚡ ${p.label}` : p.label}
        </button>
        <input
          type="range"
          class="st-range"
          min={p.min}
          max={p.max}
          step={p.step}
          value={p.value}
          oninput={(e) => setTargetFxParam(p.key, Number((e.currentTarget as HTMLInputElement).value))}
        />
        <span class="st-mono" style="text-align:right; color:var(--muted);">{Number(p.liveValue ?? p.value).toFixed(2)}</span>
        <button
          type="button"
          class="mq-btn mini {st?.midi?.learningKey === p.key ? 'purple-active' : ''}"
          onclick={() => send('midiLearnStart', { targetKey: p.key, label: p.label })}
        >+CC</button>
      </div>
    {/each}
  {/if}
{/snippet}

{#snippet renderBlendAndModulate()}
  {#if selectedNode}
    <div class="insp-box">
      <div class="mq-param-row" style="grid-template-columns:84px 1fr 44px;">
        <span class="st-mono" style="font-size:10px; color:var(--muted);">OPACIDADE</span>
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
        <div class="mq-param-row" style="grid-template-columns:84px 1fr 44px;">
          <span class="st-mono" style="font-size:10px; color:var(--purple);">INTENSIDADE</span>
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
        <div class="mq-param-row" style="grid-template-columns:46px 1fr 34px;">
          <span class="st-mono" style="font-size:10px;">ESCALA</span>
          <input type="range" class="st-range" min="0.1" max="3" step="0.02" value={selectedNode.scale ?? 1} oninput={(e) => patchNode({ scale: Number((e.currentTarget as HTMLInputElement).value) })} />
          <span class="st-mono" style="font-size:10px; text-align:right;">{Math.round((selectedNode.scale ?? 1) * 100)}%</span>
        </div>
        <div class="mq-param-row" style="grid-template-columns:46px 1fr 34px;">
          <span class="st-mono" style="font-size:10px;">ROT</span>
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
        <button type="button" class="insp-tab {subTab === 'blend' ? 'active' : ''}" onclick={() => (subTab = 'blend')}>◈ Blend &amp; Mod</button>
        <button type="button" class="insp-tab {subTab === 'fx' ? 'active' : ''}" onclick={() => (subTab = 'fx')}>✦ Post-FX</button>
        <button type="button" class="insp-tab {subTab === 'code' ? 'active' : ''}" onclick={() => (subTab = 'code')}>&lt;&gt; Código</button>
      {:else if isGroup}
        <button type="button" class="insp-tab {subTab === 'blend' ? 'active' : ''}" onclick={() => (subTab = 'blend')}>◈ Blend &amp; Modulate</button>
        <button type="button" class="insp-tab {subTab === 'fx' ? 'active' : ''}" onclick={() => (subTab = 'fx')}>✦ Post-FX do Grupo</button>
      {:else if isMediaNode}
        <button type="button" class="insp-tab {subTab === 'blend' ? 'active' : ''}" onclick={() => (subTab = 'blend')}>◈ Fonte &amp; Blend</button>
        <button type="button" class="insp-tab {subTab === 'fx' ? 'active' : ''}" onclick={() => (subTab = 'fx')}>✦ Post-FX</button>
        <button type="button" class="insp-tab {subTab === 'ml' ? 'active' : ''}" onclick={() => (subTab = 'ml')}>🧠 ML (18)</button>
      {/if}
    </div>

    <div class="insp-body">
      {#if subTab === 'controls' && isGenerative}
        {@const sParams = selectedInfo?.sceneParams || []}
        {@const sCCs = selectedInfo?.scriptCCs || []}
        <div class="mq-row" style="justify-content:space-between;">
          <span class="st-mono" style="font-size:10px; color:var(--gold);">{sParams.length + sCCs.length} CONTROLES DA CAMADA</span>
          {#if sCCs.length > 0}
            <div class="mq-row" style="gap:3px;">
              <button type="button" class="mq-btn mini gold-active" onclick={() => send('ltWakeNodeCCs', { scope, id: selectedNode.id })}>⚡ Ativar _cc</button>
              <button type="button" class="mq-btn mini" onclick={() => send('ltResetNodeCCs', { scope, id: selectedNode.id })}>↺ Zerar</button>
            </div>
          {/if}
        </div>
        {#if selectedInfo?.error}
          <div class="insp-err">{selectedInfo.error}</div>
        {/if}
        {#if sParams.length === 0 && sCCs.length === 0}
          <div class="st-muted">Esta camada generativa não declara <code>vj.param</code> nem <code>_cc()</code>. Use <strong>Blend &amp; Mod</strong>, <strong>Post-FX</strong> ou <strong>Código</strong>!</div>
        {:else}
          {#each sParams as sp (sp.key)}
            <div class="mq-param-row">
              <button type="button" class="mq-param-lbl {selectedInfo?.paramMods?.[sp.key] ? 'is-mod' : ''}" onclick={(e) => onOpenMod?.(e, sp.key, sp.label || sp.name, selectedNode.id, scope)}>
                {selectedInfo?.paramMods?.[sp.key] ? `⚡ ${sp.label || sp.name}` : (sp.label || sp.name)}
              </button>
              <input
                type="range"
                class="st-range"
                min={sp.min}
                max={sp.max}
                step={sp.step || 0.01}
                value={sp.value}
                oninput={(e) => send('ltSetNodeSourceParam', { scope, id: selectedNode.id, key: sp.key, value: Number((e.currentTarget as HTMLInputElement).value) })}
              />
              <span class="st-mono" style="text-align:right; color:var(--muted);">{Number(sp.liveValue ?? sp.value).toFixed(2)}</span>
              <button type="button" class="mq-btn mini" onclick={() => send('midiLearnStart', { targetKey: sp.key, label: sp.label || sp.name })}>+CC</button>
            </div>
          {/each}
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

        {@render renderBlendAndModulate()}

      {:else if subTab === 'fx'}
        {@render renderPostFxEditor()}

      {:else if subTab === 'ml' && isMediaNode}
        <div class="insp-box">
          <div class="mq-row" style="justify-content:space-between;">
            <span class="insp-sec-lbl" style="margin:0; color:var(--gold);">🧠 MACHINE LEARNING NA CAMADA (18 EFEITOS)</span>
            <button
              type="button"
              class="mq-btn mini {selectedNode.mlBoostLight ? 'gold-active' : ''}"
              onclick={() => patchNode({ mlBoostLight: !selectedNode.mlBoostLight })}
            >☀️ Auto-Luz {selectedNode.mlBoostLight ? 'ON' : 'OFF'}</button>
          </div>
          <div class="mq-fx-grid">
            <button type="button" class="mq-btn mini {(!selectedNode.mlEffect || selectedNode.mlEffect === 'none') ? 'primary' : ''}" onclick={() => patchNode({ mlEffect: 'none' })}>OFF</button>
            {#each mlEffects as ef (ef.id)}
              <button
                type="button"
                class="mq-btn mini {selectedNode.mlEffect === ef.id ? 'purple-active' : ''}"
                onclick={() => patchNode({ mlEffect: ef.id })}
                title={ef.desc || ef.label}
              >{ef.label}</button>
            {/each}
          </div>
          {#if selectedNode.mlEffect && selectedNode.mlEffect !== 'none'}
            <div class="mq-param-row" style="grid-template-columns:64px 1fr 40px;">
              <span class="st-mono" style="font-size:10px;">INTENS.</span>
              <input type="range" class="st-range" min="0" max="1" step="0.02" value={selectedNode.mlP1 ?? 0.65} oninput={(e) => patchNode({ mlP1: Number((e.currentTarget as HTMLInputElement).value) })} />
              <span class="st-mono" style="text-align:right;">{Math.round((selectedNode.mlP1 ?? 0.65) * 100)}%</span>
            </div>
            <div class="mq-param-row" style="grid-template-columns:64px 1fr 40px;">
              <span class="st-mono" style="font-size:10px;">DETALHE</span>
              <input type="range" class="st-range" min="0" max="1" step="0.02" value={selectedNode.mlP2 ?? 0.5} oninput={(e) => patchNode({ mlP2: Number((e.currentTarget as HTMLInputElement).value) })} />
              <span class="st-mono" style="text-align:right;">{Math.round((selectedNode.mlP2 ?? 0.5) * 100)}%</span>
            </div>
          {/if}
        </div>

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
              <button type="button" class="mq-param-lbl {st?.paramMods?.[sp.key] ? 'is-mod' : ''}" onclick={(e) => onOpenMod?.(e, sp.key, sp.label || sp.name)}>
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
    {#if scope === 'master'}
      <div class="mq-row" style="justify-content:space-between; padding-bottom:6px; border-bottom:1px solid var(--line);">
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
        <div class="mq-row" style="gap:5px;">
          <button type="button" class="mq-btn mini {st?.master?.fxEnabled ? 'gold-active' : ''}" onclick={() => send('masterSetFxEnabled', !st?.master?.fxEnabled)}>
            ★ Master FX: {st?.master?.fxEnabled ? 'ON' : 'OFF'}
          </button>
          <button type="button" class="mq-btn mini danger" onclick={() => send('masterAllOff')}>⊘ Master OFF</button>
        </div>
      </div>
    {/if}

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
</style>
