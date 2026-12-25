import { useEffect, useState } from 'react'
import { mirrorSelection, moveSelection, rotateSelection, selectAll } from '../model/commands.ts'
import { checkLevel } from '../model/checks.ts'
import { fmt } from '../model/plan.ts'
import { activeLevel, closeDoc, copySelection, duplicateSelection, edit, flush, get, patchItem, pasteSelection, redo, removeSelection, setShow, setUI, toast, undo, use, useCursor } from '../model/store.ts'
import type { Tool, View } from '../model/types.ts'
import PlanView from '../view/PlanView.tsx'
import { planApi } from '../view/planTools.ts'
import { choose, small } from './actions.ts'
import { Btn, Icon, Menu, Modal, Num, Seg, Toggle } from './bits.tsx'
import Export from './Export.tsx'
import Inspector from './Inspector.tsx'
import Library from './Library.tsx'
import { Checks, Costs, Floors } from './Panels.tsx'
import Scene3D from './Scene3D.tsx'
import { stage } from './stage.ts'

type Side = 'edit' | 'floors' | 'checks' | 'costs'
const TOOLS: [Tool, string, string, string][] = [['select', 'select', 'Select and move', 'V'], ['pan', 'pan', 'Pan', 'H'], ['wall', 'wall', 'Wall', 'W'], ['room', 'room', 'Room', 'B'], ['opening', 'door', 'Doors and windows', 'D'], ['zone', 'zone', 'Floor area, deck, lawn', 'Z'], ['dim', 'dim', 'Dimension', 'I'], ['note', 'note', 'Note', 'T'], ['split', 'split', 'Split a wall', 'X'], ['paint', 'paint', 'Paint finishes', 'P']]
function useKeys(help: () => void) {
  useEffect(() => {
    const f = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest('input,textarea,select,dialog')) return; const { ui } = get(), c = e.ctrlKey || e.metaKey, k = e.key.toLowerCase(), go = (fn: () => void) => { e.preventDefault(); fn() }
      if (c) { if (k === 'z') go(e.shiftKey ? redo : undo); else if (k === 'y') go(redo); else if (k === 'd') go(duplicateSelection); else if (k === 'c') { if (!window.getSelection()?.toString()) copySelection() } else if (k === 'v') go(() => pasteSelection()); else if (k === 'x') go(() => { if (copySelection()) removeSelection() }); else if (k === 'a') go(selectAll); else if (k === 's') go(() => { flush(); toast('Saved in this browser. Use Export for a file you can keep.') }); return }
      if (ui.view === 'walk') { if (k === 'escape') setUI({ view: small() ? '3d' : 'split' }); return }
      if (k.startsWith('arrow') && ui.sel.length) return go(() => { const s = e.altKey ? 0.001 : e.shiftKey ? 0.1 : 0.01; moveSelection(k === 'arrowleft' ? -s : k === 'arrowright' ? s : 0, k === 'arrowup' ? -s : k === 'arrowdown' ? s : 0) })
      if (k === 'escape') return setUI({ tool: 'select', sel: ui.tool === 'select' ? [] : ui.sel }); if (k === 'delete' || k === 'backspace') return go(removeSelection)
      if (e.altKey) return; const t = TOOLS.find((q) => q[3].toLowerCase() === k); if (t) return go(() => choose(t[0]))
      const levels = get().doc!.levels, at = levels.findIndex((l) => l.id === ui.level)
      if (k === 'n') go(() => choose('opening', 'window')); else if (k === 'r') go(() => rotateSelection(e.shiftKey ? -90 : 90)); else if (k === '[' || k === ']') go(() => rotateSelection(k === '[' ? -15 : 15)); else if (k === 'm') go(() => mirrorSelection(e.shiftKey ? 'y' : 'x')); else if (k === 'f') go(() => { planApi.fit(); stage.now?.view('iso') }); else if (k === 'g') go(() => setUI({ snap: !ui.snap })); else if (k === 'l' && ui.sel[0]?.kind === 'item') go(() => { const i = activeLevel()!.items.find((q) => q.id === ui.sel[0].id); if (i) patchItem(i.id, { lock: !i.lock }) }); else if ('1234'.includes(k)) go(() => setUI({ view: (['plan', 'split', '3d', 'walk'] as View[])[Number(k) - 1] })); else if (k === '?') help(); else if (k === '+' || k === '=') planApi.zoom(1.25); else if (k === '-') planApi.zoom(0.8); else if (k === 'pageup' && levels[at + 1]) go(() => setUI({ level: levels[at + 1].id, sel: [] })); else if (k === 'pagedown' && levels[at - 1]) go(() => setUI({ level: levels[at - 1].id, sel: [] }))
    }
    window.addEventListener('keydown', f); return () => window.removeEventListener('keydown', f)
  }, [help])
}
const KEYS: [string, string][] = [['V W B D N', 'Select, wall, room, door, window'], ['Z I T P X', 'Floor area, dimension, note, paint, split wall'], ['1 2 3 4', 'Plan, both, 3D, walk'], ['Type while drawing', 'Exact length, then Enter. Try 3.5, 350cm or 12\'6"'], ['Arrows', 'Move 1 cm. Shift 10 cm, Alt 1 mm'], ['R, [ ]', 'Turn 90°, turn 15°'], ['M', 'Mirror'], ['Ctrl D, C, V', 'Duplicate, copy, paste'], ['Alt drag', 'Ignore snapping. On something selected, drags a copy'], ['Shift click', 'Add to the selection'], ['Drag right or left', 'Select what is inside, or anything touched'], ['Space drag', 'Pan the plan'], ['Page Up, Page Down', 'Go up or down a floor'], ['F', 'Fit to view'], ['G', 'Snapping on or off'], ['Ctrl Z, Ctrl Y', 'Undo, redo']]

function Status() {
  const p = useCursor(), ui = use((s) => s.ui), units = use((s) => s.doc!.units), n = ui.sel.length
  return <footer className="status"><span>{p ? `${fmt(p[0], units)}, ${fmt(p[1], units)}` : ''}</span><span>{n ? `${n} selected` : ''}</span><button type="button" className={ui.snap ? 'on' : ''} aria-pressed={ui.snap} title="Snap to grid, walls and neighbours (G)" onClick={() => setUI({ snap: !ui.snap })}>Snap</button><button type="button" className={ui.ortho ? 'on' : ''} aria-pressed={ui.ortho} title="Keep walls square" onClick={() => setUI({ ortho: !ui.ortho })}>Square</button><label>Grid<select value={ui.grid} onChange={(e) => setUI({ grid: Number(e.target.value) })}>{[[0.01, '1 cm'], [0.025, '2.5 cm'], [0.05, '5 cm'], [0.1, '10 cm'], [0.25, '25 cm'], [0.3048, '1 ft'], [0.5, '50 cm'], [1, '1 m']].map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select></label></footer>
}
function ToolOptions() {
  const ui = use((s) => s.ui); if (ui.tool !== 'wall' && ui.tool !== 'room') return null
  return <div className="opts"><Num label="Wall thickness" value={ui.wallT} min={0.02} max={1.5} set={(wallT) => setUI({ wallT })} /><Seg label="Kind of wall" value={ui.wallKind} set={(wallKind) => setUI({ wallKind })} options={[['solid', 'Solid'], ['glass', 'Glass'], ['low', 'Low'], ['railing', 'Railing'], ['virtual', 'Divider']]} /></div>
}

export default function Editor() {
  const ui = use((s) => s.ui), d = use((s) => s.doc)!, l = use((s) => activeLevel(s))!, past = use((s) => s.past.length), future = use((s) => s.future.length), [side, setSide] = useState<Side>('edit'), [sheet, setSheet] = useState(false), [modal, setModal] = useState<'' | 'export' | 'help'>(''), { show } = ui, issues = checkLevel(d, l).filter((c) => c.tone !== 'info').length, picked = ui.sel.map((s) => s.id).join()
  const [seen, setSeen] = useState(ui.view !== 'plan'); if (!seen && ui.view !== 'plan') setSeen(true); const [last, setLast] = useState(picked); if (last !== picked) { setLast(picked); if (picked) setSide('edit') }
  const [helpFn] = useState(() => () => setModal('help')); useKeys(helpFn); useEffect(() => { const f = () => flush(); window.addEventListener('pagehide', f); return () => window.removeEventListener('pagehide', f) }, [])
  const open = (s: Side) => { setSide(s); setSheet(!(sheet && side === s)); if (small()) setUI({ panel: '' }) }
  return <div className={`editor v-${ui.view}${ui.panel ? ' has-lib' : ''}${sheet ? ' has-sheet' : ''}`}>
    <header className="top"><button type="button" className="logo" title="All projects and starting plans" onClick={closeDoc}><i /><span>Plot Studio</span></button><input className="pname" aria-label="Project name" value={d.name} maxLength={80} onChange={(e) => edit((q) => ({ ...q, name: e.target.value }), '~name')} />
      <div className="undo"><Btn n="undo" label="Undo" kbd="Ctrl Z" disabled={!past} onClick={undo} /><Btn n="redo" label="Redo" kbd="Ctrl Y" disabled={!future} onClick={redo} /></div>
      <Seg<View> label="View" value={ui.view} set={(view) => setUI({ view })} options={[['plan', 'Plan', 'plan'], ['split', 'Both', 'half'], ['3d', '3D', 'cube'], ['walk', 'Walk', 'walk']]} />
      <label className="lvl"><Icon n="layers" size={16} /><select aria-label="Floor" value={ui.level} onChange={(e) => setUI({ level: e.target.value, sel: [] })}>{[...d.levels].reverse().map((q) => <option key={q.id} value={q.id}>{q.name}</option>)}</select></label>
      <span className="grow" /><Btn n="help" label="Shortcuts" kbd="?" onClick={() => setModal('help')} /><button type="button" className="btn main ex" onClick={() => setModal('export')}><Icon n="download" size={16} /><span>Export</span></button></header>
    <nav className="rail" aria-label="Tools">{TOOLS.map(([t, n, label, k]) => <Btn key={t} n={n} label={label} kbd={k} on={ui.tool === t} onClick={() => choose(t)} />)}<hr /><Btn n="plus" label="Library" on={!!ui.panel} onClick={() => { setUI({ panel: ui.panel ? '' : 'library' }); setSheet(false) }} /></nav>
    {ui.panel && <Library />}
    <main className="work"><section className="pane p-plan">{(ui.view === 'plan' || ui.view === 'split') && <><PlanView /><div className="tb2"><ToolOptions /><Btn n="minus" label="Zoom out" onClick={() => planApi.zoom(0.8)} /><Btn n="plus" label="Zoom in" onClick={() => planApi.zoom(1.25)} /><Btn n="fit" label="Fit to view" kbd="F" onClick={() => planApi.fit()} /><Menu n="eye" label="What to show on the plan">{([['colour', 'Colours and materials'], ['items', 'Furniture'], ['labels', 'Room names and sizes'], ['dims', 'Outside dimensions'], ['grid', 'Grid'], ['below', 'Floor below'], ['escape', 'Escape routes'], ['underlay', 'Traced image']] as const).map(([k, t]) => <Toggle key={k} label={t} on={show[k]} set={(v) => setShow({ [k]: v })} />)}</Menu></div></>}</section><section className="pane p-3d">{seen && <Scene3D />}</section></main>
    <aside className="side" aria-label="Properties"><nav className="tabs">{([['edit', 'Edit'], ['floors', 'Floors'], ['checks', 'Checks'], ['costs', 'Costs']] as const).map(([k, n]) => <button type="button" key={k} aria-pressed={side === k} className={side === k ? 'on' : ''} onClick={() => { setSide(k); setSheet(true) }}>{n}{k === 'checks' && issues > 0 && <em>{issues}</em>}</button>)}<button type="button" className="ib shut" aria-label="Close panel" onClick={() => setSheet(false)}><Icon n="close" /></button></nav><div className="scroll">{side === 'edit' ? <Inspector /> : side === 'floors' ? <Floors /> : side === 'checks' ? <Checks /> : <Costs />}</div></aside>
    <nav className="dock" aria-label="Panels"><button type="button" className={ui.panel ? 'on' : ''} onClick={() => { setSheet(false); setUI({ panel: ui.panel ? '' : 'library' }) }}><Icon n="plus" />Add</button>{([['edit', 'gear', 'Edit'], ['floors', 'layers', 'Floors'], ['checks', 'check', 'Checks'], ['costs', 'grid', 'Costs']] as const).map(([k, n, t]) => <button type="button" key={k} className={sheet && side === k ? 'on' : ''} onClick={() => open(k)}><Icon n={n} />{t}{k === 'edit' && ui.sel.length > 0 && <em>{ui.sel.length}</em>}</button>)}</nav>
    <Status />{modal === 'export' && <Export close={() => setModal('')} />}{modal === 'help' && <Modal title="Shortcuts" close={() => setModal('')}><dl className="keys">{KEYS.map(([k, t]) => <div key={k}><dt>{k}</dt><dd>{t}</dd></div>)}</dl></Modal>}</div>
}
