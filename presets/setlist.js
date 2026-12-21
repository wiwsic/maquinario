// ═══════════════════════════════════════════════════════════════════════════
// SETLIST do Apofenia — lista PLANA, na ordem do show.
// CC61/62 (e ←/→) andam por todas as faixas; 1-9/0 salta direto.
//
// Tipos de faixa:
//   { name, type: "hydra",    script: "NOME" }   → script de scenes/hydra/scripts.js
//       opcional: fx: "engrave" | "feedback" | "ascii" | "halftone" | "contours" | "relief" | "none"
//                 (sem fx, o efeito escolhido ao vivo persiste entre faixas hydra)
//       opcional: scale: 0.25..1.0 (padrão no ?set=1: 0.65; também aceita ?scale=0.75 na URL)
//                 ex.: { name: "CHAOS1", type: "hydra", script: "CHAOS1", scale: 0.6 }
//   { name, type: "p5",       sketch: "NOME" }   → sketch p5.js (v2.4.0) de scenes/p5/scripts.js
//       opcional: fx, scale (mesmas opções das faixas hydra; usa window.vj + MIDI)
//   { name, type: "camera",   style: "pelicula-bw" } → câmera ao vivo / placa de captura UVC
//       opcional: style ("pelicula-bw" | "silhouette" | "invert-bw" | "raw"), deviceId, fx, scale
//   { name, type: "physarum", preset: "presets/X.json" } → comp exportada do lab
//       (o caminho é relativo a scenes/novoeu/)
//
// Reordene/adicione à vontade — só editar este arquivo e recarregar a página.
// ═══════════════════════════════════════════════════════════════════════════
window.VJ_SET_CONFIG = {
  hydraScale: 0.65,      // renderScale padrão nas faixas Hydra (0.25..1.0; ajuste ao vivo com -/+ ou [/])
  scaleDownCC: null,     // opcional: nº do CC MIDI (@127) para diminuir renderScale ao vivo
  scaleUpCC: null,       // opcional: nº do CC MIDI (@127) para aumentar renderScale ao vivo
  killOverlaysCC: null,  // opcional: nº do CC MIDI (@127) para Kill All Overlays (esconde img/vid + escala 100%)
}

window.VJ_SETLIST = [
  { name: "CHAOS1",     type: "hydra", script: "CHAOS1" },
  { name: "CHAOS2",     type: "hydra", script: "CHAOS2" },
  { name: "CHAOS3",     type: "hydra", script: "CHAOS3" },
  { name: "CHAOS4",     type: "hydra", script: "CHAOS4" },
  { name: "ENTIDADE",   type: "hydra", script: "ENTIDADE" },
  { name: "NEON1",      type: "hydra", script: "NEON1" },
  { name: "TRIANGLES1", type: "hydra", script: "TRIANGLES1" },
  { name: "P5 RINGS",       type: "p5",    sketch: "PELICULA_RINGS" },
  { name: "P5 METABALLS",   type: "p5",    sketch: "METABALLS",          fx: "none" },
  { name: "P5 LISSAJOUS",   type: "p5",    sketch: "LISSAJOUS",          fx: "none" },
  { name: "P5 MONOLITHS",   type: "p5",    sketch: "MONOLITHS",          fx: "mezzotint" },
  { name: "P5 MOIRE",       type: "p5",    sketch: "MOIRE_WAVES",        fx: "relight-3d" },
  { name: "P5 FILOTAXIA",   type: "p5",    sketch: "PHYLLOTAXIS",        fx: "pixel-sort" },
  { name: "P5 SLIT-SCAN",   type: "p5",    sketch: "SLIT_CURTAINS",      fx: "bayer-1bit" },
  { name: "P5 VORONOI",     type: "p5",    sketch: "VORONOI_CELLS",      fx: "atkinson-1bit" },
  { name: "P5 TUNEL 3D",    type: "p5",    sketch: "PERSPECTIVE_TUNNEL", fx: "lidar-3d" },
  { name: "P5 ENXAME",      type: "p5",    sketch: "MAGNETIC_SWARM",     fx: "bayer-1bit" },
  { name: "P5 ORIGAMI",     type: "p5",    sketch: "ORIGAMI_FACETS",     fx: "marching-iso" },
  { name: "P5 CHLADNI",     type: "p5",    sketch: "CHLADNI_PLATE",      fx: "mezzotint" },
  { name: "3D TOROIDE",     type: "three", sketch: "TORUS_SCULPT",       fx: "atkinson-1bit" },
  { name: "3D MAR TOPO",    type: "three", sketch: "TOPO_SEA",           fx: "mezzotint" },
  { name: "3D GIMBALS",     type: "three", sketch: "GIMBAL_CATHEDRAL",   fx: "sobel-topo" },
  { name: "3D COROA ONDAS", type: "three", sketch: "WAVE_CROWN",         fx: "mezzotint" },
  { name: "3D TUNEL HEX",   type: "three", sketch: "HEX_TUNNEL",         fx: "lidar-3d" },
  { name: "3D CHLADNI",     type: "three", sketch: "CHLADNI_3D",         fx: "mezzotint" },
  { name: "BL1", type: "physarum", preset: "presets/bl1.json" },
  { name: "GR1", type: "physarum", preset: "presets/gr1.json" },
  { name: "PB1", type: "physarum", preset: "presets/pb1.json" },
  { name: "RD1", type: "physarum", preset: "presets/rd1.json" },
  { name: "SL1", type: "physarum", preset: "presets/sl1.json" },
]
