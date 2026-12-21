#!/usr/bin/env node
// ═══════════════════════════════════════════════════════════════════════════
// scripts/import-legacy.mjs
//
// Copia shows privados (ex.: FirmaFest III), cenas salvas (`library/scenes/`)
// e mídias (`images/`, `videos/`) de um repositório Apofenia antigo para a
// pasta UserData limpa do Maquinário (`~/Documents/Maquinario`), sem poluir
// o repositório open-source.
//
// Uso: node scripts/import-legacy.mjs [caminho-repo-antigo] [pasta-userdata]
// ═══════════════════════════════════════════════════════════════════════════
import { copyFile, readdir, stat } from "node:fs/promises"
import { existsSync } from "node:fs"
import { join, resolve } from "node:path"
import { ensureUserDataLayout } from "../apps/web/userdata.mjs"

const legacyRoot = resolve(process.argv[2] || "/root/github/vjset-pelicula")
const userData = await ensureUserDataLayout(process.argv[3] || "")

async function copyJsonDir(srcDir, dstDir, filterFn = () => true) {
  if (!existsSync(srcDir)) return 0
  const files = (await readdir(srcDir)).filter(f => f.endsWith(".json") && filterFn(f))
  let count = 0
  for (const f of files) {
    await copyFile(join(srcDir, f), join(dstDir, f))
    count++
  }
  return count
}

async function copyMediaDir(srcDir, dstDir) {
  if (!existsSync(srcDir)) return 0
  const files = await readdir(srcDir)
  let count = 0
  for (const f of files) {
    const s = join(srcDir, f)
    const st = await stat(s)
    if (st.isFile()) {
      await copyFile(s, join(dstDir, f))
      count++
    }
  }
  return count
}

const curatedNames = new Set([
  "acervo-wiw.json",
  "curadoria-hydra.json",
  "curadoria-p5.json",
  "curadoria-shaders.json",
  "physarium-v2.json",
  "set-limpo.json",
])

const showsCopied = await copyJsonDir(join(legacyRoot, "shows"), userData.shows, f => !curatedNames.has(f))
const scenesCopied = await copyJsonDir(join(legacyRoot, "library", "scenes"), userData.scenes)
const imgsCopied = await copyMediaDir(join(legacyRoot, "images"), userData.media)
const vidsCopied = await copyMediaDir(join(legacyRoot, "videos"), userData.media)

console.log(`[maquinario/import-legacy] Origem:   ${legacyRoot}`)
console.log(`[maquinario/import-legacy] UserData: ${userData.root}`)
console.log(`  ✓ ${showsCopied} shows privados copiados (ex.: firmafest-iii.json)`)
console.log(`  ✓ ${scenesCopied} cenas salvas copiadas`)
console.log(`  ✓ ${imgsCopied + vidsCopied} arquivos de mídia copiados`)
