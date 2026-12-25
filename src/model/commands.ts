import { add, bounds, clamp, dist, dot, lerp, lineHit, normal, outlinesOf, project, rectOf, roomsOf, rotate, same, sub, unit, wallLength } from './geom.ts'
import { activeLevel, editLevel, get, makeWall, setUI, toast } from './store.ts'
import { mm, uid } from './types.ts'
import type { Item, Level, P, Sel, Units, Wall } from './types.ts'

const pt = (p: P): P => [mm(p[0]), mm(p[1])]
const turn = (r: number) => mm(((r % 360) + 360) % 360)

/** Replaces some walls and keeps their doors and windows where they stand. Walls squeezed to nothing are dropped. */
export function setWalls(l: Level, next: Map<string, Wall>): Level {
  if (!next.size) return l; const gone = new Set<string>()
  const walls = l.walls.map((w) => { const n = next.get(w.id); if (n && wallLength(n) < 0.02) gone.add(w.id); return n ?? w }).filter((w) => !gone.has(w.id))
  const openings = l.openings.filter((o) => !gone.has(o.wall)).map((o) => { const n = next.get(o.wall); if (!n) return o; const w = l.walls.find((q) => q.id === o.wall)!, c = lerp(w.a, w.b, o.at / wallLength(w)), len = wallLength(n); return { ...o, w: Math.min(o.w, len), at: mm(clamp(project(c, n.a, n.b).t * len, Math.min(o.w / 2, len / 2), Math.max(len - o.w / 2, len / 2))) } })
  return { ...l, walls, openings }
}
/** Moves wall ends. Everything joined to a moved end, or resting against a moved wall, goes with it. */
export function moveWalls(l: Level, ids: Set<string>, f: (p: P) => P, follow = true): Level {
  const next = new Map<string, Wall>(), moving = l.walls.filter((w) => ids.has(w.id)); for (const w of moving) next.set(w.id, { ...w, a: pt(f(w.a)), b: pt(f(w.b)) })
  if (follow) for (const o of l.walls) if (!ids.has(o.id)) {
    const end = (p: P): P => { for (const w of moving) { if (same(p, w.a)) return next.get(w.id)!.a; if (same(p, w.b)) return next.get(w.id)!.b } for (const w of moving) { const k = project(p, w.a, w.b); if (k.d < w.t / 2 + 0.002) { const n = next.get(w.id)!, hit = lineHit(p, sub(o.b, o.a), n.a, sub(n.b, n.a)); return pt(hit && dist(hit, p) < dist(w.a, n.a) + dist(w.b, n.b) + 0.01 ? hit : lerp(n.a, n.b, k.t)) } } return p }
    const a = end(o.a), b = end(o.b); if (a !== o.a || b !== o.b) next.set(o.id, { ...o, a, b })
  }
  return setWalls(l, next)
}
/** Moves one corner, with every wall that meets there. */
export function moveNode(l: Level, at: P, to: P, only?: string): Level {
  const next = new Map<string, Wall>(); for (const w of l.walls) { if (only && w.id !== only) continue; const a = same(w.a, at), b = same(w.b, at); if (a || b) next.set(w.id, { ...w, a: a ? pt(to) : w.a, b: b ? pt(to) : w.b }) } return setWalls(l, next)
}
/** Adds walls, leaving out any stretch where a wall already stands. */
export function addWalls(l: Level, fresh: Wall[]): Level {
  const walls = [...l.walls]
  for (const w of fresh) {
    const len = wallLength(w), u = unit(sub(w.b, w.a)), n = normal(u); let free: [number, number][] = [[0, len]]
    for (const o of walls) { const s = [o.a, o.b].map((p) => dot(sub(p, w.a), u)), d = [o.a, o.b].map((p) => Math.abs(dot(sub(p, w.a), n))); if (Math.max(...d) > Math.min(o.t, w.t) / 2 + 0.01) continue; const lo = Math.min(...s), hi = Math.max(...s); free = free.flatMap(([a, b]): [number, number][] => hi <= a || lo >= b ? [[a, b]] : [[a, Math.min(b, lo)], [Math.max(a, hi), b]]).filter(([a, b]) => b - a > 0.05) as [number, number][] }
    for (const [a, b] of free) walls.push({ ...w, id: uid(), a: pt(add(w.a, u, a)), b: pt(add(w.a, u, b)) })
  }
  return walls.length === l.walls.length ? l : { ...l, walls }
}
export function rectWalls(a: P, b: P, t: number, kind: Wall['kind']): Wall[] { const x0 = Math.min(a[0], b[0]), x1 = Math.max(a[0], b[0]), y0 = Math.min(a[1], b[1]), y1 = Math.max(a[1], b[1]), c: P[] = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]; return c.map((p, i) => makeWall(p, c[(i + 1) % 4], t, { kind })) }
export function splitWall(l: Level, id: string, at: number): Level {
  const w = l.walls.find((q) => q.id === id); if (!w) return l; const len = wallLength(w); if (at < 0.05 || at > len - 0.05) return l
  const m = pt(lerp(w.a, w.b, at / len)), b = { ...w, id: uid(), a: m }
  return { ...l, walls: l.walls.flatMap((q) => (q.id === id ? [{ ...w, b: m }, b] : [q])), openings: l.openings.map((o) => (o.wall === id && o.at > at ? { ...o, wall: b.id, at: mm(o.at - at) } : o)) }
}

// ---------- the selection ----------
const idsOf = (sel: Sel[]) => new Set(sel.map((s) => s.id))
/** Applies a move to everything selected, starting from `base` so a long drag never drifts. */
export function transform(base: Level, sel: Sel[], f: (p: P) => P, deg = 0, follow = true): Level {
  const ids = idsOf(sel), walls = new Set(sel.filter((s) => s.kind === 'wall').map((s) => s.id)), room = new Map(base.rooms.map((r) => [r.id, r]))
  let l = walls.size ? moveWalls(base, walls, f, follow) : base
  l = { ...l, items: l.items.map((i) => { if (!ids.has(i.id) || i.lock) return i; const p = f([i.x, i.y]); return { ...i, x: mm(p[0]), y: mm(p[1]), rot: deg ? turn(i.rot + deg) : i.rot } }), zones: l.zones.map((z) => (ids.has(z.id) ? { ...z, pts: z.pts.map((p) => pt(f(p))) } : z)), dims: l.dims.map((d) => (ids.has(d.id) ? { ...d, a: pt(f(d.a)), b: pt(f(d.b)) } : d)), notes: l.notes.map((n) => (ids.has(n.id) ? { ...n, at: pt(f(n.at)) } : n)) }
  return room.size && walls.size === base.walls.length ? { ...l, rooms: l.rooms.map((r) => ({ ...r, at: pt(f(r.at)) })) } : l
}
export const moveSelection = (dx: number, dy: number, tag = '~nudge') => {
  const { sel } = get().ui, l = activeLevel(); if (!sel.length || !l) return; const o = sel.length === 1 && sel[0].kind === 'opening' ? l.openings.find((q) => q.id === sel[0].id) : null
  if (o) { const w = l.walls.find((q) => q.id === o.wall)!, u = unit(sub(w.b, w.a)), k = dot([dx, dy], u); return editLevel((q) => ({ ...q, openings: q.openings.map((v) => (v.id === o.id ? { ...v, at: mm(clamp(v.at + k, v.w / 2, wallLength(w) - v.w / 2)) } : v)) }), tag) }
  editLevel((q) => transform(q, sel, (p) => [p[0] + dx, p[1] + dy]), tag)
}
export function selectionBox(l: Level, sel: Sel[]) {
  const ids = idsOf(sel), pts: P[] = [...l.items.filter((i) => ids.has(i.id)).flatMap((i) => rectOf(i)), ...l.walls.filter((w) => ids.has(w.id)).flatMap((w) => [w.a, w.b]), ...l.zones.filter((z) => ids.has(z.id)).flatMap((z) => z.pts), ...l.notes.filter((n) => ids.has(n.id)).map((n) => n.at)]
  return pts.length ? bounds(pts) : null
}
export function rotateSelection(deg: number) { const { sel } = get().ui, l = activeLevel(); if (!l) return; const one = sel.length === 1 ? l.items.find((i) => i.id === sel[0].id) : null, b = selectionBox(l, sel); if (!b) return; const c: P = one ? [one.x, one.y] : [b.cx, b.cy]; editLevel((q) => transform(q, sel, (p) => add(c, rotate(sub(p, c), deg)), deg, false), '~rotate') }
export function mirrorSelection(axis: 'x' | 'y' = 'x') {
  const { sel } = get().ui, l = activeLevel(); if (!l) return; const ids = idsOf(sel)
  if (sel.every((s) => s.kind === 'opening')) return editLevel((q) => ({ ...q, openings: q.openings.map((o) => (ids.has(o.id) ? (axis === 'x' ? { ...o, mirror: !o.mirror } : { ...o, flip: !o.flip }) : o)) }))
  if (sel.length === 1 && sel[0].kind === 'item') return editLevel((q) => ({ ...q, items: q.items.map((i) => (ids.has(i.id) ? { ...i, mirror: !i.mirror, rot: axis === 'y' ? turn(i.rot + 180) : i.rot } : i)) }))
  const b = selectionBox(l, sel); if (!b) return; const f = (p: P): P => (axis === 'x' ? [2 * b.cx - p[0], p[1]] : [p[0], 2 * b.cy - p[1]])
  editLevel((q) => { const n = transform(q, sel, f, 0, false); return { ...n, items: n.items.map((i) => (ids.has(i.id) && !i.lock ? { ...i, mirror: !i.mirror, rot: turn(axis === 'x' ? -i.rot : 180 - i.rot) } : i)), openings: n.openings.map((o) => (ids.has(o.wall) ? { ...o, flip: !o.flip } : o)) } })
}
export type Align = 'left' | 'centre' | 'right' | 'top' | 'middle' | 'bottom'
export function alignSelection(how: Align) {
  const { sel } = get().ui, l = activeLevel(); if (!l) return; const all = selectionBox(l, sel.filter((s) => s.kind === 'item')), ids = idsOf(sel); if (!all) return
  editLevel((q) => ({ ...q, items: q.items.map((i) => { if (!ids.has(i.id) || i.lock) return i; const b = bounds(rectOf(i)), dx = how === 'left' ? all.x0 - b.x0 : how === 'right' ? all.x1 - b.x1 : how === 'centre' ? all.cx - b.cx : 0, dy = how === 'top' ? all.y0 - b.y0 : how === 'bottom' ? all.y1 - b.y1 : how === 'middle' ? all.cy - b.cy : 0; return { ...i, x: mm(i.x + dx), y: mm(i.y + dy) } }) }))
}
/** Evens out the gaps between three or more pieces. */
export function distributeSelection(axis: 'x' | 'y') {
  const { sel } = get().ui, l = activeLevel(); if (!l) return; const ids = idsOf(sel), k = axis === 'x' ? ['x0', 'x1', 'w'] as const : ['y0', 'y1', 'h'] as const, list = l.items.filter((i) => ids.has(i.id)).map((i) => ({ i, b: bounds(rectOf(i)) })).sort((p, q) => p.b[k[0]] - q.b[k[0]]); if (list.length < 3) return toast('Select three or more pieces to space them evenly.')
  const lo = list[0].b[k[0]], hi = Math.max(...list.map((q) => q.b[k[1]])), gap = (hi - lo - list.reduce((s, q) => s + q.b[k[2]], 0)) / (list.length - 1), to = new Map<string, number>(); let at = lo; for (const q of list) { to.set(q.i.id, at - q.b[k[0]]); at += q.b[k[2]] + gap }
  editLevel((q) => ({ ...q, items: q.items.map((i) => (to.has(i.id) && !i.lock ? { ...i, [axis]: mm(i[axis] + to.get(i.id)!) } : i)) }))
}
/** Repeats the selected pieces in rows and columns. The gap is measured edge to edge. */
export function arraySelection(cols: number, rows: number, gx: number, gy: number) {
  const { sel } = get().ui, l = activeLevel(); if (!l) return; const ids = idsOf(sel), src = l.items.filter((i) => ids.has(i.id)), b = selectionBox(l, sel.filter((s) => s.kind === 'item')); if (!b || !src.length || cols * rows * src.length > 3000) return
  const out: Item[] = []; for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) if (r || c) for (const i of src) out.push({ ...i, id: uid(), x: mm(i.x + c * (b.w + gx)), y: mm(i.y + r * (b.h + gy)), lock: false }); editLevel((q) => ({ ...q, items: [...q.items, ...out] })); setUI({ sel: [...sel, ...out.map((i): Sel => ({ kind: 'item', id: i.id }))] })
}
export function selectAll() { const l = activeLevel(); if (l) setUI({ tool: 'select', sel: [...l.walls.map((w): Sel => ({ kind: 'wall', id: w.id })), ...l.items.map((i): Sel => ({ kind: 'item', id: i.id })), ...l.zones.map((z): Sel => ({ kind: 'zone', id: z.id })), ...l.notes.map((n): Sel => ({ kind: 'note', id: n.id }))] }) }
export function selectAlike() { const l = activeLevel(), s = get().ui.sel[0]; if (!l || !s) return; const i = l.items.find((q) => q.id === s.id), o = l.openings.find((q) => q.id === s.id); if (i) setUI({ sel: l.items.filter((q) => q.key === i.key).map((q): Sel => ({ kind: 'item', id: q.id })) }); if (o) setUI({ sel: l.openings.filter((q) => q.key === o.key).map((q): Sel => ({ kind: 'opening', id: q.id })) }) }

/** Clear distance from each side of a piece to the first wall face, in the order back, right, front, left. */
export function gaps(l: Level, i: Item): { d: number; from: P; dir: P }[] {
  const faces = [...outlinesOf(l.walls).values()].map((o) => o.poly)
  return ([[0, -i.d / 2], [i.w / 2, 0], [0, i.d / 2], [-i.w / 2, 0]] as P[]).map((c) => {
    const from = add([i.x, i.y], rotate(c, i.rot)), dir = rotate(unit(c), i.rot), start = add(from, dir, -Math.min(i.w, i.d) / 2); let d = Infinity
    for (const f of faces) f.forEach((a, k) => { const b = f[(k + 1) % f.length], h = lineHit(start, dir, a, sub(b, a)); if (!h) return; const s = dot(sub(h, from), dir), q = project(h, a, b); if (q.d < 0.001 && s > -0.02 && s < d) d = s })
    return { d: Math.max(0, d), from, dir }
  })
}
export function clearRoom(id: string) { const l = activeLevel(), r = l && roomsOf(l).rooms.find((q) => q.id === id); if (!l || !r) return; const inRoom = (i: Item) => { const p: P = [i.x, i.y]; let c = false; for (let a = 0, b = r.poly.length - 1; a < r.poly.length; b = a++) { const A = r.poly[a], B = r.poly[b]; if (A[1] > p[1] !== B[1] > p[1] && p[0] < ((B[0] - A[0]) * (p[1] - A[1])) / (B[1] - A[1]) + A[0]) c = !c } return c }; editLevel((q) => ({ ...q, items: q.items.filter((i) => i.lock || !inRoom(i)) })) }

/** Reads a typed length: 3.5, 350cm, 3500mm, 12', 12'6", 12 6. Bare numbers use the drawing's units. */
export function parseLen(s: string, units: Units): number | null {
  const v = s.trim().toLowerCase().replace(',', '.'); if (!v) return null; let m = v.match(/^(-?[\d.]+)\s*(mm|cm|m)$/); if (m) return finite(+m[1] * { mm: 0.001, cm: 0.01, m: 1 }[m[2] as 'm'])
  m = v.match(/^(-?)([\d.]+)\s*(?:'|ft)\s*(?:([\d.]+)\s*(?:"|in)?)?$/) ?? (units === 'ft' ? v.match(/^(-?)([\d.]+)[\s-]+([\d.]+)$/) : null); if (m) return finite((m[1] ? -1 : 1) * (+m[2] * 0.3048 + (m[3] ? +m[3] * 0.0254 : 0)))
  m = v.match(/^([\d.]+)\s*(?:"|in)$/); if (m) return finite(+m[1] * 0.0254); m = v.match(/^-?[\d.]+$/); return m ? finite(+v * (units === 'ft' ? 0.3048 : 1)) : null
}
const finite = (n: number) => (Number.isFinite(n) ? n : null)
