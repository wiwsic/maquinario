// ═══════════════════════════════════════════════════════════════════════════
// packages/engine/src/core/deriva-persona-engine.js
//
// Motor Procedural Biomecânico de Persona / Esqueleto Humano para DERIVA v2.0:
//   - Topologia anatômica inspirada no MediaPipe Pose (17 articulações
//     principais + 2.5D depth foreshortening durante giros suaves).
//   - Cinemática Inversa Analítica de 2 Ossos (2-Bone IK) para pernas e braços:
//       • Fase de apoio (stance): pé plantado no plano do chão sem deslizar.
//       • Fase de balanço (swing): elevação de calcanhar, flexão de joelho e
//         aterrissagem orgânica com variação natural por passo.
//       • Balanço de quadril (bob 2×), inclinação de tronco e contra-balanço
//         de braços com atraso de cotovelo/punho.
//   - Ciclo de vida autônomo orgânico:
//       waiting → emerging (construção gradual osso por osso!) → walking
//       (caminhando de um lado ao outro, girando suavemente e pausando em
//       respiração idle) → dissolving → respawn aleatório (opcional).
//   - 3 Estilos de Máscara:
//       • `skeleton`   — Esqueleto Vetorial ML (ossos + articulações/nós)
//       • `silhouette` — Silhueta Humana Anatômica (cápsulas preenchidas)
//       • `hybrid`     — Silhueta + Esqueleto de alto contraste nas bordas
// ═══════════════════════════════════════════════════════════════════════════

export const PERSONA_STYLES = [
  { id: "hybrid",     label: "Híbrido (Corpo + ML)", desc: "Silhueta anatômica + esqueleto ML de alta intensidade." },
  { id: "skeleton",   label: "Esqueleto ML",         desc: "Ossos articulados e nós luminosos (estilo MediaPipe Pose)." },
  { id: "silhouette", label: "Silhueta Humana",      desc: "Figura humana sólida em cápsulas articuladas." },
]

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v
}

function lerp(a, b, t) {
  return a + (b - a) * t
}

function smoothstep(e0, e1, x) {
  const t = clamp((x - e0) / Math.max(0.0001, e1 - e0), 0, 1)
  return t * t * (3 - 2 * t)
}

/**
 * Analytic 2-Bone Inverse Kinematics in 2D.
 * Computes the intermediate joint (knee or elbow) given root (hip/shoulder),
 * target (ankle/wrist), limb lengths L1 & L2, and bendSign (+1 or -1).
 */
export function solve2BoneIK(rx, ry, tx, ty, L1, L2, bendSign = 1) {
  const dx = tx - rx
  const dy = ty - ry
  const rawDist = Math.hypot(dx, dy)
  const maxReach = (L1 + L2) * 0.992
  const minReach = Math.abs(L1 - L2) + 0.002
  const d = clamp(rawDist, minReach, maxReach)

  const ux = rawDist > 1e-5 ? dx / rawDist : 0
  const uy = rawDist > 1e-5 ? dy / rawDist : 1

  // Law of cosines for distance along root->target axis
  const a = (L1 * L1 - L2 * L2 + d * d) / (2 * d)
  const hSq = Math.max(0, L1 * L1 - a * a)
  const h = Math.sqrt(hSq)

  // Perpendicular vector
  const px = -uy * bendSign
  const py = ux * bendSign

  const jx = rx + ux * a + px * h
  const jy = ry + uy * a + py * h

  // Clamped end effector
  const ex = rx + ux * d
  const ey = ry + uy * d

  return { jx, jy, ex, ey }
}

function randRange(lo, hi, rng = Math.random) {
  return lo + rng() * (hi - lo)
}

function createPersonaAgent(slotIndex = 0, immediate = false, rng = Math.random) {
  const fromLeft = rng() < 0.5
  const dir = fromLeft ? 1 : -1
  // Depth layer (0.72..1.16) gives natural scale & ground-line variation
  const depthScale = slotIndex === 0 ? randRange(0.92, 1.08, rng) : randRange(0.74, 1.12, rng)
  const startX = immediate
    ? randRange(0.24, 0.76, rng)
    : (fromLeft ? randRange(0.14, 0.36, rng) : randRange(0.64, 0.86, rng))
  const targetX = dir > 0 ? randRange(0.64, 0.88, rng) : randRange(0.12, 0.36, rng)

  return {
    id: `p-${slotIndex}-${Math.floor(rng() * 1e6).toString(36)}`,
    slotIndex,
    state: immediate ? "emerging" : (slotIndex === 0 ? "emerging" : "waiting"),
    waitTimer: immediate ? 0 : (slotIndex === 0 ? 0.15 : randRange(1.2, 4.2, rng)),
    buildProgress: immediate ? 0.42 : 0, // 0..1 gradual bone-by-bone materialization (starts visible immediately!)
    buildDuration: randRange(1.1, 1.8, rng),
    dissolveDuration: randRange(1.4, 2.4, rng),
    x: startX,              // normalized horizontal position [0..1]
    groundY: clamp(0.84 - (1.0 - depthScale) * 0.22 + randRange(-0.04, 0.04, rng), 0.68, 0.90),
    depthScale,
    dir,                    // +1 right, -1 left
    facing: dir,            // smoothly interpolated [-1..+1] for 2.5D shoulder/hip turn
    targetX,
    walkSpeed: randRange(0.085, 0.135, rng),  // normalized canvas width / sec
    gaitPhase: rng() * Math.PI * 2,           // radians
    cadenceMul: randRange(0.88, 1.15, rng),
    strideLen: randRange(0.26, 0.33, rng),    // relative to body height
    armSwing: randRange(0.85, 1.20, rng),
    idleTimer: 0,
    walksRemaining: Math.floor(randRange(2, 5, rng)),
    noiseSeed: rng() * 100,
    breathPhase: rng() * Math.PI * 2,
    headLook: 0,
    speedBlend: 0,          // 0=standing still, 1=full walk stride (smooth transition!)
  }
}

/**
 * Evaluates full 2.5D anatomical skeleton joints in normalized canvas coordinates
 * (x in [0..1], y in [0..1] top-down) for a Persona agent.
 */
export function evaluatePersonaPose(p, bodyHeightNorm = 0.44, aspect = 16 / 9) {
  const H = bodyHeightNorm * p.depthScale
  const xScale = 1 / Math.max(0.5, aspect) // convert height units to X normalized units

  const f = p.facing // -1..+1 (profile orientation)
  const absF = Math.abs(f)
  const bendDir = f >= 0 ? 1 : -1

  // Proportions (canonical human 7.5-head ratio)
  const thighL = H * 0.245
  const shinL  = H * 0.235
  const torsoL = H * 0.295
  const neckL  = H * 0.055
  const headR  = H * 0.068
  const upperArmL = H * 0.165
  const foreArmL  = H * 0.155
  const footLen   = H * 0.088

  const walkAmt = p.speedBlend
  const phase = p.gaitPhase
  const breath = Math.sin(p.breathPhase) * H * 0.006

  // Double-frequency vertical pelvis bob + subtle sway
  const bob = (-Math.abs(Math.sin(phase)) * 0.022 + 0.011) * H * walkAmt
  const lean = f * 0.032 * H * walkAmt

  const hipBaseY = p.groundY - (thighL + shinL) * 0.945 + bob
  const pelvisX = p.x
  const pelvisY = hipBaseY

  // 2.5D foreshortened hip & shoulder half-width (widest when facing front f≈0, narrowest in profile |f|≈1)
  const frontFactor = Math.sqrt(Math.max(0.08, 1 - absF * absF * 0.82))
  const hipHalfW = H * 0.072 * frontFactor * xScale
  const shHalfW  = H * 0.118 * frontFactor * xScale

  // Pelvis twist in depth
  const hipTwist = Math.sin(phase) * 0.016 * H * walkAmt * xScale
  const lHipX = pelvisX - hipHalfW + hipTwist
  const rHipX = pelvisX + hipHalfW - hipTwist
  const lHipY = pelvisY + Math.sin(phase) * H * 0.007 * walkAmt
  const rHipY = pelvisY - Math.sin(phase) * H * 0.007 * walkAmt

  const spineX = pelvisX + lean * 0.45 * xScale
  const spineY = pelvisY - torsoL * 0.52 + breath * 0.5
  const chestX = pelvisX + lean * xScale
  const chestY = pelvisY - torsoL + breath
  const neckX  = chestX + f * 0.006 * H * xScale
  const neckY  = chestY - neckL
  const headX  = neckX + (f * 0.012 + p.headLook * 0.018) * H * xScale
  const headY  = neckY - headR * 0.95

  // Counter-rotating shoulders
  const shTwist = -Math.sin(phase) * 0.024 * H * walkAmt * xScale
  const lShX = chestX - shHalfW + shTwist
  const rShX = chestX + shHalfW - shTwist
  const lShY = chestY + H * 0.012 - Math.sin(phase) * H * 0.008 * walkAmt
  const rShY = chestY + H * 0.012 + Math.sin(phase) * H * 0.008 * walkAmt

  // ── Biomechanical Foot Trajectory (Stance + Swing) + 2-Bone IK ───────────
  function computeLeg(hipX, hipY, legPhase) {
    // Normalize phase to [0, 1)
    const u = ((legPhase / (Math.PI * 2)) % 1 + 1) % 1
    const stride = H * p.strideLen * walkAmt
    const liftH = H * 0.082 * walkAmt
    let footOffsetH = 0 // horizontal in height units (along facing dir)
    let footLift = 0
    let toePitch = 0

    if (u < 0.54) {
      // Stance phase: foot planted flat on ground, moving backward smoothly +0.5 -> -0.5
      const s = u / 0.54
      footOffsetH = lerp(0.5, -0.5, s) * stride
      footLift = 0
      // Slight heel-off right at toe-off (s > 0.8)
      toePitch = s > 0.78 ? smoothstep(0.78, 1.0, s) * 0.45 : 0
    } else {
      // Swing phase: foot lifts in arc and reaches forward -0.5 -> +0.5
      const s = (u - 0.54) / 0.46
      const ease = 0.5 - 0.5 * Math.cos(s * Math.PI)
      footOffsetH = lerp(-0.5, 0.5, ease) * stride
      footLift = Math.sin(s * Math.PI) * liftH
      toePitch = (1 - s) * 0.35 - s * 0.15
    }

    // Idle relaxed stance offset
    const idleSpread = (legPhase === phase ? -0.032 : 0.032) * H * (1 - walkAmt)
    const ankleX = hipX + (f * footOffsetH + idleSpread) * xScale
    const ankleY = p.groundY - footLift - H * 0.018

    // Solve 2-Bone IK in uniform metric space (convert X diff by aspect)
    const ik = solve2BoneIK(
      0,
      hipY,
      (ankleX - hipX) / xScale,
      ankleY,
      thighL,
      shinL,
      -bendDir // knee bends forward in walking direction
    )
    const kneeX = hipX + ik.jx * xScale
    const kneeY = ik.jy
    const endAnkleX = hipX + ik.ex * xScale
    const endAnkleY = ik.ey

    const toeX = endAnkleX + f * footLen * Math.cos(toePitch) * xScale
    const toeY = Math.min(p.groundY, endAnkleY + footLen * Math.sin(toePitch) * 0.6 + H * 0.016)
    return { kneeX, kneeY, ankleX: endAnkleX, ankleY: endAnkleY, toeX, toeY }
  }

  const lLeg = computeLeg(lHipX, lHipY, phase)
  const rLeg = computeLeg(rHipX, rHipY, phase + Math.PI)

  // ── Counter-Swinging Arms + 2-Bone IK ────────────────────────────────────
  function computeArm(shX, shY, armPhase, sideSign) {
    const swing = Math.sin(armPhase) * p.armSwing * walkAmt
    const idleGesture = Math.sin(p.breathPhase * 0.7 + sideSign * 1.4 + p.noiseSeed) * 0.035 * (1 - walkAmt)
    const reachX = (f * (swing * 0.175 + 0.015 * walkAmt) + sideSign * (0.045 * frontFactor + idleGesture)) * H
    const reachY = (upperArmL + foreArmL) * (0.89 - Math.abs(swing) * 0.09 - (swing > 0 ? 0.05 * swing : 0))

    const ik = solve2BoneIK(
      0,
      shY,
      reachX,
      shY + reachY,
      upperArmL,
      foreArmL,
      bendDir // elbow bends backward (anatomically opposite to knee!)
    )
    return {
      elbowX: shX + ik.jx * xScale,
      elbowY: ik.jy,
      wristX: shX + ik.ex * xScale,
      wristY: ik.ey,
    }
  }

  // Left arm swings opposite to left leg (+PI)
  const lArm = computeArm(lShX, lShY, phase + Math.PI, -1)
  const rArm = computeArm(rShX, rShY, phase, 1)

  return {
    H,
    headR,
    xScale,
    pelvis: { x: pelvisX, y: pelvisY },
    spine:  { x: spineX,  y: spineY },
    chest:  { x: chestX,  y: chestY },
    neck:   { x: neckX,   y: neckY },
    head:   { x: headX,   y: headY },
    lHip:   { x: lHipX,   y: lHipY },
    rHip:   { x: rHipX,   y: rHipY },
    lKnee:  { x: lLeg.kneeX,  y: lLeg.kneeY },
    rKnee:  { x: rLeg.kneeX,  y: rLeg.kneeY },
    lAnkle: { x: lLeg.ankleX, y: lLeg.ankleY },
    rAnkle: { x: rLeg.ankleX, y: rLeg.ankleY },
    lToe:   { x: lLeg.toeX,   y: lLeg.toeY },
    rToe:   { x: rLeg.toeX,   y: rLeg.toeY },
    lSh:    { x: lShX,    y: lShY },
    rSh:    { x: rShX,    y: rShY },
    lElbow: { x: lArm.elbowX, y: lArm.elbowY },
    rElbow: { x: rArm.elbowX, y: rArm.elbowY },
    lWrist: { x: lArm.wristX, y: lArm.wristY },
    rWrist: { x: rArm.wristX, y: rArm.wristY },
  }
}

export function createDerivaPersonaEngine({ rng = Math.random } = {}) {
  let agents = [createPersonaAgent(0, true, rng)]
  let lastCount = 1

  function ensureCount(count) {
    const target = clamp(Math.round(Number(count) || 1), 1, 4)
    if (target === lastCount && agents.length === target) return
    lastCount = target
    while (agents.length < target) {
      agents.push(createPersonaAgent(agents.length, false, rng))
    }
    if (agents.length > target) {
      agents = agents.slice(0, target)
    }
  }

  function rebuildAll(count = lastCount) {
    const target = clamp(Math.round(Number(count) || lastCount || 1), 1, 4)
    lastCount = target
    agents = []
    for (let i = 0; i < target; i++) {
      agents.push(createPersonaAgent(i, i === 0, rng))
    }
  }

  function step(dtSec = 0.016, opts = {}) {
    const dt = clamp(Number(dtSec) || 0.016, 0.001, 0.08)
    const speedMul = clamp(Number(opts.speed ?? 1.0), 0.1, 3.0)
    const autoCycle = opts.autoCycle !== false
    const frozen = Boolean(opts.frozen)
    ensureCount(opts.count ?? 1)
    if (frozen) return

    for (let i = 0; i < agents.length; i++) {
      const p = agents[i]
      p.breathPhase += dt * (2.1 + (i % 2) * 0.35)

      if (p.state === "waiting") {
        p.waitTimer -= dt * Math.max(0.5, speedMul)
        if (p.waitTimer <= 0) {
          p.state = "emerging"
          p.buildProgress = 0
        }
        continue
      }

      if (p.state === "emerging") {
        p.buildProgress += (dt / p.buildDuration) * Math.max(0.4, speedMul)
        p.speedBlend = lerp(p.speedBlend, 0, Math.min(1, dt * 6))
        if (p.buildProgress >= 1) {
          p.buildProgress = 1
          p.state = "walking"
        }
        continue
      }

      if (p.state === "dissolving") {
        p.buildProgress -= (dt / p.dissolveDuration) * Math.max(0.4, speedMul)
        p.speedBlend = lerp(p.speedBlend, 0, Math.min(1, dt * 5))
        if (p.buildProgress <= 0) {
          agents[i] = createPersonaAgent(i, false, rng)
        }
        continue
      }

      if (p.state === "idle") {
        p.speedBlend = lerp(p.speedBlend, 0, Math.min(1, dt * 4.5))
        p.headLook = Math.sin(p.breathPhase * 0.9 + p.noiseSeed) * 0.8
        p.idleTimer -= dt
        if (p.idleTimer <= 0) {
          // Pick a new target on the opposite side or randomly across canvas
          const flip = p.x > 0.68 ? -1 : (p.x < 0.32 ? 1 : (rng() < 0.65 ? -p.dir : p.dir))
          p.dir = flip
          p.targetX = p.dir > 0
            ? clamp(p.x + randRange(0.26, 0.56, rng), 0.52, 0.88)
            : clamp(p.x - randRange(0.26, 0.56, rng), 0.12, 0.48)
          p.state = "walking"
        }
        continue
      }

      // ── state === "walking" ───────────────────────────────────────────────
      p.headLook = lerp(p.headLook, 0, Math.min(1, dt * 4))
      p.facing = lerp(p.facing, p.dir, Math.min(1, dt * 5.2))
      const aligned = Math.abs(p.facing - p.dir) < 0.38 ? 1 : 0.35
      p.speedBlend = lerp(p.speedBlend, aligned, Math.min(1, dt * 4.2))

      const effWalkSpd = p.walkSpeed * speedMul * p.depthScale * p.speedBlend
      p.x += p.dir * effWalkSpd * dt

      // Advance gait phase proportional to linear distance covered (ZERO foot sliding!)
      const strideMeters = Math.max(0.06, p.strideLen * 0.44 * p.depthScale * 0.56)
      p.gaitPhase += ((effWalkSpd * dt) / strideMeters) * Math.PI * 1.15 * p.cadenceMul

      const reachedTarget = (p.dir > 0 && p.x >= p.targetX) || (p.dir < 0 && p.x <= p.targetX)
      const hitEdge = p.x <= 0.10 || p.x >= 0.90
      if (reachedTarget || hitEdge) {
        p.x = clamp(p.x, 0.10, 0.90)
        p.walksRemaining -= 1
        if (autoCycle && p.walksRemaining <= 0) {
          p.state = "dissolving"
        } else if (rng() < 0.42) {
          p.state = "idle"
          p.idleTimer = randRange(1.0, 2.4, rng)
        } else {
          p.dir = -p.dir
          p.targetX = p.dir > 0 ? randRange(0.58, 0.88, rng) : randRange(0.12, 0.42, rng)
        }
      }
    }
  }

  function drawCapsule(ctx, x1, y1, x2, y2, r1, r2) {
    const dx = x2 - x1
    const dy = y2 - y1
    const len = Math.hypot(dx, dy)
    if (len < 0.5) {
      ctx.beginPath()
      ctx.arc(x1, y1, Math.max(r1, r2), 0, Math.PI * 2)
      ctx.fill()
      return
    }
    const nx = -dy / len
    const ny = dx / len
    // Smooth tapered body + solid rounded end caps (zero winding artifacts!)
    ctx.beginPath()
    ctx.moveTo(x1 + nx * r1, y1 + ny * r1)
    ctx.lineTo(x2 + nx * r2, y2 + ny * r2)
    ctx.lineTo(x2 - nx * r2, y2 - ny * r2)
    ctx.lineTo(x1 - nx * r1, y1 - ny * r1)
    ctx.closePath()
    ctx.fill()
    ctx.beginPath()
    ctx.arc(x1, y1, r1, 0, Math.PI * 2)
    ctx.arc(x2, y2, r2, 0, Math.PI * 2)
    ctx.fill()
  }

  function drawBone(ctx, a, b, prog, startT, endT, lineW, color) {
    const t = smoothstep(startT, endT, prog)
    if (t <= 0.01) return
    const ex = lerp(a.x, b.x, t)
    const ey = lerp(a.y, b.y, t)
    ctx.strokeStyle = color
    ctx.lineWidth = lineW
    ctx.beginPath()
    ctx.moveTo(a.x, a.y)
    ctx.lineTo(ex, ey)
    ctx.stroke()
  }

  function drawJoint(ctx, pt, prog, appearT, radius, color) {
    const t = smoothstep(appearT, appearT + 0.14, prog)
    if (t <= 0.01) return
    const pulse = t < 0.99 ? (1 + (1 - t) * 0.9) : 1
    ctx.fillStyle = color
    ctx.beginPath()
    ctx.arc(pt.x, pt.y, radius * t * pulse, 0, Math.PI * 2)
    ctx.fill()
  }

  /**
   * Renders all active personas onto a 2D canvas.
   * Channel color (`fillColor`, default `#ffffff`) allows rendering into either
   * white RGBA alpha (`uMaskTex`) OR red/green multi-mask channels (`uExtraMaskTex`)!
   */
  function drawToCanvas(ctx, W, H, opts = {}) {
    if (!ctx || !W || !H) return
    const style = opts.style || "hybrid"
    const scaleMul = clamp(Number(opts.scale ?? 1.0), 0.35, 1.85)
    const offsetX = Number(opts.offsetX || 0)
    const offsetY = Number(opts.offsetY || 0)
    const fillHex = opts.fillColor || "#ffffff"
    const clear = opts.clear !== false
    const aspect = W / Math.max(1, H)

    if (clear) ctx.clearRect(0, 0, W, H)

    ctx.save()
    ctx.lineCap = "round"
    ctx.lineJoin = "round"

    for (const p of agents) {
      if (p.state === "waiting" || p.buildProgress <= 0.01) continue
      const prog = p.buildProgress
      const pose = evaluatePersonaPose(p, 0.68 * scaleMul, aspect)

      const mapPt = (pt) => ({
        x: (pt.x + offsetX) * W,
        y: (pt.y + offsetY) * H,
      })

      const j = {
        pelvis: mapPt(pose.pelvis),
        spine:  mapPt(pose.spine),
        chest:  mapPt(pose.chest),
        neck:   mapPt(pose.neck),
        head:   mapPt(pose.head),
        lHip:   mapPt(pose.lHip),
        rHip:   mapPt(pose.rHip),
        lKnee:  mapPt(pose.lKnee),
        rKnee:  mapPt(pose.rKnee),
        lAnkle: mapPt(pose.lAnkle),
        rAnkle: mapPt(pose.rAnkle),
        lToe:   mapPt(pose.lToe),
        rToe:   mapPt(pose.rToe),
        lSh:    mapPt(pose.lSh),
        rSh:    mapPt(pose.rSh),
        lElbow: mapPt(pose.lElbow),
        rElbow: mapPt(pose.rElbow),
        lWrist: mapPt(pose.lWrist),
        rWrist: mapPt(pose.rWrist),
      }

      const unitPx = pose.H * H

      // ── 1. Anatomical Silhouette Layer (`silhouette` or `hybrid`) ────────
      if (style === "silhouette" || style === "hybrid") {
        const silAlpha = style === "hybrid" ? 0.62 : 1.0
        ctx.save()
        ctx.globalAlpha = silAlpha * smoothstep(0.08, 0.95, prog)
        ctx.fillStyle = fillHex

        // Torso & Pelvis tapered capsule
        if (prog > 0.12) {
          drawCapsule(ctx, j.pelvis.x, j.pelvis.y, j.chest.x, j.chest.y, unitPx * 0.056, unitPx * 0.068)
        }
        // Legs (thighs + shins + feet)
        if (prog > 0.28) {
          const legA = smoothstep(0.28, 0.56, prog)
          ctx.globalAlpha = silAlpha * legA
          drawCapsule(ctx, j.lHip.x, j.lHip.y, j.lKnee.x, j.lKnee.y, unitPx * 0.036, unitPx * 0.026)
          drawCapsule(ctx, j.lKnee.x, j.lKnee.y, j.lAnkle.x, j.lAnkle.y, unitPx * 0.025, unitPx * 0.017)
          drawCapsule(ctx, j.lAnkle.x, j.lAnkle.y, j.lToe.x, j.lToe.y, unitPx * 0.017, unitPx * 0.014)

          drawCapsule(ctx, j.rHip.x, j.rHip.y, j.rKnee.x, j.rKnee.y, unitPx * 0.036, unitPx * 0.026)
          drawCapsule(ctx, j.rKnee.x, j.rKnee.y, j.rAnkle.x, j.rAnkle.y, unitPx * 0.025, unitPx * 0.017)
          drawCapsule(ctx, j.rAnkle.x, j.rAnkle.y, j.rToe.x, j.rToe.y, unitPx * 0.017, unitPx * 0.014)
        }
        // Arms
        if (prog > 0.50) {
          const armA = smoothstep(0.50, 0.78, prog)
          ctx.globalAlpha = silAlpha * armA
          drawCapsule(ctx, j.lSh.x, j.lSh.y, j.lElbow.x, j.lElbow.y, unitPx * 0.024, unitPx * 0.019)
          drawCapsule(ctx, j.lElbow.x, j.lElbow.y, j.lWrist.x, j.lWrist.y, unitPx * 0.018, unitPx * 0.014)

          drawCapsule(ctx, j.rSh.x, j.rSh.y, j.rElbow.x, j.rElbow.y, unitPx * 0.024, unitPx * 0.019)
          drawCapsule(ctx, j.rElbow.x, j.rElbow.y, j.rWrist.x, j.rWrist.y, unitPx * 0.018, unitPx * 0.014)
        }
        // Neck & Head
        if (prog > 0.70) {
          const headA = smoothstep(0.70, 0.96, prog)
          ctx.globalAlpha = silAlpha * headA
          drawCapsule(ctx, j.chest.x, j.chest.y, j.neck.x, j.neck.y, unitPx * 0.024, unitPx * 0.021)
          ctx.beginPath()
          ctx.arc(j.head.x, j.head.y, Math.max(4, pose.headR * H), 0, Math.PI * 2)
          ctx.fill()
        }
        ctx.restore()
      }

      // ── 2. Articulated ML Skeleton Bones & Nodes (`skeleton` or `hybrid`) ─
      if (style === "skeleton" || style === "hybrid") {
        const boneW = Math.max(2.6, unitPx * (style === "skeleton" ? 0.032 : 0.025))
        const nodeR = Math.max(3.2, unitPx * (style === "skeleton" ? 0.034 : 0.027))

        // Stage 1 (0.00..0.25): Central Axis (Pelvis -> Spine -> Chest -> Hips/Shoulders)
        drawBone(ctx, j.pelvis, j.spine, prog, 0.00, 0.14, boneW * 1.15, fillHex)
        drawBone(ctx, j.spine,  j.chest, prog, 0.08, 0.22, boneW * 1.15, fillHex)
        drawBone(ctx, j.lHip,   j.rHip,  prog, 0.10, 0.24, boneW, fillHex)
        drawBone(ctx, j.lSh,    j.rSh,   prog, 0.14, 0.28, boneW, fillHex)

        // Stage 2 (0.20..0.55): Legs & Feet (IK articulated!)
        drawBone(ctx, j.lHip,   j.lKnee,  prog, 0.20, 0.36, boneW, fillHex)
        drawBone(ctx, j.lKnee,  j.lAnkle, prog, 0.32, 0.48, boneW * 0.9, fillHex)
        drawBone(ctx, j.lAnkle, j.lToe,   prog, 0.44, 0.56, boneW * 0.8, fillHex)

        drawBone(ctx, j.rHip,   j.rKnee,  prog, 0.23, 0.39, boneW, fillHex)
        drawBone(ctx, j.rKnee,  j.rAnkle, prog, 0.35, 0.51, boneW * 0.9, fillHex)
        drawBone(ctx, j.rAnkle, j.rToe,   prog, 0.47, 0.59, boneW * 0.8, fillHex)

        // Stage 3 (0.48..0.80): Arms & Wrists
        drawBone(ctx, j.lSh,    j.lElbow, prog, 0.48, 0.64, boneW * 0.9, fillHex)
        drawBone(ctx, j.lElbow, j.lWrist, prog, 0.60, 0.76, boneW * 0.8, fillHex)

        drawBone(ctx, j.rSh,    j.rElbow, prog, 0.51, 0.67, boneW * 0.9, fillHex)
        drawBone(ctx, j.rElbow, j.rWrist, prog, 0.63, 0.79, boneW * 0.8, fillHex)

        // Stage 4 (0.72..1.00): Neck & Head
        drawBone(ctx, j.chest, j.neck, prog, 0.70, 0.82, boneW * 0.95, fillHex)
        drawBone(ctx, j.neck,  j.head, prog, 0.76, 0.88, boneW * 0.85, fillHex)

        const headT = smoothstep(0.76, 0.98, prog)
        if (headT > 0.02) {
          ctx.strokeStyle = fillHex
          ctx.lineWidth = boneW * 1.05
          ctx.beginPath()
          ctx.arc(j.head.x, j.head.y, Math.max(4, pose.headR * H * headT), 0, Math.PI * 2)
          ctx.stroke()
        }

        // MediaPipe-style Joint Landmarks
        drawJoint(ctx, j.pelvis, prog, 0.00, nodeR * 1.1, fillHex)
        drawJoint(ctx, j.chest,  prog, 0.14, nodeR * 1.1, fillHex)
        drawJoint(ctx, j.lHip,   prog, 0.16, nodeR, fillHex)
        drawJoint(ctx, j.rHip,   prog, 0.16, nodeR, fillHex)
        drawJoint(ctx, j.lKnee,  prog, 0.34, nodeR, fillHex)
        drawJoint(ctx, j.rKnee,  prog, 0.37, nodeR, fillHex)
        drawJoint(ctx, j.lAnkle, prog, 0.46, nodeR * 0.9, fillHex)
        drawJoint(ctx, j.rAnkle, prog, 0.49, nodeR * 0.9, fillHex)
        drawJoint(ctx, j.lSh,    prog, 0.22, nodeR, fillHex)
        drawJoint(ctx, j.rSh,    prog, 0.22, nodeR, fillHex)
        drawJoint(ctx, j.lElbow, prog, 0.62, nodeR * 0.95, fillHex)
        drawJoint(ctx, j.rElbow, prog, 0.65, nodeR * 0.95, fillHex)
        drawJoint(ctx, j.lWrist, prog, 0.74, nodeR * 0.95, fillHex)
        drawJoint(ctx, j.rWrist, prog, 0.77, nodeR * 0.95, fillHex)
        drawJoint(ctx, j.head,   prog, 0.80, nodeR * 0.85, fillHex)
      }
    }

    ctx.restore()
  }

  function getSnapshot() {
    return agents.map((a) => ({
      id: a.id,
      state: a.state,
      x: Number(a.x.toFixed(3)),
      groundY: Number(a.groundY.toFixed(3)),
      dir: a.dir,
      buildProgress: Number(a.buildProgress.toFixed(2)),
    }))
  }

  return {
    step,
    drawToCanvas,
    rebuildAll,
    ensureCount,
    getSnapshot,
  }
}
