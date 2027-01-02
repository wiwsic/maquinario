// ═══════════════════════════════════════════════════════════════════════════
// packages/studio/src/lib/apofenia/workspace.svelte.ts
//
// Motor de Grade 2D Fluida (GridStack / Grafana / Resolume) do Maquinário:
//   - Grade real 2D: 24 colunas × linhas de 30px + gap de 8px (`{ x, y, w, h }`).
//   - Compactação vertical automática: ZERO buracos vazios abaixo de blocos menores!
//   - Empurrão 2D ao vivo (esquerda, direita, cima, baixo) ao arrastar ou
//     redimensionar qualquer bloco em cima de outro.
//   - Restaurar tamanho padrão por bloco (`↺`), ocultar bloco (`✕`) e re-exibir
//     pelo cabeçalho (`⊞ Painéis`).
//   - 3 Mesas rápidas (1·Padrão, 2·Ensaio, 3·Palco) + Layouts Salvos com Nome!
// ═══════════════════════════════════════════════════════════════════════════

import { runFlipTransition } from './flip';

export type TabKey = 'create' | 'controls' | 'deckA' | 'deckB' | 'master' | 'audio' | 'all';
export type DeskId = 0 | 1 | 2;
export type CtrlMode = 'c1' | 'c3';
export type CreateLayoutPreset = 'studio3' | 'bentoTop' | 'split';

export const CREATE_PRESET_DEFS: { id: CreateLayoutPreset; shortLabel: string; label: string }[] = [
  { id: 'studio3',  shortLabel: '1 · Estúdio 3-Col',  label: 'Layout 1: Camadas + Preview Hero + Inspetor + Bento abaixo' },
  { id: 'bentoTop', shortLabel: '2 · Bento Topo',     label: 'Layout 2: Preview Gigante no Topo + Grade Bento Livre abaixo' },
  { id: 'split',    shortLabel: '3 · Split Criativo', label: 'Layout 3: Esquerda Visual (Preview + Camadas) + Direita Ferramentas' },
];

export const GRID_COLS = 24;
export const GRID_ROW_H = 30;
export const GRID_GAP = 8;

export interface GridRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface PanelMeta {
  id: string;
  idx: string;
  label: string;
  shortLabel: string;
  tab: 'create' | 'controls' | 'master' | 'audio';
  minW: number;
  minH: number;
  defaultW: number;
  defaultH: number;
  showInDeckTab?: boolean;
  showInCreateTab?: boolean;
}

export const DESK_DEFS: { id: DeskId; shortLabel: string; label: string }[] = [
  { id: 0, shortLabel: '1 · Padrão', label: 'Mesa 1 · Padrão' },
  { id: 1, shortLabel: '2 · Ensaio', label: 'Mesa 2 · Ensaio' },
  { id: 2, shortLabel: '3 · Palco',  label: 'Mesa 3 · Palco' },
];

export const PANEL_DEFS: PanelMeta[] = [
  // Modo Criação · Hero 1-Preview Box
  { id: 'create_preview',   idx: '00', label: 'Preview · Canvas & Projeção',         shortLabel: 'Preview',       tab: 'create',   minW: 8, minH: 8, defaultW: 11, defaultH: 17, showInCreateTab: true },
  // Palco & Cenas (Layer-First)
  { id: 'setlist',          idx: '01', label: 'Setlist · Cenas & Decks',             shortLabel: 'Setlist',       tab: 'controls', minW: 4, minH: 6, defaultW: 5,  defaultH: 15, showInDeckTab: true, showInCreateTab: false },
  { id: 'layer_tree',       idx: '02', label: 'Camadas & Grupos',                    shortLabel: 'Camadas',       tab: 'controls', minW: 5, minH: 6, defaultW: 7,  defaultH: 15, showInDeckTab: true, showInCreateTab: true },
  { id: 'inspector',        idx: '03', label: 'Inspetor · Controles, Blend & FX',    shortLabel: 'Inspetor',      tab: 'controls', minW: 7, minH: 6, defaultW: 12, defaultH: 15, showInDeckTab: true, showInCreateTab: true },
  { id: 'cues',             idx: '04', label: 'Modos / Cues',                        shortLabel: 'Cues',          tab: 'controls', minW: 4, minH: 4, defaultW: 12, defaultH: 9,  showInDeckTab: true, showInCreateTab: true },
  { id: 'camera',           idx: '05', label: 'Câmeras UVC & Sinais ML',             shortLabel: 'Câmeras & ML',  tab: 'controls', minW: 4, minH: 5, defaultW: 12, defaultH: 9,  showInDeckTab: true, showInCreateTab: true },
  // Master (Mesma Arquitetura Layer-First)
  { id: 'master_tpl',       idx: 'M1', label: 'Master · Templates & Dimmer',         shortLabel: 'Master Tpl',    tab: 'master',   minW: 4, minH: 6, defaultW: 5,  defaultH: 18 },
  { id: 'master_tree',      idx: 'M2', label: 'Master · Camadas & Grupos',           shortLabel: 'Master Cam.',   tab: 'master',   minW: 5, minH: 6, defaultW: 7,  defaultH: 18 },
  { id: 'master_inspector', idx: 'M3', label: 'Master · Inspetor & FX',              shortLabel: 'Master Insp.',  tab: 'master',   minW: 7, minH: 6, defaultW: 12, defaultH: 18 },
  // Áudio · MIDI · Sinais
  { id: 'audio',            idx: '07', label: 'Áudio In · Mesa & 5 Bandas',          shortLabel: 'Áudio In',      tab: 'audio',    minW: 6, minH: 6, defaultW: 8,  defaultH: 12, showInCreateTab: true },
  { id: 'signals',          idx: '08', label: 'Matriz de Sinais (Áudio + ML)',       shortLabel: 'Sinais',        tab: 'audio',    minW: 6, minH: 6, defaultW: 8,  defaultH: 12, showInCreateTab: true },
  { id: 'bpm',              idx: '09', label: 'BPM Clock · OSC / Link',              shortLabel: 'BPM',           tab: 'audio',    minW: 5, minH: 5, defaultW: 8,  defaultH: 12, showInCreateTab: true },
  { id: 'midi',             idx: '10', label: 'MIDI Hardware Global',                shortLabel: 'MIDI Global',   tab: 'audio',    minW: 6, minH: 5, defaultW: 24, defaultH: 10, showInCreateTab: true },
];

const PANEL_DEF_MAP = new Map(PANEL_DEFS.map(p => [p.id, p]));
const VALID_IDS = new Set(PANEL_DEFS.map(p => p.id));
const STORAGE_KEY = 'maquinario:workspace:v6-clean-morph';

const ALL_TABS: TabKey[] = ['create', 'controls', 'deckA', 'deckB', 'master', 'audio', 'all'];

export interface LayoutData {
  compact: boolean;
  decksCollapsed: boolean;
  pgmPreviewHidden: boolean;
  decksScale: 'sm' | 'md' | 'lg';
  createPreset: CreateLayoutPreset;
  minimized: string[];
  hidden: string[];
  tabLayouts: Record<TabKey, Record<string, GridRect>>;
  ctrlModes: Record<string, CtrlMode>;
}

export interface NamedLayout {
  id: string;
  name: string;
  updatedAt: string;
  data: LayoutData;
}

interface StoredWorkspace {
  activeDesk: DeskId;
  activeNamedId: string | null;
  locked: boolean;
  desks: [LayoutData, LayoutData, LayoutData];
  namedLayouts: NamedLayout[];
}

export function getPanelsForTab(tab: TabKey): PanelMeta[] {
  if (tab === 'all') return PANEL_DEFS.filter(p => p.id !== 'create_preview');
  if (tab === 'create') return PANEL_DEFS.filter(p => p.showInCreateTab);
  if (tab === 'deckA' || tab === 'deckB') return PANEL_DEFS.filter(p => p.showInDeckTab);
  return PANEL_DEFS.filter(p => p.tab === tab);
}

// ─── 3 Built-In Creation Mode Layouts (24 columns · Zero-Gap Modular Bento) ──
export function makeCreatePresetLayout(preset: CreateLayoutPreset): Record<string, GridRect> {
  if (preset === 'bentoTop') {
    // Exemplo 2: Preview Gigante no Topo + Grade Bento Livre abaixo
    return {
      create_preview: { x: 0,  y: 0,  w: 24, h: 16 },
      layer_tree:     { x: 0,  y: 16, w: 7,  h: 17 },
      inspector:      { x: 7,  y: 16, w: 17, h: 17 },
      cues:           { x: 0,  y: 33, w: 12, h: 9 },
      camera:         { x: 12, y: 33, w: 12, h: 9 },
      audio:          { x: 0,  y: 42, w: 8,  h: 10 },
      signals:        { x: 8,  y: 42, w: 8,  h: 10 },
      bpm:            { x: 16, y: 42, w: 8,  h: 10 },
      midi:           { x: 0,  y: 52, w: 24, h: 8 },
    };
  }
  if (preset === 'split') {
    // Exemplo 3: Esquerda Visual (Preview + Camadas + Cues) + Direita Inspetor Gigante!
    return {
      create_preview: { x: 0,  y: 0,  w: 13, h: 16 },
      inspector:      { x: 13, y: 0,  w: 11, h: 28 },
      layer_tree:     { x: 0,  y: 16, w: 13, h: 12 },
      cues:           { x: 0,  y: 28, w: 13, h: 9 },
      camera:         { x: 13, y: 28, w: 11, h: 9 },
      audio:          { x: 0,  y: 37, w: 13, h: 10 },
      signals:        { x: 13, y: 37, w: 11, h: 10 },
      bpm:            { x: 0,  y: 47, w: 12, h: 9 },
      midi:           { x: 12, y: 47, w: 12, h: 9 },
    };
  }
  // Exemplo 1 ('studio3' — Padrão): Estúdio 3-Colunas + Bento Modular Inferior
  return {
    layer_tree:     { x: 0,  y: 0,  w: 6,  h: 19 },
    create_preview: { x: 6,  y: 0,  w: 10, h: 19 },
    inspector:      { x: 16, y: 0,  w: 8,  h: 19 },
    cues:           { x: 0,  y: 19, w: 12, h: 9 },
    camera:         { x: 12, y: 19, w: 12, h: 9 },
    audio:          { x: 0,  y: 28, w: 8,  h: 10 },
    signals:        { x: 8,  y: 28, w: 8,  h: 10 },
    bpm:            { x: 16, y: 28, w: 8,  h: 10 },
    midi:           { x: 0,  y: 38, w: 24, h: 8 },
  };
}

// ─── Seamless Zero-Gap Factory Layouts (24 columns · Layer-First v1.4!) ─────
function makeFactoryTabLayout(tab: TabKey, createPreset: CreateLayoutPreset = 'studio3'): Record<string, GridRect> {
  if (tab === 'create') {
    return makeCreatePresetLayout(createPreset);
  }
  if (tab === 'controls') {
    return {
      setlist:    { x: 0,  y: 0,  w: 5,  h: 16 },
      layer_tree: { x: 5,  y: 0,  w: 7,  h: 16 },
      inspector:  { x: 12, y: 0,  w: 12, h: 16 },
      cues:       { x: 0,  y: 16, w: 12, h: 9 },
      camera:     { x: 12, y: 16, w: 12, h: 9 },
    };
  }
  if (tab === 'deckA' || tab === 'deckB') {
    return {
      layer_tree: { x: 0,  y: 0,  w: 8,  h: 17 },
      inspector:  { x: 8,  y: 0,  w: 16, h: 17 },
      setlist:    { x: 0,  y: 17, w: 8,  h: 9 },
      cues:       { x: 8,  y: 17, w: 8,  h: 9 },
      camera:     { x: 16, y: 17, w: 8,  h: 9 },
    };
  }
  if (tab === 'master') {
    return {
      master_tpl:       { x: 0,  y: 0, w: 5,  h: 18 },
      master_tree:      { x: 5,  y: 0, w: 7,  h: 18 },
      master_inspector: { x: 12, y: 0, w: 12, h: 18 },
    };
  }
  if (tab === 'audio') {
    return {
      audio:   { x: 0,  y: 0,  w: 8,  h: 12 },
      signals: { x: 8,  y: 0,  w: 8,  h: 12 },
      bpm:     { x: 16, y: 0,  w: 8,  h: 12 },
      midi:    { x: 0,  y: 12, w: 24, h: 10 },
    };
  }
  // 'all' (Ver tudo)
  return {
    setlist:          { x: 0,  y: 0,  w: 5,  h: 15 },
    layer_tree:       { x: 5,  y: 0,  w: 7,  h: 15 },
    inspector:        { x: 12, y: 0,  w: 12, h: 15 },
    cues:             { x: 0,  y: 15, w: 12, h: 9 },
    camera:           { x: 12, y: 15, w: 12, h: 9 },
    master_tpl:       { x: 0,  y: 24, w: 5,  h: 13 },
    master_tree:      { x: 5,  y: 24, w: 7,  h: 13 },
    master_inspector: { x: 12, y: 24, w: 12, h: 13 },
    audio:            { x: 0,  y: 37, w: 8,  h: 11 },
    signals:          { x: 8,  y: 37, w: 8,  h: 11 },
    bpm:              { x: 16, y: 37, w: 8,  h: 11 },
    midi:             { x: 0,  y: 48, w: 24, h: 9 },
  };
}

function makeFactoryDesk(deskId: DeskId): LayoutData {
  const tabLayouts = {} as Record<TabKey, Record<string, GridRect>>;
  for (const t of ALL_TABS) tabLayouts[t] = makeFactoryTabLayout(t, 'studio3');
  const base: LayoutData = {
    compact: false,
    decksCollapsed: false,
    pgmPreviewHidden: false,
    decksScale: 'md',
    createPreset: 'studio3',
    minimized: [],
    hidden: [],
    tabLayouts,
    ctrlModes: { inspector: 'c1', audio: 'c3' },
  };
  if (deskId === 1) {
    // 2 · Ensaio: monitores grandes + Inspetor amplo
    base.decksScale = 'lg';
    base.tabLayouts.controls.layer_tree = { x: 0, y: 0, w: 8, h: 17 };
    base.tabLayouts.controls.inspector = { x: 8, y: 0, w: 16, h: 17 };
    base.tabLayouts.controls.setlist = { x: 0, y: 17, w: 8, h: 9 };
    base.tabLayouts.controls.cues = { x: 8, y: 17, w: 8, h: 9 };
    base.tabLayouts.controls.camera = { x: 16, y: 17, w: 8, h: 9 };
  } else if (deskId === 2) {
    // 3 · Palco: compacto + PGM oculto + foco máximo em performance
    base.compact = true;
    base.decksScale = 'sm';
    base.pgmPreviewHidden = true;
    base.minimized = ['camera'];
  }
  return base;
}

// ─── 2D Collision Resolution + Directional Push + Vertical Compaction ────────
function collides(a: GridRect, b: GridRect): boolean {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

function effectiveH(id: string, rect: GridRect, minimizedSet: Set<string>): number {
  return minimizedSet.has(id) ? 2 : rect.h;
}

function cloneMap(map: Record<string, GridRect>): Record<string, GridRect> {
  const out: Record<string, GridRect> = {};
  for (const [k, r] of Object.entries(map)) out[k] = { ...r };
  return out;
}

/**
 * Resolves collisions when moving/resizing `activeId` to `targetRect`, pushing
 * colliding panels smoothly Left, Right, Up, or Down based on drag direction,
 * and then compacting vertically so ZERO empty vertical gaps remain!
 */
export function resolveGrid2D(
  currentMap: Record<string, GridRect>,
  visibleIds: string[],
  minimizedIds: string[],
  activeId: string,
  targetRect: GridRect,
  dragDir: { dx: number; dy: number } = { dx: 0, dy: 1 }
): Record<string, GridRect> {
  const minSet = new Set(minimizedIds);
  const work: Record<string, GridRect> = {};
  for (const id of visibleIds) {
    const r = currentMap[id] || { x: 0, y: 0, w: 6, h: 8 };
    work[id] = { x: r.x, y: r.y, w: r.w, h: effectiveH(id, r, minSet) };
  }

  const meta = PANEL_DEF_MAP.get(activeId);
  const minW = meta?.minW || 4;
  const minH = minSet.has(activeId) ? 2 : (meta?.minH || 4);
  const clampedW = Math.max(minW, Math.min(GRID_COLS, Math.round(targetRect.w)));
  const clampedH = Math.max(minH, Math.min(44, Math.round(targetRect.h)));
  const clampedX = Math.max(0, Math.min(GRID_COLS - clampedW, Math.round(targetRect.x)));
  const clampedY = Math.max(0, Math.round(targetRect.y));

  work[activeId] = { x: clampedX, y: clampedY, w: clampedW, h: clampedH };

  // Step 1: Smart directional push for direct collisions with activeId
  const active = work[activeId];
  const movedQueue: string[] = [activeId];
  const mostlyHorizontal = Math.abs(dragDir.dx) > Math.abs(dragDir.dy) * 1.15;

  for (const otherId of visibleIds) {
    if (otherId === activeId) continue;
    const other = work[otherId];
    if (!collides(active, other)) continue;

    let placed = false;

    // Try horizontal push (left or right) when user drags horizontally into a neighbor!
    if (mostlyHorizontal) {
      const tryRightX = active.x + active.w;
      const tryLeftX = active.x - other.w;
      const preferLeft = dragDir.dx > 0; // dragging right into neighbor -> swap neighbor left!
      const candidates = preferLeft ? [tryLeftX, tryRightX] : [tryRightX, tryLeftX];
      for (const cx of candidates) {
        if (cx >= 0 && cx + other.w <= GRID_COLS) {
          const cand = { ...other, x: cx };
          if (!collides(active, cand)) {
            other.x = cx;
            placed = true;
            break;
          }
        }
      }
    }

    // Try pushing UP when dragging from above downward into a lower panel (classic swap!)
    if (!placed && dragDir.dy > 0 && active.y >= other.h) {
      const upY = active.y - other.h;
      const cand = { ...other, y: upY };
      const hitsOther = visibleIds.some(oid => oid !== otherId && oid !== activeId && collides(cand, work[oid]));
      if (!hitsOther) {
        other.y = upY;
        placed = true;
      }
    }

    // Default: push DOWN below activeId
    if (!placed) {
      other.y = active.y + active.h;
    }
    movedQueue.push(otherId);
  }

  // Step 2: Cascade remaining overlaps cleanly (deterministic, bounded iterations)
  for (let pass = 0; pass < 16; pass++) {
    let anyCollision = false;
    const sorted = visibleIds.slice().sort((a, b) => (work[a].y - work[b].y) || (work[a].x - work[b].x));
    for (let i = 0; i < sorted.length; i++) {
      const idA = sorted[i];
      for (let j = i + 1; j < sorted.length; j++) {
        const idB = sorted[j];
        if (!collides(work[idA], work[idB])) continue;
        anyCollision = true;
        // Never move activeId during cascade — push the other panel below it!
        if (idB === activeId) {
          work[idA].y = work[idB].y + work[idB].h;
        } else {
          work[idB].y = work[idA].y + work[idA].h;
        }
      }
    }
    if (!anyCollision) break;
  }

  // Step 3: Vertical Compaction (close ALL empty vertical gaps!)
  // Keep activeId pinned where user put it, compact everything else upward cleanly.
  const fixedIds = new Set<string>([activeId]);
  const toCompact = visibleIds
    .filter(id => id !== activeId)
    .sort((a, b) => (work[a].y - work[b].y) || (work[a].x - work[b].x));

  for (const id of toCompact) {
    const r = work[id];
    while (r.y > 0) {
      const test = { ...r, y: r.y - 1 };
      let blocked = false;
      for (const fid of fixedIds) {
        if (collides(test, work[fid])) { blocked = true; break; }
      }
      if (blocked) break;
      r.y -= 1;
    }
    fixedIds.add(id);
  }

  // Also compact activeId upward gently if dropped in empty air far below everything
  {
    const r = work[activeId];
    while (r.y > 0) {
      const test = { ...r, y: r.y - 1 };
      let blocked = false;
      for (const oid of visibleIds) {
        if (oid !== activeId && collides(test, work[oid])) { blocked = true; break; }
      }
      if (blocked) break;
      r.y -= 1;
    }
  }

  // Merge back preserving stored (un-minimized) h for minimized panels!
  const result = cloneMap(currentMap);
  for (const id of visibleIds) {
    const origH = id === activeId ? clampedH : (currentMap[id]?.h || work[id].h);
    result[id] = {
      x: work[id].x,
      y: work[id].y,
      w: work[id].w,
      h: minSet.has(id) ? origH : work[id].h,
    };
  }
  return result;
}

function compactTabMap(
  currentMap: Record<string, GridRect>,
  visibleIds: string[],
  minimizedIds: string[]
): Record<string, GridRect> {
  const minSet = new Set(minimizedIds);
  const work: Record<string, GridRect> = {};
  for (const id of visibleIds) {
    const r = currentMap[id] || { x: 0, y: 0, w: 6, h: 8 };
    work[id] = { x: r.x, y: r.y, w: r.w, h: effectiveH(id, r, minSet) };
  }
  const fixed: string[] = [];
  const sorted = visibleIds.slice().sort((a, b) => (work[a].y - work[b].y) || (work[a].x - work[b].x));
  for (const id of sorted) {
    const r = work[id];
    // Push down first if overlapping an already-placed panel
    let tries = 0;
    while (fixed.some(fid => collides(r, work[fid])) && tries < 100) {
      r.y += 1;
      tries++;
    }
    // Then pull up cleanly to remove vertical gap
    while (r.y > 0) {
      const test = { ...r, y: r.y - 1 };
      if (fixed.some(fid => collides(test, work[fid]))) break;
      r.y -= 1;
    }
    fixed.push(id);
  }
  const result = cloneMap(currentMap);
  for (const id of visibleIds) {
    result[id] = {
      x: work[id].x,
      y: work[id].y,
      w: work[id].w,
      h: minSet.has(id) ? (currentMap[id]?.h || work[id].h) : work[id].h,
    };
  }
  return result;
}

function deepCloneLayout(d: LayoutData): LayoutData {
  return JSON.parse(JSON.stringify(d));
}

function normalizeLayout(raw: any, deskId: DeskId): LayoutData {
  const def = makeFactoryDesk(deskId);
  if (!raw || typeof raw !== 'object') return def;

  const compact = Boolean(raw.compact);
  const decksCollapsed = Boolean(raw.decksCollapsed);
  const pgmPreviewHidden = Boolean(raw.pgmPreviewHidden);
  const decksScale = ['sm', 'md', 'lg'].includes(raw.decksScale) ? raw.decksScale : def.decksScale;
  const minimized = Array.isArray(raw.minimized) ? raw.minimized.filter((id: string) => VALID_IDS.has(id)) : def.minimized;
  const hidden = Array.isArray(raw.hidden) ? raw.hidden.filter((id: string) => VALID_IDS.has(id)) : [];

  const tabLayouts = {} as Record<TabKey, Record<string, GridRect>>;
  for (const tab of ALL_TABS) {
    const defTab = def.tabLayouts[tab];
    const srcTab = raw.tabLayouts?.[tab] || {};
    const out: Record<string, GridRect> = {};
    for (const p of getPanelsForTab(tab)) {
      const dr = defTab[p.id] || { x: 0, y: 0, w: p.defaultW, h: p.defaultH };
      const sr = srcTab[p.id];
      if (sr && typeof sr === 'object') {
        const w = Math.max(p.minW, Math.min(GRID_COLS, Math.round(Number(sr.w) || dr.w)));
        const h = Math.max(p.minH, Math.min(44, Math.round(Number(sr.h) || dr.h)));
        const x = Math.max(0, Math.min(GRID_COLS - w, Math.round(Number(sr.x) ?? dr.x)));
        const y = Math.max(0, Math.round(Number(sr.y) ?? dr.y));
        out[p.id] = { x, y, w, h };
      } else {
        out[p.id] = { ...dr };
      }
    }
    tabLayouts[tab] = out;
  }

  const ctrlModes: Record<string, CtrlMode> = { ...def.ctrlModes };
  if (raw.ctrlModes && typeof raw.ctrlModes === 'object') {
    for (const [k, v] of Object.entries(raw.ctrlModes)) {
      if (v === 'c1' || v === 'c3') ctrlModes[k] = v;
    }
  }

  const createPreset: CreateLayoutPreset =
    raw.createPreset === 'bentoTop' || raw.createPreset === 'split' ? raw.createPreset : 'studio3';

  return { compact, decksCollapsed, pgmPreviewHidden, decksScale, createPreset, minimized, hidden, tabLayouts, ctrlModes };
}

function loadInitialWorkspace(): StoredWorkspace {
  const defaults: StoredWorkspace = {
    activeDesk: 0,
    activeNamedId: null,
    locked: false,
    desks: [makeFactoryDesk(0), makeFactoryDesk(1), makeFactoryDesk(2)],
    namedLayouts: [],
  };
  if (typeof window === 'undefined') return defaults;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw);
    const activeDesk: DeskId = parsed?.activeDesk === 1 || parsed?.activeDesk === 2 ? parsed.activeDesk : 0;
    const locked = Boolean(parsed?.locked);
    const namedLayouts: NamedLayout[] = Array.isArray(parsed?.namedLayouts)
      ? parsed.namedLayouts
          .filter((nl: any) => nl && nl.id && nl.name && nl.data)
          .map((nl: any) => ({
            id: String(nl.id),
            name: String(nl.name),
            updatedAt: String(nl.updatedAt || ''),
            data: normalizeLayout(nl.data, 0),
          }))
      : [];
    const activeNamedId = typeof parsed?.activeNamedId === 'string' && namedLayouts.some(n => n.id === parsed.activeNamedId)
      ? parsed.activeNamedId
      : null;
    return {
      activeDesk,
      activeNamedId,
      locked,
      desks: [
        normalizeLayout(parsed?.desks?.[0], 0),
        normalizeLayout(parsed?.desks?.[1], 1),
        normalizeLayout(parsed?.desks?.[2], 2),
      ],
      namedLayouts,
    };
  } catch {
    return defaults;
  }
}

function createWorkspaceStore() {
  const init = loadInitialWorkspace();
  let activeDesk = $state<DeskId>(init.activeDesk);
  let activeNamedId = $state<string | null>(init.activeNamedId);
  let locked = $state<boolean>(init.locked);
  let desks = $state<[LayoutData, LayoutData, LayoutData]>(init.desks);
  let namedLayouts = $state<NamedLayout[]>(init.namedLayouts);
  let popoverOpen = $state(false);
  let interaction = $state<{
    id: string;
    tab: TabKey;
    mode: 'drag' | 'resize';
    ghost: GridRect;
  } | null>(null);
  let lastSavedLabel = $state<string>('');
  let focusedPanelId = $state<string | null>(null);
  let focusPreviewVisible = $state<boolean>(true);
  let focusPreviewWidthPct = $state<number>(46);

  function current(): LayoutData {
    return desks[activeDesk];
  }

  function persist() {
    if (typeof window === 'undefined') return;
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({ activeDesk, activeNamedId, locked, desks, namedLayouts })
      );
    } catch {}
    if (typeof document !== 'undefined') {
      document.body.classList.toggle('compact-mode', current().compact);
    }
  }

  if (typeof document !== 'undefined') {
    document.body.classList.toggle('compact-mode', current().compact);
  }

  function visibleIdsFor(tab: TabKey): string[] {
    const hiddenSet = new Set(current().hidden);
    return getPanelsForTab(tab).filter(p => !hiddenSet.has(p.id)).map(p => p.id);
  }

  function getRect(tab: TabKey, id: string): GridRect {
    const map = current().tabLayouts[tab] || makeFactoryTabLayout(tab);
    const r = map[id] || makeFactoryTabLayout(tab)[id] || { x: 0, y: 0, w: 6, h: 8 };
    const isMin = current().minimized.includes(id);
    return { x: r.x, y: r.y, w: r.w, h: isMin ? 2 : r.h };
  }

  function recompactTab(tab: TabKey) {
    const vis = visibleIdsFor(tab);
    const compacted = compactTabMap(current().tabLayouts[tab], vis, current().minimized);
    current().tabLayouts = { ...current().tabLayouts, [tab]: compacted };
  }

  return {
    get activeDesk() { return activeDesk; },
    get activeNamedId() { return activeNamedId; },
    get namedLayouts() { return namedLayouts; },
    get locked() { return locked; },
    get focusedPanelId() { return focusedPanelId; },
    get focusPreviewVisible() { return focusPreviewVisible; },
    get focusPreviewWidthPct() { return focusPreviewWidthPct; },
    toggleFocusPreview() { focusPreviewVisible = !focusPreviewVisible; },
    setFocusPreviewVisible(v: boolean) { focusPreviewVisible = Boolean(v); },
    setFocusPreviewWidthPct(pct: number) { focusPreviewWidthPct = Math.max(30, Math.min(62, Math.round(pct))); },
    toggleFocusPanel(id: string) {
      runFlipTransition('.st-panel[data-panel-id]:not(.is-dragging):not(.is-resizing)', () => {
        if (focusedPanelId === id) {
          focusedPanelId = null;
        } else {
          focusedPanelId = id;
          focusPreviewVisible = true;
        }
      }, 260);
    },
    closeFocusPanel() {
      runFlipTransition('.st-panel[data-panel-id]:not(.is-dragging):not(.is-resizing)', () => {
        focusedPanelId = null;
      }, 240);
    },
    get compact() { return current().compact; },
    get decksCollapsed() { return current().decksCollapsed; },
    get pgmPreviewHidden() { return current().pgmPreviewHidden; },
    get decksScale() { return current().decksScale; },
    get createPreset(): CreateLayoutPreset { return current().createPreset || 'studio3'; },
    applyCreatePreset(preset: CreateLayoutPreset) {
      runFlipTransition('.st-panel.is-grid2d[data-panel-id]:not(.is-dragging):not(.is-resizing)', () => {
        current().createPreset = preset;
        // Ensure core creation boxes are visible when switching creation presets
        const mustShow = new Set(['create_preview', 'layer_tree', 'inspector']);
        current().hidden = current().hidden.filter(id => !mustShow.has(id));
        current().tabLayouts = {
          ...current().tabLayouts,
          create: makeCreatePresetLayout(preset),
        };
        persist();
      }, 300);
    },
    get minimized() { return current().minimized; },
    get hidden() { return current().hidden; },
    get popoverOpen() { return popoverOpen; },
    set popoverOpen(v: boolean) { popoverOpen = v; },
    get interaction() { return interaction; },
    set interaction(v: typeof interaction) { interaction = v; },
    get lastSavedLabel() { return lastSavedLabel; },

    getRect,

    getTabTotalRows(tab: TabKey): number {
      const vis = visibleIdsFor(tab);
      let maxY = 12;
      for (const id of vis) {
        const r = getRect(tab, id);
        if (r.y + r.h > maxY) maxY = r.y + r.h;
      }
      return maxY + 2;
    },

    updatePanelRect(
      tab: TabKey,
      id: string,
      nextRect: GridRect,
      dragDir: { dx: number; dy: number } = { dx: 0, dy: 1 },
      saveNow = false
    ) {
      const vis = visibleIdsFor(tab);
      const nextMap = resolveGrid2D(current().tabLayouts[tab], vis, current().minimized, id, nextRect, dragDir);
      current().tabLayouts = { ...current().tabLayouts, [tab]: nextMap };
      if (interaction && interaction.id === id) {
        const placed = nextMap[id];
        if (placed) interaction = { ...interaction, ghost: { ...placed, h: current().minimized.includes(id) ? 2 : placed.h } };
      }
      if (saveNow) persist();
    },

    commitInteraction() {
      interaction = null;
      persist();
    },

    resetPanelSize(tab: TabKey, id: string) {
      const factory = makeFactoryTabLayout(tab, current().createPreset || 'studio3')[id];
      const def = PANEL_DEF_MAP.get(id);
      const cur = current().tabLayouts[tab]?.[id];
      if (!cur || (!factory && !def)) return;
      const w = factory?.w || def?.defaultW || 6;
      const h = factory?.h || def?.defaultH || 10;
      const x = Math.min(cur.x, GRID_COLS - w);
      this.updatePanelRect(tab, id, { x, y: cur.y, w, h }, { dx: 0, dy: 1 }, true);
    },

    selectDesk(id: DeskId) {
      activeDesk = id;
      activeNamedId = null;
      persist();
    },

    saveNamedLayout(rawName: string): NamedLayout | null {
      const name = String(rawName || '').trim();
      if (!name) return null;
      const nowIso = new Date().toISOString();
      const existingIdx = namedLayouts.findIndex(n => n.name.toLowerCase() === name.toLowerCase());
      const snapshot = deepCloneLayout(current());
      let saved: NamedLayout;
      if (existingIdx >= 0) {
        saved = { ...namedLayouts[existingIdx], name, updatedAt: nowIso, data: snapshot };
        namedLayouts = namedLayouts.map((n, i) => (i === existingIdx ? saved : n));
      } else {
        saved = { id: `lay-${Date.now().toString(36)}`, name, updatedAt: nowIso, data: snapshot };
        namedLayouts = [saved, ...namedLayouts];
      }
      activeNamedId = saved.id;
      const now = new Date();
      lastSavedLabel = `${name} (${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')})`;
      persist();
      return saved;
    },

    loadNamedLayout(id: string) {
      const found = namedLayouts.find(n => n.id === id);
      if (!found) return;
      desks[activeDesk] = normalizeLayout(deepCloneLayout(found.data), activeDesk);
      activeNamedId = found.id;
      persist();
    },

    deleteNamedLayout(id: string) {
      namedLayouts = namedLayouts.filter(n => n.id !== id);
      if (activeNamedId === id) activeNamedId = null;
      persist();
    },

    toggleLocked() { locked = !locked; if (locked) interaction = null; persist(); },
    toggleDecksCollapsed() { current().decksCollapsed = !current().decksCollapsed; persist(); },
    togglePgmPreviewHidden() { current().pgmPreviewHidden = !current().pgmPreviewHidden; persist(); },
    cycleDecksScale() {
      const order: Array<'sm' | 'md' | 'lg'> = ['sm', 'md', 'lg'];
      const idx = order.indexOf(current().decksScale);
      current().decksScale = order[(idx + 1) % order.length];
      persist();
    },
    toggleCompact() { current().compact = !current().compact; persist(); },

    isMinimized(id: string) { return current().minimized.includes(id); },
    setMinimized(id: string, min: boolean, tab?: TabKey) {
      const set = new Set(current().minimized);
      if (min) set.add(id); else set.delete(id);
      current().minimized = Array.from(set);
      if (tab) recompactTab(tab);
      else for (const t of ALL_TABS) recompactTab(t);
      persist();
    },
    setAllMinimized(min: boolean) {
      current().minimized = min ? PANEL_DEFS.map(p => p.id) : [];
      for (const t of ALL_TABS) recompactTab(t);
      persist();
    },

    isHidden(id: string) { return current().hidden.includes(id); },
    setHidden(id: string, hide: boolean, tab?: TabKey) {
      const set = new Set(current().hidden);
      if (hide) set.add(id); else set.delete(id);
      current().hidden = Array.from(set);
      if (tab) recompactTab(tab);
      else for (const t of ALL_TABS) recompactTab(t);
      persist();
    },
    showAllPanels() {
      current().hidden = [];
      for (const t of ALL_TABS) recompactTab(t);
      persist();
    },

    getCtrlMode(id: string): CtrlMode { return current().ctrlModes[id] === 'c3' ? 'c3' : 'c1'; },
    setCtrlMode(id: string, mode: CtrlMode) {
      current().ctrlModes = { ...current().ctrlModes, [id]: mode };
      persist();
    },

    resetTab(tab: TabKey) {
      current().tabLayouts = { ...current().tabLayouts, [tab]: makeFactoryTabLayout(tab) };
      persist();
    },

    reset() {
      desks[activeDesk] = makeFactoryDesk(activeDesk);
      activeNamedId = null;
      persist();
    },
  };
}

export const workspace = createWorkspaceStore();
