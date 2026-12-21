// ═══════════════════════════════════════════════════════════════════════════
// src/audio-hub.js
//
// Hub único de entrada de áudio preparado para MESA DE SOM (Line-In / USB /
// Aux Send Mono/Estéreo) ou microfone, compartilhado entre Hydra (`window.a`),
// Physarum (Meyda), gravação limpa (`video-recorder.js`) e Matriz de Sinais
// (`window.vj`).
//
// Pipeline DSP profissional para palco (100% retrocompatível — neutro em Mic):
//   MediaStreamSource (AEC/NS/AGC desligados + baixa latência)
//     ├─► preSplitter → detector de clipe de hardware (pré-pad/pré-ganho)
//     └─► Channel Router 2×2 (`stereo` | `mono` | `left` | `right`)
//           ├─► recordLimiter → recordDest (áudio centralizado na gravação!)
//           └─► HPF (allpass OFF / 40Hz / 80Hz / 120Hz corta hum 50/60Hz)
//                 └─► PAD (0 dB / -12 dB / -20 dB p/ +4 dBu de mesa de som)
//                       └─► Gain Trim (0.02×..8× + Auto-Nível musical opcional)
//                             ├─► postSplitter → VU L/R + audioL/audioR
//                             └─► Meyda 512 → Noise Gate → 5 Bandas FFT + Beat
// ═══════════════════════════════════════════════════════════════════════════
import Meyda from "meyda"

const LS_DEVICE_KEY = "vj_audio_device_id"
const LS_GAIN_KEY = "vj_audio_input_gain"
const LS_MIXER_KEY = "apofenia:audio-mixer:v1"

const LINE_INTERFACE_RE =
  /scarlett|focusrite|behringer|umc|u-phoria|yamaha|x32|m32|midas|soundcraft|allen\s*&?\s*heath|presonus|steinberg|m-audio|motu|roland|zoom|tascam|mackie|pioneer|djm|line\s*in|entrada\s*de\s*linha|usb\s*audio|audio\s*codec|aux|mixer|mesa|interface|capture|voicemeeter|blackhole|vb-audio|loopback/i

export const AUDIO_CHANNEL_MODES = [
  { id: "stereo", label: "Estéreo (L/R)" },
  { id: "mono",   label: "Mono (L+R)" },
  { id: "left",   label: "Só Ch 1 (L)" },
  { id: "right",  label: "Só Ch 2 (R)" },
]

export const AUDIO_PAD_OPTIONS = [0, -12, -20]
export const AUDIO_HPF_OPTIONS = [0, 40, 80, 120]

export const AUDIO_PROFILES = {
  mic: {
    id: "mic",
    label: "Mic",
    channelMode: "stereo",
    padDb: 0,
    inputGain: 1.5,
    hpfHz: 0,
    noiseGate: 0,
    autoLevel: false,
  },
  line: {
    id: "line",
    label: "Mesa L/R",
    channelMode: "stereo",
    padDb: -12,
    inputGain: 1.0,
    hpfHz: 40,
    noiseGate: 0.04,
    autoLevel: false,
  },
  "aux-l": {
    id: "aux-l",
    label: "Aux Ch1 (L)",
    channelMode: "left",
    padDb: -12,
    inputGain: 1.0,
    hpfHz: 40,
    noiseGate: 0.04,
    autoLevel: false,
  },
  "aux-r": {
    id: "aux-r",
    label: "Aux Ch2 (R)",
    channelMode: "right",
    padDb: -12,
    inputGain: 1.0,
    hpfHz: 40,
    noiseGate: 0.04,
    autoLevel: false,
  },
}

export function isLineInterfaceLabel(label) {
  return LINE_INTERFACE_RE.test(String(label || ""))
}

function safeLocalStorageGet(key) {
  try { return typeof window !== "undefined" && window.localStorage ? window.localStorage.getItem(key) : null } catch { return null }
}
function safeLocalStorageSet(key, val) {
  try {
    if (typeof window === "undefined" || !window.localStorage) return
    if (val === null || val === undefined || val === "") window.localStorage.removeItem(key)
    else window.localStorage.setItem(key, String(val))
  } catch {}
}

function dbToLinear(db) {
  return Math.pow(10, (Number(db) || 0) / 20)
}

function linearToDb(lin) {
  if (!Number.isFinite(lin) || lin <= 0.0001) return -80
  return Math.max(-80, Math.min(6, 20 * Math.log10(lin)))
}

export function createAudioHub() {
  let ctx = null
  let stream = null
  let sourceNode = null
  // Hardware pre-trim clip monitor
  let preSplitter = null
  let rawAnalyserL = null
  let rawAnalyserR = null
  let rawBufL = null
  let rawBufR = null
  // 2x2 Channel Router (stereo / mono / left / right)
  let routeSplitter = null
  let routeMerger = null
  let mLL = null, mLR = null, mRL = null, mRR = null
  // Soundboard DSP chain: HPF -> PAD -> Gain Trim -> Post VU + Meyda
  let hpfNode = null
  let padGainNode = null
  let gainNode = null
  let recordLimiter = null
  let recordDest = null
  let splitterNode = null
  let analyserL = null
  let analyserR = null
  let timeBufL = null
  let timeBufR = null
  let meyda = null

  let enabled = false
  let muted = false
  let status = "off"
  let activeDeviceId = safeLocalStorageGet(LS_DEVICE_KEY) || ""
  let activeDeviceLabel = "Padrão do sistema"
  let activeSampleRate = 0
  let activeChannelCount = 0
  let wantAutoReconnect = false
  let reconnecting = false
  let pausedForExternal = false
  let devices = [] // [{ deviceId, label, isLineInterface }]

  const savedGain = parseFloat(safeLocalStorageGet(LS_GAIN_KEY))
  let inputGain = Number.isFinite(savedGain) && savedGain > 0 ? Math.min(8, Math.max(0.02, savedGain)) : 1.0

  // Soundboard / Mixer DSP state (strictly neutral defaults = 100% backwards-compatible)
  let channelMode = "stereo" // "stereo" | "mono" | "left" | "right"
  let padDb = 0              // 0 | -12 | -20
  let hpfHz = 0              // 0 (OFF) | 40 | 80 | 120
  let noiseGate = 0          // 0..0.35 (0 = OFF)
  let autoLevel = false      // gentle musical AGC (OFF by default)
  let autoLevelGain = 1.0
  let profileId = "mic"

  // Noise floor 1-click soundcheck calibration state
  let calibrating = false
  let calibSamples = []
  let calibEndsAt = 0
  let calibResolve = null

  function loadMixerPrefs() {
    const raw = safeLocalStorageGet(LS_MIXER_KEY)
    if (!raw) return
    try {
      const p = JSON.parse(raw)
      if (!p || typeof p !== "object") return
      if (["stereo", "mono", "left", "right"].includes(p.channelMode)) channelMode = p.channelMode
      if (AUDIO_PAD_OPTIONS.includes(Number(p.padDb))) padDb = Number(p.padDb)
      if (AUDIO_HPF_OPTIONS.includes(Number(p.hpfHz))) hpfHz = Number(p.hpfHz)
      if (Number.isFinite(Number(p.noiseGate))) noiseGate = Math.max(0, Math.min(0.35, Number(p.noiseGate)))
      if (typeof p.autoLevel === "boolean") autoLevel = p.autoLevel
      if (typeof p.profileId === "string") profileId = p.profileId
    } catch {}
  }

  function saveMixerPrefs() {
    safeLocalStorageSet(
      LS_MIXER_KEY,
      JSON.stringify({ channelMode, padDb, hpfHz, noiseGate, autoLevel, profileId })
    )
  }

  loadMixerPrefs()

  // Raw per-frame loudness spectrum (24 Bark bands from Meyda) shared with Physarum
  let lastSpecific = null
  let lastTotalLoudness = 0

  // Live telemetry
  const telemetry = {
    rms: 0,
    left: 0,
    right: 0,
    rawLeft: 0,
    rawRight: 0,
    peak: 0,
    peakDb: -80,
    clipping: false,
    hardwareClip: false,
    clipHoldUntil: 0,
    hwClipHoldUntil: 0,
    gated: false,
    autoGainMult: 1.0,
    beat: 0,
    beatCutoff: 0.25,
    beatHoldFrames: 0,
  }

  // Listeners notified when device list or status changes
  const changeListeners = new Set()
  function emitChange() {
    for (const fn of changeListeners) {
      try { fn(api) } catch (e) { console.error("[audio-hub] listener error:", e) }
    }
  }

  // ─── Hydra-compatible `window.a` bridge ──────────────────────────────────
  const hydraAudio = {
    vol: 0,
    scale: 4,
    max: 15,
    cutoff: 0.1,
    smooth: 0.8,
    bins: new Array(5).fill(0),
    prevBins: new Array(5).fill(0),
    fft: new Array(5).fill(0),
    settings: [],
    isDrawing: false,
    canvas: null,
    ctx2d: null,
    get context() { return ctx },
    get stream() { return stream },
    get meyda() { return meyda },

    setBins(numBins) {
      const n = Math.max(1, Math.min(16, Math.round(numBins) || 5))
      this.bins = new Array(n).fill(0)
      this.prevBins = new Array(n).fill(0)
      this.fft = new Array(n).fill(0)
      this.settings = new Array(n).fill(0).map(() => ({
        cutoff: this.cutoff,
        scale: this.scale,
        smooth: this.smooth,
      }))
      if (typeof window !== "undefined") {
        for (let i = 0; i < n; i++) {
          window["a" + i] = (scale = 1, offset = 0) => () => (this.fft[i] || 0) * scale + offset
        }
      }
    },
    setCutoff(v) {
      this.cutoff = v
      for (const s of this.settings) s.cutoff = v
    },
    setSmooth(v) {
      this.smooth = v
      for (const s of this.settings) s.smooth = v
    },
    setScale(v) {
      this.scale = v
      for (const s of this.settings) s.scale = v
    },
    setMax(v) {
      this.max = v
    },
    ensureCanvas() {
      if (this.canvas || typeof document === "undefined") return
      const c = document.createElement("canvas")
      c.width = 100
      c.height = 80
      c.style.cssText =
        "width:100px; height:80px; position:absolute; right:0px; bottom:0px; display:none; pointer-events:none;"
      document.body.appendChild(c)
      this.canvas = c
      this.ctx2d = c.getContext("2d")
    },
    show() {
      this.ensureCanvas()
      this.isDrawing = true
      if (this.canvas) this.canvas.style.display = "block"
    },
    hide() {
      this.isDrawing = false
      if (this.canvas) this.canvas.style.display = "none"
    },
    draw() {
      if (!this.ctx2d || !this.canvas) return
      const c2 = this.ctx2d
      const W = this.canvas.width
      const H = this.canvas.height
      c2.clearRect(0, 0, W, H)
      const n = this.fft.length || 1
      const bw = W / n
      c2.fillStyle = "#DFFFFF"
      for (let i = 0; i < n; i++) {
        const h = Math.min(H, Math.max(0, (this.fft[i] || 0) * H))
        c2.fillRect(i * bw + 1, H - h, Math.max(1, bw - 2), h)
      }
    },
    tick() {
      // Driven centrally by AudioHub.tick() — kept as no-op for external callers.
    },
  }
  hydraAudio.setBins(5)

  function applyRoutingGains() {
    if (!mLL || !mLR || !mRL || !mRR) return
    if (channelMode === "mono") {
      // Equal-power-safe -3dB L+R sum to both channels
      mLL.gain.value = 0.707
      mRL.gain.value = 0.707
      mLR.gain.value = 0.707
      mRR.gain.value = 0.707
    } else if (channelMode === "left") {
      // Soundboard mono Aux plugged into Input 1 (L) -> duplicate cleanly to L & R
      mLL.gain.value = 1.0
      mRL.gain.value = 0.0
      mLR.gain.value = 1.0
      mRR.gain.value = 0.0
    } else if (channelMode === "right") {
      // Soundboard mono Aux plugged into Input 2 (R) -> duplicate cleanly to L & R
      mLL.gain.value = 0.0
      mRL.gain.value = 1.0
      mLR.gain.value = 0.0
      mRR.gain.value = 1.0
    } else {
      // Pure stereo pass-through (100% default)
      mLL.gain.value = 1.0
      mRL.gain.value = 0.0
      mLR.gain.value = 0.0
      mRR.gain.value = 1.0
    }
  }

  function applyHpfFilter() {
    if (!hpfNode) return
    if (hpfHz > 0) {
      hpfNode.type = "highpass"
      hpfNode.frequency.value = hpfHz
      hpfNode.Q.value = 0.707
    } else {
      // True flat-magnitude transparent bypass when OFF
      hpfNode.type = "allpass"
      hpfNode.frequency.value = 20
      hpfNode.Q.value = 0.707
    }
  }

  function applyPadAndGain() {
    if (padGainNode) padGainNode.gain.value = dbToLinear(padDb)
    if (gainNode) {
      const effAuto = autoLevel ? autoLevelGain : 1.0
      gainNode.gain.value = muted ? 0 : Math.min(10, Math.max(0, inputGain * effAuto))
    }
  }

  function teardownStream() {
    if (meyda) {
      try { meyda.stop() } catch {}
      meyda = null
    }
    if (sourceNode) {
      try { sourceNode.disconnect() } catch {}
      sourceNode = null
    }
    if (stream) {
      for (const t of stream.getTracks()) {
        try { t.stop() } catch {}
      }
      stream = null
    }
  }

  async function refreshDevices() {
    if (typeof navigator === "undefined" || !navigator.mediaDevices || !navigator.mediaDevices.enumerateDevices) {
      devices = []
      emitChange()
      return devices
    }
    try {
      const all = await navigator.mediaDevices.enumerateDevices()
      const inputs = all.filter(d => d.kind === "audioinput")
      devices = inputs.map((d, idx) => {
        const label = d.label || `Entrada de áudio #${idx + 1}`
        return {
          deviceId: d.deviceId,
          label,
          isLineInterface: isLineInterfaceLabel(label),
        }
      })
      if (activeDeviceId) {
        const match = devices.find(d => d.deviceId === activeDeviceId)
        if (match) activeDeviceLabel = match.label
      } else if (devices.length > 0) {
        activeDeviceLabel = devices[0].label
      }
    } catch (err) {
      console.warn("[audio-hub] enumerateDevices failed:", err)
    }
    emitChange()
    return devices
  }

  async function openStream(deviceId) {
    if (typeof navigator === "undefined" || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      status = "sem API de áudio"
      enabled = false
      emitChange()
      return false
    }

    const wantId = deviceId !== undefined ? deviceId : activeDeviceId
    status = "conectando…"
    emitChange()

    const proAudioConstraints = {
      echoCancellation: false,
      noiseSuppression: false,
      autoGainControl: false,
      channelCount: { ideal: 2 },
      latency: { ideal: 0.01 },
    }
    const safeProConstraints = {
      echoCancellation: false,
      noiseSuppression: false,
      autoGainControl: false,
      channelCount: { ideal: 2 },
    }

    let nextStream = null
    let usedDeviceId = wantId || ""
    try {
      const constraints = {
        video: false,
        audio: wantId
          ? { ...proAudioConstraints, deviceId: { exact: wantId } }
          : proAudioConstraints,
      }
      nextStream = await navigator.mediaDevices.getUserMedia(constraints)
    } catch (err) {
      // Fallback 1: some drivers reject `latency` constraint -> keep exact deviceId + AEC/NS/AGC off
      try {
        nextStream = await navigator.mediaDevices.getUserMedia({
          video: false,
          audio: wantId
            ? { ...safeProConstraints, deviceId: { exact: wantId } }
            : safeProConstraints,
        })
      } catch (err1b) {
        // Fallback 2: saved deviceId disconnected -> open default input with pro constraints
        console.warn("[audio-hub] fallback de entrada de áudio:", err1b.message || err1b)
        usedDeviceId = ""
        try {
          nextStream = await navigator.mediaDevices.getUserMedia({
            video: false,
            audio: safeProConstraints,
          })
        } catch (err2) {
          try {
            nextStream = await navigator.mediaDevices.getUserMedia({ video: false, audio: true })
          } catch (err3) {
            status = "erro: " + (err3.message || err3)
            enabled = false
            emitChange()
            return false
          }
        }
      }
    }

    teardownStream()
    stream = nextStream
    activeDeviceId = usedDeviceId

    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext
      try {
        ctx = new AC({ latencyHint: "interactive" })
      } catch {
        ctx = new AC()
      }
    }
    if (ctx.state === "suspended") {
      ctx.resume().catch(() => {})
    }

    sourceNode = ctx.createMediaStreamSource(stream)
    if (!gainNode) {
      // Pre-routing raw hardware clip monitor (always sees raw L/R jacks)
      preSplitter = ctx.createChannelSplitter(2)
      rawAnalyserL = ctx.createAnalyser()
      rawAnalyserR = ctx.createAnalyser()
      rawAnalyserL.fftSize = 256
      rawAnalyserR.fftSize = 256
      rawBufL = new Float32Array(rawAnalyserL.fftSize)
      rawBufR = new Float32Array(rawAnalyserR.fftSize)
      preSplitter.connect(rawAnalyserL, 0)
      preSplitter.connect(rawAnalyserR, 1)

      // 2x2 Channel Router (stereo / mono / left / right)
      routeSplitter = ctx.createChannelSplitter(2)
      routeMerger = ctx.createChannelMerger(2)
      mLL = ctx.createGain()
      mLR = ctx.createGain()
      mRL = ctx.createGain()
      mRR = ctx.createGain()
      routeSplitter.connect(mLL, 0)
      routeSplitter.connect(mLR, 0)
      routeSplitter.connect(mRL, 1)
      routeSplitter.connect(mRR, 1)
      mLL.connect(routeMerger, 0, 0)
      mRL.connect(routeMerger, 0, 0)
      mLR.connect(routeMerger, 0, 1)
      mRR.connect(routeMerger, 0, 1)

      // HPF -> PAD -> Gain Trim -> Post VU Splitter
      hpfNode = ctx.createBiquadFilter()
      padGainNode = ctx.createGain()
      gainNode = ctx.createGain()
      splitterNode = ctx.createChannelSplitter(2)
      analyserL = ctx.createAnalyser()
      analyserR = ctx.createAnalyser()
      analyserL.fftSize = 256
      analyserR.fftSize = 256
      timeBufL = new Float32Array(analyserL.fftSize)
      timeBufR = new Float32Array(analyserR.fftSize)

      routeMerger.connect(hpfNode)
      hpfNode.connect(padGainNode)
      padGainNode.connect(gainNode)
      gainNode.connect(splitterNode)
      splitterNode.connect(analyserL, 0)
      splitterNode.connect(analyserR, 1)
    }

    applyRoutingGains()
    applyHpfFilter()
    applyPadAndGain()
    sourceNode.connect(preSplitter)
    sourceNode.connect(routeSplitter)

    // Parallel broadcast-safe limiter -> MediaStreamDestination for video recording.
    // Connected AFTER routeMerger+hpfNode+padGainNode so mono Aux sends from a soundboard
    // record centered stereo audio AND hot +4dBu feeds don't clip the recorder!
    if (!recordDest && typeof ctx.createMediaStreamDestination === "function") {
      try {
        recordDest = ctx.createMediaStreamDestination()
        if (typeof ctx.createDynamicsCompressor === "function") {
          recordLimiter = ctx.createDynamicsCompressor()
          recordLimiter.threshold.value = -6
          recordLimiter.knee.value = 12
          recordLimiter.ratio.value = 8
          recordLimiter.attack.value = 0.003
          recordLimiter.release.value = 0.15
          recordLimiter.connect(recordDest)
        }
        if (recordLimiter) padGainNode.connect(recordLimiter)
        else padGainNode.connect(recordDest)
      } catch {}
    }

    // Meyda reads AFTER gainNode so PAD + Input Trim + Channel Router adjust BOTH Hydra and Physarum!
    meyda = Meyda.createMeydaAnalyzer({
      audioContext: ctx,
      source: gainNode,
      bufferSize: 512,
      featureExtractors: ["loudness", "rms"],
    })

    const track = stream.getAudioTracks()[0]
    if (track) {
      const settings = typeof track.getSettings === "function" ? track.getSettings() : {}
      if (settings.deviceId && !activeDeviceId) activeDeviceId = settings.deviceId
      activeDeviceLabel = track.label || activeDeviceLabel
      activeSampleRate = Number(settings.sampleRate) || (ctx ? ctx.sampleRate : 0) || 0
      activeChannelCount = Number(settings.channelCount) || 0
      if (typeof track.addEventListener === "function") {
        track.addEventListener("ended", () => {
          if (stream && stream.getAudioTracks()[0] !== track) return
          enabled = false
          wantAutoReconnect = true
          status = "desconectado"
          emitChange()
        })
      }
    }

    enabled = true
    wantAutoReconnect = false
    status = "listening"
    await refreshDevices()
    return true
  }

  function setInputGain(v) {
    const n = Number(v)
    if (!Number.isFinite(n)) return
    inputGain = Math.min(8, Math.max(0.02, n))
    safeLocalStorageSet(LS_GAIN_KEY, inputGain.toFixed(2))
    applyPadAndGain()
    emitChange()
  }

  function setMuted(m) {
    muted = Boolean(m)
    applyPadAndGain()
    emitChange()
  }

  function setChannelMode(mode) {
    if (!["stereo", "mono", "left", "right"].includes(mode)) return
    channelMode = mode
    profileId = "custom"
    applyRoutingGains()
    saveMixerPrefs()
    emitChange()
  }

  function setPadDb(db) {
    const n = Number(db)
    if (!AUDIO_PAD_OPTIONS.includes(n)) return
    padDb = n
    profileId = "custom"
    applyPadAndGain()
    saveMixerPrefs()
    emitChange()
  }

  function setHpfHz(hz) {
    const n = Number(hz)
    if (!AUDIO_HPF_OPTIONS.includes(n)) return
    hpfHz = n
    profileId = "custom"
    applyHpfFilter()
    saveMixerPrefs()
    emitChange()
  }

  function setNoiseGate(v) {
    const n = Number(v)
    if (!Number.isFinite(n)) return
    noiseGate = Math.max(0, Math.min(0.35, n))
    profileId = "custom"
    saveMixerPrefs()
    emitChange()
  }

  function setAutoLevel(on) {
    autoLevel = Boolean(on)
    if (!autoLevel) {
      autoLevelGain = 1.0
      telemetry.autoGainMult = 1.0
    }
    applyPadAndGain()
    saveMixerPrefs()
    emitChange()
  }

  function applyProfile(id) {
    const prof = AUDIO_PROFILES[id]
    if (!prof) return false
    profileId = prof.id
    channelMode = prof.channelMode
    padDb = prof.padDb
    inputGain = prof.inputGain
    hpfHz = prof.hpfHz
    noiseGate = prof.noiseGate
    autoLevel = prof.autoLevel
    autoLevelGain = 1.0
    telemetry.autoGainMult = 1.0
    safeLocalStorageSet(LS_GAIN_KEY, inputGain.toFixed(2))
    applyRoutingGains()
    applyHpfFilter()
    applyPadAndGain()
    saveMixerPrefs()
    emitChange()
    return true
  }

  // 1-click soundcheck noise-floor calibration (samples idle hiss for ~900ms and sets gate cleanly above it)
  function calibrateNoiseFloor(durationMs = 900) {
    if (!enabled || muted) return Promise.resolve({ ok: false, gate: noiseGate })
    if (calibrating && calibResolve) {
      calibResolve({ ok: false, gate: noiseGate })
    }
    calibrating = true
    calibSamples = []
    calibEndsAt = (typeof performance !== "undefined" ? performance.now() : Date.now()) + Math.max(300, durationMs)
    emitChange()
    return new Promise(resolve => {
      calibResolve = resolve
    })
  }

  async function selectDevice(deviceId) {
    activeDeviceId = deviceId || ""
    safeLocalStorageSet(LS_DEVICE_KEY, activeDeviceId)
    return openStream(activeDeviceId)
  }

  function resume() {
    if (pausedForExternal) return
    if (ctx && ctx.state === "suspended") {
      ctx.resume().catch(() => {})
    }
  }

  // Release USB audio interface (e.g. Focusrite) & Meyda ScriptProcessor when the
  // embedded Cockpit yields to an external 2nd-screen Projector window so only ONE
  // window captures the interface (eliminates dual-stream WASAPI/WDM contention & FPS drops).
  function pauseCapture() {
    if (enabled) pausedForExternal = true
    wantAutoReconnect = false
    teardownStream()
    enabled = false
    if (ctx && ctx.state === "running" && typeof ctx.suspend === "function") {
      ctx.suspend().catch(() => {})
    }
    status = "off"
    emitChange()
  }

  function resumeCapture() {
    const shouldReopen = pausedForExternal
    pausedForExternal = false
    if (shouldReopen) {
      return openStream(activeDeviceId)
    }
    return Promise.resolve(false)
  }

  function getRecordAudioTrack() {
    if (!enabled || muted) return null
    if (recordDest && recordDest.stream) {
      const t = recordDest.stream.getAudioTracks()[0]
      if (t && t.readyState === "live") return t
    }
    if (stream) {
      const t = stream.getAudioTracks()[0]
      if (t && t.readyState === "live") return t
    }
    return null
  }

  function measureChannelRmsPeak(analyser, buf) {
    if (!analyser || !buf) return { rms: 0, peak: 0 }
    analyser.getFloatTimeDomainData(buf)
    let sumSq = 0
    let peak = 0
    for (let i = 0; i < buf.length; i++) {
      const a = Math.abs(buf[i])
      if (a > peak) peak = a
      sumSq += a * a
    }
    return { rms: Math.sqrt(sumSq / buf.length), peak }
  }

  function tick(dtMs = 16.67) {
    // Decay beat envelope smoothly every frame even if audio is quiet.
    const decay = Math.pow(0.86, Math.max(0.25, dtMs / 16.67))
    telemetry.beat *= decay
    if (telemetry.beat < 0.002) telemetry.beat = 0

    if (!enabled || !meyda || muted) {
      telemetry.rms *= 0.85
      telemetry.left *= 0.85
      telemetry.right *= 0.85
      telemetry.rawLeft *= 0.85
      telemetry.rawRight *= 0.85
      telemetry.peak *= 0.85
      telemetry.peakDb = linearToDb(telemetry.peak)
      telemetry.clipping = false
      telemetry.hardwareClip = false
      telemetry.gated = false
      lastSpecific = null
      return
    }

    const now = typeof performance !== "undefined" ? performance.now() : Date.now()

    // 1. Hardware pre-pad raw L/R monitor (detects soundboard overloading the interface preamp!)
    const rawL = measureChannelRmsPeak(rawAnalyserL, rawBufL)
    const rawR = measureChannelRmsPeak(rawAnalyserR, rawBufR)
    const rawPeak = Math.max(rawL.peak, rawR.peak)
    telemetry.rawLeft = Math.min(1.5, rawL.rms * 3.2)
    telemetry.rawRight = Math.min(1.5, rawR.rms * 3.2)
    if (rawPeak >= 0.985) telemetry.hwClipHoldUntil = now + 900
    telemetry.hardwareClip = now < telemetry.hwClipHoldUntil

    // 2. Post-routing & post-trim stereo L/R RMS & Peak (for VU + Clip warning + SignalBus L/R)
    const chL = measureChannelRmsPeak(analyserL, timeBufL)
    const chR = measureChannelRmsPeak(analyserR, timeBufR)
    const peak = Math.max(chL.peak, chR.peak)
    telemetry.left = Math.min(1.5, chL.rms * 3.2)
    telemetry.right = Math.min(1.5, chR.rms * 3.2)
    telemetry.peak = peak
    telemetry.peakDb = Math.round(linearToDb(peak))
    if (peak >= 0.97) telemetry.clipHoldUntil = now + 700
    telemetry.clipping = now < telemetry.clipHoldUntil

    // 3. Gentle musical Auto-Level follower (FPS-independent, only when user explicitly enables it)
    const postRmsMax = Math.max(chL.rms, chR.rms)
    const autoFpsRatio = Math.max(0.05, Math.min(4, dtMs / 16.67))
    if (autoLevel) {
      const targetRms = 0.22
      if (postRmsMax > 0.015) {
        const desired = Math.max(0.25, Math.min(3.5, (targetRms / postRmsMax) * autoLevelGain))
        // Faster pull-down on loud drops, slow smooth recovery on quiet sections
        const baseRate = desired < autoLevelGain ? 0.06 : 0.012
        const rate = 1 - Math.pow(1 - baseRate, autoFpsRatio)
        autoLevelGain = autoLevelGain + (desired - autoLevelGain) * rate
        telemetry.autoGainMult = autoLevelGain
        applyPadAndGain()
      }
    } else if (autoLevelGain !== 1.0) {
      autoLevelGain = 1.0
      telemetry.autoGainMult = 1.0
    }

    let features = null
    try {
      features = meyda.get()
    } catch {
      return
    }
    if (!features || !features.loudness || !features.loudness.specific) return

    // Raw normalized RMS (~0..1.5 for music)
    const rawRms = Math.min(1.5, (features.rms || 0) * 3.5)

    // 4. Soundcheck noise-floor calibration sampler
    if (calibrating) {
      calibSamples.push(rawRms)
      if (now >= calibEndsAt) {
        calibrating = false
        let maxFloor = 0
        for (const s of calibSamples) if (s > maxFloor) maxFloor = s
        // Set gate comfortably above idle hum/hiss without eating quiet passages
        const nextGate = Math.round(Math.max(0.02, Math.min(0.30, maxFloor * 1.35 + 0.015)) * 100) / 100
        noiseGate = nextGate
        profileId = "custom"
        saveMixerPrefs()
        const resFn = calibResolve
        calibResolve = null
        emitChange()
        if (resFn) resFn({ ok: true, gate: noiseGate, measuredFloor: maxFloor })
      }
    }

    // 5. Noise Gate (silences soundboard idle hiss between tracks when noiseGate > 0)
    const isGated = noiseGate > 0.001 && rawRms < noiseGate
    telemetry.gated = isGated
    const gateScale = isGated ? 0 : (noiseGate > 0.001 ? Math.min(1, (rawRms - noiseGate) / Math.max(0.04, noiseGate * 0.6)) : 1)

    const specific = features.loudness.specific
    lastSpecific = isGated ? null : specific
    lastTotalLoudness = (features.loudness.total || 0) * gateScale
    hydraAudio.vol = lastTotalLoudness

    telemetry.rms = (rawRms * gateScale) * 0.35 + telemetry.rms * 0.65
    if (isGated) {
      telemetry.left *= 0.65
      telemetry.right *= 0.65
    }

    // Update Hydra-compatible `a.fft` bins (exact hydra-synth Bark algorithm,
    // hardened with FPS-independent smoothing and finite guards against audio driver glitches)
    const n = hydraAudio.bins.length
    const spacing = Math.max(1, Math.floor(specific.length / n))
    const fpsRatio = Math.max(0.05, Math.min(4, dtMs / 16.67))
    for (let i = 0; i < n; i++) {
      let sum = 0
      const start = i * spacing
      const end = start + spacing
      for (let j = start; j < end && j < specific.length; j++) {
        const val = specific[j]
        if (Number.isFinite(val)) sum += val
      }
      sum *= gateScale
      if (!Number.isFinite(sum)) sum = 0
      const s = hydraAudio.settings[i] || { smooth: hydraAudio.smooth, cutoff: hydraAudio.cutoff, scale: hydraAudio.scale }
      const rawSm = Math.max(0, Math.min(0.98, Number(s.smooth) || 0))
      const smEff = rawSm > 0 ? Math.pow(rawSm, fpsRatio) : 0
      const prev = Number.isFinite(hydraAudio.prevBins[i]) ? hydraAudio.prevBins[i] : 0
      const sm = sum * (1.0 - smEff) + prev * smEff
      hydraAudio.prevBins[i] = sm
      hydraAudio.bins[i] = sm
      const fftVal = Math.max(0, (sm - s.cutoff) / Math.max(0.001, s.scale))
      hydraAudio.fft[i] = Number.isFinite(fftVal) ? fftVal : 0
    }

    // Adaptive kick / beat onset detector on sub-bass bin (fft[0])
    const sub = hydraAudio.fft[0] || 0
    if (!isGated && sub > telemetry.beatCutoff && sub > 0.22 && telemetry.beatHoldFrames <= 0) {
      telemetry.beat = 1.0
      telemetry.beatCutoff = Math.max(0.25, sub * 1.18)
      telemetry.beatHoldFrames = 8
    } else {
      if (telemetry.beatHoldFrames > 0) telemetry.beatHoldFrames--
      else telemetry.beatCutoff = Math.max(0.22, telemetry.beatCutoff * 0.985)
    }

    if (hydraAudio.isDrawing) hydraAudio.draw()
  }

  // Hot-plug listener (e.g. plugging or bumping USB soundboard interface like Focusrite at soundcheck)
  if (typeof navigator !== "undefined" && navigator.mediaDevices) {
    if (navigator.mediaDevices.addEventListener) {
      navigator.mediaDevices.addEventListener("devicechange", async () => {
        const list = await refreshDevices()
        if (wantAutoReconnect && !enabled && !reconnecting) {
          const found = activeDeviceId
            ? list.find(d => d.deviceId === activeDeviceId)
            : list.find(d => d.isLineInterface) || list[0]
          if (found) {
            reconnecting = true
            try { await openStream(found.deviceId) } finally { reconnecting = false }
          }
        }
      })
    }
    refreshDevices().catch(() => {})
  }

  const api = {
    enable: () => (enabled && meyda ? Promise.resolve(true) : openStream(activeDeviceId)),
    selectDevice,
    refreshDevices,
    setInputGain,
    setMuted,
    setChannelMode,
    setPadDb,
    setHpfHz,
    setNoiseGate,
    setAutoLevel,
    applyProfile,
    calibrateNoiseFloor,
    resume,
    pauseCapture,
    resumeCapture,
    getRecordAudioTrack,
    tick,
    onChange(fn) {
      changeListeners.add(fn)
      return () => changeListeners.delete(fn)
    },
    get hydraAudio() { return hydraAudio },
    get context() { return ctx },
    get meyda() { return meyda },
    get enabled() { return enabled },
    get muted() { return muted },
    get status() { return status },
    get inputGain() { return inputGain },
    get channelMode() { return channelMode },
    get padDb() { return padDb },
    get hpfHz() { return hpfHz },
    get noiseGate() { return noiseGate },
    get autoLevel() { return autoLevel },
    get profileId() { return profileId },
    get calibrating() { return calibrating },
    get activeDeviceId() { return activeDeviceId },
    get activeDeviceLabel() { return activeDeviceLabel },
    get sampleRate() { return activeSampleRate || (ctx ? ctx.sampleRate : 0) },
    get channelCount() { return activeChannelCount },
    get contextState() { return ctx ? ctx.state : "closed" },
    get devices() { return devices },
    get lastSpecific() { return lastSpecific },
    get lastTotalLoudness() { return lastTotalLoudness },
    get telemetry() { return telemetry },
  }

  return api
}
