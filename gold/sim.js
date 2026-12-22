// Spiral gold wheel, simulated with the Rapier 3D rigid-body engine.
// The plate is the XY plane (+Z = out of the plate, -Y = downhill). Lengths: wheel radius = 10.
// There is NO rule that says "gold goes in, sand goes out". Every grain obeys the same forces;
// the only differences between materials are real densities (relative to water = 1).
export const R = 10, HOLE = 1.5, PITCH = 1.7, STARTS = 2, RIDGE_H = 0.34, TILT = Math.PI / 4;
export const MATERIALS = [
  { name: 'sand', rho: 2.65, r: [0.17, 0.23] },   // 石英砂
  { name: 'black', rho: 5.2, r: [0.16, 0.2] },    // 砂鉄（磁鉄鉱）
  { name: 'gold', rho: 19.3, r: [0.2, 0.26] },    // 金
];
const GRAV = 55;
export const defaults = { water: 4, drag: 40, turb: 0.35, mu: 0.45, tilt: TILT, sub: 2 };
const B = PITCH * STARTS / (2 * Math.PI);          // radius lost per radian (counter-clockwise)
export const ROUT = R - 0.35;
export function ridgePoint(k, t) {                  // k-th riffle, t = angle travelled from the rim
  const r = ROUT - B * t, a = t + k * 2 * Math.PI / STARTS;
  return [r, a];
}
export const RIDGE_T = (ROUT - HOLE - 0.12) / B;
// triangular riffle: steep inner face (gold rests on it), gentler outer face
export const PROFILE = [[-0.2, 0], [-0.05, RIDGE_H], [0.05, RIDGE_H], [0.2, 0]];
export function ridgeMesh(k, n = 150) {
  const v = [], idx = [], m = PROFILE.length;
  for (let i = 0; i <= n; i++) {
    const t = RIDGE_T * i / n, [r, a] = ridgePoint(k, t);
    const taper = Math.min(1, (n - i) / 4 + 0.15);
    for (const [dr, z] of PROFILE) v.push((r + dr) * Math.cos(a), (r + dr) * Math.sin(a), z ? z * taper : -0.05);
  }
  for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) {
    const a = i * m + j, b = i * m + (j + 1) % m, c = a + m, d = b + m;
    idx.push(a, b, c, b, d, c);
  }
  idx.push(0, 2, 1, 0, 3, 2); const e = n * m; idx.push(e, e + 1, e + 2, e, e + 2, e + 3);
  return { v: new Float32Array(v), idx: new Uint32Array(idx) };
}

export function createSim(RAPIER, max = 700, opts = {}) {
  const P = { ...defaults, ...opts };
  const world = new RAPIER.World({ x: 0, y: -GRAV * Math.sin(P.tilt), z: -GRAV * Math.cos(P.tilt) });
  world.timestep = 1 / 60 / P.sub;
  const wheel = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased());
  const SEG = 32;
  for (let i = 0; i < SEG; i++) {
    const p = [];
    for (const a of [i, i + 1]) for (const r of [HOLE, R]) for (const z of [0, -1.2])
      p.push(r * Math.cos(a * 2 * Math.PI / SEG), r * Math.sin(a * 2 * Math.PI / SEG), z);
    world.createCollider(RAPIER.ColliderDesc.convexHull(new Float32Array(p)).setFriction(P.mu), wheel);
  }
  for (let k = 0; k < STARTS; k++) {
    const m = ridgeMesh(k);
    world.createCollider(RAPIER.ColliderDesc.trimesh(m.v, m.idx).setFriction(P.mu), wheel);
  }
  // catch cup behind the hole
  const cup = world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
  world.createCollider(RAPIER.ColliderDesc.cuboid(2.4, 2.4, 0.3).setTranslation(0, 0, -3.5), cup);
  for (let i = 0; i < 12; i++) {
    const a = i * Math.PI / 6, q = { x: 0, y: 0, z: Math.sin(a / 2), w: Math.cos(a / 2) };
    world.createCollider(RAPIER.ColliderDesc.cuboid(0.3, 0.6, 1.1).setTranslation(2.1 * Math.cos(a), 2.1 * Math.sin(a), -2.3).setRotation(q), cup);
  }
  const grains = [];                                // {b, m, r, inCup, x,y,z}
  const stats = { fed: [0, 0, 0], cup: [0, 0, 0], lost: [0, 0, 0] };
  let angle = 0;

  function add(m, x, y, z) {
    if (grains.length >= max) return false;
    const mat = MATERIALS[m], r = mat.r[0] + Math.random() * (mat.r[1] - mat.r[0]);
    const b = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(x, y, z)
      .setGravityScale((mat.rho - 1) / mat.rho).setAngularDamping(3));
    world.createCollider(RAPIER.ColliderDesc.ball(r).setDensity(mat.rho).setFriction(P.mu).setRestitution(0.05), b);
    grains.push({ b, m, r, inCup: false, x, y, z, tone: Math.random() });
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
      if (!g.inCup) {
        if (rr < 2.4 && p.z < -0.9) { g.inCup = true; stats.cup[g.m]++; }
        else if (p.z < -2.5 || rr > R + 5) { stats.lost[g.m]++; world.removeRigidBody(g.b); grains[i] = grains[grains.length - 1]; grains.pop(); }
      }
    }
  }
  return { world, wheel, grains, stats, add, step, waterAt, P, get angle() { return angle; } };
}
