// Build @maquinario/engine browser bundle into apps/web/public/stage/maquinario-engine.js
import * as esbuild from "esbuild"
import { mkdirSync } from "node:fs"
import { resolve, dirname } from "node:path"
import { fileURLToPath } from "node:url"

const __dirname = dirname(fileURLToPath(import.meta.url))
const OUT_DIR = resolve(__dirname, "../../apps/web/public/stage")
mkdirSync(OUT_DIR, { recursive: true })

await esbuild.build({
  entryPoints: [resolve(__dirname, "src/stage-runtime.js")],
  bundle: true,
  format: "esm",
  target: ["es2022"],
  loader: { ".glsl": "text" },
  outfile: resolve(OUT_DIR, "maquinario-engine.js"),
  sourcemap: true,
  logLevel: "info",
})
