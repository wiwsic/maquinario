// ═══════════════════════════════════════════════════════════════════════════
// apps/desktop/main.mjs
//
// Processo Principal do Maquinário Desktop (Electron):
//   - Aplica flags nativas de performance de palco (ZERO background throttling,
//     GPU dedicada forçada, WebGL2 desbloqueado) ANTES de `app.whenReady()`.
//   - Bloqueia suspensão/escurecimento de tela durante o show (`powerSaveBlocker`).
//   - Sobe o servidor local embarcado (`startMaquinarioServer({ port: 0 })`)
//     com UserData limpo em `~/Documents/Maquinario`.
//   - Gerencia Multi-Monitor HDMI nativo (`screen.getAllDisplays()`) abrindo
//     a janela de Projeção borderless fullscreen direto no Monitor 2 (sem
//     popup, sem barra de navegador e sem F11!).
//   - Carrega opcionalmente o addon nativo em Rust (`@maquinario/native`)
//     para MIDI hot-plug, OSC, Ableton Link e Spout2/Syphon.
// ═══════════════════════════════════════════════════════════════════════════
import { app, BrowserWindow, dialog, ipcMain, powerSaveBlocker, screen, shell } from "electron"
import { createRequire } from "node:module"
import { existsSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath, pathToFileURL } from "node:url"
import { createNativeRenderManager } from "./native-render.mjs"

let renderManager = null

const __dirname = dirname(fileURLToPath(import.meta.url))
const require = createRequire(import.meta.url)
const PRELOAD_PATH = join(__dirname, "preload.cjs")
const APP_ICON_PATH = join(__dirname, "build", "icon.png")

async function loadServerModule() {
  const packagedPath = join(__dirname, "server", "server.mjs")
  const devPath = join(__dirname, "..", "web", "server.mjs")
  const chosen = app.isPackaged && existsSync(packagedPath) ? packagedPath : devPath
  return import(pathToFileURL(chosen).href)
}

// ─── 1. Performance & Anti-Throttling GPU Flags (MUST run before ready!) ────
app.commandLine.appendSwitch("disable-renderer-backgrounding")
app.commandLine.appendSwitch("disable-background-timer-throttling")
app.commandLine.appendSwitch("disable-backgrounding-occluded-windows")
app.commandLine.appendSwitch("force_high_performance_gpu")
app.commandLine.appendSwitch("ignore-gpu-blocklist")
app.commandLine.appendSwitch("enable-webgl")
app.commandLine.appendSwitch("autoplay-policy", "no-user-gesture-required")
if (process.env.MAQUINARIO_SWIFTSHADER === "1") {
  app.commandLine.appendSwitch("use-gl", "angle")
  app.commandLine.appendSwitch("use-angle", "swiftshader")
}

let serverInfo = null
let cockpitWin = null
let projectorWin = null
let spoutWin = null
let powerBlockerId = null
let selectedDisplayId = null
let nativeAddon = null

let spoutLiveFps = 0
let spoutFrameAccum = 0
let spoutFpsLastAt = Date.now()
let spoutLastErrAt = 0
let spoutTargetFps = 60
let spoutLastError = null

function getSpoutSnapshot() {
  const base =
    nativeAddon && typeof nativeAddon.getSpoutState === "function"
      ? nativeAddon.getSpoutState()
      : {
          enabled: false,
          backend: process.platform === "win32" ? "spout2-dx11-zerocopy" : "unsupported",
          senderName: "Maquinario PGM",
          width: 1280,
          height: 720,
          supported: false,
          zeroCopy: false,
          framesPublished: 0,
          lastError: "Addon nativo Rust não carregado",
        }
  return {
    ...base,
    fps: spoutTargetFps,
    liveFps: spoutWin && !spoutWin.isDestroyed() ? spoutLiveFps : 0,
    windowActive: Boolean(spoutWin && !spoutWin.isDestroyed()),
    lastError: spoutLastError || base.lastError || null,
  }
}

function broadcastSpoutStatus() {
  if (cockpitWin && !cockpitWin.isDestroyed()) {
    cockpitWin.webContents.send("desktop:spoutStatus", getSpoutSnapshot())
  }
}

function stopSpoutOutput() {
  if (spoutWin && !spoutWin.isDestroyed()) {
    try { spoutWin.destroy() } catch {}
  }
  spoutWin = null
  spoutLiveFps = 0
  spoutFrameAccum = 0
  spoutLastError = null
  if (nativeAddon && typeof nativeAddon.stopSpout === "function") {
    try { nativeAddon.stopSpout() } catch {}
  } else if (nativeAddon && typeof nativeAddon.setSpoutEnabled === "function") {
    try { nativeAddon.setSpoutEnabled(false, null, null, null) } catch {}
  }
  broadcastSpoutStatus()
  return { ok: true, state: getSpoutSnapshot() }
}

function startSpoutOutput({ senderName = "Maquinario PGM", width = 1280, height = 720, fps = 60 } = {}) {
  if (!nativeAddon || typeof nativeAddon.setSpoutEnabled !== "function") {
    spoutLastError = "Addon Rust nativo não carregado"
    return { ok: false, reason: "native-unavailable", state: getSpoutSnapshot() }
  }

  const w = Math.max(320, Math.min(3840, Number(width) || 1280))
  const h = Math.max(180, Math.min(2160, Number(height) || 720))
  const targetFps = Math.max(15, Math.min(120, Number(fps) || 60))
  spoutTargetFps = targetFps
  spoutLastError = null

  const st = nativeAddon.setSpoutEnabled(true, String(senderName || "Maquinario PGM"), w, h)
  if (!st || !st.enabled) {
    spoutLastError = st?.lastError || "Spout2 DX11 disponível somente no Windows"
    broadcastSpoutStatus()
    return { ok: false, reason: st?.supported ? "init-failed" : "unsupported-os", state: getSpoutSnapshot() }
  }

  // Recria janela offscreen DX11 shared-texture limpa na resolução exata
  if (spoutWin && !spoutWin.isDestroyed()) {
    try { spoutWin.destroy() } catch {}
    spoutWin = null
  }

  spoutFrameAccum = 0
  spoutLiveFps = 0
  spoutFpsLastAt = Date.now()

  spoutWin = new BrowserWindow({
    show: false,
    width: w,
    height: h,
    useContentSize: true,
    frame: false,
    transparent: false,
    backgroundColor: "#000000",
    webPreferences: {
      offscreen: { useSharedTexture: true },
      backgroundThrottling: false,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  })

  spoutWin.webContents.setFrameRate(targetFps)
  spoutWin.webContents.on("paint", (event) => {
    const tex = event && event.texture
    if (!tex) return
    try {
      const info = tex.textureInfo || {}
      const handleBuf = info.sharedTextureHandle || (tex.handle && tex.handle.ntHandle)
      const fw = (info.codedSize && info.codedSize.width) || w
      const fh = (info.codedSize && info.codedSize.height) || h
      if (handleBuf && nativeAddon && typeof nativeAddon.publishSpoutSharedHandle === "function") {
        nativeAddon.publishSpoutSharedHandle(handleBuf, fw, fh)
        spoutFrameAccum++
        const now = Date.now()
        if (now - spoutFpsLastAt >= 1000) {
          spoutLiveFps = Math.round((spoutFrameAccum * 1000) / (now - spoutFpsLastAt))
          spoutFrameAccum = 0
          spoutFpsLastAt = now
          broadcastSpoutStatus()
        }
      }
    } catch (err) {
      spoutLastError = err?.message || String(err)
      if (Date.now() - spoutLastErrAt > 3000) {
        spoutLastErrAt = Date.now()
        console.warn("[maquinario/spout] Erro ao publicar textura DX11:", spoutLastError)
        broadcastSpoutStatus()
      }
    } finally {
      if (typeof tex.release === "function") {
        try { tex.release() } catch {}
      }
    }
  })

  spoutWin.on("closed", () => {
    spoutWin = null
  })

  if (serverInfo && serverInfo.url) {
    spoutWin.loadURL(`${serverInfo.url}/console/projector.html?spout=1&w=${w}&h=${h}`)
  }

  console.log(`[maquinario/spout] Spout2 Zero-Copy ATIVO: "${st.senderName}" (${w}×${h} @ ${targetFps} FPS)`)
  broadcastSpoutStatus()
  return { ok: true, state: getSpoutSnapshot() }
}

async function tryLoadNativeAddon() {
  try {
    if (app.isPackaged) {
      const packagedNode = join(process.resourcesPath, "native", "maquinario-native.node")
      if (existsSync(packagedNode)) {
        nativeAddon = require(packagedNode)
        console.log("[maquinario/desktop] Addon Rust empacotado carregado:", nativeAddon.getCapabilities ? nativeAddon.getCapabilities() : "ok")
        return
      }
    }
    const mod = await import("@maquinario/native")
    nativeAddon = mod.default || mod
    console.log("[maquinario/desktop] Addon Rust nativo carregado:", nativeAddon.getCapabilities ? nativeAddon.getCapabilities() : "ok")
  } catch (err) {
    nativeAddon = null
    console.log("[maquinario/desktop] Addon Rust nativo opcional não compilado ainda (modo fallback JS).")
  }
}

function serializeDisplays() {
  const primary = screen.getPrimaryDisplay()
  const all = screen.getAllDisplays()
  return all.map((d, idx) => ({
    id: d.id,
    index: idx + 1,
    label: d.label || (d.id === primary.id ? `Monitor ${idx + 1} (Principal)` : `Monitor ${idx + 1} (Externo HDMI)`),
    primary: d.id === primary.id,
    bounds: d.bounds,
    scaleFactor: d.scaleFactor || 1,
    refreshRate: d.displayFrequency || 60,
  }))
}

function resolveTargetDisplay() {
  const all = screen.getAllDisplays()
  const primary = screen.getPrimaryDisplay()
  if (selectedDisplayId !== null) {
    const found = all.find(d => d.id === selectedDisplayId)
    if (found) return found
  }
  // Auto-prefer first external display (HDMI projector!) when connected
  const ext = all.find(d => d.id !== primary.id)
  return ext || primary
}

function broadcastDisplays() {
  if (cockpitWin && !cockpitWin.isDestroyed()) {
    cockpitWin.webContents.send("desktop:displaysChanged", serializeDisplays())
  }
}

function createCockpitWindow(baseUrl) {
  const primary = screen.getPrimaryDisplay()
  const { width, height } = primary.workAreaSize

  cockpitWin = new BrowserWindow({
    width: Math.min(1600, width),
    height: Math.min(960, height),
    minWidth: 1120,
    minHeight: 700,
    title: "Maquinário — Estação Visual Modular",
    icon: existsSync(APP_ICON_PATH) ? APP_ICON_PATH : undefined,
    backgroundColor: "#141210",
    autoHideMenuBar: true,
    webPreferences: {
      preload: PRELOAD_PATH,
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false,
      sandbox: false,
    },
  })

  // Intercept `window.open("./projector.html")` from Cockpit so Projector gets
  // BOTH native Electron multi-monitor borderless fullscreen AND direct
  // same-origin `window.opener` zero-encode MediaStream access!
  cockpitWin.webContents.setWindowOpenHandler(({ url }) => {
    if (url.includes("projector.html")) {
      const target = resolveTargetDisplay()
      const isExternal = target.id !== screen.getPrimaryDisplay().id
      return {
        action: "allow",
        overrideBrowserWindowOptions: {
          title: "Maquinário — Projeção (PGM)",
          icon: existsSync(APP_ICON_PATH) ? APP_ICON_PATH : undefined,
          x: isExternal ? target.bounds.x : target.bounds.x + 80,
          y: isExternal ? target.bounds.y : target.bounds.y + 60,
          width: isExternal ? target.bounds.width : Math.min(1280, target.bounds.width - 120),
          height: isExternal ? target.bounds.height : Math.min(720, target.bounds.height - 100),
          frame: !isExternal,
          fullscreen: isExternal,
          alwaysOnTop: isExternal,
          backgroundColor: "#000000",
          autoHideMenuBar: true,
          webPreferences: {
            preload: PRELOAD_PATH,
            contextIsolation: true,
            nodeIntegration: false,
            backgroundThrottling: false,
            sandbox: false,
          },
        },
      }
    }
    shell.openExternal(url).catch(() => {})
    return { action: "deny" }
  })

  cockpitWin.webContents.on("did-create-window", childWin => {
    projectorWin = childWin
    childWin.on("closed", () => {
      if (projectorWin === childWin) projectorWin = null
    })
  })

  const showQp = process.env.MAQUINARIO_INITIAL_SHOW ? `?show=${encodeURIComponent(process.env.MAQUINARIO_INITIAL_SHOW)}` : ""
  cockpitWin.loadURL(`${baseUrl}/console/${showQp}`)

  cockpitWin.on("closed", () => {
    stopSpoutOutput()
    if (projectorWin && !projectorWin.isDestroyed()) projectorWin.close()
    cockpitWin = null
  })
}

let oscPollTimer = null

function startOscPolling() {
  if (oscPollTimer) clearInterval(oscPollTimer)
  oscPollTimer = setInterval(() => {
    if (!nativeAddon || typeof nativeAddon.pollOscMessages !== "function") return
    try {
      const msgs = nativeAddon.pollOscMessages()
      if (Array.isArray(msgs) && msgs.length && cockpitWin && !cockpitWin.isDestroyed()) {
        for (const m of msgs) {
          cockpitWin.webContents.send("native:osc", {
            address: m.address,
            args: JSON.parse(m.argsJson || "[]"),
          })
        }
      }
    } catch {}
  }, 16)
}

function registerIpcHandlers() {
  ipcMain.handle("desktop:getInfo", () => ({
    version: app.getVersion(),
    electron: process.versions.electron,
    chrome: process.versions.chrome,
    platform: process.platform,
    arch: process.arch,
    serverUrl: serverInfo ? serverInfo.url : "",
    userDataDir: serverInfo ? serverInfo.userData.root : "",
    powerSaveActive: powerBlockerId !== null && powerSaveBlocker.isStarted(powerBlockerId),
    projectorOpen: Boolean(projectorWin && !projectorWin.isDestroyed()),
    hasNativeRust: Boolean(nativeAddon),
  }))

  ipcMain.handle("desktop:getDisplays", () => ({
    displays: serializeDisplays(),
    selectedDisplayId: resolveTargetDisplay().id,
  }))

  ipcMain.handle("desktop:setTargetDisplay", (_ev, displayId) => {
    selectedDisplayId = Number(displayId)
    const target = resolveTargetDisplay()
    if (projectorWin && !projectorWin.isDestroyed()) {
      const isExternal = target.id !== screen.getPrimaryDisplay().id
      projectorWin.setFullScreen(false)
      projectorWin.setBounds(
        isExternal
          ? target.bounds
          : { x: target.bounds.x + 80, y: target.bounds.y + 60, width: 1280, height: 720 }
      )
      if (isExternal) projectorWin.setFullScreen(true)
    }
    return { ok: true, selectedDisplayId: target.id }
  })

  ipcMain.handle("desktop:closeProjector", () => {
    if (projectorWin && !projectorWin.isDestroyed()) projectorWin.close()
    projectorWin = null
    return { ok: true }
  })

  ipcMain.handle("desktop:openUserDataDir", async () => {
    if (serverInfo && serverInfo.userData.root) {
      await shell.openPath(serverInfo.userData.root)
      return { ok: true, path: serverInfo.userData.root }
    }
    return { ok: false }
  })

  ipcMain.handle("desktop:openMediaDir", async () => {
    if (serverInfo && serverInfo.userData.media) {
      await shell.openPath(serverInfo.userData.media)
      return { ok: true, path: serverInfo.userData.media }
    }
    return { ok: false }
  })

  ipcMain.handle("desktop:pickMediaFolder", async () => {
    const res = await dialog.showOpenDialog(cockpitWin || undefined, {
      title: "Mapear pasta de Acervo (Imagens, GIFs e Vídeos)",
      properties: ["openDirectory", "multiSelections"],
    })
    if (res.canceled || !Array.isArray(res.filePaths) || res.filePaths.length === 0) {
      return { ok: false, canceled: true, paths: [] }
    }
    return { ok: true, canceled: false, paths: res.filePaths }
  })

  // Native Rust addon IPC endpoints (graceful fallback when addon not compiled yet)
  ipcMain.handle("native:getStatus", () => {
    if (!nativeAddon || typeof nativeAddon.getCapabilities !== "function") {
      return { loaded: false, midi: false, osc: false, link: false, spout: false, syphon: false }
    }
    return { loaded: true, ...nativeAddon.getCapabilities() }
  })

  ipcMain.handle("native:listMidiInputs", () => {
    if (!nativeAddon || typeof nativeAddon.listMidiInputs !== "function") return []
    try { return nativeAddon.listMidiInputs() } catch { return [] }
  })

  ipcMain.handle("native:startMidi", (_ev, portName) => {
    if (!nativeAddon || typeof nativeAddon.startMidiInput !== "function") return { ok: false, reason: "native-unavailable" }
    try {
      const ok = nativeAddon.startMidiInput(String(portName || ""), (ch, cc, val) => {
        if (cockpitWin && !cockpitWin.isDestroyed()) {
          cockpitWin.webContents.send("native:midiCC", { ch, cc, val })
        }
      })
      return { ok }
    } catch (err) {
      return { ok: false, error: err.message }
    }
  })

  ipcMain.handle("native:startOsc", (_ev, port = 9000) => {
    if (!nativeAddon || typeof nativeAddon.startOscServer !== "function") return { ok: false, reason: "native-unavailable" }
    try {
      const boundPort = nativeAddon.startOscServer(Number(port) || 0)
      startOscPolling()
      return { ok: true, port: boundPort }
    } catch (err) {
      return { ok: false, error: err.message }
    }
  })

  ipcMain.handle("native:setLinkEnabled", (_ev, enabled) => {
    if (!nativeAddon || typeof nativeAddon.setLinkEnabled !== "function") return { ok: false, reason: "native-unavailable" }
    return { ok: nativeAddon.setLinkEnabled(Boolean(enabled)) }
  })

  ipcMain.handle("native:setSpoutEnabled", (_ev, opts = {}) => {
    const enabled = Boolean(opts?.enabled)
    if (!enabled) return stopSpoutOutput()
    return startSpoutOutput({
      senderName: opts?.senderName || "Maquinario PGM",
      width: opts?.width || 1280,
      height: opts?.height || 720,
      fps: opts?.fps || 60,
    })
  })

  ipcMain.handle("native:getSpoutState", () => getSpoutSnapshot())

  // Native Pro Render Pipe (FFmpeg + Gifski embarcados)
  ipcMain.handle("render:getCapabilities", () => (renderManager ? renderManager.getCapabilities() : { available: false }))
  ipcMain.handle("render:start", (_ev, opts) => (renderManager ? renderManager.startSession(opts) : { ok: false, error: "Render manager não inicializado" }))
  ipcMain.handle("render:frame", (_ev, payload) => (renderManager ? renderManager.pushFrame(payload?.sessionId, payload?.rgbaBytes) : { ok: false }))
  ipcMain.handle("render:finish", (_ev, sessionId) => (renderManager ? renderManager.finishSession(sessionId) : { ok: false }))
  ipcMain.handle("render:abort", (_ev, sessionId) => (renderManager ? renderManager.abortSession(sessionId) : { ok: true }))
  ipcMain.handle("render:openDir", async () => {
    const dir = join(serverInfo?.userData?.root || app.getPath("documents"), "renders")
    await shell.openPath(dir)
    return { ok: true, dir }
  })
}

app.whenReady().then(async () => {
  // Prevent OS screen sleep / screensaver during live shows
  powerBlockerId = powerSaveBlocker.start("prevent-display-sleep")

  await tryLoadNativeAddon()
  const { startMaquinarioServer } = await loadServerModule()
  const serverOpts = app.isPackaged
    ? {
        port: 0,
        host: "127.0.0.1",
        publicDir: join(process.resourcesPath, "public"),
        presetsDir: join(process.resourcesPath, "presets"),
      }
    : { port: 0, host: "127.0.0.1" }
  serverInfo = await startMaquinarioServer(serverOpts)
  renderManager = createNativeRenderManager({
    defaultOutputDir: join(serverInfo.userData.root, "renders"),
  })
  console.log(`[maquinario/desktop] Servidor embarcado em ${serverInfo.url} (UserData: ${serverInfo.userData.root})`)

  registerIpcHandlers()
  createCockpitWindow(serverInfo.url)

  screen.on("display-added", broadcastDisplays)
  screen.on("display-removed", broadcastDisplays)
  screen.on("display-metrics-changed", broadcastDisplays)
})

app.on("window-all-closed", async () => {
  if (oscPollTimer) { clearInterval(oscPollTimer); oscPollTimer = null }
  stopSpoutOutput()
  if (renderManager) { try { renderManager.disposeAll() } catch {} }
  if (nativeAddon && typeof nativeAddon.stopOscServer === "function") {
    try { nativeAddon.stopOscServer() } catch {}
  }
  if (powerBlockerId !== null && powerSaveBlocker.isStarted(powerBlockerId)) {
    powerSaveBlocker.stop(powerBlockerId)
  }
  if (serverInfo) await serverInfo.close()
  if (process.platform !== "darwin") app.quit()
})
