// ═══════════════════════════════════════════════════════════════════════════
// packages/studio/src/lib/apofenia/workspace.svelte.ts
//
// Modular Draggable / Resizable / Collapsible Cockpit Workspace Manager:
//   - Arraste blocos pelo handle ⋮⋮ (entre colunas ou na mesma coluna)
//   - Redimensione altura pela borda inferior (2× clique = automático)
//   - Minimize (−) ou expanda em largura dupla (2×) qualquer bloco
//   - 3 Mesas Salvas (1·Padrão, 2·Ensaio, 3·Palco) + 2/3/4/Wide colunas +
//     Compacto + Travar Palco (🔒) + Painéis Visíveis
// ═══════════════════════════════════════════════════════════════════════════

export type ColMode = '2' | '3' | '4' | 'wide';
export type DeskId = 0 | 1 | 2;
export type CtrlMode = 'c1' | 'c3';

export interface PanelMeta {
  id: string;
  idx: string;
  label: string;
  tab: 'controls' | 'layers' | 'master' | 'audio';
  defaultCol: number;
  defaultMinimized?: boolean;
}

export const DESK_DEFS: { id: DeskId; shortLabel: string; label: string }[] = [
  { id: 0, shortLabel: '1 · Padrão', label: 'Mesa 1 · Padrão' },
  { id: 1, shortLabel: '2 · Ensaio', label: 'Mesa 2 · Ensaio' },
  { id: 2, shortLabel: '3 · Palco',  label: 'Mesa 3 · Palco' },
];

export const PANEL_DEFS: PanelMeta[] = [
  // Aba 1: Controles
  { id: 'setlist',       idx: '01', label: 'Setlist · Cenas & Decks',      tab: 'controls', defaultCol: 0 },
  { id: 'fx',            idx: '02', label: 'Post-FX · 42 Shaders & Cores', tab: 'controls', defaultCol: 1 },
  { id: 'params',        idx: '03', label: 'Variáveis & _cc da Cena',      tab: 'controls', defaultCol: 2 },
  { id: 'cues',          idx: '04', label: 'Modos / Cues da Cena',         tab: 'controls', defaultCol: 2 },
  { id: 'vmidi',         idx: '05', label: 'Virtual MIDI · XY Morph Pad',  tab: 'controls', defaultCol: 2 },
  { id: 'livecode',      idx: '<>', label: 'Live Code · Hot-Reload',       tab: 'controls', defaultCol: 2, defaultMinimized: true },
  // Aba 2: Camadas & Câmeras
  { id: 'layers',        idx: '06', label: 'Camadas da Cena · GPU',        tab: 'layers',   defaultCol: 0 },
  { id: 'camera',        idx: '07', label: 'Câmeras UVC & Espelhamento',   tab: 'layers',   defaultCol: 1 },
  // Aba 3: ★ Master
  { id: 'master_tpl',    idx: '★1', label: '★ Master Templates & Dimmer',  tab: 'master',   defaultCol: 0 },
  { id: 'master_fx',     idx: '★2', label: '★ Master Post-FX (16-bit)',    tab: 'master',   defaultCol: 1 },
  { id: 'master_layers', idx: '★3', label: '★ Camadas Master (Telão)',     tab: 'master',   defaultCol: 2 },
  // Aba 4: Áudio & MIDI
  { id: 'audio',         idx: '08', label: 'Áudio In · Mesa & 5 Bandas',   tab: 'audio',    defaultCol: 0 },
  { id: 'signals',       idx: '09', label: 'Matriz de Sinais',             tab: 'audio',    defaultCol: 1 },
  { id: 'bpm',           idx: '10', label: 'BPM Clock · Rust OSC/Link',    tab: 'audio',    defaultCol: 1 },
  { id: 'midi',          idx: '11', label: 'Hardware MIDI Learn Global',   tab: 'audio',    defaultCol: 2 },
];

const VALID_IDS = new Set(PANEL_DEFS.map(p => p.id));
const STORAGE_KEY = 'maquinario:workspace:v2';

export interface LayoutData {
  cols: ColMode;
  compact: boolean;
  decksCollapsed: boolean;
  decksScale: 'sm' | 'md' | 'lg';
  order: string[][];
  minimized: string[];
  hidden: string[];
  heights: Record<string, number>;
  spans: Record<string, 1 | 2>;
  ctrlModes: Record<string, CtrlMode>;
}

interface StoredWorkspace {
  activeDesk: DeskId;
  locked: boolean;
  desks: [LayoutData, LayoutData, LayoutData];
}

function makeFactoryDesk(deskId: DeskId): LayoutData {
  const order: string[][] = [[], [], [], []];
  const minimized: string[] = [];
  for (const p of PANEL_DEFS) {
    order[p.defaultCol].push(p.id);
    if (p.defaultMinimized) minimized.push(p.id);
  }
  const base: LayoutData = {
    cols: '3',
    compact: false,
    decksCollapsed: false,
    decksScale: 'md',
    order,
    minimized,
    hidden: [],
    heights: {},
    spans: {},
    ctrlModes: { fx: 'c1', audio: 'c3' },
  };
  if (deskId === 1) {
    // 2 · Ensaio: expand Live Code + larger monitors
    base.minimized = [];
    base.decksScale = 'lg';
  } else if (deskId === 2) {
    // 3 · Palco: compact controls, focus on Setlist + FX + XY Pad
    base.compact = true;
    base.decksScale = 'sm';
    base.minimized = ['livecode'];
  }
  return base;
}

function normalizeLayout(raw: any, deskId: DeskId): LayoutData {
  const def = makeFactoryDesk(deskId);
  if (!raw || typeof raw !== 'object') return def;
  const cols: ColMode = ['2', '3', '4', 'wide'].includes(raw.cols) ? raw.cols : def.cols;
  const compact = Boolean(raw.compact);
  const decksCollapsed = Boolean(raw.decksCollapsed);
  const decksScale = ['sm', 'md', 'lg'].includes(raw.decksScale) ? raw.decksScale : def.decksScale;
  const placed = new Set<string>();
  const order: string[][] = [[], [], [], []];
  if (Array.isArray(raw.order)) {
    for (let ci = 0; ci < 4; ci++) {
      const col = Array.isArray(raw.order[ci]) ? raw.order[ci] : [];
      for (const id of col) {
        if (VALID_IDS.has(id) && !placed.has(id)) {
          order[ci].push(id);
          placed.add(id);
        }
      }
    }
  }
  for (const p of PANEL_DEFS) {
    if (!placed.has(p.id)) {
      order[p.defaultCol].push(p.id);
      placed.add(p.id);
    }
  }
  const minimized = Array.isArray(raw.minimized)
    ? raw.minimized.filter((id: string) => VALID_IDS.has(id))
    : def.minimized;
  const hidden = Array.isArray(raw.hidden)
    ? raw.hidden.filter((id: string) => VALID_IDS.has(id))
    : [];
  const heights: Record<string, number> = {};
  if (raw.heights && typeof raw.heights === 'object') {
    for (const [k, v] of Object.entries(raw.heights)) {
      if (VALID_IDS.has(k) && typeof v === 'number' && v >= 76) heights[k] = Math.round(v);
    }
  }
  const spans: Record<string, 1 | 2> = {};
  if (raw.spans && typeof raw.spans === 'object') {
    for (const [k, v] of Object.entries(raw.spans)) {
      if (VALID_IDS.has(k) && v === 2) spans[k] = 2;
    }
  }
  const ctrlModes: Record<string, CtrlMode> = { ...def.ctrlModes };
  if (raw.ctrlModes && typeof raw.ctrlModes === 'object') {
    for (const [k, v] of Object.entries(raw.ctrlModes)) {
      if (v === 'c1' || v === 'c3') ctrlModes[k] = v;
    }
  }
  return { cols, compact, decksCollapsed, decksScale, order, minimized, hidden, heights, spans, ctrlModes };
}

function loadInitialWorkspace(): StoredWorkspace {
  const defaults: StoredWorkspace = {
    activeDesk: 0,
    locked: false,
    desks: [makeFactoryDesk(0), makeFactoryDesk(1), makeFactoryDesk(2)],
  };
  if (typeof window === 'undefined') return defaults;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw);
    const activeDesk: DeskId = parsed?.activeDesk === 1 || parsed?.activeDesk === 2 ? parsed.activeDesk : 0;
    const locked = Boolean(parsed?.locked);
    return {
      activeDesk,
      locked,
      desks: [
        normalizeLayout(parsed?.desks?.[0], 0),
        normalizeLayout(parsed?.desks?.[1], 1),
        normalizeLayout(parsed?.desks?.[2], 2),
      ],
    };
  } catch {
    return defaults;
  }
}

function createWorkspaceStore() {
  const init = loadInitialWorkspace();
  let activeDesk = $state<DeskId>(init.activeDesk);
  let locked = $state<boolean>(init.locked);
  let desks = $state<[LayoutData, LayoutData, LayoutData]>(init.desks);
  let popoverOpen = $state(false);
  let draggedId = $state<string | null>(null);
  let lastSavedLabel = $state<string>('');

  function current(): LayoutData {
    return desks[activeDesk];
  }

  function persist() {
    if (typeof window === 'undefined') return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ activeDesk, locked, desks }));
    } catch {}
    if (typeof document !== 'undefined') {
      document.body.classList.toggle('compact-mode', current().compact);
    }
  }

  if (typeof document !== 'undefined') {
    document.body.classList.toggle('compact-mode', current().compact);
  }

  function visibleColCount() {
    const c = current().cols;
    return c === '2' ? 2 : c === '3' ? 3 : 4;
  }

  return {
    get activeDesk() { return activeDesk; },
    get locked() { return locked; },
    get cols() { return current().cols; },
    get compact() { return current().compact; },
    get decksCollapsed() { return current().decksCollapsed; },
    get decksScale() { return current().decksScale; },
    get order() { return current().order; },
    get minimized() { return current().minimized; },
    get hidden() { return current().hidden; },
    get heights() { return current().heights; },
    get spans() { return current().spans; },
    get popoverOpen() { return popoverOpen; },
    set popoverOpen(v: boolean) { popoverOpen = v; },
    get draggedId() { return draggedId; },
    set draggedId(v: string | null) { draggedId = v; },
    get lastSavedLabel() { return lastSavedLabel; },
    visibleColCount,

    selectDesk(id: DeskId) { activeDesk = id; persist(); },
    toggleLocked() { locked = !locked; if (locked) draggedId = null; persist(); },
    toggleDecksCollapsed() { current().decksCollapsed = !current().decksCollapsed; persist(); },
    cycleDecksScale() {
      const order: Array<'sm' | 'md' | 'lg'> = ['sm', 'md', 'lg'];
      const idx = order.indexOf(current().decksScale);
      current().decksScale = order[(idx + 1) % order.length];
      persist();
    },
    saveDeskExplicit() {
      persist();
      const now = new Date();
      lastSavedLabel = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    },
    setCols(next: ColMode) {
      const d = current();
      d.cols = next;
      const n = visibleColCount();
      const nextOrder = d.order.map(c => c.slice());
      for (let ci = n; ci < nextOrder.length; ci++) {
        if (nextOrder[ci].length) {
          nextOrder[ci % n].push(...nextOrder[ci]);
          nextOrder[ci] = [];
        }
      }
      d.order = nextOrder;
      persist();
    },
    toggleCompact() { current().compact = !current().compact; persist(); },
    isMinimized(id: string) { return current().minimized.includes(id); },
    setMinimized(id: string, min: boolean) {
      const set = new Set(current().minimized);
      if (min) set.add(id); else set.delete(id);
      current().minimized = Array.from(set);
      persist();
    },
    toggleMinimized(id: string) {
      const set = new Set(current().minimized);
      if (set.has(id)) set.delete(id); else set.add(id);
      current().minimized = Array.from(set);
      persist();
    },
    setAllMinimized(min: boolean) {
      current().minimized = min ? PANEL_DEFS.map(p => p.id) : [];
      persist();
    },
    isHidden(id: string) { return current().hidden.includes(id); },
    setHidden(id: string, hide: boolean) {
      const set = new Set(current().hidden);
      if (hide) set.add(id); else set.delete(id);
      current().hidden = Array.from(set);
      persist();
    },
    setHeight(id: string, px: number | null) {
      const next = { ...current().heights };
      if (px === null) delete next[id];
      else next[id] = Math.max(84, Math.round(px));
      current().heights = next;
      persist();
    },
    getSpan(id: string): 1 | 2 { return current().spans[id] === 2 ? 2 : 1; },
    toggleSpan(id: string) {
      const next = { ...current().spans };
      if (next[id] === 2) delete next[id]; else next[id] = 2;
      current().spans = next;
      persist();
    },
    getCtrlMode(id: string): CtrlMode { return current().ctrlModes[id] === 'c3' ? 'c3' : 'c1'; },
    setCtrlMode(id: string, mode: CtrlMode) {
      current().ctrlModes = { ...current().ctrlModes, [id]: mode };
      persist();
    },
    movePanel(panelId: string, targetCol: number, targetPanelId: string | null = null, insertBefore = true) {
      if (!VALID_IDS.has(panelId)) return;
      const d = current();
      const nextOrder = d.order.map(col => col.filter(id => id !== panelId));
      const ci = Math.max(0, Math.min(nextOrder.length - 1, targetCol));
      if (targetPanelId && nextOrder[ci].includes(targetPanelId)) {
        const idx = nextOrder[ci].indexOf(targetPanelId);
        nextOrder[ci].splice(insertBefore ? idx : idx + 1, 0, panelId);
      } else {
        nextOrder[ci].push(panelId);
      }
      d.order = nextOrder;
      persist();
    },
    reset() {
      desks[activeDesk] = makeFactoryDesk(activeDesk);
      persist();
    },
  };
}

export const workspace = createWorkspaceStore();
