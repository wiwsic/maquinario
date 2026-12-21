# Maquinário — Estação Visual Modular

> *Inspirado em **Máquina e Imaginário** (Arlindo Machado, 1993) e na linhagem brasileira de arte computacional e cibernética.*

**Maquinário** é uma estação audiovisual open-source de performance ao vivo (VJing, projeção mapeada, live-coding e instalação) construída com arquitetura **Dual-Engine A/B** em GPU **16-bit Half-Float (`RGBA16F`)**, separando UI, motor de palco (**Deck A · PGM**) e preparação ao vivo (**Deck B · PVW**).

## Destaques Arquiteturais
- **Dual-Engine A/B real:** edite Post-FX, camadas, parâmetros, câmeras e Cues no **Deck B (Prévia)** ao vivo enquanto o **Deck A (No Ar)** segue cravado no telão sem perder 1 frame.
- **Pipeline 16-bit Half-Float (`RGBA16F`) + Mixer GPU A↔B:** 8 transições GLSL estilo Resolume (*Crossfade, Additive Dissolve, Luma Wipe, Difference, Displacement Warp, RGB Split Cut, Zoom Blur, Dip to Black*).
- **Motores Unificados:** Hydra live-coding, p5.js v2, Three.js 3D + Shaders Planos, Physarum GPU + `PHYSARIUM-v2` (agentes autônomos), Câmera UVC e Compositor de Camadas GPU (Vídeo, GIF, Imagem, Câmera, Tipografia com 23 fontes).
- **42 Shaders Post-FX empilháveis** (Cena + ★ Master Bus) com paletas curadas, modulação de áudio/BPM e Virtual MIDI + XY Morph Pad.
- **Desktop Nativo (Electron + Rust `napi-rs`):** projeção multi-monitor borderless sem throttling de navegador, MIDI hot-plug, OSC, Ableton Link e Spout2/Syphon.
- **Separação Limpa de Dados (`UserData`):** seus sets, cenas salvas e mídias ficam fora do código-fonte (`~/Documents/Maquinario` ou `MAQUINARIO_DATA_DIR`).

## Desenvolvimento Rápido
```bash
npm install
npm run build
npm run dev:web       # Servidor Web + Cockpit (http://localhost:8124)
npm run dev:desktop   # App Desktop Electron
npm test              # Testes automatizados (unitários + integração)
```
