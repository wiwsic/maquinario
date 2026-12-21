// ═══════════════════════════════════════════════════════════════════════════
// apps/desktop/preload.cjs — Ponte IPC segura (contextIsolation: true)
// ═══════════════════════════════════════════════════════════════════════════
const { contextBridge, ipcRenderer } = require("electron")

contextBridge.exposeInMainWorld("maquinarioDesktop", {
  isDesktop: true,
  platform: process.platform,
  arch: process.arch,

  getInfo: () => ipcRenderer.invoke("desktop:getInfo"),
  getDisplays: () => ipcRenderer.invoke("desktop:getDisplays"),
  setTargetDisplay: (displayId) => ipcRenderer.invoke("desktop:setTargetDisplay", displayId),
  setProjectorBounds: (opts) => ipcRenderer.invoke("desktop:setProjectorBounds", opts),
  closeProjector: () => ipcRenderer.invoke("desktop:closeProjector"),
  openUserDataDir: () => ipcRenderer.invoke("desktop:openUserDataDir"),

  // Native Rust addon bridge (MIDI hot-plug, OSC, Ableton Link, Spout/Syphon)
  nativeGetStatus: () => ipcRenderer.invoke("native:getStatus"),
  nativeListMidiInputs: () => ipcRenderer.invoke("native:listMidiInputs"),
  nativeStartMidi: (portName) => ipcRenderer.invoke("native:startMidi", portName),
  nativeStartOsc: (port) => ipcRenderer.invoke("native:startOsc", port),
  nativeSetLinkEnabled: (enabled) => ipcRenderer.invoke("native:setLinkEnabled", Boolean(enabled)),
  nativeSetSpoutEnabled: (enabled, senderName) => ipcRenderer.invoke("native:setSpoutEnabled", { enabled: Boolean(enabled), senderName }),

  onDisplaysChanged: (cb) => {
    const handler = (_ev, displays) => cb(displays)
    ipcRenderer.on("desktop:displaysChanged", handler)
    return () => ipcRenderer.removeListener("desktop:displaysChanged", handler)
  },
  onNativeMidiCC: (cb) => {
    const handler = (_ev, msg) => cb(msg)
    ipcRenderer.on("native:midiCC", handler)
    return () => ipcRenderer.removeListener("native:midiCC", handler)
  },
  onNativeOsc: (cb) => {
    const handler = (_ev, msg) => cb(msg)
    ipcRenderer.on("native:osc", handler)
    return () => ipcRenderer.removeListener("native:osc", handler)
  },
  onNativeLinkBeat: (cb) => {
    const handler = (_ev, msg) => cb(msg)
    ipcRenderer.on("native:linkBeat", handler)
    return () => ipcRenderer.removeListener("native:linkBeat", handler)
  },
})
