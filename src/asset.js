import { Group, DirectionalLight, Mesh, PlaneGeometry, ShaderMaterial, Raycaster, Vector2, PCFShadowMap, Color } from 'three';
import { Stage, PREMULTIPLIED, COARSE, damp } from './stage.js';
import watch from './pieces/watch.js';
import diamond from './pieces/diamond.js';
import blackHole from './pieces/black-hole.js';
import liquid from './pieces/liquid.js';
import turbofan from './pieces/turbofan.js';
import servers from './pieces/servers.js';
import processor from './pieces/processor.js';
import lens from './pieces/lens.js';
import turntable from './pieces/turntable.js';
import ocean from './pieces/ocean.js';

/* Each piece: { name, views, toggles: { attribute: [label, seconds to settle] }, build(stage) }.
   build returns { group?, sky?, shadow?, update(state, time, dt), tap?(object) }. A piece with a sky shader fills the frame and needs no studio. */
export const PIECES = { watch, diamond, 'black-hole': blackHole, 'liquid-metal': liquid, turbofan, servers, processor, lens, turntable, ocean };
export const TOGGLES = [...new Set(Object.values(PIECES).flatMap(p => Object.keys(p.toggles)))];

class AssetScene extends Stage {
  static source = 'piece';
  static observedAttributes = ['piece', 'color', 'view', 'stage', 'x', 'y', 'size', 'spin', 'interactive', ...TOGGLES];

  get spec() { return PIECES[this.getAttribute('piece')] || PIECES.watch; }
  get viewSpec() { return this.spec.views[this.getAttribute('view')] || this.spec.views.hero; }

  load() {
    this.ready = false; this.toggle();
    if (this.group) { this.scene.remove(this.group); this.group.traverse(o => { o.dispose?.(); o.geometry?.dispose(); for (const m of [o.material].flat()) if (m) { for (const v of Object.values(m)) if (v?.isTexture) v.dispose(); m.dispose(); } }); }
    const spec = this.spec; this.group = new Group(); this.piece = spec.build(this); this.now = Object.fromEntries(Object.keys(spec.toggles).map(k => [k, +this.hasAttribute(k)]));
    if (this.piece.sky) { this.sky = new Mesh(new PlaneGeometry(2, 2), this.piece.sky); this.sky.frustumCulled = false; this.sky.layers.set(1); this.group.add(this.sky); }
    else {
      this.gl.shadowMap.enabled = true; this.gl.shadowMap.type = PCFShadowMap;
      const key = new DirectionalLight('#fff6ea', 3); key.position.set(2.6, 5, 3.4); key.castShadow = true; key.shadow.mapSize.setScalar(COARSE ? 1024 : 2048); key.shadow.radius = 5; key.shadow.normalBias = .012; key.shadow.bias = -.0004;
      Object.assign(key.shadow.camera, { left: -2.6, right: 2.6, top: 2.6, bottom: -2.6, near: 1, far: 12 }); key.target.position.set(0, .8, 0); this.group.add(key, key.target, this.piece.group);
      this.piece.group.traverse(o => { if (o.isMesh && !o.material.transparent) o.castShadow = o.receiveShadow = true; });
      if (this.piece.shadow) this.group.add(this.ground(...this.piece.shadow));
    }
    this.camera.fov = spec.fov ?? 24; this.scene.add(this.group); this.setStage(); this.cam = null; this.orbit.set(0, 0); this.vel.set(0, 0); this.turn = 0; this.layout();
    this.ready = true; this.last = 0; this.draw(); this.canvas.style.opacity = 1; this.toggle(); this.dispatchEvent(new Event('ready'));
  }

  setStage() { super.setStage(); const sky = !!this.piece?.sky; this.floor.visible = !sky; if (sky) this.back.visible = false; }

  /** Soft contact shadow: half width, half depth, corner radius, how far it spreads, strength. */
  ground(w, d, r, soft, power) {
    const m = new Mesh(new PlaneGeometry(w * 2 + soft * 4, d * 2 + soft * 4), new ShaderMaterial({ ...PREMULTIPLIED, uniforms: { b: { value: new Vector2(w, d) }, k: { value: [r, soft, power] } },
      vertexShader: 'varying vec2 p; void main(){ p = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: 'varying vec2 p; uniform vec2 b; uniform float k[3]; void main(){ vec2 q = abs(p) - b + k[0]; float s = length(max(q, 0.)) + min(max(q.x, q.y), 0.) - k[0]; float a = smoothstep(k[1], -k[1], s); gl_FragColor = vec4(0., 0., 0., a * a * k[2]); }' }));
    m.rotation.x = -Math.PI / 2; m.position.y = .002; m.renderOrder = -4; m.layers.set(1); return m;
  }

  tap() {
    if (!this.ready) return;
    let key = Object.keys(this.spec.toggles)[0];
    if (this.piece.group) {
      const r = new Raycaster(); r.setFromCamera(new Vector2(this.mouse.x, -this.mouse.y), this.camera); const hit = r.intersectObject(this.piece.group, true)[0]; if (!hit) return;
      for (let o = hit.object; o; o = o.parent) if (o.userData.toggle) { key = o.userData.toggle; break; }
    }
    this.toggleAttribute(key);
    this.dispatchEvent(new CustomEvent('change', { detail: Object.fromEntries(Object.keys(this.spec.toggles).map(k => [k, this.hasAttribute(k)])) }));
  }

  step(dt) { for (const [k, [, seconds]] of Object.entries(this.spec.toggles)) this.now[k] = damp(this.now[k], +this.hasAttribute(k), 3 / seconds, dt); }

  draw(dt = 0) {
    if (!this.piece || !this.clientWidth) return;
    if (!dt) for (const k in this.now) this.now[k] = +this.hasAttribute(k);
    this.aim(this.viewSpec, dt);
    const c = this.getAttribute('color'); if (c && this.piece.color) this.piece.color.lerp(this.tint = (this.tint ?? new Color()).set(c), dt ? 1 - Math.exp(-dt * 5) : 1);
    this.scene.environmentIntensity = this.stage === 'white' ? .8 : 1.7; const f = this.floor.material.uniforms; f.uKey.value = 1.5; f.uLen.value = 1.1;
    this.piece.update(this.now, this.time, dt);
    if (this.sky) { const u = this.sky.material.uniforms; u.uTime.value = this.time; u.uEye.value.copy(this.camera.position); u.uUnproject.value.copy(this.camera.projectionMatrixInverse); u.uCam.value.copy(this.camera.matrixWorld); }
    this.gl.render(this.scene, this.camera);
  }
}
customElements.get('asset-3d') || customElements.define('asset-3d', AssetScene);
