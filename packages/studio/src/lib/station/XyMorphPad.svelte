<script lang="ts">
  // ═══════════════════════════════════════════════════════════════════════════
  // packages/studio/src/lib/station/XyMorphPad.svelte
  //
  // XY Morph Pad Contextual (X/Y + 4 Cantos A·B·C·D + ● Gravar Loop + ~ LFO):
  //   - Vive direto dentro do Inspetor (sub-aba `✦ XY Morph`), atuando sobre
  //     os parâmetros da CAMADA selecionada (DERIVA, Hydra, Physarum, p5, 3D)
  //     ou do Post-FX ativo — eliminando a redundância do antigo Virtual MIDI!
  //   - Suporta salvar 4 snapshots (A, B, C, D), gerar 4 cantos musicais em
  //     1 clique, gravar gesto em loop contínuo e rodar LFO orbital 2D.
  // ═══════════════════════════════════════════════════════════════════════════
  import { onDestroy } from 'svelte';
  import { stageBridge } from '$lib/apofenia/bridge.svelte';

  export interface MorphParamSlot {
    key: string;
    label: string;
    min: number;
    max: number;
    step?: number;
    value: number;
    defaultVal?: number;
  }

  let {
    contextKey = 'default',
    contextLabel = 'Camada',
    slots = [],
    onBatchChange,
  }: {
    contextKey?: string;
    contextLabel?: string;
    slots?: MorphParamSlot[];
    onBatchChange: (updates: Array<{ key: string; value: number }>) => void;
  } = $props();

  let padMode = $state<'abcd' | 'xy'>('abcd');
  let padX = $state(0.5);
  let padY = $state(0.5);
  let dragging = $state(false);
  let fineActive = $state(false);
  let dragAnchor = { cx: 0, cy: 0, x: 0.5, y: 0.5 };
  let xTargetKey = $state('');
  let yTargetKey = $state('');
  let corners = $state<Record<'A' | 'B' | 'C' | 'D', Record<string, number>>>({
    A: {}, B: {}, C: {}, D: {},
  });
  let recording = $state(false);
  let loopPlaying = $state(false);
  let gesturePoints = $state<Array<{ x: number; y: number }>>([]);
  let gesturePlayIdx = 0;
  let lfoOn = $state(false);
  let lfoRate = $state(0.32);
  let lfoDepth = $state(0.38);
  let lfoPhase = 0;
  let rafId = 0;
  let lastTick = 0;
  let padEl = $state<HTMLDivElement | null>(null);

  // Reset stored corners cleanly when switching to a different layer/node
  let lastCtx = '';
  $effect(() => {
    if (contextKey !== lastCtx) {
      lastCtx = contextKey;
      corners = { A: {}, B: {}, C: {}, D: {} };
      lfoOn = false;
      loopPlaying = false;
      recording = false;
      padX = 0.5;
      padY = 0.5;
    }
  });

  $effect(() => {
    if (slots.length > 0 && !slots.some((s) => s.key === xTargetKey)) {
      xTargetKey = slots[0].key;
    }
    if (slots.length > 1 && !slots.some((s) => s.key === yTargetKey)) {
      yTargetKey = slots[1].key;
    } else if (slots.length === 1 && !yTargetKey) {
      yTargetKey = slots[0].key;
    }
  });

  function normOf(s: MorphParamSlot): number {
    const span = Math.max(0.0001, s.max - s.min);
    return Math.max(0, Math.min(1, (s.value - s.min) / span));
  }

  function denormOf(s: MorphParamSlot, n: number): number {
    const clamped = Math.max(0, Math.min(1, n));
    let v = s.min + clamped * (s.max - s.min);
    if (s.step && s.step > 0) {
      v = Math.round((v - s.min) / s.step) * s.step + s.min;
    }
    return Math.max(s.min, Math.min(s.max, Number(v.toFixed(5))));
  }

  let weights = $derived.by(() => {
    const wA = (1 - padX) * (1 - padY);
    const wB = padX * (1 - padY);
    const wC = (1 - padX) * padY;
    const wD = padX * padY;
    return {
      A: Math.round(wA * 100),
      B: Math.round(wB * 100),
      C: Math.round(wC * 100),
      D: Math.round(wD * 100),
    };
  });

  let hasAnyCorner = $derived(
    Object.keys(corners.A).length > 0 ||
    Object.keys(corners.B).length > 0 ||
    Object.keys(corners.C).length > 0 ||
    Object.keys(corners.D).length > 0
  );

  function saveCorner(id: 'A' | 'B' | 'C' | 'D') {
    const snap: Record<string, number> = {};
    for (const s of slots) snap[s.key] = normOf(s);
    corners = { ...corners, [id]: snap };
    stageBridge.notify(`CANTO ${id} SALVO (${slots.length} controles · ${contextLabel})`, 'purple');
  }

  function generateFourCorners() {
    if (!slots.length) return;
    // Keep Corner A close to current state so you can always return smoothly!
    const snapCurrent: Record<string, number> = {};
    for (const s of slots) snapCurrent[s.key] = normOf(s);
    const mk = (seedBias: number) => {
      const snap: Record<string, number> = {};
      slots.forEach((s, i) => {
        snap[s.key] = Math.max(0.08, Math.min(0.92, Math.random() * 0.72 + seedBias * 0.16 + (i % 2) * 0.04));
      });
      return snap;
    };
    corners = { A: snapCurrent, B: mk(0.35), C: mk(0.7), D: mk(1.0) };
    applyPadPosition(padX, padY);
    stageBridge.notify(`4 CANTOS A·B·C·D GERADOS (${contextLabel})`, 'purple');
  }

  function applyPadPosition(nx: number, ny: number) {
    padX = Math.max(0, Math.min(1, nx));
    padY = Math.max(0, Math.min(1, ny));
    if (!slots.length) return;

    if (padMode === 'xy') {
      const sx = slots.find((s) => s.key === xTargetKey);
      const sy = slots.find((s) => s.key === yTargetKey);
      const updates: Array<{ key: string; value: number }> = [];
      if (sx) updates.push({ key: sx.key, value: denormOf(sx, padX) });
      if (sy && sy.key !== sx?.key) updates.push({ key: sy.key, value: denormOf(sy, 1 - padY) });
      if (updates.length) onBatchChange(updates);
      return;
    }

    if (!hasAnyCorner) return;
    const wA = (1 - padX) * (1 - padY);
    const wB = padX * (1 - padY);
    const wC = (1 - padX) * padY;
    const wD = padX * padY;
    const updates: Array<{ key: string; value: number }> = [];
    for (const s of slots) {
      const cur = normOf(s);
      const vA = corners.A[s.key] ?? cur;
      const vB = corners.B[s.key] ?? cur;
      const vC = corners.C[s.key] ?? cur;
      const vD = corners.D[s.key] ?? cur;
      const interp = Math.max(0, Math.min(1, vA * wA + vB * wB + vC * wC + vD * wD));
      updates.push({ key: s.key, value: denormOf(s, interp) });
    }
    if (updates.length) onBatchChange(updates);
  }

  function jumpToCorner(id: 'A' | 'B' | 'C' | 'D') {
    const coords: Record<'A' | 'B' | 'C' | 'D', [number, number]> = {
      A: [0, 0], B: [1, 0], C: [0, 1], D: [1, 1],
    };
    const [tx, ty] = coords[id];
    applyPadPosition(tx, ty);
  }

  let gesturePolyline = $derived.by(() => {
    if (gesturePoints.length < 2) return '';
    return gesturePoints.map((p) => `${(p.x * 100).toFixed(2)},${(p.y * 100).toFixed(2)}`).join(' ');
  });

  function pointerToPad(e: PointerEvent, isDown = false) {
    if (!padEl) return;
    const rect = padEl.getBoundingClientRect();
    const w = Math.max(1, rect.width);
    const h = Math.max(1, rect.height);
    fineActive = e.shiftKey;
    let nx: number;
    let ny: number;
    if (isDown) {
      if (e.shiftKey) {
        nx = padX;
        ny = padY;
      } else {
        nx = Math.max(0, Math.min(1, (e.clientX - rect.left) / w));
        ny = Math.max(0, Math.min(1, (e.clientY - rect.top) / h));
      }
      dragAnchor = { cx: e.clientX, cy: e.clientY, x: nx, y: ny };
    } else if (e.shiftKey) {
      nx = Math.max(0, Math.min(1, dragAnchor.x + ((e.clientX - dragAnchor.cx) / w) * 0.12));
      ny = Math.max(0, Math.min(1, dragAnchor.y + ((e.clientY - dragAnchor.cy) / h) * 0.12));
    } else {
      nx = Math.max(0, Math.min(1, (e.clientX - rect.left) / w));
      ny = Math.max(0, Math.min(1, (e.clientY - rect.top) / h));
      dragAnchor = { cx: e.clientX, cy: e.clientY, x: nx, y: ny };
    }
    applyPadPosition(nx, ny);
    if (recording) gesturePoints = [...gesturePoints.slice(-240), { x: nx, y: ny }];
  }

  function onPadDown(e: PointerEvent) {
    dragging = true;
    loopPlaying = false;
    (e.currentTarget as HTMLElement)?.setPointerCapture?.(e.pointerId);
    if (recording) gesturePoints = [];
    pointerToPad(e, true);
  }
  function onPadMove(e: PointerEvent) { if (dragging) pointerToPad(e, false); }
  function onPadUp() {
    if (!dragging) return;
    dragging = false;
    fineActive = false;
    if (recording && gesturePoints.length > 4) {
      recording = false;
      loopPlaying = true;
      gesturePlayIdx = 0;
      startAnimLoop();
      stageBridge.notify(`LOOP XY GRAVADO (${gesturePoints.length} pontos)`, 'purple');
    }
  }

  function randomizeNow() {
    if (!slots.length) return;
    onBatchChange(slots.map((s) => ({
      key: s.key,
      value: denormOf(s, 0.14 + Math.random() * 0.72),
    })));
  }

  function resetAllToDefault() {
    if (!slots.length) return;
    onBatchChange(slots.map((s) => ({
      key: s.key,
      value: typeof s.defaultVal === 'number' ? s.defaultVal : denormOf(s, 0.5),
    })));
  }

  function animTick(now: number) {
    if (!loopPlaying && !lfoOn) { rafId = 0; return; }
    const dt = Math.min(0.1, Math.max(0.005, (now - (lastTick || now)) / 1000));
    lastTick = now;
    if (loopPlaying && gesturePoints.length > 1) {
      gesturePlayIdx = (gesturePlayIdx + 1) % gesturePoints.length;
      const pt = gesturePoints[gesturePlayIdx];
      applyPadPosition(pt.x, pt.y);
    } else if (lfoOn) {
      lfoPhase += dt * lfoRate * Math.PI * 2;
      const nx = 0.5 + Math.cos(lfoPhase) * lfoDepth;
      const ny = 0.5 + Math.sin(lfoPhase * 0.73) * lfoDepth;
      applyPadPosition(nx, ny);
    }
    rafId = requestAnimationFrame(animTick);
  }

  function startAnimLoop() {
    if (!rafId) {
      lastTick = performance.now();
      rafId = requestAnimationFrame(animTick);
    }
  }

  function toggleRecord() {
    if (loopPlaying) { loopPlaying = false; recording = false; return; }
    recording = !recording;
    if (recording) {
      lfoOn = false;
      gesturePoints = [];
      stageBridge.notify('ARRASTE NO XY PAD PARA GRAVAR UM LOOP', 'red');
    }
  }

  function toggleLfo() {
    lfoOn = !lfoOn;
    if (lfoOn) {
      loopPlaying = false;
      recording = false;
      if (padMode === 'abcd' && !hasAnyCorner) generateFourCorners();
      startAnimLoop();
    }
  }

  onDestroy(() => {
    if (rafId) cancelAnimationFrame(rafId);
  });
</script>

{#if slots.length === 0}
  <div class="st-muted" style="padding:10px; text-align:center;">
    Nenhum parâmetro modulável nesta camada para o XY Morph Pad.
  </div>
{:else}
  <div class="xym-wrap">
    <div class="mq-row" style="justify-content:space-between; gap:5px;">
      <div class="mq-row" style="gap:4px;">
        <button type="button" class="mq-btn mini {padMode === 'abcd' ? 'purple-active' : ''}" onclick={() => (padMode = 'abcd')}>A·B·C·D Morph</button>
        <button type="button" class="mq-btn mini {padMode === 'xy' ? 'gold-active' : ''}" onclick={() => (padMode = 'xy')}>X / Y Direto</button>
      </div>
      <div class="mq-row" style="gap:4px;">
        {#if fineActive}
          <span class="st-mono" style="font-size:8.5px; color:var(--gold); border:1px solid var(--gold); padding:1px 4px;">0.1×</span>
        {/if}
        <button type="button" class="mq-btn mini {recording ? 'danger' : loopPlaying ? 'gold-active' : ''}" onclick={toggleRecord}>
          {recording ? '● Gravando…' : loopPlaying ? '■ Loop ON' : '● Loop'}
        </button>
        {#if gesturePoints.length > 1}
          <button type="button" class="mq-btn mini" onclick={() => { gesturePoints = []; loopPlaying = false; recording = false; }} title="Limpar trilha gravada">×</button>
        {/if}
        <button type="button" class="mq-btn mini {lfoOn ? 'pvw-active' : ''}" onclick={toggleLfo}>~ LFO</button>
      </div>
    </div>

    {#if padMode === 'xy'}
      <div class="xym-xy-picks">
        <label class="xym-pick">
          <span class="st-mono" style="color:var(--gold);">EIXO X</span>
          <select class="mq-select" bind:value={xTargetKey}>
            {#each slots as s (s.key)}
              <option value={s.key}>{s.label}</option>
            {/each}
          </select>
        </label>
        <label class="xym-pick">
          <span class="st-mono" style="color:var(--blue);">EIXO Y</span>
          <select class="mq-select" bind:value={yTargetKey}>
            {#each slots as s (s.key)}
              <option value={s.key}>{s.label}</option>
            {/each}
          </select>
        </label>
      </div>
    {/if}

    <!-- Interactive 2D Morph Pad -->
    <!-- svelte-ignore a11y_no_static_element_interactions -->
    <div
      bind:this={padEl}
      class="xym-pad {fineActive ? 'is-fine' : ''}"
      onpointerdown={onPadDown}
      onpointermove={onPadMove}
      onpointerup={onPadUp}
      onpointercancel={onPadUp}
      ondblclick={() => applyPadPosition(0.5, 0.5)}
      title="Arraste para morfar · Shift + arraste = ajuste fino 0.1× · Duplo clique = centro"
    >
      {#if gesturePolyline}
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" style="position:absolute; inset:0; width:100%; height:100%; pointer-events:none; z-index:1;">
          <polyline
            points={gesturePolyline}
            fill="none"
            stroke="var(--gold)"
            stroke-width="1.4"
            stroke-opacity={loopPlaying ? '0.85' : '0.45'}
            vector-effect="non-scaling-stroke"
          />
        </svg>
      {/if}
      {#if padMode === 'abcd'}
        <span class="xym-corner tl {Object.keys(corners.A).length ? 'saved' : ''}">A {weights.A}%</span>
        <span class="xym-corner tr {Object.keys(corners.B).length ? 'saved' : ''}">B {weights.B}%</span>
        <span class="xym-corner bl {Object.keys(corners.C).length ? 'saved' : ''}">C {weights.C}%</span>
        <span class="xym-corner br {Object.keys(corners.D).length ? 'saved' : ''}">D {weights.D}%</span>
      {:else}
        <span class="xym-corner tl">X {Math.round(padX * 100)}%</span>
        <span class="xym-corner bl">Y {Math.round((1 - padY) * 100)}%</span>
      {/if}
      <div class="xym-cross-h" style="top:{(padY * 100).toFixed(1)}%;"></div>
      <div class="xym-cross-v" style="left:{(padX * 100).toFixed(1)}%;"></div>
      <div class="xym-puck" style="left:{(padX * 100).toFixed(1)}%; top:{(padY * 100).toFixed(1)}%;"></div>
    </div>

    {#if padMode === 'abcd'}
      <div class="xym-corners-grid">
        {#each ['A', 'B', 'C', 'D'] as cid (cid)}
          {@const cKey = cid as 'A' | 'B' | 'C' | 'D'}
          <div class="xym-corner-ctrl">
            <button type="button" class="mq-btn mini" style="flex:1;" onclick={() => jumpToCorner(cKey)}>
              {cid} · {weights[cKey]}%
            </button>
            <button
              type="button"
              class="mq-btn mini {Object.keys(corners[cKey]).length ? 'purple-active' : ''}"
              onclick={() => saveCorner(cKey)}
              title="Salvar estado atual dos {slots.length} parâmetros no canto {cid}"
            >Salvar</button>
          </div>
        {/each}
      </div>
      <div class="mq-row" style="gap:5px;">
        <button type="button" class="mq-btn mini gold-active" style="flex:1;" onclick={generateFourCorners}>
          Gerar 4 Cantos (A·B·C·D)
        </button>
        <button type="button" class="mq-btn mini" onclick={randomizeNow} title="Sortear parâmetros">Rand</button>
        <button type="button" class="mq-btn mini" onclick={resetAllToDefault} title="Restaurar padrões">Reset</button>
      </div>
    {:else}
      <div class="mq-row" style="gap:5px;">
        <button type="button" class="mq-btn mini" style="flex:1;" onclick={randomizeNow}>Sortear</button>
        <button type="button" class="mq-btn mini" style="flex:1;" onclick={resetAllToDefault}>Resetar</button>
      </div>
    {/if}

    {#if lfoOn}
      <div class="insp-box" style="gap:5px;">
        <div class="mq-param-row" style="grid-template-columns:80px 1fr 44px;">
          <span class="st-mono" style="font-size:10px; color:var(--blue);">VEL. LFO</span>
          <input type="range" class="st-range" min="0.05" max="2.0" step="0.05" bind:value={lfoRate} />
          <span class="st-mono" style="text-align:right;">{lfoRate.toFixed(2)} Hz</span>
        </div>
        <div class="mq-param-row" style="grid-template-columns:80px 1fr 44px;">
          <span class="st-mono" style="font-size:10px; color:var(--blue);">AMPLITUDE</span>
          <input type="range" class="st-range" min="0.05" max="0.5" step="0.02" bind:value={lfoDepth} />
          <span class="st-mono" style="text-align:right;">{Math.round(lfoDepth * 200)}%</span>
        </div>
      </div>
    {/if}
  </div>
{/if}

<style>
  .xym-wrap {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .xym-xy-picks {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 6px;
  }
  .xym-pick {
    display: flex;
    flex-direction: column;
    gap: 3px;
    font-size: 9.5px;
  }
  .xym-pad {
    position: relative;
    width: 100%;
    height: 196px;
    border-radius: 2px;
    background:
      linear-gradient(to right, rgba(237, 231, 220, 0.04) 1px, transparent 1px) 0 0 / 25% 100%,
      linear-gradient(to bottom, rgba(237, 231, 220, 0.04) 1px, transparent 1px) 0 0 / 100% 25%,
      var(--void);
    border: 1px solid var(--line-strong);
    cursor: crosshair;
    user-select: none;
    touch-action: none;
    overflow: hidden;
  }
  .xym-corner {
    position: absolute;
    font-family: var(--mono);
    font-size: 9.5px;
    font-weight: 700;
    color: var(--dim);
    pointer-events: none;
    padding: 4px 6px;
  }
  .xym-corner.saved { color: var(--gold); }
  .xym-corner.tl { top: 2px; left: 2px; }
  .xym-corner.tr { top: 2px; right: 2px; }
  .xym-corner.bl { bottom: 2px; left: 2px; }
  .xym-corner.br { bottom: 2px; right: 2px; }
  .xym-cross-h {
    position: absolute;
    left: 0; right: 0; height: 1px;
    background: rgba(242, 236, 226, 0.18);
    pointer-events: none;
  }
  .xym-cross-v {
    position: absolute;
    top: 0; bottom: 0; width: 1px;
    background: rgba(242, 236, 226, 0.18);
    pointer-events: none;
  }
  .xym-puck {
    position: absolute;
    width: 12px;
    height: 12px;
    margin: -6px 0 0 -6px;
    border-radius: 1px;
    background: var(--gold);
    border: 1.5px solid var(--ink);
    pointer-events: none;
  }
  .xym-corners-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 5px;
  }
  .xym-corner-ctrl {
    display: flex;
    gap: 3px;
  }
</style>
