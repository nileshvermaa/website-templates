import { add, bounds, dist, dot, inside, normal, overlaps, outlinesOf, project, rectOf, rotate, sub, unit, wallLength } from './geom.ts'
import { elOf } from './library.ts'
import { mm } from './types.ts'
import type { Item, Level, Opening, P, Wall } from './types.ts'

export interface Guide { a: P; b: P }
export interface Snapped { x: number; y: number; rot: number; guides: Guide[] }
export const nearestWall = (level: Level, p: P, reach = Infinity, solid = true) => { let best: { w: Wall; q: P; d: number; t: number } | null = null; for (const w of level.walls) { if (solid && w.kind === 'virtual') continue; const k = project(p, w.a, w.b); if (k.d - w.t / 2 < reach && (!best || k.d - w.t / 2 < best.d)) best = { w, q: k.q, d: k.d - w.t / 2, t: k.t } } return best }

/** Settles a piece where a person would want it: back against the wall, edge to edge with its neighbour, or in line with other furniture. */
export function snapItem(level: Level, i: Item, p: P, o: { grid: number; snap: boolean; guides: boolean }): Snapped {
  const el = elOf(i.key); let [x, y] = p, rot = i.rot; const guides: Guide[] = []; if (!o.snap) return { x: mm(x), y: mm(y), rot, guides }
  const near = el.wall ? nearestWall(level, p, Math.max(0.45, i.d * 0.75)) : null
  if (near) {
    const { w } = near, u = unit(sub(w.b, w.a)), n = normal(u), side = dot(sub(p, w.a), n) >= 0 ? 1 : -1, f: P = [n[0] * side, n[1] * side], ol = outlinesOf(level.walls).get(w.id)
    rot = mm((Math.atan2(-f[0], f[1]) * 180) / Math.PI); let s = dot(sub(p, w.a), u); const ends = ol ? (side > 0 ? [ol.l0, ol.l1] : [ol.r0, ol.r1]).map((q) => dot(sub(q, w.a), u)) : [0, wallLength(w)], marks = [Math.min(...ends), Math.max(...ends)], off = w.t / 2 + i.d / 2 + 0.005
    for (const q of level.walls) if (q !== w && q.kind !== 'virtual') for (const e of [q.a, q.b]) { const k = project(e, w.a, w.b); if (k.d < w.t / 2 + 0.02) { const c = dot(sub(k.q, w.a), u); marks.push(c - q.t / 2, c + q.t / 2) } }
    for (const q of level.items) if (q.id !== i.id && Math.abs(dot(sub([q.x, q.y], w.a), n) * side - w.t / 2) < q.d) { const r = rectOf(q).map((c) => dot(sub(c, w.a), u)); marks.push(Math.min(...r), Math.max(...r)) }
    let hit = 0.09, ds = 0; for (const m of marks) for (const e of [s - i.w / 2, s + i.w / 2]) if (Math.abs(m - e) < hit) { hit = Math.abs(m - e); ds = m - e }
    s = ds ? s + ds : Math.round(s / o.grid) * o.grid; const c = add(add(w.a, u, s), f, off); return { x: mm(c[0]), y: mm(c[1]), rot, guides }
  }
  const me = bounds(rectOf({ ...i, x, y })); let gx = 0, gy = 0, bx = 0.07, by = 0.07, ax: P | null = null, ay: P | null = null
  if (o.guides) for (const q of level.items) { if (q.id === i.id || dist([q.x, q.y], [x, y]) > 6) continue; const b = bounds(rectOf(q)); for (const [m, e] of [[b.cx, me.cx], [b.x0, me.x0], [b.x1, me.x1], [b.x0, me.x1], [b.x1, me.x0]]) if (Math.abs(m - e) < bx) { bx = Math.abs(m - e); gx = m - e; ax = [m, q.y] } for (const [m, e] of [[b.cy, me.cy], [b.y0, me.y0], [b.y1, me.y1], [b.y0, me.y1], [b.y1, me.y0]]) if (Math.abs(m - e) < by) { by = Math.abs(m - e); gy = m - e; ay = [q.x, m] } }
  x = ax ? x + gx : Math.round(x / o.grid) * o.grid; y = ay ? y + gy : Math.round(y / o.grid) * o.grid
  if (ax) guides.push({ a: [ax[0], Math.min(ax[1], y)], b: [ax[0], Math.max(ax[1], y)] }); if (ay) guides.push({ a: [Math.min(ay[0], x), ay[1]], b: [Math.max(ay[0], x), ay[1]] })
  return { x: mm(x), y: mm(y), rot, guides }
}
/** Keeps an opening on its wall, clear of the ends and of its neighbours, lined up with the middle when close. */
export function snapOpening(level: Level, o: Pick<Opening, 'id' | 'w'>, w: Wall, at: number, grid: number, snap = true) {
  const l = wallLength(w), half = o.w / 2, lo = half + 0.03, hi = l - half - 0.03; if (hi < lo) return mm(l / 2); let v = Math.min(hi, Math.max(lo, at)); if (snap) v = Math.abs(v - l / 2) < 0.08 ? l / 2 : Math.min(hi, Math.max(lo, Math.round(v / (grid / 2)) * (grid / 2)))
  for (const q of level.openings) if (q.wall === w.id && q.id !== o.id && Math.abs(q.at - v) < half + q.w / 2 + 0.02) { const gap = half + q.w / 2 + 0.02, a = q.at + gap, b = q.at - gap; v = v >= q.at ? (a <= hi ? a : b) : b >= lo ? b : a }
  return mm(Math.min(hi, Math.max(lo, v)))
}
/** Things under an item move with it: a lamp on a table, a sink on a counter. */
export const carried = (level: Level, i: Item) => { const r = rectOf(i, 0.01), flat = i.d * i.w < 12 && !elOf(i.key).flat; return flat ? level.items.filter((q) => q.id !== i.id && !q.lock && q.w * q.d < i.w * i.d && q.z > 0.3 && Math.abs(q.z - (i.z + i.h)) < 0.08 && inside([q.x, q.y], r)).map((q) => q.id) : [] }
/** Things meant to reach over others: shades, tree crowns, and lights or fans that share a ceiling. */
const OVER = /^(umbrella|pergola|gazebo|tree|palm)/, HUNG = /light|lamp|pendant|chandelier|fan|track|spot|panel/, STRUCT = /column|stairs/
export const clashes = (level: Level) => { const out = new Set<string>(), solid = level.items.filter((i) => !elOf(i.key).flat && elOf(i.key).group !== 'Roofs').map((i) => ({ i, r: rectOf(i, -0.02), b: bounds(rectOf(i)) })); for (let a = 0; a < solid.length; a++) for (let b = a + 1; b < solid.length; b++) { const p = solid[a], q = solid[b]; if (p.b.x1 < q.b.x0 || q.b.x1 < p.b.x0 || p.b.y1 < q.b.y0 || q.b.y1 < p.b.y0 || p.i.z + p.i.h <= q.i.z + 0.03 || q.i.z + q.i.h <= p.i.z + 0.03) continue; if (STRUCT.test(p.i.key + ' ' + q.i.key) && HUNG.test(p.i.key + ' ' + q.i.key)) continue; if (OVER.test(p.i.key) || OVER.test(q.i.key) || (p.i.z > 1.6 && q.i.z > 1.6 && HUNG.test(p.i.key) && HUNG.test(q.i.key))) continue; if (overlaps(p.r, q.r)) { out.add(p.i.id); out.add(q.i.id) } } return out }
/** Rotates a group about a point. */
export const spin = (p: P, c: P, deg: number): P => add(c, rotate(sub(p, c), deg))
