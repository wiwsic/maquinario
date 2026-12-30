// ═══════════════════════════════════════════════════════════════════════════
// packages/studio/src/lib/apofenia/theme.svelte.ts
//
// Sistema de Temas Comutáveis do Maquinário (v1.9):
//   - Padrão (`default` + `dark`): preserva 100% o design atual WiW sem
//     alterar nenhuma regra existente.
//   - Temas adicionais comutáveis em tempo real (sem recarregar WebGL/FBOs):
//       • `default`   — Padrão WiW (Grafite + Papel + Ouro · Atual Intacto)
//       • `braun`     — 01 · Chassi Braun / TE (Industrial Tátil · Laranja)
//       • `optical`   — 02 · Lab Óptico · Ableton / Linear (Faders · Ciano)
//       • `broadcast` — 03 · Console Broadcast · DaVinci / EIZO (Neutro Tally)
//       • `monolith`  — 04 · Monólito Cibernético · Elektron / WiW (Rack 0px)
//   - Todos suportam Modo Escuro (Palco) e Modo Claro (Estúdio) em OKLCH.
// ═══════════════════════════════════════════════════════════════════════════

export type MqThemeId = 'default' | 'braun' | 'optical' | 'broadcast' | 'monolith';
export type MqColorMode = 'dark' | 'light';

export interface MqThemeDef {
  id: MqThemeId;
  shortLabel: string;
  label: string;
  tag: string;
  desc: string;
  swatches: [string, string, string, string];
}

export const MQ_THEMES: MqThemeDef[] = [
  {
    id: 'default',
    shortLabel: 'Padrão WiW',
    label: 'Padrão WiW (Atual)',
    tag: 'ORIGINAL',
    desc: 'Design atual preservado intacto: Grafite + Papel #ede7dc + Ouro + Carmim, IBM Plex, cantos 2px.',
    swatches: ['#151412', '#ede7dc', '#dfb06a', '#d9624c'],
  },
  {
    id: 'braun',
    shortLabel: 'Braun / TE',
    label: '01 · Chassi Braun / TE',
    tag: 'TÁTIL',
    desc: 'Instrumento industrial tátil: grafite fosco / alumínio anodizado, teclas com micro-chanfro, OLED e Laranja Sinal.',
    swatches: ['#212327', '#e7e6e1', '#f07232', '#47d18c'],
  },
  {
    id: 'optical',
    shortLabel: 'Lab Óptico',
    label: '02 · Lab Óptico (Ableton)',
    tag: 'CALMO',
    desc: 'Ergonomia de estúdio: faders de corpo cheio, cantos suaves 5px, hierarquia calma e Ciano/Cobalto OKLCH.',
    swatches: ['#17191f', '#f6f7f9', '#38bdf8', '#3b82f6'],
  },
  {
    id: 'broadcast',
    shortLabel: 'Broadcast',
    label: '03 · Broadcast (DaVinci/EIZO)',
    tag: 'NEUTRO',
    desc: 'Carvão 100% acromático (zero cast de cor p/ calibrar projeção), dock-panes precisos e Tally Vermelho/Verde/Ciano.',
    swatches: ['#1a1a1a', '#e8e8e8', '#38bdf8', '#ef4444'],
  },
  {
    id: 'monolith',
    shortLabel: 'Monólito',
    label: '04 · Monólito (Elektron/WiW)',
    tag: 'RACK 0PX',
    desc: 'Rack modular 19" + concreto brasileiro: cantos 0px, marcas de registro, seleção invertida e Ocre-Ouro + Fósforo.',
    swatches: ['#151310', '#f3ede3', '#dfb06a', '#45d494'],
  },
];

const STORAGE_KEY = 'maquinario:theme:v1';
const VALID_THEMES = new Set<MqThemeId>(MQ_THEMES.map((t) => t.id));

function loadStored(): { id: MqThemeId; mode: MqColorMode } {
  if (typeof window === 'undefined') return { id: 'default', mode: 'dark' };
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { id: 'default', mode: 'dark' };
    const parsed = JSON.parse(raw);
    const id: MqThemeId = VALID_THEMES.has(parsed?.id) ? parsed.id : 'default';
    const mode: MqColorMode = parsed?.mode === 'light' ? 'light' : 'dark';
    return { id, mode };
  } catch {
    return { id: 'default', mode: 'dark' };
  }
}

function applyToDom(id: MqThemeId, mode: MqColorMode) {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  if (id === 'default' && mode === 'dark') {
    root.removeAttribute('data-mq-theme');
    root.removeAttribute('data-mq-mode');
  } else {
    root.setAttribute('data-mq-theme', id);
    root.setAttribute('data-mq-mode', mode);
  }
}

const initial = loadStored();
applyToDom(initial.id, initial.mode);

class ThemeStore {
  id = $state<MqThemeId>(initial.id);
  mode = $state<MqColorMode>(initial.mode);
  popoverOpen = $state<boolean>(false);

  get current(): MqThemeDef {
    return MQ_THEMES.find((t) => t.id === this.id) || MQ_THEMES[0];
  }

  private persist() {
    applyToDom(this.id, this.mode);
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ id: this.id, mode: this.mode }));
      } catch {}
    }
  }

  setTheme(nextId: MqThemeId) {
    if (!VALID_THEMES.has(nextId)) return;
    this.id = nextId;
    this.persist();
  }

  setMode(nextMode: MqColorMode) {
    this.mode = nextMode === 'light' ? 'light' : 'dark';
    this.persist();
  }

  toggleMode() {
    this.setMode(this.mode === 'dark' ? 'light' : 'dark');
  }

  resetDefault() {
    this.id = 'default';
    this.mode = 'dark';
    this.persist();
  }
}

export const themeStore = new ThemeStore();
