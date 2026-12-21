<script lang="ts">
  // ═══════════════════════════════════════════════════════════════════════════
  // VirtualMidiPad.svelte — Virtual MIDI Auto-Map + XY Morph Pad (X/Y & A·B·C·D)
  //
  // Recupera 100% da riqueza do Apofenia:
  //   1. Auto-detecta TODOS os `_cc(N)` de scripts Hydra legados (CHAOS1..4,
  //      ENTIDADE, NEON1, TRIANGLES1, SIGNAL1, Película, Acervo WiW) e `cc(N)`
  //      de p5.js, agrupados em FFT/REATIVIDADE, SYNTH/COR e TRANSFORM, com
  //      botões `⚡ Ativar Script` / `↺ Zerar`!
  //   2. Expõe simultaneamente Variáveis da Cena (`vj.param`) + Post-FX ativo!
  //   3. XY Morph Pad (X/Y & 4 Cantos A·B·C·D + Gerar 4 Cantos + ● Loop + ~ LFO)
  //      atuando isoladamente no Deck em edição (A ou B)!
  // ═══════════════════════════════════════════════════════════════════════════
  import { onDestroy } from 'svelte';
  import { stageBridge } from '$lib/apofenia/bridge.svelte';

  let st = $derived(stageBridge.state);
  let editTarget = $derived<'A' | 'B'>(st?.editTarget === 'B' ? 'B' : 'A');
  let activeDeck = $derived(editTarget === 'B' ? st?.deckB : st?.deckA);
  let scriptCCs = $derived<any[]>(activeDeck?.scriptCCs || []);
  let sceneParams = $derived<any[]>(activeDeck?.sceneParams || []);
  let fxParams = $derived<any[]>(activeDeck?.fxParams || []);

  interface AutoSlot {
    cc: number;
    kind: 'scriptCC' | 'scene' | 'fx';
    group: string;
    key: string;
    label: string;
    min: number;
    max: number;
    value: number;
    norm: number;
  }

  let autoSlots = $derived.by<AutoSlot[]>(() => {
    const out: AutoSlot[] = [];
    // 1. Legacy Hydra `_cc(N)` & p5 `cc(N)` (CHAOS1..4, ENTIDADE, Película, etc.)
    for (const sc of scriptCCs) {
      out.push({
        cc: sc.cc,
        kind: 'scriptCC',
        group: sc.group || 'SCRIPT',
        key: `cc:${sc.cc}`,
        label: sc.label || `CC ${sc.cc}`,
        min: 0,
        max: 127,
        value: sc.value127 ?? 0,
        norm: Math.max(0, Math.min(1, Number(sc.norm ?? 0))),
      });
    }
    // 2. Declarative `vj.param(...)` Scene Variables (always visible even with Post-FX!)
    let spCc = 16;
    for (const sp of sceneParams) {
      const span = Math.max(0.0001, (sp.max ?? 1) - (sp.min ?? 0));
      out.push({
        cc: spCc++,
        kind: 'scene',
        group: 'CENA',
        key: sp.key,
        label: sp.label || sp.name || sp.key,
        min: sp.min ?? 0,
        max: sp.max ?? 1,
        value: sp.value ?? 0,
        norm: Math.max(0, Math.min(1, ((sp.value ?? 0) - (sp.min ?? 0)) / span)),
      });
    }
    // 3. Active Post-FX uniforms
    let fxCc = 48;
    for (const fp of fxParams.slice(0, 12)) {
      const span = Math.max(0.0001, (fp.max ?? 1) - (fp.min ?? 0));
      out.push({
        cc: fxCc++,
        kind: 'fx',
        group: 'POST-FX',
        key: fp.key,
        label: fp.label || fp.key,
        min: fp.min ?? 0,
        max: fp.max ?? 1,
        value: fp.value ?? 0,
        norm: Math.max(0, Math.min(1, ((fp.value ?? 0) - (fp.min ?? 0)) / span)),
      });
    }
    return out;
  });

  // Group slots nicely for clean scanning (FFT / SYNTH / TRANSFORM / CENA / POST-FX)
  let groupedSlots = $derived.by(() => {
    const map = new Map<string, AutoSlot[]>();
    for (const s of autoSlots) {
      if (!map.has(s.group)) map.set(s.group, []);
      map.get(s.group)!.push(s);
    }
    return Array.from(map.entries());
  });

  // XY Morph Pad State
  let padMode = $state<'xy' | 'abcd'>('abcd');
  let padX = $state(0.5);
  let padY = $state(0.5);
  let dragging = $state(false);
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
  let lfoRate = $state(0.35);
  let lfoDepth = $state(0.35);
  let lfoPhase = 0;
  let rafId = 0;
  let lastTick = 0;
  let padEl = $state<HTMLDivElement | null>(null);

  $effect(() => {
    if (autoSlots.length > 0 && !autoSlots.some((s) => s.key === xTargetKey)) {
      xTargetKey = autoSlots[0].key;
    }
    if (autoSlots.length > 1 && !autoSlots.some((s) => s.key === yTargetKey)) {
      yTargetKey = autoSlots[1].key;
    } else if (autoSlots.length === 1 && !yTargetKey) {
      yTargetKey = autoSlots[0].key;
    }
  });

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

  function applySlotNorm(slot: AutoSlot, norm01: number) {
    const n = Math.max(0, Math.min(1, norm01));
    if (slot.kind === 'scriptCC') {
      stageBridge.send('scriptCCSet', { deck: editTarget, cc: slot.cc, value: Math.round(n * 127) });
      return;
    }
    const v = slot.min + n * (slot.max - slot.min);
    if (slot.kind === 'scene') {
      stageBridge.send('setSceneParam', { deck: editTarget, key: slot.key, value: v });
    } else {
      stageBridge.send('setFxParam', { deck: editTarget, key: slot.key, value: v });
    }
    stageBridge.send('virtualMidiCC', { deck: editTarget, cc: slot.cc, value: Math.round(n * 127) });
  }

  function saveCorner(id: 'A' | 'B' | 'C' | 'D') {
    const snap: Record<string, number> = {};
    for (const s of autoSlots) snap[s.key] = s.norm;
    corners = { ...corners, [id]: snap };
    stageBridge.notify(`CANTO ${id} SALVO (${Object.keys(snap).length} controles · Deck ${editTarget})`, 'purple');
  }

  function generateFourCorners() {
    if (!autoSlots.length) return;
    const mk = (seedBias: number) => {
      const snap: Record<string, number> = {};
      autoSlots.forEach((s, i) => {
        snap[s.key] = Math.max(0.06, Math.min(0.94, Math.random() * 0.78 + seedBias * 0.14 + (i % 2) * 0.04));
      });
      return snap;
    };
    corners = { A: mk(0), B: mk(0.5), C: mk(0.8), D: mk(1.0) };
    applyPadPosition(padX, padY);
    stageBridge.notify(`4 CANTOS A·B·C·D GERADOS NO DECK ${editTarget}!`, 'purple');
  }

  function applyPadPosition(nx: number, ny: number) {
    padX = Math.max(0, Math.min(1, nx));
    padY = Math.max(0, Math.min(1, ny));
    if (padMode === 'xy') {
      const sx = autoSlots.find((s) => s.key === xTargetKey);
      const sy = autoSlots.find((s) => s.key === yTargetKey);
      if (sx) applySlotNorm(sx, padX);
      if (sy && sy.key !== sx?.key) applySlotNorm(sy, 1 - padY);
      return;
    }
    const hasAny = Object.keys(corners.A).length || Object.keys(corners.B).length || Object.keys(corners.C).length || Object.keys(corners.D).length;
    if (!hasAny) return;
    const wA = (1 - padX) * (1 - padY);
    const wB = padX * (1 - padY);
    const wC = (1 - padX) * padY;
    const wD = padX * padY;
    const batch: any[] = [];
    for (const s of autoSlots) {
      const vA = corners.A[s.key] ?? s.norm;
      const vB = corners.B[s.key] ?? s.norm;
      const vC = corners.C[s.key] ?? s.norm;
      const vD = corners.D[s.key] ?? s.norm;
      const interp = Math.max(0, Math.min(1, vA * wA + vB * wB + vC * wC + vD * wD));
      batch.push({ deck: editTarget, cc: s.cc, value: Math.round(interp * 127), targetKey: s.key });
    }
    if (batch.length) stageBridge.send('virtualMidiBatch', batch);
  }

  function jumpToCorner(id: 'A' | 'B' | 'C' | 'D') {
    const coords: Record<'A' | 'B' | 'C' | 'D', [number, number]> = {
      A: [0, 0], B: [1, 0], C: [0, 1], D: [1, 1],
    };
    const [tx, ty] = coords[id];
    applyPadPosition(tx, ty);
  }

  function pointerToPad(e: PointerEvent) {
    if (!padEl) return;
    const rect = padEl.getBoundingClientRect();
    const nx = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
    const ny = Math.max(0, Math.min(1, (e.clientY - rect.top) / Math.max(1, rect.height)));
    applyPadPosition(nx, ny);
    if (recording) gesturePoints = [...gesturePoints.slice(-240), { x: nx, y: ny }];
  }

  function onPadDown(e: PointerEvent) {
    dragging = true;
    loopPlaying = false;
    (e.currentTarget as HTMLElement)?.setPointerCapture?.(e.pointerId);
    if (recording) gesturePoints = [];
    pointerToPad(e);
  }
  function onPadMove(e: PointerEvent) { if (dragging) pointerToPad(e); }
  function onPadUp() {
    if (!dragging) return;
    dragging = false;
    if (recording && gesturePoints.length > 4) {
      recording = false;
      loopPlaying = true;
      gesturePlayIdx = 0;
      startAnimLoop();
    }
  }

  function randomizeAll() {
    if (!autoSlots.length) return;
    const batch = autoSlots.map((s) => ({
      deck: editTarget,
      cc: s.cc,
      value: Math.round((0.12 + Math.random() * 0.76) * 127),
      targetKey: s.key,
    }));
    stageBridge.send('virtualMidiBatch', batch);
  }

  function resetAll() {
    if (scriptCCs.length > 0) stageBridge.send('scriptCCReset', { deck: editTarget });
    stageBridge.send('resetFxParams', { deck: editTarget });
  }

  function tickAnim(now: number) {
    if (!loopPlaying && !lfoOn) { rafId = 0; return; }
    rafId = requestAnimationFrame(tickAnim);
    const dt = lastTick ? Math.min(100, now - lastTick) : 16;
    lastTick = now;
    if (loopPlaying && gesturePoints.length > 2) {
      const pt = gesturePoints[gesturePlayIdx % gesturePoints.length];
      gesturePlayIdx = (gesturePlayIdx + 1) % gesturePoints.length;
      applyPadPosition(pt.x, pt.y);
    } else if (lfoOn) {
      lfoPhase += (dt / 1000) * lfoRate * Math.PI * 2;
      applyPadPosition(0.5 + Math.sin(lfoPhase) * lfoDepth, 0.5 + Math.cos(lfoPhase * 0.7) * lfoDepth);
    }
  }
  function startAnimLoop() { if (!rafId) { lastTick = performance.now(); rafId = requestAnimationFrame(tickAnim); } }
  function toggleLfo() { lfoOn = !lfoOn; if (lfoOn) startAnimLoop(); }
  function toggleLoop() {
    if (recording) { recording = false; if (gesturePoints.length > 4) { loopPlaying = true; startAnimLoop(); } return; }
    if (loopPlaying) { loopPlaying = false; return; }
    recording = true; gesturePoints = [];
    stageBridge.notify('DESENHE NO PAD PARA GRAVAR UM LOOP!', 'purple');
  }

  onDestroy(() => { if (rafId) cancelAnimationFrame(rafId); });
</script>

<div class="vm-wrap">
  <div class="vm-head">
    <div class="vm-title-row">
      <span class="vm-badge {editTarget === 'B' ? 'is-b' : ''}">DECK {editTarget} · {autoSlots.length} CC</span>
      {#if scriptCCs.length > 0}
        <button
          type="button"
          class="st-btn mini-btn active"
          onclick={() => stageBridge.send('scriptCCWake', { deck: editTarget })}
          title="Desperta todos os controles _cc() deste script com valores musicais"
        >⚡ Ativar Script ({scriptCCs.length})</button>
      {/if}
      <button type="button" class="st-btn mini-btn" onclick={randomizeAll}>🎲 Rand</button>
      <button type="button" class="st-btn mini-btn" onclick={resetAll}>↺ Reset</button>
    </div>
    <div class="vm-mode-tabs">
      <button type="button" class="st-btn mini-btn {padMode === 'xy' ? 'active' : ''}" onclick={() => (padMode = 'xy')}>X/Y</button>
      <button type="button" class="st-btn mini-btn {padMode === 'abcd' ? 'active' : ''}" onclick={() => (padMode = 'abcd')}>A·B·C·D</button>
    </div>
  </div>

  <div class="vm-grid">
    <!-- Left: Grouped Auto-Mapped Faders (Legacy _cc() + Cena + Post-FX juntos!) -->
    <div class="vm-groups-col">
      {#if groupedSlots.length === 0}
        <div class="vm-empty">Carregue uma cena Hydra/p5/Physarum ou ative um Post-FX para auto-mapear os controles.</div>
      {:else}
        {#each groupedSlots as [grpName, items] (grpName)}
          <div class="vm-grp-block">
            <div class="vm-grp-hdr">{grpName} ({items.length})</div>
            <div class="vm-faders">
              {#each items as slot (slot.key)}
                <div class="vm-fader-card">
                  <div class="vm-fader-top">
                    <span class="vm-cc {slot.kind === 'scriptCC' ? 'is-legacy' : slot.kind === 'scene' ? 'is-scene' : 'is-fx'}">CC{slot.cc}</span>
                    <button
                      type="button"
                      class="vm-learn-mini"
                      onclick={() => stageBridge.send('midiLearnStart', { targetKey: slot.key, label: slot.label })}
                      title="Mapear no controlador MIDI Hardware"
                    >+CC</button>
                  </div>
                  <input
                    type="range"
                    class="st-range vm-slider"
                    min="0"
                    max="1"
                    step="0.005"
                    value={slot.norm}
                    oninput={(e) => applySlotNorm(slot, Number((e.currentTarget as HTMLInputElement).value))}
                  />
                  <div class="vm-fader-lbl" title={slot.label}>{slot.label}</div>
                  <div class="vm-fader-val">
                    {slot.kind === 'scriptCC' ? `${Math.round(slot.norm * 100)}% (${slot.value})` : slot.value.toFixed(2)}
                  </div>
                </div>
              {/each}
            </div>
          </div>
        {/each}
      {/if}
    </div>

    <!-- Right: XY Morph Pad -->
    <div class="vm-pad-col">
      <div class="vm-pad-bar">
        <button type="button" class="st-btn mini-btn {recording ? 'danger on' : loopPlaying ? 'active' : ''}" onclick={toggleLoop}>
          {recording ? '● Gravando…' : loopPlaying ? '⏸ Loop ON' : '● Loop'}
        </button>
        <button type="button" class="st-btn mini-btn {lfoOn ? 'active' : ''}" onclick={toggleLfo}>~ LFO</button>
        {#if gesturePoints.length > 0}
          <button type="button" class="st-btn mini-btn" onclick={() => { loopPlaying = false; gesturePoints = []; }}>✕</button>
        {/if}
      </div>

      <!-- svelte-ignore a11y_no_static_element_interactions -->
      <div
        bind:this={padEl}
        class="vm-pad"
        onpointerdown={onPadDown}
        onpointermove={onPadMove}
        onpointerup={onPadUp}
        onpointercancel={onPadUp}
      >
        {#if padMode === 'abcd'}
          <span class="vm-corner tl">A {weights.A}%</span>
          <span class="vm-corner tr">B {weights.B}%</span>
          <span class="vm-corner bl">C {weights.C}%</span>
          <span class="vm-corner br">D {weights.D}%</span>
        {/if}
        <svg class="vm-trail-svg" viewBox="0 0 100 100" preserveAspectRatio="none">
          {#if gesturePoints.length > 1}
            <polyline
              fill="none"
              stroke="rgba(176, 138, 247, 0.72)"
              stroke-width="1.3"
              stroke-dasharray="2 2"
              points={gesturePoints.map((p) => `${(p.x * 100).toFixed(1)},${(p.y * 100).toFixed(1)}`).join(' ')}
            />
          {/if}
        </svg>
        <div class="vm-cross-h" style="top:{padY * 100}%"></div>
        <div class="vm-cross-v" style="left:{padX * 100}%"></div>
        <div class="vm-puck" style="left:{padX * 100}%; top:{padY * 100}%"></div>
      </div>

      {#if padMode === 'xy'}
        <div class="vm-xy-assign">
          <select class="st-select" bind:value={xTargetKey}>
            {#each autoSlots as s (s.key)}
              <option value={s.key}>X: {s.label}</option>
            {/each}
          </select>
          <select class="st-select" bind:value={yTargetKey}>
            {#each autoSlots as s (s.key)}
              <option value={s.key}>Y: {s.label}</option>
            {/each}
          </select>
        </div>
      {:else}
        <div class="vm-corners-row">
          {#each ['A', 'B', 'C', 'D'] as cid (cid)}
            {@const cKey = cid as 'A' | 'B' | 'C' | 'D'}
            {@const hasSnap = Object.keys(corners[cKey]).length > 0}
            <div class="vm-c-btn-group">
              <button type="button" class="st-btn mini-btn {hasSnap ? 'active' : ''}" onclick={() => (hasSnap ? jumpToCorner(cKey) : saveCorner(cKey))}>
                {cid} {weights[cKey]}%
              </button>
              <button type="button" class="st-btn mini-btn vm-c-rec" onclick={() => saveCorner(cKey)} title="Gravar canto {cid}">●</button>
            </div>
          {/each}
        </div>
        <button type="button" class="st-btn mini-btn vm-gen-btn" onclick={generateFourCorners}>
          ✦ Gerar 4 Cantos (A·B·C·D)
        </button>
      {/if}

      {#if lfoOn}
        <div class="vm-lfo-row">
          <span class="st-muted">Rate</span>
          <input type="range" class="st-range" min="0.05" max="2" step="0.05" bind:value={lfoRate} style="flex:1" />
          <span class="st-muted">Depth</span>
          <input type="range" class="st-range" min="0.05" max="0.49" step="0.02" bind:value={lfoDepth} style="flex:1" />
        </div>
      {/if}
    </div>
  </div>
</div>

<style>
  .vm-wrap { display: flex; flex-direction: column; gap: 8px; }
  .vm-head { display: flex; align-items: center; justify-content: space-between; gap: 6px; flex-wrap: wrap; }
  .vm-title-row, .vm-mode-tabs { display: flex; align-items: center; gap: 4px; flex-wrap: wrap; }
  .vm-badge {
    font-family: var(--mono); font-size: 10px; font-weight: 700; padding: 3px 7px; border-radius: 4px;
    background: var(--red-bg); color: var(--red); border: 1px solid rgba(217,98,76,0.45);
  }
  .vm-badge.is-b { background: var(--blue-bg); color: var(--blue); border-color: rgba(120,156,245,0.45); }
  .vm-grid { display: grid; grid-template-columns: 1fr 210px; gap: 10px; align-items: start; }
  @media (max-width: 980px) { .vm-grid { grid-template-columns: 1fr; } }
  .vm-groups-col { display: flex; flex-direction: column; gap: 8px; max-height: 290px; overflow-y: auto; padding-right: 3px; }
  .vm-grp-block { display: flex; flex-direction: column; gap: 4px; }
  .vm-grp-hdr {
    font-family: var(--mono); font-size: 9.5px; font-weight: 700; letter-spacing: 0.06em;
    color: var(--gold); text-transform: uppercase; border-bottom: 1px solid var(--line); padding-bottom: 2px;
  }
  .vm-faders { display: grid; grid-template-columns: repeat(auto-fill, minmax(112px, 1fr)); gap: 5px; }
  .vm-empty { color: var(--muted); font-size: 11px; padding: 12px 6px; text-align: center; }
  .vm-fader-card {
    display: flex; flex-direction: column; gap: 2px; padding: 5px 6px; border-radius: 6px;
    background: var(--void); border: 1px solid var(--line);
  }
  .vm-fader-top { display: flex; align-items: center; justify-content: space-between; gap: 4px; }
  .vm-cc { font-family: var(--mono); font-size: 9.5px; font-weight: 700; padding: 1px 4px; border-radius: 3px; }
  .vm-cc.is-legacy { background: var(--gold-bg); color: var(--gold); }
  .vm-cc.is-scene { background: var(--blue-bg); color: var(--blue); }
  .vm-cc.is-fx { background: rgba(165, 139, 227, 0.16); color: var(--purple); }
  .vm-learn-mini {
    background: transparent; border: 1px solid var(--line); border-radius: 3px; color: var(--dim);
    font-family: var(--mono); font-size: 8.5px; padding: 0 3px; cursor: pointer;
  }
  .vm-learn-mini:hover { border-color: var(--purple); color: var(--purple); }
  .vm-slider { width: 100%; }
  .vm-fader-lbl { font-size: 10px; color: var(--ink); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .vm-fader-val { font-family: var(--mono); font-size: 9.5px; color: var(--muted); }
  .vm-pad-col { display: flex; flex-direction: column; gap: 6px; }
  .vm-pad-bar { display: flex; align-items: center; gap: 4px; }
  .vm-pad {
    position: relative; width: 100%; aspect-ratio: 1 / 1; border-radius: 6px;
    background: radial-gradient(circle at 20% 20%, rgba(217,98,76,0.12), transparent 55%),
                radial-gradient(circle at 80% 80%, rgba(120,156,245,0.12), transparent 55%),
                linear-gradient(to right, rgba(242,236,226,0.06) 1px, transparent 1px) 0 0 / 25% 25%,
                linear-gradient(to bottom, rgba(242,236,226,0.06) 1px, transparent 1px) 0 0 / 25% 25%,
                #0d0c0a;
    border: 1px solid var(--line-strong); overflow: hidden; cursor: crosshair; touch-action: none; user-select: none;
  }
  .vm-trail-svg { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; }
  .vm-cross-h { position: absolute; left: 0; right: 0; height: 1px; background: rgba(217,98,76,0.55); pointer-events: none; }
  .vm-cross-v { position: absolute; top: 0; bottom: 0; width: 1px; background: rgba(217,98,76,0.55); pointer-events: none; }
  .vm-puck { position: absolute; width: 12px; height: 12px; margin: -6px 0 0 -6px; border-radius: 3px; background: var(--red); border: 1.5px solid var(--ink); pointer-events: none; }
  .vm-corner { position: absolute; font-family: var(--mono); font-size: 9.5px; font-weight: 700; color: var(--muted); pointer-events: none; padding: 3px 5px; }
  .vm-corner.tl { top: 0; left: 0; }
  .vm-corner.tr { top: 0; right: 0; }
  .vm-corner.bl { bottom: 0; left: 0; }
  .vm-corner.br { bottom: 0; right: 0; }
  .vm-xy-assign { display: grid; grid-template-columns: 1fr 1fr; gap: 4px; }
  .vm-xy-assign .st-select { font-size: 10px; padding: 3px 4px; min-width: 0; }
  .vm-corners-row { display: grid; grid-template-columns: 1fr 1fr; gap: 4px; }
  .vm-c-btn-group { display: flex; gap: 2px; }
  .vm-c-btn-group > button:first-child { flex: 1; font-size: 10px; padding: 3px 5px; }
  .vm-c-rec { padding: 3px 5px !important; font-size: 9px !important; color: var(--red); }
  .vm-gen-btn { width: 100%; background: rgba(165, 139, 227, 0.22); border-color: rgba(165, 139, 227, 0.55); color: var(--ink); font-weight: 700; }
  .vm-lfo-row { display: flex; align-items: center; gap: 6px; font-size: 10px; }
  .mini-btn { padding: 3px 7px; font-size: 10.5px; }
</style>
