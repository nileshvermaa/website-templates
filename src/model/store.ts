import { useSyncExternalStore } from 'react'
import { mm, uid } from './types.ts'
import type { Doc, Item, Level, Opening, P, Sel, Tool, View, Wall } from './types.ts'
import { elOf } from './library.ts'
import { opOf } from './openings.ts'

export interface UI {
  tool: Tool; place: string; view: View; level: string; sel: Sel[]; grid: number; snap: boolean; ortho: boolean; guides: boolean
  wallT: number; wallKind: Wall['kind']; paint: string; zone: string; toast: string; panel: string
  show: { grid: boolean; dims: boolean; labels: boolean; items: boolean; colour: boolean; below: boolean; escape: boolean; underlay: boolean; roof: boolean; allLevels: boolean; shadows: boolean; ceiling: boolean }
  walls3d: 'auto' | 'full' | 'low'; hour: number; month: number; section: number; camera: string; quality: 'high' | 'fast'
}
interface State { doc: Doc | null; ui: UI; past: Doc[]; future: Doc[] }

export const newLevel = (name: string, height = 3): Level => ({ id: uid(), name, height, walls: [], openings: [], rooms: [], items: [], zones: [], dims: [], notes: [] })
export const newDoc = (name: string): Doc => ({ v: 1, id: uid(), name, client: '', units: 'm', currency: 'INR', north: 0, lat: 13, ground: 'grass', brand: '#e0654f', levels: [newLevel('Ground floor')], rates: {} })

let state: State = {
  doc: null, past: [], future: [],
  ui: { tool: 'select', place: 'sofa3', view: 'split', level: '', sel: [], grid: 0.1, snap: true, ortho: true, guides: true, wallT: 0.12, wallKind: 'solid', paint: 'paint', zone: 'deck', toast: '', panel: 'library', walls3d: 'auto', hour: 15, month: 3, section: 1, camera: '', quality: 'high',
    show: { grid: true, dims: true, labels: true, items: true, colour: true, below: false, escape: false, underlay: true, roof: true, allLevels: false, shadows: true, ceiling: true } },
}
const subs = new Set<() => void>()
const emit = () => subs.forEach((f) => f())
const subscribe = (f: () => void) => { subs.add(f); return () => { subs.delete(f) } }
export const get = () => state
/** The selector must return something already held in the store, not a new object. */
export const use = <T,>(pick: (s: State) => T) => useSyncExternalStore(subscribe, () => pick(state))
export const listen = subscribe

export const setUI = (p: Partial<UI>) => { state = { ...state, ui: { ...state.ui, ...p } }; emit() }
export const setShow = (p: Partial<UI['show']>) => setUI({ show: { ...state.ui.show, ...p } })
/** The pointer position changes far too often to live with the rest of the state. */
let cursor: P | null = null; const eyes = new Set<() => void>()
export const setCursor = (p: P | null) => { cursor = p; eyes.forEach((f) => f()) }
export const useCursor = () => useSyncExternalStore((f) => { eyes.add(f); return () => { eyes.delete(f) } }, () => cursor)
let toastTimer = 0
export const toast = (text: string) => { setUI({ toast: text }); clearTimeout(toastTimer); toastTimer = window.setTimeout(() => setUI({ toast: '' }), 3600) }

let lastTag = '', tagTime = 0
/** Changes the drawing. Changes that share a tag, such as one drag, become a single undo step. */
export function edit(f: (d: Doc) => Doc, tag = '') {
  const doc = state.doc; if (!doc) return; const next = f(doc); if (next === doc) return
  const merge = !!tag && tag === lastTag && (!tag.startsWith('~') || Date.now() - tagTime < 900); lastTag = tag; tagTime = Date.now()
  state = { ...state, doc: next, past: merge ? state.past : [...state.past.slice(-199), doc], future: [] }; emit(); save()
}
export const endTag = () => { lastTag = '' }
export function undo() { const p = state.past.at(-1); if (!p || !state.doc) return; lastTag = ''; state = { ...state, doc: p, past: state.past.slice(0, -1), future: [state.doc, ...state.future] }; fix(); emit(); save() }
export function redo() { const n = state.future[0]; if (!n || !state.doc) return; lastTag = ''; state = { ...state, doc: n, past: [...state.past, state.doc], future: state.future.slice(1) }; fix(); emit(); save() }
function fix() { const d = state.doc!; if (!d.levels.some((l) => l.id === state.ui.level)) state.ui = { ...state.ui, level: d.levels[0].id }; const l = d.levels.find((q) => q.id === state.ui.level)!; state.ui = { ...state.ui, sel: state.ui.sel.filter((s) => exists(l, s)) } }
const listOf = (l: Level, k: Sel['kind']) => ({ item: l.items, wall: l.walls, opening: l.openings, room: l.rooms, zone: l.zones, dim: l.dims, note: l.notes })[k] as { id: string }[]
const exists = (l: Level, s: Sel) => s.kind === 'room' || listOf(l, s.kind).some((q) => q.id === s.id)

export function openDoc(doc: Doc, view: View = window.innerWidth < 900 ? '3d' : 'split') { lastTag = ''; state = { doc, past: [], future: [], ui: { ...state.ui, panel: window.innerWidth < 1180 ? '' : state.ui.panel, level: doc.levels[0].id, sel: [], tool: 'select', view, section: 1, show: { ...state.ui.show, allLevels: doc.levels.length > 1, escape: false, below: false } } }; emit(); save() }
export function closeDoc() { flush(); state = { ...state, doc: null, past: [], future: [], ui: { ...state.ui, sel: [] } }; emit() }

export const activeLevel = (s: State = state) => s.doc?.levels.find((l) => l.id === s.ui.level) ?? s.doc?.levels[0]
export const editLevel = (f: (l: Level) => Level, tag = '', id = state.ui.level) => edit((d) => { let hit = false; const levels = d.levels.map((l) => { if (l.id !== id) return l; const n = f(l); hit ||= n !== l; return n }); return hit ? { ...d, levels } : d }, tag)
const patchIn = <T extends { id: string }>(list: T[], id: string, p: Partial<T>) => list.map((q) => (q.id === id ? { ...q, ...p } : q))
export const patchItem = (id: string, p: Partial<Item>, tag = '') => editLevel((l) => ({ ...l, items: patchIn(l.items, id, p) }), tag)
export const patchWall = (id: string, p: Partial<Wall>, tag = '') => editLevel((l) => ({ ...l, walls: patchIn(l.walls, id, p) }), tag)
export const patchOpening = (id: string, p: Partial<Opening>, tag = '') => editLevel((l) => ({ ...l, openings: patchIn(l.openings, id, p) }), tag)

export const makeItem = (key: string, x: number, y: number, rot = 0, p: Partial<Item> = {}): Item => { const e = elOf(key); return { id: uid(), key, x: mm(x), y: mm(y), rot, w: e.w, d: e.d, h: e.h, z: e.z, ...p } }
export const makeWall = (a: P, b: P, t = 0.12, p: Partial<Wall> = {}): Wall => ({ id: uid(), a: [mm(a[0]), mm(a[1])], b: [mm(b[0]), mm(b[1])], t, kind: 'solid', left: 'paint', right: 'paint', ...p })
export const makeOpening = (key: string, wall: string, at: number, p: Partial<Opening> = {}): Opening => { const t = opOf(key); return { id: uid(), wall, at: mm(at), key, w: t.w, h: t.h, sill: t.sill, open: t.kind === 'door' && !['garage', 'shutter'].includes(key) ? 0.75 : 0, ...p } }

export function removeSelection() {
  const { sel } = state.ui; if (!sel.length) return; const ids = new Set(sel.map((s) => s.id))
  editLevel((l) => ({ ...l, items: l.items.filter((q) => !ids.has(q.id) || q.lock), walls: l.walls.filter((q) => !ids.has(q.id)), openings: l.openings.filter((q) => !ids.has(q.id) && !ids.has(q.wall)), rooms: l.rooms.filter((q) => !ids.has(q.id)), zones: l.zones.filter((q) => !ids.has(q.id)), dims: l.dims.filter((q) => !ids.has(q.id)), notes: l.notes.filter((q) => !ids.has(q.id)) }))
  setUI({ sel: [] })
}
let clip: Pick<Level, 'items' | 'walls' | 'openings' | 'zones' | 'notes'> | null = null
export function copySelection() {
  const l = activeLevel(), ids = new Set(state.ui.sel.map((s) => s.id)); if (!l || !ids.size) return false
  const pick = <T extends { id: string }>(q: T[]) => q.filter((x) => ids.has(x.id)); clip = { items: pick(l.items), walls: pick(l.walls), openings: l.openings.filter((o) => ids.has(o.id) || ids.has(o.wall)), zones: pick(l.zones), notes: pick(l.notes) }; return true
}
/** Pastes a copy, by default a little to the side. Doors and windows travel with their walls; copied alone they land further along the same wall. */
export function pasteSelection(dx = 0.4, dy = 0.4) {
  const c = clip, level = activeLevel(); if (!c || !level) return; const map = new Map<string, string>(), id = (o: string) => { const n = uid(); map.set(o, n); return n }, mv = (p: P): P => [mm(p[0] + dx), mm(p[1] + dy)]
  const walls = c.walls.map((w) => ({ ...w, id: id(w.id), a: mv(w.a), b: mv(w.b) })), items = c.items.map((i) => ({ ...i, id: id(i.id), x: mm(i.x + dx), y: mm(i.y + dy), lock: false })), zones = c.zones.map((z) => ({ ...z, id: id(z.id), pts: z.pts.map(mv) })), notes = c.notes.map((n) => ({ ...n, id: id(n.id), at: mv(n.at) }))
  const openings = c.openings.filter((o) => map.has(o.wall) || level.walls.some((w) => w.id === o.wall)).map((o) => ({ ...o, id: id(o.id), wall: map.get(o.wall) ?? o.wall, at: map.has(o.wall) ? o.at : mm(o.at + o.w + 0.2) }))
  editLevel((l) => ({ ...l, walls: [...l.walls, ...walls], items: [...l.items, ...items], openings: [...l.openings, ...openings], zones: [...l.zones, ...zones], notes: [...l.notes, ...notes] }))
  setUI({ tool: 'select', sel: [...walls.map((w): Sel => ({ kind: 'wall', id: w.id })), ...items.map((i): Sel => ({ kind: 'item', id: i.id })), ...zones.map((z): Sel => ({ kind: 'zone', id: z.id })), ...(walls.length ? [] : openings.map((o): Sel => ({ kind: 'opening', id: o.id }))), ...notes.map((n): Sel => ({ kind: 'note', id: n.id }))] })
}
export const duplicateSelection = () => { if (copySelection()) pasteSelection() }

// ---------- saved projects, kept in this browser ----------
const KEY = 'plot-studio:', INDEX = KEY + 'index'
export interface Saved { id: string; name: string; at: number; levels: number }
export const savedList = (): Saved[] => { try { const v = JSON.parse(localStorage.getItem(INDEX) ?? '[]'); return Array.isArray(v) ? v : [] } catch { return [] } }
let timer = 0, warned = false
function save() { clearTimeout(timer); timer = window.setTimeout(flush, 500) }
export function flush() {
  clearTimeout(timer); const d = state.doc; if (!d) return
  try { localStorage.setItem(KEY + d.id, JSON.stringify(d)); localStorage.setItem(INDEX, JSON.stringify([{ id: d.id, name: d.name, at: Date.now(), levels: d.levels.length }, ...savedList().filter((s) => s.id !== d.id)])); warned = false }
  catch { if (!warned) { warned = true; toast('This browser is out of storage, so the project is not being saved. Use Export > Project file to keep it.') } }
}
export function loadSaved(id: string) { try { return parseDoc(localStorage.getItem(KEY + id) ?? '') } catch { return null } }
export function deleteSaved(id: string) { localStorage.removeItem(KEY + id); localStorage.setItem(INDEX, JSON.stringify(savedList().filter((s) => s.id !== id))); emit() }

/** Reads a project from a file or link. Anything malformed is refused rather than half loaded. */
export function parseDoc(text: string): Doc {
  const d = JSON.parse(text) as Doc, num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v), pt = (p: unknown) => Array.isArray(p) && p.length === 2 && p.every(num), str = (v: unknown): v is string => typeof v === 'string', col = (v: unknown) => v === undefined || (str(v) && /^#[0-9a-f]{6}$/i.test(v))
  const ok = d?.v === 1 && str(d.id) && str(d.name) && num(d.north) && col(d.brand) && Array.isArray(d.levels) && d.levels.length > 0 && d.levels.length <= 200 && d.levels.every((l) => str(l.id) && str(l.name) && num(l.height)
    && [l.walls, l.openings, l.rooms, l.items, l.zones, l.dims, l.notes].every(Array.isArray)
    && l.walls.every((w) => str(w.id) && pt(w.a) && pt(w.b) && num(w.t) && col(w.leftColor) && col(w.rightColor)) && l.openings.every((o) => str(o.id) && str(o.wall) && str(o.key) && [o.at, o.w, o.h, o.sill, o.open].every(num) && col(o.color) && (!o.dress || col(o.dress.color)))
    && l.items.every((i) => str(i.id) && str(i.key) && [i.x, i.y, i.rot, i.w, i.d, i.h, i.z].every(num) && col(i.main) && col(i.alt)) && l.rooms.every((r) => str(r.id) && pt(r.at) && str(r.name)) && l.zones.every((z) => str(z.id) && Array.isArray(z.pts) && z.pts.every(pt) && num(z.z) && num(z.height)) && l.dims.every((q) => pt(q.a) && pt(q.b) && num(q.off)) && l.notes.every((n) => pt(n.at) && str(n.text)) && (!l.underlay || (str(l.underlay.src) && l.underlay.src.startsWith('data:image/'))))
  if (!ok) throw new Error('Not a Plot Studio project'); return { ...newDoc(d.name), ...d, rates: d.rates ?? {} }
}
