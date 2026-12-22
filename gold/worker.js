// Runs the physics off the main thread, so drawing stays smooth with many fine grains.
import RAPIER from './vendor/rapier3d-simd.min.js';
import { createSim, AUTO_RPM } from './sim.js';

const POUR_RATE = 230, START_LOAD = 500;            // grains per second / grains tipped in at the start
const MAX = 2100, CUP_MAX = 500, STRIDE = 10;
let sim = null, id = 0, load = 0, acc = 0, fed = 0, cap = 900, cost = 0;

function feedOne() {                                // pay dirt: 1 gold and 3 iron-sand grains in every 25
  const n = fed % 25, m = n === 11 ? 2 : n === 3 || n === 14 || n === 20 ? 1 : 0;
  if (sim.add(m, (Math.random() - 0.5) * 4.4, -3.6 + (Math.random() - 0.5) * 1.6, 0.6 + Math.random() * 0.8)) fed++;
}
function tick(d) {                                  // 1/60 s
  let on = 0, cup = 0; for (const g of sim.grains) g.inCup ? cup++ : on++;
  if (load > 0 || d.pour) {
    acc += POUR_RATE / 60;
    while (acc >= 1) { acc--; if (on < cap) { feedOne(); on++; if (load > 0) load--; } }
  }
  if (cup > CUP_MAX) sim.dropFromCup(cup - CUP_MAX);
  if (d.auto) sim.step(sim.angle - AUTO_RPM * 2 * Math.PI / 3600);
  // follow the hand directly; only a violent jerk is spread over a few frames
  else sim.step(sim.angle + Math.max(-0.25, Math.min(0.25, d.target - sim.angle)));
}
onmessage = ({ data: d }) => {
  if (d.type === 'begin') {
    if (sim) sim.world.free();
    sim = createSim(RAPIER, MAX); id = d.id; load = START_LOAD; acc = 0; fed = (Math.random() * 25) | 0;
    return;
  }
  sim.P.water = d.water;
  const t0 = performance.now(); for (let i = 0; i < d.n; i++) tick(d);
  // on a slow phone, keep fewer grains on the wheel instead of dropping to slow motion
  cost += ((performance.now() - t0) / d.n - cost) * 0.05;
  if (cost > 13) cap = Math.max(450, cap - 3); else if (cost < 9) cap = Math.min(1300, cap + 1);
  const b = new Float32Array(sim.grains.length * STRIDE); let o = 0;
  for (const g of sim.grains) {
    const q = g.b.rotation();
    b[o] = g.x; b[o + 1] = g.y; b[o + 2] = g.z; b[o + 3] = q.x; b[o + 4] = q.y; b[o + 5] = q.z; b[o + 6] = q.w; b[o + 7] = g.r; b[o + 8] = g.m; b[o + 9] = g.tone; o += STRIDE;
  }
  postMessage({ id, n: d.n, angle: sim.angle, stats: sim.stats, grains: b, cost, cap }, [b.buffer]);
};
RAPIER.init({}).then(() => postMessage({ ready: true }), () => postMessage({ failed: true }));
