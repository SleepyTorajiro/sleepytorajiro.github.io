// Spiral gold wheel, simulated with the Rapier 3D rigid-body engine.
// The plate is the XY plane (+Z = out of the plate, -Y = downhill). Lengths: wheel radius = 10.
// There is NO rule that says "gold goes in, sand goes out". Every grain obeys the same forces;
// the only differences between materials are real densities (relative to water = 1).
export const R = 10, HOLE = 1.5, PITCH = 1.7, STARTS = 2, RIDGE_H = 0.34, TILT = Math.PI / 4;
export const MATERIALS = [
  { name: 'sand', rho: 2.65, r: [0.077, 0.104] },   // 石英砂
  { name: 'black', rho: 5.2, r: [0.072, 0.09] },    // 砂鉄（磁鉄鉱）
  { name: 'gold', rho: 19.3, r: [0.096, 0.125] },    // 金
];
const GRAV = 55;
export const AUTO_RPM = 14, CUP_R = 1.65, CUP_D = 1.7;   // the catch cup behind the hole
export const defaults = { water: 4, drag: 40, turb: 0.35, mu: 0.45, tilt: TILT, sub: 1 };
const B = PITCH * STARTS / (2 * Math.PI);          // radius lost per radian (counter-clockwise)
export const ROUT = R - 0.35;
export function ridgePoint(k, t) {                  // k-th riffle, t = angle travelled from the rim
  const r = ROUT - B * t, a = t + k * 2 * Math.PI / STARTS;
  return [r, a];
}
export const RIDGE_T = (ROUT - HOLE - 0.12) / B;
// triangular riffle: steep inner face (gold rests on it), gentler outer face
export const PROFILE = [[-0.6*RIDGE_H, 0], [-0.15*RIDGE_H, RIDGE_H], [0.15*RIDGE_H, RIDGE_H], [0.6*RIDGE_H, 0]];
export function ridgeMesh(k, n = 90) {
  const v = [], idx = [], m = PROFILE.length;
  for (let i = 0; i <= n; i++) {
    const t = RIDGE_T * i / n, [r, a] = ridgePoint(k, t);
    const taper = Math.min(1, (n - i) * 90 / n / 4 + 0.15);
    for (const [dr, z] of PROFILE) v.push((r + dr) * Math.cos(a), (r + dr) * Math.sin(a), z ? z * taper : -0.05);
  }
  for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) {
    const a = i * m + j, b = i * m + (j + 1) % m, c = a + m, d = b + m;
    idx.push(a, b, c, b, d, c);
  }
  idx.push(0, 2, 1, 0, 3, 2); const e = n * m; idx.push(e, e + 1, e + 2, e, e + 2, e + 3);
  return { v: new Float32Array(v), idx: new Uint32Array(idx) };
}

// collision groups (membership << 16 | collides with)
const PLATE = 0x00020001, ON = 0x00010003, OFF = 0x00010005, CUP = 0x00040001;
export function createSim(RAPIER, max = 700, opts = {}) {
  const P = { ...defaults, ...opts };
  const world = new RAPIER.World({ x: 0, y: -GRAV * Math.sin(P.tilt), z: -GRAV * Math.cos(P.tilt) });
  world.timestep = 1 / 60 / P.sub;
  const wheel = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased());
  // the plate face: one flat slab that grains stop touching once their centre is past the rim or over the hole
  world.createCollider(RAPIER.ColliderDesc.cuboid(R + 1, R + 1, 1).setTranslation(0, 0, -1).setFriction(P.mu).setCollisionGroups(PLATE), wheel);
  for (let k = 0; k < STARTS; k++) {
    const m = ridgeMesh(k);
    world.createCollider(RAPIER.ColliderDesc.trimesh(m.v, m.idx).setFriction(P.mu).setCollisionGroups(PLATE), wheel);
  }
  // catch cup behind the hole
  const cup = world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
  world.createCollider(RAPIER.ColliderDesc.cuboid(2.4, 2.4, 0.3).setTranslation(0, 0, -CUP_D - 0.3).setCollisionGroups(CUP), cup);
  for (let i = 0; i < 24; i++) {
    const a = i * Math.PI / 12, q = { x: 0, y: 0, z: Math.sin(a / 2), w: Math.cos(a / 2) };
    world.createCollider(RAPIER.ColliderDesc.cuboid(0.3, 0.27, CUP_D / 2 + 0.2).setTranslation((CUP_R + 0.3) * Math.cos(a), (CUP_R + 0.3) * Math.sin(a), -CUP_D / 2).setRotation(q).setCollisionGroups(CUP), cup);
  }
  const grains = [];                                // {b, m, r, inCup, x,y,z}
  const stats = { fed: [0, 0, 0], cup: [0, 0, 0], lost: [0, 0, 0] };
  let angle = 0;

  function add(m, x, y, z) {
    if (grains.length >= max) return false;
    const mat = MATERIALS[m], r = mat.r[0] + Math.random() * (mat.r[1] - mat.r[0]);
    const b = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(x, y, z)
      .setGravityScale((mat.rho - 1) / mat.rho).setAngularDamping(3));
    const c = world.createCollider(RAPIER.ColliderDesc.ball(r).setDensity(mat.rho).setFriction(P.mu).setRestitution(0.05).setCollisionGroups(ON), b);
    grains.push({ b, c, off: false, still: 0, m, r, inCup: false, x, y, z, tone: Math.random() });
    stats.fed[m]++;
    return true;
  }
  function waterAt(x, y, z) {                       // sheet of wash water running down the lower half
    if (z > 1.3 || z < -0.2) return 0;
    const top = Math.min(1, Math.max(0, (0.5 - y) / 1.5)), side = Math.max(0, 1 - Math.pow(Math.abs(x) / 8, 4));
    return P.water * top * side * Math.min(1, z / RIDGE_H); // slow next to the plate, fast on top
  }
  function forces(dt) {
    for (const g of grains) {
      if (g.inCup || g.b.isSleeping()) continue;
      const p = g.b.translation(); g.x = p.x; g.y = p.y; g.z = p.z;
      const u = waterAt(p.x, p.y, p.z); if (!u) continue;
      const v = g.b.linvel(), rho = MATERIALS[g.m].rho, k = 1 - Math.exp(-P.drag * dt * (0.2 / g.r) / rho);
      const t = P.turb * u, dx = (Math.random() - 0.5) * 2 * t, dy = -u + (Math.random() - 0.5) * 2 * t, dz = (Math.random() - 0.5) * 2 * t;
      g.b.setLinvel({ x: v.x + (dx - v.x) * k, y: v.y + (dy - v.y) * k, z: v.z + (dz - v.z) * k }, true);
    }
  }
  function step(targetAngle) {                      // one 60 Hz frame
    const a0 = angle, dt = world.timestep;
    for (let s = 1; s <= P.sub; s++) {
      const a = a0 + (targetAngle - a0) * s / P.sub;
      wheel.setNextKinematicRotation({ x: 0, y: 0, z: Math.sin(a / 2), w: Math.cos(a / 2) });
      forces(dt); world.step();
    }
    angle = targetAngle;
    for (let i = grains.length - 1; i >= 0; i--) {
      const g = grains[i], p = g.b.translation(); g.x = p.x; g.y = p.y; g.z = p.z;
      const rr = Math.hypot(p.x, p.y);
      if (!g.off && (rr > R || rr < HOLE)) { g.off = true; g.c.setCollisionGroups(OFF); }
      if (g.inCup) { if (g.still < 90 && ++g.still === 90) g.b.setBodyType(RAPIER.RigidBodyType.Fixed, false); } // settled in the cup
      else {
        if (rr < CUP_R + 0.1 && p.z < -0.5) { g.inCup = true; stats.cup[g.m]++; }
        else if (p.z < -2.5 || rr > R + 5) { stats.lost[g.m]++; world.removeRigidBody(g.b); grains[i] = grains[grains.length - 1]; grains.pop(); }
      }
    }
  }
  function dropFromCup(n) {                         // the cup is full: take out the oldest settled grains, gold last
    for (const gold of [false, true]) for (let i = 0; i < grains.length && n > 0; i++) {
      const g = grains[i]; if (g.still < 90 || (g.m === 2) !== gold) continue;
      world.removeRigidBody(g.b); grains.splice(i--, 1); n--;
    }
  }
  return { dropFromCup, world, wheel, grains, stats, add, step, waterAt, P, get angle() { return angle; } };
}
