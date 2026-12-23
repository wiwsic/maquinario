<script lang="ts">
  // ═══════════════════════════════════════════════════════════════════════════
  // packages/studio/src/lib/station/ParamModPopover.svelte
  //
  // Estúdio de Calibração de Modulação (Áudio · LFO Sin/Cos/Tri/Saw/Pulso · BPM · ML):
  //   - Osciloscópio SVG ao vivo (sinal bruto + linha de Piso + saída suavizada).
  //   - Barra visual da faixa real do parâmetro (`min .. max`, janela ativa e agulha viva).
  //   - Dois modos: `± Relativo à Base` (com presets Sutil/Suave/Musical/Forte + Bipolar)
  //     e `[De → Até] Faixa Exata` (valores reais digitáveis, zero chute!).
  //   - Inputs numéricos precisos + sliders finos em TODOS os controles (Influência 0.5%,
  //     Sensibilidade 0.05×..3.0×, Piso 0..85%, Suavidade 0..98%, LFO Hz 0.01..8Hz + Fase°).
  // ═══════════════════════════════════════════════════════════════════════════
  import { stageBridge } from '$lib/apofenia/bridge.svelte';

  const AUDIO_SOURCES = [
    { id: 'fft0',  short: 'SUB',  label: 'Sub / Bumbo' },
    { id: 'fft1',  short: 'BAIX', label: 'Baixo' },
    { id: 'fft2',  short: 'MID',  label: 'Médios / Guit.' },
    { id: 'fft3',  short: 'AGUD', label: 'Agudos / Tecl.' },
    { id: 'fft4',  short: 'VOZ',  label: 'Voz / Brilho' },
    { id: 'rms',   short: 'RMS',  label: 'Energia (RMS)' },
    { id: 'beat',  short: 'BEAT', label: 'Batida (Kick)' },
    { id: 'left',  short: 'L',    label: 'Canal L' },
    { id: 'right', short: 'R',    label: 'Canal R' },
  ];

  const LFO_SOURCES = [
    { id: 'lfo_sin',   short: 'SIN', label: 'LFO Seno' },
    { id: 'lfo_cos',   short: 'COS', label: 'LFO Cosseno' },
    { id: 'lfo_tri',   short: 'TRI', label: 'LFO Triângulo' },
    { id: 'lfo_saw',   short: 'SAW', label: 'LFO Rampa' },
    { id: 'lfo_pulse', short: 'SQ',  label: 'LFO Pulso' },
  ];

  const BPM_SOURCES = [
    { id: 'bpm_pulse',   short: 'BPM', label: 'Pulso 1/4' },
    { id: 'bpm_quarter', short: '1/4', label: 'Onda 1/4' },
    { id: 'bpm_half',    short: '1/2', label: 'Onda 1/2' },
    { id: 'bpm_bar',     short: '4/4', label: 'Compasso' },
  ];

  const ML_SOURCES = [
    { id: 'ml_motion',    short: 'MOV',    label: 'Movimento Cam', model: null },
    { id: 'ml_body',      short: 'CORPO',  label: 'Presença Corpo', model: 'seg' },
    { id: 'ml_spread',    short: 'BRAÇOS', label: 'Abertura Pose', model: 'pose' },
    { id: 'ml_pinch_l',   short: 'PINCH1', label: 'Pinça Mão 1', model: 'hand' },
    { id: 'ml_pinch_r',   short: 'PINCH2', label: 'Pinça Mão 2', model: 'hand' },
    { id: 'ml_hand_dist', short: 'MÃOS',   label: 'Dist. 2 Mãos', model: 'hand' },
    { id: 'ml_mouth',     short: 'BOCA',   label: 'Boca / Grito', model: 'face' },
    { id: 'ml_blink',     short: 'PISCAR', label: 'Piscada Olhos', model: 'face' },
  ];

  const CURVES = [
    { id: 'linear', label: 'Linear',   path: 'M2 14 L18 2' },
    { id: 'exp',    label: 'Picos x²', path: 'M2 14 Q14 14 18 2' },
    { id: 'sqrt',   label: 'Sens. √',  path: 'M2 14 Q4 2 18 2' },
    { id: 'scurve', label: 'S-Curve',  path: 'M2 14 C9 14 11 2 18 2' },
    { id: 'gate',   label: 'Gate',     path: 'M2 14 H9 V2 H18' },
  ];

  const AMOUNT_PRESETS = [
    { label: 'Sutil +8%',   val: 0.08 },
    { label: 'Suave +18%',  val: 0.18 },
    { label: 'Musical +35%',val: 0.35 },
    { label: 'Forte +65%',  val: 0.65 },
    { label: 'Inv -20%',    val: -0.20 },
  ];

  const LFO_PERIODS = [
    { label: '16s',   hz: 1 / 16 },
    { label: '8s',    hz: 0.125 },
    { label: '4s',    hz: 0.25 },
    { label: '2s',    hz: 0.5 },
    { label: '1s',    hz: 1.0 },
    { label: '0.5s',  hz: 2.0 },
    { label: '0.25s', hz: 4.0 },
  ];

  interface ModConfig {
    source: string;
    mode?: 'relative' | 'range';
    bipolar?: boolean;
    amount: number;
    rangeMin?: number | null;
    rangeMax?: number | null;
    smooth: number;
    gain?: number;
    floor?: number;
    curve: string;
    lfoHz?: number;
    lfoPhase?: number;
    rawNorm?: number;
    norm?: number;
    liveValue?: number | null;
  }

  let {
    targetKey,
    targetLabel,
    ltNodeId = '',
    ltScope = 'scene',
    paramMeta = null,
    mod = null,
    onClose,
  }: {
    targetKey: string;
    targetLabel: string;
    ltNodeId?: string;
    ltScope?: 'scene' | 'master';
    paramMeta?: { min: number; max: number; step?: number; value: number } | null;
    mod: ModConfig | null;
    onClose: () => void;
  } = $props();

  let st = $derived(stageBridge.state);
  let audioEnabled = $derived(Boolean(st?.audio?.enabled && !st?.audio?.muted));

  let curSource   = $derived(mod?.source || 'off');
  let curMode     = $derived<'relative' | 'range'>(mod?.mode === 'range' ? 'range' : 'relative');
  let curBipolar  = $derived(Boolean(mod?.bipolar));
  let curAmount   = $derived(typeof mod?.amount === 'number' ? mod.amount : 0.20);
  let curSmooth   = $derived(typeof mod?.smooth === 'number' ? mod.smooth : 0.45);
  let curGain     = $derived(typeof mod?.gain === 'number' ? mod.gain : 0.85);
  let curFloor    = $derived(typeof mod?.floor === 'number' ? mod.floor : 0.08);
  let curCurve    = $derived(mod?.curve || 'linear');
  let curLfoHz    = $derived(typeof mod?.lfoHz === 'number' ? mod.lfoHz : 0.35);
  let curLfoPhase = $derived(typeof mod?.lfoPhase === 'number' ? mod.lfoPhase : 0);
  let liveRaw     = $derived(typeof mod?.rawNorm === 'number' ? Math.max(0, Math.min(1, mod.rawNorm)) : (typeof mod?.norm === 'number' ? Math.max(0, Math.min(1, mod.norm)) : 0));
  let liveNorm    = $derived(typeof mod?.norm === 'number' ? Math.max(0, Math.min(1, mod.norm)) : 0);
  let liveVal     = $derived(typeof mod?.liveValue === 'number' ? mod.liveValue : null);

  let isAudioSource = $derived(AUDIO_SOURCES.some((a) => a.id === curSource));
  let isLfoSource   = $derived(curSource.startsWith('lfo_'));
  let isMlSource    = $derived(curSource.startsWith('ml_'));
  let mlSensor      = $derived(st?.visionML?.sensor || { active: false, starting: false, status: 'off', deviceId: '', deviceLabel: 'Desligada', sharingStageCam: false, usingDedicated: false, monitorMode: 'off' });
  let mlModels      = $derived<Record<string, string>>(st?.visionML?.models || {});
  let mlSignals     = $derived<Record<string, number>>(st?.visionML?.signals || {});
  let camDevices    = $derived<any[]>(st?.camera?.devices || []);
  let curMlSpec     = $derived(ML_SOURCES.find((m) => m.id === curSource) || null);
  let curMlModelSt  = $derived(curMlSpec?.model ? (mlModels[curMlSpec.model] || 'idle') : 'cv');

  // Parameter real physical bounds
  let pMin  = $derived(paramMeta && Number.isFinite(paramMeta.min) ? paramMeta.min : 0);
  let pMax  = $derived(paramMeta && Number.isFinite(paramMeta.max) && paramMeta.max > pMin ? paramMeta.max : 1);
  let pSpan = $derived(Math.max(1e-6, pMax - pMin));
  let pStep = $derived(paramMeta?.step && paramMeta.step > 0 ? paramMeta.step : Number((pSpan / 100).toPrecision(2)));
  let pBase = $derived(paramMeta && Number.isFinite(paramMeta.value) ? paramMeta.value : pMin + pSpan * 0.5);

  let curRangeMin = $derived(
    typeof mod?.rangeMin === 'number' && Number.isFinite(mod.rangeMin)
      ? mod.rangeMin
      : Math.max(pMin, Number((pBase - pSpan * 0.12).toFixed(3)))
  );
  let curRangeMax = $derived(
    typeof mod?.rangeMax === 'number' && Number.isFinite(mod.rangeMax)
      ? mod.rangeMax
      : Math.min(pMax, Number((pBase + pSpan * 0.18).toFixed(3)))
  );

  // Source group tab (auto-follows currently active source on open)
  let srcTab = $state<'audio' | 'lfo' | 'ml'>('audio');
  let didInitTab = false;
  $effect(() => {
    if (!didInitTab && curSource !== 'off') {
      didInitTab = true;
      if (curSource.startsWith('lfo_') || curSource.startsWith('bpm_')) srcTab = 'lfo';
      else if (curSource.startsWith('ml_')) srcTab = 'ml';
      else srcTab = 'audio';
    }
  });

  // ─── ML Diagnostic HUD Preview (ONLY while this box is open!) ────────────
  type HudMode = 'off' | 'box' | 'proj-mini' | 'proj-full';
  let hudMode = $state<HudMode>('box');
  let hudCamOpacity = $state<number>(0.55);
  let hudCanvasEl = $state<HTMLCanvasElement | null>(null);

  let activeHudSignal = $derived(curSource.startsWith('ml_') ? curSource : 'ml_motion');

  // Sync HUD state to stage ONLY while on ML tab, and ALWAYS turn off on unmount!
  $effect(() => {
    const effectiveMode: HudMode = srcTab === 'ml' ? hudMode : 'off';
    stageBridge.send('visionHudSet', {
      mode: effectiveMode,
      signalId: activeHudSignal,
      camOpacity: hudCamOpacity,
      targetLabel,
    });
    return () => {
      stageBridge.send('visionHudSet', { mode: 'off' });
    };
  });

  // In-box live HUD canvas loop (~24fps, zero cost when mode !== 'box')
  $effect(() => {
    if (srcTab !== 'ml' || hudMode !== 'box' || !hudCanvasEl) return;
    const canvas = hudCanvasEl;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const drawOnce = () => {
      const mq = (window as any).__MAQUINARIO__;
      const srcHud = mq?.stage?.renderVisionHudForBox?.();
      if (srcHud) {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(srcHud, 0, 0, canvas.width, canvas.height);
      }
    };
    drawOnce();
    const timer = setInterval(drawOnce, 42);
    return () => clearInterval(timer);
  });

  // Live SVG Oscilloscope ring buffer (72 samples)
  const SCOPE_N = 72;
  let rawHistory = $state<number[]>(new Array(SCOPE_N).fill(0));
  let outHistory = $state<number[]>(new Array(SCOPE_N).fill(0));

  $effect(() => {
    if (curSource === 'off') return;
    const id = setInterval(() => {
      rawHistory = [...rawHistory.slice(1), liveRaw];
      outHistory = [...outHistory.slice(1), liveNorm];
    }, 55);
    return () => clearInterval(id);
  });

  function polyPoints(arr: number[], w = 360, h = 68, pad = 4): string {
    const innerH = h - pad * 2;
    return arr
      .map((v, i) => {
        const x = (i / Math.max(1, arr.length - 1)) * w;
        const y = pad + (1 - Math.max(0, Math.min(1, v))) * innerH;
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');
  }

  let rawPath = $derived(polyPoints(rawHistory));
  let outPath = $derived(polyPoints(outHistory));
  let floorY  = $derived(4 + (1 - Math.max(0, Math.min(1, curFloor))) * 60);

  // Real parameter sweep visualization ([sweepLo .. sweepHi] within [pMin .. pMax])
  let sweepBounds = $derived.by(() => {
    let loVal = pBase;
    let hiVal = pBase;
    if (curMode === 'range') {
      loVal = Math.max(pMin, Math.min(pMax, curRangeMin));
      hiVal = Math.max(pMin, Math.min(pMax, curRangeMax));
    } else if (curBipolar) {
      loVal = Math.max(pMin, Math.min(pMax, pBase - curAmount * pSpan));
      hiVal = Math.max(pMin, Math.min(pMax, pBase + curAmount * pSpan));
    } else {
      loVal = pBase;
      hiVal = Math.max(pMin, Math.min(pMax, pBase + curAmount * pSpan));
    }
    const minV = Math.min(loVal, hiVal);
    const maxV = Math.max(loVal, hiVal);
    const toPct = (v: number) => Math.max(0, Math.min(100, ((v - pMin) / pSpan) * 100));
    const curLive = liveVal !== null ? liveVal : (loVal + liveNorm * (hiVal - loVal));
    return {
      minV,
      maxV,
      startPct: toPct(minV),
      widthPct: Math.max(1, toPct(maxV) - toPct(minV)),
      basePct: toPct(pBase),
      livePct: toPct(curLive),
      curLive,
    };
  });

  function fmtNum(v: number): string {
    if (Math.abs(v) >= 100) return v.toFixed(0);
    if (Math.abs(v) >= 10) return v.toFixed(1);
    return v.toFixed(2);
  }

  function buildPayload(overrides: Record<string, any> = {}) {
    const extra = ltNodeId ? { ltNodeId, ltScope } : {};
    return {
      key: targetKey,
      source: curSource,
      mode: curMode,
      bipolar: curBipolar,
      amount: curAmount,
      rangeMin: curMode === 'range' ? curRangeMin : mod?.rangeMin ?? null,
      rangeMax: curMode === 'range' ? curRangeMax : mod?.rangeMax ?? null,
      smooth: curSmooth,
      gain: curGain,
      floor: curFloor,
      curve: curCurve,
      lfoHz: curLfoHz,
      lfoPhase: curLfoPhase,
      ...extra,
      ...overrides,
    };
  }

  function selectSource(src: string) {
    const extra = ltNodeId ? { ltNodeId, ltScope } : {};
    if (src === 'off') {
      stageBridge.send('setParamMod', { key: targetKey, source: 'off', ...extra });
      return;
    }
    const isFresh = curSource === 'off';
    const nextIsAudio = AUDIO_SOURCES.some((a) => a.id === src);
    const nextIsLfo = src.startsWith('lfo_') || src.startsWith('bpm_');
    const switchedToLfo = nextIsLfo && !curSource.startsWith('lfo_') && !curSource.startsWith('bpm_');
    const switchedToAudio = nextIsAudio && !AUDIO_SOURCES.some((a) => a.id === curSource);
    stageBridge.send(
      'setParamMod',
      buildPayload({
        source: src,
        amount: isFresh ? (nextIsLfo ? 0.20 : 0.22) : curAmount,
        bipolar: isFresh ? nextIsLfo : curBipolar,
        smooth: isFresh || switchedToLfo ? (nextIsLfo ? 0.04 : 0.48) : (switchedToAudio ? 0.45 : curSmooth),
        gain: isFresh || switchedToAudio ? (nextIsAudio ? 0.85 : 1.0) : (nextIsLfo ? 1.0 : curGain),
        floor: isFresh || switchedToAudio ? (nextIsAudio ? 0.08 : 0) : (nextIsLfo ? 0 : curFloor),
        lfoHz: isFresh ? 0.25 : curLfoHz,
      })
    );
  }

  function patchMod(patch: Record<string, any>) {
    if (curSource === 'off') return;
    stageBridge.send('setParamMod', buildPayload(patch));
  }

  function switchMode(nextMode: 'relative' | 'range') {
    if (nextMode === 'range') {
      patchMod({
        mode: 'range',
        rangeMin: Number(sweepBounds.minV.toFixed(3)),
        rangeMax: Number(sweepBounds.maxV.toFixed(3)),
      });
    } else {
      patchMod({ mode: 'relative' });
    }
  }

  function clamp(v: number, lo: number, hi: number): number {
    return Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : lo;
  }
</script>

<svelte:window onkeydown={(e) => { if (e.key === 'Escape') { e.preventDefault(); onClose(); } }} />

<!-- svelte-ignore a11y_click_events_have_key_events a11y_no_static_element_interactions -->
<div class="mod-backdrop" role="presentation" onclick={onClose}>
  <div class="mod-dialog" role="dialog" tabindex="-1" aria-label="Calibrar Modulação: {targetLabel}" onclick={(e) => e.stopPropagation()}>
    <!-- ═══ HEADER ══════════════════════════════════════════════════════════ -->
    <div class="mod-hdr">
      <div>
        <div class="mod-eyebrow">⚡ Calibração de Modulação · Som, LFO &amp; Visão ML</div>
        <div class="mod-title">
          {targetLabel}
          <span class="mod-bounds st-mono">[{fmtNum(pMin)} .. {fmtNum(pMax)}]</span>
        </div>
      </div>
      <button type="button" class="st-btn mini-x" onclick={onClose} aria-label="Fechar">✕</button>
    </div>

    {#if !audioEnabled && srcTab === 'audio'}
      <div class="mod-audio-warn">
        <span>Microfone / Mesa de som desligado.</span>
        <button
          type="button"
          class="st-btn primary"
          style="padding:4px 9px; font-size:11px;"
          onclick={() => stageBridge.send('audioToggle')}
        >🎙 Ligar Áudio</button>
      </div>
    {/if}

    <!-- ═══ SOURCE PICKER (3 ABAS LIMPAS: ÁUDIO · LFO & BPM · ML) ══════════ -->
    <div class="mod-src-tabs">
      <button type="button" class="mod-tab {srcTab === 'audio' ? 'active' : ''}" onclick={() => (srcTab = 'audio')}>
        🎙 Áudio (9)
      </button>
      <button type="button" class="mod-tab {srcTab === 'lfo' ? 'active' : ''}" onclick={() => (srcTab = 'lfo')}>
        ∿ LFO &amp; BPM (9)
      </button>
      <button type="button" class="mod-tab {srcTab === 'ml' ? 'active' : ''}" onclick={() => (srcTab = 'ml')}>
        🧠 Visão ML (8)
      </button>
    </div>

    {#if srcTab === 'audio'}
      <div class="mod-chip-grid">
        {#each AUDIO_SOURCES as s (s.id)}
          <button type="button" class="mod-chip {curSource === s.id ? 'active' : ''}" onclick={() => selectSource(s.id)}>
            <span class="mc-tag">{s.short}</span>
            <span>{s.label}</span>
          </button>
        {/each}
      </div>
    {:else if srcTab === 'lfo'}
      <div class="mod-sec-lbl">Osciladores LFO (Hz + Fase°)</div>
      <div class="mod-chip-grid cols-5">
        {#each LFO_SOURCES as s (s.id)}
          <button type="button" class="mod-chip {curSource === s.id ? 'active' : ''}" onclick={() => selectSource(s.id)}>
            <span class="mc-tag">{s.short}</span>
            <span>{s.label.replace('LFO ', '')}</span>
          </button>
        {/each}
      </div>
      <div class="mod-sec-lbl">Sincronizado ao BPM ({Math.round(st?.bpm || 120)} BPM)</div>
      <div class="mod-chip-grid cols-4">
        {#each BPM_SOURCES as s (s.id)}
          <button type="button" class="mod-chip {curSource === s.id ? 'active' : ''}" onclick={() => selectSource(s.id)}>
            <span class="mc-tag">{s.short}</span>
            <span>{s.label}</span>
          </button>
        {/each}
      </div>
    {:else}
      <!-- Unified Sensor Camera Control Bar (reuses stage camera OR picks a 2nd dedicated cam!) -->
      <div class="ml-sensor-bar {mlSensor.active ? 'is-live' : ''}">
        <div class="ml-sensor-top">
          <div class="ml-sensor-status">
            <span class="st-mono" style="font-size:10.5px; color:{mlSensor.active ? 'var(--blue)' : 'var(--red)'}; font-weight:700;">
              {mlSensor.active
                ? (mlSensor.usingDedicated ? '● 2ª Câmera Sensor' : '● Sensor ML (Compartilhada)')
                : (mlSensor.starting ? '⏳ Abrindo Câmera…' : '○ Câmera Sensor OFF')}
            </span>
            {#if curMlSpec}
              <span class="ml-model-pill {curMlModelSt === 'ok' || curMlModelSt === 'cv' ? 'ok' : curMlModelSt === 'err' ? 'err' : ''}">
                {#if curMlModelSt === 'cv'}
                  CV 60fps · ● Instantâneo
                {:else if curMlModelSt === 'ok'}
                  {curMlSpec.model?.toUpperCase()}: ● Pronto
                {:else if curMlModelSt === 'loading'}
                  {curMlSpec.model?.toUpperCase()}: ⏳ Baixando…
                {:else if curMlModelSt === 'err'}
                  {curMlSpec.model?.toUpperCase()}: ✕ Erro rede
                {:else}
                  {curMlSpec.model?.toUpperCase()}: ○ Sob demanda
                {/if}
              </span>
            {/if}
          </div>
          <div class="ml-sensor-btns">
            {#if curMlModelSt === 'err'}
              <button type="button" class="st-btn mini-x" onclick={() => stageBridge.send('visionMLRetryModels')}>↻ Tentar</button>
            {/if}
            <button
              type="button"
              class="st-btn mini-x {st?.visionML?.boostLight ? 'primary' : ''}"
              onclick={() => stageBridge.send('visionMLSetBoost', !st?.visionML?.boostLight)}
              title="Clareia a câmera antes da IA em palcos escuros"
            >☀️ Luz</button>
            {#if !mlSensor.active}
              <button type="button" class="st-btn primary mini-x" onclick={() => stageBridge.send('visionSensorStart', mlSensor.deviceId || '')}>
                📷 Ligar Câmera
              </button>
            {:else}
              <button type="button" class="st-btn mini-x" onclick={() => stageBridge.send('visionSensorStop')}>⏹</button>
            {/if}
          </div>
        </div>
        <div class="ml-sensor-camrow">
          <select
            class="ml-cam-select"
            value={mlSensor.deviceId || ''}
            onchange={(e) => stageBridge.send('visionSensorStart', (e.currentTarget as HTMLSelectElement).value)}
            title="Usa a mesma câmera das camadas sem conflito, ou uma 2ª webcam dedicada só para gestos/rosto"
          >
            <option value="">Mesma Câmera do Palco (Zero Conflito)</option>
            {#each camDevices as cam (cam.deviceId)}
              <option value={cam.deviceId}>2ª Câmera Sensor: {cam.label}</option>
            {/each}
          </select>
          <button
            type="button"
            class="st-btn mini-x"
            onclick={() => stageBridge.send('cameraRefreshDevices')}
            title="Atualizar lista de câmeras"
          >↻</button>
        </div>
      </div>

      <div class="mod-chip-grid cols-4">
        {#each ML_SOURCES as s (s.id)}
          {@const sigV = Math.max(0, Math.min(1, mlSignals[s.id] || 0))}
          {@const mSt = s.model ? (mlModels[s.model] || 'idle') : 'cv'}
          <button type="button" class="mod-chip ml-sig-chip {curSource === s.id ? 'active' : ''}" onclick={() => selectSource(s.id)}>
            <div class="mc-top-row">
              <span class="mc-tag">{s.short}</span>
              <span class="mc-mtag {mSt === 'ok' || mSt === 'cv' ? 'ok' : ''}">{s.model ? s.model.toUpperCase() : 'CV'}</span>
            </div>
            <span>{s.label}</span>
            <div class="mc-bar"><div class="mc-bar-fill" style="width:{Math.round(sigV * 100)}%;"></div></div>
          </button>
        {/each}
      </div>

      <!-- ═══ ML DIAGNOSTIC HUD PREVIEW CONTROLS (ONLY WHILE BOX IS OPEN!) ═══ -->
      <div class="ml-hud-box">
        <div class="ml-hud-hdr">
          <span class="st-mono" style="font-size:9.5px; color:var(--gold); letter-spacing:0.06em;">◎ HUD DE VISUALIZAÇÃO ML</span>
          <div class="ml-hud-modes">
            {#each [
              { id: 'off',       label: 'Sem Preview' },
              { id: 'box',       label: 'Na Box' },
              { id: 'proj-mini', label: 'Mini Proj.' },
              { id: 'proj-full', label: 'Tela Cheia Proj.' },
            ] as hm (hm.id)}
              <button
                type="button"
                class="hud-mode-btn {hudMode === hm.id ? 'active' : ''} {hm.id.startsWith('proj') && hudMode === hm.id ? 'is-proj' : ''}"
                onclick={() => (hudMode = hm.id as HudMode)}
              >{hm.label}</button>
            {/each}
          </div>
        </div>

        {#if hudMode !== 'off'}
          <div class="ml-hud-camrow">
            <span class="st-mono" style="font-size:9.5px; color:var(--muted);">Visib. Câmera</span>
            <input
              type="range"
              class="st-range"
              min="0"
              max="1"
              step="0.02"
              value={hudCamOpacity}
              oninput={(e) => (hudCamOpacity = parseFloat((e.currentTarget as HTMLInputElement).value))}
            />
            <span class="st-mono" style="font-size:10px; color:var(--ink); min-width:34px; text-align:right;">{Math.round(hudCamOpacity * 100)}%</span>
            <div class="hud-quick-op">
              <button type="button" class="mod-mini-pill {hudCamOpacity <= 0.02 ? 'active' : ''}" onclick={() => (hudCamOpacity = 0)}>Só HUD</button>
              <button type="button" class="mod-mini-pill {hudCamOpacity > 0.35 && hudCamOpacity < 0.65 ? 'active' : ''}" onclick={() => (hudCamOpacity = 0.5)}>50%</button>
              <button type="button" class="mod-mini-pill {hudCamOpacity >= 0.95 ? 'active' : ''}" onclick={() => (hudCamOpacity = 1)}>100%</button>
            </div>
          </div>

          {#if hudMode === 'box'}
            <div class="ml-hud-stage">
              <canvas bind:this={hudCanvasEl} width="480" height="270" class="ml-hud-canvas"></canvas>
            </div>
          {:else}
            <div class="ml-hud-proj-note st-mono">
              📡 HUD ativo na projeção ({hudMode === 'proj-mini' ? 'Mini canto inferior direito' : 'Tela cheia'}) · desliga automaticamente ao fechar esta janela.
            </div>
          {/if}
        {/if}
      </div>
    {/if}

    <!-- ═══ LIVE OSCILLOSCOPE + REAL RANGE CALIBRATION ═════════════════════ -->
    {#if curSource !== 'off'}
      <div class="mod-tune">
        <!-- Oscilloscope (Raw vs Floor vs Smoothed Output) -->
        <div class="scope-box">
          <div class="scope-hdr st-mono">
            <span>
              <i class="dot raw"></i> Bruto {Math.round(liveRaw * 100)}%
              <i class="dot out" style="margin-left:8px;"></i> Saída {Math.round(liveNorm * 100)}%
            </span>
            <span style="color:var(--gold); font-weight:700;">
              Valor vivo: {fmtNum(sweepBounds.curLive)}
            </span>
          </div>
          <svg class="scope-svg" viewBox="0 0 360 68" preserveAspectRatio="none" aria-hidden="true">
            <line x1="0" y1="34" x2="360" y2="34" stroke="rgba(242,236,226,0.08)" stroke-width="1" />
            {#if (isAudioSource || isMlSource) && curFloor > 0.005}
              <line x1="0" y1={floorY} x2="360" y2={floorY} stroke="rgba(217,98,76,0.75)" stroke-width="1" stroke-dasharray="4 3" />
            {/if}
            <polyline points={rawPath} fill="none" stroke="rgba(120,156,245,0.55)" stroke-width="1.3" />
            <polyline points={outPath} fill="none" stroke="#dfb06a" stroke-width="2.1" />
          </svg>
        </div>

        <!-- Real Parameter Sweep Bar -->
        <div class="range-vis">
          <div class="range-vis-hdr st-mono">
            <span>{fmtNum(pMin)}</span>
            <span style="color:var(--ink);">
              Faixa ativa: <strong style="color:var(--gold);">{fmtNum(sweepBounds.minV)} → {fmtNum(sweepBounds.maxV)}</strong>
              <span style="color:var(--dim);"> (Base {fmtNum(pBase)})</span>
            </span>
            <span>{fmtNum(pMax)}</span>
          </div>
          <div class="range-bar-track">
            <div class="range-bar-span" style="left:{sweepBounds.startPct}%; width:{sweepBounds.widthPct}%;"></div>
            <div class="range-bar-base" style="left:{sweepBounds.basePct}%;" title="Valor base atual"></div>
            <div class="range-bar-live" style="left:{sweepBounds.livePct}%;" title="Valor ao vivo modulado"></div>
          </div>
        </div>

        <!-- Calibration Mode Switch: Relative (±%) vs Exact Range ([De → Até]) -->
        <div class="mod-mode-bar">
          <button type="button" class="mod-mode-btn {curMode === 'relative' ? 'active' : ''}" onclick={() => switchMode('relative')}>
            ± Relativo à Base
          </button>
          <button type="button" class="mod-mode-btn {curMode === 'range' ? 'active' : ''}" onclick={() => switchMode('range')}>
            [De → Até] Faixa Exata
          </button>
        </div>

        {#if curMode === 'relative'}
          <!-- Quick Musical Presets + Bipolar toggle -->
          <div class="mod-presets-row">
            {#each AMOUNT_PRESETS as pr (pr.label)}
              <button
                type="button"
                class="mod-mini-pill {Math.abs(curAmount - pr.val) < 0.005 ? 'active' : ''}"
                onclick={() => patchMod({ amount: pr.val })}
              >{pr.label}</button>
            {/each}
            <button
              type="button"
              class="mod-mini-pill {curBipolar ? 'active' : ''}"
              onclick={() => patchMod({ bipolar: !curBipolar })}
              title="Oscila tanto ACIMA quanto ABAIXO do valor base (±)"
            >⇄ Bipolar</button>
          </div>

          <div class="mod-num-row">
            <span class="mod-sl-lbl">Influência</span>
            <input
              type="range"
              class="st-range"
              min="-1"
              max="1"
              step="0.005"
              value={curAmount}
              oninput={(e) => patchMod({ amount: parseFloat((e.currentTarget as HTMLInputElement).value) })}
            />
            <div class="mod-num-box">
              <button type="button" class="n-step" onclick={() => patchMod({ amount: clamp(curAmount - 0.01, -1, 1) })}>−</button>
              <input
                type="number"
                class="mod-num-input st-mono"
                min="-100"
                max="100"
                step="1"
                value={Math.round(curAmount * 100)}
                onchange={(e) => patchMod({ amount: clamp(Number((e.currentTarget as HTMLInputElement).value) / 100, -1, 1) })}
              />
              <span class="n-unit">%</span>
              <button type="button" class="n-step" onclick={() => patchMod({ amount: clamp(curAmount + 0.01, -1, 1) })}>+</button>
            </div>
          </div>
        {:else}
          <!-- Exact Real-Unit Range Mode (De -> Até) -->
          <div class="mod-num-row">
            <span class="mod-sl-lbl">Mín (De)</span>
            <input
              type="range"
              class="st-range"
              min={pMin}
              max={pMax}
              step={pStep}
              value={curRangeMin}
              oninput={(e) => patchMod({ mode: 'range', rangeMin: parseFloat((e.currentTarget as HTMLInputElement).value) })}
            />
            <input
              type="number"
              class="mod-num-input wide st-mono"
              min={pMin}
              max={pMax}
              step={pStep}
              value={Number(curRangeMin.toFixed(3))}
              onchange={(e) => patchMod({ mode: 'range', rangeMin: clamp(Number((e.currentTarget as HTMLInputElement).value), pMin, pMax) })}
            />
          </div>
          <div class="mod-num-row">
            <span class="mod-sl-lbl">Máx (Até)</span>
            <input
              type="range"
              class="st-range"
              min={pMin}
              max={pMax}
              step={pStep}
              value={curRangeMax}
              oninput={(e) => patchMod({ mode: 'range', rangeMax: parseFloat((e.currentTarget as HTMLInputElement).value) })}
            />
            <input
              type="number"
              class="mod-num-input wide st-mono"
              min={pMin}
              max={pMax}
              step={pStep}
              value={Number(curRangeMax.toFixed(3))}
              onchange={(e) => patchMod({ mode: 'range', rangeMax: clamp(Number((e.currentTarget as HTMLInputElement).value), pMin, pMax) })}
            />
          </div>
          <div class="mod-presets-row">
            <button type="button" class="mod-mini-pill" onclick={() => patchMod({ mode: 'range', rangeMin: curRangeMax, rangeMax: curRangeMin })}>⇄ Inverter De/Até</button>
            <button type="button" class="mod-mini-pill" onclick={() => patchMod({ mode: 'range', rangeMin: Math.max(pMin, Number((pBase - pSpan * 0.08).toFixed(3))), rangeMax: Math.min(pMax, Number((pBase + pSpan * 0.08).toFixed(3))) })}>±8% da Base</button>
            <button type="button" class="mod-mini-pill" onclick={() => patchMod({ mode: 'range', rangeMin: Math.max(pMin, Number((pBase - pSpan * 0.2).toFixed(3))), rangeMax: Math.min(pMax, Number((pBase + pSpan * 0.2).toFixed(3))) })}>±20% da Base</button>
            <button type="button" class="mod-mini-pill" onclick={() => patchMod({ mode: 'range', rangeMin: pMin, rangeMax: pMax })}>Faixa Total</button>
          </div>
        {/if}

        <!-- LFO Speed (Hz + Period Presets) & Phase (°) -->
        {#if isLfoSource}
          <div class="mod-lfo-box">
            <div class="mod-num-row">
              <span class="mod-sl-lbl">Frequência</span>
              <input
                type="range"
                class="st-range"
                min="0.01"
                max="4"
                step="0.01"
                value={Math.min(4, curLfoHz)}
                oninput={(e) => patchMod({ lfoHz: parseFloat((e.currentTarget as HTMLInputElement).value) })}
              />
              <div class="mod-num-box">
                <input
                  type="number"
                  class="mod-num-input st-mono"
                  min="0.01"
                  max="8"
                  step="0.01"
                  value={Number(curLfoHz.toFixed(2))}
                  onchange={(e) => patchMod({ lfoHz: clamp(Number((e.currentTarget as HTMLInputElement).value), 0.01, 8) })}
                />
                <span class="n-unit">Hz</span>
              </div>
            </div>
            <div class="mod-presets-row">
              <span class="st-mono" style="font-size:9.5px; color:var(--dim);">Ciclo ({(1 / Math.max(0.01, curLfoHz)).toFixed(1)}s):</span>
              {#each LFO_PERIODS as lp (lp.label)}
                <button
                  type="button"
                  class="mod-mini-pill {Math.abs(curLfoHz - lp.hz) < 0.01 ? 'active' : ''}"
                  onclick={() => patchMod({ lfoHz: Number(lp.hz.toFixed(3)) })}
                >{lp.label}</button>
              {/each}
            </div>
            <div class="mod-num-row">
              <span class="mod-sl-lbl">Fase</span>
              <input
                type="range"
                class="st-range"
                min="0"
                max="360"
                step="1"
                value={curLfoPhase}
                oninput={(e) => patchMod({ lfoPhase: parseFloat((e.currentTarget as HTMLInputElement).value) })}
              />
              <div class="mod-num-box">
                <input
                  type="number"
                  class="mod-num-input st-mono"
                  min="0"
                  max="360"
                  step="5"
                  value={Math.round(curLfoPhase)}
                  onchange={(e) => patchMod({ lfoPhase: clamp(Number((e.currentTarget as HTMLInputElement).value), 0, 360) })}
                />
                <span class="n-unit">°</span>
              </div>
            </div>
            <div class="mod-presets-row">
              {#each [0, 90, 180, 270] as deg (deg)}
                <button
                  type="button"
                  class="mod-mini-pill {Math.round(curLfoPhase) === deg ? 'active' : ''}"
                  onclick={() => patchMod({ lfoPhase: deg })}
                >{deg}°</button>
              {/each}
            </div>
          </div>
        {/if}

        <!-- Audio / Signal Fine Calibration (Gain 0.05x..3x, Floor 0..85%, Smooth 0..98%) -->
        {#if isAudioSource || curSource.startsWith('ml_')}
          <div class="mod-num-row">
            <span class="mod-sl-lbl" title="Reduza abaixo de 1.00× para deixar a reação bem sutil na mesa de som!">Sensibilid.</span>
            <input
              type="range"
              class="st-range"
              min="0.05"
              max="3.0"
              step="0.01"
              value={curGain}
              oninput={(e) => patchMod({ gain: parseFloat((e.currentTarget as HTMLInputElement).value) })}
            />
            <div class="mod-num-box">
              <input
                type="number"
                class="mod-num-input st-mono"
                min="0.05"
                max="4.0"
                step="0.05"
                value={Number(curGain.toFixed(2))}
                onchange={(e) => patchMod({ gain: clamp(Number((e.currentTarget as HTMLInputElement).value), 0.05, 4.0) })}
              />
              <span class="n-unit">×</span>
            </div>
          </div>

          <div class="mod-num-row">
            <span class="mod-sl-lbl" title="Linha vermelha tracejada no gráfico: ignora ruído abaixo desse piso">Piso (Gate)</span>
            <input
              type="range"
              class="st-range"
              min="0"
              max="0.85"
              step="0.01"
              value={curFloor}
              oninput={(e) => patchMod({ floor: parseFloat((e.currentTarget as HTMLInputElement).value) })}
            />
            <div class="mod-num-box">
              <input
                type="number"
                class="mod-num-input st-mono"
                min="0"
                max="85"
                step="1"
                value={Math.round(curFloor * 100)}
                onchange={(e) => patchMod({ floor: clamp(Number((e.currentTarget as HTMLInputElement).value) / 100, 0, 0.85) })}
              />
              <span class="n-unit">%</span>
            </div>
          </div>
        {/if}

        <div class="mod-num-row">
          <span class="mod-sl-lbl" title="Quanto maior (ex.: 70%..95%), mais lenta e cremosa fica a reação">Suavidade</span>
          <input
            type="range"
            class="st-range"
            min="0"
            max="0.98"
            step="0.01"
            value={curSmooth}
            oninput={(e) => patchMod({ smooth: parseFloat((e.currentTarget as HTMLInputElement).value) })}
          />
          <div class="mod-num-box">
            <input
              type="number"
              class="mod-num-input st-mono"
              min="0"
              max="98"
              step="1"
              value={Math.round(curSmooth * 100)}
              onchange={(e) => patchMod({ smooth: clamp(Number((e.currentTarget as HTMLInputElement).value) / 100, 0, 0.98) })}
            />
            <span class="n-unit">%</span>
          </div>
        </div>

        <!-- 5 Response Curves with Visual SVG Icons -->
        <div class="mod-curve-row">
          {#each CURVES as cv (cv.id)}
            <button
              type="button"
              class="mod-curve-btn {curCurve === cv.id ? 'active' : ''}"
              onclick={() => patchMod({ curve: cv.id })}
            >
              <svg viewBox="0 0 20 16" class="cv-ico" aria-hidden="true">
                <path d={cv.path} fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" />
              </svg>
              <span>{cv.label}</span>
            </button>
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
    background: rgba(14, 12, 10, 0.74);
    backdrop-filter: blur(5px);
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 14px;
  }
  .mod-dialog {
    width: min(520px, 96vw);
    max-height: 92vh;
    overflow-y: auto;
    background: var(--panel);
    color: var(--ink);
    border: 1px solid var(--gold);
    border-radius: 12px;
    box-shadow: 0 22px 54px rgba(0, 0, 0, 0.78);
    padding: 14px 16px;
    display: flex;
    flex-direction: column;
    gap: 10px;
  }
  .mod-hdr {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    gap: 10px;
    border-bottom: 1px solid var(--line);
    padding-bottom: 8px;
  }
  .mod-eyebrow {
    font-family: var(--mono);
    font-size: 9.5px;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: var(--gold);
  }
  .mod-title {
    font-family: var(--serif);
    font-size: 21px;
    line-height: 1.15;
    color: var(--ink);
    display: flex;
    align-items: baseline;
    gap: 8px;
    flex-wrap: wrap;
  }
  .mod-bounds {
    font-size: 10.5px;
    color: var(--dim);
  }
  .mod-audio-warn {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding: 7px 10px;
    border-radius: 7px;
    background: var(--accent-bg);
    border: 1px solid rgba(217, 98, 76, 0.45);
    font-size: 11.5px;
  }

  .mod-src-tabs {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 5px;
  }
  .mod-tab {
    appearance: none;
    padding: 6px 8px;
    border-radius: 6px;
    border: 1px solid var(--line);
    background: var(--void);
    color: var(--muted);
    font-size: 11px;
    font-weight: 600;
    cursor: pointer;
  }
  .mod-tab.active {
    background: var(--gold-bg);
    border-color: var(--gold);
    color: var(--gold);
  }
  .mod-sec-lbl {
    font-family: var(--mono);
    font-size: 9.5px;
    text-transform: uppercase;
    letter-spacing: 0.07em;
    color: var(--dim);
  }
  .mod-chip-grid {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 5px;
  }
  .mod-chip-grid.cols-4 { grid-template-columns: repeat(4, minmax(0, 1fr)); }
  .mod-chip-grid.cols-5 { grid-template-columns: repeat(5, minmax(0, 1fr)); }
  .mod-chip {
    appearance: none;
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 1px;
    padding: 5px 7px;
    border-radius: 6px;
    background: var(--card);
    border: 1px solid var(--line);
    color: var(--ink);
    font-size: 10.5px;
    text-align: left;
    cursor: pointer;
    transition: all 100ms ease;
  }
  .mod-chip:hover { border-color: var(--line-strong); background: var(--card-hi); }
  .mod-chip.active {
    background: var(--gold-bg);
    border-color: var(--gold);
    font-weight: 600;
  }
  .mc-tag {
    font-family: var(--mono);
    font-size: 9px;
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

  /* Live SVG Oscilloscope */
  .scope-box {
    display: flex;
    flex-direction: column;
    gap: 4px;
    padding: 6px 8px;
    border-radius: 6px;
    background: #100e0c;
    border: 1px solid var(--line);
  }
  .scope-hdr {
    display: flex;
    justify-content: space-between;
    align-items: center;
    font-size: 10px;
    color: var(--muted);
  }
  .dot {
    display: inline-block;
    width: 7px;
    height: 7px;
    border-radius: 50%;
    vertical-align: middle;
    margin-right: 3px;
  }
  .dot.raw { background: var(--blue); }
  .dot.out { background: var(--gold); }
  .scope-svg {
    width: 100%;
    height: 58px;
    display: block;
  }

  /* Visual Parameter Sweep Range Bar */
  .range-vis {
    display: flex;
    flex-direction: column;
    gap: 4px;
  }
  .range-vis-hdr {
    display: flex;
    justify-content: space-between;
    font-size: 10px;
    color: var(--muted);
  }
  .range-bar-track {
    position: relative;
    height: 10px;
    border-radius: 99px;
    background: var(--panel);
    border: 1px solid var(--line-strong);
    overflow: hidden;
  }
  .range-bar-span {
    position: absolute;
    top: 0;
    bottom: 0;
    background: rgba(223, 176, 106, 0.32);
    border-left: 1px solid var(--gold);
    border-right: 1px solid var(--gold);
  }
  .range-bar-base {
    position: absolute;
    top: 0;
    bottom: 0;
    width: 2px;
    background: var(--ink);
    transform: translateX(-50%);
  }
  .range-bar-live {
    position: absolute;
    top: -1px;
    bottom: -1px;
    width: 5px;
    border-radius: 2px;
    background: var(--red);
    box-shadow: 0 0 6px var(--red);
    transform: translateX(-50%);
    transition: left 45ms linear;
  }

  .mod-mode-bar {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 5px;
  }
  .mod-mode-btn {
    appearance: none;
    padding: 5px 8px;
    border-radius: 5px;
    border: 1px solid var(--line);
    background: var(--card);
    color: var(--muted);
    font-size: 10.5px;
    font-weight: 600;
    cursor: pointer;
  }
  .mod-mode-btn.active {
    background: var(--blue-bg);
    border-color: var(--blue);
    color: var(--ink);
  }

  .mod-presets-row {
    display: flex;
    align-items: center;
    gap: 4px;
    flex-wrap: wrap;
  }
  .mod-mini-pill {
    appearance: none;
    padding: 3px 7px;
    border-radius: 4px;
    border: 1px solid var(--line);
    background: var(--card);
    color: var(--muted);
    font-family: var(--mono);
    font-size: 9.5px;
    cursor: pointer;
  }
  .mod-mini-pill:hover { border-color: var(--line-strong); color: var(--ink); }
  .mod-mini-pill.active {
    background: var(--gold-bg);
    border-color: var(--gold);
    color: var(--gold);
    font-weight: 700;
  }

  .mod-num-row {
    display: grid;
    grid-template-columns: 76px 1fr auto;
    gap: 8px;
    align-items: center;
  }
  .mod-sl-lbl { font-size: 11px; color: var(--muted); }
  .mod-num-box {
    display: inline-flex;
    align-items: center;
    gap: 2px;
    background: var(--card);
    border: 1px solid var(--line-strong);
    border-radius: 5px;
    padding: 1px 4px;
  }
  .mod-num-input {
    width: 46px;
    background: transparent;
    border: none;
    color: var(--ink);
    font-size: 11px;
    text-align: right;
    padding: 2px 1px;
    outline: none;
  }
  .mod-num-input.wide {
    width: 68px;
    background: var(--card);
    border: 1px solid var(--line-strong);
    border-radius: 5px;
    padding: 3px 6px;
  }
  .n-unit {
    font-family: var(--mono);
    font-size: 9.5px;
    color: var(--dim);
    padding-right: 2px;
  }
  .n-step {
    appearance: none;
    background: transparent;
    border: none;
    color: var(--muted);
    font-size: 12px;
    width: 16px;
    height: 18px;
    cursor: pointer;
    padding: 0;
  }
  .n-step:hover { color: var(--gold); }

  .mod-lfo-box {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 7px 8px;
    border-radius: 6px;
    background: rgba(120, 156, 245, 0.06);
    border: 1px solid rgba(120, 156, 245, 0.25);
  }

  .mod-curve-row {
    display: grid;
    grid-template-columns: repeat(5, 1fr);
    gap: 4px;
  }
  .mod-curve-btn {
    appearance: none;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 2px;
    border: 1px solid var(--line);
    background: var(--card);
    color: var(--muted);
    font-size: 10px;
    padding: 4px 3px;
    border-radius: 5px;
    cursor: pointer;
  }
  .mod-curve-btn.active {
    background: var(--gold-bg);
    border-color: var(--gold);
    color: var(--gold);
    font-weight: 600;
  }
  .cv-ico { width: 18px; height: 14px; display: block; }

  .mod-foot {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 8px;
    padding-top: 6px;
    border-top: 1px solid var(--line);
  }
  .mini-x { padding: 3px 8px; }

  .ml-sensor-bar {
    display: flex;
    flex-direction: column;
    gap: 5px;
    padding: 7px 9px;
    border-radius: 6px;
    background: rgba(217, 98, 76, 0.09);
    border: 1px solid rgba(217, 98, 76, 0.35);
  }
  .ml-sensor-bar.is-live {
    background: rgba(120, 156, 245, 0.08);
    border-color: rgba(120, 156, 245, 0.35);
  }
  .ml-sensor-top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
    flex-wrap: wrap;
  }
  .ml-sensor-status {
    display: flex;
    align-items: center;
    gap: 6px;
    flex-wrap: wrap;
  }
  .ml-sensor-btns {
    display: flex;
    align-items: center;
    gap: 4px;
  }
  .ml-sensor-camrow {
    display: flex;
    align-items: center;
    gap: 5px;
  }
  .ml-cam-select {
    flex: 1;
    height: 24px;
    background: var(--bg);
    color: var(--ink);
    border: 1px solid var(--line);
    border-radius: 5px;
    font-size: 10.5px;
    padding: 0 7px;
    outline: none;
  }
  .ml-cam-select:focus { border-color: var(--gold); }
  .ml-model-pill {
    font-family: var(--mono);
    font-size: 9px;
    padding: 1px 6px;
    border-radius: 4px;
    background: rgba(242, 236, 226, 0.07);
    color: var(--muted);
  }
  .ml-model-pill.ok {
    background: rgba(223, 176, 106, 0.16);
    color: var(--gold);
  }
  .ml-model-pill.err {
    background: rgba(217, 98, 76, 0.2);
    color: var(--red);
  }
  .ml-sig-chip {
    position: relative;
    padding-bottom: 8px;
  }
  .mc-top-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    width: 100%;
    gap: 4px;
  }
  .mc-mtag {
    font-family: var(--mono);
    font-size: 8.5px;
    color: var(--dim);
    padding: 0 4px;
    border-radius: 3px;
    background: rgba(242, 236, 226, 0.05);
  }
  .mc-mtag.ok { color: var(--gold); }
  .mc-bar {
    position: absolute;
    left: 6px;
    right: 6px;
    bottom: 3px;
    height: 2.5px;
    border-radius: 2px;
    background: rgba(242, 236, 226, 0.1);
    overflow: hidden;
  }
  .mc-bar-fill {
    height: 100%;
    background: var(--gold);
    transition: width 60ms linear;
  }

  .ml-hud-box {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 7px 9px;
    border-radius: 6px;
    background: rgba(14, 13, 11, 0.72);
    border: 1px solid var(--line);
  }
  .ml-hud-hdr {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
    flex-wrap: wrap;
  }
  .ml-hud-modes {
    display: inline-flex;
    gap: 3px;
    flex-wrap: wrap;
  }
  .hud-mode-btn {
    appearance: none;
    border: 1px solid var(--line);
    background: var(--card);
    color: var(--muted);
    font-family: var(--mono);
    font-size: 9.5px;
    padding: 3px 7px;
    border-radius: 4px;
    cursor: pointer;
    transition: all 100ms ease;
  }
  .hud-mode-btn:hover { border-color: var(--gold); color: var(--ink); }
  .hud-mode-btn.active {
    background: rgba(223, 176, 106, 0.16);
    border-color: var(--gold);
    color: var(--gold);
    font-weight: 700;
  }
  .hud-mode-btn.is-proj {
    background: rgba(217, 98, 76, 0.18);
    border-color: var(--red);
    color: var(--red);
  }
  .ml-hud-camrow {
    display: grid;
    grid-template-columns: 78px 1fr 34px auto;
    align-items: center;
    gap: 6px;
  }
  .hud-quick-op {
    display: inline-flex;
    gap: 3px;
  }
  .ml-hud-stage {
    position: relative;
    width: min(100%, 320px);
    aspect-ratio: 16 / 9;
    margin: 0 auto;
    border-radius: 6px;
    overflow: hidden;
    border: 1px solid rgba(223, 176, 106, 0.36);
    background: #0e0d0b;
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .ml-hud-canvas {
    width: 100%;
    height: 100%;
    object-fit: contain;
    display: block;
  }
  .ml-hud-proj-note {
    font-size: 10px;
    color: var(--red);
    background: rgba(217, 98, 76, 0.1);
    border: 1px solid rgba(217, 98, 76, 0.35);
    border-radius: 5px;
    padding: 5px 8px;
  }
</style>
