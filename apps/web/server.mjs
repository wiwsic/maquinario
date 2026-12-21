// ═══════════════════════════════════════════════════════════════════════════
// apps/web/server.mjs
//
// Servidor HTTP do Maquinário (usado em `npm run dev:web` e embarcado no
// processo Main do Electron Desktop na Fase 3):
//   - Serve o Cockpit (`/console/`), o Motor (`/stage/`) e os Presets
//     open-source (`/presets/`) direto do repositório (read-only).
//   - Persiste Cenas, Sets, Layer Presets e Mídia exclusivamente na pasta
//     UserData (`~/Documents/Maquinario` ou `MAQUINARIO_DATA_DIR`).
// ═══════════════════════════════════════════════════════════════════════════
import http from "node:http"
import { createReadStream } from "node:fs"
import { mkdir, readdir, readFile, stat, unlink, writeFile } from "node:fs/promises"
import { dirname, extname, join, normalize, resolve } from "node:path"
import { fileURLToPath } from "node:url"
import { ensureUserDataLayout } from "./userdata.mjs"

const __dirname = dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = resolve(__dirname, "../..")
const PUBLIC_DIR = join(__dirname, "public")
const PRESETS_DIR = join(REPO_ROOT, "presets")

const SAFE_ID_RE = /^[a-z0-9][a-z0-9_-]{0,80}$/i
const MAX_JSON_BYTES = 16 * 1024 * 1024

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".map": "application/json; charset=utf-8",
  ".glsl": "text/plain; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".mp4": "video/mp4",
  ".webm": "video/webm",
  ".mov": "video/quicktime",
  ".woff2": "font/woff2",
}

const BASE_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
}

function sendJson(res, status, obj) {
  res.writeHead(status, {
    ...BASE_HEADERS,
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  })
  res.end(JSON.stringify(obj))
}

function readBody(req) {
  return new Promise((resolveBody, reject) => {
    const chunks = []
    let bytes = 0
    req.on("data", c => {
      bytes += c.length
      if (bytes > MAX_JSON_BYTES) {
        reject(new Error("Payload excede 16 MB"))
        req.destroy()
        return
      }
      chunks.push(c)
    })
    req.on("end", () => {
      try {
        resolveBody(JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}"))
      } catch (e) {
        reject(e)
      }
    })
    req.on("error", reject)
  })
}

async function handleJsonCollection(req, res, p, baseRoute, dir, listKey) {
  if (p === baseRoute && req.method === "GET") {
    await mkdir(dir, { recursive: true })
    const files = (await readdir(dir)).filter(f => f.endsWith(".json")).sort()
    const items = []
    for (const f of files) {
      try {
        items.push(JSON.parse(await readFile(join(dir, f), "utf8")))
      } catch {}
    }
    sendJson(res, 200, { ok: true, [listKey]: items })
    return true
  }
  if (p === baseRoute && req.method === "POST") {
    try {
      const body = await readBody(req)
      const id = String(body.id || "").trim()
      if (!SAFE_ID_RE.test(id)) {
        sendJson(res, 400, { ok: false, error: "ID inválido" })
        return true
      }
      await mkdir(dir, { recursive: true })
      await writeFile(join(dir, `${id}.json`), JSON.stringify(body, null, 2) + "\n", "utf8")
      sendJson(res, 200, { ok: true, id })
    } catch (err) {
      sendJson(res, 400, { ok: false, error: err.message })
    }
    return true
  }
  if (p.startsWith(baseRoute + "/") && req.method === "DELETE") {
    const id = p.slice(baseRoute.length + 1)
    if (!SAFE_ID_RE.test(id)) {
      sendJson(res, 400, { ok: false, error: "ID inválido" })
      return true
    }
    try {
      await unlink(join(dir, `${id}.json`))
      sendJson(res, 200, { ok: true, deleted: id })
    } catch {
      sendJson(res, 404, { ok: false, error: "Não encontrado" })
    }
    return true
  }
  return false
}

async function serveStaticFile(req, res, absPath) {
  let st
  try {
    st = await stat(absPath)
    if (st.isDirectory()) {
      absPath = join(absPath, "index.html")
      st = await stat(absPath)
    }
  } catch {
    return false
  }
  const ext = extname(absPath).toLowerCase()
  const mime = MIME[ext] || "application/octet-stream"
  const range = req.headers.range
  if (range && st.size > 0) {
    const m = /bytes=(\d*)-(\d*)/.exec(range)
    const start = m && m[1] ? parseInt(m[1], 10) : 0
    const end = m && m[2] ? Math.min(st.size - 1, parseInt(m[2], 10)) : st.size - 1
    res.writeHead(206, {
      ...BASE_HEADERS,
      "Content-Type": mime,
      "Content-Range": `bytes ${start}-${end}/${st.size}`,
      "Accept-Ranges": "bytes",
      "Content-Length": end - start + 1,
    })
    createReadStream(absPath, { start, end }).pipe(res)
    return true
  }
  res.writeHead(200, {
    ...BASE_HEADERS,
    "Content-Type": mime,
    "Content-Length": st.size,
    "Accept-Ranges": "bytes",
    "Cache-Control": "no-cache",
  })
  createReadStream(absPath).pipe(res)
  return true
}

function safeResolve(baseDir, relPath) {
  const norm = normalize(relPath).replace(/^(\.\.(\/|\\|$))+/, "")
  const abs = resolve(baseDir, norm)
  return abs.startsWith(baseDir) ? abs : null
}

export async function startMaquinarioServer({
  port = Number(process.env.PORT || 8124),
  host = "127.0.0.1",
  dataDir = "",
  publicDir = PUBLIC_DIR,
  presetsDir = PRESETS_DIR,
} = {}) {
  const userData = await ensureUserDataLayout(dataDir)
  const resolvedPublicDir = resolve(publicDir)
  const resolvedPresetsDir = resolve(presetsDir)

  const server = http.createServer(async (req, res) => {
    try {
      if (req.method === "OPTIONS") {
        res.writeHead(204, BASE_HEADERS)
        res.end()
        return
      }
      const p = decodeURIComponent((req.url || "/").split("?")[0])

      // APIs backed by clean UserData directory
      if (p === "/api/userdata" && req.method === "GET") {
        sendJson(res, 200, { ok: true, userData })
        return
      }
      if (await handleJsonCollection(req, res, p, "/api/scenes", userData.scenes, "scenes")) return
      if (await handleJsonCollection(req, res, p, "/api/sets", userData.shows, "sets")) return
      if (await handleJsonCollection(req, res, p, "/api/layer-presets", userData.layerPresets, "presets")) return

      // Redirect root -> /console/
      if (p === "/" || p === "/index.html") {
        res.writeHead(302, { Location: "/console/" })
        res.end()
        return
      }

      // Open-source read-only presets (/presets/*)
      if (p.startsWith("/presets/")) {
        const abs = safeResolve(resolvedPresetsDir, p.slice("/presets/".length))
        if (abs && (await serveStaticFile(req, res, abs))) return
      }

      // User media (/userdata/media/*)
      if (p.startsWith("/userdata/media/")) {
        const abs = safeResolve(userData.media, p.slice("/userdata/media/".length))
        if (abs && (await serveStaticFile(req, res, abs))) return
      }

      // Built static apps (/console/*, /stage/*)
      const pubAbs = safeResolve(resolvedPublicDir, p.replace(/^\/+/, ""))
      if (pubAbs && (await serveStaticFile(req, res, pubAbs))) return

      res.writeHead(404, { ...BASE_HEADERS, "Content-Type": "text/plain; charset=utf-8" })
      res.end("404 Not Found: " + p)
    } catch (err) {
      res.writeHead(500, { ...BASE_HEADERS, "Content-Type": "text/plain; charset=utf-8" })
      res.end("500 Internal Error: " + (err && err.message))
    }
  })

  await new Promise((resolveListen, rejectListen) => {
    server.once("error", rejectListen)
    server.listen(port, host, () => resolveListen())
  })
  const addr = server.address()
  const actualPort = typeof addr === "object" && addr ? addr.port : port
  return {
    server,
    port: actualPort,
    url: `http://${host}:${actualPort}`,
    userData,
    close: () => new Promise(r => server.close(() => r())),
  }
}

// Direct CLI execution
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  startMaquinarioServer().then(info => {
    console.log(`[maquinario] Web + Cockpit em ${info.url}/console/`)
    console.log(`[maquinario] UserData: ${info.userData.root}`)
  })
}
