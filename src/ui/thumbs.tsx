import { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { LIBRARY } from '../model/library.ts'
import { OPENINGS, openingParts } from '../model/openings.ts'
import { makeItem, makeOpening } from '../model/store.ts'
import { itemObject, lumps, partMaterial } from '../view/build.ts'

const done = new Map<string, string>(), queue: { key: string; ok: (u: string) => void }[] = []; let busy = false, rig: { r: THREE.WebGLRenderer; s: THREE.Scene; c: THREE.PerspectiveCamera } | null = null
function setup() { const r = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true }); r.setSize(200, 160, false); r.toneMapping = THREE.ACESFilmicToneMapping; const s = new THREE.Scene(), pm = new THREE.PMREMGenerator(r); s.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture; pm.dispose(); s.environmentIntensity = 0.6; const sun = new THREE.DirectionalLight('#fff6e8', 2.4); sun.position.set(3, 6, 5); s.add(sun, new THREE.HemisphereLight('#eef3f8', '#c9bca4', 0.8)); return { r, s, c: new THREE.PerspectiveCamera(24, 1.25, 0.05, 400) } }
function draw(key: string) {
  rig ??= setup(); const { r, s, c } = rig, el = LIBRARY.find((e) => e.key === key); let o: THREE.Object3D
  if (el) o = itemObject(makeItem(key, 0, 0)); else { const q = makeOpening(key, '', 0); o = new THREE.Group(); for (const l of lumps(openingParts(q, 0.12))) o.add(new THREE.Mesh(l.g, partMaterial(l.m, OPENINGS.find((e) => e.key === key)!.color, '#8a6544'))) }
  s.add(o); const b = new THREE.Box3().setFromObject(o), m = b.getCenter(new THREE.Vector3()), d = b.getSize(new THREE.Vector3()), dir = new THREE.Vector3(0.62, d.y < 0.2 * Math.max(d.x, d.z) ? 1.1 : 0.5, 1).normalize(); c.position.copy(m).addScaledVector(dir, (d.length() / 2 / Math.sin((12 * Math.PI) / 180)) * 0.93); c.lookAt(m); r.render(s, c); s.remove(o); const u = r.domElement.toDataURL('image/png'); done.set(key, u); return u
}
function pump() { const q = queue.shift(); if (!q) { busy = false; return } busy = true; try { q.ok(done.get(q.key) ?? draw(q.key)) } catch (e) { console.warn('No thumbnail for', q.key, e) } setTimeout(pump, 0) }
/** A small 3D picture of an element, drawn the first time it scrolls into view. */
export function Thumb({ k }: { k: string }) {
  const ref = useRef<HTMLSpanElement>(null), [src, setSrc] = useState(() => done.get(k))
  useEffect(() => { if (src) return; let live = true; const o = new IntersectionObserver((e) => { if (e.some((q) => q.isIntersecting)) { o.disconnect(); queue.push({ key: k, ok: (u) => { if (live) setSrc(u) } }); if (!busy) pump() } }, { rootMargin: '160px' }); o.observe(ref.current!); return () => { live = false; o.disconnect() } }, [k, src])
  return <span className="thumb" ref={ref}>{src && <img src={src} alt="" draggable={false} />}</span>
}
