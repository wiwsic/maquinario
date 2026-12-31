// ═══════════════════════════════════════════════════════════════════════════
// packages/engine/src/core/deriva-persona-engine.js
//
// Motor Procedural Biomecânico de Corpos & Esqueletos para DERIVA v2.1:
//   - 6 Arquétipos Anatômicos (+ modo "auto" Misto):
//       • `human`     — Humano Clássico (17 articulações, IK 2-ossos)
//       • `longlimb`  — Alongado (membros longos tipo Giacometti, passada ampla)
//       • `quadruped` — Quadrúpede / Fera (coluna horizontal, 4 patas IK + cauda)
//       • `multiarm`  — Multi-Braços (4 a 6 braços articulados em fase defasada)
//       • `colossus`  — Colosso Brutalista (ombros massivos, passo pesado)
//       • `mutant`    — Mutante (proporções em morfose viva, membros extras,
//                        articulações invertíveis e anomalias orgânicas)
//   - Repertório de Movimentos (`autonomous` mistura tudo organicamente):
//       • `walk`  — Caminhada com apoio de solo sem deslizar
//       • `run`   — Corrida rápida com fase aérea e inclinação
//       • `jump`  — Agachamento preparatório → salto parabólico → aterrissagem
//       • `dance` — Gestual / espasmo / dança expressiva (pulsa com beat!)
//       • `idle`  — Pausa com respiração e giro de cabeça
//   - Interações entre Corpos (com 2–4 personas):
//       • Colisão / Rebote físico com desequilíbrio
//       • Acoplamento / Simbiose: dois corpos se aproximam, conectam mãos e
//         articulações por IK real e caminham/oscilam acoplados
//       • Contágio de Mutação ao contato
//   - 3 Estilos de Renderização de Máscara:
//       • `hybrid`     — Corpo + Esqueleto de alto contraste
//       • `skeleton`   — Esqueleto Vetorial (ossos + articulações)
//       • `silhouette` — Silhueta Anatômica Sólida
// ═══════════════════════════════════════════════════════════════════════════

export const PERSONA_STYLES = [
  { id: "hybrid",     label: "Híbrido",   desc: "Silhueta anatômica + esqueleto articulado de alto contraste." },
  { id: "skeleton",   label: "Esqueleto", desc: "Ossatura vetorial articulada com nós nas juntas." },
  { id: "silhouette", label: "Silhueta",  desc: "Figura sólida preenchida em cápsulas anatômicas." },
]

export const PERSONA_BODY_TYPES = [
  { id: "auto",      label: "Misto",       desc: "Cada corpo surge com um arquétipo diferente." },
  { id: "human",     label: "Humano",      desc: "Proporção bípede clássica (17 articulações)." },
  { id: "longlimb",  label: "Alongado",    desc: "Membros longos e estreitos, passadas amplas." },
  { id: "quadruped", label: "Quadrúpede",  desc: "Corpo horizontal com 4 patas IK e cauda." },
  { id: "multiarm",  label: "Multi-Braços",desc: "4 a 6 braços articulados varrendo o espaço." },
  { id: "colossus",  label: "Colosso",     desc: "Ombros largos, tronco brutalista e passo pesado." },
  { id: "mutant",    label: "Mutante",     desc: "Anatomia instável em mutação contínua." },
]

export const PERSONA_MOVE_MODES = [
  { id: "autonomous", label: "Autônomo", desc: "Alterna caminhada, corrida, saltos, pausas e gestos." },
  { id: "walk",       label: "Caminhar", desc: "Marcha contínua de um lado ao outro." },
  { id: "run",        label: "Correr",   desc: "Corrida rápida com fase aérea." },
  { id: "jump",       label: "Saltos",   desc: "Saltos frequentes com impulso e aterrissagem." },
  { id: "dance",      label: "Gesto",    desc: "Dança, torções e gestos amplos de braços." },
]

const CONCRETE_BODIES = ["human", "longlimb", "quadruped", "multiarm", "colossus", "mutant"]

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

function randRange(lo, hi, rng = Math.random) {
  return lo + rng() * (hi - lo)
}

/**
 * Analytic 2-Bone Inverse Kinematics in 2D.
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

  const a = (L1 * L1 - L2 * L2 + d * d) / (2 * d)
  const hSq = Math.max(0, L1 * L1 - a * a)
  const h = Math.sqrt(hSq)

  const px = -uy * bendSign
  const py = ux * bendSign

  return {
    jx: rx + ux * a + px * h,
    jy: ry + uy * a + py * h,
    ex: rx + ux * d,
    ey: ry + uy * d,
  }
}

function pickBodyArchetype(requestedBody, slotIndex, rng) {
  if (requestedBody && requestedBody !== "auto" && CONCRETE_BODIES.includes(requestedBody)) {
    return requestedBody
  }
  // In "auto" mode, slot 0 tends toward expressive bipedal/variant bodies, others diversify
  if (slotIndex === 0 && rng() < 0.35) return "human"
  return CONCRETE_BODIES[Math.floor(rng() * CONCRETE_BODIES.length)]
}

function buildBodyDNA(bodyType, rng) {
  const dna = {
    legScale: 1.0,
    armScale: 1.0,
    torsoScale: 1.0,
    shoulderW: 1.0,
    hipW: 1.0,
    headScale: 1.0,
    limbThick: 1.0,
    extraArmPairs: 0,
    hasTail: false,
    invertKnees: false,
    asymmetry: randRange(-0.08, 0.08, rng),
    extraHead: false,
  }
  if (bodyType === "longlimb") {
    dna.legScale = randRange(1.32, 1.52, rng)
    dna.armScale = randRange(1.35, 1.58, rng)
    dna.torsoScale = randRange(0.78, 0.90, rng)
    dna.shoulderW = 0.72
    dna.hipW = 0.70
    dna.headScale = 0.80
    dna.limbThick = 0.68
  } else if (bodyType === "quadruped") {
    dna.legScale = randRange(0.88, 1.06, rng)
    dna.armScale = randRange(0.88, 1.06, rng)
    dna.torsoScale = randRange(1.15, 1.38, rng)
    dna.headScale = 0.92
    dna.limbThick = 0.95
    dna.hasTail = true
  } else if (bodyType === "multiarm") {
    dna.extraArmPairs = rng() < 0.5 ? 1 : 2 // 4 or 6 arms total!
    dna.armScale = randRange(1.02, 1.22, rng)
    dna.shoulderW = 1.18
    dna.limbThick = 0.88
  } else if (bodyType === "colossus") {
    dna.legScale = 0.88
    dna.armScale = 1.15
    dna.torsoScale = 1.18
    dna.shoulderW = randRange(1.55, 1.85, rng)
    dna.hipW = 1.25
    dna.headScale = 0.74
    dna.limbThick = 1.58
  } else if (bodyType === "mutant") {
    dna.legScale = randRange(0.85, 1.42, rng)
    dna.armScale = randRange(0.95, 1.62, rng)
    dna.torsoScale = randRange(0.82, 1.24, rng)
    dna.shoulderW = randRange(0.8, 1.5, rng)
    dna.headScale = randRange(0.65, 1.28, rng)
    dna.limbThick = randRange(0.75, 1.32, rng)
    dna.extraArmPairs = rng() < 0.65 ? 1 : 2
    dna.hasTail = rng() < 0.55
    dna.invertKnees = rng() < 0.45
    dna.asymmetry = randRange(-0.28, 0.28, rng)
    dna.extraHead = rng() < 0.35
  }
  return dna
}

function createPersonaAgent(slotIndex = 0, immediate = false, requestedBody = "auto", rng = Math.random) {
  const fromLeft = rng() < 0.5
  const dir = fromLeft ? 1 : -1
  const bodyType = pickBodyArchetype(requestedBody, slotIndex, rng)
  const dna = buildBodyDNA(bodyType, rng)
  const depthScale = slotIndex === 0 ? randRange(0.92, 1.06, rng) : randRange(0.74, 1.10, rng)
  const startX = immediate
    ? randRange(0.24, 0.76, rng)
    : (fromLeft ? randRange(0.14, 0.38, rng) : randRange(0.62, 0.86, rng))
  const targetX = dir > 0 ? randRange(0.64, 0.88, rng) : randRange(0.12, 0.36, rng)

  return {
    id: `p-${slotIndex}-${Math.floor(rng() * 1e6).toString(36)}`,
    slotIndex,
    bodyType,
    dna,
    state: immediate ? "emerging" : (slotIndex === 0 ? "emerging" : "waiting"),
    waitTimer: immediate ? 0 : (slotIndex === 0 ? 0.12 : randRange(0.9, 3.4, rng)),
    buildProgress: immediate ? 0.42 : 0,
    buildDuration: randRange(1.1, 1.85, rng),
    dissolveDuration: randRange(1.3, 2.2, rng),
    x: startX,
    vx: 0,
    groundY: clamp(0.84 - (1.0 - depthScale) * 0.20 + randRange(-0.03, 0.03, rng), 0.68, 0.90),
    jumpY: 0,          // height above ground (>= 0)
    jumpVy: 0,         // vertical velocity
    crouchAmt: 0,      // 0..1 knee crouch for jump prep / landing / recoil
    jumpStage: "none", // "none" | "prep" | "air" | "land"
    jumpStageTimer: 0,
    depthScale,
    dir,
    facing: dir,
    targetX,
    walkSpeed: bodyType === "colossus" ? randRange(0.06, 0.09, rng) : bodyType === "quadruped" ? randRange(0.13, 0.19, rng) : randRange(0.09, 0.14, rng),
    gaitPhase: rng() * Math.PI * 2,
    cadenceMul: randRange(0.88, 1.15, rng),
    strideLen: bodyType === "longlimb" ? 0.36 : bodyType === "colossus" ? 0.23 : randRange(0.26, 0.33, rng),
    armSwing: randRange(0.88, 1.24, rng),
    moveAction: "walk", // "walk" | "run" | "dance"
    actionTimer: randRange(2.4, 5.5, rng),
    idleTimer: 0,
    recoilTimer: 0,
    recoilLean: 0,
    coupledWithId: null,
    coupleTimer: 0,
    interactCooldown: 1.5,
    mutationPulse: 0,   // 0..1 temporary surge from contact/manual mutate
    mutationPhase: rng() * 50,
    walksRemaining: Math.floor(randRange(3, 6, rng)),
    noiseSeed: rng() * 100,
    breathPhase: rng() * Math.PI * 2,
    headLook: 0,
    speedBlend: 0,
    lastPose: null,     // cached latest world pose for coupling/contact targets
  }
}

/**
 * Evaluates full articulated skeleton joints & bones in normalized canvas coordinates
 * (x in [0..1], y in [0..1] top-down) for ANY body archetype (biped, quadruped,
 * multi-arm, colossus, longlimb, mutant) + live mutation + jump + coupling targets.
 */
export function evaluatePersonaPose(p, bodyHeightNorm = 0.66, aspect = 16 / 9, extraOpts = {}) {
  const mutAmt = clamp(Number(extraOpts.mutation ?? 0) + (p.mutationPulse || 0) * 0.65 + (p.bodyType === "mutant" ? 0.45 : 0), 0, 1.35)
  const coupledTarget = extraOpts.coupledTarget || null
  const beat = clamp(Number(extraOpts.beat || 0), 0, 1.2)

  const mt = p.mutationPhase || 0
  const mutWave1 = mutAmt > 0.02 ? Math.sin(mt * 1.4 + p.noiseSeed) * mutAmt : 0
  const mutWave2 = mutAmt > 0.02 ? Math.cos(mt * 1.9 + p.noiseSeed * 1.7) * mutAmt : 0

  const dna = p.dna || buildBodyDNA(p.bodyType || "human", Math.random)
  const H = bodyHeightNorm * (p.depthScale || 1)
  const xScale = 1 / Math.max(0.5, aspect)

  const f = p.facing ?? 1
  const absF = Math.abs(f)
  const bendDir = f >= 0 ? 1 : -1

  const isRun = p.moveAction === "run"
  const isDance = p.moveAction === "dance"
  const walkAmt = p.speedBlend ?? 0
  const phase = p.gaitPhase ?? 0
  const inAir = (p.jumpY || 0) > 0.004
  const crouch = clamp(p.crouchAmt || 0, 0, 1)
  const recoil = p.recoilLean || 0
  const breath = Math.sin(p.breathPhase || 0) * H * (0.007 + beat * 0.012)

  // ═════════════════════════════════════════════════════════════════════════
  // ARCHETYPE BRANCH A: QUADRUPED (Horizontal Spine + 4 IK Legs + Tail!)
  // ═════════════════════════════════════════════════════════════════════════
  if (p.bodyType === "quadruped") {
    const legL1 = H * 0.24 * dna.legScale * (1 + mutWave1 * 0.14)
    const legL2 = H * 0.22 * dna.legScale * (1 - mutWave2 * 0.12)
    const bodyL = H * 0.48 * dna.torsoScale * (1 + mutWave2 * 0.12)
    const headR = H * 0.060 * dna.headScale
    const qf = f >= 0 ? Math.max(0.58, f) : Math.min(-0.58, f)
    const ground = p.groundY - (p.jumpY || 0)
    const bob = (-Math.abs(Math.sin(phase)) * 0.026 + 0.01) * H * walkAmt
    const crouchDrop = crouch * H * 0.11
    const baseY = ground - (legL1 + legL2) * 0.86 + bob + crouchDrop

    const spinePitch = inAir ? -clamp(p.jumpVy || 0, -0.8, 0.8) * 0.16 : (isRun ? Math.sin(phase) * 0.045 : 0)
    const frontHalf = bodyL * 0.52 * qf * xScale
    const chest = { x: p.x + frontHalf, y: baseY - H * 0.025 + spinePitch * H }
    const pelvis = { x: p.x - frontHalf, y: baseY + H * 0.01 - spinePitch * H }
    const spine = { x: (chest.x + pelvis.x) * 0.5, y: (chest.y + pelvis.y) * 0.5 - Math.sin(phase * 2) * H * 0.014 * walkAmt }
    const neck = { x: chest.x + qf * H * 0.12 * xScale, y: chest.y - H * 0.10 + breath }
    const head = { x: neck.x + qf * H * 0.085 * xScale, y: neck.y - H * 0.032 + (p.headLook || 0) * H * 0.03 }

    // Articulated 3-segment wagging tail
    const tailWag = Math.sin(phase * 1.4 + p.breathPhase) * 0.075 * H
    const tail1 = { x: pelvis.x - qf * H * 0.13 * xScale, y: pelvis.y - H * 0.045 + tailWag * 0.5 }
    const tail2 = { x: tail1.x - qf * H * 0.14 * xScale, y: tail1.y - H * 0.06 + tailWag }

    function solveQuadLeg(rootPt, legPhase, kneeBendSign) {
      const u = ((legPhase / (Math.PI * 2)) % 1 + 1) % 1
      const stride = H * (isRun ? 0.36 : 0.25) * walkAmt
      const liftH = H * (isRun ? 0.11 : 0.068) * walkAmt
      let offH = 0
      let lift = 0
      if (inAir) {
        offH = (kneeBendSign > 0 ? 0.12 : -0.14) * H
        lift = H * 0.11
      } else if (u < 0.52) {
        offH = lerp(0.5, -0.5, u / 0.52) * stride
      } else {
        const s = (u - 0.52) / 0.48
        offH = lerp(-0.5, 0.5, 0.5 - 0.5 * Math.cos(s * Math.PI)) * stride
        lift = Math.sin(s * Math.PI) * liftH
      }
      const footX = rootPt.x + qf * offH * xScale
      const footY = ground - lift - H * 0.014
      const ik = solve2BoneIK(0, rootPt.y, (footX - rootPt.x) / xScale, footY, legL1, legL2, kneeBendSign)
      return {
        mid: { x: rootPt.x + ik.jx * xScale, y: ik.jy },
        end: { x: rootPt.x + ik.ex * xScale, y: ik.ey },
      }
    }

    // Diagonal trot gait: front-left with back-right, front-right with back-left
    const fl = solveQuadLeg(chest, phase, bendDir)
    const fr = solveQuadLeg({ x: chest.x - qf * 0.024 * H * xScale, y: chest.y + 0.008 * H }, phase + Math.PI, bendDir)
    const bl = solveQuadLeg(pelvis, phase + Math.PI, -bendDir)
    const br = solveQuadLeg({ x: pelvis.x + qf * 0.024 * H * xScale, y: pelvis.y + 0.008 * H }, phase, -bendDir)

    const bones = [
      { a: pelvis, b: spine, s: 0.00, e: 0.16, w: 1.35 },
      { a: spine,  b: chest, s: 0.08, e: 0.24, w: 1.35 },
      { a: pelvis, b: tail1, s: 0.60, e: 0.78, w: 0.75 },
      { a: tail1,  b: tail2, s: 0.74, e: 0.92, w: 0.55 },
      { a: chest,  b: fl.mid, s: 0.20, e: 0.38, w: 0.95 },
      { a: fl.mid, b: fl.end, s: 0.34, e: 0.52, w: 0.80 },
      { a: chest,  b: fr.mid, s: 0.24, e: 0.42, w: 0.90 },
      { a: fr.mid, b: fr.end, s: 0.38, e: 0.56, w: 0.75 },
      { a: pelvis, b: bl.mid, s: 0.22, e: 0.40, w: 1.00 },
      { a: bl.mid, b: bl.end, s: 0.36, e: 0.54, w: 0.82 },
      { a: pelvis, b: br.mid, s: 0.26, e: 0.44, w: 0.95 },
      { a: br.mid, b: br.end, s: 0.40, e: 0.58, w: 0.78 },
      { a: chest,  b: neck,   s: 0.66, e: 0.82, w: 1.05 },
      { a: neck,   b: head,   s: 0.76, e: 0.92, w: 0.90 },
    ]
    const joints = [
      { pt: pelvis, t: 0.00, r: 1.1 }, { pt: spine, t: 0.10, r: 1.0 }, { pt: chest, t: 0.16, r: 1.15 },
      { pt: fl.mid, t: 0.34, r: 0.9 }, { pt: fl.end, t: 0.48, r: 0.85 },
      { pt: fr.mid, t: 0.38, r: 0.85 }, { pt: fr.end, t: 0.52, r: 0.8 },
      { pt: bl.mid, t: 0.36, r: 0.95 }, { pt: bl.end, t: 0.50, r: 0.85 },
      { pt: br.mid, t: 0.40, r: 0.9 }, { pt: br.end, t: 0.54, r: 0.8 },
      { pt: neck, t: 0.74, r: 0.9 }, { pt: head, t: 0.84, r: 0.9 }, { pt: tail2, t: 0.86, r: 0.7 },
    ]
    const capsules = [
      { a: pelvis, b: chest, r1: 0.052, r2: 0.058, t: 0.12 },
      { a: chest, b: neck, r1: 0.036, r2: 0.028, t: 0.66 },
      { a: chest, b: fl.mid, r1: 0.026, r2: 0.018, t: 0.24 }, { a: fl.mid, b: fl.end, r1: 0.018, r2: 0.013, t: 0.38 },
      { a: chest, b: fr.mid, r1: 0.025, r2: 0.017, t: 0.28 }, { a: fr.mid, b: fr.end, r1: 0.017, r2: 0.013, t: 0.42 },
      { a: pelvis, b: bl.mid, r1: 0.030, r2: 0.020, t: 0.24 }, { a: bl.mid, b: bl.end, r1: 0.019, r2: 0.014, t: 0.38 },
      { a: pelvis, b: br.mid, r1: 0.028, r2: 0.019, t: 0.28 }, { a: br.mid, b: br.end, r1: 0.018, r2: 0.013, t: 0.42 },
      { a: pelvis, b: tail1, r1: 0.016, r2: 0.011, t: 0.62 }, { a: tail1, b: tail2, r1: 0.011, r2: 0.007, t: 0.76 },
    ]
    return {
      H, headR, limbThick: dna.limbThick,
      pelvis, chest, head, lWrist: fl.end, rWrist: fr.end,
      heads: [{ pt: head, r: headR, t: 0.78 }],
      bones, joints, capsules,
    }
  }

  // ═════════════════════════════════════════════════════════════════════════
  // ARCHETYPE BRANCH B: BIPED FAMILY (Human, LongLimb, MultiArm, Colossus, Mutant)
  // ═════════════════════════════════════════════════════════════════════════
  const legMut = 1 + mutWave1 * 0.22
  const armMut = 1 + mutWave2 * 0.26
  const thighL = H * 0.235 * dna.legScale * legMut
  const shinL  = H * 0.225 * dna.legScale * (1 - mutWave2 * 0.10)
  const torsoL = H * 0.285 * dna.torsoScale * (1 + mutWave1 * 0.12)
  const neckL  = H * (p.bodyType === "colossus" ? 0.072 : 0.052)
  const headR  = H * 0.064 * dna.headScale * (1 + mutWave2 * 0.18)
  const upperArmL = H * 0.162 * dna.armScale * armMut
  const foreArmL  = H * 0.155 * dna.armScale * (1 + mutWave1 * 0.18)
  const footLen   = H * 0.082

  const ground = p.groundY - (p.jumpY || 0)
  const runBounce = isRun ? 0.040 : 0.022
  const bob = inAir ? 0 : (-Math.abs(Math.sin(phase)) * runBounce + runBounce * 0.45) * H * walkAmt
  const danceSway = isDance ? Math.sin(phase * 1.1) * 0.045 * H * xScale : 0
  const crouchDrop = crouch * H * 0.16

  const leanAmt = (isRun ? 0.075 : 0.032) * f * walkAmt + recoil * 0.09 + (isDance ? Math.cos(phase * 0.9) * 0.05 : 0)
  const hipBaseY = ground - (thighL + shinL) * 0.92 + bob + crouchDrop
  const pelvis = { x: p.x + danceSway, y: hipBaseY }

  const frontFactor = Math.sqrt(Math.max(0.10, 1 - absF * absF * 0.80))
  const hipHalfW = H * 0.070 * dna.hipW * frontFactor * xScale
  const shHalfW  = H * 0.115 * dna.shoulderW * frontFactor * xScale

  const hipTwist = Math.sin(phase) * 0.016 * H * walkAmt * xScale
  const lHip = { x: pelvis.x - hipHalfW + hipTwist, y: pelvis.y + Math.sin(phase) * H * 0.008 * walkAmt }
  const rHip = { x: pelvis.x + hipHalfW - hipTwist, y: pelvis.y - Math.sin(phase) * H * 0.008 * walkAmt }

  const spine = { x: pelvis.x + leanAmt * 0.45 * H * xScale, y: pelvis.y - torsoL * 0.50 + breath * 0.5 }
  const chest = { x: pelvis.x + leanAmt * H * xScale, y: pelvis.y - torsoL + breath }
  const neck  = { x: chest.x + f * 0.008 * H * xScale, y: chest.y - neckL }
  const head  = {
    x: neck.x + (f * 0.012 + (p.headLook || 0) * 0.02 + (isDance ? Math.sin(phase * 1.6) * 0.025 : 0)) * H * xScale,
    y: neck.y - headR * 0.94,
  }

  const shTwist = -Math.sin(phase) * 0.025 * H * walkAmt * xScale
  const lSh = { x: chest.x - shHalfW + shTwist, y: chest.y + H * 0.012 - Math.sin(phase) * H * 0.010 * walkAmt }
  const rSh = { x: chest.x + shHalfW - shTwist, y: chest.y + H * 0.012 + Math.sin(phase) * H * 0.010 * walkAmt }

  // Knee bend direction (can invert into avian/mutant knee when mutant or high mutation!)
  const invertKnee = (dna.invertKnees || (mutAmt > 0.78 && Math.sin(mt * 0.7 + p.noiseSeed) > 0.25)) ? -1 : 1
  const kneeBend = -bendDir * invertKnee

  function computeLeg(hipPt, legPhase, sideSign) {
    const u = ((legPhase / (Math.PI * 2)) % 1 + 1) % 1
    const stride = H * (isRun ? p.strideLen * 1.45 : p.strideLen) * walkAmt
    const liftH = H * (isRun ? 0.145 : 0.084) * walkAmt
    let footOffsetH = 0
    let footLift = 0
    let toePitch = 0

    if (inAir) {
      // Mid-air tucked dynamic jump pose!
      const airBend = clamp((p.jumpY || 0) * 4.5, 0, 1)
      footOffsetH = (sideSign > 0 ? 0.14 : -0.16) * H * airBend
      footLift = (sideSign > 0 ? 0.12 : 0.17) * H * airBend
      toePitch = 0.35
    } else if (isDance) {
      footOffsetH = sideSign * 0.09 * H + Math.sin(legPhase) * 0.06 * H
      footLift = Math.max(0, Math.sin(legPhase * 1.5)) * 0.07 * H
    } else if (u < (isRun ? 0.38 : 0.54)) {
      const stanceFrac = isRun ? 0.38 : 0.54
      const s = u / stanceFrac
      footOffsetH = lerp(0.5, -0.5, s) * stride
      footLift = 0
      toePitch = s > 0.75 ? smoothstep(0.75, 1.0, s) * 0.45 : 0
    } else {
      const stanceFrac = isRun ? 0.38 : 0.54
      const s = (u - stanceFrac) / (1 - stanceFrac)
      const ease = 0.5 - 0.5 * Math.cos(s * Math.PI)
      footOffsetH = lerp(-0.5, 0.5, ease) * stride
      footLift = Math.sin(s * Math.PI) * liftH
      toePitch = (1 - s) * 0.38 - s * 0.15
    }

    const idleSpread = sideSign * (0.04 + crouch * 0.04) * H * (1 - walkAmt)
    const ankleX = hipPt.x + (f * footOffsetH + idleSpread) * xScale
    const ankleY = ground - footLift - H * 0.016

    const l1 = thighL * (1 + sideSign * (dna.asymmetry || 0) * 0.4)
    const l2 = shinL
    const ik = solve2BoneIK(0, hipPt.y, (ankleX - hipPt.x) / xScale, ankleY, l1, l2, kneeBend)
    const knee = { x: hipPt.x + ik.jx * xScale, y: ik.jy }
    const ankle = { x: hipPt.x + ik.ex * xScale, y: ik.ey }
    const toe = {
      x: ankle.x + f * footLen * Math.cos(toePitch) * xScale,
      y: Math.min(ground, ankle.y + footLen * Math.sin(toePitch) * 0.6 + H * 0.015),
    }
    return { knee, ankle, toe }
  }

  const lLeg = computeLeg(lHip, phase, -1)
  const rLeg = computeLeg(rHip, phase + Math.PI, 1)

  function computeArm(shPt, armPhase, sideSign, pairIndex = 0, forceTarget = null) {
    const aScale = (1 + sideSign * (dna.asymmetry || 0) * 0.5) * (pairIndex === 0 ? 1 : (0.94 - pairIndex * 0.06))
    const uL = upperArmL * aScale
    const fL = foreArmL * aScale

    let targetX
    let targetY
    if (forceTarget && pairIndex === 0) {
      // Coupled IK! Reach directly toward the partner's hand/shoulder!
      targetX = (forceTarget.x - shPt.x) / xScale
      targetY = forceTarget.y
    } else if (inAir) {
      // Arms throw upward & outward during jump!
      const airT = clamp((p.jumpY || 0) * 5.0, 0, 1)
      targetX = (f * 0.09 + sideSign * (0.19 + pairIndex * 0.07)) * H * airT
      targetY = shPt.y - (0.18 + pairIndex * 0.05) * H * airT
    } else if (p.recoilTimer > 0) {
      // Collision balance recoil!
      targetX = (sideSign * 0.24 - f * 0.10) * H
      targetY = shPt.y - 0.04 * H
    } else if (isDance || pairIndex > 0) {
      // Expressive waving / multi-arm fan arcs!
      const fanAng = armPhase * (pairIndex > 0 ? 1.15 : 1.35) + pairIndex * 1.1 + sideSign * 0.8
      const rArc = (uL + fL) * (0.74 + 0.18 * Math.sin(fanAng * 0.7) + beat * 0.14)
      targetX = (sideSign * (0.16 + pairIndex * 0.05) + Math.cos(fanAng) * 0.16) * H
      targetY = shPt.y + (Math.sin(fanAng) * 0.22 - pairIndex * 0.04) * H * (rArc / Math.max(0.01, uL + fL))
    } else {
      const swing = Math.sin(armPhase) * p.armSwing * (isRun ? 1.45 : 1.0) * walkAmt
      const idleGest = Math.sin((p.breathPhase || 0) * 0.7 + sideSign * 1.4 + p.noiseSeed) * 0.038 * (1 - walkAmt)
      targetX = (f * (swing * 0.18 + (isRun ? 0.06 : 0.015) * walkAmt) + sideSign * (0.048 * frontFactor + idleGest)) * H
      const dropMul = isRun ? 0.62 : (0.89 - Math.abs(swing) * 0.09 - (swing > 0 ? 0.05 * swing : 0))
      targetY = shPt.y + (uL + fL) * dropMul
    }

    const ik = solve2BoneIK(0, shPt.y, targetX, targetY, uL, fL, bendDir)
    return {
      elbow: { x: shPt.x + ik.jx * xScale, y: ik.jy },
      wrist: { x: shPt.x + ik.ex * xScale, y: ik.ey },
    }
  }

  // When coupled with another persona, front arm reaches for partner's hand!
  const reachLeft = coupledTarget && f < 0 ? coupledTarget : null
  const reachRight = coupledTarget && f >= 0 ? coupledTarget : null

  const lArm = computeArm(lSh, phase + Math.PI, -1, 0, reachLeft)
  const rArm = computeArm(rSh, phase, 1, 0, reachRight)

  const bones = [
    { a: pelvis, b: spine, s: 0.00, e: 0.14, w: 1.2 },
    { a: spine,  b: chest, s: 0.07, e: 0.22, w: 1.2 },
    { a: lHip,   b: rHip,  s: 0.10, e: 0.24, w: 1.0 },
    { a: lSh,    b: rSh,   s: 0.14, e: 0.28, w: 1.05 },

    { a: lHip,       b: lLeg.knee,  s: 0.18, e: 0.35, w: 1.0 },
    { a: lLeg.knee,  b: lLeg.ankle, s: 0.30, e: 0.47, w: 0.9 },
    { a: lLeg.ankle, b: lLeg.toe,   s: 0.42, e: 0.55, w: 0.8 },

    { a: rHip,       b: rLeg.knee,  s: 0.21, e: 0.38, w: 1.0 },
    { a: rLeg.knee,  b: rLeg.ankle, s: 0.33, e: 0.50, w: 0.9 },
    { a: rLeg.ankle, b: rLeg.toe,   s: 0.45, e: 0.58, w: 0.8 },

    { a: lSh,        b: lArm.elbow, s: 0.46, e: 0.63, w: 0.9 },
    { a: lArm.elbow, b: lArm.wrist, s: 0.58, e: 0.75, w: 0.8 },

    { a: rSh,        b: rArm.elbow, s: 0.49, e: 0.66, w: 0.9 },
    { a: rArm.elbow, b: rArm.wrist, s: 0.61, e: 0.78, w: 0.8 },

    { a: chest, b: neck, s: 0.68, e: 0.82, w: 0.95 },
    { a: neck,  b: head, s: 0.74, e: 0.88, w: 0.85 },
  ]

  const joints = [
    { pt: pelvis, t: 0.00, r: 1.1 }, { pt: chest, t: 0.14, r: 1.1 },
    { pt: lHip, t: 0.16, r: 1.0 }, { pt: rHip, t: 0.16, r: 1.0 },
    { pt: lLeg.knee, t: 0.32, r: 1.0 }, { pt: rLeg.knee, t: 0.35, r: 1.0 },
    { pt: lLeg.ankle, t: 0.44, r: 0.9 }, { pt: rLeg.ankle, t: 0.47, r: 0.9 },
    { pt: lSh, t: 0.22, r: 1.0 }, { pt: rSh, t: 0.22, r: 1.0 },
    { pt: lArm.elbow, t: 0.60, r: 0.95 }, { pt: rArm.elbow, t: 0.63, r: 0.95 },
    { pt: lArm.wrist, t: 0.72, r: 0.95 }, { pt: rArm.wrist, t: 0.75, r: 0.95 },
    { pt: head, t: 0.78, r: 0.85 },
  ]

  const capsules = [
    { a: pelvis, b: chest, r1: Math.min(0.072, 0.054 * dna.hipW), r2: Math.min(0.088, 0.066 * dna.shoulderW), t: 0.10, isTorso: true },
    { a: lSh, b: rSh, r1: 0.032, r2: 0.032, t: 0.14 },
    { a: lHip, b: lLeg.knee, r1: 0.036, r2: 0.025, t: 0.26 },
    { a: lLeg.knee, b: lLeg.ankle, r1: 0.024, r2: 0.016, t: 0.34 },
    { a: lLeg.ankle, b: lLeg.toe, r1: 0.016, r2: 0.013, t: 0.44 },
    { a: rHip, b: rLeg.knee, r1: 0.036, r2: 0.025, t: 0.28 },
    { a: rLeg.knee, b: rLeg.ankle, r1: 0.024, r2: 0.016, t: 0.36 },
    { a: rLeg.ankle, b: rLeg.toe, r1: 0.016, r2: 0.013, t: 0.46 },
    { a: lSh, b: lArm.elbow, r1: 0.024, r2: 0.019, t: 0.48 },
    { a: lArm.elbow, b: lArm.wrist, r1: 0.018, r2: 0.014, t: 0.58 },
    { a: rSh, b: rArm.elbow, r1: 0.024, r2: 0.019, t: 0.50 },
    { a: rArm.elbow, b: rArm.wrist, r1: 0.018, r2: 0.014, t: 0.60 },
    { a: chest, b: neck, r1: 0.024, r2: 0.020, t: 0.70 },
  ]

  const heads = [{ pt: head, r: headR, t: 0.76 }]

  // ── Extra Arm Pairs (Multi-Arm archetype OR High Mutation Sprouting!) ────
  const dynExtraPairs = Math.max(
    dna.extraArmPairs || 0,
    mutAmt > 0.58 ? (mutAmt > 0.92 ? 2 : 1) : 0
  )
  for (let ep = 1; ep <= dynExtraPairs; ep++) {
    const frac = 0.22 + ep * 0.24
    const rootY = lerp(chest.y, pelvis.y, frac)
    const rootX = lerp(chest.x, pelvis.x, frac)
    const exL = { x: rootX - shHalfW * 0.85, y: rootY }
    const exR = { x: rootX + shHalfW * 0.85, y: rootY }
    const aL = computeArm(exL, phase + ep * 1.6, -1, ep)
    const aR = computeArm(exR, phase + ep * 1.6 + Math.PI, 1, ep)
    bones.push(
      { a: exL, b: aL.elbow, s: 0.52, e: 0.72, w: 0.78 },
      { a: aL.elbow, b: aL.wrist, s: 0.66, e: 0.86, w: 0.68 },
      { a: exR, b: aR.elbow, s: 0.54, e: 0.74, w: 0.78 },
      { a: aR.elbow, b: aR.wrist, s: 0.68, e: 0.88, w: 0.68 },
    )
    joints.push(
      { pt: aL.elbow, t: 0.68, r: 0.8 }, { pt: aL.wrist, t: 0.80, r: 0.85 },
      { pt: aR.elbow, t: 0.70, r: 0.8 }, { pt: aR.wrist, t: 0.82, r: 0.85 },
    )
    capsules.push(
      { a: exL, b: aL.elbow, r1: 0.019, r2: 0.014, t: 0.54 },
      { a: aL.elbow, b: aL.wrist, r1: 0.014, r2: 0.011, t: 0.68 },
      { a: exR, b: aR.elbow, r1: 0.019, r2: 0.014, t: 0.56 },
      { a: aR.elbow, b: aR.wrist, r1: 0.014, r2: 0.011, t: 0.70 },
    )
  }

  // ── Mutant Tail & Twin / Orbital Secondary Head ──────────────────────────
  if (dna.hasTail || mutAmt > 0.72) {
    const tWag = Math.sin(phase * 1.6 + mt * 2.0) * 0.07 * H
    const t1 = { x: pelvis.x - f * 0.10 * H * xScale, y: pelvis.y + 0.04 * H + tWag * 0.5 }
    const t2 = { x: t1.x - f * 0.11 * H * xScale, y: t1.y + 0.02 * H + tWag }
    bones.push({ a: pelvis, b: t1, s: 0.58, e: 0.76, w: 0.72 }, { a: t1, b: t2, s: 0.72, e: 0.90, w: 0.55 })
    joints.push({ pt: t2, t: 0.84, r: 0.72 })
    capsules.push({ a: pelvis, b: t1, r1: 0.017, r2: 0.012, t: 0.60 }, { a: t1, b: t2, r1: 0.012, r2: 0.007, t: 0.74 })
  }
  if (dna.extraHead || mutAmt > 0.85) {
    const h2 = {
      x: head.x - f * headR * 1.45 * xScale + Math.sin(mt * 2.4) * 0.015 * H * xScale,
      y: head.y + headR * 0.35 + Math.cos(mt * 2.1) * 0.015 * H,
    }
    bones.push({ a: neck, b: h2, s: 0.78, e: 0.94, w: 0.70 })
    heads.push({ pt: h2, r: headR * 0.72, t: 0.82 })
  }

  return {
    H, headR, limbThick: dna.limbThick,
    pelvis, spine, chest, neck, head,
    lHip, rHip, lKnee: lLeg.knee, rKnee: rLeg.knee, lAnkle: lLeg.ankle, rAnkle: rLeg.ankle, lToe: lLeg.toe, rToe: rLeg.toe,
    lSh, rSh, lElbow: lArm.elbow, rElbow: rArm.elbow, lWrist: lArm.wrist, rWrist: rArm.wrist,
    heads, bones, joints, capsules,
  }
}

export function createDerivaPersonaEngine({ rng = Math.random } = {}) {
  let activeBodyType = "auto"
  let agents = [createPersonaAgent(0, true, activeBodyType, rng)]
  let lastCount = 1
  let couplingLinks = [] // [{ aId, bId, strength }]
  let totalCollisions = 0
  let totalCouplings = 0

  function ensureCountAndBody(count, bodyType = activeBodyType) {
    const target = clamp(Math.round(Number(count) || 1), 1, 4)
    const nextBody = bodyType || "auto"
    if (nextBody !== activeBodyType) {
      activeBodyType = nextBody
      // Morph existing agents cleanly into the new requested archetype!
      for (let i = 0; i < agents.length; i++) {
        const picked = pickBodyArchetype(activeBodyType, i, rng)
        agents[i].bodyType = picked
        agents[i].dna = buildBodyDNA(picked, rng)
        agents[i].mutationPulse = 0.55
      }
    }
    if (target === lastCount && agents.length === target) return
    lastCount = target
    while (agents.length < target) {
      agents.push(createPersonaAgent(agents.length, false, activeBodyType, rng))
    }
    if (agents.length > target) {
      agents = agents.slice(0, target)
    }
  }

  function rebuildAll(count = lastCount, bodyType = activeBodyType) {
    const target = clamp(Math.round(Number(count) || lastCount || 1), 1, 4)
    lastCount = target
    activeBodyType = bodyType || activeBodyType || "auto"
    couplingLinks = []
    agents = []
    for (let i = 0; i < target; i++) {
      agents.push(createPersonaAgent(i, i === 0, activeBodyType, rng))
    }
  }

  function startJump(p, powerMul = 1.0) {
    if (!p || p.jumpStage !== "none" || p.state === "waiting" || p.state === "dissolving") return
    p.jumpStage = "prep"
    p.jumpStageTimer = 0.14
    p.pendingJumpPower = randRange(0.76, 1.02, rng) * powerMul
  }

  function triggerJumpAll() {
    for (const p of agents) {
      if (p.state === "waiting") { p.state = "emerging"; p.buildProgress = 0.75 }
      startJump(p, 1.08)
    }
  }

  function triggerMutateAll() {
    for (const p of agents) {
      p.mutationPulse = 1.0
      p.dna = buildBodyDNA(p.bodyType === "human" ? "mutant" : p.bodyType, rng)
      if (rng() < 0.45) p.dna.extraArmPairs = Math.min(2, (p.dna.extraArmPairs || 0) + 1)
      if (rng() < 0.4) p.dna.invertKnees = !p.dna.invertKnees
    }
  }

  function triggerCouplePair() {
    if (agents.length < 2) return
    const a = agents[0]
    const b = agents[1]
    const mid = clamp((a.x + b.x) * 0.5, 0.25, 0.75)
    a.x = mid - 0.06
    b.x = mid + 0.06
    a.dir = 1; a.facing = 1
    b.dir = -1; b.facing = -1
    a.state = "walking"; a.buildProgress = 1
    b.state = "walking"; b.buildProgress = 1
    a.coupledWithId = b.id; b.coupledWithId = a.id
    a.coupleTimer = 3.8; b.coupleTimer = 3.8
    totalCouplings++
  }

  function step(dtSec = 0.016, opts = {}) {
    const dt = clamp(Number(dtSec) || 0.016, 0.001, 0.08)
    const speedMul = clamp(Number(opts.speed ?? 1.0), 0.1, 3.0)
    const autoCycle = opts.autoCycle !== false
    const interact = opts.interact !== false
    const moveMode = opts.moveMode || "autonomous"
    const mutationAmt = clamp(Number(opts.mutation ?? 0), 0, 1)
    const frozen = Boolean(opts.frozen)
    ensureCountAndBody(opts.count ?? 1, opts.bodyType ?? activeBodyType)
    if (frozen) return

    // 1. Update each agent's locomotion, jump physics & autonomous state
    for (let i = 0; i < agents.length; i++) {
      const p = agents[i]
      p.breathPhase += dt * (2.2 + (i % 2) * 0.35)
      p.mutationPhase += dt * (0.8 + mutationAmt * 1.8)
      p.mutationPulse = Math.max(0, (p.mutationPulse || 0) - dt * 0.28)
      p.interactCooldown = Math.max(0, (p.interactCooldown || 0) - dt)
      if (p.recoilTimer > 0) {
        p.recoilTimer = Math.max(0, p.recoilTimer - dt)
        p.recoilLean = lerp(p.recoilLean, 0, Math.min(1, dt * 6))
      } else {
        p.recoilLean = lerp(p.recoilLean, 0, Math.min(1, dt * 8))
      }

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
        p.coupledWithId = null
        p.buildProgress -= (dt / p.dissolveDuration) * Math.max(0.4, speedMul)
        p.speedBlend = lerp(p.speedBlend, 0, Math.min(1, dt * 5))
        if (p.buildProgress <= 0) {
          agents[i] = createPersonaAgent(i, false, activeBodyType, rng)
        }
        continue
      }

      // ── Jump State Machine (prep crouch -> parabolic air -> landing crouch) ─
      if (p.jumpStage === "prep") {
        p.crouchAmt = lerp(p.crouchAmt, 1.0, Math.min(1, dt * 16))
        p.jumpStageTimer -= dt
        if (p.jumpStageTimer <= 0) {
          p.jumpStage = "air"
          p.jumpVy = (p.pendingJumpPower || 0.88)
          p.crouchAmt = 0
        }
      } else if (p.jumpStage === "air") {
        p.jumpY += p.jumpVy * dt
        p.jumpVy -= 2.95 * dt // snappy gravity
        if (p.jumpY <= 0) {
          p.jumpY = 0
          p.jumpVy = 0
          p.jumpStage = "land"
          p.jumpStageTimer = 0.16
          p.crouchAmt = 0.85
        }
      } else if (p.jumpStage === "land") {
        p.crouchAmt = lerp(p.crouchAmt, 0, Math.min(1, dt * 11))
        p.jumpStageTimer -= dt
        if (p.jumpStageTimer <= 0) {
          p.jumpStage = "none"
          p.crouchAmt = 0
        }
      } else {
        p.crouchAmt = lerp(p.crouchAmt, 0, Math.min(1, dt * 8))
      }

      // ── Coupled State (Walking / Swaying Together Connected by IK!) ───────
      if (p.coupledWithId) {
        const partner = agents.find(o => o.id === p.coupledWithId && o.state !== "dissolving" && o.state !== "waiting")
        p.coupleTimer -= dt
        if (!partner || p.coupleTimer <= 0) {
          p.coupledWithId = null
          p.interactCooldown = 3.2
        } else {
          // Face partner & sway/move gently together
          const dx = partner.x - p.x
          p.facing = lerp(p.facing, dx >= 0 ? 1 : -1, Math.min(1, dt * 6))
          p.speedBlend = lerp(p.speedBlend, 0.35, Math.min(1, dt * 4))
          p.gaitPhase += dt * 3.2 * speedMul
          // Keep comfortable coupling distance (~0.11..0.15)
          const ideal = 0.125
          if (Math.abs(dx) > ideal + 0.02) p.x += Math.sign(dx) * dt * 0.05
          else if (Math.abs(dx) < ideal - 0.02) p.x -= Math.sign(dx) * dt * 0.04
          p.x = clamp(p.x, 0.10, 0.90)
          continue
        }
      }

      // ── Action Mode Selection ─────────────────────────────────────────────
      if (moveMode === "walk") p.moveAction = "walk"
      else if (moveMode === "run") p.moveAction = "run"
      else if (moveMode === "dance") p.moveAction = "dance"
      else if (moveMode === "jump") {
        p.moveAction = "walk"
        if (p.jumpStage === "none" && rng() < dt * 1.15) startJump(p, 1.05)
      } else {
        // Autonomous organic variety: walk, run, occasional jumps & expressive gestures!
        p.actionTimer -= dt
        if (p.actionTimer <= 0) {
          const r = rng()
          if (r < 0.52) p.moveAction = "walk"
          else if (r < 0.78) p.moveAction = "run"
          else p.moveAction = "dance"
          p.actionTimer = randRange(2.2, 5.2, rng)
        }
        if (p.jumpStage === "none" && p.state === "walking" && rng() < dt * (p.moveAction === "run" ? 0.42 : 0.18)) {
          startJump(p, p.moveAction === "run" ? 1.05 : 0.85)
        }
      }

      if (p.state === "idle") {
        p.speedBlend = lerp(p.speedBlend, 0, Math.min(1, dt * 4.5))
        p.headLook = Math.sin(p.breathPhase * 0.9 + p.noiseSeed) * 0.85
        p.idleTimer -= dt
        if (p.idleTimer <= 0) {
          const flip = p.x > 0.68 ? -1 : (p.x < 0.32 ? 1 : (rng() < 0.65 ? -p.dir : p.dir))
          p.dir = flip
          p.targetX = p.dir > 0
            ? clamp(p.x + randRange(0.26, 0.56, rng), 0.52, 0.88)
            : clamp(p.x - randRange(0.26, 0.56, rng), 0.12, 0.48)
          p.state = "walking"
        }
        continue
      }

      // ── Active Locomotion (walk / run / dance + horizontal recoil vx) ────
      p.headLook = lerp(p.headLook, 0, Math.min(1, dt * 4))
      p.facing = lerp(p.facing, p.dir, Math.min(1, dt * 5.4))
      const aligned = Math.abs(p.facing - p.dir) < 0.40 ? 1 : 0.38
      const actionSpeedMul = p.moveAction === "run" ? 1.72 : (p.moveAction === "dance" ? 0.25 : 1.0)
      p.speedBlend = lerp(p.speedBlend, p.moveAction === "dance" ? 0.85 : aligned, Math.min(1, dt * 4.5))

      const effWalkSpd = p.walkSpeed * actionSpeedMul * speedMul * p.depthScale * p.speedBlend
      p.x += (p.dir * effWalkSpd + p.vx) * dt
      p.vx *= Math.pow(0.06, dt) // smooth friction damping on collision recoil

      const strideMeters = Math.max(0.06, p.strideLen * 0.48 * p.depthScale * 0.56)
      const gaitRate = p.moveAction === "dance"
        ? dt * 4.4 * speedMul
        : ((effWalkSpd * dt) / strideMeters) * Math.PI * 1.15 * p.cadenceMul
      p.gaitPhase += gaitRate

      const reachedTarget = (p.dir > 0 && p.x >= p.targetX) || (p.dir < 0 && p.x <= p.targetX)
      const hitEdge = p.x <= 0.09 || p.x >= 0.91
      if (reachedTarget || hitEdge) {
        p.x = clamp(p.x, 0.09, 0.91)
        p.walksRemaining -= 1
        if (autoCycle && p.walksRemaining <= 0) {
          p.state = "dissolving"
        } else if (rng() < 0.32 && moveMode !== "run") {
          p.state = "idle"
          p.idleTimer = randRange(0.9, 2.1, rng)
        } else {
          p.dir = -p.dir
          p.targetX = p.dir > 0 ? randRange(0.56, 0.88, rng) : randRange(0.12, 0.44, rng)
        }
      }
    }

    // 2. Pairwise Collisions, Vault-Jumps, Couplings & Mutation Contagion!
    couplingLinks = []
    if (interact && agents.length >= 2) {
      for (let i = 0; i < agents.length; i++) {
        const a = agents[i]
        if (a.state === "waiting" || a.state === "dissolving" || a.buildProgress < 0.75) continue
        for (let j = i + 1; j < agents.length; j++) {
          const b = agents[j]
          if (b.state === "waiting" || b.state === "dissolving" || b.buildProgress < 0.75) continue

          if (a.coupledWithId === b.id && b.coupledWithId === a.id) {
            couplingLinks.push({ aId: a.id, bId: b.id, strength: clamp(a.coupleTimer / 1.5, 0.2, 1) })
            continue
          }

          if (a.interactCooldown > 0 || b.interactCooldown > 0 || a.coupledWithId || b.coupledWithId) continue
          const dx = b.x - a.x
          const dist = Math.abs(dx)
          const airDiff = Math.abs((a.jumpY || 0) - (b.jumpY || 0))
          if (dist < 0.105 && airDiff < 0.14) {
            const roll = rng()
            const sgn = dx >= 0 ? 1 : -1
            if (roll < 0.42) {
              // ACOPLAMENTO / SIMBIOSE!
              const dur = randRange(2.4, 4.6, rng)
              a.coupledWithId = b.id
              b.coupledWithId = a.id
              a.coupleTimer = dur
              b.coupleTimer = dur
              a.state = "walking"; b.state = "walking"
              if (mutationAmt > 0.25) {
                a.mutationPulse = Math.max(a.mutationPulse, 0.65)
                b.mutationPulse = Math.max(b.mutationPulse, 0.65)
              }
              couplingLinks.push({ aId: a.id, bId: b.id, strength: 1 })
              totalCouplings++
            } else if (roll < 0.72) {
              // COLISÃO FÍSICA + REBOTE!
              a.vx = -sgn * 0.28
              b.vx = sgn * 0.28
              a.recoilTimer = 0.42; b.recoilTimer = 0.42
              a.recoilLean = -sgn; b.recoilLean = sgn
              a.dir = -sgn; b.dir = sgn
              a.interactCooldown = 2.0; b.interactCooldown = 2.0
              if (mutationAmt > 0.15) {
                a.mutationPulse = 0.85
                b.mutationPulse = 0.85
              }
              totalCollisions++
            } else {
              // SALTO POR CIMA DO OUTRO CORPO!
              startJump(a, 1.12)
              b.crouchAmt = 0.7
              a.interactCooldown = 2.0; b.interactCooldown = 2.0
              totalCollisions++
            }
          }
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
    ctx.strokeStyle = color
    ctx.lineWidth = lineW
    ctx.beginPath()
    ctx.moveTo(a.x, a.y)
    ctx.lineTo(lerp(a.x, b.x, t), lerp(a.y, b.y, t))
    ctx.stroke()
  }

  function drawJoint(ctx, pt, prog, appearT, radius, color) {
    const t = smoothstep(appearT, appearT + 0.14, prog)
    if (t <= 0.01) return
    const pulse = t < 0.99 ? (1 + (1 - t) * 0.85) : 1
    ctx.fillStyle = color
    ctx.beginPath()
    ctx.arc(pt.x, pt.y, radius * t * pulse, 0, Math.PI * 2)
    ctx.fill()
  }

  function drawToCanvas(ctx, W, H, opts = {}) {
    if (!ctx || !W || !H) return
    const style = opts.style || "hybrid"
    const scaleMul = clamp(Number(opts.scale ?? 1.0), 0.35, 1.85)
    const offsetX = Number(opts.offsetX || 0)
    const offsetY = Number(opts.offsetY || 0)
    const fillHex = opts.fillColor || "#ffffff"
    const mutationAmt = clamp(Number(opts.mutation ?? 0), 0, 1)
    const beat = clamp(Number(opts.beat ?? 0), 0, 1.2)
    const clear = opts.clear !== false
    const aspect = W / Math.max(1, H)

    if (clear) ctx.clearRect(0, 0, W, H)

    ctx.save()
    ctx.lineCap = "round"
    ctx.lineJoin = "round"

    const mapPt = (pt) => ({
      x: (pt.x + offsetX) * W,
      y: (pt.y + offsetY) * H,
    })

    // First pass: evaluate poses (using partner's previous chest/wrist for IK coupling!)
    const posesById = new Map()
    for (const p of agents) {
      if (p.state === "waiting" || p.buildProgress <= 0.01) continue
      let coupledTarget = null
      if (p.coupledWithId) {
        const partner = agents.find(o => o.id === p.coupledWithId)
        if (partner && partner.lastPose) {
          coupledTarget = {
            x: (p.x + partner.x) * 0.5,
            y: (partner.lastPose.chest.y + partner.lastPose.pelvis.y) * 0.5,
          }
        }
      }
      const pose = evaluatePersonaPose(p, 0.68 * scaleMul, aspect, {
        mutation: mutationAmt,
        coupledTarget,
        beat,
      })
      p.lastPose = pose
      posesById.set(p.id, { p, pose })
    }

    // Second pass: draw active coupling energy bridges between coupled bodies!
    for (const lk of couplingLinks) {
      const A = posesById.get(lk.aId)
      const B = posesById.get(lk.bId)
      if (!A || !B) continue
      const cA = mapPt(A.pose.chest), cB = mapPt(B.pose.chest)
      const pA = mapPt(A.pose.pelvis), pB = mapPt(B.pose.pelvis)
      const wA = mapPt(A.p.facing >= 0 ? A.pose.rWrist : A.pose.lWrist)
      const wB = mapPt(B.p.facing >= 0 ? B.pose.rWrist : B.pose.lWrist)
      ctx.save()
      ctx.strokeStyle = fillHex
      ctx.globalAlpha = 0.88 * lk.strength
      ctx.lineWidth = Math.max(2.5, H * 0.012)
      ctx.beginPath()
      ctx.moveTo(wA.x, wA.y); ctx.lineTo(wB.x, wB.y)
      ctx.stroke()
      ctx.globalAlpha = 0.52 * lk.strength
      ctx.lineWidth = Math.max(1.8, H * 0.007)
      ctx.beginPath()
      ctx.moveTo(cA.x, cA.y); ctx.lineTo(cB.x, cB.y)
      ctx.moveTo(pA.x, pA.y); ctx.lineTo(pB.x, pB.y)
      ctx.stroke()
      ctx.restore()
    }

    // Third pass: render each persona's anatomy (silhouette, skeleton, or hybrid)
    for (const { p, pose } of posesById.values()) {
      const prog = p.buildProgress
      const unitPx = pose.H * H
      const thickMul = pose.limbThick || 1

      if (style === "silhouette" || style === "hybrid") {
        const silAlpha = style === "hybrid" ? 0.62 : 1.0
        ctx.save()
        ctx.fillStyle = fillHex
        for (const cap of pose.capsules) {
          const ca = smoothstep(cap.t, cap.t + 0.22, prog)
          if (ca <= 0.01) continue
          ctx.globalAlpha = silAlpha * ca
          const a = mapPt(cap.a)
          const b = mapPt(cap.b)
          const cThick = cap.isTorso ? Math.min(1.18, thickMul) : thickMul
          drawCapsule(ctx, a.x, a.y, b.x, b.y, unitPx * cap.r1 * cThick, unitPx * cap.r2 * cThick)
        }
        for (const hd of pose.heads) {
          const ha = smoothstep(hd.t, hd.t + 0.20, prog)
          if (ha <= 0.01) continue
          ctx.globalAlpha = silAlpha * ha
          const hp = mapPt(hd.pt)
          ctx.beginPath()
          ctx.arc(hp.x, hp.y, Math.max(4, hd.r * H), 0, Math.PI * 2)
          ctx.fill()
        }
        ctx.restore()
      }

      if (style === "skeleton" || style === "hybrid") {
        const boneBase = Math.max(2.6, unitPx * (style === "skeleton" ? 0.032 : 0.025) * Math.sqrt(thickMul))
        const nodeBase = Math.max(3.2, unitPx * (style === "skeleton" ? 0.034 : 0.027) * Math.sqrt(thickMul))
        for (const bn of pose.bones) {
          drawBone(ctx, mapPt(bn.a), mapPt(bn.b), prog, bn.s, bn.e, boneBase * (bn.w || 1), fillHex)
        }
        for (const hd of pose.heads) {
          const ht = smoothstep(hd.t, hd.t + 0.22, prog)
          if (ht <= 0.02) continue
          const hp = mapPt(hd.pt)
          ctx.strokeStyle = fillHex
          ctx.lineWidth = boneBase * 1.05
          ctx.beginPath()
          ctx.arc(hp.x, hp.y, Math.max(4, hd.r * H * ht), 0, Math.PI * 2)
          ctx.stroke()
        }
        for (const jt of pose.joints) {
          drawJoint(ctx, mapPt(jt.pt), prog, jt.t, nodeBase * (jt.r || 1), fillHex)
        }
      }
    }

    ctx.restore()
  }

  function getSnapshot() {
    return agents.map((a) => ({
      id: a.id,
      bodyType: a.bodyType,
      state: a.state,
      moveAction: a.moveAction,
      jumpY: Number((a.jumpY || 0).toFixed(3)),
      coupledWithId: a.coupledWithId,
      x: Number(a.x.toFixed(3)),
      groundY: Number(a.groundY.toFixed(3)),
      dir: a.dir,
      buildProgress: Number(a.buildProgress.toFixed(2)),
    }))
  }

  function getInteractionStats() {
    return { totalCollisions, totalCouplings, activeCouplings: couplingLinks.length }
  }

  return {
    step,
    drawToCanvas,
    rebuildAll,
    ensureCount: (c) => ensureCountAndBody(c, activeBodyType),
    triggerJumpAll,
    triggerMutateAll,
    triggerCouplePair,
    getSnapshot,
    getInteractionStats,
  }
}
