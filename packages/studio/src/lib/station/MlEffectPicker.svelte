<script lang="ts">
  // ═══════════════════════════════════════════════════════════════════════════
  // packages/studio/src/lib/station/MlEffectPicker.svelte
  //
  // Seletor Visual de Machine Learning (18 efeitos curados · MediaPipe + CV):
  //   - Cards com mini-preview SVG ilustrativo para cada efeito, nome completo,
  //     descrição de 1 linha, categoria e tag do motor neural.
  //   - Filtro por categoria + busca rápida.
  //   - Painel superior de ajuste fino usando os nomes, faixas e defaults reais
  //     (`ef.params[0..2]`) de cada efeito + toggle ☀️ Auto-Luz.
  // ═══════════════════════════════════════════════════════════════════════════
  import { stageBridge } from '$lib/apofenia/bridge.svelte';

  let {
    effectId = 'none',
    mlP1 = null,
    mlP2 = null,
    mlP3 = null,
    mlBoostLight = false,
    nodeId = '',
    scope = 'scene',
    paramMods = {},
    onChange,
    onOpenMod,
  }: {
    effectId?: string;
    mlP1?: number | null;
    mlP2?: number | null;
    mlP3?: number | null;
    mlBoostLight?: boolean;
    nodeId?: string;
    scope?: 'scene' | 'master';
    paramMods?: Record<string, any>;
    onChange: (patch: Record<string, any>) => void;
    onOpenMod?: (ev: MouseEvent, key: string, label: string, ltNodeId?: string, ltScope?: 'scene' | 'master', paramMeta?: { min: number; max: number; step?: number; value: number }) => void;
  } = $props();

  let st = $derived(stageBridge.state);
  let effects = $derived<any[]>((st?.visionML?.effects || []).filter((e: any) => e.id !== 'none'));
  let modelsStatus = $derived<Record<string, string>>(st?.visionML?.models || {});
  let mlSignals = $derived<Record<string, number>>(st?.visionML?.signals || {});

  let activeCat = $state('all');
  let search = $state('');

  const CATS = [
    { id: 'all', label: 'Todos (18)' },
    { id: 'Corpo & Silhueta', label: 'Corpo & Silhueta' },
    { id: 'Pose & Mãos', label: 'Pose & Mãos' },
    { id: 'Detecção & Escuro', label: 'Detecção & Escuro' },
  ];

  const DESC_MAP: Record<string, string> = {
    'ml-01-body-aura':            'Recorta o corpo em tempo real e contorna com aura luminosa Sobel.',
    'ml-02-portal-silhouette':    'Preenche a silhueta com ondas cinéticas Rutt-Etra sobre o fundo.',
    'ml-16-multiclass-body':      'Separa pele, roupa, cabelo e fundo com hachura editorial.',
    'ml-17-monocular-depth':      'Curvas de nível topográficas Z + mapa térmico da figura.',
    'ml-18-lidar-pointcloud':     'Projeta a silhueta como nuvem de pontos LiDAR 2.5D giratória.',
    'ml-20-silhouette-echoes':    'Cascata cronológica de 3 a 9 ecos de silhueta com zoom.',
    'ml-new-01-topo-ripples':     'Anéis topográficos concêntricos irradiando da borda do corpo.',
    'ml-new-03-cutout-fx':        'Corpo nítido sobre fundo destruído em halftone/scanline/void.',
    'ml-03-pose-skeleton':        'Esqueleto vetorial limpo com 33 articulações corporais reais.',
    'ml-21-pose-delaunay':        'Triangulação poligonal Bauhaus conectando os 33 pontos da pose.',
    'ml-05-hands-magnetic':       'Arcos de campo magnético entre as mãos reagindo ao Pinch.',
    'ml-new-02-constellation':    'Fusão de pose (33pts) + 2 mãos (42pts) em teia de proximidade.',
    'ml-new-04-hand-theremin':    'Grade 3D controlada pelas 2 mãos (gera sinais contínuos X/Y/Pinch).',
    'ml-new-05-face-blendshapes': 'Malha facial + 52 expressões (boca, piscada, sobrancelha → sinais).',
    'ml-15-coco-detector':        'HUD de vigilância com caixas e grafo neural (80 classes COCO).',
    'cv-09-temporal-ghost':       'Rastros fosforescentes só de movimento (CV instantâneo, 0ms GPU).',
    'cv-10-blob-hud':             'Rastreia manchas/corpos em zonas L/C/R com mira tática e térmica.',
    'cv-13-night-vision-ink':     'Auto-ganho para palco escuro + denoise temporal + traço nanquim.',
  };

  let activeEffect = $derived<any>(effects.find((e: any) => e.id === effectId) || null);

  let filteredEffects = $derived.by(() => {
    const q = search.trim().toLowerCase();
    return effects.filter((e: any) => {
      if (activeCat !== 'all' && e.cat !== activeCat) return false;
      if (q) {
        const hay = `${e.num || ''} ${e.name || ''} ${e.cat || ''} ${DESC_MAP[e.id] || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  });

  function motorBadge(need: string[] = []): string {
    if (!need || need.length === 0) return 'CV 60fps';
    return need.map((k) => k.toUpperCase()).join(' + ');
  }

  function paramVal(pDef: any, idx: number): number {
    const cur = idx === 0 ? mlP1 : idx === 1 ? mlP2 : mlP3;
    return cur !== null && cur !== undefined && Number.isFinite(Number(cur)) ? Number(cur) : Number(pDef.val ?? pDef.min ?? 0);
  }

  function setParam(idx: number, val: number) {
    if (idx === 0) onChange({ mlP1: val });
    else if (idx === 1) onChange({ mlP2: val });
    else onChange({ mlP3: val });
  }

  function selectEffect(id: string) {
    if (id === 'none') {
      onChange({ mlEffect: 'none' });
      return;
    }
    const ef = effects.find((e: any) => e.id === id);
    onChange({
      mlEffect: id,
      mlP1: ef?.params?.[0]?.val ?? null,
      mlP2: ef?.params?.[1]?.val ?? null,
      mlP3: ef?.params?.[2]?.val ?? null,
    });
  }
</script>

{#snippet renderPreviewSvg(id: string)}
  <svg class="ml-thumb-svg" viewBox="0 0 64 40" aria-hidden="true">
    <rect width="64" height="40" rx="3" fill="#12100e" />
    {#if id === 'ml-01-body-aura'}
      <circle cx="32" cy="12" r="5" fill="none" stroke="#d9624c" stroke-width="2.4" opacity="0.45" />
      <path d="M19 37 C20 22, 44 22, 45 37" fill="none" stroke="#d9624c" stroke-width="3.2" opacity="0.45" />
      <circle cx="32" cy="12" r="4" fill="#ede7dc" />
      <path d="M21 37 C22 24, 42 24, 43 37 Z" fill="#ede7dc" />
    {:else if id === 'ml-02-portal-silhouette'}
      {#each [6, 12, 18, 24, 30, 36] as y}
        <path d="M4 {y} Q22 {y - 3} 32 {y + 2} T60 {y}" fill="none" stroke="#789cf5" stroke-width="1.2" opacity="0.65" />
      {/each}
      <circle cx="32" cy="12" r="4.5" fill="#12100e" stroke="#dfb06a" stroke-width="1.4" />
      <path d="M21 38 C22 22, 42 22, 43 38 Z" fill="#12100e" stroke="#dfb06a" stroke-width="1.4" />
    {:else if id === 'ml-16-multiclass-body'}
      <path d="M26 11 C26 6, 38 6, 38 11" fill="#dfb06a" />
      <circle cx="32" cy="13" r="4" fill="#f2d5c4" />
      <path d="M19 38 C21 21, 43 21, 45 38 Z" fill="#789cf5" opacity="0.8" />
      <path d="M22 28 L42 28 M21 33 L43 33" stroke="#12100e" stroke-width="1.2" />
    {:else if id === 'ml-17-monocular-depth'}
      <ellipse cx="32" cy="24" rx="22" ry="13" fill="none" stroke="#789cf5" stroke-width="1.1" opacity="0.55" />
      <ellipse cx="32" cy="22" rx="15" ry="9" fill="none" stroke="#dfb06a" stroke-width="1.2" />
      <ellipse cx="32" cy="20" rx="8" ry="5" fill="#d9624c" opacity="0.7" />
    {:else if id === 'ml-18-lidar-pointcloud'}
      {#each [14, 22, 30, 38, 46, 54] as x}
        {#each [10, 18, 26, 34] as y}
          <circle cx={x + ((y - 20) * 0.15)} cy={y - (Math.abs(x - 32) < 14 ? 4 : 0)} r={Math.abs(x - 32) < 14 ? 1.5 : 0.9} fill={Math.abs(x - 32) < 14 ? '#789cf5' : '#877f73'} />
        {/each}
      {/each}
      <line x1="6" y1="22" x2="58" y2="22" stroke="#d9624c" stroke-width="1" opacity="0.7" />
    {:else if id === 'ml-20-silhouette-echoes'}
      <circle cx="22" cy="14" r="3.5" fill="#b08af7" opacity="0.28" />
      <path d="M14 37 C15 24, 29 24, 30 37 Z" fill="#b08af7" opacity="0.28" />
      <circle cx="28" cy="13" r="3.8" fill="#789cf5" opacity="0.5" />
      <path d="M19 37 C20 23, 36 23, 37 37 Z" fill="#789cf5" opacity="0.5" />
      <circle cx="36" cy="12" r="4.2" fill="#ede7dc" />
      <path d="M26 37 C27 22, 45 22, 46 37 Z" fill="#ede7dc" />
    {:else if id === 'ml-new-01-topo-ripples'}
      <ellipse cx="32" cy="24" rx="25" ry="15" fill="none" stroke="#dfb06a" stroke-width="1" opacity="0.3" />
      <ellipse cx="32" cy="24" rx="19" ry="12" fill="none" stroke="#dfb06a" stroke-width="1.1" opacity="0.55" />
      <ellipse cx="32" cy="24" rx="13" ry="8.5" fill="none" stroke="#d9624c" stroke-width="1.3" opacity="0.85" />
      <circle cx="32" cy="19" r="3.5" fill="#ede7dc" />
      <path d="M25 32 C26 24, 38 24, 39 32 Z" fill="#ede7dc" />
    {:else if id === 'ml-new-03-cutout-fx'}
      {#each [8, 16, 24, 32, 40, 48, 56] as x}
        {#each [8, 16, 24, 32] as y}
          <circle cx={x} cy={y} r="1.4" fill="#37322d" />
        {/each}
      {/each}
      <circle cx="32" cy="12" r="4.5" fill="#ede7dc" />
      <path d="M21 38 C22 22, 42 22, 43 38 Z" fill="#ede7dc" />
    {:else if id === 'ml-03-pose-skeleton'}
      <g stroke="#789cf5" stroke-width="1.6" stroke-linecap="round">
        <line x1="32" y1="10" x2="32" y2="23" />
        <line x1="20" y1="16" x2="44" y2="16" />
        <line x1="20" y1="16" x2="15" y2="24" />
        <line x1="44" y1="16" x2="49" y2="10" />
        <line x1="32" y1="23" x2="25" y2="35" />
        <line x1="32" y1="23" x2="39" y2="35" />
      </g>
      {#each [[32,9],[20,16],[44,16],[15,24],[49,10],[32,23],[25,35],[39,35]] as [cx,cy]}
        <circle {cx} {cy} r="2" fill="#dfb06a" />
      {/each}
    {:else if id === 'ml-21-pose-delaunay'}
      <polygon points="32,8 20,17 44,17" fill="#d9624c" opacity="0.4" stroke="#ede7dc" stroke-width="1" />
      <polygon points="20,17 44,17 32,27" fill="#789cf5" opacity="0.4" stroke="#ede7dc" stroke-width="1" />
      <polygon points="20,17 14,34 32,27" fill="#dfb06a" opacity="0.35" stroke="#ede7dc" stroke-width="1" />
      <polygon points="44,17 50,34 32,27" fill="#b08af7" opacity="0.35" stroke="#ede7dc" stroke-width="1" />
    {:else if id === 'ml-05-hands-magnetic'}
      <circle cx="18" cy="21" r="6" fill="none" stroke="#dfb06a" stroke-width="1.3" />
      <circle cx="46" cy="21" r="6" fill="none" stroke="#dfb06a" stroke-width="1.3" />
      <path d="M18 21 Q32 8 46 21 M18 21 Q32 34 46 21 M18 21 L46 21" fill="none" stroke="#b08af7" stroke-width="1.2" />
      <circle cx="18" cy="21" r="2.2" fill="#d9624c" />
      <circle cx="46" cy="21" r="2.2" fill="#d9624c" />
    {:else if id === 'ml-new-02-constellation'}
      <g stroke="#789cf5" stroke-width="0.9" opacity="0.65">
        <line x1="12" y1="14" x2="26" y2="10" /><line x1="26" y1="10" x2="40" y2="15" />
        <line x1="40" y1="15" x2="52" y2="11" /><line x1="26" y1="10" x2="32" y2="25" />
        <line x1="12" y1="14" x2="20" y2="30" /><line x1="20" y1="30" x2="32" y2="25" />
        <line x1="32" y1="25" x2="46" y2="31" /><line x1="40" y1="15" x2="46" y2="31" />
      </g>
      {#each [[12,14],[26,10],[40,15],[52,11],[20,30],[32,25],[46,31]] as [cx,cy]}
        <circle {cx} {cy} r="2" fill="#ede7dc" />
      {/each}
    {:else if id === 'ml-new-04-hand-theremin'}
      <path d="M8 32 L56 32 M14 24 L50 24 M20 16 L44 16 M32 8 L32 36" stroke="#37322d" stroke-width="1" />
      <circle cx="20" cy="18" r="4" fill="none" stroke="#dfb06a" stroke-width="1.5" />
      <circle cx="44" cy="24" r="4" fill="none" stroke="#789cf5" stroke-width="1.5" />
      <line x1="20" y1="18" x2="44" y2="24" stroke="#d9624c" stroke-width="1.5" stroke-dasharray="2 2" />
    {:else if id === 'ml-new-05-face-blendshapes'}
      <ellipse cx="32" cy="20" rx="11" ry="14" fill="none" stroke="#dfb06a" stroke-width="1.2" />
      <circle cx="27" cy="16" r="1.8" fill="#789cf5" />
      <circle cx="37" cy="16" r="1.8" fill="#789cf5" />
      <path d="M26 25 Q32 30 38 25" fill="none" stroke="#d9624c" stroke-width="1.8" stroke-linecap="round" />
    {:else if id === 'ml-15-coco-detector'}
      <rect x="10" y="8" width="22" height="24" fill="none" stroke="#d9624c" stroke-width="1.4" />
      <rect x="10" y="8" width="12" height="5" fill="#d9624c" />
      <rect x="37" y="13" width="18" height="19" fill="none" stroke="#789cf5" stroke-width="1.3" />
      <line x1="32" y1="20" x2="37" y2="20" stroke="#dfb06a" stroke-width="1" stroke-dasharray="2 2" />
    {:else if id === 'cv-09-temporal-ghost'}
      <path d="M10 26 Q24 8 38 22 T56 14" fill="none" stroke="#b08af7" stroke-width="4" opacity="0.28" stroke-linecap="round" />
      <path d="M12 26 Q26 10 40 22 T56 14" fill="none" stroke="#ede7dc" stroke-width="1.8" stroke-linecap="round" />
    {:else if id === 'cv-10-blob-hud'}
      <circle cx="22" cy="20" r="7" fill="#d9624c" opacity="0.45" />
      <circle cx="44" cy="18" r="5" fill="#dfb06a" opacity="0.5" />
      <path d="M22 10 V30 M12 20 H32 M44 11 V25 M37 18 H51" stroke="#ede7dc" stroke-width="1" />
    {:else}
      <path d="M8 32 Q18 14 28 24 T48 12 L56 26" fill="none" stroke="#ede7dc" stroke-width="1.6" />
      <path d="M8 24 Q20 8 34 18 T56 16" fill="none" stroke="#877f73" stroke-width="1" />
    {/if}
  </svg>
{/snippet}

<div class="ml-picker">
  <!-- ═══ TOP BAR + ACTIVE EFFECT CONTROL CARD ═══════════════════════════ -->
  <div class="ml-head">
    <div class="mq-row" style="gap:5px;">
      <span class="st-mono" style="font-size:10px; color:var(--gold); font-weight:700; letter-spacing:0.06em;">
        🧠 MACHINE LEARNING ({effects.length} EFEITOS)
      </span>
      {#if activeEffect}
        <button type="button" class="mq-btn mini danger" onclick={() => selectEffect('none')}>✕ Desligar ML</button>
      {/if}
    </div>
    <button
      type="button"
      class="mq-btn mini {mlBoostLight ? 'gold-active' : ''}"
      onclick={() => onChange({ mlBoostLight: !mlBoostLight })}
      title="Clareia a imagem automaticamente antes da IA (ideal para palcos escuros)"
    >☀️ Auto-Luz {mlBoostLight ? 'ON' : 'OFF'}</button>
  </div>

  {#if activeEffect}
    <div class="ml-active-card">
      <div class="ml-active-top">
        {@render renderPreviewSvg(activeEffect.id)}
        <div class="ml-active-meta">
          <div class="mq-row" style="gap:5px;">
            <span class="ml-num">#{activeEffect.num}</span>
            <strong>{activeEffect.name}</strong>
          </div>
          <div class="ml-desc">{DESC_MAP[activeEffect.id] || activeEffect.cat}</div>
          <div class="mq-row" style="gap:4px; margin-top:2px;">
            <span class="ml-tag">{motorBadge(activeEffect.need)}</span>
            {#each activeEffect.need || [] as mk}
              {@const ms = modelsStatus[mk] || 'idle'}
              <span class="ml-tag {ms === 'ok' ? 'ok' : ''}">
                {mk.toUpperCase()}: {ms === 'ok' ? '● Pronto' : ms === 'loading' ? '⏳ Baixando…' : ms === 'err' ? '✕ Erro' : '○ Lazy'}
              </span>
            {/each}
          </div>
        </div>
      </div>

      <!-- Real named parameters for THIS ML effect (click label to modulate via ML/Audio/LFO!) -->
      {#if (activeEffect.params || []).length > 0}
        <div class="ml-params">
          {#each activeEffect.params as pDef, idx (pDef.id)}
            {@const curV = paramVal(pDef, idx)}
            {@const mKey = nodeId ? `lt:${nodeId}:mlP${idx + 1}` : ''}
            {@const hasMod = Boolean(mKey && paramMods && paramMods[mKey])}
            <div class="mq-param-row" style="grid-template-columns:116px 1fr 48px;">
              {#if onOpenMod && mKey}
                <button
                  type="button"
                  class="mq-param-lbl {hasMod ? 'is-mod' : ''}"
                  onclick={(e) => onOpenMod?.(e, mKey, `${activeEffect.name} · ${pDef.label}`, nodeId, scope, { min: pDef.min, max: pDef.max, step: pDef.step, value: curV })}
                  title="Clique para modular este parâmetro com Mãos/Boca ML, Áudio ou LFO!"
                >{hasMod ? `⚡ ${pDef.label}` : pDef.label}</button>
              {:else}
                <span class="st-mono" style="font-size:10px; color:var(--muted);">{pDef.label}</span>
              {/if}
              <input
                type="range"
                class="st-range"
                min={pDef.min}
                max={pDef.max}
                step={pDef.step}
                value={curV}
                oninput={(e) => setParam(idx, Number((e.currentTarget as HTMLInputElement).value))}
              />
              <span class="st-mono" style="text-align:right; color:var(--ink); font-size:10.5px;">
                {pDef.step >= 1 ? Math.round(curV) : curV.toFixed(2)}
              </span>
            </div>
          {/each}
        </div>
      {/if}

      {#if st?.visionML?.active}
        <div class="ml-sig-strip st-mono">
          <span>MOV {Math.round((mlSignals.ml_motion || 0) * 100)}%</span>
          <span>CORPO {Math.round((mlSignals.ml_body || 0) * 100)}%</span>
          <span>BRAÇOS {Math.round((mlSignals.ml_spread || 0) * 100)}%</span>
          <span>PINCH {Math.round((mlSignals.ml_pinch_l || 0) * 100)}%</span>
          <span>BOCA {Math.round((mlSignals.ml_mouth || 0) * 100)}%</span>
        </div>
      {/if}
    </div>
  {/if}

  <!-- ═══ FILTER & SEARCH BAR ════════════════════════════════════════════ -->
  <div class="mq-row" style="gap:4px;">
    <input class="mq-input" style="flex:1;" placeholder="Buscar efeito ML (ex.: esqueleto, lidar, aura, escuro)…" bind:value={search} />
    <button
      type="button"
      class="mq-btn mini {!activeEffect ? 'primary' : ''}"
      onclick={() => selectEffect('none')}
    >OFF</button>
  </div>
  <div class="mq-row" style="gap:3px;">
    {#each CATS as c (c.id)}
      <button
        type="button"
        class="mq-btn mini {activeCat === c.id ? 'gold-active' : ''}"
        onclick={() => (activeCat = c.id)}
      >{c.label}</button>
    {/each}
  </div>

  <!-- ═══ VISUAL CARDS GRID (MINI-PREVIEW + NOME COMPLETO + DESCRIÇÃO) ═══ -->
  <div class="ml-grid">
    {#each filteredEffects as ef (ef.id)}
      {@const isSel = effectId === ef.id}
      <button
        type="button"
        class="ml-card {isSel ? 'is-selected' : ''}"
        onclick={() => selectEffect(ef.id)}
        title="{ef.name} — {DESC_MAP[ef.id] || ef.cat}"
      >
        {@render renderPreviewSvg(ef.id)}
        <div class="ml-card-info">
          <div class="ml-card-title">
            <span class="ml-num">#{ef.num}</span>
            <span class="ml-name">{ef.name}</span>
          </div>
          <div class="ml-card-desc">{DESC_MAP[ef.id] || ef.cat}</div>
          <div class="ml-card-foot">
            <span class="ml-tag">{motorBadge(ef.need)}</span>
            <span class="ml-cat">{ef.cat}</span>
          </div>
        </div>
      </button>
    {/each}
  </div>
</div>

<style>
  .ml-picker {
    display: flex;
    flex-direction: column;
    gap: 7px;
  }
  .ml-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
    flex-wrap: wrap;
  }
  .ml-active-card {
    background: rgba(176, 138, 247, 0.08);
    border: 1px solid rgba(176, 138, 247, 0.55);
    border-radius: 7px;
    padding: 8px;
    display: flex;
    flex-direction: column;
    gap: 7px;
  }
  .ml-active-top {
    display: flex;
    align-items: center;
    gap: 9px;
  }
  .ml-active-meta {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
  .ml-active-meta strong { font-size: 12px; color: var(--ink); }
  .ml-desc { font-size: 10.5px; color: var(--muted); line-height: 1.35; }
  .ml-params {
    display: flex;
    flex-direction: column;
    gap: 4px;
    padding-top: 6px;
    border-top: 1px solid var(--line);
  }
  .ml-sig-strip {
    display: flex;
    justify-content: space-between;
    gap: 6px;
    flex-wrap: wrap;
    font-size: 9.5px;
    color: var(--gold);
    padding-top: 5px;
    border-top: 1px solid var(--line);
  }

  .ml-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(225px, 1fr));
    gap: 6px;
  }
  .ml-card {
    appearance: none;
    display: flex;
    align-items: flex-start;
    gap: 8px;
    padding: 6px 7px;
    border-radius: 7px;
    background: var(--void);
    border: 1px solid var(--line);
    color: var(--ink);
    text-align: left;
    cursor: pointer;
    transition: border-color 110ms ease, background 110ms ease;
  }
  .ml-card:hover {
    background: var(--card);
    border-color: var(--line-strong);
  }
  .ml-card.is-selected {
    background: rgba(176, 138, 247, 0.14);
    border-color: var(--purple);
    box-shadow: inset 3px 0 0 var(--purple);
  }
  .ml-thumb-svg {
    width: 64px;
    height: 40px;
    flex-shrink: 0;
    border-radius: 4px;
    border: 1px solid var(--line-strong);
    background: #12100e;
  }
  .ml-card-info {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
  .ml-card-title {
    display: flex;
    align-items: baseline;
    gap: 4px;
    line-height: 1.2;
  }
  .ml-num {
    font-family: var(--mono);
    font-size: 9.5px;
    color: var(--gold);
    font-weight: 700;
    flex-shrink: 0;
  }
  .ml-name {
    font-size: 11px;
    font-weight: 600;
    color: var(--ink);
  }
  .ml-card-desc {
    font-size: 9.5px;
    color: var(--muted);
    line-height: 1.3;
    display: -webkit-box;
    -webkit-line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
  }
  .ml-card-foot {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 4px;
    margin-top: 2px;
  }
  .ml-tag {
    font-family: var(--mono);
    font-size: 8.5px;
    font-weight: 700;
    padding: 1px 4px;
    border-radius: 3px;
    background: var(--card);
    border: 1px solid var(--line);
    color: var(--blue);
  }
  .ml-tag.ok {
    color: var(--gold);
    border-color: rgba(223, 176, 106, 0.45);
    background: var(--gold-bg);
  }
  .ml-cat {
    font-size: 9px;
    color: var(--dim);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
</style>
