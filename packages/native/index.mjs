// ESM loader for the compiled @maquinario/native Rust napi-rs addon
import { createRequire } from "node:module"
import { existsSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"

const __dirname = dirname(fileURLToPath(import.meta.url))
const require = createRequire(import.meta.url)

const candidates = [
  join(__dirname, "maquinario-native.node"),
  join(__dirname, "target", "release", "libmaquinario_native.so"),
  join(__dirname, "target", "release", "maquinario_native.dll"),
  join(__dirname, "target", "release", "libmaquinario_native.dylib"),
]

let binding = null
for (const p of candidates) {
  if (existsSync(p)) {
    try {
      binding = require(p)
      break
    } catch {}
  }
}

if (!binding) {
  throw new Error("@maquinario/native binary not built yet — run: npm --workspace=@maquinario/native run build:rs")
}

export default binding
export const {
  getCapabilities,
  listMidiInputs,
  parseMidiCcJson,
  startOscServer,
  pollOscMessages,
  stopOscServer,
  sendOscFloat,
  setLinkEnabled,
  setLinkBpm,
  getLinkState,
  setSpoutEnabled,
  publishSpoutSharedHandle,
  stopSpout,
  getSpoutState,
} = binding
