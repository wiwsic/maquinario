// Build @maquinario/engine browser bundle into apps/web/public/stage/maquinario-engine.js
import * as esbuild from "esbuild"
import { copyFileSync, mkdirSync, readFileSync } from "node:fs"
import { createHash } from "node:crypto"
import { resolve, dirname } from "node:path"
import { fileURLToPath } from "node:url"

const __dirname = dirname(fileURLToPath(import.meta.url))
const OUT_DIR = resolve(__dirname, "../../apps/web/public/stage")
mkdirSync(OUT_DIR, { recursive: true })

const workerSrc = resolve(__dirname, "src/core/vision-ml-worker.js")
const workerHash = createHash("sha256").update(readFileSync(workerSrc)).digest("hex").slice(0, 12)

await esbuild.build({
  entryPoints: [resolve(__dirname, "src/stage-runtime.js")],
  bundle: true,
  format: "esm",
  target: ["es2022"],
  loader: { ".glsl": "text" },
  define: {
    __VISION_WORKER_HASH__: JSON.stringify(workerHash),
  },
  outfile: resolve(OUT_DIR, "maquinario-engine.js"),
  sourcemap: true,
  logLevel: "info",
})

// Copy off-thread VisionML Web Worker alongside maquinario-engine.js
copyFileSync(
  workerSrc,
  resolve(OUT_DIR, "vision-ml-worker.js"),
)
