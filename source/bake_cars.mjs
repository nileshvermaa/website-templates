// Turns the original models in source/cars into dist/cars/*.glb: one frame (front +Z, wheels on y=0, metres), parts split so they can move,
// materials reduced to named roles that src/car.js paints, triangles trimmed, ambient occlusion baked per vertex.
// Run: node source/bake_cars.mjs [aventador|488gtb|one77]
import { NodeIO, Document } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression, KHRMeshQuantization } from '@gltf-transform/extensions';
import { quantize, reorder } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import { Matrix4, Vector3, Quaternion, BufferGeometry, BufferAttribute, Ray, DoubleSide } from 'three';
import { MeshBVH } from 'three-mesh-bvh';
import { statSync } from 'node:fs';
import assert from 'node:assert';

// Closed position of the Aventador's left door: the source model has it open, this is the rigid fit of the door skin to the door opening.
const DOOR = new Matrix4().set(0.832785, -0.525443, -0.174296, 0.807448, 0.27435, 0.118259, 0.954331, -1.5851, -0.480834, -0.84257, 0.242639, 2.51554, 0, 0, 0, 1);
const within = (b, x0, x1, y0, y1, z0, z1) => b.min.x >= x0 && b.max.x <= x1 && b.min.y >= y0 && b.max.y <= y1 && b.min.z >= z0 && b.max.z <= z1;

const CARS = {
  aventador: {
    length: 4.78, yaw: 0,
    skip: n => /^(Plane\.000_7|Plane\.028_5|Plane\.039_6)$/.test(n),   // right door: rebuilt as a mirror of the left one
    door: n => /^(Plane\.030_3|Plane\.029_1|Plane\.042_2)$/.test(n),
    role: (n, m) => ({ carpaint_BABY_BLUE: 'paint', chrome: /volant/.test(n) ? 'trim' : /interior|moteur|tuyeau|plastique/.test(n) ? 'metal' : /phares/.test(n) ? 'reflector' : 'metal', 'plastique.002': 'trim', siege: 'leather', retro: 'mirror', 'Material.005': 'mirror', material_0: 'trim',
      Vitre: 'glass', 'vitre.001': 'glass', plastique: /interior|volant|retro/.test(n) ? 'trim' : 'satin', Metal_noire: 'gloss', Pneu: 'tyre', DISQUE: 'disc', etrier: 'caliper', jante: 'rim', disque: 'rim', tapis: 'liner',
      light: /phares|leds/.test(n) ? 'drl' : 'badge', logo: 'badge', etiquette: 'satin', grille: 'grille', pharearriere: 'taillamp', 'pharearriere.002': 'tail', 'pharearriere.001': 'reverse', backlight: 'tail', ceinture: 'cabin', plastiquenoir: 'leather',
      cran: 'display', rougeplastique: 'caliper', noirvitre: 'gloss', 'vitrephare.001': 'lens', vitrephare: 'lens', holdout: 'satin', phareavant: 'headlight', 'plastique.001': 'trim' })[m],
  },
  '488gtb': {
    length: 4.57, yaw: 27.25,
    role: (n, m, b) => ({ Material: 'paint', 'Material.003': 'satin', 'Material.004': 'metal', LED_Blue: b.max.z < 0 ? 'tail' : 'mirror', Window: 'glass', 'Material.005': 'mirror', Grill: 'grille', material: 'reflector', 'Led.001': 'drl', 'Material.002': 'lens', rims: 'rim', disc: 'caliper', disc_plate: 'disc', Tire: 'tyre' })[m],
  },
  one77: {
    length: 4.6, yaw: 0, smooth: 5,
    role: (n, m, b, wheel) => {
      const s = b.getSize(new Vector3());
      if (wheel) return m === 'silver' ? (s.x < .06 && s.y < .4 ? 'disc' : 'rim') : s.y > .6 ? 'tyre' : s.x > .1 ? 'caliper' : 'rim';
      if (m === 'material_2') return within(b, -.9, .9, .5, .85, 1.5, 2.4) ? 'reflector' : within(b, -.7, .7, .1, 1.3, -.9, 1) ? 'trim' : 'satin';
      if (m === 'chrome') return within(b, -.9, .9, .5, .85, 1.6, 2.3) ? (s.z > .3 ? 'drl' : s.z < .05 ? 'headlight' : 'reflector') : 'chrome';
      if (m === 'material') return b.max.z < -1.5 ? 'tail' : 'display';
      return { silver: 'rim', material_8: 'leather', logo: 'badge', gum1: 'trim', black: 'liner', glass: 'lens', d_glass: 'glass', body: 'paint' }[m];
    },
  },
};
// allowed deviation in millimetres when trimming triangles
const ERROR = { paint: .15, glass: .3, gloss: .3, tyre: 1.6, rim: .5, caliper: .6, leather: 1.2, cabin: 2, trim: 1, liner: 3, taillamp: 4, grille: .5, satin: .7 };

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
await MeshoptEncoder.ready; await MeshoptSimplifier.ready;

async function bake(name) {
  const cfg = CARS[name], src = await io.read(`source/cars/${name}.glb`), parts = [];
  for (const node of src.getRoot().listNodes()) {
    const mesh = node.getMesh(); if (!mesh) continue;
    const label = node.getParentNode()?.getName() || '', M = new Matrix4().fromArray(node.getWorldMatrix());
    if (cfg.skip?.(label)) continue;
    for (const p of mesh.listPrimitives()) {
      const g = new BufferGeometry();
      g.setAttribute('position', new BufferAttribute(Float32Array.from(p.getAttribute('POSITION').getArray()), 3));
      g.setAttribute('normal', new BufferAttribute(Float32Array.from(p.getAttribute('NORMAL').getArray()), 3));
      g.setIndex(new BufferAttribute(Uint32Array.from(p.getIndices().getArray()), 1)); g.applyMatrix4(M);
      parts.push({ g, label, mat: p.getMaterial().getName(), door: !!cfg.door?.(label) });
    }
  }
  // ---- one frame for every car
  if (name === 'aventador') { const s = 4.6 / extent(parts); for (const p of parts) { p.g.scale(s, s, s); if (p.door) p.g.applyMatrix4(DOOR); } }
  for (const p of parts) p.g.rotateY(cfg.yaw * Math.PI / 180);
  const all = bounds(parts.filter(p => !/^Circle\.013/.test(p.label))), k = cfg.length / (all.max.z - all.min.z);
  for (const p of parts) { p.g.scale(k, k, k); p.g.computeBoundingBox(); }
  const tyreMat = { aventador: 'Pneu', '488gtb': 'Tire', one77: 'material_2' }[name];
  const isTyre = p => p.mat === tyreMat && (name !== 'one77' || p.g.boundingBox.getSize(new Vector3()).y > .62 && p.g.boundingBox.getSize(new Vector3()).z < .72);
  const tb = bounds(parts.filter(isTyre)), bb = bounds(parts.filter(p => !p.door && cfg.role(p.label, p.mat, p.g.boundingBox) === 'paint'));
  const T = new Vector3(-(bb.min.x + bb.max.x) / 2, -tb.min.y, -(bb.min.z + bb.max.z) / 2);
  for (const p of parts) { p.g.translate(T.x, T.y, T.z); p.g.computeBoundingBox(); }
  const box = bounds(parts.filter(p => cfg.role(p.label, p.mat, p.g.boundingBox) === 'paint'));

  // ---- wheels: cluster the tyre vertices into quadrants to get hub centres
  const hubs = [[1, 1], [-1, 1], [1, -1], [-1, -1]].map(([sx, sz]) => {
    const b = { min: new Vector3(9, 9, 9), max: new Vector3(-9, -9, -9) }, v = new Vector3();
    for (const p of parts.filter(isTyre)) { const a = p.g.attributes.position; for (let i = 0; i < a.count; i++) { v.fromBufferAttribute(a, i); if (v.x * sx > 0 && v.z * sz > 0) { b.min.min(v); b.max.max(v); } } }
    return { c: b.min.clone().add(b.max).multiplyScalar(.5), r: (b.max.y - b.min.y) / 2, w: b.max.x - b.min.x };
  });
  console.log(name, 'hubs', hubs.map(h => [...h.c.toArray(), h.r, h.w].map(x => +x.toFixed(3)).join(' ')).join(' | '), 'body', box.min.toArray().map(x => +x.toFixed(2)), box.max.toArray().map(x => +x.toFixed(2)));
  for (const h of hubs) assert(h.r > .28 && h.r < .42, 'wheel radius looks wrong');

  // ---- sort every triangle into part + role
  const bins = new Map(), v = [new Vector3(), new Vector3(), new Vector3()], n = new Vector3(), vn = new Vector3(), c = new Vector3();
  const names = ['fl', 'fr', 'rl', 'rr'];
  let before = 0;
  for (const p of parts) {
    const pos = p.g.attributes.position, nor = p.g.attributes.normal, ix = p.g.index.array;
    const ctr = p.g.boundingBox.getCenter(new Vector3()), sz = p.g.boundingBox.getSize(new Vector3());
    const wheelish = name === 'one77' ? /silver|material_2/.test(p.mat) && sz.y < .72 && sz.z < .72 && sz.x < .4 && hubs.some(h => Math.hypot(ctr.y - h.c.y, ctr.z - h.c.z) < .25 && Math.abs(ctr.x - h.c.x) < .2)
      : name === 'aventador' ? /^(Pneu|DISQUE|etrier|jante|disque)$/.test(p.mat) || p.mat === 'chrome' && /^Plane\.03[3-6]/.test(p.label) : /^(rims|disc|disc_plate|Tire)$/.test(p.mat);
    const role = cfg.role(p.label, p.mat, p.g.boundingBox, wheelish); assert(role, `${name}: no role for ${p.mat}`);
    for (let i = 0; i < ix.length; i += 3) {
      for (let j = 0; j < 3; j++) v[j].fromBufferAttribute(pos, ix[i + j]);
      c.copy(v[0]).add(v[1]).add(v[2]).divideScalar(3); before++;
      if (c.y < -.02 || c.y > box.max.y + .25 || c.z > box.max.z + .1 || c.z < box.min.z - .15) continue;   // stray geometry around the 488
      let part = 'body', r = role;
      if (wheelish) { const q = (c.x > 0 ? 0 : 1) + (c.z > 0 ? 0 : 2); part = (role === 'caliper' ? 'caliper_' : 'wheel_') + names[q];
        if (name === '488gtb' && role === 'caliper' && Math.hypot(c.y - hubs[q].c.y, c.z - hubs[q].c.z) < .06) { part = 'wheel_' + names[q]; r = 'badge'; } }
      else if (p.door) part = 'door_l';
      n.crossVectors(v[1].clone().sub(v[0]), v[2].clone().sub(v[0]));
      vn.set(0, 0, 0); for (let j = 0; j < 3; j++) vn.add(c.fromBufferAttribute(nor, ix[i + j]));
      const order = n.dot(vn) < 0 ? [0, 2, 1] : [0, 1, 2], key = part + '|' + r;
      let b = bins.get(key); if (!b) bins.set(key, b = { part, role: r, p: [], n: [], i: [], map: new Map() });
      for (const j of order) { const a = ix[i + j], id = [pos.getX(a), pos.getY(a), pos.getZ(a)].map(x => Math.round(x * 2e4)).join() + ';' + [nor.getX(a), nor.getY(a), nor.getZ(a)].map(x => Math.round(x * 200)).join();
        let t = b.map.get(id); if (t === undefined) { b.map.set(id, t = b.p.length / 3); b.p.push(pos.getX(a), pos.getY(a), pos.getZ(a)); const l = Math.hypot(nor.getX(a), nor.getY(a), nor.getZ(a)) || 1; b.n.push(nor.getX(a) / l, nor.getY(a) / l, nor.getZ(a) / l); }
        b.i.push(t); }
    }
  }
  if (cfg.door) for (const b of [...bins.values()].filter(b => b.part === 'door_l')) {
    const m = { ...b, part: 'door_r', p: b.p.map((x, i) => i % 3 ? x : -x), n: b.n.map((x, i) => i % 3 ? x : -x), i: [] };
    for (let i = 0; i < b.i.length; i += 3) m.i.push(b.i[i], b.i[i + 2], b.i[i + 1]); bins.set('door_r|' + b.role, m);
  }

  // ---- trim triangles, keeping normals (they carry the reflections)
  let after = 0;
  if (cfg.smooth) for (const b of bins.values()) if (b.role === 'paint') relax(b, cfg.smooth);
  for (const b of bins.values()) {
    const mesh = /grille|taillamp/.test(b.role); if (mesh) weld(b);                  // thousands of tiny loose faces: weld by position or nothing can be removed
    const [ix] = MeshoptSimplifier.simplifyWithAttributes(Uint32Array.from(b.i), Float32Array.from(b.p), 3, Float32Array.from(b.n), 3, [1, 1, 1].map(w => mesh ? 0 : /paint|glass|gloss|lens/.test(b.role) ? .02 : .0012 * (ERROR[b.role] ?? .8)), null, 0, (ERROR[b.role] ?? .8) / 1000, b.role === 'taillamp' ? ['ErrorAbsolute', 'Prune'] : ['ErrorAbsolute']);
    const map = new Map(), P = [], N = [], I = new Uint32Array(ix.length);
    ix.forEach((a, i) => { let t = map.get(a); if (t === undefined) { map.set(a, t = P.length / 3); P.push(...b.p.slice(a * 3, a * 3 + 3)); N.push(...b.n.slice(a * 3, a * 3 + 3)); } I[i] = t; });
    b.p = Float32Array.from(P); b.n = Float32Array.from(N); b.i = I; b.map = null; if (mesh) shade(b); after += I.length / 3;
  }

  // ---- ambient occlusion: doors only shade themselves so they still look right when open; wheels likewise because they turn
  const see = { glass: 1, lens: 1 }, trees = {};
  const tree = part => trees[part] ??= new MeshBVH(merge([...bins.values()].filter(b => (part === 'body' ? /^(body|caliper|wheel)/.test(b.part) : b.part === part) && !see[b.role])));
  const dirs = Array.from({ length: 40 }, (_, i) => { const u = (i + .5) / 40, a = i * 2.399963; return [Math.sqrt(u) * Math.cos(a), Math.sqrt(u) * Math.sin(a), Math.sqrt(1 - u)]; });
  const ray = new Ray(), t1 = new Vector3(), t2 = new Vector3(), d = new Vector3();
  for (const b of bins.values()) {
    const rays = /grille|taillamp/.test(b.role) ? dirs.filter((_, i) => i % 4 === 0) : dirs, bvh = tree(b.part.startsWith('caliper') ? 'body' : b.part), m = b.p.length / 3; b.ao = new Uint8Array(m);
    const open = (i, sign) => {
      n.fromArray(b.n, i * 3).multiplyScalar(sign); t1.set(Math.abs(n.x) > .9 ? 0 : 1, Math.abs(n.x) > .9 ? 1 : 0, 0).cross(n).normalize(); t2.crossVectors(n, t1);
      const rot = (i * .618034 % 1) * 6.28318, cr = Math.cos(rot), sr = Math.sin(rot); let sum = 0;
      ray.origin.fromArray(b.p, i * 3).addScaledVector(n, .004);
      for (const [x, y, z] of rays) {
        d.copy(t1).multiplyScalar(x * cr - y * sr).addScaledVector(t2, x * sr + y * cr).addScaledVector(n, z); ray.direction.copy(d);
        const hit = bvh.raycastFirst(ray, DoubleSide), dist = hit ? hit.distance : 9, floor = d.y < -.01 && b.part === 'body' ? -ray.origin.y / d.y : 9;
        sum += Math.min(1, dist / 1.4) * (floor < 1.2 ? .35 + .4 * floor / 1.2 : 1);
      }
      return Math.min(1, sum / rays.length * 1.08);
    };
    // some source rims have normals facing inwards: use whichever side is more open
    for (let i = 0; i < m; i++) b.ao[i] = Math.round(255 * (/^(wheel|caliper)/.test(b.part) ? Math.max(open(i, 1), open(i, -1)) : open(i, 1)));
  }

  // ---- soft shadow on the ground, stored as a fine grid
  const NX = 110, NZ = 170, W = 3.6, L = 6.8, G = { part: 'body', role: 'shadow', p: new Float32Array(NX * NZ * 3), n: new Float32Array(NX * NZ * 3), i: new Uint32Array((NX - 1) * (NZ - 1) * 6), ao: new Uint8Array(NX * NZ) };
  for (let z = 0, i = 0, f = 0; z < NZ; z++) for (let x = 0; x < NX; x++, i++) {
    ray.origin.set((x / (NX - 1) - .5) * W, .001, (z / (NZ - 1) - .5) * L); G.p.set([ray.origin.x, 0, ray.origin.z], i * 3); G.n[i * 3 + 1] = 1; let open = 0;
    for (const [dx, dy, dz] of dirs) { ray.direction.set(dx, dz, dy); const hit = tree('body').raycastFirst(ray, DoubleSide); open += hit ? Math.min(.6, hit.distance / 4) : 1; }
    G.ao[i] = Math.round(255 * open / dirs.length);
    if (x && z) { G.i.set([i - NX - 1, i - 1, i - NX, i - NX, i - 1, i], f); f += 6; }
  }
  bins.set('shadow', G);

  // ---- write
  const out = new Document(), buf = out.createBuffer(), scene = out.createScene(name), mats = {}, pivots = {};
  const door = cfg.door && hinge(DOOR, k, T);
  const node = part => pivots[part] ??= (() => {
    const o = out.createNode(part), w = names.findIndex(x => part.endsWith('_' + x)); let at = new Vector3(), place;
    if (w >= 0) { const h = hubs[w].c, o2 = hubs[w ^ 1].c; at = h; place = new Vector3((h.x - o2.x) / 2, h.y, (h.z + o2.z) / 2);   // the source wheels sit a little off centre
      o.setExtras({ radius: hubs[w].r }); }
    if (part.startsWith('door')) { const s = part === 'door_l' ? 1 : -1; at = door.pivot.clone(); at.x *= s; o.setExtras({ axis: [door.axis.x, door.axis.y * s, door.axis.z * s], angle: door.angle, slide: door.slide.toArray().map((x, i) => i ? x : x * s) }); }
    o.setTranslation((place ?? at).toArray()); scene.addChild(o); return { o, at };
  })();
  for (const b of bins.values()) {
    if (!b.i.length) continue;
    const { o, at } = node(b.part), p = b.p.map((x, i) => x - at.getComponent(i % 3));
    const prim = out.createPrimitive().setIndices(out.createAccessor().setType('SCALAR').setArray(b.p.length / 3 < 65535 ? Uint16Array.from(b.i) : b.i).setBuffer(buf))
      .setAttribute('POSITION', out.createAccessor().setType('VEC3').setArray(p).setBuffer(buf)).setAttribute('NORMAL', out.createAccessor().setType('VEC3').setArray(b.n).setBuffer(buf))
      .setAttribute('_AO', out.createAccessor().setType('SCALAR').setArray(b.ao).setNormalized(true).setBuffer(buf)).setMaterial(mats[b.role] ??= out.createMaterial(b.role));
    o.addChild(out.createNode(b.part + '_' + b.role).setMesh(out.createMesh(b.role).addPrimitive(prim)));
  }
  await out.transform(reorder({ encoder: MeshoptEncoder }), quantize({ quantizePosition: 15, quantizeNormal: 14, pattern: /^(POSITION|NORMAL)$/ }));
  out.createExtension(KHRMeshQuantization).setRequired(true);
  out.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
  out.getRoot().getAsset().generator = 'bake_cars.mjs';
  io.registerDependencies({ 'meshopt.encoder': MeshoptEncoder });
  await io.write(`dist/cars/${name}.glb`, out);
  console.log(name, (before / 1e3 | 0) + 'k ->', (after / 1e3 | 0) + 'k triangles,', (statSync(`dist/cars/${name}.glb`).size / 1e6).toFixed(2), 'MB', [...bins.values()].map(b => `${b.part}/${b.role}:${(b.i.length / 3e3).toFixed(1)}`).filter(s => !/_(fr|rl|rr|r)\//.test(s)).join(' '));
}

function weld(b) { const map = new Map(), P = []; const to = Array.from({ length: b.p.length / 3 }, (_, i) => { const a = b.p.slice(i * 3, i * 3 + 3), id = a.map(x => Math.round(x * 5e3)).join(); let t = map.get(id); if (t === undefined) { map.set(id, t = P.length / 3); P.push(...a); } return t; });
  const I = []; for (let i = 0; i < b.i.length; i += 3) { const [x, y, z] = [to[b.i[i]], to[b.i[i + 1]], to[b.i[i + 2]]]; if (x !== y && y !== z && x !== z) I.push(x, y, z); } b.p = P; b.i = I; b.n = new Array(P.length).fill(0); }
/** Even out small ripples in the normals so reflections run in clean lines; edges sharper than about 20 degrees are left alone. */
function relax(b, rounds) {
  const m = b.p.length / 3, near = Array.from({ length: m }, () => new Set());
  for (let i = 0; i < b.i.length; i += 3) for (let j = 0; j < 3; j++) { const p = b.i[i + j], q = b.i[i + (j + 1) % 3]; near[p].add(q); near[q].add(p); }
  for (let r = 0; r < rounds; r++) { const N = b.n.slice();
    for (let i = 0; i < m; i++) { let x = N[i * 3], y = N[i * 3 + 1], z = N[i * 3 + 2]; const a = x, c = y, d = z; for (const k of near[i]) if (a * N[k * 3] + c * N[k * 3 + 1] + d * N[k * 3 + 2] > .94) { x += N[k * 3]; y += N[k * 3 + 1]; z += N[k * 3 + 2]; } const l = Math.hypot(x, y, z) || 1; b.n[i * 3] = x / l; b.n[i * 3 + 1] = y / l; b.n[i * 3 + 2] = z / l; } }
}
function shade(b) { const g = new BufferGeometry().setAttribute('position', new BufferAttribute(b.p, 3)).setIndex(new BufferAttribute(b.i, 1)); g.computeVertexNormals(); b.n = g.attributes.normal.array; }
function bounds(ps) { const b = { min: new Vector3(1e9, 1e9, 1e9), max: new Vector3(-1e9, -1e9, -1e9) }; for (const p of ps) { p.g.computeBoundingBox(); b.min.min(p.g.boundingBox.min); b.max.max(p.g.boundingBox.max); } return b; }
function extent(ps) { let m = 0; for (const p of ps) if (p.g.index.count > 6000) { p.g.computeBoundingBox(); const s = p.g.boundingBox.getSize(new Vector3()); m = Math.max(m, s.x, s.y, s.z); } return m; }
function merge(bs) { let np = 0, ni = 0; for (const b of bs) { np += b.p.length; ni += b.i.length; } const P = new Float32Array(np), I = new Uint32Array(ni); let a = 0, c = 0; for (const b of bs) { P.set(b.p, a); for (let i = 0; i < b.i.length; i++) I[c + i] = b.i[i] + a / 3; a += b.p.length; c += b.i.length; } return new BufferGeometry().setAttribute('position', new BufferAttribute(P, 3)).setIndex(new BufferAttribute(I, 1)); }
/** Rigid motion closed -> open as hinge axis, angle, a point on the hinge, and the slide along it. */
function hinge(closed, k, T) {
  const A = new Matrix4().makeTranslation(T).multiply(new Matrix4().makeScale(k, k, k)), M = A.clone().multiply(closed.clone().invert()).multiply(A.clone().invert());
  const t = new Vector3(), q = new Quaternion(), s = new Vector3(); M.decompose(t, q, s);
  const angle = 2 * Math.acos(q.w), axis = new Vector3(q.x, q.y, q.z).normalize(), slide = axis.clone().multiplyScalar(axis.dot(t)), tp = t.clone().sub(slide);
  const pivot = tp.clone().multiplyScalar(.5).add(axis.clone().cross(tp).multiplyScalar(.5 / Math.tan(angle / 2)));
  assert(pivot.clone().applyMatrix4(M).distanceTo(pivot.clone().add(slide)) < 1e-3, 'hinge maths');
  pivot.addScaledVector(axis, (.85 - pivot.x) / axis.x);
  console.log('hinge', axis, angle * 57.3, pivot, slide); return { angle, axis, pivot, slide };
}
for (const c of process.argv[2] ? [process.argv[2]] : Object.keys(CARS)) await bake(c);
