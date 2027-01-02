<script lang="ts">
  // ═══════════════════════════════════════════════════════════════════════════
  // packages/studio/src/lib/station/ParamControlDeck.svelte
  //
  // Deck Ergonômico de Controles de Parâmetros (Maquinário v1.3.1):
  //   - 3 visualizações intercambiáveis em 1 clique (persistidas em localStorage):
  //       1. `blocks` (◈ Blocos): pads horizontais de 2 colunas arrastáveis em
  //          qualquer ponto (estilo Ableton / Resolume / TouchDesigner).
  //       2. `knobs`  (🎛 Knobs): potenciômetros rotativos Gallery Monograph em
  //          grade 3 colunas com arco de modulação ao vivo.
  //       3. `faders` (▤ Faders): lista larga com barras preenchidas espessas
  //          (22px de altura clicável — fácil de mexer ao vivo!).
  //   - Suporta grupos colapsáveis opcionais (`sections`), arraste fino com
  //     Shift, scroll wheel, duplo clique p/ resetar, Click-to-Modulate e +CC.
  // ═══════════════════════════════════════════════════════════════════════════
  import MonographKnob from './MonographKnob.svelte';
  import MqIcon from './MqIcon.svelte';

  export interface ParamItem {
    key: string;
    name?: string;
    label: string;
    min: number;
    max: number;
    step?: number;
    value: number;
    liveValue?: number;
    defaultVal?: number;
    group?: string;
    accent?: string;
  }

  export interface ParamSection {
    id: string;
    title: string;
    accent?: string;
    items: ParamItem[];
  }

  type ViewMode = 'blocks' | 'knobs' | 'faders';
  const LS_VIEW_KEY = 'maquinario:ctrl-view:v1';

  function loadViewMode(): ViewMode {
    try {
      const v = typeof window !== 'undefined' ? window.localStorage.getItem(LS_VIEW_KEY) : null;
      if (v === 'blocks' || v === 'knobs' || v === 'faders') return v;
    } catch {}
    return 'blocks';
  }

  let {
    items = [],
    sections = null,
    paramMods = {},
    learningKey = '',
    title = 'CONTROLES',
    onChange,
    onOpenMod,
    onMidiLearn,
  }: {
    items?: ParamItem[];
    sections?: ParamSection[] | null;
    paramMods?: Record<string, any>;
    learningKey?: string;
    title?: string;
    onChange: (key: string, val: number) => void;
    onOpenMod?: (ev: MouseEvent, item: ParamItem) => void;
    onMidiLearn?: (item: ParamItem) => void;
  } = $props();

  let viewMode = $state<ViewMode>(loadViewMode());
  let collapsed = $state<Record<string, boolean>>({});
  let draggingKey = $state<string | null>(null);
  let fineActive = $state(false);

  function setView(m: ViewMode) {
    viewMode = m;
    try {
      window.localStorage.setItem(LS_VIEW_KEY, m);
    } catch {}
  }

  function toggleSection(id: string) {
    collapsed = { ...collapsed, [id]: !collapsed[id] };
  }

  let resolvedSections = $derived.by<ParamSection[]>(() => {
    if (sections && sections.length > 0) return sections.filter((s) => s.items.length > 0);
    return [{ id: 'all', title: '', items }];
  });

  function clampStep(item: ParamItem, raw: number): number {
    const step = item.step || 0.01;
    let next = Math.max(item.min, Math.min(item.max, raw));
    if (step > 0) {
      next = Math.round((next - item.min) / step) * step + item.min;
    }
    return Math.max(item.min, Math.min(item.max, Number(next.toFixed(5))));
  }

  function normOf(item: ParamItem, val: number): number {
    const span = item.max - item.min || 1;
    return Math.max(0, Math.min(1, (val - item.min) / span));
  }

  function fmtVal(item: ParamItem, val: number): string {
    const span = Math.abs(item.max - item.min);
    if (span >= 100 || (item.step && item.step >= 1)) return Math.round(val).toString();
    if (span >= 10) return val.toFixed(1);
    if (span >= 0.5) return val.toFixed(2);
    return val.toFixed(4);
  }

  // Direct horizontal drag anywhere inside a Block or Fat Fader bar!
  let dragStart = { x: 0, startVal: 0, width: 120 };

  function onBarPointerDown(e: PointerEvent, item: ParamItem, directJump = true) {
    // Ignore clicks on label/mod/CC buttons inside the block
    const target = e.target as HTMLElement;
    if (target.closest('button')) return;
    e.preventDefault();
    const el = e.currentTarget as HTMLElement;
    const rect = el.getBoundingClientRect();
    draggingKey = item.key;
    try { el.setPointerCapture(e.pointerId); } catch {}
    if (directJump && rect.width > 4) {
      const frac = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
      const jumped = clampStep(item, item.min + frac * (item.max - item.min));
      dragStart = { x: e.clientX, startVal: jumped, width: Math.max(80, rect.width) };
      onChange(item.key, jumped);
    } else {
      dragStart = { x: e.clientX, startVal: item.value, width: Math.max(80, rect.width) };
    }
  }

  function onBarPointerMove(e: PointerEvent, item: ParamItem) {
    if (draggingKey !== item.key) return;
    fineActive = e.shiftKey;
    const fine = e.shiftKey ? 0.1 : 1.0;
    const dx = (e.clientX - dragStart.x) * fine;
    const deltaNorm = dx / dragStart.width;
    const next = clampStep(item, dragStart.startVal + deltaNorm * (item.max - item.min));
    onChange(item.key, next);
  }

  function onBarPointerUp(item: ParamItem) {
    if (draggingKey === item.key) {
      draggingKey = null;
      fineActive = false;
    }
  }

  function onBarWheel(e: WheelEvent, item: ParamItem) {
    e.preventDefault();
    const dir = e.deltaY < 0 ? 1 : -1;
    const step = item.step || (item.max - item.min) / 50;
    const mult = e.shiftKey ? 1 : 2;
    onChange(item.key, clampStep(item, item.value + dir * step * mult));
  }

  function resetItem(item: ParamItem) {
    const def = typeof item.defaultVal === 'number' ? item.defaultVal : (item.min + item.max) * 0.5;
    onChange(item.key, clampStep(item, def));
  }
</script>

<div class="pcd-wrap">
  <div class="pcd-head">
    <span class="pcd-title">
      {title} ({items.length})
      {#if fineActive}
        <span style="margin-left:5px; padding:1px 4px; border:1px solid var(--gold); color:var(--gold); font-size:8.5px;">0.1× FINO</span>
      {/if}
    </span>
    <div class="pcd-modes" role="group" aria-label="Formato dos controles">
      <button type="button" class="pcd-mode-btn {viewMode === 'blocks' ? 'active' : ''}" onclick={() => setView('blocks')} title="Blocos em 2 colunas"><MqIcon name="blocks" size={11} /> Blocos</button>
      <button type="button" class="pcd-mode-btn {viewMode === 'knobs' ? 'active' : ''}" onclick={() => setView('knobs')} title="Knobs rotativos"><MqIcon name="knobs" size={11} /> Knobs</button>
      <button type="button" class="pcd-mode-btn {viewMode === 'faders' ? 'active' : ''}" onclick={() => setView('faders')} title="Faders horizontais"><MqIcon name="faders" size={11} /> Faders</button>
    </div>
  </div>

  {#each resolvedSections as sec (sec.id)}
    <div class="pcd-sec">
      {#if sec.title}
        <button type="button" class="pcd-sec-hdr" onclick={() => toggleSection(sec.id)}>
          <span class="pcd-sec-dot" style="background:{sec.accent || 'var(--gold)'};"></span>
          <span class="pcd-sec-lbl">{sec.title}</span>
          <span class="pcd-sec-cnt">{sec.items.length}</span>
          <span class="pcd-sec-chev">{collapsed[sec.id] ? '▸' : '▾'}</span>
        </button>
      {/if}

      {#if !collapsed[sec.id]}
        {#if viewMode === 'knobs'}
          <div class="pcd-knobs-grid">
            {#each sec.items as item (item.key)}
              {@const mod = paramMods?.[item.key] || null}
              <MonographKnob
                label={item.label}
                value={item.value}
                liveValue={item.liveValue ?? null}
                min={item.min}
                max={item.max}
                step={item.step || 0.01}
                defaultVal={item.defaultVal ?? item.value}
                accent={item.accent || sec.accent || 'var(--gold)'}
                {mod}
                size={52}
                onchange={(v) => onChange(item.key, v)}
                onClickLabel={onOpenMod ? (ev: any) => onOpenMod(ev, item) : undefined}
                onToggleMidi={onMidiLearn ? () => onMidiLearn(item) : undefined}
              />
            {/each}
          </div>

        {:else if viewMode === 'blocks'}
          <div class="pcd-blocks-grid">
            {#each sec.items as item (item.key)}
              {@const mod = paramMods?.[item.key] || null}
              {@const pct = normOf(item, item.value) * 100}
              {@const livePct = normOf(item, item.liveValue ?? item.value) * 100}
              {@const acc = item.accent || sec.accent || 'var(--gold)'}
              <!-- svelte-ignore a11y_no_static_element_interactions -->
              <div
                class="pcd-block {draggingKey === item.key ? 'dragging' : ''} {mod ? 'is-mod' : ''}"
                onpointerdown={(e) => onBarPointerDown(e, item, true)}
                onpointermove={(e) => onBarPointerMove(e, item)}
                onpointerup={() => onBarPointerUp(item)}
                onpointercancel={() => onBarPointerUp(item)}
                ondblclick={() => resetItem(item)}
                onwheel={(e) => onBarWheel(e, item)}
                title="{item.label}: arraste ←→ (Shift = fino) · duplo clique reseta"
              >
                <div class="pcd-block-fill" style="width:{pct.toFixed(1)}%; background:{acc};"></div>
                {#if mod}
                  <div class="pcd-block-live" style="left:{livePct.toFixed(1)}%;"></div>
                {/if}
                <div class="pcd-block-top">
                  {#if onOpenMod}
                    <button
                      type="button"
                      class="pcd-lbl-btn {mod ? 'is-mod' : ''}"
                      onclick={(e) => onOpenMod?.(e, item)}
                      title="Modular parâmetro (Áudio, BPM, LFO, ML)"
                    >{#if mod}<span class="mq-led on" style="margin-right:4px;"></span>{/if}{item.label}</button>
                  {:else}
                    <span class="pcd-lbl-txt">{item.label}</span>
                  {/if}
                  {#if onMidiLearn}
                    <button
                      type="button"
                      class="pcd-cc-btn {learningKey === item.key ? 'learning' : ''}"
                      onclick={() => onMidiLearn?.(item)}
                      title="MIDI Learn (+CC)"
                    >+CC</button>
                  {/if}
                </div>
                <div class="pcd-block-val">{fmtVal(item, item.liveValue ?? item.value)}</div>
              </div>
            {/each}
          </div>

        {:else}
          <div class="pcd-faders-list">
            {#each sec.items as item (item.key)}
              {@const mod = paramMods?.[item.key] || null}
              {@const pct = normOf(item, item.value) * 100}
              {@const livePct = normOf(item, item.liveValue ?? item.value) * 100}
              {@const acc = item.accent || sec.accent || 'var(--gold)'}
              <div class="pcd-fader-row">
                <div class="pcd-fader-meta">
                  {#if onOpenMod}
                    <button
                      type="button"
                      class="pcd-lbl-btn {mod ? 'is-mod' : ''}"
                      onclick={(e) => onOpenMod?.(e, item)}
                      title="Modular parâmetro (Áudio, BPM, LFO, ML)"
                    >{#if mod}<span class="mq-led on" style="margin-right:4px;"></span>{/if}{item.label}</button>
                  {:else}
                    <span class="pcd-lbl-txt">{item.label}</span>
                  {/if}
                  <div class="pcd-fader-right">
                    <span class="pcd-fader-val">{fmtVal(item, item.liveValue ?? item.value)}</span>
                    {#if onMidiLearn}
                      <button
                        type="button"
                        class="pcd-cc-btn {learningKey === item.key ? 'learning' : ''}"
                        onclick={() => onMidiLearn?.(item)}
                      >+CC</button>
                    {/if}
                  </div>
                </div>
                <!-- svelte-ignore a11y_no_static_element_interactions -->
                <div
                  class="pcd-fader-track {draggingKey === item.key ? 'dragging' : ''}"
                  onpointerdown={(e) => onBarPointerDown(e, item, true)}
                  onpointermove={(e) => onBarPointerMove(e, item)}
                  onpointerup={() => onBarPointerUp(item)}
                  onpointercancel={() => onBarPointerUp(item)}
                  ondblclick={() => resetItem(item)}
                  onwheel={(e) => onBarWheel(e, item)}
                  title="Arraste ←→ (Shift = ajuste fino) · duplo clique reseta"
                >
                  <div class="pcd-fader-fill" style="width:{pct.toFixed(1)}%; background:{acc};"></div>
                  <div class="pcd-fader-thumb" style="left:{pct.toFixed(1)}%;"></div>
                  {#if mod}
                    <div class="pcd-block-live" style="left:{livePct.toFixed(1)}%;"></div>
                  {/if}
                </div>
              </div>
            {/each}
          </div>
        {/if}
      {/if}
    </div>
  {/each}
</div>

<style>
  .pcd-wrap {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .pcd-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
    flex-wrap: wrap;
    padding: 2px 0;
  }

  .pcd-title {
    font-family: var(--mono);
    font-size: 10px;
    font-weight: 700;
    letter-spacing: 0.06em;
    color: var(--gold);
    text-transform: uppercase;
  }

  .pcd-modes {
    display: inline-flex;
    background: var(--void);
    border: 1px solid var(--line-strong);
    border-radius: 2px;
    padding: 2px;
    gap: 2px;
  }

  .pcd-mode-btn {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    background: transparent;
    border: none;
    color: var(--muted);
    font-family: var(--mono);
    font-size: 9.5px;
    font-weight: 600;
    padding: 3px 7px;
    border-radius: 1px;
    cursor: pointer;
    transition: background 90ms ease, color 90ms ease;
  }
  .pcd-mode-btn:hover { color: var(--ink); }
  .pcd-mode-btn.active {
    background: var(--gold-bg);
    color: var(--gold);
    box-shadow: inset 0 0 0 1px var(--gold);
  }

  .pcd-sec {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .pcd-sec-hdr {
    display: flex;
    align-items: center;
    gap: 6px;
    width: 100%;
    padding: 5px 8px;
    border-radius: 2px;
    background: var(--void);
    border: 1px solid var(--line);
    color: var(--ink);
    cursor: pointer;
    text-align: left;
  }
  .pcd-sec-hdr:hover { border-color: var(--line-strong); }
  .pcd-sec-dot { width: 5px; height: 5px; border-radius: 0; flex: 0 0 auto; }
  .pcd-sec-lbl {
    font-family: var(--mono);
    font-size: 10px;
    font-weight: 700;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    flex: 1;
  }
  .pcd-sec-cnt {
    font-family: var(--mono);
    font-size: 9.5px;
    color: var(--dim);
  }
  .pcd-sec-chev {
    font-size: 10px;
    color: var(--muted);
  }

  /* ── 1 · BLOCKS VIEW (2-column tactile drag pads) ─────────────────────── */
  .pcd-blocks-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 6px;
  }

  .pcd-block {
    position: relative;
    min-height: 46px;
    padding: 6px 8px;
    border-radius: 2px;
    background: var(--void);
    border: 1px solid var(--line-strong);
    overflow: hidden;
    cursor: ew-resize;
    user-select: none;
    touch-action: none;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    gap: 3px;
    transition: border-color 90ms ease;
  }
  .pcd-block:hover, .pcd-block.dragging { border-color: var(--gold); }
  .pcd-block.is-mod { border-color: rgba(223, 176, 106, 0.55); }

  .pcd-block-fill {
    position: absolute;
    left: 0;
    top: 0;
    bottom: 0;
    opacity: 0.22;
    pointer-events: none;
    transition: width 40ms linear;
  }
  .pcd-block.dragging .pcd-block-fill { opacity: 0.34; }

  .pcd-block-live {
    position: absolute;
    top: 0;
    bottom: 0;
    width: 2px;
    background: var(--gold);
    pointer-events: none;
    box-shadow: 0 0 6px rgba(223, 176, 106, 0.8);
  }

  .pcd-block-top {
    position: relative;
    z-index: 1;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 4px;
  }

  .pcd-block-val {
    position: relative;
    z-index: 1;
    font-family: var(--mono);
    font-size: 12.5px;
    font-weight: 700;
    color: var(--ink);
    font-variant-numeric: tabular-nums;
  }

  /* ── 2 · KNOBS VIEW (3-column rotary dials) ───────────────────────────── */
  .pcd-knobs-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(84px, 1fr));
    gap: 6px;
  }

  /* ── 3 · FAT FADERS VIEW (Spacious clickable 22px bars) ───────────────── */
  .pcd-faders-list {
    display: flex;
    flex-direction: column;
    gap: 7px;
  }

  .pcd-fader-row {
    display: flex;
    flex-direction: column;
    gap: 4px;
    padding: 6px 8px;
    border-radius: 2px;
    background: var(--void);
    border: 1px solid var(--line);
  }

  .pcd-fader-meta {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
  }

  .pcd-fader-right {
    display: inline-flex;
    align-items: center;
    gap: 5px;
  }

  .pcd-fader-val {
    font-family: var(--mono);
    font-size: 11px;
    font-weight: 700;
    color: var(--ink);
    min-width: 40px;
    text-align: right;
  }

  .pcd-fader-track {
    position: relative;
    height: 18px;
    border-radius: 2px;
    background: var(--card);
    border: 1px solid var(--line-strong);
    cursor: ew-resize;
    user-select: none;
    touch-action: none;
    overflow: hidden;
  }
  .pcd-fader-track:hover, .pcd-fader-track.dragging { border-color: var(--gold); }

  .pcd-fader-fill {
    position: absolute;
    left: 0;
    top: 0;
    bottom: 0;
    opacity: 0.42;
    pointer-events: none;
  }

  .pcd-fader-thumb {
    position: absolute;
    top: 2px;
    bottom: 2px;
    width: 6px;
    margin-left: -3px;
    border-radius: 2px;
    background: var(--ink);
    box-shadow: 0 0 4px rgba(0, 0, 0, 0.55);
    pointer-events: none;
  }

  /* ── Shared Label + CC Buttons ────────────────────────────────────────── */
  .pcd-lbl-btn, .pcd-lbl-txt {
    font-family: var(--sans);
    font-size: 10.5px;
    font-weight: 600;
    color: var(--muted);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    min-width: 0;
  }
  .pcd-lbl-btn {
    background: none;
    border: none;
    padding: 0;
    text-align: left;
    cursor: pointer;
    border-bottom: 1px dashed rgba(242, 236, 226, 0.22);
  }
  .pcd-lbl-btn:hover { color: var(--gold); border-bottom-color: var(--gold); }
  .pcd-lbl-btn.is-mod { color: var(--gold); border-bottom-color: var(--gold); }

  .pcd-cc-btn {
    flex: 0 0 auto;
    font-family: var(--mono);
    font-size: 8.5px;
    font-weight: 700;
    padding: 1px 4px;
    border-radius: 2px;
    background: rgba(237, 231, 220, 0.06);
    border: 1px solid var(--line-strong);
    color: var(--dim);
    cursor: pointer;
  }
  .pcd-cc-btn:hover { color: var(--ink); border-color: var(--ink); }
  .pcd-cc-btn.learning {
    background: var(--gold-bg);
    color: var(--gold);
    border-color: var(--gold);
  }
</style>
