import { useEffect } from 'react'
import { readLink } from './export/files.ts'
import { loadSaved, openDoc, toast, use } from './model/store.ts'
import { uid } from './model/types.ts'
import Editor from './ui/Editor.tsx'
import Start from './ui/Start.tsx'

/** A refresh returns to the open project; the first render, before anything is open, must not forget it. */
let started = false
export default function App() {
  const id = use((s) => s.doc?.id), text = use((s) => s.ui.toast)
  useEffect(() => { if (id) sessionStorage.setItem('plot-open', id); else if (started) sessionStorage.removeItem('plot-open'); started = true }, [id])
  useEffect(() => { const last = sessionStorage.getItem('plot-open'), again = last && !location.hash.startsWith('#p=') ? loadSaved(last) : null; if (again) openDoc(again); const open = () => { if (!location.hash.startsWith('#p=')) return; const h = location.hash; history.replaceState(null, '', location.pathname + location.search); readLink(h).then((d) => { if (d) { openDoc({ ...d, id: uid() }); toast('This is your own copy. Changes stay on your computer.') } }, () => toast('That link is damaged or incomplete.')) }; open(); window.addEventListener('hashchange', open); return () => window.removeEventListener('hashchange', open) }, [])
  return <>{id ? <Editor key={id} /> : <Start />}<div className={`toast${text ? ' on' : ''}`} role="status" aria-live="polite">{text}</div></>
}
