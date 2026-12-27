<script lang="ts">
  // Dieter Rams / Vitra Thin-Arc Editorial Rotary Knob (C3) + Click-to-Modulate Audio
  const MOD_SHORT: Record<string, string> = {
    fft0: 'SUB', fft1: 'BAIX', fft2: 'MID', fft3: 'AGUD', fft4: 'VOZ',
    rms: 'RMS', beat: 'BEAT', left: 'L', right: 'R',
    bpm_pulse: 'BPM', bpm_quarter: '1/4', bpm_half: '1/2', lfo_sin: 'LFO', lfo_tri: 'TRI',
  };

  let {
    label,
    value,
    liveValue = null,
    min = 0,
    max = 1,
    step = 0.01,
    defaultVal = 0.5,
    displayValue = '',
    accent = 'var(--accent)',
    midiCC = null,
    mod = null,
    size = 54,
    onchange,
    onToggleMidi,
    onClickLabel,
  }: {
    label: string;
    value: number;
    liveValue?: number | null;
    min?: number;
    max?: number;
    step?: number;
    defaultVal?: number;
    displayValue?: string;
    accent?: string;
    midiCC?: number | null;
    mod?: { source: string; amount: number; norm?: number } | null;
    size?: number;
    onchange: (val: number) => void;
    onToggleMidi?: () => void;
    onClickLabel?: (ev: MouseEvent) => void;
  } = $props();

  const R = 20;
  const C = 2 * Math.PI * R;
  const ARC = C * 0.75; // 270 deg sweep

  let dragging = $state(false);
  let startY = 0;
  let startNorm = 0;

  let norm = $derived.by(() => {
    const span = max - min || 1;
    return Math.max(0, Math.min(1, (value - min) / span));
  });

  let liveNorm = $derived.by(() => {
    if (liveValue === null || !mod?.source || mod.source === 'off') return norm;
    const span = max - min || 1;
    return Math.max(0, Math.min(1, (liveValue - min) / span));
  });

  let hasMod = $derived(Boolean(mod && mod.source && mod.source !== 'off'));
  let modTag = $derived(hasMod ? (MOD_SHORT[mod!.source] || mod!.source.toUpperCase()) : '');
  let angle = $derived(-135 + norm * 270);
  let dash = $derived((norm * ARC).toFixed(1));
  let liveDash = $derived((liveNorm * ARC).toFixed(1));
  let formatted = $derived.by(() => {
    if (displayValue) return displayValue;
    const span = Math.abs(max - min);
    if (span >= 100) return value.toFixed(0);
    if (span >= 10) return value.toFixed(1);
    if (span >= 1) return value.toFixed(2);
    return value.toFixed(3);
  });

  function emitFromNorm(n: number) {
    const clamped = Math.max(0, Math.min(1, n));
    let next = min + clamped * (max - min);
    if (step > 0) {
      next = Math.round((next - min) / step) * step + min;
    }
    next = Math.max(min, Math.min(max, next));
    onchange(next);
  }

  function onPointerDown(e: PointerEvent) {
    e.preventDefault();
    dragging = true;
    startY = e.clientY;
    startNorm = norm;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  }

  function onPointerMove(e: PointerEvent) {
    if (!dragging) return;
    const scale = e.shiftKey ? 0.002 : 0.0065;
    emitFromNorm(startNorm + (startY - e.clientY) * scale);
  }

  function onPointerUp() {
    dragging = false;
  }

  function onWheel(e: WheelEvent) {
    e.preventDefault();
    const dir = e.deltaY < 0 ? 1 : -1;
    const delta = e.shiftKey ? 0.01 : 0.04;
    emitFromNorm(norm + dir * delta);
  }
</script>

<div class="knob-cell" class:dragging class:modulated={hasMod}>
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div
    class="knob-dial"
    title="{label}: arraste ↑↓ para ajustar · duplo clique p/ resetar ({defaultVal})"
    onpointerdown={onPointerDown}
    onpointermove={onPointerMove}
    onpointerup={onPointerUp}
    onpointercancel={onPointerUp}
    ondblclick={() => onchange(defaultVal)}
    onwheel={onWheel}
  >
    <svg width={size} height={size} viewBox="0 0 54 54" aria-hidden="true">
      <circle cx="27" cy="27" r={R + 3} fill="var(--void)" stroke={hasMod ? 'var(--gold)' : 'var(--line)'} stroke-width="1" />
      <circle
        cx="27"
        cy="27"
        r={R}
        fill="none"
        stroke="var(--line-strong)"
        stroke-width="2"
        stroke-dasharray="{ARC.toFixed(1)} {C.toFixed(1)}"
        stroke-linecap="round"
        transform="rotate(135 27 27)"
      />
      {#if hasMod}
        <circle
          cx="27"
          cy="27"
          r={R}
          fill="none"
          stroke="var(--gold)"
          stroke-opacity="0.55"
          stroke-width="4"
          stroke-dasharray="{liveDash} {C.toFixed(1)}"
          stroke-linecap="round"
          transform="rotate(135 27 27)"
        />
      {/if}
      <circle
        cx="27"
        cy="27"
        r={R}
        fill="none"
        stroke={accent}
        stroke-width="2.5"
        stroke-dasharray="{dash} {C.toFixed(1)}"
        stroke-linecap="round"
        transform="rotate(135 27 27)"
      />
      <line
        x1="27"
        y1="27"
        x2="27"
        y2="11"
        stroke="var(--ink)"
        stroke-width="1.8"
        stroke-linecap="round"
        transform="rotate({angle.toFixed(1)} 27 27)"
      />
      <circle cx="27" cy="27" r="2.1" fill="var(--ink)" />
    </svg>
  </div>

  {#if onClickLabel}
    <button
      type="button"
      class="knob-lbl clickable {hasMod ? 'has-mod' : ''}"
      onclick={onClickLabel}
      title="Clique no nome para conectar «{label}» ao Som"
    >
      <span class="k-name">{label}</span>
      {#if hasMod}
        <span class="k-mod-badge">🔊 {modTag}</span>
      {/if}
    </button>
  {:else}
    <div class="knob-lbl" title={label}>{label}</div>
  {/if}

  <div class="knob-foot">
    <span class="knob-val">{formatted}</span>
    {#if onToggleMidi}
      <button
        type="button"
        class="knob-cc {midiCC !== null ? 'bound' : ''}"
        onclick={onToggleMidi}
        title={midiCC !== null ? `Vinculado ao CC${midiCC} — clique p/ desvincular` : 'Vincular a um CC livre no Virtual MIDI'}
      >{midiCC !== null ? `CC${midiCC}` : '+CC'}</button>
    {/if}
  </div>
</div>

<style>
  .knob-cell {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 3px;
    padding: 7px 5px;
    background: var(--card);
    border: 1px solid var(--line);
    border-radius: 8px;
    transition: border-color 120ms ease;
    min-width: 0;
  }
  .knob-cell:hover,
  .knob-cell.dragging,
  .knob-cell.modulated {
    border-color: var(--gold);
  }
  .knob-dial {
    cursor: ns-resize;
    user-select: none;
    touch-action: none;
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .knob-lbl {
    font-family: var(--sans);
    font-size: 11px;
    font-weight: 500;
    color: var(--ink);
    max-width: 100%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    background: transparent;
    border: 0;
    padding: 1px 4px;
    border-radius: 4px;
    display: inline-flex;
    align-items: center;
    gap: 4px;
  }
  .knob-lbl.clickable {
    cursor: pointer;
    text-decoration: underline dotted var(--line-strong);
    text-underline-offset: 2px;
  }
  .knob-lbl.clickable:hover {
    background: var(--gold-bg);
    color: var(--gold);
    text-decoration-color: var(--gold);
  }
  .knob-lbl.has-mod {
    color: var(--gold);
    background: var(--gold-bg);
    text-decoration: none;
    font-weight: 600;
  }
  .k-name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .k-mod-badge {
    font-family: var(--mono);
    font-size: 8.5px;
    font-weight: 700;
    color: var(--gold);
    flex-shrink: 0;
  }
  .knob-foot {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 4px;
  }
  .knob-val {
    font-family: var(--mono);
    font-size: 10.5px;
    color: var(--muted);
    font-variant-numeric: tabular-nums;
  }
  .knob-cc {
    appearance: none;
    border: 1px solid var(--line);
    background: var(--void);
    color: var(--dim);
    font-family: var(--mono);
    font-size: 9px;
    padding: 1px 5px;
    border-radius: 4px;
    cursor: pointer;
  }
  .knob-cc:hover {
    border-color: var(--gold);
    color: var(--ink);
  }
  .knob-cc.bound {
    background: var(--gold-bg);
    border-color: var(--gold);
    color: var(--gold);
    font-weight: 600;
  }
</style>
