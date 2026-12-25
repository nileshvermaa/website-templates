import { area, inside, perimeter, roomsOf, wallLength } from './geom.ts'
import type { Room } from './geom.ts'
import { finishOf } from './finishes.ts'
import { OUTDOOR } from './furnish.ts'
import { elOf } from './library.ts'
import { DRESSINGS, opOf } from './openings.ts'
import type { Currency, Doc, Level, Opening, RoomType } from './types.ts'

/** Rates are kept in USD and shown in the project's currency at a round, indicative exchange rate. */
export const FX: Record<Currency, [number, string]> = { USD: [1, '$'], INR: [88, '₹'], EUR: [0.87, '€'] }
export const money = (usd: number, c: Currency) => FX[c][1] + Math.round(usd * FX[c][0]).toLocaleString(c === 'INR' ? 'en-IN' : 'en-US')
const BASE: Record<string, [string, string, number]> = { 'b:solid': ['Solid walls, both faces', 'm²', 46], 'b:glass': ['Glass partitions', 'm²', 160], 'b:low': ['Low walls', 'm²', 40], 'b:railing': ['Railings', 'm', 70], 'b:slab': ['Floor slabs and structure', 'm²', 145], 'b:services': ['Electrics and plumbing', 'm²', 55] }
/** Floor area per person used to size a room, in square metres. Typical planning figures, not a code reference. */
export const LOAD: Partial<Record<RoomType, number>> = { office: 6, meeting: 1.4, reception: 3, cafe: 1.4, restaurant: 1.4, retail: 3.7, classroom: 2, gym: 4.6, clinic: 9, ward: 11, warehouse: 28, commercialkitchen: 9, pantry: 3 }

export interface Row { key: string; name: string; group: string; qty: number; unit: string; rate: number; total: number }
export interface RoomRow { id: string; level: string; name: string; type: RoomType; area: number; perimeter: number; floor: string; seats: number; people: number }
export const mark = (o: Opening) => `${opOf(o.key).kind === 'window' ? 'W' : 'D'}${o.key}|${o.w.toFixed(2)}|${o.h.toFixed(2)}`
export interface Take { rows: Row[]; total: number; rooms: RoomRow[]; openings: { mark: string; name: string; w: number; h: number; sill: number; n: number }[]; carpet: number; built: number; seats: number; people: number; beds: number; walls: number }
const cache = new WeakMap<Doc, Take>()

const builtUp = (l: Level) => roomsOf(l).outer.filter((o) => area(o) > 1).reduce((s, o, _i, all) => s + (all.some((q) => q !== o && area(q) > area(o) && inside(o[0], q)) ? 0 : area(o)), 0)
export const seatsIn = (l: Level, r: Room) => l.items.filter((i) => inside([i.x, i.y], r.poly)).reduce((s, i) => s + (elOf(i.key).seats ?? 0), 0)
/** Every quantity in the project: the bill of materials, room list, door and window list. */
export function takeOff(d: Doc): Take {
  const hit = cache.get(d); if (hit) return hit; const rows = new Map<string, Row>(), put = (key: string, name: string, group: string, qty: number, unit: string, base: number) => { if (qty <= 0) return; const r = rows.get(key); if (r) r.qty += qty; else rows.set(key, { key, name, group, qty, unit, rate: d.rates[key] ?? base, total: 0 }) }
  const rooms: RoomRow[] = [], marks = new Map<string, { name: string; w: number; h: number; sill: number; n: number; win: boolean }>(); let carpet = 0, built = 0, walls = 0
  for (const l of d.levels) {
    const { rooms: rs } = roomsOf(l), gross = builtUp(l); built += gross; put('b:slab', ...three('b:slab', gross)); put('b:services', ...three('b:services', gross))
    for (const r of rs) { const f = finishOf(r.tag?.floor ?? 'vitrified'), type = r.tag?.type ?? 'room', seats = seatsIn(l, r); put(`f:${f.key}`, f.name, 'Floor finishes', r.area, 'm²', f.price); if (!OUTDOOR.has(type)) carpet += r.area; rooms.push({ id: r.id, level: l.name, name: r.tag?.name ?? 'Room', type, area: r.area, perimeter: perimeter(r.inner), floor: f.name, seats, people: LOAD[type] ? Math.max(1, Math.ceil(r.area / LOAD[type]!)) : 0 }) }
    for (const w of l.walls) { if (w.kind === 'virtual') continue; const len = wallLength(w), h = Math.min(w.h ?? (w.kind === 'railing' ? 1.05 : w.kind === 'low' ? 1.1 : 99), l.height - 0.15), holes = l.openings.filter((o) => o.wall === w.id).reduce((s, o) => s + o.w * o.h, 0), face = Math.max(0, len * h - holes); walls += len; const k = `b:${w.kind}`; put(k, ...three(k, w.kind === 'railing' ? len : face)); if (w.kind === 'solid' || w.kind === 'low') for (const s of [w.left, w.right]) { const f = finishOf(s); put(`w:${f.key}`, f.name, 'Wall finishes', face, 'm²', f.price) } }
    for (const o of l.openings) { const w = l.walls.find((q) => q.id === o.wall); if (!w) continue; const t = opOf(o.key), k = mark(o), scale = (o.w * o.h) / (t.w * t.h || 1); if (t.kind !== 'gap') { put(`o:${k}`, `${t.name} ${o.w.toFixed(2)} × ${o.h.toFixed(2)}`, 'Doors and windows', 1, 'no.', Math.round(t.price * scale)); const m = marks.get(k); if (m) m.n++; else marks.set(k, { name: t.name, w: o.w, h: o.h, sill: o.sill, n: 1, win: t.kind === 'window' }) } if (o.dress && o.dress.kind !== 'none') put(`d:${o.dress.kind}`, DRESSINGS.find((q) => q[0] === o.dress!.kind)![1], 'Doors and windows', o.w * o.h * (o.dress.kind === 'curtain' ? 1.8 : 1.1), 'm²', 38) }
    for (const z of l.zones) { const f = finishOf(z.finish); put(`f:${f.key}`, f.name, 'Floor finishes', area(z.pts), 'm²', f.price) }
    for (const i of l.items) { const e = elOf(i.key); if (i.price !== undefined) put(`i:${i.id}`, i.label || e.name, e.group, 1, 'no.', i.price); else put(`i:${i.key}`, e.name, e.group, 1, 'no.', e.price) }
  }
  function three(k: string, q: number): [string, string, number, string, number] { const b = BASE[k]; return [b[0], 'Building', q, b[1], b[2]] }
  const list = [...rows.values()].map((r) => ({ ...r, total: r.qty * r.rate })), n = { W: 0, D: 0 }, items = d.levels.flatMap((l) => l.items)
  const t: Take = { rows: list, total: list.reduce((s, r) => s + r.total, 0), rooms, openings: [...marks.values()].sort((a, b) => Number(a.win) - Number(b.win) || a.name.localeCompare(b.name) || a.w - b.w).map(({ win, ...m }) => ({ ...m, mark: win ? `W${++n.W}` : `D${++n.D}` })), carpet, built, walls, seats: items.reduce((s, i) => s + (elOf(i.key).seats ?? 0), 0), people: rooms.reduce((s, r) => s + r.people, 0), beds: items.reduce((s, i) => s + (elOf(i.key).beds ?? 0), 0) }
  cache.set(d, t); return t
}
