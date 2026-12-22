import RAPIER from './vendor/rapier3d.min.js';
import * as T from './vendor/three.min.js';
import { createSim, ridgeMesh, R, HOLE, STARTS } from './sim.js';

const $ = id => document.getElementById(id);
const LIMIT = 90, AUTO_RPM = 14, POUR_RATE = 45, ON_WHEEL_MAX = 320, CUP_MAX = 260, MAX = 720;
const START_LOAD = 110;                            // grains poured in at the start of a run

// ---------- scene ----------
const renderer = new T.WebGLRenderer({ canvas: $('stage'), antialias: true });
renderer.toneMapping = T.ACESFilmicToneMapping;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = T.PCFShadowMap;
const scene = new T.Scene(); scene.background = new T.Color('#17211c');
scene.environment = new T.PMREMGenerator(renderer).fromScene(new T.RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.45;
const cam = new T.PerspectiveCamera(32, 1, 1, 200);
const sun = new T.DirectionalLight('#fff3da', 2.6);
sun.position.set(-9, 12, 20); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -12, right: 12, top: 12, bottom: -12, near: 5, far: 45 });
sun.shadow.normalBias = 0.05; scene.add(sun);

const wheel = new T.Group(); scene.add(wheel);
const green = new T.MeshStandardMaterial({ color: '#0f4a29', roughness: 0.8, side: T.DoubleSide });
const face = new T.Mesh(new T.RingGeometry(HOLE, R, 96, 1), green); face.receiveShadow = true; wheel.add(face);
const tube = (r0, r1, h, z, mat) => { const m = new T.Mesh(new T.CylinderGeometry(r0, r1, h, 72, 1, true), mat); m.rotation.x = Math.PI / 2; m.position.z = z; return m; };
wheel.add(tube(R, R, 1.2, -0.6, green), tube(HOLE, HOLE, 1.2, -0.6, green));
const ridgeMat = new T.MeshStandardMaterial({ color: '#2f8550', roughness: 0.6, flatShading: true });
for (let k = 0; k < STARTS; k++) {
  const m = ridgeMesh(k), g = new T.BufferGeometry();
  g.setAttribute('position', new T.BufferAttribute(m.v, 3)); g.setIndex(new T.BufferAttribute(m.idx, 1)); g.computeVertexNormals();
  const mesh = new T.Mesh(g, ridgeMat); mesh.castShadow = mesh.receiveShadow = true; wheel.add(mesh);
}
// paint marks on the edge, so the turning is visible
const paint = new T.MeshBasicMaterial({ color: '#dfeee2' });
for (let i = 0; i < 12; i++) {
  const a = i * Math.PI / 6, m = new T.Mesh(new T.PlaneGeometry(i % 3 ? 0.12 : 0.22, 0.26), paint);
  m.position.set(Math.cos(a) * (R - 0.14), Math.sin(a) * (R - 0.14), 0.02); m.rotation.z = a - Math.PI / 2; wheel.add(m);
}
// catch cup
const dark = new T.MeshStandardMaterial({ color: '#59636b', roughness: 0.8, side: T.DoubleSide });
const cupFloor = new T.Mesh(new T.RingGeometry(0, 2.1, 40), dark); cupFloor.position.z = -3.2;
scene.add(cupFloor, tube(1.85, 1.85, 2.2, -2.2, dark));
// spray bar and its nozzles
const steel = new T.MeshStandardMaterial({ color: '#aeb8bd', metalness: 0.9, roughness: 0.3 });
const bar = new T.Mesh(new T.CylinderGeometry(0.2, 0.2, 15, 16), steel); bar.rotation.z = Math.PI / 2; bar.position.set(0, 2.2, 1.5); bar.castShadow = true; scene.add(bar);
for (let i = -6; i <= 6; i++) { const n = new T.Mesh(new T.ConeGeometry(0.16, 0.42, 10), steel); n.position.set(i * 1.12, 1.95, 1.4); scene.add(n); }
// the water film: same region and speed profile as sim.waterAt
const waterMat = new T.ShaderMaterial({
  transparent: true, depthWrite: false, uniforms: { t: { value: 0 }, w: { value: 4 } },
  vertexShader: 'varying vec2 p;void main(){p=(modelMatrix*vec4(position,1.)).xy;gl_Position=projectionMatrix*viewMatrix*modelMatrix*vec4(position,1.);}',
  fragmentShader: `varying vec2 p;uniform float t,w;
  float h(vec2 i){return fract(sin(dot(i,vec2(127.1,311.7)))*43758.5453);}
  float n(vec2 x){vec2 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
  void main(){float r=length(p);if(r>10.||r<1.5)discard;
  float a=smoothstep(1.8,.6,p.y)*max(0.,1.-pow(abs(p.x)/8.,4.));
  float s=n(vec2(p.x*3.2+n(p*.8)*1.5,p.y*.55+t))*.6+n(vec2(p.x*7.,p.y*1.1+t*1.6))*.4;
  float k=clamp(w/6.,0.,1.);
  gl_FragColor=vec4(mix(vec3(.45,.72,.85),vec3(1.),smoothstep(.62,.85,s)),a*k*(.10+.5*smoothstep(.55,.85,s)));}`,
});
const water = new T.Mesh(new T.PlaneGeometry(20, 12), waterMat); water.position.set(0, -4.2, 0.45); scene.add(water);
// grains
const SAND = ['#d9bd8c', '#c49e68', '#e8d6b0', '#a98457'].map(c => new T.Color(c));
const inst = [
  new T.InstancedMesh(new T.DodecahedronGeometry(1.06), new T.MeshStandardMaterial({ roughness: 0.75, flatShading: true }), MAX),
  new T.InstancedMesh(new T.DodecahedronGeometry(1.06), new T.MeshStandardMaterial({ color: '#23262b', roughness: 0.35, metalness: 0.5, flatShading: true }), MAX),
  new T.InstancedMesh(new T.IcosahedronGeometry(1.1), new T.MeshStandardMaterial({ color: '#ffc21a', roughness: 0.22, metalness: 0.85, emissive: '#7a4a00', emissiveIntensity: 0.55, flatShading: true }), MAX),
];
for (const m of inst) { m.instanceMatrix.setUsage(T.DynamicDrawUsage); m.castShadow = m.receiveShadow = true; m.frustumCulled = false; m.count = 0; scene.add(m); }
inst[0].setColorAt(0, SAND[0]);

// ---------- input: phone turned like a steering wheel, or a finger/mouse drag ----------
const iOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
let phone = null;                                   // unwrapped roll of the phone, radians, counter-clockwise +
let phoneT = 0, lastMotion = 0, phone0 = null, lastRoll = null;
const agree = { alpha: 0, gamma: 0 };
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
addEventListener('devicemotion', e => {
  const g = e.accelerationIncludingGravity; if (!g || g.x == null) return;
  const s = iOS ? 1 : -1, gx = g.x * s, gy = g.y * s, now = performance.now();
  const upright = Math.hypot(gx, gy) > 4;           // lying flat: the direction of "down" is not readable
  const roll = -(Math.atan2(gy, gx) + Math.PI / 2);
  if (phone === null) { if (!upright) return; phone = wrap(roll); lastMotion = now; phoneT = now; return; }
  const dt = Math.min(0.1, (now - lastMotion) / 1000); lastMotion = now; phoneT = now;
  // browsers disagree on which field holds the turn about the screen axis, so use the one that
  // has been agreeing with the direction gravity turns
  const rr = e.rotationRate; let gyro = false;
  if (rr && rr.alpha != null && rr.gamma != null) {
    const d = upright && lastRoll !== null ? wrap(roll - lastRoll) : 0;
    agree.alpha = agree.alpha * 0.995 + rr.alpha * d; agree.gamma = agree.gamma * 0.995 + rr.gamma * d;
    const f = agree.gamma > agree.alpha ? 'gamma' : 'alpha';
    if (agree[f] > 4) { gyro = true; phone += rr[f] * Math.PI / 180 * dt; }
  }
  lastRoll = upright ? roll : null;
  // gravity only corrects slow drift when there is a gyro, so a swinging hand does not shake the wheel
  if (upright) phone += wrap(roll - phone) * (1 - Math.exp(-dt * (gyro ? 2.5 : 14)));
});
const hasPhone = () => phone !== null && performance.now() - phoneT < 600;
async function askMotion() {
  try { if (typeof DeviceMotionEvent !== 'undefined' && DeviceMotionEvent.requestPermission) await DeviceMotionEvent.requestPermission(); } catch (_) {}
}
let hintMode = '', target = 0, drag = null, auto = false, pouring = false, close = false;
const cv = $('stage');
const pang = e => Math.atan2(-(e.clientY - centerY), e.clientX - centerX);
cv.addEventListener('pointerdown', e => { if (hasPhone()) return; drag = pang(e); cv.setPointerCapture(e.pointerId); if (auto) setAuto(false); });
cv.addEventListener('pointermove', e => { if (drag === null || !playing) return; const a = pang(e); target += wrap(a - drag); drag = a; });
for (const ev of ['pointerup', 'pointercancel']) cv.addEventListener(ev, () => { drag = null; });
const pour = $('pour'), setPour = on => { pouring = on; pour.classList.toggle('on', on); };
pour.addEventListener('pointerdown', e => { pour.setPointerCapture(e.pointerId); setPour(true); });
for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture', 'blur']) pour.addEventListener(ev, () => setPour(false));
pour.addEventListener('keydown', e => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); setPour(true); } });
pour.addEventListener('keyup', () => setPour(false));
addEventListener('contextmenu', e => e.preventDefault());
function setAuto(on) { auto = on; $('auto').setAttribute('aria-pressed', on); hintMode = ''; }
$('auto').addEventListener('click', () => setAuto(!auto));
$('zoom').addEventListener('click', () => { close = !close; $('zoom').setAttribute('aria-pressed', close); });
$('water').addEventListener('input', () => { if (sim) sim.P.water = +$('water').value; });

// ---------- game ----------
let sim = null, playing = false, free = false, el = 0, load = 0, acc = 0, fedN = 0, countdown = 0;
function begin(isFree) {
  free = isFree; $('auto').hidden = !free; setAuto(false); if (sim) sim.world.free();
  sim = createSim(RAPIER, MAX, { water: +$('water').value });
  target = 0; phone0 = null; el = 0; load = START_LOAD; acc = 0; fedN = (Math.random() * 16) | 0;
  playing = false; countdown = 3; lastGold = 0; drag = null; setPour(false);
  $('start').hidden = $('done').hidden = true; $('hud').hidden = $('panel').hidden = $('retry').hidden = false;
  hud(); resize();
}
$('go').addEventListener('click', async () => { audio(); await askMotion(); begin(false); });
$('free').addEventListener('click', async () => { audio(); await askMotion(); begin(true); });
$('again').addEventListener('click', () => begin(free));
$('retry').addEventListener('click', () => begin(free));
function feedOne() {                                // pay dirt: 1 gold and 2 iron-sand grains in every 16
  const n = fedN % 16, m = n === 7 ? 2 : n === 2 || n === 12 ? 1 : 0;
  if (sim.add(m, (Math.random() - 0.5) * 4.4, -3.6 + (Math.random() - 0.5) * 1.6, 0.8 + Math.random() * 0.8)) fedN++;
}
function tick() {                                   // 1/60 s
  if (auto) target -= AUTO_RPM * 2 * Math.PI / 3600;
  else if (hasPhone()) { if (phone0 === null) phone0 = phone - sim.angle; target = phone - phone0; }
  // follow the hand directly; only a violent jerk is spread over a few frames
  const step = Math.max(-0.25, Math.min(0.25, target - sim.angle));
  let on = 0, cup = 0; for (const g of sim.grains) g.inCup ? cup++ : on++;
  if (load > 0 || pouring) {
    acc += POUR_RATE / 60;
    while (acc >= 1) { acc--; if (on < ON_WHEEL_MAX) { feedOne(); on++; if (load > 0) load--; } }
  }
  if (cup > CUP_MAX) { const i = sim.grains.findIndex(g => g.inCup && g.m !== 2); if (i >= 0) { sim.world.removeRigidBody(sim.grains[i].b); sim.grains.splice(i, 1); } }
  sim.step(sim.angle + step);
  el += 1 / 60;
}
let lastGold = 0;
function hud() {
  const s = sim.stats; $('gold').textContent = `金 ${s.cup[2]}粒`;
  $('time').textContent = free ? '' : `残り ${Math.max(0, Math.ceil(LIMIT - el))}秒`;
  $('mixed').textContent = `混ざった砂 ${s.cup[0] + s.cup[1]}粒`; $('lost').textContent = `流した金 ${s.lost[2]}粒`;
  if (s.cup[2] > lastGold) { ting(); lastGold = s.cup[2]; }
  const mode = auto ? 'a' : hasPhone() ? 'p' : 'd';
  if (mode !== hintMode) { hintMode = mode; $('hint').textContent = { a: '自動で回しています。砂と水を加減してください', p: 'スマホを立てて、ハンドルのように時計回りに回す', d: '円盤を指で時計回りになぞって回す' }[mode]; }
}
function finish() {
  playing = false; setPour(false);
  const s = sim.stats, g = s.cup[2], mix = s.cup[0] + s.cup[1], pure = g + mix ? Math.round(g / (g + mix) * 100) : 0;
  const t = g >= 110 && pure >= 70 ? '砂金王' : g >= 70 ? 'ゴールドラッシュ' : pure >= 80 && g >= 10 ? '純金の職人' : g >= 25 ? '一人前の採掘者' : g > 0 ? '見習い採掘者' : '砂を洗っただけの人';
  $('title').textContent = t; $('res').textContent = `金 ${g}粒`;
  $('detail').textContent = `純度 ${pure}%、流してしまった金 ${s.lost[2]}粒`;
  $('share').href = 'https://x.com/intent/post?text=' + encodeURIComponent(`砂金の選別機で金を${g}粒集めました（純度${pure}%）。称号「${t}」\n`) + '&url=' + encodeURIComponent(location.origin + location.pathname);
  $('done').hidden = false; $('panel').hidden = true;
}
let ac = null;
function audio() { try { ac = ac || new (window.AudioContext || window.webkitAudioContext)(); ac.resume(); } catch (_) {} }
function ting() {
  if (!ac) return; const t = ac.currentTime;
  for (const [f, v] of [[2100, 0.06], [3170, 0.03]]) {
    const o = ac.createOscillator(), g = ac.createGain(); o.frequency.value = f * (0.97 + Math.random() * 0.06);
    g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.35); o.connect(g).connect(ac.destination); o.start(t); o.stop(t + 0.36);
  }
}

// ---------- view ----------
let centerX = 0, centerY = 0, dist = 40, closeMix = 0;
function resize() {
  const w = innerWidth, h = innerHeight; renderer.setPixelRatio(Math.min(2, devicePixelRatio || 1)); renderer.setSize(w, h, false);
  const side = w > h && h <= 560, bottom = side || $('panel').hidden ? 0 : $('panel').offsetHeight, right = side && !$('panel').hidden ? 250 : 0, top = side ? 0 : 96;
  const aw = w - right, ah = h - bottom - top; centerX = aw / 2; centerY = top + ah / 2;
  dist = (R + 0.8) * h / Math.min(aw, ah) / Math.tan(cam.fov * Math.PI / 360);
  cam.aspect = w / h; cam.setViewOffset(w, h, w / 2 - centerX, h / 2 - centerY, w, h); cam.updateProjectionMatrix();
}
addEventListener('resize', resize);
const M = new T.Matrix4(), Q = new T.Quaternion(), V = new T.Vector3(), S = new T.Vector3();
function draw(now, dt) {
  const a = sim ? sim.angle : -now / 4000; wheel.rotation.z = a;
  if (sim) {
    const n = [0, 0, 0];
    for (const g of sim.grains) {
      const q = g.b.rotation(); Q.set(q.x, q.y, q.z, q.w); V.set(g.x, g.y, g.z); S.setScalar(g.r);
      const i = n[g.m]++; inst[g.m].setMatrixAt(i, M.compose(V, Q, S)); if (g.m === 0) inst[0].setColorAt(i, SAND[(g.tone * 4) | 0]);
    }
    for (let m = 0; m < 3; m++) { inst[m].count = n[m]; inst[m].instanceMatrix.needsUpdate = true; } inst[0].instanceColor.needsUpdate = true;
  }
  const w = sim ? sim.P.water : 4; waterMat.uniforms.w.value = w; waterMat.uniforms.t.value += dt * w * 0.8;
  // held phone: the wheel is fixed to the phone and the world turns, so "down" on screen is really down
  const oa = ((screen.orientation && screen.orientation.angle) || window.orientation || 0) * Math.PI / 180;
  const roll = hasPhone() ? phone - oa : 0;
  closeMix += ((close ? 1 : 0) - closeMix) * Math.min(1, dt * 6); const c = closeMix;
  cam.position.set(0, -14.5 * c, dist * (1 - c) + dist * 0.2 * c);
  // roll about the viewing axis
  cam.up.set(0, 1, 0); cam.lookAt(0, -5.2 * c, 0); cam.rotateZ(roll);
  renderer.render(scene, cam);
}
let last = 0, bank = 0;
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000 || 0); last = now; advance(dt); draw(now, dt); requestAnimationFrame(frame);
}
function advance(dt) {
  if (!sim) return;
  if (countdown > 0) {
    countdown -= dt; $('count').hidden = countdown <= 0; $('count').textContent = Math.ceil(countdown); hud();
    if (countdown <= 0) { playing = true; phone0 = null; target = 0; bank = 0; }
  } else if (playing) {
    bank += dt; let n = 0; while (bank >= 1 / 60 && n < 3) { tick(); bank -= 1 / 60; n++; } if (n === 3) bank = 0;
    hud(); if (!free && el >= LIMIT) finish();
  }
}
resize();
if (!new URLSearchParams(location.search).has('step')) requestAnimationFrame(frame);
window.__gold = { get sim() { return sim; }, get roll() { return phone; }, advance, draw, begin, set pour(v) { pouring = v; } };
RAPIER.init({}).then(() => { $('go').textContent = '90秒で挑戦する'; $('go').disabled = $('free').disabled = false; })
  .catch(() => { $('go').textContent = '読み込めませんでした。再読み込みしてください'; });
