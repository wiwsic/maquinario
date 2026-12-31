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
import { createReadStream, createWriteStream } from "node:fs"
import { mkdir, readdir, readFile, stat, unlink, writeFile } from "node:fs/promises"
import { basename, dirname, extname, join, normalize, resolve } from "node:path"
import { fileURLToPath } from "node:url"
import { ensureUserDataLayout } from "./userdata.mjs"

const __dirname = dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = resolve(__dirname, "../..")
const PUBLIC_DIR = join(__dirname, "public")
const PRESETS_DIR = join(REPO_ROOT, "presets")

const SAFE_ID_RE = /^[a-z0-9][a-z0-9_-]{0,80}$/i
const SAFE_FILE_RE = /^[a-z0-9][a-z0-9_.-]{0,95}\.json$/i
const MAX_JSON_BYTES = 16 * 1024 * 1024
const IMAGE_EXTS = new Set([".png", ".jpg", ".jpeg", ".webp", ".gif", ".svg"])
const VIDEO_EXTS = new Set([".mp4", ".webm", ".mov", ".mkv", ".m4v"])
const SKIP_SCAN_DIRS = new Set(["node_modules", ".git", ".cache", "dist", "release", "target"])

async function readUserConfig(userData) {
  const cfgPath = join(userData.root, "config.json")
  try {
    const parsed = JSON.parse(await readFile(cfgPath, "utf8"))
    const rawFolders = Array.isArray(parsed?.mediaFolders) ? parsed.mediaFolders : []
    const seen = new Set()
    const mediaFolders = []
    for (const f of rawFolders) {
      const abs = resolve(String(f || "").trim())
      if (abs && !seen.has(abs)) {
        seen.add(abs)
        mediaFolders.push(abs)
      }
    }
    return { mediaFolders }
  } catch {
    return { mediaFolders: [] }
  }
}

async function writeUserConfig(userData, cfg) {
  const cfgPath = join(userData.root, "config.json")
  const out = {
    mediaFolders: Array.isArray(cfg?.mediaFolders) ? cfg.mediaFolders : [],
    updatedAt: new Date().toISOString(),
  }
  await writeFile(cfgPath, JSON.stringify(out, null, 2) + "\n", "utf8")
  return out
}

function getEffectiveMediaFolders(cfg) {
  const envDirs = String(process.env.MAQUINARIO_MEDIA_DIRS || "")
    .split(process.platform === "win32" ? ";" : ":")
    .map(s => s.trim())
    .filter(Boolean)
    .map(s => resolve(s))
  const seen = new Set()
  const all = []
  for (const d of [...(cfg.mediaFolders || []), ...envDirs]) {
    if (!seen.has(d)) {
      seen.add(d)
      all.push(d)
    }
  }
  return all
}

async function scanMediaDirRecursive(rootDir, urlPrefix, maxDepth = 4) {
  const images = []
  const videos = []
  async function walk(curDir, relParts, depth) {
    if (depth > maxDepth) return
    let entries
    try {
      entries = await readdir(curDir, { withFileTypes: true })
    } catch {
      return
    }
    entries.sort((a, b) => a.name.localeCompare(b.name))
    for (const ent of entries) {
      if (!ent.name || ent.name.startsWith(".")) continue
      if (ent.isDirectory()) {
        if (SKIP_SCAN_DIRS.has(ent.name)) continue
        await walk(join(curDir, ent.name), [...relParts, ent.name], depth + 1)
      } else if (ent.isFile()) {
        const ext = extname(ent.name).toLowerCase()
        const isImg = IMAGE_EXTS.has(ext)
        const isVid = VIDEO_EXTS.has(ext)
        if (!isImg && !isVid) continue
        const encodedRel = [...relParts, ent.name].map(encodeURIComponent).join("/")
        const url = `${urlPrefix}/${encodedRel}`
        if (isImg) images.push(url)
        else videos.push(url)
      }
    }
  }
  await walk(rootDir, [], 0)
  return { images, videos }
}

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

function compactTimestamp() {
  return new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19)
}

async function listJsonDir(dirPath) {
  try {
    await mkdir(dirPath, { recursive: true })
    const files = (await readdir(dirPath)).filter(f => !f.startsWith(".") && f.endsWith(".json")).sort()
    const items = []
    for (const f of files) {
      try {
        const parsed = JSON.parse(await readFile(join(dirPath, f), "utf8"))
        if (parsed && typeof parsed === "object") {
          if (!parsed.id) parsed.id = f.replace(/\.json$/i, "")
          items.push(parsed)
        }
      } catch {}
    }
    return items
  } catch {
    return []
  }
}

async function createAutoBackupIfExists(backupsDir, kind, id, filePath) {
  try {
    const existing = await readFile(filePath, "utf8")
    if (!existing) return
    const subDir = join(backupsDir, "auto", kind)
    await mkdir(subDir, { recursive: true })
    await writeFile(join(subDir, `${id}__${compactTimestamp()}.json`), existing, "utf8")
    const all = (await readdir(subDir)).filter(f => f.startsWith(`${id}__`) && f.endsWith(".json")).sort()
    while (all.length > 25) {
      const oldest = all.shift()
      if (oldest) await unlink(join(subDir, oldest)).catch(() => {})
    }
  } catch {}
}

async function buildFullBackupBundle(userData, label = "") {
  const [scenes, sets, layerPresets] = await Promise.all([
    listJsonDir(userData.scenes),
    listJsonDir(userData.shows),
    listJsonDir(userData.layerPresets),
  ])
  return {
    schemaVersion: 1,
    app: "maquinario",
    createdAt: new Date().toISOString(),
    label: String(label || "").trim() || "Backup Completo",
    counts: { sets: sets.length, scenes: scenes.length, layerPresets: layerPresets.length },
    sets,
    scenes,
    layerPresets,
  }
}

async function saveFullBackupSnapshot(userData, label = "") {
  const bundle = await buildFullBackupBundle(userData, label)
  const snapDir = join(userData.backups, "snapshots")
  await mkdir(snapDir, { recursive: true })
  const slug = String(label || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 28)
  const file = `maquinario-bkp-${compactTimestamp()}${slug ? "-" + slug : ""}.json`
  await writeFile(join(snapDir, file), JSON.stringify(bundle, null, 2) + "\n", "utf8")
  return { file, bundle }
}

async function listBackupSnapshots(userData) {
  try {
    const snapDir = join(userData.backups, "snapshots")
    await mkdir(snapDir, { recursive: true })
    const entries = await readdir(snapDir)
    const files = entries.filter(f => SAFE_FILE_RE.test(f)).sort().reverse()
    const out = []
    for (const f of files.slice(0, 50)) {
      try {
        const full = join(snapDir, f)
        const st = await stat(full)
        const parsed = JSON.parse(await readFile(full, "utf8"))
        out.push({
          file: f,
          label: parsed.label || f,
          createdAt: parsed.createdAt || st.mtime.toISOString(),
          setsCount: Array.isArray(parsed.sets) ? parsed.sets.length : 0,
          scenesCount: Array.isArray(parsed.scenes) ? parsed.scenes.length : 0,
          sizeKb: Math.max(1, Math.round(st.size / 1024)),
        })
      } catch {}
    }
    return out
  } catch {
    return []
  }
}

async function handleJsonCollection(req, res, p, baseRoute, dir, listKey, backupsDir) {
  if (p === baseRoute && req.method === "GET") {
    const items = await listJsonDir(dir)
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
      const target = join(dir, `${id}.json`)
      if (backupsDir) await createAutoBackupIfExists(backupsDir, listKey, id, target)
      await writeFile(target, JSON.stringify(body, null, 2) + "\n", "utf8")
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
      const target = join(dir, `${id}.json`)
      if (backupsDir) await createAutoBackupIfExists(backupsDir, listKey, id, target)
      await unlink(target)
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
  const normPath = absPath.replace(/\\/g, "/")
  const isImmutableAsset = normPath.includes("/console/assets/")
  res.writeHead(200, {
    ...BASE_HEADERS,
    "Content-Type": mime,
    "Content-Length": st.size,
    "Accept-Ranges": "bytes",
    "Cache-Control": isImmutableAsset
      ? "public, max-age=31536000, immutable"
      : "no-store, no-cache, must-revalidate, max-age=0",
    ...(isImmutableAsset ? {} : { "Pragma": "no-cache", "Expires": "0" }),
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
      if (await handleJsonCollection(req, res, p, "/api/scenes", userData.scenes, "scenes", userData.backups)) return
      if (await handleJsonCollection(req, res, p, "/api/sets", userData.shows, "sets", userData.backups)) return
      if (await handleJsonCollection(req, res, p, "/api/layer-presets", userData.layerPresets, "presets", userData.backups)) return

      // Backups completos em UserData/backups/snapshots/
      if (p === "/api/backup/bundle" && req.method === "GET") {
        const bundle = await buildFullBackupBundle(userData, "Download Manual")
        const filename = `maquinario-backup-${compactTimestamp()}.json`
        res.writeHead(200, {
          ...BASE_HEADERS,
          "Content-Type": "application/json; charset=utf-8",
          "Content-Disposition": `attachment; filename="${filename}"`,
          "Cache-Control": "no-store",
        })
        res.end(JSON.stringify(bundle, null, 2) + "\n")
        return
      }
      if (p === "/api/backup/list" && req.method === "GET") {
        const snapshots = await listBackupSnapshots(userData)
        sendJson(res, 200, { ok: true, snapshots })
        return
      }
      if (p === "/api/backup/snapshot" && req.method === "POST") {
        try {
          const body = await readBody(req)
          const { file, bundle } = await saveFullBackupSnapshot(userData, body.label || "")
          sendJson(res, 200, { ok: true, file, createdAt: bundle.createdAt, counts: bundle.counts })
        } catch (err) {
          sendJson(res, 400, { ok: false, error: err.message })
        }
        return
      }
      if (p === "/api/backup/restore" && req.method === "POST") {
        try {
          const body = await readBody(req)
          let bundle = body
          if (body.file && SAFE_FILE_RE.test(String(body.file))) {
            bundle = JSON.parse(await readFile(join(userData.backups, "snapshots", String(body.file)), "utf8"))
          }
          const sets = Array.isArray(bundle.sets) ? bundle.sets : []
          const scenes = Array.isArray(bundle.scenes) ? bundle.scenes : []
          const layerPresets = Array.isArray(bundle.layerPresets) ? bundle.layerPresets : []
          if (!sets.length && !scenes.length && !layerPresets.length) {
            sendJson(res, 400, { ok: false, error: "Backup sem sets ou cenas válidas" })
            return
          }
          await saveFullBackupSnapshot(userData, "pre-restore")
          await mkdir(userData.scenes, { recursive: true })
          await mkdir(userData.shows, { recursive: true })
          await mkdir(userData.layerPresets, { recursive: true })
          let restoredScenes = 0, restoredSets = 0, restoredLayerPresets = 0
          for (const sc of scenes) {
            const id = String(sc && sc.id || "").trim()
            if (!SAFE_ID_RE.test(id)) continue
            await writeFile(join(userData.scenes, `${id}.json`), JSON.stringify(sc, null, 2) + "\n", "utf8")
            restoredScenes++
          }
          for (const stObj of sets) {
            const id = String(stObj && stObj.id || "").trim()
            if (!SAFE_ID_RE.test(id)) continue
            await writeFile(join(userData.shows, `${id}.json`), JSON.stringify(stObj, null, 2) + "\n", "utf8")
            restoredSets++
          }
          for (const lp of layerPresets) {
            const id = String(lp && lp.id || "").trim()
            if (!SAFE_ID_RE.test(id)) continue
            await writeFile(join(userData.layerPresets, `${id}.json`), JSON.stringify(lp, null, 2) + "\n", "utf8")
            restoredLayerPresets++
          }
          sendJson(res, 200, { ok: true, restoredSets, restoredScenes, restoredLayerPresets })
        } catch (err) {
          sendJson(res, 400, { ok: false, error: err.message })
        }
        return
      }

      // Upload local de mídia (Imagens, GIFs, Vídeos) -> UserData/media/
      if (p === "/api/media/upload" && req.method === "POST") {
        try {
          const rawName = decodeURIComponent(String(req.headers["x-file-name"] || "media.png"))
          const base = basename(rawName).replace(/[^a-zA-Z0-9._ -]/g, "_").trim() || "media.png"
          const ext = extname(base).toLowerCase()
          const isImg = IMAGE_EXTS.has(ext)
          const isVid = VIDEO_EXTS.has(ext)
          if (!isImg && !isVid) {
            sendJson(res, 400, { ok: false, error: `Extensão não suportada: ${ext || "desconhecida"}` })
            return
          }
          await mkdir(userData.media, { recursive: true })
          const targetPath = safeResolve(userData.media, base)
          if (!targetPath) {
            sendJson(res, 403, { ok: false, error: "Caminho inválido" })
            return
          }
          const MAX_MEDIA_BYTES = 180 * 1024 * 1024
          let written = 0
          await new Promise((resolveUp, rejectUp) => {
            const ws = createWriteStream(targetPath)
            req.on("data", chunk => {
              written += chunk.length
              if (written > MAX_MEDIA_BYTES) {
                ws.destroy()
                req.destroy()
                rejectUp(new Error("Arquivo excede limite de 180MB"))
                return
              }
              ws.write(chunk)
            })
            req.on("end", () => ws.end(resolveUp))
            req.on("error", err => { ws.destroy(); rejectUp(err) })
            ws.on("error", rejectUp)
          })
          const kind = isVid ? "video" : ext === ".gif" ? "gif" : "image"
          sendJson(res, 200, { ok: true, name: base, kind, src: `/userdata/media/${encodeURIComponent(base)}` })
        } catch (err) {
          sendJson(res, 400, { ok: false, error: err.message })
        }
        return
      }

      // Mapear pastas externas de Acervo (persistido em UserData/config.json)
      if (p === "/api/media-folders" && req.method === "GET") {
        const cfg = await readUserConfig(userData)
        const folders = getEffectiveMediaFolders(cfg)
        sendJson(res, 200, { ok: true, userDataMedia: userData.media, folders, savedFolders: cfg.mediaFolders })
        return
      }
      if (p === "/api/media-folders" && req.method === "POST") {
        try {
          const body = await readBody(req)
          const cfg = await readUserConfig(userData)
          const action = String(body?.action || "add")
          const rawPaths = Array.isArray(body?.paths)
            ? body.paths
            : body?.path
              ? [body.path]
              : []
          if (action === "remove") {
            const toRemove = new Set(rawPaths.map(s => resolve(String(s || "").trim())))
            cfg.mediaFolders = cfg.mediaFolders.filter(f => !toRemove.has(resolve(f)))
            await writeUserConfig(userData, cfg)
            sendJson(res, 200, { ok: true, folders: getEffectiveMediaFolders(cfg) })
            return
          }
          const added = []
          for (const rp of rawPaths) {
            const abs = resolve(String(rp || "").trim())
            if (!abs) continue
            const st = await stat(abs).catch(() => null)
            if (!st || !st.isDirectory()) {
              sendJson(res, 400, { ok: false, error: `Pasta não encontrada: ${abs}` })
              return
            }
            if (!cfg.mediaFolders.includes(abs)) {
              cfg.mediaFolders.push(abs)
              added.push(abs)
            }
          }
          await writeUserConfig(userData, cfg)
          sendJson(res, 200, { ok: true, added, folders: getEffectiveMediaFolders(cfg) })
        } catch (err) {
          sendJson(res, 400, { ok: false, error: err.message })
        }
        return
      }

      // Auto-descoberta recursiva de mídias do UserData + Pastas Externas Mapeadas + shows + scenes
      if (p === "/api/assets" && req.method === "GET") {
        await mkdir(userData.media, { recursive: true })
        const cfg = await readUserConfig(userData)
        const folders = getEffectiveMediaFolders(cfg)

        const own = await scanMediaDirRecursive(userData.media, "/userdata/media", 4)
        const images = [...own.images]
        const videos = [...own.videos]
        const folderStats = []

        for (let i = 0; i < folders.length; i++) {
          const dir = folders[i]
          const found = await scanMediaDirRecursive(dir, `/ext-media/${i}`, 4)
          images.push(...found.images)
          videos.push(...found.videos)
          folderStats.push({
            index: i,
            path: dir,
            name: basename(dir) || dir,
            count: found.images.length + found.videos.length,
          })
        }

        const shows = (await readdir(userData.shows).catch(() => []))
          .filter(f => f.endsWith(".json")).map(f => f.replace(/\.json$/i, "")).sort()
        const scenes = (await readdir(userData.scenes).catch(() => []))
          .filter(f => f.endsWith(".json")).map(f => f.replace(/\.json$/i, "")).sort()
        sendJson(res, 200, {
          ok: true,
          images,
          videos,
          shows,
          scenes,
          userDataMedia: userData.media,
          mediaFolders: folderStats,
        })
        return
      }

      if (p === "/favicon.ico") {
        res.writeHead(204, BASE_HEADERS)
        res.end()
        return
      }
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

      // External mapped media folders (/ext-media/<idx>/<relPath>)
      if (p.startsWith("/ext-media/")) {
        const rest = p.slice("/ext-media/".length)
        const slash = rest.indexOf("/")
        if (slash > 0) {
          const idx = Number(rest.slice(0, slash))
          const rel = rest.slice(slash + 1)
          const cfg = await readUserConfig(userData)
          const folders = getEffectiveMediaFolders(cfg)
          if (Number.isInteger(idx) && idx >= 0 && idx < folders.length) {
            const abs = safeResolve(folders[idx], rel)
            if (abs && (await serveStaticFile(req, res, abs))) return
          }
        }
      }

      // Legacy compatibility: resolve /images/<file> & /videos/<file> across UserData & mapped folders
      if (p.startsWith("/images/") || p.startsWith("/videos/")) {
        const rel = p.replace(/^\/(images|videos)\//, "")
        const direct = safeResolve(userData.media, rel)
        if (direct && (await serveStaticFile(req, res, direct))) return
        const cfg = await readUserConfig(userData)
        const folders = getEffectiveMediaFolders(cfg)
        for (const dir of folders) {
          const cand = safeResolve(dir, rel)
          if (cand && (await serveStaticFile(req, res, cand))) return
        }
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
