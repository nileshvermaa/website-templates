import type { Level, Opening, P, RoomTag, Wall } from './types.ts'

export const sub = (a: P, b: P): P => [a[0] - b[0], a[1] - b[1]]
export const add = (a: P, b: P, k = 1): P => [a[0] + b[0] * k, a[1] + b[1] * k]
export const len = (a: P) => Math.hypot(a[0], a[1])
export const dist = (a: P, b: P) => Math.hypot(a[0] - b[0], a[1] - b[1])
export const cross = (a: P, b: P) => a[0] * b[1] - a[1] * b[0]
export const dot = (a: P, b: P) => a[0] * b[0] + a[1] * b[1]
export const unit = (a: P): P => { const l = len(a) || 1; return [a[0] / l, a[1] / l] }
export const normal = (u: P): P => [-u[1], u[0]]
export const lerp = (a: P, b: P, t: number): P => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]
export const same = (a: P, b: P) => Math.abs(a[0] - b[0]) < 0.002 && Math.abs(a[1] - b[1]) < 0.002
export const rotate = (p: P, deg: number): P => { const r = deg * Math.PI / 180, c = Math.cos(r), s = Math.sin(r); return [p[0] * c - p[1] * s, p[0] * s + p[1] * c] }
export const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v))
export const wallLength = (w: Wall) => dist(w.a, w.b)

export const signedArea = (p: P[]) => p.reduce((s, a, i) => s + cross(a, p[(i + 1) % p.length]), 0) / 2
export const area = (p: P[]) => Math.abs(signedArea(p))
export const perimeter = (p: P[]) => p.reduce((s, a, i) => s + dist(a, p[(i + 1) % p.length]), 0)
export function inside(q: P, poly: P[]) {
  let r = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i], b = poly[j]
    if (a[1] > q[1] !== b[1] > q[1] && q[0] < ((b[0] - a[0]) * (q[1] - a[1])) / (b[1] - a[1]) + a[0]) r = !r
  }
  return r
}
export function bounds(pts: P[]) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity
  for (const [x, y] of pts) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y) }
  return { x0, y0, x1, y1, w: x1 - x0, h: y1 - y0, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2 }
}
/** Closest point of segment ab to p, with t from 0 at a to 1 at b. */
export function project(p: P, a: P, b: P) {
  const d = sub(b, a), l = dot(d, d), t = l ? clamp(dot(sub(p, a), d) / l, 0, 1) : 0, q = lerp(a, b, t)
  return { t, q, d: dist(p, q) }
}
export function lineHit(p: P, u: P, q: P, v: P): P | null {
  const k = cross(u, v)
  return Math.abs(k) < 1e-6 ? null : add(p, u, cross(sub(q, p), v) / k)
}
/** Corners of a rotated rectangle around (x, y). */
export const rectOf = (o: { x: number; y: number; w: number; d: number; rot: number }, grow = 0): P[] => {
  const w = o.w / 2 + grow, d = o.d / 2 + grow
  return ([[-w, -d], [w, -d], [w, d], [-w, d]] as P[]).map((c) => add([o.x, o.y], rotate(c, o.rot)))
}
/** Separating axis test for two convex outlines; touching does not count. */
export function overlaps(a: P[], b: P[], slack = 0.01) {
  for (const poly of [a, b]) for (let i = 0; i < poly.length; i++) {
    if (dist(poly[i], poly[(i + 1) % poly.length]) < 0.001) continue
    const n = normal(unit(sub(poly[(i + 1) % poly.length], poly[i]))), pa = a.map((p) => dot(p, n)), pb = b.map((p) => dot(p, n))
    if (Math.max(...pa) - slack <= Math.min(...pb) || Math.max(...pb) - slack <= Math.min(...pa)) return false
  }
  return true
}

// ---------- walls ----------
export interface Outline { poly: P[]; l0: P; l1: P; r0: P; r1: P; free0: boolean; free1: boolean; u: P; n: P }

/** Wall outlines with mitred corners, so neighbouring walls meet without gaps or overlaps. The left side is a→b turned towards +n. */
export function wallOutlines(walls: Wall[]): Map<string, Outline> {
  const solid = walls.filter((w) => w.kind !== 'virtual' && dist(w.a, w.b) > 0.001), out = new Map<string, Outline>()
  const corner = (w: Wall, at: P, d: P): { plus: P; minus: P; free: boolean } => {
    const m = normal(d), half = w.t / 2, plus = add(at, m, half), minus = add(at, m, -half)
    const mates = solid.filter((o) => o !== w && (same(o.a, at) || same(o.b, at))).map((o) => ({ o, d: unit(same(o.a, at) ? sub(o.b, o.a) : sub(o.a, o.b)) }))
    if (!mates.length) {
      const host = solid.find((o) => o !== w && !same(o.a, at) && !same(o.b, at) && project(at, o.a, o.b).d < o.t / 2 + 0.002)
      if (!host) return { plus, minus, free: true }
      const hu = unit(sub(host.b, host.a)), hn = normal(hu), side = Math.sign(dot(d, hn)) || 1, face = add(host.a, hn, (side * host.t) / 2)
      return { plus: lineHit(plus, d, face, hu) ?? plus, minus: lineHit(minus, d, face, hu) ?? minus, free: false }
    }
    const angle = (v: P) => { const a = Math.atan2(cross(d, v), dot(d, v)); return a <= 1e-6 ? a + Math.PI * 2 : a }
    const sorted = mates.map((q) => ({ ...q, k: angle(q.d) })).sort((a, b) => a.k - b.k), next = sorted[0], prev = sorted[sorted.length - 1]
    const meet = (p: P, q: { o: Wall; d: P }, sign: number) => {
      if (Math.abs(cross(d, q.d)) < 0.06) return p
      const hit = lineHit(p, d, add(at, normal(q.d), (sign * q.o.t) / 2), q.d)
      return hit && dist(hit, at) < 4 * Math.max(w.t, q.o.t) ? hit : p
    }
    return { plus: meet(plus, next, -1), minus: meet(minus, prev, 1), free: false }
  }
  for (const w of solid) {
    const u = unit(sub(w.b, w.a)), n = normal(u), s = corner(w, w.a, u), e = corner(w, w.b, [-u[0], -u[1]])
    const l0 = s.plus, r0 = s.minus, l1 = e.minus, r1 = e.plus
    out.set(w.id, { l0, l1, r0, r1, u, n, free0: s.free, free1: e.free, poly: [l0, l1, ...(e.free ? [] : [w.b]), r1, r0, ...(s.free ? [] : [w.a])] })
  }
  return out
}

// ---------- rooms ----------
export interface Room { id: string; tag: RoomTag | null; poly: P[]; inner: P[]; holes: P[][]; area: number; gross: number; label: P; walls: Set<string>; edges: { wall: string; a: P; b: P }[] }
interface Edge { a: number; b: number; w: Wall }

/** Finds every area closed off by walls. Dividers of kind "virtual" count, so an open plan can still be split into named areas. */
export function findRooms(level: Pick<Level, 'walls' | 'rooms'>): { rooms: Room[]; outer: P[][] } {
  const pts: P[] = [], find = (p: P) => { let i = pts.findIndex((q) => same(p, q)); if (i < 0) i = pts.push(p) - 1; return i }
  const edges: Edge[] = [], seen = new Set<string>()
  for (const w of level.walls) {
    const u = sub(w.b, w.a), l = len(u); if (l < 0.01) continue
    const cuts = new Set<number>([0, 1])
    for (const o of level.walls) if (o !== w) {
      for (const q of [o.a, o.b]) { const k = project(q, w.a, w.b); if (k.d < Math.max(0.004, (w.t / 2) * 0.9) && k.t > 0.001 && k.t < 0.999) cuts.add(k.t) }
      const v = sub(o.b, o.a), k = cross(u, v)
      if (Math.abs(k) > 1e-6) { const s = cross(sub(o.a, w.a), v) / k, t = cross(sub(o.a, w.a), u) / k; if (s > 0.001 && s < 0.999 && t > 0.001 && t < 0.999) cuts.add(s) }
    }
    const list = [...cuts].sort((a, b) => a - b).map((t) => snapTo(lerp(w.a, w.b, t)))
    for (let i = 1; i < list.length; i++) { const a = find(list[i - 1]), b = find(list[i]), k = a < b ? `${a}-${b}` : `${b}-${a}`; if (a !== b && !seen.has(k)) { seen.add(k); edges.push({ a, b, w }) } }
  }
  function snapTo(p: P): P { for (const w of level.walls) { if (dist(p, w.a) < w.t * 0.45) return w.a; if (dist(p, w.b) < w.t * 0.45) return w.b } return p }
  // walls that lead nowhere cannot enclose anything
  let live = edges
  for (let go = true; go;) { const deg = new Map<number, number>(); for (const e of live) for (const i of [e.a, e.b]) deg.set(i, (deg.get(i) ?? 0) + 1); const kept = live.filter((e) => deg.get(e.a)! > 1 && deg.get(e.b)! > 1); go = kept.length < live.length; live = kept }
  const from = new Map<number, { to: number; w: Wall; ang: number }[]>()
  for (const e of live) for (const [a, b] of [[e.a, e.b], [e.b, e.a]]) { const d = sub(pts[b], pts[a]); from.set(a, [...(from.get(a) ?? []), { to: b, w: e.w, ang: Math.atan2(d[1], d[0]) }]) }
  for (const l of from.values()) l.sort((p, q) => p.ang - q.ang)
  const used = new Set<string>(), faces: { poly: P[]; walls: Wall[] }[] = [], outer: { poly: P[]; walls: Wall[] }[] = []
  for (const e of live) for (const [s, t] of [[e.a, e.b], [e.b, e.a]]) {
    if (used.has(`${s}>${t}`)) continue
    const poly: P[] = [], walls: Wall[] = []; let a = s, b = t
    for (let guard = 0; guard < 4000 && !used.has(`${a}>${b}`); guard++) {
      used.add(`${a}>${b}`); poly.push(pts[a]); const list = from.get(b)!, back = list.findIndex((q) => q.to === a); walls.push(from.get(a)!.find((q) => q.to === b)!.w)
      const next = list[(back - 1 + list.length) % list.length]; a = b; b = next.to
    }
    const k = signedArea(poly); if (k > 0.05) faces.push({ poly, walls }); else if (k < -0.05) outer.push({ poly, walls })
  }
  const offset = (f: { poly: P[]; walls: Wall[] }, sign: number) => {
    const n = f.poly.length, res: P[] = []
    for (let i = 0; i < n; i++) {
      const p = f.poly[(i - 1 + n) % n], c = f.poly[i], q = f.poly[(i + 1) % n], u = unit(sub(c, p)), v = unit(sub(q, c)), tu = thick(f.walls[(i - 1 + n) % n]) * sign, tv = thick(f.walls[i]) * sign
      const a = add(c, normal(u), tu), b = add(c, normal(v), tv), hit = Math.abs(cross(u, v)) < 0.06 ? null : lineHit(a, u, b, v)
      if (hit && dist(hit, c) < 6 * Math.max(Math.abs(tu), Math.abs(tv), 0.01)) res.push(hit); else if (dist(a, b) < 0.002) res.push(a); else res.push(a, b)
    }
    return res
  }
  const thick = (w: Wall) => (w.kind === 'virtual' ? 0 : w.t / 2)
  const claimed = new Set<string>()
  const rooms = faces.sort((a, b) => area(a.poly) - area(b.poly)).map((f, i): Room => {
    const tag = level.rooms.find((t) => !claimed.has(t.id) && inside(t.at, f.poly)) ?? null; if (tag) claimed.add(tag.id)
    const inner = offset(f, 1), holes = outer.filter((o) => !o.poly.some((p) => f.poly.some((q) => same(p, q))) && inside(o.poly[0], f.poly) && !faces.some((g) => g !== f && area(g.poly) < area(f.poly) && inside(offset(o, 1)[0], g.poly))).map((o) => offset(o, 1))
    return { id: tag?.id ?? `auto-${i}`, tag, poly: f.poly, inner, holes, gross: area(f.poly), area: Math.max(0, area(inner) - holes.reduce((s, h) => s + area(h), 0)), label: labelPoint(inner, holes), walls: new Set(f.walls.map((w) => w.id)), edges: f.poly.map((a, j) => ({ wall: f.walls[j].id, a, b: f.poly[(j + 1) % f.poly.length] })) }
  })
  return { rooms, outer: outer.map((o) => offset(o, 1).reverse()) }
}

/** The roomiest spot inside an outline, so labels never fall outside an L-shaped room. */
export function labelPoint(poly: P[], holes: P[][] = []): P {
  const b = bounds(poly), edge = (p: P) => { let d = Infinity; for (const h of [poly, ...holes]) h.forEach((a, i) => { d = Math.min(d, project(p, a, h[(i + 1) % h.length]).d) }); return d }
  let best: P = [b.cx, b.cy], score = inside(best, poly) && !holes.some((h) => inside(best, h)) ? edge(best) * 1.15 : -1
  for (let i = 1; i < 12; i++) for (let j = 1; j < 12; j++) { const p: P = [b.x0 + (b.w * i) / 12, b.y0 + (b.h * j) / 12]; if (!inside(p, poly) || holes.some((h) => inside(p, h))) continue; const s = edge(p); if (s > score + 0.01) { score = s; best = p } }
  return best
}

const roomCache = new WeakMap<Wall[], { tags: RoomTag[]; res: ReturnType<typeof findRooms> }>()
export function roomsOf(level: Level) {
  const hit = roomCache.get(level.walls); if (hit && hit.tags === level.rooms) return hit.res
  const res = findRooms(level); roomCache.set(level.walls, { tags: level.rooms, res }); return res
}
const outlineCache = new WeakMap<Wall[], Map<string, Outline>>()
export function outlinesOf(walls: Wall[]) { let o = outlineCache.get(walls); if (!o) outlineCache.set(walls, (o = wallOutlines(walls))); return o }

/** Where an opening sits: centre point, wall direction and wall normal. */
export function openingFrame(o: Opening, w: Wall) {
  const u = unit(sub(w.b, w.a)), l = wallLength(w), at = clamp(o.at, Math.min(o.w / 2, l / 2), Math.max(l - o.w / 2, l / 2))
  return { c: add(w.a, u, at), u, n: normal(u), at, rot: (Math.atan2(u[1], u[0]) * 180) / Math.PI }
}
export const levelPoints = (l: Level): P[] => [...l.walls.flatMap((w) => [w.a, w.b]), ...l.zones.flatMap((z) => z.pts), ...l.items.flatMap((i) => rectOf(i))]
