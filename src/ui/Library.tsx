import { useState } from 'react'
import { FINISHES, finishTile } from '../model/finishes.ts'
import type { Finish } from '../model/finishes.ts'
import { applyStyle, dressWindows, furnishLevel, STYLES } from '../model/furnish.ts'
import { inside, roomsOf } from '../model/geom.ts'
import { GROUPS, LIBRARY } from '../model/library.ts'
import { OPENINGS } from '../model/openings.ts'
import { fmt } from '../model/plan.ts'
import { edit, editLevel, get, setUI, toast, use } from '../model/store.ts'
import type { Level, Tool } from '../model/types.ts'
import { Icon } from './bits.tsx'
import { Thumb } from './thumbs.tsx'

const TABS: [string, string][] = [['library', 'Elements'], ['openings', 'Openings'], ['finishes', 'Finishes'], ['styles', 'Styles']]
const Card = ({ k, name, size, tool }: { k: string; name: string; size: string; tool: Tool }) => { const on = use((s) => s.ui.tool === tool && s.ui.place === k); return <button type="button" className={`card${on ? ' on' : ''}`} title={`${name}. Click, then click where it goes, or drag it in.`} onPointerDown={(e) => { if (e.button === 0) { if (e.pointerType === 'mouse') pick(k, tool); else e.currentTarget.releasePointerCapture?.(e.pointerId) } }} onClick={() => { if (!on) pick(k, tool); close() }}><Thumb k={k} /><b>{name}</b><small>{size}</small></button> }
const pick = (place: string, tool: Tool) => { setUI({ place, tool, sel: [], ...(get().ui.view === 'walk' ? { view: '3d' as const } : {}) }) }
const close = () => { if (window.innerWidth < 900) setUI({ panel: '' }) }
export const Swatch = ({ f, on, click }: { f: Finish; on: boolean; click: () => void }) => <button type="button" className={`fin${on ? ' on' : ''}`} aria-pressed={on} onClick={click} title={f.name}><span style={{ backgroundImage: `url(${tile(f.key)})` }} /><small>{f.name}</small></button>
const urls = new Map<string, string>(); const tile = (k: string) => { let u = urls.get(k); if (!u) urls.set(k, (u = finishTile(k, undefined, 128).toDataURL('image/jpeg', 0.8))); return u }

export default function Library() {
  const panel = use((s) => s.ui.panel), units = use((s) => s.doc!.units), paint = use((s) => s.ui.paint), tool = use((s) => s.ui.tool), zone = use((s) => s.ui.zone), [q, setQ] = useState(''), [group, setGroup] = useState(''), size = (w: number, d: number) => `${fmt(w, units)} × ${fmt(d, units)}`
  const words = q.toLowerCase().split(/\s+/).filter(Boolean), hits = LIBRARY.filter((e) => words.every((w) => `${e.name} ${e.group} ${e.tags}`.toLowerCase().includes(w))), list = words.length ? hits : LIBRARY.filter((e) => e.group === group), ops = OPENINGS.filter((o) => words.every((w) => `${o.name} ${o.kind}`.toLowerCase().includes(w)))
  const style = (k: string) => { const s = STYLES.find((v) => v.key === k)!; edit((d) => ({ ...d, levels: d.levels.map((l) => applyStyle(l, s)) })); toast(`${s.name} style applied to every floor.`) }
  return <aside className="lib" aria-label="Library"><nav className="tabs">{TABS.map(([k, n]) => <button type="button" key={k} aria-pressed={panel === k} className={panel === k ? 'on' : ''} onClick={() => setUI({ panel: k })}>{n}</button>)}<button type="button" className="ib shut" aria-label="Close panel" onClick={() => setUI({ panel: '' })}><Icon n="close" /></button></nav>
    {(panel === 'library' || panel === 'openings') && <label className="find"><Icon n="search" size={16} /><input type="search" value={q} placeholder={panel === 'library' ? `Search ${LIBRARY.length} elements` : 'Search doors and windows'} aria-label="Search the library" onChange={(e) => setQ(e.target.value)} /></label>}
    <div className="scroll">
      {panel === 'library' && (words.length || group ? <>{!words.length && <button type="button" className="back" onClick={() => setGroup('')}><Icon n="undo" size={15} />{group}</button>}<div className="cards">{list.map((e) => <Card key={e.key} k={e.key} name={e.name} size={size(e.w, e.d)} tool="item" />)}</div>{!list.length && <p className="empty">Nothing matches "{q}". Try a plainer word, such as chair, plant or light. For anything else, use Block from the Structure group and size it to suit.</p>}</> : <div className="groups">{GROUPS.map((g) => { const e = LIBRARY.filter((v) => v.group === g); return <button type="button" key={g} onClick={() => setGroup(g)}><Thumb k={e[Math.min(1, e.length - 1)].key} /><b>{g}</b><small>{e.length}</small></button> })}</div>)}
      {panel === 'openings' && (['door', 'gap', 'window'] as const).map((k) => { const l = ops.filter((o) => o.kind === k); return l.length > 0 && <section key={k}><h3>{{ door: 'Doors', gap: 'Openings', window: 'Windows and glazing' }[k]}</h3><div className="cards">{l.map((o) => <Card key={o.key} k={o.key} name={o.name} size={size(o.w, o.h)} tool="opening" />)}</div></section> })}
      {panel === 'openings' && <section><h3>Curtains and blinds</h3><p className="tip">Select a window to choose its curtains or blinds, or dress every bare window on this floor.</p><button type="button" className="btn" onClick={() => editLevel(dressWindows)}><Icon n="wand" size={16} />Dress all windows</button></section>}
      {panel === 'finishes' && <><p className="tip">Pick a finish, then click floors or wall faces in either view. Hold Shift to cover every wall in a room.</p>{([['both', 'Floors and walls'], ['floor', 'Floors'], ['wall', 'Walls'], ['ground', 'Outdoors']] as const).map(([g, n]) => <section key={g}><h3>{n}</h3><div className="fins">{FINISHES.filter((f) => f.group === g).map((f) => <Swatch key={f.key} f={f} on={(tool === 'paint' && paint === f.key) || (tool === 'zone' && zone === f.key)} click={() => (tool === 'zone' ? setUI({ zone: f.key }) : (setUI({ paint: f.key, tool: 'paint', sel: [] }), close()))} />)}</div></section>)}</>}
      {panel === 'styles' && <><p className="tip">One click recolours furniture, curtains, plain walls and living-area floors on every floor.</p><div className="styles">{STYLES.map((s) => <button type="button" key={s.key} onClick={() => style(s.key)}><span>{[s.wall, s.soft, s.soft2, s.wood, s.curtain].map((c, i) => <i key={i} style={{ background: c }} />)}</span><b>{s.name}</b></button>)}</div>
        <section><h3>Furnish for me</h3><p className="tip">Fills empty named rooms with a sensible layout for what they are. Rooms that already have furniture are left alone.</p><button type="button" className="btn" onClick={() => { const n = get().doc!.levels.find((l) => l.id === get().ui.level)?.items.length ?? 0; editLevel(furnishEmpty); const m = get().doc!.levels.find((l) => l.id === get().ui.level)?.items.length ?? 0; toast(m > n ? `Added ${m - n} pieces.` : 'No empty named rooms here. Select a room and set what it is first.') }}><Icon n="wand" size={16} />Furnish empty rooms</button></section></>}
    </div></aside>
}
function furnishEmpty(l: Level): Level { const full = roomsOf(l).rooms.filter((r) => l.items.some((i) => inside([i.x, i.y], r.poly))).map((r) => r.id), n = furnishLevel({ ...l, rooms: l.rooms.filter((r) => !full.includes(r.id)) }); return n.items.length === l.items.length ? l : { ...l, items: n.items } }
