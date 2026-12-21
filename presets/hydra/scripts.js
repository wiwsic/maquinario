// ═══════════════════════════════════════════════════════════════════════════
// Biblioteca de scripts Hydra do VJ set.
//
// Cada entrada é um trecho de código Hydra (string) executado via eval() por
// initHydraMode() (scenes/novoeu/index.html?set=1 ou ?hydra=1) ou hydra.html.
//
// Ciclo de vida:
//   - midi.start({ channel: '*', input: '*' }) e a configuração base de áudio
//     (a.setBins(5), a.setSmooth(0.8), a.setScale(4), a.setCutoff(0.1)) são
//     inicializados uma única vez pelo host — não repita aqui.
//   - Scripts que precisam de ajuste próprio de áudio (ex.: ENTIDADE usa
//     a.setScale(8)) podem sobrescrever apenas o parâmetro desejado; o host
//     restaura o padrão antes de trocar de faixa.
//   - Elementos de debug (a.show() / midi.show()) ficam sob controle do host
//     (ocultos em ?set=1, visíveis em ?hydra=1 / ?debug=1).
//
// Padrão de knobs MIDI da controladora:
//   - CC30–34 : cor/fase dos osciladores (camadas 1–5)
//   - CC40–44 : ganho de reatividade FFT a.fft[0..4] (camadas 1–5)
//   - CC35/36 : scrollX global (− / +)
//   - CC45/46 : scrollY global (+ / −)
//   - CC37    : rotate global
//   - CC47    : scale global
// ═══════════════════════════════════════════════════════════════════════════
window.HYDRA_SCRIPTS = {
  CHAOS1: `
    src(o0)
        .layer(
        osc(-23, .05, () => 1.0 + _cc(30, 0))
            .modulate(osc(2, .1))
            .mask(
            shape(32, .1, .001)
            .modulatePixelate(noise(-2))
                .scale(() => 0.01 + (a.fft[0] * _cc(40, 0) * 5) )
                .modulateScale(
                osc(22).modulateScale(noise(() => _cc(40, 0)))
                )
            )
        )

        .layer(
        osc(23, .05, () => 1.0 + _cc(31, 0))
            .modulate(osc(2, .1))
            .mask(
            shape(32, .1, .001)
            .modulatePixelate(noise(2))
                .scale(() => 0.01 + (a.fft[1] * _cc(41, 0) * 5) )
                .modulateScale(
                osc(22).modulateScale(noise(() => _cc(41, 0)))
                )
            )
        )

        .layer(
        osc(111, .05, () => 1.0 + _cc(32, 0))
            .modulate(osc(2, .1))
            .mask(
            shape(32, .1, 0)
                .modulatePixelate(noise(2))
                .scale(() => 0.01 + (a.fft[2] * _cc(42, 0) * 5) )
                .modulateScale(osc(() => _cc(42, 0), .1))
            )
        )

        .layer(
        osc(1111, .05, () => 1.0 + _cc(33, 0))
            .modulate(osc(2, .1))
            .mask(
            shape(32, .1, 0)
                .scrollY(-0.1)
                .scale(() => 0.01 + (a.fft[3] * _cc(43, 0) * 5) )
                .modulateScale(osc(() => _cc(43, 0), .1))
            )
        )

        .layer(
        osc(42, .1, () => 1.0 + _cc(34, 0))
            .modulateScale(osc(2, .1))
            .mask(
            shape(4, .1, 0)
                .modulatePixelate(noise(2))
                .scale(() => 0.01 + (a.fft[4] * _cc(44, 0) * 5) )
                .modulateScale(
                osc(2).modulateScale(osc(() => a.fft[4] + _cc(44, 0) , .1))
                )
            )
        )

        // Transformações finais suavizadas
        .scrollX(() =>  _cc(36, 0) / 127)
        .scrollX(() =>  + _cc(35, 0) * -1 / 127)
        .scrollY(() =>  _cc(45, 0) / 127)
        .scrollY        (() =>  + _cc(46, 0) * -1 / 127)
        .scale(() => 1.005 + _cc(47, 0))
        .rotate(() => .004 + _cc(37, 0))
        .out(o0);
  `,

  CHAOS2: `
    src(o0)
            .layer(
                osc(-223, .05, () => 1.0 + _cc(30, 0))
                    .modulate(osc(2, .1))
                    .mask(
                        shape(4, .1, .001)
                        .modulatePixelate(noise(2))
                            .scale(() => 0.01 + (a.fft[0] * _cc(40, 0) * 5))
                            .modulateScale(
                                osc(2).modulate(noise(4))
                            )
                    )
            )

            // Layer 2: Reativo ao BAIXO
            .layer(
                osc(23, .05, () => 1.0 + _cc(31, 0))
                    .modulate(osc(2, .1))
                    .mask(
                        shape(32, .1, .001)
                        .modulatePixelate(noise(2))
                            .scale(() => 0.01 + (a.fft[1] * _cc(41, 0) * 5))
                            .modulateScale(
                                osc(2).modulateScale(noise(4))
                            )
                    )
            )

            // Layer 3: Reativo às GUITARRAS
            .layer(
                osc(111, .05, () => 1.0 + _cc(32, 0))
                    .modulate(noise(2, .1))
                    .mask(
                        shape(2, .1, 0)
                            .modulatePixelate(voronoi(10))
                            .scale(() => 0.01 + (a.fft[2] * _cc(42, 0) * 5))
                            .modulateScale(osc(32, .1))
                    )
            )

            // Layer 4: Reativo aos TECLADOS
            .layer(
                osc(1111, .05, () => 1.0 + _cc(33, 0))
                    .modulate(osc(2, .1))
                    .mask(
                        shape(32, .1, 0)
                            .modulatePixelate(noise(2))
                            .scale(() => 0.01 + (a.fft[3] * _cc(43, 0) * 5))
                            .modulateScale(
                                osc(-32, .1).modulateScale(noise(() => _cc(43, 0)))
                            )
                    )
            )

            // Layer 5: Reativo ao VOCAL
            .layer(
                osc(42, .1, () => 1.0 + _cc(34, 0))
                    .modulateScale(osc(2, .1))
                    .mask(
                        shape(4, .1, 0)
                            .modulatePixelate(noise(2))
                            .scale(() => 0.01 + (a.fft[4] * _cc(44, 0) * 5))
                            .modulateScale(
                                osc(2).modulateScale(osc(() => a.fft[4] + _cc(44, 0), .1))
                            )
                    )
            )

            // Transformações finais
            .scrollX(() => _cc(36, 0) / 127)
            .scrollX(() => _cc(35, 0) * -1 / 127)
            .scrollY(() => _cc(45, 0) / 127)
            .scrollY(() => _cc(46, 0) * -1 / 127)
            .scale(() => 1.005 + _cc(47, 0))
            .rotate(() => .004 + _cc(37, 0))
            .out(o0);
  `,

  CHAOS3: `
    src(o0)
            .layer(
                osc(-111, -.05, () => 1.0 + _cc(30, 0))
                    .modulate(osc(2, .1))
                    .mask(
                        shape(32, .1, 0)
                            .modulatePixelate(noise(2))
                            .scale(() => 0.01 + (a.fft[0] * _cc(40, 0) * 5))
                            .modulateScale(osc(32, .1))
                    )
            )

            // Layer 2: Osc principal com reação aos médios das guitarras
            .layer(
                osc(111, .05, () => 1.0 + _cc(31, 0))
                    .modulate(osc(2, .1))
                    .mask(
                        shape(32, .1, 0)
                            .modulatePixelate(noise(2))
                            .scale(() => 0.01 + (a.fft[1] * _cc(41, 0) * 5))
                            .modulateScale(osc(32, .1))
                    )
            )

            // Layer 3: Osc secundário com reação aos agudos dos teclados
            .layer(
                osc(222, .05, () => 1.0 + _cc(32, 0))
                    .modulate(osc(2, .1))
                    .mask(
                        shape(32, .1, 0)
                            .scrollY(-0.1)
                            .scale(() => 0.01 + (a.fft[2] * _cc(42, 0) * 5))
                            .modulateScale(
                                osc(-32, .1).modulateScale(noise(-4))
                            )
                    )
            )

            // Transformações finais
            .scrollX(() => _cc(36, 0) / 127)
            .scrollX(() => _cc(35, 0) * -1 / 127)
            .scrollY(() => _cc(45, 0) / 127)
            .scrollY(() => _cc(46, 0) * -1 / 127)
            .scale(() => 1.005 + _cc(47, 0))
            .rotate(() => .004 + _cc(37, 0))
            .out(o0);
  `,

  CHAOS4: `
    src(o0)
            .layer(
                osc(-111, .05, () => 1.0 + _cc(30, 0))
                    .modulate(osc(-2, .1))
                    .mask(
                        shape(32, .1, 0)
                            .modulatePixelate(noise(-2))
                            .scale(() => 0.01 + (a.fft[0] * _cc(40, 0) * 5))
                            .modulateScale(osc(32, .1))
                    )
            )

            // Layer 3: Reativo às GUITARRAS
            .layer(
                osc(111, .05, () => 1.0 + _cc(31, 0))
                    .modulate(osc(2, .1))
                    .mask(
                        shape(32, .1, 0)
                            .modulatePixelate(noise(2))
                            .scale(() => 0.01 + (a.fft[1] * _cc(41, 0) * 5))
                            .modulateScale(osc(32, .1))
                    )
            )

            // Layer 4: Reativo aos TECLADOS
            .layer(
                osc(1111, .05, () => 1.0 + _cc(32, 0))
                    .modulate(osc(2, .1))
                    .color(1,0,0)
                    .mask(
                        shape(32, .1, 0)
                            .scrollY(-0.1)
                            .scale(() => 0.01 + (a.fft[2] * _cc(42, 0) * 5))
                            .modulateScale(
                                osc(-32, .1).modulateScale(noise(-4))
                            )
                    )
            )

            // Layer 5: Reativo ao VOCAL
            .layer(
                osc(422, .1, () => 1.0 + _cc(33, 0))
                    .modulate(osc(2, .1))
                    .color(1,0,1)
                    .mask(
                        shape(4, .1, 0)
                            .modulatePixelate(noise(2))
                            .scale(() => 0.01 + (a.fft[3] * _cc(43, 0) * 5))
                            .modulateScale(
                                osc(2).modulateScale(osc(32, .1))
                            )
                    )
            )

            // Layer 2: Reativo ao BAIXO
            .layer(
                osc(322, .05, () => 1.0 + _cc(34, 0))
                    .modulate(osc(1, .1))
                    .mask(
                        shape(4, .1, 0)
                            .modulatePixelate(noise(-2))
                            .scale(() => 0.01 + (a.fft[4] * _cc(44, 0) * 5))
                            .modulateScale(
                                osc(2).modulateScale(osc(32, .1))
                            )
                    )
            )

            // Transformações finais
            .scrollX(() => _cc(36, 0) / 127)
            .scrollX(() => _cc(35, 0) * -1 / 127)
            .scrollY(() => _cc(45, 0) / 127)
            .scrollY(() => _cc(46, 0) * -1 / 127)
            .scale(() => 1.005 + _cc(47, 0))
            .rotate(() => .004 + _cc(37, 0))
            .out(o0);
  `,

  ENTIDADE: `
    // Override de sensibilidade específico desta faixa (padrão global = 4)
    a.setScale(8)

    // Composição visual
    src(o0)
        .layer(
            shape(32, 0, 1)
                .diff(
                    osc(444, .01, () => 1.0 + _cc(30, 0))
                        .modulate(noise(4, 0.01))
                )
                .mask(
                    shape(32, .1)
                        .scale(() => 0.01 + (a.fft[0] * _cc(40, 0) * 5))
                )
        )
        .layer(
            shape(32, 0, 1)
                .diff(
                    osc(-444, .01, () => 1.0 + _cc(31, 0))
                        .modulate(noise(-2, 0.01))
                )
                .mask(
                    shape(32, .1)
                        .scale(1, innerHeight / innerWidth, 1)
                        .scale(() => 0.01 + (a.fft[1] * _cc(41, 0) * 5))
                )
        )
        .layer(
            shape(32, 0, 1)
                .diff(
                    osc(444, .01, () => 1.0 + _cc(32, 0))
                        .modulate(noise(2, 0.01))
                )
                .mask(
                    shape(32, .1)
                        .scale(1, innerHeight / innerWidth, 1)
                        .scrollY(-0.13)
                        .scale(() => 0.01 + (a.fft[2] * _cc(42, 0) * 5))
                )
        )
        .layer(
            shape(32, 0, 1)
                .diff(
                    osc(444, .01, () => 1.0 + _cc(33, 0))
                        .modulate(noise(2, 0.01))
                )
                .mask(
                    shape(32, .1)
                        .scale(1, innerHeight / innerWidth, 1)
                        .scrollY(0.13)
                        .scale(() => 0.01 + (a.fft[3] * _cc(43, 0) * 5))
                )
        )
        // Layer 5 (esquerda, scrollX -0.1) + Layer 6 (direita, scrollX +0.1):
        // par simétrico na banda a.fft[4], ambos controlados por CC34/CC44 para
        // eliminar o conflito anterior de CC35/CC45 com scrollX/scrollY globais.
        .layer(
            shape(32, 0, 1)
                .diff(
                    osc(444, .01, () => 1.0 + _cc(34, 0))
                        .modulate(noise(2, 0.01))
                )
                .mask(
                    shape(32, .1)
                        .scale(1, innerHeight / innerWidth, 1)
                        .scrollX(-0.1)
                        .scale(() => 0.01 + (a.fft[4] * _cc(44, 0) * 5))
                )
        )
        .layer(
            shape(32, 0, 1)
                .diff(
                    osc(444, .01, () => 1.0 + _cc(34, 0))
                        .modulate(noise(2, 0.01))
                )
                .mask(
                    shape(32, .1)
                        .scale(1, innerHeight / innerWidth, 1)
                        .scrollX(0.1)
                        .scale(() => 0.01 + (a.fft[4] * _cc(44, 0) * 5))
                )
        )

        // Transformações finais (CC35/36 = scrollX, CC45/46 = scrollY, CC47 = scale, CC37 = rotate)
        .scrollX(() => _cc(36, 0) / 127)
        .scrollX(() => _cc(35, 0) * -1 / 127)
        .scrollY(() => _cc(45, 0) / 127)
        .scrollY(() => _cc(46, 0) * -1 / 127)
        .scale(() => 1.005 + _cc(47, 0))
        .rotate(() => .004 + _cc(37, 0))
        .out(o0)
  `,

  NEON1: `
    src(o0)

        // LAYER 1 - reativo ao sub-bass
        .layer(
            noise(100, .05, () => 1.0 + _cc(30, 0))
                .color(100,0,0)
                .modulatePixelate(osc(-2, .1))
                .mask(
                    shape(32, .1, .001)
                        .rotate(90)
                        .modulatePixelate(noise(2))
                        .scale(() => 0.01 + (a.fft[0] * _cc(40, 0) * 5))
                        .modulateScale(
                            osc(10).modulateScale(noise(() => _cc(40, 0)))
                        )
                )
        )
        // LAYER 2 - reativo ao baixo
        .layer(
            osc(100, .05, () => 1.0 + _cc(31, 0))
                .color(1,0,-1)
                .colorama(-1)
                .modulatePixelate(osc(-2, .1))
                .mask(
                    shape(32, .1, .001)
                        .rotate(40)
                        .modulatePixelate(noise(5))
                        .scale(() => 0.01 + (a.fft[1] * _cc(41, 0) * 5))
                        .modulate(
                            osc(10).modulateScale(noise(() => _cc(41, 0)))
                        )
                )
        )
        // LAYER 3 - reativo aos médios
        .layer(
            voronoi(10, .05, () => 1.0 + _cc(32, 0))
                .color(1,0,-1)
                .colorama(-2)
                .modulatePixelate(osc(-2, .1))
                .mask(
                    shape(32, .1, .001)
                        .rotate(40)
                        .modulatePixelate(noise(5))
                        .scale(() => 0.01 + (a.fft[2] * _cc(42, 0) * 5))
                        .modulate(
                            osc(10).modulateScale(noise(() => _cc(42, 0)))
                        )
                )
        )
        // LAYER 4 - reativo aos agudos
        .layer(
            osc(10, .05, () => 1.0 + _cc(33, 0))
                .color(1,0,-1)
                .colorama(-3)
                .mask(
                    shape(32, .1, .001)
                        .modulatePixelate(noise(1))
                        .scale(() => 0.01 + (a.fft[2] * _cc(43, 0) * 5))
                        .modulate(
                            osc(100).modulateScale(osc(() => _cc(43, 0)))
                        )
                )
        )

        // TRANSFORMAÇÕES FINAIS
        .scrollX(() => _cc(36, 0) / 127)
        .scrollX(() => _cc(35, 0) * -1 / 127)
        .scrollY(() => _cc(45, 0) / 127)
        .scrollY(() => _cc(46, 0) * -1 / 127)
        .scale(() => 1.005 + _cc(47, 0))
        .rotate(() => .004 + _cc(37, 0))

        .out(o0)
  `,

  TRIANGLES1: `
    src(o0)

        // LAYER 1 - reativo ao sub-bass
        .layer(
            osc(111,.01,() => 1.0 + _cc(30, 0))
                .modulateScale(noise(2))
                .mask(
                    shape(3, .1, .002)
                        .scale(1, innerHeight / innerWidth, 1)
                        .scale(() => 0.01 + (a.fft[0] * _cc(40, 0) * 5))
                )
        )
        // LAYER 2
        .layer(
            osc(111,.01,() => 1.0 + _cc(31, 0))
                .modulateScale(noise(4))
                .mask(
                    shape(3, .1, .002)
                        .scale(1, innerHeight / innerWidth, 1)
                        .scrollX(-0.1)
                        .scale(() => 0.01 + (a.fft[1] * _cc(41, 0) * 5))
                )
        )
        // LAYER 3
        .layer(
            osc(111,.01,() => 1.0 + _cc(32, 0))
                .modulateScale(noise(4))
                .mask(
                    shape(3, .1, .002)
                        .scale(1, innerHeight / innerWidth, 1)
                        .scrollX(0.1)
                        .scale(() => 0.01 + (a.fft[2] * _cc(42, 0) * 5))
                )
        )
        // LAYER 4
        .layer(
            osc(111,.01,() => 1.0 + _cc(33, 0))
                .modulateScale(noise(4))
                .mask(
                    shape(3, .1, .002)
                        .scale(1, innerHeight / innerWidth, 1)
                        .scrollY(0.13)
                        .scale(() => 0.01 + (a.fft[3] * _cc(43, 0) * 5))
                )
        )
        // LAYER 5
        .layer(
            osc(111,.01,() => 1.0 + _cc(34, 0))
                .modulateScale(noise(4))
                .mask(
                    shape(3, .1, .002)
                        .scale(1, innerHeight / innerWidth, 1)
                        .scrollY(-0.13)
                        .scale(() => 0.01 + (a.fft[4] * _cc(44, 0) * 5))
                )
        )

        // TRANSFORMAÇÕES FINAIS
        .scrollX(() => _cc(36, 0) / 127)
        .scrollX(() => _cc(35, 0) * -1 / 127)
        .scrollY(() => _cc(45, 0) / 127)
        .scrollY(() => _cc(46, 0) * -1 / 127)
        .scale(() => 1.005 + _cc(47, 0))
        .rotate(() => .004 + _cc(37, 0))

        .out(o0)
  `,

  // Exemplo de faixa usando a Matriz de Sinais (`window.vj` — abra com tecla M).
  // Todas as variáveis (layer1, layer2, kick, energy, drift) podem trocar de
  // fonte ao vivo pela UI (Mesa USB, Mic, Canal L/R, MIDI CC, LFO ou Manual).
  SIGNAL1: `
    src(o0)
        .layer(
            osc(60, 0.04, () => 0.8 + vj.v("energy") * 1.4)
                .modulate(noise(3, 0.1), () => 0.05 + vj.v("layer1") * 0.4)
                .mask(
                    shape(32, 0.12, 0.01)
                        .scale(1, innerHeight / innerWidth, 1)
                        .scale(() => 0.08 + vj.v("layer1") * 1.8)
                )
        )
        .layer(
            osc(-120, 0.06, () => 1.0 + vj.v("kick"))
                .color(1, 0.25, 0.8)
                .mask(
                    shape(4, 0.1, 0.005)
                        .rotate(() => time * 0.4 + vj.v("drift") * 3)
                        .scale(() => 0.05 + vj.v("layer2") * 1.6)
                )
        )
        .scrollX(() => vj.v("drift") * 0.04)
        .scale(() => 1.004 + vj.v("kick") * 0.04)
        .rotate(() => 0.003 + vj.v("drift") * 0.02)
        .out(o0)
  `,

  // ═════════════════════════════════════════════════════════════════════════
  // CURADORIA HYDRA · 6 APROVADOS FINAIS (10 PARÂMETROS DINÂMICOS POR OBRA)
  // ═════════════════════════════════════════════════════════════════════════

  // 01 · HORIZONTE LÍQUIDO — 5 estratos ondulantes com dinâmica ampla de forma, cor e feedback
  CUR_01_HORIZONTE: `
    const spd   = vj.param("speed",  { label: "Velocidade",     min: 0,     max: 3.0,  step: 0.01, value: 0.28 })
    const tide  = vj.param("tide",   { label: "Maré / Onda",    min: 0,     max: 2.6,  step: 0.01, value: 0.55 })
    const rise  = vj.param("rise",   { label: "Subida / Queda", min: -2.5,  max: 2.5,  step: 0.02, value: 0.5 })
    const dens  = vj.param("dens",   { label: "Densidade",      min: 8,     max: 260,  step: 1,    value: 64 })
    const bandW = vj.param("bandW",  { label: "Espessura Fitas",min: 0.25,  max: 2.6,  step: 0.02, value: 1.0 })
    const turb  = vj.param("turb",   { label: "Freq. Ruído",    min: 0.4,   max: 8.0,  step: 0.05, value: 2.2 })
    const phase = vj.param("phase",  { label: "Cor / Fase",     min: 0,     max: 6.28, step: 0.01, value: 0.5 })
    const sat   = vj.param("sat",    { label: "Saturação",      min: 0,     max: 2.4,  step: 0.02, value: 1.0 })
    const zoom  = vj.param("zoom",   { label: "Zoom Feedback",  min: 0.92,  max: 1.08, step: 0.002,value: 1.0016 })
    const tilt  = vj.param("tilt",   { label: "Inclinação",     min: -1.57, max: 1.57, step: 0.01, value: 0.0 })

    src(o0)
      .layer(
        osc(() => dens(), 0.02, () => 0.3 + phase() + _cc(30, 0))
          .modulate(noise(() => turb() * 0.9, 0.03), () => 0.22 * tide())
          .mask(
            shape(2, () => 0.075 * bandW(), 0.012)
              .scrollY(-0.24)
              .modulate(noise(() => turb() * 0.8, 0.025), () => 0.12 * tide())
              .scale(1, () => 0.65 + 0.18 * Math.sin(time * 0.42) + a.fft[0] * (0.7 + _cc(40, 0) * 3.5))
          )
      )
      .layer(
        osc(() => dens() * 1.35, -0.02, () => 0.9 + phase() + _cc(31, 0))
          .modulate(osc(() => Math.max(1, turb() * 1.35), 0.03), () => 0.18 * tide())
          .mask(
            shape(2, () => 0.065 * bandW(), 0.012)
              .scrollY(-0.11)
              .modulate(noise(() => turb(), 0.025), () => 0.14 * tide())
              .scale(1, () => 0.6 + 0.16 * Math.cos(time * 0.48) + a.fft[1] * (0.7 + _cc(41, 0) * 3.5))
          )
      )
      .layer(
        osc(() => dens() * 1.8, 0.018, () => 1.5 + phase() + _cc(32, 0))
          .color(1.0, 0.4, 0.28)
          .modulate(noise(() => turb() * 1.25, 0.025), () => 0.2 * tide())
          .mask(
            shape(2, () => 0.055 * bandW(), 0.01)
              .scrollY(0.02)
              .modulate(osc(() => Math.max(1, turb() * 0.9), 0.03), () => 0.14 * tide())
              .scale(1, () => 0.56 + 0.16 * Math.sin(time * 0.54 + 1.1) + a.fft[2] * (0.75 + _cc(42, 0) * 3.5))
          )
      )
      .layer(
        osc(() => dens() * 0.75, 0.022, () => 2.1 + phase() + _cc(33, 0))
          .color(0.55, 0.72, 1.0)
          .modulate(noise(() => -turb() * 0.9, 0.025), () => 0.18 * tide())
          .mask(
            shape(2, () => 0.06 * bandW(), 0.012)
              .scrollY(0.15)
              .modulate(noise(() => turb() * 0.9, 0.02), () => 0.12 * tide())
              .scale(1, () => 0.58 + 0.16 * Math.cos(time * 0.5 + 2.0) + a.fft[3] * (0.7 + _cc(43, 0) * 3.5))
          )
      )
      .layer(
        osc(() => dens() * 2.2, -0.016, () => 2.7 + phase() + _cc(34, 0))
          .mask(
            shape(2, () => 0.045 * bandW(), 0.01)
              .scrollY(0.27)
              .modulate(noise(() => turb() * 1.1, 0.025), () => 0.12 * tide())
              .scale(1, () => 0.54 + 0.14 * Math.sin(time * 0.58 + 2.7) + a.fft[4] * (0.7 + _cc(44, 0) * 3.5))
          )
      )
      .saturate(() => sat())
      .scrollX(() => ((_cc(36, 0) - _cc(35, 0)) / 127) * Math.max(0.25, spd()))
      .scrollY(() => (0.0034 * rise() * spd()) + ((_cc(45, 0) - _cc(46, 0)) / 127) * Math.max(0.25, spd()))
      .scale(() => 1 + ((zoom() - 1) * Math.max(0.25, spd())) + (_cc(47, 0) * 0.25 * Math.max(0.2, spd())))
      .rotate(() => (tilt() * 0.02 * Math.max(0.2, spd())) + (_cc(37, 0) * 0.25 * Math.max(0.2, spd())))
      .out(o0)
    render(o0)
  `,

  // 02 · MARÉ DUPLA o0⇄o1 — Correntes opostas em 2 buffers com torção, contraste e deslocamento cromático
  CUR_02_MARE_DUPLA: `
    const spd    = vj.param("speed",    { label: "Velocidade",     min: 0,    max: 3.0,  step: 0.01,  value: 0.28 })
    const couple = vj.param("couple",   { label: "Acopl. o1→o0",   min: 0,    max: 0.95, step: 0.005, value: 0.14 })
    const rise   = vj.param("rise",     { label: "Contracorrente", min: -2.5, max: 2.5,  step: 0.02,  value: 0.55 })
    const driftX = vj.param("driftX",   { label: "Deriva Lateral", min: -2.5, max: 2.5,  step: 0.02,  value: 0.4 })
    const dens   = vj.param("dens",     { label: "Densidade",      min: 8,    max: 240,  step: 1,     value: 58 })
    const twist  = vj.param("twist",    { label: "Torção o1",      min: -0.9, max: 0.9,  step: 0.01,  value: 0.0 })
    const bandW  = vj.param("bandW",    { label: "Largura Fitas",  min: 0.25, max: 2.5,  step: 0.02,  value: 1.0 })
    const phase  = vj.param("phase",    { label: "Cor / Fase",     min: 0,    max: 6.28, step: 0.01,  value: 0.65 })
    const ctr    = vj.param("contrast", { label: "Contraste",      min: 0.5,  max: 2.4,  step: 0.02,  value: 1.0 })
    const chroma = vj.param("chroma",   { label: "Desloc. Cor",    min: 0,    max: 1.2,  step: 0.01,  value: 0.0 })

    // Buffer o1: maré profunda descendo lentamente (campo modulador vivo)
    src(o1)
      .layer(
        osc(() => dens() * 0.6, -0.018, () => 0.5 + phase() + _cc(30, 0))
          .modulate(noise(1.8, 0.02), 0.25)
          .mask(shape(2, () => 0.09 * bandW(), 0.025).scrollY(-0.18).modulate(noise(1.6, 0.02), 0.14))
      )
      .layer(
        osc(() => dens() * 0.9, 0.016, () => 1.8 + phase() + _cc(31, 0))
          .modulate(noise(2.4, 0.02), 0.22)
          .mask(shape(2, () => 0.08 * bandW(), 0.025).scrollY(0.18).modulate(noise(2.1, 0.02), 0.14))
      )
      .scrollY(() => -0.0032 * rise() * spd())
      .scrollX(() => 0.003 * driftX() * spd())
      .out(o1)

    // Buffer o0: horizontes subindo e deformados em tempo real por src(o1)
    src(o0)
      .modulate(src(o1), () => couple() * 0.18 * Math.max(0.15, spd()))
      .modulateRotate(src(o1), () => twist() * 0.18 * Math.max(0.15, spd()))
      .layer(
        osc(() => dens(), 0.02, () => 0.2 + phase() + _cc(30, 0))
          .modulate(src(o1), () => couple())
          .mask(
            shape(2, () => 0.065 * bandW(), 0.012)
              .scrollY(-0.22)
              .modulate(src(o1), () => couple() * 0.85)
              .scale(1, () => 0.65 + 0.16 * Math.sin(time * 0.45) + a.fft[0] * (0.7 + _cc(40, 0) * 3.5))
          )
      )
      .layer(
        osc(() => dens() * 1.4, -0.018, () => 1.1 + phase() + _cc(32, 0))
          .color(1.0, 0.42, 0.28)
          .modulate(src(o1), () => couple() * 1.1)
          .mask(
            shape(2, () => 0.055 * bandW(), 0.01)
              .scrollY(0.0)
              .modulate(noise(2.2, 0.02), 0.12)
              .scale(1, () => 0.58 + 0.16 * Math.cos(time * 0.5) + a.fft[2] * (0.75 + _cc(42, 0) * 3.5))
          )
      )
      .layer(
        osc(() => dens() * 1.9, 0.015, () => 2.2 + phase() + _cc(33, 0))
          .color(0.55, 0.75, 1.0)
          .modulate(src(o1), () => couple() * 0.9)
          .mask(
            shape(2, () => 0.055 * bandW(), 0.012)
              .scrollY(0.22)
              .modulate(src(o1), () => couple() * 0.7)
              .scale(1, () => 0.6 + 0.15 * Math.sin(time * 0.52 + 1.8) + a.fft[3] * (0.7 + _cc(43, 0) * 3.5))
          )
      )
      .contrast(() => ctr())
      .colorama(() => chroma() * 0.08)
      .scrollX(() => ((_cc(36, 0) - _cc(35, 0)) / 127) * Math.max(0.25, spd()))
      .scrollY(() => (0.0034 * rise() * spd()) + ((_cc(45, 0) - _cc(46, 0)) / 127) * Math.max(0.25, spd()))
      .scale(() => 1 + (0.0014 * spd()) + (_cc(47, 0) * 0.25 * Math.max(0.2, spd())))
      .rotate(() => (_cc(37, 0) * 0.25 * Math.max(0.2, spd())))
      .out(o0)
    render(o0)
  `,

  // 05 · CISALHAMENTO MAGNÉTICO — Fitas rasgadas lateralmente com grade de blocos, ângulo e repetição
  CUR_05_CISALHAMENTO: `
    const spd    = vj.param("speed",  { label: "Velocidade",     min: 0,     max: 3.0,  step: 0.01,  value: 0.28 })
    const shear  = vj.param("shear",  { label: "Cisalhamento X", min: 0,     max: 1.1,  step: 0.005, value: 0.15 })
    const blocks = vj.param("blocks", { label: "Grade Blocos",   min: 4,     max: 96,   step: 1,     value: 24 })
    const rise   = vj.param("rise",   { label: "Subida",         min: -2.5,  max: 2.5,  step: 0.02,  value: 0.45 })
    const dens   = vj.param("dens",   { label: "Densidade",      min: 8,     max: 260,  step: 1,     value: 82 })
    const bandW  = vj.param("bandW",  { label: "Espessura Fios", min: 0.2,   max: 2.6,  step: 0.02,  value: 1.0 })
    const repX   = vj.param("repX",   { label: "Repetição X",    min: 1,     max: 5,    step: 0.1,   value: 1.0 })
    const phase  = vj.param("phase",  { label: "Cor / Fase",     min: 0,     max: 6.28, step: 0.01,  value: 0.4 })
    const sat    = vj.param("sat",    { label: "Saturação",      min: 0,     max: 2.4,  step: 0.02,  value: 1.0 })
    const tilt   = vj.param("tilt",   { label: "Ângulo Rasgo",   min: -1.57, max: 1.57, step: 0.01,  value: 0.0 })

    // Buffer o1: bandas escalonadas lentas que empurram o0 no eixo X
    osc(9, 0.025, 0)
      .rotate(() => 1.57 + tilt())
      .modulate(noise(2, 0.03), 0.35)
      .pixelate(() => blocks(), () => Math.max(4, blocks() * 0.75))
      .out(o1)

    src(o0)
      .modulateScrollX(src(o1), () => shear() * 0.05 * spd())
      .layer(
        osc(() => dens(), 0.02, () => 0.2 + phase() + _cc(30, 0))
          .modulateScrollX(src(o1), () => shear())
          .mask(
            shape(2, () => 0.06 * bandW(), 0.008)
              .scrollY(-0.25)
              .modulateScrollX(src(o1), () => shear() * 0.8)
              .scale(1, () => 0.65 + 0.16 * Math.sin(time * 0.44) + a.fft[0] * (0.7 + _cc(40, 0) * 3.5))
          )
      )
      .layer(
        osc(() => dens() * 1.4, -0.018, () => 1.0 + phase() + _cc(31, 0))
          .color(1.0, 0.36, 0.26)
          .modulateScrollX(src(o1), () => -shear() * 1.1)
          .mask(
            shape(2, () => 0.05 * bandW(), 0.008)
              .scrollY(-0.08)
              .modulate(noise(2.2, 0.025), 0.1)
              .scale(1, () => 0.6 + 0.15 * Math.cos(time * 0.5) + a.fft[1] * (0.7 + _cc(41, 0) * 3.5))
          )
      )
      .layer(
        osc(() => dens() * 1.9, 0.018, () => 1.8 + phase() + _cc(32, 0))
          .color(0.92, 0.88, 0.82)
          .modulateScrollX(src(o1), () => shear() * 1.2)
          .mask(
            shape(2, () => 0.045 * bandW(), 0.006)
              .scrollY(0.09)
              .modulate(osc(2, 0.03), 0.09)
              .scale(1, () => 0.58 + 0.15 * Math.sin(time * 0.54 + 1.4) + a.fft[2] * (0.75 + _cc(42, 0) * 3.5))
          )
      )
      .layer(
        osc(() => dens() * 0.8, 0.02, () => 2.5 + phase() + _cc(33, 0))
          .color(0.55, 0.72, 1.0)
          .modulateScrollX(src(o1), () => -shear() * 0.9)
          .mask(
            shape(2, () => 0.055 * bandW(), 0.008)
              .scrollY(0.25)
              .modulate(noise(2.4, 0.025), 0.1)
              .scale(1, () => 0.62 + 0.14 * Math.cos(time * 0.48 + 2.2) + a.fft[3] * (0.7 + _cc(43, 0) * 3.5))
          )
      )
      .repeatX(() => repX())
      .saturate(() => sat())
      .scrollX(() => ((_cc(36, 0) - _cc(35, 0)) / 127) * Math.max(0.25, spd()))
      .scrollY(() => (0.0032 * rise() * spd()) + ((_cc(45, 0) - _cc(46, 0)) / 127) * Math.max(0.25, spd()))
      .scale(() => 1 + (0.0014 * spd()) + (_cc(47, 0) * 0.25 * Math.max(0.2, spd())))
      .rotate(() => (_cc(37, 0) * 0.25 * Math.max(0.2, spd())))
      .out(o0)
    render(o0)
  `,

  // 06 · REFLEXO DE LAGO — Horizontes espelhados em água modulada com linha d'água e caleidoscópio opcional
  CUR_06_ESPELHO_AGUA: `
    const spd     = vj.param("speed",   { label: "Velocidade",     min: 0,     max: 3.0,  step: 0.01,  value: 0.26 })
    const ripple  = vj.param("ripple",  { label: "Ondulação Água", min: 0,     max: 0.95, step: 0.005, value: 0.14 })
    const ripFreq = vj.param("ripFreq", { label: "Freq. Água",     min: 4,     max: 64,   step: 1,     value: 18 })
    const horizon = vj.param("horizon", { label: "Linha d'Água",   min: -0.35, max: 0.35, step: 0.01,  value: 0.0 })
    const rise    = vj.param("rise",    { label: "Maré Céu",       min: -2.5,  max: 2.5,  step: 0.02,  value: 0.45 })
    const dens    = vj.param("dens",    { label: "Densidade",      min: 8,     max: 220,  step: 1,     value: 62 })
    const bandW   = vj.param("bandW",   { label: "Largura Céu",    min: 0.25,  max: 2.5,  step: 0.02,  value: 1.0 })
    const phase   = vj.param("phase",   { label: "Cor / Fase",     min: 0,     max: 6.28, step: 0.01,  value: 0.7 })
    const sat     = vj.param("sat",     { label: "Saturação",      min: 0,     max: 2.4,  step: 0.02,  value: 1.0 })
    const glow    = vj.param("glow",    { label: "Contraste / Luz",min: 0.5,   max: 2.4,  step: 0.02,  value: 1.0 })

    // Buffer o1: céu de estratos subindo na metade superior
    src(o1)
      .layer(
        osc(() => dens(), 0.018, () => 0.3 + phase() + _cc(30, 0))
          .modulate(noise(2, 0.025), 0.18)
          .mask(
            shape(2, () => 0.07 * bandW(), 0.014)
              .scrollY(-0.22)
              .modulate(noise(1.8, 0.025), 0.11)
              .scale(1, () => 0.65 + 0.16 * Math.sin(time * 0.42) + a.fft[0] * (0.7 + _cc(40, 0) * 3.5))
          )
      )
      .layer(
        osc(() => dens() * 1.6, -0.016, () => 1.3 + phase() + _cc(31, 0))
          .color(1.0, 0.46, 0.3)
          .modulate(osc(3, 0.025), 0.16)
          .mask(
            shape(2, () => 0.055 * bandW(), 0.012)
              .scrollY(-0.06)
              .modulate(noise(2.2, 0.02), 0.12)
              .scale(1, () => 0.6 + 0.15 * Math.cos(time * 0.48) + a.fft[2] * (0.75 + _cc(42, 0) * 3.5))
          )
      )
      .layer(
        osc(() => dens() * 0.85, 0.02, () => 2.2 + phase() + _cc(32, 0))
          .color(0.55, 0.74, 1.0)
          .modulate(noise(2.4, 0.025), 0.16)
          .mask(
            shape(2, () => 0.045 * bandW(), 0.012)
              .scrollY(-0.34)
              .modulate(noise(2, 0.02), 0.1)
              .scale(1, () => 0.58 + 0.14 * Math.sin(time * 0.5 + 1.5) + a.fft[3] * (0.7 + _cc(43, 0) * 3.5))
          )
      )
      .scrollY(() => 0.0028 * rise() * spd())
      .scale(() => 1 + 0.0012 * spd())
      .out(o1)

    // Buffer o0: compõe céu o1 (em cima) + reflexo invertido e ondulado (embaixo)
    src(o1)
      .layer(
        src(o1)
          .scale(1, -1)
          .modulate(osc(() => ripFreq(), 0.04, 0).modulate(noise(2.5, 0.03), 0.4), () => ripple())
          .color(0.86, 0.9, 1.0)
          .mask(shape(2, 0.5, 0.015).scrollY(() => 0.25 + horizon()))
      )
      .saturate(() => sat())
      .contrast(() => glow())
      .scrollX(() => ((_cc(36, 0) - _cc(35, 0)) / 127) * Math.max(0.25, spd()))
      .scrollY(() => ((_cc(45, 0) - _cc(46, 0)) / 127) * Math.max(0.25, spd()))
      .scale(() => 1 + (_cc(47, 0) * 0.25 * Math.max(0.2, spd())))
      .rotate(() => (_cc(37, 0) * 0.25 * Math.max(0.2, spd())))
      .out(o0)
    render(o0)
  `,

  // 08 · INTERFERÊNCIA DIFF o1→o0 — Eco atrasado em o1 com zoom, giro, frequências duplas e inversão polar
  CUR_08_ABISMO_DIFF: `
    const spd     = vj.param("speed",   { label: "Velocidade",     min: 0,     max: 3.0,  step: 0.01,  value: 0.26 })
    const echo    = vj.param("echo",    { label: "Eco DIFF o1",    min: 0,     max: 1.0,  step: 0.01,  value: 0.32 })
    const zoomEco = vj.param("zoomEco", { label: "Zoom do Eco",    min: 0.94,  max: 1.08, step: 0.002, value: 1.006 })
    const spin    = vj.param("spin",    { label: "Giro Eco",       min: -0.08, max: 0.08, step: 0.002, value: 0.0 })
    const tide    = vj.param("tide",    { label: "Maré",           min: 0,     max: 2.4,  step: 0.01,  value: 0.55 })
    const rise    = vj.param("rise",    { label: "Subida",         min: -2.5,  max: 2.5,  step: 0.02,  value: 0.45 })
    const densA   = vj.param("densA",   { label: "Freq. Base A",   min: 12,    max: 220,  step: 1,     value: 68 })
    const densB   = vj.param("densB",   { label: "Freq. Contra B", min: 12,    max: 240,  step: 1,     value: 118 })
    const phase   = vj.param("phase",   { label: "Cor / Fase",     min: 0,     max: 6.28, step: 0.01,  value: 0.9 })
    const inv     = vj.param("invert",  { label: "Inversão Polar", min: 0,     max: 1.0,  step: 0.02,  value: 0.0 })

    // Buffer o1: memória defasada e levemente ampliada/girada de o0
    src(o0)
      .scale(() => 1 + (zoomEco() - 1) * Math.max(0.2, spd()))
      .rotate(() => spin() * Math.max(0.2, spd()))
      .scrollY(() => -0.004 * rise() * spd())
      .modulate(noise(2, 0.02), () => 0.04 * tide())
      .out(o1)

    // Buffer o0: horizontes novos colidindo em diff/blend com o eco de o1
    src(o0)
      .blend(src(o0).diff(src(o1)), () => echo() * 0.35)
      .layer(
        osc(() => densA(), 0.018, () => 0.4 + phase() + _cc(30, 0))
          .diff(osc(() => -densA() * 0.5, 0.015, () => 1.0 + phase()))
          .modulate(noise(2, 0.025), () => 0.18 * tide())
          .mask(
            shape(2, 0.068, 0.012)
              .scrollY(-0.22)
              .modulate(noise(1.8, 0.025), () => 0.12 * tide())
              .scale(1, () => 0.65 + 0.16 * Math.sin(time * 0.44) + a.fft[0] * (0.7 + _cc(40, 0) * 3.5))
          )
      )
      .layer(
        osc(() => densB(), -0.016, () => 1.5 + phase() + _cc(31, 0))
          .color(1.0, 0.44, 0.3)
          .modulate(src(o1), () => 0.18 * echo())
          .mask(
            shape(2, 0.055, 0.01)
              .scrollY(0.0)
              .modulate(osc(2, 0.025), () => 0.13 * tide())
              .scale(1, () => 0.58 + 0.16 * Math.cos(time * 0.5) + a.fft[2] * (0.75 + _cc(42, 0) * 3.5))
          )
      )
      .layer(
        osc(() => (densA() + densB()) * 0.5, 0.018, () => 2.3 + phase() + _cc(32, 0))
          .color(0.6, 0.76, 1.0)
          .modulate(src(o1), () => 0.15 * echo())
          .mask(
            shape(2, 0.058, 0.012)
              .scrollY(0.22)
              .modulate(noise(2.2, 0.02), () => 0.12 * tide())
              .scale(1, () => 0.6 + 0.15 * Math.sin(time * 0.48 + 1.8) + a.fft[3] * (0.7 + _cc(43, 0) * 3.5))
          )
      )
      .invert(() => inv())
      .scrollX(() => ((_cc(36, 0) - _cc(35, 0)) / 127) * Math.max(0.25, spd()))
      .scrollY(() => (0.003 * rise() * spd()) + ((_cc(45, 0) - _cc(46, 0)) / 127) * Math.max(0.25, spd()))
      .scale(() => 1 + (0.0014 * spd()) + (_cc(47, 0) * 0.25 * Math.max(0.2, spd())))
      .rotate(() => (_cc(37, 0) * 0.25 * Math.max(0.2, spd())))
      .out(o0)
    render(o0)
  `,

  // 11 · MERCÚRIO LÍQUIDO — Estratos metálicos em alto contraste com células de cromo, fusão e brilho
  CUR_11_MERCURIO: `
    const spd    = vj.param("speed",  { label: "Velocidade",      min: 0,    max: 3.0,  step: 0.01,  value: 0.26 })
    const sheen  = vj.param("sheen",  { label: "Refração Cromo",  min: 0,    max: 0.95, step: 0.005, value: 0.18 })
    const visc   = vj.param("visc",   { label: "Células Mercúrio",min: 1.5,  max: 18.0, step: 0.2,   value: 5.0 })
    const rise   = vj.param("rise",   { label: "Fluxo",           min: -2.5, max: 2.5,  step: 0.02,  value: 0.42 })
    const dens   = vj.param("dens",   { label: "Densidade",       min: 10,   max: 220,  step: 1,     value: 52 })
    const chrome = vj.param("chrome", { label: "Contraste Cromo", min: 0.6,  max: 3.2,  step: 0.05,  value: 1.5 })
    const sat    = vj.param("sat",    { label: "Saturação",       min: 0,    max: 2.2,  step: 0.02,  value: 0.85 })
    const bandW  = vj.param("bandW",  { label: "Espessura Veios", min: 0.25, max: 2.6,  step: 0.02,  value: 1.0 })
    const phase  = vj.param("phase",  { label: "Cor / Fase",      min: 0,    max: 6.28, step: 0.01,  value: 0.15 })
    const melt   = vj.param("melt",   { label: "Auto-Fusão o0",   min: 0,    max: 0.45, step: 0.005, value: 0.0 })

    // Buffer o1: campo especular metálico
    noise(() => Math.max(1, visc() * 0.6), 0.035)
      .diff(voronoi(() => visc(), 0.04, 0.35))
      .contrast(1.4)
      .out(o1)

    src(o0)
      .modulateScale(src(o1), () => melt() * 0.18 * Math.max(0.15, spd()))
      .layer(
        osc(() => dens(), 0.018, () => 0.15 + phase() * 0.4 + _cc(30, 0))
          .saturate(0.35)
          .contrast(() => chrome())
          .modulate(src(o1), () => sheen())
          .mask(
            shape(2, () => 0.08 * bandW(), 0.018)
              .scrollY(-0.22)
              .modulate(src(o1), () => sheen() * 0.9)
              .scale(1, () => 0.66 + 0.16 * Math.sin(time * 0.4) + a.fft[0] * (0.7 + _cc(40, 0) * 3.5))
          )
      )
      .layer(
        osc(() => dens() * 1.6, -0.016, () => 0.5 + phase() * 0.5 + _cc(31, 0))
          .color(0.75, 0.84, 1.0)
          .contrast(() => chrome() * 0.96)
          .modulate(src(o1), () => sheen() * 1.15)
          .mask(
            shape(2, () => 0.065 * bandW(), 0.016)
              .scrollY(-0.02)
              .modulate(src(o1), () => sheen() * 0.8)
              .scale(1, () => 0.6 + 0.16 * Math.cos(time * 0.46) + a.fft[1] * (0.75 + _cc(41, 0) * 3.5))
          )
      )
      .layer(
        osc(() => dens() * 2.3, 0.015, () => 1.0 + phase() * 0.5 + _cc(32, 0))
          .color(0.95, 0.92, 0.88)
          .contrast(() => chrome() * 1.05)
          .modulate(src(o1), () => sheen())
          .mask(
            shape(2, () => 0.052 * bandW(), 0.012)
              .scrollY(0.14)
              .modulate(noise(2.2, 0.025), 0.12)
              .scale(1, () => 0.56 + 0.14 * Math.sin(time * 0.52 + 1.4) + a.fft[2] * (0.75 + _cc(42, 0) * 3.5))
          )
      )
      .layer(
        osc(() => dens() * 0.9, -0.018, () => 1.6 + phase() + _cc(33, 0))
          .color(1.0, 0.48, 0.36)
          .modulate(src(o1), () => sheen() * 0.9)
          .mask(
            shape(2, () => 0.058 * bandW(), 0.015)
              .scrollY(0.27)
              .modulate(src(o1), () => sheen() * 0.75)
              .scale(1, () => 0.6 + 0.14 * Math.cos(time * 0.48 + 2.1) + a.fft[3] * (0.7 + _cc(43, 0) * 3.5))
          )
      )
      .saturate(() => sat())
      .scrollX(() => ((_cc(36, 0) - _cc(35, 0)) / 127) * Math.max(0.25, spd()))
      .scrollY(() => (0.003 * rise() * spd()) + ((_cc(45, 0) - _cc(46, 0)) / 127) * Math.max(0.25, spd()))
      .scale(() => 1 + (0.0014 * spd()) + (_cc(47, 0) * 0.25 * Math.max(0.2, spd())))
      .rotate(() => (_cc(37, 0) * 0.25 * Math.max(0.2, spd())))
      .out(o0)
    render(o0)
  `,

  // ═════════════════════════════════════════════════════════════════════════
  // ACERVO WiW · FXHASH & VERSUM (16 OBRAS HYDRA ORIGINAIS ENRIQUECIDAS)
  // Cada cena preserva o grafo Hydra original + Seletor de Edição/Seed ao vivo,
  // Velocidade contínua, controles autorais, Reatividade Áudio e Feedback.
  // ═════════════════════════════════════════════════════════════════════════

  // 01 · PARALELAS.1 (fxhash · WiW)
  WIW_01_PARALELAS: `
    const spd   = vj.param("speed",    { label: "Velocidade",       min: 0,    max: 3.0,  step: 0.01,  value: 0.55 })
    const seed  = vj.param("seed",     { label: "Edição / Seed",    min: 1,    max: 100,  step: 1,     value: 14 })
    const shpS  = vj.param("shpS",     { label: "Forma Base",       min: 0.3,  max: 2.5,  step: 0.02,  value: 1.0 })
    const oscM  = vj.param("oscM",     { label: "Freq. Paralelas",  min: 0.25, max: 2.5,  step: 0.02,  value: 1.0 })
    const pixM  = vj.param("pixM",     { label: "Pixelate",         min: 0.2,  max: 3.0,  step: 0.02,  value: 1.0 })
    const vorM  = vj.param("vorM",     { label: "Voronoi",          min: 0.25, max: 3.0,  step: 0.02,  value: 1.0 })
    const modM  = vj.param("modM",     { label: "Modulação",        min: 0,    max: 2.5,  step: 0.02,  value: 1.0 })
    const hueS  = vj.param("hueS",     { label: "Cor / Colorama",   min: -1.5, max: 1.5,  step: 0.01,  value: 0.0 })
    const aud   = vj.param("audio",    { label: "Reativ. Áudio",    min: 0,    max: 2.0,  step: 0.02,  value: 0.35 })
    const fb    = vj.param("fb",       { label: "Feedback / Eco",   min: 0,    max: 0.85, step: 0.01,  value: 0.0 })

    const _h = (s, k) => { const x = Math.sin(s * 127.1 + k * 311.7) * 43758.5453; return x - Math.floor(x) }
    const _btw = (k, a, b) => a + _h(seed(), k) * (b - a)

    shape(() => _btw(5, 3, 8) * shpS() + a.fft[0] * aud() * 2.0, 0.4, 0)
      .modulatePixelate(osc(() => _btw(4, 0.1, 0.9), () => _btw(4, 0.1, 0.9), 0), () => 10 * pixM())
      .diff(
        osc(() => _btw(9, 20, 60) * oscM(), () => _btw(3, 0.01, 0.03), () => _btw(1, 9, 100) + _cc(30, 0) * 8)
          .modulatePixelate(osc(0.204, 0.015), () => 10 * pixM())
      )
      .diff(
        osc(() => _btw(9, 20, 60) * oscM(), () => _btw(3, 0.01, 0.03), () => _btw(1, 9, 100))
          .modulatePixelate(voronoi(() => _btw(6, 1, 4) * vorM(), () => _btw(7, 0.1, 2) + a.fft[1] * aud()))
      )
      .diff(
        shape(() => _btw(2, -100, 100) * shpS(), () => _btw(2, -100, 100) * 0.01, 0)
          .modulatePixelate(osc(-2, 0.003), () => 10 * pixM())
      )
      .diff(shape(-24, 0.2, 0.644).modulatePixelate(osc(-1, 0.05), () => 6.108 * pixM()))
      .modulate(
        osc(() => _btw(8, 1, 6) * Math.max(0.05, modM()), () => _btw(10, 0.01, 0.9), () => _btw(8, 1, 6)),
        () => 0.1 * modM() + a.fft[2] * aud() * 0.18
      )
      .colorama(() => hueS())
      .blend(src(o0).scale(() => 1 + fb() * 0.025).rotate(() => fb() * 0.012), () => fb())
      .out(o0)
    render(o0)
  `,

  // 02 · CUBOS.2 (fxhash · WiW)
  WIW_02_CUBOS: `
    const spd   = vj.param("speed",    { label: "Velocidade",       min: 0,    max: 3.0,  step: 0.01,  value: 0.5 })
    const seed  = vj.param("seed",     { label: "Edição / Seed",    min: 1,    max: 100,  step: 1,     value: 22 })
    const sides = vj.param("sides",    { label: "Lados Cubos",      min: 0.3,  max: 2.2,  step: 0.02,  value: 1.0 })
    const pixM  = vj.param("pixM",     { label: "Pixelate",         min: 0.2,  max: 3.0,  step: 0.02,  value: 1.0 })
    const warp  = vj.param("warp",     { label: "Distorção Alta",   min: 0,    max: 2.0,  step: 0.02,  value: 1.0 })
    const rotS  = vj.param("rotS",     { label: "Veloc. Giro",      min: -3.0, max: 3.0,  step: 0.05,  value: 1.0 })
    const colA  = vj.param("colA",     { label: "Colorama",         min: -2.0, max: 2.0,  step: 0.01,  value: 0.0 })
    const scl   = vj.param("scl",      { label: "Escala",           min: 0.4,  max: 2.6,  step: 0.02,  value: 1.0 })
    const aud   = vj.param("audio",    { label: "Reativ. Áudio",    min: 0,    max: 2.0,  step: 0.02,  value: 0.35 })
    const fb    = vj.param("fb",       { label: "Feedback / Eco",   min: 0,    max: 0.85, step: 0.01,  value: 0.0 })

    const _h = (s, k) => { const x = Math.sin(s * 127.1 + k * 311.7) * 43758.5453; return x - Math.floor(x) }
    const _btw = (k, a, b) => a + _h(seed(), k) * (b - a)

    osc(2, 1, () => _btw(1, 100, 999))
      .modulatePixelate(osc(-0.2, -0.004, 0), () => -0.2 * pixM())
      .modulate(osc(22, -0.2), () => 0.1 * warp() + a.fft[0] * aud() * 0.15)
      .diff(
        shape(() => _btw(2, 18, 32) * sides(), () => _btw(3, 0.18, 0.44) + a.fft[1] * aud() * 0.12)
          .modulatePixelate(osc(2.269, 0.77, 222), () => 1 * pixM())
      )
      .diff(
        shape(() => _btw(4, 1, 6) * sides(), 0.24)
          .modulatePixelate(osc(0.869, 0.77, 0), () => 1 * pixM())
      )
      .diff(
        shape(() => _btw(5, 1, 6) * sides(), 0.24)
          .modulatePixelate(osc(1.169, 0.77, 0), () => 1 * pixM())
      )
      .diff(osc(-1111, 55, 91).modulatePixelate(osc(1110.569, 77, 0), () => -1111 * pixM()))
      .modulate(osc(0.4, 2, 12), () => 0.1 * warp())
      .rotate(() => (time / 20) * rotS() + _cc(37, 0) * 0.5)
      .modulate(osc(-2400, 2), () => 0.1 * warp() + a.fft[2] * aud() * 0.1)
      .colorama(() => colA())
      .scale(() => scl())
      .blend(src(o0).scale(() => 1 + fb() * 0.025).rotate(() => fb() * 0.015), () => fb())
      .out(o0)
    render(o0)
  `,

  // 03 · RECONECTAR.3 (fxhash · WiW)
  WIW_03_RECONECTAR: `
    const spd   = vj.param("speed",    { label: "Velocidade",       min: 0,    max: 3.0,  step: 0.01,  value: 0.55 })
    const seed  = vj.param("seed",     { label: "Edição / Seed",    min: 1,    max: 100,  step: 1,     value: 33 })
    const oscM  = vj.param("oscM",     { label: "Freq. Oscilador",  min: 0.2,  max: 2.5,  step: 0.02,  value: 1.0 })
    const vorM  = vj.param("vorM",     { label: "Voronoi",          min: 0.2,  max: 2.8,  step: 0.02,  value: 1.0 })
    const swing = vj.param("swing",    { label: "Amplitude Pêndulo",min: 0,    max: 2.5,  step: 0.02,  value: 1.0 })
    const thr   = vj.param("thr",      { label: "Corte Threshold",  min: 0.02, max: 0.95, step: 0.01,  value: 0.1 })
    const pixM  = vj.param("pixM",     { label: "Pixelate",         min: 0.2,  max: 3.0,  step: 0.02,  value: 1.0 })
    const colA  = vj.param("colA",     { label: "Colorama",         min: -2.0, max: 2.0,  step: 0.01,  value: 0.0 })
    const aud   = vj.param("audio",    { label: "Reativ. Áudio",    min: 0,    max: 2.0,  step: 0.02,  value: 0.35 })
    const fb    = vj.param("fb",       { label: "Feedback / Eco",   min: 0,    max: 0.85, step: 0.01,  value: 0.0 })

    const _h = (s, k) => { const x = Math.sin(s * 127.1 + k * 311.7) * 43758.5453; return x - Math.floor(x) }
    const _btw = (k, a, b) => a + _h(seed(), k) * (b - a)
    const _nz = v => (Math.abs(v) < 0.6 ? (v < 0 ? -0.6 : 0.6) : v)

    osc(9, 0.01).thresh(() => Math.min(0.95, thr() * 0.7))
      .rotate(() => Math.sin(time / 8) * (1.14 / 4) * swing())
      .modulatePixelate(osc(2, 0.77, 4), () => 10 * pixM())
      .rotate(() => Math.sin(time / 2) * (3.14 / 2) * swing())
      .diff(osc(-500, 0.01, 0).thresh(0.8).rotate(() => Math.sin(time / 8) * (3.14 / 4) * swing()))
      .diff(
        osc(() => _btw(1, 40, 300) * oscM(), 0.061, () => _btw(2, 1, 99) + a.fft[0] * aud() * 8)
          .modulatePixelate(voronoi(() => _btw(3, -10, 10) * vorM(), () => _btw(4, 0.181, 0.481)), () => 10 * pixM())
          .rotate(() => time / _nz(_btw(5, -10, 10)))
      )
      .diff(
        shape(1, 4).modulatePixelate(osc(4, 2, 0), () => 10 * pixM())
          .thresh(() => thr()).rotate(() => Math.sin(time / 1) * (3.14 / 5) * swing())
      )
      .mult(
        shape(() => _btw(6, 1, 2), () => _btw(7, 0.24, 0.54) + a.fft[1] * aud() * 0.18)
          .modulatePixelate(osc(() => _btw(8, 1, 10), 0.77), () => 10 * pixM())
          .thresh(() => thr())
          .rotate(() => Math.sin(time / _btw(9, 2, 8)) * (3.14 / 4) * swing())
      )
      .mult(
        shape(() => _btw(10, 1, 2), () => _btw(11, 0.24, 0.54) + a.fft[2] * aud() * 0.18)
          .modulatePixelate(osc(() => _btw(12, -10, -1), 0.77), () => 10 * pixM())
          .thresh(() => thr())
          .rotate(() => Math.sin(time / _btw(13, 2, 8)) * (3.14 / 4) * swing())
      )
      .diff(osc(-500, 0.01, 0).thresh(0.8).rotate(() => Math.sin(time / 8) * (3.14 / 4) * swing()))
      .diff(osc(-500, 0.01, 0).thresh(0.98).rotate(() => Math.sin(time / 8) * (3.14 / 4) * swing()))
      .colorama(() => colA())
      .blend(src(o0).scale(() => 1 + fb() * 0.025).rotate(() => fb() * 0.012), () => fb())
      .out(o0)
    render(o0)
  `,

  // 04 · PLACAS.4 (fxhash · WiW)
  WIW_04_PLACAS: `
    const spd   = vj.param("speed",    { label: "Velocidade",       min: 0,    max: 3.0,  step: 0.01,  value: 0.5 })
    const seed  = vj.param("seed",     { label: "Edição / Seed",    min: 1,    max: 100,  step: 1,     value: 41 })
    const vorM  = vj.param("vorM",     { label: "Placas Voronoi",   min: 0.25, max: 3.0,  step: 0.02,  value: 1.0 })
    const oscM  = vj.param("oscM",     { label: "Trama Oscilador",  min: 0.2,  max: 2.5,  step: 0.02,  value: 1.0 })
    const thrM  = vj.param("thrM",     { label: "Corte Threshold",  min: 0.2,  max: 2.0,  step: 0.02,  value: 1.0 })
    const pixM  = vj.param("pixM",     { label: "Pixelate Placas",  min: 0.2,  max: 3.0,  step: 0.02,  value: 1.0 })
    const swing = vj.param("swing",    { label: "Balanço",          min: 0,    max: 2.5,  step: 0.02,  value: 1.0 })
    const colA  = vj.param("colA",     { label: "Colorama",         min: -2.0, max: 2.0,  step: 0.01,  value: 0.0 })
    const aud   = vj.param("audio",    { label: "Reativ. Áudio",    min: 0,    max: 2.0,  step: 0.02,  value: 0.35 })
    const fb    = vj.param("fb",       { label: "Feedback / Eco",   min: 0,    max: 0.85, step: 0.01,  value: 0.0 })

    const _h = (s, k) => { const x = Math.sin(s * 127.1 + k * 311.7) * 43758.5453; return x - Math.floor(x) }
    const _btw = (k, a, b) => a + _h(seed(), k) * (b - a)

    voronoi(() => 4 * vorM(), 1, () => _btw(1, 0.1, 0.9))
      .thresh(() => Math.min(0.95, _btw(2, 0.2, 0.6) * thrM()))
      .rotate(() => Math.sin(time / 8) * (3.14 / 4) * swing())
      .mult(
        osc(() => _btw(3, 50, 200) * oscM(), () => _btw(4, 0.01, 1))
          .rotate(() => Math.sin(time / -8) * (3.14 / 4) * swing())
      )
      .diff(
        osc(() => _btw(5, -200, -100) * oscM(), () => _btw(6, 0.01, 1), 0)
          .thresh(() => Math.min(0.95, _btw(7, 0.2, 0.8) * thrM()))
          .rotate(() => Math.sin(time / 8) * (3.14 / 4) * swing())
      )
      .diff(
        shape(1, 4).modulatePixelate(osc(4, 2, 0), () => 10 * pixM())
          .thresh(() => Math.min(0.95, _btw(8, 0.1, 1) * thrM()))
          .rotate(() => Math.sin(time / 1) * (3.14 / 5) * swing())
      )
      .diff(
        shape(() => _btw(9, -12, -1), () => 0.4 + a.fft[0] * aud() * 0.18, () => _btw(10, 0, 0.9))
          .modulatePixelate(osc(() => _btw(11, -8, -1), () => _btw(12, 0.05, 0.2)), () => _btw(13, 1, 20) * pixM())
      )
      .diff(
        shape(() => _btw(14, -24, -2), () => 0.2 + a.fft[1] * aud() * 0.15, () => _btw(15, 0, 0.9))
          .modulatePixelate(osc(() => _btw(16, -8, -1), () => _btw(17, 0.05, 0.2)), () => 10 * pixM())
      )
      .colorama(() => colA())
      .blend(src(o0).scale(() => 1 + fb() * 0.025).rotate(() => fb() * 0.012), () => fb())
      .out(o0)
    render(o0)
  `,

  // 05 · AURORA.5 (fxhash · WiW)
  WIW_05_AURORA: `
    const spd   = vj.param("speed",    { label: "Velocidade",       min: 0,    max: 3.0,  step: 0.01,  value: 0.55 })
    const seed  = vj.param("seed",     { label: "Edição / Seed",    min: 1,    max: 100,  step: 1,     value: 52 })
    const vorM  = vj.param("vorM",     { label: "Células Aurora",   min: 0.2,  max: 2.5,  step: 0.02,  value: 1.0 })
    const pixM  = vj.param("pixM",     { label: "Pixelate",         min: 0.2,  max: 3.0,  step: 0.02,  value: 1.0 })
    const rotS  = vj.param("rotS",     { label: "Giro / Balanço",   min: -2.5, max: 2.5,  step: 0.05,  value: 1.0 })
    const scl   = vj.param("scl",      { label: "Zoom",             min: 0.5,  max: 4.5,  step: 0.05,  value: 2.0 })
    const hueS  = vj.param("hueS",     { label: "Colorama",         min: -1.5, max: 1.5,  step: 0.01,  value: 0.0 })
    const sat   = vj.param("sat",      { label: "Saturação",        min: 0,    max: 2.5,  step: 0.02,  value: 1.0 })
    const aud   = vj.param("audio",    { label: "Reativ. Áudio",    min: 0,    max: 2.0,  step: 0.02,  value: 0.35 })
    const fb    = vj.param("fb",       { label: "Feedback / Eco",   min: 0,    max: 0.85, step: 0.01,  value: 0.0 })

    const _h = (s, k) => { const x = Math.sin(s * 127.1 + k * 311.7) * 43758.5453; return x - Math.floor(x) }
    const _btw = (k, a, b) => a + _h(seed(), k) * (b - a)

    voronoi(() => 21 * vorM(), 0.2, 2)
      .modulatePixelate(osc(() => _btw(1, 1, 2), 0.1), () => 10 * pixM())
      .diff(osc(-2, 0.5).modulatePixelate(osc(-1, 1).rotate(() => Math.sin(time / 1) * (3.14 / 4) * rotS()), () => 10 * pixM()))
      .diff(
        osc(0.9, 0.2, () => _btw(2, 1, 99) + a.fft[0] * aud() * 8)
          .modulatePixelate(osc(2, 0.2), () => 10 * pixM())
          .rotate(() => (time / -24) * rotS())
      )
      .diff(
        shape(() => _btw(3, -12, -1), () => _btw(4, 0.1, 0.9) + a.fft[1] * aud() * 0.15, () => _btw(5, 0, 0.4))
          .modulatePixelate(osc(-4, () => _btw(6, 0.05, 0.1)), () => _btw(7, -10, 10) * pixM())
      )
      .diff(
        shape(() => _btw(8, -12, -1), () => _btw(9, 0.4, 1.4), 0)
          .modulatePixelate(osc(4, 0.05), () => _btw(10, -20, 20) * pixM())
      )
      .diff(
        shape(() => _btw(11, -99, -80), () => _btw(12, 0.3, 0.8), 0)
          .modulatePixelate(osc(-2, 0.05), () => _btw(13, -20, 20) * pixM())
      )
      .mult(
        osc(() => _btw(14, -2, 2), 0.2, 9)
          .modulatePixelate(osc(-1, 0.2, 9), () => 10 * pixM())
          .rotate(() => _btw(15, 1, 90))
          .rotate(() => Math.sin(time / 4) * (3.14 / 4) * rotS())
      )
      .scale(() => scl() + a.fft[2] * aud() * 0.2)
      .color(() => _btw(16, -1, 1), () => _btw(17, -1, 1), () => _btw(18, -1, 1))
      .colorama(() => hueS())
      .saturate(() => sat())
      .blend(src(o0).scale(() => 1 + fb() * 0.025).rotate(() => fb() * 0.012), () => fb())
      .out(o0)
    render(o0)
  `,

  // 06 · ESCADAS.6 (fxhash · WiW · Features: Intuito, Colapso, Agonia, Linguagem)
  WIW_06_ESCADAS: `
    const spd     = vj.param("speed",    { label: "Velocidade",       min: 0,    max: 3.0,  step: 0.01,  value: 0.5 })
    const seed    = vj.param("seed",     { label: "Edição / Seed",    min: 1,    max: 100,  step: 1,     value: 60 })
    const intuito = vj.param("intuito",  { label: "Intuito (Osc A)",  min: 0.2,  max: 2.5,  step: 0.02,  value: 1.0 })
    const colapso = vj.param("colapso",  { label: "Colapso (Osc D)",  min: 0.1,  max: 2.5,  step: 0.02,  value: 1.0 })
    const agonia  = vj.param("agonia",   { label: "Agonia (Pêndulo)", min: 0,    max: 2.5,  step: 0.02,  value: 1.0 })
    const ling    = vj.param("ling",     { label: "Linguagem (Cor)",  min: -1.5, max: 1.5,  step: 0.02,  value: 1.0 })
    const thr     = vj.param("thr",      { label: "Corte Degraus",    min: 0.02, max: 0.85, step: 0.01,  value: 0.07 })
    const colA    = vj.param("colA",     { label: "Colorama",         min: -5.0, max: 25.0, step: 0.1,   value: 2.2 })
    const aud     = vj.param("audio",    { label: "Reativ. Áudio",    min: 0,    max: 2.0,  step: 0.02,  value: 0.35 })
    const fb      = vj.param("fb",       { label: "Feedback / Eco",   min: 0,    max: 0.85, step: 0.01,  value: 0.0 })

    const _h = (s, k) => { const x = Math.sin(s * 127.1 + k * 311.7) * 43758.5453; return x - Math.floor(x) }
    const _btw = (k, a, b) => a + _h(seed(), k) * (b - a)

    osc(() => _btw(1, -10, -5) * intuito(), 0.1, 0)
      .thresh(() => _btw(2, 0.6, 0.8))
      .rotate(() => Math.sin(time / _btw(3, 2, 8)) * (3.14 / 2) * agonia())
      .diff(
        osc(() => _btw(4, -15, -9) * intuito(), 0.1, 0)
          .thresh(() => thr())
          .rotate(9)
          .rotate(() => Math.sin(time / _btw(5, 2, 12)) * (3.14 / 2) * agonia())
      )
      .mult(
        osc(-99, 0.1, 0)
          .thresh(() => thr())
          .rotate(190)
          .rotate(() => Math.sin(time / _btw(6, 4, 8)) * (3.14 / 2) * agonia())
      )
      .diff(
        osc(() => _btw(7, 9, 99) * colapso() + a.fft[0] * aud() * 20, 0.1, 20)
          .thresh(() => thr())
          .rotate(-90)
          .rotate(() => Math.sin(time / 8) * (3.14 / 2) * agonia())
      )
      .diff(
        shape(32, () => 4 + a.fft[1] * aud() * 1.5)
          .modulatePixelate(osc(4, 2, 0), 10)
          .thresh(0.1)
          .rotate(() => Math.sin(time / 1) * (2.14 / 5) * agonia())
      )
      .color(1, 0, () => _btw(10, -30, 30) * ling())
      .colorama(() => colA() + a.fft[2] * aud() * 0.4)
      .blend(src(o0).scale(() => 1 + fb() * 0.025).rotate(() => fb() * 0.012), () => fb())
      .out(o0)
    render(o0)
  `,

  // 07 · ONDAS.7 (fxhash · WiW · Features: Totem, Altar, Fluxo, Ondas)
  WIW_07_ONDAS: `
    const spd   = vj.param("speed",    { label: "Velocidade",       min: 0,    max: 3.0,  step: 0.01,  value: 0.55 })
    const seed  = vj.param("seed",     { label: "Edição / Seed",    min: 1,    max: 100,  step: 1,     value: 17 })
    const totem = vj.param("totem",    { label: "Totem (Lados)",    min: 0.3,  max: 2.5,  step: 0.05,  value: 1.0 })
    const altar = vj.param("altar",    { label: "Altar (Pixel)",    min: 0.25, max: 3.0,  step: 0.02,  value: 1.0 })
    const fluxo = vj.param("fluxo",    { label: "Fluxo (Freq.)",    min: 0.25, max: 3.0,  step: 0.02,  value: 1.0 })
    const ondas = vj.param("ondas",    { label: "Ondas (Fase)",     min: 0,    max: 3.0,  step: 0.02,  value: 1.0 })
    const sat   = vj.param("sat",      { label: "Saturação",        min: -1.5, max: 2.5,  step: 0.02,  value: 0.5 })
    const grain = vj.param("grain",    { label: "Grão Ruído",       min: 0,    max: 1.0,  step: 0.02,  value: 0.5 })
    const aud   = vj.param("audio",    { label: "Reativ. Áudio",    min: 0,    max: 2.0,  step: 0.02,  value: 0.35 })
    const fb    = vj.param("fb",       { label: "Feedback / Eco",   min: 0,    max: 0.85, step: 0.01,  value: 0.0 })

    const _h = (s, k) => { const x = Math.sin(s * 127.1 + k * 311.7) * 43758.5453; return x - Math.floor(x) }
    const _btw = (k, a, b) => a + _h(seed(), k) * (b - a)
    const _int = (k, a, b) => Math.floor(_h(seed(), k) * (b - a + 1)) + a

    shape(() => Math.max(1, _int(1, 2, 7) * totem()), () => 0.5 + a.fft[0] * aud() * 0.18)
      .modulatePixelate(osc(() => _int(2, 1, 6) * altar(), 0.1).thresh(0.07), () => 10 * altar())
      .diff(
        shape(1, () => _btw(3, -0.09, -0.05), () => _btw(4, 0, 0.5))
          .rotate(20)
          .modulatePixelate(noise(() => _btw(5, 0.1, 0.4) * altar(), 0.1), () => 10 * altar())
      )
      .mult(
        osc(() => _int(6, 2, 9) * fluxo(), 0.1, () => _int(7, 1, 9) * ondas() + a.fft[1] * aud() * 3)
          .modulatePixelate(osc(() => _btw(8, -20, -1) * fluxo(), 0.1, 2), () => 10 * altar())
          .rotate(() => _int(9, 1, 10))
          .rotate(() => Math.sin(time / _int(10, 4, 8)) * (3.14 / 4))
      )
      .saturate(() => _btw(11, -1, 1) + sat())
      .diff(noise(1000, 2).thresh(() => 0.07 + (1 - grain()) * 0.85, 4))
      .blend(src(o0).scale(() => 1 + fb() * 0.025).rotate(() => fb() * 0.012), () => fb())
      .out(o0)
    render(o0)
  `,

  // 08 · TEMPO.8 (fxhash · WiW · Features: Vida, Morte, Nulo, Tempo)
  WIW_08_TEMPO: `
    const spd   = vj.param("speed",    { label: "Velocidade",       min: 0,    max: 3.0,  step: 0.01,  value: 0.55 })
    const seed  = vj.param("seed",     { label: "Edição / Seed",    min: 1,    max: 100,  step: 1,     value: 70 })
    const vida  = vj.param("vida",     { label: "Vida (Osc A)",     min: 0.2,  max: 3.0,  step: 0.02,  value: 1.0 })
    const morte = vj.param("morte",    { label: "Morte (Ciclo)",    min: 0,    max: 2.5,  step: 0.02,  value: 1.0 })
    const nulo  = vj.param("nulo",     { label: "Nulo (Osc B)",     min: 0.2,  max: 2.5,  step: 0.02,  value: 1.0 })
    const tempo = vj.param("tempo",    { label: "Tempo (Fase C)",   min: 0,    max: 3.0,  step: 0.02,  value: 1.0 })
    const thr   = vj.param("thr",      { label: "Corte Base",       min: 0.1,  max: 0.95, step: 0.01,  value: 0.7 })
    const scl   = vj.param("scl",      { label: "Escala",           min: 0.4,  max: 3.0,  step: 0.02,  value: 1.0 })
    const aud   = vj.param("audio",    { label: "Reativ. Áudio",    min: 0,    max: 2.0,  step: 0.02,  value: 0.35 })
    const fb    = vj.param("fb",       { label: "Feedback / Eco",   min: 0,    max: 0.85, step: 0.01,  value: 0.0 })

    const _h = (s, k) => { const x = Math.sin(s * 127.1 + k * 311.7) * 43758.5453; return x - Math.floor(x) }
    const _btw = (k, a, b) => a + _h(seed(), k) * (b - a)
    const _int = (k, a, b) => Math.floor(_h(seed(), k) * (b - a + 1)) + a

    noise(4000, 0.5).thresh(() => thr(), 0.5)
      .diff(
        shape(() => _btw(1, 0.1, 0.9), () => _btw(2, -0.9, -0.1))
          .rotate(() => _int(3, 1, 100))
          .modulateScale(noise(() => _btw(4, 0.2, 2), () => _btw(5, 0.1, 0.5)), () => 1 + a.fft[0] * aud())
      )
      .diff(
        shape(() => _btw(6, 0.1, 0.9), () => _btw(7, -0.9, -0.1))
          .rotate(() => _int(8, 1, 120))
          .modulateScale(noise(() => _btw(9, 0.1, 1.5), () => _btw(10, 0.1, 0.3)))
      )
      .diff(
        osc(() => _int(11, 1, 9) * vida(), () => _btw(12, 0.1, 0.6))
          .modulateScale(noise(() => _int(13, 1, 4), 0.2))
          .thresh(0.6)
          .rotate(() => _int(14, 1, 120))
          .rotate(() => Math.sin(time / _int(15, 2, 10)) * (3.14 / 2) * morte())
      )
      .mult(
        osc(() => _int(16, 20, 30) * nulo(), 0.1, () => _int(17, 1, 9) + a.fft[1] * aud() * 4)
          .rotate(() => _int(18, 1, 120))
          .rotate(() => Math.sin(time / 4) * (3.14 / 4) * morte())
      )
      .diff(
        shape(() => _btw(19, 0.1, 0.8), () => _btw(20, 0.1, 0.5))
          .rotate(() => _int(21, 1, 120))
          .modulateScale(noise(() => _btw(22, 0.2, 1.2), () => _btw(23, 0.1, 0.8)))
      )
      .diff(
        shape(() => _btw(24, 0.1, 0.8), () => _btw(25, 0.1, 0.8))
          .rotate(() => _int(26, 1, 120))
          .modulateRepeat(noise(() => _btw(27, -1.3, -0.3), () => _btw(28, 0.1, 0.5)))
      )
      .mult(
        osc(() => _btw(29, 0.1, 1) * vida(), 0.2, () => _int(30, 1, 10) * tempo())
          .rotate(() => _int(31, 1, 120))
          .rotate(() => Math.sin(time / _int(32, 4, 10)) * (3.14 / 4) * morte())
      )
      .scale(() => scl() + a.fft[2] * aud() * 0.18)
      .blend(src(o0).scale(() => 1 + fb() * 0.025).rotate(() => fb() * 0.012), () => fb())
      .out(o0)
    render(o0)
  `,

  // 09 · DESERTO.9 (fxhash · WiW · Features: Areia, Vento, Duna, Inconsciente)
  WIW_09_DESERTO: `
    const spd   = vj.param("speed",    { label: "Velocidade",       min: 0,    max: 3.0,  step: 0.01,  value: 0.5 })
    const seed  = vj.param("seed",     { label: "Edição / Seed",    min: 1,    max: 100,  step: 1,     value: 29 })
    const areia = vj.param("areia",    { label: "Areia (Voronoi)",  min: 0.2,  max: 2.5,  step: 0.02,  value: 1.0 })
    const vento = vj.param("vento",    { label: "Vento (Repeat)",   min: 0.2,  max: 3.0,  step: 0.02,  value: 1.0 })
    const duna  = vj.param("duna",     { label: "Duna (Corte)",     min: 0.2,  max: 2.5,  step: 0.02,  value: 1.0 })
    const inc   = vj.param("inc",      { label: "Inconsciente",     min: 0.2,  max: 2.5,  step: 0.02,  value: 1.0 })
    const scl   = vj.param("scl",      { label: "Escala",           min: 0.5,  max: 4.0,  step: 0.05,  value: 1.5 })
    const rotS  = vj.param("rotS",     { label: "Giro Duna",        min: -3.0, max: 3.0,  step: 0.05,  value: 1.0 })
    const aud   = vj.param("audio",    { label: "Reativ. Áudio",    min: 0,    max: 2.0,  step: 0.02,  value: 0.35 })
    const fb    = vj.param("fb",       { label: "Feedback / Eco",   min: 0,    max: 0.85, step: 0.01,  value: 0.0 })

    const _h = (s, k) => { const x = Math.sin(s * 127.1 + k * 311.7) * 43758.5453; return x - Math.floor(x) }
    const _int = (k, a, b) => Math.floor(_h(seed(), k) * (b - a + 1)) + a

    voronoi(() => 100 * areia(), 0.1, 1)
      .modulateRepeat(noise(() => 122 * vento(), 0.05))
      .diff(shape(() => _int(1, 1, 4), 0.05).thresh(0.19).modulatePixelate(osc(() => _int(2, 1, 3) * vento(), 0.05)))
      .diff(shape(() => _int(3, 1, 8), 0.05).thresh(0.04).modulateScale(osc(() => _int(4, 1, 2), 0.5), () => 1 + a.fft[0] * aud()))
      .diff(shape(() => Math.max(1, _int(5, 3, 16) * areia()), 0.08).thresh(0.04).modulateRepeat(osc(() => _int(6, 8, 12), 0.05)))
      .diff(shape(() => _int(9, 1, 8), 0.8).thresh(0.04).modulateRepeat(osc(() => _int(10, 1, 6), 0.05)))
      .diff(shape(() => Math.max(1, _int(11, 1, 8) * inc()), 0.08).thresh(0.4).modulateRepeat(osc(() => _int(12, 1, 6), 0.05)))
      .diff(shape(() => Math.max(1, _int(7, 1, 8) * vento()), 0.2).thresh(0.04).modulateRepeat(osc(2, 0.3)))
      .mult(shape(() => Math.max(1, _int(8, 1, 8) * duna()), 0.005, 0.8).rotate(80).modulatePixelate(shape(4, 1.5)))
      .diff(osc(() => _int(17, 2, 4), 0.1, () => 6.5 + a.fft[1] * aud() * 4).modulate(osc(10, 0.015)))
      .rotate(() => (time / _int(13, 10, 20)) * rotS())
      .scale(() => scl() + a.fft[2] * aud() * 0.25)
      .color(() => _int(14, 1, 2), () => 0.2 + _int(15, 0, 1) * 0.8, () => 0.15 + _int(16, 0, 1) * 0.85)
      .blend(src(o0).scale(() => 1 + fb() * 0.025).rotate(() => fb() * 0.012), () => fb())
      .out(o0)
    render(o0)
  `,

  // 10 · ANTIMATÉRIA.10 (fxhash · WiW · Features: Materialidade, Dialética, Antimatéria, Consciência)
  WIW_10_ANTIMATERIA: `
    const spd   = vj.param("speed",    { label: "Velocidade",       min: 0,    max: 3.0,  step: 0.01,  value: 0.55 })
    const seed  = vj.param("seed",     { label: "Edição / Seed",    min: 1,    max: 100,  step: 1,     value: 10 })
    const mater = vj.param("mater",    { label: "Materialidade",    min: 0.25, max: 3.0,  step: 0.02,  value: 1.0 })
    const dial  = vj.param("dial",     { label: "Dialética (Pix)",  min: 0.2,  max: 3.0,  step: 0.02,  value: 1.0 })
    const anti  = vj.param("anti",     { label: "Antimatéria",      min: 0.2,  max: 3.0,  step: 0.02,  value: 1.0 })
    const consc = vj.param("consc",    { label: "Consciência",      min: 0.2,  max: 3.0,  step: 0.02,  value: 1.0 })
    const colA  = vj.param("colA",     { label: "Colorama",         min: -3.0, max: 3.0,  step: 0.02,  value: -1.0 })
    const sclM  = vj.param("sclM",     { label: "Escala",           min: 0.25, max: 2.5,  step: 0.02,  value: 1.0 })
    const aud   = vj.param("audio",    { label: "Reativ. Áudio",    min: 0,    max: 2.0,  step: 0.02,  value: 0.35 })
    const fb    = vj.param("fb",       { label: "Feedback / Eco",   min: 0,    max: 0.85, step: 0.01,  value: 0.0 })

    const _h = (s, k) => { const x = Math.sin(s * 127.1 + k * 311.7) * 43758.5453; return x - Math.floor(x) }
    const _btw = (k, a, b) => a + _h(seed(), k) * (b - a)
    const _int = (k, a, b) => Math.floor(_h(seed(), k) * (b - a + 1)) + a

    osc(Math.PI * 12 * 10, 0, 1)
      .rotate()
      .pixelate(() => Math.max(2, _int(1, 1, 100) * dial()), () => Math.max(2, _int(2, 1, 80) * dial()))
      .thresh(0.174)
      .diff(
        noise(() => _int(3, 8, 18) * mater(), 0.05)
          .rotate(24)
          .pixelate(() => Math.max(2, _int(4, 20, 60) * dial()), () => Math.max(2, _int(5, 100, 240) * dial()))
          .thresh(0.14)
          .modulateScale(osc(() => _int(6, 10, 20) * anti(), 0.01), () => 1 + a.fft[0] * aud() * 0.6)
      )
      .diff(
        noise(() => _int(7, 4, 10) * mater(), 0.05)
          .rotate(() => _int(17, 1, 120))
          .pixelate(() => Math.max(2, _int(8, 100, 440) * consc()), () => Math.max(2, _int(9, 60, 120) * consc()))
          .thresh(0.14)
          .modulateScale(osc(() => _int(10, -21, -11) * anti(), 0.01), () => 1 + a.fft[1] * aud() * 0.6)
      )
      .diff(
        osc(4, 0.01, () => _btw(16, 0, 0.1))
          .rotate(10)
          .modulateScale(noise(300000, 2.25))
      )
      .color(() => _btw(11, 0.5, 1), () => _btw(12, 0, 1), () => _btw(13, 0, 1))
      .colorama(() => colA() + a.fft[2] * aud() * 0.25)
      .scale(() => _int(14, 4, 8) * sclM())
      .rotate(() => _int(15, 0, 120) + _cc(37, 0) * 0.5)
      .blend(src(o0).scale(() => 1 + fb() * 0.025).rotate(() => fb() * 0.012), () => fb())
      .out(o0)
    render(o0)
  `,

  // 11 · NEUROSE.11 (fxhash · WiW · Features: Neurose, Fluxo, Trauma, Retalho)
  WIW_11_NEUROSE: `
    const spd     = vj.param("speed",    { label: "Velocidade",       min: 0,    max: 3.0,  step: 0.01,  value: 0.55 })
    const seed    = vj.param("seed",     { label: "Edição / Seed",    min: 1,    max: 100,  step: 1,     value: 11 })
    const neurose = vj.param("neurose",  { label: "Neurose (Pix Y)",  min: 0.2,  max: 3.0,  step: 0.02,  value: 1.0 })
    const fluxo   = vj.param("fluxo",    { label: "Fluxo (Fase Osc)", min: 0.2,  max: 3.0,  step: 0.02,  value: 1.0 })
    const trauma  = vj.param("trauma",   { label: "Trauma (Voronoi)", min: 0.2,  max: 3.0,  step: 0.02,  value: 1.0 })
    const retalho = vj.param("retalho",  { label: "Retalho (Cor)",    min: -2.0, max: 2.0,  step: 0.02,  value: 1.0 })
    const colA    = vj.param("colA",     { label: "Colorama",         min: -3.0, max: 3.0,  step: 0.02,  value: -1.0 })
    const grain   = vj.param("grain",    { label: "Grão Ruído",       min: 0,    max: 1.0,  step: 0.02,  value: 0.65 })
    const aud     = vj.param("audio",    { label: "Reativ. Áudio",    min: 0,    max: 2.0,  step: 0.02,  value: 0.35 })
    const fb      = vj.param("fb",       { label: "Feedback / Eco",   min: 0,    max: 0.85, step: 0.01,  value: 0.0 })

    const _h = (s, k) => { const x = Math.sin(s * 127.1 + k * 311.7) * 43758.5453; return x - Math.floor(x) }
    const _btw = (k, a, b) => a + _h(seed(), k) * (b - a)
    const _int = (k, a, b) => Math.floor(_h(seed(), k) * (b - a + 1)) + a
    const _asp = () => (typeof height !== "undefined" && typeof width !== "undefined" && width > 0 ? height / width : 9 / 16)

    shape(() => _btw(1, 1, 3), () => 0.3 + a.fft[0] * aud() * 0.15)
      .rotate(() => _int(2, 1, 12))
      .modulate(osc(12), () => 0.1 + a.fft[1] * aud() * 0.18)
      .pixelate(() => Math.max(1, _int(3, 1, 8) * neurose()), () => Math.max(2, _int(4, 1, 50) * neurose()))
      .mult(
        osc(80, 0.009, () => _int(5, 1, 9) * fluxo())
          .modulateScale(noise(() => _int(6, 4, 6), 0.5))
      )
      .mult(noise(42, 0.02).pixelate(3222, 32222))
      .add(
        voronoi(() => _int(7, 2, 14) * trauma(), 0.02)
          .pixelate(() => Math.max(2, _int(8, 4, 40) * trauma()), () => Math.max(2, _int(9, 14, 60) * trauma()))
      )
      .color(() => _int(12, -10, 10) * retalho(), () => _btw(10, 0.1, 4), () => _btw(11, 1, 5))
      .colorama(() => colA() + a.fft[2] * aud() * 0.25)
      .mult(noise(122000, 1).thresh(() => 0.9 - grain() * 0.2, 12))
      .diff(noise(1000, 2).thresh(() => 0.7 + (1 - grain()) * 0.28, 4))
      .scale(1, _asp, 1)
      .blend(src(o0).scale(() => 1 + fb() * 0.025).rotate(() => fb() * 0.012), () => fb())
      .out(o0)
    render(o0)
  `,

  // 12 · ANOMALIA.12 (fxhash · WiW)
  WIW_12_ANOMALIA: `
    const spd   = vj.param("speed",    { label: "Velocidade",       min: 0,    max: 3.0,  step: 0.01,  value: 0.55 })
    const seed  = vj.param("seed",     { label: "Edição / Seed",    min: 1,    max: 100,  step: 1,     value: 12 })
    const shpM  = vj.param("shpM",     { label: "Forma Anomalia",   min: 0.25, max: 3.0,  step: 0.02,  value: 1.0 })
    const vorM  = vj.param("vorM",     { label: "Voronoi",          min: 0.2,  max: 3.0,  step: 0.02,  value: 1.0 })
    const sclM  = vj.param("sclM",     { label: "Escala",           min: 0.3,  max: 2.8,  step: 0.02,  value: 1.0 })
    const rotS  = vj.param("rotS",     { label: "Veloc. Giro",      min: -3.0, max: 3.0,  step: 0.05,  value: 1.0 })
    const colA  = vj.param("colA",     { label: "Colorama",         min: -2.0, max: 4.0,  step: 0.02,  value: 0.0 })
    const sat   = vj.param("sat",      { label: "Saturação",        min: 0,    max: 4.0,  step: 0.05,  value: 1.0 })
    const aud   = vj.param("audio",    { label: "Reativ. Áudio",    min: 0,    max: 2.0,  step: 0.02,  value: 0.35 })
    const fb    = vj.param("fb",       { label: "Feedback / Eco",   min: 0,    max: 0.85, step: 0.01,  value: 0.0 })

    const _h = (s, k) => { const x = Math.sin(s * 127.1 + k * 311.7) * 43758.5453; return x - Math.floor(x) }
    const _btw = (k, a, b) => a + _h(seed(), k) * (b - a)
    const _int = (k, a, b) => Math.floor(_h(seed(), k) * (b - a + 1)) + a
    const _asp = () => (typeof height !== "undefined" && typeof width !== "undefined" && width > 0 ? height / width : 9 / 16)

    osc(1, 0.5).thresh(1.9)
      .diff(
        osc(1, () => _btw(2, 0.1, 0.6))
          .rotate(() => _int(3, 1, 45))
          .modulateScale(noise(() => _btw(4, 0.1, 0.5), 0.1))
          .modulateRepeat(noise(() => _btw(4, 0.1, 0.5), 0.1))
          .modulateScale(noise(2, 0.1), () => 1 + a.fft[0] * aud() * 0.5)
          .modulate(osc(2222, 0.02))
      )
      .diff(
        shape(() => _btw(1, 0.1, 2.4) * shpM(), () => _btw(2, 0.1, 0.6) + a.fft[1] * aud() * 0.12)
          .rotate(() => _int(3, 1, 45))
          .modulateScale(noise(() => _btw(4, 0.1, 0.5), 0.1))
          .modulateRepeat(noise(() => _btw(4, 0.1, 0.5), 0.1))
          .modulateScale(noise(2, 0.1))
          .modulate(osc(2222, 0.02))
      )
      .mult(
        voronoi(() => _int(11, 1, 15) * vorM(), 0.1)
          .rotate(() => _int(3, 1, 45))
          .modulateScale(noise(() => _btw(4, 0.1, 0.5), 0.01))
          .modulatePixelate(voronoi(() => _int(12, 1, 30) * vorM(), 0.1))
      )
      .color(() => _btw(6, 1, 4), () => _btw(7, 1, 4), () => _btw(8, 1, 4))
      .saturate(() => sat())
      .scale(() => _btw(9, 1, 3) * sclM())
      .colorama(() => colA() + a.fft[2] * aud() * 0.25)
      .rotate(() => (time / 20) * rotS())
      .diff(noise(1000, 2).thresh(0.07, 4))
      .mult(noise(1000, 2).thresh(0.07, 4))
      .scale(1, _asp, 1)
      .blend(src(o0).scale(() => 1 + fb() * 0.025).rotate(() => fb() * 0.012), () => fb())
      .out(o0)
    render(o0)
  `,

  // 13 · DETALHE.13 (fxhash · WiW)
  WIW_13_DETALHE: `
    const spd   = vj.param("speed",    { label: "Velocidade",       min: 0,    max: 3.0,  step: 0.01,  value: 0.55 })
    const seed  = vj.param("seed",     { label: "Edição / Seed",    min: 1,    max: 100,  step: 1,     value: 13 })
    const vorM  = vj.param("vorM",     { label: "Mod. Voronoi",     min: 0.2,  max: 3.0,  step: 0.02,  value: 1.0 })
    const pixA  = vj.param("pixA",     { label: "Pixelate A",       min: 0.2,  max: 3.0,  step: 0.02,  value: 1.0 })
    const pixB  = vj.param("pixB",     { label: "Pixelate B",       min: 0.2,  max: 3.0,  step: 0.02,  value: 1.0 })
    const sclM  = vj.param("sclM",     { label: "Escala",           min: 0.25, max: 2.5,  step: 0.02,  value: 1.0 })
    const colA  = vj.param("colA",     { label: "Colorama",         min: -2.5, max: 2.5,  step: 0.02,  value: 0.0 })
    const rot   = vj.param("rot",      { label: "Rotação",          min: -3.14,max: 3.14, step: 0.02,  value: 0.0 })
    const aud   = vj.param("audio",    { label: "Reativ. Áudio",    min: 0,    max: 2.0,  step: 0.02,  value: 0.35 })
    const fb    = vj.param("fb",       { label: "Feedback / Eco",   min: 0,    max: 0.85, step: 0.01,  value: 0.0 })

    const _h = (s, k) => { const x = Math.sin(s * 127.1 + k * 311.7) * 43758.5453; return x - Math.floor(x) }
    const _btw = (k, a, b) => a + _h(seed(), k) * (b - a)
    const _int = (k, a, b) => Math.floor(_h(seed(), k) * (b - a + 1)) + a
    const _asp = () => (typeof height !== "undefined" && typeof width !== "undefined" && width > 0 ? height / width : 9 / 16)

    voronoi(4000)
      .modulate(noise(() => _int(1, 1, 22) * vorM(), 0.01), () => 0.1 + a.fft[0] * aud() * 0.2)
      .diff(
        noise(42, 0.1)
          .rotate(() => _int(4, 1, 20))
          .pixelate(() => Math.max(2, _int(2, 1, 48) * pixA()), () => Math.max(2, _int(3, 80, 280) * pixA()))
      )
      .mult(
        noise(4, 0.1)
          .rotate(() => _int(6, 1, 20))
          .pixelate(() => Math.max(2, _int(5, 1, 280) * pixB()), () => Math.max(2, _int(6, 1, 20) * pixB()))
      )
      .mult(
        noise(() => _int(7, 1, 12), 0.1)
          .pixelate(() => Math.max(2, _int(8, 1, 22) * pixB()), () => Math.max(2, _int(9, 10, 80) * pixB()))
          .modulateScale(
            noise(() => _int(10, 1, 100), 0.1)
              .pixelate(() => Math.max(2, _int(11, 200, 250) * pixA()), () => Math.max(2, _int(12, 10, 40) * pixA())),
            () => 1 + a.fft[1] * aud() * 0.6
          )
      )
      .color(() => _btw(14, 1, 22), () => _btw(15, 1, 22), () => _btw(16, 1, 22))
      .colorama(() => _btw(18, -1.8, 1.2) + colA() + a.fft[2] * aud() * 0.25)
      .rotate(() => rot())
      .scale(() => _btw(19, 2, 5) * sclM())
      .scale(1, _asp, 1)
      .blend(src(o0).scale(() => 1 + fb() * 0.025).rotate(() => fb() * 0.012), () => fb())
      .out(o0)
    render(o0)
  `,

  // 16 · CONSTRUTO-1 (Versum · WiW)
  WIW_16_CONSTRUTO: `
    const spd   = vj.param("speed",    { label: "Velocidade",       min: 0,    max: 3.0,  step: 0.01,  value: 0.5 })
    const seed  = vj.param("seed",     { label: "Edição / Seed",    min: 1,    max: 100,  step: 1,     value: 16 })
    const kal   = vj.param("kal",      { label: "Caleidoscópio",    min: 0.2,  max: 6.0,  step: 0.05,  value: 1.0 })
    const oscA  = vj.param("oscA",     { label: "Freq. Osc A",      min: 0.2,  max: 3.0,  step: 0.02,  value: 1.0 })
    const oscC  = vj.param("oscC",     { label: "Freq. Osc C",      min: 0.2,  max: 2.5,  step: 0.02,  value: 1.0 })
    const thr   = vj.param("thr",      { label: "Corte Thresh",     min: 0.1,  max: 0.95, step: 0.01,  value: 0.6 })
    const colA  = vj.param("colA",     { label: "Colorama",         min: -2.0, max: 4.0,  step: 0.02,  value: 0.4 })
    const scl   = vj.param("scl",      { label: "Escala",           min: 0.4,  max: 3.0,  step: 0.02,  value: 1.2 })
    const aud   = vj.param("audio",    { label: "Reativ. Áudio",    min: 0,    max: 2.0,  step: 0.02,  value: 0.35 })
    const fb    = vj.param("fb",       { label: "Feedback / Eco",   min: 0,    max: 0.85, step: 0.01,  value: 0.0 })

    const _h = (s, k) => { const x = Math.sin(s * 127.1 + k * 311.7) * 43758.5453; return x - Math.floor(x) }
    const _btw = (k, a, b) => a + _h(seed(), k) * (b - a)
    const _int = (k, a, b) => Math.floor(_h(seed(), k) * (b - a + 1)) + a
    const _asp = () => (typeof height !== "undefined" && typeof width !== "undefined" && width > 0 ? height / width : 9 / 16)

    voronoi(1000, 21)
      .modulateRepeat(noise(12, 0.05))
      .mult(
        osc(() => _int(1, 1, 9) * oscA(), 0.1)
          .kaleid(() => Math.max(0.2, _btw(2, 0.1, 1.5) * kal()))
          .thresh(() => thr())
          .modulateScale(noise(3, 0.05), () => 1 + a.fft[0] * aud() * 0.6)
      )
      .diff(osc(2.5, 0.2).thresh(0.9).modulateScale(noise(1222, 0.5)))
      .diff(
        osc(() => _int(4, 10, 100) * oscC(), 0.2)
          .rotate(() => _int(5, 1, 9))
          .thresh(0.9)
          .rotate(120)
          .rotate(() => Math.sin(time / 10) * (3.14 / 4))
      )
      .mult(
        osc(() => _int(3, 15, 30) * oscA(), 0.09)
          .rotate(() => _int(6, 1, 180))
          .thresh(0.279)
          .modulateScale(noise(2, 0.05), () => 1 + a.fft[1] * aud() * 0.5)
      )
      .rotate(() => time / 20)
      .scale(() => scl() + a.fft[2] * aud() * 0.2)
      .color(() => _int(7, 1, 9), () => _int(8, 1, 22), () => _int(9, 1, 9))
      .colorama(() => (_int(10, 1, 100) * 0.05) + colA())
      .scale(1, _asp, 1)
      .blend(src(o0).scale(() => 1 + fb() * 0.025).rotate(() => fb() * 0.012), () => fb())
      .out(o0)
    render(o0)
  `,

  // 17 · BIOS-2 (Versum · WiW)
  WIW_17_BIOS: `
    const spd   = vj.param("speed",    { label: "Velocidade",       min: 0,    max: 3.0,  step: 0.01,  value: 0.55 })
    const seed  = vj.param("seed",     { label: "Edição / Seed",    min: 1,    max: 100,  step: 1,     value: 24 })
    const nFreq = vj.param("nFreq",    { label: "Textura Bios",     min: 20,   max: 800,  step: 5,     value: 420 })
    const modF  = vj.param("modF",     { label: "Modulação Org.",   min: 0.1,  max: 3.0,  step: 0.02,  value: 1.0 })
    const rotS  = vj.param("rotS",     { label: "Veloc. Giro",      min: -3.0, max: 3.0,  step: 0.05,  value: 1.0 })
    const colA  = vj.param("colA",     { label: "Colorama",         min: -2.0, max: 2.5,  step: 0.02,  value: 0.22 })
    const sat   = vj.param("sat",      { label: "Saturação",        min: 0,    max: 2.5,  step: 0.02,  value: 1.0 })
    const scl   = vj.param("scl",      { label: "Escala",           min: 0.4,  max: 3.0,  step: 0.02,  value: 1.0 })
    const aud   = vj.param("audio",    { label: "Reativ. Áudio",    min: 0,    max: 2.0,  step: 0.02,  value: 0.35 })
    const fb    = vj.param("fb",       { label: "Feedback / Eco",   min: 0,    max: 0.85, step: 0.01,  value: 0.0 })

    const _h = (s, k) => { const x = Math.sin(s * 127.1 + k * 311.7) * 43758.5453; return x - Math.floor(x) }
    const _int = (k, a, b) => Math.floor(_h(seed(), k) * (b - a + 1)) + a
    const _asp = () => (typeof height !== "undefined" && typeof width !== "undefined" && width > 0 ? height / width : 9 / 16)

    noise(() => nFreq(), 0.5)
      .diff(
        shape(0.2, () => 0.1 + a.fft[0] * aud() * 0.12)
          .rotate(() => _int(2, 1, 120))
          .modulateScale(osc(() => 22 * modF(), 0.2))
      )
      .mult(noise(0.2, 0.1).modulateRepeat(osc(() => 222.2 * modF(), 0.2)))
      .mult(noise(4.4, 0.5).rotate(2).modulate(osc(() => 1022 * modF(), 0.001), () => 0.1 + a.fft[1] * aud() * 0.18))
      .color(() => _int(4, 1, 4), () => _int(5, 1, 24), () => _int(6, 1, 4))
      .colorama(() => colA() + a.fft[2] * aud() * 0.2)
      .saturate(() => sat())
      .rotate(() => (time / 20) * rotS())
      .scale(() => scl())
      .scale(1, _asp, 1)
      .blend(src(o0).scale(() => 1 + fb() * 0.025).rotate(() => fb() * 0.012), () => fb())
      .out(o0)
    render(o0)
  `,

  // 18 · ESPECTRO-3 (Versum · WiW · CC BY-NC-SA 4.0)
  WIW_18_ESPECTRO: `
    const spd   = vj.param("speed",    { label: "Velocidade",       min: 0,    max: 3.0,  step: 0.01,  value: 0.55 })
    const seed  = vj.param("seed",     { label: "Edição / Seed",    min: 1,    max: 100,  step: 1,     value: 30 })
    const shpM  = vj.param("shpM",     { label: "Forma Espectro",   min: 0.2,  max: 3.0,  step: 0.02,  value: 1.0 })
    const vorM  = vj.param("vorM",     { label: "Voronoi",          min: 0.2,  max: 4.0,  step: 0.05,  value: 1.0 })
    const colA  = vj.param("colA",     { label: "Colorama",         min: -5.0, max: 20.0, step: 0.1,   value: 13.0 })
    const sat   = vj.param("sat",      { label: "Saturação",        min: 0,    max: 2.0,  step: 0.02,  value: 0.1 })
    const scl   = vj.param("scl",      { label: "Escala",           min: 0.5,  max: 4.5,  step: 0.05,  value: 2.0 })
    const rotS  = vj.param("rotS",     { label: "Veloc. Giro",      min: -3.0, max: 3.0,  step: 0.05,  value: 1.0 })
    const aud   = vj.param("audio",    { label: "Reativ. Áudio",    min: 0,    max: 2.0,  step: 0.02,  value: 0.35 })
    const fb    = vj.param("fb",       { label: "Feedback / Eco",   min: 0,    max: 0.85, step: 0.01,  value: 0.0 })

    const _h = (s, k) => { const x = Math.sin(s * 127.1 + k * 311.7) * 43758.5453; return x - Math.floor(x) }
    const _btw = (k, a, b) => a + _h(seed(), k) * (b - a)
    const _int = (k, a, b) => Math.floor(_h(seed(), k) * (b - a + 1)) + a
    const _asp = () => (typeof height !== "undefined" && typeof width !== "undefined" && width > 0 ? height / width : 9 / 16)

    osc(1, 0.5).thresh(1.9)
      .diff(
        shape(() => _btw(1, 0.1, 1.2) * shpM(), () => 0.21 + a.fft[0] * aud() * 0.12)
          .rotate(() => _int(2, 1, 120))
          .modulateRepeat(noise(1.2, 0.2))
          .modulate(osc(2222, 0.2), () => 0.1 + a.fft[1] * aud() * 0.12)
      )
      .mult(
        noise(221, 0.21)
          .modulateRepeat(voronoi(() => 2 * vorM(), 0.012).modulate(noise(2, 0.2)))
      )
      .color(1.5, 1, -1)
      .colorama(() => colA() + a.fft[2] * aud() * 1.5)
      .saturate(() => sat())
      .scale(() => scl())
      .rotate(() => (time / 20) * rotS())
      .diff(noise(1000, 2).thresh(0.07, 4))
      .scale(1, _asp, 1)
      .blend(src(o0).scale(() => 1 + fb() * 0.025).rotate(() => fb() * 0.012), () => fb())
      .out(o0)
    render(o0)
  `,

};

// Presets opcionais de roteamento da Matriz de Sinais por script Hydra.
// Qualquer alteração feita na UI (tecla M) é salva automaticamente no navegador.
window.HYDRA_SIGNAL_PRESETS = {
  SIGNAL1: [
    { name: "layer1", source: "fft0", gain: 1.4, smooth: 0.55, curve: "exp",    min: 0, max: 1, midiMulCC: null },
    { name: "layer2", source: "fft2", gain: 1.4, smooth: 0.5,  curve: "linear", min: 0, max: 1, midiMulCC: null },
    { name: "kick",   source: "beat", gain: 1.0, smooth: 0.2,  curve: "exp",    min: 0, max: 1, midiMulCC: null },
    { name: "energy", source: "rms",  gain: 1.2, smooth: 0.7,  curve: "linear", min: 0, max: 1, midiMulCC: null },
    { name: "drift",  source: "lfo_sin", lfoHz: 0.18, smooth: 0.1, curve: "linear", min: -1, max: 1, midiMulCC: null },
  ],
};

// Script de emergência (fallback).
window.HYDRA_FALLBACK = `
  gradient(1)
      .rotate(() => time * 0.1)
      .out(o0);
`;
