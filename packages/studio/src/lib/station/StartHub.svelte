<script lang="ts">
  /**
   * StartHub — Tela Inicial / Hub de Entrada (mode='home') e Menu de Escolha de
   * Setlist antes do Palco A/B (mode='stage-picker').
   * Estética concreta WiW: zero emojis, cantos 2px, LEDs 5×5px, hierarquia limpa.
   */
  import MqIcon from './MqIcon.svelte';

  const CURATED_SETS = [
    { id: 'curadoria-hydra',   name: 'Curadoria Hydra',      meta: '6 cenas · modulação' },
    { id: 'physarium-v2',      name: 'PHYSARIUM-v2',         meta: '10 ecossistemas' },
    { id: 'td-pointclouds',    name: 'TD Point Clouds 3D',   meta: '6 paisagens' },
    { id: 'curadoria-p5',      name: 'Curadoria p5.js',      meta: 'OpenProcessing' },
    { id: 'curadoria-shaders', name: 'Shaders Planos',       meta: '4 generativos' },
    { id: 'acervo-wiw',        name: 'Acervo WiW',           meta: 'fxhash' },
    { id: 'base',              name: 'Catálogo Base',        meta: 'A Película / CHAOS' },
  ];

  const QUICK_FIRST_LAYERS = [
    { kind: 'deriva',   label: 'DERIVA',   icon: 'deriva' },
    { kind: 'hydra',    label: 'Hydra',    icon: 'hydra' },
    { kind: 'physarum', label: 'Physarum', icon: 'physarum' },
    { kind: 'p5',       label: 'p5.js',    icon: 'p5' },
    { kind: 'camera',   label: 'Câmera',   icon: 'camera' },
    { kind: 'text',     label: 'Texto',    icon: 'text' },
  ];

  let {
    mode = 'home',
    userSets = [],
    lastShowId = '',
    lastShowName = '',
    hasCreationLayers = false,
    creationSceneName = 'Nova Cena',
    onStartBlankCreate,
    onStartCreateWithLayer,
    onPickSetlist,
    onStartEmptyStage,
    onUseCreationInStage,
    onOpenCatalog,
    onOpenTab,
  }: {
    mode?: 'home' | 'stage-picker';
    userSets?: any[];
    lastShowId?: string;
    lastShowName?: string;
    hasCreationLayers?: boolean;
    creationSceneName?: string;
    onStartBlankCreate: () => void;
    onStartCreateWithLayer: (kind: string) => void;
    onPickSetlist: (showId: string) => void;
    onStartEmptyStage: () => void;
    onUseCreationInStage?: () => void;
    onOpenCatalog: () => void;
    onOpenTab?: (tab: 'master' | 'audio') => void;
  } = $props();
</script>

<section class="sh-wrap {mode === 'stage-picker' ? 'is-picker' : ''}" aria-label={mode === 'home' ? 'Início do Maquinário' : 'Escolher Setlist para o Palco A/B'}>
  <div class="sh-inner">
    {#if mode === 'home'}
      <!-- Cabeçalho editorial WiW -->
      <div class="sh-hero-head">
        <div class="sh-brand-row">
          <div class="sh-mark-box">
            <MqIcon name="mark-m" size={24} />
          </div>
          <div>
            <div class="sh-kicker">ESTAÇÃO VISUAL MODULAR · v1.8</div>
            <h2 class="sh-title">Por onde começar?</h2>
          </div>
        </div>
        <div class="sh-quick-links">
          {#if lastShowId}
            <button type="button" class="sh-btn gold" onclick={() => onPickSetlist(lastShowId)}>
              <span class="mq-led on"></span> Continuar: {lastShowName || lastShowId}
            </button>
          {/if}
          <button type="button" class="sh-btn" onclick={onOpenCatalog}>
            <MqIcon name="blocks" size={13} /> Catálogo
          </button>
          <a href="/curadoria-gifs-mascaras.html" target="_blank" rel="noopener" class="sh-btn">
            <MqIcon name="gif" size={13} /> 20 GIFs Sem Fundo
          </a>
        </div>
      </div>

      <!-- 2 Caminhos Principais: Criação do Zero vs Palco A/B -->
      <div class="sh-columns">
        <!-- 01 · CRIAÇÃO DE CENA (LIMPO) -->
        <article class="sh-card is-primary">
          <div class="sh-card-head">
            <span class="sh-idx">01</span>
            <span class="sh-sec">CRIAÇÃO DE CENA</span>
            <span class="sh-tag">1 PREVIEW · LIMPO</span>
          </div>
          <h3 class="sh-card-title">Criar Cena do Zero</h3>
          <p class="sh-card-desc">
            Abre o estúdio com o canvas 100% limpo e sem setlist rodando. Monte camadas, máscaras, shaders e projeção do zero.
          </p>

          <button type="button" class="sh-cta primary" onclick={onStartBlankCreate}>
            <MqIcon name="create" size={16} />
            <span>Começar Canvas Limpo</span>
          </button>

          <div class="sh-sub-label">OU INICIAR JÁ COM A 1ª CAMADA</div>
          <div class="sh-quick-grid">
            {#each QUICK_FIRST_LAYERS as ql (ql.kind)}
              <button
                type="button"
                class="sh-chip"
                onclick={() => onStartCreateWithLayer(ql.kind)}
              >
                <MqIcon name={ql.icon} size={13} />
                <span>+ {ql.label}</span>
              </button>
            {/each}
          </div>

          <div class="sh-card-foot">
            <button type="button" class="sh-link" onclick={onOpenCatalog}>
              Carregar uma cena pronta do catálogo →
            </button>
          </div>
        </article>

        <!-- 02 · PALCO A/B (ESCOLHER SETLIST) -->
        <article class="sh-card">
          <div class="sh-card-head">
            <span class="sh-idx">02</span>
            <span class="sh-sec">PALCO A/B · AO VIVO</span>
            <span class="sh-tag">DUAL ENGINE · MIXER</span>
          </div>
          <h3 class="sh-card-title">Abrir Setlist no Palco</h3>
          <p class="sh-card-desc">
            Escolha qual setlist ou coleção carregar nos Decks A e B antes de iniciar o mixer ao vivo.
          </p>

          {#if userSets.length > 0}
            <div class="sh-sub-label">MEUS SETS SALVOS ({userSets.length})</div>
            <div class="sh-set-grid">
              {#each userSets as s (s.id)}
                <button type="button" class="sh-set-btn is-user" onclick={() => onPickSetlist(s.id)}>
                  <div class="sh-set-top">
                    <span class="mq-led on"></span>
                    <span class="sh-set-name">{s.name}</span>
                  </div>
                  <span class="sh-set-meta">{s.count ?? 0} cenas · UserData</span>
                </button>
              {/each}
            </div>
          {/if}

          <div class="sh-sub-label">COLEÇÕES CURADAS</div>
          <div class="sh-set-grid">
            {#each CURATED_SETS as cs (cs.id)}
              <button type="button" class="sh-set-btn" onclick={() => onPickSetlist(cs.id)}>
                <div class="sh-set-top">
                  <span class="mq-led"></span>
                  <span class="sh-set-name">{cs.name}</span>
                </div>
                <span class="sh-set-meta">{cs.meta}</span>
              </button>
            {/each}
          </div>

          <div class="sh-card-foot" style="display:flex; justify-content:space-between; gap:8px; flex-wrap:wrap;">
            <button type="button" class="sh-btn" onclick={onStartEmptyStage}>
              <MqIcon name="plus" size={12} /> Abrir Palco Vazio
            </button>
            {#if onOpenTab}
              <div style="display:flex; gap:6px;">
                <button type="button" class="sh-btn" onclick={() => onOpenTab('master')}><MqIcon name="master" size={12} /> Master</button>
                <button type="button" class="sh-btn" onclick={() => onOpenTab('audio')}><MqIcon name="audio" size={12} /> Áudio &amp; MIDI</button>
              </div>
            {/if}
          </div>
        </article>
      </div>
    {:else}
      <!-- MODE = 'stage-picker' (Menu anterior do Palco A/B antes de subir um setlist) -->
      <div class="sh-picker-box">
        <div class="sh-card-head">
          <span class="sh-idx">PALCO A/B</span>
          <span class="sh-sec">SELECIONE UM SETLIST PARA INICIAR OS DECKS</span>
          <span class="sh-tag">STANDBY</span>
        </div>

        <div class="sh-picker-top">
          <div>
            <h2 class="sh-title" style="font-size:20px;">Qual setlist você quer carregar no Palco A/B?</h2>
            <p class="sh-card-desc" style="margin:4px 0 0;">
              Os decks A e B ficam parados até você escolher um setlist abaixo ou iniciar um palco vazio.
            </p>
          </div>
          <div style="display:flex; gap:8px; flex-wrap:wrap;">
            {#if hasCreationLayers && onUseCreationInStage}
              <button type="button" class="sh-btn gold" onclick={onUseCreationInStage}>
                <MqIcon name="stage" size={13} /> Levar "{creationSceneName}" ao Deck A
              </button>
            {/if}
            <button type="button" class="sh-btn" onclick={onStartEmptyStage}>
              <MqIcon name="plus" size={13} /> Palco A/B Vazio
            </button>
            <button type="button" class="sh-btn" onclick={onStartBlankCreate}>
              <MqIcon name="create" size={13} /> Ir para Criação Limpa
            </button>
          </div>
        </div>

        {#if userSets.length > 0}
          <div class="sh-sub-label">MEUS SETS SALVOS ({userSets.length})</div>
          <div class="sh-set-grid cols-3">
            {#each userSets as s (s.id)}
              <button type="button" class="sh-set-btn is-user" onclick={() => onPickSetlist(s.id)}>
                <div class="sh-set-top">
                  <span class="mq-led on"></span>
                  <span class="sh-set-name">{s.name}</span>
                </div>
                <span class="sh-set-meta">{s.count ?? 0} cenas · UserData</span>
              </button>
            {/each}
          </div>
        {/if}

        <div class="sh-sub-label">COLEÇÕES CURADAS</div>
        <div class="sh-set-grid cols-3">
          {#each CURATED_SETS as cs (cs.id)}
            <button type="button" class="sh-set-btn" onclick={() => onPickSetlist(cs.id)}>
              <div class="sh-set-top">
                <span class="mq-led"></span>
                <span class="sh-set-name">{cs.name}</span>
              </div>
              <span class="sh-set-meta">{cs.meta}</span>
            </button>
          {/each}
        </div>
      </div>
    {/if}
  </div>
</section>

<style>
  .sh-wrap {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    padding: 26px 24px 36px;
    background:
      radial-gradient(circle at 20% 0%, rgba(223, 176, 106, 0.05), transparent 46%),
      var(--void);
  }
  .sh-inner {
    max-width: 1180px;
    margin: 0 auto;
    display: flex;
    flex-direction: column;
    gap: 20px;
  }
  .sh-hero-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
    flex-wrap: wrap;
    padding-bottom: 16px;
    border-bottom: 1px solid var(--line-strong);
  }
  .sh-brand-row {
    display: flex;
    align-items: center;
    gap: 14px;
  }
  .sh-mark-box {
    width: 46px;
    height: 46px;
    border: 1px solid var(--gold);
    border-radius: 2px;
    background: var(--card);
    display: flex;
    align-items: center;
    justify-content: center;
    color: var(--ink);
  }
  .sh-kicker {
    font-family: var(--mono);
    font-size: 10px;
    font-weight: 700;
    letter-spacing: 0.1em;
    color: var(--gold);
  }
  .sh-title {
    margin: 2px 0 0;
    font-family: var(--serif);
    font-size: 24px;
    font-weight: 600;
    color: var(--ink);
  }
  .sh-quick-links {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
  }
  .sh-columns {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1.25fr);
    gap: 18px;
    align-items: stretch;
  }
  .sh-card, .sh-picker-box {
    display: flex;
    flex-direction: column;
    gap: 14px;
    padding: 18px 20px;
    border: 1px solid var(--line-strong);
    border-radius: 2px;
    background: var(--panel);
  }
  .sh-card.is-primary {
    border-color: rgba(223, 176, 106, 0.55);
    background: linear-gradient(180deg, rgba(223, 176, 106, 0.05), var(--panel) 38%);
  }
  .sh-card-head {
    display: flex;
    align-items: center;
    gap: 8px;
    font-family: var(--mono);
    font-size: 10px;
    letter-spacing: 0.07em;
  }
  .sh-idx {
    padding: 2px 6px;
    border: 1px solid var(--gold);
    border-radius: 2px;
    color: var(--gold);
    font-weight: 700;
  }
  .sh-sec {
    color: var(--ink);
    font-weight: 700;
  }
  .sh-tag {
    margin-left: auto;
    color: var(--dim);
    font-size: 9.5px;
  }
  .sh-card-title {
    margin: 0;
    font-family: var(--serif);
    font-size: 20px;
    font-weight: 600;
    color: var(--ink);
  }
  .sh-card-desc {
    margin: 0;
    font-family: var(--mono);
    font-size: 11.5px;
    line-height: 1.5;
    color: var(--muted);
  }
  .sh-cta {
    appearance: none;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 10px;
    width: 100%;
    padding: 14px 18px;
    border-radius: 2px;
    font-family: var(--mono);
    font-size: 13px;
    font-weight: 700;
    letter-spacing: 0.04em;
    cursor: pointer;
    transition: filter 100ms ease, transform 80ms ease;
  }
  .sh-cta.primary {
    border: 1px solid var(--gold);
    background: var(--gold);
    color: #11100e;
  }
  .sh-cta.primary:hover { filter: brightness(1.07); }
  .sh-sub-label {
    font-family: var(--mono);
    font-size: 9.5px;
    font-weight: 700;
    letter-spacing: 0.08em;
    color: var(--dim);
    margin-top: 2px;
  }
  .sh-quick-grid {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 7px;
  }
  .sh-chip {
    appearance: none;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    padding: 9px 10px;
    border: 1px solid var(--line-strong);
    border-radius: 2px;
    background: var(--card);
    color: var(--ink);
    font-family: var(--mono);
    font-size: 11px;
    font-weight: 600;
    cursor: pointer;
    transition: border-color 90ms ease, background 90ms ease, color 90ms ease;
  }
  .sh-chip:hover {
    border-color: var(--gold);
    background: var(--gold-bg);
    color: var(--gold);
  }
  .sh-set-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 8px;
  }
  .sh-set-grid.cols-3 {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
  .sh-set-btn {
    appearance: none;
    display: flex;
    flex-direction: column;
    gap: 4px;
    padding: 10px 12px;
    text-align: left;
    border: 1px solid var(--line-strong);
    border-radius: 2px;
    background: var(--card);
    color: var(--ink);
    cursor: pointer;
    transition: border-color 90ms ease, background 90ms ease;
  }
  .sh-set-btn:hover {
    border-color: var(--gold);
    background: var(--gold-bg);
  }
  .sh-set-btn.is-user {
    border-color: rgba(223, 176, 106, 0.42);
  }
  .sh-set-top {
    display: flex;
    align-items: center;
    gap: 7px;
  }
  .sh-set-name {
    font-family: var(--mono);
    font-size: 11.5px;
    font-weight: 700;
    color: var(--ink);
  }
  .sh-set-meta {
    font-family: var(--mono);
    font-size: 10px;
    color: var(--muted);
  }
  .sh-btn {
    appearance: none;
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 8px 12px;
    border: 1px solid var(--line-strong);
    border-radius: 2px;
    background: var(--card);
    color: var(--ink);
    font-family: var(--mono);
    font-size: 11px;
    font-weight: 600;
    cursor: pointer;
    text-decoration: none;
  }
  .sh-btn:hover { border-color: var(--ink); }
  .sh-btn.gold {
    border-color: var(--gold);
    background: var(--gold-bg);
    color: var(--gold);
  }
  .sh-card-foot {
    margin-top: auto;
    padding-top: 10px;
    border-top: 1px solid var(--line);
  }
  .sh-link {
    appearance: none;
    background: transparent;
    border: none;
    padding: 0;
    color: var(--gold);
    font-family: var(--mono);
    font-size: 11px;
    font-weight: 600;
    cursor: pointer;
  }
  .sh-link:hover { text-decoration: underline; }
  .sh-picker-top {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 14px;
    flex-wrap: wrap;
  }
  @media (max-width: 920px) {
    .sh-columns { grid-template-columns: 1fr; }
    .sh-set-grid.cols-3 { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  }
</style>
