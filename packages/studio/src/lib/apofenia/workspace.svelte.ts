// ═══════════════════════════════════════════════════════════════════════════
// packages/studio/src/lib/apofenia/workspace.svelte.ts
//
// Modular 12-Column Draggable & 2D-Resizable Cockpit Workspace Manager:
//   - Arraste blocos pelo handle ⋮⋮ para reordenar livremente na grade
//   - Redimensione HORIZONTALMENTE (borda direita ↔, 3..12 colunas),
//     VERTICALMENTE (borda inferior ↕) ou DIAGONALMENTE (canto ⤡)
//   - Minimize (−), expanda largura (2× / 12 col) ou oculte (✕) qualquer bloco
//   - Opção de ocultar o preview do meio (PGM) mantendo o Mixer A↔B compacto
//   - 3 Mesas Salvas (1·Padrão, 2·Ensaio, 3·Palco) + Travar Palco (🔒)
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
  defaultColSpan: number; // 3..12 in the 12-column fluid grid
  defaultHeight?: number;
  defaultMinimized?: boolean;
  showInDeckTab?: boolean; // included in exclusive Deck A / Deck B workspaces
}

export const DESK_DEFS: { id: DeskId; shortLabel: string; label: string }[] = [
  { id: 0, shortLabel: '1 · Padrão', label: 'Mesa 1 · Padrão' },
  { id: 1, shortLabel: '2 · Ensaio', label: 'Mesa 2 · Ensaio' },
  { id: 2, shortLabel: '3 · Palco',  label: 'Mesa 3 · Palco' },
];

export const PANEL_DEFS: PanelMeta[] = [
  // Aba Mixer A↔B (Controles): Row 1 (3+5+4=12) · Row 2 (3+6+3=12) — zero buracos!
  { id: 'setlist',       idx: '01', label: 'Setlist · Cenas & Decks',      tab: 'controls', defaultCol: 0, defaultColSpan: 3, showInDeckTab: true },
  { id: 'fx',            idx: '02', label: 'Post-FX · 42 Shaders & Cores', tab: 'controls', defaultCol: 1, defaultColSpan: 5, showInDeckTab: true },
  { id: 'params',        idx: '03', label: 'Variáveis & _cc da Cena',      tab: 'controls', defaultCol: 2, defaultColSpan: 4, showInDeckTab: true },
  { id: 'cues',          idx: '04', label: 'Modos / Cues da Cena',         tab: 'controls', defaultCol: 0, defaultColSpan: 3, showInDeckTab: true },
  { id: 'vmidi',         idx: '05', label: 'Virtual MIDI · XY Morph Pad',  tab: 'controls', defaultCol: 1, defaultColSpan: 6, showInDeckTab: true },
  { id: 'livecode',      idx: '<>', label: 'Live Code · Hot-Reload',       tab: 'controls', defaultCol: 2, defaultColSpan: 3, showInDeckTab: true },
  // Aba Camadas & Câmeras: Row 1 (7+5=12)
  { id: 'layers',        idx: '06', label: 'Camadas da Cena · GPU & ML',   tab: 'layers',   defaultCol: 0, defaultColSpan: 7, showInDeckTab: true },
  { id: 'camera',        idx: '07', label: 'Câmeras UVC & Sinais ML',      tab: 'layers',   defaultCol: 1, defaultColSpan: 5, showInDeckTab: true },
  // Aba ★ Master: Row 1 (3+5+4=12)
  { id: 'master_tpl',    idx: '★1', label: '★ Master Templates & Dimmer',  tab: 'master',   defaultCol: 0, defaultColSpan: 3 },
  { id: 'master_fx',     idx: '★2', label: '★ Master Post-FX (16-bit)',    tab: 'master',   defaultCol: 1, defaultColSpan: 5 },
  { id: 'master_layers', idx: '★3', label: '★ Camadas Master (Telão)',     tab: 'master',   defaultCol: 2, defaultColSpan: 4 },
  // Aba Áudio & MIDI: Row 1 (4+4+4=12) · Row 2 (12)
  { id: 'audio',         idx: '08', label: 'Áudio In · Mesa & 5 Bandas',   tab: 'audio',    defaultCol: 0, defaultColSpan: 4 },
  { id: 'signals',       idx: '09', label: 'Matriz de Sinais',             tab: 'audio',    defaultCol: 1, defaultColSpan: 4 },
  { id: 'bpm',           idx: '10', label: 'BPM Clock · Rust OSC/Link',    tab: 'audio',    defaultCol: 2, defaultColSpan: 4 },
  { id: 'midi',          idx: '11', label: 'Hardware MIDI Learn Global',   tab: 'audio',    defaultCol: 0, defaultColSpan: 12 },
];

const PANEL_DEF_MAP = new Map(PANEL_DEFS.map(p => [p.id, p]));
const VALID_IDS = new Set(PANEL_DEFS.map(p => p.id));
const STORAGE_KEY = 'maquinario:workspace:v3';

export interface LayoutData {
  cols: ColMode;
  compact: boolean;
  decksCollapsed: boolean;
  pgmPreviewHidden: boolean;
  decksScale: 'sm' | 'md' | 'lg';
  panelOrder: string[];
  minimized: string[];
  hidden: string[];
  heights: Record<string, number>;
  colSpans: Record<string, number>; // 3..12 per panel!
  ctrlModes: Record<string, CtrlMode>;
}

interface StoredWorkspace {
  activeDesk: DeskId;
  locked: boolean;
  desks: [LayoutData, LayoutData, LayoutData];
}

function makeFactoryDesk(deskId: DeskId): LayoutData {
  const panelOrder = PANEL_DEFS.map(p => p.id);
  const colSpans: Record<string, number> = {};
  const minimized: string[] = [];
  for (const p of PANEL_DEFS) {
    colSpans[p.id] = p.defaultColSpan;
    if (p.defaultMinimized) minimized.push(p.id);
  }
  const base: LayoutData = {
    cols: '3',
    compact: false,
    decksCollapsed: false,
    pgmPreviewHidden: false,
    decksScale: 'md',
    panelOrder,
    minimized,
    hidden: [],
    heights: {},
    colSpans,
    ctrlModes: { fx: 'c1', audio: 'c3' },
  };
  if (deskId === 1) {
    // 2 · Ensaio: monitores grandes + Live Code amplo
    base.decksScale = 'lg';
    base.colSpans.livecode = 6;
    base.colSpans.vmidi = 6;
    base.colSpans.cues = 12;
  } else if (deskId === 2) {
    // 3 · Palco: compacto + PGM preview oculto para máximo espaço de performance!
    base.compact = true;
    base.decksScale = 'sm';
    base.pgmPreviewHidden = true;
    base.minimized = ['livecode'];
  }
  return base;
}

function clampColSpan(n: any, fallback: number): number {
  const v = Math.round(Number(n));
  if (!Number.isFinite(v)) return fallback;
  return Math.max(3, Math.min(12, v));
}

function normalizeLayout(raw: any, deskId: DeskId): LayoutData {
  const def = makeFactoryDesk(deskId);
  if (!raw || typeof raw !== 'object') return def;
  const cols: ColMode = ['2', '3', '4', 'wide'].includes(raw.cols) ? raw.cols : def.cols;
  const compact = Boolean(raw.compact);
  const decksCollapsed = Boolean(raw.decksCollapsed);
  const pgmPreviewHidden = Boolean(raw.pgmPreviewHidden);
  const decksScale = ['sm', 'md', 'lg'].includes(raw.decksScale) ? raw.decksScale : def.decksScale;

  const placed = new Set<string>();
  const panelOrder: string[] = [];
  if (Array.isArray(raw.panelOrder)) {
    for (const id of raw.panelOrder) {
      if (VALID_IDS.has(id) && !placed.has(id)) {
        panelOrder.push(id);
        placed.add(id);
      }
    }
  }
  for (const p of PANEL_DEFS) {
    if (!placed.has(p.id)) {
      panelOrder.push(p.id);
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
      if (VALID_IDS.has(k) && typeof v === 'number' && v >= 96) heights[k] = Math.round(v);
    }
  }

  const colSpans: Record<string, number> = { ...def.colSpans };
  if (raw.colSpans && typeof raw.colSpans === 'object') {
    for (const [k, v] of Object.entries(raw.colSpans)) {
      if (VALID_IDS.has(k)) colSpans[k] = clampColSpan(v, def.colSpans[k] || 4);
    }
  }

  const ctrlModes: Record<string, CtrlMode> = { ...def.ctrlModes };
  if (raw.ctrlModes && typeof raw.ctrlModes === 'object') {
    for (const [k, v] of Object.entries(raw.ctrlModes)) {
      if (v === 'c1' || v === 'c3') ctrlModes[k] = v;
    }
  }

  return { cols, compact, decksCollapsed, pgmPreviewHidden, decksScale, panelOrder, minimized, hidden, heights, colSpans, ctrlModes };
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

  return {
    get activeDesk() { return activeDesk; },
    get locked() { return locked; },
    get cols() { return current().cols; },
    get compact() { return current().compact; },
    get decksCollapsed() { return current().decksCollapsed; },
    get pgmPreviewHidden() { return current().pgmPreviewHidden; },
    get decksScale() { return current().decksScale; },
    get panelOrder() { return current().panelOrder; },
    get minimized() { return current().minimized; },
    get hidden() { return current().hidden; },
    get heights() { return current().heights; },
    get colSpans() { return current().colSpans; },
    get popoverOpen() { return popoverOpen; },
    set popoverOpen(v: boolean) { popoverOpen = v; },
    get draggedId() { return draggedId; },
    set draggedId(v: string | null) { draggedId = v; },
    get lastSavedLabel() { return lastSavedLabel; },

    selectDesk(id: DeskId) { activeDesk = id; persist(); },
    toggleLocked() { locked = !locked; if (locked) draggedId = null; persist(); },
    toggleDecksCollapsed() { current().decksCollapsed = !current().decksCollapsed; persist(); },
    togglePgmPreviewHidden() { current().pgmPreviewHidden = !current().pgmPreviewHidden; persist(); },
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
      // Apply quick width preset across panels for convenience
      const targetSpan = next === '2' ? 6 : next === '3' ? 4 : next === '4' ? 3 : 6;
      const nextSpans: Record<string, number> = { ...d.colSpans };
      for (const p of PANEL_DEFS) {
        nextSpans[p.id] = next === '3' ? p.defaultColSpan : targetSpan;
      }
      d.colSpans = nextSpans;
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
      else next[id] = Math.max(110, Math.min(980, Math.round(px)));
      current().heights = next;
      persist();
    },
    getColSpan(id: string): number {
      const def = PANEL_DEF_MAP.get(id)?.defaultColSpan || 4;
      return clampColSpan(current().colSpans[id], def);
    },
    setColSpan(id: string, span: number) {
      if (!VALID_IDS.has(id)) return;
      const def = PANEL_DEF_MAP.get(id)?.defaultColSpan || 4;
      current().colSpans = { ...current().colSpans, [id]: clampColSpan(span, def) };
      persist();
    },
    toggleWide(id: string) {
      const def = PANEL_DEF_MAP.get(id)?.defaultColSpan || 4;
      const cur = this.getColSpan(id);
      const nextSpan = cur >= 8 ? def : Math.min(12, Math.max(8, cur + 4));
      this.setColSpan(id, nextSpan);
    },
    getCtrlMode(id: string): CtrlMode { return current().ctrlModes[id] === 'c3' ? 'c3' : 'c1'; },
    setCtrlMode(id: string, mode: CtrlMode) {
      current().ctrlModes = { ...current().ctrlModes, [id]: mode };
      persist();
    },
    reorderPanel(dragId: string, targetId: string, insertBefore = true) {
      if (!VALID_IDS.has(dragId) || !VALID_IDS.has(targetId) || dragId === targetId) return;
      const list = current().panelOrder.filter(x => x !== dragId);
      const idx = list.indexOf(targetId);
      if (idx < 0) list.push(dragId);
      else list.splice(insertBefore ? idx : idx + 1, 0, dragId);
      current().panelOrder = list;
      persist();
    },
    reset() {
      desks[activeDesk] = makeFactoryDesk(activeDesk);
      persist();
    },
  };
}

export const workspace = createWorkspaceStore();
