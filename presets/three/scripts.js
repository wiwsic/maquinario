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

  // ═══════════════════════════════════════════════════════════════════════════
  // TD POINT CLOUDS 3D — 6 Ambientes Imersivos de Nuvem de Pontos (TouchDesigner)
  //
  // Todos renderizam 36.000–42.000 pontos 3D reais direto no Vertex Shader GPU
  // com perspectiva real, voo de câmera contínuo (fly-through), bokeh de
  // profundidade, scanner LiDAR e 6 paletas internas trocáveis + 8 vj.param().
  // ═══════════════════════════════════════════════════════════════════════════
  const TD_PALETTES_GLSL = `
  void getTdPalette(float idx, out vec3 cBg, out vec3 cLow, out vec3 cMid, out vec3 cHigh) {
    int p = int(mod(floor(idx + 0.5), 6.0));
    if (p == 0) {
      // 0: TD Cyan / Âmbar (icônico TouchDesigner)
      cBg = vec3(0.015, 0.024, 0.045); cLow = vec3(0.10, 0.32, 0.58); cMid = vec3(0.45, 0.84, 1.0); cHigh = vec3(1.0, 0.72, 0.30);
    } else if (p == 1) {
      // 1: Obsidiana & Ouro (Gallery Monograph)
      cBg = vec3(0.025, 0.022, 0.020); cLow = vec3(0.32, 0.28, 0.25); cMid = vec3(0.92, 0.88, 0.80); cHigh = vec3(0.90, 0.68, 0.36);
    } else if (p == 2) {
      // 2: LiDAR Térmico (Violeta -> Carmim -> Fogo)
      cBg = vec3(0.020, 0.012, 0.038); cLow = vec3(0.35, 0.16, 0.78); cMid = vec3(0.94, 0.24, 0.38); cHigh = vec3(1.0, 0.86, 0.38);
    } else if (p == 3) {
      // 3: Blueprint Arquitetônico
      cBg = vec3(0.018, 0.048, 0.095); cLow = vec3(0.14, 0.42, 0.78); cMid = vec3(0.75, 0.92, 1.0); cHigh = vec3(1.0, 1.0, 1.0);
    } else if (p == 4) {
      // 4: Noir Carmim (P&B + Laser Vermelho)
      cBg = vec3(0.020, 0.018, 0.022); cLow = vec3(0.28, 0.27, 0.29); cMid = vec3(0.92, 0.90, 0.88); cHigh = vec3(0.96, 0.14, 0.22);
    } else {
      // 5: Fósforo P31 / Ciano Ártico
      cBg = vec3(0.012, 0.030, 0.025); cLow = vec3(0.10, 0.48, 0.42); cMid = vec3(0.55, 0.96, 0.84); cHigh = vec3(0.98, 1.0, 0.96);
    }
  }

  float tdHash21(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
  }

  float tdNoise2(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = tdHash21(i);
    float b = tdHash21(i + vec2(1.0, 0.0));
    float c = tdHash21(i + vec2(0.0, 1.0));
    float d = tdHash21(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }

  float tdFbm(vec2 p) {
    float v = 0.0;
    float a = 0.5;
    mat2 m = mat2(0.8, 0.6, -0.6, 0.8);
    for (int i = 0; i < 5; i++) {
      v += a * tdNoise2(p);
      p = m * p * 2.04 + vec2(17.1, 31.7);
      a *= 0.5;
    }
    return v;
  }

  float tdRidgeFbm(vec2 p) {
    float v = 0.0;
    float a = 0.52;
    mat2 m = mat2(0.8, 0.6, -0.6, 0.8);
    for (int i = 0; i < 5; i++) {
      float n = 1.0 - abs(tdNoise2(p) * 2.0 - 1.0);
      v += a * n * n;
      p = m * p * 2.05 + vec2(11.3, 23.9);
      a *= 0.5;
    }
    return v;
  }
  `

  const TD_POINT_FS = `
  precision highp float;
  uniform float u_shape;
  varying vec3 vCol;
  varying float vAlpha;
  varying float vDof;
  void main() {
    if (vAlpha <= 0.005) discard;
    vec2 c = gl_PointCoord * 2.0 - 1.0;
    float r = length(c);
    float mask = 0.0;
    if (u_shape < 0.75) {
      float soft = mix(0.26, 0.82, vDof);
      float core = smoothstep(1.0, 1.0 - soft, r);
      float halo = exp(-r * r * mix(3.8, 1.6, vDof));
      mask = mix(core, halo, 0.55);
    } else if (u_shape < 1.75) {
      mask = smoothstep(0.95, 0.72, max(abs(c.x), abs(c.y)));
    } else {
      float cr = min(abs(c.x), abs(c.y));
      float bd = max(abs(c.x), abs(c.y));
      mask = smoothstep(0.30, 0.10, cr) * smoothstep(0.96, 0.78, bd);
    }
    if (mask <= 0.01) discard;
    gl_FragColor = vec4(vCol, mask * vAlpha);
  }
  `

  function makeTdGridGeo(THREE, cols, rows) {
    const count = cols * rows
    const pos = new Float32Array(count * 3)
    const grid = new Float32Array(count * 2)
    const rnd = new Float32Array(count * 3)
    let p2 = 0, p3 = 0
    for (let y = 0; y < rows; y++) {
      const v = y / (rows - 1)
      for (let x = 0; x < cols; x++) {
        const u = x / (cols - 1)
        grid[p2] = u
        grid[p2 + 1] = v
        const s = x * 12.9898 + y * 78.233
        rnd[p3]     = (Math.abs(Math.sin(s) * 43758.5453) % 1) * 2 - 1
        rnd[p3 + 1] = (Math.abs(Math.sin(s + 17.3) * 29417.13) % 1) * 2 - 1
        rnd[p3 + 2] = (Math.abs(Math.sin(s + 41.7) * 18371.71) % 1) * 2 - 1
        p2 += 2; p3 += 3
      }
    }
    const geo = new THREE.BufferGeometry()
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3))
    geo.setAttribute("aGrid", new THREE.BufferAttribute(grid, 2))
    geo.setAttribute("aRand", new THREE.BufferAttribute(rnd, 3))
    return geo
  }

  function makeTdScene(THREE, { width, height, cols, rows, vertexShader, uniforms, bgHex = 0x05080f, onUpdate }) {
    const scene = new THREE.Scene()
    scene.background = new THREE.Color(bgHex)
    const camera = new THREE.PerspectiveCamera(52, (width || 1280) / (height || 720), 0.1, 160)
    const geo = makeTdGridGeo(THREE, cols, rows)
    const mat = new THREE.ShaderMaterial({
      vertexShader,
      fragmentShader: TD_POINT_FS,
      uniforms: {
        u_time: { value: 0 },
        u_shape: { value: 0 },
        u_palette: { value: 0 },
        ...uniforms,
      },
      transparent: true,
      depthWrite: false,
      depthTest: false,
      blending: THREE.AdditiveBlending,
    })
    const pts = new THREE.Points(geo, mat)
    pts.frustumCulled = false
    scene.add(pts)
    return {
      scene,
      camera,
      update(dt, elapsed) {
        mat.uniforms.u_time.value = elapsed
        if (typeof onUpdate === "function") onUpdate(dt, elapsed, mat.uniforms, camera, scene)
      },
      dispose() {
        geo.dispose()
        mat.dispose()
      },
    }
  }

  Object.assign(window.THREE_SKETCHES, {
    // ── 01 · TD PAISAGEM LIDAR INFINITA (Voo por Vale Montanhoso 3D) ──────────
    TD_01_LIDAR_VALLEY: {
      title: "01 · TD PAISAGEM LIDAR INFINITA",
      create(THREE, { vj, width, height }) {
        const pFly     = paramFn(vj, "flySpeed",  { label: "Velocidade Voo",   min: 0.0,  max: 4.0, value: 1.15, step: 0.05 })
        const pHeight  = paramFn(vj, "elevation", { label: "Altura Montanhas", min: 0.5,  max: 9.0, value: 4.2,  step: 0.1 })
        const pValley  = paramFn(vj, "valley",    { label: "Abertura Vale",    min: 0.0,  max: 1.5, value: 0.72, step: 0.02 })
        const pSize    = paramFn(vj, "ptSize",    { label: "Tamanho Ponto",    min: 1.2,  max: 10.0, value: 3.4, step: 0.1 })
        const pScan    = paramFn(vj, "scan",      { label: "Scanner Laser Z",  min: 0.0,  max: 1.5, value: 0.65, step: 0.02 })
        const pAlt     = paramFn(vj, "camAlt",    { label: "Altitude Câmera",  min: 1.0,  max: 9.0, value: 3.4,  step: 0.1 })
        const pDrift   = paramFn(vj, "camDrift",  { label: "Deriva Lateral",   min: 0.0,  max: 2.0, value: 0.55, step: 0.02 })
        const pPalette = paramFn(vj, "palette",   { label: "Paleta TD (0–5)",  min: 0,    max: 5,   value: 0,    step: 1 })
        const pShape   = paramFn(vj, "shape",     { label: "Forma (Orb/Sq/+)", min: 0,    max: 2,   value: 0,    step: 1 })

        let scroll = 0
        return makeTdScene(THREE, {
          width, height, cols: 240, rows: 160,
          uniforms: {
            u_scroll: { value: 0 }, u_height: { value: 4.2 }, u_valley: { value: 0.72 },
            u_ptSize: { value: 3.4 }, u_scan: { value: 0.65 },
          },
          vertexShader: `
            precision highp float;
            attribute vec2 aGrid;
            attribute vec3 aRand;
            uniform float u_time, u_scroll, u_height, u_valley, u_ptSize, u_scan, u_palette;
            varying vec3 vCol;
            varying float vAlpha, vDof;
            ${TD_PALETTES_GLSL}
            void main() {
              vec3 cBg, cLow, cMid, cHigh;
              getTdPalette(u_palette, cBg, cLow, cMid, cHigh);

              // Endless scrolling Z plane (42 units deep)
              float zFrac = fract(aGrid.y + u_scroll);
              float worldZ = (zFrac - 0.5) * 44.0;
              float worldX = (aGrid.x - 0.5) * 46.0 + aRand.x * 0.16;
              float sampleZ = worldZ - u_scroll * 44.0;

              // Multi-octave LiDAR ridge terrain + dramatic central river canyon
              float h1 = tdRidgeFbm(vec2(worldX * 0.11, sampleZ * 0.11));
              float h2 = tdFbm(vec2(worldX * 0.26 + 4.0, sampleZ * 0.26));
              float canyon = mix(1.0, smoothstep(1.2, 11.5, abs(worldX)), u_valley);
              float y = (h1 * 0.72 + h2 * 0.35) * u_height * canyon - 1.4;
              // Riverbed shimmer inside the canyon
              float river = (1.0 - canyon) * sin(worldX * 2.2 + sampleZ * 1.4 + u_time * 1.6) * 0.12;
              y += river;

              vec4 mv = modelViewMatrix * vec4(worldX, y, worldZ, 1.0);
              gl_Position = projectionMatrix * mv;
              float dist = max(1.0, -mv.z);

              // Depth-of-field bokeh & perspective size
              float dof = clamp(abs(dist - 15.0) / 22.0, 0.0, 1.0);
              gl_PointSize = clamp((u_ptSize * 18.0 / dist) * (0.75 + 0.65 * h1) * (1.0 + dof * 0.7), 1.1, 24.0);

              // Sweeping laser scanline across terrain depth
              float scanPos = sin(u_time * 0.85) * 16.0;
              float scanHit = exp(-abs(worldZ - scanPos) * 0.75) * u_scan;
              // Elevation contour rings
              float iso = smoothstep(0.92, 0.99, abs(sin(y * 4.5)));

              float elevNorm = clamp((y + 1.4) / max(0.8, u_height), 0.0, 1.0);
              vec3 col = mix(cLow, cMid, smoothstep(0.08, 0.65, elevNorm));
              col = mix(col, cHigh, smoothstep(0.62, 0.96, elevNorm));
              col = mix(col, cHigh * 1.45, clamp(scanHit + iso * 0.45, 0.0, 1.0));

              // Smooth fade at near & far horizon edges (zero pop-in!)
              float edgeFade = smoothstep(0.0, 0.12, zFrac) * smoothstep(1.0, 0.82, zFrac);
              float sideFade = smoothstep(0.0, 0.08, aGrid.x) * smoothstep(1.0, 0.92, aGrid.x);
              vCol = col * (0.65 + 0.55 * elevNorm);
              vAlpha = edgeFade * sideFade * clamp(1.35 - dist / 40.0, 0.0, 0.95);
              vDof = dof;
            }
          `,
          onUpdate(dt, elapsed, u, cam) {
            scroll = (scroll + dt * num(pFly, 1.15) * 0.032) % 1.0
            u.u_scroll.value = scroll
            u.u_height.value = num(pHeight, 4.2)
            u.u_valley.value = num(pValley, 0.72)
            u.u_ptSize.value = num(pSize, 3.4)
            u.u_scan.value = num(pScan, 0.65)
            u.u_palette.value = num(pPalette, 0)
            u.u_shape.value = num(pShape, 0)
            const drift = num(pDrift, 0.55)
            cam.position.set(
              Math.sin(elapsed * 0.28) * 3.8 * drift,
              num(pAlt, 3.4) + Math.cos(elapsed * 0.21) * 0.55 * drift,
              18.5
            )
            cam.lookAt(Math.sin(elapsed * 0.22) * 2.2 * drift, 0.8, -12.0)
          },
        })
      },
    },

    // ── 02 · TD NEBULOSA CURL 3D (Escultura Fluida Volumétrica) ───────────────
    TD_02_CURL_NEBULA: {
      title: "02 · TD NEBULOSA CURL 3D",
      create(THREE, { vj, width, height }) {
        const pSpeed   = paramFn(vj, "speed",    { label: "Velocidade Fluxo", min: 0.0, max: 3.0, value: 0.75, step: 0.05 })
        const pMorph   = paramFn(vj, "morph",    { label: "Forma (Tor/Esf/Gal)", min: 0.0, max: 2.0, value: 0.5, step: 0.02 })
        const pCurl    = paramFn(vj, "curl",     { label: "Turbulência Curl", min: 0.0, max: 3.0, value: 1.15, step: 0.05 })
        const pSize    = paramFn(vj, "ptSize",   { label: "Tamanho Bokeh",    min: 1.2, max: 12.0, value: 4.2, step: 0.1 })
        const pOrbit   = paramFn(vj, "orbit",    { label: "Órbita Câmera",    min: 0.0, max: 2.0, value: 0.45, step: 0.02 })
        const pZoom    = paramFn(vj, "zoom",     { label: "Distância Câmera", min: 5.0, max: 22.0, value: 11.5, step: 0.2 })
        const pSpread  = paramFn(vj, "spread",   { label: "Expansão 3D",      min: 0.4, max: 2.4, value: 1.15, step: 0.05 })
        const pPalette = paramFn(vj, "palette",  { label: "Paleta TD (0–5)",  min: 0,   max: 5,   value: 2,    step: 1 })
        const pShape   = paramFn(vj, "shape",    { label: "Forma (Orb/Sq/+)", min: 0,   max: 2,   value: 0,    step: 1 })

        return makeTdScene(THREE, {
          width, height, cols: 210, rows: 200,
          uniforms: {
            u_speed: { value: 0.75 }, u_morph: { value: 0.5 }, u_curl: { value: 1.15 },
            u_ptSize: { value: 4.2 }, u_spread: { value: 1.15 },
          },
          vertexShader: `
            precision highp float;
            attribute vec2 aGrid;
            attribute vec3 aRand;
            uniform float u_time, u_speed, u_morph, u_curl, u_ptSize, u_spread, u_palette;
            varying vec3 vCol;
            varying float vAlpha, vDof;
            ${TD_PALETTES_GLSL}
            vec3 curl3(vec3 p, float t) {
              float x = sin(p.y * 0.85 + t) * cos(p.z * 0.75 - t * 0.7);
              float y = sin(p.z * 0.90 + t * 0.8) * cos(p.x * 0.80 + t * 0.6);
              float z = sin(p.x * 0.82 - t * 0.9) * cos(p.y * 0.88 + t * 0.5);
              return vec3(x, y, z);
            }
            void main() {
              vec3 cBg, cLow, cMid, cHigh;
              getTdPalette(u_palette, cBg, cLow, cMid, cHigh);
              float t = u_time * u_speed;
              float u = aGrid.x * 6.2831853;
              float v = aGrid.y * 6.2831853;

              // 0: Volumetric Torus Knot Cloud
              float R = 3.4 + aRand.x * 0.7;
              float r = 1.35 + aRand.y * 0.55;
              vec3 pTorus = vec3((R + r * cos(v)) * cos(u), (R + r * cos(v)) * sin(u), r * sin(v) + sin(u * 3.0 + t) * 0.45);

              // 1: Volumetric Living Sphere Shell
              float phi = acos(clamp(aGrid.y * 2.0 - 1.0, -1.0, 1.0));
              float radS = 3.8 + aRand.z * 1.1 + sin(phi * 6.0 + t) * 0.35;
              vec3 pSphere = vec3(sin(phi) * cos(u), cos(phi), sin(phi) * sin(u)) * radS;

              // 2: Spiral Galaxy Ribbon
              float arm = floor(aGrid.x * 4.0) * 1.5708;
              float radG = aGrid.y * 6.2;
              float angG = radG * 1.25 + arm + t * 0.25 + aRand.x * 0.35;
              vec3 pGal = vec3(cos(angG) * radG, aRand.y * (1.4 - radG * 0.16) + sin(radG * 1.5 - t) * 0.45, sin(angG) * radG);

              vec3 basePos = u_morph < 1.0
                ? mix(pTorus, pSphere, clamp(u_morph, 0.0, 1.0))
                : mix(pSphere, pGal, clamp(u_morph - 1.0, 0.0, 1.0));

              // Multi-layer 3D Curl displacement
              vec3 flow1 = curl3(basePos * 0.45 + aRand * 0.6, t * 0.85);
              vec3 flow2 = curl3(basePos * 1.15 - flow1 * 0.6, t * 1.35);
              vec3 pos = (basePos + (flow1 * 1.35 + flow2 * 0.55) * u_curl) * u_spread;

              vec4 mv = modelViewMatrix * vec4(pos, 1.0);
              gl_Position = projectionMatrix * mv;
              float dist = max(1.0, -mv.z);
              float dof = clamp(abs(dist - 11.5) / 9.5, 0.0, 1.0);
              float energy = clamp(length(flow1) * 0.65, 0.0, 1.0);
              gl_PointSize = clamp((u_ptSize * 12.0 / dist) * (0.65 + energy * 0.85) * (1.0 + dof * 1.2), 1.1, 28.0);

              vec3 col = mix(cLow, cMid, smoothstep(0.15, 0.68, energy));
              col = mix(col, cHigh, smoothstep(0.65, 0.98, energy + aRand.z * 0.15));
              vCol = col * (0.75 + 0.55 * energy);
              vAlpha = clamp((0.88 - dof * 0.45) * (0.55 + 0.45 * energy), 0.12, 0.92);
              vDof = dof;
            }
          `,
          onUpdate(dt, elapsed, u, cam) {
            u.u_speed.value = num(pSpeed, 0.75)
            u.u_morph.value = num(pMorph, 0.5)
            u.u_curl.value = num(pCurl, 1.15)
            u.u_ptSize.value = num(pSize, 4.2)
            u.u_spread.value = num(pSpread, 1.15)
            u.u_palette.value = num(pPalette, 2)
            u.u_shape.value = num(pShape, 0)
            const orb = elapsed * num(pOrbit, 0.45) * 0.45
            const d = num(pZoom, 11.5)
            cam.position.set(Math.sin(orb) * d, Math.sin(orb * 0.7) * 3.5, Math.cos(orb) * d)
            cam.lookAt(0, 0, 0)
          },
        })
      },
    },

    // ── 03 · TD DUNAS TOPOGRÁFICAS (Fly-Through com Curvas de Nível) ──────────
    TD_03_TOPO_DUNES: {
      title: "03 · TD DUNAS TOPOGRÁFICAS",
      create(THREE, { vj, width, height }) {
        const pFly     = paramFn(vj, "flySpeed",  { label: "Velocidade Voo",   min: 0.0, max: 4.0, value: 0.95, step: 0.05 })
        const pAmp     = paramFn(vj, "amp",       { label: "Amplitude Dunas",  min: 0.4, max: 7.0, value: 3.1,  step: 0.1 })
        const pFreq    = paramFn(vj, "freq",      { label: "Frequência Onda",  min: 0.3, max: 3.0, value: 1.0,  step: 0.05 })
        const pIso     = paramFn(vj, "isoCount",  { label: "Curvas de Nível",  min: 2.0, max: 18.0, value: 8.0, step: 0.5 })
        const pSize    = paramFn(vj, "ptSize",    { label: "Tamanho Ponto",    min: 1.2, max: 9.0, value: 3.2,  step: 0.1 })
        const pPitch   = paramFn(vj, "camPitch",  { label: "Altura Câmera",    min: 1.5, max: 12.0, value: 4.6, step: 0.1 })
        const pPalette = paramFn(vj, "palette",   { label: "Paleta TD (0–5)",  min: 0,   max: 5,   value: 1,    step: 1 })
        const pShape   = paramFn(vj, "shape",     { label: "Forma (Orb/Sq/+)", min: 0,   max: 2,   value: 0,    step: 1 })

        let scroll = 0
        return makeTdScene(THREE, {
          width, height, cols: 240, rows: 150,
          uniforms: {
            u_scroll: { value: 0 }, u_amp: { value: 3.1 }, u_freq: { value: 1.0 },
            u_iso: { value: 8.0 }, u_ptSize: { value: 3.2 },
          },
          vertexShader: `
            precision highp float;
            attribute vec2 aGrid;
            attribute vec3 aRand;
            uniform float u_time, u_scroll, u_amp, u_freq, u_iso, u_ptSize, u_palette;
            varying vec3 vCol;
            varying float vAlpha, vDof;
            ${TD_PALETTES_GLSL}
            void main() {
              vec3 cBg, cLow, cMid, cHigh;
              getTdPalette(u_palette, cBg, cLow, cMid, cHigh);
              float zFrac = fract(aGrid.y + u_scroll);
              float worldZ = (zFrac - 0.5) * 46.0;
              float worldX = (aGrid.x - 0.5) * 48.0;
              float sZ = worldZ - u_scroll * 46.0;

              vec2 q = vec2(worldX, sZ) * 0.14 * u_freq;
              float w1 = sin(q.x * 1.4 + sin(q.y * 0.9 + u_time * 0.35)) * cos(q.y * 1.1);
              float w2 = tdFbm(q * 1.3 + vec2(0.0, u_time * 0.08)) * 2.0 - 1.0;
              float y = (w1 * 0.55 + w2 * 0.55) * u_amp;

              vec4 mv = modelViewMatrix * vec4(worldX, y, worldZ, 1.0);
              gl_Position = projectionMatrix * mv;
              float dist = max(1.0, -mv.z);
              float dof = clamp(abs(dist - 16.0) / 22.0, 0.0, 1.0);

              float isoWave = abs(fract((y / max(0.5, u_amp) + 1.0) * u_iso * 0.5) - 0.5) * 2.0;
              float isoBand = smoothstep(0.82, 0.99, isoWave);
              gl_PointSize = clamp((u_ptSize * 16.5 / dist) * (0.7 + isoBand * 0.95) * (1.0 + dof * 0.6), 1.0, 22.0);

              float yn = clamp(y / max(0.8, u_amp) * 0.5 + 0.5, 0.0, 1.0);
              vec3 col = mix(cLow, cMid, yn);
              col = mix(col, cHigh * 1.35, isoBand);
              float fade = smoothstep(0.0, 0.14, zFrac) * smoothstep(1.0, 0.80, zFrac);
              vCol = col;
              vAlpha = fade * (0.38 + isoBand * 0.62) * clamp(1.3 - dist / 42.0, 0.0, 1.0);
              vDof = dof;
            }
          `,
          onUpdate(dt, elapsed, u, cam) {
            scroll = (scroll + dt * num(pFly, 0.95) * 0.028) % 1.0
            u.u_scroll.value = scroll
            u.u_amp.value = num(pAmp, 3.1)
            u.u_freq.value = num(pFreq, 1.0)
            u.u_iso.value = num(pIso, 8.0)
            u.u_ptSize.value = num(pSize, 3.2)
            u.u_palette.value = num(pPalette, 1)
            u.u_shape.value = num(pShape, 0)
            cam.position.set(Math.sin(elapsed * 0.2) * 4.5, num(pPitch, 4.6), 19.0)
            cam.lookAt(Math.sin(elapsed * 0.15) * 2.0, -0.5, -14.0)
          },
        })
      },
    },

    // ── 04 · TD TÚNEL HIPERESPAÇO (Voo em Cilindro de Pontos 3D) ──────────────
    TD_04_HYPERSPACE_TUNNEL: {
      title: "04 · TD TÚNEL HIPERESPAÇO",
      create(THREE, { vj, width, height }) {
        const pFly     = paramFn(vj, "flySpeed",  { label: "Velocidade Voo",   min: 0.0, max: 5.0, value: 1.45, step: 0.05 })
        const pTwist   = paramFn(vj, "twist",     { label: "Torção Espiral",   min: -2.0, max: 2.0, value: 0.55, step: 0.05 })
        const pWave    = paramFn(vj, "wave",      { label: "Pulso Paredes",    min: 0.0, max: 3.0, value: 1.1,  step: 0.05 })
        const pRad     = paramFn(vj, "radius",    { label: "Raio Túnel",       min: 2.0, max: 9.0, value: 5.2,  step: 0.1 })
        const pSize    = paramFn(vj, "ptSize",    { label: "Tamanho Ponto",    min: 1.2, max: 10.0, value: 3.8, step: 0.1 })
        const pBend    = paramFn(vj, "bend",      { label: "Curva Túnel",      min: 0.0, max: 4.0, value: 1.35, step: 0.05 })
        const pPalette = paramFn(vj, "palette",   { label: "Paleta TD (0–5)",  min: 0,   max: 5,   value: 3,    step: 1 })
        const pShape   = paramFn(vj, "shape",     { label: "Forma (Orb/Sq/+)", min: 0,   max: 2,   value: 0,    step: 1 })

        let scroll = 0
        return makeTdScene(THREE, {
          width, height, cols: 180, rows: 200,
          uniforms: {
            u_scroll: { value: 0 }, u_twist: { value: 0.55 }, u_wave: { value: 1.1 },
            u_rad: { value: 5.2 }, u_ptSize: { value: 3.8 }, u_bend: { value: 1.35 },
          },
          vertexShader: `
            precision highp float;
            attribute vec2 aGrid;
            attribute vec3 aRand;
            uniform float u_time, u_scroll, u_twist, u_wave, u_rad, u_ptSize, u_bend, u_palette;
            varying vec3 vCol;
            varying float vAlpha, vDof;
            ${TD_PALETTES_GLSL}
            void main() {
              vec3 cBg, cLow, cMid, cHigh;
              getTdPalette(u_palette, cBg, cLow, cMid, cHigh);
              float zFrac = fract(aGrid.y + u_scroll);
              float z = (zFrac - 0.5) * 60.0;
              float depthT = 1.0 - zFrac;

              float ang = aGrid.x * 6.2831853 + z * 0.08 * u_twist + u_time * 0.25 * u_twist;
              float ripple = sin(ang * 5.0 + z * 0.35 - u_time * 1.8) * 0.55
                           + cos(ang * 3.0 - z * 0.22 + u_time * 1.1) * 0.45;
              float r = u_rad + ripple * u_wave + aRand.x * 0.35;

              float cx = sin(z * 0.055 + u_time * 0.4) * u_bend * depthT * 2.2;
              float cy = cos(z * 0.045 - u_time * 0.32) * u_bend * depthT * 1.6;
              vec3 pos = vec3(cx + cos(ang) * r, cy + sin(ang) * r, z);

              vec4 mv = modelViewMatrix * vec4(pos, 1.0);
              gl_Position = projectionMatrix * mv;
              float dist = max(1.0, -mv.z);
              float dof = clamp(abs(dist - 14.0) / 24.0, 0.0, 1.0);

              float ringPulse = smoothstep(0.85, 0.99, abs(sin(z * 0.55 - u_time * 2.2)));
              gl_PointSize = clamp((u_ptSize * 15.0 / dist) * (0.75 + ringPulse * 0.85), 1.1, 24.0);

              vec3 col = mix(cLow, cMid, smoothstep(-1.0, 1.0, ripple));
              col = mix(col, cHigh * 1.35, ringPulse);
              float fade = smoothstep(0.0, 0.14, zFrac) * smoothstep(1.0, 0.86, zFrac);
              vCol = col;
              vAlpha = fade * clamp(1.35 - dist / 52.0, 0.0, 0.95);
              vDof = dof;
            }
          `,
          onUpdate(dt, elapsed, u, cam) {
            scroll = (scroll + dt * num(pFly, 1.45) * 0.045) % 1.0
            u.u_scroll.value = scroll
            u.u_twist.value = num(pTwist, 0.55)
            u.u_wave.value = num(pWave, 1.1)
            u.u_rad.value = num(pRad, 5.2)
            u.u_ptSize.value = num(pSize, 3.8)
            u.u_bend.value = num(pBend, 1.35)
            u.u_palette.value = num(pPalette, 3)
            u.u_shape.value = num(pShape, 0)
            cam.position.set(0, 0, 26.0)
            cam.lookAt(Math.sin(elapsed * 0.3) * 1.5, Math.cos(elapsed * 0.25) * 1.0, -25.0)
          },
        })
      },
    },

    // ── 05 · TD CIDADE BRUTALISTA (Voxel LiDAR Fly-Through) ───────────────────
    TD_05_BRUTALIST_CITY: {
      title: "05 · TD CIDADE BRUTALISTA LIDAR",
      create(THREE, { vj, width, height }) {
        const pFly     = paramFn(vj, "flySpeed",  { label: "Velocidade Voo",   min: 0.0, max: 4.0, value: 1.05, step: 0.05 })
        const pTowers  = paramFn(vj, "towers",    { label: "Altura Torres",    min: 1.0, max: 12.0, value: 6.2, step: 0.2 })
        const pGrid    = paramFn(vj, "cityGrid",  { label: "Escala Blocos",    min: 0.4, max: 2.4, value: 1.0,  step: 0.05 })
        const pSize    = paramFn(vj, "ptSize",    { label: "Tamanho Voxel",    min: 1.2, max: 9.0, value: 3.5,  step: 0.1 })
        const pScan    = paramFn(vj, "scan",      { label: "Feixe LiDAR",      min: 0.0, max: 1.5, value: 0.85, step: 0.02 })
        const pAlt     = paramFn(vj, "camAlt",    { label: "Altitude Drone",   min: 2.0, max: 12.0, value: 5.8, step: 0.2 })
        const pPalette = paramFn(vj, "palette",   { label: "Paleta TD (0–5)",  min: 0,   max: 5,   value: 4,    step: 1 })
        const pShape   = paramFn(vj, "shape",     { label: "Forma (Orb/Sq/+)", min: 0,   max: 2,   value: 1,    step: 1 })

        let scroll = 0
        return makeTdScene(THREE, {
          width, height, cols: 250, rows: 160,
          uniforms: {
            u_scroll: { value: 0 }, u_towers: { value: 6.2 }, u_grid: { value: 1.0 },
            u_ptSize: { value: 3.5 }, u_scan: { value: 0.85 },
          },
          vertexShader: `
            precision highp float;
            attribute vec2 aGrid;
            attribute vec3 aRand;
            uniform float u_time, u_scroll, u_towers, u_grid, u_ptSize, u_scan, u_palette;
            varying vec3 vCol;
            varying float vAlpha, vDof;
            ${TD_PALETTES_GLSL}
            void main() {
              vec3 cBg, cLow, cMid, cHigh;
              getTdPalette(u_palette, cBg, cLow, cMid, cHigh);
              float zFrac = fract(aGrid.y + u_scroll);
              float worldZ = (zFrac - 0.5) * 48.0;
              float worldX = (aGrid.x - 0.5) * 48.0;
              float sZ = worldZ - u_scroll * 48.0;

              // Quantized brutalist city blocks with central avenue
              vec2 blockCoord = vec2(worldX, sZ) * 0.26 * u_grid;
              vec2 cellId = floor(blockCoord);
              vec2 cellF = fract(blockCoord);
              float hRand = tdHash21(cellId);
              float isStreet = step(0.84, max(abs(cellF.x - 0.5) * 2.0, abs(cellF.y - 0.5) * 2.0));
              float avenue = smoothstep(2.2, 5.2, abs(worldX));
              float bHeight = (1.0 - isStreet) * avenue * step(0.28, hRand) * (hRand * hRand) * u_towers;
              // Distribute vertical wall points along building edges
              float isEdge = smoothstep(0.68, 0.84, max(abs(cellF.x - 0.5) * 2.0, abs(cellF.y - 0.5) * 2.0));
              float y = isEdge > 0.2 ? (abs(aRand.z) * bHeight) : bHeight;
              y -= 2.2;

              vec4 mv = modelViewMatrix * vec4(worldX, y, worldZ, 1.0);
              gl_Position = projectionMatrix * mv;
              float dist = max(1.0, -mv.z);
              float dof = clamp(abs(dist - 16.0) / 24.0, 0.0, 1.0);

              float scanPos = sin(u_time * 1.1) * 18.0;
              float scanHit = exp(-abs(worldZ - scanPos) * 0.65) * u_scan;
              float roof = smoothstep(0.4, 0.9, (y + 2.2) / max(1.0, u_towers));
              gl_PointSize = clamp((u_ptSize * 16.0 / dist) * (0.75 + roof * 0.65 + scanHit * 0.5), 1.1, 20.0);

              vec3 col = mix(cLow, cMid, roof);
              col = mix(col, cHigh * 1.4, clamp(scanHit + step(0.88, roof) * 0.5, 0.0, 1.0));
              float fade = smoothstep(0.0, 0.12, zFrac) * smoothstep(1.0, 0.82, zFrac);
              vCol = col;
              vAlpha = fade * (0.45 + roof * 0.55) * clamp(1.35 - dist / 44.0, 0.0, 0.96);
              vDof = dof;
            }
          `,
          onUpdate(dt, elapsed, u, cam) {
            scroll = (scroll + dt * num(pFly, 1.05) * 0.026) % 1.0
            u.u_scroll.value = scroll
            u.u_towers.value = num(pTowers, 6.2)
            u.u_grid.value = num(pGrid, 1.0)
            u.u_ptSize.value = num(pSize, 3.5)
            u.u_scan.value = num(pScan, 0.85)
            u.u_palette.value = num(pPalette, 4)
            u.u_shape.value = num(pShape, 1)
            cam.position.set(Math.sin(elapsed * 0.24) * 2.2, num(pAlt, 5.8), 20.0)
            cam.lookAt(Math.sin(elapsed * 0.18) * 1.5, 0.4, -14.0)
          },
        })
      },
    },

    // ── 06 · TD ESCULTURA ORGÂNICA 3D (Planeta / Halo de Partículas) ──────────
    TD_06_ATTRACTOR_MONOLITH: {
      title: "06 · TD ESCULTURA ORGÂNICA 3D",
      create(THREE, { vj, width, height }) {
        const pSpeed   = paramFn(vj, "speed",    { label: "Velocidade Pulso", min: 0.0, max: 3.0, value: 0.85, step: 0.05 })
        const pDispl   = paramFn(vj, "displace", { label: "Deformação 3D",    min: 0.0, max: 3.0, value: 1.35, step: 0.05 })
        const pHarm    = paramFn(vj, "harm",     { label: "Harmônicos",       min: 1.0, max: 9.0, value: 4.0,  step: 0.5 })
        const pRings   = paramFn(vj, "rings",    { label: "Anéis Orbitais",   min: 0.0, max: 1.0, value: 0.35, step: 0.02 })
        const pSize    = paramFn(vj, "ptSize",   { label: "Tamanho Ponto",    min: 1.2, max: 11.0, value: 3.9, step: 0.1 })
        const pOrbit   = paramFn(vj, "orbit",    { label: "Órbita Câmera",    min: 0.0, max: 2.0, value: 0.5,  step: 0.02 })
        const pPalette = paramFn(vj, "palette",  { label: "Paleta TD (0–5)",  min: 0,   max: 5,   value: 5,    step: 1 })
        const pShape   = paramFn(vj, "shape",    { label: "Forma (Orb/Sq/+)", min: 0,   max: 2,   value: 0,    step: 1 })

        return makeTdScene(THREE, {
          width, height, cols: 210, rows: 200,
          uniforms: {
            u_speed: { value: 0.85 }, u_displ: { value: 1.35 }, u_harm: { value: 4.0 },
            u_rings: { value: 0.35 }, u_ptSize: { value: 3.9 },
          },
          vertexShader: `
            precision highp float;
            attribute vec2 aGrid;
            attribute vec3 aRand;
            uniform float u_time, u_speed, u_displ, u_harm, u_rings, u_ptSize, u_palette;
            varying vec3 vCol;
            varying float vAlpha, vDof;
            ${TD_PALETTES_GLSL}
            void main() {
              vec3 cBg, cLow, cMid, cHigh;
              getTdPalette(u_palette, cBg, cLow, cMid, cHigh);
              float t = u_time * u_speed;
              float theta = aGrid.x * 6.2831853;
              float phi = acos(clamp(aGrid.y * 2.0 - 1.0, -1.0, 1.0));

              bool isRing = aGrid.y < u_rings * 0.42;
              vec3 pos;
              float energy = 0.0;
              if (isRing) {
                float rr = 5.4 + aRand.x * 2.2 + sin(theta * 3.0 + t) * 0.35;
                float ang = theta + t * (0.25 + aRand.y * 0.15);
                pos = vec3(cos(ang) * rr, aRand.z * 0.35 + sin(ang * 2.0) * 0.65, sin(ang) * rr);
                energy = 0.72 + 0.28 * sin(theta * 4.0 - t * 1.4);
              } else {
                vec3 dir = vec3(sin(phi) * cos(theta), cos(phi), sin(phi) * sin(theta));
                float n1 = sin(dir.x * u_harm + t) * cos(dir.y * u_harm - t * 0.8) * sin(dir.z * u_harm + t * 0.6);
                float n2 = tdRidgeFbm(vec2(theta * 1.2 + t * 0.12, phi * 1.4 - t * 0.09));
                float rad = 3.2 + (n1 * 0.75 + (n2 - 0.5) * 1.35) * u_displ;
                pos = dir * rad + aRand * 0.08;
                energy = clamp(0.45 + n1 * 0.45 + n2 * 0.4, 0.0, 1.0);
              }

              vec4 mv = modelViewMatrix * vec4(pos, 1.0);
              gl_Position = projectionMatrix * mv;
              float dist = max(1.0, -mv.z);
              float dof = clamp(abs(dist - 12.0) / 8.5, 0.0, 1.0);
              gl_PointSize = clamp((u_ptSize * 12.5 / dist) * (0.7 + energy * 0.7) * (1.0 + dof * 0.9), 1.1, 26.0);

              vec3 col = mix(cLow, cMid, smoothstep(0.15, 0.68, energy));
              col = mix(col, cHigh, smoothstep(0.66, 0.98, energy));
              vCol = col * (0.75 + 0.5 * energy);
              vAlpha = clamp(0.9 - dof * 0.4, 0.18, 0.94);
              vDof = dof;
            }
          `,
          onUpdate(dt, elapsed, u, cam) {
            u.u_speed.value = num(pSpeed, 0.85)
            u.u_displ.value = num(pDispl, 1.35)
            u.u_harm.value = num(pHarm, 4.0)
            u.u_rings.value = num(pRings, 0.35)
            u.u_ptSize.value = num(pSize, 3.9)
            u.u_palette.value = num(pPalette, 5)
            u.u_shape.value = num(pShape, 0)
            const a = elapsed * num(pOrbit, 0.5) * 0.42
            cam.position.set(Math.sin(a) * 12.2, Math.sin(a * 0.65) * 3.8 + 1.2, Math.cos(a) * 12.2)
            cam.lookAt(0, 0, 0)
          },
        })
      },
    },
  })
})()
