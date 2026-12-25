import { add, area, bounds, dist, dot, inside, normal, openingFrame, overlaps, project, rectOf, roomsOf, sub, unit } from './geom.ts'
import type { Room } from './geom.ts'
import { elOf } from './library.ts'
import { opOf, swings } from './openings.ts'
import { mm, uid } from './types.ts'
import type { Dressing, Item, Level, Opening, P, RoomType, Wall } from './types.ts'

export const OUTDOOR = new Set<RoomType>(['balcony', 'terrace'])
export const SLAB = 0.15
interface Side { a: P; b: P; u: P; n: P; l: number; win: { s0: number; s1: number; sill: number }[]; door: boolean }
type Score = (c: P, side: Side, s: number) => number
interface Place { w?: number; d?: number; clear?: number; score?: Score; side?: (s: Side) => boolean; window?: boolean; gap?: number; extra?: Partial<Item> }

const NUDGE: P[] = [[0, 0], [-0.4, 0], [0.4, 0], [0, 0.4], [0, -0.4], [-0.8, 0], [0.8, 0]]
/** Lays furniture out in one room the way a planner would: big pieces against free walls first, door swings and windows kept clear. */
class Furnisher {
  sides: Side[]; doors: P[][] = []; doorAt: P[] = []; items: Item[] = []; solid: P[][] = []; centre: P; ceil: number
  room: Room
  constructor(room: Room, level: Level) {
    this.room = room; this.ceil = level.height - SLAB
    this.solid = level.items.filter((i) => inside([i.x, i.y], room.poly) && i.z < 1.35 && !elOf(i.key).flat).map((i) => rectOf(i))
    this.sides = room.inner.map((a, i) => { const b = room.inner[(i + 1) % room.inner.length], u = unit(sub(b, a)); return { a, b, u, n: normal(u), l: dist(a, b), win: [], door: false } }).filter((s) => s.l > 0.25)
    for (const o of level.openings) {
      const w = level.walls.find((q) => q.id === o.wall); if (!w || !room.walls.has(w.id)) continue
      const f = openingFrame(o, w), T = opOf(o.key), near = this.sides.map((s) => ({ s, k: project(f.c, s.a, s.b) })).filter((q) => q.k.d < w.t / 2 + 0.06 && Math.abs(dot(q.s.u, f.u)) > 0.98).sort((p, q) => p.k.d - q.k.d)[0]; if (!near) continue
      if (T.kind === 'window') { const c = near.k.t * near.s.l; near.s.win.push({ s0: c - o.w / 2, s1: c + o.w / 2, sill: o.sill }) }
      else { near.s.door = true; const q = near.k.q, depth = swings(o.key) ? Math.max(0.8, o.w / swings(o.key)) : 0.8; this.doorAt.push(q); this.doors.push([add(add(q, near.s.u, -o.w / 2 - 0.04), near.s.n, -0.1), add(add(q, near.s.u, o.w / 2 + 0.04), near.s.n, -0.1), add(add(q, near.s.u, o.w / 2 + 0.04), near.s.n, depth), add(add(q, near.s.u, -o.w / 2 - 0.04), near.s.n, depth)]) }
    }
    this.centre = room.label
  }
  inRoom(r: P[]) { const pts = r.flatMap((p, i) => [p, add(p, sub(r[(i + 1) % r.length], p), 0.5)]); return pts.every((p) => inside(p, this.room.inner)) && !this.room.holes.some((h) => overlaps(r, h)) && !this.room.inner.some((p) => inside(p, r)) }
  free(i: Item, clear = 0) {
    const r = rectOf(i, -0.012); if (!this.inRoom(r) || this.doors.some((d) => overlaps(r, d)) || this.solid.some((s) => overlaps(r, s))) return false
    if (!clear) return true
    const k = (i.rot * Math.PI) / 180, f: P = [-Math.sin(k), Math.cos(k)], front = rectOf({ x: i.x + f[0] * (i.d / 2 + clear / 2), y: i.y + f[1] * (i.d / 2 + clear / 2), w: i.w * 0.8, d: clear, rot: i.rot }, -0.02)
    return !this.solid.some((s) => overlaps(front, s)) && front.every((p) => inside(p, this.room.inner))
  }
  push(i: Item) { this.items.push(i); if (i.z < 1.35 && !elOf(i.key).flat) this.solid.push(rectOf(i)); return i }
  make(key: string, c: P, rot: number, o: Place = {}): Item { const e = elOf(key), w = o.w ?? e.w, d = o.d ?? e.d; return { id: uid(), key, x: mm(c[0]), y: mm(c[1]), rot: Math.round(rot * 100) / 100, w: mm(w), d: mm(d), h: e.h, z: e.z, ...o.extra } }
  /** Best free spot against a wall, or nothing. */
  wall(key: string, o: Place = {}): (Item & { side: Side }) | null {
    const e = elOf(key), w = o.w ?? e.w, d = o.d ?? e.d; let best: Item | null = null, bs: Side | null = null, top = -Infinity
    for (const s of this.sides) {
      if (s.l < w + 0.02 || (o.side && !o.side(s))) continue
      const rot = (Math.atan2(-s.n[0], s.n[1]) * 180) / Math.PI, room = s.l - w
      for (let k = 0; k <= Math.ceil(room / 0.1); k++) {
        const x = Math.min(room, k * 0.1), z = o.extra?.z ?? e.z, h = o.extra?.h ?? e.h, blocked = s.win.some((q) => q.s0 < x + w - 0.03 && q.s1 > x + 0.03 && z + h > q.sill + 0.06); if (blocked && !o.window) continue
        const c = add(add(s.a, s.u, x + w / 2), s.n, d / 2 + (o.gap ?? 0.015)), i = this.make(key, c, rot, o); if (!this.free(i, o.clear)) continue
        const v = (o.score?.(c, s, x) ?? 0) - (blocked ? 0.6 : 0); if (v > top) { top = v; best = i; bs = s }
      }
    }
    return best && bs ? Object.assign(this.push(best), { side: bs }) : null
  }
  first(keys: string[], o: Place = {}) { for (const k of keys) { const i = this.wall(k, o); if (i) return i } return null }
  /** Next to an item, on its left (-1) or right (1), backs aligned. */
  beside(i: Item, key: string, dir: number, gap = 0.04, o: Place = {}) { const e = elOf(key), w = o.w ?? e.w, d = o.d ?? e.d, k = (i.rot * Math.PI) / 180, u: P = [Math.cos(k), Math.sin(k)], n: P = [-u[1], u[0]], c = add(add([i.x, i.y], u, dir * (i.w / 2 + w / 2 + gap)), n, d / 2 - i.d / 2), q = this.make(key, c, i.rot, o); return this.free(q) ? this.push(q) : null }
  /** In front of an item, `gap` away. */
  front(i: Item, key: string, gap: number, o: Place = {}, turn = 0, along = 0) { const e = elOf(key), d = o.d ?? e.d, k = (i.rot * Math.PI) / 180, u: P = [Math.cos(k), Math.sin(k)], n: P = [-u[1], u[0]], q = this.make(key, add(add([i.x, i.y], n, i.d / 2 + gap + d / 2), u, along), i.rot + turn, o); if (elOf(key).flat ? this.inRoom(rectOf(q, -0.05)) : this.free(q)) return this.push(q); return null }
  /** The free spot nearest a point. */
  spot(key: string, near: P, rots = [0, 90], o: Place = {}, reach = 6) {
    let best: Item | null = null, top = Infinity; const b = bounds(this.room.inner)
    for (let x = b.x0 + 0.1; x < b.x1; x += 0.15) for (let y = b.y0 + 0.1; y < b.y1; y += 0.15) { const v = dist([x, y], near); if (v > reach || v >= top) continue; for (const r of rots) { const i = this.make(key, [x, y], r, o); if (this.free(i)) { best = i; top = v; break } } }
    return best ? this.push(best) : null
  }
  /** Fills the room with a regular pattern, keeping aisles. */
  grid(key: string, gx: number, gy: number, margin: number, rot = 0, max = 400, o: Place = {}) {
    const e = elOf(key), t = rot % 180 !== 0, w = t ? (o.d ?? e.d) : (o.w ?? e.w), d = t ? (o.w ?? e.w) : (o.d ?? e.d), b = bounds(this.room.inner), nx = Math.max(1, Math.floor((b.w - margin * 2 + gx) / (w + gx))), ny = Math.max(1, Math.floor((b.h - margin * 2 + gy) / (d + gy))), px = (b.w - margin * 2 - w) / Math.max(1, nx - 1), py = (b.h - margin * 2 - d) / Math.max(1, ny - 1); let n = 0
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx && n < max; i++) { const c: P = [nx > 1 ? b.x0 + margin + w / 2 + i * Math.min(px, w + gx * 1.7) : b.cx, ny > 1 ? b.y0 + margin + d / 2 + j * Math.min(py, d + gy * 1.7) : b.cy], q = NUDGE.map(([dx, dy]) => this.make(key, add(c, [dx, dy]), rot, o)).find((v) => this.free(v)); if (q) { this.push(q); n++ } }
    return n
  }
  /** Tries several patterns and keeps the one that seats the most people. */
  pack(options: [string, number][], gx: number, gy: number, margin: number) {
    let best: [string, number] | null = null, top = 0; for (const [k, r] of options) { const i = this.items.length, s = this.solid.length, n = this.grid(k, gx, gy, margin, r) * elOf(k).seats; this.items.length = i; this.solid.length = s; if (n > top) { top = n; best = [k, r] } }
    if (best) this.grid(best[0], gx, gy, margin, best[1])
  }
  far: Score = (c) => (this.doorAt.length ? Math.min(...this.doorAt.map((d) => dist(c, d))) : 0)
  corner: Score = (_c, s, x) => -Math.min(x, 9) * 0.5 - (s.door ? 0.2 : 0)
  decorate(key: string, on: Item, z: number, o: Place = {}) { const e = elOf(key), k = (on.rot * Math.PI) / 180, n: P = [-Math.sin(k), Math.cos(k)], q = this.make(key, add([on.x, on.y], n, -on.d / 2 + (o.d ?? e.d) / 2), on.rot, { ...o, extra: { z, ...o.extra } }); this.items.push(q); return q }
  hang(key: string, at: P = this.centre, extra: Partial<Item> = {}) { const e = elOf(key), h = extra.h ?? e.h; this.items.push(this.make(key, at, 0, { extra: { z: mm(this.ceil - h), ...extra } })) }
  plant(keys = ['plantfiddle', 'plantmonstera', 'plantsnake']) { this.first(keys, { score: (c, s, x) => -Math.min(x, s.l - x) + this.far(c, s, x) * 0.2 }) }
}

const RECIPES: Partial<Record<RoomType, (f: Furnisher, level: Level) => void>> = {
  bedroom: (f) => sleeping(f, f.room.area > 14 ? ['bedking', 'bedqueen', 'bedsingle'] : f.room.area > 8.5 ? ['bedqueen', 'bedsingle'] : ['bedsingle']),
  master: (f) => sleeping(f, ['bedking', 'bedqueen', 'bedsingle']),
  kids: (f) => { f.first(['bunk', 'bedsingle'], { score: (c, s, x) => f.far(c, s, x) - Math.min(x, s.l - x) }); f.wall('studydesk', { score: (_c, s) => (s.win.length ? 2 : 0) }); f.first(['wardrobe', 'drawers'], { clear: 0.5, score: f.corner }); f.wall('bookshelf', { score: f.corner }); f.spot('ruground', f.centre); f.spot('beanbag', f.centre) },
  hotel: (f) => { sleeping(f, ['bedking', 'bedqueen']); f.wall('armchair', { score: (_c, s) => (s.win.length ? 2 : 0) }) },
  living: (f) => lounge(f), dining: (f) => dine(f, f.centre),
  livingdining: (f, l) => {
    const b = bounds(f.room.inner), k = roomsOf(l).rooms.find((r) => r.tag?.type === 'kitchen'), wide = b.w > b.h, to = k ? k.label : ([b.x1, b.y1] as P), lo = wide ? Math.abs(to[0] - b.x0) < Math.abs(to[0] - b.x1) : Math.abs(to[1] - b.y0) < Math.abs(to[1] - b.y1), q = lo ? 0.24 : 0.76
    const dc: P = wide ? [b.x0 + b.w * q, b.cy] : [b.cx, b.y0 + b.h * q], lc: P = wide ? [b.x0 + b.w * (lo ? 0.66 : 0.34), b.cy] : [b.cx, b.y0 + b.h * (lo ? 0.66 : 0.34)]; lounge(f, lc, Math.max(b.w, b.h) * 0.36); dine(f, dc)
  },
  kitchen: (f) => kitchen(f), pantry: (f) => { kitchen(f, true); f.spot(f.room.area > 12 ? 'dineround4' : 'cafe2', f.centre) },
  bath: (f) => {
    const big = f.room.area > 5.5; if (f.room.area > 2.4) f.first(big ? ['tubfree', 'bathtub', 'shower', 'showerset'] : ['shower', 'showerset'], { score: (c, s, x) => f.far(c, s, x) - Math.min(x, s.l - x) * 2 }); if (big) f.wall('shower', { score: (c, s, x) => f.far(c, s, x) - Math.min(x, s.l - x) * 2 })
    const v = f.first(big ? ['vanity2', 'vanity', 'basin'] : ['vanity', 'basin'], { clear: 0.45, score: (c, s, x) => -f.far(c, s, x) }); f.wall('wc', { clear: 0.35, score: (c, s, x) => f.far(c, s, x) * 0.3 }); if (v) f.decorate('mirror', v, 1.15, { w: Math.min(v.w, 1.2) }); f.wall('towelrail', { score: (c, s, x) => f.far(c, s, x) })
  },
  toilet: (f) => { if (f.room.area > 7) { const n = Math.min(6, Math.floor(f.room.area / 4)); let first: Side | null = null; for (let i = 0; i < n; i++) { const q = f.wall('cubicle', { clear: 0.55, side: first ? (s) => s === first : undefined, score: (c, s, x) => (i ? -x : f.far(c, s, x) * 0.3 - x * 0.4 + Math.min(3, s.l)) }); if (!q) break; first = q.side } if (!first) f.wall('wc', { clear: 0.4, score: f.far }); f.first(['vanity2', 'vanity', 'basin'], { clear: 0.5 }) } else { f.wall('wc', { clear: 0.3, score: f.far }); const v = f.wall('basin', { clear: 0.3 }); if (v) f.decorate('mirror', v, 1.2, { w: 0.5 }) } },
  study: (f) => { const d = f.first(f.room.area > 12 ? ['execdesk', 'studydesk'] : ['studydesk'], { score: (c, s, x) => (s.win.length ? 1 : 0) + f.far(c, s, x) * 0.2 }); f.wall('bookshelf', { score: f.corner }); f.wall('bookshelf', { score: f.corner }); f.wall('armchair', { score: f.far }); f.plant(['plantsnake']); void d },
  pooja: (f) => { f.wall('mandir', { score: (c, s, x) => f.far(c, s, x) - Math.abs(x - (s.l - 0.9) / 2) }); f.spot('ruground', f.centre, [0], { w: 1, d: 1 }) },
  store: (f) => { for (let i = 0; i < 5; i++) if (!f.wall('officeshelf', { clear: 0.55, score: f.corner })) break },
  utility: (f) => { const a = f.wall('washer', { clear: 0.5, score: f.corner }); if (a) void (f.beside(a, 'dryer', 1, 0.02) ?? f.beside(a, 'dryer', -1, 0.02)); f.wall('ksink', { clear: 0.4 }); f.wall('laundrybasket', { score: f.corner }) },
  foyer: (f) => { const s = f.wall('shoerack', { clear: 0.6 }); if (s) f.decorate('wallmirror', s, 1.25); f.plant() },
  passage: (f) => { if (f.room.area > 7) { const c = f.wall('console', { clear: 0.9, score: f.far }); if (c) f.decorate('painting', c, 1.3) } },
  dressing: (f) => { f.first(['walkin', 'wardrobe'], { clear: 0.5, score: (_c, s) => s.l }); f.first(['walkin', 'wardrobe'], { clear: 0.7, score: (_c, s) => s.l }); f.wall('vanitydesk', { clear: 0.4 }) },
  balcony: (f) => { f.wall('planterbox', { d: 0.3, score: f.corner }); f.wall('wingchair', { score: (c, s, x) => f.far(c, s, x) * 0.3 }); f.wall('wingchair', {}); f.spot('sidetable', f.centre); f.plant(['plantpalm', 'plantfiddle']) },
  terrace: (f) => { f.spot(f.room.area > 12 ? 'outsofa' : 'patioset', f.centre); if (f.room.area > 20) f.spot('patioset', f.centre); f.wall('planterbox', { score: f.corner }); f.wall('planterbox', { score: f.corner }); f.plant(['plantpalm']) },
  garage: (f) => { const b = bounds(f.room.inner), n = Math.floor((b.w - 0.4) / 2.4); for (let i = 0; i < Math.max(1, n); i++) f.spot(i ? 'suv' : 'car', [b.x0 + (b.w * (i + 0.5)) / Math.max(1, n), b.cy], [0, 90]) },
  office: (f) => { f.pack([['cluster6', 0], ['cluster6', 90], ['cluster4', 0], ['cluster4', 90]], 1.5, 1.4, 0.8); if (!f.items.length) f.wall('workstation'); f.wall('printer', { clear: 0.6 }); f.wall('locker', { score: f.corner }); f.plant(); f.plant(['plantpalm']) },
  meeting: (f) => { const b = bounds(f.room.inner), L = Math.max(b.w, b.h); f.spot(L > 7.4 && Math.min(b.w, b.h) > 3.6 ? 'meeting16' : L > 5.2 ? 'meeting10' : L > 3.7 ? 'meeting6' : 'meetinground', [b.cx, b.cy], b.w > b.h ? [0] : [90]); f.wall('tv', { w: 1.6, extra: { h: 0.92 }, side: (s) => (b.w > b.h ? Math.abs(s.u[1]) > 0.9 : Math.abs(s.u[0]) > 0.9), score: (_c, s, x) => -Math.abs(x - (s.l - 1.6) / 2) }); f.plant() },
  reception: (f) => { const d = f.spot('reception', f.centre, [0, 90, 180, 270]); f.wall('waitbench', { clear: 0.7, score: d ? (c) => dist(c, [d.x, d.y]) : undefined }); f.wall('waitbench', { clear: 0.7 }); f.plant(); f.plant(['plantpalm']) },
  cafe: (f) => { const n = f.wall('counter', { gap: 1.0, clear: 1.2, w: Math.min(3.4, bounds(f.room.inner).w * 0.4), score: (c, s, x) => f.far(c, s, x) - (s.win.length ? 3 : 0) }); if (n) { f.beside(n, 'pastry', 1); f.items.push(f.make('espresso', [n.x, n.y], n.rot + 180)); f.solid.push(rectOf({ ...n, d: 3.2 })) } f.wall('banquette', { clear: 0.2 }); f.grid('cafe4', 0.75, 0.7, 0.6, 0, 6); f.grid('cafe2', 0.8, 0.5, 0.5, 0, 6); f.plant(); f.plant(['plantpalm']) },
  restaurant: (f) => { f.wall('barcounter', { gap: 1.1, clear: 1, score: (c, s, x) => f.far(c, s, x) - (s.win.length ? 3 : 0) }); for (let i = 0; i < 4; i++) f.wall('booth', { side: (s) => !s.door, score: f.corner }); f.grid('resto4', 1.0, 0.8, 0.8); f.wall('hoststand', { score: (c, s, x) => -f.far(c, s, x) }); f.plant(); f.plant() },
  commercialkitchen: (f) => { const r = f.wall('commrange', { clear: 0.9, score: (c, s, x) => s.l + f.far(c, s, x) * 0.2 }); if (r) { f.decorate('exhaust', r, 2.15, { w: 1.6 }); f.beside(r, 'koven', 1); f.beside(r, 'preptable', -1) } f.wall('potwash', { clear: 0.8 }); f.wall('fridgedouble', { clear: 0.7, score: f.corner }); f.wall('fridgeretail', { clear: 0.7, score: f.corner }); f.spot('preptable', f.centre, [0, 90]); f.wall('officeshelf', { clear: 0.6 }) },
  retail: (f) => { const k = f.wall('checkout', { gap: 0.9, clear: 0.9, score: (c, s, x) => f.far(c, s, x) - (s.win.length ? 3 : 0) }); if (k) f.solid.push(rectOf({ ...k, d: 2.8 })); for (let i = 0; i < 2; i++) f.wall('fitting', { clear: 0.8, score: (c, s, x) => f.far(c, s, x) }); f.wall('shoewall', { clear: 0.8 }); for (let i = 0; i < 4; i++) f.wall('wallshelf', { clear: 0.8, score: f.corner }); f.spot('displaytable', f.centre, [0]); f.grid('rack', 1.1, 1.2, 1.3, 0, 6); for (let i = 0; i < 2; i++) f.wall('mannequin', { score: (_c, s) => (s.win.length ? 2 : 0), window: true }) },
  clinic: (f) => { f.wall('examcouch', { score: f.far }); f.wall('studydesk', { score: (_c, s) => (s.win.length ? 1 : 0) }); f.wall('basin', { clear: 0.4 }); f.wall('filecabinet', { score: f.corner }) },
  ward: (f) => { for (let i = 0; i < 12; i++) { const b = f.wall('hospitalbed', { clear: 0.8, score: (_c, _s, x) => -x * 0.1 }); if (!b) break; f.solid.push(rectOf(b, 0.45)) } },
  gym: (f) => { for (let i = 0; i < 5; i++) f.wall('treadmill', { clear: 0.1, gap: 0.4, score: (_c, s, x) => (s.win.length ? 3 : 0) - x * 0.1 }); f.wall('dumbbells', { clear: 1 }); f.wall('dumbbells', { clear: 1 }); f.wall('cable', { clear: 0.8 }); f.grid('benchpress', 0.8, 0.9, 1.2, 0, 4); for (let i = 0; i < 4; i++) f.wall('bike', { clear: 0.2, score: f.corner }); f.grid('yogamat', 0.6, 0.6, 1.4, 0, 6) },
  classroom: (f) => { const b = bounds(f.room.inner), k = f.wall('blackboard', { side: (s) => s.l > 3.6, score: (_c, s, x) => (s.win.length ? -4 : 0) - (s.door ? 1 : 0) - Math.abs(x - (s.l - 3) / 2) - s.l * 0.1 }); if (!k) return; const r = (k.rot * Math.PI) / 180, n: P = [-Math.sin(r), Math.cos(r)]; f.solid.push(rectOf({ x: k.x + n[0] * 1.15, y: k.y + n[1] * 1.15, w: 40, d: 2.3, rot: k.rot })); f.items.push(f.make('table', add([k.x, k.y], n, 1.2), k.rot, { w: 1.4, d: 0.6 }), f.make('chair', add([k.x, k.y], n, 0.65), k.rot)); f.grid('schooldesk2', 0.65, 0.3, 0.55, k.rot); void b },
  warehouse: (f) => { const b = bounds(f.room.inner); f.grid('officeshelf', 0.05, 2.6, 1.8, 0, 160, { w: 2.4, d: 1.0, extra: { h: Math.min(4.5, f.ceil - 0.6), alt: '#c76b2a' } }); void b },
}

function sleeping(f: Furnisher, beds: string[]) {
  const b = f.first(beds, { clear: 0.55, score: (c, s, x) => -Math.abs(x + 0.8 - s.l / 2) * 1.4 - (s.door ? 1.5 : 0) + Math.min(2, f.far(c, s, x)) * 0.5 + (s.l > 2.6 ? 1 : 0), window: true }); if (!b) return
  for (const d of [-1, 1]) f.beside(b, 'nightlamp', d)
  void (f.wall('wardrobeslide', { clear: 0.6, w: 2.1, score: f.corner }) ?? f.wall('wardrobe', { clear: 0.55, score: f.corner }) ?? f.wall('wardrobe', { w: 1.2, clear: 0.5, score: f.corner }))
  if (b.w > 1.2) { const r: P = [-Math.sin((b.rot * Math.PI) / 180), Math.cos((b.rot * Math.PI) / 180)]; const u = f.wall('tvunit', { w: 1.4, d: 0.35, clear: 0.5, side: (s) => dot(s.n, r) < -0.9, score: (c, s) => -Math.abs(dot(sub(c, [b.x, b.y]), s.u)) }); if (u) f.decorate('tv', u, 0.95); f.items.unshift(f.make('rug', add([b.x, b.y], r, 0.55), b.rot, { w: b.w + 1.1, d: 1.8 })); if (!f.inRoom(rectOf(f.items[0]))) f.items.shift() }
  if (!b.side.win.length) f.decorate('painting', b, 1.5)
  if (f.room.area > 11) void (f.wall('studydesk', { clear: 0.2, score: (_c, s) => (s.win.length ? 1 : 0) }) ?? f.wall('dresser', { clear: 0.5 })); f.plant(['plantsnake', 'plantsmall'])
}
function lounge(f: Furnisher, at: P = f.centre, reach = 99) {
  const big = f.room.area > 17, near: Score = (c, s, x) => (dist(c, at) > reach ? -9 : 0) - dist(c, at) * 0.4 - Math.abs(x + 1.1 - s.l / 2) * 0.15 - (s.door ? 0.6 : 0) - (s.win.length ? 0.3 : 0)
  const s = f.first(big ? ['sofa3', 'sofa2'] : ['sofa2'], { clear: 1.2, score: near, window: true }); if (!s) { f.wall('armchair'); return }
  const r: P = [-Math.sin((s.rot * Math.PI) / 180), Math.cos((s.rot * Math.PI) / 180)], tv = f.wall('tvunit', { clear: 0.6, side: (q) => dot(q.n, r) < -0.9, score: (c, q) => -Math.abs(dot(sub(c, [s.x, s.y]), q.u)) - (q.door ? 0.2 : 0) }); if (tv) f.decorate('tv', tv, 0.75, { w: 1.45, extra: { h: 0.84 } })
  const rug = f.make('rug', add([s.x, s.y], r, s.d / 2 + 0.75), s.rot, { w: s.w + 0.3 }); if (f.inRoom(rectOf(rug, -0.05))) f.items.unshift(rug)
  f.front(s, 'coffee', 0.4); if (big) { const c = f.front(s, 'armchair', 0.3, {}, 78, -(s.w / 2 + 0.55)) ?? f.front(s, 'armchair', 0.3, {}, -78, s.w / 2 + 0.55); void c } void (f.beside(s, 'floorlamp', 1, 0.1) ?? f.beside(s, 'floorlamp', -1, 0.1))
  if (!s.side.win.length) f.decorate(big ? 'gallery' : 'painting', s, 1.25); f.plant(); if (big) f.wall('bookshelf', { clear: 0.5, score: f.corner })
}
function dine(f: Furnisher, at: P) { const b = bounds(f.room.inner), m = Math.min(b.w, b.h), t = f.spot(f.room.area > 24 && m > 3.6 ? 'dine6' : f.room.area > 7 ? 'dine4' : 'dine2', at, b.w > b.h ? [0, 90] : [90, 0], {}, 2.4) ?? f.spot('dine4', at, [0, 90], {}, 2.6) ?? f.spot('dine2', at, [0, 90]); if (t) f.items.push(f.make('pendant', [t.x, t.y], 0, { extra: { z: mm(f.ceil - 1.1), h: 1.1 } })); f.wall('sideboard', { clear: 0.6, score: (c) => -dist(c, at) }) }
function kitchen(f: Furnisher, small = false) {
  const s = [...f.sides].filter((q) => q.l > 1.3).sort((a, b) => b.l + (b.win.length ? 1 : 0) - (b.door ? 1.6 : 0) - (a.l + (a.win.length ? 1 : 0) - (a.door ? 1.6 : 0)))[0]; if (!s) return
  const put = (side: Side, key: string, x: number, w: number, extra: Partial<Item> = {}) => { const e = elOf(key), rot = (Math.atan2(-side.n[0], side.n[1]) * 180) / Math.PI, i = f.make(key, add(add(side.a, side.u, x + w / 2), side.n, e.d / 2 + 0.005), rot, { w, extra }), z = extra.z ?? e.z, h = e.h; if (side.win.some((q) => q.s0 < x + w - 0.02 && q.s1 > x + 0.02 && z + h > q.sill + 0.12)) return null; return f.free(i) ? f.push(i) : null }
  const L = s.l - 0.02, win = s.win[0], sinkX = win ? Math.min(Math.max((win.s0 + win.s1) / 2 - 0.45, 0.02), L - 0.9) : small ? 0.7 : Math.max(0.7, L * 0.42)
  const fixed: { x: number; w: number; key: string }[] = [{ x: sinkX, w: 0.9, key: 'ksink' }], fits = (x: number, w: number) => x >= 0 && x + w <= L + 0.02 && !fixed.some((q) => q.x < x + w - 0.01 && q.x + q.w > x + 0.01)
  const slot = (key: string, w: number, xs: number[]) => { const x = xs.find((v) => fits(v, w)); if (x !== undefined) { fixed.push({ x, w, key }); return true } return false }
  slot('fridge', 0.68, [0, L - 0.68]); if (!small) slot('khob', 0.6, [sinkX + 1.5, sinkX - 1.2, sinkX + 0.9, sinkX - 0.6])
  fixed.sort((a, b) => a.x - b.x); let x = 0; const run: typeof fixed = []
  for (const q of [...fixed, { x: L, w: 0, key: '' }]) { let g = q.x - x; while (g > 0.24) { const w = g > 1.1 ? 0.6 : g; run.push({ x, w: mm(w), key: run.length % 3 === 1 ? 'kdrawers' : 'kbase' }); x += w; g -= w } if (q.key) run.push(q); x = q.x + q.w }
  for (const q of run) { const i = put(s, q.key, q.x, q.w); if (!i) continue; if (q.key === 'khob') { put(s, 'hood', q.x, 0.6, { z: 1.65, h: Math.max(0.4, f.ceil - 1.65) }) } else if (q.key !== 'fridge') put(s, 'kwall', q.x, q.w) }
  if (small) return
  const near = f.sides.filter((q) => q !== s && q.l > 1.2 && Math.abs(dot(q.u, s.u)) < 0.1).sort((a, b) => (a.door ? 1 : 0) - (b.door ? 1 : 0))
  for (const q of near.slice(0, 1)) { const atA = dist(q.a, s.a) < 0.05 || dist(q.a, s.b) < 0.05, n = Math.floor((q.l - 0.66) / 0.6), touch = atA || dist(q.b, s.a) < 0.05 || dist(q.b, s.b) < 0.05; if (!touch) continue; for (let i = 0; i < Math.min(n, 5); i++) { const X = atA ? 0.63 + i * 0.6 : q.l - 0.63 - (i + 1) * 0.6; if (!put(q, i === 1 ? 'dishwasher' : 'kbase', X, 0.6, i === 1 ? { h: 0.9 } : {})) break; put(q, 'kwall', X, 0.6) } }
  if (f.room.area > 15) { const i = f.spot('kisland', f.centre, [0, 90]); if (i) for (const d of [-0.5, 0.5]) f.front(i, 'barstool', 0.05, {}, 0, d) }
}

/** Furnishes one room and returns only the new pieces. */
export function furnishRoom(level: Level, room: Room): Item[] {
  const type = room.tag?.type ?? 'room', f = new Furnisher(room, level); RECIPES[type]?.(f, level)
  if (!OUTDOOR.has(type) && room.area > 1 && !['stairs', 'lift'].includes(type)) {
    const b = bounds(room.inner), work = ['office', 'classroom', 'retail', 'clinic', 'ward', 'gym', 'reception', 'commercialkitchen', 'warehouse', 'cafe', 'restaurant', 'meeting'].includes(type), warm = ['cafe', 'restaurant'].includes(type)
    if (work) { const step = warm ? 2.6 : 3, nx = Math.max(1, Math.round(b.w / step)), ny = Math.max(1, Math.round(b.h / step)); for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) { const p: P = [b.x0 + (b.w * (i + 0.5)) / nx, b.y0 + (b.h * (j + 0.5)) / ny]; if (inside(p, room.inner)) f.hang(warm ? 'pendant' : 'paneltile', p, warm ? { h: 1.0 } : {}) } }
    else { f.hang('ceilinglight', ['bedroom', 'master', 'living', 'livingdining', 'kids', 'hotel'].includes(type) ? add(f.centre, [Math.min(1, b.w * 0.25), 0]) : f.centre); if (['bedroom', 'master', 'living', 'livingdining', 'kids'].includes(type)) f.hang('fan') }
    if (['bedroom', 'master', 'living', 'livingdining', 'hotel', 'study'].includes(type)) f.wall('ac', { extra: { z: mm(f.ceil - 0.55) }, score: (_c, s) => (s.win.length ? 1 : 0) + s.l * 0.05 })
  }
  return f.items
}
export function furnishLevel(level: Level): Level {
  let l = level; for (const r of roomsOf(level).rooms) if (r.tag) l = { ...l, items: [...l.items, ...furnishRoom(l, r)] }; return l
}

/** Turns a door so it swings into the room it serves and folds back against the nearest wall; turns a window so its inside faces in. */
export function orient(level: Level, o: Opening): Opening {
  const w = level.walls.find((q) => q.id === o.wall); if (!w) return o
  const f = openingFrame(o, w), rooms = roomsOf(level).rooms, at = (k: number) => rooms.find((r) => inside(add(f.c, f.n, k * (w.t / 2 + 0.15)), r.poly)), rank = (r?: Room) => (!r ? -5 : ({ passage: -2, foyer: -1, balcony: -4, terrace: -4, living: -0.5, livingdining: -0.6, stairs: -3, reception: -1 } as Record<string, number>)[r.tag?.type ?? ''] ?? 1)
  const a = at(1), b = at(-1), flip = rank(a) < rank(b) ? true : rank(a) > rank(b) ? false : (o.flip ?? false); if (opOf(o.key).kind === 'window') return { ...o, flip }
  const target = flip ? b : a; if (!target || !swings(o.key)) return { ...o, flip }
  const reach = (s: number) => { let d = 9; for (let k = 0.05; k < 3; k += 0.05) if (!inside(add(add(f.c, f.u, s * (o.w / 2 + k)), f.n, (flip ? -1 : 1) * (w.t / 2 + 0.1)), target.inner)) { d = k; break } return d }
  return { ...o, flip, mirror: reach(-1) > reach(1) }
}

const DRESS: Partial<Record<RoomType, [Dressing['kind'], number, string]>> = { bedroom: ['curtain', 0.75, '#b9a994'], master: ['curtain', 0.75, '#9fa8a3'], kids: ['roman', 0.6, '#e3b55c'], hotel: ['curtain', 0.7, '#8d97a3'], living: ['curtain', 0.85, '#c9bba6'], livingdining: ['curtain', 0.85, '#c9bba6'], dining: ['sheer', 0.6, '#ffffff'], kitchen: ['roman', 0.75, '#dcd6c8'], study: ['venetian', 0.4, '#c8ab86'], office: ['roller', 0.7, '#e8e6e0'], meeting: ['roller', 0.6, '#e8e6e0'], clinic: ['roller', 0.5, '#e4ecec'] }
export function dressWindows(level: Level): Level {
  const rooms = roomsOf(level).rooms
  return { ...level, openings: level.openings.map((o) => { const T = opOf(o.key); if (T.kind !== 'window' || o.dress || T.arch === 'round' || o.h < 0.8 || o.key === 'storefront') return o; const w = level.walls.find((q) => q.id === o.wall)!, f = openingFrame(o, w), r = rooms.find((q) => inside(add(f.c, f.n, (o.flip ? -1 : 1) * (w.t / 2 + 0.15)), q.poly)), d = DRESS[r?.tag?.type ?? 'room']; return d ? { ...o, dress: { kind: d[0], open: d[1], color: d[2] } } : o }) }
}

export const FLOOR: Partial<Record<RoomType, string>> = { bedroom: 'oak', master: 'oak', kids: 'ash', living: 'vitrified', livingdining: 'vitrified', dining: 'vitrified', kitchen: 'greytile', bath: 'mosaic', toilet: 'greytile', study: 'oak', pooja: 'marble', store: 'greytile', utility: 'greytile', passage: 'vitrified', foyer: 'marble', balcony: 'deck', terrace: 'deck', garage: 'concrete', dressing: 'oak', stairs: 'vitrified', lift: 'granite', office: 'bluecarpet', meeting: 'carpet', reception: 'marble', pantry: 'greytile', cafe: 'concrete', restaurant: 'herringbone', commercialkitchen: 'greytile', retail: 'ash', clinic: 'vitrified', ward: 'vitrified', gym: 'rubber', classroom: 'vitrified', hotel: 'carpet', warehouse: 'epoxy', room: 'vitrified' }
export const ROOM_NAMES: Record<RoomType, string> = { living: 'Living room', dining: 'Dining', livingdining: 'Living and dining', bedroom: 'Bedroom', master: 'Master bedroom', kids: 'Children’s room', kitchen: 'Kitchen', bath: 'Bathroom', toilet: 'Toilets', study: 'Study', pooja: 'Pooja', store: 'Store', utility: 'Utility', passage: 'Passage', foyer: 'Foyer', balcony: 'Balcony', terrace: 'Terrace', garage: 'Garage', dressing: 'Dressing', stairs: 'Stairs', lift: 'Lift', office: 'Open office', meeting: 'Meeting room', reception: 'Reception', pantry: 'Pantry', cafe: 'Café floor', restaurant: 'Restaurant', commercialkitchen: 'Commercial kitchen', retail: 'Shop floor', clinic: 'Consulting room', ward: 'Ward', gym: 'Gym floor', classroom: 'Classroom', hotel: 'Hotel room', warehouse: 'Warehouse', room: 'Room' }
/** Wall finish given to the inside faces of a room by default. */
export const WALLS: Partial<Record<RoomType, [string, string?]>> = { bath: ['subway'], toilet: ['vitrified'], kitchen: ['paint', '#eef0ec'], commercialkitchen: ['subway'], cafe: ['whitebrick'], restaurant: ['paint', '#d8cbb8'], gym: ['paint', '#d5d9dc'], master: ['paint', '#dfe3dd'], kids: ['paint', '#e6eaf0'], pooja: ['paint', '#f3e6cf'] }

export function paintRooms(level: Level): Level {
  const walls = new Map<string, Partial<Wall>>()
  for (const r of roomsOf(level).rooms) { const p = WALLS[r.tag?.type ?? 'room']; if (!p) continue; for (const e of r.edges) { const w = level.walls.find((q) => q.id === e.wall)!, left = dot(sub(e.b, e.a), sub(w.b, w.a)) > 0; walls.set(w.id, { ...walls.get(w.id), ...(left ? { left: p[0], leftColor: p[1] } : { right: p[0], rightColor: p[1] }) }) } }
  return { ...level, walls: level.walls.map((w) => (walls.has(w.id) ? { ...w, ...walls.get(w.id) } : w)) }
}
export const roomArea = (r: Room) => area(r.inner)

export interface Style { key: string; name: string; soft: string; soft2: string; wood: string; bed: string; kitchen: string; wall: string; curtain: string; floor: string }
export const STYLES: Style[] = [
  { key: 'modern', name: 'Modern', soft: '#8c9196', soft2: '#3f5f73', wood: '#8a6544', bed: '#7f8f9b', kitchen: '#dfe3e1', wall: '#f2efe8', curtain: '#c9bba6', floor: 'vitrified' },
  { key: 'scandi', name: 'Scandinavian', soft: '#d6d2c8', soft2: '#9db0a5', wood: '#d3b48c', bed: '#c3cdd0', kitchen: '#f2f1ec', wall: '#f7f5f0', curtain: '#ece7dc', floor: 'ash' },
  { key: 'warm', name: 'Warm earth', soft: '#b58863', soft2: '#7d8a5b', wood: '#7a4f33', bed: '#b8694a', kitchen: '#c9b592', wall: '#efe3d0', curtain: '#a8694a', floor: 'terracotta' },
  { key: 'industrial', name: 'Industrial', soft: '#7a4a2e', soft2: '#3b3e42', wood: '#6a4a33', bed: '#54585d', kitchen: '#33373b', wall: '#d2cfc9', curtain: '#5a5e63', floor: 'concrete' },
  { key: 'classic', name: 'Classic', soft: '#7b2f35', soft2: '#c7a86a', wood: '#5c3521', bed: '#324a63', kitchen: '#ece4d2', wall: '#f0e8d8', curtain: '#7b2f35', floor: 'marble' },
  { key: 'coastal', name: 'Coastal', soft: '#e6e4dc', soft2: '#4f8aa0', wood: '#c6a57c', bed: '#5c8fa6', kitchen: '#d7e5e6', wall: '#f4f7f6', curtain: '#bcd3d8', floor: 'oak' },
]
const SOFT = new Set(['Living', 'Dining']), HOME = new Set<RoomType>(['living', 'livingdining', 'dining', 'passage', 'foyer', 'room'])
export function applyStyle(l: Level, s: Style): Level {
  const plain = (f: string, c?: string) => (f === 'paint' ? s.wall : c)
  return { ...l, items: l.items.map((i) => { const g = elOf(i.key).group; return g === 'Bedroom' && /^bed|bench|crib/.test(i.key) ? { ...i, main: s.bed, alt: s.wood } : g === 'Bedroom' ? { ...i, alt: s.wood } : g === 'Kitchen' && elOf(i.key).main === '#dfe3e1' ? { ...i, main: s.kitchen } : SOFT.has(g) ? { ...i, main: ['armchair', 'wingchair', 'ottoman', 'rug', 'ruground', 'beanbag'].includes(i.key) ? s.soft2 : s.soft, alt: s.wood } : i }),
    walls: l.walls.map((w) => ({ ...w, leftColor: plain(w.left, w.leftColor), rightColor: plain(w.right, w.rightColor) })), openings: l.openings.map((o) => (o.dress && o.dress.kind !== 'sheer' ? { ...o, dress: { ...o.dress, color: s.curtain } } : o)), rooms: l.rooms.map((r) => (HOME.has(r.type) ? { ...r, floor: s.floor } : r)) }
}
