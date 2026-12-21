// ═══════════════════════════════════════════════════════════════════════════
// MANIFEST DO VJ SET — a playlist de faixas, em ordem.
//
// Cada faixa: { name, type, src }
//   - type é só rótulo (hydra | three | url).
//   - src é a página isolada que o host carrega no iframe.
//
// Hydra:  scenes/hydra/hydra.html?id=NOME  (NOME definido em hydra/scripts.js)
// three:  qualquer página própria (ex.: o bundle novoeu com ?vj=1 = modo kiosk)
//
// Physarum com preset salvo no LAB (params + post-FX + mapa MIDI):
//   { name: "MEU LOOK", type: "three",
//     src: "scenes/novoeu/index.html?vj=1&preset=presets/MEU.json" }
//
// Reordene à vontade. Teclas 1-9/0 saltam direto p/ a faixa N. ←/→ navega.
// ═══════════════════════════════════════════════════════════════════════════
window.VJ_TRACKS = [
  { name: "CHAOS1",     type: "hydra", src: "scenes/hydra/hydra.html?id=CHAOS1" },
  { name: "CHAOS2",     type: "hydra", src: "scenes/hydra/hydra.html?id=CHAOS2" },
  { name: "CHAOS3",     type: "hydra", src: "scenes/hydra/hydra.html?id=CHAOS3" },
  { name: "CHAOS4",     type: "hydra", src: "scenes/hydra/hydra.html?id=CHAOS4" },
  { name: "ENTIDADE",   type: "hydra", src: "scenes/hydra/hydra.html?id=ENTIDADE" },
  { name: "NEON1",      type: "hydra", src: "scenes/hydra/hydra.html?id=NEON1" },
  { name: "TRIANGLES1", type: "hydra", src: "scenes/hydra/hydra.html?id=TRIANGLES1" },
  { name: "PHYSARUM",    type: "three", src: "scenes/novoeu/index.html?vj=1" },
  { name: "PHYSARUM-36", type: "three", src: "scenes/novoeu/index.html?vj=1&profile=36" },
];

// Faixa de emergência (CC55 / Esc). Gradiente simples do Hydra.
window.VJ_FALLBACK = { name: "FALLBACK", type: "hydra", src: "scenes/hydra/hydra.html" };
