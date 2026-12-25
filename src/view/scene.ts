import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js'
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js'
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js'
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js'
import { bounds, dist, dot, inside, openingFrame, project, roomsOf, sub, unit, wallLength } from '../model/geom.ts'
import { orient, SLAB } from '../model/furnish.ts'
import { elOf } from '../model/library.ts'
import { opOf } from '../model/openings.ts'
import { carried, snapItem, snapOpening } from '../model/snap.ts'
import { activeLevel, editLevel, endTag, get, listen, makeItem, makeOpening, patchOpening, setUI } from '../model/store.ts'
import type { UI } from '../model/store.ts'
import type { Doc, Item, Level, Opening, P, Sel } from '../model/types.ts'
import { bake, buildShell, elevations, finishMaterial, free, glowing, instanced, itemMatrix, itemObject, wallBehind } from './build.ts'
import type { Built, Ref } from './build.ts'

const RAD = Math.PI / 180, EYE = 1.6
type Hit = { ref: Ref; at: THREE.Vector3; level: string }
interface Slot { level: Level; below?: Level; above?: Level; mode: string; root: THREE.Group; built?: Built }

export class Stage {
  renderer: THREE.WebGLRenderer; scene = new THREE.Scene(); cam = new THREE.PerspectiveCamera(42, 1, 0.1, 1500); ortho = new THREE.OrthographicCamera(-10, 10, 10, -10, 0.1, 1500); camera: THREE.Camera = this.cam; orbit: OrbitControls
  sun = new THREE.DirectionalLight('#fff', 3); sky = new THREE.HemisphereLight('#dfeaf5', '#b9a98c', 1); lamps: THREE.PointLight[] = []
  world = new THREE.Group(); ground: THREE.Mesh; marks = new THREE.Group(); ghost = new THREE.Group()
  slots = new Map<string, Slot>(); composer: EffectComposer | null = null; ao: GTAOPass | null = null; dirty = true; raf = 0; off: () => void; watch: ResizeObserver
  lastDoc: Doc | null = null; lastUi: UI | null = null; box = new THREE.Box3(); day = 1; keys = new Set<string>(); walking = false; yaw = 0; pitch = 0; time = 0; feet = 0; stick = { x: 0, y: 0 }; moved = 0; settle = 0; night: THREE.Texture | null = null
  canvas: HTMLCanvasElement; onAnchor: (p: { x: number; y: number } | null) => void = () => {}; onLevel: (id: string) => void = () => {}; dead = false; fly: { p: THREE.Vector3; t: THREE.Vector3; p0: THREE.Vector3; t0: THREE.Vector3; k: number } | null = null; section = new THREE.Plane(new THREE.Vector3(0, 0, -1), 0)

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas; this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' }); const r = this.renderer
    r.setPixelRatio(Math.min(devicePixelRatio, 2)); r.toneMapping = THREE.ACESFilmicToneMapping; r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap; r.shadowMap.autoUpdate = false
    const pm = new THREE.PMREMGenerator(r); this.scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture; pm.dispose()
    this.sun.castShadow = true; this.sun.shadow.mapSize.set(4096, 4096); this.sun.shadow.bias = -0.0002; this.sun.shadow.normalBias = 0.025; this.sun.shadow.radius = 2.5
    for (let i = 0; i < 8; i++) { const l = new THREE.PointLight('#ffd9a0', 0, 9, 1.8); this.lamps.push(l); this.scene.add(l) }
    this.ground = new THREE.Mesh(new THREE.CircleGeometry(420, 64).rotateX(-Math.PI / 2), finishMaterial('grass')); const uv = this.ground.geometry.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 840, uv.getY(i) * 840); this.ground.position.y = -0.045; this.ground.receiveShadow = true
    this.scene.add(this.sun, this.sun.target, this.sky, this.world, this.ground, this.marks, this.ghost); this.scene.background = new THREE.Color('#dce8f0'); this.scene.fog = new THREE.Fog('#dce8f0', 120, 420)
    this.orbit = new OrbitControls(this.cam, canvas); Object.assign(this.orbit, { enableDamping: true, dampingFactor: 0.12, maxPolarAngle: Math.PI * 0.495, minDistance: 0.8, maxDistance: 320, zoomToCursor: true, screenSpacePanning: false }); this.orbit.addEventListener('change', () => { this.moved = performance.now(); this.dirty = true })
    this.watch = new ResizeObserver(() => this.resize()); this.watch.observe(canvas.parentElement!); this.bind(); this.off = listen(() => this.sync()); this.resize(); this.sync(); this.view('iso', true); this.loop()
  }
  dispose() { this.dead = true; cancelAnimationFrame(this.raf); this.off(); this.watch.disconnect(); this.unbind(); this.orbit.dispose(); for (const s of this.slots.values()) free(s.root); this.composer?.dispose(); this.ao?.dispose(); this.renderer.dispose() }

  // ---------- state to scene ----------
  sync() {
    const { doc, ui } = get(); if (!doc || this.dead || this.canvas.parentElement!.clientWidth < 4) return; const old = this.lastUi, changed = doc !== this.lastDoc; if (!changed && ui === old) return; this.lastDoc = doc; this.lastUi = ui
    if (changed || !old || ['level', 'show', 'view', 'walls3d'].some((k) => old[k as 'level'] !== ui[k as 'level'])) this.rebuild(doc, ui)
    if (!old || old.level !== ui.level || changed) this.ghost.clear()
    if (changed || !old || ['hour', 'month', 'section', 'show', 'view', 'level'].some((k) => old[k as 'level'] !== ui[k as 'level'])) this.light(doc, ui); this.marksFor(ui); if (ui.view === 'walk' && !this.walking) this.enterWalk(); if (ui.view !== 'walk' && this.walking) this.leaveWalk()
    if (old && old.tool !== ui.tool) this.ghost.clear(); this.canvas.style.cursor = ui.tool === 'select' ? '' : 'crosshair'; this.dirty = true
  }
  rebuild(doc: Doc, ui: UI) {
    const act = activeLevel()!, ai = doc.levels.indexOf(act), z = elevations(doc), whole = ui.show.allLevels, seen = new Set<string>(), heavy = doc.levels.reduce((s, l) => s + l.items.length, 0) > 1400
    doc.levels.forEach((l, k) => {
      const show = k === ai || whole || k < ai; if (!show) return; seen.add(l.id); const below = doc.levels[k - 1], above = doc.levels[k + 1], low = heavy && k !== ai, mode = k === ai ? 'live' : `baked${low ? 'low' : ''}`; let s = this.slots.get(l.id)
      if (s && s.mode === mode && mode === 'live' && s.level !== l && s.level.walls === l.walls && s.level.openings === l.openings && s.level.rooms === l.rooms && s.level.zones === l.zones && s.level.height === l.height && s.above?.walls === above?.walls && s.below?.items === below?.items && !this.voidsChanged(s.level, l)) { this.items(s, l); s.level = l; s.below = below; s.above = above }
      else if (!s || s.level !== l || s.mode !== mode || s.above?.walls !== above?.walls || (s.below !== below && s.below?.items !== below?.items)) {
        if (s) { this.world.remove(s.root); free(s.root) } const shell = buildShell(l, below, above); s = { level: l, below, above, mode, root: new THREE.Group() }; this.slots.set(l.id, s); this.world.add(s.root); s.root.userData.level = l.id
        if (mode === 'live') { s.built = { ...shell, items: new Map() }; s.root.add(shell.group); this.items(s, l) }
        else { shell.roof.visible = false; const b = bake(shell.group), roof = bake(Object.assign(new THREE.Group(), { children: shell.roof.children })); roof.name = 'roof'; free(shell.group); const plain = l.items.filter((i) => elOf(i.key).group !== 'Roofs' && i.z < l.height - 0.05), tops = l.items.filter((i) => !plain.includes(i)), t = instanced(tops, false); t.name = 'roof'; const fur = instanced(plain, low); fur.name = 'items'; s.root.add(b, roof, fur, t) }
      }
      s.root.position.y = z[k]; const roofs = whole && ui.show.roof
      if (s.built) { s.built.ceiling.visible = ui.view === 'walk' || whole; s.built.ceiling.traverse((o) => { o.castShadow = false }); s.built.roof.visible = roofs || ui.view === 'walk'; for (const i of s.built.items.values()) i.o.visible = (ui.show.items && elOf(i.ref.key).group !== 'Roofs' && i.ref.z < l.height - 0.05) || ((roofs || (ui.sel.some((q) => q.id === i.ref.id))) && (elOf(i.ref.key).group === 'Roofs' || i.ref.z >= l.height - 0.05)) }
      else for (const c of s.root.children) if (c.name) c.visible = c.name === 'roof' ? roofs : ui.show.items
    })
    for (const [id, s] of this.slots) if (!seen.has(id)) { this.world.remove(s.root); free(s.root); this.slots.delete(id) }
    this.ground.material = finishMaterial(doc.ground); Object.assign(this.scene.fog!, { near: 60, far: 300 }); this.box.makeEmpty(); for (const l of doc.levels) { const pts = l.walls.flatMap((w) => [w.a, w.b]); if (pts.length) { const b = bounds(pts), k = doc.levels.indexOf(l); this.box.expandByPoint(new THREE.Vector3(b.x0, z[k], b.y0)); this.box.expandByPoint(new THREE.Vector3(b.x1, z[k] + l.height, b.y1)) } } if (this.box.isEmpty()) this.box.set(new THREE.Vector3(0, 0, 0), new THREE.Vector3(8, 3, 6))
    this.hideWalls(true); this.renderer.shadowMap.needsUpdate = true
  }
  voidsChanged(a: Level, b: Level) { const f = (l: Level) => l.items.filter((i) => elOf(i.key).hole).map((i) => [i.x, i.y, i.rot, i.w, i.d, i.h].join()).join('|'); return f(a) !== f(b) }
  items(s: Slot, l: Level) {
    const b = s.built!, live = new Set(l.items.map((i) => i.id)); for (const [id, e] of b.items) if (!live.has(id)) { b.group.remove(e.o); b.items.delete(id) }
    for (const i of l.items) { const e = b.items.get(i.id); if (e?.ref === i && e.wall === wallBehind(i, l)) continue; if (e && ['key', 'w', 'd', 'h', 'main', 'alt', 'mirror'].every((k) => e.ref[k as 'key'] === i[k as 'key'])) { itemMatrix(i).decompose(e.o.position, e.o.quaternion, e.o.scale); e.ref = i; e.wall = wallBehind(i, l); continue } if (e) b.group.remove(e.o); const o = itemObject(i); b.group.add(o); b.items.set(i.id, { ref: i, o, wall: wallBehind(i, l) }) }
    this.renderer.shadowMap.needsUpdate = true
  }
  hideSig = ''
  /** Drops the outside walls between the camera and the rooms, so the inside stays visible while you work. */
  hideWalls(force = false) {
    const ui = get().ui, s = this.slots.get(ui.level); if (!s?.built) return; const mode = ui.view === 'walk' || ui.show.allLevels || this.camera === this.ortho ? 'full' : ui.walls3d, c = this.camera.position, low = new Set<string>()
    for (const [id, w] of s.built.walls) if (mode === 'low' || (mode === 'auto' && w.out && dot(sub([c.x, c.z], w.mid), w.out) > 0)) low.add(id)
    const sig = [...low].join(); if (sig === this.hideSig && !force) return; this.hideSig = sig
    for (const [id, w] of s.built.walls) { w.full.visible = !low.has(id); w.low.visible = low.has(id) }
    const roofs = ui.show.allLevels && ui.show.roof; for (const e of s.built.items.values()) { const top = elOf(e.ref.key).group === 'Roofs' || e.ref.z >= s.level.height - 0.05; e.o.visible = top ? roofs || ui.sel.some((q) => q.id === e.ref.id) : ui.show.items && !(e.wall && low.has(e.wall)) }
    this.renderer.shadowMap.needsUpdate = true; this.dirty = true
  }

  // ---------- light ----------
  light(doc: Doc, ui: UI) {
    const dec = -23.44 * Math.cos((2 * Math.PI * (ui.month - 0.65 + 0.33)) / 12) * RAD, lat = doc.lat * RAD, H = (ui.hour - 12) * 15 * RAD, el = Math.asin(Math.sin(lat) * Math.sin(dec) + Math.cos(lat) * Math.cos(dec) * Math.cos(H)), az = Math.atan2(-Math.cos(dec) * Math.sin(H), Math.sin(dec) * Math.cos(lat) - Math.cos(dec) * Math.sin(lat) * Math.cos(H)) + doc.north * RAD
    const day = THREE.MathUtils.smoothstep(el, -0.08, 0.3), warm = 1 - THREE.MathUtils.smoothstep(el, 0.05, 0.6); this.day = day; const c = this.box.getCenter(new THREE.Vector3()), size = this.box.getSize(new THREE.Vector3()).length() / 2 + 6, k = Math.max(el, 0.06), dir = new THREE.Vector3(Math.sin(az) * Math.cos(k), Math.sin(k), -Math.cos(az) * Math.cos(k)); if (el < -0.02) dir.set(-0.4, 0.8, 0.3).normalize()
    this.sun.position.copy(c).addScaledVector(dir, size * 2 + 20); this.sun.target.position.copy(c); const s = this.sun.shadow.camera; if (Math.abs(s.right - size) > 0.01) { Object.assign(s, { left: -size, right: size, top: size, bottom: -size, near: 1, far: size * 4 + 60 }); s.updateProjectionMatrix() }
    this.sun.color.set('#fff6e8').lerp(new THREE.Color('#ff9d52'), warm * day).lerp(new THREE.Color('#8fb0e6'), 1 - day); this.sun.intensity = 0.22 + day * 2.9; this.sun.castShadow = ui.show.shadows
    const walk = ui.view === 'walk'; this.sky.color.set('#e6eff8').lerp(new THREE.Color('#1d2c4a'), 1 - day); this.sky.groundColor.set('#c9bca4').lerp(new THREE.Color('#1a1a22'), 1 - day); this.sky.intensity = (walk ? 0.7 : 0.62) * (0.25 + day * 0.75); this.scene.environmentIntensity = (walk ? 0.5 : 0.36) * (0.14 + day * 0.86)
    const bg = new THREE.Color('#0d1524').lerp(new THREE.Color('#d7e6f1'), day).lerp(new THREE.Color('#f2c79b'), warm * day * 0.55); (this.scene.background as THREE.Color).copy(bg); (this.scene.fog as THREE.Fog).color.copy(bg); this.renderer.toneMappingExposure = walk ? 1.12 : 1.0
    for (const m of glowing) m.emissiveIntensity = 0.55 + (1 - day) * 2.4; this.renderer.shadowMap.needsUpdate = true; this.placeLamps()
    const r = this.renderer, cut = ui.section < 1 && !walk; if (cut) { this.section.constant = this.box.min.z - 0.6 + (this.box.max.z - this.box.min.z + 1.2) * ui.section; r.clippingPlanes = [this.section] } else r.clippingPlanes = []; for (const q of this.slots.values()) if (q.built?.poche) q.built.poche.visible = cut
  }
  /** Eight real lights are shared out to the lamps nearest to where you are looking. */
  placeLamps() {
    const d = this.lastDoc; if (!d) return; const l = activeLevel(), z = l ? elevations(d)[d.levels.indexOf(l)] : 0, at = this.walking ? this.cam.position : this.orbit.target, k = 0.25 + (1 - this.day) * 1.9
    const list = (l?.items ?? []).filter((i) => elOf(i.key).light > 0).sort((a, b) => dist([a.x, a.y], [at.x, at.z]) - dist([b.x, b.y], [at.x, at.z])); const show = this.lastUi?.show.items ?? true
    this.lamps.forEach((p, n) => { const i = show ? list[n] : undefined; p.intensity = i ? elOf(i.key).light * 5.5 * k : 0; if (i) p.position.set(i.x, z + (i.z > 1.3 ? Math.max(1.4, i.z - 0.15) : i.z + i.h + 0.12), i.y) })
  }

  // ---------- frames ----------
  resize() { const e = this.canvas.parentElement; if (!e || e.clientWidth < 4) return; const shown = this.lastDoc !== get().doc; const w = Math.max(2, e.clientWidth), h = Math.max(2, e.clientHeight); this.renderer.setSize(w, h, false); this.cam.aspect = w / h; this.cam.updateProjectionMatrix(); this.fitOrtho(); this.composer?.setSize(w, h); this.dirty = true; if (shown && this.lastDoc) this.sync() }
  fitOrtho() { const h = this.ortho.top, a = this.canvas.clientWidth / Math.max(1, this.canvas.clientHeight); this.ortho.left = -h * a; this.ortho.right = h * a; this.ortho.updateProjectionMatrix() }
  passes() { if (!this.composer) { const w = this.canvas.clientWidth, h = this.canvas.clientHeight, c = new EffectComposer(this.renderer, new THREE.WebGLRenderTarget(w, h, { samples: 4, type: THREE.HalfFloatType })); c.setPixelRatio(this.renderer.getPixelRatio()); c.setSize(w, h); this.ao = new GTAOPass(this.scene, this.cam, w, h); this.ao.updateGtaoMaterial({ radius: 0.45, distanceExponent: 1.4, thickness: 1, scale: 1.15, samples: 16 }); this.ao.blendIntensity = 0.85; c.addPass(new RenderPass(this.scene, this.cam)); c.addPass(this.ao); c.addPass(new OutputPass()); this.composer = c } return this.composer }
  loop = () => {
    if (this.dead) return; this.raf = requestAnimationFrame(this.loop); const now = performance.now(), dt = Math.min(0.05, (now - this.time) / 1000); this.time = now
    if (this.fly) { const f = this.fly; f.k = Math.min(1, f.k + dt * 1.7); const e = 1 - (1 - f.k) ** 3; this.cam.position.lerpVectors(f.p0, f.p, e); this.orbit.target.lerpVectors(f.t0, f.t, e); this.dirty = true; if (f.k >= 1) this.fly = null }
    if (this.walking) this.step(dt); else { this.orbit.update(); this.hideWalls() }
    if (this.canvas.parentElement!.clientWidth < 4) return; const fine = get().ui.quality === 'high' && this.camera === this.cam && !this.renderer.clippingPlanes.length, rest = now - this.moved > 140
    if (this.dirty) { this.dirty = false; const fog = this.scene.fog as THREE.Fog, far = this.walking ? 0 : this.cam.position.distanceTo(this.orbit.target); fog.near = 60 + far * 1.4; fog.far = 300 + far * 4; this.settle = fine ? 1 : 0; this.placeLamps(); this.renderer.render(this.scene, this.camera); this.anchor() } else if (this.settle && rest) { this.settle = 0; this.passes().render() }
  }
  anchor() { const s = get().ui.sel; if (!s.length || !this.marks.children.length || this.walking) return this.onAnchor(null); const b = new THREE.Box3().setFromObject(this.marks), p = b.getCenter(new THREE.Vector3()); p.y = b.max.y; p.project(this.camera); this.onAnchor(p.z > 1 ? null : { x: ((p.x + 1) / 2) * this.canvas.clientWidth, y: ((1 - p.y) / 2) * this.canvas.clientHeight }) }

  // ---------- camera ----------
  view(name: string, now = false) {
    if (this.walking) return; const ui = get().ui, d = this.lastDoc, l = activeLevel(), whole = ui.show.allLevels, b = this.box.clone(); if (d && l && !whole) { const z = elevations(d)[d.levels.indexOf(l)]; b.min.y = z; b.max.y = z + l.height }
    const c = b.getCenter(new THREE.Vector3()), size = b.getSize(new THREE.Vector3()), side = { north: [0, 0, -1], south: [0, 0, 1], east: [1, 0, 0], west: [-1, 0, 0], top: [0, 1, 0.0001] }[name]
    if (side) { this.camera = this.ortho; const a = this.canvas.clientWidth / Math.max(1, this.canvas.clientHeight), across = side[0] ? size.z : size.x, tall = name === 'top' ? size.z : size.y; this.ortho.top = Math.max(tall / 2, across / 2 / a) * 1.18 + 0.6; this.ortho.bottom = -this.ortho.top; this.ortho.zoom = 1; this.fitOrtho(); this.ortho.position.copy(c).add(new THREE.Vector3(...(side as [number, number, number])).multiplyScalar(size.length() + 60)); this.orbit.object = this.ortho; this.orbit.target.copy(c); this.orbit.enableRotate = false }
    else {
      this.camera = this.cam; this.orbit.object = this.cam; this.orbit.enableRotate = true; const r = Math.max(size.x, size.z * 1.25, size.y * 1.05), v = { iso: [0.62, 0.95, 0.98], low: [0.75, 0.32, 1.1], back: [-0.7, 0.8, -0.95] }[name] ?? [0.62, 0.95, 0.98], t = c.clone(); if (!whole) t.y = b.min.y + 0.6; const k = r * (this.cam.aspect < 1 ? 1.2 / Math.max(0.46, this.cam.aspect) : this.cam.aspect < 1.4 ? 1.02 : 0.76), p = t.clone().add(new THREE.Vector3(...(v as [number, number, number])).multiplyScalar(k * (whole ? 1.05 : 0.92)))
      if (now) { this.cam.position.copy(p); this.orbit.target.copy(t) } else this.fly = { p, t, p0: this.cam.position.clone(), t0: this.orbit.target.clone(), k: 0 }
    }
    this.orbit.update(); this.hideWalls(true); this.moved = performance.now(); this.dirty = true
  }
  focus(p: P) { const l = activeLevel(), d = this.lastDoc; if (!l || !d) return; const t = new THREE.Vector3(p[0], elevations(d)[d.levels.indexOf(l)] + 0.6, p[1]), off = this.cam.position.clone().sub(this.orbit.target).setLength(5.5); this.fly = { p: t.clone().add(off), t, p0: this.cam.position.clone(), t0: this.orbit.target.clone(), k: 0 } }

  // ---------- walking ----------
  back: { p: THREE.Vector3; t: THREE.Vector3 } | null = null
  enterWalk() {
    this.back = { p: this.cam.position.clone(), t: this.orbit.target.clone() }; this.walking = true; this.camera = this.cam; this.orbit.enabled = false; this.fly = null; this.cam.fov = 68; this.cam.updateProjectionMatrix(); const l = activeLevel()!, { rooms } = roomsOf(l), want = get().ui.sel.find((s) => s.kind === 'room')
    const room = rooms.find((r) => r.id === want?.id) ?? rooms.find((r) => ['foyer', 'livingdining', 'living', 'reception', 'cafe', 'restaurant', 'retail', 'office'].includes(r.tag?.type ?? '')) ?? [...rooms].sort((a, b) => b.area - a.area)[0], b = room ? bounds(room.inner) : bounds(l.walls.flatMap((w) => [w.a, w.b])), free = (p: P) => !this.blocked(p, 0.3) && (!room || inside(p, room.inner))
    let at: P = room?.label ?? [b.cx, b.cy], far = -1; for (let i = 1; i < 12; i++) for (let j = 1; j < 12; j++) { const p: P = [b.x0 + (b.w * i) / 12, b.y0 + (b.h * j) / 12]; if (free(p)) { const q = dist(p, [b.cx, b.cy]); if (q > far) { far = q; at = p } } }
    this.cam.position.set(at[0], this.floor() + EYE, at[1]); this.yaw = Math.atan2(-(b.cx - at[0]), -(b.cy - at[1])); this.pitch = -0.08; this.look(); this.rebuild(this.lastDoc!, get().ui); this.light(this.lastDoc!, get().ui)
  }
  leaveWalk() { this.walking = false; this.keys.clear(); this.stick = { x: 0, y: 0 }; this.orbit.enabled = true; this.cam.fov = 42; this.cam.updateProjectionMatrix(); if (this.back) { this.cam.position.copy(this.back.p); this.orbit.target.copy(this.back.t) } this.orbit.update(); this.hideWalls(true) }
  floor() { const l = activeLevel(), d = this.lastDoc; return l && d ? elevations(d)[d.levels.indexOf(l)] : 0 }
  look() { this.cam.rotation.set(this.pitch, this.yaw, 0, 'YXZ'); this.moved = performance.now(); this.dirty = true }
  /** Walls and tall furniture stop you; open doors let you through. */
  blocked(p: P, r = 0.24) {
    const l = activeLevel(); if (!l) return false
    for (const w of l.walls) { if (w.kind === 'virtual') continue; const k = project(p, w.a, w.b); if (k.d > w.t / 2 + r) continue; const at = k.t * wallLength(w); if (l.openings.some((o) => o.wall === w.id && opOf(o.key).kind !== 'window' && Math.abs(openingFrame(o, w).at - at) < o.w / 2 - 0.08)) continue; return true }
    return l.items.some((i) => { const e = elOf(i.key); if (e.flat || e.hole || i.z > 1.5 || i.h < 0.35 || dist([i.x, i.y], p) > Math.max(i.w, i.d)) return false; const a = -i.rot * RAD, x = p[0] - i.x, y = p[1] - i.y, lx = x * Math.cos(a) - y * Math.sin(a), ly = x * Math.sin(a) + y * Math.cos(a); return Math.abs(lx) < i.w / 2 + 0.08 && Math.abs(ly) < i.d / 2 + 0.08 })
  }
  step(dt: number) {
    const k = this.keys, has = (...a: string[]) => a.some((q) => k.has(q)); let f = (has('KeyW', 'ArrowUp') ? 1 : 0) - (has('KeyS', 'ArrowDown') ? 1 : 0) - this.stick.y, s = (has('KeyD') ? 1 : 0) - (has('KeyA') ? 1 : 0) + this.stick.x; const turn = (has('ArrowLeft', 'KeyQ') ? 1 : 0) - (has('ArrowRight', 'KeyE') ? 1 : 0); if (turn) { this.yaw += turn * dt * 1.8; this.look() }
    const n = Math.hypot(f, s); if (n < 0.05) return; if (n > 1) { f /= n; s /= n } const v = (has('ShiftLeft', 'ShiftRight') ? 4.4 : 2.3) * dt, dx = (-Math.sin(this.yaw) * f + Math.cos(this.yaw) * s) * v, dy = (-Math.cos(this.yaw) * f - Math.sin(this.yaw) * s) * v, p = this.cam.position, stuck = this.blocked([p.x, p.z])
    if (stuck || !this.blocked([p.x + dx, p.z])) p.x += dx; if (stuck || !this.blocked([p.x, p.z + dy])) p.z += dy; p.y = this.floor() + this.climb([p.x, p.z]) + EYE; this.look(); this.storey()
  }
  /** Height of the stair under your feet. */
  climb(p: P): number {
    const d = this.lastDoc!, l = activeLevel()!, k = d.levels.indexOf(l), on = (lv: Level | undefined) => { for (const i of lv?.items ?? []) { if (!i.key.startsWith('stairs') && i.key !== 'escalator' && i.key !== 'ramp') continue; const a = -i.rot * RAD, x = p[0] - i.x, y = p[1] - i.y; let lx = x * Math.cos(a) - y * Math.sin(a); const ly = x * Math.sin(a) + y * Math.cos(a); if (i.mirror) lx = -lx; if (Math.abs(lx) > i.w / 2 || Math.abs(ly) > i.d / 2) continue; const t = (v: number) => Math.min(1, Math.max(0, v)); if (i.key === 'stairs') return i.z + t((ly + i.d / 2) / i.d) * i.h; if (i.key === 'escalator' || i.key === 'ramp') return i.z + t(1 - (ly + i.d / 2) / i.d) * i.h; if (i.key === 'stairsU') { const L = i.d - 1, q = t((ly + i.d / 2 - 1) / L); return i.z + (lx > 0 ? (1 - q) * 0.5 : 0.5 + q * 0.5) * i.h } if (ly > -i.d / 2 + 1 || lx > i.w / 2 - 1) return i.z + t(1 - (ly + i.d / 2 - 1) / (i.d - 1)) * 0.5 * i.h; return i.z + (0.5 + t((i.w / 2 - 1 - lx) / (i.w - 1)) * 0.5) * i.h } return null }
    const here = on(l), under = k > 0 ? on(d.levels[k - 1]) : null; if (this.feet > 0.2 && here !== null) return (this.feet = here); if (under !== null && under - d.levels[k - 1].height < -0.05) return (this.feet = under - d.levels[k - 1].height); if (here !== null && Math.abs(here - this.feet) < 0.6) return (this.feet = here); return (this.feet = 0)
  }
  storey() { const d = this.lastDoc!, l = activeLevel()!, k = d.levels.indexOf(l); if (this.feet > l.height - 0.25 && d.levels[k + 1]) { this.feet -= l.height; setUI({ level: d.levels[k + 1].id }); this.onLevel(d.levels[k + 1].id) } else if (this.feet < -0.45 && d.levels[k - 1]) { this.feet += d.levels[k - 1].height; setUI({ level: d.levels[k - 1].id }); this.onLevel(d.levels[k - 1].id) } }

  // ---------- pointing and editing ----------
  ray = new THREE.Raycaster(); down: { x: number; y: number; hit: Hit | null; grab?: { i: Item; dx: number; dy: number; more: Item[] }; op?: Opening; moved: boolean } | null = null
  aim(e: PointerEvent) { const b = this.canvas.getBoundingClientRect(); this.ray.setFromCamera(new THREE.Vector2(((e.clientX - b.left) / b.width) * 2 - 1, -((e.clientY - b.top) / b.height) * 2 + 1), this.camera) }
  pick(e: PointerEvent, want?: Ref['kind'][]): Hit | null {
    this.aim(e); const s = this.slots.get(get().ui.level); if (!s) return null
    for (const h of this.ray.intersectObject(s.root, true)) { let o: THREE.Object3D | null = h.object, ref: Ref | null = null, vis = true; for (; o; o = o.parent) { if (!o.visible) vis = false; if (!ref && o.userData.ref) ref = o.userData.ref; if (o === s.root) break } if (!vis || !ref || (want && !want.includes(ref.kind)) || (this.renderer.clippingPlanes.length && this.section.distanceToPoint(h.point) < 0)) continue; return { ref, at: h.point, level: s.level.id } } return null
  }
  floorAt(e: PointerEvent, h = 0): P | null { this.aim(e); const p = this.ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -(this.floor() + h)), new THREE.Vector3()); return p ? [p.x, p.z] : null }
  bind() { const c = this.canvas; c.addEventListener('pointerdown', this.pd, true); c.addEventListener('pointermove', this.pm); c.addEventListener('pointerup', this.pu); c.addEventListener('pointerleave', this.pl); addEventListener('keydown', this.kd); addEventListener('keyup', this.ku); addEventListener('blur', this.kb) }
  unbind() { removeEventListener('keydown', this.kd); removeEventListener('keyup', this.ku); removeEventListener('blur', this.kb) }
  kd = (e: KeyboardEvent) => { if (this.walking && !(e.target as HTMLElement)?.closest?.('input,textarea,select')) { this.keys.add(e.code); if (e.code.startsWith('Arrow')) e.preventDefault() } }
  ku = (e: KeyboardEvent) => { this.keys.delete(e.code) }
  kb = () => this.keys.clear()
  pl = () => { this.ghost.clear(); this.dirty = true }
  pd = (e: PointerEvent) => {
    const { ui } = get(); this.down = { x: e.clientX, y: e.clientY, hit: null, moved: false }; if (e.button !== 0 || this.walking) return
    const hit = this.pick(e); this.down.hit = hit; if (ui.tool !== 'select' || !hit) return; const l = activeLevel()!
    if (hit.ref.kind === 'item' && ui.sel.some((s) => s.id === hit.ref.id)) { const i = l.items.find((q) => q.id === hit.ref.id)!, p = this.floorAt(e, i.z); if (!i.lock && p) { const ids = new Set([...ui.sel.map((s) => s.id), ...carried(l, i)]); ids.delete(i.id); this.down.grab = { i, dx: i.x - p[0], dy: i.y - p[1], more: l.items.filter((q) => ids.has(q.id) && !q.lock) }; this.orbit.enabled = false; this.canvas.setPointerCapture(e.pointerId) } }
    if (hit.ref.kind === 'opening' && ui.sel.some((s) => s.id === hit.ref.id)) { this.down.op = l.openings.find((q) => q.id === hit.ref.id); this.orbit.enabled = false; this.canvas.setPointerCapture(e.pointerId) }
  }
  pm = (e: PointerEvent) => {
    const { ui } = get(), d = this.down, l = activeLevel(); if (!l) return; if (d && Math.hypot(e.clientX - d.x, e.clientY - d.y) > 5) d.moved = true
    if (this.walking) { if (d && e.buttons) { this.yaw += e.movementX * 0.0042; this.pitch = Math.max(-1.3, Math.min(1.3, this.pitch + e.movementY * 0.0042)); this.look() } return }
    if (d?.grab && d.moved) { const g = d.grab, p = this.floorAt(e, g.i.z); if (!p) return; const cur = l.items.find((q) => q.id === g.i.id); if (!cur) return; const n = snapItem({ ...l, items: l.items.filter((q) => !g.more.some((m) => m.id === q.id)) }, cur, [p[0] + g.dx, p[1] + g.dy], ui), dx = n.x - g.i.x, dy = n.y - g.i.y; editLevel((q) => ({ ...q, items: q.items.map((i) => { if (i.id === cur.id) return { ...i, x: n.x, y: n.y, rot: n.rot }; const m = g.more.find((v) => v.id === i.id); return m ? { ...i, x: m.x + dx, y: m.y + dy } : i }) }), 'drag3d' + g.i.id); return }
    if (d?.op && d.moved) { const w = l.walls.find((q) => q.id === d.op!.wall)!, p = this.floorAt(e, d.op.sill + d.op.h / 2); if (p) patchOpening(d.op.id, { at: snapOpening(l, d.op, w, project(p, w.a, w.b).t * wallLength(w), ui.grid, ui.snap) }, 'drag3d' + d.op.id); return }
    if (e.buttons) return; if (ui.tool === 'item') this.preview(e, ui, l); else if (ui.tool === 'opening') this.previewOpening(e, ui, l)
  }
  pu = (e: PointerEvent) => {
    const d = this.down, { ui } = get(), l = activeLevel(); this.down = null; this.orbit.enabled = !this.walking; endTag(); if (d ? d.moved || e.button !== 0 : ui.tool !== 'item' && ui.tool !== 'opening') return; if (!l) return
    if (this.walking) { const h = this.pick(e); if (h?.ref.kind === 'opening') this.toggle(l, h.ref.id); return }
    if (ui.tool === 'item') { const i = this.spot(e, ui, l); if (i) { editLevel((q) => ({ ...q, items: [...q.items, i] })); setUI({ sel: [{ kind: 'item', id: i.id }], ...(e.shiftKey ? {} : { tool: 'select' }) }) } return }
    if (ui.tool === 'opening') { const o = this.gap(e, ui, l); if (o) { editLevel((q) => ({ ...q, openings: [...q.openings, orient(q, o)] })); setUI({ sel: [{ kind: 'opening', id: o.id }], ...(e.shiftKey ? {} : { tool: 'select' }) }) } return }
    const h = d?.hit; if (ui.tool === 'paint') { if (h) paint(h.ref, ui.paint, e.shiftKey); return } if (ui.tool !== 'select') return
    if (!h) return setUI({ sel: [] }); const s: Sel = { kind: h.ref.kind, id: h.ref.id }, has = ui.sel.some((q) => q.id === s.id); setUI({ sel: e.shiftKey ? (has ? ui.sel.filter((q) => q.id !== s.id) : [...ui.sel, s]) : [s] })
  }
  toggle(l: Level, id: string) { const o = l.openings.find((q) => q.id === id); if (o) patchOpening(id, { open: o.open > 0.4 ? 0 : 0.9 }) }
  spot(e: PointerEvent, ui: UI, l: Level): Item | null {
    const t = makeItem(ui.place, 0, 0), el = elOf(t.key); if (el.z > 0.4 && el.group === 'Roofs') t.z = l.height; else if (el.z > 2.2) t.z = Math.max(0.1, l.height - SLAB - el.h)
    if (el.wall) { const h = this.pick(e, ['wall']); if (h) { const w = l.walls.find((q) => q.id === h.ref.id)!, u = unit(sub(w.b, w.a)), n: P = [-u[1], u[0]], c = this.camera.position, k = dot(sub([c.x, c.z], w.a), n) > 0 ? 1 : -1; return { ...t, ...pose(snapItem(l, t, [h.at.x + n[0] * k * 0.3, h.at.z + n[1] * k * 0.3], ui)) } } }
    const on = el.z > 0.4 && el.z < 1.3 ? this.pick(e, ['item']) : null; if (on) { const i = l.items.find((q) => q.id === on.ref.id); if (i && Math.abs(on.at.y - this.floor() - i.z - i.h) < 0.12) t.z = Math.round((i.z + i.h) * 100) / 100; return { ...t, ...pose(snapItem(l, t, [on.at.x, on.at.z], { ...ui, guides: false })) } }
    const p = this.floorAt(e); return p && dist(p, [this.orbit.target.x, this.orbit.target.z]) < 200 ? { ...t, ...pose(snapItem(l, t, p, ui)) } : null
  }
  gap(e: PointerEvent, ui: UI, l: Level): Opening | null { const h = this.pick(e, ['wall', 'opening']); if (!h || h.ref.kind !== 'wall') return null; const w = l.walls.find((q) => q.id === h.ref.id); if (!w || w.kind === 'railing') return null; const o = makeOpening(ui.place, w.id, 0), n = wallLength(w); if (n < 0.45) return null; o.w = Math.min(o.w, n - 0.1); o.h = Math.min(o.h, l.height - SLAB - o.sill - 0.05); o.at = snapOpening(l, o, w, project([h.at.x, h.at.z], w.a, w.b).t * n, ui.grid, ui.snap); return o }
  preview(e: PointerEvent, ui: UI, l: Level) { const i = this.spot(e, ui, l); this.ghost.clear(); if (i) { const o = itemObject(i); this.ghost.add(o); this.ghost.position.y = this.floor() } this.dirty = true }
  previewOpening(e: PointerEvent, ui: UI, l: Level) { const o = this.gap(e, ui, l); this.ghost.clear(); this.ghost.position.y = this.floor(); if (o) { const w = l.walls.find((q) => q.id === o.wall)!, f = openingFrame(o, w), b = new THREE.Mesh(new THREE.BoxGeometry(o.w, o.h, w.t + 0.05), PREVIEW); b.position.set(f.c[0], o.sill + o.h / 2, f.c[1]); b.rotation.y = -f.rot * RAD; this.ghost.add(b) } this.dirty = true }
  marksFor(ui: UI) {
    this.marks.clear(); const l = activeLevel(), s = this.slots.get(ui.level); if (!l || !s?.built || ui.view === 'walk') return; const y = this.floor(), frame = (w: number, h: number, d: number) => { const g = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(w, h, d)), LINE); g.renderOrder = 9; this.marks.add(g); return g }
    for (const q of ui.sel) {
      if (q.kind === 'item') { const i = l.items.find((v) => v.id === q.id); if (i) { const f = frame(i.w + 0.03, i.h + 0.03, i.d + 0.03); f.position.set(i.x, y + i.z + i.h / 2, i.y); f.rotation.y = -i.rot * RAD } }
      if (q.kind === 'wall') { const w = l.walls.find((v) => v.id === q.id); if (w) { const h = Math.min(w.h ?? 99, l.height - SLAB), f = frame(wallLength(w), h, w.t + 0.03); f.position.set((w.a[0] + w.b[0]) / 2, y + h / 2, (w.a[1] + w.b[1]) / 2); f.rotation.y = -Math.atan2(w.b[1] - w.a[1], w.b[0] - w.a[0]) } }
      if (q.kind === 'opening') { const o = l.openings.find((v) => v.id === q.id), w = o && l.walls.find((v) => v.id === o.wall); if (o && w) { const p = openingFrame(o, w), f = frame(o.w, o.h, w.t + 0.05); f.position.set(p.c[0], y + o.sill + o.h / 2, p.c[1]); f.rotation.y = -p.rot * RAD } }
      if (q.kind === 'room') { const r = roomsOf(l).rooms.find((v) => v.id === q.id); if (r) { const g = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(r.inner.map((p) => new THREE.Vector3(p[0], y + 0.03, p[1]))), LINE); this.marks.add(g) } }
      if (q.kind === 'zone') { const z = l.zones.find((v) => v.id === q.id); if (z) this.marks.add(new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(z.pts.map((p) => new THREE.Vector3(p[0], y + z.z + z.height + 0.03, p[1]))), LINE)) }
    }
  }

  // ---------- pictures and models ----------
  /** The view as a JPEG. Give a shape (width over height) to recompose it, for a page that is not shaped like the pane. */
  picture(width = 2560, shape = 0): string {
    const c = this.canvas, recompose = shape > 0 && this.camera === this.cam, w = c.clientWidth, h = recompose ? w / shape : c.clientHeight, own = this.cam.aspect; if (recompose) { this.cam.aspect = shape; if (own < 1) this.cam.zoom = Math.min(1.9, 1.02 / own); this.cam.updateProjectionMatrix() } const r = this.renderer, pr = r.getPixelRatio(), marks = this.marks.visible; this.marks.visible = false; r.setPixelRatio(1); r.setSize(width, Math.round((width * h) / w), false); this.composer?.dispose(); this.composer = null; this.ao = null
    let url: string; if (this.camera === this.cam && !r.clippingPlanes.length) { const q = this.passes(); q.setPixelRatio(1); q.setSize(width, Math.round((width * h) / w)); q.render(); url = c.toDataURL('image/jpeg', 0.92); q.dispose(); this.composer = null; this.ao = null } else { r.render(this.scene, this.camera); url = c.toDataURL('image/jpeg', 0.92) }
    this.cam.aspect = own; this.cam.zoom = 1; this.cam.updateProjectionMatrix(); this.marks.visible = marks; r.setPixelRatio(pr); this.resize(); return url
  }
  async glb(): Promise<Blob> {
    const { GLTFExporter } = await import('three/examples/jsm/exporters/GLTFExporter.js'), d = this.lastDoc!, root = new THREE.Group(); root.name = d.name; const z = elevations(d)
    d.levels.forEach((l, k) => { const s = buildShell(l, d.levels[k - 1], d.levels[k + 1]), b = bake(s.group); b.name = l.name; b.position.y = z[k]; free(s.group); for (const i of l.items) { const o = itemObject(i); o.name = elOf(i.key).name; b.add(o) } root.add(b) })
    const v = await new GLTFExporter().parseAsync(root, { binary: true }); return new Blob([v as ArrayBuffer], { type: 'model/gltf-binary' })
  }
}
const LINE = new THREE.LineBasicMaterial({ color: '#e0654f', depthTest: false, transparent: true })
const PREVIEW = new THREE.MeshBasicMaterial({ color: '#e0654f', transparent: true, opacity: 0.55, depthTest: false })
const pose = (s: { x: number; y: number; rot: number }) => ({ x: s.x, y: s.y, rot: s.rot })

/** Applies a finish to whatever was clicked. With `all`, every inside wall face of that room gets it. */
export function paint(ref: Ref, finish: string, all = false) {
  if (ref.kind === 'room') return tagRoom(ref.id, { floor: finish }); if (ref.kind === 'zone') return editLevel((l) => ({ ...l, zones: l.zones.map((z) => (z.id === ref.id ? { ...z, finish } : z)) }))
  if (ref.kind === 'wall' && ref.side) { const l = activeLevel()!, w = l.walls.find((q) => q.id === ref.id)!, rooms = roomsOf(l).rooms; const faces = new Map<string, Set<string>>([[w.id, new Set([ref.side])]]); if (all) { const u = sub(w.b, w.a), r = rooms.find((q) => q.edges.some((e) => e.wall === w.id && dot(sub(e.b, e.a), u) > 0 === (ref.side === 'left'))); for (const e of r?.edges ?? []) { const v = l.walls.find((q) => q.id === e.wall)!, s = dot(sub(e.b, e.a), sub(v.b, v.a)) > 0 ? 'left' : 'right'; faces.set(v.id, new Set([...(faces.get(v.id) ?? []), s])) } } editLevel((q) => ({ ...q, walls: q.walls.map((v) => { const f = faces.get(v.id); return f ? { ...v, ...(f.has('left') ? { left: finish, leftColor: undefined } : {}), ...(f.has('right') ? { right: finish, rightColor: undefined } : {}) } : v }) })) }
}
/** Names or changes a room. Rooms found from walls alone get a tag the first time you touch them. */
export function tagRoom(id: string, p: Partial<Level['rooms'][number]>, tag = '') {
  editLevel((l) => { if (l.rooms.some((r) => r.id === id)) return { ...l, rooms: l.rooms.map((r) => (r.id === id ? { ...r, ...p } : r)) }; const r = roomsOf(l).rooms.find((q) => q.id === id); if (!r) return l; const n = `r${Math.random().toString(36).slice(2, 9)}`; queueMicrotask(() => { if (get().ui.sel.some((s) => s.id === id)) setUI({ sel: [{ kind: 'room', id: n }] }) }); return { ...l, rooms: [...l.rooms, { id: n, at: r.label, name: 'Room', type: 'room', floor: 'vitrified', ceiling: '#f7f6f2', ...p }] } }, tag)
}
