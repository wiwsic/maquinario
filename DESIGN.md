# MAQUINÁRIO × WiW — DESIGN.md

> Contrato permanente de Design Engineering, Identidade Visual e Ergonomia de Palco para o **Maquinário** (Estação Visual Modular Layer-First · `wiwsic/maquinario`).  
> Todo agente, contribuidor ou sessão futura deve obedecer integralmente às regras abaixo.

---

## 1. Personalidade & Regra Anti-IA (Floor Gates)

O Maquinário é um **instrumento modular de performance visual ao vivo**, não um SaaS nem uma landing page.

- **Zero emojis** em toda a interface (100% substituídos pela família SVG ortogonal `MqIcon.svelte`).
- **Textos secos de equipamento**: rótulos curtos, diretos, sem parágrafos explicativos de chatbot.
- **Cantos retos (`2px`)** no tema padrão WiW e **LEDs quadrados (`5×5px`)** para sinalização real de estado.
- **Tipografia disciplinada**:
  - `IBM Plex Mono` para controles, cabeçalhos de painel, badges e leituras numéricas (sempre com `font-variant-numeric: tabular-nums` para evitar tremor de dígitos).
  - `IBM Plex Serif` reservada exclusivamente para títulos editoriais e identidade institucional.
- **Marca oficial**:
  - `M-01` (WiW invertido puro) no Topbar e Favicon — com versão óptica `24×18` (`shape-rendering="crispEdges"`) em tamanhos `≤ 24px`.
  - `M-02` (Placa Chassi) no ícone `.EXE` desktop Windows/Linux/macOS.

---

## 2. Hierarquia de 4 Superfícies

Nunca empilhar bordas duplicadas para o mesmo grupo funcional (regra de **1 borda por módulo**):

1. `--void`: fundo do chassi / canaletas de faders / fundo de preview.
2. `--bg`: mesa de trabalho principal.
3. `--panel`: módulos, boxes do grid e popovers ancorados.
4. `--card` / `--card-hi`: controles interativos e estado elevado (*hover*).

---

## 3. Disciplina Cromática & Temas Comutáveis

O tema padrão (**WiW Escuro**) nunca deve ser alterado em sua essência (Grafite + Papel `#ede7dc` + 1 acento ativo Ouro `#dfb06a` + Carmim `#d9624c` reservado a **NO AR / Alerta**).

Os 4 temas comutáveis (`default`, `braun`, `optical`, `broadcast`) × 2 modos (`dark`, `light`) são definidos em `packages/studio/src/themes.css` e devem respeitar o **Piso WCAG**:
- `--ink` sobre `--panel`: mínimo `7:1` (AAA).
- `--muted` sobre `--panel`: mínimo `4.5:1` (AA).
- `--inv-ink` sobre `--accent`: mínimo `4.5:1` (AA).

### Semântica de LED (`5×5px`)
- `--dim`: inativo / standby.
- `--gold` (`--accent`): selecionado / edição / ativo.
- `--red`: **NO AR (PGM)** / Blackout / alerta crítico.
- Modulado por Áudio/LFO/ML: sinalizado por ponto ativo + barra viva em tempo real.

---

## 4. Tactilidade de Hardware & Micro-interações

Inspirado em design engineering de instrumentos (Linear / Vercel / Teenage Engineering):

- **Curva padrão de hardware**: `cubic-bezier(0.2, 0.8, 0.2, 1)` entre `90ms` (clique tátil `scale(0.97)`) e `140–170ms` (popovers e painéis). Nunca usar *springs* elásticos lentos nem curvas lineares robóticas.
- **Zero Layout Shift (CLS = 0.000)**:
  - Catálogos expansíveis dentro do Inspetor (Post-FX, Paletas, VisionML) abrem como **popovers ancorados na origem (`transform-origin: top right`)** sobrepondo sem empurrar os sliders abaixo.
- **Gestos de equipamento**:
  - `Shift + arraste` em sliders, blocos, knobs e XY Morph = **ajuste fino `0.1×`** (com indicador visual imediato).
  - `Scroll (roda do mouse)` sobre controles numéricos = incremento/decremento preciso.
  - `Duplo clique` no controle/valor = reset instantâneo ao valor padrão.
  - `XY Morph Pad` exibe a trilha SVG gravada em tempo real durante gravação/playback de loop.
- **Transições FLIP (`packages/studio/src/lib/apofenia/flip.ts`)**:
  - Troca de presets de layout (`Estúdio 3-Col`, `Bento Topo`, `Split Criativo`), expansão de box em modo foco e reordenação de camadas na árvore usam FLIP acelerado por GPU (`transform`).
- **Acessibilidade e Movimento Reduzido**:
  - Foco de teclado nítido (`:focus-visible` com outline `2px` no acento).
  - Respeito estrito a `@media (prefers-reduced-motion: reduce)` desligando FLIP e micro-animações automaticamente.

---

## 5. Engenharia Óptica de Ícones SVG (`MqIcon.svelte`)

- Grade estrita `24×24` com coordenadas inteiras (sem valores fracionários tipo `10.2 / 3.6` que borram em monitores 1×).
- Espessura uniforme `2px` (ou `1.75px` apenas quando explícito) com `stroke-linecap="square"` e módulo quadrado `4×4` no ponto ativo.
- *Overshoot* óptico de `+0.5–1px` em triângulos e formas apontadas (`fx`, `persona`) para igualar peso visual aos ícones quadrados vizinhos.
