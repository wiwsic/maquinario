// ═══════════════════════════════════════════════════════════════════════════
// packages/engine/src/decks/deriva-runner.js
//
// Motor Generativo #5 do Maquinário: DERIVA v2
//   - Ping-Pong GPU (`stateA <-> stateB`) com `THREE.NearestFilter` (pixels 100%
//     nítidos mesmo após milhares de frames — zero borrão!).
//   - 14 Formas de Máscara (Quadrado, Triângulo, Redondo, Cubo 3D Multi-Borda,
//     Portal, 5 Portais, Anel/Halo, Cruz, Fenda Slit, Persiana, Estrela, Ilhas,
//     Tela Cheia, Só Pincel).
//   - 6 Perfis de Borda Universais (Cheio, Contorno, Dupla Borda, Tracejado,
//     Serrilhado, Borda Suave) + espessura contínua (`borderWidth`).
//   - 7 Modos de Derivação Direcional por Borda (`edgeDrift`: Uniforme, Radial,
//     Implosão, Tangencial, Cubo 3-Eixos, Split 4-Bordas, Borda ⊥ Miolo) + `edgeForce`.
//   - Sistema de Fontes Multi-Slot (`sourceSlots[]` + `activeSlotId`):
//     Abaixo (camadas inferiores), Vídeo, GIF animado, Imagem, Câmera UVC,
//     Texto ao vivo e Geradores Internos — com troca instantânea sem limpar o rastro!
//   - 25 parâmetros contínuos no `SignalBus` → Modulação Áudio/BPM/LFO/ML,
//     MIDI Learn (`+CC`), XY Morph Pad e Cues nativos.
// ═══════════════════════════════════════════════════════════════════════════
import * as THREE from "three"
import {
  createDerivaPersonaEngine,
  PERSONA_STYLES,
  PERSONA_BODY_TYPES,
  PERSONA_MOVE_MODES,
} from "../core/deriva-persona-engine.js"

export { PERSONA_STYLES, PERSONA_BODY_TYPES, PERSONA_MOVE_MODES }

const DERIVA_QUAD_VS = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`

export const DERIVA_MODES = [
  { id: 0, key: "sort",     label: "ASDF Pixel Sort", short: "Pixel Sort", desc: "Ordenação GPU Odd-Even por luminância (Kim Asendorf)." },
  { id: 1, key: "melt",     label: "Derretimento",    short: "Melt",       desc: "Pixels claros e escuros escorrem em velocidades opostas." },
  { id: 2, key: "monogrid", label: "Monogrid Faixas", short: "Monogrid",   desc: "Faixas horizontais/verticais deslizam carregando a matéria." },
  { id: 3, key: "chaos",    label: "CHAOS Órbita",    short: "CHAOS",      desc: "Modulação harmônica + scroll + zoom + rotação contínua." },
  { id: 4, key: "sand",     label: "Areia & Erosão",  short: "Areia",      desc: "Bordas se desmancham em cascatas granulares de pixels." },
  { id: 5, key: "curl",     label: "Fluxo Curl",      short: "Curl",       desc: "Redemoinhos contínuos arrastam os pixels sem borrá-los." },
]

export const DERIVA_MORPH_SHAPES = [
  { id: 0, key: "wiw",      label: "W-Monólito" },
  { id: 1, key: "star",     label: "Estrela 8×" },
  { id: 2, key: "hex",      label: "Hexágono" },
  { id: 3, key: "cross",    label: "Cruz" },
  { id: 4, key: "triangle", label: "Triângulo" },
]

function sampleClosedPoly(pts, count = 60) {
  const out = []
  for (let i = 0; i < count; i++) {
    const u = (i / count) * pts.length
    const idx = Math.floor(u) % pts.length
    const nxt = (idx + 1) % pts.length
    const f = u - Math.floor(u)
    out.push([
      pts[idx][0] + (pts[nxt][0] - pts[idx][0]) * f,
      pts[idx][1] + (pts[nxt][1] - pts[idx][1]) * f,
    ])
  }
  return out
}

const MORPH_GEOMS = [
  sampleClosedPoly([[-0.85,-0.55],[-0.55,-0.55],[-0.55,0.22],[-0.15,0.22],[-0.15,-0.15],[0.15,-0.15],[0.15,0.22],[0.55,0.22],[0.55,-0.55],[0.85,-0.55],[0.85,0.58],[-0.85,0.58]]),
  sampleClosedPoly(Array.from({ length: 16 }, (_, i) => {
    const a = (i / 16) * Math.PI * 2 - Math.PI / 2
    const r = i % 2 === 0 ? 0.88 : 0.36
    return [Math.cos(a) * r, Math.sin(a) * r]
  })),
  sampleClosedPoly(Array.from({ length: 6 }, (_, i) => {
    const a = (i / 6) * Math.PI * 2 - Math.PI / 6
    return [Math.cos(a) * 0.82, Math.sin(a) * 0.82]
  })),
  sampleClosedPoly([[-0.24,-0.84],[0.24,-0.84],[0.24,-0.24],[0.84,-0.24],[0.84,0.24],[0.24,0.24],[0.24,0.84],[-0.24,0.84],[-0.24,0.24],[-0.84,0.24],[-0.84,-0.24],[-0.24,-0.24]]),
  sampleClosedPoly([[0,-0.88],[0.84,0.68],[-0.84,0.68]]),
]

export const DERIVA_MASKS = [
  { id: 15, key: "persona",   label: "Persona · Corpos", desc: "Corpos e esqueletos biomecânicos com saltos, colisões, acoplamentos e mutações." },
  { id: 16, key: "morph",     label: "MorphSVG · Formas", desc: "Morfagem vetorial contínua entre 5 geometrias sincronizada com o beat." },
  { id: 14, key: "gif-alpha", label: "GIF Alpha",           desc: "Máscara viva por transparência de GIF sem fundo (curadoria ou upload)." },
  { id: 10, key: "square",    label: "Quadrado",    desc: "Moldura/bloco quadrado com 4 bordas ortogonais precisas." },
  { id: 11, key: "triangle",  label: "Triângulo",   desc: "Triângulo equilátero com 3 arestas de corte nítidas." },
  { id: 12, key: "circle",    label: "Redondo",     desc: "Disco/anel circular puro com normal radial 360°." },
  { id: 13, key: "cube",      label: "Cubo 3D",     desc: "Cubo isométrico 3D com 3 faces e arestas Y-rib independentes." },
  { id: 1,  key: "portal",    label: "Portal",      desc: "Polígono parametrizável de N lados (DNA CHAOS)." },
  { id: 2,  key: "portals",   label: "5 Portais",   desc: "5 janelas orbitando ao redor da âncora." },
  { id: 6,  key: "ring",      label: "Anel / Halo", desc: "Borda oca — pixels escorrem para dentro e para fora." },
  { id: 7,  key: "cross",     label: "Cruz / Mira", desc: "Duas faixas perpendiculares rotacionáveis." },
  { id: 3,  key: "slit",      label: "Fenda Slit",  desc: "Fenda varredora que imprime fitas ao cruzar o canvas." },
  { id: 8,  key: "blinds",    label: "Persiana",    desc: "Múltiplas fendas paralelas que semeiam colunas inteiras." },
  { id: 9,  key: "star",      label: "Estrela",     desc: "Estrela geométrica de N pontas com bordas radiais." },
  { id: 4,  key: "islands",   label: "Ilhas Ruído", desc: "Ilhas celulares pixeladas brotando em manchas." },
  { id: 0,  key: "full",      label: "Tela Cheia",  desc: "Semeia toda a imagem e desloca o quadro inteiro." },
  { id: 5,  key: "manual",    label: "Só Pincel",   desc: "Sem auto-carimbo — pinte com o mouse ou evolua os pixels." },
]

export const DERIVA_GIF_MASK_CATS = [
  { id: "all",      label: "Todos (20)" },
  { id: "3d",       label: "3D & Arq." },
  { id: "opart",    label: "Op-Art" },
  { id: "bio",      label: "Corpo & Bio" },
  { id: "hardware", label: "Hardware & WiW" },
  { id: "pixel",    label: "Pixel & Som" },
]

export const DERIVA_CURATED_GIF_MASKS = [
  // 01 · Sólidos 3D & Arquitetura
  { id: "01-cubo-wireframe",  cat: "3d",       name: "Cubo 3D Rotativo",       src: "/masks/gifs/01-cubo-wireframe.gif",  desc: "Wireframe 3D em rotação com núcleo contra-rotativo (12 arestas vivas)." },
  { id: "02-octaedro-cristal",cat: "3d",       name: "Octaedro Cristalino",    src: "/masks/gifs/02-octaedro-cristal.gif",desc: "Sólido facetado girando em perspectiva com recorte limpo." },
  { id: "03-toroide-aneis",   cat: "3d",       name: "Toroide 3D (Whitney)",   src: "/masks/gifs/03-toroide-aneis.gif",   desc: "14 anéis orbitais 3D em volume toroidal cibernético." },
  { id: "04-escada-escher",   cat: "3d",       name: "Escada Isométrica",      src: "/masks/gifs/04-escada-escher.gif",   desc: "Degraus arquitetônicos subindo em loop infinito diagonal." },
  // 02 · Op-Art & Cinética
  { id: "05-espiral-cinetica",cat: "opart",    name: "Espiral Cinética",       src: "/masks/gifs/05-espiral-cinetica.gif",desc: "Espiral dupla rotativa para derivações radiais e vórtices." },
  { id: "06-ondas-radar",     cat: "opart",    name: "Ondas Concêntricas",     src: "/masks/gifs/06-ondas-radar.gif",     desc: "Anéis de radar expandindo continuamente a partir do centro." },
  { id: "07-iris-obturador",  cat: "opart",    name: "Íris Obturador 8×",      src: "/masks/gifs/07-iris-obturador.gif",  desc: "Diafragma mecânico de 8 lâminas abrindo e fechando." },
  { id: "08-tunel-quadrado",  cat: "opart",    name: "Túnel Perspectiva",      src: "/masks/gifs/08-tunel-quadrado.gif",  desc: "Molduras quadradas giratórias avançando em túnel infinito." },
  // 03 · Corpo, Olhar & Bio
  { id: "09-olho-cinetico",   cat: "bio",      name: "Olho Cinético (Piscar)", src: "/masks/gifs/09-olho-cinetico.gif",   desc: "Olho gráfico com pupila vazada (transparente) olhando e piscando." },
  { id: "10-mao-aberta",      cat: "bio",      name: "Mão / Palma Brutal",     src: "/masks/gifs/10-mao-aberta.gif",      desc: "Silhueta de palma aberta pulsando e articulando os 5 dedos." },
  { id: "11-medusa-bio",      cat: "bio",      name: "Medusa / Tentáculos",    src: "/masks/gifs/11-medusa-bio.gif",      desc: "Campânula orgânica com 7 tentáculos senoidais (ideal p/ Melt & Curl)." },
  { id: "12-dupla-helice",    cat: "bio",      name: "Dupla Hélice (DNA)",     src: "/masks/gifs/12-dupla-helice.gif",    desc: "Fitas helicoidais 3D cruzando com degraus horizontais." },
  // 04 · Brutalismo, Hardware & WiW
  { id: "13-wiw-maquinario",  cat: "hardware", name: "Monograma WiW / M",      src: "/masks/gifs/13-wiw-maquinario.gif",  desc: "Marca Maquinário (WiW invertido) com cantoneiras e varredura." },
  { id: "14-mira-tatica",     cat: "hardware", name: "Mira Tática HUD",        src: "/masks/gifs/14-mira-tatica.gif",     desc: "Retículo rotativo com anéis tracejados contra-rotativos." },
  { id: "15-raio-descarga",   cat: "hardware", name: "Raio / Descarga",        src: "/masks/gifs/15-raio-descarga.gif",   desc: "Descarga elétrica brutalista com faíscas laterais." },
  { id: "16-engrenagem-12",   cat: "hardware", name: "Engrenagem 12 Dentes",   src: "/masks/gifs/16-engrenagem-12.gif",   desc: "Roda dentada mecânica com furos internos vazados." },
  // 05 · Pixel, Som & Morfose
  { id: "17-barras-codigo",   cat: "pixel",    name: "Código de Barras",       src: "/masks/gifs/17-barras-codigo.gif",   desc: "Colunas editoriais deslizantes (combustível puro p/ Pixel Sort)." },
  { id: "18-cascata-pixels",  cat: "pixel",    name: "Cascata de Blocos",      src: "/masks/gifs/18-cascata-pixels.gif",  desc: "Matriz de blocos quadrados caindo em degraus (Asendorf)." },
  { id: "19-espectro-audio",  cat: "pixel",    name: "Espectro Equalizador",   src: "/masks/gifs/19-espectro-audio.gif",  desc: "9 barras simétricas de espectro com picos flutuantes." },
  { id: "20-estrela-morfose", cat: "pixel",    name: "Estrela Morfose 3→8",    src: "/masks/gifs/20-estrela-morfose.gif", desc: "Estrela vazada metamorfoseando de 3 a 8 pontas continuamente." },
]

export const DERIVA_BORDER_MODES = [
  { id: 0, key: "solid",     label: "Cheio",      desc: "Interior preenchido + borda limpa." },
  { id: 1, key: "outline",   label: "Contorno",   desc: "Apenas a borda carimba pixels — interior vazado." },
  { id: 2, key: "double",    label: "Dupla Borda",desc: "Dois contornos concêntricos geram onda dupla." },
  { id: 3, key: "dashed",    label: "Tracejado",  desc: "Segmentos animados girando pelo perímetro." },
  { id: 4, key: "serrated",  label: "Serrilhado", desc: "Borda denteada que rasga pixels em faixas." },
  { id: 5, key: "feathered", label: "Suave",      desc: "Gradiente contínuo a partir da borda." },
]

export const DERIVA_EDGE_DRIFTS = [
  { id: 0, key: "uniform",   label: "Uniforme",     desc: "Todas as bordas derivam no ângulo global." },
  { id: 1, key: "radial",    label: "Radial (Fora)",desc: "Cada borda empurra pixels para fora do centro." },
  { id: 2, key: "implode",   label: "Implosão",     desc: "Bordas sugam pixels em direção ao centro." },
  { id: 3, key: "tangent",   label: "Tangencial",   desc: "Bordas cisalham em vórtice ao redor da forma." },
  { id: 4, key: "cube3",     label: "Cubo 3-Eixos", desc: "3 faces/bordas em 90°, 210° e 330° simultâneos." },
  { id: 5, key: "split4",    label: "Split 4-Bordas",desc: "Norte ↑, Sul ↓, Leste → e Oeste ← independentes." },
  { id: 6, key: "ortho",     label: "Borda ⊥ Miolo",desc: "Borda deriva a +90° do restante do canvas." },
]

export const DERIVA_MASK_PATHS = [
  { id: 0, key: "orbit",   label: "Órbita",     desc: "Trajetória Lissajous suave ao redor de X/Y." },
  { id: 1, key: "fixed",   label: "Fixo X/Y",   desc: "Ancorado na posição X/Y (ideal p/ mover com mouse)." },
  { id: 2, key: "sweep-h", label: "Varre H",    desc: "Varredura horizontal contínua." },
  { id: 3, key: "sweep-v", label: "Varre V",    desc: "Varredura vertical contínua." },
  { id: 4, key: "spiral",  label: "Espiral",    desc: "Abre e fecha em espiral ao redor da âncora." },
  { id: 5, key: "drift",   label: "Errático",   desc: "Deriva orgânica contínua." },
]

export const DERIVA_SEEDS = [
  { id: "below",     label: "Abaixo",    desc: "Captura ao vivo das camadas abaixo no Layer Tree." },
  { id: "chaos",     label: "CHAOS",     desc: "Osciladores cromáticos vivos de alto contraste." },
  { id: "editorial", label: "Editorial", desc: "Horizonte gráfico com colunas e disco luminoso." },
  { id: "brutalist", label: "Brutal",    desc: "Grade geométrica modular de alto contraste." },
  { id: "typo",      label: "Tipo",      desc: "Cartaz tipográfico DERIVA para derreter letras." },
  { id: "rings",     label: "Anéis",     desc: "Círculos concêntricos ouro/carmim." },
  { id: "camera",    label: "Câmera",    desc: "Feed ao vivo da câmera conectada." },
]

export const DERIVA_SLOT_KINDS = [
  "below", "chaos", "editorial", "brutalist", "typo", "rings", "camera", "video", "gif", "image", "text",
]

export const DERIVA_WRAP_MODES = [
  { id: 0, label: "Wrap" },
  { id: 1, label: "Espelho" },
  { id: 2, label: "Preto" },
]

export const DERIVA_MOUSE_MODES = [
  { id: 0, key: "push",   label: "Empurrar",      desc: "Botão esquerdo empurra pixels · Dir./Alt move máscara." },
  { id: 1, key: "stamp",  label: "Carimbar",      desc: "Botão esquerdo pinta matéria da fonte ativa." },
  { id: 2, key: "return", label: "Retorno",       desc: "Botão esquerdo puxa pixels de volta à origem." },
  { id: 3, key: "erase",  label: "Apagar",        desc: "Botão esquerdo escava vazio." },
  { id: 4, key: "mask",   label: "Mover Máscara", desc: "Arraste para posicionar a máscara · Scroll muda abertura." },
]

export const DERIVA_TINT_MODES = [
  { id: 0, key: "orig",    label: "Original",  desc: "Mantém as cores originais da fonte." },
  { id: 1, key: "tint",    label: "Tingir",    desc: "Coloriza toda a derivação com a cor RGB escolhida." },
  { id: 2, key: "duotone", label: "Duotone",   desc: "Mapeia sombras (fundo) e luzes (cor RGB)." },
  { id: 3, key: "trail",   label: "Só Rastro", desc: "Pixels nascem originais e viram sua cor RGB conforme derivam." },
]

export const DERIVA_PRESETS = [
  {
    id: "persona-walk",
    label: "Persona · Corpos",
    config: {
      seed: "chaos", maskType: 15, maskBorderMode: 0, edgeDrift: 1, maskPath: 1, mode: 0, wrapMode: 0,
      showMask: false, frozen: false, mouseMode: 0, tintMode: 0,
      personaStyle: "hybrid", personaBody: "auto", personaMove: "autonomous",
      personaCount: 2, personaSpeed: 1.0, personaMutation: 0.25, personaInteract: true, personaAutoCycle: true,
    },
    params: {
      speed: 1.05, maskSize: 0.34, borderWidth: 0.022, edgeForce: 0.72, maskSides: 32, maskPix: 0.0, maskMove: 0.0, maskX: 0, maskY: 0, maskRot: 0, inject: 0.96,
      strength: 0.82, steps: 9, angleDeg: 90, threshMin: 0.06, threshMax: 0.97, scaleDiv: 16,
      scrollX: 0.001, scrollY: -0.0015, zoom: 1.002, rotate: 0, returnAmt: 0, decay: 0.004,
      mouseRadius: 0.18, tintAmt: 0.0,
    },
  },
  {
    id: "chaos-portal",
    label: "Portal · Sort",
    config: { seed: "chaos", maskType: 1, maskBorderMode: 0, edgeDrift: 0, maskPath: 0, mode: 0, wrapMode: 0, showMask: false, frozen: false, mouseMode: 0, tintMode: 0 },
    params: {
      speed: 1.0, maskSize: 0.22, borderWidth: 0.035, edgeForce: 0.85, maskSides: 32, maskPix: 0.58, maskMove: 0.45, maskX: 0, maskY: 0, maskRot: 0, inject: 0.92,
      strength: 0.80, steps: 9, angleDeg: 90, threshMin: 0.08, threshMax: 0.96, scaleDiv: 16,
      scrollX: 0.002, scrollY: -0.0025, zoom: 1.005, rotate: 0.003, returnAmt: 0, decay: 0,
      mouseRadius: 0.18, tintAmt: 0.0,
    },
  },
  {
    id: "gif-alpha-cube",
    label: "GIF Alpha · Cubo 3D",
    config: {
      seed: "chaos", maskType: 14, maskBorderMode: 0, edgeDrift: 1, maskPath: 1, mode: 0, wrapMode: 0,
      showMask: false, frozen: false, mouseMode: 0, tintMode: 0,
      gifMaskSrc: "/masks/gifs/01-cubo-wireframe.gif", gifMaskName: "Cubo 3D Rotativo",
      gifMaskInvert: false, gifMaskUseColor: false, gifMaskSpeed: 1.0,
    },
    params: {
      speed: 1.1, maskSize: 0.34, borderWidth: 0.028, edgeForce: 0.85, maskSides: 32, maskPix: 0.0, maskMove: 0.25, maskX: 0, maskY: 0, maskRot: 0, inject: 0.96,
      strength: 0.84, steps: 9, angleDeg: 90, threshMin: 0.06, threshMax: 0.97, scaleDiv: 16,
      scrollX: 0, scrollY: 0, zoom: 1.003, rotate: 0.001, returnAmt: 0, decay: 0,
      mouseRadius: 0.18, tintAmt: 0.0,
    },
  },
  {
    id: "cube-3axis",
    label: "Cubo 3D · 3 Eixos",
    config: { seed: "chaos", maskType: 13, maskBorderMode: 1, edgeDrift: 4, maskPath: 0, mode: 0, wrapMode: 0, showMask: false, frozen: false, mouseMode: 0, tintMode: 0 },
    params: {
      speed: 1.15, maskSize: 0.30, borderWidth: 0.028, edgeForce: 1.0, maskSides: 6, maskPix: 0.22, maskMove: 0.35, maskX: 0, maskY: 0, maskRot: 0, inject: 0.96,
      strength: 0.88, steps: 10, angleDeg: 90, threshMin: 0.06, threshMax: 0.97, scaleDiv: 16,
      scrollX: 0, scrollY: 0, zoom: 1.003, rotate: 0.001, returnAmt: 0, decay: 0,
      mouseRadius: 0.18, tintAmt: 0.0,
    },
  },
  {
    id: "square-split4",
    label: "Quadrado · 4 Bordas",
    config: { seed: "brutalist", maskType: 10, maskBorderMode: 2, edgeDrift: 5, maskPath: 1, mode: 1, wrapMode: 0, showMask: false, frozen: false, mouseMode: 4, tintMode: 0 },
    params: {
      speed: 1.1, maskSize: 0.28, borderWidth: 0.024, edgeForce: 1.0, maskSides: 4, maskPix: 0.18, maskMove: 0.3, maskX: 0, maskY: 0, maskRot: 0, inject: 0.95,
      strength: 0.84, steps: 7, angleDeg: 0, threshMin: 0.05, threshMax: 0.97, scaleDiv: 18,
      scrollX: 0, scrollY: 0, zoom: 1.002, rotate: 0, returnAmt: 0, decay: 0,
      mouseRadius: 0.18, tintAmt: 0.0,
    },
  },
  {
    id: "triangle-radial",
    label: "Triângulo · Radial",
    config: { seed: "editorial", maskType: 11, maskBorderMode: 3, edgeDrift: 1, maskPath: 4, mode: 3, wrapMode: 1, showMask: false, frozen: false, mouseMode: 0, tintMode: 0 },
    params: {
      speed: 1.15, maskSize: 0.30, borderWidth: 0.032, edgeForce: 0.92, maskSides: 3, maskPix: 0.25, maskMove: 0.48, maskX: 0, maskY: 0, maskRot: 15, inject: 0.94,
      strength: 0.78, steps: 6, angleDeg: 90, threshMin: 0.06, threshMax: 0.96, scaleDiv: 16,
      scrollX: 0, scrollY: 0, zoom: 1.005, rotate: 0.002, returnAmt: 0, decay: 0,
      mouseRadius: 0.18, tintAmt: 0.0,
    },
  },
  {
    id: "below-portal",
    label: "Abaixo · Sort",
    config: { seed: "below", maskType: 1, maskBorderMode: 0, edgeDrift: 0, maskPath: 0, mode: 0, wrapMode: 0, showMask: false, frozen: false, mouseMode: 0, tintMode: 0 },
    params: {
      speed: 1.0, maskSize: 0.26, borderWidth: 0.035, edgeForce: 0.85, maskSides: 32, maskPix: 0.52, maskMove: 0.40, maskX: 0, maskY: 0, maskRot: 0, inject: 0.95,
      strength: 0.82, steps: 8, angleDeg: 90, threshMin: 0.06, threshMax: 0.96, scaleDiv: 16,
      scrollX: 0.0015, scrollY: -0.002, zoom: 1.004, rotate: 0.002, returnAmt: 0, decay: 0,
      mouseRadius: 0.18, tintAmt: 0.0,
    },
  },
  {
    id: "chaos-5layers",
    label: "5 Portais · Espiral",
    config: { seed: "chaos", maskType: 2, maskBorderMode: 0, edgeDrift: 3, maskPath: 0, mode: 3, wrapMode: 0, showMask: false, frozen: false, mouseMode: 0, tintMode: 0 },
    params: {
      speed: 1.15, maskSize: 0.24, borderWidth: 0.03, edgeForce: 0.65, maskSides: 32, maskPix: 0.65, maskMove: 0.72, maskX: 0, maskY: 0, maskRot: 0, inject: 0.95,
      strength: 0.55, steps: 4, angleDeg: 45, threshMin: 0.08, threshMax: 0.96, scaleDiv: 16,
      scrollX: 0.0015, scrollY: 0.0015, zoom: 1.006, rotate: 0.005, returnAmt: 0, decay: 0,
      mouseRadius: 0.18, tintAmt: 0.0,
    },
  },
  {
    id: "halo-melt",
    label: "Anel · Melt",
    config: { seed: "editorial", maskType: 12, maskBorderMode: 1, edgeDrift: 1, maskPath: 4, mode: 1, wrapMode: 0, showMask: false, frozen: false, mouseMode: 0, tintMode: 0 },
    params: {
      speed: 1.2, maskSize: 0.28, borderWidth: 0.036, edgeForce: 0.9, maskSides: 32, maskPix: 0.30, maskMove: 0.50, maskX: 0, maskY: 0, maskRot: 0, inject: 0.94,
      strength: 0.82, steps: 6, angleDeg: 90, threshMin: 0.06, threshMax: 0.96, scaleDiv: 14,
      scrollX: 0, scrollY: -0.0015, zoom: 1.004, rotate: 0.002, returnAmt: 0, decay: 0,
      mouseRadius: 0.18, tintAmt: 0.0,
    },
  },
  {
    id: "asendorf-full",
    label: "Asendorf Cheio",
    config: { seed: "typo", maskType: 0, maskBorderMode: 0, edgeDrift: 0, maskPath: 1, mode: 0, wrapMode: 0, showMask: false, frozen: false, mouseMode: 0, tintMode: 0 },
    params: {
      speed: 1.4, maskSize: 0.22, borderWidth: 0.03, edgeForce: 0.0, maskSides: 32, maskPix: 0.20, maskMove: 0.20, maskX: 0, maskY: 0, maskRot: 0, inject: 0.06,
      strength: 0.88, steps: 12, angleDeg: 90, threshMin: 0.14, threshMax: 0.92, scaleDiv: 16,
      scrollX: 0, scrollY: 0, zoom: 1.0, rotate: 0, returnAmt: 0, decay: 0,
      mouseRadius: 0.18, tintAmt: 0.0,
    },
  },
]

let _slotSeq = 0
export function makeDerivaSlotId(prefix = "slot") {
  _slotSeq = (_slotSeq + 1) % 1_000_000
  return `${prefix}-${Date.now().toString(36)}-${_slotSeq.toString(36)}-${Math.random().toString(36).slice(2, 5)}`
}

export function normalizeDerivaSlot(raw = {}, idx = 0) {
  const s = raw && typeof raw === "object" ? raw : {}
  const kind = DERIVA_SLOT_KINDS.includes(s.kind) ? s.kind : "chaos"
  const seedInfo = DERIVA_SEEDS.find(x => x.id === kind)
  const fallbackName = seedInfo
    ? seedInfo.label
    : kind === "text"
      ? (String(s.text || "DERIVA").slice(0, 18) || "Texto")
      : (s.src ? decodeURIComponent(String(s.src).split("/").pop().split("?")[0]).slice(0, 24) : `${kind.toUpperCase()} ${idx + 1}`)
  return {
    id: typeof s.id === "string" && s.id.trim() ? s.id.trim() : makeDerivaSlotId(kind),
    kind,
    name: String(s.name || fallbackName).trim() || fallbackName,
    src: typeof s.src === "string" ? s.src.trim() : "",
    text: typeof s.text === "string" ? s.text : (kind === "text" ? "DERIVA" : ""),
    textColor: normalizeHex(s.textColor, "#ede7dc"),
    bgColor: normalizeHex(s.bgColor, "#0e0d0c"),
    font: typeof s.font === "string" && s.font ? s.font : "IBM Plex Mono, monospace",
  }
}

export function makeDefaultSourceSlots(initialSeed = "chaos") {
  const slots = [
    normalizeDerivaSlot({ id: "slot-below", kind: "below", name: "Camadas Abaixo" }, 0),
    normalizeDerivaSlot({ id: "slot-chaos", kind: "chaos", name: "CHAOS" }, 1),
    normalizeDerivaSlot({ id: "slot-typo",  kind: "text",  name: "Texto · DERIVA", text: "DERIVA", textColor: "#ede7dc", bgColor: "#0e0d0c" }, 2),
  ]
  if (initialSeed && initialSeed !== "below" && initialSeed !== "chaos" && DERIVA_SLOT_KINDS.includes(initialSeed)) {
    const info = DERIVA_SEEDS.find(x => x.id === initialSeed)
    slots.push(normalizeDerivaSlot({ id: `slot-${initialSeed}`, kind: initialSeed, name: info ? info.label : initialSeed.toUpperCase() }, 3))
  }
  return slots
}

export const DERIVA_EXTRA_MASK_KINDS = [
  { id: "rect",     label: "Retângulo" },
  { id: "square",   label: "Quadrado" },
  { id: "circle",   label: "Redondo" },
  { id: "triangle", label: "Triângulo" },
  { id: "cube",     label: "Cubo 3D" },
  { id: "ring",     label: "Anel" },
  { id: "cross",    label: "Cruz" },
  { id: "star",     label: "Estrela" },
  { id: "gif",      label: "GIF Alpha" },
  { id: "persona",  label: "Persona · Corpos" },
]

const VALID_EXTRA_KINDS = new Set(DERIVA_EXTRA_MASK_KINDS.map(k => k.id))
const VALID_PERSONA_STYLES = new Set(["hybrid", "skeleton", "silhouette"])
const VALID_PERSONA_BODIES = new Set(["auto", "human", "longlimb", "quadruped", "multiarm", "colossus", "mutant"])
const VALID_PERSONA_MOVES  = new Set(["autonomous", "walk", "run", "jump", "dance"])

let _extraMaskSeq = 0
export function makeExtraMaskId(kind = "rect") {
  _extraMaskSeq = (_extraMaskSeq + 1) % 1_000_000
  return `xm-${kind}-${Date.now().toString(36)}-${_extraMaskSeq.toString(36)}`
}

export function normalizeExtraMask(raw = {}, idx = 0) {
  const m = raw && typeof raw === "object" ? raw : {}
  const kind = VALID_EXTRA_KINDS.has(m.kind) ? m.kind : "rect"
  const kindInfo = DERIVA_EXTRA_MASK_KINDS.find(k => k.id === kind)
  const op = m.op === "subtract" ? "subtract" : "add"
  const x = Number.isFinite(Number(m.x)) ? Math.max(-0.5, Math.min(0.5, Number(m.x))) : ((idx % 3) - 1) * 0.22
  const y = Number.isFinite(Number(m.y)) ? Math.max(-0.5, Math.min(0.5, Number(m.y))) : 0
  const size = Number.isFinite(Number(m.size)) ? Math.max(0.04, Math.min(0.95, Number(m.size))) : (kind === "persona" ? 0.55 : 0.24)
  const aspect = Number.isFinite(Number(m.aspect)) ? Math.max(0.2, Math.min(4.0, Number(m.aspect))) : (kind === "rect" ? 1.75 : 1.0)
  const rot = Number.isFinite(Number(m.rot)) ? Math.max(-180, Math.min(180, Number(m.rot))) : 0
  const borderMode = Number.isFinite(Number(m.borderMode)) ? Math.max(0, Math.min(5, Math.round(Number(m.borderMode)))) : 0
  const gifSrc = typeof m.gifSrc === "string" && m.gifSrc.trim() ? m.gifSrc.trim() : "/masks/gifs/01-cubo-wireframe.gif"
  const personaStyle = VALID_PERSONA_STYLES.has(m.personaStyle) ? m.personaStyle : "hybrid"
  const personaBody = VALID_PERSONA_BODIES.has(m.personaBody) ? m.personaBody : "auto"
  const personaMove = VALID_PERSONA_MOVES.has(m.personaMove) ? m.personaMove : "autonomous"
  const personaCount = Number.isFinite(Number(m.personaCount)) ? Math.max(1, Math.min(4, Math.round(Number(m.personaCount)))) : 1
  const personaSpeed = Number.isFinite(Number(m.personaSpeed)) ? Math.max(0.2, Math.min(2.5, Number(m.personaSpeed))) : 1.0
  const personaMutation = Number.isFinite(Number(m.personaMutation)) ? Math.max(0, Math.min(1, Number(m.personaMutation))) : 0.2
  const defaultName = kindInfo ? `${kindInfo.label} ${idx + 1}` : `Máscara ${idx + 1}`
  return {
    id: typeof m.id === "string" && m.id.trim() ? m.id.trim() : makeExtraMaskId(kind),
    enabled: m.enabled !== false,
    op,
    kind,
    name: String(m.name || defaultName).trim() || defaultName,
    x,
    y,
    size,
    aspect,
    rot,
    borderMode,
    gifSrc,
    personaStyle,
    personaBody,
    personaMove,
    personaCount,
    personaSpeed,
    personaMutation,
    animate: Boolean(m.animate),
  }
}

export const DEFAULT_DERIVA_CONFIG = {
  preset: "chaos-portal",
  seed: "chaos",
  maskType: 1,           // 0..15 (10=Quadrado, 11=Triângulo, 12=Redondo, 13=Cubo 3D, 14=GIF Alpha, 15=Persona Esqueleto)
  maskBorderMode: 0,     // 0=Cheio, 1=Contorno, 2=Dupla Borda, 3=Tracejado, 4=Serrilhado, 5=Suave
  edgeDrift: 0,          // 0=Uniforme, 1=Radial, 2=Implosão, 3=Tangencial, 4=Cubo 3-Eixos, 5=Split 4-Bordas, 6=Borda ⊥ Miolo
  maskPath: 0,           // 0=Órbita, 1=Fixo X/Y, 2=Varre H, 3=Varre V, 4=Espiral, 5=Errático
  maskStatic: false,     // true = trava 100% movimento, pulsação e deformação da máscara!
  mode: 0,
  wrapMode: 0,
  showMask: false,
  frozen: false,
  mouseMode: 0,          // 0=Empurrar, 1=Carimbar, 2=Retorno Local, 3=Apagar, 4=Mover Máscara
  tintMode: 0,           // 0=Original, 1=Tingir RGB, 2=Duotone, 3=Só Rastro
  tintColor: "#dfb06a",
  tintBg: "#12100e",
  gifMaskSrc: "/masks/gifs/01-cubo-wireframe.gif",
  gifMaskName: "Cubo 3D Rotativo",
  gifMaskInvert: false,
  gifMaskUseColor: false,
  gifMaskSpeed: 1.0,
  personaStyle: "hybrid",
  personaBody: "auto",
  personaMove: "autonomous",
  personaCount: 1,
  personaSpeed: 1.0,
  personaMutation: 0.2,
  personaInteract: true,
  personaAutoCycle: true,
  morphShape: 0,
  morphAutoBeat: true,
  morphSpeed: 1.0,
  extraMasks: [],
  activeSlotId: "slot-chaos",
  sourceSlots: makeDefaultSourceSlots("chaos"),
}

export const DERIVA_PARAM_DEFS = [
  { name: "speed",       group: "drift",  label: "Velocidade Deriva",    min: 0.0,    max: 4.0,   step: 0.02,   value: 1.0    },
  { name: "strength",    group: "drift",  label: "Força Desloc.",        min: 0.0,    max: 1.0,   step: 0.01,   value: 0.80   },
  { name: "steps",       group: "drift",  label: "Passadas / Frame",     min: 1,      max: 24,    step: 1,      value: 9      },
  { name: "angleDeg",    group: "drift",  label: "Ângulo (°)",           min: -180,   max: 180,   step: 1,      value: 90     },
  { name: "threshMin",   group: "drift",  label: "Limiar Mínimo",        min: 0.0,    max: 0.9,   step: 0.01,   value: 0.08   },
  { name: "threshMax",   group: "drift",  label: "Limiar Máximo",        min: 0.1,    max: 1.0,   step: 0.01,   value: 0.96   },
  { name: "scaleDiv",    group: "drift",  label: "Escala / Faixas",      min: 2,      max: 48,    step: 1,      value: 16     },
  { name: "maskSize",    group: "mask",   label: "Máscara · Abertura",   min: 0.02,   max: 0.85,  step: 0.01,   value: 0.22   },
  { name: "borderWidth", group: "mask",   label: "Borda · Espessura",    min: 0.006,  max: 0.16,  step: 0.002,  value: 0.035  },
  { name: "edgeForce",   group: "mask",   label: "Borda · Força Dir.",   min: 0.0,    max: 1.0,   step: 0.02,   value: 0.85   },
  { name: "maskX",       group: "mask",   label: "Máscara · Pos X",      min: -0.5,   max: 0.5,   step: 0.01,   value: 0.0    },
  { name: "maskY",       group: "mask",   label: "Máscara · Pos Y",      min: -0.5,   max: 0.5,   step: 0.01,   value: 0.0    },
  { name: "maskRot",     group: "mask",   label: "Máscara · Rotação (°)",min: -180,   max: 180,   step: 1,      value: 0      },
  { name: "maskSides",   group: "mask",   label: "Máscara · Lados/Pts",  min: 3,      max: 32,    step: 1,      value: 32     },
  { name: "maskPix",     group: "mask",   label: "Máscara · Pixelate",   min: 0.0,    max: 1.0,   step: 0.02,   value: 0.58   },
  { name: "maskMove",    group: "mask",   label: "Máscara · Amplitude",  min: 0.0,    max: 1.0,   step: 0.02,   value: 0.45   },
  { name: "inject",      group: "mask",   label: "Máscara · Carimbo",    min: 0.0,    max: 1.0,   step: 0.02,   value: 0.92   },
  { name: "scrollX",     group: "global", label: "Global · Scroll X",    min: -0.02,  max: 0.02,  step: 0.0005, value: 0.002  },
  { name: "scrollY",     group: "global", label: "Global · Scroll Y",    min: -0.02,  max: 0.02,  step: 0.0005, value: -0.0025},
  { name: "zoom",        group: "global", label: "Global · Zoom",        min: 0.97,   max: 1.03,  step: 0.001,  value: 1.005  },
  { name: "rotate",      group: "global", label: "Global · Rotação",     min: -0.03,  max: 0.03,  step: 0.0005, value: 0.003  },
  { name: "returnAmt",   group: "memory", label: "Retorno Elástico",     min: 0.0,    max: 0.35,  step: 0.005,  value: 0.0    },
  { name: "decay",       group: "memory", label: "Decaimento Rastro",    min: 0.0,    max: 0.08,  step: 0.002,  value: 0.0    },
  { name: "mouseRadius", group: "mouse",  label: "Mouse · Raio Pincel",  min: 0.04,   max: 0.55,  step: 0.01,   value: 0.18   },
  { name: "tintAmt",     group: "color",  label: "Cor · Intensidade",    min: 0.0,    max: 1.0,   step: 0.02,   value: 0.0    },
]

// Shared GLSL SDF + Border Profile + Multi-Edge Directional Field Library
const MASK_GLSL_COMMON = /* glsl */ `
const float PI = 3.14159265359;
const float TAU = 6.28318530718;

float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
    mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x),
    f.y
  );
}

vec2 rot2(vec2 p, float a) {
  float c = cos(a), s = sin(a);
  return vec2(p.x * c - p.y * s, p.x * s + p.y * c);
}

vec2 evalMaskAnchor() {
  vec2 base = vec2(0.5 + uMaskPos.x, 0.5 + uMaskPos.y);
  if (uMaskStatic == 1 || uMaskPath == 1 || uMaskMove < 0.001) return base;
  if (uMaskPath == 0) {
    return base + vec2(sin(uTime * 0.85) * 0.24, cos(uTime * 0.63) * 0.20) * uMaskMove;
  }
  if (uMaskPath == 2) {
    return base + vec2(sin(uTime * 0.92) * 0.36, 0.0) * uMaskMove;
  }
  if (uMaskPath == 3) {
    return base + vec2(0.0, sin(uTime * 0.92) * 0.32) * uMaskMove;
  }
  if (uMaskPath == 4) {
    float r = (0.06 + 0.26 * (0.5 + 0.5 * sin(uTime * 0.45))) * uMaskMove;
    return base + vec2(cos(uTime * 1.15), sin(uTime * 1.15)) * r;
  }
  vec2 j = vec2(
    noise(vec2(uTime * 0.38, 1.7)) - 0.5,
    noise(vec2(3.1, uTime * 0.38)) - 0.5
  );
  return base + j * 0.68 * uMaskMove;
}

float maskBreath(float baseF, float amp, float freq) {
  if (uMaskStatic == 1 || uMaskPath == 1 || uMaskMove <= 0.005) return 1.0;
  return mix(1.0, baseF + amp * sin(uTime * freq), clamp(uMaskMove * 2.0, 0.0, 1.0));
}

vec2 applyChaosPix(vec2 p, vec2 uv, float pixAmt, float seedOff) {
  if (uMaskStatic == 1 || pixAmt <= 0.01) return p;
  float mt = (uMaskPath == 1 && uMaskMove <= 0.005) ? 0.0 : uTime;
  float cells = mix(96.0, 14.0, pixAmt);
  vec2 q = floor(uv * cells) / cells;
  float n1 = noise(q * 6.5 + vec2(mt * 0.45 + seedOff, -mt * 0.32));
  float n2 = noise(q * 6.5 + vec2(-mt * 0.38, mt * 0.51 + seedOff));
  return p + (vec2(n1, n2) - 0.5) * pixAmt * 0.42;
}

float polyDist(vec2 p, float sides) {
  float a = atan(p.y, p.x) + PI;
  float r = TAU / max(3.0, sides);
  return cos(floor(0.5 + a / r) * r - a) * length(p);
}

float sdBox(vec2 p, vec2 b) {
  vec2 d = abs(p) - b;
  return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0);
}

float sdEquilateralTriangle(vec2 p, float r) {
  const float k = 1.7320508;
  p.x = abs(p.x) - r;
  p.y = p.y + r / k;
  if (p.x + k * p.y > 0.0) p = vec2(p.x - k * p.y, -k * p.x - p.y) * 0.5;
  p.x -= clamp(p.x, -2.0 * r, 0.0);
  return -length(p) * sign(p.y);
}

float sdHexagon(vec2 p, float r) {
  const vec3 k = vec3(-0.8660254, 0.5, 0.57735027);
  p = abs(p);
  p -= 2.0 * min(dot(k.xy, p), 0.0) * k.xy;
  p -= vec2(clamp(p.x, -k.z * r, k.z * r), r);
  return length(p) * sign(p.y);
}

float sdSegment(vec2 p, vec2 a, vec2 b) {
  vec2 pa = p - a, ba = b - a;
  float h = clamp(dot(pa, ba) / max(0.00001, dot(ba, ba)), 0.0, 1.0);
  return length(pa - ba * h);
}

// Universal Border Profile (applied to ANY shape SDF: sdf < 0 inside, sdf == 0 border)
float applyBorderProfile(float sdf, vec2 p) {
  float bw = max(0.005, uBorderWidth);
  if (uBorderMode == 0) {
    return 1.0 - smoothstep(-0.007, 0.007, sdf);
  }
  if (uBorderMode == 1) {
    return 1.0 - smoothstep(bw - 0.005, bw + 0.005, abs(sdf));
  }
  if (uBorderMode == 2) {
    float b1 = 1.0 - smoothstep(bw * 0.55 - 0.004, bw * 0.55 + 0.004, abs(sdf));
    float b2 = 1.0 - smoothstep(bw * 0.45 - 0.004, bw * 0.45 + 0.004, abs(sdf + bw * 2.15));
    return max(b1, b2);
  }
  if (uBorderMode == 3) {
    float mt = (uMaskStatic == 1) ? 0.0 : uTime;
    float ring = 1.0 - smoothstep(bw - 0.005, bw + 0.005, abs(sdf));
    float dash = smoothstep(-0.06, 0.06, sin(atan(p.y, p.x) * 12.0 + mt * 3.0));
    return ring * dash;
  }
  if (uBorderMode == 4) {
    float mt = (uMaskStatic == 1) ? 0.0 : uTime;
    float saw = abs(fract(atan(p.y, p.x) * 2.54648 + mt * 0.25) - 0.5) * 2.0 - 0.5;
    float jSdf = sdf + saw * bw * 1.45;
    return 1.0 - smoothstep(bw * 0.8 - 0.005, bw * 0.8 + 0.005, abs(jSdf));
  }
  // 5: Soft feathered edge
  return 1.0 - smoothstep(-bw * 2.1, bw * 1.6, sdf);
}

float hydraShapeMask(vec2 uv, vec2 center, float radius, float sides, float pixAmt, float rotRad, float seedOff) {
  float asp = uRes.x / max(1.0, uRes.y);
  vec2 p = (uv - center) * vec2(asp, 1.0);
  p = rot2(p, rotRad);
  p = applyChaosPix(p, uv, pixAmt, seedOff);
  float sdf = polyDist(p, sides) - radius;
  return applyBorderProfile(sdf, p);
}

vec2 evalPrimaryMask(vec2 uv) {
  float mt = (uMaskStatic == 1) ? 0.0 : uTime;
  float pulse = (uMaskStatic == 1) ? 1.0 : (1.0 + uBeat * 0.55);
  float asp = uRes.x / max(1.0, uRes.y);
  vec2 ctr = evalMaskAnchor();

  if (uMaskType == 0) {
    return vec2(uInject * 0.12, 0.0);
  }
  if (uMaskType == 1) {
    float rad = max(0.015, uMaskSize * maskBreath(0.76, 0.28, 1.4) * pulse);
    return vec2(hydraShapeMask(uv, ctr, rad, uMaskSides, uMaskPix, uMaskRot, 0.0), 0.0);
  }
  if (uMaskType == 2) {
    float bestM = 0.0;
    float bestHue = 0.0;
    for (int i = 0; i < 5; i++) {
      float fi = float(i);
      float ang = mt * (0.35 + fi * 0.14) * (0.3 + uMaskMove) + fi * 1.2566 + uMaskRot;
      float orbit = (0.14 + fi * 0.065) * (0.35 + uMaskMove);
      vec2 pCtr = ctr + vec2(cos(ang) * orbit, sin(ang * 1.3) * orbit * 0.8);
      float rad = max(0.012, uMaskSize * (0.42 + 0.28 * sin(mt * (1.2 + fi * 0.4) + fi)) * pulse);
      float sides = (i == 4) ? 4.0 : uMaskSides;
      float m = hydraShapeMask(uv, pCtr, rad, sides, uMaskPix, uMaskRot, fi * 7.3);
      if (m > bestM) {
        bestM = m;
        bestHue = fi * 0.55;
      }
    }
    return vec2(bestM, bestHue);
  }
  if (uMaskType == 3) {
    float ang = uAngle + uMaskRot + PI * 0.5;
    vec2 dir = vec2(cos(ang), sin(ang));
    float proj = dot(uv - ctr, dir);
    float jitter = (uMaskStatic == 0 && uMaskPix > 0.01)
      ? (noise(floor(uv * mix(80.0, 16.0, uMaskPix)) * 0.25 + mt) - 0.5) * uMaskPix * 0.18
      : 0.0;
    float halfW = max(0.006, uMaskSize * 0.18 * pulse);
    float sdf = abs(proj + jitter) - halfW;
    return vec2(applyBorderProfile(sdf, (uv - ctr) * vec2(asp, 1.0)), 0.0);
  }
  if (uMaskType == 4) {
    float cells = mix(56.0, 10.0, uMaskPix);
    vec2 shifted = uv - (ctr - 0.5);
    vec2 q = floor(shifted * cells) / cells;
    float n = noise(q * (5.0 + uMaskSides * 0.25) + vec2(mt * (0.25 + uMaskMove * 0.8), -mt * 0.2));
    float cut = clamp(1.0 - uMaskSize * 1.05 * pulse, 0.12, 0.96);
    float sdf = cut - n;
    return vec2(applyBorderProfile(sdf, shifted), 0.0);
  }
  if (uMaskType == 6) {
    vec2 p = rot2((uv - ctr) * vec2(asp, 1.0), uMaskRot);
    p = applyChaosPix(p, uv, uMaskPix, 2.3);
    float rad = max(0.04, uMaskSize * maskBreath(0.82, 0.20, 1.25) * pulse);
    float d = polyDist(p, uMaskSides);
    float thick = max(0.010, max(uBorderWidth, rad * 0.20));
    float m = 1.0 - smoothstep(thick - 0.006, thick + 0.006, abs(d - rad));
    return vec2(m, 0.0);
  }
  if (uMaskType == 7) {
    vec2 p = rot2((uv - ctr) * vec2(asp, 1.0), uMaskRot + mt * 0.18 * uMaskMove);
    p = applyChaosPix(p, uv, uMaskPix, 4.1);
    float barW = max(0.012, uMaskSize * 0.22 * pulse);
    float armLen = max(0.14, uMaskSize * 1.95 * pulse);
    float dH = sdBox(p, vec2(armLen, barW));
    float dV = sdBox(p, vec2(barW, armLen));
    float sdf = min(dH, dV);
    return vec2(applyBorderProfile(sdf, p), 0.0);
  }
  if (uMaskType == 8) {
    vec2 p = rot2((uv - ctr) * vec2(asp, 1.0), uMaskRot);
    p = applyChaosPix(p, uv, uMaskPix * 0.6, 6.2);
    float bands = max(2.0, floor(uMaskSides * 0.45));
    float phase = p.x * bands + mt * 0.35 * uMaskMove;
    float stripe = abs(fract(phase) - 0.5);
    float duty = clamp(uMaskSize * 0.52 * pulse, 0.04, 0.44);
    float sdf = (stripe - duty) / bands;
    return vec2(applyBorderProfile(sdf, p), 0.0);
  }
  if (uMaskType == 9) {
    vec2 p = rot2((uv - ctr) * vec2(asp, 1.0), uMaskRot + mt * 0.22 * uMaskMove);
    p = applyChaosPix(p, uv, uMaskPix, 8.7);
    float a = atan(p.y, p.x);
    float pts = max(3.0, min(16.0, floor(uMaskSides)));
    float rad = max(0.03, uMaskSize * maskBreath(0.85, 0.18, 1.3) * pulse);
    float starR = rad * (0.50 + 0.50 * cos(a * pts));
    float sdf = length(p) - starR;
    return vec2(applyBorderProfile(sdf, p), 0.0);
  }
  if (uMaskType == 10) {
    // 10 · Quadrado Ortogonal
    vec2 p = rot2((uv - ctr) * vec2(asp, 1.0), uMaskRot);
    p = applyChaosPix(p, uv, uMaskPix, 1.5);
    float rad = max(0.02, uMaskSize * maskBreath(0.82, 0.16, 1.1) * pulse);
    float sdf = sdBox(p, vec2(rad));
    return vec2(applyBorderProfile(sdf, p), 0.0);
  }
  if (uMaskType == 11) {
    // 11 · Triângulo Equilátero
    vec2 p = rot2((uv - ctr) * vec2(asp, 1.0), uMaskRot);
    p = applyChaosPix(p, uv, uMaskPix, 3.7);
    float rad = max(0.02, uMaskSize * maskBreath(0.95, 0.18, 1.2) * pulse);
    float sdf = sdEquilateralTriangle(p, rad);
    return vec2(applyBorderProfile(sdf, p), 0.0);
  }
  if (uMaskType == 12) {
    // 12 · Redondo (Círculo Puro)
    vec2 p = rot2((uv - ctr) * vec2(asp, 1.0), uMaskRot);
    p = applyChaosPix(p, uv, uMaskPix, 5.2);
    float rad = max(0.02, uMaskSize * maskBreath(0.82, 0.18, 1.3) * pulse);
    float sdf = length(p) - rad;
    return vec2(applyBorderProfile(sdf, p), 0.0);
  }
  if (uMaskType == 13) {
    // 13 · Cubo Isométrico 3D (Hexágono externo + 3 arestas internas Y-rib!)
    vec2 p = rot2((uv - ctr) * vec2(asp, 1.0), uMaskRot);
    p = applyChaosPix(p, uv, uMaskPix * 0.75, 9.1);
    float rad = max(0.03, uMaskSize * maskBreath(0.86, 0.14, 1.0) * pulse);
    // Rotate 90deg so flat hex edges stand vertically (classic isometric cube silhouette!)
    vec2 ph = vec2(p.y, -p.x);
    float hexSdf = sdHexagon(ph, rad * 0.8660254);
    // 3 interior Y-ribs from center (0,0) to (0,-rad), (+0.866r,+0.5r), (-0.866r,+0.5r)
    vec2 v0 = vec2(0.0, -rad);
    vec2 v1 = vec2(rad * 0.8660254, rad * 0.5);
    vec2 v2 = vec2(-rad * 0.8660254, rad * 0.5);
    float dRib = min(sdSegment(p, vec2(0.0), v0), min(sdSegment(p, vec2(0.0), v1), sdSegment(p, vec2(0.0), v2)));
    float bw = max(0.005, uBorderWidth);
    float outerM = applyBorderProfile(hexSdf, p);
    float ribM = (uBorderMode >= 1 && uBorderMode <= 4)
      ? (1.0 - smoothstep(bw * 0.72 - 0.004, bw * 0.72 + 0.004, dRib))
      : 0.0;
    float m = max(outerM, ribM);
    // Face hue hint (subtle chromatic face separation on the 3 isometric faces!)
    float a = atan(p.y, p.x);
    float faceHue = (a >= 0.5236 && a < 2.6180) ? 0.0 : ((a >= -1.5708 && a < 0.5236) ? 0.18 : -0.18);
    return vec2(m, faceHue * 0.35);
  }
  if (uMaskType == 14) {
    // 14 · GIF Alpha (Máscara viva por transparência de GIF sem fundo!)
    vec2 p = rot2((uv - ctr) * vec2(asp, 1.0), uMaskRot);
    p = applyChaosPix(p, uv, uMaskPix * 0.65, 6.7);
    float rad = max(0.06, uMaskSize * 1.45 * pulse);
    vec2 gUv = p / (rad * 2.0) + 0.5;
    float inBounds = step(0.0, gUv.x) * step(gUv.x, 1.0) * step(0.0, gUv.y) * step(gUv.y, 1.0);
    vec2 cUv = clamp(gUv, 0.0, 1.0);
    float aC = texture2D(uMaskTex, cUv).a * inBounds;
    float m = aC;
    if (uBorderMode >= 1 && uBorderMode <= 4) {
      float bw = clamp(uBorderWidth * 0.85, 0.004, 0.08);
      float aL = texture2D(uMaskTex, clamp(gUv + vec2(-bw, 0.0), 0.0, 1.0)).a * inBounds;
      float aR = texture2D(uMaskTex, clamp(gUv + vec2( bw, 0.0), 0.0, 1.0)).a * inBounds;
      float aU = texture2D(uMaskTex, clamp(gUv + vec2(0.0,  bw), 0.0, 1.0)).a * inBounds;
      float aD = texture2D(uMaskTex, clamp(gUv + vec2(0.0, -bw), 0.0, 1.0)).a * inBounds;
      float edge = clamp(abs(aC - aL) + abs(aC - aR) + abs(aC - aU) + abs(aC - aD), 0.0, 1.0);
      if (uBorderMode == 2) {
        float bw2 = bw * 2.25;
        float bL = texture2D(uMaskTex, clamp(gUv + vec2(-bw2, 0.0), 0.0, 1.0)).a * inBounds;
        float bR = texture2D(uMaskTex, clamp(gUv + vec2( bw2, 0.0), 0.0, 1.0)).a * inBounds;
        float bU = texture2D(uMaskTex, clamp(gUv + vec2(0.0,  bw2), 0.0, 1.0)).a * inBounds;
        float bD = texture2D(uMaskTex, clamp(gUv + vec2(0.0, -bw2), 0.0, 1.0)).a * inBounds;
        float edge2 = clamp(abs(aC - bL) + abs(aC - bR) + abs(aC - bU) + abs(aC - bD), 0.0, 1.0);
        m = max(edge, edge2 * 0.85);
      } else if (uBorderMode == 3) {
        float dash = smoothstep(-0.08, 0.08, sin(atan(p.y, p.x) * 14.0 + mt * 3.2));
        m = edge * dash;
      } else if (uBorderMode == 4) {
        float j = step(0.35, hash(floor(gUv * 48.0) + floor(mt * 8.0)));
        m = edge * (0.45 + 0.55 * j);
      } else {
        m = edge;
      }
    } else if (uBorderMode == 5) {
      float bw = clamp(uBorderWidth * 0.75, 0.004, 0.06);
      float aAvg = (
        aC +
        texture2D(uMaskTex, clamp(gUv + vec2(-bw, 0.0), 0.0, 1.0)).a +
        texture2D(uMaskTex, clamp(gUv + vec2( bw, 0.0), 0.0, 1.0)).a +
        texture2D(uMaskTex, clamp(gUv + vec2(0.0,  bw), 0.0, 1.0)).a +
        texture2D(uMaskTex, clamp(gUv + vec2(0.0, -bw), 0.0, 1.0)).a
      ) * 0.2 * inBounds;
      m = smoothstep(0.05, 0.85, aAvg);
    }
    if (uGifMaskInvert == 1) m = 1.0 - clamp(m, 0.0, 1.0);
    return vec2(clamp(m, 0.0, 1.0), 0.0);
  }
  if (uMaskType == 15 || uMaskType == 16) {
    // 15 · Persona Biomecânica · 16 · MorphSVG Formas Vivas (renderizados em tempo real em uMaskTex!)
    vec2 pUv = uv - uMaskPos;
    float inB = step(0.0, pUv.x) * step(pUv.x, 1.0) * step(0.0, pUv.y) * step(pUv.y, 1.0);
    vec2 cUv = clamp(pUv, 0.0, 1.0);
    float aC = texture2D(uMaskTex, cUv).a * inB;
    // Pixelation dilates across cell samples so thin skeleton bones NEVER vanish!
    if (uMaskStatic == 0 && uMaskPix > 0.05) {
      float cells = mix(160.0, 32.0, uMaskPix);
      float stepC = 0.45 / cells;
      vec2 qUv = (floor(pUv * cells) + 0.5) / cells;
      float qA = max(
        max(texture2D(uMaskTex, clamp(qUv, 0.0, 1.0)).a, texture2D(uMaskTex, clamp(qUv + vec2(stepC, 0.0), 0.0, 1.0)).a),
        max(texture2D(uMaskTex, clamp(qUv - vec2(stepC, 0.0), 0.0, 1.0)).a, texture2D(uMaskTex, clamp(qUv + vec2(0.0, stepC), 0.0, 1.0)).a)
      ) * inB;
      aC = mix(aC, max(aC, qA), smoothstep(0.05, 0.25, uMaskPix));
    }
    float m = aC;
    if (uBorderMode >= 1 && uBorderMode <= 4) {
      float bw = clamp(uBorderWidth * 0.65, 0.003, 0.045);
      float aL = texture2D(uMaskTex, clamp(pUv + vec2(-bw, 0.0), 0.0, 1.0)).a * inB;
      float aR = texture2D(uMaskTex, clamp(pUv + vec2( bw, 0.0), 0.0, 1.0)).a * inB;
      float aU = texture2D(uMaskTex, clamp(pUv + vec2(0.0,  bw), 0.0, 1.0)).a * inB;
      float aD = texture2D(uMaskTex, clamp(pUv + vec2(0.0, -bw), 0.0, 1.0)).a * inB;
      float edge = clamp(abs(aC - aL) + abs(aC - aR) + abs(aC - aU) + abs(aC - aD), 0.0, 1.0);
      if (uBorderMode == 2) {
        float bw2 = bw * 2.1;
        float bL = texture2D(uMaskTex, clamp(pUv + vec2(-bw2, 0.0), 0.0, 1.0)).a * inB;
        float bR = texture2D(uMaskTex, clamp(pUv + vec2( bw2, 0.0), 0.0, 1.0)).a * inB;
        float bU = texture2D(uMaskTex, clamp(pUv + vec2(0.0,  bw2), 0.0, 1.0)).a * inB;
        float bD = texture2D(uMaskTex, clamp(pUv + vec2(0.0, -bw2), 0.0, 1.0)).a * inB;
        m = max(edge, clamp(abs(aC - bL) + abs(aC - bR) + abs(aC - bU) + abs(aC - bD), 0.0, 1.0) * 0.85);
      } else if (uBorderMode == 3) {
        m = edge * smoothstep(-0.08, 0.08, sin((pUv.x + pUv.y) * 52.0 + mt * 3.5));
      } else if (uBorderMode == 4) {
        m = edge * (0.45 + 0.55 * step(0.35, hash(floor(pUv * 56.0) + floor(mt * 8.0))));
      } else {
        m = edge;
      }
    } else if (uBorderMode == 5) {
      float bw = clamp(uBorderWidth * 0.55, 0.003, 0.04);
      float aAvg = (
        aC +
        texture2D(uMaskTex, clamp(pUv + vec2(-bw, 0.0), 0.0, 1.0)).a +
        texture2D(uMaskTex, clamp(pUv + vec2( bw, 0.0), 0.0, 1.0)).a +
        texture2D(uMaskTex, clamp(pUv + vec2(0.0,  bw), 0.0, 1.0)).a +
        texture2D(uMaskTex, clamp(pUv + vec2(0.0, -bw), 0.0, 1.0)).a
      ) * 0.2 * inB;
      m = smoothstep(0.04, 0.82, aAvg);
    }
    return vec2(clamp(m, 0.0, 1.0), 0.0);
  }
  return vec2(0.0);
}

// Unified Primary + Multi-Mask Composition (R = Additive Union, G = Subtractive Cutout!)
vec2 evalPopulationMask(vec2 uv) {
  vec2 res = evalPrimaryMask(uv);
  if (uHasExtraMask == 1) {
    vec4 ex = texture2D(uExtraMaskTex, uv);
    res.x = clamp(max(res.x, ex.r) - ex.g, 0.0, 1.0);
  }
  return res;
}

// Per-pixel Multi-Edge Directional Drift Vector (permite múltiplas bordas com direções distintas!)
vec2 evalLocalDriftDir(vec2 uv, vec2 baseDir, float maskVal) {
  if (uEdgeDrift == 0 || uEdgeForce <= 0.005) return baseDir;
  float asp = uRes.x / max(1.0, uRes.y);
  vec2 ctr = evalMaskAnchor();
  vec2 p = (uv - ctr) * vec2(asp, 1.0);
  float lenP = length(p);
  vec2 edgeDir = baseDir;

  if (uEdgeDrift == 1) {
    // Radial outward from mask center/borders
    edgeDir = lenP > 0.001 ? (p / lenP) : baseDir;
  } else if (uEdgeDrift == 2) {
    // Implosion inward
    edgeDir = lenP > 0.001 ? -(p / lenP) : baseDir;
  } else if (uEdgeDrift == 3) {
    // Tangential vortex shear around borders
    edgeDir = lenP > 0.001 ? vec2(-p.y, p.x) / lenP : baseDir;
  } else if (uEdgeDrift == 4) {
    // Cubo 3-Eixos: 3 zonas isométricas (Topo 90°, Esq-Baixo 210°, Dir-Baixo 330°)
    vec2 pr = rot2(p, uMaskRot);
    float a = atan(pr.y, pr.x);
    vec2 axis = (a >= 0.5236 && a < 2.6180)
      ? vec2(0.0, 1.0)
      : ((a >= -1.5708 && a < 0.5236) ? vec2(0.8660254, -0.5) : vec2(-0.8660254, -0.5));
    edgeDir = rot2(axis, -uMaskRot);
  } else if (uEdgeDrift == 5) {
    // Split 4-Bordas: Norte, Sul, Leste, Oeste (4 lados do Quadrado / Cruz)
    vec2 pr = rot2(p, uMaskRot);
    vec2 axis = abs(pr.x) > abs(pr.y)
      ? vec2(pr.x >= 0.0 ? 1.0 : -1.0, 0.0)
      : vec2(0.0, pr.y >= 0.0 ? 1.0 : -1.0);
    edgeDir = rot2(axis, -uMaskRot);
  } else if (uEdgeDrift == 6) {
    // Borda perpendicular ao miolo/fundo
    edgeDir = maskVal > 0.15 ? vec2(-baseDir.y, baseDir.x) : baseDir;
  }

  vec2 blended = mix(baseDir, edgeDir, clamp(uEdgeForce, 0.0, 1.0));
  float bl = length(blended);
  return bl > 0.001 ? (blended / bl) : edgeDir;
}
`

const DERIVA_STEP_FRAG = /* glsl */ `
precision highp float;
uniform sampler2D uStatePrev;
uniform sampler2D uOrigin;
uniform sampler2D uMaskTex;
uniform sampler2D uExtraMaskTex;
uniform int uHasExtraMask;
uniform int uGifMaskInvert;
uniform int uGifMaskUseColor;
uniform vec2 uRes;
uniform float uTime;
uniform float uBeat;
uniform int uMode;
uniform int uStepParity;
uniform int uIsFirstSub;
uniform int uDoDisplace;
uniform float uSpeed;
uniform float uStrength;
uniform float uAngle;
uniform float uThreshMin;
uniform float uThreshMax;
uniform float uScaleDiv;
uniform vec2 uScroll;
uniform float uZoom;
uniform float uRotate;
uniform int uWrapMode;
uniform int uMaskType;
uniform int uBorderMode;
uniform float uBorderWidth;
uniform int uEdgeDrift;
uniform float uEdgeForce;
uniform int uMaskPath;
uniform int uMaskStatic;
uniform vec2 uMaskPos;
uniform float uMaskRot;
uniform float uMaskSize;
uniform float uMaskSides;
uniform float uMaskPix;
uniform float uMaskMove;
uniform float uInject;
uniform float uReturn;
uniform float uDecay;
uniform vec4 uPointer;
uniform float uPtrDown;
uniform int uPtrMode;
uniform float uPtrRadius;
uniform int uTintMode;
uniform vec3 uTintColor;
uniform float uTintAmt;
varying vec2 vUv;

float luma(vec3 c) { return dot(c, vec3(0.299, 0.587, 0.114)); }

vec3 hueShift(vec3 col, float angle) {
  const vec3 k = vec3(0.57735);
  float c = cos(angle);
  return col * c + cross(k, col) * sin(angle) + k * dot(k, col) * (1.0 - c);
}

bool outOfEdge(vec2 u) {
  return u.x < 0.0 || u.x > 1.0 || u.y < 0.0 || u.y > 1.0;
}

vec2 wrapUv(vec2 u) {
  if (uWrapMode == 0) return fract(u);
  if (uWrapMode == 1) {
    vec2 m = mod(u, 2.0);
    return mix(m, 2.0 - m, step(1.0, m));
  }
  return clamp(u, 0.0005, 0.9995);
}

vec4 sampleState(vec2 u) {
  if (uWrapMode == 2 && outOfEdge(u)) return vec4(0.0);
  return texture2D(uStatePrev, wrapUv(u));
}

${MASK_GLSL_COMMON}

void main() {
  vec2 texel = 1.0 / max(vec2(1.0), uRes);
  vec2 baseDir = vec2(cos(uAngle), sin(uAngle));
  // Single evaluation of evalPopulationMask per pixel (avoids 3x GLSL inlining & speeds up compilation!)
  vec2 mInfo = (uIsFirstSub == 1 || uEdgeDrift == 6) ? evalPopulationMask(vUv) : vec2(0.0);
  vec2 dir = evalLocalDriftDir(vUv, baseDir, mInfo.x);
  vec2 uv = vUv;
  float asp = uRes.x / max(1.0, uRes.y);
  float spdMul = max(0.0, uSpeed);

  if (uIsFirstSub == 1) {
    if (spdMul > 0.001) {
      vec2 p = uv - 0.5;
      float targetZoom = 1.0 + (uZoom - 1.0) * min(3.0, spdMul);
      float effZoom = uReturn > 0.01 ? mix(targetZoom, 0.988, clamp(uReturn * 4.0, 0.0, 1.0)) : targetZoom;
      p /= max(0.5, effZoom);
      float effRot = uRotate * min(3.0, spdMul);
      if (abs(effRot) > 0.00001) {
        float ca = cos(-effRot), sa = sin(-effRot);
        p = mat2(ca, -sa, sa, ca) * p;
      }
      uv = p + 0.5 - uScroll * min(3.5, spdMul);
    }

    if (uPtrMode == 0 && length(uPointer.zw) > 0.00005) {
      vec2 dp = (vUv - uPointer.xy) * vec2(asp, 1.0);
      float rad = max(0.03, uPtrRadius);
      float falloff = exp(-dot(dp, dp) / max(0.0008, rad * rad * 0.55));
      uv -= uPointer.zw * falloff * 0.85;
    }
  }

  vec4 res = sampleState(uv);

  if (uDoDisplace == 1) {
    if (uMode == 0 && uStrength > 0.02) {
      vec2 stepDir = vec2(
        abs(dir.x) > 0.38 ? sign(dir.x) : 0.0,
        abs(dir.y) > 0.38 ? sign(dir.y) : 0.0
      );
      if (length(stepDir) < 0.5) stepDir = vec2(0.0, 1.0);
      vec2 px = floor(vUv * uRes);
      float axisCoord = (abs(stepDir.x) > 0.5 && abs(stepDir.y) < 0.5)
        ? px.x
        : ((abs(stepDir.y) > 0.5 && abs(stepDir.x) < 0.5) ? px.y : (px.x + px.y));
      float isSecond = mod(axisCoord + float(uStepParity), 2.0);
      vec2 nUv = uv + (isSecond < 0.5 ? stepDir : -stepDir) * texel;
      vec4 nbr = sampleState(nUv);

      float lSelf = luma(res.rgb) * res.a;
      float lNbr  = luma(nbr.rgb) * nbr.a;
      bool activePair = (res.a > 0.05 || nbr.a > 0.05);
      bool inRange = (lSelf <= uThreshMax && lNbr <= uThreshMax) &&
                     (max(lSelf, lNbr) >= uThreshMin);
      if (activePair && inRange) {
        bool swap = (isSecond < 0.5) ? (lSelf > lNbr) : (lSelf < lNbr);
        if (swap) res = nbr;
      }
    } else if (uMode == 1 && uStrength > 0.01) {
      float stride = max(0.15, min(3.5, spdMul));
      vec4 probe = sampleState(uv - dir * texel * 2.0);
      float lum = luma(probe.rgb) * probe.a;
      float inBand = step(uThreshMin, lum) * step(lum, uThreshMax);
      float spd = mix(0.35, 3.4, lum) * inBand * uStrength * stride;
      float wob = (noise(vec2(vUv.x * uScaleDiv * 1.4, uTime * 0.4)) - 0.5) * 0.6;
      vec2 shift = (dir * spd + vec2(-dir.y, dir.x) * wob * inBand * uStrength * stride) * texel * 1.8;
      vec4 melted = sampleState(uv - shift);
      if (melted.a > 0.02 || res.a > 0.02) res = melted;
    } else if (uMode == 2 && uStrength > 0.01) {
      float stride = max(0.15, min(3.5, spdMul));
      float bandIdx = floor(dot(vUv, vec2(-dir.y, dir.x)) * uScaleDiv + 40.0);
      float rnd = hash(vec2(bandIdx, floor(uScaleDiv)));
      float sgn = rnd > 0.5 ? 1.0 : -1.0;
      float spd = (0.4 + rnd * 2.3) * sgn * uStrength * stride;
      res = sampleState(uv - dir * spd * texel * 2.4);
    } else if (uMode == 3 && uStrength > 0.01) {
      float stride = max(0.15, min(3.5, spdMul));
      float lum = luma(res.rgb) * res.a;
      float w1 = sin(vUv.y * uScaleDiv * 2.0 + uTime * 1.5 + lum * 6.2831);
      float w2 = cos(vUv.x * uScaleDiv * 1.8 - uTime * 1.2 + res.r * 5.0);
      vec2 shift = (vec2(w1, w2) * 0.8 + dir * (0.4 + lum)) * uStrength * stride * texel * 2.4;
      res = sampleState(uv - shift);
    } else if (uMode == 4 && uStrength > 0.01) {
      vec4 sU = sampleState(uv - dir * texel);
      float g = hash(floor(vUv * uRes) + fract(uTime * 19.0));
      float slip = step(1.0 - clamp(uStrength * 0.85 * max(0.25, spdMul), 0.0, 0.99), g);
      if (sU.a > 0.1 && (res.a < 0.1 || luma(sU.rgb) > luma(res.rgb) + uThreshMin * 0.35)) {
        if (slip > 0.5) res = sU;
      }
    } else if (uMode == 5 && uStrength > 0.01) {
      float stride = max(0.15, min(3.5, spdMul));
      vec2 np = vUv * (uScaleDiv * 0.32) + vec2(uTime * 0.16, -uTime * 0.12);
      float eps = 0.04;
      float n1 = noise(np + vec2(0.0, eps)) - noise(np - vec2(0.0, eps));
      float n2 = noise(np + vec2(eps, 0.0)) - noise(np - vec2(eps, 0.0));
      vec2 curl = vec2(n1, -n2) / (2.0 * eps);
      res = sampleState(uv - (curl * 0.8 + dir * 0.25) * uStrength * stride * texel * 2.6);
    }
  }

  if (uIsFirstSub == 1) {
    if (uTintMode == 3 && uTintAmt > 0.005 && res.a > 0.02 && spdMul > 0.001) {
      float rl = luma(res.rgb);
      vec3 dyed = clamp(uTintColor * (0.25 + rl * 1.25), 0.0, 1.0);
      res.rgb = mix(res.rgb, dyed, clamp(uTintAmt * 0.08 * min(2.5, spdMul), 0.0, 0.35));
    }

    if (uDecay > 0.0005) {
      res.rgb *= (1.0 - uDecay);
      res.a *= (1.0 - uDecay * 0.65);
    }

    if (uReturn > 0.001) {
      vec4 origSample = texture2D(uOrigin, vUv);
      vec4 targetHome = (uMaskType == 0)
        ? vec4(origSample.rgb, 1.0)
        : mix(vec4(0.0, 0.0, 0.0, 0.0), vec4(origSample.rgb, 1.0), mInfo.x);
      res = mix(res, targetHome, clamp(uReturn * 0.75, 0.0, 1.0));
    }

    if (uHasExtraMask == 1) {
      float cut = texture2D(uExtraMaskTex, vUv).g;
      if (cut > 0.05) {
        res *= (1.0 - clamp(cut * 0.45, 0.0, 0.95));
      }
    }

    float stamp = clamp(mInfo.x * uInject, 0.0, 1.0);
    if (stamp > 0.001) {
      vec3 srcCol = texture2D(uOrigin, vUv).rgb;
      if (uMaskType == 14 && uGifMaskUseColor == 1) {
        vec2 gCtr = evalMaskAnchor();
        vec2 gp = rot2((vUv - gCtr) * vec2(asp, 1.0), uMaskRot);
        float gRad = max(0.06, uMaskSize * 1.45 * (1.0 + uBeat * 0.55));
        vec2 gUv = clamp(gp / (gRad * 2.0) + 0.5, 0.0, 1.0);
        vec4 gSample = texture2D(uMaskTex, gUv);
        if (gSample.a > 0.04) srcCol = gSample.rgb;
      }
      if (abs(mInfo.y) > 0.01) srcCol = clamp(hueShift(srcCol, mInfo.y), 0.0, 1.0);
      res = mix(res, vec4(srcCol, 1.0), stamp);
    }

    if (uPtrDown > 0.5 && uPtrMode >= 1 && uPtrMode <= 3) {
      float bMask = hydraShapeMask(vUv, uPointer.xy, max(0.02, uPtrRadius), uMaskSides, uMaskPix * 0.75, uMaskRot, 3.1);
      if (bMask > 0.005) {
        if (uPtrMode == 1) {
          vec3 srcCol = texture2D(uOrigin, vUv).rgb;
          res = mix(res, vec4(srcCol, 1.0), clamp(bMask * max(0.35, uInject), 0.0, 1.0));
        } else if (uPtrMode == 2) {
          vec3 srcCol = texture2D(uOrigin, vUv).rgb;
          res = mix(res, vec4(srcCol, 1.0), clamp(bMask * 0.35, 0.0, 1.0));
        } else if (uPtrMode == 3) {
          res = mix(res, vec4(0.0, 0.0, 0.0, 0.0), clamp(bMask * 0.92, 0.0, 1.0));
        }
      }
    }
  }

  gl_FragColor = res;
}
`

const DERIVA_DISPLAY_FRAG = /* glsl */ `
precision highp float;
uniform sampler2D uState;
uniform sampler2D uMaskTex;
uniform sampler2D uExtraMaskTex;
uniform int uHasExtraMask;
uniform int uGifMaskInvert;
uniform vec2 uRes;
uniform float uTime;
uniform float uBeat;
uniform float uAngle;
uniform int uMaskType;
uniform int uBorderMode;
uniform float uBorderWidth;
uniform int uEdgeDrift;
uniform float uEdgeForce;
uniform int uMaskPath;
uniform int uMaskStatic;
uniform vec2 uMaskPos;
uniform float uMaskRot;
uniform float uMaskSize;
uniform float uMaskSides;
uniform float uMaskPix;
uniform float uMaskMove;
uniform float uInject;
uniform int uShowMask;
uniform int uTintMode;
uniform vec3 uTintColor;
uniform vec3 uTintBg;
uniform float uTintAmt;
uniform vec4 uPointer;
uniform float uPtrActive;
uniform float uPtrMaskDrag;
uniform float uPtrRadius;
varying vec2 vUv;

float luma(vec3 c) { return dot(c, vec3(0.299, 0.587, 0.114)); }

${MASK_GLSL_COMMON}

void main() {
  vec4 s = texture2D(uState, vUv);
  vec3 col = s.rgb;
  float alpha = s.a;
  float asp = uRes.x / max(1.0, uRes.y);

  if (uTintAmt > 0.005 && alpha > 0.01) {
    float lum = clamp(luma(col), 0.0, 1.0);
    if (uTintMode == 1) {
      vec3 tinted = clamp(uTintColor * (0.12 + lum * 1.42), 0.0, 1.0);
      col = mix(col, tinted, uTintAmt);
    } else if (uTintMode == 2) {
      vec3 duo = mix(uTintBg, uTintColor, smoothstep(0.06, 0.94, lum));
      col = mix(col, duo, uTintAmt);
    }
  }

  if ((uShowMask == 1 || uPtrMaskDrag > 0.5) && (uMaskType != 0 && uMaskType != 5 || uHasExtraMask == 1)) {
    float mC = evalPopulationMask(vUv).x;
    // Crisp contour from single mask evaluation (zero 3x shader inlining!)
    float rim = smoothstep(0.04, 0.46, mC) * (1.0 - smoothstep(0.54, 0.96, mC)) * 2.4;
    float fillHint = (uBorderMode >= 1 && uBorderMode <= 4) ? (mC * 0.65) : (mC * 0.14);
    float edge = clamp(max(rim, fillHint), 0.0, 1.0);
    if (edge > 0.02) {
      col = mix(col, vec3(0.875, 0.69, 0.416), edge * 0.92);
      alpha = max(alpha, edge * 0.92);
    }
    vec2 anc = vec2(0.5 + uMaskPos.x, 0.5 + uMaskPos.y);
    vec2 da = abs((vUv - anc) * vec2(asp, 1.0));
    float ch = ((da.x < 0.0025 && da.y < 0.022) || (da.y < 0.0025 && da.x < 0.022)) ? 1.0 : 0.0;
    if (ch > 0.5) {
      col = mix(col, vec3(0.875, 0.69, 0.416), 0.9);
      alpha = max(alpha, 0.9);
    }
  }

  if (uPtrActive > 0.5 && uPtrMaskDrag < 0.5) {
    float dPtr = length((vUv - uPointer.xy) * vec2(asp, 1.0));
    float ring = 1.0 - smoothstep(0.003, 0.009, abs(dPtr - max(0.02, uPtrRadius)));
    if (ring > 0.01) {
      col = mix(col, vec3(0.875, 0.69, 0.416), ring * 0.78);
      alpha = max(alpha, ring * 0.78);
    }
  }

  gl_FragColor = vec4(col, alpha);
}
`

const DERIVA_COPY_FRAG = /* glsl */ `
precision highp float;
uniform sampler2D uOrigin;
varying vec2 vUv;
void main() {
  vec4 c = texture2D(uOrigin, vUv);
  gl_FragColor = vec4(c.rgb, 1.0);
}
`

function makeStateTarget(w, h) {
  return new THREE.WebGLRenderTarget(Math.max(64, w), Math.max(64, h), {
    type: THREE.UnsignedByteType,
    format: THREE.RGBAFormat,
    minFilter: THREE.NearestFilter,
    magFilter: THREE.NearestFilter,
    wrapS: THREE.ClampToEdgeWrapping,
    wrapT: THREE.ClampToEdgeWrapping,
    depthBuffer: false,
    stencilBuffer: false,
    generateMipmaps: false,
  })
}

function makeDummyTex() {
  const tex = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1)
  tex.needsUpdate = true
  return tex
}

function normalizeHex(v, fallback) {
  const s = String(v || "").trim()
  return /^#[0-9a-fA-F]{6}$/.test(s) ? s.toLowerCase() : fallback
}

function hexToRgbVec(hex, outVec) {
  const h = normalizeHex(hex, "#dfb06a").slice(1)
  outVec.set(
    parseInt(h.slice(0, 2), 16) / 255,
    parseInt(h.slice(2, 4), 16) / 255,
    parseInt(h.slice(4, 6), 16) / 255
  )
}

export function normalizeDerivaConfig(raw = {}) {
  const cfg = raw && typeof raw === "object" ? raw : {}
  const validSeeds = new Set(DERIVA_SEEDS.map(s => s.id))
  const seed = validSeeds.has(cfg.seed) ? cfg.seed : DEFAULT_DERIVA_CONFIG.seed
  const modeNum = Number(cfg.mode)
  const maskNum = Number(cfg.maskType)
  const borderNum = Number(cfg.maskBorderMode)
  const edgeDriftNum = Number(cfg.edgeDrift)
  const pathNum = Number(cfg.maskPath)
  const wrapNum = Number(cfg.wrapMode)
  const mouseNum = Number(cfg.mouseMode)
  const tintNum = Number(cfg.tintMode)

  const rawSlots = Array.isArray(cfg.sourceSlots) && cfg.sourceSlots.length > 0
    ? cfg.sourceSlots.map((s, i) => normalizeDerivaSlot(s, i))
    : makeDefaultSourceSlots(seed)

  // Dedupe slot IDs
  const seenIds = new Set()
  const sourceSlots = rawSlots.map((s, i) => {
    if (seenIds.has(s.id)) return { ...s, id: makeDerivaSlotId(s.kind) }
    seenIds.add(s.id)
    return s
  })

  let activeSlotId = typeof cfg.activeSlotId === "string" && seenIds.has(cfg.activeSlotId)
    ? cfg.activeSlotId
    : ""
  if (!activeSlotId) {
    const match = sourceSlots.find(s => s.kind === seed)
    activeSlotId = match ? match.id : sourceSlots[0].id
  }

  const gifSpeedNum = Number(cfg.gifMaskSpeed)
  const gifMaskSrc = typeof cfg.gifMaskSrc === "string" && cfg.gifMaskSrc.trim()
    ? cfg.gifMaskSrc.trim()
    : DEFAULT_DERIVA_CONFIG.gifMaskSrc
  const matchedCurated = DERIVA_CURATED_GIF_MASKS.find(g => g.src === gifMaskSrc)
  const gifMaskName = typeof cfg.gifMaskName === "string" && cfg.gifMaskName.trim()
    ? cfg.gifMaskName.trim()
    : (matchedCurated ? matchedCurated.name : decodeURIComponent(gifMaskSrc.split("/").pop().split("?")[0] || "GIF").slice(0, 26))

  const personaSpeedNum = Number(cfg.personaSpeed)
  const personaCountNum = Number(cfg.personaCount)
  const personaMutNum = Number(cfg.personaMutation)
  const morphShapeNum = Number(cfg.morphShape)
  const morphSpeedNum = Number(cfg.morphSpeed)
  const personaStyle = VALID_PERSONA_STYLES.has(cfg.personaStyle) ? cfg.personaStyle : DEFAULT_DERIVA_CONFIG.personaStyle
  const personaBody = VALID_PERSONA_BODIES.has(cfg.personaBody) ? cfg.personaBody : DEFAULT_DERIVA_CONFIG.personaBody
  const personaMove = VALID_PERSONA_MOVES.has(cfg.personaMove) ? cfg.personaMove : DEFAULT_DERIVA_CONFIG.personaMove
  const rawExtras = Array.isArray(cfg.extraMasks) ? cfg.extraMasks.slice(0, 8).map((m, i) => normalizeExtraMask(m, i)) : []
  const seenExtraIds = new Set()
  const extraMasks = rawExtras.map((m) => {
    if (seenExtraIds.has(m.id)) return { ...m, id: makeExtraMaskId(m.kind) }
    seenExtraIds.add(m.id)
    return m
  })

  return {
    preset: typeof cfg.preset === "string" ? cfg.preset : DEFAULT_DERIVA_CONFIG.preset,
    seed,
    mode: Number.isFinite(modeNum) ? Math.max(0, Math.min(5, Math.round(modeNum))) : DEFAULT_DERIVA_CONFIG.mode,
    maskType: Number.isFinite(maskNum) ? Math.max(0, Math.min(16, Math.round(maskNum))) : DEFAULT_DERIVA_CONFIG.maskType,
    maskBorderMode: Number.isFinite(borderNum) ? Math.max(0, Math.min(5, Math.round(borderNum))) : DEFAULT_DERIVA_CONFIG.maskBorderMode,
    edgeDrift: Number.isFinite(edgeDriftNum) ? Math.max(0, Math.min(6, Math.round(edgeDriftNum))) : DEFAULT_DERIVA_CONFIG.edgeDrift,
    maskPath: Number.isFinite(pathNum) ? Math.max(0, Math.min(5, Math.round(pathNum))) : DEFAULT_DERIVA_CONFIG.maskPath,
    maskStatic: Boolean(cfg.maskStatic),
    wrapMode: Number.isFinite(wrapNum) ? Math.max(0, Math.min(2, Math.round(wrapNum))) : DEFAULT_DERIVA_CONFIG.wrapMode,
    showMask: Boolean(cfg.showMask),
    frozen: Boolean(cfg.frozen),
    mouseMode: Number.isFinite(mouseNum) ? Math.max(0, Math.min(4, Math.round(mouseNum))) : DEFAULT_DERIVA_CONFIG.mouseMode,
    tintMode: Number.isFinite(tintNum) ? Math.max(0, Math.min(3, Math.round(tintNum))) : DEFAULT_DERIVA_CONFIG.tintMode,
    tintColor: normalizeHex(cfg.tintColor, DEFAULT_DERIVA_CONFIG.tintColor),
    tintBg: normalizeHex(cfg.tintBg, DEFAULT_DERIVA_CONFIG.tintBg),
    gifMaskSrc,
    gifMaskName,
    gifMaskInvert: Boolean(cfg.gifMaskInvert),
    gifMaskUseColor: Boolean(cfg.gifMaskUseColor),
    gifMaskSpeed: Number.isFinite(gifSpeedNum) ? Math.max(0.1, Math.min(4.0, gifSpeedNum)) : DEFAULT_DERIVA_CONFIG.gifMaskSpeed,
    personaStyle,
    personaBody,
    personaMove,
    personaCount: Number.isFinite(personaCountNum) ? Math.max(1, Math.min(4, Math.round(personaCountNum))) : DEFAULT_DERIVA_CONFIG.personaCount,
    personaSpeed: Number.isFinite(personaSpeedNum) ? Math.max(0.2, Math.min(2.5, personaSpeedNum)) : DEFAULT_DERIVA_CONFIG.personaSpeed,
    personaMutation: Number.isFinite(personaMutNum) ? Math.max(0, Math.min(1, personaMutNum)) : DEFAULT_DERIVA_CONFIG.personaMutation,
    personaInteract: cfg.personaInteract !== false,
    personaAutoCycle: cfg.personaAutoCycle !== false,
    morphShape: Number.isFinite(morphShapeNum) ? Math.max(0, Math.min(MORPH_GEOMS.length - 1, Math.round(morphShapeNum))) : DEFAULT_DERIVA_CONFIG.morphShape,
    morphAutoBeat: cfg.morphAutoBeat !== false,
    morphSpeed: Number.isFinite(morphSpeedNum) ? Math.max(0.2, Math.min(3.0, morphSpeedNum)) : DEFAULT_DERIVA_CONFIG.morphSpeed,
    extraMasks,
    activeSlotId,
    sourceSlots,
  }
}

function drawCover(ctx, srcEl, sw, sh, W, H) {
  if (!sw || !sh) return
  const scale = Math.max(W / sw, H / sh)
  const dw = sw * scale
  const dh = sh * scale
  const dx = (W - dw) * 0.5
  const dy = (H - dh) * 0.5
  ctx.drawImage(srcEl, dx, dy, dw, dh)
}

function drawContain(ctx, srcEl, sw, sh, W, H) {
  if (!sw || !sh) return
  const scale = Math.min(W / sw, H / sh)
  const dw = sw * scale
  const dh = sh * scale
  const dx = (W - dw) * 0.5
  const dy = (H - dh) * 0.5
  ctx.drawImage(srcEl, dx, dy, dw, dh)
}

export function createDerivaRunner({
  signalBus = null,
  audioHub = null,
  cameraAdapter = null,
  width = 960,
  height = 540,
} = {}) {
  const fsCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1)
  const dummyTex = makeDummyTex()

  let simW = Math.max(64, Math.min(1280, Math.round(width)))
  let simH = Math.max(64, Math.min(720, Math.round(height)))
  let stateA = null
  let stateB = null
  let stepMat = null
  let stepScene = null
  let displayMat = null
  let displayScene = null
  let copyMat = null
  let copyScene = null
  let quadGeo = null
  let initialized = false
  let pendingClear = true
  let pendingStampFull = false
  let paritySeq = 0
  let stepAccum = 0
  let lastStaticSeedKey = ""

  const pointer = { x: 0.5, y: 0.5, vx: 0, vy: 0, down: false, active: false, maskDrag: false }
  const config = normalizeDerivaConfig(DEFAULT_DERIVA_CONFIG)
  const paramValues = {}
  for (const def of DERIVA_PARAM_DEFS) paramValues[def.name] = def.value

  const seedW = 960
  const seedH = 540
  let seedCanvas = null
  let seedCtx = null
  let seedTex = null

  // Dedicated RGBA Alpha CanvasTexture for Transparent GIF Masks (`maskType === 14`)
  const maskW = 256
  const maskH = 256
  let maskCanvas = null
  let maskCtx = null
  let maskTex = null
  let maskLastFrameKey = ""

  // Dedicated Autonomous Walking Persona Engine + CanvasTexture (`maskType === 15`)
  const personaW = 640
  const personaH = 360
  let personaCanvas = null
  let personaCtx = null
  let personaTex = null
  const primaryPersona = createDerivaPersonaEngine()

  // Multi-Mask Compositor CanvasTexture (`extraMasks[]`: R = Additive Union, G = Subtractive Cutout!)
  const extraW = 640
  const extraH = 360
  let extraCanvas = null
  let extraCtx = null
  let extraTex = null
  let extraGifScratch = null
  let extraGifScratchCtx = null
  const extraPersonaMap = new Map() // extraMaskId -> personaEngine

  // Cached media elements per slot (video / gif / image)
  const mediaSlotCache = new Map() // slotKey -> { kind, el, ready, gifFrames, gifIdx, gifNextAt, dispose }

  function ensureSeedCanvas() {
    if (seedTex) return true
    if (typeof document === "undefined") return false
    seedCanvas = document.createElement("canvas")
    seedCanvas.width = seedW
    seedCanvas.height = seedH
    seedCtx = seedCanvas.getContext("2d")
    seedTex = new THREE.CanvasTexture(seedCanvas)
    seedTex.minFilter = THREE.LinearFilter
    seedTex.magFilter = THREE.LinearFilter
    seedTex.generateMipmaps = false
    return true
  }

  function ensureMaskCanvas() {
    if (maskTex) return true
    if (typeof document === "undefined") return false
    maskCanvas = document.createElement("canvas")
    maskCanvas.width = maskW
    maskCanvas.height = maskH
    maskCtx = maskCanvas.getContext("2d")
    maskTex = new THREE.CanvasTexture(maskCanvas)
    maskTex.minFilter = THREE.LinearFilter
    maskTex.magFilter = THREE.LinearFilter
    maskTex.wrapS = THREE.ClampToEdgeWrapping
    maskTex.wrapT = THREE.ClampToEdgeWrapping
    maskTex.generateMipmaps = false
    return true
  }

  function ensurePersonaCanvas() {
    if (personaTex) return true
    if (typeof document === "undefined") return false
    personaCanvas = document.createElement("canvas")
    personaCanvas.width = personaW
    personaCanvas.height = personaH
    personaCtx = personaCanvas.getContext("2d")
    personaTex = new THREE.CanvasTexture(personaCanvas)
    personaTex.minFilter = THREE.LinearFilter
    personaTex.magFilter = THREE.LinearFilter
    personaTex.wrapS = THREE.ClampToEdgeWrapping
    personaTex.wrapT = THREE.ClampToEdgeWrapping
    personaTex.generateMipmaps = false
    return true
  }

  function ensureExtraMaskCanvas() {
    if (extraTex) return true
    if (typeof document === "undefined") return false
    extraCanvas = document.createElement("canvas")
    extraCanvas.width = extraW
    extraCanvas.height = extraH
    extraCtx = extraCanvas.getContext("2d")
    extraTex = new THREE.CanvasTexture(extraCanvas)
    extraTex.minFilter = THREE.LinearFilter
    extraTex.magFilter = THREE.LinearFilter
    extraTex.wrapS = THREE.ClampToEdgeWrapping
    extraTex.wrapT = THREE.ClampToEdgeWrapping
    extraTex.generateMipmaps = false
    extraGifScratch = document.createElement("canvas")
    extraGifScratch.width = 256
    extraGifScratch.height = 256
    extraGifScratchCtx = extraGifScratch.getContext("2d")
    return true
  }

  function resolvePersonaMaskTexture(dtMs, maskSize, beat = 0) {
    if (config.maskType !== 15) return dummyTex
    const dtSec = Math.max(0.001, Math.min(0.08, (Number(dtMs) || 16.67) / 1000))
    primaryPersona.step(dtSec, {
      count: config.personaCount,
      bodyType: config.personaBody,
      moveMode: config.personaMove,
      speed: config.personaSpeed,
      mutation: config.personaMutation,
      interact: config.personaInteract,
      autoCycle: config.personaAutoCycle,
      frozen: config.frozen || config.maskStatic,
    })
    if (!ensurePersonaCanvas() || !personaCtx) return dummyTex
    const scaleNorm = Math.max(0.45, Math.min(1.65, (Number(maskSize) || 0.38) / 0.32))
    primaryPersona.drawToCanvas(personaCtx, personaW, personaH, {
      style: config.personaStyle || "hybrid",
      scale: scaleNorm,
      mutation: config.personaMutation,
      beat,
      fillColor: "#ffffff",
      clear: true,
    })
    personaTex.needsUpdate = true
    return personaTex
  }

  // ── MorphSVG Live Vector Mask (maskType === 16) ───────────────────────────
  const morphCurrentPts = MORPH_GEOMS[0].map((p) => [p[0], p[1]])
  let morphClock = 0

  function resolveMorphMaskTexture(dtMs, maskSize, maskRotRad, beat = 0) {
    if (config.maskType !== 16) return dummyTex
    const dtSec = Math.max(0.001, Math.min(0.08, (Number(dtMs) || 16.67) / 1000))
    const spd = Number(config.morphSpeed) || 1.0
    if (!config.frozen && !config.maskStatic) {
      morphClock += dtSec * spd
    }
    const targetIdx = config.morphAutoBeat
      ? (Math.floor(morphClock / 2.2) + (Number(config.morphShape) || 0)) % MORPH_GEOMS.length
      : Math.max(0, Math.min(MORPH_GEOMS.length - 1, Math.round(Number(config.morphShape) || 0)))
    const targetPts = MORPH_GEOMS[targetIdx]
    const k = config.maskStatic ? 1 : Math.min(1, dtSec * 6.5 * spd)
    for (let i = 0; i < morphCurrentPts.length; i++) {
      morphCurrentPts[i][0] += (targetPts[i][0] - morphCurrentPts[i][0]) * k
      morphCurrentPts[i][1] += (targetPts[i][1] - morphCurrentPts[i][1]) * k
    }
    if (!ensurePersonaCanvas() || !personaCtx) return dummyTex
    const ctx = personaCtx
    ctx.clearRect(0, 0, personaW, personaH)
    const pulse = config.maskStatic ? 1.0 : (1.0 + beat * 0.28)
    const rad = Math.max(24, Math.min(personaH * 0.48, personaH * (Number(maskSize) || 0.34) * 1.15 * pulse))
    ctx.save()
    ctx.translate(personaW * 0.5, personaH * 0.5)
    ctx.rotate(maskRotRad + (config.maskStatic ? 0 : morphClock * 0.28))
    ctx.beginPath()
    for (let i = 0; i < morphCurrentPts.length; i++) {
      const x = morphCurrentPts[i][0] * rad
      const y = morphCurrentPts[i][1] * rad
      if (i === 0) ctx.moveTo(x, y)
      else ctx.lineTo(x, y)
    }
    ctx.closePath()
    ctx.fillStyle = "#ffffff"
    ctx.fill()
    ctx.restore()
    personaTex.needsUpdate = true
    return personaTex
  }

  function drawExtraGeomShape(ctx, kind, radPx, aspectRatio, borderMode, lineW, color) {
    ctx.save()
    ctx.fillStyle = color
    ctx.strokeStyle = color
    ctx.lineWidth = Math.max(2, lineW)
    ctx.lineJoin = "miter"
    const isStroke = borderMode >= 1 && borderMode <= 4
    if (borderMode === 3) ctx.setLineDash([Math.max(4, lineW * 2.2), Math.max(3, lineW * 1.4)])

    function traceAndPaint(scaleK = 1) {
      const r = radPx * scaleK
      ctx.beginPath()
      if (kind === "rect" || kind === "square") {
        const hw = r * (kind === "rect" ? aspectRatio : 1)
        const hh = r
        ctx.rect(-hw, -hh, hw * 2, hh * 2)
      } else if (kind === "circle") {
        ctx.arc(0, 0, r, 0, Math.PI * 2)
      } else if (kind === "ring") {
        ctx.arc(0, 0, r, 0, Math.PI * 2)
        ctx.lineWidth = Math.max(3, lineW * 1.4)
        ctx.stroke()
        return
      } else if (kind === "triangle") {
        for (let i = 0; i < 3; i++) {
          const a = -Math.PI / 2 + (i * Math.PI * 2) / 3
          const px = Math.cos(a) * r * 1.15
          const py = Math.sin(a) * r * 1.15
          if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py)
        }
        ctx.closePath()
      } else if (kind === "cube") {
        const pts = []
        for (let i = 0; i < 6; i++) {
          const a = -Math.PI / 2 + (i * Math.PI * 2) / 6
          pts.push([Math.cos(a) * r, Math.sin(a) * r])
        }
        pts.forEach((p, idx) => idx === 0 ? ctx.moveTo(p[0], p[1]) : ctx.lineTo(p[0], p[1]))
        ctx.closePath()
        if (isStroke) {
          ctx.stroke()
          ctx.beginPath()
          ctx.moveTo(0, 0); ctx.lineTo(pts[1][0], pts[1][1])
          ctx.moveTo(0, 0); ctx.lineTo(pts[3][0], pts[3][1])
          ctx.moveTo(0, 0); ctx.lineTo(pts[5][0], pts[5][1])
          ctx.stroke()
        } else {
          ctx.fill()
        }
        return
      } else if (kind === "cross") {
        const arm = r * 1.35
        const thick = r * 0.28
        ctx.rect(-arm, -thick, arm * 2, thick * 2)
        ctx.rect(-thick, -arm, thick * 2, arm * 2)
      } else if (kind === "star") {
        const pts = 5
        for (let i = 0; i < pts * 2; i++) {
          const a = -Math.PI / 2 + (i * Math.PI) / pts
          const rr = i % 2 === 0 ? r * 1.15 : r * 0.48
          const px = Math.cos(a) * rr
          const py = Math.sin(a) * rr
          if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py)
        }
        ctx.closePath()
      }
      if (isStroke) ctx.stroke(); else ctx.fill()
    }

    traceAndPaint(1)
    if (borderMode === 2) {
      traceAndPaint(0.76)
    }
    ctx.restore()
  }

  function resolveExtraMaskTexture(dtMs, timeSec) {
    const list = (config.extraMasks || []).filter(m => m && m.enabled !== false)
    if (!list.length) return { tex: dummyTex, active: false }
    if (!ensureExtraMaskCanvas() || !extraCtx) return { tex: dummyTex, active: false }

    const ctx = extraCtx
    const dtSec = Math.max(0.001, Math.min(0.08, (Number(dtMs) || 16.67) / 1000))
    ctx.save()
    ctx.globalCompositeOperation = "source-over"
    ctx.clearRect(0, 0, extraW, extraH)
    // Pure additive R (#ff0000) for op === "add", G (#00ff00) for op === "subtract"!
    ctx.globalCompositeOperation = "lighter"

    const activePersonaIds = new Set()
    for (let i = 0; i < list.length; i++) {
      const m = list[i]
      const chColor = m.op === "subtract" ? "#00ff00" : "#ff0000"
      const anim = m.animate && !config.maskStatic
      const ax = anim ? Math.sin(timeSec * (0.7 + i * 0.21) + i) * 0.14 : 0
      const ay = anim ? Math.cos(timeSec * (0.55 + i * 0.17) + i * 1.7) * 0.12 : 0
      const cx = (0.5 + m.x + ax) * extraW
      // Note: WebGL UV v=0 is bottom, Canvas y=0 is top -> flip Y to match primary GLSL mask coordinates!
      const cy = (0.5 - (m.y + ay)) * extraH
      const radPx = Math.max(8, m.size * extraH * 0.5)
      const rotRad = -((m.rot || 0) * Math.PI) / 180 + (anim ? timeSec * 0.35 * (i % 2 === 0 ? 1 : -1) : 0)

      if (m.kind === "persona") {
        activePersonaIds.add(m.id)
        let eng = extraPersonaMap.get(m.id)
        if (!eng) {
          eng = createDerivaPersonaEngine()
          extraPersonaMap.set(m.id, eng)
        }
        eng.step(dtSec, {
          count: m.personaCount || 1,
          bodyType: m.personaBody || "auto",
          moveMode: m.personaMove || "autonomous",
          speed: m.personaSpeed || 1.0,
          mutation: m.personaMutation ?? 0.2,
          interact: true,
          autoCycle: true,
          frozen: config.frozen || config.maskStatic,
        })
        eng.drawToCanvas(ctx, extraW, extraH, {
          style: m.personaStyle || "hybrid",
          scale: Math.max(0.4, Math.min(1.6, (m.size || 0.55) / 0.52)),
          mutation: m.personaMutation ?? 0.2,
          offsetX: m.x || 0,
          offsetY: -(m.y || 0),
          fillColor: chColor,
          clear: false,
        })
      } else if (m.kind === "gif" && m.gifSrc) {
        const isGif = /\.gif(\?|$)/i.test(m.gifSrc) || m.gifSrc.startsWith("data:image/gif")
        const entry = getOrCreateMediaSlot({ kind: isGif ? "gif" : "image", src: m.gifSrc })
        if (entry && entry.ready && extraGifScratchCtx) {
          let srcEl = null
          let sw = 0, sh = 0
          if (Array.isArray(entry.gifFrames) && entry.gifFrames.length > 0) {
            const now = performance.now()
            if (!config.frozen && now >= entry.gifNextAt) {
              entry.gifIdx = (entry.gifIdx + 1) % entry.gifFrames.length
              entry.gifNextAt = now + Math.max(16, entry.gifFrames[entry.gifIdx]?.durMs || 70)
            }
            const f = entry.gifFrames[entry.gifIdx]
            if (f && f.bmp) { srcEl = f.bmp; sw = f.bmp.width; sh = f.bmp.height }
          } else if (entry.el && entry.el.naturalWidth > 0) {
            srcEl = entry.el; sw = entry.el.naturalWidth; sh = entry.el.naturalHeight
          }
          if (srcEl && sw > 0 && sh > 0) {
            // Tint GIF alpha into pure R or G channel on scratch canvas
            const sc = extraGifScratchCtx
            sc.save()
            sc.globalCompositeOperation = "source-over"
            sc.clearRect(0, 0, 256, 256)
            drawContain(sc, srcEl, sw, sh, 256, 256)
            sc.globalCompositeOperation = "source-in"
            sc.fillStyle = chColor
            sc.fillRect(0, 0, 256, 256)
            sc.restore()

            const drawSz = Math.max(24, m.size * extraH * 1.45)
            ctx.save()
            ctx.translate(cx, cy)
            ctx.rotate(rotRad)
            ctx.drawImage(extraGifScratch, -drawSz * 0.5, -drawSz * 0.5, drawSz, drawSz)
            ctx.restore()
          }
        }
      } else {
        ctx.save()
        ctx.translate(cx, cy)
        ctx.rotate(rotRad)
        drawExtraGeomShape(ctx, m.kind, radPx, m.aspect || 1, m.borderMode || 0, Math.max(2.5, radPx * 0.08), chColor)
        ctx.restore()
      }
    }

    // Prune persona engines for removed extra masks
    for (const key of extraPersonaMap.keys()) {
      if (!activePersonaIds.has(key)) extraPersonaMap.delete(key)
    }

    ctx.restore()
    extraTex.needsUpdate = true
    return { tex: extraTex, active: true }
  }

  function resolveGifMaskTexture() {
    if (config.maskType !== 14) return maskTex || dummyTex
    const src = config.gifMaskSrc || DEFAULT_DERIVA_CONFIG.gifMaskSrc
    if (!src || !ensureMaskCanvas() || !maskCtx) return dummyTex
    const isGif = /\.gif(\?|$)/i.test(src) || src.startsWith("data:image/gif")
    const entry = getOrCreateMediaSlot({ kind: isGif ? "gif" : "image", src })
    if (!entry || !entry.ready) return maskTex || dummyTex

    if (Array.isArray(entry.gifFrames) && entry.gifFrames.length > 0) {
      const now = performance.now()
      const spd = Math.max(0.1, Math.min(4.0, Number(config.gifMaskSpeed) || 1.0))
      if (!config.frozen && now >= entry.gifNextAt) {
        entry.gifIdx = (entry.gifIdx + 1) % entry.gifFrames.length
        const baseDur = entry.gifFrames[entry.gifIdx]?.durMs || 70
        entry.gifNextAt = now + Math.max(16, Math.round(baseDur / spd))
      }
      const f = entry.gifFrames[entry.gifIdx]
      const fKey = `${src}#${entry.gifIdx}`
      if (f && f.bmp && maskLastFrameKey !== fKey) {
        maskLastFrameKey = fKey
        maskCtx.clearRect(0, 0, maskW, maskH)
        drawContain(maskCtx, f.bmp, f.bmp.width, f.bmp.height, maskW, maskH)
        maskTex.needsUpdate = true
      }
      return maskTex
    }

    if (entry.el && entry.el.naturalWidth > 0) {
      // Static PNG/WEBP/SVG or animated <img> fallback when ImageDecoder unavailable
      if (isGif || maskLastFrameKey !== `img:${src}`) {
        maskLastFrameKey = isGif ? "" : `img:${src}`
        maskCtx.clearRect(0, 0, maskW, maskH)
        drawContain(maskCtx, entry.el, entry.el.naturalWidth, entry.el.naturalHeight, maskW, maskH)
        maskTex.needsUpdate = true
      }
      return maskTex
    }
    return maskTex || dummyTex
  }

  function registerParams() {
    if (!signalBus) return
    for (const def of DERIVA_PARAM_DEFS) {
      signalBus.param(def.name, {
        label: def.label,
        min: def.min,
        max: def.max,
        step: def.step,
        value: paramValues[def.name] ?? def.value,
      })
    }
  }

  function pVal(name, fallback) {
    if (signalBus) return signalBus.paramVal(name, paramValues[name] ?? fallback)
    return paramValues[name] ?? fallback
  }

  function getActiveSlot() {
    const list = config.sourceSlots || []
    return list.find(s => s.id === config.activeSlotId) || list[0] || { id: "slot-chaos", kind: config.seed || "chaos", name: "CHAOS" }
  }

  function getOrCreateMediaSlot(slot) {
    const cacheKey = `${slot.kind}:${slot.src}`
    if (mediaSlotCache.has(cacheKey)) return mediaSlotCache.get(cacheKey)
    if (typeof document === "undefined" || !slot.src) return null

    const entry = {
      kind: slot.kind,
      src: slot.src,
      el: null,
      ready: false,
      gifFrames: null,
      gifIdx: 0,
      gifNextAt: 0,
      dispose() {
        try {
          if (this.el && this.kind === "video") {
            this.el.pause()
            this.el.removeAttribute("src")
            this.el.load()
          }
          if (Array.isArray(this.gifFrames)) {
            for (const f of this.gifFrames) try { f.bmp?.close?.() } catch {}
          }
        } catch {}
      },
    }

    if (slot.kind === "video") {
      const v = document.createElement("video")
      v.crossOrigin = "anonymous"
      v.muted = true
      v.loop = true
      v.playsInline = true
      v.autoplay = true
      v.src = slot.src
      v.onloadeddata = () => {
        entry.ready = true
        v.play().catch(() => {})
      }
      v.play().catch(() => {})
      entry.el = v
    } else if (slot.kind === "gif") {
      const img = new Image()
      img.crossOrigin = "anonymous"
      img.onload = () => { entry.ready = true }
      img.src = slot.src
      entry.el = img
      // Decode animated GIF frames via WebCodecs ImageDecoder when available
      if (typeof ImageDecoder !== "undefined" && typeof fetch !== "undefined") {
        fetch(slot.src)
          .then(r => r.ok ? r.arrayBuffer() : null)
          .then(async buf => {
            if (!buf) return
            const dec = new ImageDecoder({ data: buf, type: "image/gif" })
            await dec.tracks.ready
            const count = Math.min(180, dec.tracks.selectedTrack?.frameCount || 0)
            if (count <= 1) return
            const frames = []
            for (let i = 0; i < count; i++) {
              const res = await dec.decode({ frameIndex: i })
              const bmp = await createImageBitmap(res.image)
              const durMs = Math.max(30, Math.round((res.image.duration || 80000) / 1000))
              res.image.close()
              frames.push({ bmp, durMs })
            }
            entry.gifFrames = frames
            entry.gifIdx = 0
            entry.gifNextAt = performance.now() + (frames[0]?.durMs || 80)
            entry.ready = true
            dec.close()
          })
          .catch(() => {})
      }
    } else {
      const img = new Image()
      img.crossOrigin = "anonymous"
      img.onload = () => { entry.ready = true }
      img.src = slot.src
      entry.el = img
    }

    mediaSlotCache.set(cacheKey, entry)
    return entry
  }

  function drawSlotToSeedCanvas(slot, tSec) {
    if (!ensureSeedCanvas() || !seedCtx) return false
    const W = seedW
    const H = seedH
    const ctx = seedCtx

    if (slot.kind === "video") {
      const entry = getOrCreateMediaSlot(slot)
      if (!entry || !entry.el || entry.el.readyState < 2) return false
      if (entry.el.paused) entry.el.play().catch(() => {})
      ctx.fillStyle = "#000000"
      ctx.fillRect(0, 0, W, H)
      drawCover(ctx, entry.el, entry.el.videoWidth, entry.el.videoHeight, W, H)
      seedTex.needsUpdate = true
      lastStaticSeedKey = ""
      return true
    }

    if (slot.kind === "gif") {
      const entry = getOrCreateMediaSlot(slot)
      if (!entry || !entry.ready) return false
      if (Array.isArray(entry.gifFrames) && entry.gifFrames.length > 0) {
        const now = performance.now()
        if (now >= entry.gifNextAt) {
          entry.gifIdx = (entry.gifIdx + 1) % entry.gifFrames.length
          entry.gifNextAt = now + (entry.gifFrames[entry.gifIdx]?.durMs || 80)
        }
        const f = entry.gifFrames[entry.gifIdx]
        if (f && f.bmp) {
          ctx.fillStyle = "#000000"
          ctx.fillRect(0, 0, W, H)
          drawCover(ctx, f.bmp, f.bmp.width, f.bmp.height, W, H)
          seedTex.needsUpdate = true
          lastStaticSeedKey = ""
          return true
        }
      }
      if (entry.el && entry.el.naturalWidth > 0) {
        ctx.fillStyle = "#000000"
        ctx.fillRect(0, 0, W, H)
        drawCover(ctx, entry.el, entry.el.naturalWidth, entry.el.naturalHeight, W, H)
        seedTex.needsUpdate = true
        lastStaticSeedKey = ""
        return true
      }
      return false
    }

    if (slot.kind === "image") {
      const entry = getOrCreateMediaSlot(slot)
      if (!entry || !entry.ready || !entry.el || !entry.el.naturalWidth) return false
      const key = `img:${slot.src}`
      if (lastStaticSeedKey === key) return true
      lastStaticSeedKey = key
      ctx.fillStyle = "#000000"
      ctx.fillRect(0, 0, W, H)
      drawCover(ctx, entry.el, entry.el.naturalWidth, entry.el.naturalHeight, W, H)
      seedTex.needsUpdate = true
      return true
    }

    if (slot.kind === "text") {
      const txt = String(slot.text || "DERIVA").trim() || "DERIVA"
      const fg = slot.textColor || "#ede7dc"
      const bg = slot.bgColor || "#0e0d0c"
      const font = slot.font || "IBM Plex Mono, monospace"
      const key = `txt:${txt}|${fg}|${bg}|${font}`
      if (lastStaticSeedKey === key) return true
      lastStaticSeedKey = key
      ctx.fillStyle = bg
      ctx.fillRect(0, 0, W, H)
      const lines = txt.split("|").map(l => l.trim()).filter(Boolean)
      const maxLen = Math.max(1, ...lines.map(l => l.length))
      const fontSize = Math.max(44, Math.min(185, Math.floor((W * 0.84) / Math.max(3, maxLen * 0.62))))
      ctx.font = `700 ${fontSize}px ${font}`
      ctx.textAlign = "center"
      ctx.textBaseline = "middle"
      ctx.fillStyle = fg
      const lineH = fontSize * 1.12
      const startY = H * 0.5 - ((lines.length - 1) * lineH) * 0.5
      lines.forEach((line, i) => {
        ctx.fillText(line, W * 0.5, startY + i * lineH)
      })
      seedTex.needsUpdate = true
      return true
    }

    return false
  }

  function drawProceduralSeed(seedId, tSec) {
    if (!ensureSeedCanvas() || !seedCtx) return
    const W = seedW
    const H = seedH
    const ctx = seedCtx

    if (seedId === "chaos") {
      ctx.fillStyle = "#090807"
      ctx.fillRect(0, 0, W, H)
      for (let i = 0; i < 24; i++) {
        const y = (i / 24) * H
        const wave = Math.sin(tSec * 2.2 + i * 0.5) * 45
        const h = (i * 19 + tSec * 48) % 360
        ctx.fillStyle = i % 4 === 0 ? "#ede7dc" : `hsl(${h}, 82%, 54%)`
        ctx.beginPath()
        ctx.moveTo(0, y + wave)
        for (let x = 0; x <= W; x += 64) {
          ctx.lineTo(x, y + Math.sin(x * 0.012 + tSec * 2.4 + i * 0.6) * 28 + wave * 0.5)
        }
        ctx.lineTo(W, y + 36)
        ctx.lineTo(0, y + 36)
        ctx.closePath()
        ctx.fill()
      }
      seedTex.needsUpdate = true
      lastStaticSeedKey = ""
      return
    }

    const key = `proc:${seedId}`
    if (lastStaticSeedKey === key) return
    lastStaticSeedKey = key

    if (seedId === "editorial") {
      const g = ctx.createLinearGradient(0, 0, 0, H)
      g.addColorStop(0, "#101420")
      g.addColorStop(0.32, "#2d3f6b")
      g.addColorStop(0.56, "#d9624c")
      g.addColorStop(0.76, "#dfb06a")
      g.addColorStop(1, "#12100e")
      ctx.fillStyle = g
      ctx.fillRect(0, 0, W, H)
      ctx.fillStyle = "#f5efe6"
      ctx.beginPath()
      ctx.arc(W * 0.5, H * 0.36, 94, 0, Math.PI * 2)
      ctx.fill()
      ctx.fillStyle = "#ede7dc"
      ctx.fillRect(W * 0.16, H * 0.22, 40, 260)
      ctx.fillStyle = "#789cf5"
      ctx.fillRect(W * 0.78, H * 0.18, 52, 290)
    } else if (seedId === "brutalist") {
      ctx.fillStyle = "#141210"
      ctx.fillRect(0, 0, W, H)
      const cols = ["#ede7dc", "#dfb06a", "#d9624c", "#789cf5", "#2a2621", "#f4efe6"]
      for (let gy = 0; gy < 6; gy++) {
        for (let gx = 0; gx < 10; gx++) {
          ctx.fillStyle = cols[(gx * 7 + gy * 13) % cols.length]
          ctx.fillRect(gx * (W / 10) + 6, gy * (H / 6) + 6, W / 10 - 12, H / 6 - 12)
        }
      }
    } else if (seedId === "typo") {
      ctx.fillStyle = "#100e0c"
      ctx.fillRect(0, 0, W, H)
      ctx.fillStyle = "#d9624c"
      ctx.fillRect(70, 95, W - 140, 14)
      ctx.fillStyle = "#dfb06a"
      ctx.fillRect(70, H - 110, W - 140, 14)
      ctx.font = "700 132px Georgia, serif"
      ctx.textAlign = "center"
      ctx.textBaseline = "middle"
      ctx.fillStyle = "#ede7dc"
      ctx.fillText("DERIVA", W * 0.5, H * 0.42)
      ctx.font = "700 44px monospace"
      ctx.fillStyle = "#789cf5"
      ctx.fillText("MAQUINARIO · PIXEL DRIFT", W * 0.5, H * 0.64)
    } else {
      ctx.fillStyle = "#0c0a09"
      ctx.fillRect(0, 0, W, H)
      for (let r = 14; r >= 1; r--) {
        ctx.fillStyle = r % 3 === 0 ? "#dfb06a" : r % 3 === 1 ? "#d9624c" : "#181512"
        ctx.beginPath()
        ctx.arc(W * 0.5, H * 0.5, r * 30, 0, Math.PI * 2)
        ctx.fill()
      }
    }
    seedTex.needsUpdate = true
  }

  function resolveOriginTexture(tSec, baseTex) {
    const slot = getActiveSlot()
    if (slot.kind === "below" && baseTex) return baseTex
    if (slot.kind === "camera" && cameraAdapter && cameraAdapter.texture) return cameraAdapter.texture
    if (slot.kind === "video" || slot.kind === "gif" || slot.kind === "image" || slot.kind === "text") {
      if (drawSlotToSeedCanvas(slot, tSec)) return seedTex || dummyTex
    }
    const fallbackSeed = (slot.kind === "below" || slot.kind === "camera" || !DERIVA_SEEDS.some(x => x.id === slot.kind))
      ? "chaos"
      : slot.kind
    drawProceduralSeed(fallbackSeed, tSec)
    return seedTex || dummyTex
  }

  function initGpu(w, h) {
    if (initialized) return
    initialized = true
    simW = Math.max(64, Math.min(1280, Math.round(w || simW)))
    simH = Math.max(64, Math.min(720, Math.round(h || simH)))

    stateA = makeStateTarget(simW, simH)
    stateB = makeStateTarget(simW, simH)
    quadGeo = new THREE.PlaneGeometry(2, 2)

    stepMat = new THREE.ShaderMaterial({
      vertexShader: DERIVA_QUAD_VS,
      fragmentShader: DERIVA_STEP_FRAG,
      uniforms: {
        uStatePrev:      { value: dummyTex },
        uOrigin:         { value: dummyTex },
        uMaskTex:        { value: dummyTex },
        uExtraMaskTex:   { value: dummyTex },
        uHasExtraMask:   { value: 0 },
        uGifMaskInvert:  { value: 0 },
        uGifMaskUseColor:{ value: 0 },
        uRes:            { value: new THREE.Vector2(simW, simH) },
        uTime:        { value: 0 },
        uBeat:        { value: 0 },
        uMode:        { value: 0 },
        uStepParity:  { value: 0 },
        uIsFirstSub:  { value: 1 },
        uDoDisplace:  { value: 1 },
        uSpeed:       { value: 1.0 },
        uStrength:    { value: 0.8 },
        uAngle:       { value: Math.PI * 0.5 },
        uThreshMin:   { value: 0.08 },
        uThreshMax:   { value: 0.96 },
        uScaleDiv:    { value: 16 },
        uScroll:      { value: new THREE.Vector2(0.002, -0.0025) },
        uZoom:        { value: 1.005 },
        uRotate:      { value: 0.003 },
        uWrapMode:    { value: 0 },
        uMaskType:    { value: 1 },
        uBorderMode:  { value: 0 },
        uBorderWidth: { value: 0.035 },
        uEdgeDrift:   { value: 0 },
        uEdgeForce:   { value: 0.85 },
        uMaskPath:    { value: 0 },
        uMaskStatic:  { value: 0 },
        uMaskPos:     { value: new THREE.Vector2(0, 0) },
        uMaskRot:     { value: 0 },
        uMaskSize:    { value: 0.22 },
        uMaskSides:   { value: 32 },
        uMaskPix:     { value: 0.58 },
        uMaskMove:    { value: 0.45 },
        uInject:      { value: 0.92 },
        uReturn:      { value: 0.0 },
        uDecay:       { value: 0.0 },
        uPointer:     { value: new THREE.Vector4(0.5, 0.5, 0, 0) },
        uPtrDown:     { value: 0.0 },
        uPtrMode:     { value: 0 },
        uPtrRadius:   { value: 0.18 },
        uTintMode:    { value: 0 },
        uTintColor:   { value: new THREE.Vector3(0.875, 0.69, 0.416) },
        uTintAmt:     { value: 0.0 },
      },
      depthTest: false,
      depthWrite: false,
    })
    stepScene = new THREE.Scene()
    stepScene.add(new THREE.Mesh(quadGeo, stepMat))

    displayMat = new THREE.ShaderMaterial({
      vertexShader: DERIVA_QUAD_VS,
      fragmentShader: DERIVA_DISPLAY_FRAG,
      uniforms: {
        uState:         { value: dummyTex },
        uMaskTex:       { value: dummyTex },
        uExtraMaskTex:  { value: dummyTex },
        uHasExtraMask:  { value: 0 },
        uGifMaskInvert: { value: 0 },
        uRes:           { value: new THREE.Vector2(simW, simH) },
        uTime:        { value: 0 },
        uBeat:        { value: 0 },
        uAngle:       { value: Math.PI * 0.5 },
        uMaskType:    { value: 1 },
        uBorderMode:  { value: 0 },
        uBorderWidth: { value: 0.035 },
        uEdgeDrift:   { value: 0 },
        uEdgeForce:   { value: 0.85 },
        uMaskPath:    { value: 0 },
        uMaskStatic:  { value: 0 },
        uMaskPos:     { value: new THREE.Vector2(0, 0) },
        uMaskRot:     { value: 0 },
        uMaskSize:    { value: 0.22 },
        uMaskSides:   { value: 32 },
        uMaskPix:     { value: 0.58 },
        uMaskMove:    { value: 0.45 },
        uInject:      { value: 0.92 },
        uShowMask:    { value: 0 },
        uTintMode:    { value: 0 },
        uTintColor:   { value: new THREE.Vector3(0.875, 0.69, 0.416) },
        uTintBg:      { value: new THREE.Vector3(0.07, 0.063, 0.055) },
        uTintAmt:     { value: 0.0 },
        uPointer:     { value: new THREE.Vector4(0.5, 0.5, 0, 0) },
        uPtrActive:   { value: 0.0 },
        uPtrMaskDrag: { value: 0.0 },
        uPtrRadius:   { value: 0.18 },
      },
      depthTest: false,
      depthWrite: false,
    })
    displayScene = new THREE.Scene()
    displayScene.add(new THREE.Mesh(quadGeo, displayMat))

    copyMat = new THREE.ShaderMaterial({
      vertexShader: DERIVA_QUAD_VS,
      fragmentShader: DERIVA_COPY_FRAG,
      uniforms: { uOrigin: { value: dummyTex } },
      depthTest: false,
      depthWrite: false,
    })
    copyScene = new THREE.Scene()
    copyScene.add(new THREE.Mesh(quadGeo, copyMat))
  }

  function clearInternal(renderer) {
    if (!renderer || !stateA || !stateB) return
    const prevColor = new THREE.Color()
    renderer.getClearColor(prevColor)
    const prevAlpha = renderer.getClearAlpha()
    renderer.setClearColor(0x000000, 0)
    renderer.setRenderTarget(stateA)
    renderer.clear()
    renderer.setRenderTarget(stateB)
    renderer.clear()
    renderer.setClearColor(prevColor, prevAlpha)
  }

  function stampFullInternal(renderer, originTex) {
    if (!renderer || !stateA || !stateB || !copyMat) return
    copyMat.uniforms.uOrigin.value = originTex || dummyTex
    renderer.setRenderTarget(stateA)
    renderer.render(copyScene, fsCam)
    renderer.setRenderTarget(stateB)
    renderer.render(copyScene, fsCam)
  }

  function resizeIfNeeded(renderer, w, h) {
    const nw = Math.max(64, Math.min(1280, Math.round(w || simW)))
    const nh = Math.max(64, Math.min(720, Math.round(h || simH)))
    if (nw === simW && nh === simH) return
    const prevA = stateA
    const prevB = stateB
    simW = nw
    simH = nh
    stateA = makeStateTarget(simW, simH)
    stateB = makeStateTarget(simW, simH)
    if (renderer && prevA && copyMat && copyScene) {
      // Preserve existing derived pixel state instead of wiping canvas to black!
      const prevRT = renderer.getRenderTarget()
      copyMat.uniforms.uOrigin.value = prevA.texture
      renderer.setRenderTarget(stateA)
      renderer.render(copyScene, fsCam)
      renderer.setRenderTarget(stateB)
      renderer.render(copyScene, fsCam)
      renderer.setRenderTarget(prevRT)
    } else {
      pendingClear = config.maskType !== 0
      pendingStampFull = config.maskType === 0
    }
    if (prevA) prevA.dispose()
    if (prevB) prevB.dispose()
  }

  function cloneConfig() {
    return {
      ...config,
      sourceSlots: (config.sourceSlots || []).map(s => ({ ...s })),
      extraMasks: (config.extraMasks || []).map(m => ({ ...m })),
    }
  }

  function applyConfig(patch = {}, opts = {}) {
    const prevTintMode = config.tintMode
    const merged = { ...cloneConfig(), ...patch }
    // If legacy `seed` was explicitly patched without `activeSlotId`, sync active slot!
    if (patch && typeof patch.seed === "string" && !patch.activeSlotId && !patch.sourceSlots) {
      const existing = merged.sourceSlots.find(s => s.kind === patch.seed)
      if (existing) {
        merged.activeSlotId = existing.id
      } else {
        const info = DERIVA_SEEDS.find(x => x.id === patch.seed)
        const created = normalizeDerivaSlot({ kind: patch.seed, name: info ? info.label : patch.seed.toUpperCase() }, merged.sourceSlots.length)
        merged.sourceSlots = [...merged.sourceSlots, created]
        merged.activeSlotId = created.id
      }
    }
    const next = normalizeDerivaConfig(merged)
    const activeSlot = next.sourceSlots.find(s => s.id === next.activeSlotId)
    if (activeSlot && DERIVA_SEEDS.some(x => x.id === activeSlot.kind)) {
      next.seed = activeSlot.kind
    }
    const maskChangedToFull = next.maskType === 0 && config.maskType !== 0
    const maskChangedToPersona = next.maskType === 15 && config.maskType !== 15
    const maskChangedToMorph = next.maskType === 16 && config.maskType !== 16
    const gifSrcChanged = next.gifMaskSrc !== config.gifMaskSrc
    Object.assign(config, next)
    lastStaticSeedKey = ""
    if (gifSrcChanged) maskLastFrameKey = ""
    if (maskChangedToPersona) {
      // Auto-tune for crisp, immediate visible Persona skeleton on canvas!
      paramValues.maskPix = 0.0
      if (pVal("maskSize", 0.22) < 0.34) paramValues.maskSize = 0.38
      if (signalBus) {
        signalBus.setSceneParamValue("maskPix", 0.0)
        signalBus.setSceneParamValue("maskSize", paramValues.maskSize)
      }
      primaryPersona.rebuildAll(config.personaCount || 1, config.personaBody || "auto")
      pendingClear = true
      pendingStampFull = false
    } else if (maskChangedToMorph) {
      paramValues.maskPix = 0.0
      if (pVal("maskSize", 0.22) < 0.30) paramValues.maskSize = 0.34
      if (signalBus) {
        signalBus.setSceneParamValue("maskPix", 0.0)
        signalBus.setSceneParamValue("maskSize", paramValues.maskSize)
      }
      pendingClear = true
      pendingStampFull = false
    }
    if (prevTintMode === 0 && next.tintMode !== 0 && pVal("tintAmt", 0) < 0.02) {
      paramValues.tintAmt = 0.85
      if (signalBus) signalBus.setSceneParamValue("tintAmt", 0.85)
    }
    if (opts.clear || patch.clear) {
      pendingClear = true
      pendingStampFull = false
    } else if (maskChangedToFull || opts.stampFull) {
      pendingStampFull = true
      pendingClear = false
    }
    return cloneConfig()
  }

  // ── Multi-Slot Source Switcher API ────────────────────────────────────────
  function selectSlot(idOrIndex) {
    const list = config.sourceSlots || []
    if (!list.length) return cloneConfig()
    let target = null
    if (typeof idOrIndex === "number" && Number.isFinite(idOrIndex)) {
      const idx = ((Math.round(idOrIndex) % list.length) + list.length) % list.length
      target = list[idx]
    } else if (typeof idOrIndex === "string") {
      target = list.find(s => s.id === idOrIndex)
    }
    if (target) {
      config.activeSlotId = target.id
      if (DERIVA_SEEDS.some(x => x.id === target.kind)) config.seed = target.kind
      lastStaticSeedKey = ""
    }
    return cloneConfig()
  }

  function stepSlot(delta = 1) {
    const list = config.sourceSlots || []
    if (list.length <= 1) return cloneConfig()
    const curIdx = Math.max(0, list.findIndex(s => s.id === config.activeSlotId))
    return selectSlot(curIdx + delta)
  }

  function randomSlot() {
    const list = config.sourceSlots || []
    if (list.length <= 1) return cloneConfig()
    const curIdx = list.findIndex(s => s.id === config.activeSlotId)
    let pick = Math.floor(Math.random() * list.length)
    if (pick === curIdx) pick = (pick + 1) % list.length
    return selectSlot(pick)
  }

  function addSlot(rawSlot = {}, selectNow = true) {
    const slot = normalizeDerivaSlot(rawSlot, (config.sourceSlots || []).length)
    config.sourceSlots = [...(config.sourceSlots || []), slot]
    if (selectNow) {
      config.activeSlotId = slot.id
      if (DERIVA_SEEDS.some(x => x.id === slot.kind)) config.seed = slot.kind
      lastStaticSeedKey = ""
    }
    return cloneConfig()
  }

  function updateSlot(id, patch = {}) {
    const list = config.sourceSlots || []
    const idx = list.findIndex(s => s.id === id)
    if (idx < 0) return cloneConfig()
    const next = normalizeDerivaSlot({ ...list[idx], ...patch, id: list[idx].id }, idx)
    const copy = [...list]
    copy[idx] = next
    config.sourceSlots = copy
    lastStaticSeedKey = ""
    return cloneConfig()
  }

  function removeSlot(id) {
    const list = config.sourceSlots || []
    if (list.length <= 1) return cloneConfig()
    const nextList = list.filter(s => s.id !== id)
    if (!nextList.length) return cloneConfig()
    config.sourceSlots = nextList
    if (config.activeSlotId === id) {
      config.activeSlotId = nextList[0].id
      if (DERIVA_SEEDS.some(x => x.id === nextList[0].kind)) config.seed = nextList[0].kind
      lastStaticSeedKey = ""
    }
    return cloneConfig()
  }

  // ── Multi-Mask CRUD API (`extraMasks[]`) & Persona Rebuild ────────────────
  function addExtraMask(rawMask = {}) {
    const list = config.extraMasks || []
    if (list.length >= 8) return cloneConfig()
    const item = normalizeExtraMask(rawMask, list.length)
    config.extraMasks = [...list, item]
    return cloneConfig()
  }

  function updateExtraMask(id, patch = {}) {
    const list = config.extraMasks || []
    const idx = list.findIndex(m => m.id === id)
    if (idx < 0) return cloneConfig()
    const next = normalizeExtraMask({ ...list[idx], ...patch, id: list[idx].id }, idx)
    const copy = [...list]
    copy[idx] = next
    config.extraMasks = copy
    return cloneConfig()
  }

  function toggleExtraMask(id) {
    const list = config.extraMasks || []
    const idx = list.findIndex(m => m.id === id)
    if (idx < 0) return cloneConfig()
    const copy = [...list]
    copy[idx] = { ...list[idx], enabled: !list[idx].enabled }
    config.extraMasks = copy
    return cloneConfig()
  }

  function removeExtraMask(id) {
    const list = config.extraMasks || []
    config.extraMasks = list.filter(m => m.id !== id)
    extraPersonaMap.delete(id)
    return cloneConfig()
  }

  function rebuildPersona(maskId = null) {
    if (maskId && extraPersonaMap.has(maskId)) {
      const m = (config.extraMasks || []).find(x => x.id === maskId)
      extraPersonaMap.get(maskId).rebuildAll(m?.personaCount || 1, m?.personaBody || "auto")
    } else {
      primaryPersona.rebuildAll(config.personaCount || 1, config.personaBody || "auto")
      for (const [id, eng] of extraPersonaMap.entries()) {
        const m = (config.extraMasks || []).find(x => x.id === id)
        eng.rebuildAll(m?.personaCount || 1, m?.personaBody || "auto")
      }
    }
    return cloneConfig()
  }

  function triggerPersonaJump(maskId = null) {
    if (maskId && extraPersonaMap.has(maskId)) {
      extraPersonaMap.get(maskId).triggerJumpAll()
    } else {
      primaryPersona.triggerJumpAll()
      for (const eng of extraPersonaMap.values()) eng.triggerJumpAll()
    }
    return cloneConfig()
  }

  function triggerPersonaMutate(maskId = null) {
    if (maskId && extraPersonaMap.has(maskId)) {
      extraPersonaMap.get(maskId).triggerMutateAll()
    } else {
      primaryPersona.triggerMutateAll()
      for (const eng of extraPersonaMap.values()) eng.triggerMutateAll()
    }
    return cloneConfig()
  }

  function triggerPersonaCouple(maskId = null) {
    if (maskId && extraPersonaMap.has(maskId)) {
      extraPersonaMap.get(maskId).triggerCouplePair()
    } else {
      if ((config.personaCount || 1) < 2) config.personaCount = 2
      primaryPersona.ensureCount(config.personaCount)
      primaryPersona.triggerCouplePair()
    }
    return cloneConfig()
  }

  function applyPreset(presetId) {
    const found = DERIVA_PRESETS.find(p => p.id === presetId) || DERIVA_PRESETS[0]
    const nextCfg = applyConfig({
      ...found.config,
      preset: found.id,
    })
    for (const [k, v] of Object.entries(found.params || {})) {
      paramValues[k] = v
      if (signalBus) signalBus.setSceneParamValue(k, v)
    }
    pendingClear = config.maskType !== 0
    pendingStampFull = config.maskType === 0
    return { config: nextCfg, params: { ...found.params } }
  }

  function setPointer(p = {}) {
    if (!p || typeof p !== "object") return
    if (Number.isFinite(Number(p.x))) pointer.x = Math.max(0, Math.min(1, Number(p.x)))
    if (Number.isFinite(Number(p.y))) pointer.y = Math.max(0, Math.min(1, Number(p.y)))
    if (Number.isFinite(Number(p.vx))) pointer.vx = Math.max(-0.5, Math.min(0.5, Number(p.vx)))
    if (Number.isFinite(Number(p.vy))) pointer.vy = Math.max(-0.5, Math.min(0.5, Number(p.vy)))
    if (typeof p.down === "boolean") pointer.down = p.down
    if (typeof p.active === "boolean") pointer.active = p.active
    else if (pointer.down) pointer.active = true
    if (typeof p.maskDrag === "boolean") pointer.maskDrag = p.maskDrag

    if (pointer.maskDrag && pointer.down) {
      const mx = Math.max(-0.5, Math.min(0.5, pointer.x - 0.5))
      const my = Math.max(-0.5, Math.min(0.5, pointer.y - 0.5))
      paramValues.maskX = mx
      paramValues.maskY = my
      if (signalBus) {
        signalBus.setSceneParamValue("maskX", mx)
        signalBus.setSceneParamValue("maskY", my)
      }
    }
    if (Number.isFinite(Number(p.maskSizeDelta)) && Number(p.maskSizeDelta) !== 0) {
      const nextSz = Math.max(0.02, Math.min(0.85, pVal("maskSize", 0.22) + Number(p.maskSizeDelta)))
      paramValues.maskSize = nextSz
      if (signalBus) signalBus.setSceneParamValue("maskSize", nextSz)
    }
  }

  function requestClear() {
    pendingClear = true
    pendingStampFull = false
  }

  function requestStampFull() {
    pendingStampFull = true
    pendingClear = false
  }

  function stepAndRender(renderer, outRT, dtMs = 16.67, timeSec = 0, baseTex = null) {
    if (!renderer || !outRT) return
    const targetW = outRT.width || simW
    const targetH = outRT.height || simH
    if (!initialized) {
      initGpu(targetW, targetH)
      pendingClear = config.maskType !== 0
      pendingStampFull = config.maskType === 0
    } else {
      resizeIfNeeded(renderer, targetW, targetH)
    }

    let beat = 0
    if (audioHub && audioHub.hydraAudio && Array.isArray(audioHub.hydraAudio.fft)) {
      const f0 = Number(audioHub.hydraAudio.fft[0]) || 0
      beat = Math.max(0, Math.min(1.2, f0 * 0.45))
    }

    const originTex = resolveOriginTexture(timeSec, baseTex)
    const primaryMaskTex = config.maskType === 15
      ? resolvePersonaMaskTexture(dtMs, pVal("maskSize", 0.38), beat)
      : config.maskType === 16
        ? resolveMorphMaskTexture(dtMs, pVal("maskSize", 0.34), (pVal("maskRot", 0) * Math.PI) / 180, beat)
        : resolveGifMaskTexture()
    const extraMaskState = resolveExtraMaskTexture(dtMs, timeSec)

    if (pendingClear) {
      pendingClear = false
      clearInternal(renderer)
    }
    if (pendingStampFull) {
      pendingStampFull = false
      stampFullInternal(renderer, originTex)
    }

    const speed       = Math.max(0, pVal("speed", 1.0))
    const maskSize    = pVal("maskSize", 0.22)
    const borderWidth = pVal("borderWidth", 0.035)
    const edgeForce   = pVal("edgeForce", 0.85)
    const maskX       = pVal("maskX", 0.0)
    const maskY       = pVal("maskY", 0.0)
    const maskRotRad  = (pVal("maskRot", 0) * Math.PI) / 180
    const maskSides   = pVal("maskSides", 32)
    const maskPix     = pVal("maskPix", 0.58)
    const maskMove    = pVal("maskMove", 0.45)
    const inject      = pVal("inject", 0.92)
    const strength    = pVal("strength", 0.80)
    const stepsRaw    = Math.round(pVal("steps", 9))
    const angleRad    = (pVal("angleDeg", 90) * Math.PI) / 180
    const threshMin   = pVal("threshMin", 0.08)
    const threshMax   = pVal("threshMax", 0.96)
    const scaleDiv    = pVal("scaleDiv", 16)
    const scrollX     = pVal("scrollX", 0.002)
    const scrollY     = pVal("scrollY", -0.0025)
    const zoom        = pVal("zoom", 1.005)
    const rotate      = pVal("rotate", 0.003)
    const returnAmt   = pVal("returnAmt", 0.0)
    const decay       = pVal("decay", 0.0)
    const mouseRadius = pVal("mouseRadius", 0.18)
    const tintAmt     = pVal("tintAmt", 0.0)

    if (!config.frozen) {
      let doDisplace = speed > 0.005
      let iters = 1
      if (config.mode === 0 || config.mode === 4) {
        const desiredSteps = stepsRaw * speed
        if (desiredSteps < 1.0) {
          stepAccum += desiredSteps
          if (stepAccum >= 1.0) {
            stepAccum -= 1.0
            iters = 1
            doDisplace = true
          } else {
            iters = 1
            doDisplace = false
          }
        } else {
          stepAccum = 0
          const maxCap = config.mode === 0 ? 24 : 8
          iters = Math.max(1, Math.min(maxCap, Math.round(desiredSteps)))
          doDisplace = true
        }
      } else {
        const baseSubs = Math.max(1, Math.ceil(stepsRaw / 4))
        iters = speed <= 0.005 ? 1 : Math.max(1, Math.min(8, Math.round(baseSubs * Math.max(0.5, Math.min(2.0, speed)))))
      }

      const effPtrMode = pointer.maskDrag ? 4 : config.mouseMode
      const u = stepMat.uniforms
      u.uOrigin.value = originTex
      u.uMaskTex.value = primaryMaskTex
      u.uExtraMaskTex.value = extraMaskState.tex
      u.uHasExtraMask.value = extraMaskState.active ? 1 : 0
      u.uGifMaskInvert.value = config.gifMaskInvert ? 1 : 0
      u.uGifMaskUseColor.value = config.gifMaskUseColor ? 1 : 0
      u.uRes.value.set(simW, simH)
      u.uTime.value = timeSec
      u.uBeat.value = beat
      u.uMode.value = config.mode
      u.uDoDisplace.value = doDisplace ? 1 : 0
      u.uSpeed.value = speed
      u.uStrength.value = strength
      u.uAngle.value = angleRad
      u.uThreshMin.value = threshMin
      u.uThreshMax.value = threshMax
      u.uScaleDiv.value = scaleDiv
      u.uScroll.value.set(scrollX, scrollY)
      u.uZoom.value = zoom
      u.uRotate.value = rotate
      u.uWrapMode.value = config.wrapMode
      u.uMaskType.value = config.maskType
      u.uBorderMode.value = config.maskBorderMode
      u.uBorderWidth.value = borderWidth
      u.uEdgeDrift.value = config.edgeDrift
      u.uEdgeForce.value = edgeForce
      u.uMaskPath.value = config.maskPath
      u.uMaskStatic.value = config.maskStatic ? 1 : 0
      u.uMaskPos.value.set(maskX, maskY)
      u.uMaskRot.value = maskRotRad
      u.uMaskSize.value = maskSize
      u.uMaskSides.value = maskSides
      u.uMaskPix.value = maskPix
      u.uMaskMove.value = maskMove
      u.uInject.value = inject
      u.uReturn.value = returnAmt
      u.uDecay.value = decay
      u.uPointer.value.set(pointer.x, pointer.y, pointer.vx, pointer.vy)
      u.uPtrDown.value = (pointer.down && !pointer.maskDrag) ? 1.0 : 0.0
      u.uPtrMode.value = effPtrMode
      u.uPtrRadius.value = mouseRadius
      u.uTintMode.value = config.tintMode
      hexToRgbVec(config.tintColor, u.uTintColor.value)
      u.uTintAmt.value = tintAmt

      for (let s = 0; s < iters; s++) {
        u.uStatePrev.value = stateA.texture
        u.uStepParity.value = (paritySeq++) & 1
        u.uIsFirstSub.value = s === 0 ? 1 : 0
        renderer.setRenderTarget(stateB)
        renderer.render(stepScene, fsCam)
        const tmp = stateA
        stateA = stateB
        stateB = tmp
      }

      pointer.vx *= 0.62
      pointer.vy *= 0.62
      if (Math.abs(pointer.vx) < 0.00002) pointer.vx = 0
      if (Math.abs(pointer.vy) < 0.00002) pointer.vy = 0
    }

    const du = displayMat.uniforms
    du.uState.value = stateA.texture
    du.uMaskTex.value = primaryMaskTex
    du.uExtraMaskTex.value = extraMaskState.tex
    du.uHasExtraMask.value = extraMaskState.active ? 1 : 0
    du.uGifMaskInvert.value = config.gifMaskInvert ? 1 : 0
    du.uRes.value.set(simW, simH)
    du.uTime.value = timeSec
    du.uBeat.value = beat
    du.uAngle.value = angleRad
    du.uMaskType.value = config.maskType
    du.uBorderMode.value = config.maskBorderMode
    du.uBorderWidth.value = borderWidth
    du.uEdgeDrift.value = config.edgeDrift
    du.uEdgeForce.value = edgeForce
    du.uMaskPath.value = config.maskPath
    du.uMaskStatic.value = config.maskStatic ? 1 : 0
    du.uMaskPos.value.set(maskX, maskY)
    du.uMaskRot.value = maskRotRad
    du.uMaskSize.value = maskSize
    du.uMaskSides.value = maskSides
    du.uMaskPix.value = maskPix
    du.uMaskMove.value = maskMove
    du.uInject.value = inject
    du.uShowMask.value = config.showMask ? 1 : 0
    du.uTintMode.value = config.tintMode
    hexToRgbVec(config.tintColor, du.uTintColor.value)
    hexToRgbVec(config.tintBg, du.uTintBg.value)
    du.uTintAmt.value = tintAmt
    du.uPointer.value.set(pointer.x, pointer.y, pointer.vx, pointer.vy)
    du.uPtrActive.value = (pointer.down || pointer.active) ? 1.0 : 0.0
    du.uPtrMaskDrag.value = (pointer.maskDrag || config.mouseMode === 4) && (pointer.down || pointer.active) ? 1.0 : 0.0
    du.uPtrRadius.value = mouseRadius

    const prevColor = new THREE.Color()
    renderer.getClearColor(prevColor)
    const prevAlpha = renderer.getClearAlpha()
    renderer.setClearColor(0x000000, 0)
    renderer.setRenderTarget(outRT)
    renderer.clear()
    renderer.render(displayScene, fsCam)
    renderer.setClearColor(prevColor, prevAlpha)
  }

  function dispose() {
    try {
      for (const entry of mediaSlotCache.values()) entry.dispose?.()
      mediaSlotCache.clear()
      if (stateA) stateA.dispose()
      if (stateB) stateB.dispose()
      if (stepMat) stepMat.dispose()
      if (displayMat) displayMat.dispose()
      if (copyMat) copyMat.dispose()
      if (quadGeo) quadGeo.dispose()
      if (seedTex) seedTex.dispose()
      if (maskTex) maskTex.dispose()
      if (personaTex) personaTex.dispose()
      if (extraTex) extraTex.dispose()
      extraPersonaMap.clear()
      dummyTex.dispose()
    } catch {}
    stateA = null
    stateB = null
    initialized = false
  }

  registerParams()

  return {
    getConfig: cloneConfig,
    applyConfig,
    applyPreset,
    selectSlot,
    nextSlot: () => stepSlot(1),
    prevSlot: () => stepSlot(-1),
    randomSlot,
    addSlot,
    updateSlot,
    removeSlot,
    addExtraMask,
    updateExtraMask,
    toggleExtraMask,
    removeExtraMask,
    rebuildPersona,
    triggerPersonaJump,
    triggerPersonaMutate,
    triggerPersonaCouple,
    getPersonaSnapshot: () => primaryPersona.getSnapshot(),
    setPointer,
    clear: requestClear,
    stampFull: requestStampFull,
    registerParams,
    stepAndRender,
    getRenderTargets: () => [stateA, stateB].filter(Boolean),
    dispose,
  }
}
