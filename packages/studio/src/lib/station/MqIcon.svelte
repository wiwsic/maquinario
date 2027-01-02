<script lang="ts">
  /**
   * MqIcon — Sistema de ícones SVG ortogonais nascidos do módulo WiW (M invertido).
   * Traço padrão 1.75px · Ponto quadrado modular em currentColor (#ede7dc por padrão).
   */
  interface Props {
    name: string;
    size?: number;
    stroke?: number;
    dot?: string;
    class?: string;
  }

  let { name, size = 14, stroke = 1.75, dot = 'currentColor', class: className = '' }: Props = $props();
</script>

{#if name === 'mark-m'}
  {#if size <= 24}
    <!-- M-01 Óptico (24×18 crispEdges para Topbar & Favicon ≤ 24px: zero blur subpixel) -->
    <svg
      width={Math.round(size * 1.333)}
      height={size}
      viewBox="0 0 24 18"
      fill="currentColor"
      shape-rendering="crispEdges"
      class="mq-ico {className}"
      aria-hidden="true"
    >
      <rect x="0" y="0" width="24" height="3" />
      <rect x="0" y="0" width="3" height="18" />
      <rect x="21" y="0" width="3" height="18" />
      <rect x="10.5" y="0" width="3" height="8" />
      <rect x="10.5" y="12" width="3" height="3" fill={dot} />
    </svg>
  {:else}
    <!-- M-01 · WiW Invertido Puro (458×350 alta resolução) -->
    <svg
      width={Math.round(size * 1.308)}
      height={size}
      viewBox="0 0 458 350"
      fill="currentColor"
      class="mq-ico {className}"
      aria-hidden="true"
    >
      <rect x="0" y="0" width="458" height="54" />
      <rect x="0" y="0" width="54" height="350" />
      <rect x="404" y="0" width="54" height="350" />
      <rect x="202" y="0" width="54" height="162" />
      <rect x="202" y="229" width="54" height="54" fill={dot} />
    </svg>
  {/if}
{:else if name === 'mark-chassis'}
  <!-- M-02 · Placa Chassi App Icon (512×512) -->
  <svg
    width={size}
    height={size}
    viewBox="0 0 512 512"
    fill="currentColor"
    class="mq-ico {className}"
    aria-hidden="true"
  >
    <rect x="16" y="16" width="480" height="480" fill="#141210" stroke="currentColor" stroke-width="16" />
    <g transform="translate(88 122) scale(0.734)">
      <rect x="0" y="0" width="458" height="54" />
      <rect x="0" y="0" width="54" height="350" />
      <rect x="404" y="0" width="54" height="350" />
      <rect x="202" y="0" width="54" height="162" />
      <rect x="202" y="229" width="54" height="54" fill={dot} />
    </g>
  </svg>
{:else}
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    stroke-width={stroke}
    stroke-linecap="square"
    stroke-linejoin="miter"
    class="mq-ico {className}"
    aria-hidden="true"
  >
    {#if name === 'deriva'}
      <path d="M4 5H20M4 5V19M20 5V12M12 5V12" />
      <path d="M16 15H20M15 19H20" />
      <rect x="10" y="15" width="4" height="4" fill={dot} stroke="none" />
    {:else if name === 'hydra'}
      <path d="M3 16H7V8H13V16H17V11H21" />
      <rect x="10" y="10" width="4" height="4" fill={dot} stroke="none" />
    {:else if name === 'physarum'}
      <path d="M5 19V5H19V13M5 12H13V19" />
      <rect x="10" y="7" width="4" height="4" fill={dot} stroke="none" />
      <rect x="16" y="16" width="4" height="4" fill="currentColor" stroke="none" />
    {:else if name === 'p5'}
      <rect x="4" y="4" width="16" height="16" />
      <path d="M4 15L10 9L14 13L20 7" />
      <rect x="15" y="15" width="3" height="3" fill={dot} stroke="none" />
    {:else if name === 'three'}
      <path d="M12 3L20 7.5V16.5L12 21L4 16.5V7.5L12 3Z" />
      <path d="M12 12V21M12 12L20 7.5M12 12L4 7.5" />
      <rect x="10" y="10" width="4" height="4" fill={dot} stroke="none" />
    {:else if name === 'create'}
      <rect x="3" y="4" width="18" height="16" />
      <path d="M12 4V8M12 16V20M3 12H7M17 12H21" />
      <rect x="10" y="10" width="4" height="4" fill={dot} stroke="none" />
    {:else if name === 'stage'}
      <rect x="3" y="4" width="7" height="10" />
      <rect x="14" y="4" width="7" height="10" />
      <path d="M3 19H21" />
      <rect x="10" y="17" width="4" height="4" fill={dot} stroke="none" />
    {:else if name === 'master'}
      <path d="M4 5H20M4 5V19M20 5V19M12 5V11" />
      <rect x="10" y="15" width="4" height="4" fill={dot} stroke="none" />
    {:else if name === 'audio'}
      <path d="M5 19V11M10 19V5M15 19V9M20 19V13" />
      <rect x="8" y="3" width="4" height="4" fill={dot} stroke="none" />
    {:else if name === 'projector'}
      <path d="M14 4H20V10M20 4L11 13" />
      <path d="M10 6H4V20H18V14" />
      <rect x="6" y="14" width="4" height="4" fill={dot} stroke="none" />
    {:else if name === 'spout'}
      <rect x="3" y="6" width="8" height="12" />
      <path d="M11 12H20M17 9L20 12L17 15" />
      <rect x="5" y="10" width="4" height="4" fill={dot} stroke="none" />
    {:else if name === 'rec'}
      <rect x="4" y="4" width="16" height="16" />
      <rect x="9" y="9" width="6" height="6" fill={dot} stroke="none" />
    {:else if name === 'focus'}
      <rect x="3" y="4" width="18" height="16" />
      <path d="M11 4V20" />
      <rect x="5.5" y="10.3" width="3.2" height="3.2" fill={dot} stroke="none" />
    {:else if name === 'save'}
      <path d="M4 4H17L20 7V20H4V4Z" />
      <path d="M8 4V9H15V4" />
      <rect x="9.5" y="13.5" width="5" height="3.5" fill={dot} stroke="none" />
    {:else if name === 'group'}
      <path d="M3 6H10L12 8H21V19H3V6Z" />
      <rect x="6" y="12" width="3.5" height="3.5" fill={dot} stroke="none" />
    {:else if name === 'camera'}
      <rect x="3" y="6" width="18" height="13" />
      <rect x="8.5" y="9.5" width="7" height="6" />
      <rect x="16.5" y="8" width="2.5" height="2.5" fill={dot} stroke="none" />
    {:else if name === 'video'}
      <rect x="3" y="5" width="18" height="14" />
      <path d="M7 5V19M17 5V19" />
      <rect x="10.3" y="10.3" width="3.4" height="3.4" fill={dot} stroke="none" />
    {:else if name === 'image'}
      <rect x="3" y="4" width="18" height="16" />
      <path d="M3 16L9 11L14 15L17 12L21 16" />
      <rect x="14.5" y="7" width="3.2" height="3.2" fill={dot} stroke="none" />
    {:else if name === 'gif'}
      <path d="M17 7H6V12M7 17H18V12" />
      <path d="M15 5L17 7L15 9M9 15L7 17L9 19" />
      <rect x="10.3" y="10.3" width="3.4" height="3.4" fill={dot} stroke="none" />
    {:else if name === 'text'}
      <path d="M5 6H19M12 6V19M9 19H15" />
      <rect x="17" y="15.5" width="3.2" height="3.2" fill={dot} stroke="none" />
    {:else if name === 'ml'}
      <path d="M4 9V4H9M15 4H20V9M20 15V20H15M9 20H4V15" />
      <rect x="9.5" y="9.5" width="5" height="5" fill={dot} stroke="none" />
    {:else if name === 'persona'}
      <path d="M12 9V14M6 10H18M12 14L8 20M12 14L16 20" />
      <rect x="10" y="3" width="4" height="4" fill={dot} stroke="none" />
    {:else if name === 'blocks'}
      <rect x="3" y="4" width="8" height="7" />
      <rect x="13" y="4" width="8" height="7" />
      <rect x="3" y="13" width="8" height="7" />
      <rect x="13" y="13" width="8" height="7" />
      <rect x="5" y="6" width="4" height="3" fill={dot} stroke="none" />
    {:else if name === 'knobs'}
      <rect x="4" y="4" width="16" height="16" />
      <path d="M12 12L17 7" />
      <rect x="10.3" y="10.3" width="3.4" height="3.4" fill={dot} stroke="none" />
    {:else if name === 'faders'}
      <path d="M4 7H20M4 12H20M4 17H20" />
      <rect x="13" y="5" width="3.5" height="4" fill={dot} stroke="none" />
      <rect x="7" y="10" width="3.5" height="4" fill="currentColor" stroke="none" />
      <rect x="15" y="15" width="3.5" height="4" fill="currentColor" stroke="none" />
    {:else if name === 'morph'}
      <rect x="3" y="3" width="18" height="18" />
      <path d="M3 10H21M14 3V21" stroke-width="1" opacity="0.45" />
      <rect x="12" y="8" width="4" height="4" fill={dot} stroke="none" />
    {:else if name === 'fx'}
      <path d="M3.5 18L12 4L20.5 18H3.5Z" />
      <rect x="10" y="12" width="4" height="4" fill={dot} stroke="none" />
    {:else if name === 'eye'}
      <path d="M2 12L7 7H17L22 12L17 17H7L2 12Z" />
      <rect x="10" y="10" width="4" height="4" fill={dot} stroke="none" />
    {:else if name === 'eye-off'}
      <path d="M2 12L7 7H17L22 12L17 17H7L2 12Z" opacity="0.45" />
      <path d="M4 4L20 20" />
    {:else if name === 'push'}
      <path d="M5 19L18 6M11 6H18V13" />
      <rect x="4" y="16" width="3.5" height="3.5" fill={dot} stroke="none" />
    {:else if name === 'mask'}
      <path d="M12 3V8M12 16V21M3 12H8M16 12H21" />
      <rect x="9.8" y="9.8" width="4.4" height="4.4" fill={dot} stroke="none" />
    {:else if name === 'stamp'}
      <path d="M4 20H20M6 16H18V12H6V16ZM9 12V6H15V12" />
      <rect x="10.5" y="7.5" width="3" height="3" fill={dot} stroke="none" />
    {:else if name === 'return'}
      <path d="M9 7L4 12L9 17M4 12H16C18.5 12 20 13.5 20 16V18" />
    {:else if name === 'erase'}
      <path d="M6 6L18 18M18 6L6 18" />
    {:else if name === 'play'}
      <path d="M7 5L19 12L7 19V5Z" />
    {:else if name === 'pause'}
      <path d="M8 5V19M16 5V19" />
    {:else if name === 'seed-void'}
      <rect x="4" y="4" width="16" height="16" />
      <rect x="9.5" y="9.5" width="5" height="5" fill={dot} stroke="none" />
    {:else if name === 'seed-full'}
      <rect x="4" y="4" width="16" height="16" fill="currentColor" opacity="0.25" />
      <rect x="4" y="4" width="16" height="16" />
    {:else if name === 'color'}
      <rect x="4" y="4" width="7" height="16" />
      <rect x="13" y="4" width="7" height="7" fill={dot} stroke="none" />
      <rect x="13" y="13" width="7" height="7" />
    {:else if name === 'blend'}
      <rect x="4" y="4" width="11" height="11" />
      <rect x="9" y="9" width="11" height="11" />
      <rect x="10.5" y="10.5" width="3" height="3" fill={dot} stroke="none" />
    {:else if name === 'layers'}
      <path d="M4 7H20M4 12H20M4 17H20" />
      <rect x="4" y="5" width="4" height="4" fill={dot} stroke="none" />
    {:else if name === 'layout'}
      <rect x="3" y="4" width="18" height="16" />
      <path d="M10 4V20M10 12H21" />
    {:else if name === 'grid'}
      <rect x="3" y="3" width="18" height="18" />
      <path d="M9 3V21M15 3V21M3 9H21M3 15H21" stroke-width="1.25" />
    {:else if name === 'gizmo'}
      <path d="M4 9V4H9M15 4H20V9M20 15V20H15M9 20H4V15" />
      <path d="M12 8V16M8 12H16" />
    {:else if name === 'random'}
      <rect x="4" y="4" width="16" height="16" />
      <rect x="7.5" y="7.5" width="3" height="3" fill={dot} stroke="none" />
      <rect x="13.5" y="13.5" width="3" height="3" fill={dot} stroke="none" />
    {:else if name === 'mirror'}
      <path d="M12 3V21" stroke-dasharray="2 2" />
      <path d="M4 7L9 12L4 17V7ZM20 7L15 12L20 17V7Z" />
    {:else if name === 'lock'}
      <rect x="5" y="11" width="14" height="9" />
      <path d="M8 11V7H16V11" />
      <rect x="10.5" y="14" width="3" height="3" fill={dot} stroke="none" />
    {:else if name === 'unlock'}
      <rect x="5" y="11" width="14" height="9" />
      <path d="M8 11V7H16" />
    {:else if name === 'duplicate'}
      <rect x="8" y="8" width="12" height="12" />
      <path d="M4 16V4H16" />
    {:else if name === 'trash'}
      <path d="M4 7H20M9 7V4H15V7M7 7V20H17V7" />
    {:else if name === 'reset'}
      <path d="M5 12A7 7 0 1 0 7 7M5 4V8H9" />
    {:else if name === 'plus'}
      <path d="M12 5V19M5 12H19" />
    {:else if name === 'minus'}
      <path d="M5 12H19" />
    {:else if name === 'close'}
      <path d="M6 6L18 18M18 6L6 18" />
    {:else if name === 'up'}
      <path d="M6 15L12 9L18 15" />
    {:else if name === 'down'}
      <path d="M6 9L12 15L18 9" />
    {:else if name === 'expand'}
      <path d="M14 4H20V10M10 20H4V14M20 4L13 11M4 20L11 13" />
    {:else if name === 'collapse'}
      <path d="M10 4V10H4M14 20V14H20M4 4L10 10M20 20L14 14" />
    {:else if name === 'code'}
      <path d="M8 7L3 12L8 17M16 7L21 12L16 17M13.5 5L10.5 19" />
    {:else if name === 'cues'}
      <rect x="4" y="5" width="16" height="4" />
      <rect x="4" y="11" width="16" height="4" />
      <rect x="4" y="17" width="10" height="2" fill={dot} stroke="none" />
    {:else if name === 'midi'}
      <rect x="3" y="5" width="18" height="14" />
      <path d="M8 5V13M12 5V13M16 5V13" />
      <rect x="10.3" y="14.5" width="3.4" height="2.5" fill={dot} stroke="none" />
    {:else if name === 'upload'}
      <path d="M12 16V5M7 9L12 4L17 9M4 20H20" />
    {:else if name === 'pin'}
      <rect x="6" y="4" width="12" height="8" />
      <path d="M12 12V20" />
      <rect x="10.3" y="6.3" width="3.4" height="3.4" fill={dot} stroke="none" />
    {:else}
      <!-- Fallback: quadrado modular WiW -->
      <rect x="5" y="5" width="14" height="14" />
      <rect x="10" y="10" width="4" height="4" fill={dot} stroke="none" />
    {/if}
  </svg>
{/if}

<style>
  .mq-ico {
    display: inline-block;
    vertical-align: middle;
    flex-shrink: 0;
  }
</style>
