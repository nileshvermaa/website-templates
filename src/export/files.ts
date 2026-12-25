import { dist } from '../model/geom.ts'
import { planSvg, sheetOf } from './svg.ts'
import type { PlanOptions, Sheet } from './svg.ts'
import { fmtArea } from '../model/plan.ts'
import { money, takeOff } from '../model/quantities.ts'
import { parseDoc } from '../model/store.ts'
import type { Doc, Level, P } from '../model/types.ts'

export const slug = (s: string) => s.trim().toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '') || 'plan'
export function download(data: Blob | string, name: string, type = 'text/plain') { const url = typeof data === 'string' && data.startsWith('data:') ? data : URL.createObjectURL(typeof data === 'string' ? new Blob([data], { type }) : data), a = document.createElement('a'); a.href = url; a.download = name; document.body.append(a); a.click(); a.remove(); if (url.startsWith('blob:')) setTimeout(() => URL.revokeObjectURL(url), 20000) }

export async function planPng(l: Level, o: PlanOptions, width = 3200): Promise<Blob> {
  const s = planSvg(l, o), [, , w, h] = s.match(/viewBox="([^"]+)"/)![1].split(' ').map(Number), k = Math.min(width / w, 8000 / h), img = new Image(), url = URL.createObjectURL(new Blob([s.replace('<svg ', `<svg width="${w * k}" height="${h * k}" `)], { type: 'image/svg+xml' }))
  try { img.src = url; await img.decode(); const c = document.createElement('canvas'); c.width = Math.round(w * k); c.height = Math.round(h * k); const x = c.getContext('2d')!; x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(img, 0, 0); return await new Promise((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error('No image'))), 'image/png')) } finally { URL.revokeObjectURL(url) }
}

/** R12 DXF in millimetres, one layer per kind of line, with y turned up the way CAD expects. */
export function planDxf(l: Level, o: PlanOptions): string {
  const s = sheetOf(l, { ...o, colour: false }), out: (string | number)[] = [], n = (v: number) => (v * 1000).toFixed(2), poly = (pts: P[], closed: boolean, layer: string) => { out.push(0, 'POLYLINE', 8, layer, 66, 1, 70, closed ? 1 : 0); for (const p of pts) out.push(0, 'VERTEX', 8, layer, 10, n(p[0]), 20, n(-p[1])); out.push(0, 'SEQEND') }, text = (at: P, t: string, size: number, rot: number, layer: string) => out.push(0, 'TEXT', 8, layer, 10, n(at[0]), 20, n(-at[1]), 11, n(at[0]), 21, n(-at[1]), 40, n(size), 1, t.replace(/[\r\n]+/g, ' ').replace(/m²/g, 'm2').replace(/×/g, 'x').replace(/[^\x20-\x7e]/g, (c) => `\\U+${c.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0')}`), 50, -rot, 72, 1, 73, 2)
  const layers: [string, number][] = [['WALLS', 7], ['OPENINGS', 5], ['FURNITURE', 8], ['DIMENSIONS', 1], ['TEXT', 3]]
  out.push(0, 'SECTION', 2, 'HEADER', 9, '$ACADVER', 1, 'AC1009', 9, '$INSUNITS', 70, 4, 0, 'ENDSEC', 0, 'SECTION', 2, 'TABLES', 0, 'TABLE', 2, 'LAYER', 70, layers.length); for (const [k, c] of layers) out.push(0, 'LAYER', 2, k, 70, 0, 62, c, 6, 'CONTINUOUS'); out.push(0, 'ENDTAB', 0, 'ENDSEC', 0, 'SECTION', 2, 'ENTITIES')
  for (const w of s.walls) if (w.fill) poly(w.pts, true, 'WALLS'); for (const q of s.openings) poly(q.pts, q.closed, 'OPENINGS'); for (const q of s.lines) poly(q.pts, q.closed, 'FURNITURE')
  for (const d of s.dims) { poly([d.a, d.pa, d.pb, d.b], false, 'DIMENSIONS'); text(d.at, d.text, 0.15, d.rot, 'DIMENSIONS') } for (const t of s.texts) text(t.at, t.text, t.size, t.rot ?? 0, 'TEXT')
  out.push(0, 'ENDSEC', 0, 'EOF'); return out.join('\r\n')
}

const PAPER = { A4: [297, 210], A3: [420, 297], A2: [594, 420], A1: [841, 594] } as const
export type Paper = keyof typeof PAPER
const SCALES = [20, 25, 50, 75, 100, 125, 150, 200, 250, 300, 400, 500, 750, 1000, 2000]
/** Drawing sheets at a true scale, one floor to a page, followed by the schedules. */
export async function planPdf(d: Doc, o: PlanOptions & { paper: Paper; scale: number; schedules: boolean; picture?: string }): Promise<{ blob: Blob; scale: number }> {
  const { jsPDF } = await import('jspdf'), [W, H] = PAPER[o.paper], pdf = new jsPDF({ orientation: 'landscape', unit: 'mm', format: [W, H] }), M = 10, T = 26, sheets = d.levels.map((l) => ({ l, s: sheetOf(l, o) })), today = new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
  const fits = (k: number) => sheets.every(({ s }) => ((s.box.w + 0.6) * 1000) / k <= W - 2 * M - 4 && ((s.box.h + 0.6) * 1000) / k <= H - 2 * M - T - 4), scale = o.scale && fits(o.scale) ? o.scale : (SCALES.find(fits) ?? 5000)
  const plain = (t: string) => t.replace(/₹/g, 'Rs ').replace(/[^\x20-\xff]/g, (c) => ({ '’': "'", '‘': "'", '“': '"', '”': '"', '–': '-', '—': '-', '€': 'EUR ' })[c] ?? '?'), txt = (t: string, x: number, y: number, size: number, more: { bold?: boolean; align?: 'left' | 'center' | 'right'; angle?: number; grey?: boolean; halo?: boolean } = {}) => { pdf.setFont('helvetica', more.bold ? 'bold' : 'normal'); pdf.setFontSize(size); pdf.setTextColor(more.grey ? '#766e61' : '#201d18'); if (more.halo) { pdf.setDrawColor('#ffffff'); pdf.setLineWidth(size * 0.09); pdf.text(plain(t), x, y, { align: more.align, angle: more.angle, renderingMode: 'stroke' }) } pdf.text(plain(t), x, y, { align: more.align, angle: more.angle }) }
  let page = 0
  const frame = (title: string, sub: string) => { if (page) pdf.addPage([W, H], 'landscape'); page++; pdf.setDrawColor('#201d18'); pdf.setLineWidth(0.5); pdf.rect(M, M, W - 2 * M, H - 2 * M); const y = H - M - T; pdf.line(M, y, W - M, y); pdf.setLineWidth(0.2); for (const x of [W - M - 70, W - M - 140]) if (x > M + 60) pdf.line(x, y, x, H - M); txt(d.name, M + 5, y + 10, 15, { bold: true }); txt(d.client ? `For ${d.client}` : 'Concept design, not for construction', M + 5, y + 17, 9, { grey: true }); txt(title, W - M - 135, y + 10, 12, { bold: true }); txt(sub, W - M - 135, y + 17, 9, { grey: true }); txt(`Sheet A-${String(page).padStart(2, '0')}`, W - M - 65, y + 10, 12, { bold: true }); txt(`${today}  ·  ${o.paper}`, W - M - 65, y + 17, 9, { grey: true }); txt('Plot Studio', W - M - 65, y + 22, 7, { grey: true }) }
  const draw = (s: Sheet) => {
    const k = 1000 / scale, ox = W / 2 - s.box.cx * k, oy = M + (H - 2 * M - T) / 2 - s.box.cy * k, X = (p: P): P => [ox + p[0] * k, oy + p[1] * k]
    const path = (pts: P[], closed: boolean, fill?: string, stroke?: string, w = 0.12, holes: P[][] = []) => { const op = fill && stroke ? 'DF' : fill ? 'F' : 'S'; if (fill) pdf.setFillColor(fill); if (stroke) { pdf.setDrawColor(stroke); pdf.setLineWidth(w) } const cmds = [pts, ...holes].flatMap((q) => [...q.map((p, i) => ({ op: i ? 'l' : 'm', c: X(p) as number[] })), ...(closed ? [{ op: 'h', c: [] as number[] }] : [])]); pdf.path(cmds as never); if (op === 'DF') { if (holes.length) pdf.fillStrokeEvenOdd(); else pdf.fillStroke() } else if (op === 'F') { if (holes.length) pdf.fillEvenOdd(); else pdf.fill() } else pdf.stroke() }
    for (const f of s.fills) path(f.pts, true, f.fill, undefined, 0, f.holes); for (const l of s.lines) { if (l.dash) pdf.setLineDashPattern([1, 0.8], 0); path(l.pts, l.closed, l.fill, '#6a6258', 0.09); if (l.dash) pdf.setLineDashPattern([], 0) }
    for (const w of s.walls) if (w.fill) path(w.pts, true, w.fill, '#201d18', 0.15); for (const l of s.openings) { if (l.dash) pdf.setLineDashPattern([1, 0.8], 0); path(l.pts, l.closed, l.fill, '#201d18', l.thin ? 0.12 : 0.25); if (l.dash) pdf.setLineDashPattern([], 0) }
    for (const q of s.dims) { path([q.a, q.pa], false, undefined, '#a39a8b', 0.08); path([q.b, q.pb], false, undefined, '#a39a8b', 0.08); path([q.pa, q.pb], false, undefined, '#6a6258', 0.12); if (dist(q.pa, q.pb) * k > 5) { const [x, y] = X(q.at), r = (q.rot * Math.PI) / 180; txt(q.text, x + Math.sin(r) * 0.8, y - Math.cos(r) * 0.8, 6, { align: 'center', angle: -q.rot }) } }
    for (const t of s.texts) { const [x, y] = X(t.at); txt(t.text, x, y + 0.9, Math.max(4.5, Math.min(9, t.size * k * 2.4)), { align: 'center', bold: t.bold, halo: true }) }
    const bar = [1, 2, 5, 10, 20, 50].find((v) => v * k > 25) ?? 50, bx = M + 6, by = H - M - T - 6; pdf.setDrawColor('#201d18'); pdf.setLineWidth(0.2); for (let i = 0; i < 4; i++) { pdf.setFillColor(i % 2 ? '#ffffff' : '#201d18'); pdf.rect(bx + (i * bar * k) / 4, by, (bar * k) / 4, 1.6, 'FD') } txt('0', bx, by - 1, 6); txt(`${bar} m`, bx + bar * k, by - 1, 6, { align: 'center' })
    const a = (d.north * Math.PI) / 180, nx = W - M - 12, ny = M + 13, R = (x: number, y: number): [number, number] => [nx + x * Math.cos(a) - y * Math.sin(a), ny + x * Math.sin(a) + y * Math.cos(a)]; pdf.setFillColor('#201d18'); pdf.triangle(...R(0, -7), ...R(2.6, 4), ...R(0, 2.2), 'F'); pdf.triangle(...R(0, -7), ...R(-2.6, 4), ...R(0, 2.2), 'S'); const N = R(0, -9); txt('N', N[0], N[1] + 1, 7, { align: 'center', bold: true })
  }
  if (o.picture) { frame('Cover view', `${d.levels.length} ${d.levels.length === 1 ? 'floor' : 'floors'}`); const p = pdf.getImageProperties(o.picture), w = W - 2 * M - 8, h = H - 2 * M - T - 8, k = Math.min(w / p.width, h / p.height); pdf.addImage(o.picture, 'JPEG', W / 2 - (p.width * k) / 2, M + 4 + h / 2 - (p.height * k) / 2, p.width * k, p.height * k) }
  for (const { l, s } of sheets) { frame(l.name, `Floor plan  ·  Scale 1:${scale}`); draw(s) }
  if (o.schedules) {
    const t = takeOff(d), top = M + 10, end = H - M - T - 6
    const table = (title: string, head: string[], rows: string[][], cols: number[]) => { let y = Infinity; const w = W - 2 * M - 12, line = (r: string[], at: number, bold: boolean) => { let x = M + 6; r.forEach((c, i) => { const cw = cols[i] * w; pdf.setFont('helvetica', bold ? 'bold' : 'normal'); pdf.setFontSize(8); txt((pdf.splitTextToSize(plain(c), cw - 3) as string[])[0] ?? '', i > 1 && /^[\d.,\s$€₹%]*/.test(c) && i >= r.length - 2 ? x + cw - 3 : x, at, 8, { bold, align: i >= r.length - 2 && i > 1 ? 'right' : 'left' }); x += cw }) }; for (const r of rows) { if (y > end) { frame(title, 'Schedule'); y = top; txt(title, M + 6, y, 13, { bold: true }); y += 9; line(head, y, true); pdf.setLineWidth(0.3); pdf.line(M + 6, y + 2, W - M - 6, y + 2); y += 7 } line(r, y, false); y += 5.6 } }
    table('Room schedule', ['Floor', 'Room', 'Floor finish', 'Seats', 'Perimeter', 'Area'], t.rooms.map((r) => [r.level, r.name, r.floor, String(r.seats || ''), `${r.perimeter.toFixed(1)} m`, fmtArea(r.area, d.units)]), [0.18, 0.26, 0.24, 0.08, 0.12, 0.12])
    table('Doors and windows', ['Mark', 'Type', 'Width', 'Height', 'Sill', 'Number'], t.openings.map((q) => [q.mark, q.name, q.w.toFixed(2), q.h.toFixed(2), q.sill.toFixed(2), String(q.n)]), [0.1, 0.4, 0.13, 0.13, 0.12, 0.12])
    table('Quantities and budget', ['Group', 'Item', 'Quantity', 'Rate', 'Total'], [...[...t.rows].sort((a, b) => a.group.localeCompare(b.group) || b.total - a.total).map((r) => [r.group, r.name, `${r.unit === 'no.' ? r.qty : r.qty.toFixed(1)} ${r.unit}`, money(r.rate, d.currency), money(r.total, d.currency)]), ['', 'Indicative total. Confirm rates before relying on it.', '', '', money(t.total, d.currency)]], [0.22, 0.38, 0.14, 0.12, 0.14])
  }
  return { blob: pdf.output('blob'), scale }
}

export function schedulesCsv(d: Doc) { const t = takeOff(d), q = (v: string | number) => { const s = String(v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : /^[=+\-@]/.test(s) && typeof v === 'string' ? `'${s}` : s }, rows: (string | number)[][] = [['Rooms'], ['Floor', 'Room', 'Floor finish', 'Area m2', 'Perimeter m', 'Seats'], ...t.rooms.map((r) => [r.level, r.name, r.floor, r.area.toFixed(2), r.perimeter.toFixed(2), r.seats]), [], ['Doors and windows'], ['Mark', 'Type', 'Width m', 'Height m', 'Sill m', 'Number'], ...t.openings.map((o) => [o.mark, o.name, o.w, o.h, o.sill, o.n]), [], ['Quantities'], ['Group', 'Item', 'Quantity', 'Unit', `Rate (${d.currency})`, `Total (${d.currency})`], ...t.rows.map((r) => [r.group, r.name, r.qty.toFixed(2), r.unit, num(r.rate, d), num(r.total, d)]), ['', 'Total', '', '', '', num(t.total, d)]]; return '\ufeff' + rows.map((r) => r.map(q).join(',')).join('\r\n') }
const num = (v: number, d: Doc) => Number(money(v, d.currency).replace(/[^\d.-]/g, ''))

// ---------- links ----------
const pipe = async (b: Uint8Array<ArrayBuffer>, s: CompressionStream | DecompressionStream) => new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(s)).arrayBuffer())
/** The whole project packed into a link. Nothing is uploaded; the drawing travels in the address itself. */
export async function shareLink(d: Doc): Promise<string> {
  const lean = { ...d, levels: d.levels.map((l) => ({ ...l, underlay: undefined })) }, b = await pipe(new TextEncoder().encode(JSON.stringify(lean)), new CompressionStream('deflate-raw')); let s = ''; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192)); return `${location.origin}${location.pathname}#p=${btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')}`
}
export async function readLink(hash: string): Promise<Doc | null> {
  const m = hash.match(/^#p=([\w-]+)$/); if (!m) return null; const s = atob(m[1].replace(/-/g, '+').replace(/_/g, '/')), r = new Response(new Blob([Uint8Array.from(s, (c) => c.charCodeAt(0))]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).body!.getReader(), parts: Uint8Array<ArrayBuffer>[] = []; let n = 0
  for (;;) { const { done, value } = await r.read(); if (done) break; n += value.length; if (n > 3e7) throw new Error('That link is too large'); parts.push(value as Uint8Array<ArrayBuffer>) } return parseDoc(await new Blob(parts).text())
}
