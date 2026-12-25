import { area, bounds, levelPoints, outlinesOf, roomsOf } from '../model/geom.ts'
import { finishOf } from '../model/finishes.ts'
import { autoDims, dimLine, itemSymbol, openingSymbol, placeLine, placeOpening, roomLabels } from '../model/plan.ts'
import type { DimLine, Line } from '../model/plan.ts'
import type { Level, P, Units } from '../model/types.ts'

export interface PlanOptions { units: Units; dims: boolean; labels: boolean; items: boolean; colour: boolean }
export const pathOf = (pts: P[], closed = true) => 'M' + pts.map((p) => `${p[0].toFixed(3)} ${p[1].toFixed(3)}`).join('L') + (closed ? 'Z' : '')
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)

/** The complete drawing of one level as plain shapes. SVG, PDF and DXF exports all start here. */
export interface Sheet { fills: { pts: P[]; holes: P[][]; fill: string }[]; lines: Line[]; walls: { pts: P[]; fill: string }[]; openings: Line[]; dims: DimLine[]; texts: { at: P; text: string; size: number; rot?: number; bold?: boolean }[]; box: ReturnType<typeof bounds> }
export function sheetOf(level: Level, o: PlanOptions): Sheet {
  const { rooms } = roomsOf(level), s: Sheet = { fills: [], lines: [], walls: [], openings: [], dims: [], texts: [], box: bounds(level.walls.length ? level.walls.flatMap((w) => [w.a, w.b]) : [[0, 0], [10, 8]]) }
  if (o.colour) for (const z of level.zones) s.fills.push({ pts: z.pts, holes: [], fill: finishOf(z.finish).color })
  for (const z of level.zones) s.lines.push({ pts: z.pts, closed: true, thin: true })
  for (const r of [...rooms].sort((a, b) => area(b.poly) - area(a.poly))) s.fills.push({ pts: r.poly, holes: r.holes, fill: o.colour ? finishOf(r.tag?.floor ?? 'vitrified').color : '#ffffff' })
  if (o.items) for (const i of [...level.items].filter((q) => q.key.slice(0, 4) !== 'roof').sort((a, b) => a.z + a.h - b.z - b.h)) for (const l of itemSymbol(i, o.colour ? 'colour' : 'line')) s.lines.push(placeLine(l, i.x, i.y, i.rot, i.mirror))
  const out = outlinesOf(level.walls); for (const w of level.walls) { const q = out.get(w.id); if (q) s.walls.push({ pts: q.poly, fill: { solid: '#2b2824', low: '#8d867b', glass: '#cfe3e6', railing: '#ffffff', virtual: '' }[w.kind] }) }
  for (const p of level.openings) { const w = level.walls.find((q) => q.id === p.wall); if (w) s.openings.push(...placeOpening(p, w, openingSymbol(p, w.t))) }
  if (o.dims) s.dims = [...autoDims(level, o.units), ...level.dims.map((d) => dimLine(d.a, d.b, d.off, o.units))]
  if (o.labels) for (const l of roomLabels(level, o.units)) { const z = 0.2 * l.scale; s.texts.push({ at: [l.at[0], l.at[1] - z * 0.6], text: l.name, size: z * 1.1, bold: true }, { at: [l.at[0], l.at[1] + z * 0.6], text: l.size || l.area, size: z * 0.85 }); if (l.size) s.texts.push({ at: [l.at[0], l.at[1] + z * 1.65], text: l.area, size: z * 0.85 }) }
  for (const n of level.notes) s.texts.push({ at: n.at, text: n.text, size: n.size })
  const pts = [...levelPoints(level), ...s.dims.flatMap((d) => [d.pa, d.pb])]; if (pts.length) s.box = bounds(pts); return s
}
export function planSvg(level: Level, o: PlanOptions, margin = 0.6): string {
  const s = sheetOf(level, o), b = s.box, INK = '#2b2824', ln = (l: Line) => `<path d="${pathOf(l.pts, l.closed)}" fill="${l.fill ?? 'none'}" stroke="${INK}" stroke-width="${l.thin ? 0.012 : 0.025}"${l.dash ? ' stroke-dasharray=".08 .06"' : ''}/>`
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${b.x0 - margin} ${b.y0 - margin} ${b.w + margin * 2} ${b.h + margin * 2}" font-family="Space Grotesk, Arial, sans-serif" stroke-linejoin="round">` +
    s.fills.map((f) => `<path d="${[f.pts, ...f.holes].map((p) => pathOf(p)).join('')}" fill="${f.fill}" fill-rule="evenodd"/>`).join('') + s.lines.map(ln).join('') +
    s.walls.map((w) => `<path d="${pathOf(w.pts)}" fill="${w.fill}" stroke="${INK}" stroke-width=".015"/>`).join('') + s.openings.map(ln).join('') +
    s.dims.map((d) => `<path d="${pathOf([d.a, d.pa, d.pb, d.b], false)}" fill="none" stroke="#8a8174" stroke-width=".012"/><text x="0" y="-.05" transform="translate(${d.at[0]} ${d.at[1]}) rotate(${d.rot})" font-size=".19" text-anchor="middle" fill="${INK}">${esc(d.text)}</text>`).join('') +
    s.texts.map((t) => `<text x="${t.at[0]}" y="${t.at[1]}" font-size="${t.size}" text-anchor="middle" dominant-baseline="middle" fill="${INK}"${t.bold ? ' font-weight="700"' : ''} stroke="#fff" stroke-width="${t.size * 0.22}" paint-order="stroke">${esc(t.text)}</text>`).join('') + '</svg>'
}
