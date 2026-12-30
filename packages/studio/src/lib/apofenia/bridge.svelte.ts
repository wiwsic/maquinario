// ═══════════════════════════════════════════════════════════════════════════
// packages/studio/src/lib/apofenia/bridge.svelte.ts
//
// Ponte reativa Svelte 5 (ZERO iframe!) conectando todos os painéis do
// Cockpit Maquinário diretamente ao motor Dual-Engine (`mountMaquinarioStage`).
// ═══════════════════════════════════════════════════════════════════════════

export interface FxCatalogItem {
  id: string;
  label: string;
  category: 'classics' | 'gravura' | 'dither' | 'dados' | 'relevo3d' | 'mosaico' | 'optica';
}

export const FX_CATEGORIES: { id: string; label: string }[] = [
  { id: 'fav',      label: '★ FAV' },
  { id: 'all',      label: 'TODOS' },
  { id: 'relevo3d', label: '3D' },
  { id: 'optica',   label: 'ÓPTICA' },
  { id: 'gravura',  label: 'GRAVURA' },
  { id: 'dados',    label: 'DADOS' },
  { id: 'mosaico',  label: 'MOSAICO' },
  { id: 'dither',   label: 'DITHER' },
  { id: 'classics', label: 'CLÁSSICOS' },
];

export const FX_CATEGORY_TAG: Record<FxCatalogItem['category'], string> = {
  classics: 'CLÁS',
  gravura:  'GRAV',
  dither:   'DITH',
  dados:    'DADO',
  mosaico:  'MOS',
  optica:   'ÓPT',
  relevo3d: '3D',
};

export const FX_CATALOG: FxCatalogItem[] = [
  { id: 'none',                 label: 'Nenhum (OFF)',      category: 'classics' },
  { id: 'engrave',              label: 'Engrave',           category: 'classics' },
  { id: 'feedback',             label: 'Feedback',          category: 'classics' },
  { id: 'ascii',                label: 'ASCII',             category: 'classics' },
  { id: 'halftone',             label: 'Halftone',          category: 'classics' },
  { id: 'contours',             label: 'Contours',          category: 'classics' },
  { id: 'relief',               label: 'Relief',            category: 'classics' },
  { id: 'film-erosion',         label: 'Erosão Mineral',    category: 'gravura' },
  { id: 'kuwahara',             label: 'Kuwahara Óleo',     category: 'gravura' },
  { id: 'turing-morph',         label: 'Turing DoG',        category: 'gravura' },
  { id: 'steel-engrave',        label: 'Gravura Riso',      category: 'gravura' },
  { id: 'mezzotint',            label: 'Mezzotinta',        category: 'gravura' },
  { id: 'weighted-stipple',     label: 'Stipple Ink',       category: 'gravura' },
  { id: 'truchet-labyrinth',    label: 'Truchet',           category: 'gravura' },
  { id: 'spiral-guilloche',     label: 'Espiral Vinil',     category: 'gravura' },
  { id: 'lasercut-paper',       label: 'Corte a Laser',     category: 'gravura' },
  { id: 'bayer-1bit',           label: 'Bayer 1-Bit',       category: 'dither' },
  { id: 'stipple-grain',        label: 'Grão Prata',        category: 'dither' },
  { id: 'atkinson-1bit',        label: 'Atkinson 1-Bit',    category: 'dither' },
  { id: 'pixel-sort',           label: 'Pixel Sort V',      category: 'dados' },
  { id: 'sobel-topo',           label: 'Sobel Topo',        category: 'dados' },
  { id: 'glyph-matrix',         label: 'Matriz Glifos',     category: 'dados' },
  { id: 'quadtree',             label: 'Quadtree HUD',      category: 'dados' },
  { id: 'ridgeline',            label: 'Ridgeline 3D',      category: 'dados' },
  { id: 'vector-field',         label: 'Campo Vetorial',    category: 'dados' },
  { id: 'density-bars',         label: 'Barcode',           category: 'dados' },
  { id: 'marching-iso',         label: 'Marching Mapa',     category: 'dados' },
  { id: 'ascii-v2-editorial',   label: 'ASCII v2',          category: 'dados' },
  { id: 'fm-oscilloscope',      label: 'Osciloscópio FM',   category: 'dados' },
  { id: 'lissajous-xy-grid',    label: 'Lissajous X-Y',     category: 'dados' },
  { id: 'crt-subpixel',         label: 'Subpixel CRT',      category: 'mosaico' },
  { id: 'voronoi-crystal',      label: 'Voronoi Cristal',   category: 'mosaico' },
  { id: 'hex-vasarely',         label: 'Hex Vasarely',      category: 'mosaico' },
  { id: 'flipdot-3d',           label: 'Flip-Dot 3D',       category: 'mosaico' },
  { id: 'origami-tri-facets',   label: 'Facetas Origami',   category: 'mosaico' },
  { id: 'fluted-glass',         label: 'Vidro Canelado',    category: 'optica' },
  { id: 'domain-warp-liquid',   label: 'Domain Warp',       category: 'optica' },
  { id: 'moire-opart',          label: 'Moiré Op-Art',      category: 'optica' },
  { id: 'liquid-chrome-matcap', label: 'Cromo Líquido',     category: 'optica' },
  { id: 'caustics-resin',       label: 'Cáusticas Resina',  category: 'optica' },
  { id: 'relight-3d',           label: 'Relight 3D',        category: 'relevo3d' },
  { id: 'lidar-3d',             label: 'LiDAR 3D',          category: 'relevo3d' },
  { id: 'rutt-etra-3d',         label: 'Rutt-Etra 3D',      category: 'relevo3d' },
  { id: 'axonometric-terraces', label: 'Terraços 3D',       category: 'relevo3d' },
  { id: 'pointcloud-td',        label: 'Point Cloud TD',    category: 'relevo3d' },
  { id: 'voxel-dda',            label: 'Cidade Voxel 3D',   category: 'relevo3d' },
  { id: 'brise-soleil',         label: 'Brise-Soleil 3D',   category: 'relevo3d' },
  { id: 'basalt-hex',           label: 'Basalto Hex 3D',    category: 'relevo3d' },
  { id: 'canyon-strata',        label: 'Fendas Cânion',     category: 'relevo3d' },
];

const _FX_LABEL_MAP = new Map(FX_CATALOG.map((item) => [item.id, item.label]));
export function getFxLabel(id: string): string {
  return _FX_LABEL_MAP.get(id) || id;
}

export const COLOR_FILTERS: { id: string; label: string; dot: string }[] = [
  { id: 'off',      label: 'off',      dot: 'transparent' },
  { id: 'p&b',      label: 'p&b',      dot: '#f2ece2' },
  { id: 'vermelho', label: 'vermelho', dot: '#ff3344' },
  { id: 'laranja',  label: 'laranja',  dot: '#ff8828' },
  { id: 'amarelo',  label: 'amarelo',  dot: '#ffd24c' },
  { id: 'verde',    label: 'verde',    dot: '#44e08a' },
  { id: 'ciano',    label: 'ciano',    dot: '#38d9f5' },
  { id: 'azul',     label: 'azul',     dot: '#5b8dff' },
  { id: 'roxo',     label: 'roxo',     dot: '#b070ff' },
  { id: 'rosa',     label: 'rosa',     dot: '#ff5aa5' },
];

export const FX_OPTIONS = FX_CATALOG.map((x) => x.id);

export const SIGNAL_SOURCES: [string, string][] = [
  ['fft0', 'FFT 0 (Sub)'],
  ['fft1', 'FFT 1 (Bass)'],
  ['fft2', 'FFT 2 (Mid)'],
  ['fft3', 'FFT 3 (High)'],
  ['fft4', 'FFT 4 (Air)'],
  ['rms', 'RMS'],
  ['beat', 'Kick/Beat'],
  ['left', 'Estéreo L'],
  ['right', 'Estéreo R'],
  ['midi', 'MIDI CC'],
  ['bpm_pulse', 'BPM: Pulso 1/4'],
  ['bpm_quarter', 'BPM: Onda 1/4'],
  ['bpm_half', 'BPM: Onda 1/2'],
  ['bpm_bar', 'BPM: Compasso 4/4'],
  ['lfo_sin', 'LFO Seno (Hz)'],
  ['lfo_cos', 'LFO Cosseno (Hz)'],
  ['lfo_tri', 'LFO Tri (Hz)'],
  ['lfo_saw', 'LFO Rampa (Hz)'],
  ['lfo_pulse', 'LFO Pulso (Hz)'],
  ['manual', 'Manual'],
];

export const SHADER_PALETTE_CATS = [
  { id: 'all',       label: 'Todas (40)' },
  { id: 'editorial', label: 'Editorial' },
  { id: 'cinema',    label: 'Cinema' },
  { id: 'tech',      label: 'Azul · HUD' },
  { id: 'neon',      label: 'Palco · Neon' },
  { id: 'mineral',   label: 'Mineral · Riso' },
  { id: 'td',        label: 'TD · 3D' },
] as const;

export const SHADER_COLOR_PRESETS = [
  // Editorial & Papel
  { id: 'pb',           cat: 'editorial', label: 'P&B Puro',       bg: '#08080a', fg: '#f4f2ec', accent: '#f4f2ec' },
  { id: 'pedra',        cat: 'editorial', label: 'Pedra & Ouro',   bg: '#1c1a18', fg: '#ede7dc', accent: '#dfb06a' },
  { id: 'papel',        cat: 'editorial', label: 'Papel Claro',    bg: '#f2efe9', fg: '#1a1917', accent: '#c43629' },
  { id: 'jornal',       cat: 'editorial', label: 'Jornal Nanquim', bg: '#e7e1d3', fg: '#141312', accent: '#141312' },
  { id: 'riso-br',      cat: 'editorial', label: 'Riso Azul/Verm', bg: '#f4efe4', fg: '#1d3f91', accent: '#e62e3d' },
  { id: 'chumbo',       cat: 'editorial', label: 'Chumbo & Prata', bg: '#121318', fg: '#c9ccd6', accent: '#ffffff' },
  { id: 'bauhaus',      cat: 'editorial', label: 'Bauhaus Print',  bg: '#efe9db', fg: '#151822', accent: '#d93829' },
  { id: 'raio-x-inv',   cat: 'editorial', label: 'Raio-X Papel',   bg: '#eef2f5', fg: '#1a2433', accent: '#2962ff' },
  // Cinema & Película
  { id: 'cobre',        cat: 'cinema',    label: 'Cobre',          bg: '#140c0a', fg: '#f2dfd3', accent: '#d9624c' },
  { id: 'noir-carmim',  cat: 'cinema',    label: 'Noir Carmim',    bg: '#070709', fg: '#ece8e4', accent: '#e61c2b' },
  { id: 'sepia-16mm',   cat: 'cinema',    label: 'Sépia 16mm',     bg: '#17110b', fg: '#e6d2b5', accent: '#c88a4b' },
  { id: 'tungstenio',   cat: 'cinema',    label: 'Tungstênio',     bg: '#0b1117', fg: '#f5d8b8', accent: '#39b7d6' },
  { id: 'sodio',        cat: 'cinema',    label: 'Sódio Noturno',  bg: '#0d0b08', fg: '#ffb347', accent: '#ff4d2e' },
  { id: 'vinho',        cat: 'cinema',    label: 'Vinho & Marfim', bg: '#16080d', fg: '#f4ece8', accent: '#b8254a' },
  { id: 'chumbo-sangue',cat: 'cinema',    label: 'Chumbo & Sangue',bg: '#0c0b0e', fg: '#a8abb5', accent: '#d91e2a' },
  { id: 'sepia-turq',   cat: 'cinema',    label: 'Sépia & Turquesa',bg: '#12100d', fg: '#e8d8c2', accent: '#35b8c7' },
  // Azul & Técnico / HUD
  { id: 'azul',         cat: 'tech',      label: 'Ultramarino',    bg: '#0a0f1c', fg: '#dce6ff', accent: '#5a8bff' },
  { id: 'blueprint',    cat: 'tech',      label: 'Blueprint',      bg: '#07172b', fg: '#e8f6ff', accent: '#38c8ff' },
  { id: 'cobalto-ouro', cat: 'tech',      label: 'Cobalto & Ouro', bg: '#081226', fg: '#3b78ff', accent: '#f0b95b' },
  { id: 'artico',       cat: 'tech',      label: 'Ártico Gelo',    bg: '#0a1118', fg: '#d8f1ff', accent: '#70d6ff' },
  { id: 'sonar',        cat: 'tech',      label: 'Sonar Abissal',  bg: '#040b12', fg: '#5cd6e6', accent: '#ff3b5c' },
  { id: 'cianotipia',   cat: 'tech',      label: 'Cianotipia',     bg: '#e8f1f8', fg: '#0f3a6e', accent: '#d93829' },
  { id: 'prata-cobalto',cat: 'tech',      label: 'Prata & Cobalto',bg: '#090c14', fg: '#cfd6e6', accent: '#3b82f6' },
  // Palco & Neon
  { id: 'uv',           cat: 'neon',      label: 'Ultravioleta',   bg: '#0c0718', fg: '#e8dcff', accent: '#a66bff' },
  { id: 'magenta',      cat: 'neon',      label: 'Magenta Laser',  bg: '#0d0612', fg: '#ffd6f2', accent: '#ff2e93' },
  { id: 'ambar-crt',    cat: 'neon',      label: 'Âmbar Terminal', bg: '#0c0905', fg: '#ffb84d', accent: '#ff6a00' },
  { id: 'infra',        cat: 'neon',      label: 'Infravermelho',  bg: '#110509', fg: '#ff5c4d', accent: '#ffd24c' },
  { id: 'brutalista',   cat: 'neon',      label: 'Brutalista',     bg: '#0a0a0a', fg: '#f5d836', accent: '#ffffff' },
  { id: 'laser-verm',   cat: 'neon',      label: 'Laser Vermelho', bg: '#080406', fg: '#ff2a3c', accent: '#fff0f2' },
  { id: 'vapor-dusk',   cat: 'neon',      label: 'Vapor Dusk',     bg: '#0f071c', fg: '#ff70a6', accent: '#5ce1e6' },
  // Mineral & Riso
  { id: 'terracota',    cat: 'mineral',   label: 'Terracota',      bg: '#1a100c', fg: '#f2d5c4', accent: '#d45c3c' },
  { id: 'ocre',         cat: 'mineral',   label: 'Ocre & Carvão',  bg: '#f0e2c4', fg: '#1e1a16', accent: '#b85d19' },
  { id: 'ametista',     cat: 'mineral',   label: 'Ametista',       bg: '#130d1a', fg: '#e6dff0', accent: '#c084fc' },
  { id: 'coral-indigo', cat: 'mineral',   label: 'Coral & Índigo', bg: '#111226', fg: '#ffd4c7', accent: '#ff5e5b' },
  { id: 'petroleo',     cat: 'mineral',   label: 'Petróleo & Sal', bg: '#06110e', fg: '#d4f5ea', accent: '#2eb896' },
  { id: 'kintsugi',     cat: 'mineral',   label: 'Kintsugi Ouro',  bg: '#0d0c0b', fg: '#c8bfb2', accent: '#e8b94f' },
  // TD · 3D & Point Cloud
  { id: 'td-cyan-amb',  cat: 'td',        label: 'TD Cyan/Âmbar',  bg: '#05080f', fg: '#78d5ff', accent: '#ffb347' },
  { id: 'td-lidar',     cat: 'td',        label: 'LiDAR Térmico',  bg: '#05060c', fg: '#7c5cff', accent: '#ff4b5c' },
  { id: 'td-obsidian',  cat: 'td',        label: 'Obsidiana & Ouro',bg: '#060608', fg: '#e6dec8', accent: '#dfb06a' },
  { id: 'td-phosphor',  cat: 'td',        label: 'Fósforo P31',    bg: '#040a07', fg: '#78f5c4', accent: '#ffffff' },
];

function createMaquinarioBridge() {
  let stageState = $state<any>(null);
  let runtimeHandle = $state<any>(null);
  let toastMsg = $state('');
  let toastAccent = $state<'blue' | 'red' | 'purple'>('blue');
  let toastTimer: any = null;

  function notify(msg: string, accent: 'blue' | 'red' | 'purple' = 'blue') {
    toastMsg = msg;
    toastAccent = accent;
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toastMsg = '';
    }, 2400);
  }

  function attachRuntime(handle: any) {
    runtimeHandle = handle;
    if (handle && typeof handle.getState === 'function') {
      stageState = handle.getState();
    }
  }

  function setState(next: any) {
    stageState = next;
  }

  function send(action: string, payload?: any) {
    if (runtimeHandle && typeof runtimeHandle.dispatch === 'function') {
      runtimeHandle.dispatch(action, payload);
    }
  }

  async function requestThumbnail(): Promise<string> {
    if (runtimeHandle && typeof runtimeHandle.captureThumbnail === 'function') {
      return runtimeHandle.captureThumbnail();
    }
    return '';
  }

  return {
    get state() { return stageState; },
    get connected() { return Boolean(runtimeHandle); },
    get runtime() { return runtimeHandle; },
    get toastMsg() { return toastMsg; },
    get toastAccent() { return toastAccent; },
    attachRuntime,
    setState,
    send,
    notify,
    requestThumbnail,
  };
}

export const stageBridge = createMaquinarioBridge();
