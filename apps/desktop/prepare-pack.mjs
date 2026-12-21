// Copia server.mjs e userdata.mjs para apps/desktop/server/ antes do electron-builder
import { copyFileSync, mkdirSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"

const __dirname = dirname(fileURLToPath(import.meta.url))
const dst = join(__dirname, "server")
mkdirSync(dst, { recursive: true })
copyFileSync(join(__dirname, "..", "web", "server.mjs"), join(dst, "server.mjs"))
copyFileSync(join(__dirname, "..", "web", "userdata.mjs"), join(dst, "userdata.mjs"))
console.log("[desktop/prepare-pack] server.mjs + userdata.mjs copiados para apps/desktop/server/")
