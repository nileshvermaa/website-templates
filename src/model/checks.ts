import { add, area, bounds, inside, openingFrame, overlaps, rectOf, roomsOf } from './geom.ts'
import { escapeRoutes } from './escape.ts'
import { OUTDOOR } from './furnish.ts'
import { elOf } from './library.ts'
import { opOf, swings } from './openings.ts'
import { fmt, fmtArea } from './plan.ts'
import { LOAD, seatsIn } from './quantities.ts'
import { clashes } from './snap.ts'
import type { Doc, Level, P, RoomType, Sel } from './types.ts'

export interface Check { id: string; tone: 'bad' | 'warn' | 'info'; text: string; level: string; sel: Sel[] }
/** Smallest comfortable size: floor area and narrowest side. */
const MIN: Partial<Record<RoomType, [number, number]>> = { bedroom: [9, 2.7], master: [11, 3], kids: [7.5, 2.4], living: [9.5, 2.8], livingdining: [14, 2.8], kitchen: [4.5, 1.7], bath: [2.6, 1.2], toilet: [1.2, 0.9], passage: [0, 0.9], study: [5, 2], dining: [7, 2.4], meeting: [7, 2.4], office: [6, 2.2], classroom: [30, 5] }
const LIVED: RoomType[] = ['bedroom', 'master', 'kids', 'living', 'livingdining', 'study', 'classroom', 'ward', 'office', 'kitchen'], NARROW = ['bath', 'toilet', 'store', 'utility', 'pooja', 'dressing']
const cache = new WeakMap<Level, { ground: boolean; units: string; r: Check[] }>()

/** Rules of thumb worth a second look before anything is built. They are not a building code. */
export function checkLevel(d: Doc, l: Level): Check[] {
  const ground = d.levels[0] === l, hit = cache.get(l); if (hit && hit.ground === ground && hit.units === d.units) return hit.r
  const { rooms } = roomsOf(l), out: Check[] = [], say = (tone: Check['tone'], text: string, sel: Sel[]) => out.push({ id: `${l.id}-${out.length}`, tone, text, level: l.id, sel }), ops = l.openings.map((o) => { const w = l.walls.find((q) => q.id === o.wall); return w ? { o, w, f: openingFrame(o, w) } : null }).filter((q) => q !== null), beside = (q: (typeof ops)[number], poly: P[]) => [1, -1].some((s) => inside(add(q.f.c, q.f.n, s * (q.w.t / 2 + 0.12)), poly))
  if (!l.walls.length) return out; if (!rooms.length) say('info', 'No closed rooms yet. Join the wall ends to form one.', [])
  for (const r of rooms) {
    const t = r.tag?.type ?? 'room', name = r.tag?.name ?? 'Room', sel: Sel[] = [{ kind: 'room', id: r.id }], mine = ops.filter((q) => beside(q, r.poly)), open = r.edges.some((e) => l.walls.find((w) => w.id === e.wall)?.kind === 'virtual'), b = bounds(r.inner), narrow = Math.min(b.w, b.h); if (r.area < 0.8) continue
    if (!OUTDOOR.has(t) && !open && !mine.some((q) => opOf(q.o.key).kind !== 'window')) say('bad', `${name} has no door.`, sel)
    const glass = mine.filter((q) => opOf(q.o.key).kind === 'window' || ['doorglass', 'doorsliding', 'doorfrench', 'doorbifold'].includes(q.o.key)).reduce((s, q) => s + q.o.w * q.o.h, 0)
    if (LIVED.includes(t) && !open) { if (!glass && !(t === 'kitchen' && mine.some((q) => q.o.key === 'gap'))) say('warn', `${name} has no window.`, sel); else if (glass && glass < r.area * 0.1 && !['office', 'classroom'].includes(t)) say('info', `${name}: windows are ${Math.round((glass / r.area) * 100)}% of the floor. Aim for 10% or more.`, sel) }
    const m = MIN[t]; if (m && area(r.inner) < m[0] * 0.98) say('warn', `${name} is ${fmtArea(r.area, d.units)}. ${fmtArea(m[0], d.units)} is a comfortable minimum.`, sel); else if (m && narrow < m[1] - 0.02) say('warn', `${name} is only ${fmt(narrow, d.units)} across. Allow ${fmt(m[1], d.units)}.`, sel)
    const seats = seatsIn(l, r), load = LOAD[t]; if (load && seats > Math.floor(r.area / load) + 1) say('warn', `${name} seats ${seats}. About ${Math.floor(r.area / load)} suits ${fmtArea(r.area, d.units)}.`, sel)
  }
  for (const q of ops) {
    const T = opOf(q.o.key), sel: Sel[] = [{ kind: 'opening', id: q.o.id }], wet = rooms.some((r) => NARROW.includes(r.tag?.type ?? '') && beside(q, r.poly)); if (T.kind === 'door' && q.o.w < (wet ? 0.65 : 0.75)) say('warn', `${T.name} is only ${fmt(q.o.w, d.units)} wide.`, sel)
    const n = swings(q.o.key); if (n) { const lw = q.o.w / n, s = q.o.flip ? -1 : 1, c = add(q.f.c, q.f.n, s * (q.w.t / 2 + lw / 2)), box = rectOf({ x: c[0], y: c[1], w: q.o.w - 0.1, d: lw - 0.08, rot: q.f.rot }), hit = l.items.find((i) => !elOf(i.key).flat && i.z < 1.6 && i.h > 0.05 && elOf(i.key).group !== 'Roofs' && !elOf(i.key).hole && overlaps(rectOf(i, -0.04), box)); if (hit) say('warn', `${T.name} opens into the ${elOf(hit.key).name.toLowerCase()}.`, [...sel, { kind: 'item', id: hit.id }]) }
    for (const p of ops) if (p !== q && p.w === q.w && p.o.id > q.o.id && Math.abs(p.f.at - q.f.at) < (p.o.w + q.o.w) / 2 - 0.01) say('bad', `${T.name} and ${opOf(p.o.key).name.toLowerCase()} overlap.`, [...sel, { kind: 'opening', id: p.o.id }])
  }
  const bump = [...clashes(l)]; if (bump.length) say('warn', `${bump.length} pieces overlap each other.`, bump.map((id) => ({ kind: 'item', id })))
  const esc = escapeRoutes(l, ground); if (rooms.length > 2) { if (!esc.exits.length) say('bad', ground ? 'No door leads outside.' : 'No stairs lead down from this floor.', []); else for (const r of esc.routes) if (r.length === null) say('bad', `There is no way out of ${r.name}.`, [{ kind: 'room', id: r.room }]); else if (r.length > 30) say('warn', `${r.name}: ${Math.round(r.length)} m to the nearest way out. Over 30 m is long for a single route.`, [{ kind: 'room', id: r.room }]) }
  const rank = { bad: 0, warn: 1, info: 2 }; out.sort((a, b) => rank[a.tone] - rank[b.tone]); cache.set(l, { ground, units: d.units, r: out }); return out
}
