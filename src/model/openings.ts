import type { Dressing, Opening, P } from './types.ts'
import type { Part } from './library.ts'

export interface OpeningType { key: string; name: string; kind: 'door' | 'window' | 'gap'; w: number; h: number; sill: number; price: number; arch?: 'arch' | 'round'; color: string }
const D = (key: string, name: string, w: number, h: number, price: number, color = '#8a6544', x: Partial<OpeningType> = {}): OpeningType => ({ key, name, kind: 'door', w, h, sill: 0, price, color, ...x })
const N = (key: string, name: string, w: number, h: number, sill: number, price: number, color = '#f1f0ec', x: Partial<OpeningType> = {}): OpeningType => ({ key, name, kind: 'window', w, h, sill, price, color, ...x })
export const OPENINGS: OpeningType[] = [
  D('door', 'Single door', 0.9, 2.1, 260), D('doorentry', 'Entrance door', 1.05, 2.25, 780, '#5d3b26'), D('doordouble', 'Double door', 1.6, 2.2, 560), D('doorglass', 'Glazed door', 0.95, 2.2, 480, '#2b2c2e'), D('doorfrench', 'French doors', 1.6, 2.2, 920, '#f1f0ec'),
  D('doorsliding', 'Sliding glass doors', 2.4, 2.3, 1500, '#2b2c2e'), D('doorpocket', 'Pocket door', 0.9, 2.1, 420), D('doorbarn', 'Barn door', 1.0, 2.15, 460, '#7a5236'), D('doorbifold', 'Bifold doors', 3.0, 2.3, 2600, '#2b2c2e'), D('doorfire', 'Fire exit door', 1.0, 2.1, 640, '#a8483c'),
  D('doorrevolving', 'Revolving door', 2.2, 2.4, 9800, '#2b2c2e'), D('shutter', 'Roller shutter', 3.0, 2.8, 1400, '#a9aeb2'), D('garage', 'Garage door', 2.8, 2.3, 1300, '#e4e2dc'),
  { ...D('gap', 'Plain opening', 1.2, 2.2, 0), kind: 'gap' }, { ...D('gaparch', 'Arched opening', 1.2, 2.3, 180), kind: 'gap', arch: 'arch' },
  N('window', 'Casement window', 1.2, 1.2, 0.9, 240), N('windowdouble', 'Double casement', 1.8, 1.3, 0.85, 340), N('windowsliding', 'Sliding window', 1.8, 1.2, 0.9, 310, '#4a4d50'), N('windowpicture', 'Picture window', 2.4, 1.6, 0.6, 620, '#2b2c2e'), N('windowawning', 'Awning window', 0.6, 0.6, 1.5, 140), N('windowlouvre', 'Louvre window', 0.6, 0.6, 1.5, 110),
  N('windowfull', 'Full-height window', 1.8, 2.3, 0.05, 860, '#2b2c2e'), N('windowarch', 'Arched window', 1.2, 1.7, 0.7, 560, '#f1f0ec', { arch: 'arch' }), N('windowround', 'Round window', 0.8, 0.8, 1.3, 380, '#f1f0ec', { arch: 'round' }), N('windowbay', 'Bay window', 2.4, 1.6, 0.5, 1800), N('storefront', 'Shopfront glazing', 3.0, 2.6, 0.1, 1700, '#2b2c2e'), N('hatch', 'Serving hatch', 1.4, 1.1, 1.0, 180, '#8a6544'),
]
export const OP = Object.fromEntries(OPENINGS.map((o) => [o.key, o])) as Record<string, OpeningType>
export const opOf = (key: string) => OP[key] ?? OP.door
export const DRESSINGS: [Dressing['kind'], string][] = [['none', 'None'], ['curtain', 'Curtains'], ['sheer', 'Sheer curtains'], ['roman', 'Roman blind'], ['roller', 'Roller blind'], ['venetian', 'Venetian blind'], ['shutters', 'Shutters']]
export const swings = (key: string) => ['door', 'doorentry', 'doorglass', 'doorfire'].includes(key) ? 1 : ['doordouble', 'doorfrench'].includes(key) ? 2 : 0

const box = (w: number, d: number, h: number, x: number, y: number, z: number, m: string, o: Partial<Part> = {}): Part => ({ s: 'box', w, d, h, x, y, z, m, ...o })
const cyl = (r: number, h: number, x: number, y: number, z: number, m: string, o: Partial<Part> = {}): Part => ({ s: 'cyl', w: r * 2, d: r * 2, h, x, y, z, m, ...o })

/** Outline of the hole in the wall face, measured from the opening's centre and the floor. */
export function holeShape(o: Opening): P[] {
  const a = opOf(o.key).arch, w = o.w / 2, z0 = o.sill, z1 = o.sill + o.h
  if (a === 'round') return Array.from({ length: 32 }, (_, i) => [Math.cos((i / 32) * 6.2832) * w, z0 + o.h / 2 + (Math.sin((i / 32) * 6.2832) * o.h) / 2])
  if (a === 'arch') { const r = Math.min(w, o.h * 0.6); return [[-w, z0], [w, z0], ...Array.from({ length: 17 }, (_, i): P => { const t = (i / 16) * Math.PI; return [Math.cos(t) * w, z1 - r + Math.sin(t) * r] })] }
  return [[-w, z0], [w, z0], [w, z1], [-w, z1]]
}

/** Leaf hinged at x=hx, swung by `deg` towards +y. Everything on it turns together. */
function leafOf(parts: Part[], hx: number, dir: number, deg: number, y0: number): Part[] {
  const a = (deg * Math.PI) / 180 * dir, C = Math.cos(a), S = Math.sin(a)
  return parts.map((p) => ({ ...p, x: hx + p.x * C - p.y * S, y: y0 + p.x * S + p.y * C, rot: (p.rot ?? 0) + deg * dir }))
}

/** 3D parts of a door or window in the wall's own space: x along the wall, y through it, z up. Inside is +y. */
export function openingParts(o: Opening, t: number): Part[] {
  const T = opOf(o.key), { w, h, sill: z } = o, out: Part[] = [], f = 0.06, c = 'main'
  if (T.kind === 'gap') return out
  if (T.kind === 'door') {
    if (!['doorsliding', 'doorbifold', 'shutter', 'garage', 'doorrevolving'].includes(o.key)) out.push(...[-1, 1].map((i) => box(0.05, t + 0.03, h, i * (w / 2 - 0.025), 0, 0, c)), box(w, t + 0.03, 0.05, 0, 0, h - 0.05, c), ...[-1, 1].flatMap((s) => [...[-1, 1].map((i) => box(0.07, 0.015, h + 0.06, i * (w / 2 + 0.03), s * (t / 2 + 0.008), 0, c)), box(w + 0.13, 0.015, 0.07, 0, s * (t / 2 + 0.008), h, c)]))
    const n = swings(o.key), glazed = ['doorglass', 'doorfrench'].includes(o.key)
    if (n) {
      const lw = (w - 0.1) / n
      for (let i = 0; i < n; i++) {
        const dir = i ? -1 : 1, X = (q: number) => dir * q, L: Part[] = glazed ? [box(lw, 0.012, h - 0.3, X(lw / 2), 0, 0.12, 'glass'), ...[0.04, lw - 0.04].map((q) => box(0.08, 0.045, h - 0.055, X(q), 0, 0, c)), box(lw, 0.045, 0.12, X(lw / 2), 0, 0, c), box(lw, 0.045, 0.1, X(lw / 2), 0, h - 0.155, c), ...(o.key === 'doorfrench' ? [1, 2, 3].map((k) => box(lw, 0.03, 0.025, X(lw / 2), 0, 0.12 + (k * (h - 0.3)) / 4, c)) : [])]
          : [box(lw - 0.004, 0.042, h - 0.055, X(lw / 2), 0, 0, c, { r: 0.002 }), ...(o.key === 'doorfire' ? [box(lw * 0.7, 0.06, 0.05, X(lw / 2), 0.05, 1.0, 'metal'), box(lw * 0.3, 0.05, 0.4, X(lw / 2), 0, 1.4, 'glass')] : [0.22, h * 0.52].flatMap((k, j) => [-1, 1].map((s) => box(lw * 0.62, 0.008, j ? h * 0.36 : h * 0.4 - 0.1, X(lw / 2), s * 0.022, k, c, { r: 0.003 }))))]
        if (o.key !== 'doorfire') L.push(...[-1, 1].flatMap((s) => [cyl(0.026, 0.012, X(lw - 0.07), s * 0.03, 1.0, 'metal', { tilt: 90 }), box(0.11, 0.016, 0.02, X(lw - 0.11), s * 0.062, 1.0, 'metal', { r: 0.006 })]))
        out.push(...leafOf(L, dir * -(w / 2 - 0.05), dir, o.open * 90, t / 2 - 0.022))
      }
    } else if (o.key === 'doorpocket' || o.key === 'doorbarn') { const barn = o.key === 'doorbarn', y = barn ? t / 2 + 0.05 : 0, x = o.open * w * 0.92; out.push(box(w * (barn ? 1.08 : 0.98), 0.04, h - 0.03, x, y, 0.01, c)); if (barn) out.push(box(w * 2.1, 0.02, 0.04, w / 2, t / 2 + 0.05, h + 0.06, 'black'), ...[-0.3, 0.3].flatMap((q) => [box(0.04, 0.012, 0.24, x + q * w, y + 0.026, h - 0.12, 'black'), cyl(0.045, 0.02, x + q * w, y + 0.03, h + 0.07, 'black', { tilt: 90 })]), box(w * 1.25, 0.012, 0.09, x, y + 0.026, h * 0.45, c, { roll: 58 }), ...[0.1, h - 0.25].map((q) => box(w * 1.06, 0.012, 0.1, x, y + 0.026, q, c))); out.push(box(0.025, 0.03, 0.25, x - w * 0.42, y + 0.035, 0.95, 'metal')) }
    else if (o.key === 'doorsliding') { const pw = w / 2 + 0.03; for (let i = 0; i < 2; i++) { const x = i ? w / 4 - o.open * (w / 2 - 0.06) : -w / 4, y = i ? 0.035 : -0.035; out.push(box(pw - 0.04, 0.012, h - 0.1, x, y, 0.05, 'glass'), ...[-1, 1].map((s) => box(0.05, 0.045, h, x + s * (pw / 2 - 0.025), y, 0, c)), box(pw, 0.045, 0.06, x, y, 0, c), box(pw, 0.045, 0.06, x, y, h - 0.06, c)) } out.push(box(0.03, 0.04, 0.5, -0.02 + (1 - o.open) * 0.06, 0.075, 0.8, 'metal'), box(w, t * 0.8, 0.02, 0, 0, 0, 'metal')) }
    else if (o.key === 'doorbifold') { const n4 = Math.max(2, Math.round(w / 0.75)), a = o.open * 80, pw = w / n4, s = Math.cos((a * Math.PI) / 180); for (let i = 0; i < n4; i++) { const x = -w / 2 + pw * s * (i + 0.5) + (0.05 * i * o.open) / 2, r = (i % 2 ? -1 : 1) * a, y = (Math.sin((a * Math.PI) / 180) * pw) / 2; out.push(box(pw - 0.1, 0.012, h - 0.14, x, y, 0.07, 'glass', { rot: r })); for (const q of [-1, 1]) { const k = (r * Math.PI) / 180, e = q * (pw / 2 - 0.03); out.push(box(0.055, 0.045, h - 0.02, x + e * Math.cos(k), y + e * Math.sin(k), 0, c, { rot: r })) } out.push(...[0, h - 0.09].map((zz) => box(pw, 0.045, 0.07, x, y, zz, c, { rot: r }))) } out.push(box(w, 0.08, 0.05, 0, 0, h - 0.04, c)) }
    else if (o.key === 'doorrevolving') { const r = w / 2 - 0.05; for (let i = 0; i < 4; i++) { const a = i * 90 + 30 + o.open * 60, k = (a * Math.PI) / 180; out.push(box(r, 0.012, h - 0.25, (Math.cos(k) * r) / 2, (Math.sin(k) * r) / 2, 0.05, 'glass', { rot: a }), box(0.04, 0.05, h - 0.2, Math.cos(k) * (r - 0.03), Math.sin(k) * (r - 0.03), 0, c, { rot: a })) } for (let i = 0; i < 24; i++) { const a = i * 15 + 7.5; if (Math.abs(Math.sin((a * Math.PI) / 180)) > 0.75) continue; const k = (a * Math.PI) / 180; out.push(box(0.02, r * 0.27, h - 0.2, Math.cos(k) * (r + 0.03), Math.sin(k) * (r + 0.03), 0, 'glass', { rot: a })) } out.push(cyl(r + 0.06, 0.2, 0, 0, h - 0.2, c), cyl(0.04, h, 0, 0, 0, c)) }
    else { const n6 = o.key === 'garage' ? 4 : Math.round(h / 0.1), vis = h * (1 - o.open * 0.92); for (let i = 0; i < n6; i++) { const zz = h - vis + (i * h) / n6; if (zz >= h - 0.02) break; out.push(box(w, o.key === 'garage' ? 0.05 : 0.03, Math.min(h / n6, h - zz) - 0.008, 0, 0, zz, c, { r: 0.004 })) } out.push(...[-1, 1].map((i) => box(0.06, 0.1, h, i * (w / 2 - 0.02), 0, 0, 'metal')), box(w + 0.1, 0.3, 0.3, 0, t / 2 + 0.15, h + 0.02, c)) }
    return out
  }
  // windows
  const bay = o.key === 'windowbay', round = T.arch === 'round', bars = o.key === 'window' ? 1 : ['windowdouble', 'windowsliding'].includes(o.key) ? 2 : o.key === 'windowpicture' ? 1 : ['storefront', 'windowfull'].includes(o.key) ? Math.max(1, Math.round(w / 1.1)) : T.arch === 'arch' ? 2 : 1
  if (o.key === 'hatch') return [box(w + 0.1, t + 0.25, 0.04, 0, 0, z - 0.02, c), ...[-1, 1].map((i) => box(0.03, t + 0.01, h, i * (w / 2 - 0.015), 0, z, c))]
  if (bay) {
    const dp = 0.55, y = -t / 2 - dp, sw = w * 0.6, sl = Math.hypot((w - sw) / 2, dp), a = (Math.atan2(dp, (w - sw) / 2) * 180) / Math.PI
    const pane = (l: number, x: number, yy: number, r: number): Part[] => [box(l - 0.05, 0.012, h, x, yy, z, 'glass', { rot: r }), ...[z - 0.03, z + h - 0.05].map((q) => box(l, 0.07, 0.07, x, yy, q, c, { rot: r })), ...[-1, 1].map((i) => { const k = (r * Math.PI) / 180; return box(0.06, 0.07, h, x + i * (l / 2 - 0.02) * Math.cos(k), yy + i * (l / 2 - 0.02) * Math.sin(k), z, c, { rot: r }) })]
    const pts: P[] = [[-w / 2, 0], [-sw / 2, y], [sw / 2, y], [w / 2, 0]]
    out.push(...pane(sw, 0, y, 0), ...pane(sl, -(w + sw) / 4, y / 2 - t / 4, -a), ...pane(sl, (w + sw) / 4, y / 2 - t / 4, a), ...[z - 0.2, z + h].map((q): Part => ({ s: 'ext', pts, w, d: -y, h: 0.18, x: 0, y: 0, z: q, m: c })))
  } else if (round) out.push({ s: 'ring', w: w - 0.05, d: w - 0.05, h: 0.035, x: 0, y: 0, z: z + h / 2, m: c, tilt: 90 }, cyl(w / 2 - 0.03, 0.012, 0, 0, z + h / 2 - 0.006, 'glass', { tilt: 90 }), box(w - 0.08, 0.03, 0.025, 0, 0, z + h / 2 - 0.012, c), box(0.025, 0.03, h - 0.08, 0, 0, z + 0.04, c))
  else {
    const top = T.arch === 'arch' ? Math.min(w / 2, h * 0.6) : 0
    out.push({ s: 'box', w: w - 0.02, d: 0.014, h: h - 0.02 - top, x: 0, y: 0, z: z + 0.01, m: 'glass' }, ...[-1, 1].map((i) => box(f, 0.08, h - top, i * (w / 2 - f / 2), 0, z, c)), box(w, 0.08, f, 0, 0, z, c), box(w, 0.08, f, 0, 0, z + h - f - top, c), ...Array.from({ length: bars - 1 }, (_, i) => box(0.05, 0.075, h - top, -w / 2 + ((i + 1) * w) / bars, 0, z, c)))
    if (top) { const n = 14; for (let i = 0; i < n; i++) { const a = ((i + 0.5) / n) * Math.PI, R = w / 2 - f / 2; out.push(box((Math.PI * R) / n + 0.02, 0.08, f, Math.cos(a) * R, 0, z + h - top + Math.sin(a) * (top - f / 2) - f / 2, c, { roll: 90 - (a * 180) / Math.PI })) } for (const [q, k] of [[0.9, 0.42], [0.72, 0.68], [0.42, 0.9]]) out.push(box(w * q, 0.012, top * 0.3, 0, 0, z + h - top + top * (k - 0.42) - 0.01, 'glass')) }
    if (['window', 'windowdouble', 'windowawning'].includes(o.key)) out.push(box(0.02, 0.05, 0.1, o.key === 'window' ? w / 2 - 0.05 : 0.05, 0.06, z + h * 0.45, 'metal'))
    if (o.key === 'windowlouvre') for (let i = 0; i < Math.round(h / 0.09); i++) out.push(box(w - 0.12, 0.09, 0.008, 0, 0, z + 0.08 + i * 0.09, 'glass', { tilt: 40 }))
  }
  if (!['storefront', 'windowfull'].includes(o.key) && !round) out.push(box(w + 0.12, 0.12, 0.03, 0, t / 2 + 0.03, z - 0.03, 'white'), box(w + 0.08, 0.08, 0.05, 0, -t / 2 - 0.02, z - 0.05, 'stone'))
  return out
}

/** Curtains and blinds, on the inside of the wall. */
export function dressingParts(o: Opening, t: number, ceiling: number): Part[] {
  const d = o.dress; if (!d || d.kind === 'none') return []
  const { w, h, sill: z } = o, y = t / 2 + 0.09, top = Math.min(ceiling - 0.08, z + h + 0.18), c = 'dress', shut = 1 - d.open
  if (d.kind === 'curtain' || d.kind === 'sheer') { const W = w + 0.44, half = Math.max(0.16, (W / 2) * (0.2 + 0.8 * shut)), m = d.kind === 'sheer' ? 'dresssheer' : c, low = z > 0.9 && h < 1 ? z - 0.15 : 0.02; return [cyl(0.013, W + 0.1, 0, y, top - (W + 0.1) / 2, 'black', { roll: 90 }), ...[-1, 1].map((i): Part => ({ s: 'drape', w: half, d: 0.1, h: top - low - 0.02, x: i * (W / 2 - half / 2), y, z: low, m, n: Math.max(4, Math.round((W / 2) * 9)) }))] }
  const drop = Math.max(0.12, (h + 0.12) * shut), Z = z + h + 0.08, yy = t / 2 + 0.035
  if (d.kind === 'roman') { const n = Math.max(1, Math.round(drop / 0.22)); return Array.from({ length: n }, (_, i): Part => ({ s: 'soft', w: w + 0.1, d: 0.035 + (i === n - 1 ? 0.03 * d.open : 0), h: drop / n, x: 0, y: yy, z: Z - ((i + 1) * drop) / n, m: c, r: 0.012 })) }
  if (d.kind === 'roller') return [cyl(0.03, w + 0.1, 0, yy, Z - (w + 0.1) / 2 - 0.02, 'white', { roll: 90 }), box(w + 0.06, 0.006, drop, 0, yy, Z - drop, c), box(w + 0.06, 0.018, 0.02, 0, yy, Z - drop, 'metal')]
  if (d.kind === 'venetian') { const n = Math.round((h + 0.12) / 0.045), g = drop / n; return [box(w + 0.08, 0.05, 0.05, 0, yy + 0.01, Z - 0.02, c), ...Array.from({ length: n }, (_, i) => box(w + 0.05, 0.045, 0.003, 0, yy + 0.01, Z - 0.03 - i * g, c, { tilt: 28 }))] }
  const lw = w / 2, a = d.open * 160
  return [-1, 1].flatMap((i) => leafOf([...[0.03, lw - 0.03].map((q) => box(0.05, 0.03, h, -i * q, 0, z, c)), ...[z, z + h - 0.06].map((q) => box(lw, 0.03, 0.06, (-i * lw) / 2, 0, q, c)), ...Array.from({ length: Math.round((h - 0.12) / 0.06) }, (_, k) => box(lw - 0.08, 0.045, 0.008, (-i * lw) / 2, 0, z + 0.09 + k * 0.06, c, { tilt: 35 }))], i * lw, -i, a, t / 2 + 0.03))
}
