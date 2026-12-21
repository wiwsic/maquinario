// ═══════════════════════════════════════════════════════════════════════════
// Biblioteca de cenas Three.js 3D (`type: "three"`) do Apofenia.
//
// 6 Estudos Esculturais & Cinéticos 3D aprovados na curadoria, cada um com
// 10 variáveis `vj.param(...)` prontas para áudio-reatividade via clique no
// nome ou MIDI `+CC` (zero áudio hardcoded!).
//
// Contrato de cada cena:
//   create(THREE, api) -> { scene, camera, update(dt, elapsed), dispose?() }
// ═══════════════════════════════════════════════════════════════════════════
;(function () {
  function paramFn(vj, name, opts) {
    if (vj && typeof vj.param === "function") return vj.param(name, opts)
    const fallback = typeof opts.value === "number" ? opts.value : 1
    return () => fallback
  }

  function num(fn, fallback) {
    const v = typeof fn === "function" ? Number(fn()) : Number(fn)
    return Number.isFinite(v) ? v : fallback
  }

  function makeStudioLights(THREE, scene, opts = {}) {
    const amb = new THREE.AmbientLight(0xffffff, opts.ambient ?? 0.16)
    scene.add(amb)
    const key = new THREE.DirectionalLight(0xffffff, opts.key ?? 2.6)
    key.position.set(4, 6, 5)
    scene.add(key)
    const rim = new THREE.DirectionalLight(0xd8e2ff, opts.rim ?? 1.55)
    rim.position.set(-5, -2, -4)
    scene.add(rim)
    return { amb, key, rim }
  }

  function makeSculptMat(THREE, opts = {}) {
    return new THREE.MeshStandardMaterial({
      color: opts.color ?? 0xe8e4dc,
      roughness: opts.roughness ?? 0.34,
      metalness: opts.metalness ?? 0.35,
      flatShading: Boolean(opts.flat),
      wireframe: Boolean(opts.wireframe),
      side: opts.doubleSide ? THREE.DoubleSide : THREE.FrontSide,
    })
  }

  window.THREE_SKETCHES = {
    // ── 01 · TOROIDE ESCULPIDO 3D (Atkinson 1-Bit) ───────────────────────────
    TORUS_SCULPT: {
      create(THREE, api) {
        const vj = api && api.vj
        const speed     = paramFn(vj, "speed",     { label: "Velocidade",  min: 0.0, max: 3.0, step: 0.05, value: 1.0 })
        const intensity = paramFn(vj, "intensity", { label: "Deformação",  min: 0.0, max: 2.2, step: 0.05, value: 1.0 })
        const zoom      = paramFn(vj, "zoom",      { label: "Zoom Câm.",   min: 0.45, max: 2.2, step: 0.05, value: 1.0 })
        const freq      = paramFn(vj, "freq",      { label: "Freq. Malha", min: 0.8, max: 6.0, step: 0.1,  value: 2.4 })
        const rotX      = paramFn(vj, "rotX",      { label: "Giro X",      min: -2.0, max: 2.0, step: 0.05, value: 0.34 })
        const rotY      = paramFn(vj, "rotY",      { label: "Giro Y",      min: -2.0, max: 2.0, step: 0.05, value: 0.52 })
        const lightSpd  = paramFn(vj, "lightSpd",  { label: "Órbita Luz",  min: 0.0, max: 3.0, step: 0.05, value: 0.7 })
        const keyLight  = paramFn(vj, "keyLight",  { label: "Luz Key",     min: 0.4, max: 6.0, step: 0.1,  value: 2.8 })
        const metalness = paramFn(vj, "metalness", { label: "Metálico",    min: 0.0, max: 1.0, step: 0.05, value: 0.45 })
        const wireframe = paramFn(vj, "wireframe", { label: "Arame (0/1)", min: 0.0, max: 1.0, step: 1,    value: 0 })

        const scene = new THREE.Scene()
        scene.background = new THREE.Color(0x050507)
        const camera = new THREE.PerspectiveCamera(45, (api.width || 16) / Math.max(1, api.height || 9), 0.1, 100)
        camera.position.set(0, 0, 5.4)
        const { key } = makeStudioLights(THREE, scene, { key: 2.8, rim: 1.6 })

        const geo = new THREE.TorusKnotGeometry(1.35, 0.42, 140, 24, 2, 3)
        const basePos = new Float32Array(geo.attributes.position.array)
        const mat = makeSculptMat(THREE, { roughness: 0.25, metalness: 0.45 })
        const mesh = new THREE.Mesh(geo, mat)
        scene.add(mesh)

        let simT = 0
        return {
          scene,
          camera,
          update(dt) {
            simT += dt * Math.max(0, num(speed, 1))
            const s = simT
            const zm = Math.max(0.35, num(zoom, 1))
            camera.position.z = 5.4 / zm
            const amp = 0.16 * num(intensity, 1)
            const fq = num(freq, 2.4)
            const pos = geo.attributes.position
            for (let i = 0; i < pos.count; i++) {
              const x = basePos[i * 3]
              const y = basePos[i * 3 + 1]
              const z = basePos[i * 3 + 2]
              const w = 1 + Math.sin(x * fq + s * 1.6) * Math.cos(y * fq - s * 1.2) * amp
              pos.setXYZ(i, x * w, y * w, z * w)
            }
            pos.needsUpdate = true
            geo.computeVertexNormals()
            mesh.rotation.x += dt * Math.max(0, num(speed, 1)) * num(rotX, 0.34)
            mesh.rotation.y += dt * Math.max(0, num(speed, 1)) * num(rotY, 0.52)
            key.intensity = num(keyLight, 2.8)
            const ls = num(lightSpd, 0.7)
            key.position.set(Math.cos(s * ls) * 6, 5, Math.sin(s * ls) * 6)
            mat.metalness = Math.max(0, Math.min(1, num(metalness, 0.45)))
            mat.wireframe = num(wireframe, 0) >= 0.5
          },
        }
      },
    },

    // ── 03 · MAR TOPOGRÁFICO 3D (Mezzotinta) ─────────────────────────────────
    TOPO_SEA: {
      create(THREE, api) {
        const vj = api && api.vj
        const speed     = paramFn(vj, "speed",     { label: "Velocidade",   min: 0.0, max: 3.0, step: 0.05, value: 1.0 })
        const intensity = paramFn(vj, "intensity", { label: "Altura Ondas", min: 0.0, max: 2.5, step: 0.05, value: 1.0 })
        const zoom      = paramFn(vj, "zoom",      { label: "Zoom Câm.",    min: 0.45, max: 2.2, step: 0.05, value: 1.0 })
        const freq      = paramFn(vj, "freq",      { label: "Freq. Relevo", min: 0.25, max: 2.5, step: 0.05, value: 1.0 })
        const camY      = paramFn(vj, "camY",      { label: "Altura Câm.",  min: 1.0, max: 7.5, step: 0.1,  value: 3.2 })
        const sway      = paramFn(vj, "sway",      { label: "Deriva Câm.",  min: 0.0, max: 1.5, step: 0.05, value: 0.25 })
        const wireOp    = paramFn(vj, "wireOp",    { label: "Opac. Malha",  min: 0.0, max: 1.0, step: 0.02, value: 0.48 })
        const fogFar    = paramFn(vj, "fogFar",    { label: "Névoa Dist.",  min: 7.0, max: 26.0, step: 0.5, value: 15.0 })
        const keyLight  = paramFn(vj, "keyLight",  { label: "Luz Key",      min: 0.4, max: 6.0, step: 0.1,  value: 2.5 })
        const roughness = paramFn(vj, "roughness", { label: "Aspereza",     min: 0.05, max: 1.0, step: 0.05, value: 0.55 })

        const scene = new THREE.Scene()
        scene.background = new THREE.Color(0x050507)
        const fog = new THREE.Fog(0x050507, 4, 15)
        scene.fog = fog
        const camera = new THREE.PerspectiveCamera(50, (api.width || 16) / Math.max(1, api.height || 9), 0.1, 60)
        camera.position.set(0, 3.2, 6.2)
        camera.lookAt(0, -0.4, 0)
        const { key } = makeStudioLights(THREE, scene, { key: 2.5, rim: 1.4 })

        const geo = new THREE.PlaneGeometry(14, 14, 38, 38)
        geo.rotateX(-Math.PI / 2)
        const basePos = new Float32Array(geo.attributes.position.array)
        const solidMat = makeSculptMat(THREE, { color: 0xb8b4ac, flat: true, roughness: 0.55 })
        const wireMat = new THREE.MeshBasicMaterial({ color: 0xf4f0e8, wireframe: true, transparent: true, opacity: 0.48 })
        const solid = new THREE.Mesh(geo, solidMat)
        const wire = new THREE.Mesh(geo, wireMat)
        wire.position.y = 0.02
        scene.add(solid, wire)

        let simT = 0
        return {
          scene,
          camera,
          update(dt) {
            simT += dt * Math.max(0, num(speed, 1))
            const s = simT
            camera.position.set(0, num(camY, 3.2), 6.2 / Math.max(0.35, num(zoom, 1)))
            camera.lookAt(0, -0.4, 0)
            const amp = 0.95 * num(intensity, 1)
            const fq = num(freq, 1)
            const pos = geo.attributes.position
            for (let i = 0; i < pos.count; i++) {
              const x = basePos[i * 3]
              const z = basePos[i * 3 + 2]
              const y =
                Math.sin(x * 0.7 * fq + s * 1.1) * Math.cos(z * 0.65 * fq - s * 0.8) * amp +
                Math.sin((x + z) * 0.45 * fq + s * 0.7) * amp * 0.55
              pos.setY(i, y)
            }
            pos.needsUpdate = true
            geo.computeVertexNormals()
            const rotY = Math.sin(s * 0.15) * num(sway, 0.25)
            solid.rotation.y = rotY
            wire.rotation.y = rotY
            wireMat.opacity = Math.max(0, Math.min(1, num(wireOp, 0.48)))
            wire.visible = wireMat.opacity > 0.01
            fog.far = Math.max(6, num(fogFar, 15))
            key.intensity = num(keyLight, 2.5)
            solidMat.roughness = Math.max(0.05, Math.min(1, num(roughness, 0.55)))
          },
        }
      },
    },

    // ── 05 · CATEDRAL DE GIMBALS (Sobel Topo) ────────────────────────────────
    GIMBAL_CATHEDRAL: {
      create(THREE, api) {
        const vj = api && api.vj
        const speed     = paramFn(vj, "speed",     { label: "Velocidade",  min: 0.0, max: 3.0, step: 0.05, value: 1.0 })
        const intensity = paramFn(vj, "intensity", { label: "Giro Anéis",  min: 0.0, max: 2.5, step: 0.05, value: 1.0 })
        const zoom      = paramFn(vj, "zoom",      { label: "Zoom Câm.",   min: 0.45, max: 2.2, step: 0.05, value: 1.0 })
        const spread    = paramFn(vj, "spread",    { label: "Abertura",    min: 0.5, max: 1.8, step: 0.05, value: 1.0 })
        const coreScale = paramFn(vj, "coreScale", { label: "Tam. Núcleo", min: 0.2, max: 2.5, step: 0.05, value: 1.0 })
        const tilt      = paramFn(vj, "tilt",      { label: "Inclinação",  min: -1.5, max: 1.5, step: 0.05, value: 0.0 })
        const keyLight  = paramFn(vj, "keyLight",  { label: "Luz Key",     min: 0.4, max: 6.0, step: 0.1,  value: 2.8 })
        const rimLight  = paramFn(vj, "rimLight",  { label: "Luz Recorte", min: 0.0, max: 5.0, step: 0.1,  value: 1.7 })
        const metalness = paramFn(vj, "metalness", { label: "Metálico",    min: 0.0, max: 1.0, step: 0.05, value: 0.55 })
        const wireframe = paramFn(vj, "wireframe", { label: "Arame (0/1)", min: 0.0, max: 1.0, step: 1,    value: 0 })

        const scene = new THREE.Scene()
        scene.background = new THREE.Color(0x050507)
        const camera = new THREE.PerspectiveCamera(45, (api.width || 16) / Math.max(1, api.height || 9), 0.1, 60)
        camera.position.set(0, 0, 7.0)
        const { key, rim } = makeStudioLights(THREE, scene, { key: 2.8, rim: 1.7 })

        const group = new THREE.Group()
        scene.add(group)
        const mat = makeSculptMat(THREE, { roughness: 0.28, metalness: 0.55 })
        const coreMat = makeSculptMat(THREE, { flat: true, color: 0xffffff })
        const rings = []
        for (let i = 0; i < 7; i++) {
          const r = 0.85 + i * 0.36
          const m = new THREE.Mesh(new THREE.TorusGeometry(r, 0.065 + (i % 2) * 0.03, 16, 64), mat)
          group.add(m)
          rings.push(m)
        }
        const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.55, 0), coreMat)
        group.add(core)

        let simT = 0
        return {
          scene,
          camera,
          update(dt) {
            simT += dt * Math.max(0, num(speed, 1))
            const s = simT
            camera.position.z = 7.0 / Math.max(0.35, num(zoom, 1))
            const mult = num(intensity, 1)
            const sp = num(spread, 1)
            group.rotation.z = num(tilt, 0)
            rings.forEach((r, i) => {
              const dir = i % 2 === 0 ? 1 : -1
              r.rotation.x = s * (0.28 + i * 0.09) * dir * mult
              r.rotation.y = s * (0.35 + i * 0.07) * -dir
              r.rotation.z = s * 0.14 * dir
              r.scale.setScalar(sp)
            })
            core.rotation.y = -s * 1.1
            core.rotation.x = s * 0.7
            core.scale.setScalar(Math.max(0.15, num(coreScale, 1)))
            key.intensity = num(keyLight, 2.8)
            rim.intensity = num(rimLight, 1.7)
            mat.metalness = Math.max(0, Math.min(1, num(metalness, 0.55)))
            const wf = num(wireframe, 0) >= 0.5
            mat.wireframe = wf
            coreMat.wireframe = wf
          },
        }
      },
    },

    // ── 10 · COROA DE ONDAS 3D (Mezzotinta) ──────────────────────────────────
    WAVE_CROWN: {
      create(THREE, api) {
        const vj = api && api.vj
        const speed     = paramFn(vj, "speed",     { label: "Velocidade",  min: 0.0, max: 3.0, step: 0.05, value: 1.0 })
        const intensity = paramFn(vj, "intensity", { label: "Amplitude",   min: 0.0, max: 2.4, step: 0.05, value: 1.0 })
        const zoom      = paramFn(vj, "zoom",      { label: "Zoom Câm.",   min: 0.45, max: 2.2, step: 0.05, value: 1.0 })
        const waveFreq  = paramFn(vj, "waveFreq",  { label: "Freq. Onda",  min: 0.4, max: 6.0, step: 0.1,  value: 2.2 })
        const phaseStep = paramFn(vj, "phaseStep", { label: "Defasagem",   min: 0.05, max: 1.5, step: 0.02, value: 0.45 })
        const camY      = paramFn(vj, "camY",      { label: "Altura Câm.", min: 0.5, max: 8.0, step: 0.1,  value: 3.6 })
        const orbit     = paramFn(vj, "orbit",     { label: "Órbita Câm.", min: 0.0, max: 5.0, step: 0.1,  value: 1.6 })
        const tilt      = paramFn(vj, "tilt",      { label: "Inclinação",  min: -1.0, max: 1.0, step: 0.05, value: 0.0 })
        const keyLight  = paramFn(vj, "keyLight",  { label: "Luz Key",     min: 0.4, max: 6.0, step: 0.1,  value: 2.7 })
        const wireframe = paramFn(vj, "wireframe", { label: "Arame (0/1)", min: 0.0, max: 1.0, step: 1,    value: 0 })

        const scene = new THREE.Scene()
        scene.background = new THREE.Color(0x050507)
        const camera = new THREE.PerspectiveCamera(46, (api.width || 16) / Math.max(1, api.height || 9), 0.1, 60)
        camera.position.set(0, 3.8, 5.8)
        camera.lookAt(0, 0, 0)
        const { key } = makeStudioLights(THREE, scene, { key: 2.7, rim: 1.6 })

        const root = new THREE.Group()
        scene.add(root)
        const mat = makeSculptMat(THREE, { roughness: 0.3, metalness: 0.45 })
        const rings = []
        for (let i = 0; i < 18; i++) {
          const m = new THREE.Mesh(new THREE.TorusGeometry(0.28 + i * 0.21, 0.045, 12, 64), mat)
          m.rotation.x = Math.PI / 2
          root.add(m)
          rings.push(m)
        }

        let simT = 0
        return {
          scene,
          camera,
          update(dt) {
            simT += dt * Math.max(0, num(speed, 1))
            const s = simT
            camera.position.set(
              Math.sin(s * 0.2) * num(orbit, 1.6),
              num(camY, 3.6),
              5.8 / Math.max(0.35, num(zoom, 1))
            )
            camera.lookAt(0, 0, 0)
            root.rotation.z = num(tilt, 0)
            const amp = 0.85 * num(intensity, 1)
            const wf = num(waveFreq, 2.2)
            const ps = num(phaseStep, 0.45)
            rings.forEach((r, i) => {
              r.position.y = Math.sin(s * wf - i * ps) * amp
            })
            key.intensity = num(keyLight, 2.7)
            mat.wireframe = num(wireframe, 0) >= 0.5
          },
        }
      },
    },

    // ── 14 · TÚNEL HEXAGONAL 3D (LiDAR 3D) ───────────────────────────────────
    HEX_TUNNEL: {
      create(THREE, api) {
        const vj = api && api.vj
        const speed     = paramFn(vj, "speed",     { label: "Velocidade",    min: 0.0, max: 3.0, step: 0.05, value: 1.0 })
        const intensity = paramFn(vj, "intensity", { label: "Curva Túnel",   min: 0.0, max: 2.5, step: 0.05, value: 1.0 })
        const zoom      = paramFn(vj, "zoom",      { label: "Zoom / FOV",    min: 0.55, max: 2.0, step: 0.05, value: 1.0 })
        const twist     = paramFn(vj, "twist",     { label: "Torção",        min: -1.0, max: 1.0, step: 0.02, value: 0.14 })
        const flow      = paramFn(vj, "flow",      { label: "Avanço Z",      min: -0.6, max: 0.8, step: 0.02, value: 0.16 })
        const spin      = paramFn(vj, "spin",      { label: "Giro Contínuo", min: -2.0, max: 2.0, step: 0.05, value: 0.2 })
        const ringScale = paramFn(vj, "ringScale", { label: "Abertura Arco", min: 0.5, max: 1.8, step: 0.05, value: 1.0 })
        const fogFar    = paramFn(vj, "fogFar",    { label: "Névoa Dist.",   min: 6.0, max: 28.0, step: 0.5, value: 18.0 })
        const keyLight  = paramFn(vj, "keyLight",  { label: "Luz Key",       min: 0.4, max: 6.0, step: 0.1,  value: 2.6 })
        const wireframe = paramFn(vj, "wireframe", { label: "Arame (0/1)",   min: 0.0, max: 1.0, step: 1,    value: 0 })

        const scene = new THREE.Scene()
        scene.background = new THREE.Color(0x050507)
        const fog = new THREE.Fog(0x050507, 2.5, 18)
        scene.fog = fog
        const camera = new THREE.PerspectiveCamera(58, (api.width || 16) / Math.max(1, api.height || 9), 0.1, 45)
        camera.position.set(0, 0, 2.5)
        const { key } = makeStudioLights(THREE, scene, { key: 2.6, rim: 1.8 })

        const count = 16
        const mat = makeSculptMat(THREE, { flat: true, roughness: 0.35, metalness: 0.35 })
        const arches = []
        for (let i = 0; i < count; i++) {
          const m = new THREE.Mesh(new THREE.TorusGeometry(2.15, 0.14, 6, 6), mat)
          scene.add(m)
          arches.push(m)
        }

        let simT = 0
        return {
          scene,
          camera,
          update(dt) {
            simT += dt * Math.max(0, num(speed, 1))
            const s = simT
            const nextFov = Math.max(28, Math.min(86, 58 / Math.max(0.4, num(zoom, 1))))
            if (Math.abs(camera.fov - nextFov) > 0.05) {
              camera.fov = nextFov
              camera.updateProjectionMatrix()
            }
            const amp = num(intensity, 1)
            const tw = num(twist, 0.14)
            const fl = num(flow, 0.16)
            const sp = num(spin, 0.2)
            const rs = Math.max(0.4, num(ringScale, 1))
            arches.forEach((a, i) => {
              const raw = (i / count + s * fl) % 1
              const z = ((raw + 1) % 1) * 18 - 15.5
              a.position.z = z
              a.position.x = Math.sin(z * 0.25 + s * 0.4) * 0.55 * amp
              a.position.y = Math.cos(z * 0.22 + s * 0.3) * 0.42 * amp
              a.rotation.z = z * tw * amp + s * sp
              a.scale.setScalar(rs)
            })
            fog.far = Math.max(5, num(fogFar, 18))
            key.intensity = num(keyLight, 2.6)
            mat.wireframe = num(wireframe, 0) >= 0.5
          },
        }
      },
    },

    // ── 15 · SUPERFÍCIE DE CHLADNI 3D (Mezzotinta) ───────────────────────────
    CHLADNI_3D: {
      create(THREE, api) {
        const vj = api && api.vj
        const speed     = paramFn(vj, "speed",     { label: "Velocidade",  min: 0.0, max: 3.0, step: 0.05, value: 1.0 })
        const intensity = paramFn(vj, "intensity", { label: "Amplitude Z", min: 0.0, max: 2.2, step: 0.05, value: 1.0 })
        const zoom      = paramFn(vj, "zoom",      { label: "Zoom Câm.",   min: 0.45, max: 2.2, step: 0.05, value: 1.0 })
        const modeN     = paramFn(vj, "modeN",     { label: "Modo N",      min: 1.0, max: 8.0, step: 0.1,  value: 2.5 })
        const modeM     = paramFn(vj, "modeM",     { label: "Modo M",      min: 1.0, max: 8.0, step: 0.1,  value: 4.5 })
        const morph     = paramFn(vj, "morph",     { label: "Auto-Morph",  min: 0.0, max: 1.0, step: 0.05, value: 0.9 })
        const camY      = paramFn(vj, "camY",      { label: "Altura Câm.", min: 1.0, max: 8.0, step: 0.1,  value: 4.2 })
        const orbit     = paramFn(vj, "orbit",     { label: "Órbita Câm.", min: 0.0, max: 6.0, step: 0.1,  value: 3.2 })
        const keyLight  = paramFn(vj, "keyLight",  { label: "Luz Key",     min: 0.4, max: 6.0, step: 0.1,  value: 3.0 })
        const wireframe = paramFn(vj, "wireframe", { label: "Arame (0/1)", min: 0.0, max: 1.0, step: 1,    value: 0 })

        const scene = new THREE.Scene()
        scene.background = new THREE.Color(0x050507)
        const camera = new THREE.PerspectiveCamera(45, (api.width || 16) / Math.max(1, api.height || 9), 0.1, 60)
        camera.position.set(0, 4.4, 5.2)
        camera.lookAt(0, 0, 0)
        const { key } = makeStudioLights(THREE, scene, { key: 3.0, rim: 1.8 })

        const geo = new THREE.PlaneGeometry(6.2, 6.2, 52, 52)
        geo.rotateX(-Math.PI / 2)
        const basePos = new Float32Array(geo.attributes.position.array)
        const mat = makeSculptMat(THREE, { roughness: 0.26, metalness: 0.45, doubleSide: true })
        const mesh = new THREE.Mesh(geo, mat)
        scene.add(mesh)
        const pairs = [[2, 3], [3, 5], [2, 5], [4, 5], [1, 4]]

        let simT = 0
        return {
          scene,
          camera,
          update(dt) {
            simT += dt * Math.max(0, num(speed, 1))
            const s = simT
            camera.position.set(
              Math.sin(s * 0.22) * num(orbit, 3.2),
              num(camY, 4.2),
              5.2 / Math.max(0.35, num(zoom, 1))
            )
            camera.lookAt(0, 0, 0)
            const st = s * 0.35
            const idx = Math.floor(st) % pairs.length
            const next = (idx + 1) % pairs.length
            const f = st - Math.floor(st)
            const sm = f * f * (3 - 2 * f)
            const autoN = pairs[idx][0] * (1 - sm) + pairs[next][0] * sm
            const autoM = pairs[idx][1] * (1 - sm) + pairs[next][1] * sm
            const mp = Math.max(0, Math.min(1, num(morph, 0.9)))
            const n = num(modeN, 2.5) * (1 - mp) + autoN * mp
            const m = num(modeM, 4.5) * (1 - mp) + autoM * mp
            const pos = geo.attributes.position
            const amp = 0.72 * num(intensity, 1)
            for (let i = 0; i < pos.count; i++) {
              const x = basePos[i * 3] / 3.1
              const z = basePos[i * 3 + 2] / 3.1
              const y =
                (Math.cos(n * Math.PI * x) * Math.cos(m * Math.PI * z) -
                  Math.cos(m * Math.PI * x) * Math.cos(n * Math.PI * z)) *
                amp
              pos.setY(i, y)
            }
            pos.needsUpdate = true
            geo.computeVertexNormals()
            key.intensity = num(keyLight, 3.0)
            mat.wireframe = num(wireframe, 0) >= 0.5
          },
        }
      },
    },
  }

  // ═════════════════════════════════════════════════════════════════════════
  // HELPER GLOBAL PARA SHADERS PLANOS 2D (CANVAS / MALHA FLUIDA / MODULAÇÃO)
  // Exposto em `window.__APOFENIA_FLAT_SHADER` para suportar Live Code.
  // ═════════════════════════════════════════════════════════════════════════
  window.__APOFENIA_FLAT_SHADER = function makeFlatShader(THREE, api, opts) {
    const vj = api && api.vj
    const readParam = (name, cfg) =>
      vj && typeof vj.param === "function" ? vj.param(name, cfg) : () => cfg.value
    const asNum = (fn, fb) => {
      const v = typeof fn === "function" ? Number(fn()) : Number(fn)
      return Number.isFinite(v) ? v : fb
    }
    const defs = opts.params || {}
    const readers = {}
    const uniforms = {
      uTime:       { value: 0 },
      uResolution: { value: new THREE.Vector2(Math.max(1, (api && api.width) || 1280), Math.max(1, (api && api.height) || 720)) },
    }
    for (const key of Object.keys(defs)) {
      const cfg = defs[key]
      readers[key] = readParam(key, cfg)
      uniforms[cfg.uniform || ("u_" + key)] = { value: cfg.value }
    }
    const scene = new THREE.Scene()
    const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1)
    const mat = new THREE.ShaderMaterial({
      uniforms,
      vertexShader: [
        "varying vec2 vUv;",
        "void main() {",
        "  vUv = uv;",
        "  gl_Position = vec4(position.xy, 0.0, 1.0);",
        "}",
      ].join("\n"),
      fragmentShader: opts.fragmentShader,
      depthTest: false,
      depthWrite: false,
      extensions: { derivatives: true },
    })
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat)
    scene.add(mesh)
    let simT = 0
    return {
      scene,
      camera,
      resize(w, h) {
        if (w > 0 && h > 0) uniforms.uResolution.value.set(w, h)
      },
      update(dt, _elapsed, ctx) {
        const spd = Math.max(0, asNum(readers.speed, 0.6))
        simT += dt * spd
        uniforms.uTime.value = simT
        if (ctx && ctx.width > 0 && ctx.height > 0) {
          uniforms.uResolution.value.set(ctx.width, ctx.height)
        }
        for (const key of Object.keys(defs)) {
          const cfg = defs[key]
          uniforms[cfg.uniform || ("u_" + key)].value = asNum(readers[key], cfg.value)
        }
      },
    }
  }

  // ═════════════════════════════════════════════════════════════════════════
  // CURADORIA SHADERS PLANOS · 4 APROVADOS FINAIS (10–11 PARÂMETROS DINÂMICOS)
  // 100% GLSL 2D ortográfico (zero iluminação 3D / zero relevo plástico).
  // ═════════════════════════════════════════════════════════════════════════
  Object.assign(window.THREE_SKETCHES, {
    // ── 01 · MALHA SOLTA (Grade fluida de plotter deformada por campo duplo) ─
    SHD_01_MALHA_SOLTA: {
      create(THREE, api) {
        return window.__APOFENIA_FLAT_SHADER(THREE, api, {
          params: {
            speed:  { label: "Velocidade",    min: 0.0,   max: 3.0,  step: 0.02, value: 0.55 },
            dens:   { label: "Densidade",     min: 3.0,   max: 48.0, step: 0.5,  value: 14.0 },
            aspect: { label: "Proporção X/Y", min: 0.35,  max: 3.0,  step: 0.02, value: 1.0 },
            modAmp: { label: "Modulação",     min: 0.0,   max: 2.4,  step: 0.02, value: 0.58 },
            freq:   { label: "Freq. Campo",   min: 0.35,  max: 6.0,  step: 0.05, value: 1.85 },
            shear:  { label: "Cisalhamento",  min: -1.5,  max: 1.5,  step: 0.02, value: 0.0 },
            stroke: { label: "Espessura",     min: 0.35,  max: 4.5,  step: 0.05, value: 1.15 },
            subMix: { label: "Sub-Grade",     min: 0.0,   max: 1.0,  step: 0.02, value: 0.45 },
            cells:  { label: "Blocos Planos", min: 0.0,   max: 1.0,  step: 0.02, value: 0.35 },
            rotate: { label: "Rotação",       min: -3.14, max: 3.14, step: 0.02, value: 0.0 },
            invert: { label: "Papel / Tinta", min: 0.0,   max: 1.0,  step: 0.02, value: 0.0 },
          },
          fragmentShader: `
            uniform float uTime;
            uniform vec2  uResolution;
            uniform float u_dens;
            uniform float u_aspect;
            uniform float u_modAmp;
            uniform float u_freq;
            uniform float u_shear;
            uniform float u_stroke;
            uniform float u_subMix;
            uniform float u_cells;
            uniform float u_rotate;
            uniform float u_invert;

            mat2 rot2(float a) {
              float c = cos(a), s = sin(a);
              return mat2(c, -s, s, c);
            }
            float hash(vec2 p) {
              return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
            }
            float vnoise(vec2 p) {
              vec2 i = floor(p);
              vec2 f = fract(p);
              vec2 u = f * f * (3.0 - 2.0 * f);
              return mix(
                mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
                mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
                u.y
              );
            }
            float fbm(vec2 p) {
              float v = 0.0, a = 0.5;
              mat2 r = mat2(0.8, 0.6, -0.6, 0.8);
              for (int i = 0; i < 4; i++) {
                v += a * vnoise(p);
                p = r * p * 2.02;
                a *= 0.5;
              }
              return v;
            }
            vec2 curlWarp(vec2 p, float t, float fq) {
              float e = 0.035;
              vec2 q = p * fq;
              float n1 = fbm(q + vec2(t * 0.28, -t * 0.19));
              float n2 = fbm(q + vec2(-t * 0.21, t * 0.25) + 4.3);
              vec2 w1 = vec2(n1 - 0.5, n2 - 0.5);
              float nx = fbm(q + w1 * 1.4 + vec2(e, 0.0) + t * 0.14) - fbm(q + w1 * 1.4 - vec2(e, 0.0) + t * 0.14);
              float ny = fbm(q + w1 * 1.4 + vec2(0.0, e) + t * 0.14) - fbm(q + w1 * 1.4 - vec2(0.0, e) + t * 0.14);
              return vec2(ny, -nx) * 2.6 + w1 * 0.65;
            }

            void main() {
              vec2 p = (gl_FragCoord.xy - 0.5 * uResolution) / min(uResolution.x, uResolution.y);
              p = rot2(u_rotate) * p;
              vec2 disp = curlWarp(p, uTime, u_freq);
              vec2 q = p + disp * u_modAmp * 0.48;
              q.x += q.y * u_shear * 0.45;

              vec2 scaleXY = vec2(u_dens * u_aspect, u_dens / max(0.35, u_aspect));
              vec2 g = q * scaleXY;
              vec2 f = abs(fract(g - 0.5) - 0.5);
              vec2 fw = max(fwidth(g), vec2(0.0005));
              vec2 distPx = f / fw;

              float lineX = 1.0 - smoothstep(u_stroke - 0.45, u_stroke + 0.55, distPx.x);
              float lineY = 1.0 - smoothstep(u_stroke - 0.45, u_stroke + 0.55, distPx.y);
              float grid = max(lineX, lineY);

              // Sub-grade fina (meio passo)
              vec2 g2 = g * 2.0;
              vec2 f2 = abs(fract(g2 - 0.5) - 0.5) / max(fwidth(g2), vec2(0.0005));
              float subGrid = 1.0 - smoothstep(0.35, 1.15, min(f2.x, f2.y));

              // Nós de interseção destacados pela tensão do campo
              float stretch = clamp(length(disp) * 1.35, 0.0, 1.0);
              float crossNode = lineX * lineY;
              float accentNode = crossNode * smoothstep(0.42, 0.84, stretch);

              // Blocos planos em células selecionadas pelo campo
              vec2 cell = floor(g);
              float cellField = fbm(cell * 0.23 + vec2(uTime * 0.18, -uTime * 0.12));
              float flatFill = step(1.0 - u_cells * 0.85, cellField) * (1.0 - grid) * step(0.02, u_cells);

              vec3 bg   = mix(vec3(0.043, 0.043, 0.051), vec3(0.945, 0.929, 0.894), u_invert);
              vec3 ink  = mix(vec3(0.929, 0.914, 0.875), vec3(0.075, 0.075, 0.086), u_invert);
              vec3 mute = mix(vec3(0.18, 0.18, 0.21),    vec3(0.77, 0.75, 0.70),    u_invert);
              vec3 fill = mix(vec3(0.13, 0.135, 0.165),  vec3(0.84, 0.82, 0.77),    u_invert);
              vec3 acc  = vec3(0.855, 0.294, 0.169);

              vec3 col = mix(bg, fill, flatFill);
              col = mix(col, mute, subGrid * u_subMix);
              col = mix(col, ink, grid);
              col = mix(col, acc, accentNode);

              gl_FragColor = vec4(col, 1.0);
            }
          `,
        })
      },
    },

    // ── 02 · ISOLINHAS FLUIDAS (Cartografia plana com deriva, estiramento e papel/tinta) ─
    SHD_03_ISOLINHAS_FLUIDAS: {
      create(THREE, api) {
        return window.__APOFENIA_FLAT_SHADER(THREE, api, {
          params: {
            speed:  { label: "Velocidade",    min: 0.0,  max: 3.0,  step: 0.02, value: 0.45 },
            levels: { label: "Níveis",        min: 3.0,  max: 48.0, step: 1.0,  value: 14.0 },
            warp:   { label: "Dobra Fluida",  min: 0.0,  max: 3.2,  step: 0.02, value: 1.1 },
            scale:  { label: "Escala",        min: 0.4,  max: 5.5,  step: 0.05, value: 1.65 },
            aniso:  { label: "Estiramento",   min: 0.35, max: 2.8,  step: 0.02, value: 1.0 },
            drift:  { label: "Deriva Níveis", min: -2.0, max: 2.0,  step: 0.02, value: 0.0 },
            stroke: { label: "Traço",         min: 0.35, max: 4.0,  step: 0.05, value: 1.1 },
            bands:  { label: "Bandas Planas", min: 0.0,  max: 1.0,  step: 0.02, value: 0.65 },
            accent: { label: "Linha Ocre",    min: 0.0,  max: 1.0,  step: 0.02, value: 0.9 },
            invert: { label: "Papel / Tinta", min: 0.0,  max: 1.0,  step: 0.02, value: 0.0 },
          },
          fragmentShader: `
            uniform float uTime;
            uniform vec2  uResolution;
            uniform float u_levels;
            uniform float u_warp;
            uniform float u_scale;
            uniform float u_aniso;
            uniform float u_drift;
            uniform float u_stroke;
            uniform float u_bands;
            uniform float u_accent;
            uniform float u_invert;

            float hash(vec2 p) {
              return fract(sin(dot(p, vec2(41.1, 289.7))) * 43758.5453);
            }
            float noise(vec2 p) {
              vec2 i = floor(p), f = fract(p);
              vec2 u = f * f * (3.0 - 2.0 * f);
              return mix(
                mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
                mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
                u.y
              );
            }
            float fbm(vec2 p) {
              float v = 0.0, a = 0.5;
              mat2 m = mat2(0.8, 0.6, -0.6, 0.8);
              for (int i = 0; i < 4; i++) {
                v += a * noise(p);
                p = m * p * 2.03;
                a *= 0.5;
              }
              return v;
            }

            void main() {
              vec2 p = (gl_FragCoord.xy - 0.5 * uResolution) / min(uResolution.x, uResolution.y);
              float t = uTime * 0.35;
              vec2 q = vec2(p.x * u_aniso, p.y / max(0.35, u_aniso)) * u_scale;

              vec2 w1 = vec2(
                fbm(q + vec2(t, -t * 0.7)),
                fbm(q + vec2(-t * 0.6, t * 0.9) + 5.2)
              );
              vec2 w2 = vec2(
                fbm(q + u_warp * w1 + vec2(1.7, 9.2) + t * 0.45),
                fbm(q + u_warp * w1 + vec2(8.3, 2.8) - t * 0.38)
              );
              float field = fbm(q + u_warp * 0.95 * w2);

              float phaseShift = uTime * u_drift * 0.35;
              float scaled = field * u_levels + phaseShift;
              float fw = max(fwidth(scaled), 0.001);
              float dLine = abs(fract(scaled - 0.5) - 0.5) / fw;
              float minorLine = 1.0 - smoothstep(u_stroke - 0.45, u_stroke + 0.55, dLine);

              float majorScaled = scaled * 0.25;
              float fwM = max(fwidth(majorScaled), 0.001);
              float dMajor = abs(fract(majorScaled - 0.5) - 0.5) / fwM;
              float majorLine = 1.0 - smoothstep(u_stroke * 1.55 - 0.45, u_stroke * 1.55 + 0.55, dMajor);

              float bandId = floor(scaled);
              float bandTone = mod(bandId, 4.0);

              vec3 c0 = mix(vec3(0.055, 0.058, 0.068), vec3(0.948, 0.932, 0.896), u_invert);
              vec3 c1 = mix(vec3(0.098, 0.104, 0.118), vec3(0.895, 0.876, 0.835), u_invert);
              vec3 c2 = mix(vec3(0.145, 0.142, 0.135), vec3(0.840, 0.822, 0.782), u_invert);
              vec3 c3 = mix(vec3(0.075, 0.088, 0.112), vec3(0.875, 0.885, 0.910), u_invert);

              vec3 flatBand = c0;
              if (bandTone > 0.5 && bandTone < 1.5) flatBand = c1;
              else if (bandTone >= 1.5 && bandTone < 2.5) flatBand = c2;
              else if (bandTone >= 2.5) flatBand = c3;

              vec3 bg       = mix(c0, flatBand, u_bands);
              vec3 inkMinor = mix(vec3(0.68, 0.66, 0.61),   vec3(0.36, 0.35, 0.33), u_invert);
              vec3 inkMajor = mix(vec3(0.945, 0.925, 0.878),vec3(0.07, 0.07, 0.08), u_invert);
              vec3 accCol   = vec3(0.84, 0.56, 0.16);

              vec3 col = mix(bg, inkMinor, minorLine * 0.65);
              col = mix(col, inkMajor, majorLine);
              float refTarget = floor(u_levels * 0.55 + phaseShift);
              float refBand = 1.0 - smoothstep(u_stroke * 1.4, u_stroke * 2.4, abs(scaled - refTarget) / fw);
              col = mix(col, accCol, refBand * u_accent);

              gl_FragColor = vec4(col, 1.0);
            }
          `,
        })
      },
    },

    // ── 03 · TECELAGEM DE FASE (Urdidura e trama planas com rotação, razão e cor) ─
    SHD_04_TECELAGEM_FASE: {
      create(THREE, api) {
        return window.__APOFENIA_FLAT_SHADER(THREE, api, {
          params: {
            speed:   { label: "Velocidade",     min: 0.0,   max: 3.0,  step: 0.02, value: 0.52 },
            threads: { label: "Fios",           min: 3.0,   max: 38.0, step: 1.0,  value: 12.0 },
            ratio:   { label: "Razão Urd/Tram", min: 0.4,   max: 2.5,  step: 0.02, value: 1.0 },
            modAmt:  { label: "Mod. Fluida",    min: 0.0,   max: 2.4,  step: 0.02, value: 0.62 },
            width:   { label: "Largura Fio",    min: 0.12,  max: 0.96, step: 0.01, value: 0.64 },
            wave:    { label: "Freq. Onda",     min: 0.35,  max: 7.0,  step: 0.05, value: 2.1 },
            gap:     { label: "Vão Corte",      min: 0.4,   max: 5.0,  step: 0.05, value: 1.6 },
            twist:   { label: "Rotação Tela",   min: -3.14, max: 3.14, step: 0.02, value: 0.0 },
            hueMix:  { label: "Cor Trama",      min: 0.0,   max: 1.0,  step: 0.02, value: 0.0 },
            palette: { label: "Papel / Tinta",  min: 0.0,   max: 1.0,  step: 0.02, value: 0.0 },
          },
          fragmentShader: `
            uniform float uTime;
            uniform vec2  uResolution;
            uniform float u_threads;
            uniform float u_ratio;
            uniform float u_modAmt;
            uniform float u_width;
            uniform float u_wave;
            uniform float u_gap;
            uniform float u_twist;
            uniform float u_hueMix;
            uniform float u_palette;

            mat2 rot2(float a) {
              float c = cos(a), s = sin(a);
              return mat2(c, -s, s, c);
            }

            void main() {
              vec2 p = (gl_FragCoord.xy - 0.5 * uResolution) / min(uResolution.x, uResolution.y);
              p = rot2(u_twist) * p;
              float t = uTime;

              float fA = sin(p.x * u_wave + t * 0.72) + cos(p.y * u_wave * 0.85 - t * 0.58);
              float fB = cos((p.x - p.y) * u_wave * 0.9 + t * 0.48 + fA * 0.65 * u_modAmt);

              vec2 q = p + vec2(
                sin(p.y * u_wave * 1.15 + fB * 0.8 + t * 0.5),
                cos(p.x * u_wave * 1.10 - fA * 0.8 - t * 0.44)
              ) * 0.14 * u_modAmt;

              vec2 g = vec2(q.x * u_threads * u_ratio, q.y * u_threads / max(0.4, u_ratio));
              vec2 id = floor(g);
              vec2 f  = fract(g) - 0.5;
              vec2 fw = max(fwidth(g), vec2(0.001));

              float wH = clamp(u_width * (0.72 + 0.28 * sin(id.y * 0.55 + fA * u_modAmt + t * 0.6)), 0.12, 0.96);
              float wV = clamp(u_width * (0.72 + 0.28 * cos(id.x * 0.55 + fB * u_modAmt - t * 0.52)), 0.12, 0.96);

              float maskV = 1.0 - smoothstep(wV * 0.5 - fw.x, wV * 0.5 + fw.x, abs(f.x));
              float maskH = 1.0 - smoothstep(wH * 0.5 - fw.y, wH * 0.5 + fw.y, abs(f.y));

              float gapV = 1.0 - smoothstep(wV * 0.5 + fw.x * u_gap * 0.75, wV * 0.5 + fw.x * u_gap * 1.75, abs(f.x));
              float gapH = 1.0 - smoothstep(wH * 0.5 + fw.y * u_gap * 0.75, wH * 0.5 + fw.y * u_gap * 1.75, abs(f.y));

              float weaveWave = sin((id.x + id.y) * 1.5707963 + floor(fB * 1.4 * u_modAmt + t * 0.4) * 3.14159);
              float vOnTop = step(0.0, mod(id.x + id.y, 2.0) - 0.5) * (1.0 - step(0.55, abs(fB) * u_modAmt * 0.5))
                           + step(0.55, abs(fB) * u_modAmt * 0.5) * step(0.0, weaveWave);
              vOnTop = clamp(vOnTop, 0.0, 1.0);

              vec3 bg   = mix(vec3(0.055, 0.055, 0.062), vec3(0.935, 0.918, 0.882), u_palette);
              vec3 colV = mix(vec3(0.918, 0.898, 0.855), vec3(0.095, 0.098, 0.112), u_palette);
              // Trama transita entre terracota, cobalto e ocre plano
              vec3 hTerra = vec3(0.835, 0.325, 0.195);
              vec3 hBlue  = vec3(0.185, 0.365, 0.835);
              vec3 hOchre = vec3(0.845, 0.620, 0.180);
              vec3 colH = u_hueMix < 0.5
                ? mix(hTerra, hBlue, u_hueMix * 2.0)
                : mix(hBlue, hOchre, (u_hueMix - 0.5) * 2.0);
              vec3 altV = mix(vec3(0.56, 0.58, 0.62), vec3(0.76, 0.30, 0.19), u_palette);

              float stripeAlt = step(0.5, mod(id.x, 3.0) - 1.5);
              vec3 threadV = mix(colV, altV, stripeAlt);

              vec3 col = bg;
              if (vOnTop > 0.5) {
                col = mix(col, colH, maskH);
                col = mix(col, bg, gapV * maskH);
                col = mix(col, threadV, maskV);
              } else {
                col = mix(col, threadV, maskV);
                col = mix(col, bg, gapH * maskV);
                col = mix(col, colH, maskH);
              }

              gl_FragColor = vec4(col, 1.0);
            }
          `,
        })
      },
    },

    // ── 04 · GRADE POLAR FLUIDA (Anéis e raios 360° com harmônicos, fluxo e inversão) ─
    SHD_08_GRADE_POLAR: {
      create(THREE, api) {
        return window.__APOFENIA_FLAT_SHADER(THREE, api, {
          params: {
            speed:  { label: "Velocidade",     min: 0.0,  max: 3.0,  step: 0.02, value: 0.5 },
            rings:  { label: "Anéis",          min: 3.0,  max: 48.0, step: 1.0,  value: 14.0 },
            spokes: { label: "Raios",          min: 4.0,  max: 64.0, step: 2.0,  value: 18.0 },
            fluid:  { label: "Mod. Fluida",    min: 0.0,  max: 2.4,  step: 0.02, value: 0.65 },
            twist:  { label: "Torção Espiral", min: -3.5, max: 3.5,  step: 0.05, value: 0.65 },
            harm:   { label: "Harmônicos",     min: 1.0,  max: 9.0,  step: 1.0,  value: 3.0 },
            flow:   { label: "Pulso Radial",   min: -2.5, max: 2.5,  step: 0.05, value: 0.45 },
            stroke: { label: "Espessura",      min: 0.35, max: 4.0,  step: 0.05, value: 1.15 },
            fill:   { label: "Arcos Planos",   min: 0.0,  max: 1.0,  step: 0.02, value: 0.85 },
            invert: { label: "Papel / Tinta",  min: 0.0,  max: 1.0,  step: 0.02, value: 0.0 },
          },
          fragmentShader: `
            uniform float uTime;
            uniform vec2  uResolution;
            uniform float u_rings;
            uniform float u_spokes;
            uniform float u_fluid;
            uniform float u_twist;
            uniform float u_harm;
            uniform float u_flow;
            uniform float u_stroke;
            uniform float u_fill;
            uniform float u_invert;

            void main() {
              vec2 p = (gl_FragCoord.xy - 0.5 * uResolution) / min(uResolution.x, uResolution.y);
              float t = uTime;

              vec2 centerShift = vec2(sin(t * 0.42), cos(t * 0.35)) * 0.14 * u_fluid;
              vec2 q = p - centerShift;
              q += vec2(
                sin(q.y * 3.4 + t * 0.62),
                cos(q.x * 3.4 - t * 0.54)
              ) * 0.14 * u_fluid;

              float r = length(q);
              float a = atan(q.y, q.x);
              float hm = max(1.0, floor(u_harm + 0.5));

              float rMod = r + sin(a * hm + t * 0.72) * 0.08 * u_fluid
                             + cos(a * (hm + 2.0) - t * 0.51 + r * 4.0) * 0.045 * u_fluid;
              float ringCoord = rMod * u_rings - t * u_flow;
              float dRing = abs(fract(ringCoord - 0.5) - 0.5) / max(fwidth(ringCoord), 0.001);
              float ringLine = 1.0 - smoothstep(u_stroke - 0.45, u_stroke + 0.55, dRing);

              // Raios 100% contínuos em 360° via sin()
              float aTwist = a + sin(r * 5.2 - t * 0.8) * u_twist * 0.55 + r * u_twist * 0.65;
              float spokeN = max(2.0, floor(u_spokes * 0.5) * 2.0);
              float sw = sin(aTwist * spokeN * 0.5);
              float dSpoke = abs(sw) / max(fwidth(sw), 0.001);
              float spokeMask = smoothstep(0.05, 0.14, r);
              float spokeLine = (1.0 - smoothstep(u_stroke - 0.45, u_stroke + 0.55, dSpoke)) * spokeMask;

              float rId = floor(ringCoord);
              float checker = step(0.55, sin(rId * 1.7 + t * 0.5) * cos(aTwist * spokeN * 0.25) + 0.35 * sin(aTwist * spokeN * 0.5));

              vec3 bg   = mix(vec3(0.050, 0.052, 0.062), vec3(0.945, 0.928, 0.892), u_invert);
              vec3 fill = mix(vec3(0.115, 0.135, 0.195), vec3(0.835, 0.850, 0.890), u_invert);
              vec3 ink  = mix(vec3(0.935, 0.918, 0.880), vec3(0.070, 0.072, 0.085), u_invert);
              vec3 acc  = vec3(0.840, 0.580, 0.185);

              vec3 col = mix(bg, fill, checker * spokeMask * u_fill);
              col = mix(col, mix(bg, ink, 0.68), spokeLine);
              col = mix(col, ink, ringLine);
              col = mix(col, acc, ringLine * spokeLine);

              gl_FragColor = vec4(col, 1.0);
            }
          `,
        })
      },
    },
  })
})()
