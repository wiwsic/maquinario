<script lang="ts">
  import { themeStore, MQ_THEMES, DEFAULT_THEME_ID, DEFAULT_COLOR_MODE } from '$lib/apofenia/theme.svelte';
  import MqIcon from './MqIcon.svelte';

  let popEl = $state<HTMLElement | null>(null);

  $effect(() => {
    if (!themeStore.popoverOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target) return;
      if (popEl && popEl.contains(target)) return;
      if (target.closest('#station-theme-btn')) return;
      themeStore.popoverOpen = false;
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') themeStore.popoverOpen = false;
    };
    document.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  });
</script>

{#if themeStore.popoverOpen}
  <div
    bind:this={popEl}
    class="theme-popover"
    role="dialog"
    aria-label="Tema e Aparência do Maquinário"
  >
    <div class="tp-hdr">
      <span>APARÊNCIA · {themeStore.current.shortLabel.toUpperCase()}</span>
      <button
        type="button"
        class="tp-x"
        onclick={() => { themeStore.popoverOpen = false; }}
        aria-label="Fechar"
      ><MqIcon name="close" size={11} /></button>
    </div>

    <div class="tp-mode-row" role="group" aria-label="Modo de Luminosidade">
      <button
        type="button"
        class="st-btn {themeStore.mode === 'dark' ? 'active' : ''}"
        style="flex:1;"
        onclick={() => themeStore.setMode('dark')}
      >
        <span class="mq-led {themeStore.mode === 'dark' ? 'on' : ''}"></span>
        Escuro (Palco)
      </button>
      <button
        type="button"
        class="st-btn {themeStore.mode === 'light' ? 'active' : ''}"
        style="flex:1;"
        onclick={() => themeStore.setMode('light')}
      >
        <span class="mq-led {themeStore.mode === 'light' ? 'on' : ''}"></span>
        Claro (Estúdio)
      </button>
    </div>

    <div class="tp-list">
      {#each MQ_THEMES as t (t.id)}
        {@const active = themeStore.id === t.id}
        <button
          type="button"
          class="tp-card {active ? 'is-active' : ''}"
          onclick={() => themeStore.setTheme(t.id)}
        >
          <div class="tp-card-top">
            <span class="tp-card-title">
              <span class="mq-led {active ? 'on' : ''}"></span>
              {t.label}
            </span>
            <span class="tp-tag">{t.tag}</span>
          </div>
          <div class="tp-swatches" aria-hidden="true">
            {#each t.swatches as hex}
              <i style="background:{hex};"></i>
            {/each}
          </div>
          <div class="tp-desc">{t.desc}</div>
        </button>
      {/each}
    </div>

    <div class="tp-foot">
      <span class="st-muted">Troca instantânea · 0 impacto no WebGL</span>
      {#if themeStore.id !== DEFAULT_THEME_ID || themeStore.mode !== DEFAULT_COLOR_MODE}
        <button
          type="button"
          class="st-btn mini-btn"
          onclick={() => themeStore.resetDefault()}
        ><MqIcon name="reset" size={11} /> Restaurar Padrão</button>
      {/if}
    </div>
  </div>
{/if}

<style>
  .theme-popover {
    position: fixed;
    top: 56px;
    right: 14px;
    width: min(360px, calc(100vw - 24px));
    max-height: calc(100vh - 76px);
    overflow-y: auto;
    z-index: 6200;
    background: var(--panel);
    border: 1px solid var(--line-strong);
    border-radius: var(--mq-radius, 2px);
    box-shadow: 0 20px 56px var(--shadow);
    padding: 11px 12px;
    display: flex;
    flex-direction: column;
    gap: 9px;
  }
  .tp-hdr {
    display: flex;
    align-items: center;
    justify-content: space-between;
    font-family: var(--mono);
    font-size: 9.5px;
    font-weight: 700;
    letter-spacing: 0.08em;
    color: var(--gold);
    padding-bottom: 6px;
    border-bottom: 1px solid var(--line);
  }
  .tp-x {
    appearance: none;
    width: 22px;
    height: 22px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    border: 1px solid var(--line);
    border-radius: var(--mq-radius-sm, 2px);
    background: var(--card);
    color: var(--muted);
    cursor: pointer;
  }
  .tp-x:hover { color: var(--ink); border-color: var(--line-strong); }
  .tp-mode-row {
    display: flex;
    gap: 5px;
  }
  .tp-list {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .tp-card {
    appearance: none;
    width: 100%;
    text-align: left;
    padding: 8px 9px;
    background: var(--void);
    border: 1px solid var(--line);
    border-radius: var(--mq-radius-sm, 2px);
    color: var(--ink);
    cursor: pointer;
    display: flex;
    flex-direction: column;
    gap: 5px;
    transition: border-color 100ms ease, background 100ms ease;
  }
  .tp-card:hover {
    border-color: var(--line-strong);
    background: var(--card);
  }
  .tp-card.is-active {
    border-color: var(--gold);
    background: var(--gold-bg);
  }
  .tp-card-top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
  }
  .tp-card-title {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    font-family: var(--mono);
    font-size: 11px;
    font-weight: 700;
    color: var(--ink);
  }
  .tp-tag {
    font-family: var(--mono);
    font-size: 8.5px;
    font-weight: 700;
    letter-spacing: 0.06em;
    padding: 1px 5px;
    border: 1px solid var(--line-strong);
    border-radius: var(--mq-radius-sm, 2px);
    color: var(--muted);
    background: var(--panel);
  }
  .tp-card.is-active .tp-tag {
    border-color: var(--gold);
    color: var(--gold);
  }
  .tp-swatches {
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: 3px;
  }
  .tp-swatches i {
    display: block;
    height: 7px;
    border: 1px solid rgba(128, 128, 128, 0.28);
  }
  .tp-desc {
    font-family: var(--sans);
    font-size: 10px;
    line-height: 1.4;
    color: var(--muted);
  }
  .tp-foot {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
    padding-top: 6px;
    border-top: 1px solid var(--line);
  }
</style>
