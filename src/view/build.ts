import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { area, dot, inside, openingFrame, outlinesOf, project, rectOf, roomsOf, sub, unit } from '../model/geom.ts'
import { finishOf, finishTile, rng } from '../model/finishes.ts'
import { OUTDOOR, SLAB } from '../model/furnish.ts'
import { elOf, MATS } from '../model/library.ts'
import type { Part } from '../model/library.ts'
import { dressingParts, holeShape, openingParts, opOf } from '../model/openings.ts'
import type { Doc, Item, Level, Opening, P, Wall } from '../model/types.ts'

export type Ref = { kind: 'item' | 'wall' | 'opening' | 'room' | 'zone'; id: string; side?: 'left' | 'right' }
const RAD = Math.PI / 180

// ---------- materials ----------
const mats = new Map<string, THREE.MeshStandardMaterial>()
const textures = new Map<string, THREE.Texture>()
export function texture(key: string, color?: string) {
  const f = finishOf(key), id = `${key}|${color ?? ''}`; let t = textures.get(id); if (t) return t
  t = new THREE.CanvasTexture(finishTile(key, color, 1024)); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(1 / f.size, 1 / f.size); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; textures.set(id, t); return t
}
export function finishMaterial(key: string, color?: string) {
  const f = finishOf(key), id = `f|${key}|${color ?? ''}`; let m = mats.get(id); if (m) return m
  m = new THREE.MeshStandardMaterial({ roughness: Math.max(0.12, f.rough), metalness: 0, envMapIntensity: f.rough < 0.3 ? 0.8 : 0.45 }); if (f.draw) m.map = texture(key, color); else m.color.set(color ?? f.color)
  if (f.draw && f.rough > 0.6) { m.bumpMap = m.map; m.bumpScale = 0.6 } mats.set(id, m); return m
}
const isWood = (hex: string) => { const c = new THREE.Color(hex).getHSL({ h: 0, s: 0, l: 0 }, THREE.SRGBColorSpace); return c.h > 0.045 && c.h < 0.115 && c.s > 0.2 && c.s < 0.65 && c.l < 0.75 }
/** Material for a part. `glow` materials are brightened at night by the scene. */
export const glowing: THREE.MeshStandardMaterial[] = []
export function partMaterial(m: string, main: string, alt: string, dress = '#ffffff', leafy = false) {
  const named = m === 'main' ? main : m === 'alt' ? alt : m === 'dress' || m === 'dresssheer' ? dress : m[0] === '#' ? m : null, d = MATS[m], hex = named ?? (d ?? MATS.metal)[0], id = `p|${m === 'main' || m === 'alt' ? 'c' : m}|${hex}|${leafy}`; let r = mats.get(id); if (r) return r
  r = new THREE.MeshStandardMaterial({ color: hex, roughness: named ? 0.72 : (d ?? MATS.metal)[1], metalness: named ? 0 : (d ?? MATS.metal)[2], envMapIntensity: 0.7, vertexColors: leafy, side: leafy || m.startsWith('dress') || m === 'sheer' ? THREE.DoubleSide : THREE.FrontSide })
  const op = m === 'dresssheer' ? 0.42 : named ? undefined : d?.[3]; if (op !== undefined && op < 1) { r.transparent = true; r.opacity = op; r.depthWrite = false; r.envMapIntensity = 1.2 }
  if (!named && d?.[4]) { r.emissive.set(hex); r.emissiveIntensity = d[4]; glowing.push(r) }
  if (m === 'wood' || ((m === 'alt' || m === 'main') && isWood(hex))) { r.map = texture('oak', hex); r.color.set('#ffffff'); r.roughness = 0.5 }
  mats.set(id, r); return r
}

// ---------- solids ----------
const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler()
const toShape = (pts: P[], holes: P[][] = []) => { const s = new THREE.Shape(pts.map((p) => new THREE.Vector2(p[0], p[1]))); s.holes = holes.map((h) => new THREE.Path(h.map((p) => new THREE.Vector2(p[0], p[1])))); return s }
function flip(g: THREE.BufferGeometry) { const i = g.index!; for (let k = 0; k < i.count; k += 3) { const a = i.getX(k); i.setX(k, i.getX(k + 2)); i.setX(k + 2, a) } return g }
/** Metres-based texture coordinates taken from the side a triangle faces, so wood grain keeps its scale on every piece. */
function boxUv(g: THREE.BufferGeometry) { const p = g.attributes.position, n = g.attributes.normal, uv = new Float32Array(p.count * 2); for (let i = 0; i < p.count; i++) { const x = Math.abs(n.getX(i)), y = Math.abs(n.getY(i)), z = Math.abs(n.getZ(i)); if (y >= x && y >= z) { uv[i * 2] = p.getX(i); uv[i * 2 + 1] = p.getZ(i) } else if (x > z) { uv[i * 2] = p.getY(i); uv[i * 2 + 1] = p.getZ(i) } else { uv[i * 2] = p.getY(i); uv[i * 2 + 1] = p.getX(i) } } g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); return g }
function foliage(p: Part, low: boolean) {
  const r = rng(Math.round(p.w * 977 + p.h * 313 + p.x * 71 + (p.n ?? 0))), n = Math.max(8, Math.round((p.n ?? 100) * (low ? 0.16 : 1))), size = (p.r ?? 0.08) * (low ? 2.1 : 1), pos: number[] = [], nor: number[] = [], col: number[] = [], idx: number[] = [], v = new THREE.Vector3(), q = new THREE.Quaternion(), e = new THREE.Euler(), base = new THREE.Vector3(), out = new THREE.Vector3()
  if (p.r2 === 2) { // a palm frond: pairs of leaflets along a spine
    for (let i = 0; i < n * 2; i++) { const t = (Math.floor(i / 2) + 0.5) / n, side = i % 2 ? 1 : -1, l = p.w * (0.35 + 1.5 * Math.sin(Math.min(1, t * 1.05) * Math.PI) ** 0.7) * 0.75, z = (t - 0.5) * p.d, sag = -((t - 0.35) ** 2) * p.d * 0.45, o = pos.length / 3, th = p.d * 0.034; for (const [a, b, c] of [[0, 0, -th], [0, 0, th], [side * l, -l * 0.32, l * 0.75 + th * 0.3], [side * l * 0.96, -l * 0.32, l * 0.72]]) { pos.push(a, sag + b, z + c); nor.push(side * 0.25, 0.95, 0); const k = 0.75 + r() * 0.35; col.push(k, k, k) } idx.push(o, o + 1, o + 2, o, o + 2, o + 3) }
  } else for (let i = 0; i < n; i++) {
    if (p.r2) { const f = r(), a = r() - 0.5, b = r() - 0.5; if (f < 0.36) base.set(a, 0.5, b); else if (f < 0.68) base.set(a, b, r() < 0.5 ? 0.5 : -0.5); else base.set(r() < 0.5 ? 0.5 : -0.5, a, b); out.copy(base) } else { const u = r() * 2 - 1, t = r() * 6.283, k = Math.sqrt(1 - u * u), s = 0.5 * Math.cbrt(0.35 + r() * 0.65); base.set(Math.cos(t) * k * s, u * s, Math.sin(t) * k * s); out.copy(base) }
    base.multiply(v.set(p.w - size * 0.5, p.h - size * 0.3, p.d - size * 0.5)); out.normalize(); e.set((r() - 0.5) * 2.4, r() * 6.283, (r() - 0.5) * 2.4); q.setFromEuler(e); const o = pos.length / 3, light = 0.62 + r() * 0.5 + out.y * 0.16, z = size * (0.75 + r() * 0.5)
    for (const c of [[0, 0, 0], [0.34, 0.1, 0.5], [0, 0, 1], [-0.34, 0.1, 0.5]]) { v.set(c[0] * z, c[1] * z, (c[2] - 0.5) * z).applyQuaternion(q).add(base); pos.push(v.x, v.y, v.z); nor.push(out.x * 0.8, out.y * 0.6 + 0.5, out.z * 0.8); const k = light * (c[2] === 1 ? 1.1 : 0.95); col.push(k, k, k * 0.95) }
    idx.push(o, o + 1, o + 2, o, o + 2, o + 3)
  }
  if ((p.n ?? 0) > 200 && !p.r2) { const core = new THREE.IcosahedronGeometry(0.5, 1).scale(p.w * 0.56, p.h * 0.56, p.d * 0.56), a = core.attributes.position, b = core.attributes.normal, o = pos.length / 3; for (let i = 0; i < a.count; i++) { pos.push(a.getX(i), a.getY(i), a.getZ(i)); nor.push(b.getX(i), b.getY(i), b.getZ(i)); col.push(0.42, 0.42, 0.4); idx.push(o + i) } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx); return g
}
function solid(p: Part, low: boolean): THREE.BufferGeometry {
  const { w, d, h } = p; let g: THREE.BufferGeometry, centred = true
  if (p.s === 'box') g = p.r && p.r > 0.012 && !low ? new RoundedBoxGeometry(w, h, d, 2, Math.min(p.r, w / 2.01, h / 2.01, d / 2.01)) : new THREE.BoxGeometry(w, h, d)
  else if (p.s === 'soft') { const r = Math.min(p.r ?? 0.05, w / 2.01, h / 2.01, d / 2.01); g = low ? new THREE.BoxGeometry(w, h, d) : new RoundedBoxGeometry(w, h, d, 3, r) }
  else if (p.s === 'cyl') { const top = w / 2, bot = p.r2 ?? top, big = Math.max(top, bot); g = new THREE.CylinderGeometry(top, bot, h, p.n ?? (low ? 8 : big < 0.03 ? 8 : big < 0.12 ? 16 : 32)); if (p.n === 6) g.rotateY(Math.PI / 6); if (d !== w) g.scale(1, 1, d / w) }
  else if (p.s === 'ball') { const big = Math.max(w, d, h); g = new THREE.SphereGeometry(0.5, low || big < 0.08 ? 8 : 24, low || big < 0.08 ? 6 : 16).scale(w, h, d) }
  else if (p.s === 'leaf') g = foliage(p, low)
  else if (p.s === 'ring') { g = new THREE.TorusGeometry(w / 2, h, low ? 5 : 10, low ? 14 : 36).rotateX(Math.PI / 2) }
  else if (p.s === 'drape') { const n = p.n ?? 8, cols = n * (low ? 2 : 8), a = new THREE.PlaneGeometry(w, h, cols, 1), q = a.attributes.position; for (let i = 0; i < q.count; i++) q.setZ(i, Math.sin(((i % (cols + 1)) / cols) * n * Math.PI * 2) * d * 0.42 * (q.getY(i) > 0 ? 0.6 : 1)); a.computeVertexNormals(); g = a }
  else if (p.s === 'hip') { const along = w >= d, rl = Math.min(p.r ?? 0, Math.max(w, d) * 0.9) / 2, rx = along ? rl : 0, rz = along ? 0 : rl, W = w / 2, D = d / 2, H = h / 2, a = [-W, -H, -D], b = [W, -H, -D], c = [W, -H, D], e = [-W, -H, D], t0 = [-rx, H, -rz], t1 = [rx, H, rz], t = along ? [e, c, t1, e, t1, t0, b, a, t0, b, t0, t1, c, b, t1, a, e, t0] : [e, c, t1, b, a, t0, c, b, t0, c, t0, t1, a, e, t1, a, t1, t0]; g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([...t, a, b, c, a, c, e].flat(), 3)); g.computeVertexNormals() }
  else if (p.s === 'ext') { g = new THREE.ExtrudeGeometry(toShape(p.pts!), { depth: h, bevelEnabled: false }).rotateX(Math.PI / 2).translate(0, h, 0); centred = false }
  else { const r = low ? 0 : (p.r ?? 0); g = new THREE.ExtrudeGeometry(toShape(p.pts!), { depth: w - r * 2, bevelEnabled: r > 0, bevelThickness: r, bevelSize: r, bevelOffset: -r, bevelSegments: 2, steps: 1 }); g.translate(0, 0, r).applyMatrix4(M.set(0, 0, -1, w / 2, 0, 1, 0, 0, 1, 0, 0, 0, 0, 0, 0, 1)); centred = false }
  if (!g.index) g.setIndex([...Array(g.attributes.position.count).keys()]); if (p.s !== 'leaf') boxUv(g); else g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2))
  E.set((p.tilt ?? 0) * RAD, -(p.rot ?? 0) * RAD, -(p.roll ?? 0) * RAD, 'YZX'); Q.setFromEuler(E)
  return g.applyMatrix4(M.compose(new THREE.Vector3(p.x, p.s === 'ring' ? p.z : centred ? p.z + h / 2 : p.z, p.y), Q, new THREE.Vector3(1, 1, 1)))
}
export interface Lump { m: string; leafy: boolean; g: THREE.BufferGeometry }
/** Joins the parts of a piece into one mesh per material. */
export function lumps(parts: Part[], mx = false, my = false, low = false): Lump[] {
  const by = new Map<string, THREE.BufferGeometry[]>()
  for (const p of parts) { if (low && p.s !== 'leaf' && Math.max(p.w, p.d, p.h) < 0.09) continue; const k = (p.s === 'leaf' ? '~' : '') + p.m; by.set(k, [...(by.get(k) ?? []), solid(p, low)]) }
  return [...by].map(([k, list]) => { const g = mergeGeometries(list)!; if (mx || my) { g.scale(mx ? -1 : 1, 1, my ? -1 : 1); if (mx !== my) flip(g) } list.forEach((q) => q.dispose()); return { m: k.replace('~', ''), leafy: k[0] === '~', g } })
}
const shapes = new Map<string, Lump[]>()
export function itemLumps(i: Item, low = false) { const id = [i.key, i.w, i.d, i.h, !!i.mirror, low].join('|'); let l = shapes.get(id); if (!l) { shapes.set(id, (l = lumps(elOf(i.key).parts(i.w, i.d, i.h), i.mirror, false, low))); if (shapes.size > 900) { const [k, old] = shapes.entries().next().value!; old.forEach((q) => q.g.dispose()); shapes.delete(k) } } return l }
const clear = (m: THREE.Material) => m.transparent
const mesh = (g: THREE.BufferGeometry, m: THREE.Material) => { const o = new THREE.Mesh(g, m); o.castShadow = !clear(m); o.receiveShadow = true; return o }
export function itemMatrix(i: Item, out = new THREE.Matrix4()) { return out.compose(new THREE.Vector3(i.x, i.z, i.y), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -i.rot * RAD), new THREE.Vector3(1, 1, 1)) }
export function itemObject(i: Item, low = false) {
  const el = elOf(i.key), g = new THREE.Group(); g.userData.ref = { kind: 'item', id: i.id } satisfies Ref; for (const l of itemLumps(i, low)) { const o = mesh(l.g, partMaterial(l.m, i.main ?? el.main, i.alt ?? el.alt, undefined, l.leafy)); o.userData.shared = true; if (el.flat || i.key.startsWith('roofd')) o.castShadow = !el.flat; g.add(o) }
  itemMatrix(i).decompose(g.position, g.quaternion, g.scale); return g
}

// ---------- walls ----------
export const CAP = new THREE.MeshStandardMaterial({ color: '#4a453e', roughness: 1 })
const EDGE = new THREE.MeshStandardMaterial({ color: '#f2efe8', roughness: 0.9 }), RAIL = new THREE.MeshStandardMaterial({ color: '#c3c7ca', roughness: 0.3, metalness: 0.9 })
/** Seen only where a section cuts through a wall or slab. */
export const POCHE = new THREE.MeshBasicMaterial({ color: '#2b2824', side: THREE.BackSide })
const quad = (list: number[][], normal: [number, number, number]) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(list.flat(), 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(list.flatMap(() => normal), 3)); g.setIndex([0, 1, 2, 0, 2, 3]); return boxUv(g) }

export const wallHeight = (w: Wall, l: Level) => Math.min(w.h ?? (w.kind === 'railing' ? 1.05 : w.kind === 'low' ? 1.1 : 99), l.height - SLAB)
/** One wall with its openings, in its own space: x along the wall, y up, z to its left. */
export function wallObject(w: Wall, level: Level, cut?: number): THREE.Group {
  const g = new THREE.Group(), ol = outlinesOf(level.walls).get(w.id); g.position.set(w.a[0], 0, w.a[1]); g.userData.ref = { kind: 'wall', id: w.id } satisfies Ref; if (!ol) return g
  g.rotation.y = -Math.atan2(ol.u[1], ol.u[0]); const full = wallHeight(w, level), H = Math.min(full, cut ?? 99), s = (p: P) => dot(sub(p, w.a), ol.u), z = w.t / 2, add = (geo: THREE.BufferGeometry, m: THREE.Material, side?: 'left' | 'right') => { const o = mesh(geo, m); if (side) o.userData.ref = { kind: 'wall', id: w.id, side } satisfies Ref; g.add(o); return o }
  const cap = (h: number, m: THREE.Material) => { const c = new THREE.ShapeGeometry(toShape(ol.poly.map((p) => [s(p), -dot(sub(p, w.a), ol.n)]))); add(boxUv(c.rotateX(-Math.PI / 2).translate(0, h, 0)), m) }
  if (w.kind === 'railing') {
    const len = Math.max(s(ol.l1), s(ol.r1)), a = Math.min(s(ol.l0), s(ol.r0)), L = len - a, n = Math.max(1, Math.round(L / 1.2)), c = a + L / 2, P: Part[] = [{ s: 'box', w: L, d: 0.012, h: H - 0.13, x: c, y: 0, z: 0.05, m: 'glass' }, { s: 'box', w: L, d: 0.06, h: 0.045, x: c, y: 0, z: H - 0.045, m: 'steel' }, ...Array.from({ length: n + 1 }, (_, i): Part => ({ s: 'box', w: 0.04, d: 0.04, h: H, x: a + 0.02 + ((L - 0.04) * i) / n, y: 0, z: 0, m: 'steel' }))]
    for (const l of lumps(P)) add(l.g, l.m === 'steel' ? RAIL : partMaterial(l.m, '', '')); return g
  }
  const ops = level.openings.filter((o) => o.wall === w.id).map((o) => ({ o, at: openingFrame(o, w).at }))
  if (w.kind === 'glass') {
    const a = Math.min(s(ol.l0), s(ol.r0)), b = Math.max(s(ol.l1), s(ol.r1)), P: Part[] = [], stops = [a, ...ops.flatMap(({ o, at }) => [at - o.w / 2, at + o.w / 2]).sort((p, q) => p - q), b]
    for (let i = 0; i < stops.length - 1; i += 2) { const L = stops[i + 1] - stops[i]; if (L < 0.02) continue; const n = Math.max(1, Math.round(L / 1.2)), c = stops[i] + L / 2; P.push({ s: 'box', w: L, d: 0.014, h: H, x: c, y: 0, z: 0, m: 'glass' }, { s: 'box', w: L, d: 0.05, h: 0.06, x: c, y: 0, z: 0, m: 'dark' }, { s: 'box', w: L, d: 0.05, h: 0.05, x: c, y: 0, z: H - 0.05, m: 'dark' }, ...Array.from({ length: n + 1 }, (_, k): Part => ({ s: 'box', w: 0.045, d: 0.06, h: H, x: stops[i] + 0.0225 + ((L - 0.045) * k) / n, y: 0, z: 0, m: 'dark' }))) }
    for (const { o, at } of ops) if (o.sill + o.h < H - 0.05) P.push({ s: 'box', w: o.w, d: 0.014, h: H - o.sill - o.h, x: at, y: 0, z: o.sill + o.h, m: 'glass' })
    for (const l of lumps(P)) add(l.g, partMaterial(l.m, '', ''))
  } else {
    const holes = ops.filter(({ o }) => o.sill < H - 0.02).map(({ o, at }) => holeShape(o).map(([x, y]): P => [at + x, Math.max(0, Math.min(y, H + (o.sill + o.h >= H ? 0.02 : 0)))]))
    const face = (p0: P, p1: P, k: 1 | -1) => {
      const a = s(p0), b = s(p1), doors = holes.filter((h) => Math.min(...h.map((q) => q[1])) < 0.005 && Math.max(...h.map((q) => q[1])) < H - 0.004).sort((p, q) => p[0][0] - q[0][0]), slots = holes.filter((h) => Math.max(...h.map((q) => q[1])) >= H - 0.004), rest = holes.filter((h) => !doors.includes(h) && !slots.includes(h))
      // openings that touch the floor become notches in the outline, those that reach the top split the wall
      const pieces: [number, number][] = []; let x = a; for (const h of [...slots].sort((p, q) => Math.min(...p.map((v) => v[0])) - Math.min(...q.map((v) => v[0])))) { const xs = h.map((v) => v[0]); pieces.push([x, Math.min(...xs)]); x = Math.max(...xs) } pieces.push([x, b])
      const list: THREE.BufferGeometry[] = []
      for (const [p, q] of pieces) { if (q - p < 0.004) continue; const mine = doors.filter((h) => h.every((v) => v[0] > p - 0.01 && v[0] < q + 0.01)), base: P[] = [[p, 0]]; for (const h of mine) { const rev = [...h.slice(2), h[0]], xs = h.map((v) => v[0]); base.push([Math.min(...xs), 0], ...rev.slice(0, -1).reverse(), [Math.max(...xs), 0]) } base.push([q, 0], [q, H], [p, H]); list.push(new THREE.ShapeGeometry(toShape(clean(base), rest.filter((h) => h.every((v) => v[0] > p && v[0] < q))), 1)) }
      for (const h of slots) { const lo = Math.min(...h.map((v) => v[1])), xs = h.map((v) => v[0]); if (lo > 0.01) list.push(new THREE.ShapeGeometry(toShape([[Math.min(...xs), 0], [Math.max(...xs), 0], [Math.max(...xs), lo], [Math.min(...xs), lo]]))) }
      if (!list.length) return; const geo = mergeGeometries(list)!; geo.translate(0, 0, k * z); if (k < 0) { flip(geo); const n = geo.attributes.normal; for (let i = 0; i < n.count; i++) n.setZ(i, -1) }
      const key = k > 0 ? w.left : w.right, col = k > 0 ? w.leftColor : w.rightColor; add(geo, finishMaterial(key, col), k > 0 ? 'left' : 'right')
    }
    face(ol.l0, ol.l1, 1); face(ol.r0, ol.r1, -1); cap(H, CAP)
    const end = (p: P, q: P) => { const a = [s(p), dot(sub(p, w.a), ol.n)], b = [s(q), dot(sub(q, w.a), ol.n)], l = Math.hypot(b[1] - a[1], b[0] - a[0]) || 1; return quad([[a[0], 0, a[1]], [b[0], 0, b[1]], [b[0], H, b[1]], [a[0], H, a[1]]], [-(b[1] - a[1]) / l, 0, (b[0] - a[0]) / l]) }; if (!ol.free0) add(end(ol.r0, ol.l0), CAP); if (!ol.free1) add(end(ol.l1, ol.r1), CAP)
    if (ol.free0) add(quad([[0, 0, -z], [0, 0, z], [0, H, z], [0, H, -z]], [-1, 0, 0]), finishMaterial(w.left, w.leftColor)); if (ol.free1) { const e = s(ol.l1); add(quad([[e, 0, z], [e, 0, -z], [e, H, -z], [e, H, z]], [1, 0, 0]), finishMaterial(w.left, w.leftColor)) }
    for (const h of holes) { const list: THREE.BufferGeometry[] = [], cx = h.reduce((q, v) => q + v[0], 0) / h.length, cy = h.reduce((q, v) => q + v[1], 0) / h.length; for (let i = 0; i < h.length; i++) { const p = h[i], q = h[(i + 1) % h.length]; if ((p[1] < 0.005 && q[1] < 0.005) || (p[1] > H - 0.004 && q[1] > H - 0.004) || Math.hypot(p[0] - q[0], p[1] - q[1]) < 0.002) continue; let nx = -(q[1] - p[1]), ny = q[0] - p[0]; const l = Math.hypot(nx, ny); nx /= l; ny /= l; if (nx * (cx - p[0]) + ny * (cy - p[1]) < 0) { nx = -nx; ny = -ny } const k = quad([[p[0], p[1], -z], [q[0], q[1], -z], [q[0], q[1], z], [p[0], p[1], z]], [nx, ny, 0]), a = new THREE.Vector3(q[0] - p[0], q[1] - p[1], 0).cross(new THREE.Vector3(q[0] - p[0], q[1] - p[1], 2 * z)); if (a.x * nx + a.y * ny < 0) flip(k); list.push(k) } if (list.length) add(mergeGeometries(list)!, EDGE) }
  }
  if (cut === undefined) for (const { o, at } of ops) g.add(openingObject(o, w, level, at))
  return g
}
const clean = (pts: P[]) => pts.filter((p, i) => { const q = pts[(i + 1) % pts.length]; return Math.abs(p[0] - q[0]) > 1e-5 || Math.abs(p[1] - q[1]) > 1e-5 })
function openingObject(o: Opening, w: Wall, level: Level, at: number) {
  const g = new THREE.Group(); g.position.x = at; g.userData.ref = { kind: 'opening', id: o.id } satisfies Ref
  const c = o.color ?? opOf(o.key).color; for (const l of lumps([...openingParts(o, w.t), ...dressingParts(o, w.t, level.height - SLAB)], o.mirror, o.flip)) g.add(mesh(l.g, partMaterial(l.m, c, c, o.dress?.color)))
  const hit = new THREE.Mesh(new THREE.BoxGeometry(o.w, o.h, w.t + 0.06), HIT); hit.position.y = o.sill + o.h / 2; hit.userData.hit = true; g.add(hit); return g
}
/** Invisible to the eye but not to the pointer. */
export const HIT = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false, colorWrite: false })

// ---------- floors, slabs, ceilings, ground ----------
/** Part of a polygon that lies inside a convex outline. */
function clip(poly: P[], by: P[]): P[] { let out = poly; for (let i = 0; i < by.length && out.length; i++) { const a = by[i], b = by[(i + 1) % by.length], side = (p: P) => (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]), src = out; out = []; for (let k = 0; k < src.length; k++) { const p = src[k], q = src[(k + 1) % src.length], s = side(p), t = side(q); if (s >= 0) out.push(p); if (s >= 0 !== t >= 0) { const f = s / (s - t); out.push([p[0] + (q[0] - p[0]) * f, p[1] + (q[1] - p[1]) * f]) } } } return out }
export const voidsOf = (below?: Level) => (below?.items ?? []).filter((i) => elOf(i.key).hole && i.z + i.h > below!.height - 0.6).map((i) => rectOf(i))
const cutout = (poly: P[], voids: P[][]) => voids.map((v) => clip(poly, v)).filter((h) => h.length > 2 && area(h) > 0.02).map((h) => { const c = h.reduce((s, p): P => [s[0] + p[0] / h.length, s[1] + p[1] / h.length], [0, 0] as P); return h.map((p): P => [c[0] + (p[0] - c[0]) * 0.997, c[1] + (p[1] - c[1]) * 0.997]) })
/** Pushes an outline outwards. */
const grow = (poly: P[], k: number) => poly.map((c, i): P => { const p = poly[(i - 1 + poly.length) % poly.length], q = poly[(i + 1) % poly.length], u = unit(sub(c, p)), v = unit(sub(q, c)), n: P = [u[1] + v[1], -u[0] - v[0]], l = (n[0] ** 2 + n[1] ** 2) / 2 || 1; return [c[0] + (n[0] * k) / l, c[1] + (n[1] * k) / l] })
const flatUp = (poly: P[], holes: P[][], y: number) => { const g = new THREE.ShapeGeometry(toShape(poly, holes)).rotateX(Math.PI / 2).translate(0, y, 0), n = g.attributes.normal; flip(g); for (let i = 0; i < n.count; i++) n.setXYZ(i, 0, 1, 0); return g }
const flatDown = (poly: P[], holes: P[][], y: number) => new THREE.ShapeGeometry(toShape(poly, holes)).rotateX(Math.PI / 2).translate(0, y, 0)
const slab = (poly: P[], holes: P[][], y: number, t: number) => new THREE.ExtrudeGeometry(toShape(poly, holes), { depth: t, bevelEnabled: false }).rotateX(Math.PI / 2).translate(0, y, 0)

export interface Built { group: THREE.Group; items: Map<string, { ref: Item; o: THREE.Group; wall: string | null }>; walls: Map<string, { full: THREE.Group; low: THREE.Group; out: P | null; mid: P }>; ceiling: THREE.Group; roof: THREE.Group; zones: THREE.Group; poche: THREE.Mesh | null }
export function buildShell(level: Level, below?: Level, above?: Level): Omit<Built, 'items'> {
  const group = new THREE.Group(), ceiling = new THREE.Group(), roof = new THREE.Group(), zones = new THREE.Group(), walls: Built['walls'] = new Map(), { rooms, outer } = roomsOf(level), voids = voidsOf(below), cavities: THREE.BufferGeometry[] = []
  for (const r of rooms) {
    const holes = [...r.holes, ...cutout(r.poly, voids)], f = mesh(flatUp(r.poly, holes, 0), finishMaterial(r.tag?.floor ?? 'vitrified')); f.castShadow = false; f.userData.ref = { kind: 'room', id: r.id } satisfies Ref; group.add(f)
    if (!OUTDOOR.has(r.tag?.type ?? 'room')) { const c = mesh(flatDown(r.poly, [...r.holes, ...cutout(r.poly, voidsOf(level))], level.height - SLAB), finishMaterial('paint', r.tag?.ceiling ?? '#f7f6f2')); c.castShadow = false; ceiling.add(c) }
  }
  for (const o of outer) { const g = slab(o, cutout(o, voids), -0.004, SLAB - 0.004); cavities.push(g); group.add(mesh(g, EDGE)); }
  const over = above ? roomsOf(above).rooms.map((r) => r.poly) : []; for (const r of rooms) if (!OUTDOOR.has(r.tag?.type ?? 'room') && !over.some((p) => inside(r.label, p))) roof.add(mesh(slab(grow(r.poly, 0.1), r.holes, level.height, SLAB), EDGE))
  for (const w of level.walls) {
    if (w.kind === 'virtual') continue; const full = wallObject(w, level), low = wallObject(w, level, 0.12), mid: P = [(w.a[0] + w.b[0]) / 2, (w.a[1] + w.b[1]) / 2]; low.visible = false; group.add(full, low); full.updateMatrixWorld(true)
    if (w.kind === 'solid' || w.kind === 'low') for (const c of full.children) if (c instanceof THREE.Mesh) cavities.push(c.geometry.clone().applyMatrix4(full.matrixWorld))
    const u = [(w.b[0] - w.a[0]), (w.b[1] - w.a[1])], l = Math.hypot(u[0], u[1]) || 1, n: P = [-u[1] / l, u[0] / l], on = (k: number) => rooms.some((r) => !OUTDOOR.has(r.tag?.type ?? 'room') && r.edges.some((e) => e.wall === w.id && Math.sign(dot(sub(e.b, e.a), [u[0], u[1]])) === k)), left = on(1), right = on(-1)
    walls.set(w.id, { full, low, mid, out: left && !right ? [-n[0], -n[1]] : right && !left ? n : null })
  }
  level.zones.forEach((z, i) => { if (z.pts.length < 3) return; const y = z.z - 0.022 + (i % 6) * 0.003, m = z.height > 0.01 ? mesh(slab(z.pts, [], z.z + z.height, z.height), finishMaterial(z.finish)) : mesh(flatUp(z.pts, [], y), finishMaterial(z.finish)); m.castShadow = z.height > 0.01; m.userData.ref = { kind: 'zone', id: z.id } satisfies Ref; zones.add(m) })
  let poche: THREE.Mesh | null = null; if (cavities.length) { const g = mergeGeometries(cavities.map((c) => { const k = c.index ? c.toNonIndexed() : c.clone(); for (const a of Object.keys(k.attributes)) if (a !== 'position') k.deleteAttribute(a); return k })); if (g) { poche = new THREE.Mesh(g, POCHE); poche.visible = false; group.add(poche) } }
  ceiling.visible = roof.visible = false; group.add(ceiling, roof, zones); return { group, walls, ceiling, roof, zones, poche }
}
export function wallBehind(i: Item, level: Level): string | null { if (!elOf(i.key).wall || i.z < 0.3) return null; const p: P = [i.x, i.y]; for (const w of level.walls) if (w.kind !== 'virtual' && project(p, w.a, w.b).d < w.t / 2 + i.d / 2 + 0.12) return w.id; return null }

/** Merges a finished level into one mesh per material, for the storeys that are not being edited. */
export function bake(root: THREE.Object3D): THREE.Group {
  root.updateMatrixWorld(true); const inv = root.matrixWorld.clone().invert(), by = new Map<THREE.Material, { g: THREE.BufferGeometry[]; cast: boolean }>(), out = new THREE.Group()
  const walk = (o: THREE.Object3D) => { if (!o.visible) return; if (o instanceof THREE.Mesh && !o.userData.hit) { const src = o.geometry as THREE.BufferGeometry, g = new THREE.BufferGeometry(); for (const a of ['position', 'normal', 'uv']) if (src.attributes[a]) g.setAttribute(a, src.attributes[a].clone()); g.setIndex(src.index ? src.index.clone() : [...Array(src.attributes.position.count).keys()]); if (!g.attributes.uv) boxUv(g); if ((o.material as THREE.MeshStandardMaterial).vertexColors) g.setAttribute('color', src.attributes.color.clone()); g.applyMatrix4(M.multiplyMatrices(inv, o.matrixWorld)); const m = o.material as THREE.Material, e = by.get(m) ?? { g: [], cast: o.castShadow }; e.g.push(g); by.set(m, e) } o.children.forEach(walk) }
  walk(root); for (const [m, e] of by) { const g = mergeGeometries(e.g); e.g.forEach((q) => q.dispose()); if (!g) continue; const o = mesh(g, m); o.castShadow = e.cast; out.add(o) } return out
}
/** Furniture of a storey that is not being edited, drawn as repeated instances. */
export function instanced(items: Item[], low: boolean): THREE.Group {
  const by = new Map<string, { l: Lump; mat: THREE.Material; at: Item[]; flat: boolean }>(), out = new THREE.Group()
  for (const i of items) { const el = elOf(i.key); itemLumps(i, low).forEach((l) => { const mat = partMaterial(l.m, i.main ?? el.main, i.alt ?? el.alt, undefined, l.leafy), id = `${l.g.uuid}|${mat.uuid}`, e = by.get(id) ?? { l, mat, at: [], flat: el.flat }; e.at.push(i); by.set(id, e) }) }
  for (const e of by.values()) { const o = new THREE.InstancedMesh(e.l.g, e.mat, e.at.length); e.at.forEach((i, k) => o.setMatrixAt(k, itemMatrix(i))); o.castShadow = !e.flat && !clear(e.mat); o.receiveShadow = true; o.userData.shared = true; out.add(o) } return out
}
export function free(root: THREE.Object3D) { root.traverse((o) => { if (o instanceof THREE.InstancedMesh) o.dispose(); if (o instanceof THREE.Mesh && !o.userData.shared) o.geometry.dispose() }) }
export const elevations = (d: Doc) => { let z = 0; return d.levels.map((l) => { const at = z; z += l.height; return at }) }
