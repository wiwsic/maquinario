// ═══════════════════════════════════════════════════════════════════════════
// src/core/engine-registry.js
//
// Registro plugável de Motores Visuais (Engines) do Apofenia.
// Cada motor declara suas capacidades (`capabilities`) para que a Console /
// Station derive sua interface automaticamente da Cena ativa, além de um
// payload inicial (`createDefaultPayload`) para criar novas cenas em 1 clique.
//
// Futuros motores comunitários (GLSL/Shadertoy, Three.js livre, Processing,
// Video Clip, Web/Iframe) só precisam chamar `registerEngine(...)`.
// ═══════════════════════════════════════════════════════════════════════════

const DEFAULT_HYDRA_STARTER = `// Nova Cena Hydra — clique no nome de qualquer variável no Cockpit p/ ligar ao Som!
const freq   = vj.param("freq",   { label: "Frequência", min: 2,   max: 48,  value: 14 })
const cor    = vj.param("cor",    { label: "Cor / Fase", min: 0,   max: 2.5, value: 0.9 })
const lados  = vj.param("lados",  { label: "Caleidosc.", min: 2,   max: 12,  value: 4, step: 1 })
const modAmt = vj.param("modAmt", { label: "Distorção",  min: 0,   max: 1.5, value: 0.25 })
const zoom   = vj.param("zoom",   { label: "Zoom",       min: 0.5, max: 2.4, value: 1.05 })
const giro   = vj.param("giro",   { label: "Rotação",    min: -1,  max: 1,   value: 0.08 })

osc(freq, 0.07, cor)
  .kaleid(() => Math.round(lados()))
  .modulate(noise(3, 0.08), modAmt)
  .scale(zoom)
  .rotate(giro)
  .contrast(1.3)
  .out(o0)`

const DEFAULT_HYDRA_NODE_CODE = `osc(20, 0.1, 0.8)
  .rotate(0, 0.25)
  .out(o0);

render(o0);`

function createDefaultHydraNodeGraph() {
  return {
    nodes: [
      {
        id: "osc-1",
        type: "source",
        position: { x: 40, y: 80 },
        style: "width: 210px; height: 250px;",
        data: {
          label: "Oscillator",
          category: "source",
          functionName: "osc",
          params: { frequency: 20, sync: 0.1, offset: 0.8 },
        },
      },
      {
        id: "rotate-1",
        type: "modifier",
        position: { x: 300, y: 100 },
        style: "width: 210px; height: 196px;",
        data: {
          label: "Rotate",
          category: "modifier",
          functionName: "rotate",
          params: { angle: 0, speed: 0.25 },
        },
      },
      {
        id: "output-1",
        type: "output",
        position: { x: 560, y: 40 },
        style: "width: 260px; height: 390px;",
        data: {
          label: "o0",
          category: "output",
          functionName: "out",
          params: {},
          outputId: 0,
          canvasWidth: 1280,
          canvasHeight: 720,
        },
      },
    ],
    edges: [
      { id: "edge-osc-rotate", source: "osc-1", target: "rotate-1", targetHandle: "input" },
      { id: "edge-rotate-output", source: "rotate-1", target: "output-1", targetHandle: "input" },
    ],
  }
}

const DEFAULT_P5_STARTER = `function (p, api) {
  const vj = api.vj
  // Declare variáveis reativas — clique no nome delas no Cockpit para conectar ao Som!
  const zoom   = vj.param("zoom",   { label: "Zoom",       min: 0.5, max: 2.2, value: 1.0 })
  const spin   = vj.param("spin",   { label: "Giro",       min: 0,   max: 0.12,value: 0.018 })
  const spread = vj.param("spread", { label: "Abertura",   min: 0.12,max: 0.65,value: 0.34 })
  const stroke = vj.param("stroke", { label: "Espessura",  min: 0.5, max: 6.0, value: 1.8 })
  const twist  = vj.param("twist",  { label: "Torção",     min: 0.04,max: 0.65,value: 0.18 })
  const trail  = vj.param("trail",  { label: "Rastro",     min: 8,   max: 90,  value: 30 })

  let phase = 0
  p.setup = () => {
    p.pixelDensity(1)
    p.createCanvas(api.width, api.height)
    p.background(0)
  }
  p.draw = () => {
    p.background(0, trail())
    phase += spin()
    p.push()
    p.translate(p.width * 0.5, p.height * 0.5)
    p.scale(zoom())
    p.rotate(phase)
    p.noFill()
    p.stroke(244, 240, 232, 220)
    p.strokeWeight(stroke())
    const r = Math.min(p.width, p.height) * spread()
    p.rectMode(p.CENTER)
    for (let i = 0; i < 8; i++) {
      p.rotate(twist())
      p.rect(0, 0, r * (1 - i * 0.09), r * (1 - i * 0.09))
    }
    p.pop()
  }
}`

const DEFAULT_THREE_STARTER = `function (THREE, api) {
  const vj = api.vj
  // Declare variáveis 3D — clique no nome delas no Cockpit para conectar ao Som!
  const speed     = vj.param("speed",     { label: "Velocidade", min: 0.0, max: 3.0, step: 0.05, value: 1.0 })
  const intensity = vj.param("intensity", { label: "Pulso",      min: 0.0, max: 2.0, step: 0.05, value: 0.8 })
  const zoom      = vj.param("zoom",      { label: "Zoom Câm.",  min: 0.5, max: 2.2, step: 0.05, value: 1.0 })
  const keyLight  = vj.param("keyLight",  { label: "Luz Key",    min: 0.4, max: 5.0, step: 0.1,  value: 2.8 })
  const wireframe = vj.param("wireframe", { label: "Arame (0/1)",min: 0.0, max: 1.0, step: 1,    value: 0 })

  const scene = new THREE.Scene()
  scene.background = new THREE.Color(0x050507)
  const camera = new THREE.PerspectiveCamera(45, api.width / Math.max(1, api.height), 0.1, 60)
  camera.position.set(0, 0, 5.2)

  scene.add(new THREE.AmbientLight(0xffffff, 0.18))
  const key = new THREE.DirectionalLight(0xffffff, 2.8)
  key.position.set(4, 5, 5)
  scene.add(key)
  const rim = new THREE.DirectionalLight(0xd8e2ff, 1.5)
  rim.position.set(-5, -2, -4)
  scene.add(rim)

  const mat = new THREE.MeshStandardMaterial({ color: 0xede8df, roughness: 0.3, metalness: 0.45, flatShading: true })
  const mesh = new THREE.Mesh(new THREE.IcosahedronGeometry(1.5, 1), mat)
  scene.add(mesh)

  let simT = 0
  return {
    scene,
    camera,
    update(dt) {
      simT += dt * Math.max(0, Number(speed()) || 0)
      camera.position.z = 5.2 / Math.max(0.35, Number(zoom()) || 1)
      mesh.rotation.x = simT * 0.45
      mesh.rotation.y = simT * 0.65
      const sc = 1 + Math.sin(simT * 2.0) * 0.18 * (Number(intensity()) || 0)
      mesh.scale.setScalar(sc)
      key.intensity = Number(keyLight()) || 2.8
      mat.wireframe = (Number(wireframe()) || 0) >= 0.5
    },
  }
}`

const BUILTIN_ENGINES = [
  {
    id: "hydra",
    label: "Hydra Code",
    shortLabel: "HYDRA",
    accent: "blue",
    description: "Live-coding visual de shaders em pipeline encadeado.",
    capabilities: {
      liveCode: true,
      nodePatcher: false,
      autoMidiScan: true,
      paramInspector: false,
      cameraInput: false,
      mediaLayers: true,
      postFX: true,
      audioReactive: true,
    },
    recommendedPanels: ["monitor", "setlist", "layers", "fx", "livecode", "audio", "signals"],
    createDefaultPayload: () => ({
      code: DEFAULT_HYDRA_STARTER,
    }),
  },
  {
    id: "hydra-node",
    label: "Hydra Node Patcher",
    shortLabel: "HYDRA NODE",
    accent: "purple",
    description: "Patcher modular de nós visuais Hydra com seleção de saída (o0–o3) para a cena.",
    capabilities: {
      liveCode: true,
      nodePatcher: true,
      autoMidiScan: true,
      paramInspector: false,
      cameraInput: false,
      mediaLayers: true,
      postFX: true,
      audioReactive: true,
    },
    recommendedPanels: ["monitor", "setlist", "layers", "fx", "audio", "signals"],
    createDefaultPayload: () => ({
      code: DEFAULT_HYDRA_NODE_CODE,
      graph: createDefaultHydraNodeGraph(),
      targetOutputId: "output-1",
    }),
  },
  {
    id: "physarum",
    label: "Three.js Physarum",
    shortLabel: "PHYSARUM",
    accent: "red",
    description: "Simulação GPU multi-família de agentes em Three.js + GLSL.",
    capabilities: {
      liveCode: false,
      nodePatcher: false,
      autoMidiScan: false,
      paramInspector: true,
      cameraInput: false,
      mediaLayers: true,
      postFX: true,
      audioReactive: true,
    },
    recommendedPanels: ["monitor", "setlist", "layers", "fx", "audio", "signals", "midi"],
    createDefaultPayload: () => ({
      presetRef: "presets/pb1.json",
      presetState: null,
    }),
  },
  {
    id: "p5",
    label: "p5.js v2.4.0",
    shortLabel: "P5.JS",
    accent: "purple",
    description: "Sketches generativos 2D/Canvas em instance mode com vj.v() e cc().",
    capabilities: {
      liveCode: true,
      nodePatcher: false,
      autoMidiScan: true,
      paramInspector: false,
      cameraInput: false,
      mediaLayers: true,
      postFX: true,
      audioReactive: true,
    },
    recommendedPanels: ["monitor", "setlist", "layers", "fx", "livecode", "signals", "audio"],
    createDefaultPayload: () => ({
      code: DEFAULT_P5_STARTER,
    }),
  },
  {
    id: "three",
    label: "Three.js 3D",
    shortLabel: "3D",
    accent: "blue",
    description: "Cenas escultóricas e cinéticas 3D em Three.js com iluminação chiaroscuro, vj.param() e Post-FX.",
    capabilities: {
      liveCode: true,
      nodePatcher: false,
      autoMidiScan: false,
      paramInspector: false,
      cameraInput: false,
      mediaLayers: true,
      postFX: true,
      audioReactive: true,
    },
    recommendedPanels: ["monitor", "setlist", "layers", "fx", "livecode", "signals", "audio"],
    createDefaultPayload: () => ({
      code: DEFAULT_THREE_STARTER,
    }),
  },
  {
    id: "deriva",
    label: "DERIVA (Deslocamento de Pixels + Máscara)",
    shortLabel: "DERIVA",
    accent: "gold",
    description: "Motor Ping-Pong GPU de deslocamento de pixels (Kim Asendorf + Máscara CHAOS) com 6 máscaras, 6 algoritmos e retorno elástico.",
    capabilities: {
      liveCode: false,
      nodePatcher: false,
      autoMidiScan: false,
      paramInspector: true,
      cameraInput: false,
      mediaLayers: true,
      postFX: true,
      audioReactive: true,
    },
    recommendedPanels: ["monitor", "setlist", "layers", "params", "fx", "signals", "audio"],
    createDefaultPayload: () => ({
      derivaConfig: {
        preset: "chaos-portal",
        seed: "chaos",
        maskType: 1,
        mode: 0,
        wrapMode: 0,
        showMask: false,
        frozen: false,
      },
    }),
  },
  {
    id: "camera",
    label: "Câmera ao Vivo (UVC)",
    shortLabel: "CAMERA",
    accent: "wine",
    description: "Feed de webcam ou placa de captura UVC com estilos e Post-FX.",
    capabilities: {
      liveCode: false,
      nodePatcher: false,
      autoMidiScan: false,
      paramInspector: true,
      cameraInput: true,
      mediaLayers: true,
      postFX: true,
      audioReactive: true,
    },
    recommendedPanels: ["monitor", "setlist", "camera", "layers", "fx"],
    createDefaultPayload: () => ({
      style: "pelicula-bw",
      deviceId: "",
    }),
  },
  {
    id: "media",
    label: "Vazio / Camadas",
    shortLabel: "CAMADAS",
    accent: "gold",
    description: "Fundo preto puro para compor vídeos, imagens, GIFs, câmera e tipografia em camadas GPU.",
    capabilities: {
      liveCode: false,
      nodePatcher: false,
      autoMidiScan: false,
      paramInspector: true,
      cameraInput: false,
      mediaLayers: true,
      postFX: true,
      audioReactive: true,
    },
    recommendedPanels: ["monitor", "setlist", "layers", "params", "fx"],
    createDefaultPayload: () => ({
      layers: [],
    }),
  },
]

const registry = new Map()
for (const eng of BUILTIN_ENGINES) {
  registry.set(eng.id, eng)
}

export function registerEngine(def) {
  if (!def || typeof def.id !== "string" || !def.id.trim()) {
    throw new Error("Engine precisa de um id string válido")
  }
  const id = def.id.trim().toLowerCase()
  const normalized = {
    id,
    label: def.label || id.toUpperCase(),
    shortLabel: def.shortLabel || id.toUpperCase(),
    accent: def.accent || "blue",
    description: def.description || "",
    capabilities: {
      liveCode: false,
      nodePatcher: false,
      autoMidiScan: false,
      paramInspector: false,
      cameraInput: false,
      mediaLayers: true,
      postFX: true,
      audioReactive: true,
      ...(def.capabilities || {}),
    },
    recommendedPanels: Array.isArray(def.recommendedPanels)
      ? def.recommendedPanels
      : ["monitor", "setlist", "fx", "audio"],
    createDefaultPayload:
      typeof def.createDefaultPayload === "function" ? def.createDefaultPayload : () => ({}),
  }
  registry.set(id, normalized)
  return normalized
}

function getInternalEngine(type) {
  const key = String(type || "hydra").toLowerCase()
  return registry.get(key) || registry.get("hydra")
}

// Always returns a plain structuredClone-safe object (NEVER leaks functions like createDefaultPayload
// into BroadcastChannel.postMessage snapshots!)
export function getEngineMeta(type) {
  const { createDefaultPayload, ...meta } = getInternalEngine(type)
  return {
    ...meta,
    capabilities: { ...meta.capabilities },
    recommendedPanels: Array.isArray(meta.recommendedPanels) ? [...meta.recommendedPanels] : [],
  }
}

export function getEngineCapabilities(type) {
  return { ...getInternalEngine(type).capabilities }
}

export function listEngines() {
  return Array.from(registry.keys()).map(id => getEngineMeta(id))
}

export function createDefaultEnginePayload(type) {
  return getInternalEngine(type).createDefaultPayload()
}
