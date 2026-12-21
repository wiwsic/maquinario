// ═══════════════════════════════════════════════════════════════════════════
// src/cue-bank.js
//
// Banco de 8 Cues / Looks (Snapshots completos de cena) do Apofenia:
// grava e dispara com 1 clique / F1–F8 / MIDI Learn:
//   faixa + Post-FX + filtro de cor + overlays (img/vid/blend/escala) + sinais.
// ═══════════════════════════════════════════════════════════════════════════

const LS_CUES_KEY = "apofenia_cues_v1"
export const CUE_SLOT_COUNT = 8

function loadSavedCues() {
  try {
    const raw = window.localStorage.getItem(LS_CUES_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed : null
  } catch {
    return null
  }
}

function saveCues(slots) {
  try {
    window.localStorage.setItem(LS_CUES_KEY, JSON.stringify(slots))
  } catch {}
}

export function createCueBank({ captureCurrentLook, applyLook }) {
  let slots = new Array(CUE_SLOT_COUNT).fill(null)
  const saved = loadSavedCues()
  if (saved) {
    for (let i = 0; i < CUE_SLOT_COUNT; i++) slots[i] = saved[i] || null
  }

  let activeIndex = -1
  const listeners = new Set()
  function emit() {
    for (const fn of listeners) {
      try { fn(api) } catch (e) { console.error("[cue-bank]", e) }
    }
  }

  function validSlot(idx) {
    return Number.isInteger(idx) && idx >= 0 && idx < CUE_SLOT_COUNT
  }

  function saveSlot(idx, customLabel) {
    if (!validSlot(idx) || typeof captureCurrentLook !== "function") return null
    const snap = captureCurrentLook()
    if (!snap) return null
    const label =
      customLabel && String(customLabel).trim()
        ? String(customLabel).trim()
        : snap.defaultLabel || `Cue ${idx + 1}`
    slots[idx] = { ...snap, label, savedAt: Date.now() }
    activeIndex = idx
    saveCues(slots)
    emit()
    return slots[idx]
  }

  function recallSlot(idx) {
    if (!validSlot(idx)) return false
    const cue = slots[idx]
    if (!cue || typeof applyLook !== "function") return false
    activeIndex = idx
    applyLook(cue)
    emit()
    return true
  }

  function clearSlot(idx) {
    if (!validSlot(idx)) return
    slots[idx] = null
    if (activeIndex === idx) activeIndex = -1
    saveCues(slots)
    emit()
  }

  function loadExternalCues(arr) {
    if (!Array.isArray(arr)) return
    for (let i = 0; i < CUE_SLOT_COUNT; i++) {
      if (arr[i] && typeof arr[i] === "object") slots[i] = { ...arr[i] }
    }
    saveCues(slots)
    emit()
  }

  function exportSlots() {
    return slots.map(c => (c ? { ...c } : null))
  }

  const api = {
    count: CUE_SLOT_COUNT,
    get activeIndex() { return activeIndex },
    get slots() { return slots.map(c => (c ? { label: c.label, trackName: c.trackName, fx: c.fx, colorIndex: c.colorIndex } : null)) },
    getRawSlot: idx => (validSlot(idx) ? slots[idx] : null),
    saveSlot,
    recallSlot,
    clearSlot,
    loadExternalCues,
    exportSlots,
    onChange(fn) {
      listeners.add(fn)
      return () => listeners.delete(fn)
    },
  }

  return api
}
