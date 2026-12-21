// ═══════════════════════════════════════════════════════════════════════════
// src/core/physarum-auto-agents.js
//
// Autonomous Predator/Prey & Flocking Force Agents for PHYSARIUM-v2:
// Replaces manual mouse/touch input with 2–4 autonomous 2D steering agents
// (hunters chasing prey, agile prey evading & leaving pheromone trails,
// counter-rotating binary vortices, territorial role-swappers, cavity carvers)
// driving the native GPU Physarum force emitters (`setTouchForces`) and trail
// brush (`setTouchBrush`), with 8 live declarative scene parameters!
// ═══════════════════════════════════════════════════════════════════════════

export const PHYSARUM_V2_PROFILES = {
  "caca-fuga": {
    id: "caca-fuga",
    name: "01 · CAÇA & FUGA",
    basePreset: "presets/pb1.json",
    behavior: "predator-prey",
    colors: ["#f4f2ec"],
    bgColor: "#040406",
    initMode: "scatter",
    defaults: { speed: 1.05, attract: 7.5, repel: 8.5, swirl: 3.2, radius: 0.24, agility: 1.35, brush: 0.42, decay: 0.925 },
    brushMode: "paint",
    agents: [
      { role: "prey",     x: 0.26, y: 0.34, vx:  0.18, vy:  0.12, swirlSign:  1 },
      { role: "prey",     x: 0.74, y: 0.66, vx: -0.16, vy: -0.14, swirlSign: -1 },
      { role: "predator", x: 0.20, y: 0.78, vx:  0.14, vy: -0.16, swirlSign:  1 },
      { role: "predator", x: 0.80, y: 0.22, vx: -0.15, vy:  0.15, swirlSign: -1 },
    ],
  },
  "duelo-carmesim": {
    id: "duelo-carmesim",
    name: "02 · DUELO CARMESIM",
    basePreset: "presets/sl1.json",
    behavior: "duel-orbit",
    colors: ["#f4efe4", "#e62438"],
    bgColor: "#050406",
    initMode: "twoClusters",
    defaults: { speed: 1.15, attract: 8.2, repel: 9.2, swirl: 5.4, radius: 0.26, agility: 1.5, brush: 0.48, decay: 0.93 },
    brushMode: "paint",
    agents: [
      { role: "prey",     x: 0.35, y: 0.50, vx:  0.08, vy:  0.22, swirlSign:  1 },
      { role: "predator", x: 0.65, y: 0.50, vx: -0.08, vy: -0.22, swirlSign: -1 },
      { role: "vortex",   x: 0.50, y: 0.24, vx:  0.19, vy:  0.04, swirlSign:  1 },
      { role: "vortex",   x: 0.50, y: 0.76, vx: -0.19, vy: -0.04, swirlSign: -1 },
    ],
  },
  "coral-abissal": {
    id: "coral-abissal",
    name: "03 · CORAL ABISSAL",
    basePreset: "presets/bl1.json",
    behavior: "flock-evade",
    colors: ["#72e8ff"],
    bgColor: "#030710",
    initMode: "ring",
    defaults: { speed: 0.88, attract: 6.8, repel: 10.5, swirl: 2.6, radius: 0.28, agility: 1.25, brush: 0.55, decay: 0.935 },
    brushMode: "ring",
    agents: [
      { role: "prey",     x: 0.30, y: 0.38, vx:  0.14, vy:  0.10, swirlSign:  1 },
      { role: "prey",     x: 0.36, y: 0.60, vx:  0.16, vy: -0.08, swirlSign:  1 },
      { role: "prey",     x: 0.68, y: 0.45, vx: -0.14, vy:  0.12, swirlSign: -1 },
      { role: "predator", x: 0.52, y: 0.52, vx: -0.10, vy: -0.11, swirlSign:  1 },
    ],
  },
  "no-vortices": {
    id: "no-vortices",
    name: "04 · NÓ DE VÓRTICES",
    basePreset: "presets/pb1.json",
    behavior: "binary-slingshot",
    colors: ["#ede2cc"],
    bgColor: "#070605",
    initMode: "ring",
    defaults: { speed: 1.1, attract: 5.5, repel: 5.8, swirl: 8.6, radius: 0.30, agility: 1.2, brush: 0.32, decay: 0.94 },
    brushMode: "paint",
    agents: [
      { role: "vortex",   x: 0.32, y: 0.35, vx:  0.16, vy: -0.12, swirlSign:  1 },
      { role: "vortex",   x: 0.68, y: 0.65, vx: -0.16, vy:  0.12, swirlSign: -1 },
      { role: "prey",     x: 0.66, y: 0.32, vx: -0.12, vy: -0.18, swirlSign:  1 },
      { role: "predator", x: 0.34, y: 0.68, vx:  0.12, vy:  0.18, swirlSign: -1 },
    ],
  },
  "pulso-predador": {
    id: "pulso-predador",
    name: "05 · PULSO PREDADOR",
    basePreset: "presets/rd1.json",
    behavior: "breathing-alpha",
    colors: ["#ff4b3a"],
    bgColor: "#080304",
    initMode: "scatter",
    defaults: { speed: 1.0, attract: 8.8, repel: 11.0, swirl: 3.8, radius: 0.31, agility: 1.4, brush: 0.65, decay: 0.92 },
    brushMode: "ring",
    agents: [
      { role: "alpha",    x: 0.50, y: 0.50, vx:  0.09, vy:  0.07, swirlSign:  1 },
      { role: "prey",     x: 0.22, y: 0.28, vx:  0.20, vy:  0.08, swirlSign:  1 },
      { role: "prey",     x: 0.78, y: 0.30, vx: -0.14, vy:  0.18, swirlSign: -1 },
      { role: "prey",     x: 0.50, y: 0.80, vx:  0.18, vy: -0.12, swirlSign:  1 },
    ],
  },
  "labirinto-fugitivo": {
    id: "labirinto-fugitivo",
    name: "06 · LABIRINTO FUGITIVO",
    basePreset: "presets/gr1.json",
    behavior: "carver-builder",
    colors: ["#e8e5dc"],
    bgColor: "#060608",
    initMode: "scatter",
    defaults: { speed: 0.95, attract: 7.2, repel: 9.6, swirl: 1.8, radius: 0.21, agility: 1.55, brush: 0.72, decay: 0.945 },
    brushMode: "erase",
    agents: [
      { role: "predator", x: 0.24, y: 0.26, vx:  0.19, vy:  0.14, swirlSign:  1 },
      { role: "predator", x: 0.76, y: 0.74, vx: -0.18, vy: -0.15, swirlSign: -1 },
      { role: "prey",     x: 0.72, y: 0.28, vx: -0.16, vy:  0.16, swirlSign:  1 },
      { role: "prey",     x: 0.28, y: 0.72, vx:  0.16, vy: -0.16, swirlSign: -1 },
    ],
  },
  "enxame-territorial": {
    id: "enxame-territorial",
    name: "07 · ENXAME TERRITORIAL",
    basePreset: "presets/sl1.json",
    behavior: "role-swap",
    colors: ["#5a9cff", "#dfb06a"],
    bgColor: "#04060b",
    initMode: "twoClusters",
    defaults: { speed: 1.12, attract: 7.8, repel: 8.8, swirl: 4.2, radius: 0.25, agility: 1.45, brush: 0.45, decay: 0.928 },
    brushMode: "paint",
    agents: [
      { role: "prey",     x: 0.25, y: 0.50, vx:  0.15, vy:  0.16, swirlSign:  1 },
      { role: "prey",     x: 0.42, y: 0.25, vx:  0.18, vy: -0.10, swirlSign: -1 },
      { role: "predator", x: 0.75, y: 0.50, vx: -0.15, vy: -0.16, swirlSign:  1 },
      { role: "predator", x: 0.58, y: 0.75, vx: -0.18, vy:  0.10, swirlSign: -1 },
    ],
  },
  "danca-lissajous": {
    id: "danca-lissajous",
    name: "08 · DANÇA LISSAJOUS",
    basePreset: "presets/bl1.json",
    behavior: "harmonic-evade",
    colors: ["#dce8ff"],
    bgColor: "#040712",
    initMode: "ring",
    defaults: { speed: 0.92, attract: 6.4, repel: 6.2, swirl: 6.0, radius: 0.26, agility: 1.1, brush: 0.38, decay: 0.94 },
    brushMode: "paint",
    agents: [
      { role: "prey",     x: 0.30, y: 0.50, vx:  0.14, vy:  0.18, swirlSign:  1, freqX: 1.0, freqY: 1.5, phase: 0.0 },
      { role: "prey",     x: 0.70, y: 0.50, vx: -0.14, vy: -0.18, swirlSign: -1, freqX: 1.5, freqY: 1.0, phase: 1.8 },
      { role: "predator", x: 0.50, y: 0.25, vx:  0.18, vy:  0.08, swirlSign:  1, freqX: 0.8, freqY: 1.3, phase: 3.1 },
      { role: "vortex",   x: 0.50, y: 0.75, vx: -0.18, vy: -0.08, swirlSign: -1, freqX: 1.2, freqY: 0.7, phase: 4.5 },
    ],
  },
  "ruptura-gravitacional": {
    id: "ruptura-gravitacional",
    name: "09 · RUPTURA GRAVITACIONAL",
    basePreset: "presets/rd1.json",
    behavior: "predator-prey",
    colors: ["#f5e6e0"],
    bgColor: "#070305",
    initMode: "scatter",
    defaults: { speed: 1.25, attract: 9.8, repel: 12.2, swirl: 6.5, radius: 0.32, agility: 1.6, brush: 0.62, decay: 0.915 },
    brushMode: "erase",
    agents: [
      { role: "predator", x: 0.22, y: 0.50, vx:  0.22, vy:  0.11, swirlSign:  1 },
      { role: "predator", x: 0.78, y: 0.50, vx: -0.22, vy: -0.11, swirlSign: -1 },
      { role: "prey",     x: 0.50, y: 0.24, vx:  0.18, vy:  0.19, swirlSign:  1 },
      { role: "prey",     x: 0.50, y: 0.76, vx: -0.18, vy: -0.19, swirlSign: -1 },
    ],
  },
  "simbiose-dual": {
    id: "simbiose-dual",
    name: "10 · SIMBIOSE DUAL",
    basePreset: "presets/pb1.json",
    behavior: "binary-slingshot",
    colors: ["#d8c8ff"],
    bgColor: "#06040b",
    initMode: "twoClusters",
    defaults: { speed: 0.78, attract: 6.0, repel: 5.2, swirl: 5.2, radius: 0.30, agility: 0.95, brush: 0.35, decay: 0.952 },
    brushMode: "paint",
    agents: [
      { role: "prey",     x: 0.36, y: 0.38, vx:  0.12, vy:  0.10, swirlSign:  1 },
      { role: "prey",     x: 0.64, y: 0.62, vx: -0.12, vy: -0.10, swirlSign: -1 },
      { role: "predator", x: 0.64, y: 0.38, vx: -0.10, vy:  0.12, swirlSign:  1 },
      { role: "predator", x: 0.36, y: 0.62, vx:  0.10, vy: -0.12, swirlSign: -1 },
    ],
  },
}

export const PHYSARUM_V2_LIST = Object.values(PHYSARUM_V2_PROFILES)

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v))
}

export function createPhysarumAutoAgents(signalBus) {
  let active = false
  let profile = null
  let agents = []
  let simTime = 0
  let roleFlipped = false
  let lastRoleFlipAt = 0
  let paramGetters = null

  function declareParamsFor(prof) {
    const d = (prof && prof.defaults) || {}
    const declareFn =
      signalBus && typeof signalBus.param === "function"
        ? signalBus.param
        : signalBus && typeof signalBus.declareSceneParam === "function"
          ? signalBus.declareSceneParam
          : null
    const p = (name, label, min, max, value, step) =>
      declareFn
        ? declareFn(name, { label, min, max, value, step })
        : () => value

    paramGetters = {
      speed:   p("speed",   "Velocidade Agentes",  0.1,  3.0,  d.speed   ?? 1.0,  0.05),
      attract: p("attract", "Força Atração",       0.0, 14.0,  d.attract ?? 7.5,  0.1),
      repel:   p("repel",   "Força Repulsão",      0.0, 14.0,  d.repel   ?? 8.5,  0.1),
      swirl:   p("swirl",   "Vórtice / Giro",    -10.0, 10.0,  d.swirl   ?? 3.5,  0.1),
      radius:  p("radius",  "Raio de Influência",  0.08, 0.48, d.radius  ?? 0.25, 0.01),
      agility: p("agility", "Perseguição / Fuga",  0.2,  3.0,  d.agility ?? 1.3,  0.05),
      brush:   p("brush",   "Pincel Feromônio",    0.0,  1.5,  d.brush   ?? 0.45, 0.02),
      decay:   p("decay",   "Persistência Rastro", 0.84, 0.985,d.decay   ?? 0.93, 0.002),
    }
  }

  function activate(profileOrId) {
    const prof =
      typeof profileOrId === "string"
        ? PHYSARUM_V2_PROFILES[profileOrId]
        : profileOrId && typeof profileOrId === "object"
          ? (PHYSARUM_V2_PROFILES[profileOrId.id] || profileOrId)
          : null
    if (!prof) {
      deactivate()
      return null
    }
    profile = prof
    active = true
    simTime = 0
    roleFlipped = false
    lastRoleFlipAt = 0
    agents = (prof.agents || []).slice(0, 4).map((a, idx) => ({
      role: a.role || (idx < 2 ? "prey" : "predator"),
      x: typeof a.x === "number" ? a.x : 0.25 + idx * 0.16,
      y: typeof a.y === "number" ? a.y : 0.3 + (idx % 2) * 0.4,
      vx: typeof a.vx === "number" ? a.vx : 0.14 * (idx % 2 ? -1 : 1),
      vy: typeof a.vy === "number" ? a.vy : 0.12 * (idx < 2 ? 1 : -1),
      swirlSign: a.swirlSign || (idx % 2 ? -1 : 1),
      freqX: a.freqX || 1.0,
      freqY: a.freqY || 1.3,
      phase: a.phase || idx * 1.57,
    }))
    declareParamsFor(prof)
    return prof
  }

  function deactivate(physarumApi = null) {
    active = false
    profile = null
    agents = []
    paramGetters = null
    if (physarumApi) {
      if (typeof physarumApi.setTouchForces === "function") physarumApi.setTouchForces([])
      if (typeof physarumApi.clearTouchBrush === "function") physarumApi.clearTouchBrush()
    }
  }

  function effectiveRole(a) {
    if (!roleFlipped) return a.role
    if (a.role === "prey") return "predator"
    if (a.role === "predator") return "prey"
    return a.role
  }

  function tick(dtSec, trailW, trailH, physarumApi) {
    if (!active || !profile || !agents.length || !physarumApi) return
    const dt = clamp(dtSec || 1 / 60, 0.001, 0.05)
    const speed = paramGetters ? paramGetters.speed() : 1.0
    const attract = paramGetters ? paramGetters.attract() : 7.5
    const repel = paramGetters ? paramGetters.repel() : 8.5
    const swirl = paramGetters ? paramGetters.swirl() : 3.5
    const radiusNorm = paramGetters ? paramGetters.radius() : 0.25
    const agility = paramGetters ? paramGetters.agility() : 1.3
    const brushAmt = paramGetters ? paramGetters.brush() : 0.45
    const decayVal = paramGetters ? paramGetters.decay() : 0.93

    simTime += dt * speed

    // Territorial role swap every ~7.5 seconds of simTime
    if (profile.behavior === "role-swap" && simTime - lastRoleFlipAt > 7.5) {
      roleFlipped = !roleFlipped
      lastRoleFlipAt = simTime
    }

    const maxV = 0.42 * speed
    const steerGain = 1.45 * agility
    const margin = 0.11

    // 1) Update autonomous steering velocities (chase / evade / slingshot / harmonic)
    for (let i = 0; i < agents.length; i++) {
      const a = agents[i]
      const role = effectiveRole(a)
      let ax = 0
      let ay = 0

      if (profile.behavior === "harmonic-evade") {
        // Lissajous attractor target + mutual evasion when crossing closely
        const tx = 0.5 + 0.34 * Math.sin(simTime * a.freqX + a.phase)
        const ty = 0.5 + 0.32 * Math.cos(simTime * a.freqY + a.phase * 0.7)
        ax += (tx - a.x) * 3.8 * agility
        ay += (ty - a.y) * 3.8 * agility
        for (let j = 0; j < agents.length; j++) {
          if (i === j) continue
          const dx = a.x - agents[j].x
          const dy = a.y - agents[j].y
          const d = Math.hypot(dx, dy) + 1e-4
          if (d < 0.22) {
            const push = (0.22 - d) * 8.5 * agility
            ax += (dx / d) * push
            ay += (dy / d) * push
          }
        }
      } else {
        // Find nearest predator & nearest prey
        let nearPred = null
        let nearPredD = 9
        let nearPrey = null
        let nearPreyD = 9
        let flockCx = 0
        let flockCy = 0
        let flockN = 0

        for (let j = 0; j < agents.length; j++) {
          if (i === j) continue
          const b = agents[j]
          const bRole = effectiveRole(b)
          const dx = b.x - a.x
          const dy = b.y - a.y
          const d = Math.hypot(dx, dy) + 1e-4

          if (bRole === "predator" || bRole === "alpha") {
            if (d < nearPredD) { nearPredD = d; nearPred = { b, dx, dy, d } }
          } else if (bRole === "prey") {
            if (d < nearPreyD) { nearPreyD = d; nearPrey = { b, dx, dy, d } }
            flockCx += b.x; flockCy += b.y; flockN++
          }

          // Universal short-range personal-space separation so agents dance & sling instead of stacking
          if (d < 0.14) {
            const sep = (0.14 - d) * 14.0
            ax -= (dx / d) * sep
            ay -= (dy / d) * sep
          }
        }

        if (role === "predator") {
          // Chase nearest prey with lead prediction!
          if (nearPrey) {
            const leadX = nearPrey.b.x + nearPrey.b.vx * 0.35 - a.x
            const leadY = nearPrey.b.y + nearPrey.b.vy * 0.35 - a.y
            const ld = Math.hypot(leadX, leadY) + 1e-4
            ax += (leadX / ld) * steerGain * 1.18
            ay += (leadY / ld) * steerGain * 1.18
          }
        } else if (role === "prey") {
          // Evade nearest predator with lateral dodge (prevents linear corner trapping!)
          if (nearPred && nearPredD < 0.58) {
            const urg = clamp((0.58 - nearPredD) / 0.58, 0.15, 1.4)
            const nx = -nearPred.dx / nearPred.d
            const ny = -nearPred.dy / nearPred.d
            const lat = a.swirlSign * 0.55
            ax += (nx - ny * lat) * steerGain * (1.25 + urg * 1.4)
            ay += (ny + nx * lat) * steerGain * (1.25 + urg * 1.4)
          }
          // Gentle flock cohesion on flock-evade profile
          if (profile.behavior === "flock-evade" && flockN > 0) {
            ax += (flockCx / flockN - a.x) * 1.3
            ay += (flockCy / flockN - a.y) * 1.3
          }
          // Organic curved drift so prey keeps carving graceful arcs even far from predators
          ax += Math.cos(simTime * 1.35 + i * 2.1) * 0.45
          ay += Math.sin(simTime * 1.12 + i * 1.7) * 0.45
        } else if (role === "alpha") {
          // Slow majestic wandering around center
          const tx = 0.5 + 0.22 * Math.sin(simTime * 0.65)
          const ty = 0.5 + 0.20 * Math.cos(simTime * 0.52)
          ax += (tx - a.x) * 2.2
          ay += (ty - a.y) * 2.2
        } else {
          // Binary / orbital vortex partner
          const cx = 0.5 - a.x
          const cy = 0.5 - a.y
          const cd = Math.hypot(cx, cy) + 1e-4
          // Pull to orbit band ~0.26 from center + tangential sling
          const radialErr = cd - 0.26
          ax += (cx / cd) * radialErr * 3.4 - (cy / cd) * a.swirlSign * 1.25
          ay += (cy / cd) * radialErr * 3.4 + (cx / cd) * a.swirlSign * 1.25
        }
      }

      // Soft boundary steering so agents bounce gracefully inside the frame
      if (a.x < margin) ax += (margin - a.x) * 18.0
      if (a.x > 1 - margin) ax -= (a.x - (1 - margin)) * 18.0
      if (a.y < margin) ay += (margin - a.y) * 18.0
      if (a.y > 1 - margin) ay -= (a.y - (1 - margin)) * 18.0

      a.vx += ax * dt
      a.vy += ay * dt
      const spd = Math.hypot(a.vx, a.vy) + 1e-5
      const minV = 0.10 * speed
      if (spd > maxV) {
        a.vx = (a.vx / spd) * maxV
        a.vy = (a.vy / spd) * maxV
      } else if (spd < minV) {
        a.vx = (a.vx / spd) * minV
        a.vy = (a.vy / spd) * minV
      }
      a.x = clamp(a.x + a.vx * dt, 0.04, 0.96)
      a.y = clamp(a.y + a.vy * dt, 0.04, 0.96)
    }

    // 2) Convert autonomous agents into GPU Physarum force emitters (up to 4)
    const maxDim = Math.max(trailW || 1280, trailH || 704)
    const radiusPx = maxDim * radiusNorm
    const breathPhase = Math.sin(simTime * 1.45)

    const forces = agents.map((a) => {
      const role = effectiveRole(a)
      let radial = 0
      let sw = swirl * a.swirlSign
      let rPx = radiusPx
      let boost = 0.75 + speed * 0.65

      if (role === "prey") {
        radial = attract
        sw = swirl * 0.55 * a.swirlSign
      } else if (role === "predator") {
        radial = -repel
        sw = swirl * 0.85 * a.swirlSign
        boost = 1.25 + speed * 0.95
      } else if (role === "alpha") {
        // Pulsing inhale (attract) <-> exhale shockwave (repel)
        radial = breathPhase >= 0 ? attract * breathPhase * 1.25 : -repel * (-breathPhase) * 1.35
        rPx = radiusPx * (0.85 + 0.35 * Math.abs(breathPhase))
        boost = 1.1 + Math.abs(breathPhase) * 1.4
      } else {
        // Vortex agent: mild oscillating radial + dominant vortex swirl
        radial = (attract - repel) * 0.28 * Math.sin(simTime * 0.9 + a.phase)
        sw = swirl * 1.35 * a.swirlSign
      }

      return {
        px: a.x * (trailW || 1280),
        py: a.y * (trailH || 704),
        radial,
        swirl: sw,
        radius: rPx,
        speedBoost: boost,
      }
    })

    physarumApi.setTouchForces(forces)

    // 3) Drive GPU pheromone trail brush / void carver from lead autonomous agent
    if (brushAmt > 0.01 && typeof physarumApi.setTouchBrush === "function") {
      const aspect = (trailW || 1280) / Math.max(1, trailH || 704)
      const lead =
        profile.brushMode === "erase"
          ? (agents.find(x => effectiveRole(x) === "predator") || agents[0])
          : profile.brushMode === "ring"
            ? (agents.find(x => effectiveRole(x) === "alpha" || effectiveRole(x) === "predator") || agents[0])
            : (agents.find(x => effectiveRole(x) === "prey") || agents[0])

      if (profile.brushMode === "erase") {
        physarumApi.setTouchBrush({
          u: lead.x,
          v: lead.y,
          radiusUv: 0.045 + radiusNorm * 0.14,
          intensity: 0,
          ringWidthUv: 0,
          eraseStrength: clamp(brushAmt * 0.45, 0, 0.85),
          aspect,
          mask: [1, 1, 1, 1],
        })
      } else if (profile.brushMode === "ring") {
        const ringR = 0.05 + ((simTime * 0.22) % 1) * (radiusNorm * 0.85)
        physarumApi.setTouchBrush({
          u: lead.x,
          v: lead.y,
          radiusUv: ringR,
          intensity: brushAmt * 0.22,
          ringWidthUv: 0.016,
          eraseStrength: 0,
          aspect,
          mask: [1, 1, 1, 1],
        })
      } else {
        physarumApi.setTouchBrush({
          u: lead.x,
          v: lead.y,
          radiusUv: 0.032 + radiusNorm * 0.09,
          intensity: brushAmt * 0.24,
          ringWidthUv: 0,
          eraseStrength: 0,
          aspect,
          mask: [1, 1, 1, 1],
        })
      }
    } else if (typeof physarumApi.clearTouchBrush === "function") {
      physarumApi.clearTouchBrush()
    }

    // 4) Sync live decay slider smoothly into diffusion shader
    if (typeof physarumApi.setDecay === "function") {
      physarumApi.setDecay(decayVal)
    }
  }

  return {
    get active() { return active },
    get profileId() { return profile ? profile.id : "" },
    get agents() { return agents },
    activate,
    deactivate,
    tick,
  }
}
