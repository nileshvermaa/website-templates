import { elOf, MATS } from './library.ts'
import type { Part } from './library.ts'
import { add, area, bounds, dist, inside, openingFrame, outlinesOf, project, rectOf, roomsOf, rotate, sub, unit, normal } from './geom.ts'
import { holeShape, opOf, openingParts, swings } from './openings.ts'
import type { Item, Level, Opening, P, Units, Wall } from './types.ts'

/** One outline of the drawing. Screen, PDF and DXF all draw these. */
export interface Line { pts: P[]; closed: boolean; fill?: string; dash?: boolean; thin?: boolean }
export type Mode = 'line' | 'colour'

const ell = (w: number, d: number, n = 28): P[] => Array.from({ length: n }, (_, i) => [(Math.cos((i / n) * 6.28319) * w) / 2, (Math.sin((i / n) * 6.28319) * d) / 2])
function rounded(w: number, d: number, r: number): P[] {
  const k = Math.min(r, w / 2, d / 2), out: P[] = []; if (k < 0.012) return [[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]]
  for (const [cx, cy, a0] of [[w / 2 - k, d / 2 - k, 0], [-w / 2 + k, d / 2 - k, 90], [-w / 2 + k, -d / 2 + k, 180], [w / 2 - k, -d / 2 + k, 270]]) for (let i = 0; i <= 4; i++) { const a = ((a0 + i * 22.5) * Math.PI) / 180; out.push([cx + Math.cos(a) * k, cy + Math.sin(a) * k]) }
  return out
}
/** Foliage seen from above: a wavy outline. */
const cloud = (w: number, d: number, box: boolean): P[] => box ? rounded(w, d, 0.06) : Array.from({ length: 44 }, (_, i) => { const a = (i / 44) * 6.28319, k = 1 + (i % 4 < 2 ? 0.045 : -0.045); return [(Math.cos(a) * w * k) / 2, (Math.sin(a) * d * k) / 2] })

/** Shape of one solid seen from above. */
export function footprint(p: Part): P[] {
  const cos = (v?: number) => Math.abs(Math.cos(((v ?? 0) * Math.PI) / 180)), sin = (v?: number) => Math.abs(Math.sin(((v ?? 0) * Math.PI) / 180))
  const w = p.w * cos(p.roll) + p.h * sin(p.roll), d = p.d * cos(p.tilt) + p.h * sin(p.tilt); let o: P[]
  if (p.s === 'ext') o = p.pts!
  else if (p.s === 'side') { const ys = p.pts!.map((q) => q[0]), a = Math.min(...ys), b = Math.max(...ys); o = [[-p.w / 2, a], [p.w / 2, a], [p.w / 2, b], [-p.w / 2, b]] }
  else if (p.s === 'cyl' && !p.roll && !p.tilt) o = p.n === 6 ? ell(Math.max(p.w, (p.r2 ?? 0) * 2), Math.max(p.d, (p.r2 ?? 0) * 2), 6) : ell(Math.max(p.w, (p.r2 ?? 0) * 2), Math.max(p.d, (p.r2 ?? 0) * 2))
  else if (p.s === 'ball' || (p.s === 'ring' && !p.roll && !p.tilt)) o = ell(p.w, p.d)
  else if (p.s === 'ring') o = p.roll ? [[-0.03, -p.d / 2], [0.03, -p.d / 2], [0.03, p.d / 2], [-0.03, p.d / 2]] : [[-p.w / 2, -0.03], [p.w / 2, -0.03], [p.w / 2, 0.03], [-p.w / 2, 0.03]]
  else if (p.s === 'leaf') o = p.r2 === 2 ? [[-w / 2, -d * 0.2], [0, -d / 2], [w / 2, -d * 0.2], [w * 0.4, d * 0.2], [0, d / 2], [-w * 0.4, d * 0.2]] : cloud(w, d, p.r2 === 1)
  else o = rounded(w, d, p.s === 'soft' ? Math.min(p.r ?? 0.05, 0.08) : (p.r ?? 0))
  return o.map((q) => add([p.x, p.y], rotate(q, p.rot ?? 0)))
}
const topOf = (p: Part) => (p.s === 'ext' ? p.z + p.h : p.s === 'side' ? p.z + Math.max(...p.pts!.map((q) => q[1])) : p.z + p.h)

export const colourOf = (m: string, main?: string, alt?: string) => (m === 'main' ? main! : m === 'alt' ? alt! : m[0] === '#' ? m : (MATS[m] ?? MATS.metal)[0])

const symbols = new Map<string, Line[]>()
/** Plan symbol of an element in its own space, worked out from its 3D parts. Things hung above head height are drawn dashed. */
export function itemSymbol(i: Pick<Item, 'key' | 'w' | 'd' | 'h' | 'z' | 'main' | 'alt'>, mode: Mode): Line[] {
  const el = elOf(i.key), high = i.z >= 1.35, main = i.main ?? el.main, alt = i.alt ?? el.alt, id = [i.key, i.w, i.d, i.h, high, mode, mode === 'line' ? '' : main + alt].join('|'); const s = symbols.get(id); if (s) return s
  const roof = el.group === 'Roofs' || el.key === 'beam', parts = roof ? [{ s: 'box', w: i.w, d: i.d, h: i.h, x: 0, y: 0, z: 0, m: 'main' } as Part] : el.parts(i.w, i.d, i.h)
  const seen = parts.map((p) => ({ p, f: footprint(p), top: topOf(p) })).sort((a, b) => a.top - b.top), boxes = seen.map((q) => bounds(q.f)), out: Line[] = []
  seen.forEach((q, k) => {
    const b = boxes[k]; if (Math.max(b.w, b.h) < 0.02) return
    for (let j = k + 1; j < seen.length; j++) { const o = seen[j].p; if ((o.s === 'box' || o.s === 'soft') && !(o.rot ?? 0) && !o.roll && MATS[o.m]?.[3] === undefined && boxes[j].x0 <= b.x0 + 0.003 && boxes[j].y0 <= b.y0 + 0.003 && boxes[j].x1 >= b.x1 - 0.003 && boxes[j].y1 >= b.y1 - 0.003) return }   // fully covered from above
    const clear = MATS[q.p.m]?.[3] !== undefined && MATS[q.p.m][3]! < 0.9
    out.push({ pts: q.f, closed: true, dash: high, fill: high || clear ? undefined : mode === 'line' ? '#ffffff' : colourOf(q.p.m, main, alt), thin: true })
  })
  symbols.set(id, out); return out
}
export const placeLine = (l: Line, x: number, y: number, rot: number, mirror = false): Line => ({ ...l, pts: l.pts.map((p) => add([x, y], rotate(mirror ? [-p[0], p[1]] : p, rot))) })

const arc = (c: P, r: number, a0: number, a1: number): P[] => Array.from({ length: 15 }, (_, i) => { const a = ((a0 + ((a1 - a0) * i) / 14) * Math.PI) / 180; return [c[0] + Math.cos(a) * r, c[1] + Math.sin(a) * r] })
/** Drawing convention for a door or window, in the wall's own space. The first outline blanks out the wall. */
export function openingSymbol(o: Opening, t: number): Line[] {
  const T = opOf(o.key), w = o.w, h = t / 2, out: Line[] = [{ pts: [[-w / 2, -h - 0.006], [w / 2, -h - 0.006], [w / 2, h + 0.006], [-w / 2, h + 0.006]], closed: true, fill: '#ffffff', thin: true }], L = (...pts: P[]) => out.push({ pts, closed: false, thin: true })
  const jamb = () => { for (const i of [-1, 1]) out.push({ pts: [[(i * w) / 2, -h], [(i * w) / 2, h]], closed: false }) }
  if (T.kind === 'gap' || o.key === 'hatch') { out[0].fill = undefined; for (const y of [-h, h]) out.push({ pts: [[-w / 2, y], [w / 2, y]], closed: false, dash: true, thin: true }); out.unshift({ pts: out[0].pts, closed: true, fill: '#ffffff', thin: true }); jamb(); return out }
  if (T.kind === 'window') {
    if (o.key === 'windowbay') { const y = -h - 0.55, s = w * 0.3; out.push({ pts: [[-w / 2, -h], [-s, y], [s, y], [w / 2, -h]], closed: false }, { pts: [[-w / 2 + 0.06, -h], [-s + 0.03, y + 0.07], [s - 0.03, y + 0.07], [w / 2 - 0.06, -h]], closed: false, thin: true }) }
    else { L([-w / 2, -h], [w / 2, -h]); L([-w / 2, h], [w / 2, h]); L([-w / 2, -0.02], [w / 2, -0.02]); L([-w / 2, 0.02], [w / 2, 0.02]) }
    jamb(); return out
  }
  jamb(); const n = swings(o.key)
  if (n) { const lw = w / n; for (let i = 0; i < n; i++) { const hx = (i ? 1 : -1) * (w / 2), d = i ? -1 : 1; out.push({ pts: [[hx, h], [hx + d * 0.04, h], [hx + d * 0.04, h + lw], [hx, h + lw]], closed: true, fill: '#ffffff', thin: true }); out.push({ pts: arc([hx, h], lw, i ? 180 : 0, 90), closed: false, thin: true }) } }
  else if (o.key === 'doorsliding') { out.push({ pts: [[-w / 2, -0.05], [0.04, -0.05], [0.04, -0.01], [-w / 2, -0.01]], closed: true, thin: true }, { pts: [[-0.04, 0.01], [w / 2, 0.01], [w / 2, 0.05], [-0.04, 0.05]], closed: true, thin: true }) }
  else if (o.key === 'doorpocket' || o.key === 'doorbarn') { const y = o.key === 'doorbarn' ? h + 0.05 : 0; out.push({ pts: [[-w / 2, y - 0.02], [w / 2, y - 0.02], [w / 2, y + 0.02], [-w / 2, y + 0.02]], closed: true, thin: true }, { pts: [[w / 2, y], [w * 1.45, y]], closed: false, dash: true, thin: true }) }
  else if (o.key === 'doorbifold') { const m = Math.max(2, Math.round(w / 0.75)); out.push({ pts: Array.from({ length: m + 1 }, (_, i) => [-w / 2 + (i * w) / m, i % 2 ? h + 0.25 : h]), closed: false, thin: true }) }
  else if (o.key === 'doorrevolving') { const r = w / 2 - 0.05; out.push({ pts: ell(r * 2, r * 2), closed: true, thin: true }); for (let i = 0; i < 2; i++) { const a = ((i * 90 + 30) * Math.PI) / 180; L([-Math.cos(a) * r, -Math.sin(a) * r], [Math.cos(a) * r, Math.sin(a) * r]) } }
  else { out.push({ pts: [[-w / 2, 0], [w / 2, 0]], closed: false, dash: true }) }
  return out
}
export function placeOpening(o: Opening, w: Wall, lines: Line[]): Line[] {
  const f = openingFrame(o, w); return lines.map((l) => ({ ...l, pts: l.pts.map((p) => add(f.c, rotate([o.mirror ? -p[0] : p[0], o.flip ? -p[1] : p[1]], f.rot))) }))
}

// ---------- measurements and labels ----------
export function fmt(v: number, units: Units) {
  if (units === 'm') return v.toFixed(2)
  const inch = Math.round(v / 0.0254), ft = Math.floor(inch / 12); return `${ft}'-${inch - ft * 12}"`
}
export const fmtArea = (v: number, units: Units) => (units === 'm' ? `${v.toFixed(1)} m²` : `${Math.round(v * 10.7639)} sq ft`)

export interface DimLine { a: P; b: P; pa: P; pb: P; text: string; at: P; rot: number }
export function dimLine(a: P, b: P, off: number, units: Units): DimLine {
  const u = unit(sub(b, a)), n = normal(u), pa = add(a, n, off), pb = add(b, n, off); let rot = (Math.atan2(u[1], u[0]) * 180) / Math.PI; if (rot > 90.5 || rot <= -89.5) rot += 180
  const m: P = [(pa[0] + pb[0]) / 2, (pa[1] + pb[1]) / 2]; return { a, b, pa, pb, text: fmt(dist(a, b), units), at: m, rot }
}
/** Outside dimensions of the building: a run of wall and opening positions on every side, then the overall size. */
export function autoDims(level: Level, units: Units): DimLine[] {
  const { outer } = roomsOf(level), out: DimLine[] = []
  for (const o of outer.filter((q) => area(q) > 4)) {
    const b = bounds(o), near = (p: P) => o.some((a, i) => project(p, a, o[(i + 1) % o.length]).d < 0.4 || inside(p, o))
    const walls = level.walls.filter((w) => w.kind !== 'virtual' && near(w.a) && near(w.b)), lines = outlinesOf(level.walls)
    const run = (vertical: boolean, low: boolean) => {
      const k = vertical ? 1 : 0, edge = vertical ? (low ? b.x0 : b.x1) : low ? b.y0 : b.y1, marks = new Set<number>([vertical ? b.y0 : b.x0, vertical ? b.y1 : b.x1].map((v) => Math.round(v * 1000)))
      const reach = Math.max(1.2, (vertical ? b.w : b.h) * 0.3)
      for (const w of walls) { const q = 1 - k, across = Math.abs(w.a[k] - w.b[k]) < 0.02; if (!across) continue; const e = Math.min(Math.abs(w.a[q] - edge), Math.abs(w.b[q] - edge)); if (e < Math.min(reach, 0.6)) marks.add(Math.round(w.a[k] * 1000)) }
      const list = [...marks].sort((p, q) => p - q).map((v) => v / 1000).filter((v, i, l) => i === 0 || i === l.length - 1 || (v - l[0] > 0.3 && l[l.length - 1] - v > 0.3)), g = 0.75, s = low ? -1 : 1
      const pt = (v: number, d: number): P => (vertical ? [edge + s * d, v] : [v, edge + s * d])
      const push = (p: number, q: number, d: number) => { const l = dimLine(pt(p, 0.18), pt(q, 0.18), 0, units), A = pt(p, d), B = pt(q, d); out.push({ ...l, pa: A, pb: B, at: [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2] }) }
      if (list.length > 2) for (let i = 1; i < list.length; i++) push(list[i - 1], list[i], g)
      push(list[0], list[list.length - 1], list.length > 2 ? g + 0.55 : g)
    }
    void lines; run(false, true); run(true, true); run(false, false); run(true, false)
  }
  return out
}

export interface Label { at: P; name: string; size: string; area: string; id: string; scale: number }
export function roomLabels(level: Level, units: Units): Label[] {
  return roomsOf(level).rooms.map((r) => {
    const b = bounds(r.inner), rect = Math.abs(b.w * b.h - area(r.inner)) < 0.04 * b.w * b.h
    return { id: r.id, at: r.label, name: r.tag?.name ?? 'Room', size: rect && r.area > 1 ? `${fmt(b.w, units)} × ${fmt(b.h, units)}` : '', area: fmtArea(r.area, units), scale: Math.min(1, Math.max(0.5, Math.min(b.w / 2.4, Math.sqrt(r.area) / 2.4))) }
  })
}
export const itemOutline = (i: Item) => rectOf(i)
export { holeShape, openingParts }
