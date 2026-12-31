// ═══════════════════════════════════════════════════════════════════════════
// src/core/vision-ml.js
//
// Motor Machine Learning & Visão Computacional ao Vivo do Maquinário:
//   - 18 efeitos visuais curados (MediaPipe Tasks Vision GPU/CPU + CV 60fps).
//   - 100% LAZY per-model: ZERO download e ZERO custo de CPU/GPU quando desligado.
//   - Carrega sob demanda apenas o(s) modelo(s) exigido(s) pelo efeito ativo
//     (`seg`, `pose`, `hand`, `coco`, `face`), com fallback GPU → CPU,
//     timestamps estritamente monotônicos e `res.close()` sem vazamento WebGL.
//   - Extrai 8 sinais contínuos normalizados (0..1) para a Matriz de Modulação:
//       ml_motion, ml_body, ml_spread, ml_pinch_l, ml_pinch_r,
//       ml_hand_dist, ml_mouth, ml_blink
// ═══════════════════════════════════════════════════════════════════════════

export const VISION_ML_EFFECTS = [
  {
    id: "none",
    num: "00",
    name: "Desligado (Câmera Crua)",
    cat: "off",
    need: [],
    params: [],
  },
  // ─── CORPO & SILHUETA (SEGMENTER 6-CLASS) ───────────────────────────────
  {
    id: "ml-01-body-aura",
    num: "01",
    name: "Recorte de Corpo · Aura Neon",
    cat: "Corpo & Silhueta",
    need: ["seg"],
    params: [
      { id: "p1", label: "Espessura Aura", min: 1, max: 6, step: 1, val: 3 },
      { id: "p2", label: "Brilho Corpo",   min: 0, max: 1.4, step: 0.05, val: 0.85 },
      { id: "p3", label: "Fundo Câmera",   min: 0, max: 0.6, step: 0.05, val: 0.05 },
    ],
  },
  {
    id: "ml-02-portal-silhouette",
    num: "02",
    name: "Portal de Silhueta Dupla",
    cat: "Corpo & Silhueta",
    need: ["seg"],
    params: [
      { id: "p1", label: "Linhas Portal",   min: 10, max: 44, step: 2, val: 22 },
      { id: "p2", label: "Inverter Portal", min: 0, max: 1, step: 1, val: 0 },
      { id: "p3", label: "Veloc. Onda",     min: 0.5, max: 4, step: 0.25, val: 1.8 },
    ],
  },
  {
    id: "ml-16-multiclass-body",
    num: "10",
    name: "Segmentação Multi-Classe (Pele/Roupa)",
    cat: "Corpo & Silhueta",
    need: ["seg"],
    params: [
      { id: "p1", label: "Hachura Roupa", min: 0, max: 1, step: 0.05, val: 0.85 },
      { id: "p2", label: "Brilho Pele",   min: 0.5, max: 1.6, step: 0.05, val: 1.15 },
      { id: "p3", label: "Opac. Fundo",   min: 0, max: 0.45, step: 0.05, val: 0.05 },
    ],
  },
  {
    id: "ml-17-monocular-depth",
    num: "11",
    name: "Profundidade Monocular · Topografia Z",
    cat: "Corpo & Silhueta",
    need: ["seg"],
    params: [
      { id: "p1", label: "Corte Z",       min: 0.05, max: 0.8, step: 0.04, val: 0.25 },
      { id: "p2", label: "Curvas Nível",  min: 4, max: 18, step: 1, val: 10 },
      { id: "p3", label: "Mapa Térmico",  min: 0, max: 1, step: 1, val: 1 },
    ],
  },
  {
    id: "ml-18-lidar-pointcloud",
    num: "12",
    name: "Nuvem de Pontos LiDAR 2.5D",
    cat: "Corpo & Silhueta",
    need: ["seg"],
    params: [
      { id: "p1", label: "Órbita 3D",     min: 0, max: 1.4, step: 0.05, val: 0.65 },
      { id: "p2", label: "Extrusão Z",    min: 12, max: 85, step: 2, val: 48 },
      { id: "p3", label: "Tamanho Ponto", min: 1.2, max: 3.6, step: 0.2, val: 2.0 },
    ],
  },
  {
    id: "ml-20-silhouette-echoes",
    num: "14",
    name: "Eco Cronológico de Silhuetas",
    cat: "Corpo & Silhueta",
    need: ["seg"],
    params: [
      { id: "p1", label: "Nº de Ecos",    min: 3, max: 9, step: 1, val: 6 },
      { id: "p2", label: "Atraso",        min: 1, max: 4, step: 1, val: 2 },
      { id: "p3", label: "Zoom Cascata",  min: -0.06, max: 0.1, step: 0.01, val: 0.03 },
    ],
  },
  {
    id: "ml-new-01-topo-ripples",
    num: "15",
    name: "Anéis Topográficos do Corpo (SDF)",
    cat: "Corpo & Silhueta",
    need: ["seg"],
    params: [
      { id: "p1", label: "Nº de Anéis",   min: 2, max: 8, step: 1, val: 5 },
      { id: "p2", label: "Espaço Anel",   min: 3, max: 12, step: 1, val: 6 },
      { id: "p3", label: "Corpo Sólido",  min: 0, max: 1, step: 0.1, val: 0.7 },
    ],
  },
  {
    id: "ml-new-03-cutout-fx",
    num: "17",
    name: "Recorte Editorial · Fundo Destruído",
    cat: "Corpo & Silhueta",
    need: ["seg"],
    params: [
      { id: "p1", label: "Modo (0-2)",     min: 0, max: 2, step: 1, val: 0 },
      { id: "p2", label: "Escala Trama",   min: 4, max: 14, step: 1, val: 7 },
      { id: "p3", label: "Contraste Corpo",min: 0.8, max: 2.0, step: 0.1, val: 1.3 },
    ],
  },
  // ─── POSE, MÃOS & ROSTO (LANDMARKERS) ───────────────────────────────────
  {
    id: "ml-03-pose-skeleton",
    num: "03",
    name: "Esqueleto Vetorial 33 Pontos",
    cat: "Pose & Mãos",
    need: ["pose"],
    params: [
      { id: "p1", label: "Espess. Ossos", min: 1, max: 6, step: 0.5, val: 2.6 },
      { id: "p2", label: "Raio Juntas",   min: 2, max: 9, step: 0.5, val: 4.5 },
      { id: "p3", label: "Fundo Câmera",  min: 0, max: 0.7, step: 0.05, val: 0.18 },
    ],
  },
  {
    id: "ml-21-pose-delaunay",
    num: "04",
    name: "Esqueleto Poligonal · Delaunay",
    cat: "Pose & Mãos",
    need: ["pose"],
    params: [
      { id: "p1", label: "Preenchimento",  min: 0, max: 1, step: 0.05, val: 0.55 },
      { id: "p2", label: "Espess. Aresta", min: 0.8, max: 3.5, step: 0.2, val: 1.8 },
      { id: "p3", label: "Fundo Câmera",   min: 0, max: 0.5, step: 0.05, val: 0.1 },
    ],
  },
  {
    id: "ml-05-hands-magnetic",
    num: "05",
    name: "Mãos · Campo Magnético (Pinch)",
    cat: "Pose & Mãos",
    need: ["hand"],
    params: [
      { id: "p1", label: "Arcos Campo",   min: 2, max: 10, step: 1, val: 6 },
      { id: "p2", label: "Raio Aura Mão", min: 14, max: 56, step: 2, val: 32 },
      { id: "p3", label: "Fundo Câmera",  min: 0, max: 0.7, step: 0.05, val: 0.22 },
    ],
  },
  {
    id: "ml-new-02-constellation",
    num: "16",
    name: "Constelação Neural · Teia 75pts",
    cat: "Pose & Mãos",
    need: ["pose", "hand"],
    params: [
      { id: "p1", label: "Raio Conexão", min: 24, max: 110, step: 4, val: 62 },
      { id: "p2", label: "Brilho Nós",   min: 1.5, max: 6, step: 0.5, val: 3.5 },
      { id: "p3", label: "Fundo Câmera", min: 0, max: 0.45, step: 0.05, val: 0.06 },
    ],
  },
  {
    id: "ml-new-04-hand-theremin",
    num: "18",
    name: "Theremin Aéreo 2 Mãos (4 Eixos)",
    cat: "Pose & Mãos",
    need: ["hand"],
    params: [
      { id: "p1", label: "Sensib. Pinch", min: 0.6, max: 2.0, step: 0.1, val: 1.2 },
      { id: "p2", label: "Grade 3D",      min: 0, max: 1, step: 1, val: 1 },
      { id: "p3", label: "Fundo Câmera",  min: 0, max: 0.7, step: 0.05, val: 0.25 },
    ],
  },
  {
    id: "ml-new-05-face-blendshapes",
    num: "19",
    name: "Rosto & Expressão (52 Blendshapes)",
    cat: "Pose & Mãos",
    need: ["face"],
    params: [
      { id: "p1", label: "Limiar Grito",    min: 0.12, max: 0.7, step: 0.04, val: 0.28 },
      { id: "p2", label: "Flash Expressão", min: 0, max: 1, step: 1, val: 1 },
      { id: "p3", label: "Fundo Câmera",    min: 0, max: 0.75, step: 0.05, val: 0.28 },
    ],
  },
  // ─── DETECÇÃO & VISÃO ANTI-ESCURO ───────────────────────────────────────
  {
    id: "ml-15-coco-detector",
    num: "09",
    name: "Detector Neural COCO · HUD Vigilância",
    cat: "Detecção & Escuro",
    need: ["coco"],
    params: [
      { id: "p1", label: "Score Mínimo",  min: 0.18, max: 0.75, step: 0.05, val: 0.28 },
      { id: "p2", label: "Grafo Conexão", min: 0, max: 1, step: 1, val: 1 },
      { id: "p3", label: "Fundo Câmera",  min: 0.1, max: 1, step: 0.05, val: 0.68 },
    ],
  },
  {
    id: "cv-09-temporal-ghost",
    num: "06",
    name: "Fantasma Temporal (Frame-Diff)",
    cat: "Detecção & Escuro",
    need: [],
    params: [
      { id: "p1", label: "Limiar Corte", min: 8, max: 55, step: 2, val: 18 },
      { id: "p2", label: "Persistência", min: 0.72, max: 0.96, step: 0.02, val: 0.88 },
      { id: "p3", label: "Paleta (0-2)", min: 0, max: 2, step: 1, val: 0 },
    ],
  },
  {
    id: "cv-10-blob-hud",
    num: "07",
    name: "Rastreador de Blobs · HUD Tático",
    cat: "Detecção & Escuro",
    need: [],
    params: [
      { id: "p1", label: "Limiar Blob",   min: 10, max: 60, step: 2, val: 20 },
      { id: "p2", label: "Máx. Alvos",    min: 1, max: 6, step: 1, val: 4 },
      { id: "p3", label: "Visão Térmica", min: 0, max: 1, step: 1, val: 1 },
    ],
  },
  {
    id: "cv-13-night-vision-ink",
    num: "08",
    name: "Night Vision · Nanquim Limpo",
    cat: "Detecção & Escuro",
    need: [],
    params: [
      { id: "p1", label: "Ganho Luz",     min: 1.0, max: 3.6, step: 0.1, val: 1.8 },
      { id: "p2", label: "Denoise",       min: 0.2, max: 0.9, step: 0.05, val: 0.65 },
      { id: "p3", label: "Traço Nanquim", min: 0, max: 1, step: 0.05, val: 0.72 },
    ],
  },
]

export const VISION_ML_MAP = new Map(VISION_ML_EFFECTS.map(e => [e.id, e]))

// Exact mapping from each of the 8 continuous modulation signals to the MediaPipe model it requires.
// `null` means pure 60fps CPU computer vision (0 downloads!).
export const ML_SIGNAL_MODEL_MAP = {
  ml_motion: null,
  ml_body: "seg",
  ml_spread: "pose",
  ml_pinch_l: "hand",
  ml_pinch_r: "hand",
  ml_hand_dist: "hand",
  ml_mouth: "face",
  ml_blink: "face",
}

export function getModelsForMlSignals(signalIds = []) {
  const set = new Set()
  for (const id of signalIds || []) {
    const mk = ML_SIGNAL_MODEL_MAP[String(id || "")]
    if (mk) set.add(mk)
  }
  return Array.from(set)
}

export function normalizeVisionMlEffect(id) {
  const s = String(id || "none")
  return VISION_ML_MAP.has(s) ? s : "none"
}

const POSE_LINKS = [
  [11, 12], [11, 23], [12, 24], [23, 24],
  [11, 13], [13, 15], [12, 14], [14, 16],
  [23, 25], [25, 27], [24, 26], [26, 28],
]
const HAND_LINKS = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [0, 9], [9, 10], [10, 11], [11, 12],
  [0, 13], [13, 14], [14, 15], [15, 16],
  [0, 17], [17, 18], [18, 19], [19, 20],
  [5, 9], [9, 13], [13, 17],
]

const MP_CDN_BUNDLE = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/vision_bundle.mjs"
const MP_CDN_WASM   = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm"

const MODEL_URLS = {
  seg:  "https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_multiclass_256x256/float32/latest/selfie_multiclass_256x256.tflite",
  pose: "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task",
  hand: "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task",
  coco: "https://storage.googleapis.com/mediapipe-models/object_detector/efficientdet_lite0/float16/1/efficientdet_lite0.tflite",
  face: "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task",
}

export function createVisionML({ onStateChange } = {}) {
  const AW = 240, AH = 135
  const MW = 384, MH = 216
  const OUT_W = 640, OUT_H = 360
  const HUD_W = 480, HUD_H = 270

  let initializedCanvases = false
  let srcCanvas = null, srcCtx = null
  let mlCanvas = null, mlCtx = null
  let pixCanvas = null, pixCtx = null, pixImg = null
  let outCanvas = null, outCtx = null
  let hudCanvas = null, hudCtx = null
  let hudMaskCanvas = null, hudMaskCtx = null, hudMaskImg = null

  // Per-frame CV / Neural buffers (allocated lazily on first use!)
  let prevGray = null
  let ghostAccum = null
  let nightSmooth = null
  let diffMask = null
  let bodyMask = null
  let classMask = null
  let depthMap = null
  let distField = null
  const maskRing = []
  const MASK_RING_MAX = 24

  // Neural outputs
  let currentPose = null
  let currentHands = []
  let detections = []
  let currentFace = null
  let currentBlobs = []
  const faceBlend = { jawOpen: 0, blinkL: 0, blinkR: 0, browUp: 0, smile: 0 }

  // 8 Continuous Vision Modulation Signals (0..1)
  const signals = {
    ml_motion: 0,
    ml_body: 0,
    ml_spread: 0,
    ml_pinch_l: 0,
    ml_pinch_r: 0,
    ml_hand_dist: 0,
    ml_mouth: 0,
    ml_blink: 0,
  }

  // Lazy MediaPipe module + per-model state
  let visionPkgPromise = null
  let visionPkg = null
  let filesetPromise = null
  let fileset = null
  const models = { seg: null, pose: null, hand: null, coco: null, face: null }
  const modelStatus = { seg: "idle", pose: "idle", hand: "idle", coco: "idle", face: "idle" }
  const modelFailedAt = { seg: 0, pose: 0, hand: 0, coco: 0, face: 0 }
  const modelPromises = {}

  let lastTs = 0
  let lastInferByModel = { seg: 0, pose: 0, hand: 0, coco: 0, face: 0 }
  let lastFrameAnalyzeTag = ""
  let lastRingBucket = 0
  let activeEffectId = "none"
  let globalBoostLight = false
  let lastUsedAt = -1e9
  let lastSensorAt = -1e9
  let demandedSignals = []
  let demandedModels = []

  // ─── Dedicated Off-Thread MediaPipe Web Worker (zero main-thread FPS drop!) ─
  let worker = null
  let workerReady = false
  let workerFailed = false
  let workerBusy = false
  let lastWorkerDispatch = 0

  function applyWorkerSeg(seg) {
    if (!seg || !seg.data || !bodyMask || !classMask) return
    const arr = seg.data
    const cw = seg.width, ch = seg.height
    let fg = 0
    for (let y = 0; y < AH; y++) {
      const sy = Math.floor((y / AH) * ch)
      for (let x = 0; x < AW; x++) {
        const sx = Math.floor((x / AW) * cw)
        const cls = arr[sy * cw + sx] || 0
        const idx = y * AW + x
        classMask[idx] = cls
        const m = cls > 0 ? 1.0 : 0.0
        bodyMask[idx] = bodyMask[idx] * 0.25 + m * 0.75
        if (cls > 0) fg++
      }
    }
    signals.ml_body = Math.min(1, (fg / (AW * AH)) * 2.2)
  }

  function applyWorkerPose(raw) {
    if (raw && raw.length) {
      if (!currentPose || currentPose.length !== raw.length) {
        currentPose = raw.map(p => ({ x: p.x, y: p.y, z: p.z || 0, v: p.v ?? 1 }))
      } else {
        for (let i = 0; i < raw.length; i++) {
          currentPose[i].x = currentPose[i].x * 0.35 + raw[i].x * 0.65
          currentPose[i].y = currentPose[i].y * 0.35 + raw[i].y * 0.65
          currentPose[i].z = currentPose[i].z * 0.35 + (raw[i].z || 0) * 0.65
          currentPose[i].v = raw[i].v ?? 1
        }
      }
      const lw = currentPose[15], rw = currentPose[16]
      if (lw && rw) {
        const sp = Math.min(1, Math.hypot(lw.x - rw.x, lw.y - rw.y) * 1.45)
        signals.ml_spread = signals.ml_spread * 0.5 + sp * 0.5
      }
    } else {
      currentPose = null
      signals.ml_spread *= 0.85
    }
  }

  function applyWorkerHands(handsList) {
    currentHands = Array.isArray(handsList) ? handsList : []
    if (currentHands.length >= 1) {
      const h0 = currentHands[0]
      const pl = Math.max(0, Math.min(1, 1 - Math.hypot(h0[4].x - h0[8].x, h0[4].y - h0[8].y) * 5.2))
      signals.ml_pinch_l = signals.ml_pinch_l * 0.4 + pl * 0.6
    } else {
      signals.ml_pinch_l *= 0.82
    }
    if (currentHands.length >= 2) {
      const h1 = currentHands[1]
      const pr = Math.max(0, Math.min(1, 1 - Math.hypot(h1[4].x - h1[8].x, h1[4].y - h1[8].y) * 5.2))
      const hd = Math.min(1, Math.hypot(currentHands[0][0].x - h1[0].x, currentHands[0][0].y - h1[0].y) * 1.4)
      signals.ml_pinch_r = signals.ml_pinch_r * 0.4 + pr * 0.6
      signals.ml_hand_dist = signals.ml_hand_dist * 0.4 + hd * 0.6
    } else {
      signals.ml_pinch_r *= 0.82
      signals.ml_hand_dist *= 0.82
    }
  }

  function applyWorkerFace(faceData) {
    if (faceData && faceData.landmarks && faceData.landmarks.length) {
      currentFace = faceData.landmarks
      const b = faceData.blend || {}
      faceBlend.jawOpen = b.jawOpen || 0
      faceBlend.blinkL  = b.blinkL || 0
      faceBlend.blinkR  = b.blinkR || 0
      faceBlend.browUp  = b.browUp || 0
      faceBlend.smile   = b.smile || 0
      signals.ml_mouth = Math.min(1, faceBlend.jawOpen * 1.25)
      signals.ml_blink = Math.min(1, Math.max(faceBlend.blinkL, faceBlend.blinkR))
    } else {
      currentFace = null
      signals.ml_mouth *= 0.8
      signals.ml_blink *= 0.8
    }
  }

  function ensureWorker() {
    if (worker) return worker
    if (workerFailed) return null
    if (typeof Worker === "undefined" || typeof createImageBitmap !== "function" || typeof OffscreenCanvas === "undefined") {
      workerFailed = true
      return null
    }
    try {
      const workerVer = typeof __VISION_WORKER_HASH__ !== "undefined" ? __VISION_WORKER_HASH__ : "dev"
      const w = new Worker(`/stage/vision-ml-worker.js?v=${workerVer}`, { type: "module" })
      w.onmessage = (ev) => {
        const msg = ev.data
        if (!msg || typeof msg !== "object") return
        if (msg.type === "ready") {
          workerReady = true
          notify()
          return
        }
        if (msg.models && typeof msg.models === "object") {
          let changed = false
          for (const k of Object.keys(modelStatus)) {
            if (msg.models[k] && modelStatus[k] !== msg.models[k]) {
              modelStatus[k] = msg.models[k]
              changed = true
            }
          }
          if (changed) notify()
        }
        if (msg.type === "result") {
          workerBusy = false
          if (msg.seg !== undefined) applyWorkerSeg(msg.seg)
          if (msg.pose !== undefined) applyWorkerPose(msg.pose)
          if (msg.hands !== undefined) applyWorkerHands(msg.hands)
          if (msg.coco !== undefined) detections = Array.isArray(msg.coco) ? msg.coco : []
          if (msg.face !== undefined) applyWorkerFace(msg.face)
        }
      }
      w.onerror = () => {
        workerFailed = true
        workerReady = false
        workerBusy = false
        try { w.terminate() } catch {}
        worker = null
      }
      worker = w
      return worker
    } catch {
      workerFailed = true
      return null
    }
  }

  function notify() {
    if (typeof onStateChange === "function") {
      try { onStateChange() } catch {}
    }
  }

  function ensureBuffers() {
    if (initializedCanvases || typeof document === "undefined") return
    initializedCanvases = true
    srcCanvas = document.createElement("canvas"); srcCanvas.width = AW; srcCanvas.height = AH
    srcCtx = srcCanvas.getContext("2d", { willReadFrequently: true })

    mlCanvas = document.createElement("canvas"); mlCanvas.width = MW; mlCanvas.height = MH
    mlCtx = mlCanvas.getContext("2d", { willReadFrequently: false })

    pixCanvas = document.createElement("canvas"); pixCanvas.width = AW; pixCanvas.height = AH
    pixCtx = pixCanvas.getContext("2d")
    pixImg = pixCtx.createImageData(AW, AH)

    outCanvas = document.createElement("canvas"); outCanvas.width = OUT_W; outCanvas.height = OUT_H
    outCtx = outCanvas.getContext("2d")

    prevGray = new Float32Array(AW * AH)
    ghostAccum = new Float32Array(AW * AH)
    nightSmooth = new Float32Array(AW * AH * 3)
    diffMask = new Uint8Array(AW * AH)
    bodyMask = new Float32Array(AW * AH)
    classMask = new Uint8Array(AW * AH)
    depthMap = new Float32Array(AW * AH)
    distField = new Uint8Array(AW * AH)
  }

  async function loadVisionPkg() {
    if (visionPkg) return visionPkg
    if (!visionPkgPromise) {
      visionPkgPromise = import(/* @vite-ignore */ MP_CDN_BUNDLE).then(m => {
        visionPkg = m
        return m
      })
    }
    return visionPkgPromise
  }

  async function loadFileset() {
    if (fileset) return fileset
    if (!filesetPromise) {
      filesetPromise = loadVisionPkg().then(v => v.FilesetResolver.forVisionTasks(MP_CDN_WASM)).then(fs => {
        fileset = fs
        return fs
      })
    }
    return filesetPromise
  }

  async function createWithFallback(fn) {
    try {
      return await fn("GPU")
    } catch {
      return await fn("CPU")
    }
  }

  function ensureModel(key) {
    if (!MODEL_URLS[key]) return null
    if (models[key]) return models[key]
    if (modelStatus[key] === "loading") return null
    if (modelStatus[key] === "err") {
      // Auto-retry after 15s cooldown in case network/CDN just came online
      if (Date.now() - (modelFailedAt[key] || 0) < 15000) return null
    }

    modelStatus[key] = "loading"
    notify()

    modelPromises[key] = (async () => {
      try {
        const [v, fs] = await Promise.all([loadVisionPkg(), loadFileset()])
        let inst = null
        if (key === "seg") {
          inst = await createWithFallback(delegate => v.ImageSegmenter.createFromOptions(fs, {
            baseOptions: { modelAssetPath: MODEL_URLS.seg, delegate },
            runningMode: "VIDEO",
            outputCategoryMask: true,
            outputConfidenceMasks: false,
          }))
        } else if (key === "pose") {
          inst = await createWithFallback(delegate => v.PoseLandmarker.createFromOptions(fs, {
            baseOptions: { modelAssetPath: MODEL_URLS.pose, delegate },
            runningMode: "VIDEO",
            numPoses: 1,
            minPoseDetectionConfidence: 0.35,
            minPosePresenceConfidence: 0.35,
            minTrackingConfidence: 0.35,
          }))
        } else if (key === "hand") {
          inst = await createWithFallback(delegate => v.HandLandmarker.createFromOptions(fs, {
            baseOptions: { modelAssetPath: MODEL_URLS.hand, delegate },
            runningMode: "VIDEO",
            numHands: 2,
            minHandDetectionConfidence: 0.35,
            minHandPresenceConfidence: 0.35,
            minTrackingConfidence: 0.35,
          }))
        } else if (key === "coco") {
          inst = await createWithFallback(delegate => v.ObjectDetector.createFromOptions(fs, {
            baseOptions: { modelAssetPath: MODEL_URLS.coco, delegate },
            runningMode: "VIDEO",
            scoreThreshold: 0.22,
            maxResults: 6,
          }))
        } else if (key === "face") {
          inst = await createWithFallback(delegate => v.FaceLandmarker.createFromOptions(fs, {
            baseOptions: { modelAssetPath: MODEL_URLS.face, delegate },
            runningMode: "VIDEO",
            outputFaceBlendshapes: true,
            numFaces: 1,
            minFaceDetectionConfidence: 0.35,
            minFacePresenceConfidence: 0.35,
            minTrackingConfidence: 0.35,
          }))
        }
        models[key] = inst
        modelStatus[key] = inst ? "ok" : "err"
        if (!inst) modelFailedAt[key] = Date.now()
        notify()
      } catch (err) {
        console.warn(`[vision-ml] Falha ao carregar modelo ${key}:`, err)
        modelStatus[key] = "err"
        modelFailedAt[key] = Date.now()
        notify()
      }
    })()

    return null
  }

  function runNeededModels(needList, now) {
    if (!needList || needList.length === 0) return

    // Prefer off-thread MediaPipe Web Worker so WebGL stays locked at 120-144 FPS!
    const w = ensureWorker()
    if (w && !workerFailed) {
      if (!workerBusy && (now - lastWorkerDispatch) >= 28 && mlCanvas) {
        workerBusy = true
        lastWorkerDispatch = now
        const ts = Math.max(lastTs + 1, Math.round(now))
        lastTs = ts
        const needCopy = needList.slice()
        createImageBitmap(mlCanvas)
          .then(bitmap => {
            if (!worker || workerFailed) {
              bitmap.close()
              workerBusy = false
              return
            }
            worker.postMessage({ type: "infer", bitmap, need: needCopy, ts }, [bitmap])
          })
          .catch(() => {
            workerBusy = false
          })
      }
      return
    }

    const ts = Math.max(lastTs + 1, Math.round(now))
    let usedTs = false

    for (const key of needList) {
      if (!models[key]) {
        ensureModel(key)
        continue
      }
      const interval = key === "coco" ? 70 : 34
      if (now - lastInferByModel[key] < interval) continue
      lastInferByModel[key] = now
      const callTs = usedTs ? Math.max(lastTs + 1, ts + 1) : ts
      lastTs = callTs
      usedTs = true

      try {
        if (key === "seg") {
          const res = models.seg.segmentForVideo(mlCanvas, callTs)
          try {
            const cm = res?.categoryMask
            if (cm) {
              const arr = cm.getAsUint8Array()
              const cw = cm.width, ch = cm.height
              let fg = 0
              for (let y = 0; y < AH; y++) {
                const sy = Math.floor((y / AH) * ch)
                for (let x = 0; x < AW; x++) {
                  const sx = Math.floor((x / AW) * cw)
                  const cls = arr[sy * cw + sx] || 0
                  const idx = y * AW + x
                  classMask[idx] = cls
                  const m = cls > 0 ? 1.0 : 0.0
                  bodyMask[idx] = bodyMask[idx] * 0.25 + m * 0.75
                  if (cls > 0) fg++
                }
              }
              signals.ml_body = Math.min(1, (fg / (AW * AH)) * 2.2)
            }
          } finally {
            res?.close?.()
          }
        } else if (key === "pose") {
          const res = models.pose.detectForVideo(mlCanvas, callTs)
          if (res?.landmarks?.[0]?.length) {
            const raw = res.landmarks[0]
            if (!currentPose || currentPose.length !== raw.length) {
              currentPose = raw.map(p => ({ x: p.x, y: p.y, z: p.z || 0, v: p.visibility ?? 1 }))
            } else {
              for (let i = 0; i < raw.length; i++) {
                currentPose[i].x = currentPose[i].x * 0.35 + raw[i].x * 0.65
                currentPose[i].y = currentPose[i].y * 0.35 + raw[i].y * 0.65
                currentPose[i].z = currentPose[i].z * 0.35 + (raw[i].z || 0) * 0.65
                currentPose[i].v = raw[i].visibility ?? 1
              }
            }
            const lw = currentPose[15], rw = currentPose[16]
            if (lw && rw) {
              const sp = Math.min(1, Math.hypot(lw.x - rw.x, lw.y - rw.y) * 1.45)
              signals.ml_spread = signals.ml_spread * 0.5 + sp * 0.5
            }
          } else {
            currentPose = null
            signals.ml_spread *= 0.85
          }
        } else if (key === "hand") {
          const res = models.hand.detectForVideo(mlCanvas, callTs)
          currentHands = (res?.landmarks || []).map(h => h.map(p => ({ x: p.x, y: p.y, z: p.z || 0 })))
          if (currentHands.length >= 1) {
            const h0 = currentHands[0]
            const pl = Math.max(0, Math.min(1, 1 - Math.hypot(h0[4].x - h0[8].x, h0[4].y - h0[8].y) * 5.2))
            signals.ml_pinch_l = signals.ml_pinch_l * 0.4 + pl * 0.6
          } else {
            signals.ml_pinch_l *= 0.82
          }
          if (currentHands.length >= 2) {
            const h1 = currentHands[1]
            const pr = Math.max(0, Math.min(1, 1 - Math.hypot(h1[4].x - h1[8].x, h1[4].y - h1[8].y) * 5.2))
            const hd = Math.min(1, Math.hypot(currentHands[0][0].x - h1[0].x, currentHands[0][0].y - h1[0].y) * 1.4)
            signals.ml_pinch_r = signals.ml_pinch_r * 0.4 + pr * 0.6
            signals.ml_hand_dist = signals.ml_hand_dist * 0.4 + hd * 0.6
          } else {
            signals.ml_pinch_r *= 0.82
            signals.ml_hand_dist *= 0.82
          }
        } else if (key === "coco") {
          const res = models.coco.detectForVideo(mlCanvas, callTs)
          detections = (res?.detections || []).map(det => {
            const b = det.boundingBox
            const cat = det.categories?.[0]
            return {
              label: (cat?.categoryName || "OBJECT").toUpperCase(),
              score: cat?.score || 0.5,
              x: Math.max(0, b.originX / MW),
              y: Math.max(0, b.originY / MH),
              w: b.width / MW,
              h: b.height / MH,
            }
          })
        } else if (key === "face") {
          const res = models.face.detectForVideo(mlCanvas, callTs)
          if (res?.faceLandmarks?.[0]?.length) {
            currentFace = res.faceLandmarks[0]
            const cats = res.faceBlendshapes?.[0]?.categories || []
            const getB = (n) => cats.find(c => c.categoryName === n)?.score || 0
            faceBlend.jawOpen = getB("jawOpen")
            faceBlend.blinkL  = getB("eyeBlinkLeft")
            faceBlend.blinkR  = getB("eyeBlinkRight")
            faceBlend.browUp  = getB("browInnerUp")
            faceBlend.smile   = (getB("mouthSmileLeft") + getB("mouthSmileRight")) * 0.5
            signals.ml_mouth = Math.min(1, faceBlend.jawOpen * 1.25)
            signals.ml_blink = Math.min(1, Math.max(faceBlend.blinkL, faceBlend.blinkR))
          } else {
            currentFace = null
            signals.ml_mouth *= 0.8
            signals.ml_blink *= 0.8
          }
        }
      } catch (err) {
        console.warn(`[vision-ml:${key}] infer error:`, err)
      }
    }
  }

  function resolveParam(effectDef, idx, overrideVal) {
    const def = effectDef.params[idx]
    if (!def) return 0
    const n = Number(overrideVal)
    return Number.isFinite(n) ? Math.max(def.min, Math.min(def.max, n)) : def.val
  }

  let cachedFrameData = null

  function analyzeSourceFrame(sourceEl, { flipX = false, boostLight = false, effectDef, p1, p2, now, frameTag = null }) {
    const dynamicTag = frameTag !== null && frameTag !== undefined
      ? String(frameTag)
      : (typeof sourceEl.currentTime === "number"
        ? String(sourceEl._apfFrameSeq || Math.round(sourceEl.currentTime * 1000))
        : String(Math.floor(now / 65)))
    const frameKey = `${dynamicTag}|${flipX ? 1 : 0}|${boostLight ? 1 : 0}`
    const needFullPixel = frameKey !== lastFrameAnalyzeTag

    if (needFullPixel) {
      lastFrameAnalyzeTag = frameKey
      mlCtx.clearRect(0, 0, MW, MH)
      mlCtx.save()
      if (boostLight || globalBoostLight) mlCtx.filter = "brightness(1.55) contrast(1.25)"
      if (flipX) { mlCtx.translate(MW, 0); mlCtx.scale(-1, 1) }
      mlCtx.drawImage(sourceEl, 0, 0, MW, MH)
      mlCtx.restore()
      mlCtx.filter = "none"

      srcCtx.clearRect(0, 0, AW, AH)
      srcCtx.drawImage(mlCanvas, 0, 0, AW, AH)
      cachedFrameData = srcCtx.getImageData(0, 0, AW, AH).data
    }

    // Run only the neural models needed by this effect!
    if (effectDef.need.length > 0) {
      runNeededModels(effectDef.need, now)
    }

    const d = cachedFrameData
    if (!d) return null

    if (needFullPixel) {
      const ghostThr = effectDef.id === "cv-09-temporal-ghost" ? p1 : 18
      const ghostDecay = effectDef.id === "cv-09-temporal-ghost" ? p2 : 0.88
      const denoise = effectDef.id === "cv-13-night-vision-ink" ? p2 : 0.65
      let motHits = 0

      for (let y = 0; y < AH; y++) {
        for (let x = 0; x < AW; x++) {
          const i = y * AW + x, o = i * 4, i3 = i * 3
          const r = d[o], g = d[o + 1], b = d[o + 2]
          const lum = r * 0.299 + g * 0.587 + b * 0.114
          const diff = Math.abs(lum - prevGray[i])
          prevGray[i] = lum

          const hit = diff > ghostThr ? 1 : 0
          diffMask[i] = hit
          motHits += hit
          ghostAccum[i] = Math.min(255, ghostAccum[i] * ghostDecay + (hit ? diff * 2.4 : 0))

          nightSmooth[i3]     = nightSmooth[i3]     * denoise + r * (1 - denoise)
          nightSmooth[i3 + 1] = nightSmooth[i3 + 1] * denoise + g * (1 - denoise)
          nightSmooth[i3 + 2] = nightSmooth[i3 + 2] * denoise + b * (1 - denoise)

          const fgVal = bodyMask[i]
          const cxD = Math.abs(x / AW - 0.5) * 2
          const zVal = fgVal > 0.35
            ? Math.min(1, 0.50 + (lum / 255) * 0.38 + (1 - cxD) * 0.15)
            : Math.max(0, 0.06 + (y / AH) * 0.18)
          depthMap[i] = depthMap[i] * 0.45 + zVal * 0.55
        }
      }
      const rawMot = Math.min(1, (motHits / (AW * AH)) * 5.0)
      signals.ml_motion = signals.ml_motion * 0.55 + rawMot * 0.45

      // Update silhouette ring buffer only when Echo effect is active
      if (effectDef.id === "ml-20-silhouette-echoes") {
        const bucket = Math.floor(now / 48)
        if (bucket !== lastRingBucket) {
          lastRingBucket = bucket
          const snap = new Uint8Array(AW * AH)
          for (let i = 0; i < AW * AH; i++) snap[i] = bodyMask[i] > 0.42 ? 255 : 0
          maskRing.unshift(snap)
          if (maskRing.length > MASK_RING_MAX) maskRing.pop()
        }
      }

      // Compute multi-body blobs only when Blob HUD is active
      if (effectDef.id === "cv-10-blob-hud") {
        const bCellsW = 16, bCellsH = 9
        const cW = AW / bCellsW, cH = AH / bCellsH
        const cellAct = new Float32Array(bCellsW * bCellsH)
        for (let cy = 0; cy < bCellsH; cy++) {
          for (let cx = 0; cx < bCellsW; cx++) {
            let hits = 0
            const x0 = Math.floor(cx * cW), y0 = Math.floor(cy * cH)
            for (let yy = y0; yy < y0 + cH; yy += 2) {
              for (let xx = x0; xx < x0 + cW; xx += 2) {
                if (diffMask[yy * AW + xx] || bodyMask[yy * AW + xx] > 0.5) hits++
              }
            }
            cellAct[cy * bCellsW + cx] = hits / ((cW * cH) / 4)
          }
        }
        const vis = new Uint8Array(bCellsW * bCellsH)
        const blobs = []
        for (let i = 0; i < bCellsW * bCellsH; i++) {
          if (vis[i] || cellAct[i] < 0.22) continue
          const q = [i]; vis[i] = 1
          let minX = 99, minY = 99, maxX = -1, maxY = -1, eng = 0, cnt = 0
          while (q.length) {
            const cur = q.pop()
            const cx = cur % bCellsW, cy = Math.floor(cur / bCellsW)
            minX = Math.min(minX, cx); maxX = Math.max(maxX, cx)
            minY = Math.min(minY, cy); maxY = Math.max(maxY, cy)
            eng += cellAct[cur]; cnt++
            for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
              const nx = cx + dx, ny = cy + dy
              if (nx >= 0 && nx < bCellsW && ny >= 0 && ny < bCellsH) {
                const ni = ny * bCellsW + nx
                if (!vis[ni] && cellAct[ni] >= 0.22) { vis[ni] = 1; q.push(ni) }
              }
            }
          }
          if (cnt >= 2) {
            blobs.push({
              x: minX / bCellsW, y: minY / bCellsH,
              w: (maxX - minX + 1) / bCellsW, h: (maxY - minY + 1) / bCellsH,
              energy: Math.min(1, eng / cnt),
            })
          }
        }
        blobs.sort((a, b) => (b.w * b.h) - (a.w * a.h))
        currentBlobs = blobs
      }
    }

    return d
  }

  function renderEffect(sourceEl, opts = {}) {
    const effectId = normalizeVisionMlEffect(opts.effectId)
    if (effectId === "none") return null
    if (!sourceEl) return null
    if (typeof HTMLVideoElement !== "undefined" && sourceEl instanceof HTMLVideoElement) {
      if (sourceEl.readyState < 2 || !sourceEl.videoWidth) return null
    } else {
      const sw = sourceEl.naturalWidth || sourceEl.width || 0
      const sh = sourceEl.naturalHeight || sourceEl.height || 0
      if (!sw || !sh) return null
    }

    ensureBuffers()
    if (!outCanvas || !outCtx) return null

    const now = typeof performance !== "undefined" ? performance.now() : Date.now()
    const t = now * 0.001
    lastUsedAt = now
    activeEffectId = effectId

    const effectDef = VISION_ML_MAP.get(effectId)
    const p1 = resolveParam(effectDef, 0, opts.p1)
    const p2 = resolveParam(effectDef, 1, opts.p2)
    const p3 = resolveParam(effectDef, 2, opts.p3)

    const d = analyzeSourceFrame(sourceEl, {
      flipX: Boolean(opts.flipX),
      boostLight: Boolean(opts.boostLight),
      effectDef, p1, p2, now,
      frameTag: opts.frameTag ?? null,
    })
    if (!d) return null

    const ctx = outCtx, W = OUT_W, H = OUT_H

    if (effectId === "ml-01-body-aura") {
      const out = pixImg.data, rad = Math.round(p1)
      for (let y = 0; y < AH; y++) {
        for (let x = 0; x < AW; x++) {
          const i = y * AW + x, o = i * 4
          const m = bodyMask[i]
          const edge = Math.min(1, (
            Math.abs(bodyMask[y * AW + Math.min(AW - 1, x + rad)] - bodyMask[y * AW + Math.max(0, x - rad)]) +
            Math.abs(bodyMask[Math.min(AH - 1, y + rad) * AW + x] - bodyMask[Math.max(0, y - rad) * AW + x])
          ) * 1.4)
          if (edge > 0.25) {
            out[o] = 235; out[o + 1] = 178; out[o + 2] = 104
          } else if (m > 0.42) {
            out[o] = Math.min(255, d[o] * p2); out[o + 1] = Math.min(255, d[o + 1] * p2); out[o + 2] = Math.min(255, d[o + 2] * p2)
          } else {
            out[o] = d[o] * p3; out[o + 1] = d[o + 1] * p3; out[o + 2] = d[o + 2] * p3
          }
          out[o + 3] = (m > 0.42 || edge > 0.25 || p3 > 0.01) ? 255 : 0
        }
      }
      pixCtx.putImageData(pixImg, 0, 0)
      ctx.clearRect(0, 0, W, H); ctx.drawImage(pixCanvas, 0, 0, W, H)
    }
    else if (effectId === "ml-02-portal-silhouette") {
      const out = pixImg.data, inv = p2 > 0.5
      for (let y = 0; y < AH; y++) {
        for (let x = 0; x < AW; x++) {
          const i = y * AW + x, o = i * 4
          const inside = inv ? (bodyMask[i] < 0.42) : (bodyMask[i] >= 0.42)
          if (inside) {
            const bar = Math.sin((y / AH) * p1 * Math.PI + Math.sin(x * 0.06 + t * p3) * 2.2) > 0.1
            out[o] = bar ? 235 : 212; out[o + 1] = bar ? 226 : 94; out[o + 2] = bar ? 212 : 74; out[o + 3] = 255
          } else {
            out[o] = 0; out[o + 1] = 0; out[o + 2] = 0; out[o + 3] = 255
          }
        }
      }
      pixCtx.putImageData(pixImg, 0, 0)
      ctx.clearRect(0, 0, W, H); ctx.drawImage(pixCanvas, 0, 0, W, H)
    }
    else if (effectId === "ml-03-pose-skeleton") {
      ctx.clearRect(0, 0, W, H)
      if (p3 > 0.01) { ctx.save(); ctx.globalAlpha = p3; ctx.drawImage(mlCanvas, 0, 0, W, H); ctx.restore() }
      if (currentPose) {
        ctx.lineCap = "round"; ctx.lineWidth = p1 * 1.4; ctx.strokeStyle = "#ede7dc"
        for (const [a, b] of POSE_LINKS) {
          const pa = currentPose[a], pb = currentPose[b]
          if (!pa || !pb || (pa.v < 0.3 || pb.v < 0.3)) continue
          ctx.beginPath(); ctx.moveTo(pa.x * W, pa.y * H); ctx.lineTo(pb.x * W, pb.y * H); ctx.stroke()
        }
        const lw = currentPose[15], rw = currentPose[16]
        if (lw && rw) {
          ctx.strokeStyle = "rgba(120,156,245,0.7)"; ctx.lineWidth = 1.6; ctx.setLineDash([6, 6])
          ctx.beginPath(); ctx.moveTo(lw.x * W, lw.y * H); ctx.lineTo(rw.x * W, rw.y * H); ctx.stroke()
          ctx.setLineDash([])
        }
        for (const idx of [0, 11, 12, 13, 14, 15, 16, 23, 24, 25, 26]) {
          const pt = currentPose[idx]
          if (!pt || pt.v < 0.3) continue
          ctx.fillStyle = (idx === 15 || idx === 16) ? "#d9624c" : idx === 0 ? "#789cf5" : "#dfb06a"
          ctx.beginPath(); ctx.arc(pt.x * W, pt.y * H, p2 * 1.3, 0, Math.PI * 2); ctx.fill()
        }
      }
    }
    else if (effectId === "ml-21-pose-delaunay") {
      ctx.clearRect(0, 0, W, H)
      if (p3 > 0.01) { ctx.save(); ctx.globalAlpha = p3; ctx.drawImage(mlCanvas, 0, 0, W, H); ctx.restore() }
      if (currentPose) {
        const P = (idx) => [currentPose[idx].x * W, currentPose[idx].y * H]
        const tris = [
          [0, 11, 12, "rgba(223,176,106,"], [11, 12, 23, "rgba(217,98,76,"],
          [12, 24, 23, "rgba(176,138,247,"], [11, 13, 23, "rgba(120,156,245,"],
          [12, 14, 24, "rgba(120,156,245,"], [0, 11, 15, "rgba(237,231,220,"],
          [0, 12, 16, "rgba(237,231,220,"], [13, 15, 11, "rgba(223,176,106,"],
          [14, 16, 12, "rgba(217,98,76,"],
        ]
        for (const [a, b, c, col] of tris) {
          const pa = currentPose[a], pb = currentPose[b], pc = currentPose[c]
          if (!pa || !pb || !pc) continue
          const [ax, ay] = P(a), [bx, by] = P(b), [cx, cy] = P(c)
          ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.lineTo(cx, cy); ctx.closePath()
          ctx.fillStyle = `${col}${p1 * 0.45})`; ctx.fill()
          ctx.strokeStyle = `${col}0.92)`; ctx.lineWidth = p2 * 1.3; ctx.stroke()
        }
        for (const idx of [0, 11, 12, 13, 14, 15, 16, 23, 24]) {
          const pt = currentPose[idx]; if (!pt) continue
          ctx.fillStyle = "#ede7dc"; ctx.beginPath(); ctx.arc(pt.x * W, pt.y * H, 4.5, 0, Math.PI * 2); ctx.fill()
        }
      }
    }
    else if (effectId === "ml-05-hands-magnetic") {
      ctx.clearRect(0, 0, W, H)
      if (p3 > 0.01) { ctx.save(); ctx.globalAlpha = p3; ctx.drawImage(mlCanvas, 0, 0, W, H); ctx.restore() }
      currentHands.forEach((h, hi) => {
        const col = hi === 0 ? "#d9624c" : "#789cf5"
        ctx.strokeStyle = col; ctx.lineWidth = 2.2
        for (const [a, b] of HAND_LINKS) {
          ctx.beginPath(); ctx.moveTo(h[a].x * W, h[a].y * H); ctx.lineTo(h[b].x * W, h[b].y * H); ctx.stroke()
        }
        for (let i = 0; i < h.length; i++) {
          ctx.fillStyle = (i === 4 || i === 8) ? "#dfb06a" : "#ede7dc"
          ctx.beginPath(); ctx.arc(h[i].x * W, h[i].y * H, (i === 4 || i === 8) ? 5.5 : 3, 0, Math.PI * 2); ctx.fill()
        }
        const px = (h[4].x + h[8].x) * 0.5 * W, py = (h[4].y + h[8].y) * 0.5 * H
        const pv = hi === 0 ? signals.ml_pinch_l : signals.ml_pinch_r
        ctx.strokeStyle = "#dfb06a"; ctx.lineWidth = 2.2
        ctx.beginPath(); ctx.arc(px, py, p2 * (0.5 + pv * 0.9), 0, Math.PI * 2); ctx.stroke()
      })
      if (currentHands.length >= 2) {
        const a = currentHands[0][8], b = currentHands[1][8], arcs = Math.round(p1)
        for (let k = 0; k < arcs; k++) {
          const bend = (k - (arcs - 1) / 2) * 26
          ctx.strokeStyle = k % 2 === 0 ? "rgba(223,176,106,0.8)" : "rgba(176,138,247,0.62)"
          ctx.lineWidth = 2
          ctx.beginPath()
          ctx.moveTo(a.x * W, a.y * H)
          ctx.quadraticCurveTo((a.x + b.x) * 0.5 * W, (a.y + b.y) * 0.5 * H + bend + Math.sin(t * 7 + k) * 12, b.x * W, b.y * H)
          ctx.stroke()
        }
      }
    }
    else if (effectId === "cv-09-temporal-ghost") {
      const out = pixImg.data, pal = Math.round(p3)
      for (let i = 0; i < AW * AH; i++) {
        const v = Math.min(1, ghostAccum[i] / 145), o = i * 4
        if (pal === 0)      { out[o] = v * 237; out[o + 1] = v * 204; out[o + 2] = v * 138 }
        else if (pal === 1) { out[o] = v * 235; out[o + 1] = v * 98;  out[o + 2] = v * 76  }
        else                { out[o] = v * 120; out[o + 1] = v * 176; out[o + 2] = v * 255 }
        out[o + 3] = 255
      }
      pixCtx.putImageData(pixImg, 0, 0)
      ctx.clearRect(0, 0, W, H); ctx.drawImage(pixCanvas, 0, 0, W, H)
    }
    else if (effectId === "cv-10-blob-hud") {
      if (p3 > 0.5) {
        const out = pixImg.data
        for (let i = 0; i < AW * AH; i++) {
          const o = i * 4
          const lum = (d[o] * 0.299 + d[o + 1] * 0.587 + d[o + 2] * 0.114) / 255
          out[o] = Math.min(255, lum * 310); out[o + 1] = Math.min(255, Math.max(0, (lum - 0.35) * 300)); out[o + 2] = Math.min(255, (1 - lum) * 145); out[o + 3] = 255
        }
        pixCtx.putImageData(pixImg, 0, 0); ctx.drawImage(pixCanvas, 0, 0, W, H)
      } else {
        ctx.drawImage(mlCanvas, 0, 0, W, H)
      }
      currentBlobs.slice(0, Math.round(p2)).forEach((b, idx) => {
        const bx = b.x * W, by = b.y * H, bw = b.w * W, bh = b.h * H
        ctx.strokeStyle = idx === 0 ? "#dfb06a" : "#789cf5"; ctx.lineWidth = 2.4
        ctx.strokeRect(bx, by, bw, bh)
        ctx.fillStyle = "rgba(11,10,9,0.8)"; ctx.fillRect(bx, Math.max(4, by - 20), 96, 18)
        ctx.fillStyle = "#ede7dc"; ctx.font = "bold 12px monospace"
        ctx.fillText(`ID0${idx + 1} ${Math.round(b.energy * 100)}%`, bx + 5, Math.max(17, by - 6))
      })
    }
    else if (effectId === "cv-13-night-vision-ink") {
      const out = pixImg.data, gain = p1, inkMix = p3
      for (let y = 1; y < AH - 1; y++) {
        for (let x = 1; x < AW - 1; x++) {
          const i = y * AW + x, i3 = i * 3, o = i * 4
          const lum = (nightSmooth[i3] * 0.299 + nightSmooth[i3 + 1] * 0.587 + nightSmooth[i3 + 2] * 0.114) * gain
          const lx = (nightSmooth[(i + 1) * 3] - nightSmooth[(i - 1) * 3]) * gain
          const ly = (nightSmooth[(i + AW) * 3] - nightSmooth[(i - AW) * 3]) * gain
          const edge = Math.min(255, Math.hypot(lx, ly) * 1.95)
          const v = Math.min(255, lum * (1 - inkMix) + edge * inkMix)
          out[o] = v; out[o + 1] = v * 0.96; out[o + 2] = v * 0.90; out[o + 3] = 255
        }
      }
      pixCtx.putImageData(pixImg, 0, 0)
      ctx.clearRect(0, 0, W, H); ctx.drawImage(pixCanvas, 0, 0, W, H)
    }
    else if (effectId === "ml-15-coco-detector") {
      ctx.fillStyle = "#0b0a09"; ctx.fillRect(0, 0, W, H)
      ctx.save(); ctx.globalAlpha = p3; ctx.drawImage(mlCanvas, 0, 0, W, H); ctx.restore()
      const valid = detections.filter(det => det.score >= p1)
      if (p2 > 0.5 && valid.length > 1) {
        ctx.strokeStyle = "rgba(176,138,247,0.6)"; ctx.lineWidth = 1.8; ctx.setLineDash([6, 6])
        for (let i = 0; i < valid.length; i++) for (let j = i + 1; j < valid.length; j++) {
          const a = valid[i], b = valid[j]
          ctx.beginPath(); ctx.moveTo((a.x + a.w * 0.5) * W, (a.y + a.h * 0.5) * H); ctx.lineTo((b.x + b.w * 0.5) * W, (b.y + b.h * 0.5) * H); ctx.stroke()
        }
        ctx.setLineDash([])
      }
      valid.forEach(det => {
        const bx = det.x * W, by = det.y * H, bw = det.w * W, bh = det.h * H
        const col = det.label === "PERSON" ? "#dfb06a" : "#789cf5"
        ctx.strokeStyle = col; ctx.lineWidth = 2.4; ctx.strokeRect(bx, by, bw, bh)
        const tag = `${det.label} ${Math.round(det.score * 100)}%`
        ctx.font = "bold 13px monospace"
        ctx.fillStyle = col; ctx.fillRect(bx, Math.max(4, by - 20), ctx.measureText(tag).width + 12, 19)
        ctx.fillStyle = "#11100f"; ctx.fillText(tag, bx + 6, Math.max(18, by - 6))
      })
    }
    else if (effectId === "ml-16-multiclass-body") {
      const out = pixImg.data
      for (let y = 0; y < AH; y++) {
        for (let x = 0; x < AW; x++) {
          const i = y * AW + x, o = i * 4, cls = classMask[i]
          if (cls === 0) {
            out[o] = d[o] * p3; out[o + 1] = d[o + 1] * p3; out[o + 2] = d[o + 2] * p3
          } else if (cls === 1) {
            out[o] = 166; out[o + 1] = 128; out[o + 2] = 242
          } else if (cls === 2 || cls === 3) {
            out[o] = Math.min(255, 232 * p2); out[o + 1] = Math.min(255, 182 * p2); out[o + 2] = Math.min(255, 110 * p2)
          } else if (cls === 4) {
            const mix = (((x + y + Math.floor(t * 14)) % 6) < 2 ? 1 : 0) * p1
            out[o] = 222 * mix + 46 * (1 - mix); out[o + 1] = 98 * mix + 40 * (1 - mix); out[o + 2] = 76 * mix + 38 * (1 - mix)
          } else {
            out[o] = 120; out[o + 1] = 160; out[o + 2] = 245
          }
          out[o + 3] = (cls > 0 || p3 > 0.01) ? 255 : 0
        }
      }
      pixCtx.putImageData(pixImg, 0, 0)
      ctx.clearRect(0, 0, W, H); ctx.drawImage(pixCanvas, 0, 0, W, H)
    }
    else if (effectId === "ml-17-monocular-depth") {
      const out = pixImg.data, cutZ = p1, levels = p2, mapMode = p3 > 0.5
      for (let i = 0; i < AW * AH; i++) {
        const o = i * 4, z = depthMap[i]
        if (z < cutZ) { out[o] = 13; out[o + 1] = 12; out[o + 2] = 11; out[o + 3] = 255; continue }
        const zn = (z - cutZ) / (1 - cutZ)
        const band = Math.floor(zn * levels)
        const bR = Math.floor(((depthMap[Math.min(AW * AH - 1, i + 1)] - cutZ) / (1 - cutZ)) * levels)
        const bD = Math.floor(((depthMap[Math.min(AW * AH - 1, i + AW)] - cutZ) / (1 - cutZ)) * levels)
        const iso = (band !== bR || band !== bD)
        if (mapMode) {
          if (iso) { out[o] = 244; out[o + 1] = 236; out[o + 2] = 220 }
          else { out[o] = Math.min(255, 42 + zn * 208); out[o + 1] = Math.min(255, 58 + zn * 130); out[o + 2] = Math.min(255, 195 * (1 - zn * 0.65) + zn * 82) }
        } else {
          out[o] = iso ? 223 : d[o]; out[o + 1] = iso ? 176 : d[o + 1]; out[o + 2] = iso ? 106 : d[o + 2]
        }
        out[o + 3] = 255
      }
      pixCtx.putImageData(pixImg, 0, 0)
      ctx.clearRect(0, 0, W, H); ctx.drawImage(pixCanvas, 0, 0, W, H)
    }
    else if (effectId === "ml-18-lidar-pointcloud") {
      ctx.clearRect(0, 0, W, H)
      const angle = Math.sin(t * 0.85) * 0.55 * p1, cosA = Math.cos(angle), sinA = Math.sin(angle)
      const scanY = ((t * 0.45) % 1) * AH
      for (let y = 2; y < AH - 2; y += 3) {
        const isScan = Math.abs(y - scanY) < 4
        for (let x = 2; x < AW - 2; x += 3) {
          const i = y * AW + x
          if (bodyMask[i] < 0.38 && !isScan) continue
          const z = depthMap[i]
          const nx = (x / AW - 0.5) * 2, ny = (y / AH - 0.5) * 2, nz = (z - 0.45) * (p2 / 40)
          const rx = nx * cosA + nz * sinA, rz = -nx * sinA + nz * cosA
          const persp = 1.65 / (1.85 - rz * 0.7)
          const sx = W * 0.5 + rx * (W * 0.44) * persp, sy = H * 0.5 + ny * (H * 0.44) * persp
          const sz = Math.max(1.4, p3 * 1.45 * persp * (isScan ? 1.45 : 1))
          ctx.fillStyle = isScan ? "#d9624c" : z > 0.74 ? "#ede7dc" : z > 0.56 ? "#dfb06a" : "#789cf5"
          ctx.fillRect(sx, sy, sz, sz)
        }
      }
    }
    else if (effectId === "ml-20-silhouette-echoes") {
      ctx.clearRect(0, 0, W, H)
      const count = Math.min(Math.round(p1), maskRing.length), stride = Math.max(1, Math.round(p2))
      const pal = [[237, 231, 220], [223, 176, 106], [217, 98, 76], [176, 138, 247], [120, 156, 245]]
      for (let k = count - 1; k >= 0; k--) {
        const snap = maskRing[Math.min(maskRing.length - 1, k * stride)]
        if (!snap) continue
        const out = pixImg.data, col = pal[k % pal.length]
        const alpha = k === 0 ? 245 : Math.max(48, Math.round(210 * (1 - k / (count + 0.5))))
        for (let i = 0; i < AW * AH; i++) {
          const o = i * 4
          if (snap[i] > 128) { out[o] = col[0]; out[o + 1] = col[1]; out[o + 2] = col[2]; out[o + 3] = alpha }
          else out[o + 3] = 0
        }
        pixCtx.putImageData(pixImg, 0, 0)
        ctx.save(); const sc = 1 + k * p3; ctx.translate(W * 0.5, H * 0.5); ctx.scale(sc, sc)
        ctx.drawImage(pixCanvas, -W * 0.5, -H * 0.5, W, H); ctx.restore()
      }
    }
    else if (effectId === "ml-new-01-topo-ripples") {
      const maxD = 80
      for (let i = 0; i < AW * AH; i++) distField[i] = bodyMask[i] > 0.42 ? 0 : maxD
      for (let y = 1; y < AH; y++) for (let x = 1; x < AW; x++) {
        const i = y * AW + x; distField[i] = Math.min(distField[i], distField[i - 1] + 1, distField[i - AW] + 1)
      }
      for (let y = AH - 2; y >= 0; y--) for (let x = AW - 2; x >= 0; x--) {
        const i = y * AW + x; distField[i] = Math.min(distField[i], distField[i + 1] + 1, distField[i + AW] + 1)
      }
      const out = pixImg.data, rings = Math.round(p1), gap = Math.round(p2), pulse = (t * 8) % gap
      for (let i = 0; i < AW * AH; i++) {
        const o = i * 4, dist = distField[i]
        if (dist === 0) {
          out[o] = d[o] * p3 * 0.9; out[o + 1] = d[o + 1] * p3 * 0.85; out[o + 2] = d[o + 2] * p3 * 0.8; out[o + 3] = 255
        } else if (dist < rings * gap) {
          const phase = (dist - pulse + gap * 10) % gap
          if (phase < 1.35) {
            const fade = 1 - dist / (rings * gap)
            out[o] = 228 * fade + 30; out[o + 1] = 176 * fade + 20; out[o + 2] = 108 * fade + 25; out[o + 3] = 255
          } else { out[o] = 0; out[o + 1] = 0; out[o + 2] = 0; out[o + 3] = 0 }
        } else { out[o] = 0; out[o + 1] = 0; out[o + 2] = 0; out[o + 3] = 0 }
      }
      pixCtx.putImageData(pixImg, 0, 0)
      ctx.clearRect(0, 0, W, H); ctx.drawImage(pixCanvas, 0, 0, W, H)
    }
    else if (effectId === "ml-new-02-constellation") {
      ctx.clearRect(0, 0, W, H)
      if (p3 > 0.01) { ctx.save(); ctx.globalAlpha = p3; ctx.drawImage(mlCanvas, 0, 0, W, H); ctx.restore() }
      const pts = []
      if (currentPose) {
        for (const idx of [0, 7, 8, 11, 12, 13, 14, 15, 16, 23, 24, 25, 26]) {
          const pt = currentPose[idx]
          if (pt && pt.v > 0.3) pts.push({ x: pt.x * W, y: pt.y * H, col: "#dfb06a" })
        }
      }
      currentHands.forEach((h, hi) => {
        for (let k = 0; k < h.length; k += 2) pts.push({ x: h[k].x * W, y: h[k].y * H, col: hi === 0 ? "#d9624c" : "#789cf5" })
      })
      const maxR = p1 * (W / 360)
      for (let i = 0; i < pts.length; i++) for (let j = i + 1; j < pts.length; j++) {
        const dist = Math.hypot(pts[i].x - pts[j].x, pts[i].y - pts[j].y)
        if (dist < maxR) {
          ctx.strokeStyle = `rgba(237,231,220,${(1 - dist / maxR) * 0.78})`; ctx.lineWidth = 1.5
          ctx.beginPath(); ctx.moveTo(pts[i].x, pts[i].y); ctx.lineTo(pts[j].x, pts[j].y); ctx.stroke()
        }
      }
      pts.forEach(pt => { ctx.fillStyle = pt.col; ctx.beginPath(); ctx.arc(pt.x, pt.y, p2 * 1.3, 0, Math.PI * 2); ctx.fill() })
    }
    else if (effectId === "ml-new-03-cutout-fx") {
      const out = pixImg.data, mode = Math.round(p1), cell = Math.round(p2), ctr = p3
      for (let y = 0; y < AH; y++) {
        for (let x = 0; x < AW; x++) {
          const i = y * AW + x, o = i * 4
          if (bodyMask[i] > 0.42) {
            out[o]     = Math.min(255, Math.max(0, (d[o] - 128) * ctr + 132))
            out[o + 1] = Math.min(255, Math.max(0, (d[o + 1] - 128) * ctr + 128))
            out[o + 2] = Math.min(255, Math.max(0, (d[o + 2] - 128) * ctr + 122))
            out[o + 3] = 255
          } else {
            const lum = (d[o] * 0.3 + d[o + 1] * 0.59 + d[o + 2] * 0.11) / 255
            if (mode === 0) {
              const dot = Math.hypot((x % cell) - cell * 0.5, (y % cell) - cell * 0.5) < lum * cell * 0.48
              out[o] = dot ? 96 : 16; out[o + 1] = dot ? 84 : 15; out[o + 2] = dot ? 72 : 14; out[o + 3] = 255
            } else if (mode === 1) {
              const sl = (y % Math.max(2, Math.floor(cell * 0.6))) === 0 ? 1 : 0.12
              const v = lum * 130 * sl
              out[o] = v * 0.9; out[o + 1] = v * 0.95; out[o + 2] = v * 1.25; out[o + 3] = 255
            } else {
              out[o] = 0; out[o + 1] = 0; out[o + 2] = 0; out[o + 3] = 0
            }
          }
        }
      }
      pixCtx.putImageData(pixImg, 0, 0)
      ctx.clearRect(0, 0, W, H); ctx.drawImage(pixCanvas, 0, 0, W, H)
    }
    else if (effectId === "ml-new-04-hand-theremin") {
      ctx.clearRect(0, 0, W, H)
      if (p3 > 0.01) { ctx.save(); ctx.globalAlpha = p3; ctx.drawImage(mlCanvas, 0, 0, W, H); ctx.restore() }
      if (p2 > 0.5) {
        ctx.strokeStyle = "rgba(237,231,220,0.1)"; ctx.lineWidth = 1.2
        for (let k = 1; k < 4; k++) {
          ctx.beginPath(); ctx.moveTo((W * k) / 4, 0); ctx.lineTo((W * k) / 4, H); ctx.stroke()
          ctx.beginPath(); ctx.moveTo(0, (H * k) / 4); ctx.lineTo(W, (H * k) / 4); ctx.stroke()
        }
      }
      currentHands.forEach((h, hi) => {
        ctx.strokeStyle = hi === 0 ? "#dfb06a" : "#789cf5"; ctx.lineWidth = 2.2
        for (const [a, b] of HAND_LINKS) {
          ctx.beginPath(); ctx.moveTo(h[a].x * W, h[a].y * H); ctx.lineTo(h[b].x * W, h[b].y * H); ctx.stroke()
        }
      })
      if (currentHands.length >= 2) {
        const ax = currentHands[0][8].x * W, ay = currentHands[0][8].y * H
        const bx = currentHands[1][8].x * W, by = currentHands[1][8].y * H
        ctx.strokeStyle = "#dfb06a"; ctx.lineWidth = 2.2
        ctx.strokeRect(Math.min(ax, bx), Math.min(ay, by), Math.abs(bx - ax), Math.abs(by - ay))
        ctx.strokeStyle = "#d9624c"; ctx.lineWidth = 2.8
        ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke()
      }
    }
    else if (effectId === "ml-new-05-face-blendshapes") {
      ctx.clearRect(0, 0, W, H)
      if (p3 > 0.01) { ctx.save(); ctx.globalAlpha = p3; ctx.drawImage(mlCanvas, 0, 0, W, H); ctx.restore() }
      const scream = faceBlend.jawOpen >= p1
      if (scream && p2 > 0.5) {
        ctx.fillStyle = `rgba(217,98,76,${Math.min(0.45, faceBlend.jawOpen * 0.55)})`
        ctx.fillRect(0, 0, W, H)
      }
      if (currentFace && currentFace.length > 400) {
        const drawLoop = (idxs, col, lw) => {
          ctx.strokeStyle = col; ctx.lineWidth = lw; ctx.beginPath()
          idxs.forEach((id, k) => {
            const pt = currentFace[id]; if (!pt) return
            if (k === 0) ctx.moveTo(pt.x * W, pt.y * H); else ctx.lineTo(pt.x * W, pt.y * H)
          })
          ctx.closePath(); ctx.stroke()
        }
        drawLoop([10,338,297,332,284,251,389,356,454,323,361,288,397,365,379,378,400,377,152,148,176,149,150,136,172,58,132,93,234,127,162,21,54,103,67,109], "rgba(237,231,220,0.55)", 1.8)
        drawLoop([33,160,158,133,153,144], "#789cf5", 2.4)
        drawLoop([362,385,387,263,373,380], "#789cf5", 2.4)
        drawLoop([61,146,91,181,84,17,314,405,321,375,291,409,270,269,267,0,37,39,40,185], scream ? "#d9624c" : "#dfb06a", scream ? 3.8 : 2.6)
      }
    }

    return outCanvas
  }

  /**
   * Extrai sinais contínuos ML (ml_pinch_l, ml_pinch_r, ml_hand_dist, ml_mouth,
   * ml_blink, ml_spread, ml_body, ml_motion) sob demanda a partir de um <video>
   * ou <canvas>, SEM renderizar efeito visual nem duplicar a cópia do frame se
   * renderEffect() também rodar no mesmo frame!
   */
  function extractSignals(sourceEl, opts = {}) {
    const sigIds = Array.isArray(opts.signalIds) ? opts.signalIds : []
    demandedSignals = sigIds.slice()
    const needModels = getModelsForMlSignals(sigIds)
    demandedModels = needModels.slice()

    if (sigIds.length === 0) return signals
    if (!sourceEl) return signals
    if (typeof HTMLVideoElement !== "undefined" && sourceEl instanceof HTMLVideoElement) {
      if (sourceEl.readyState < 2 || !sourceEl.videoWidth) return signals
    } else {
      const sw = sourceEl.naturalWidth || sourceEl.width || 0
      const sh = sourceEl.naturalHeight || sourceEl.height || 0
      if (!sw || !sh) return signals
    }

    ensureBuffers()
    if (!mlCtx || !srcCtx) return signals

    const now = typeof performance !== "undefined" ? performance.now() : Date.now()
    lastSensorAt = now

    analyzeSourceFrame(sourceEl, {
      flipX: opts.flipX !== false,
      boostLight: Boolean(opts.boostLight),
      effectDef: { id: "sensor-only", need: needModels },
      p1: 18,
      p2: 0.88,
      now,
      frameTag: opts.frameTag ?? null,
    })

    return signals
  }

  function setDemandedSignals(sigIds = []) {
    demandedSignals = Array.isArray(sigIds) ? sigIds.slice() : []
    demandedModels = getModelsForMlSignals(demandedSignals)
  }

  function retryFailedModels() {
    if (worker && !workerFailed) {
      try { worker.postMessage({ type: "retry" }) } catch {}
    }
    let retried = false
    for (const k of Object.keys(modelStatus)) {
      if (modelStatus[k] === "err") {
        modelStatus[k] = "idle"
        modelFailedAt[k] = 0
        retried = true
      }
    }
    if (retried) notify()
    return retried
  }

  function ensureHudCanvas() {
    if (hudCanvas || typeof document === "undefined") return
    hudCanvas = document.createElement("canvas")
    hudCanvas.width = HUD_W
    hudCanvas.height = HUD_H
    hudCtx = hudCanvas.getContext("2d")
    hudMaskCanvas = document.createElement("canvas")
    hudMaskCanvas.width = AW
    hudMaskCanvas.height = AH
    hudMaskCtx = hudMaskCanvas.getContext("2d")
    hudMaskImg = hudMaskCtx.createImageData(AW, AH)
  }

  const HUD_SIGNAL_LABELS = {
    ml_motion:    "MOVIMENTO CAM",
    ml_body:      "PRESENÇA CORPO",
    ml_spread:    "ABERTURA BRAÇOS",
    ml_pinch_l:   "PINÇA MÃO 1",
    ml_pinch_r:   "PINÇA MÃO 2",
    ml_hand_dist: "DISTÂNCIA 2 MÃOS",
    ml_mouth:     "BOCA / GRITO",
    ml_blink:     "PISCADA OLHOS",
  }

  /**
   * Renderiza um HUD diagnóstico técnico mostrando exatamente o que o ML está
   * detectando (pinça, mãos, rosto/boca, esqueleto, silhueta ou movimento),
   * com controle contínuo de visibilidade da câmera (`camOpacity: 0..1`).
   * Quando `opaqueBg: false`, o fundo fica 100% transparente para sobrepor na projeção!
   */
  function renderSensorHud(sourceEl, opts = {}) {
    ensureHudCanvas()
    if (!hudCanvas || !hudCtx) return null

    const sigId = String(opts.signalId || "ml_motion")
    const camOp = Math.max(0, Math.min(1, Number(opts.camOpacity ?? 0.5)))
    const flipX = opts.flipX !== false
    const boostLight = Boolean(opts.boostLight || globalBoostLight)
    const opaqueBg = Boolean(opts.opaqueBg)
    const miniMode = Boolean(opts.miniMode)
    const targetLabel = String(opts.targetLabel || "")
    const ctx = hudCtx
    const W = HUD_W, H = HUD_H

    ctx.clearRect(0, 0, W, H)

    // 1. Optional dark studio backing (box preview or mini PiP card)
    if (opaqueBg) {
      ctx.fillStyle = "#0e0d0b"
      ctx.fillRect(0, 0, W, H)
    } else if (miniMode) {
      ctx.fillStyle = `rgba(14, 13, 11, ${0.42 + camOp * 0.45})`
      ctx.fillRect(0, 0, W, H)
    }

    // 2. Live camera backdrop with exact user-controlled visibility (0..100%)
    const vidOk = sourceEl && (
      (typeof HTMLVideoElement !== "undefined" && sourceEl instanceof HTMLVideoElement)
        ? (sourceEl.readyState >= 2 && sourceEl.videoWidth > 0)
        : ((sourceEl.naturalWidth || sourceEl.width || 0) > 0)
    )
    if (vidOk && camOp > 0.005) {
      ctx.save()
      ctx.globalAlpha = camOp
      if (boostLight) ctx.filter = "brightness(1.45) contrast(1.18)"
      if (flipX) {
        ctx.translate(W, 0)
        ctx.scale(-1, 1)
      }
      ctx.drawImage(sourceEl, 0, 0, W, H)
      ctx.restore()
      ctx.filter = "none"
    }

    // 3. Subtle Gallery Monograph HUD grid & corner brackets
    ctx.save()
    ctx.strokeStyle = "rgba(223, 176, 106, 0.14)"
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.moveTo(W * 0.5, 18); ctx.lineTo(W * 0.5, H - 18)
    ctx.moveTo(18, H * 0.5); ctx.lineTo(W - 18, H * 0.5)
    ctx.stroke()

    // Corner L-brackets
    const bLen = 14, pad = 7
    ctx.strokeStyle = "rgba(223, 176, 106, 0.78)"
    ctx.lineWidth = 1.6
    ctx.beginPath()
    ctx.moveTo(pad, pad + bLen); ctx.lineTo(pad, pad); ctx.lineTo(pad + bLen, pad)
    ctx.moveTo(W - pad - bLen, pad); ctx.lineTo(W - pad, pad); ctx.lineTo(W - pad, pad + bLen)
    ctx.moveTo(pad, H - pad - bLen); ctx.lineTo(pad, H - pad); ctx.lineTo(pad + bLen, H - pad)
    ctx.moveTo(W - pad - bLen, H - pad); ctx.lineTo(W - pad, H - pad); ctx.lineTo(W - pad, H - pad - bLen)
    ctx.stroke()
    ctx.restore()

    // 4. Contextual ML Vector / Detection Overlay
    const modelKey = ML_SIGNAL_MODEL_MAP[sigId] || null
    const mSt = modelKey ? (modelStatus[modelKey] || "idle") : "cv"
    let statusHint = ""

    if (!vidOk) {
      statusHint = "AGUARDANDO CÂMERA SENSOR…"
    } else if (modelKey && mSt === "loading") {
      statusHint = `BAIXANDO MODELO ${modelKey.toUpperCase()}…`
    } else if (modelKey && mSt === "err") {
      statusHint = `ERRO DE REDE NO MODELO ${modelKey.toUpperCase()}`
    } else if (sigId === "ml_pinch_l" || sigId === "ml_pinch_r" || sigId === "ml_hand_dist") {
      if (currentHands.length === 0) {
        statusHint = "MOSTRE A(S) MÃO(S) PARA A CÂMERA"
      } else {
        currentHands.forEach((h, hi) => {
          const isFocus = (sigId === "ml_pinch_l" && hi === 0) || (sigId === "ml_pinch_r" && hi === 1) || sigId === "ml_hand_dist"
          const baseCol = hi === 0 ? "#dfb06a" : "#789cf5"
          // Draw 21-point hand skeleton
          ctx.strokeStyle = isFocus ? baseCol : "rgba(237,231,220,0.35)"
          ctx.lineWidth = isFocus ? 2.1 : 1.3
          for (const [a, b] of HAND_LINKS) {
            ctx.beginPath()
            ctx.moveTo(h[a].x * W, h[a].y * H)
            ctx.lineTo(h[b].x * W, h[b].y * H)
            ctx.stroke()
          }
          // Joints
          ctx.fillStyle = isFocus ? "#ede7dc" : "rgba(237,231,220,0.45)"
          for (let k = 0; k < h.length; k++) {
            ctx.beginPath()
            ctx.arc(h[k].x * W, h[k].y * H, (k === 4 || k === 8) ? 4.2 : 2.1, 0, Math.PI * 2)
            ctx.fill()
          }
          // Highlight Thumb (#4) <-> Index (#8) Pinch Gauge!
          const tx = h[4].x * W, ty = h[4].y * H
          const ix = h[8].x * W, iy = h[8].y * H
          const mx = (tx + ix) * 0.5, my = (ty + iy) * 0.5
          const pVal = hi === 0 ? signals.ml_pinch_l : signals.ml_pinch_r
          const pinchCol = pVal > 0.55 ? "#d9624c" : "#dfb06a"
          ctx.strokeStyle = pinchCol
          ctx.lineWidth = 2.6
          ctx.beginPath(); ctx.moveTo(tx, ty); ctx.lineTo(ix, iy); ctx.stroke()
          // Glowing reticle ring around pinch midpoint
          ctx.beginPath()
          ctx.arc(mx, my, 10 + pVal * 12, 0, Math.PI * 2)
          ctx.strokeStyle = pVal > 0.55 ? "rgba(217,98,76,0.9)" : "rgba(223,176,106,0.75)"
          ctx.lineWidth = 1.8
          ctx.stroke()
          // Numeric callout near pinch
          ctx.font = "700 10.5px monospace"
          ctx.fillStyle = pinchCol
          ctx.fillText(`PINCH ${hi + 1}: ${Math.round(pVal * 100)}%`, mx + 14, my - 6)
        })
        // 2-hand distance caliper
        if (currentHands.length >= 2) {
          const ax = currentHands[0][0].x * W, ay = currentHands[0][0].y * H
          const bx = currentHands[1][0].x * W, by = currentHands[1][0].y * H
          ctx.save()
          ctx.setLineDash([5, 4])
          ctx.strokeStyle = "#d9624c"
          ctx.lineWidth = 2.0
          ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke()
          ctx.restore()
          const cx = (ax + bx) * 0.5, cy = (ay + by) * 0.5
          ctx.font = "700 10.5px monospace"
          ctx.fillStyle = "#ede7dc"
          ctx.fillText(`DIST: ${Math.round(signals.ml_hand_dist * 100)}%`, cx - 28, cy - 8)
        }
      }
    } else if (sigId === "ml_mouth" || sigId === "ml_blink") {
      if (!currentFace || currentFace.length < 400) {
        statusHint = "PROCURANDO ROSTO NA CÂMERA…"
      } else {
        const drawLoop = (idxs, col, lw) => {
          ctx.strokeStyle = col; ctx.lineWidth = lw; ctx.beginPath()
          idxs.forEach((id, k) => {
            const pt = currentFace[id]; if (!pt) return
            if (k === 0) ctx.moveTo(pt.x * W, pt.y * H); else ctx.lineTo(pt.x * W, pt.y * H)
          })
          ctx.closePath(); ctx.stroke()
        }
        drawLoop([10,338,297,332,284,251,389,356,454,323,361,288,397,365,379,378,400,377,152,148,176,149,150,136,172,58,132,93,234,127,162,21,54,103,67,109], "rgba(237,231,220,0.45)", 1.4)
        const blinkHot = signals.ml_blink > 0.45
        const mouthHot = signals.ml_mouth > 0.30
        drawLoop([33,160,158,133,153,144], blinkHot ? "#d9624c" : "#789cf5", blinkHot ? 2.8 : 2.0)
        drawLoop([362,385,387,263,373,380], blinkHot ? "#d9624c" : "#789cf5", blinkHot ? 2.8 : 2.0)
        drawLoop([61,146,91,181,84,17,314,405,321,375,291,409,270,269,267,0,37,39,40,185], mouthHot ? "#d9624c" : "#dfb06a", mouthHot ? 3.2 : 2.2)
        // Callout markers next to mouth and eye
        const mPt = currentFace[13] || currentFace[0]
        const ePt = currentFace[33] || currentFace[0]
        ctx.font = "700 10.5px monospace"
        if (mPt) {
          ctx.fillStyle = mouthHot ? "#d9624c" : "#dfb06a"
          ctx.fillText(`BOCA: ${Math.round(signals.ml_mouth * 100)}%`, mPt.x * W + 18, mPt.y * H + 4)
        }
        if (ePt) {
          ctx.fillStyle = blinkHot ? "#d9624c" : "#789cf5"
          ctx.fillText(`PISCAR: ${Math.round(signals.ml_blink * 100)}%`, Math.max(12, ePt.x * W - 78), Math.max(36, ePt.y * H - 10))
        }
      }
    } else if (sigId === "ml_spread") {
      if (!currentPose) {
        statusHint = "PROCURANDO CORPO / BRAÇOS…"
      } else {
        ctx.strokeStyle = "#dfb06a"; ctx.lineWidth = 2.2
        for (const [a, b] of POSE_LINKS) {
          const pa = currentPose[a], pb = currentPose[b]
          if (!pa || !pb || pa.v < 0.25 || pb.v < 0.25) continue
          ctx.beginPath(); ctx.moveTo(pa.x * W, pa.y * H); ctx.lineTo(pb.x * W, pb.y * H); ctx.stroke()
        }
        for (const pt of currentPose) {
          if (pt.v < 0.25) continue
          ctx.fillStyle = "#ede7dc"
          ctx.beginPath(); ctx.arc(pt.x * W, pt.y * H, 3.0, 0, Math.PI * 2); ctx.fill()
        }
        const lw = currentPose[15], rw = currentPose[16]
        if (lw && rw) {
          ctx.save()
          ctx.setLineDash([6, 4])
          ctx.strokeStyle = "#d9624c"; ctx.lineWidth = 2.4
          ctx.beginPath(); ctx.moveTo(lw.x * W, lw.y * H); ctx.lineTo(rw.x * W, rw.y * H); ctx.stroke()
          ctx.restore()
          ctx.font = "700 11px monospace"; ctx.fillStyle = "#d9624c"
          ctx.fillText(`BRAÇOS: ${Math.round(signals.ml_spread * 100)}%`, ((lw.x + rw.x) * 0.5) * W - 36, ((lw.y + rw.y) * 0.5) * H - 8)
        }
      }
    } else if (sigId === "ml_body") {
      if (bodyMask && hudMaskImg) {
        const out = hudMaskImg.data
        for (let y = 0; y < AH; y++) {
          for (let x = 0; x < AW; x++) {
            const i = y * AW + x, o = i * 4
            const m = bodyMask[i]
            const edge = Math.min(1, (
              Math.abs(bodyMask[y * AW + Math.min(AW - 1, x + 2)] - bodyMask[y * AW + Math.max(0, x - 2)]) +
              Math.abs(bodyMask[Math.min(AH - 1, y + 2) * AW + x] - bodyMask[Math.max(0, y - 2) * AW + x])
            ) * 1.6)
            if (edge > 0.25) {
              out[o] = 223; out[o + 1] = 176; out[o + 2] = 106; out[o + 3] = 245
            } else if (m > 0.42) {
              out[o] = 217; out[o + 1] = 98; out[o + 2] = 76; out[o + 3] = 52
            } else {
              out[o] = 0; out[o + 1] = 0; out[o + 2] = 0; out[o + 3] = 0
            }
          }
        }
        hudMaskCtx.putImageData(hudMaskImg, 0, 0)
        ctx.drawImage(hudMaskCanvas, 0, 0, W, H)
      }
    } else {
      // ml_motion: crisp 60fps movement heatmap dots!
      if (diffMask) {
        ctx.fillStyle = "rgba(223, 176, 106, 0.85)"
        const sx = W / AW, sy = H / AH
        for (let y = 0; y < AH; y += 3) {
          for (let x = 0; x < AW; x += 3) {
            if (diffMask[y * AW + x]) {
              ctx.fillRect(x * sx, y * sy, sx * 2.2, sy * 2.2)
            }
          }
        }
      }
    }

    // Center hint pill when searching/loading
    if (statusHint) {
      ctx.save()
      ctx.font = "600 11px monospace"
      const tw = ctx.measureText(statusHint).width + 20
      ctx.fillStyle = "rgba(14, 13, 11, 0.78)"
      ctx.strokeStyle = "rgba(223, 176, 106, 0.55)"
      ctx.lineWidth = 1
      ctx.fillRect((W - tw) * 0.5, H * 0.5 - 13, tw, 26)
      ctx.strokeRect((W - tw) * 0.5, H * 0.5 - 13, tw, 26)
      ctx.fillStyle = "#dfb06a"
      ctx.textAlign = "center"
      ctx.fillText(statusHint, W * 0.5, H * 0.5 + 4)
      ctx.restore()
    }

    // 5. Top & Bottom Monograph Telemetry Bar
    const sigVal = Math.max(0, Math.min(1, signals[sigId] || 0))
    const sigPct = Math.round(sigVal * 100)
    const sigName = HUD_SIGNAL_LABELS[sigId] || sigId.toUpperCase()

    ctx.save()
    // Top-left header tag
    ctx.fillStyle = "rgba(14, 13, 11, 0.72)"
    ctx.fillRect(12, 11, 224, 20)
    ctx.font = "700 10px monospace"
    ctx.fillStyle = "#dfb06a"
    ctx.fillText(`HUD ML · ${sigName}`, 18, 24)

    // Top-right camera visibility + value badge
    const rightTxt = `${camOp <= 0.01 ? "SÓ HUD" : `CAM ${Math.round(camOp * 100)}%`} · ${sigPct}%`
    ctx.font = "700 10px monospace"
    const rw = ctx.measureText(rightTxt).width + 14
    ctx.fillStyle = "rgba(14, 13, 11, 0.72)"
    ctx.fillRect(W - 12 - rw, 11, rw, 20)
    ctx.fillStyle = sigVal > 0.45 ? "#d9624c" : "#ede7dc"
    ctx.fillText(rightTxt, W - 12 - rw + 7, 24)

    // Bottom live gauge bar
    const barX = 14, barY = H - 17, barW = W - 28, barH = 5
    ctx.fillStyle = "rgba(14, 13, 11, 0.72)"
    ctx.fillRect(barX - 2, barY - 2, barW + 4, barH + 4)
    ctx.fillStyle = "rgba(237, 231, 220, 0.14)"
    ctx.fillRect(barX, barY, barW, barH)
    ctx.fillStyle = sigVal > 0.55 ? "#d9624c" : "#dfb06a"
    ctx.fillRect(barX, barY, barW * sigVal, barH)

    if (targetLabel) {
      ctx.font = "600 9.5px monospace"
      ctx.fillStyle = "rgba(237, 231, 220, 0.78)"
      ctx.fillText(`→ ${targetLabel.slice(0, 32)}`, barX, barY - 6)
    }
    ctx.restore()

    return hudCanvas
  }

  return {
    renderEffect,
    extractSignals,
    renderSensorHud,
    setDemandedSignals,
    retryFailedModels,
    getSignal(id) {
      return typeof signals[id] === "number" ? signals[id] : 0
    },
    setBoostLight(v) {
      globalBoostLight = Boolean(v)
      notify()
    },
    getTelemetry() {
      const now = typeof performance !== "undefined" ? performance.now() : Date.now()
      const visualActive = (now - lastUsedAt) < 1500
      const sensorActive = (now - lastSensorAt) < 1500
      const active = visualActive || sensorActive
      return {
        active,
        visualActive,
        sensorActive,
        offThread: Boolean(workerReady && !workerFailed),
        activeEffect: visualActive ? activeEffectId : "none",
        boostLight: globalBoostLight,
        demandedSignals: demandedSignals.slice(),
        demandedModels: demandedModels.slice(),
        models: { ...modelStatus },
        signals: { ...signals },
      }
    },
    dispose() {
      if (worker) {
        try { worker.postMessage({ type: "dispose" }) } catch {}
        try { worker.terminate() } catch {}
        worker = null
        workerReady = false
        workerBusy = false
      }
      for (const k of Object.keys(models)) {
        try { models[k]?.close?.() } catch {}
        models[k] = null
        modelStatus[k] = "idle"
      }
    },
  }
}
