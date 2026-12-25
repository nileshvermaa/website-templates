import {
  WebGLRenderer, Scene, PerspectiveCamera, Vector2, Vector3, Color, Mesh, MeshBasicMaterial, ShaderMaterial, PlaneGeometry, BoxGeometry, SphereGeometry,
  PMREMGenerator, NeutralToneMapping, CustomBlending, OneFactor, ZeroFactor, OneMinusSrcAlphaFactor, AddEquation, BackSide, MathUtils,
} from 'three';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';

export const { degToRad: rad, clamp, damp } = MathUtils;
export const COARSE = matchMedia('(pointer: coarse)').matches, STILL = matchMedia('(prefers-reduced-motion: reduce)');
export const PREMULTIPLIED = { transparent: true, depthWrite: false, premultipliedAlpha: true, blending: CustomBlending, blendEquation: AddEquation, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor };
export const ADDITIVE = { ...PREMULTIPLIED, blendDst: OneFactor, blendSrcAlpha: ZeroFactor, blendDstAlpha: OneFactor };   // adds light without covering the page behind the canvas

const floorShader = {
  name: 'CarFloor',
  uniforms: { color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null }, uBase: { value: new Color() }, uSolid: { value: 1 }, uMirror: { value: .5 }, uHead: { value: 0 }, uTail: { value: 0 }, uTravel: { value: 0 }, uSpeed: { value: 0 }, uLen: { value: 2.3 }, uKey: { value: 1 }, uWhite: { value: 0 } },
  vertexShader: `uniform mat4 textureMatrix; varying vec4 vUv; varying vec3 vP; void main(){ vUv = textureMatrix * vec4(position, 1.); vP = (modelMatrix * vec4(position, 1.)).xyz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
  fragmentShader: `uniform sampler2D tDiffuse; uniform vec3 uBase; uniform float uSolid, uMirror, uHead, uTail, uTravel, uSpeed, uLen, uKey, uWhite; varying vec4 vUv; varying vec3 vP;
    #include <common>
    float h2(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    float n2(vec2 p){ vec2 i = floor(p), f = fract(p); f *= f * (3. - 2. * f); return mix(mix(h2(i), h2(i + vec2(1,0)), f.x), mix(h2(i + vec2(0,1)), h2(i + vec2(1)), f.x), f.y); }
    void main(){
      vec2 uv = vUv.xy / vUv.w; vec3 V = normalize(cameraPosition - vP); float r = length(vP.xz * vec2(1.15, .8));
      // reflection gets softer with distance from the car's footprint, as on polished concrete
      vec2 q = abs(vP.xz) - vec2(.85, uLen - .25); float away = length(max(q, 0.)); float blur = .0012 + .012 * min(away, 1.6), a0 = h2(gl_FragCoord.xy) * 6.283; vec4 m = vec4(0.);
      for (int i = 0; i < 14; i++) { float t = sqrt((float(i) + .5) / 14.), a = a0 + float(i) * 2.39996; m += min(texture2D(tDiffuse, uv + vec2(cos(a) * .55, sin(a) * 1.5) * t * blur), 1.); } m /= 14.;
      float fres = .22 + .78 * pow(1. - max(V.y, 0.), 4.), k = uMirror * fres * smoothstep(5.2, 1.6, r) * (1. - .55 * uSpeed);
      float grain = n2(vP.xz * 9.) * .5 + n2(vP.xz * 34.) * .5, streak = n2(vec2(vP.x * 26., (vP.z + uTravel) * .55)) * n2(vec2(vP.x * 90., (vP.z + uTravel) * .9));
      float body = uSolid * smoothstep(8.5, 1.2, r);
      vec3 base = uBase * mix((.9 + .2 * grain) * (uKey * exp(-r * r * .06) + .1), .985 + .03 * grain, uWhite) * mix(1., .55 + 1.7 * streak, uSpeed);
      vec3 col = base * body + m.rgb * k; float al = clamp(body + m.a * k * .9, 0., 1.);
      // light thrown by the lamps
      float z = vP.z - uLen, head = 0.; if (z > 0.) { for (float s = -1.; s < 2.; s += 2.) { float x = vP.x - s * (.72 + z * .05); head += exp(-x * x / (.03 + z * z * .09 + z * .12)) * smoothstep(0., 1.5, z) * exp(-z * .42); } }
      float zt = -vP.z - uLen; float tail = exp(-vP.x * vP.x * .9) * smoothstep(-.7, .5, zt) * exp(-max(zt, 0.) * 2.2);
      vec3 glow = (vec3(.86,.93,1.) * head * uHead * .55 + vec3(1.,.04,.015) * tail * uTail * .3) * (.75 + .5 * grain);
      col += glow; al = clamp(al + max(glow.r, glow.b) * .7, 0., 1.);
      gl_FragColor = vec4(col / max(al, .001), al);   // encode the colour first, then premultiply, or half-covered areas turn too bright
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      gl_FragColor.rgb = (gl_FragColor.rgb + (h2(gl_FragCoord.xy + 3.1) - .5) / 255.) * al;
    }`,
};

/** Studio, camera, dragging, pausing and resolution control shared by <car-scene> and <asset-3d>. Subclasses supply load(), step(), draw(), tap() and distance views. */
export class Stage extends HTMLElement {
  connectedCallback() {
    const root = this.shadowRoot ?? this.attachShadow({ mode: 'open' });
    root.innerHTML = `<style>:host{display:block;position:relative;overflow:hidden}
      canvas{position:absolute;inset:0;width:100%;height:100%;display:block;opacity:0;transition:opacity .6s ease}
      :host([interactive]) canvas{cursor:grab;touch-action:pan-y}</style><canvas aria-hidden="true"></canvas>`;
    this.canvas = root.querySelector('canvas');
    try { this.gl = new WebGLRenderer({ canvas: this.canvas, antialias: true, alpha: true, powerPreference: 'high-performance' }); }
    catch (e) { this.dispatchEvent(new CustomEvent('unsupported', { detail: e })); return; }   // host background stays visible
    this.gl.toneMapping = NeutralToneMapping; this.gl.setClearColor(0, 0);
    this.ratio = Math.min(devicePixelRatio || 1, COARSE ? 1.75 : 2);
    this.scene = new Scene(); this.camera = new PerspectiveCamera(24, 1, .1, 80); this.camera.layers.enable(1);
    this.mouse = new Vector2(); this.look = new Vector2(); this.orbit = new Vector2(); this.vel = new Vector2(); this.time = 0; this.travel = 0; this.turn = 0;
    this.now = {}; this.cam = null; this.base = new Color();
    this.setup?.(); this.buildStage(); this.events(); this.load();
  }

  disconnectedCallback() {
    if (!this.gl) return;
    this.abort.abort(); this.ro.disconnect(); this.io.disconnect(); this.gl.setAnimationLoop(null); this.job++;
    this.scene.traverse(o => { o.geometry?.dispose(); o.material?.dispose?.(); }); this.floor.dispose(); for (const e of Object.values(this.envs)) e.dispose();
    this.gl.dispose(); this.gl.forceContextLoss(); this.gl = null; this.ready = this.running = false;
  }

  attributeChangedCallback(name, a, b) {
    if (!this.gl || a === b) return;
    if (name === this.constructor.source) { this.canvas.style.opacity = 0; clearTimeout(this.swap); this.swap = setTimeout(() => this.gl && this.load(), this.ready ? 450 : 0); return; }
    if (name === 'view') { this.orbit.set(0, 0); this.vel.set(0, 0); this.turn = 0; }
    if (name === 'stage') this.setStage();
    if (name === 'x' || name === 'y' || name === 'size') this.layout();
    if (STILL.matches) this.draw();
  }

  num(name, fallback) { const v = parseFloat(this.getAttribute(name)); return Number.isFinite(v) ? v : fallback; }
  events() {
    this.abort = new AbortController(); const on = { signal: this.abort.signal, passive: true };
    addEventListener('pointermove', e => {
      const b = this.getBoundingClientRect(); this.mouse.set(clamp((e.clientX - b.left) / b.width * 2 - 1, -1, 1), clamp((e.clientY - b.top) / b.height * 2 - 1, -1, 1));
      if (!this.held) return;
      this.vel.set((e.clientX - this.held[0]) * -.32, (e.clientY - this.held[1]) * .16); this.orbit.add(this.vel); this.moved += Math.abs(e.clientX - this.held[0]) + Math.abs(e.clientY - this.held[1]); this.held = [e.clientX, e.clientY]; if (STILL.matches) this.draw();
    }, on);
    this.canvas.addEventListener('pointerdown', e => { if (this.hasAttribute('interactive')) { this.held = [e.clientX, e.clientY]; this.moved = 0; this.canvas.style.cursor = 'grabbing'; } }, on);
    addEventListener('pointerup', () => { if (this.held && this.moved < 6) this.tap(); this.release(); }, on); addEventListener('pointercancel', () => this.release(), on);
    document.addEventListener('visibilitychange', () => this.toggle(), on); STILL.addEventListener('change', () => this.toggle(), on);
    this.ro = new ResizeObserver(() => { this.layout(); this.toggle(); if (STILL.matches) this.draw(); }); this.ro.observe(this);
    this.io = new IntersectionObserver(([e]) => { this.visible = e.isIntersecting; this.toggle(); }); this.io.observe(this);
  }
  release() { this.held = null; this.canvas.style.cursor = ''; }

  // ---------- studio ----------
  buildStage() {
    const room = this.room = (sky, floor, panels) => {
      const pm = new PMREMGenerator(this.gl), s = new Scene(); s.add(new Mesh(new SphereGeometry(20, 32, 16), new ShaderMaterial({ side: BackSide, uniforms: { a: { value: new Color(sky) }, b: { value: new Color(floor) } }, vertexShader: 'varying vec3 v; void main(){ v = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
        fragmentShader: 'varying vec3 v; uniform vec3 a, b; void main(){ gl_FragColor = vec4(mix(b, a, smoothstep(-.06, .5, v.y)), 1.); }' })));
      for (const [x, y, z, w, h, d, p, c = '#ffffff'] of panels) { const m = new Mesh(new BoxGeometry(w, h, d), new MeshBasicMaterial({ color: new Color(c).multiplyScalar(p) })); m.position.set(x, y, z); s.add(m); }
      const e = pm.fromScene(s, .012, .1, 60, { size: COARSE ? 256 : 512 }); s.traverse(o => { o.geometry?.dispose(); o.material?.dispose(); }); pm.dispose(); return e;
    };
    this.envs = {
      studio: room('#0a0c10', '#030304', [[0, 9, 0, 5, .2, 11, 5.5], [-9.5, 3.4, 1, .2, 2.6, 13, 4.2, '#eef4ff'], [9.5, 3.2, -1, .2, 2, 13, 3.4, '#fff4e6'], [0, 2.6, 13, 9, 1.5, .2, 2.2], [0, 3, -13, 10, 1.2, .2, 4, '#dfeaff'], [-8, 5, -9, .2, 3, 4, 5], [8, 5, -9, .2, 3, 4, 5]]),
      white: room('#c9d0d8', '#8d9196', [[0, 9, 0, 9, .2, 13, 3], [-12, 4, 0, .2, 5, 15, 1.7], [12, 4, 0, .2, 5, 15, 1.7], [-11, .9, 0, .2, 1.1, 18, .02], [11, .9, 0, .2, 1.1, 18, .02], [0, .9, 13, 12, 1, .2, .03], [0, .9, -13, 12, 1, .2, .03]]),
    };
    this.back = new Mesh(new PlaneGeometry(2, 2), new ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: { uBase: { value: this.base }, uKey: { value: 1 }, uAspect: { value: 1 }, uWhite: { value: 0 } },
      vertexShader: 'varying vec2 v; void main(){ v = position.xy; gl_Position = vec4(position.xy, 1., 1.); }',
      fragmentShader: `varying vec2 v; uniform vec3 uBase; uniform float uKey, uAspect, uWhite; void main(){ vec2 p = v * vec2(uAspect, 1.) * .55; float g = exp(-dot(p - vec2(0., .16), p - vec2(0., .16)) * 2.1);
        gl_FragColor = vec4(uBase * mix(.07 + g * .62 * uKey, .985 - .2 * smoothstep(.35, 1.2, length(p - vec2(0., -.1))), uWhite), 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        gl_FragColor.rgb += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - .5) / 255.; }` }));
    this.back.frustumCulled = false; this.back.renderOrder = -10; this.back.layers.set(1); this.scene.add(this.back);
    this.floor = new Reflector(new PlaneGeometry(34, 34), { textureWidth: 1024, textureHeight: 1024, multisample: 4, clipBias: .002, shader: floorShader });
    this.floor.rotation.x = -Math.PI / 2; this.floor.renderOrder = -5; this.floor.layers.set(1); Object.assign(this.floor.material, PREMULTIPLIED); this.scene.add(this.floor);
    this.setStage();
  }

  setStage() {
    const s = this.getAttribute('stage') || 'studio', white = s === 'white'; this.stage = s;
    this.scene.environment = this.envs[white ? 'white' : 'studio'].texture; this.back.visible = s !== 'none'; this.base.set(white ? '#dcdee1' : '#3a3c40');
    const u = this.floor.material.uniforms; u.uBase.value.set(white ? '#dcdee1' : '#34363a'); u.uSolid.value = s === 'none' ? 0 : 1; u.uMirror.value = white ? .3 : .75; u.uWhite.value = +white; this.back.material.uniforms.uWhite.value = +white;
  }

  layout() {
    const w = this.clientWidth, h = this.clientHeight; if (!w || !h || !this.gl) return;
    this.gl.setPixelRatio(this.ratio); this.gl.setSize(w, h, false); this.camera.aspect = w / h; this.back.material.uniforms.uAspect.value = w / h;
    const k = Math.min(1, 1400 / Math.max(w, h)) * Math.min(this.ratio, 1.5) * .75; this.floor.getRenderTarget().setSize(Math.max(64, w * k | 0), Math.max(64, h * k | 0));
    this.camera.updateProjectionMatrix(); const e = this.camera.projectionMatrix.elements; e[8] = 1 - 2 * this.num('x', .5); e[9] = 2 * this.num('y', .5) - 1; this.camera.projectionMatrixInverse.copy(this.camera.projectionMatrix).invert();
  }
  distance(v) { const t = Math.tan(rad(this.camera.fov / 2)); return Math.max(v.w / (t * this.camera.aspect * .9), v.h / (t * .86)) / this.num('size', 1) + v.w * .45; }

  /** Move between views on a sphere, never through the subject. */
  aim(view, dt, shake = 0) {
    const want = { az: view.az, el: view.el, d: this.distance(view), at: new Vector3(...view.at) }, c = this.cam ??= { ...want, at: want.at.clone() }, k = dt ? 1 - Math.exp(-dt * 3.2) : 1;
    c.az += (((want.az - c.az + 540) % 360 + 360) % 360 - 180) * k; c.el += (want.el - c.el) * k; c.d += (want.d - c.d) * k; c.at.lerp(want.at, k);
    this.orbit.y = clamp(this.orbit.y, 1.5 - view.el, 80 - view.el);
    const az = rad(c.az + this.orbit.x + this.turn - this.look.x * 5), el = Math.max(rad(1.2), rad(c.el + this.orbit.y + this.look.y * 2.2)), cam = this.camera;
    cam.position.set(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)).multiplyScalar(c.d).add(c.at); cam.position.y += shake; cam.lookAt(c.at); cam.updateMatrixWorld();
  }

  // ---------- loop ----------
  toggle() {
    if (!this.gl) return;
    const run = !!(this.ready && this.visible && !document.hidden && !STILL.matches && this.clientWidth); if (run === !!this.running) return;
    this.running = run; this.last = 0; this.gl.setAnimationLoop(run ? t => this.tick(t) : null); if (!run && this.ready && STILL.matches) this.draw();
  }

  tick(now) {
    const ms = this.last ? now - this.last : 16; this.last = now; const dt = Math.min(ms, 60) / 1000;
    this.time += dt; this.step(dt);
    if (!this.held) { this.orbit.add(this.vel); this.vel.multiplyScalar(Math.exp(-dt * 4)); } this.turn += dt * this.num('spin', 0); this.look.lerp(this.mouse, 1 - Math.exp(-dt * 2.4));
    this.draw(dt);
    if (ms < 250) { this.slow = (this.slow ?? 16) * .97 + ms * .03; this.frames = (this.frames || 0) + 1; }   // slow GPU: lower the resolution instead of dropping frames
    if (this.frames > 90 && this.slow > 27 && this.ratio > .8) { this.ratio = Math.max(.75, this.ratio * .8); this.frames = 0; this.slow = 16; this.layout(); }
  }
}
