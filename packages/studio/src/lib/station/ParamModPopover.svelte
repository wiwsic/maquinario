<script lang="ts">
  import { stageBridge } from '$lib/apofenia/bridge.svelte';

  const AUDIO_SOURCES = [
    { id: 'fft0', short: 'SUB',  label: 'Sub / Bumbo' },
    { id: 'fft1', short: 'BAIX', label: 'Baixo' },
    { id: 'fft2', short: 'MID',  label: 'Médios / Guit.' },
    { id: 'fft3', short: 'AGUD', label: 'Agudos / Tecl.' },
    { id: 'fft4', short: 'VOZ',  label: 'Voz / Brilho' },
    { id: 'rms',  short: 'RMS',  label: 'Energia (RMS)' },
    { id: 'beat', short: 'BEAT', label: 'Batida (Kick)' },
    { id: 'left', short: 'L',    label: 'Canal L' },
    { id: 'right',short: 'R',    label: 'Canal R' },
  ];

  const RHYTHM_SOURCES = [
    { id: 'bpm_pulse',   short: 'BPM',  label: 'Pulso BPM' },
    { id: 'bpm_quarter', short: '1/4',  label: 'Onda 1/4' },
    { id: 'bpm_half',    short: '1/2',  label: 'Onda 1/2' },
    { id: 'lfo_sin',     short: 'LFO',  label: 'LFO Seno' },
    { id: 'lfo_tri',     short: 'TRI',  label: 'LFO Tri' },
  ];

  const ML_SOURCES = [
    { id: 'ml_motion',    short: 'MOV',    label: 'Movimento Cam' },
    { id: 'ml_body',      short: 'CORPO',  label: 'Presença Corpo' },
    { id: 'ml_spread',    short: 'BRAÇOS', label: 'Abertura Pose' },
    { id: 'ml_pinch_l',   short: 'PINCH1', label: 'Pinça Mão 1' },
    { id: 'ml_pinch_r',   short: 'PINCH2', label: 'Pinça Mão 2' },
    { id: 'ml_hand_dist', short: 'MÃOS',   label: 'Dist. 2 Mãos' },
    { id: 'ml_mouth',     short: 'BOCA',   label: 'Boca / Grito' },
    { id: 'ml_blink',     short: 'PISCAR', label: 'Piscada Olhos' },
  ];

  const CURVES = [
    { id: 'linear', label: 'Linear' },
    { id: 'exp',    label: 'Picos (x²)' },
    { id: 'sqrt',   label: 'Sensível (√)' },
    { id: 'gate',   label: 'Gate (0/1)' },
  ];

  let {
    targetKey,
    targetLabel,
    ltNodeId = '',
    ltScope = 'scene',
    mod = null,
    onClose,
  }: {
    targetKey: string;
    targetLabel: string;
    ltNodeId?: string;
    ltScope?: 'scene' | 'master';
    mod: { source: string; amount: number; smooth: number; gain?: number; floor?: number; curve: string; lfoHz?: number; norm?: number; liveValue?: number | null } | null;
    onClose: () => void;
  } = $props();

  let st = $derived(stageBridge.state);
  let audioEnabled = $derived(Boolean(st?.audio?.enabled && !st?.audio?.muted));
  let curSource = $derived(mod?.source || 'off');
  let curAmount = $derived(typeof mod?.amount === 'number' ? mod.amount : 0.55);
  let curSmooth = $derived(typeof mod?.smooth === 'number' ? mod.smooth : 0.38);
  let curGain = $derived(typeof mod?.gain === 'number' ? mod.gain : 1.0);
  let curFloor = $derived(typeof mod?.floor === 'number' ? mod.floor : 0.06);
  let curCurve = $derived(mod?.curve || 'linear');
  let curLfoHz = $derived(typeof mod?.lfoHz === 'number' ? mod.lfoHz : 0.5);
  let liveNorm = $derived(typeof mod?.norm === 'number' ? Math.max(0, Math.min(1, mod.norm)) : 0);
  let liveVal = $derived(typeof mod?.liveValue === 'number' ? mod.liveValue : null);
  let isAudioSource = $derived(AUDIO_SOURCES.some((a) => a.id === curSource));

  function selectSource(src: string) {
    const extra = ltNodeId ? { ltNodeId, ltScope } : {};
    if (src === 'off') {
      stageBridge.send('setParamMod', { key: targetKey, source: 'off', ...extra });
      return;
    }
    const isFresh = curSource === 'off';
    const nextIsAudio = AUDIO_SOURCES.some((a) => a.id === src);
    stageBridge.send('setParamMod', {
      key: targetKey,
      source: src,
      amount: isFresh ? 0.55 : curAmount,
      smooth: curSmooth,
      gain: isFresh ? 1.0 : curGain,
      floor: isFresh ? (nextIsAudio ? 0.06 : 0) : curFloor,
      curve: curCurve,
      lfoHz: curLfoHz,
      autoPolarity: isFresh,
      ...extra,
    });
  }

  function patchMod(patch: Record<string, any>) {
    if (curSource === 'off') return;
    const extra = ltNodeId ? { ltNodeId, ltScope } : {};
    stageBridge.send('setParamMod', {
      key: targetKey,
      source: curSource,
      amount: curAmount,
      smooth: curSmooth,
      gain: curGain,
      floor: curFloor,
      curve: curCurve,
      lfoHz: curLfoHz,
      ...extra,
      ...patch,
    });
  }
</script>

<!-- svelte-ignore a11y_click_events_have_key_events a11y_no_static_element_interactions -->
<div class="mod-backdrop" role="presentation" onclick={onClose}>
  <div class="mod-dialog" role="dialog" tabindex="-1" aria-label="Reagir ao Som: {targetLabel}" onclick={(e) => e.stopPropagation()}>
    <div class="mod-hdr">
      <div>
        <div class="mod-eyebrow">Conexão de Modulação · Som &amp; Ritmo</div>
        <div class="mod-title">{targetLabel}</div>
      </div>
      <button type="button" class="st-btn mini-x" onclick={onClose} aria-label="Fechar">✕</button>
    </div>

    {#if !audioEnabled}
      <div class="mod-audio-warn">
        <span>Microfone / Mesa de som desligado.</span>
        <button
          type="button"
          class="st-btn primary"
          style="padding:4px 9px; font-size:11.5px;"
          onclick={() => stageBridge.enableAudioWithPermission()}
        >🎤 Ligar Áudio</button>
      </div>
    {/if}

    <div class="mod-sec">
      <div class="mod-sec-lbl">Fonte de Som (Áudio em tempo real)</div>
      <div class="mod-chip-grid">
        {#each AUDIO_SOURCES as s}
          <button
            type="button"
            class="mod-chip {curSource === s.id ? 'active' : ''}"
            onclick={() => selectSource(s.id)}
          >
            <span class="mc-tag">{s.short}</span>
            <span>{s.label}</span>
          </button>
        {/each}
      </div>
    </div>

    <div class="mod-sec">
      <div class="mod-sec-lbl">Ritmo &amp; LFO</div>
      <div class="mod-chip-grid">
        {#each RHYTHM_SOURCES as s}
          <button
            type="button"
            class="mod-chip {curSource === s.id ? 'active' : ''}"
            onclick={() => selectSource(s.id)}
          >
            <span class="mc-tag">{s.short}</span>
            <span>{s.label}</span>
          </button>
        {/each}
      </div>
    </div>

    <div class="mod-sec">
      <div class="mod-sec-lbl">Visão / Machine Learning (Câmera ao Vivo)</div>
      <div class="mod-chip-grid">
        {#each ML_SOURCES as s}
          <button
            type="button"
            class="mod-chip {curSource === s.id ? 'active' : ''}"
            onclick={() => selectSource(s.id)}
          >
            <span class="mc-tag">{s.short}</span>
            <span>{s.label}</span>
          </button>
        {/each}
      </div>
    </div>

    {#if curSource !== 'off'}
      <div class="mod-tune">
        <div class="mod-live-row">
          <span class="st-muted">Sinal ao vivo</span>
          <div class="mod-meter-bg">
            <div class="mod-meter-fill" style="width:{Math.round(liveNorm * 100)}%"></div>
          </div>
          <span class="st-mono st-muted" style="width:36px;text-align:right">{Math.round(liveNorm * 100)}%</span>
          {#if liveVal !== null}
            <span class="st-mono" style="font-size:10.5px;color:var(--gold);min-width:42px;text-align:right" title="Valor ao vivo aplicado no efeito">→ {liveVal.toFixed(2)}</span>
          {/if}
        </div>

        <div class="mod-slider-row">
          <span class="mod-sl-lbl">Influência</span>
          <input
            type="range"
            class="st-range"
            min="-1"
            max="1"
            step="0.02"
            value={curAmount}
            oninput={(e) => patchMod({ amount: parseFloat((e.currentTarget as HTMLInputElement).value) })}
          />
          <span class="st-mono mod-sl-val">{curAmount >= 0 ? '+' : ''}{Math.round(curAmount * 100)}%</span>
        </div>

        {#if isAudioSource}
          <div class="mod-slider-row">
            <span class="mod-sl-lbl" title="Sensibilidade de entrada só para este parâmetro">Sensib.</span>
            <input
              type="range"
              class="st-range"
              min="0.2"
              max="3.0"
              step="0.05"
              value={curGain}
              oninput={(e) => patchMod({ gain: parseFloat((e.currentTarget as HTMLInputElement).value) })}
            />
            <span class="st-mono mod-sl-val">{curGain.toFixed(2)}×</span>
          </div>

          <div class="mod-slider-row">
            <span class="mod-sl-lbl" title="Corta ruído baixo abaixo deste piso só neste parâmetro">Piso</span>
            <input
              type="range"
              class="st-range"
              min="0"
              max="0.6"
              step="0.02"
              value={curFloor}
              oninput={(e) => patchMod({ floor: parseFloat((e.currentTarget as HTMLInputElement).value) })}
            />
            <span class="st-mono mod-sl-val">{Math.round(curFloor * 100)}%</span>
          </div>
        {/if}

        <div class="mod-slider-row">
          <span class="mod-sl-lbl">Suavidade</span>
          <input
            type="range"
            class="st-range"
            min="0"
            max="0.92"
            step="0.02"
            value={curSmooth}
            oninput={(e) => patchMod({ smooth: parseFloat((e.currentTarget as HTMLInputElement).value) })}
          />
          <span class="st-mono mod-sl-val">{Math.round(curSmooth * 100)}%</span>
        </div>

        {#if curSource.startsWith('lfo_')}
          <div class="mod-slider-row">
            <span class="mod-sl-lbl">Velocidade</span>
            <input
              type="range"
              class="st-range"
              min="0.05"
              max="4"
              step="0.05"
              value={curLfoHz}
              oninput={(e) => patchMod({ lfoHz: parseFloat((e.currentTarget as HTMLInputElement).value) })}
            />
            <span class="st-mono mod-sl-val">{curLfoHz.toFixed(2)} Hz</span>
          </div>
        {/if}

        <div class="mod-curve-row">
          {#each CURVES as cv}
            <button
              type="button"
              class="mod-curve-btn {curCurve === cv.id ? 'active' : ''}"
              onclick={() => patchMod({ curve: cv.id })}
            >{cv.label}</button>
          {/each}
        </div>
      </div>
    {/if}

    <div class="mod-foot">
      <button
        type="button"
        class="st-btn danger"
        disabled={curSource === 'off'}
        onclick={() => selectSource('off')}
      >Desconectar (Manual)</button>
      <button type="button" class="st-btn primary" onclick={onClose}>Concluir</button>
    </div>
  </div>
</div>

<style>
  .mod-backdrop {
    position: fixed;
    inset: 0;
    z-index: 9800;
    background: rgba(18, 16, 14, 0.72);
    backdrop-filter: blur(5px);
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 16px;
  }
  .mod-dialog {
    width: min(440px, 95vw);
    max-height: 90vh;
    overflow-y: auto;
    background: var(--panel);
    color: var(--ink);
    border: 1px solid var(--gold);
    border-radius: 12px;
    box-shadow: var(--shadow-lg);
    padding: 15px 16px;
    display: flex;
    flex-direction: column;
    gap: 12px;
  }
  .mod-hdr {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    gap: 10px;
    border-bottom: 1px solid var(--line);
    padding-bottom: 9px;
  }
  .mod-eyebrow {
    font-family: var(--mono);
    font-size: 10px;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: var(--gold);
  }
  .mod-title {
    font-family: var(--serif);
    font-size: 22px;
    line-height: 1.1;
    color: var(--ink);
  }
  .mod-audio-warn {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding: 8px 10px;
    border-radius: 7px;
    background: var(--accent-bg);
    border: 1px solid rgba(217, 98, 76, 0.45);
    font-size: 12px;
    color: var(--ink);
  }
  .mod-sec { display: flex; flex-direction: column; gap: 6px; }
  .mod-sec-lbl {
    font-family: var(--mono);
    font-size: 10px;
    text-transform: uppercase;
    letter-spacing: 0.08em;
    color: var(--dim);
  }
  .mod-chip-grid {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 5px;
  }
  .mod-chip {
    appearance: none;
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 1px;
    padding: 6px 8px;
    border-radius: 6px;
    background: var(--card);
    border: 1px solid var(--line);
    color: var(--ink);
    font-family: var(--sans);
    font-size: 11.5px;
    text-align: left;
    cursor: pointer;
    transition: all 100ms ease;
  }
  .mod-chip:hover { border-color: var(--line-strong); background: var(--card-hi); }
  .mod-chip.active {
    background: var(--gold-bg);
    border-color: var(--gold);
    color: var(--ink);
    font-weight: 600;
  }
  .mc-tag {
    font-family: var(--mono);
    font-size: 9.5px;
    font-weight: 700;
    color: var(--gold);
  }
  .mod-tune {
    background: var(--void);
    border: 1px solid var(--line);
    border-radius: 8px;
    padding: 10px;
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .mod-live-row { display: flex; align-items: center; gap: 8px; }
  .mod-meter-bg {
    flex: 1;
    height: 7px;
    border-radius: 99px;
    background: var(--panel);
    border: 1px solid var(--line);
    overflow: hidden;
  }
  .mod-meter-fill {
    height: 100%;
    border-radius: 99px;
    background: linear-gradient(90deg, var(--blue), var(--gold), var(--accent));
    transition: width 50ms linear;
  }
  .mod-slider-row {
    display: grid;
    grid-template-columns: 74px 1fr 52px;
    gap: 8px;
    align-items: center;
  }
  .mod-sl-lbl { font-size: 12px; color: var(--muted); }
  .mod-sl-val { font-size: 11px; text-align: right; color: var(--ink); }
  .mod-curve-row {
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: 5px;
  }
  .mod-curve-btn {
    appearance: none;
    border: 1px solid var(--line);
    background: var(--card);
    color: var(--muted);
    font-family: var(--sans);
    font-size: 11px;
    padding: 5px 4px;
    border-radius: 5px;
    cursor: pointer;
  }
  .mod-curve-btn.active {
    background: var(--gold-bg);
    border-color: var(--gold);
    color: var(--gold);
    font-weight: 600;
  }
  .mod-foot {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 8px;
    padding-top: 6px;
    border-top: 1px solid var(--line);
  }
  .mini-x { padding: 3px 8px; }
</style>
