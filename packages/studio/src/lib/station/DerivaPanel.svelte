<script lang="ts">
  /**
   * DerivaPanel — Painel dedicado do Motor DERIVA v2:
   *   1. Máscara & Bordas (Preview animado expansível + 14 formas + 6 bordas + 7 derivações por borda + trajetória)
   *   2. Fontes / Slots (Abaixo + Vídeo + GIF + Imagem + Câmera + Texto + Geradores com troca instantânea)
   *   3. Motor & Vel. (Presets + Velocidade Hero + 6 algoritmos + 25 controles em Blocos/Knobs/Faders)
   *   4. Ponteiro & Cor (5 modos mouse + RGB Color Picker + 4 modos de cor)
   */
  import { stageBridge } from '$lib/apofenia/bridge.svelte';
  import ParamControlDeck, { type ParamItem, type ParamSection } from './ParamControlDeck.svelte';
  import DerivaMaskPreview from './DerivaMaskPreview.svelte';
  import MqIcon from './MqIcon.svelte';

  let {
    scope = 'scene',
    node,
    selectedInfo,
    onOpenMod,
  }: {
    scope?: 'scene' | 'master';
    node: any;
    selectedInfo: any;
    onOpenMod?: (
      ev: MouseEvent,
      key: string,
      label: string,
      ltNodeId?: string,
      ltScope?: 'scene' | 'master',
      paramMeta?: { min: number; max: number; step?: number; value: number }
    ) => void;
  } = $props();

  let st = $derived(stageBridge.state);
  let sParams = $derived<any[]>(selectedInfo?.sceneParams || []);
  let dCfg = $derived<any>(
    selectedInfo?.derivaConfig ||
    node?.source?.derivaConfig || {
      seed: 'chaos',
      maskType: 1,
      maskBorderMode: 0,
      edgeDrift: 0,
      maskPath: 0,
      mode: 0,
      wrapMode: 0,
      showMask: false,
      frozen: false,
      preset: 'chaos-portal',
      mouseMode: 0,
      tintMode: 0,
      tintColor: '#dfb06a',
      tintBg: '#12100e',
      activeSlotId: 'slot-chaos',
      sourceSlots: [],
    }
  );

  let sectionTab = $state<'mask' | 'slots' | 'motor' | 'pointer'>('mask');
  let addSlotOpen = $state(false);
  let addSlotTab = $state<'quick' | 'acervo' | 'text'>('quick');
  let gifCat = $state<'all' | '3d' | 'opart' | 'bio' | 'hardware' | 'pixel' | 'acervo'>('all');
  let gifGalleryOpen = $state(true);
  let uploadingGifMask = $state(false);
  let newTextDraft = $state('MAQUINÁRIO');
  let newTextColor = $state('#ede7dc');
  let newTextBg = $state('#0e0d0c');
  let uploading = $state(false);

  const DERIVA_GIF_CATS = [
    { id: 'all',      label: 'Todos (20)' },
    { id: '3d',       label: '3D' },
    { id: 'opart',    label: 'Op-Art' },
    { id: 'bio',      label: 'Bio' },
    { id: 'hardware', label: 'WiW' },
    { id: 'pixel',    label: 'Pixel' },
    { id: 'acervo',   label: 'Acervo' },
  ] as const;

  const CURATED_GIF_MASKS = [
    { id: '01-cubo-wireframe',  cat: '3d',       name: 'Cubo 3D Rotativo',     src: '/masks/gifs/01-cubo-wireframe.gif' },
    { id: '02-octaedro-cristal',cat: '3d',       name: 'Octaedro Cristalino',  src: '/masks/gifs/02-octaedro-cristal.gif' },
    { id: '03-toroide-aneis',   cat: '3d',       name: 'Toroide 3D',           src: '/masks/gifs/03-toroide-aneis.gif' },
    { id: '04-escada-escher',   cat: '3d',       name: 'Escada Isométrica',    src: '/masks/gifs/04-escada-escher.gif' },
    { id: '05-espiral-cinetica',cat: 'opart',    name: 'Espiral Cinética',     src: '/masks/gifs/05-espiral-cinetica.gif' },
    { id: '06-ondas-radar',     cat: 'opart',    name: 'Ondas Concêntricas',   src: '/masks/gifs/06-ondas-radar.gif' },
    { id: '07-iris-obturador',  cat: 'opart',    name: 'Íris Obturador 8×',    src: '/masks/gifs/07-iris-obturador.gif' },
    { id: '08-tunel-quadrado',  cat: 'opart',    name: 'Túnel Perspectiva',    src: '/masks/gifs/08-tunel-quadrado.gif' },
    { id: '09-olho-cinetico',   cat: 'bio',      name: 'Olho Cinético',        src: '/masks/gifs/09-olho-cinetico.gif' },
    { id: '10-mao-aberta',      cat: 'bio',      name: 'Mão / Palma Brutal',   src: '/masks/gifs/10-mao-aberta.gif' },
    { id: '11-medusa-bio',      cat: 'bio',      name: 'Medusa / Tentáculos',  src: '/masks/gifs/11-medusa-bio.gif' },
    { id: '12-dupla-helice',    cat: 'bio',      name: 'Dupla Hélice DNA',     src: '/masks/gifs/12-dupla-helice.gif' },
    { id: '13-wiw-maquinario',  cat: 'hardware', name: 'Monograma WiW / M',    src: '/masks/gifs/13-wiw-maquinario.gif' },
    { id: '14-mira-tatica',     cat: 'hardware', name: 'Mira Tática HUD',      src: '/masks/gifs/14-mira-tatica.gif' },
    { id: '15-raio-descarga',   cat: 'hardware', name: 'Raio / Descarga',      src: '/masks/gifs/15-raio-descarga.gif' },
    { id: '16-engrenagem-12',   cat: 'hardware', name: 'Engrenagem 12 Dentes', src: '/masks/gifs/16-engrenagem-12.gif' },
    { id: '17-barras-codigo',   cat: 'pixel',    name: 'Código de Barras',     src: '/masks/gifs/17-barras-codigo.gif' },
    { id: '18-cascata-pixels',  cat: 'pixel',    name: 'Cascata de Blocos',    src: '/masks/gifs/18-cascata-pixels.gif' },
    { id: '19-espectro-audio',  cat: 'pixel',    name: 'Espectro Equalizador', src: '/masks/gifs/19-espectro-audio.gif' },
    { id: '20-estrela-morfose', cat: 'pixel',    name: 'Estrela Morfose 3→8',  src: '/masks/gifs/20-estrela-morfose.gif' },
  ];

  const DERIVA_PRESET_BTNS = [
    { id: 'persona-walk',    label: 'Persona · Corpos' },
    { id: 'gif-alpha-cube',  label: 'GIF Alpha · Cubo 3D' },
    { id: 'chaos-portal',    label: 'Portal · Sort' },
    { id: 'cube-3axis',      label: 'Cubo 3D · 3 Eixos' },
    { id: 'square-split4',   label: 'Quadrado · 4 Bordas' },
    { id: 'triangle-radial', label: 'Triângulo · Radial' },
    { id: 'below-portal',    label: 'Abaixo · Sort' },
    { id: 'chaos-5layers',   label: '5 Portais · Espiral' },
    { id: 'halo-melt',       label: 'Anel · Melt' },
    { id: 'asendorf-full',   label: 'Asendorf Cheio' },
  ];
  const DERIVA_MASK_BTNS = [
    { id: 15, label: 'Persona · Corpos', highlight: true, full: true },
    { id: 16, label: 'MorphSVG · Formas Vivas', highlight: true, full: true },
    { id: 14, label: 'GIF Alpha (Sem Fundo)', highlight: true, full: true },
    { id: 10, label: 'Quadrado',   highlight: true },
    { id: 11, label: 'Triângulo',  highlight: true },
    { id: 12, label: 'Redondo',    highlight: true },
    { id: 13, label: 'Cubo 3D',    highlight: true },
    { id: 1,  label: 'Portal' },
    { id: 2,  label: '5 Portais' },
    { id: 6,  label: 'Anel / Halo' },
    { id: 7,  label: 'Cruz / Mira' },
    { id: 3,  label: 'Fenda Slit' },
    { id: 8,  label: 'Persiana' },
    { id: 9,  label: 'Estrela' },
    { id: 4,  label: 'Ilhas Ruído' },
    { id: 0,  label: 'Tela Cheia' },
    { id: 5,  label: 'Só Pincel' },
  ];
  const MORPH_SHAPE_BTNS = [
    { id: 0, label: 'W-Monólito' },
    { id: 1, label: 'Estrela 8×' },
    { id: 2, label: 'Hexágono' },
    { id: 3, label: 'Cruz' },
    { id: 4, label: 'Triângulo' },
  ];
  const PERSONA_STYLE_BTNS = [
    { id: 'hybrid',     label: 'Híbrido' },
    { id: 'skeleton',   label: 'Esqueleto' },
    { id: 'silhouette', label: 'Silhueta' },
  ];
  const PERSONA_BODY_BTNS = [
    { id: 'auto',      label: 'Misto' },
    { id: 'human',     label: 'Humano' },
    { id: 'longlimb',  label: 'Alongado' },
    { id: 'quadruped', label: 'Quadrúpede' },
    { id: 'multiarm',  label: 'Multi-Braços' },
    { id: 'colossus',  label: 'Colosso' },
    { id: 'mutant',    label: 'Mutante' },
  ];
  const PERSONA_MOVE_BTNS = [
    { id: 'autonomous', label: 'Autônomo' },
    { id: 'walk',       label: 'Caminhar' },
    { id: 'run',        label: 'Correr' },
    { id: 'jump',       label: 'Saltos' },
    { id: 'dance',      label: 'Gesto' },
  ];
  const EXTRA_MASK_QUICK_BTNS = [
    { kind: 'rect',     label: '+ Retângulo' },
    { kind: 'circle',   label: '+ Redondo' },
    { kind: 'triangle', label: '+ Triângulo' },
    { kind: 'cube',     label: '+ Cubo 3D' },
    { kind: 'gif',      label: '+ GIF' },
    { kind: 'persona',  label: '+ Persona' },
  ];
  let selectedExtraId = $state<string>('');
  let extraMasks = $derived<any[]>(Array.isArray(dCfg.extraMasks) ? dCfg.extraMasks : []);
  let selectedExtraMask = $derived<any>(
    extraMasks.find((m: any) => m.id === selectedExtraId) || extraMasks[extraMasks.length - 1] || null
  );
  const DERIVA_BORDER_BTNS = [
    { id: 0, label: 'Cheio' },
    { id: 1, label: 'Contorno' },
    { id: 2, label: 'Dupla Borda' },
    { id: 3, label: 'Tracejado' },
    { id: 4, label: 'Serrilhado' },
    { id: 5, label: 'Suave' },
  ];
  const DERIVA_EDGE_DRIFT_BTNS = [
    { id: 0, label: 'Uniforme' },
    { id: 1, label: 'Radial (Fora)' },
    { id: 2, label: 'Implosão' },
    { id: 3, label: 'Tangencial' },
    { id: 4, label: 'Cubo 3-Eixos' },
    { id: 5, label: 'Split 4-Bordas' },
    { id: 6, label: 'Borda ⊥ Miolo' },
  ];
  const DERIVA_MASK_PATH_BTNS = [
    { id: 0, label: 'Órbita' },
    { id: 1, label: 'Fixo X/Y' },
    { id: 2, label: 'Varre H' },
    { id: 3, label: 'Varre V' },
    { id: 4, label: 'Espiral' },
    { id: 5, label: 'Errático' },
  ];
  const DERIVA_MODE_BTNS = [
    { id: 0, label: 'ASDF Sort' },
    { id: 1, label: 'Melt' },
    { id: 2, label: 'Monogrid' },
    { id: 3, label: 'CHAOS' },
    { id: 4, label: 'Areia' },
    { id: 5, label: 'Curl' },
  ];
  const DERIVA_WRAP_BTNS = [
    { id: 0, label: 'Wrap' },
    { id: 1, label: 'Espelho' },
    { id: 2, label: 'Preto' },
  ];
  const DERIVA_MOUSE_BTNS = [
    { id: 0, icon: 'push',   label: 'Empurrar',      tip: 'Empurrar pixels no preview' },
    { id: 1, icon: 'stamp',  label: 'Carimbar',      tip: 'Carimbar fonte ativa no cursor' },
    { id: 2, icon: 'return', label: 'Retorno',       tip: 'Puxar pixels de volta à origem' },
    { id: 3, icon: 'erase',  label: 'Apagar',        tip: 'Escavar vazio sob o cursor' },
    { id: 4, icon: 'mask',   label: 'Mover Máscara', tip: 'Arrastar posição X/Y da máscara' },
  ];
  const DERIVA_TINT_BTNS = [
    { id: 0, label: 'Original' },
    { id: 1, label: 'Tingir' },
    { id: 2, label: 'Duotone' },
    { id: 3, label: 'Só Rastro' },
  ];
  const DERIVA_RGB_SWATCHES = [
    { label: 'Ouro',    hex: '#dfb06a' },
    { label: 'Carmim',  hex: '#d9624c' },
    { label: 'Cobalto', hex: '#789cf5' },
    { label: 'Violeta', hex: '#b08af7' },
    { label: 'Ciano',   hex: '#4dc9e6' },
    { label: 'Magenta', hex: '#f054b8' },
    { label: 'Rubi',    hex: '#ff384c' },
    { label: 'Papel',   hex: '#ede7dc' },
  ];
  const DERIVA_SPEED_PRESETS = [
    { v: 0.15, lbl: '0.15×' },
    { v: 0.5,  lbl: '0.5×' },
    { v: 1.0,  lbl: '1×' },
    { v: 2.0,  lbl: '2×' },
    { v: 3.5,  lbl: '3.5×' },
  ];

  const QUICK_SLOT_TYPES = [
    { kind: 'below',     name: 'Camadas Abaixo', icon: 'layers', desc: 'Captura ao vivo abaixo' },
    { kind: 'camera',    name: 'Câmera UVC',     icon: 'camera', desc: 'Webcam ao vivo' },
    { kind: 'chaos',     name: 'CHAOS',          icon: 'hydra',  desc: 'Oscilador cromático' },
    { kind: 'editorial', name: 'Editorial',      icon: 'image',  desc: 'Horizonte gráfico' },
    { kind: 'brutalist', name: 'Brutal',         icon: 'grid',   desc: 'Grade modular' },
    { kind: 'typo',      name: 'Tipo DERIVA',    icon: 'text',   desc: 'Cartaz tipográfico' },
    { kind: 'rings',     name: 'Anéis',          icon: 'create', desc: 'Círculos concêntricos' },
  ];

  function slotIcon(kind: string): string {
    if (kind === 'below') return 'layers';
    if (kind === 'camera') return 'camera';
    if (kind === 'video') return 'video';
    if (kind === 'gif') return 'gif';
    if (kind === 'image') return 'image';
    if (kind === 'text' || kind === 'typo') return 'text';
    if (kind === 'chaos') return 'hydra';
    return 'deriva';
  }

  function send(action: string, payload?: any) {
    stageBridge.send(action, payload);
  }
  function derivaCmd(action: string, data?: any) {
    if (!node) return;
    send('ltDerivaAction', { scope, id: node.id, action, data });
  }
  function setParam(name: string, val: number) {
    const found = sParams.find((p: any) => p.name === name);
    const key = found ? found.key : `scene:${name}`;
    send('ltSetNodeSourceParam', { scope, id: node.id, key, value: val });
  }
  function getParamNum(name: string, fallback: number): number {
    const found = sParams.find((p: any) => p.name === name);
    return found !== undefined ? Number(found.value) : fallback;
  }
  function getParamObj(name: string): any {
    return sParams.find((p: any) => p.name === name) || null;
  }

  function hexToRgb255(hex: string): { r: number; g: number; b: number } {
    const clean = String(hex || '#dfb06a').replace('#', '');
    if (!/^[0-9a-fA-F]{6}$/.test(clean)) return { r: 223, g: 176, b: 106 };
    return {
      r: parseInt(clean.slice(0, 2), 16),
      g: parseInt(clean.slice(2, 4), 16),
      b: parseInt(clean.slice(4, 6), 16),
    };
  }
  function rgb255ToHex(r: number, g: number, b: number): string {
    const ch = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');
    return `#${ch(r)}${ch(g)}${ch(b)}`;
  }

  function buildDerivaSections(params: any[]): ParamSection[] {
    const toItem = (sp: any, accent: string): ParamItem => ({
      key: sp.key,
      name: sp.name,
      label: sp.label || sp.name,
      min: sp.min,
      max: sp.max,
      step: sp.step || 0.01,
      value: sp.value,
      liveValue: sp.liveValue,
      defaultVal: sp.defaultVal,
      accent,
    });
    const byName = new Map(params.map((p: any) => [p.name, p]));
    const pick = (names: string[], accent: string) =>
      names.map((n) => byName.get(n)).filter(Boolean).map((sp) => toItem(sp, accent));
    return [
      { id: 'drift',  title: '01 · Velocidade & Deslocamento', accent: 'var(--gold)', items: pick(['speed', 'strength', 'steps', 'angleDeg', 'threshMin', 'threshMax', 'scaleDiv'], 'var(--gold)') },
      { id: 'mask',   title: '02 · Máscara, Borda & Direção',  accent: 'var(--gold)', items: pick(['maskSize', 'borderWidth', 'edgeForce', 'maskX', 'maskY', 'maskRot', 'maskSides', 'maskPix', 'maskMove', 'inject'], 'var(--gold)') },
      { id: 'global', title: '03 · Forças Globais',            accent: 'var(--ink)',  items: pick(['scrollX', 'scrollY', 'zoom', 'rotate'], 'var(--ink)') },
      { id: 'memory', title: '04 · Memória, Ponteiro & Cor',   accent: 'var(--gold)', items: pick(['returnAmt', 'decay', 'mouseRadius', 'tintAmt'], 'var(--gold)') },
    ];
  }

  let sourceSlots = $derived<any[]>(Array.isArray(dCfg.sourceSlots) ? dCfg.sourceSlots : []);
  let activeSlot = $derived<any>(sourceSlots.find((s: any) => s.id === dCfg.activeSlotId) || sourceSlots[0] || null);
  let acervoImages = $derived<any[]>(st?.mediaAssets?.images || []);
  let acervoVideos = $derived<any[]>(st?.mediaAssets?.videos || []);
  let filteredCuratedGifs = $derived(
    gifCat === 'all'
      ? CURATED_GIF_MASKS
      : gifCat === 'acervo'
        ? []
        : CURATED_GIF_MASKS.filter(g => g.cat === gifCat)
  );
  let acervoMaskAssets = $derived<any[]>(
    acervoImages.filter((a: any) => /\.(gif|png|webp|svg)(\?|$)/i.test(a.name || a.src || ''))
  );

  async function uploadGifMaskFile(ev: Event) {
    const input = ev.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    uploadingGifMask = true;
    try {
      const r = await fetch('/api/media/upload', {
        method: 'POST',
        headers: {
          'Content-Type': file.type || 'image/gif',
          'X-File-Name': encodeURIComponent(file.name),
        },
        body: file,
      });
      if (r.ok) {
        const data = await r.json();
        send('mediaRefreshAssets');
        const srcUrl = data?.src || data?.url;
        if (srcUrl) {
          derivaCmd('setConfig', { maskType: 14, gifMaskSrc: srcUrl, gifMaskName: file.name.replace(/\.[^.]+$/, '') });
        }
      }
    } finally {
      uploadingGifMask = false;
      input.value = '';
    }
  }

  async function uploadSlotFile(ev: Event) {
    const input = ev.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    uploading = true;
    try {
      const r = await fetch('/api/media/upload', {
        method: 'POST',
        headers: {
          'Content-Type': file.type || 'application/octet-stream',
          'X-File-Name': encodeURIComponent(file.name),
        },
        body: file,
      });
      if (r.ok) {
        const data = await r.json();
        send('mediaRefreshAssets');
        const srcUrl = data?.src || data?.url;
        if (srcUrl) {
          const kind = file.type.startsWith('video/') ? 'video' : /\.gif$/i.test(file.name) ? 'gif' : 'image';
          derivaCmd('addSlot', { slot: { kind, name: file.name, src: srcUrl }, selectNow: true });
          addSlotOpen = false;
        }
      }
    } finally {
      uploading = false;
      input.value = '';
    }
  }

  let curSpeed = $derived(getParamNum('speed', 1.0));
  let curBorderWidth = $derived(getParamNum('borderWidth', 0.035));
  let curEdgeForce = $derived(getParamNum('edgeForce', 0.85));
  let curMaskSize = $derived(getParamNum('maskSize', 0.22));
  let curMaskX = $derived(getParamNum('maskX', 0));
  let curMaskY = $derived(getParamNum('maskY', 0));
  let curMaskRot = $derived(getParamNum('maskRot', 0));
  let curMaskSides = $derived(getParamNum('maskSides', 32));
  let curMaskPix = $derived(getParamNum('maskPix', 0.58));
  let curMaskMove = $derived(getParamNum('maskMove', 0.45));
  let curInject = $derived(getParamNum('inject', 0.92));
  let curAngleDeg = $derived(getParamNum('angleDeg', 90));
  let curTintAmt = $derived(getParamNum('tintAmt', 0));
  let rgb = $derived(hexToRgb255(dCfg.tintColor || '#dfb06a'));
</script>

<div class="dp-root">
  <!-- ═══ TOP ACTION BAR (SEMPRE ACESSÍVEL) ════════════════════════════════ -->
  <div class="dp-top">
    <div class="mq-row" style="gap:5px;">
      <span class="dp-brand"><MqIcon name="deriva" size={13} /> DERIVA</span>
      {#if activeSlot}
        <span class="mq-pill hdr" title="Fonte ativa sendo carimbada pela máscara">
          <MqIcon name={slotIcon(activeSlot.kind)} size={10} /> {activeSlot.name}
        </span>
      {/if}
    </div>
    <div class="mq-row" style="gap:4px;">
      <button type="button" class="mq-btn mini primary" onclick={() => derivaCmd('clear')} title="Zerar e deixar a máscara popular do zero"><MqIcon name="seed-void" size={11} /> Popular</button>
      <button type="button" class="mq-btn mini" onclick={() => derivaCmd('stampFull')} title="Carimbar fonte cheia"><MqIcon name="seed-full" size={11} /> Cheio</button>
      <button type="button" class="mq-btn mini {dCfg.frozen ? 'danger on' : ''}" onclick={() => derivaCmd('setConfig', { frozen: !dCfg.frozen })}><MqIcon name={dCfg.frozen ? 'play' : 'pause'} size={11} /> {dCfg.frozen ? 'Retomar' : 'Pausa'}</button>
      <button type="button" class="mq-btn mini {dCfg.showMask ? 'gold-active' : ''}" onclick={() => derivaCmd('setConfig', { showMask: !dCfg.showMask })} title="HUD contorno no canvas"><MqIcon name="eye" size={11} /></button>
    </div>
  </div>

  <!-- ═══ BARRA RÁPIDA: MOUSE NO CANVAS & TRAVAR MÁSCARA (SEMPRE VISÍVEL) ══ -->
  <div class="dp-quick-bar">
    <div class="dp-seg" role="group" aria-label="Modo do Mouse no Canvas">
      <button
        type="button"
        class="dp-seg-btn {Number(dCfg.mouseMode ?? 0) !== 4 ? 'active' : ''}"
        onclick={() => derivaCmd('setConfig', { mouseMode: 0 })}
        title="Arrastar no canvas distorce / empurra pixels"
      ><MqIcon name="push" size={11} /> Mouse: Distorcer</button>
      <button
        type="button"
        class="dp-seg-btn {Number(dCfg.mouseMode ?? 0) === 4 ? 'active' : ''}"
        onclick={() => derivaCmd('setConfig', { mouseMode: 4 })}
        title="Arrastar no canvas posiciona a máscara · Scroll muda tamanho"
      ><MqIcon name="mask" size={11} /> Mover Máscara</button>
    </div>
    <button
      type="button"
      class="mq-btn mini {dCfg.maskStatic ? 'gold-active' : ''}"
      style="padding:5px 8px;"
      onclick={() => derivaCmd('setConfig', { maskStatic: !dCfg.maskStatic })}
      title="Trava 100% movimento, pulsação e deformação das bordas da máscara"
    ><MqIcon name={dCfg.maskStatic ? 'lock' : 'unlock'} size={11} /> {dCfg.maskStatic ? 'Máscara Parada' : 'Parar Máscara'}</button>
  </div>

  <!-- ═══ 4 DEDICATED SUB-SECTIONS (ESPAÇOSAS & ORGANIZADAS) ═══════════════ -->
  <div class="dp-tabs" role="tablist" aria-label="Seções do motor DERIVA">
    <button type="button" class="dp-tab {sectionTab === 'mask' ? 'active' : ''}" onclick={() => (sectionTab = 'mask')}>
      <MqIcon name="mask" size={11} /> Máscara &amp; Bordas
    </button>
    <button type="button" class="dp-tab {sectionTab === 'slots' ? 'active' : ''}" onclick={() => (sectionTab = 'slots')}>
      <MqIcon name="layers" size={11} /> Fontes ({sourceSlots.length})
    </button>
    <button type="button" class="dp-tab {sectionTab === 'motor' ? 'active' : ''}" onclick={() => (sectionTab = 'motor')}>
      <MqIcon name="knobs" size={11} /> Motor &amp; Vel.
    </button>
    <button type="button" class="dp-tab {sectionTab === 'pointer' ? 'active' : ''}" onclick={() => (sectionTab = 'pointer')}>
      <MqIcon name="color" size={11} /> Ponteiro · Cor
    </button>
  </div>

  <!-- ═══ 1 · SEÇÃO EXCLUSIVA: MÁSCARA, BORDAS & PREVIEW ANIMADO ═══════════ -->
  {#if sectionTab === 'mask'}
    <DerivaMaskPreview
      maskType={Number(dCfg.maskType ?? 1)}
      maskBorderMode={Number(dCfg.maskBorderMode ?? 0)}
      edgeDrift={Number(dCfg.edgeDrift ?? 0)}
      maskPath={Number(dCfg.maskPath ?? 0)}
      maskSize={curMaskSize}
      borderWidth={curBorderWidth}
      edgeForce={curEdgeForce}
      maskX={curMaskX}
      maskY={curMaskY}
      maskRot={curMaskRot}
      maskSides={curMaskSides}
      maskPix={curMaskPix}
      maskMove={curMaskMove}
      angleDeg={curAngleDeg}
      frozen={Boolean(dCfg.frozen)}
      maskStatic={Boolean(dCfg.maskStatic)}
      gifMaskSrc={dCfg.gifMaskSrc || '/masks/gifs/01-cubo-wireframe.gif'}
      gifMaskInvert={Boolean(dCfg.gifMaskInvert)}
      gifMaskSpeed={Number(dCfg.gifMaskSpeed ?? 1.0)}
      personaStyle={dCfg.personaStyle || 'hybrid'}
      personaBody={dCfg.personaBody || 'auto'}
      personaMove={dCfg.personaMove || 'autonomous'}
      personaCount={Number(dCfg.personaCount ?? 1)}
      personaSpeed={Number(dCfg.personaSpeed ?? 1.0)}
      personaMutation={Number(dCfg.personaMutation ?? 0.2)}
      personaInteract={dCfg.personaInteract !== false}
      personaAutoCycle={dCfg.personaAutoCycle !== false}
      {extraMasks}
      onMoveMask={(mx, my) => { setParam('maskX', mx); setParam('maskY', my); }}
      onScaleMask={(d) => setParam('maskSize', Math.max(0.02, Math.min(0.85, curMaskSize + d)))}
      onToggleStatic={() => derivaCmd('setConfig', { maskStatic: !dCfg.maskStatic })}
    />

    <!-- ═══ SEÇÃO DEDICADA: PERSONA · CORPOS, ESQUELETOS & MUTAÇÕES (TOPO!) ══ -->
    {#if Number(dCfg.maskType) === 15}
      <div class="dp-card dp-gif-card">
        <div class="mq-row" style="justify-content:space-between; gap:4px; flex-wrap:wrap;">
          <span class="dp-sec-lbl" style="color:var(--gold);">PERSONA · CORPOS &amp; ESQUELETOS</span>
          <div class="mq-row" style="gap:3px;">
            <button type="button" class="mq-btn mini" onclick={() => derivaCmd('triggerPersonaJump')} title="Disparar salto em todos os corpos">Saltar</button>
            <button type="button" class="mq-btn mini" onclick={() => derivaCmd('triggerPersonaCouple')} title="Aproximar e acoplar 2 corpos por simbiose">Acoplar</button>
            <button type="button" class="mq-btn mini" onclick={() => derivaCmd('triggerPersonaMutate')} title="Disparar pulso de mutação anatômica">Mutar</button>
            <button
              type="button"
              class="mq-btn mini gold-active"
              onclick={() => derivaCmd('rebuildPersona')}
              title="Reconstruir corpos em novas posições, arquétipos e direções"
            ><MqIcon name="reset" size={11} /> Novos</button>
          </div>
        </div>

        <span class="dp-sec-lbl" style="margin:0; color:var(--muted);">ANATOMIA / ESQUELETO (6 + MISTO)</span>
        <div class="dp-grid-3">
          {#each PERSONA_BODY_BTNS as pb (pb.id)}
            <button
              type="button"
              class="dp-key {(dCfg.personaBody || 'auto') === pb.id ? 'active' : ''}"
              onclick={() => derivaCmd('setConfig', { personaBody: pb.id })}
            >{pb.label}</button>
          {/each}
        </div>

        <span class="dp-sec-lbl" style="margin:0; color:var(--muted);">MOVIMENTO &amp; COMPORTAMENTO</span>
        <div class="dp-grid-3">
          {#each PERSONA_MOVE_BTNS as pm (pm.id)}
            <button
              type="button"
              class="dp-key {(dCfg.personaMove || 'autonomous') === pm.id ? 'active' : ''}"
              onclick={() => derivaCmd('setConfig', { personaMove: pm.id })}
            >{pm.label}</button>
          {/each}
        </div>

        <div class="dp-grid-3">
          {#each PERSONA_STYLE_BTNS as ps (ps.id)}
            <button
              type="button"
              class="dp-key {(dCfg.personaStyle || 'hybrid') === ps.id ? 'active' : ''}"
              onclick={() => derivaCmd('setConfig', { personaStyle: ps.id })}
            >{ps.label}</button>
          {/each}
        </div>

        <div class="mq-row" style="justify-content:space-between; gap:6px;">
          <span class="dp-sec-lbl" style="margin:0;">CORPOS SIMULTÂNEOS</span>
          <div class="mq-row" style="gap:3px;">
            {#each [1, 2, 3, 4] as cnt (cnt)}
              <button
                type="button"
                class="mq-btn mini {Number(dCfg.personaCount ?? 1) === cnt ? 'gold-active' : ''}"
                onclick={() => derivaCmd('setConfig', { personaCount: cnt })}
              >{cnt}</button>
            {/each}
          </div>
        </div>

        <div class="dp-slider-row">
          <span class="dp-sec-lbl" style="margin:0;">VELOCIDADE</span>
          <input
            type="range"
            class="st-range"
            min="0.2"
            max="2.5"
            step="0.05"
            value={Number(dCfg.personaSpeed ?? 1.0)}
            oninput={(e) => derivaCmd('setConfig', { personaSpeed: Number((e.currentTarget as HTMLInputElement).value) })}
          />
          <span class="st-mono dp-val">{Number(dCfg.personaSpeed ?? 1.0).toFixed(2)}×</span>
        </div>

        <div class="dp-slider-row">
          <span class="dp-sec-lbl" style="margin:0;">MUTAÇÃO</span>
          <input
            type="range"
            class="st-range"
            min="0"
            max="1"
            step="0.02"
            value={Number(dCfg.personaMutation ?? 0.2)}
            oninput={(e) => derivaCmd('setConfig', { personaMutation: Number((e.currentTarget as HTMLInputElement).value) })}
          />
          <span class="st-mono dp-val">{Math.round(Number(dCfg.personaMutation ?? 0.2) * 100)}%</span>
        </div>

        <div class="mq-row" style="justify-content:space-between; gap:6px; flex-wrap:wrap;">
          <button
            type="button"
            class="mq-btn mini {dCfg.personaInteract !== false ? 'gold-active' : ''}"
            onclick={() => derivaCmd('setConfig', { personaInteract: !(dCfg.personaInteract !== false) })}
            title="Colisões, saltos por cima, acoplamentos por simbiose e contágio de mutação entre 2+ corpos"
          >{dCfg.personaInteract !== false ? 'Colisão / Acoplar: ON' : 'Colisão: OFF'}</button>
          <button
            type="button"
            class="mq-btn mini {dCfg.personaAutoCycle !== false ? 'gold-active' : ''}"
            onclick={() => derivaCmd('setConfig', { personaAutoCycle: !(dCfg.personaAutoCycle !== false) })}
            title="ON = nasce, atravessa, dissolve e renasce aleatoriamente · OFF = contínuo"
          >{dCfg.personaAutoCycle !== false ? 'Ciclo Aleatório: ON' : 'Contínuo'}</button>
        </div>
      </div>
    {/if}

    <!-- Formas da Máscara (17 formas · Persona + MorphSVG + GIF Alpha + Geométricas) -->
    {#if Number(dCfg.maskType) === 16}
      <div class="dp-card" style="border-color:var(--gold); background:rgba(223,176,106,0.06);">
        <div class="mq-row" style="justify-content:space-between; gap:4px;">
          <span class="dp-sec-lbl" style="margin:0; color:var(--gold);">MORPHSVG · FORMAS VIVAS</span>
          <button
            type="button"
            class="mq-btn mini {dCfg.morphAutoBeat !== false ? 'gold-active' : ''}"
            onclick={() => derivaCmd('setConfig', { morphAutoBeat: !(dCfg.morphAutoBeat !== false) })}
          >{dCfg.morphAutoBeat !== false ? 'Auto-Beat: ON' : 'Auto-Beat: OFF'}</button>
        </div>
        <div class="dp-grid-3">
          {#each MORPH_SHAPE_BTNS as ms (ms.id)}
            <button
              type="button"
              class="dp-key {Number(dCfg.morphShape ?? 0) === ms.id ? 'active' : ''}"
              onclick={() => derivaCmd('setConfig', { morphShape: ms.id })}
            >{ms.label}</button>
          {/each}
        </div>
        <div class="dp-slider-row">
          <span class="dp-sec-lbl" style="margin:0;">VELOCIDADE</span>
          <input
            type="range"
            class="st-range"
            min="0.2"
            max="3.0"
            step="0.05"
            value={Number(dCfg.morphSpeed ?? 1.0)}
            oninput={(e) => derivaCmd('setConfig', { morphSpeed: Number((e.currentTarget as HTMLInputElement).value) })}
          />
          <span class="st-mono dp-val">{Number(dCfg.morphSpeed ?? 1.0).toFixed(2)}×</span>
        </div>
      </div>
    {/if}

    <div class="dp-card">
      <div class="mq-row" style="justify-content:space-between;">
        <span class="dp-sec-lbl">MÁSCARA PRINCIPAL (17)</span>
        <button
          type="button"
          class="mq-btn mini"
          onclick={() => { setParam('maskX', 0); setParam('maskY', 0); setParam('maskRot', 0); }}
        ><MqIcon name="mask" size={11} /> Centralizar</button>
      </div>
      <div class="dp-grid-2">
        {#each DERIVA_MASK_BTNS as mk (mk.id)}
          <button
            type="button"
            class="dp-key {Number(dCfg.maskType) === mk.id ? 'active' : ''} {mk.highlight ? 'is-hero' : ''}"
            style={mk.full ? 'grid-column: span 2;' : ''}
            onclick={() => derivaCmd('setConfig', { maskType: mk.id })}
          >
            <span class="mq-led {Number(dCfg.maskType) === mk.id ? 'on' : ''}"></span>
            {#if mk.id === 14}<MqIcon name="gif" size={12} />{/if}
            {#if mk.id === 15}<MqIcon name="persona" size={12} />{/if}
            <span>{mk.label}</span>
          </button>
        {/each}
      </div>
    </div>

    <!-- ═══ SEÇÃO MULTI-MÁSCARA (COMBINAR FORMAS, GIFS & PERSONAS!) ════════ -->
    <div class="dp-card">
      <div class="mq-row" style="justify-content:space-between; gap:6px;">
        <span class="dp-sec-lbl">MULTI-MÁSCARA · EXTRAS ({extraMasks.length}/8)</span>
        <span class="st-mono" style="font-size:9.5px; color:var(--dim);">SOMAR OU RECORTAR</span>
      </div>

      <div class="dp-grid-3">
        {#each EXTRA_MASK_QUICK_BTNS as qb (qb.kind)}
          <button
            type="button"
            class="dp-key"
            disabled={extraMasks.length >= 8}
            onclick={() => {
              derivaCmd('addExtraMask', { mask: { kind: qb.kind } });
            }}
          >{qb.label}</button>
        {/each}
      </div>

      {#if extraMasks.length > 0}
        <div class="dp-extra-list">
          {#each extraMasks as em, idx (em.id)}
            {@const isSel = selectedExtraMask?.id === em.id}
            <div class="dp-extra-row {isSel ? 'is-sel' : ''} {em.enabled === false ? 'is-off' : ''}">
              <button
                type="button"
                class="mq-btn mini"
                style="padding:1px 5px;"
                onclick={() => derivaCmd('toggleExtraMask', em.id)}
                title={em.enabled === false ? 'Ativar máscara' : 'Ocultar máscara'}
              >{em.enabled === false ? '○' : '●'}</button>
              <button
                type="button"
                class="dp-extra-name"
                onclick={() => (selectedExtraId = em.id)}
              >{idx + 1}. {em.name}</button>
              <button
                type="button"
                class="mq-btn mini {em.op === 'subtract' ? 'danger' : 'gold-active'}"
                style="padding:1px 6px;"
                onclick={() => derivaCmd('updateExtraMask', { id: em.id, patch: { op: em.op === 'subtract' ? 'add' : 'subtract' } })}
                title="Alternar entre SOMAR (união) e RECORTAR (subtração)"
              >{em.op === 'subtract' ? '− REC' : '+ SOM'}</button>
              <button
                type="button"
                class="mq-btn mini danger"
                style="padding:1px 5px;"
                onclick={() => derivaCmd('removeExtraMask', em.id)}
                title="Remover máscara"
              >×</button>
            </div>
          {/each}
        </div>

        {#if selectedExtraMask}
          {@const em = selectedExtraMask}
          <div class="dp-extra-editor">
            <div class="mq-row" style="justify-content:space-between; gap:4px;">
              <span class="st-mono" style="font-size:9.5px; color:var(--gold); font-weight:700;">EDITANDO: {em.name}</span>
              <div class="mq-row" style="gap:3px;">
                <button
                  type="button"
                  class="mq-btn mini {em.animate ? 'gold-active' : ''}"
                  onclick={() => derivaCmd('updateExtraMask', { id: em.id, patch: { animate: !em.animate } })}
                >{em.animate ? 'Animada' : 'Parada'}</button>
                {#if em.kind === 'persona'}
                  <button
                    type="button"
                    class="mq-btn mini"
                    onclick={() => derivaCmd('rebuildPersona', { maskId: em.id })}
                  >Nova</button>
                {/if}
              </div>
            </div>

            <div class="dp-slider-row">
              <span class="dp-sec-lbl" style="margin:0;">POS X</span>
              <input type="range" class="st-range" min="-0.5" max="0.5" step="0.01" value={em.x ?? 0} oninput={(e) => derivaCmd('updateExtraMask', { id: em.id, patch: { x: Number((e.currentTarget as HTMLInputElement).value) } })} />
              <span class="st-mono dp-val">{Math.round((em.x ?? 0) * 100)}%</span>
            </div>
            <div class="dp-slider-row">
              <span class="dp-sec-lbl" style="margin:0;">POS Y</span>
              <input type="range" class="st-range" min="-0.5" max="0.5" step="0.01" value={em.y ?? 0} oninput={(e) => derivaCmd('updateExtraMask', { id: em.id, patch: { y: Number((e.currentTarget as HTMLInputElement).value) } })} />
              <span class="st-mono dp-val">{Math.round((em.y ?? 0) * 100)}%</span>
            </div>
            <div class="dp-slider-row">
              <span class="dp-sec-lbl" style="margin:0;">TAMANHO</span>
              <input type="range" class="st-range" min="0.04" max="0.90" step="0.01" value={em.size ?? 0.24} oninput={(e) => derivaCmd('updateExtraMask', { id: em.id, patch: { size: Number((e.currentTarget as HTMLInputElement).value) } })} />
              <span class="st-mono dp-val">{Math.round((em.size ?? 0.24) * 100)}%</span>
            </div>

            {#if em.kind === 'rect'}
              <div class="dp-slider-row">
                <span class="dp-sec-lbl" style="margin:0;">PROPORÇÃO</span>
                <input type="range" class="st-range" min="0.25" max="3.5" step="0.05" value={em.aspect ?? 1.75} oninput={(e) => derivaCmd('updateExtraMask', { id: em.id, patch: { aspect: Number((e.currentTarget as HTMLInputElement).value) } })} />
                <span class="st-mono dp-val">{Number(em.aspect ?? 1.75).toFixed(2)}×</span>
              </div>
            {/if}

            {#if em.kind !== 'persona'}
              <div class="dp-slider-row">
                <span class="dp-sec-lbl" style="margin:0;">ROTAÇÃO</span>
                <input type="range" class="st-range" min="-180" max="180" step="1" value={em.rot ?? 0} oninput={(e) => derivaCmd('updateExtraMask', { id: em.id, patch: { rot: Number((e.currentTarget as HTMLInputElement).value) } })} />
                <span class="st-mono dp-val">{Math.round(em.rot ?? 0)}°</span>
              </div>
            {/if}

            {#if em.kind === 'gif'}
              <select
                class="st-select"
                style="width:100%; font-size:10.5px;"
                value={em.gifSrc || '/masks/gifs/01-cubo-wireframe.gif'}
                onchange={(e) => {
                  const src = (e.currentTarget as HTMLSelectElement).value;
                  const hit = CURATED_GIF_MASKS.find(g => g.src === src);
                  derivaCmd('updateExtraMask', { id: em.id, patch: { gifSrc: src, name: hit ? hit.name : em.name } });
                }}
              >
                {#each CURATED_GIF_MASKS as g (g.id)}
                  <option value={g.src}>{g.name}</option>
                {/each}
              </select>
            {:else if em.kind === 'persona'}
              <div class="dp-grid-3">
                {#each PERSONA_BODY_BTNS as pb (pb.id)}
                  <button
                    type="button"
                    class="dp-key {(em.personaBody || 'auto') === pb.id ? 'active' : ''}"
                    onclick={() => derivaCmd('updateExtraMask', { id: em.id, patch: { personaBody: pb.id } })}
                  >{pb.label}</button>
                {/each}
              </div>
              <div class="dp-grid-3">
                {#each PERSONA_STYLE_BTNS as ps (ps.id)}
                  <button
                    type="button"
                    class="dp-key {(em.personaStyle || 'hybrid') === ps.id ? 'active' : ''}"
                    onclick={() => derivaCmd('updateExtraMask', { id: em.id, patch: { personaStyle: ps.id } })}
                  >{ps.label}</button>
                {/each}
              </div>
              <div class="dp-slider-row">
                <span class="dp-sec-lbl" style="margin:0;">VELOCIDADE</span>
                <input type="range" class="st-range" min="0.2" max="2.5" step="0.05" value={em.personaSpeed ?? 1.0} oninput={(e) => derivaCmd('updateExtraMask', { id: em.id, patch: { personaSpeed: Number((e.currentTarget as HTMLInputElement).value) } })} />
                <span class="st-mono dp-val">{Number(em.personaSpeed ?? 1.0).toFixed(2)}×</span>
              </div>
              <div class="dp-slider-row">
                <span class="dp-sec-lbl" style="margin:0;">MUTAÇÃO</span>
                <input type="range" class="st-range" min="0" max="1" step="0.02" value={em.personaMutation ?? 0.2} oninput={(e) => derivaCmd('updateExtraMask', { id: em.id, patch: { personaMutation: Number((e.currentTarget as HTMLInputElement).value) } })} />
                <span class="st-mono dp-val">{Math.round((em.personaMutation ?? 0.2) * 100)}%</span>
              </div>
            {:else}
              <div class="mq-row" style="gap:3px;">
                {#each [
                  { id: 0, lbl: 'Cheio' },
                  { id: 1, lbl: 'Contorno' },
                  { id: 2, lbl: 'Dupla' },
                  { id: 3, lbl: 'Tracejado' },
                ] as bm (bm.id)}
                  <button
                    type="button"
                    class="mq-btn mini {(em.borderMode ?? 0) === bm.id ? 'gold-active' : ''}"
                    onclick={() => derivaCmd('updateExtraMask', { id: em.id, patch: { borderMode: bm.id } })}
                  >{bm.lbl}</button>
                {/each}
              </div>
            {/if}
          </div>
        {/if}
      {/if}
    </div>

    <!-- ═══ SEÇÃO DEDICADA: MÁSCARA GIF SEM FUNDO + CURADORIA (20 GIFs) ════ -->
    {#if Number(dCfg.maskType) === 14}
      <div class="dp-card dp-gif-card">
        <div class="mq-row" style="justify-content:space-between; gap:4px; flex-wrap:wrap;">
          <span class="dp-sec-lbl" style="color:var(--gold);">MÁSCARA GIF SEM FUNDO</span>
          <div class="mq-row" style="gap:4px;">
            <label class="mq-btn mini gold-active" style="cursor:pointer;" title="Subir seu próprio GIF / PNG sem fundo">
              <MqIcon name="upload" size={11} /> {uploadingGifMask ? 'Enviando…' : 'Upload GIF'}
              <input type="file" accept="image/gif,image/png,image/webp,image/svg+xml" style="display:none;" onchange={uploadGifMaskFile} />
            </label>
            <a href="/curadoria-gifs-mascaras.html" target="_blank" rel="noopener" class="mq-btn mini" title="Abrir página da curadoria em tela cheia">
              <MqIcon name="expand" size={11} /> Galeria
            </a>
          </div>
        </div>

        <!-- GIF Ativo + Toggles Rápidos -->
        <div class="dp-gif-active-bar">
          <div class="dp-gif-thumb-lg">
            <img src={dCfg.gifMaskSrc || '/masks/gifs/01-cubo-wireframe.gif'} alt={dCfg.gifMaskName || 'GIF'} />
          </div>
          <div style="flex:1; min-width:0; display:flex; flex-direction:column; gap:5px;">
            <div class="dp-gif-title">{dCfg.gifMaskName || 'Cubo 3D Rotativo'}</div>
            <div class="mq-row" style="gap:4px; flex-wrap:wrap;">
              <button
                type="button"
                class="mq-btn mini {dCfg.gifMaskInvert ? 'gold-active' : ''}"
                onclick={() => derivaCmd('setConfig', { gifMaskInvert: !dCfg.gifMaskInvert })}
                title="Inverter interior/exterior da silhueta do GIF"
              >Inverter</button>
              <button
                type="button"
                class="mq-btn mini {dCfg.gifMaskUseColor ? 'gold-active' : ''}"
                onclick={() => derivaCmd('setConfig', { gifMaskUseColor: !dCfg.gifMaskUseColor })}
                title="OFF = carimba Fonte Ativa · ON = carimba as cores do próprio GIF"
              >{dCfg.gifMaskUseColor ? 'Cor do GIF' : 'Fonte Ativa'}</button>
              <button
                type="button"
                class="mq-btn mini"
                onclick={() => (gifGalleryOpen = !gifGalleryOpen)}
              >{gifGalleryOpen ? 'Ocultar 20' : 'Curadoria (20)'}</button>
            </div>
          </div>
        </div>

        <!-- Velocidade independente da animação do GIF -->
        <div class="dp-slider-row">
          <span class="dp-sec-lbl" style="margin:0;">VELOCIDADE GIF</span>
          <input
            type="range"
            class="st-range"
            min="0.1"
            max="3.5"
            step="0.05"
            value={Number(dCfg.gifMaskSpeed ?? 1.0)}
            oninput={(e) => derivaCmd('setConfig', { gifMaskSpeed: Number((e.currentTarget as HTMLInputElement).value) })}
          />
          <span class="st-mono dp-val">{Number(dCfg.gifMaskSpeed ?? 1.0).toFixed(2)}×</span>
        </div>

        {#if gifGalleryOpen}
          <!-- Filtros de Categoria (Curadoria 20 + Acervo) -->
          <div class="dp-gif-cats">
            {#each DERIVA_GIF_CATS as ct (ct.id)}
              <button
                type="button"
                class="dp-subtab {gifCat === ct.id ? 'active' : ''}"
                onclick={() => (gifCat = ct.id)}
              >{ct.label}</button>
            {/each}
          </div>

          {#if gifCat === 'acervo'}
            {#if acervoMaskAssets.length === 0}
              <div class="st-muted" style="padding:8px; text-align:center;">Nenhum GIF/PNG no Acervo. Use Upload GIF acima.</div>
            {:else}
              <div class="dp-gif-grid">
                {#each acervoMaskAssets.slice(0, 48) as asset (asset.src)}
                  {@const isSel = dCfg.gifMaskSrc === asset.src}
                  <button
                    type="button"
                    class="dp-gif-tile {isSel ? 'active' : ''}"
                    title={asset.name}
                    onclick={() => derivaCmd('setConfig', { maskType: 14, gifMaskSrc: asset.src, gifMaskName: asset.name })}
                  >
                    <div class="dp-gif-tile-img"><img src={asset.src} alt={asset.name} loading="lazy" /></div>
                    <span>{asset.name}</span>
                  </button>
                {/each}
              </div>
            {/if}
          {:else}
            <div class="dp-gif-grid">
              {#each filteredCuratedGifs as g (g.id)}
                {@const isSel = dCfg.gifMaskSrc === g.src}
                <button
                  type="button"
                  class="dp-gif-tile {isSel ? 'active' : ''}"
                  title={g.name}
                  onclick={() => derivaCmd('setConfig', { maskType: 14, gifMaskSrc: g.src, gifMaskName: g.name })}
                >
                  <div class="dp-gif-tile-img"><img src={g.src} alt={g.name} loading="lazy" /></div>
                  <span>{g.name}</span>
                </button>
              {/each}
            </div>
          {/if}
        {/if}
      </div>
    {/if}

    <!-- Perfil da Borda + Espessura -->
    <div class="dp-card">
      <div class="mq-row" style="justify-content:space-between;">
        <span class="dp-sec-lbl">TIPO DE BORDA (6)</span>
        <span class="st-mono" style="font-size:9.5px; color:var(--dim);">ESPESSURA {Math.round(curBorderWidth * 1000)}px</span>
      </div>
      <div class="dp-grid-3">
        {#each DERIVA_BORDER_BTNS as bm (bm.id)}
          <button
            type="button"
            class="dp-key {Number(dCfg.maskBorderMode ?? 0) === bm.id ? 'active' : ''}"
            onclick={() => derivaCmd('setConfig', { maskBorderMode: bm.id })}
          >{bm.label}</button>
        {/each}
      </div>
      <div class="dp-slider-row">
        <button
          type="button"
          class="mq-param-lbl {getParamObj('borderWidth') && selectedInfo?.paramMods?.[getParamObj('borderWidth').key] ? 'is-mod' : ''}"
          onclick={(e) => { const p = getParamObj('borderWidth'); if (p) onOpenMod?.(e, p.key, 'Borda · Espessura', node.id, scope, { min: p.min, max: p.max, step: p.step, value: curBorderWidth }); }}
        >ESPESSURA BORDA</button>
        <input type="range" class="st-range" min="0.006" max="0.16" step="0.002" value={curBorderWidth} oninput={(e) => setParam('borderWidth', Number((e.currentTarget as HTMLInputElement).value))} />
        <span class="st-mono dp-val">{(curBorderWidth * 100).toFixed(1)}%</span>
      </div>
    </div>

    <!-- Derivação Multi-Borda (Direções distintas por face/aresta!) -->
    <div class="dp-card">
      <div class="mq-row" style="justify-content:space-between;">
        <span class="dp-sec-lbl">DERIVAÇÃO POR BORDA (MULTI-EIXO)</span>
        <span class="st-mono" style="font-size:9.5px; color:var(--gold);">{Math.round(curEdgeForce * 100)}%</span>
      </div>
      <div class="dp-grid-2">
        {#each DERIVA_EDGE_DRIFT_BTNS as ed (ed.id)}
          <button
            type="button"
            class="dp-key {Number(dCfg.edgeDrift ?? 0) === ed.id ? 'active' : ''}"
            style={ed.id === 4 ? 'grid-column: span 2;' : ''}
            onclick={() => derivaCmd('setConfig', { edgeDrift: ed.id })}
          >
            <span class="mq-led {Number(dCfg.edgeDrift ?? 0) === ed.id ? 'on' : ''}"></span>
            <span>{ed.label}</span>
          </button>
        {/each}
      </div>
      <div class="dp-slider-row">
        <button
          type="button"
          class="mq-param-lbl {getParamObj('edgeForce') && selectedInfo?.paramMods?.[getParamObj('edgeForce').key] ? 'is-mod' : ''}"
          onclick={(e) => { const p = getParamObj('edgeForce'); if (p) onOpenMod?.(e, p.key, 'Borda · Força Dir.', node.id, scope, { min: p.min, max: p.max, step: p.step, value: curEdgeForce }); }}
        >FORÇA MULTI-BORDA</button>
        <input type="range" class="st-range" min="0" max="1" step="0.02" value={curEdgeForce} oninput={(e) => setParam('edgeForce', Number((e.currentTarget as HTMLInputElement).value))} />
        <span class="st-mono dp-val">{Math.round(curEdgeForce * 100)}%</span>
      </div>
    </div>

    <!-- Trajetória + Sliders Diretos da Máscara (grandes e ergonômicos!) -->
    <div class="dp-card">
      <div class="mq-row" style="justify-content:space-between; gap:6px;">
        <span class="dp-sec-lbl">MOVIMENTO &amp; GEOMETRIA DA MÁSCARA</span>
        <button
          type="button"
          class="mq-btn mini {dCfg.maskStatic ? 'gold-active' : ''}"
          onclick={() => derivaCmd('setConfig', { maskStatic: !dCfg.maskStatic })}
          title="Desliga movimento, pulsação de raio e deformação animada das bordas"
        ><MqIcon name={dCfg.maskStatic ? 'lock' : 'unlock'} size={11} /> {dCfg.maskStatic ? 'Parada (Rígida)' : 'Deixar Parada'}</button>
      </div>
      <div class="dp-grid-3">
        {#each DERIVA_MASK_PATH_BTNS as mp (mp.id)}
          <button
            type="button"
            class="dp-key {Number(dCfg.maskPath ?? 0) === mp.id ? 'active' : ''}"
            onclick={() => derivaCmd('setConfig', { maskPath: mp.id })}
          >{mp.label}</button>
        {/each}
      </div>

      <div class="dp-sliders-stack">
        {#each [
          { name: 'maskSize',  label: 'ABERTURA',  min: 0.02, max: 0.85, step: 0.01, val: curMaskSize,  fmt: (v: number) => `${Math.round(v * 100)}%` },
          { name: 'maskRot',   label: 'ROTAÇÃO',   min: -180, max: 180,  step: 1,    val: curMaskRot,   fmt: (v: number) => `${Math.round(v)}°` },
          { name: 'maskMove',  label: 'AMPLITUDE', min: 0,    max: 1,    step: 0.02, val: curMaskMove,  fmt: (v: number) => `${Math.round(v * 100)}%` },
          { name: 'maskPix',   label: 'PIXELATE',  min: 0,    max: 1,    step: 0.02, val: curMaskPix,   fmt: (v: number) => `${Math.round(v * 100)}%` },
          { name: 'maskSides', label: 'LADOS/PTS', min: 3,    max: 32,   step: 1,    val: curMaskSides, fmt: (v: number) => `${Math.round(v)}` },
          { name: 'inject',    label: 'CARIMBO',   min: 0,    max: 1,    step: 0.02, val: curInject,    fmt: (v: number) => `${Math.round(v * 100)}%` },
        ] as sl (sl.name)}
          {@const pObj = getParamObj(sl.name)}
          <div class="dp-slider-row">
            <button
              type="button"
              class="mq-param-lbl {pObj && selectedInfo?.paramMods?.[pObj.key] ? 'is-mod' : ''}"
              onclick={(e) => pObj && onOpenMod?.(e, pObj.key, pObj.label || sl.label, node.id, scope, { min: sl.min, max: sl.max, step: sl.step, value: sl.val })}
            >{sl.label}</button>
            <input
              type="range"
              class="st-range"
              min={sl.min}
              max={sl.max}
              step={sl.step}
              value={sl.val}
              oninput={(e) => setParam(sl.name, Number((e.currentTarget as HTMLInputElement).value))}
            />
            <span class="st-mono dp-val">{sl.fmt(sl.val)}</span>
          </div>
        {/each}
      </div>
    </div>

  <!-- ═══ 2 · SEÇÃO EXCLUSIVA: FONTES MULTI-SLOT (INTERCALAÇÃO AO VIVO) ════ -->
  {:else if sectionTab === 'slots'}
    <div class="dp-card" style="border-color:rgba(223,176,106,0.4);">
      <div class="mq-row" style="justify-content:space-between; gap:5px;">
        <span class="dp-sec-lbl">SLOTS DE FONTE ({sourceSlots.length})</span>
        <div class="mq-row" style="gap:4px;">
          <button type="button" class="mq-btn mini" onclick={() => derivaCmd('prevSlot')} title="Slot anterior">◄ Ant</button>
          <button type="button" class="mq-btn mini" onclick={() => derivaCmd('nextSlot')} title="Próximo slot">Próx ►</button>
          <button type="button" class="mq-btn mini" onclick={() => derivaCmd('randomSlot')} title="Sortear slot"><MqIcon name="random" size={11} /></button>
          <button type="button" class="mq-btn mini {addSlotOpen ? 'gold-active' : 'primary'}" onclick={() => (addSlotOpen = !addSlotOpen)}>
            <MqIcon name={addSlotOpen ? 'close' : 'plus'} size={11} /> {addSlotOpen ? 'Fechar' : 'Slot'}
          </button>
        </div>
      </div>

      <!-- Slot Switcher Grid (1-click instant switch without clearing drifting pixels!) -->
      <div class="dp-slot-grid">
        {#each sourceSlots as sl, idx (sl.id)}
          {@const isOn = sl.id === dCfg.activeSlotId}
          <div class="dp-slot-card {isOn ? 'active' : ''}">
            <button
              type="button"
              class="dp-slot-btn"
              onclick={() => derivaCmd('selectSlot', sl.id)}
              title="Ativar fonte: {sl.name} ({sl.kind})"
            >
              <div class="dp-slot-top">
                <span class="dp-slot-idx">{String(idx + 1).padStart(2, '0')}</span>
                <span class="mq-led {isOn ? 'on' : ''}"></span>
                <MqIcon name={slotIcon(sl.kind)} size={12} />
                <span class="dp-slot-kind">{sl.kind.toUpperCase()}</span>
              </div>
              <div class="dp-slot-name">{sl.name}</div>
            </button>
            {#if sourceSlots.length > 1}
              <button
                type="button"
                class="dp-slot-del"
                onclick={() => derivaCmd('removeSlot', sl.id)}
                title="Remover slot"
              ><MqIcon name="close" size={10} /></button>
            {/if}
          </div>
        {/each}
      </div>

      <!-- Live Inline Text Editor if active slot is Text -->
      {#if activeSlot && activeSlot.kind === 'text'}
        <div class="dp-inline-edit">
          <span class="dp-sec-lbl">EDITAR TEXTO DO SLOT ATIVO</span>
          <input
            class="mq-input"
            value={activeSlot.text || ''}
            placeholder="Texto (use | para quebrar linha)…"
            oninput={(e) => derivaCmd('updateSlot', {
              id: activeSlot.id,
              patch: {
                text: (e.currentTarget as HTMLInputElement).value,
                name: `Texto · ${(e.currentTarget as HTMLInputElement).value.slice(0, 14) || 'DERIVA'}`,
              },
            })}
          />
          <div class="mq-row" style="gap:6px;">
            <label class="mq-color-chip">
              <input type="color" value={activeSlot.textColor || '#ede7dc'} oninput={(e) => derivaCmd('updateSlot', { id: activeSlot.id, patch: { textColor: (e.currentTarget as HTMLInputElement).value } })} />
              <span>Texto</span>
            </label>
            <label class="mq-color-chip">
              <input type="color" value={activeSlot.bgColor || '#0e0d0c'} oninput={(e) => derivaCmd('updateSlot', { id: activeSlot.id, patch: { bgColor: (e.currentTarget as HTMLInputElement).value } })} />
              <span>Fundo</span>
            </label>
          </div>
        </div>
      {/if}

      <!-- + Adicionar Novo Slot Drawer -->
      {#if addSlotOpen}
        <div class="dp-add-drawer">
          <div class="dp-add-tabs">
            <button type="button" class="dp-subtab {addSlotTab === 'quick' ? 'active' : ''}" onclick={() => (addSlotTab = 'quick')}>Rápidos &amp; Câmera</button>
            <button type="button" class="dp-subtab {addSlotTab === 'acervo' ? 'active' : ''}" onclick={() => (addSlotTab = 'acervo')}>Acervo ({acervoImages.length + acervoVideos.length})</button>
            <button type="button" class="dp-subtab {addSlotTab === 'text' ? 'active' : ''}" onclick={() => (addSlotTab = 'text')}>+ Texto</button>
          </div>

          {#if addSlotTab === 'quick'}
            <div class="dp-grid-2">
              {#each QUICK_SLOT_TYPES as qs (qs.kind)}
                <button
                  type="button"
                  class="dp-key"
                  onclick={() => {
                    derivaCmd('addSlot', { slot: { kind: qs.kind, name: qs.name }, selectNow: true });
                    addSlotOpen = false;
                  }}
                >
                  <MqIcon name={qs.icon} size={12} />
                  <span>{qs.name}</span>
                </button>
              {/each}
            </div>
          {:else if addSlotTab === 'text'}
            <div style="display:flex; flex-direction:column; gap:6px;">
              <input class="mq-input" bind:value={newTextDraft} placeholder="Digite o texto (use | p/ 2 linhas)…" />
              <div class="mq-row" style="justify-content:space-between;">
                <div class="mq-row" style="gap:5px;">
                  <label class="mq-color-chip"><input type="color" bind:value={newTextColor} /><span>Cor</span></label>
                  <label class="mq-color-chip"><input type="color" bind:value={newTextBg} /><span>Fundo</span></label>
                </div>
                <button
                  type="button"
                  class="mq-btn primary"
                  onclick={() => {
                    const t = newTextDraft.trim() || 'DERIVA';
                    derivaCmd('addSlot', { slot: { kind: 'text', name: `Texto · ${t.slice(0, 14)}`, text: t, textColor: newTextColor, bgColor: newTextBg }, selectNow: true });
                    addSlotOpen = false;
                  }}
                ><MqIcon name="plus" size={11} /> Criar Slot</button>
              </div>
            </div>
          {:else}
            <div class="mq-row" style="justify-content:space-between;">
              <label class="mq-btn mini gold-active" style="cursor:pointer;">
                <MqIcon name="upload" size={11} /> {uploading ? 'Enviando…' : 'Upload Vídeo / GIF / Img'}
                <input type="file" accept="image/*,video/*" style="display:none;" onchange={uploadSlotFile} />
              </label>
              <button type="button" class="mq-btn mini" onclick={() => send('mediaRefreshAssets')}><MqIcon name="reset" size={11} /></button>
            </div>
            {#if acervoImages.length === 0 && acervoVideos.length === 0}
              <div class="st-muted" style="padding:8px; text-align:center;">Acervo vazio. Use Upload ou mapeie uma pasta na aba Camadas.</div>
            {:else}
              <div class="dp-acervo-grid">
                {#each [...acervoImages, ...acervoVideos].slice(0, 48) as asset (asset.src)}
                  <button
                    type="button"
                    class="dp-asset-btn"
                    title={asset.name}
                    onclick={() => {
                      const k = asset.kind === 'video' ? 'video' : /\.gif$/i.test(asset.name || asset.src) ? 'gif' : 'image';
                      derivaCmd('addSlot', { slot: { kind: k, name: asset.name, src: asset.src }, selectNow: true });
                      addSlotOpen = false;
                    }}
                  >
                    {#if asset.kind === 'video'}
                      <div class="dp-asset-vid"><MqIcon name="video" size={14} /></div>
                    {:else}
                      <img src={asset.src} alt={asset.name} loading="lazy" />
                    {/if}
                    <span>{asset.name}</span>
                  </button>
                {/each}
              </div>
            {/if}
          {/if}
        </div>
      {/if}
    </div>

  <!-- ═══ 3 · SEÇÃO: MOTOR, VELOCIDADE & TODOS OS CONTROLES ════════════════ -->
  {:else if sectionTab === 'motor'}
    <div class="dp-card" style="gap:8px;">
      <!-- Hero Speed -->
      <div class="dp-speed-strip">
        <div class="mq-row" style="justify-content:space-between;">
          <button
            type="button"
            class="mq-param-lbl {getParamObj('speed') && selectedInfo?.paramMods?.[getParamObj('speed').key] ? 'is-mod' : ''}"
            style="color:var(--gold); font-weight:700;"
            onclick={(e) => { const p = getParamObj('speed'); if (p) onOpenMod?.(e, p.key, 'Velocidade Deriva', node.id, scope, { min: 0, max: 4, step: 0.02, value: curSpeed }); }}
          >VELOCIDADE</button>
          <span class="st-mono" style="font-size:12px; font-weight:700;">{curSpeed.toFixed(2)}×</span>
        </div>
        <input type="range" class="st-range" aria-label="Velocidade" min="0" max="4" step="0.02" value={curSpeed} oninput={(e) => setParam('speed', Number((e.currentTarget as HTMLInputElement).value))} ondblclick={() => setParam('speed', 1.0)} />
        <div class="mq-row" style="gap:4px;">
          {#each DERIVA_SPEED_PRESETS as sp (sp.v)}
            <button type="button" class="mq-btn mini {Math.abs(curSpeed - sp.v) < 0.05 ? 'gold-active' : ''}" style="flex:1;" onclick={() => setParam('speed', sp.v)}>{sp.lbl}</button>
          {/each}
        </div>
      </div>

      <span class="dp-sec-lbl">PRESETS</span>
      <div class="dp-grid-2">
        {#each DERIVA_PRESET_BTNS as pr (pr.id)}
          <button type="button" class="dp-key {dCfg.preset === pr.id ? 'active' : ''}" onclick={() => derivaCmd('applyPreset', pr.id)}>{pr.label}</button>
        {/each}
      </div>

      <span class="dp-sec-lbl">ALGORITMO</span>
      <div class="dp-grid-3">
        {#each DERIVA_MODE_BTNS as md (md.id)}
          <button type="button" class="dp-key {Number(dCfg.mode) === md.id ? 'active' : ''}" onclick={() => derivaCmd('setConfig', { mode: md.id })}>{md.label}</button>
        {/each}
      </div>

      <div class="mq-row" style="justify-content:space-between;">
        <span class="dp-sec-lbl" style="margin:0;">BORDA DO CANVAS</span>
        <div class="mq-row" style="gap:4px;">
          {#each DERIVA_WRAP_BTNS as wp (wp.id)}
            <button type="button" class="mq-btn mini {Number(dCfg.wrapMode) === wp.id ? 'gold-active' : ''}" onclick={() => derivaCmd('setConfig', { wrapMode: wp.id })}>{wp.label}</button>
          {/each}
        </div>
      </div>
    </div>

    {#if sParams.length > 0}
      {@const deckItems = sParams.map((sp: any) => ({
        key: sp.key,
        name: sp.name,
        label: sp.label || sp.name,
        min: sp.min,
        max: sp.max,
        step: sp.step || 0.01,
        value: sp.value,
        liveValue: sp.liveValue,
        defaultVal: sp.defaultVal,
        accent: 'var(--gold)',
      }))}
      <ParamControlDeck
        title="PARÂMETROS DERIVA"
        items={deckItems}
        sections={buildDerivaSections(sParams)}
        paramMods={selectedInfo?.paramMods || {}}
        learningKey={st?.midi?.learningKey || ''}
        onChange={(k, v) => send('ltSetNodeSourceParam', { scope, id: node.id, key: k, value: v })}
        onOpenMod={(e, item) => onOpenMod?.(e, item.key, item.label, node.id, scope, { min: item.min, max: item.max, step: item.step, value: item.value })}
        onMidiLearn={(item) => send('midiLearnStart', { targetKey: item.key, label: item.label })}
      />
    {/if}

  <!-- ═══ 4 · SEÇÃO: PONTEIRO MOUSE & COR RGB ══════════════════════════════ -->
  {:else}
    <div class="dp-card" style="gap:8px;">
      <div class="mq-row" style="justify-content:space-between;">
        <span class="dp-sec-lbl">PONTEIRO NO PREVIEW</span>
        <span class="st-mono" style="font-size:9px; color:var(--dim);">DIR / ALT = MÁSCARA</span>
      </div>
      <div class="dp-grid-2">
        {#each DERIVA_MOUSE_BTNS as mb (mb.id)}
          <button
            type="button"
            class="dp-key {Number(dCfg.mouseMode ?? 0) === mb.id ? 'active' : ''}"
            style={mb.id === 4 ? 'grid-column: span 2;' : ''}
            title={mb.tip}
            onclick={() => derivaCmd('setConfig', { mouseMode: mb.id })}
          ><MqIcon name={mb.icon} size={12} /> {mb.label}</button>
        {/each}
      </div>
    </div>

    <div class="dp-card" style="gap:8px;">
      <div class="mq-row" style="justify-content:space-between;">
        <span class="dp-sec-lbl">COR RGB DA DERIVAÇÃO</span>
        <span class="st-mono" style="font-size:10px; color:var(--muted);">{(dCfg.tintColor || '#dfb06a').toUpperCase()}</span>
      </div>
      <div class="dp-grid-2">
        {#each DERIVA_TINT_BTNS as tm (tm.id)}
          <button type="button" class="dp-key {Number(dCfg.tintMode ?? 0) === tm.id ? 'active' : ''}" onclick={() => derivaCmd('setConfig', { tintMode: tm.id })}>{tm.label}</button>
        {/each}
      </div>
      <div class="mq-row" style="gap:6px; align-items:center;">
        <label class="mq-color-chip" style="padding:3px 7px; cursor:pointer;">
          <input
            type="color"
            value={dCfg.tintColor || '#dfb06a'}
            oninput={(e) => derivaCmd('setConfig', { tintColor: (e.currentTarget as HTMLInputElement).value, ...(Number(dCfg.tintMode ?? 0) === 0 ? { tintMode: 1 } : {}) })}
          />
          <span>Cor</span>
        </label>
        {#if Number(dCfg.tintMode ?? 0) === 2}
          <label class="mq-color-chip" style="padding:3px 7px; cursor:pointer;">
            <input type="color" value={dCfg.tintBg || '#12100e'} oninput={(e) => derivaCmd('setConfig', { tintBg: (e.currentTarget as HTMLInputElement).value })} />
            <span>Fundo</span>
          </label>
        {/if}
        <div class="mq-row" style="gap:4px; flex:1; justify-content:flex-end;">
          {#each DERIVA_RGB_SWATCHES as sw (sw.hex)}
            <button
              type="button"
              class="dp-swatch {(dCfg.tintColor || '').toLowerCase() === sw.hex ? 'active' : ''}"
              style="background:{sw.hex};"
              title={sw.label}
              onclick={() => derivaCmd('setConfig', { tintColor: sw.hex, ...(Number(dCfg.tintMode ?? 0) === 0 ? { tintMode: 1 } : {}) })}
            ></button>
          {/each}
        </div>
      </div>

      <div class="dp-rgb-grid">
        <div class="dp-rgb-row">
          <span class="st-mono" style="color:var(--red); font-weight:700;">R</span>
          <input type="range" class="st-range" min="0" max="255" step="1" value={rgb.r} oninput={(e) => derivaCmd('setConfig', { tintColor: rgb255ToHex(Number((e.currentTarget as HTMLInputElement).value), rgb.g, rgb.b), ...(Number(dCfg.tintMode ?? 0) === 0 ? { tintMode: 1 } : {}) })} />
          <span class="st-mono">{rgb.r}</span>
        </div>
        <div class="dp-rgb-row">
          <span class="st-mono" style="color:var(--gold); font-weight:700;">G</span>
          <input type="range" class="st-range" min="0" max="255" step="1" value={rgb.g} oninput={(e) => derivaCmd('setConfig', { tintColor: rgb255ToHex(rgb.r, Number((e.currentTarget as HTMLInputElement).value), rgb.b), ...(Number(dCfg.tintMode ?? 0) === 0 ? { tintMode: 1 } : {}) })} />
          <span class="st-mono">{rgb.g}</span>
        </div>
        <div class="dp-rgb-row">
          <span class="st-mono" style="color:var(--ink); font-weight:700;">B</span>
          <input type="range" class="st-range" min="0" max="255" step="1" value={rgb.b} oninput={(e) => derivaCmd('setConfig', { tintColor: rgb255ToHex(rgb.r, rgb.g, Number((e.currentTarget as HTMLInputElement).value)), ...(Number(dCfg.tintMode ?? 0) === 0 ? { tintMode: 1 } : {}) })} />
          <span class="st-mono">{rgb.b}</span>
        </div>
      </div>

      {#if Number(dCfg.tintMode ?? 0) !== 0}
        <div class="dp-slider-row">
          <button
            type="button"
            class="mq-param-lbl {getParamObj('tintAmt') && selectedInfo?.paramMods?.[getParamObj('tintAmt').key] ? 'is-mod' : ''}"
            onclick={(e) => { const p = getParamObj('tintAmt'); if (p) onOpenMod?.(e, p.key, 'Cor · Intensidade', node.id, scope, { min: 0, max: 1, step: 0.02, value: curTintAmt }); }}
          >FORÇA COR</button>
          <input type="range" class="st-range" min="0" max="1" step="0.02" value={curTintAmt} oninput={(e) => setParam('tintAmt', Number((e.currentTarget as HTMLInputElement).value))} />
          <span class="st-mono dp-val">{Math.round(curTintAmt * 100)}%</span>
        </div>
      {/if}
    </div>
  {/if}
</div>

<style>
  .dp-root {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .dp-top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
    flex-wrap: wrap;
    padding: 6px 8px;
    border: 1px solid rgba(223, 176, 106, 0.35);
    border-radius: 2px;
    background: var(--void);
  }
  .dp-brand {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    font-family: var(--mono);
    font-size: 10.5px;
    font-weight: 700;
    letter-spacing: 0.08em;
    color: var(--gold);
  }
  .dp-tabs {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 4px;
  }
  .dp-tab {
    appearance: none;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 5px;
    padding: 7px 6px;
    border: 1px solid var(--line-strong);
    border-radius: 2px;
    background: var(--void);
    color: var(--muted);
    font-family: var(--mono);
    font-size: 10px;
    font-weight: 600;
    letter-spacing: 0.03em;
    cursor: pointer;
    transition: border-color 90ms ease, color 90ms ease, background 90ms ease;
  }
  .dp-tab:hover { color: var(--ink); border-color: var(--ink); }
  .dp-tab.active {
    background: var(--gold-bg);
    border-color: var(--gold);
    color: var(--gold);
  }
  .dp-card {
    display: flex;
    flex-direction: column;
    gap: 7px;
    padding: 9px 10px;
    border: 1px solid var(--line);
    border-radius: 2px;
    background: var(--void);
  }
  .dp-sec-lbl {
    font-family: var(--mono);
    font-size: 9.5px;
    font-weight: 700;
    letter-spacing: 0.07em;
    color: var(--gold);
    text-transform: uppercase;
  }
  .dp-grid-2 {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 5px;
  }
  .dp-grid-3 {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 5px;
  }
  .dp-key {
    appearance: none;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    padding: 7px 8px;
    border: 1px solid var(--line-strong);
    border-radius: 2px;
    background: var(--card);
    color: var(--ink);
    font-family: var(--mono);
    font-size: 10.5px;
    font-weight: 600;
    cursor: pointer;
    transition: border-color 90ms ease, background 90ms ease, color 90ms ease;
  }
  .dp-key:hover { background: var(--card-hi); border-color: var(--ink); }
  .dp-key.is-hero { border-color: rgba(237, 231, 220, 0.34); }
  .dp-key.active {
    background: var(--gold);
    border-color: var(--gold);
    color: var(--inv-ink);
  }
  .dp-sliders-stack {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding-top: 4px;
    border-top: 1px solid var(--line);
  }
  .dp-slider-row {
    display: grid;
    grid-template-columns: 112px 1fr 46px;
    align-items: center;
    gap: 7px;
  }
  .dp-val {
    font-size: 10.5px;
    text-align: right;
    color: var(--ink);
  }
  .dp-speed-strip {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 8px 9px;
    border-radius: 2px;
    background: rgba(223, 176, 106, 0.06);
    border: 1px solid rgba(223, 176, 106, 0.32);
  }

  /* ── Multi-Slot Source Cards ───────────────────────────────────────────── */
  .dp-slot-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 6px;
  }
  .dp-slot-card {
    position: relative;
    display: flex;
    align-items: stretch;
    border: 1px solid var(--line-strong);
    border-radius: 2px;
    background: var(--card);
    transition: border-color 90ms ease, background 90ms ease;
  }
  .dp-slot-card:hover { border-color: var(--ink); }
  .dp-slot-card.active {
    border-color: var(--gold);
    background: var(--gold-bg);
    box-shadow: inset 2px 0 0 var(--gold);
  }
  .dp-slot-btn {
    appearance: none;
    flex: 1;
    min-width: 0;
    background: transparent;
    border: none;
    padding: 7px 8px;
    text-align: left;
    cursor: pointer;
    display: flex;
    flex-direction: column;
    gap: 3px;
  }
  .dp-slot-top {
    display: flex;
    align-items: center;
    gap: 5px;
    font-family: var(--mono);
    font-size: 9px;
    color: var(--muted);
  }
  .dp-slot-idx {
    color: var(--gold);
    font-weight: 700;
  }
  .dp-slot-kind {
    letter-spacing: 0.05em;
  }
  .dp-slot-name {
    font-family: var(--mono);
    font-size: 11px;
    font-weight: 600;
    color: var(--ink);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .dp-slot-card.active .dp-slot-name { color: var(--gold); }
  .dp-slot-del {
    appearance: none;
    background: transparent;
    border: none;
    border-left: 1px solid var(--line);
    color: var(--dim);
    width: 24px;
    cursor: pointer;
    display: inline-flex;
    align-items: center;
    justify-content: center;
  }
  .dp-slot-del:hover { color: var(--red); background: var(--red-bg); }
  .dp-inline-edit {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 8px;
    border: 1px solid var(--line);
    border-radius: 2px;
    background: var(--bg);
  }
  .dp-add-drawer {
    display: flex;
    flex-direction: column;
    gap: 7px;
    padding: 8px;
    border: 1px solid var(--gold);
    border-radius: 2px;
    background: var(--bg);
  }
  .dp-add-tabs {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 4px;
  }
  .dp-subtab {
    appearance: none;
    padding: 5px 6px;
    border: 1px solid var(--line);
    border-radius: 2px;
    background: var(--card);
    color: var(--muted);
    font-family: var(--mono);
    font-size: 9.5px;
    font-weight: 600;
    cursor: pointer;
  }
  .dp-subtab.active {
    border-color: var(--gold);
    background: var(--gold-bg);
    color: var(--gold);
  }
  .dp-acervo-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(76px, 1fr));
    gap: 5px;
    max-height: 170px;
    overflow-y: auto;
  }
  .dp-asset-btn {
    appearance: none;
    display: flex;
    flex-direction: column;
    gap: 3px;
    padding: 3px;
    background: var(--card);
    border: 1px solid var(--line);
    border-radius: 2px;
    cursor: pointer;
    overflow: hidden;
  }
  .dp-asset-btn:hover { border-color: var(--gold); }
  .dp-asset-btn img { width: 100%; height: 42px; object-fit: cover; background: #000; }
  .dp-asset-vid {
    width: 100%; height: 42px; display: flex; align-items: center; justify-content: center;
    background: #141210; color: var(--gold);
  }
  .dp-asset-btn span {
    font-size: 8.5px; color: var(--muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; width: 100%;
  }

  .dp-swatch {
    width: 18px;
    height: 18px;
    border-radius: 1px;
    border: 1px solid rgba(237, 231, 220, 0.22);
    cursor: pointer;
    padding: 0;
  }
  .dp-swatch.active {
    border-color: var(--ink);
    box-shadow: 0 0 0 1px var(--gold);
  }
  .dp-rgb-grid { display: flex; flex-direction: column; gap: 4px; }
  .dp-rgb-row {
    display: grid;
    grid-template-columns: 16px 1fr 28px;
    align-items: center;
    gap: 7px;
    font-size: 10.5px;
  }
  .dp-rgb-row span:last-child { text-align: right; color: var(--muted); }

  /* ── GIF Alpha Mask Card & Curated 20-GIF Gallery ──────────────────────── */
  .dp-gif-card {
    border-color: rgba(223, 176, 106, 0.45);
    background: linear-gradient(180deg, rgba(223, 176, 106, 0.05), var(--void));
  }
  .dp-gif-active-bar {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 6px;
    border: 1px solid var(--line);
    border-radius: 2px;
    background: var(--bg);
  }
  .dp-gif-thumb-lg {
    width: 56px;
    height: 56px;
    flex-shrink: 0;
    border: 1px solid var(--gold);
    border-radius: 2px;
    display: flex;
    align-items: center;
    justify-content: center;
    overflow: hidden;
    background-color: #141210;
    background-image:
      linear-gradient(45deg, #1d1a17 25%, transparent 25%),
      linear-gradient(-45deg, #1d1a17 25%, transparent 25%),
      linear-gradient(45deg, transparent 75%, #1d1a17 75%),
      linear-gradient(-45deg, transparent 75%, #1d1a17 75%);
    background-size: 12px 12px;
    background-position: 0 0, 0 6px, 6px -6px, -6px 0;
  }
  .dp-gif-thumb-lg img {
    width: 92%;
    height: 92%;
    object-fit: contain;
    display: block;
  }
  .dp-gif-title {
    font-family: var(--mono);
    font-size: 11px;
    font-weight: 700;
    color: var(--ink);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .dp-gif-cats {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
  }
  .dp-gif-cats .dp-subtab {
    flex: 1 1 auto;
    padding: 4px 6px;
    font-size: 9px;
  }
  .dp-gif-grid {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 5px;
    max-height: 280px;
    overflow-y: auto;
    padding-right: 2px;
  }
  .dp-gif-tile {
    appearance: none;
    display: flex;
    flex-direction: column;
    gap: 4px;
    padding: 4px;
    border: 1px solid var(--line);
    border-radius: 2px;
    background: var(--card);
    cursor: pointer;
    overflow: hidden;
    transition: border-color 90ms ease, background 90ms ease;
  }
  .dp-gif-tile:hover { border-color: var(--ink); }
  .dp-gif-tile.active {
    border-color: var(--gold);
    background: var(--gold-bg);
    box-shadow: inset 0 0 0 1px rgba(223, 176, 106, 0.35);
  }
  .dp-gif-tile-img {
    width: 100%;
    height: 46px;
    flex-shrink: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    overflow: hidden;
    background-color: #11100e;
    background-image:
      linear-gradient(45deg, #1a1815 25%, transparent 25%),
      linear-gradient(-45deg, #1a1815 25%, transparent 25%),
      linear-gradient(45deg, transparent 75%, #1a1815 75%),
      linear-gradient(-45deg, transparent 75%, #1a1815 75%);
    background-size: 10px 10px;
    background-position: 0 0, 0 5px, 5px -5px, -5px 0;
  }
  .dp-gif-tile-img img {
    width: 88%;
    height: 88%;
    object-fit: contain;
    display: block;
  }
  .dp-gif-tile span {
    font-family: var(--mono);
    font-size: 9px;
    line-height: 1.25;
    color: var(--muted);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    width: 100%;
    text-align: left;
  }
  .dp-gif-tile.active span { color: var(--gold); font-weight: 600; }

  /* ── Quick Bar: Mouse Mode (Distorcer / Mover Máscara) + Parar Máscara ─── */
  .dp-quick-bar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
    flex-wrap: wrap;
    padding: 5px 6px;
    border: 1px solid var(--line-strong);
    border-radius: 2px;
    background: var(--bg);
  }
  .dp-seg {
    display: inline-flex;
    align-items: center;
    gap: 2px;
    padding: 2px;
    border: 1px solid var(--line);
    border-radius: 2px;
    background: var(--void);
  }
  .dp-seg-btn {
    appearance: none;
    display: inline-flex;
    align-items: center;
    gap: 5px;
    padding: 4px 8px;
    border: 1px solid transparent;
    border-radius: 2px;
    background: transparent;
    color: var(--muted);
    font-family: var(--mono);
    font-size: 9.5px;
    font-weight: 700;
    cursor: pointer;
    white-space: nowrap;
  }
  .dp-seg-btn:hover { color: var(--ink); background: var(--card); }
  .dp-seg-btn.active {
    border-color: var(--gold);
    background: var(--gold);
    color: var(--inv-ink);
  }
  .dp-extra-list {
    display: flex;
    flex-direction: column;
    gap: 4px;
  }
  .dp-extra-row {
    display: flex;
    align-items: center;
    gap: 4px;
    padding: 4px 5px;
    background: var(--void);
    border: 1px solid var(--line);
    border-radius: var(--mq-radius-sm, 2px);
  }
  .dp-extra-row.is-sel {
    border-color: var(--gold);
    background: var(--gold-bg);
  }
  .dp-extra-row.is-off {
    opacity: 0.5;
  }
  .dp-extra-name {
    appearance: none;
    flex: 1;
    min-width: 0;
    border: none;
    background: transparent;
    color: var(--ink);
    font-family: var(--mono);
    font-size: 10px;
    font-weight: 600;
    text-align: left;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    cursor: pointer;
  }
  .dp-extra-editor {
    display: flex;
    flex-direction: column;
    gap: 5px;
    padding: 7px;
    background: var(--void);
    border: 1px solid var(--line-strong);
    border-radius: var(--mq-radius-sm, 2px);
  }
</style>
