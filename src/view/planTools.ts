import { dot, inside, openingFrame, project, rectOf, roomsOf, sub } from '../model/geom.ts'
import { elOf } from '../model/library.ts'
import { dimLine } from '../model/plan.ts'
import { nearestWall } from '../model/snap.ts'
import type { Level, P, Sel } from '../model/types.ts'

/** Lets the toolbar move the drawing. The plan fills these in when it opens. */
export const planApi: { fit: () => void; zoom: (k: number) => void } = { fit: () => {}, zoom: () => {} }

/** What lies under a point, nearest the top first. Zones and rooms come last so furniture is easy to grab. */
export function hitTest(l: Level, p: P, tol: number, items = true): Sel | null {
  for (const n of l.notes) if (Math.abs(p[1] - n.at[1]) < n.size * 0.8 && Math.abs(p[0] - n.at[0]) < n.text.length * n.size * 0.3 + tol) return { kind: 'note', id: n.id }
  for (const d of l.dims) { const q = dimLine(d.a, d.b, d.off, 'm'); if (project(p, q.pa, q.pb).d < tol) return { kind: 'dim', id: d.id } }
  const find = (flat: boolean) => [...l.items].filter((i) => !!elOf(i.key).flat === flat && elOf(i.key).group !== 'Roofs' && inside(p, rectOf(i, Math.min(tol * 0.4, 0.05)))).sort((a, b) => b.z + b.h - a.z - a.h || a.w * a.d - b.w * b.d)[0]
  for (const o of l.openings) { const w = l.walls.find((q) => q.id === o.wall); if (!w) continue; const f = openingFrame(o, w), d = sub(p, f.c); if (Math.abs(dot(d, f.u)) < o.w / 2 && Math.abs(dot(d, f.n)) < w.t / 2 + tol * 0.5) return { kind: 'opening', id: o.id } }
  const i = items ? find(false) : undefined, w = nearestWall(l, p, i ? 0 : tol * 0.8, false); if (w && w.d <= (i ? 0 : tol * 0.8)) return { kind: 'wall', id: w.w.id }
  if (i) return { kind: 'item', id: i.id }; const flat = items ? find(true) : undefined; if (flat) return { kind: 'item', id: flat.id }
  const r = roomsOf(l).rooms.find((q) => inside(p, q.poly)); if (r) return { kind: 'room', id: r.id }
  const z = [...l.zones].reverse().find((q) => inside(p, q.pts)); if (z) return { kind: 'zone', id: z.id }
  const roof = items ? l.items.find((q) => elOf(q.key).group === 'Roofs' && inside(p, rectOf(q))) : undefined; return roof ? { kind: 'item', id: roof.id } : null
}
