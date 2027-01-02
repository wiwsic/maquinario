<script lang="ts">
  // ═══════════════════════════════════════════════════════════════════════════
  // packages/studio/src/lib/station/RenderExporterModal.svelte
  //
  // Estúdio de Renderização & Captura do Maquinário (v2.3.0):
  //   - Fase 1 (Web + Desktop): WebCodecs + Mediabunny (MP4 H.264 / WebM VP9),
  //     Modo Offline Determinístico (0 drop frames + Loop Perfeito por Compassos
  //     BPM), Modo Ao Vivo, GIF em Web Worker (Floyd-Steinberg / Bayer / Alpha
  //     1-bit para máscaras do DERIVA!), Sequência PNG/WebP ZIP.
  //   - Base Fase 2 (Desktop .exe com FFmpeg + Gifski embarcados):
  //     H.264 NVENC/VideoToolbox/x264, ProRes 4444 Alpha, ProRes 422 HQ,
  //     HAP Q Alpha (Resolume), FFV1 Lossless, Gifski Rust & FFmpeg 2-Pass GIF.
  // ═══════════════════════════════════════════════════════════════════════════
  import { onDestroy } from 'svelte';
  import { stageBridge } from '$lib/apofenia/bridge.svelte';
  import MqIcon from './MqIcon.svelte';

  let {
    open = false,
    runtime = null,
    engineApi = null,
    onClose,
    onRecordingState,
  }: {
    open?: boolean;
    runtime?: any;
    engineApi?: any;
    onClose?: () => void;
    onRecordingState?: (info: { active: boolean; elapsedSec: number; frame: number; status: string }) => void;
  } = $props();

  let st = $derived(stageBridge.state);
  let bpm = $derived(Math.round(st?.bpm || 120));
  let isDesktop = $derived(typeof window !== 'undefined' && Boolean((window as any).maquinarioDesktop?.isDesktop));

  // Config state
  let mode = $state<'offline' | 'live'>('offline');
  let source = $state<'pgm' | 'deckA' | 'deckB' | 'alpha'>('pgm');
  let format = $state<string>('mp4-h264');
  let resolution = $state<string>('hd720');
  let fps = $state<number>(60);
  let bitrateMbps = $state<number>(14);
  let durationMode = $state<'bars' | 'seconds'>('bars');
  let bpmBars = $state<number>(4);
  let durationSec = $state<number>(8);
  let supersample = $state<number>(1);
  let audio = $state<boolean>(false);
  let streamToDisk = $state<boolean>(false);
  let gifDither = $state<string>('floyd');
  let gifMaxColors = $state<number>(256);
  let gifskiQuality = $state<number>(90);
  let alphaLumaCut = $state<boolean>(false);
  let alphaThreshold = $state<number>(22);
  let fileNameBase = $state<string>('maquinario-render');

  // Capabilities & runtime state
  let caps = $state<any>(null);
  let exporter: any = null;
  let busy = $state(false);
  let progress = $state({ frame: 0, totalFrames: 0, pct: 0, elapsedSec: 0, status: '' });
  let lastResult = $state.raw<any>(null);
  let errorMsg = $state('');
  let importingAcervo = $state(false);

  let presets = $derived<any[]>(engineApi?.RENDER_PRESETS || []);
  let formats = $derived<any[]>(engineApi?.RENDER_FORMATS || []);
  let sources = $derived<any[]>(engineApi?.RENDER_SOURCES || []);
  let resolutions = $derived<any[]>(engineApi?.RENDER_RESOLUTIONS || []);
  let webFormats = $derived(formats.filter((f: any) => f.tier === 'web'));
  let proFormats = $derived(formats.filter((f: any) => f.tier === 'desktop'));
  let activeFmt = $derived(formats.find((f: any) => f.id === format) || formats[0]);

  let computedDurSec = $derived.by(() => {
    if (durationMode === 'bars') {
      const fn = engineApi?.computeBpmLoopDuration;
      return fn ? fn(bpm, bpmBars, 4) : (60 / bpm) * 4 * bpmBars;
    }
    return Math.max(0.5, Number(durationSec) || 6);
  });
  let computedTotalFrames = $derived(Math.max(1, Math.round(computedDurSec * fps)));

  let isGifFormat = $derived(format === 'gif-worker' || format === 'pro-gif-2pass' || format === 'pro-gifski');
  let isVideoBitrateFormat = $derived(format === 'mp4-h264' || format === 'webm-vp9' || format === 'pro-h264');
  let desktopAvailable = $derived(Boolean(caps?.desktopPro?.available));

  // Probe capabilities once modal opens
  let probed = false;
  $effect(() => {
    if (open && engineApi && !probed) {
      probed = true;
      engineApi.detectWebRenderCapabilities?.().then((c: any) => {
        caps = c;
      }).catch(() => {});
    }
  });

  function applyPreset(p: any) {
    if (busy || !p?.config) return;
    const c = p.config;
    if (c.mode) mode = c.mode;
    if (c.source) source = c.source;
    if (c.format) {
      const fDef = formats.find((x: any) => x.id === c.format);
      // If user clicked a Desktop Pro preset on Web, keep fallback clear
      if (fDef?.tier === 'desktop' && !desktopAvailable) {
        format = c.format === 'pro-gifski' ? 'gif-worker' : 'mp4-h264';
        stageBridge.notify('PRESET PRO ADAPTADO PARA WEBCODECS/WORKER NA WEB', 'blue');
      } else {
        format = c.format;
      }
    }
    if (c.resolution) resolution = c.resolution;
    if (c.fps) fps = c.fps;
    if (c.bitrateMbps) bitrateMbps = c.bitrateMbps;
    if (c.durationMode) durationMode = c.durationMode;
    if (c.bpmBars) bpmBars = c.bpmBars;
    if (c.supersample) supersample = c.supersample;
    if (typeof c.audio === 'boolean') audio = c.audio;
    if (c.gifDither) gifDither = c.gifDither;
    if (c.gifMaxColors) gifMaxColors = c.gifMaxColors;
    if (c.gifskiQuality) gifskiQuality = c.gifskiQuality;
    if (typeof c.alphaLumaCut === 'boolean') alphaLumaCut = c.alphaLumaCut;
    if (typeof c.alphaThreshold === 'number') alphaThreshold = c.alphaThreshold;
  }

  function revokePrevUrl() {
    if (lastResult?.url) {
      try { URL.revokeObjectURL(lastResult.url); } catch {}
    }
  }

  async function startRender() {
    if (busy || !runtime || !engineApi?.createRenderExporter) return;
    errorMsg = '';
    revokePrevUrl();
    lastResult = null;
    busy = true;

    exporter = engineApi.createRenderExporter({
      runtime,
      onProgress: (p: any) => {
        progress = {
          frame: p.frame ?? progress.frame,
          totalFrames: p.totalFrames ?? progress.totalFrames,
          pct: p.pct ?? progress.pct,
          elapsedSec: p.elapsedSec ?? progress.elapsedSec,
          status: p.status ?? progress.status,
        };
        onRecordingState?.({
          active: Boolean(p.active),
          elapsedSec: progress.elapsedSec,
          frame: progress.frame,
          status: progress.status,
        });
      },
      onDone: (res: any) => {
        lastResult = res;
        busy = false;
        onRecordingState?.({ active: false, elapsedSec: res.durationSec || 0, frame: res.frames || 0, status: 'Concluído' });
        stageBridge.notify(`RENDER CONCLUÍDO · ${res.fileName} (${fmtBytes(res.sizeBytes)})`, 'purple');
      },
      onError: (err: any) => {
        errorMsg = err?.message || String(err);
        busy = false;
        onRecordingState?.({ active: false, elapsedSec: 0, frame: 0, status: 'Erro' });
        stageBridge.notify(`ERRO NO RENDER: ${errorMsg}`, 'red');
      },
    });

    try {
      await exporter.start({
        mode,
        source,
        format,
        resolution,
        fps,
        bitrateMbps,
        durationMode,
        bpmBars,
        durationSec,
        supersample,
        audio,
        streamToDisk,
        gifDither,
        gifMaxColors,
        gifskiQuality,
        alphaLumaCut: source === 'alpha' || alphaLumaCut,
        alphaThreshold,
        fileNameBase: fileNameBase.trim() || (st?.deckA?.name || 'maquinario').toLowerCase(),
      });
    } catch (err: any) {
      errorMsg = err?.message || String(err);
      busy = false;
      onRecordingState?.({ active: false, elapsedSec: 0, frame: 0, status: 'Erro' });
    }
  }

  function stopLiveRender() {
    exporter?.stop();
  }

  function cancelRender() {
    exporter?.cancel();
    busy = false;
    onRecordingState?.({ active: false, elapsedSec: 0, frame: 0, status: 'Cancelado' });
  }

  function downloadResult() {
    if (!lastResult?.url) return;
    const a = document.createElement('a');
    a.href = lastResult.url;
    a.download = lastResult.fileName;
    a.click();
  }

  async function importIntoAcervo() {
    if (!lastResult?.blob || importingAcervo) return;
    importingAcervo = true;
    try {
      const r = await fetch('/api/media/upload', {
        method: 'POST',
        headers: {
          'Content-Type': lastResult.mime || 'application/octet-stream',
          'X-File-Name': encodeURIComponent(lastResult.fileName),
        },
        body: lastResult.blob,
      });
      if (r.ok) {
        stageBridge.send('mediaRefreshAssets');
        stageBridge.notify(`SALVO NO ACERVO: ${lastResult.fileName}`, 'purple');
      } else {
        stageBridge.notify('FALHA AO IMPORTAR NO ACERVO', 'red');
      }
    } catch (err: any) {
      stageBridge.notify(`ERRO ACERVO: ${err?.message || err}`, 'red');
    } finally {
      importingAcervo = false;
    }
  }

  function openRendersFolder() {
    (window as any).maquinarioDesktop?.openRendersDir?.();
  }

  function fmtBytes(n: number): string {
    if (!n || n <= 0) return '—';
    if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
    return `${(n / (1024 * 1024)).toFixed(2)} MB`;
  }

  function onKeyDown(e: KeyboardEvent) {
    if (open && e.key === 'Escape' && !busy) {
      e.preventDefault();
      onClose?.();
    }
  }

  onDestroy(() => {
    if (busy) exporter?.cancel();
    revokePrevUrl();
  });
</script>

<svelte:window onkeydown={onKeyDown} />

{#if open}
  <!-- svelte-ignore a11y_click_events_have_key_events a11y_no_static_element_interactions -->
  <div class="re-backdrop" onclick={(e) => { if (e.target === e.currentTarget && !busy) onClose?.(); }}>
    <div class="re-modal" role="dialog" aria-label="Estúdio de Renderização e Captura">
      <!-- HEADER -->
      <div class="re-hdr">
        <div class="mq-row" style="gap:8px;">
          <span class="mq-led {busy ? 'air' : 'on'}"></span>
          <MqIcon name="rec" size={14} />
          <strong>RENDER &amp; CAPTURA</strong>
          <span class="re-badge">
            {desktopAvailable ? 'DESKTOP PRO · FFMPEG' + (caps?.desktopPro?.hasGifski ? ' + GIFSKI' : '') : caps?.hasWebCodecs ? 'WEBCODECS GPU + WORKER' : 'MEDIARECORDER'}
          </span>
        </div>
        <div class="mq-row" style="gap:6px;">
          {#if isDesktop}
            <button type="button" class="mq-btn mini" onclick={openRendersFolder} title="Abrir pasta ~/Documents/Maquinario/renders">Pasta Renders</button>
          {/if}
          <button type="button" class="mq-btn mini" onclick={() => onClose?.()} title={busy ? 'Minimizar (continua gravando)' : 'Fechar [ESC]'}>
            {busy ? 'Minimizar' : 'Fechar'}
          </button>
        </div>
      </div>

      <!-- PRESETS 1-CLIQUE -->
      <div class="re-sec">
        <span class="re-lbl">PRESETS RÁPIDOS</span>
        <div class="re-presets">
          {#each presets as p (p.id)}
            <button
              type="button"
              class="re-preset-btn"
              disabled={busy}
              onclick={() => applyPreset(p)}
            >
              <span class="re-ptag">{p.tag}</span>
              <strong>{p.label}</strong>
            </button>
          {/each}
        </div>
      </div>

      <!-- GRID PRINCIPAL -->
      <div class="re-grid">
        <!-- COLUNA ESQUERDA: MODO, FONTE, FORMATO -->
        <div class="re-col">
          <div class="re-box">
            <span class="re-lbl">MODO DE RELÓGIO</span>
            <div class="re-seg">
              <button type="button" class="re-seg-btn {mode === 'offline' ? 'active' : ''}" disabled={busy} onclick={() => (mode = 'offline')}>
                Offline Determinístico (0 Drop)
              </button>
              <button type="button" class="re-seg-btn {mode === 'live' ? 'active' : ''}" disabled={busy} onclick={() => (mode = 'live')}>
                Ao Vivo (Performance)
              </button>
            </div>
            <p class="re-hint">
              {mode === 'offline'
                ? 'Avança o motor GPU frame-a-frame em dt exato (0 engasgos mesmo em 4K 60fps + Loop exato em BPM).'
                : 'Grava sua performance em tempo real enquanto você opera faders, MIDI, câmera e mixer A/B.'}
            </p>
          </div>

          <div class="re-box">
            <span class="re-lbl">FONTE DA CAPTURA</span>
            <div class="re-grid-2">
              {#each sources as src (src.id)}
                <button
                  type="button"
                  class="re-choice {source === src.id ? 'active' : ''}"
                  disabled={busy}
                  onclick={() => {
                    source = src.id;
                    if (src.id === 'alpha') alphaLumaCut = true;
                  }}
                >
                  <span class="mq-led {source === src.id ? 'on' : ''}"></span>
                  <span>{src.label}</span>
                </button>
              {/each}
            </div>
          </div>

          <div class="re-box">
            <span class="re-lbl">FORMATO &amp; CODEC · WEB + DESKTOP</span>
            <div class="re-fmt-list">
              {#each webFormats as f (f.id)}
                <button
                  type="button"
                  class="re-fmt-btn {format === f.id ? 'active' : ''}"
                  disabled={busy}
                  onclick={() => (format = f.id)}
                  title={f.desc}
                >
                  <span class="mq-led {format === f.id ? 'on' : ''}"></span>
                  <span class="re-fmt-name">{f.label}</span>
                  <span class="re-fmt-ext">.{f.ext.toUpperCase()}</span>
                </button>
              {/each}
            </div>

            <span class="re-lbl" style="margin-top:6px;">
              DESKTOP PRO · FFMPEG + GIFSKI EMBARCADOS {desktopAvailable ? '(DISPONÍVEL)' : '(REQUER .EXE)'}
            </span>
            <div class="re-grid-2">
              {#each proFormats as f (f.id)}
                <button
                  type="button"
                  class="re-fmt-btn {format === f.id ? 'active' : ''} {!desktopAvailable ? 'is-locked' : ''}"
                  disabled={busy || !desktopAvailable}
                  onclick={() => (format = f.id)}
                  title={desktopAvailable ? f.desc : `${f.desc} (abra no Maquinário Desktop .exe)`}
                >
                  <span class="mq-led {format === f.id ? 'on' : ''}"></span>
                  <span class="re-fmt-name">{f.label}</span>
                  <span class="re-fmt-ext">.{f.ext.toUpperCase()}</span>
                </button>
              {/each}
            </div>
            {#if activeFmt}
              <p class="re-hint" style="margin-top:4px;">{activeFmt.desc}</p>
            {/if}
          </div>
        </div>

        <!-- COLUNA DIREITA: RESOLUÇÃO, BPM LOOP, QUALIDADE & PROGRESSO -->
        <div class="re-col">
          <div class="re-box">
            <span class="re-lbl">RESOLUÇÃO, FPS &amp; ARQUIVO</span>
            <div class="re-field-row">
              <span>Resolução</span>
              <select class="mq-select" bind:value={resolution} disabled={busy}>
                {#each resolutions as r (r.id)}
                  <option value={r.id}>{r.label}</option>
                {/each}
              </select>
            </div>

            <div class="re-field-row">
              <span>FPS</span>
              <div class="mq-row" style="gap:4px;">
                {#each [15, 24, 30, 60] as v (v)}
                  <button type="button" class="mq-btn mini {fps === v ? 'gold-active' : ''}" disabled={busy} onclick={() => (fps = v)}>{v}</button>
                {/each}
              </div>
            </div>

            {#if isVideoBitrateFormat}
              <div class="re-field-row">
                <span>Bitrate ({bitrateMbps} Mbps)</span>
                <input type="range" class="st-range" min="4" max="50" step="2" bind:value={bitrateMbps} disabled={busy} />
              </div>
            {/if}

            {#if mode === 'offline'}
              <div class="re-field-row">
                <span>Duração</span>
                <div class="mq-row" style="gap:4px;">
                  <button type="button" class="mq-btn mini {durationMode === 'bars' ? 'gold-active' : ''}" disabled={busy} onclick={() => (durationMode = 'bars')}>Compassos BPM</button>
                  <button type="button" class="mq-btn mini {durationMode === 'seconds' ? 'gold-active' : ''}" disabled={busy} onclick={() => (durationMode = 'seconds')}>Segundos</button>
                </div>
              </div>

              {#if durationMode === 'bars'}
                <div class="re-field-row">
                  <span>Loop @ {bpm} BPM</span>
                  <div class="mq-row" style="gap:4px;">
                    {#each [1, 2, 4, 8, 16] as b (b)}
                      <button type="button" class="mq-btn mini {bpmBars === b ? 'gold-active' : ''}" disabled={busy} onclick={() => (bpmBars = b)}>{b}c</button>
                    {/each}
                  </div>
                </div>
              {:else}
                <div class="re-field-row">
                  <span>Segundos ({durationSec}s)</span>
                  <input type="range" class="st-range" min="1" max="60" step="1" bind:value={durationSec} disabled={busy} />
                </div>
              {/if}

              <div class="re-calc-bar">
                <span>EXATO: <strong>{computedDurSec.toFixed(2)}s</strong></span>
                <span>FRAMES: <strong>{computedTotalFrames}</strong></span>
                <span>DT: <strong>{(1000 / fps).toFixed(2)}ms</strong></span>
              </div>

              <div class="re-field-row">
                <span>Supersampling</span>
                <div class="mq-row" style="gap:4px;">
                  <button type="button" class="mq-btn mini {supersample === 1 ? 'gold-active' : ''}" disabled={busy} onclick={() => (supersample = 1)}>1× Nativo</button>
                  <button type="button" class="mq-btn mini {supersample === 2 ? 'gold-active' : ''}" disabled={busy} onclick={() => (supersample = 2)}>2× Lanczos</button>
                </div>
              </div>
            {:else}
              <label class="re-check">
                <input type="checkbox" bind:checked={audio} disabled={busy} />
                <span>Capturar Áudio (Microfone / Entrada) no MP4/WebM</span>
              </label>
              {#if caps?.hasFileSystemAccess && activeFmt?.tier === 'web' && !isGifFormat}
                <label class="re-check">
                  <input type="checkbox" bind:checked={streamToDisk} disabled={busy} />
                  <span>Stream direto em disco (gravações longas sem estourar RAM)</span>
                </label>
              {/if}
            {/if}

            {#if isGifFormat}
              <div class="re-field-row">
                <span>Dithering GIF</span>
                <div class="mq-row" style="gap:4px;">
                  {#each [{ id: 'floyd', l: 'Floyd-Steinberg' }, { id: 'bayer', l: 'Bayer 4×4' }, { id: 'none', l: 'Nenhum' }] as d (d.id)}
                    <button type="button" class="mq-btn mini {gifDither === d.id ? 'gold-active' : ''}" disabled={busy} onclick={() => (gifDither = d.id)}>{d.l}</button>
                  {/each}
                </div>
              </div>
              {#if format === 'pro-gifski'}
                <div class="re-field-row">
                  <span>Qualidade Gifski ({gifskiQuality})</span>
                  <input type="range" class="st-range" min="50" max="100" step="2" bind:value={gifskiQuality} disabled={busy} />
                </div>
              {:else}
                <div class="re-field-row">
                  <span>Paleta ({gifMaxColors} cores)</span>
                  <input type="range" class="st-range" min="32" max="256" step="32" bind:value={gifMaxColors} disabled={busy} />
                </div>
              {/if}
            {/if}

            {#if activeFmt?.alpha}
              <label class="re-check">
                <input type="checkbox" bind:checked={alphaLumaCut} disabled={busy || source === 'alpha'} />
                <span>Recortar fundo preto → Canal Alpha Transparente (limiar {alphaThreshold})</span>
              </label>
              {#if alphaLumaCut || source === 'alpha'}
                <div class="re-field-row">
                  <span>Limiar Alpha</span>
                  <input type="range" class="st-range" min="4" max="80" step="2" bind:value={alphaThreshold} disabled={busy} />
                </div>
              {/if}
            {/if}

            <div class="re-field-row">
              <span>Nome base</span>
              <input class="mq-input" style="flex:1;" bind:value={fileNameBase} disabled={busy} placeholder="maquinario-render" />
            </div>
          </div>

          <!-- CONTROLE DE EXECUÇÃO + RESULTADO -->
          <div class="re-box re-exec-box">
            {#if errorMsg}
              <div class="re-err">{errorMsg}</div>
            {/if}

            {#if busy}
              <div class="re-prog-head">
                <span class="st-mono" style="color:var(--gold);">{progress.status}</span>
                <span class="st-mono">{progress.elapsedSec.toFixed(1)}s</span>
              </div>
              <div class="re-prog-bar">
                <div class="re-prog-fill" style="width:{mode === 'offline' ? progress.pct : 100}%;"></div>
              </div>
              <div class="mq-row" style="gap:6px; justify-content:flex-end;">
                {#if mode === 'live'}
                  <button type="button" class="mq-btn primary" onclick={stopLiveRender}>■ Parar &amp; Salvar</button>
                {/if}
                <button type="button" class="mq-btn danger" onclick={cancelRender}>Cancelar</button>
              </div>
            {:else}
              <button type="button" class="mq-btn primary re-go-btn" onclick={startRender}>
                <span class="mq-led air"></span>
                {mode === 'offline'
                  ? `RENDERIZAR ${computedTotalFrames} FRAMES (${activeFmt?.ext?.toUpperCase() || 'MP4'})`
                  : `INICIAR GRAVAÇÃO AO VIVO (${activeFmt?.ext?.toUpperCase() || 'MP4'})`}
              </button>
            {/if}

            {#if lastResult && !busy}
              <div class="re-result">
                <div class="mq-row" style="justify-content:space-between; gap:6px;">
                  <strong class="st-mono" style="font-size:10.5px; color:var(--gold);">{lastResult.fileName}</strong>
                  <span class="st-mono" style="font-size:10px; color:var(--muted);">
                    {lastResult.width}×{lastResult.height} · {lastResult.frames}f · {fmtBytes(lastResult.sizeBytes)}
                  </span>
                </div>
                <div class="st-mono" style="font-size:9.5px; color:var(--dim);">
                  Motor: {lastResult.engine}{#if typeof lastResult.avgLuma === 'number'} · Luma média: {lastResult.avgLuma}{/if}
                </div>
                {#if lastResult.allBlack}
                  <div class="re-err">
                    Aviso: todos os {lastResult.frames} frames capturados vieram pretos (verifique se BLACKOUT está ligado, Dimmer em 0% ou a fonte/deck selecionado está vazio).
                  </div>
                {/if}

                {#if lastResult.url && lastResult.mime?.startsWith('video/')}
                  <video class="re-preview" src={lastResult.url} controls loop muted autoplay playsinline></video>
                {:else if lastResult.url && lastResult.mime === 'image/gif'}
                  <img class="re-preview" src={lastResult.url} alt={lastResult.fileName} />
                {/if}

                <div class="mq-row" style="gap:6px; flex-wrap:wrap;">
                  {#if lastResult.url}
                    <button type="button" class="mq-btn primary" onclick={downloadResult}>Baixar .{lastResult.ext.toUpperCase()}</button>
                  {/if}
                  {#if lastResult.blob && (lastResult.mime?.startsWith('video/') || lastResult.mime === 'image/gif')}
                    <button type="button" class="mq-btn gold-active" disabled={importingAcervo} onclick={importIntoAcervo}>
                      {importingAcervo ? 'Salvando…' : '+ Salvar no Acervo / Máscaras'}
                    </button>
                  {/if}
                  {#if lastResult.outputPath}
                    <button type="button" class="mq-btn gold-active" onclick={openRendersFolder}>Abrir Pasta no Disco</button>
                  {/if}
                </div>
              </div>
            {/if}
          </div>
        </div>
      </div>
    </div>
  </div>
{/if}

<style>
  .re-backdrop {
    position: fixed;
    inset: 0;
    z-index: 6400;
    background: rgba(8, 9, 12, 0.76);
    backdrop-filter: blur(6px);
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 16px;
  }
  .re-modal {
    width: min(940px, 100%);
    max-height: calc(100vh - 32px);
    overflow-y: auto;
    background: var(--panel);
    border: 1px solid var(--line-strong);
    border-radius: var(--mq-radius, 4px);
    box-shadow: 0 24px 64px rgba(0, 0, 0, 0.65);
    padding: 14px 16px;
    display: flex;
    flex-direction: column;
    gap: 12px;
    animation: mqPopIn 150ms var(--ease-hw, cubic-bezier(0.2, 0.8, 0.2, 1));
  }
  .re-hdr {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    flex-wrap: wrap;
    padding-bottom: 10px;
    border-bottom: 1px solid var(--line);
    font-family: var(--mono);
    font-size: 11.5px;
    letter-spacing: 0.08em;
  }
  .re-badge {
    font-size: 9px;
    font-weight: 700;
    padding: 2px 6px;
    border: 1px solid var(--gold);
    background: var(--gold-bg);
    color: var(--gold);
    border-radius: var(--mq-radius-sm, 2px);
  }
  .re-sec { display: flex; flex-direction: column; gap: 6px; }
  .re-lbl {
    font-family: var(--mono);
    font-size: 9.5px;
    font-weight: 700;
    letter-spacing: 0.08em;
    color: var(--muted);
  }
  .re-presets {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 6px;
  }
  .re-preset-btn {
    appearance: none;
    text-align: left;
    padding: 7px 9px;
    background: var(--void);
    border: 1px solid var(--line);
    border-radius: var(--mq-radius-sm, 2px);
    color: var(--ink);
    cursor: pointer;
    display: flex;
    flex-direction: column;
    gap: 2px;
    font-family: var(--mono);
    font-size: 10px;
    transition: border-color 110ms ease, background 110ms ease, transform 90ms ease;
  }
  .re-preset-btn:hover:not(:disabled) { border-color: var(--gold); background: var(--card); }
  .re-preset-btn:active:not(:disabled) { transform: scale(0.98); }
  .re-ptag { font-size: 8.5px; color: var(--gold); letter-spacing: 0.1em; font-weight: 700; }

  .re-grid {
    display: grid;
    grid-template-columns: 1.05fr 0.95fr;
    gap: 12px;
    align-items: start;
  }
  .re-col { display: flex; flex-direction: column; gap: 10px; }
  .re-box {
    background: var(--void);
    border: 1px solid var(--line);
    border-radius: var(--mq-radius-sm, 2px);
    padding: 10px 11px;
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .re-seg { display: grid; grid-template-columns: 1fr 1fr; gap: 4px; }
  .re-seg-btn {
    appearance: none;
    padding: 6px 8px;
    background: var(--panel);
    border: 1px solid var(--line);
    border-radius: var(--mq-radius-sm, 2px);
    color: var(--muted);
    font-family: var(--mono);
    font-size: 10px;
    font-weight: 600;
    cursor: pointer;
  }
  .re-seg-btn.active {
    background: var(--gold-bg);
    border-color: var(--gold);
    color: var(--gold);
  }
  .re-hint { margin: 0; font-size: 10px; color: var(--dim); line-height: 1.45; }
  .re-grid-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 5px; }
  .re-choice {
    appearance: none;
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 6px 8px;
    background: var(--panel);
    border: 1px solid var(--line);
    border-radius: var(--mq-radius-sm, 2px);
    color: var(--ink);
    font-family: var(--mono);
    font-size: 10px;
    cursor: pointer;
    text-align: left;
  }
  .re-choice.active { border-color: var(--gold); background: var(--gold-bg); color: var(--gold); }

  .re-fmt-list { display: flex; flex-direction: column; gap: 4px; }
  .re-fmt-btn {
    appearance: none;
    display: flex;
    align-items: center;
    gap: 7px;
    padding: 5px 8px;
    background: var(--panel);
    border: 1px solid var(--line);
    border-radius: var(--mq-radius-sm, 2px);
    color: var(--ink);
    font-family: var(--mono);
    font-size: 10px;
    cursor: pointer;
    text-align: left;
  }
  .re-fmt-btn:hover:not(:disabled) { border-color: var(--line-strong); background: var(--card); }
  .re-fmt-btn.active { border-color: var(--gold); background: var(--gold-bg); }
  .re-fmt-btn.is-locked { opacity: 0.45; cursor: not-allowed; }
  .re-fmt-name { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .re-fmt-ext { font-size: 9px; color: var(--gold); font-weight: 700; }

  .re-field-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    font-family: var(--mono);
    font-size: 10px;
    color: var(--muted);
  }
  .re-calc-bar {
    display: flex;
    justify-content: space-between;
    padding: 6px 8px;
    background: var(--panel);
    border: 1px solid var(--line);
    font-family: var(--mono);
    font-size: 10px;
    color: var(--muted);
  }
  .re-calc-bar strong { color: var(--gold); }
  .re-check {
    display: flex;
    align-items: center;
    gap: 7px;
    font-size: 10.5px;
    color: var(--muted);
    cursor: pointer;
  }
  .re-go-btn {
    width: 100%;
    padding: 10px 12px;
    font-size: 11px;
    font-weight: 700;
    letter-spacing: 0.08em;
  }
  .re-prog-head { display: flex; justify-content: space-between; font-size: 10.5px; }
  .re-prog-bar { height: 7px; background: var(--panel); border: 1px solid var(--line-strong); overflow: hidden; }
  .re-prog-fill { height: 100%; background: var(--gold); transition: width 120ms linear; }
  .re-err {
    padding: 7px 9px;
    border: 1px solid var(--red);
    background: var(--red-bg);
    color: var(--red);
    font-size: 10.5px;
  }
  .re-result {
    border-top: 1px solid var(--line);
    padding-top: 10px;
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .re-preview {
    width: 100%;
    max-height: 148px;
    object-fit: contain;
    background: #050505;
    border: 1px solid var(--line-strong);
  }

  @media (max-width: 820px) {
    .re-presets { grid-template-columns: repeat(2, 1fr); }
    .re-grid { grid-template-columns: 1fr; }
  }
</style>
