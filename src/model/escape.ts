import { add, bounds, dist, inside, lerp, openingFrame, project, rectOf, roomsOf, wallLength } from './geom.ts'
import { elOf } from './library.ts'
import { opOf } from './openings.ts'
import { OUTDOOR } from './furnish.ts'
import type { Level, P } from './types.ts'

export interface Route { room: string; name: string; path: P[]; length: number | null }
const cache = new WeakMap<Level, { ground: boolean; r: { routes: Route[]; exits: P[] } }>()
/** Shortest way out of every room, around walls and furniture: through an outside door at ground level, or to a stair or fire door above it. */
export function escapeRoutes(l: Level, ground: boolean): { routes: Route[]; exits: P[] } {
  const hit = cache.get(l); if (hit?.ground === ground) return hit.r; const { rooms, outer } = roomsOf(l), done = (r: { routes: Route[]; exits: P[] }) => { cache.set(l, { ground, r }); return r }; if (!rooms.length || !outer.length) return done({ routes: [], exits: [] })
  const indoor = rooms.filter((r) => !OUTDOOR.has(r.tag?.type ?? 'room')), doors = l.openings.filter((o) => opOf(o.key).kind !== 'window').map((o) => { const w = l.walls.find((q) => q.id === o.wall); return w ? { o, w, f: openingFrame(o, w) } : null }).filter((d) => d !== null)
  const out = doors.filter((d) => [1, -1].some((s) => !indoor.some((r) => inside(add(d.f.c, d.f.n, s * (d.w.t / 2 + 0.15)), r.poly)))), exits: P[] = ground ? out.map((d) => d.f.c) : [...l.items.filter((i) => i.key.startsWith('stairs')).map((i): P => [i.x, i.y]), ...out.filter((d) => d.o.key === 'doorfire').map((d) => d.f.c)]
  if (!ground) for (const r of rooms) if (r.tag?.type === 'stairs' && !exits.some((e) => inside(e, r.poly))) exits.push(r.label)
  const b = bounds(outer.flat()), step = Math.max(0.15, Math.sqrt((b.w * b.h) / 40000)), nx = Math.ceil(b.w / step) + 3, ny = Math.ceil(b.h / step) + 3, at = (i: number, j: number): P => [b.x0 + (i - 1) * step, b.y0 + (j - 1) * step], cell = (p: P) => [Math.round((p[0] - b.x0) / step) + 1, Math.round((p[1] - b.y0) / step) + 1]
  const cost = new Float32Array(nx * ny).fill(1), mark = (x0: number, y0: number, x1: number, y1: number, f: (p: P, k: number) => void) => { const [a, c] = cell([x0, y0]), [d, e] = cell([x1, y1]); for (let j = Math.max(0, c - 1); j <= Math.min(ny - 1, e + 1); j++) for (let i = Math.max(0, a - 1); i <= Math.min(nx - 1, d + 1); i++) f(at(i, j), j * nx + i) }
  for (const i of l.items) { const e = elOf(i.key); if (e.flat || e.hole || i.z > 1.6 || i.h < 0.2 || i.key.startsWith('stairs')) continue; const r = rectOf(i, 0.12), q = bounds(r); mark(q.x0, q.y0, q.x1, q.y1, (p, k) => { if (inside(p, r)) cost[k] = 12 }) }   // squeezing past furniture is possible but never the preferred way
  for (const w of l.walls) if (w.kind !== 'virtual') { const q = bounds([w.a, w.b]), len = wallLength(w), gap = doors.filter((d) => d.w === w); mark(q.x0 - 0.2, q.y0 - 0.2, q.x1 + 0.2, q.y1 + 0.2, (p, k) => { const s = project(p, w.a, w.b); if (s.d < Math.max(w.t / 2 + 0.05, step * 0.72)) cost[k] = gap.some((d) => Math.abs(d.f.at - s.t * len) < Math.max(d.o.w / 2 - 0.1, step * 0.75)) ? 1 : Math.max(cost[k], 1e6) }) }
  const D = new Float64Array(nx * ny).fill(Infinity), from = new Int32Array(nx * ny).fill(-1), heap: [number, number][] = []
  const push = (d: number, k: number) => { let i = heap.push([d, k]) - 1; while (i) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p } }, pop = () => { const t = heap[0], e = heap.pop()!; if (heap.length) { heap[0] = e; let i = 0; for (;;) { let c = 2 * i + 1; if (c >= heap.length) break; if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++; if (heap[i][0] <= heap[c][0]) break; [heap[c], heap[i]] = [heap[i], heap[c]]; i = c } } return t }
  for (const e of exits) { const [i, j] = cell(e); if (i >= 0 && j >= 0 && i < nx && j < ny) { const k = j * nx + i; D[k] = 0; push(0, k) } }
  while (heap.length) { const [d, k] = pop(); if (d > D[k]) continue; const i = k % nx, j = (k - i) / nx; for (let y = -1; y <= 1; y++) for (let x = -1; x <= 1; x++) { if (!x && !y) continue; const a = i + x, c = j + y; if (a < 0 || c < 0 || a >= nx || c >= ny) continue; const q = c * nx + a; if (cost[q] > 1e5 || (x && y && (cost[j * nx + a] > 1e5 || cost[c * nx + i] > 1e5))) continue; const v = d + step * Math.hypot(x, y) * cost[q]; if (v < D[q] - 1e-6) { D[q] = v; from[q] = k; push(v, q) } } }
  const clear = (p: P, q: P) => { const n = Math.ceil(dist(p, q) / (step * 0.5)); for (let i = 0; i <= n; i++) { const [a, c] = cell(lerp(p, q, i / n)); if (cost[c * nx + a] > 1) return false } return true }
  const routes = indoor.filter((r) => !['stairs', 'lift'].includes(r.tag?.type ?? '') && r.area > 1.2).map((r): Route => {
    const q = bounds(r.inner); let far = -1, best = -1, any = false; mark(q.x0, q.y0, q.x1, q.y1, (p, k) => { if (!inside(p, r.inner) || cost[k] > 1) return; any = true; if (D[k] < Infinity && D[k] > far) { far = D[k]; best = k } }); const base = { room: r.id, name: r.tag?.name ?? 'Room' }; if (best < 0) return { ...base, path: [], length: any || !exits.length ? null : 0 }
    const raw: P[] = []; for (let k = best; k >= 0; k = from[k]) raw.push(at(k % nx, Math.floor(k / nx))); const path: P[] = [raw[0]]; for (let i = 0; i < raw.length - 1;) { let j = Math.min(raw.length - 1, i + 60); while (j > i + 1 && !clear(raw[i], raw[j])) j--; path.push(raw[j]); i = j }
    return { ...base, path, length: path.slice(1).reduce((s, p, i) => s + dist(p, path[i]), 0) }
  })
  return done({ routes, exits })
}
