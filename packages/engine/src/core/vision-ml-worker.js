// ═══════════════════════════════════════════════════════════════════════════
// apps/web/public/stage/vision-ml-worker.js
//
// Dedicated Off-Thread MediaPipe Inference Worker (Maquinário v1.1):
//   - Runs SEG / POSE / HAND / COCO / FACE MediaPipe Tasks Vision strictly
//     off the main thread using OffscreenCanvas + zero-copy ImageBitmap transfer!
//   - Keeps Hydra / Physarum / p5 / Three / 48 Post-FX locked at 120-144 FPS
//     even when multiple neural models run simultaneously!
//   - 100% Lazy: downloads ZERO bytes until a model is actually demanded.
// ═══════════════════════════════════════════════════════════════════════════

const MP_CDN_BUNDLE = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/vision_bundle.mjs"
const MP_CDN_WASM   = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm"

const MODEL_URLS = {
  seg:  "https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_multiclass_256x256/float32/latest/selfie_multiclass_256x256.tflite",
  pose: "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task",
  hand: "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task",
  coco: "https://storage.googleapis.com/mediapipe-models/object_detector/efficientdet_lite0/float16/1/efficientdet_lite0.tflite",
  face: "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task",
}

const MW = 384, MH = 216
const offCanvas = typeof OffscreenCanvas !== "undefined" ? new OffscreenCanvas(MW, MH) : null
const offCtx = offCanvas ? offCanvas.getContext("2d", { willReadFrequently: false }) : null

let visionPkgPromise = null
let visionPkg = null
let filesetPromise = null
let fileset = null

const models = { seg: null, pose: null, hand: null, coco: null, face: null }
const modelStatus = { seg: "idle", pose: "idle", hand: "idle", coco: "idle", face: "idle" }
const modelFailedAt = { seg: 0, pose: 0, hand: 0, coco: 0, face: 0 }
const lastInferByModel = { seg: 0, pose: 0, hand: 0, coco: 0, face: 0 }
let lastTs = 0

function postStatus() {
  self.postMessage({ type: "status", models: { ...modelStatus } })
}

async function loadVisionPkg() {
  if (visionPkg) return visionPkg
  if (!visionPkgPromise) {
    visionPkgPromise = import(MP_CDN_BUNDLE).then(m => {
      visionPkg = m
      return m
    })
  }
  return visionPkgPromise
}

async function loadFileset() {
  if (fileset) return fileset
  if (!filesetPromise) {
    filesetPromise = loadVisionPkg()
      .then(v => v.FilesetResolver.forVisionTasks(MP_CDN_WASM))
      .then(fs => {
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
    if (Date.now() - (modelFailedAt[key] || 0) < 15000) return null
  }

  modelStatus[key] = "loading"
  postStatus()

  ;(async () => {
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
      postStatus()
    } catch (err) {
      modelStatus[key] = "err"
      modelFailedAt[key] = Date.now()
      postStatus()
    }
  })()

  return null
}

self.onmessage = (ev) => {
  const msg = ev.data
  if (!msg || typeof msg !== "object") return

  if (msg.type === "retry") {
    for (const k of Object.keys(modelStatus)) {
      if (modelStatus[k] === "err") {
        modelStatus[k] = "idle"
        modelFailedAt[k] = 0
      }
    }
    postStatus()
    return
  }

  if (msg.type === "dispose") {
    for (const k of Object.keys(models)) {
      try { models[k]?.close?.() } catch {}
      models[k] = null
      modelStatus[k] = "idle"
    }
    return
  }

  if (msg.type === "infer") {
    const { bitmap, need, ts } = msg
    try {
      if (!bitmap || !offCanvas || !offCtx || !Array.isArray(need) || need.length === 0) {
        self.postMessage({ type: "result", models: { ...modelStatus } })
        return
      }
      offCtx.clearRect(0, 0, MW, MH)
      offCtx.drawImage(bitmap, 0, 0, MW, MH)
    } finally {
      try { bitmap?.close?.() } catch {}
    }

    const now = performance.now()
    const baseTs = Math.max(lastTs + 1, Math.round(ts || now))
    let usedTs = false
    const out = { type: "result", models: { ...modelStatus } }
    const transfers = []

    for (const key of need) {
      if (!models[key]) {
        ensureModel(key)
        continue
      }
      const interval = key === "coco" ? 70 : 34
      if (now - lastInferByModel[key] < interval) continue
      lastInferByModel[key] = now
      const callTs = usedTs ? Math.max(lastTs + 1, baseTs + 1) : baseTs
      lastTs = callTs
      usedTs = true

      try {
        if (key === "seg") {
          const res = models.seg.segmentForVideo(offCanvas, callTs)
          try {
            const cm = res?.categoryMask
            if (cm) {
              const raw = cm.getAsUint8Array()
              const copy = new Uint8Array(raw.length)
              copy.set(raw)
              out.seg = { width: cm.width, height: cm.height, data: copy }
              transfers.push(copy.buffer)
            }
          } finally {
            res?.close?.()
          }
        } else if (key === "pose") {
          const res = models.pose.detectForVideo(offCanvas, callTs)
          const lm = res?.landmarks?.[0]
          out.pose = lm && lm.length
            ? lm.map(p => ({ x: p.x, y: p.y, z: p.z || 0, v: p.visibility ?? 1 }))
            : null
        } else if (key === "hand") {
          const res = models.hand.detectForVideo(offCanvas, callTs)
          out.hands = (res?.landmarks || []).map(h => h.map(p => ({ x: p.x, y: p.y, z: p.z || 0 })))
        } else if (key === "coco") {
          const res = models.coco.detectForVideo(offCanvas, callTs)
          out.coco = (res?.detections || []).map(det => {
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
          const res = models.face.detectForVideo(offCanvas, callTs)
          if (res?.faceLandmarks?.[0]?.length) {
            const cats = res.faceBlendshapes?.[0]?.categories || []
            const getB = (n) => cats.find(c => c.categoryName === n)?.score || 0
            out.face = {
              landmarks: res.faceLandmarks[0].map(p => ({ x: p.x, y: p.y, z: p.z || 0 })),
              blend: {
                jawOpen: getB("jawOpen"),
                blinkL: getB("eyeBlinkLeft"),
                blinkR: getB("eyeBlinkRight"),
                browUp: getB("browInnerUp"),
                smile: (getB("mouthSmileLeft") + getB("mouthSmileRight")) * 0.5,
              },
            }
          } else {
            out.face = null
          }
        }
      } catch {
        // Ignore single-frame MediaPipe error
      }
    }

    out.models = { ...modelStatus }
    self.postMessage(out, transfers)
  }
}

self.postMessage({ type: "ready" })
