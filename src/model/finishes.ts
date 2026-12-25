/** Surface finishes. `size` is the real width in metres of one repeat of the pattern, `price` an indicative USD rate per square metre laid. */
export interface Finish { key: string; name: string; group: 'floor' | 'wall' | 'both' | 'ground'; color: string; size: number; rough: number; price: number; draw?: (c: CanvasRenderingContext2D, s: number, r: () => number, color: string) => void }

export const rng = (seed: number) => () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
/** Lightens (k > 0) or darkens (k < 0) a hex colour. */
export function shade(hex: string, k: number) { const n = parseInt(hex.slice(1), 16), f = (v: number) => Math.round(k > 0 ? v + (255 - v) * k : v * (1 + k)); return `rgb(${f(n >> 16)},${f((n >> 8) & 255)},${f(n & 255)})` }

type Draw = NonNullable<Finish['draw']>
const speckle = (n: number, k: number, max = 2.2): Draw => (c, s, r, col) => { for (let i = 0; i < n; i++) { c.fillStyle = shade(col, (r() - 0.5) * k); const w = r() * max + 0.4; c.fillRect(r() * s, r() * s, w, w) } }
const grain = (c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: () => number, col: string, along: boolean, k = 0.26) => {
  c.save(); c.beginPath(); c.rect(x, y, w, h); c.clip(); c.fillStyle = shade(col, (r() - 0.5) * k); c.fillRect(x, y, w, h)
  for (let i = 0; i < (along ? h : w) / 1.6; i++) { c.strokeStyle = shade(col, -0.08 - r() * 0.2); c.globalAlpha = 0.18 + r() * 0.3; c.lineWidth = 0.4 + r() * 1.1; const p = r() * (along ? h : w), b = (r() - 0.5) * 7; c.beginPath(); if (along) { c.moveTo(x, y + p); c.bezierCurveTo(x + w * 0.3, y + p + b, x + w * 0.7, y + p - b, x + w, y + p) } else { c.moveTo(x + p, y); c.bezierCurveTo(x + p + b, y + h * 0.3, x + p - b, y + h * 0.7, x + p, y + h) } c.stroke() }
  c.restore()
}
const planks = (rows: number, joint = 0.35): Draw => (c, s, r, col) => { const h = s / rows; for (let i = 0; i < rows; i++) { const o = ((i * 0.37) % 1) * s; for (const x of [o - s, o]) grain(c, x, i * h, s, h, r, col, true); c.fillStyle = shade(col, -joint * 1.4); c.fillRect(0, i * h, s, 1.4); c.fillRect(o, i * h, 1.6, h) } }
const tiles = (nx: number, ny: number, joint: string, vary = 0.05, bond = false): Draw => (c, s, r, col) => { c.fillStyle = joint; c.fillRect(0, 0, s, s); const w = s / nx, h = s / ny, g = Math.max(1.6, s / 260); for (let j = 0; j < ny; j++) for (let i = bond && j % 2 ? -1 : 0; i < nx; i++) { const x = i * w + (bond && j % 2 ? w / 2 : 0), f = shade(col, (r() - 0.5) * vary * 2); for (const q of x < 0 ? [x, x + s] : [x]) { c.fillStyle = f; c.fillRect(q + g / 2, j * h + g / 2, w - g, h - g) } } }
const veins = (tint: string, n = 9): Draw => (c, s, r, col) => { speckle(900, 0.05, 6)(c, s, r, col); for (let i = 0; i < n; i++) { let x = r() * s, y = r() * s; const a0 = 0.7 + r() * 0.5; for (let k = 0; k < 60; k++) { const a = a0 + (r() - 0.5) * 1.6, X = x + Math.cos(a) * 14, Y = y + Math.sin(a) * 14; c.strokeStyle = tint; c.globalAlpha = 0.08 + r() * 0.24; c.lineWidth = r() * 2.6; for (const [dx, dy] of [[0, 0], [s, 0], [0, s], [-s, 0], [0, -s]]) { c.beginPath(); c.moveTo(x + dx, y + dy); c.lineTo(X + dx, Y + dy); c.stroke() } x = (X + s) % s; y = (Y + s) % s } } c.globalAlpha = 1 }
const herring: Draw = (c, s, r, col) => { const w = s / 8; c.fillStyle = shade(col, -0.5); c.fillRect(0, 0, s, s); for (let j = -2; j < 10; j++) for (let i = -2; i < 4; i++) { const x = i * w * 4 + (j % 4) * w, y = j * w; grain(c, x, y, w * 2 - 1.2, w - 1.2, r, col, true); grain(c, x + w * 2, y - w + 0, w - 1.2, w * 2 - 1.2, r, col, false) } }
const blades = (n: number): Draw => (c, s, r, col) => { for (let i = 0; i < n; i++) { c.strokeStyle = shade(col, (r() - 0.55) * 0.5); c.globalAlpha = 0.55; c.lineWidth = 1 + r(); const x = r() * s, y = r() * s; c.beginPath(); c.moveTo(x, y); c.lineTo(x + (r() - 0.5) * 9, y - 5 - r() * 9); c.stroke() } c.globalAlpha = 1 }
const flags: Draw = (c, s, r, col) => { c.fillStyle = shade(col, -0.45); c.fillRect(0, 0, s, s); const n = 4, w = s / n; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { if (r() < 0.3 && i < n - 1) { c.fillStyle = shade(col, (r() - 0.5) * 0.24); c.fillRect(i * w + 3, j * w + 3, w * 2 - 6, w - 6); i++ } else { c.fillStyle = shade(col, (r() - 0.5) * 0.24); c.fillRect(i * w + 3, j * w + 3, w - 6, w - 6) } } speckle(1800, 0.2)(c, s, r, col) }

export const FINISHES: Finish[] = [
  { key: 'oak', name: 'Oak planks', group: 'both', color: '#c9a273', size: 1.6, rough: 0.55, price: 48, draw: planks(8) },
  { key: 'walnut', name: 'Walnut planks', group: 'both', color: '#7a5236', size: 1.6, rough: 0.5, price: 72, draw: planks(8) },
  { key: 'ash', name: 'Pale ash planks', group: 'both', color: '#ddcbb0', size: 1.6, rough: 0.6, price: 52, draw: planks(8, 0.22) },
  { key: 'herringbone', name: 'Herringbone oak', group: 'floor', color: '#bf9364', size: 1.2, rough: 0.5, price: 85, draw: herring },
  { key: 'vitrified', name: 'Vitrified tile 600', group: 'both', color: '#e9e5dc', size: 1.2, rough: 0.18, price: 18, draw: (c, s, r, k) => { tiles(2, 2, '#c9c4b8', 0.015)(c, s, r, k); c.globalAlpha = 0.5; speckle(900, 0.05, 5)(c, s, r, k); c.globalAlpha = 1 } },
  { key: 'greytile', name: 'Grey tile 600', group: 'both', color: '#a9abab', size: 1.2, rough: 0.35, price: 20, draw: tiles(2, 2, '#85878a', 0.04) },
  { key: 'marble', name: 'White marble', group: 'both', color: '#eeecea', size: 2.4, rough: 0.12, price: 95, draw: (c, s, r, k) => { veins('#8d9097', 11)(c, s, r, k); c.strokeStyle = '#cfcdca'; c.strokeRect(0, 0, s, s) } },
  { key: 'blackmarble', name: 'Black marble', group: 'both', color: '#26262a', size: 2.4, rough: 0.12, price: 120, draw: veins('#cfc6b4', 8) },
  { key: 'granite', name: 'Granite', group: 'both', color: '#6f6c6b', size: 1.0, rough: 0.25, price: 55, draw: speckle(9000, 1.0, 2.6) },
  { key: 'terrazzo', name: 'Terrazzo', group: 'both', color: '#e6e0d5', size: 1.0, rough: 0.3, price: 60, draw: (c, s, r) => { for (let i = 0; i < 700; i++) { c.fillStyle = ['#b86f52', '#6f7f78', '#d3a24c', '#8b8580', '#454a50'][Math.floor(r() * 5)]; const x = r() * s, y = r() * s, q = 2 + r() * 7; c.beginPath(); for (let k = 0; k < 5; k++) { const a = (k / 5) * 6.28 + r(); c.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q) } c.fill() } } },
  { key: 'mosaic', name: 'Mosaic tile', group: 'both', color: '#7fa6a8', size: 0.6, rough: 0.3, price: 42, draw: tiles(12, 12, '#dfe5e4', 0.18) },
  { key: 'subway', name: 'Subway tile', group: 'wall', color: '#f1f0ec', size: 0.6, rough: 0.15, price: 30, draw: tiles(3, 6, '#c3c1ba', 0.02, true) },
  { key: 'checker', name: 'Checkerboard', group: 'floor', color: '#f0ede6', size: 0.8, rough: 0.25, price: 28, draw: (c, s) => { c.fillStyle = '#2b2b2d'; c.fillRect(0, 0, s / 2, s / 2); c.fillRect(s / 2, s / 2, s / 2, s / 2) } },
  { key: 'terracotta', name: 'Terracotta', group: 'both', color: '#b8694a', size: 1.2, rough: 0.75, price: 24, draw: tiles(4, 4, '#8f5a44', 0.14) },
  { key: 'concrete', name: 'Polished concrete', group: 'both', color: '#a8a7a3', size: 2.5, rough: 0.45, price: 32, draw: (c, s, r, k) => { for (let i = 0; i < 260; i++) { const x = r() * s, y = r() * s, q = 20 + r() * 80, g = c.createRadialGradient(x, y, 0, x, y, q); g.addColorStop(0, shade(k, (r() - 0.5) * 0.18)); g.addColorStop(1, 'rgba(0,0,0,0)'); c.globalAlpha = 0.25; c.fillStyle = g; c.fillRect(x - q, y - q, q * 2, q * 2) } c.globalAlpha = 1; speckle(1800, 0.14, 1.6)(c, s, r, k) } },
  { key: 'carpet', name: 'Carpet', group: 'floor', color: '#9a948c', size: 0.8, rough: 1, price: 22, draw: speckle(24000, 0.42, 2) },
  { key: 'bluecarpet', name: 'Carpet tile, blue', group: 'floor', color: '#4f6377', size: 1.0, rough: 1, price: 26, draw: (c, s, r, k) => { speckle(22000, 0.4, 2)(c, s, r, k); c.fillStyle = 'rgba(0,0,0,.10)'; c.fillRect(0, 0, s / 2, s / 2); c.fillRect(s / 2, s / 2, s / 2, s / 2) } },
  { key: 'rubber', name: 'Gym rubber', group: 'floor', color: '#2f3134', size: 1.0, rough: 0.9, price: 34, draw: (c, s, r, k) => { speckle(5000, 0.7, 2)(c, s, r, k); for (let i = 0; i < 500; i++) { c.fillStyle = '#6f8fa8'; c.fillRect(r() * s, r() * s, 2.4, 2.4) } } },
  { key: 'epoxy', name: 'Epoxy floor', group: 'floor', color: '#b9bec2', size: 3, rough: 0.2, price: 25 },
  { key: 'paint', name: 'Paint', group: 'wall', color: '#f2efe8', size: 1, rough: 0.92, price: 4 },
  { key: 'brick', name: 'Red brick', group: 'wall', color: '#a4553c', size: 0.92, rough: 0.9, price: 40, draw: tiles(4, 12, '#c8bfb2', 0.2, true) },
  { key: 'whitebrick', name: 'White brick', group: 'wall', color: '#eceae4', size: 0.92, rough: 0.85, price: 42, draw: tiles(4, 12, '#cfcbc2', 0.05, true) },
  { key: 'stone', name: 'Stone cladding', group: 'both', color: '#8f887c', size: 1.4, rough: 0.9, price: 70, draw: flags },
  { key: 'slats', name: 'Timber slats', group: 'wall', color: '#a8794d', size: 0.6, rough: 0.6, price: 90, draw: (c, s, r, k) => { c.fillStyle = '#1f1914'; c.fillRect(0, 0, s, s); for (let i = 0; i < 12; i++) grain(c, (i * s) / 12 + 5, 0, s / 12 - 11, s, r, k, false) } },
  { key: 'panel', name: 'Wall panelling', group: 'wall', color: '#dcd8cd', size: 1.0, rough: 0.7, price: 38, draw: (c, s, _r, k) => { for (const [o, q] of [[0.08, -0.16], [0.1, 0.35]]) { c.strokeStyle = shade(k, q); c.lineWidth = 5; c.strokeRect(s * o, s * o, s * (1 - 2 * o), s * (1 - 2 * o)) } } },
  { key: 'stripes', name: 'Striped wallpaper', group: 'wall', color: '#e7e0d2', size: 0.5, rough: 0.9, price: 16, draw: (c, s, _r, k) => { c.fillStyle = shade(k, -0.12); for (let i = 0; i < 4; i++) c.fillRect((i * s) / 4, 0, s / 8, s) } },
  { key: 'leafpaper', name: 'Botanical wallpaper', group: 'wall', color: '#e9ece1', size: 1.0, rough: 0.9, price: 22, draw: (c, s, r) => { for (let i = 0; i < 46; i++) { const x = r() * s, y = r() * s, a = r() * 6.28; c.strokeStyle = c.fillStyle = ['#7f9a78', '#a5b796', '#5e7d62'][i % 3]; c.lineWidth = 1.6; c.save(); c.translate(x, y); c.rotate(a); c.beginPath(); c.moveTo(0, 0); c.lineTo(70, 0); c.stroke(); for (let k = 0; k < 6; k++) for (const q of [-1, 1]) { c.beginPath(); c.ellipse(12 + k * 10, q * 9, 9, 3.6, q * 0.8, 0, 7); c.fill() } c.restore() } } },
  { key: 'plaster', name: 'Textured plaster', group: 'wall', color: '#d9cdb9', size: 1.6, rough: 0.95, price: 14, draw: speckle(9000, 0.16, 5) },
  { key: 'metalpanel', name: 'Metal panel', group: 'wall', color: '#8b9196', size: 1.2, rough: 0.4, price: 65, draw: (c, s, _r, k) => { for (let i = 0; i < 4; i++) { c.fillStyle = shade(k, -0.35); c.fillRect((i * s) / 4, 0, 3, s) } } },
  { key: 'grass', name: 'Lawn', group: 'ground', color: '#647f45', size: 2.2, rough: 1, price: 6, draw: blades(16000) },
  { key: 'deck', name: 'Timber deck', group: 'ground', color: '#9c6f48', size: 1.2, rough: 0.75, price: 58, draw: planks(8, 0.6) },
  { key: 'paving', name: 'Paving slabs', group: 'ground', color: '#b9b4a9', size: 1.8, rough: 0.9, price: 30, draw: flags },
  { key: 'pavers', name: 'Block paving', group: 'ground', color: '#a08372', size: 0.8, rough: 0.9, price: 26, draw: tiles(4, 8, '#6f6259', 0.2, true) },
  { key: 'asphalt', name: 'Asphalt', group: 'ground', color: '#54565a', size: 1.5, rough: 1, price: 14, draw: speckle(16000, 0.5, 2.2) },
  { key: 'gravel', name: 'Gravel', group: 'ground', color: '#c2b8a5', size: 1.0, rough: 1, price: 9, draw: speckle(9000, 0.6, 7) },
  { key: 'soil', name: 'Planting bed', group: 'ground', color: '#5c4636', size: 1.0, rough: 1, price: 5, draw: speckle(9000, 0.6, 5) },
  { key: 'sand', name: 'Sand', group: 'ground', color: '#dfcda4', size: 1.2, rough: 1, price: 7, draw: speckle(14000, 0.16, 2) },
  { key: 'water', name: 'Water', group: 'ground', color: '#4aa3b5', size: 2.0, rough: 0.05, price: 110, draw: (c, s, r) => { for (let i = 0; i < 130; i++) { c.strokeStyle = 'rgba(255,255,255,.22)'; c.lineWidth = 1 + r() * 2; const x = r() * s, y = r() * s; c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo(x + 25, y + 14 * (r() - 0.5), x + 50, y); c.stroke() } } },
]
export const FINISH = Object.fromEntries(FINISHES.map((f) => [f.key, f])) as Record<string, Finish>
export const finishOf = (key: string) => FINISH[key] ?? FINISH.paint

const tileCache = new Map<string, HTMLCanvasElement>()
/** One seamless tile of a finish, shared by the 3D textures and the plan's fill patterns. */
export function finishTile(key: string, color?: string, size = 512) {
  const f = finishOf(key), col = color ?? f.color, id = `${f.key}|${col}|${size}`; let cv = tileCache.get(id); if (cv) return cv
  cv = document.createElement('canvas'); cv.width = cv.height = size; const c = cv.getContext('2d')!; c.fillStyle = col; c.fillRect(0, 0, size, size); f.draw?.(c, size, rng(f.key.length * 97 + f.key.charCodeAt(0)), col); tileCache.set(id, cv); return cv
}
