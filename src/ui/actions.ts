import { bounds, rectOf, roomsOf } from '../model/geom.ts'
import { activeLevel, editLevel, get, setUI, toast } from '../model/store.ts'
import type { P, Sel, Tool } from '../model/types.ts'
import { stage } from './stage.ts'

const PLAN_ONLY: Tool[] = ['wall', 'room', 'zone', 'dim', 'note', 'split', 'pan', 'calibrate']
export const small = () => window.innerWidth < 900
export function choose(tool: Tool, place?: string) { const { ui } = get(), p: Partial<typeof ui> = { tool, sel: [] }; if (place) p.place = place; if (tool === 'opening') { if (!small()) p.panel = 'openings'; if (!place && !/^(door|window|gap|store|shutter|garage|hatch)/.test(ui.place)) p.place = 'door' } if ((tool === 'paint' || tool === 'zone') && !small()) p.panel = 'finishes'; if (tool === 'opening' && small() && !place) p.panel = 'openings'; if (tool === 'paint' && small()) p.panel = 'finishes'; if (PLAN_ONLY.includes(tool) && (ui.view === '3d' || ui.view === 'walk')) p.view = small() ? 'plan' : 'split'; setUI(p) }
/** Goes to the floor a remark is about and selects what it is about. */
export function reveal(level: string, sel: Sel[]) { setUI({ level, sel, tool: 'select', ...(get().ui.view === 'walk' ? { view: 'split' as const } : {}) }); const l = activeLevel(), s = sel[0]; if (!l || !s) return; const r = roomsOf(l).rooms.find((q) => q.id === s.id), i = l.items.find((q) => q.id === s.id), p: P | null = r ? r.label : i ? [bounds(rectOf(i)).cx, bounds(rectOf(i)).cy] : null; if (p && !get().ui.show.allLevels) stage.now?.focus(p) }
/** Brings in a plan image, reduced so it still fits in the browser's storage. */
export async function traceImage(f: File) {
  try { const b = await createImageBitmap(f), k = Math.min(1, 1600 / Math.max(b.width, b.height)), c = document.createElement('canvas'); c.width = Math.round(b.width * k); c.height = Math.round(b.height * k); const x = c.getContext('2d')!; x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(b, 0, 0, c.width, c.height); editLevel((l) => ({ ...l, underlay: { src: c.toDataURL('image/jpeg', 0.75), x: 0, y: 0, w: 12, ratio: c.height / c.width, opacity: 0.55 } })); setUI({ tool: 'calibrate', view: 'plan', sel: [] }); toast('Click two points on the image whose real distance you know.') } catch { toast('That file could not be read as an image. Try a PNG or JPG.') }
}
