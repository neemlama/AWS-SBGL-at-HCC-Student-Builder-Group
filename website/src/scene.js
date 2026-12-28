import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import icons from './forms.json';

const COLORS = { navy: '#161D26', amber: '#FF9900', blue: '#42B4FF', mint: '#00E582', magenta: '#FF57E9', white: '#F4F5F6' };
// Colour of the blocks on each ground.
const BLOCKS_ON = { navy: 'amber', blue: 'white', amber: 'navy', mint: 'navy', white: 'amber' };
// Two shapes of our own, for sessions the official icon set has no symbol for.
const drawn = {
  tiers: ['..#####..', '..#####..', '.........', '.#######.', '.#######.', '.........', '#########', '#########'],
  spark: ['....#....', '....#....', '...###...', '.#######.', '#########', '.#######.', '...###...', '....#....', '....#....'],
};
// 5 by 7 letters for the initials of the core team.
const letters = {
  N: ['#...#', '#...#', '##..#', '#.#.#', '#..##', '#...#', '#...#'],
  L: ['#....', '#....', '#....', '#....', '#....', '#....', '#####'],
  K: ['#...#', '#..#.', '#.#..', '##...', '#.#..', '#..#.', '#...#'],
  S: ['.####', '#....', '#....', '.###.', '....#', '....#', '####.'],
  D: ['####.', '#...#', '#...#', '#...#', '#...#', '#...#', '####.'],
  M: ['#...#', '##.##', '#.#.#', '#.#.#', '#...#', '#...#', '#...#'],
  R: ['####.', '#...#', '#...#', '####.', '#.#..', '#..#.', '#...#'],
  P: ['####.', '#...#', '#...#', '####.', '#....', '#....', '#....'],
};
for (const pair of ['nl', 'nk', 'sk', 'dm', 'rk', 'ps']) {
  const [l, r] = pair.toUpperCase();
  drawn[pair] = letters[l].map((row, y) => `${row}.${letters[r][y]}`);
}
const cells = { ...icons };
for (const [name, rows] of Object.entries(drawn)) cells[name] = rows.flatMap((r, y) => [...r].flatMap((c, x) => (c === '#' ? [[x, y]] : [])));

const COUNT = Math.max(...Object.values(cells).map((c) => c.length));
const MAX_BOUNDS = 12;
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const smooth = (t) => t * t * (3 - 2 * t);
const lerp = (a, b, t) => a + (b - a) * t;
const damp = (a, b, k, dt) => lerp(a, b, 1 - Math.exp(-k * dt));
const rand = (n) => { const s = Math.sin(n * 127.1 + 11.7) * 43758.5453; return s - Math.floor(s); };

/** Centres a list of cells and pads it to COUNT blocks; the spare blocks have size 0. */
function layout(name, missing) {
  const list = cells[name];
  const w = Math.max(...list.map((c) => c[0])) + 1, h = Math.max(...list.map((c) => c[1])) + 1;
  const out = { w, h, blocks: [] };
  // Same left-to-right order in every form, so blocks travel short, readable paths.
  const sorted = [...list].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  for (let i = 0; i < COUNT; i++) {
    const real = i < sorted.length;
    const [c, r] = sorted[real ? i : Math.floor(rand(i) * sorted.length)];
    out.blocks.push({ x: c - (w - 1) / 2, y: (h - 1) / 2 - r, s: real ? 1 : 0 });
  }
  // The gap in the last chapter is the top pin on the right.
  out.missing = missing ? sorted.findIndex(([c, r]) => c === 6 && r === 0) : -1;
  return out;
}

export function createScene(canvas) {
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const coarse = matchMedia('(pointer: coarse)').matches;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, coarse ? 1.5 : 1.75));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  document.documentElement.classList.add('gl');

  const world = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(28, 1, 1, 200);

  // Light adds up to 1 on a flat tile, so tiles keep the exact brand colours.
  const SUN = new THREE.Vector3(0.5, 0.75, 1).normalize().multiplyScalar(40);
  let sunSide = -1;
  const sun = new THREE.DirectionalLight('#fff', (Math.PI * 0.46) / (SUN.z / 40));
  sun.castShadow = true;
  sun.shadow.mapSize.setScalar(coarse ? 1024 : 2048);
  sun.shadow.radius = 5;
  sun.shadow.normalBias = 0.03;
  // Full strength on faces that look at the visitor, weak on the sides: that is what gives the blocks their depth.
  const fill = new THREE.HemisphereLight('#fff', '#2b2f3a', Math.PI * 0.54);
  fill.position.set(0, 0, 1);
  world.add(sun, sun.target, fill);

  /* ---------- Wall: one instanced tile per grid cell ---------- */
  const uniforms = {
    uScroll: { value: 0 }, uHalf: { value: new THREE.Vector2() }, uTime: { value: 0 },
    uPointer: { value: new THREE.Vector3(0, 0, 0) },
    uRipple: { value: new THREE.Vector3(0, 0, -10) },
    uBounds: { value: new Array(MAX_BOUNDS).fill(1e6) },
    uGrounds: { value: Array.from({ length: MAX_BOUNDS + 1 }, () => new THREE.Color()) },
  };
  const tileMat = new THREE.MeshLambertMaterial({ color: '#fff' });
  tileMat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        attribute vec2 aCell;
        uniform float uScroll, uTime; uniform vec2 uHalf; uniform vec3 uPointer, uRipple;
        uniform float uBounds[${MAX_BOUNDS}]; uniform vec3 uGrounds[${MAX_BOUNDS + 1}];
        varying vec3 vGround; varying vec2 vTile; varying float vFace;
        float hash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 45758.5453); }`)
      .replace('#include <begin_vertex>', `
        float row = aCell.y + floor(uScroll);
        vec2 at = vec2(aCell.x + 0.5 - uHalf.x, uHalf.y - (row + 0.5) + uScroll);
        // Section edges step up and down in runs of three tiles, like the brand artwork.
        vec3 ground = uGrounds[0]; float edge = 0.0;
        for (int i = 0; i < ${MAX_BOUNDS}; i++) {
          float b = floor(uBounds[i] + 0.5) + floor(hash(vec2(floor(aCell.x / 3.0), float(i))) * 3.0) - 1.0;
          if (row >= b) ground = uGrounds[i + 1];
          edge = max(edge, 1.0 - smoothstep(0.0, 2.0, abs(row + 0.5 - b)));
        }
        vec2 d = at - uPointer.xy;
        float lift = exp(-dot(d, d) * 0.16) * uPointer.z * 0.55;
        float rd = distance(at, uRipple.xy), age = uTime - uRipple.z;
        lift += exp(-pow(rd - age * 9.0, 2.0) * 0.5) * exp(-age * 1.6) * 0.9;
        lift += edge * hash(vec2(aCell.x, row)) * 0.4;
        vGround = ground; vTile = position.xy + 0.5; vFace = normal.z;
        vec3 transformed = position + vec3(at, lift - 0.5);`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vGround; varying vec2 vTile; varying float vFace;')
      .replace('#include <color_fragment>', `
        vec2 e = min(vTile, 1.0 - vTile);
        float line = (1.0 - smoothstep(0.0, max(fwidth(vTile.x) * 1.2, 0.001), min(e.x, e.y))) * step(0.5, vFace);
        float dark = step(dot(vGround, vec3(0.3, 0.6, 0.1)), 0.1);
        diffuseColor.rgb = mix(vGround, mix(vGround * 0.72, vec3(0.13, 0.155, 0.19), dark), line * 0.42);`);
  };
  const tileGeo = new THREE.BoxGeometry(1, 1, 1);
  let wall;

  /* ---------- Blocks ---------- */
  const pmrem = new THREE.PMREMGenerator(renderer);
  const env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  const blockMat = new THREE.MeshPhysicalMaterial({ roughness: 0.6, metalness: 0, clearcoat: 0.3, clearcoatRoughness: 0.3, envMap: env, envMapIntensity: 0.1 });
  const blocks = new THREE.InstancedMesh(new RoundedBoxGeometry(0.95, 0.95, 0.95, 4, 0.09), blockMat, COUNT);
  blocks.castShadow = blocks.receiveShadow = true;
  blocks.frustumCulled = false;
  blocks.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  const model = new THREE.Group();
  model.add(blocks);
  world.add(model);

  /* ---------- Chapters, read from the page ---------- */
  const palette = Object.fromEntries(Object.entries(COLORS).map(([k, v]) => [k, new THREE.Color(v)]));
  const chapters = [...document.querySelectorAll('main > section[data-form]')].map((el) => ({
    el, stage: el.querySelector('[data-stage]'), form: layout(el.dataset.form, 'missing' in el.dataset),
    color: palette[BLOCKS_ON[el.dataset.ground]], yaw: (el.classList.contains('flip') ? 1 : -1) * 0.52,
    from: null, fromColor: null, k: 1, // a change of shape inside the chapter, started by a picker
  }));
  const last = chapters.length - 1;

  let W = 1, H = 1, cell = 72;
  function measure() {
    W = document.documentElement.clientWidth; H = innerHeight;
    cell = W < 820 ? 48 : clamp(W / 20, 60, 110);
    renderer.setSize(W, H, false);
    const hw = W / cell / 2, hh = H / cell / 2;
    uniforms.uHalf.value.set(hw, hh);
    camera.aspect = W / H;
    camera.position.z = hh / Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    camera.far = camera.position.z + 20;
    camera.updateProjectionMatrix();

    const reach = Math.max(hw, hh) + 3;
    Object.assign(sun.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach, near: 1, far: 80 });
    sun.shadow.camera.updateProjectionMatrix();

    const top = scrollY;
    const grounds = [...document.querySelectorAll('main > section:not([hidden]), footer')];
    uniforms.uBounds.value.fill(1e6);
    grounds.forEach((el, i) => {
      if (i) uniforms.uBounds.value[i - 1] = (el.getBoundingClientRect().top + top) / cell;
      uniforms.uGrounds.value[i].copy(palette[el.dataset.ground]);
    });
    for (const c of chapters) {
      const s = c.stage.getBoundingClientRect();
      c.top = c.el.getBoundingClientRect().top + top;
      c.x = (s.left + s.width / 2) / cell - hw;
      c.y = s.top + top + s.height / 2; // page pixels
      c.box = [s.width / cell, s.height / cell];
    }

    const cols = Math.ceil(W / cell) + 4, rows = Math.ceil(H / cell) + 4;
    const at = new Float32Array(cols * rows * 2);
    for (let i = 0; i < cols * rows; i++) at.set([(i % cols) - 2, Math.floor(i / cols) - 2], i * 2);
    if (wall) { world.remove(wall); wall.dispose(); }
    tileGeo.setAttribute('aCell', new THREE.InstancedBufferAttribute(at, 2));
    wall = new THREE.InstancedMesh(tileGeo, tileMat, cols * rows);
    const id = new THREE.Matrix4();
    for (let i = 0; i < cols * rows; i++) wall.setMatrixAt(i, id);
    wall.frustumCulled = false;
    wall.receiveShadow = true;
    world.add(wall);
  }

  /** Size of one block so that a form fits its stage, with room for the turn. */
  const fit = (c, form) => Math.min((c.box[0] * 0.86) / form.w, (c.box[1] * 0.9) / form.h);

  /** How far a turned form must stand from the wall so that its far side stays clear of it. */
  const standOff = (c) => (c.form.w / 2) * Math.sin(Math.abs(c.yaw) + 0.1) + (c.form.h / 2) * Math.sin(0.23) + 0.8;

  /* ---------- Pointer ---------- */
  const mouse = { x: 0, y: 0, on: 0, tx: 0, ty: 0 };
  const spin = { yaw: 0, pitch: 0, vy: 0, vp: 0, held: false };
  addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch') return;
    if (spin.held) { spin.yaw += e.movementX * 0.008; spin.pitch += e.movementY * 0.006; }
    mouse.tx = e.clientX / cell - W / cell / 2;
    mouse.ty = H / cell / 2 - e.clientY / cell;
    // Tiles stay flat under text, so their edges never cut through words.
    mouse.on = e.target.closest?.('.copy, .bar, footer') ? 0 : 1;
  }, { passive: true });
  document.documentElement.addEventListener('pointerleave', () => { mouse.on = 0; });
  addEventListener('pointerdown', (e) => {
    if (calm.matches || e.target.closest('a, button, .copy')) return;
    uniforms.uRipple.value.set(e.clientX / cell - W / cell / 2, H / cell / 2 - e.clientY / cell, uniforms.uTime.value);
    if (e.pointerType === 'mouse' && e.target.closest('.stage')) { spin.held = true; e.preventDefault(); }
  });
  addEventListener('pointerup', () => { spin.held = false; });
  addEventListener('blur', () => { spin.held = false; });

  const joinBtn = document.getElementById('join-btn');
  let joinWanted = false, joined = 0;
  for (const [on, off] of [['pointerenter', 'pointerleave'], ['focus', 'blur']]) {
    joinBtn.addEventListener(on, () => { joinWanted = true; });
    joinBtn.addEventListener(off, () => { joinWanted = false; });
  }

  /* ---------- Motion ---------- */
  const live = Array.from({ length: COUNT }, () => ({ x: 0, y: 0, s: 0 })); // where each block is now
  const push = new Float32Array(COUNT), pushV = new Float32Array(COUNT);
  const a = { x: 0, y: 0, z: 0, s: 0, r: 0 }, o = new THREE.Object3D(), tint = new THREE.Color(), tintB = new THREE.Color();
  const ray = new THREE.Raycaster(), plane = new THREE.Plane(), hit = new THREE.Vector3(), nrm = new THREE.Vector3(), ndc = new THREE.Vector2();

  /** Block i on its way from form A to form B. A quarter turn lands a cube looking the same. */
  function travel(A, B, t, i, out) {
    const p = A.blocks[i], q = B.blocks[i];
    const late = rand(i + 3) * 0.45;
    const k = smooth(clamp((t - late) / 0.55));
    const arc = Math.sin(Math.PI * k);
    out.x = lerp(p.x, q.x, k); out.y = lerp(p.y, q.y, k) + arc * (rand(i + 9) - 0.5) * 5;
    out.z = arc * (1.5 + rand(i) * 4.5);
    out.s = lerp(p.s, q.s, k); out.r = k * (Math.PI / 2) * (1 + Math.floor(rand(i + 5) * 2));
    return k;
  }

  let progress = 0, intro = calm.matches ? 1 : 0, prev = performance.now(), raf = 0;
  const target = () => {
    // Chapter i turns into i+1 while the next section's top edge crosses the middle of the screen.
    let p = 0;
    for (let i = 1; i <= last; i++) p += clamp((scrollY + H * 0.88 - chapters[i].top) / (H * 0.66));
    return p;
  };

  function frame(now) {
    raf = requestAnimationFrame(frame);
    const dt = Math.min((now - prev) / 1000, 0.05); prev = now;
    const still = calm.matches;
    const time = still ? 0 : now / 1000;
    uniforms.uTime.value = now / 1000;
    const top = scrollY;
    uniforms.uScroll.value = top / cell;

    const goal = target();
    progress = still ? Math.round(goal) : damp(progress, goal, 9, dt);
    if (Math.abs(progress - goal) > 1.5) progress = goal > progress ? goal - 1.5 : goal + 1.5;
    intro = Math.min(1, intro + dt / 1.9);
    for (const c of chapters) if (c.k < 1) c.k = still ? 1 : Math.min(1, c.k + dt / 1.05);

    const i = Math.min(last - 1, Math.floor(progress)), t = clamp(progress - i);
    const A = chapters[i], B = chapters[i + 1], e = smooth(t);

    mouse.x = damp(mouse.x, mouse.tx, 8, dt); mouse.y = damp(mouse.y, mouse.ty, 8, dt);
    const pz = uniforms.uPointer.value;
    pz.set(mouse.x, mouse.y, damp(pz.z, still ? 0 : mouse.on, 5, dt));

    if (!spin.held) { spin.yaw = damp(spin.yaw, 0, 1.8, dt); spin.pitch = damp(spin.pitch, 0, 1.8, dt); }
    const hh = H / cell / 2;
    const yOf = (c) => hh - (c.y - top) / cell;
    const scale = lerp(fit(A, A.form), fit(B, B.form), e);
    model.scale.setScalar(scale);
    model.position.set(lerp(A.x, B.x, e), lerp(yOf(A), yOf(B), e), scale * lerp(standOff(A), standOff(B), e) + 0.3);
    // Nearer to the camera means bigger and further out, so pull back to the stage.
    const near = 1 - model.position.z / camera.position.z;
    model.position.x *= near; model.position.y *= near; model.scale.multiplyScalar(near);
    model.rotation.y = lerp(A.yaw, B.yaw, e) + spin.yaw + Math.sin(time * 0.5) * 0.06 + pz.x * pz.z * 0.012;
    model.rotation.x = 0.2 + clamp(spin.pitch, -1, 1) + Math.cos(time * 0.4) * 0.03 - pz.y * pz.z * 0.012;
    model.updateMatrixWorld();
    // The light comes from the text side, so shadows never fall across words.
    const side = lerp(A.yaw, B.yaw, e) < 0 ? -1 : 1;
    sunSide = still ? side : damp(sunSide, side, 5, dt);
    const low = W < 820 ? 0.5 : 1; // shorter shadows on phones, where text sits right above and below
    sun.position.set(sunSide * SUN.x * low, SUN.y * low, SUN.z);

    // Where the pointer meets the model, in block units.
    ndc.set(mouse.tx / (W / cell / 2), mouse.ty / hh);
    ray.setFromCamera(ndc, camera);
    nrm.set(0, 0, 1).transformDirection(model.matrixWorld);
    plane.setFromNormalAndCoplanarPoint(nrm, model.position);
    const touching = mouse.on && !still && !spin.held && ray.ray.intersectPlane(plane, hit);
    if (touching) model.worldToLocal(hit);

    // On touch screens there is no hover, so the last block drops in once its button is in view.
    const jb = joinBtn.getBoundingClientRect();
    const want = joinWanted || (coarse && jb.bottom < H * 0.75);
    joined = still ? Number(want) : damp(joined, want ? 1 : 0, 7, dt);

    const current = chapters[Math.round(progress)];
    for (let n = 0; n < COUNT; n++) {
      let k;
      if (current.k < 1) {
        k = travel(current.from, current.form, current.k, n, a);
        tint.copy(current.fromColor).lerp(current.color, k);
      } else {
        k = travel(A.form, B.form, t, n, a);
        tint.copy(A.color).lerp(B.color, k);
      }
      live[n].x = a.x; live[n].y = a.y; live[n].s = a.s;
      if (n === chapters[last].form.missing) {
        // The visitor's block: floats beside its gap until the button is hovered.
        const away = (i === last - 1 ? k : 0) * (1 - joined);
        a.x += away * 1.7; a.y += away * (0.7 + Math.sin(time * 1.6) * 0.18); a.z += away * 1.6; a.r += away * (0.5 + time * 0.35 % (Math.PI / 2));
        tintB.copy(palette.white);
        if (i === last - 1) tint.lerp(tintB, k);
      }
      if (intro < 1) {
        const r = smooth(clamp((intro - rand(n + 21) * 0.5) / 0.5));
        a.z += (1 - r) * (n % 2 ? 9 : -4); a.s *= r; a.r += (1 - r) * Math.PI;
      }
      let force = 0;
      if (touching) { const dx = a.x - hit.x, dy = a.y - hit.y; force = Math.exp(-(dx * dx + dy * dy) * 0.45) * 1.25; }
      pushV[n] += ((force - push[n]) * 130 - pushV[n] * 13) * dt;
      push[n] += pushV[n] * dt;

      o.position.set(a.x, a.y, a.z + push[n]);
      o.rotation.set(a.r, a.r, 0);
      o.scale.setScalar(Math.max(a.s, 0.0001));
      o.updateMatrix();
      blocks.setMatrixAt(n, o.matrix);
      blocks.setColorAt(n, tint);
    }
    blocks.instanceMatrix.needsUpdate = true;
    blocks.instanceColor.needsUpdate = true;
    renderer.render(world, camera);
  }

  measure();
  new ResizeObserver(measure).observe(document.body);
  addEventListener('resize', measure);
  document.fonts?.ready.then(measure);
  document.addEventListener('visibilitychange', () => {
    cancelAnimationFrame(raf);
    if (!document.hidden) { prev = performance.now(); raf = requestAnimationFrame(frame); }
  });
  canvas.addEventListener('webglcontextlost', () => { cancelAnimationFrame(raf); document.documentElement.classList.remove('gl'); });
  progress = target();
  raf = requestAnimationFrame(frame);

  return {
    /** Rebuilds the model of one section into another shape. */
    show(section, name, color) {
      const c = chapters.find((ch) => ch.el === section);
      c.from = c.k < 1 ? { ...c.form, blocks: live.map((b) => ({ ...b })) } : c.form; c.fromColor = c.color; c.k = 0;
      c.form = layout(name); c.color = palette[color];
    },
  };
}
