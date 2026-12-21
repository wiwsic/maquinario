// ═══════════════════════════════════════════════════════════════════════════
// apps/web/userdata.mjs
//
// Resolve e inicializa a pasta de dados do usuário (UserData) FORA do repo:
//   - Prioridade 1: env `MAQUINARIO_DATA_DIR`
//   - Prioridade 2: `~/Documents/Maquinario` (Win/Mac/Linux)
//   - Subpastas: shows/, scenes/, layer-presets/, media/, backups/
// ═══════════════════════════════════════════════════════════════════════════
import { mkdir } from "node:fs/promises"
import { homedir } from "node:os"
import { join, resolve } from "node:path"

export function resolveUserDataDir(overrideDir = "") {
  const raw = String(overrideDir || process.env.MAQUINARIO_DATA_DIR || "").trim()
  if (raw) return resolve(raw)
  return join(homedir(), "Documents", "Maquinario")
}

export async function ensureUserDataLayout(overrideDir = "") {
  const root = resolveUserDataDir(overrideDir)
  const dirs = {
    root,
    shows: join(root, "shows"),
    scenes: join(root, "scenes"),
    layerPresets: join(root, "layer-presets"),
    media: join(root, "media"),
    backups: join(root, "backups"),
  }
  for (const d of Object.values(dirs)) {
    await mkdir(d, { recursive: true })
  }
  return dirs
}
