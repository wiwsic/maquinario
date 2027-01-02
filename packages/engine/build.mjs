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

// Bundle off-thread GIF Encoder Web Worker (with gifenc + dithering + alpha)
const gifWorkerOut = resolve(OUT_DIR, "gif-encoder-worker.js")
await esbuild.build({
  entryPoints: [resolve(__dirname, "src/core/gif-encoder-worker.js")],
  bundle: true,
  format: "esm",
  target: ["es2022"],
  outfile: gifWorkerOut,
  logLevel: "info",
})
const gifWorkerHash = createHash("sha256").update(readFileSync(gifWorkerOut)).digest("hex").slice(0, 12)

await esbuild.build({
  entryPoints: [resolve(__dirname, "src/stage-runtime.js")],
  bundle: true,
  format: "esm",
  target: ["es2022"],
  loader: { ".glsl": "text" },
  define: {
    __VISION_WORKER_HASH__: JSON.stringify(workerHash),
    __GIF_WORKER_HASH__: JSON.stringify(gifWorkerHash),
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
