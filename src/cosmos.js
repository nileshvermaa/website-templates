import {
  WebGLRenderer, Scene, PerspectiveCamera, Vector2, Vector3, Vector4, Quaternion, Color, Mesh, Points, LineLoop, Group,
  SphereGeometry, PlaneGeometry, RingGeometry, BufferGeometry, Float32BufferAttribute, ShaderMaterial, Texture, DataTexture,
  WebGLRenderTarget, HalfFloatType, RGBAFormat, RedFormat, SRGBColorSpace, NoColorSpace, RepeatWrapping, ClampToEdgeWrapping,
  LinearMipmapLinearFilter, AdditiveBlending, CustomBlending, OneFactor, OneMinusSrcAlphaFactor, BackSide, DoubleSide, MathUtils,
} from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import * as S from './shaders.js';

/* x, y: centre of the body, 0-1 from the top left. size: diameter relative to the short side of the element.
   d: camera distance in radii (near 1 = low orbit). sun: light direction (x right, y up, z toward the viewer).
   flare: [screen angle in degrees, distance from centre in limb radii, strength, size]. spin: degrees per second. */
export const SCENES = {
  sunrise: { body: 'earth', x: .34, y: .56, size: 1.4, d: 3.6, lat: 27, lon: -92, roll: -10, sun: [.86, .3, -.42], flare: [20, 1.012, 1, 1], spin: .4, city: 1.25, halo: .8 },
  globe: { body: 'earth', x: .5, y: .5, size: .78, d: 5, lat: 20, lon: 84, roll: 0, sun: [.78, .22, .6], spin: 1.2, halo: .5 },
  horizon: { body: 'earth', x: .5, y: 2.36, size: 3.7, d: 1.36, lat: 17, lon: 0, roll: 0, sun: [-.78, .56, -.26], spin: .3, city: 1.1, moonlight: .03, haze: .0024, halo: .35 },
  pacific: { body: 'earth', x: .5, y: .5, size: .62, d: 4, lat: 6, lon: -158, roll: 12, sun: [-.08, .3, 1], spin: 1.2, power: 1.35, glow: 1.25, halo: 1.5 },
  dawn: { body: 'earth', x: .5, y: .99, size: 1.02, d: 3.4, lat: 24, lon: 92, roll: 8, sun: [0, .55, -.83], flare: [90, 1.0, .5, .75], spin: .7, city: 1, glow: 1.5, halo: 2.2 },
  moon: { body: 'moon', x: .5, y: .5, size: .8, d: 6, lat: 4, lon: -8, roll: -6, sun: [-.72, .28, .56], spin: 1 },
  earthrise: { body: 'moon', x: .5, y: 2.3, size: 3.1, d: 4, lat: -20, lon: 150, roll: 0, sun: [-.74, .5, .45], spin: .25, detail: .25, power: 1.3,
    second: { x: .62, y: .34, size: .27, lat: 8, lon: -40, roll: -25 } },
  'solar-system': { body: 'system', x: .5, y: .5, size: 1, spin: 1 },
};

const PLANETS = [ // name, radius, orbit, start angle, axial tilt, day speed, rim tint
  ['mercury', .20, 3.0, 2.2, 0, .1, 0x000000], ['venus', .37, 4.4, 4.9, 3, -.08, 0x3a2a12], ['earth', .42, 6.2, 6.05, 23, .35, 0],
  ['mars', .29, 8.0, 3.35, 25, .33, 0x2a120a], ['jupiter', 1.2, 11.8, 2.55, 3, .6, 0x1c1610], ['saturn', .98, 16.2, .42, 26.7, .55, 0x1c1810],
  ['uranus', .62, 20.4, 2.75, 82, .4, 0x10303a], ['neptune', .6, 24.2, 1.75, 28, .4, 0x0a1e4a]];

const { degToRad: rad, clamp, smoothstep } = MathUtils;
const Y = new Vector3(0, 1, 0), X = new Vector3(1, 0, 0), Z = new Vector3(0, 0, 1), O = new Vector3();
const COARSE = matchMedia('(pointer: coarse)').matches, STILL = matchMedia('(prefers-reduced-motion: reduce)');
const q = (axis, a) => new Quaternion().setFromAxisAngle(axis, a);
// tilt of the globe that puts `lat` in the middle of the view, with north rotated by `roll`
const pose = (lat, roll) => q(Z, rad(roll)).multiply(q(X, rad(lat)));
const facing = lon => q(Y, rad(-90 - lon));

class CosmosScene extends HTMLElement {
  static observedAttributes = ['scene', 'x', 'y', 'size', 'speed', 'quality', 'interactive'];

  connectedCallback() {
    const root = this.shadowRoot ?? this.attachShadow({ mode: 'open' });
    root.innerHTML = `<style>:host{display:block;position:relative;overflow:hidden;background:#010207}
      canvas{position:absolute;inset:0;width:100%;height:100%;display:block;opacity:0;transition:opacity 1.2s ease}
      :host([interactive]) canvas{cursor:grab;touch-action:pan-y}</style><canvas aria-hidden="true"></canvas>`;
    this.canvas = root.querySelector('canvas');
    try {
      this.gl = new WebGLRenderer({ canvas: this.canvas, antialias: false, powerPreference: 'high-performance' });
    } catch (e) { this.dispatchEvent(new CustomEvent('unsupported', { detail: e })); return; }  // host background stays visible
    this.time = 0; this.mouse = new Vector2(); this.look = new Vector2(); this.drag = new Vector2(); this.vel = new Vector2();
    this.ratio = Math.min(devicePixelRatio || 1, COARSE ? 1.75 : 2);
    this.abort = new AbortController(); const on = { signal: this.abort.signal, passive: true };
    addEventListener('pointermove', e => {
      const b = this.getBoundingClientRect();
      this.mouse.set(clamp((e.clientX - b.left) / b.width * 2 - 1, -1, 1), clamp((e.clientY - b.top) / b.height * 2 - 1, -1, 1));
      if (this.held) { this.vel.set((e.clientX - this.held[0]) * .16, (e.clientY - this.held[1]) * .1); this.drag.add(this.vel); this.held = [e.clientX, e.clientY]; if (STILL.matches) this.draw(); }
    }, on);
    this.canvas.addEventListener('pointerdown', e => { if (this.hasAttribute('interactive')) { this.held = [e.clientX, e.clientY]; this.canvas.style.cursor = 'grabbing'; } }, on);
    for (const t of ['pointerup', 'pointercancel']) addEventListener(t, () => { this.held = null; this.canvas.style.cursor = ''; }, on);
    document.addEventListener('visibilitychange', () => this.toggle(), on);
    STILL.addEventListener('change', () => this.toggle(), on);
    this.ro = new ResizeObserver(() => { this.layout(); this.toggle(); if (STILL.matches) this.draw(); }); this.ro.observe(this);
    this.io = new IntersectionObserver(([e]) => { this.visible = e.isIntersecting; this.toggle(); }); this.io.observe(this);
    this.build();
  }

  disconnectedCallback() {
    if (!this.gl) return;
    this.abort.abort(); this.ro.disconnect(); this.io.disconnect(); this.gl.setAnimationLoop(null);
    this.clear(); this.gl.dispose(); this.gl.forceContextLoss(); this.gl = null;
  }

  attributeChangedCallback(name, a, b) {
    if (!this.gl || a === b) return;
    if (name === 'scene' || name === 'quality') { this.canvas.style.opacity = 0; clearTimeout(this.swap); this.swap = setTimeout(() => this.gl && this.build(), this.ready ? 500 : 0); }
    else if (name !== 'speed' && name !== 'interactive') { this.layout(); if (STILL.matches) this.draw(); }
  }

  num(name, fallback) { const v = parseFloat(this.getAttribute(name)); return Number.isFinite(v) ? v : fallback; }

  // ---------- resources ----------
  clear() {
    this.job = (this.job || 0) + 1; this.ready = false;           // stale texture loads check this number
    this.scene?.traverse(o => { o.geometry?.dispose(); o.material?.dispose(); });
    for (const t of this.textures || []) t.dispose();
    this.composer?.passes.forEach(p => p.dispose?.()); this.composer?.dispose();
    this.textures = new Set(); this.queue = [];
  }

  /** Assign a texture to a uniform now (or when it arrives). `srgb` maps hold colour, `gray` maps use one channel to save GPU memory. */
  async tex(uniform, file, kind = 'srgb') {
    const job = this.job, url = new URL(file, new URL(this.getAttribute('assets') || './textures/', this.hasAttribute('assets') ? document.baseURI : import.meta.url));
    const res = await fetch(url); if (!res.ok) throw new Error(`cosmos-scene: ${url} returned ${res.status}`);
    const img = await createImageBitmap(await res.blob(), { imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
    if (job !== this.job) { img.close(); return; }
    const t = new Texture(img); t.flipY = false; t.wrapS = RepeatWrapping; t.wrapT = ClampToEdgeWrapping;
    t.minFilter = LinearMipmapLinearFilter; t.anisotropy = Math.min(8, this.gl.capabilities.getMaxAnisotropy());
    t.colorSpace = kind === 'srgb' ? SRGBColorSpace : NoColorSpace; if (kind === 'gray') t.format = RedFormat;
    t.needsUpdate = true; t.onUpdate = () => img.close();
    this.gl.initTexture(t); this.textures.add(t);
    const old = uniform.value; uniform.value = t;
    if (this.textures.delete(old)) old.dispose();
    if (STILL.matches && this.ready) this.draw();
  }

  material(frag, uniforms, extra = {}) {
    return new ShaderMaterial({ vertexShader: S.bodyVert, fragmentShader: frag, ...extra, uniforms: {
      uTime: this.uTime, uCenter: { value: new Vector3() }, uSun: { value: new Vector3(0, 0, 1) }, uAxis: { value: new Vector3(0, 1, 0) }, uRadius: { value: 1 },
      uSunPower: { value: 1.75 }, ...uniforms } });
  }

  blank() { const t = new DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1, RGBAFormat); t.needsUpdate = true; return { value: t }; }

  /** A body = tilted group > spinning mesh, plus shells (atmosphere, rings) that share its centre, sun and axis. */
  body(kind, { name = kind, tilt = new Quaternion(), detail = 0, power, city = 1, moonlight = .012, glow = 1, haze = .0036, rim = 0, segments = 256 } = {}) {
    const g = new Group(); g.quaternion.copy(tilt);
    const geo = new SphereGeometry(1, segments, segments / 2), u = {};
    let frag = S.planetFrag;
    if (kind === 'earth') { Object.assign(u, { uDay: this.blank(), uNight: this.blank(), uClouds: this.blank(), uOcean: this.blank(), uNormal: this.blank(), uCloudShift: { value: 0 }, uCity: { value: city }, uMoonlight: { value: moonlight } }); frag = S.earthFrag; }
    else if (kind === 'moon') { Object.assign(u, { uDay: this.blank(), uNormal: this.blank(), uDetail: { value: detail } }); frag = S.moonFrag; }
    else if (kind === 'sun') { u.uDay = this.blank(); frag = S.sunFrag; }
    else Object.assign(u, { uDay: this.blank(), uRing: this.blank(), uHasRing: { value: name === 'saturn' ? 1 : 0 }, uRim: { value: new Color(rim) } });
    const mesh = new Mesh(geo, this.material(frag, u)); g.add(mesh);
    const parts = [mesh];
    if (kind === 'earth') {
      const H = haze, air = new Mesh(new SphereGeometry(1 + H * 9, segments, segments / 2), this.material(S.airFrag,
        { uH: { value: H }, uDepth: { value: 1 }, uAirglow: { value: .22 * glow }, uTint: { value: new Color(.62, .88, 1.12).multiplyScalar(glow) } },
        { transparent: true, depthWrite: false, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor }));
      air.renderOrder = 2; g.add(air); parts.push(air);
    }
    if (name === 'saturn') {
      const ring = new Mesh(new RingGeometry(1.24, 2.27, 256, 1), this.material(S.ringFrag, { uRing: mesh.material.uniforms.uRing }, { transparent: true, side: DoubleSide, depthWrite: false }));
      ring.rotation.x = Math.PI / 2; ring.renderOrder = 1; g.add(ring); parts.push(ring);
    }
    if (power) for (const p of parts) p.material.uniforms.uSunPower.value = power;
    this.scene.add(g);
    const b = { g, mesh, u, parts, kind, sync(sun) {
      g.updateWorldMatrix(true, true); const axis = Y.clone().applyQuaternion(g.quaternion);
      for (const p of parts) { const v = p.material.uniforms; v.uCenter.value.copy(g.position); v.uRadius.value = g.scale.x; v.uAxis.value.copy(axis); v.uSun.value.copy(sun); }
    } };
    this.bodies.push(b); return b;
  }

  /** Load the 2k maps first so something shows fast, then queue sharper ones if this body is big enough on screen to need them. */
  async maps(b, k) {
    const set = n => b.kind === 'earth'
      ? [[b.u.uDay, `earth_day_${n}k.webp`], [b.u.uClouds, `earth_clouds_${n}k.webp`, 'gray'], [b.u.uNight, `earth_night_${n}k.webp`, 'gray'],
         [b.u.uOcean, `earth_ocean_${Math.min(n, 4)}k.webp`, 'gray'], [b.u.uNormal, `earth_normal_${Math.min(n, 4)}k.webp`, 'data']]
      : [[b.u.uDay, `moon_${n}k.webp`], [b.u.uNormal, `moon_normal_${Math.min(n, 4)}k.webp`, 'data']];
    await Promise.all(set(2).map(a => this.tex(...a)));
    if (k > 2) this.queue.push(...set(k));
  }

  tier() {
    const want = { low: 2, medium: 4, high: 8 }[this.getAttribute('quality')];
    const cap = this.gl.capabilities.maxTextureSize >= 8192 ? 8 : 4;
    if (want) return Math.min(want, cap);
    const texels = 2 * Math.PI * this.magnify * this.ratio, limit = COARSE || navigator.deviceMemory <= 4 ? 4 : cap;
    return Math.min(texels > 5200 ? 8 : texels > 1700 ? 4 : 2, limit);
  }

  // ---------- scene ----------
  async build() {
    this.clear(); const job = this.job;
    const name = this.getAttribute('scene') || 'sunrise', cfg = this.cfg = SCENES[name] || SCENES.sunrise;
    this.scene = new Scene(); this.camera = new PerspectiveCamera(35, 1, .02, 2000); this.uTime = { value: 0 };
    this.bodies = []; this.drag.set(0, 0); this.vel.set(0, 0); this.angle = 0; this.time = 0; this.main = this.second = this.system = null;
    this.sun = new Vector3(...(cfg.sun || [0, 0, 1])).normalize();
    const loads = [this.addSky()];
    if (cfg.body === 'system') loads.push(...this.addSystem());
    else {
      this.main = this.body(cfg.body, { ...cfg, tilt: pose(cfg.lat, cfg.roll), segments: 384 });
      if (cfg.second) this.second = this.body('earth', { tilt: pose(cfg.second.lat, cfg.second.roll), power: 1.9 });
    }
    const target = new WebGLRenderTarget(4, 4, { type: HalfFloatType, samples: 4 });
    this.composer = new EffectComposer(this.gl, target);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.composer.addPass(new UnrealBloomPass(new Vector2(4, 4), cfg.body === 'system' ? .35 : .22, .6, 1));
    this.final = new ShaderPass(new ShaderMaterial({ vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }', fragmentShader: S.finalFrag,
      uniforms: { tDiffuse: { value: null }, uRes: { value: new Vector2() }, uFlarePos: { value: new Vector2() }, uFlare: { value: 0 }, uHalo: { value: new Vector4() }, uHaloDir: { value: new Vector2() }, uFlareSize: { value: 1 }, uTime: this.uTime, uExposure: { value: .92 } } }));
    this.composer.addPass(this.final);
    this.layout();
    if (this.main) loads.push(this.maps(this.main, this.tier()));
    if (this.second) loads.push(this.maps(this.second, 4));
    try { await Promise.all(loads); } catch (e) { if (job === this.job) { console.error(e); this.dispatchEvent(new CustomEvent('error', { detail: e })); } }
    if (job !== this.job) return;
    this.ready = true; this.last = 0; this.draw(); this.canvas.style.opacity = 1; this.toggle();
    this.dispatchEvent(new Event('ready'));
    for (const a of this.queue.splice(0)) {                       // one at a time keeps upload stalls short
      if (job !== this.job) return;
      try { await this.tex(...a); } catch (e) { console.warn(e); }
    }
    if (job === this.job) this.dispatchEvent(new Event('sharp'));
  }

  addSky() {
    const sys = this.cfg.body === 'system', u = { uDay: this.blank(), uSky: { value: sys ? 1.2 : 1.9 }, uWide: { value: sys ? 1.5 : 3.2 }, uMeteorT: { value: 0 }, uMeteorA: { value: new Vector3() }, uMeteorB: { value: new Vector3() } };
    this.sky = new Mesh(new SphereGeometry(1500, 48, 24), new ShaderMaterial({ vertexShader: S.bodyVert, fragmentShader: S.skyFrag, uniforms: u, side: BackSide, depthWrite: false, depthTest: false }));
    this.sky.renderOrder = -2; this.sky.rotation.set(.1, 1.45, .62, 'ZXY'); this.scene.add(this.sky);
    this.nextMeteor = 5;
    const n = 9000, pos = [], col = [], size = [], phase = [], c = new Color(), v = new Vector3();
    for (let i = 0; i < n; i++) {
      v.randomDirection().multiplyScalar(1000); pos.push(v.x, v.y, v.z);
      const mag = Math.pow(Math.random(), 13), t = Math.random();   // few bright stars, many faint ones
      c.setRGB(1, 1, 1).lerp(t < .3 ? new Color(1, .72, .45) : new Color(.55, .74, 1), Math.random() * .7).multiplyScalar(.13 + .3 * Math.random() + mag * 2.4);
      col.push(c.r, c.g, c.b); size.push(1.7 + mag * 3.4 + (mag > .55 ? mag * 9 : 0) + Math.random() * .7); phase.push(Math.random());
    }
    const g = new BufferGeometry(); g.setAttribute('position', new Float32BufferAttribute(pos, 3)); g.setAttribute('aColor', new Float32BufferAttribute(col, 3));
    g.setAttribute('aSize', new Float32BufferAttribute(size, 1)); g.setAttribute('aPhase', new Float32BufferAttribute(phase, 1));
    this.stars = new Points(g, new ShaderMaterial({ vertexShader: S.starVert, fragmentShader: S.starFrag, uniforms: { uTime: this.uTime, uPx: { value: 1 }, uStars: { value: 1 } }, blending: AdditiveBlending, transparent: true, depthWrite: false }));
    this.stars.renderOrder = -1; this.scene.add(this.stars);
    return this.tex(u.uDay, 'milkyway_2k.webp');
  }

  addSystem() {
    const loads = [], sun = this.body('sun', { power: .85, segments: 128 }); sun.g.scale.setScalar(1.55); loads.push(this.tex(sun.u.uDay, 'sun_2k.webp'));
    this.corona = new Mesh(new PlaneGeometry(2, 2), this.material(S.coronaFrag, {}, { transparent: true, blending: AdditiveBlending, depthWrite: false }));
    this.corona.scale.setScalar(1.55 * 5); this.scene.add(this.corona);
    this.system = PLANETS.map(([name, r, a, start, tilt, day, rim]) => {
      const b = this.body(name === 'earth' ? 'earth' : 'planet', { name, rim, tilt: q(Z, rad(-tilt)), power: name === 'earth' ? 2 : 1.45, segments: 128 }); b.g.scale.setScalar(r);
      if (name === 'earth') loads.push(this.maps(b, 2)); else loads.push(this.tex(b.u.uDay, `${name}_2k.webp`));
      if (name === 'saturn') loads.push(this.tex(b.u.uRing, 'saturn_ring.png'));
      const p = [], aa = []; for (let i = 0; i < 512; i++) { const t = i / 512 * Math.PI * 2; p.push(Math.cos(t) * a, 0, -Math.sin(t) * a); aa.push(t); }
      const g = new BufferGeometry(); g.setAttribute('position', new Float32BufferAttribute(p, 3)); g.setAttribute('aA', new Float32BufferAttribute(aa, 1));
      const line = new LineLoop(g, new ShaderMaterial({ vertexShader: S.orbitVert, fragmentShader: S.orbitFrag, uniforms: { uHead: { value: 0 }, uGap: { value: r / a * 1.02 } }, transparent: true, blending: AdditiveBlending, depthWrite: false })); this.scene.add(line);
      return { b, a, start, day, line, w: .16 * Math.pow(6.2 / a, 1.2) };
    });
    this.luna = this.body('moon', { segments: 64, power: 1.5 }); this.luna.g.scale.setScalar(.115); loads.push(this.maps(this.luna, 2));
    const p = [], c = [], s = [], ph = [];
    for (let i = 0; i < 3200; i++) { const t = Math.random() * 6.2832, r = 9.7 + (Math.random() + Math.random() + Math.random() - 1.5) * .75, k = .1 + Math.random() * .32;
      p.push(Math.cos(t) * r, (Math.random() + Math.random() - 1) * .28, Math.sin(t) * r); c.push(k * 1.1, k, k * .85); s.push(1.3 + Math.random() * 1.2); ph.push(Math.random()); }
    const g = new BufferGeometry(); g.setAttribute('position', new Float32BufferAttribute(p, 3)); g.setAttribute('aColor', new Float32BufferAttribute(c, 3)); g.setAttribute('aSize', new Float32BufferAttribute(s, 1)); g.setAttribute('aPhase', new Float32BufferAttribute(ph, 1));
    this.belt = new Points(g, this.stars.material); this.scene.add(this.belt);
    return loads;
  }

  layout() {
    const w = this.clientWidth, h = this.clientHeight; if (!w || !h || !this.composer) return;
    const c = this.cfg, x = this.num('x', c.x), y = this.num('y', c.y), size = this.num('size', c.size), cam = this.camera;
    this.gl.setPixelRatio(this.ratio); this.gl.setSize(w, h, false); this.composer.setPixelRatio(this.ratio); this.composer.setSize(w, h);
    this.final.uniforms.uRes.value.set(w, h); this.stars.material.uniforms.uPx.value = this.ratio * clamp(h / 900, .65, 1.4);
    const unit = Math.min(w, h) / h; cam.aspect = w / h;
    if (this.system) { cam.fov = 32; this.dist = 34 / size * Math.max(1, 1.5 / cam.aspect); }
    else {
      // pick the field of view that makes the silhouette exactly `size`, then slide the image with a lens shift: the globe stays perfectly round anywhere on screen
      this.dist = c.d; const limb = 1 / Math.sqrt(c.d * c.d - 1), tan = limb / (size * unit);
      cam.fov = 2 * Math.atan(tan) * 180 / Math.PI; this.limb = Math.asin(1 / c.d);
      this.magnify = h / 2 / tan / (c.d - 1);
    }
    cam.updateProjectionMatrix();
    cam.projectionMatrix.elements[8] = 1 - 2 * x; cam.projectionMatrix.elements[9] = 2 * y - 1;
    cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
    if (this.second) {
      const s = c.second; cam.position.set(0, 0, this.dist); cam.rotation.set(0, 0, 0); cam.updateMatrixWorld();
      const dir = new Vector3(s.x * 2 - 1, 1 - s.y * 2, .5).unproject(cam).sub(cam.position).normalize();
      this.second.g.position.copy(cam.position).addScaledVector(dir, 40);
      this.second.g.scale.setScalar(40 * Math.tan(rad(cam.fov / 2)) * s.size * unit * -dir.z);
    }
  }

  // ---------- loop ----------
  toggle() {
    if (!this.gl) return;
    const run = this.ready && this.visible && !document.hidden && !STILL.matches && this.clientWidth > 0;
    if (run === this.running) return;
    this.running = run; this.last = 0; this.gl.setAnimationLoop(run ? t => this.tick(t) : null);
    if (!run && this.ready && STILL.matches) this.draw();
  }

  tick(now) {
    if (!this.ready) return;
    const ms = this.last ? now - this.last : 16; this.last = now;
    const dt = Math.min(ms, 60) / 1000, k = 1 - Math.exp(-dt * 2.2);
    this.time += dt; this.angle += dt * this.num('speed', 1) * (this.cfg.spin || 1);
    this.look.lerp(this.mouse, k);
    if (!this.held) { this.drag.add(this.vel); this.vel.multiplyScalar(Math.exp(-dt * 3)); }
    this.meteor(dt); this.draw();
    // slow GPU: lower the internal resolution instead of dropping frames
    if (ms < 250) { this.slow = (this.slow ?? 16) * .97 + ms * .03; this.frames = (this.frames || 0) + 1; }
    if (this.frames > 90 && this.slow > 27 && this.ratio > .8) { this.ratio = Math.max(.75, this.ratio * .8); this.frames = 0; this.slow = 16; this.layout(); }
  }

  meteor(dt) {
    const u = this.sky.material.uniforms; this.nextMeteor -= dt;
    if (u.uMeteorT.value > 0) { u.uMeteorT.value += dt / 1.1; if (u.uMeteorT.value >= 1) { u.uMeteorT.value = 0; this.nextMeteor = 7 + Math.random() * 12; } }
    else if (this.nextMeteor < 0) {
      const a = Math.random() * .5 + (Math.random() < .5 ? .2 : 2.4), p = new Vector2(Math.random() * 1.6 - .8, Math.random() * .7 + .2);
      const at = (x, y) => new Vector3(x, y, .5).unproject(this.camera).sub(this.camera.position).normalize();
      u.uMeteorA.value.copy(at(p.x, p.y)); u.uMeteorB.value.copy(at(p.x + Math.cos(a) * .5 / Math.max(1, this.camera.aspect * .7), p.y - Math.sin(a) * .5)); u.uMeteorT.value = .001;
    }
  }

  draw() {
    if (!this.composer || !this.clientWidth) return;
    const cam = this.camera, c = this.cfg, t = this.angle; this.uTime.value = this.time;
    this.drag.y = clamp(this.drag.y, -60, 60);
    const sys = !!this.system, sway = sys ? 7 : c.d < 2 ? 1.1 : 4;
    const az = rad(-this.look.x * sway - (sys ? this.drag.x + t * .6 : 0)), el = rad(this.look.y * sway * .6 + (sys ? clamp(21 + this.drag.y, 3, 80) : 0));
    cam.position.set(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)).multiplyScalar(this.dist);
    cam.lookAt(O); cam.updateMatrixWorld();
    this.stars.rotation.y = this.time * .0016; this.sky.position.copy(cam.position);

    if (sys) {
      const [sun] = this.bodies; sun.mesh.rotation.y = t * .04; sun.sync(Z); this.corona.quaternion.copy(cam.quaternion);
      this.belt.rotation.y = t * .07;
      for (const p of this.system) {
        const a = p.start + t * p.w, b = p.b; b.g.position.set(Math.cos(a) * p.a, 0, -Math.sin(a) * p.a);
        b.mesh.rotation.y = t * p.day; p.line.material.uniforms.uHead.value = a; if (b.u.uCloudShift) b.u.uCloudShift.value = t * .001;
        b.sync(b.g.position.clone().negate().normalize());
        if (b.kind === 'earth') { const m = this.luna.g.position; m.set(Math.cos(t * .5) * .85, Math.sin(t * .5) * .08, -Math.sin(t * .5) * .85).add(b.g.position); this.luna.sync(m.clone().negate().normalize()); }
      }
    } else {
      this.main.g.quaternion.copy(pose(clamp(c.lat + this.drag.y, -85, 85), c.roll));
      this.main.mesh.quaternion.copy(facing(c.lon - t - this.drag.x)); this.main.sync(this.sun);
      if (this.second) { this.second.mesh.quaternion.copy(facing(c.second.lon - t * 4)); this.second.sync(this.sun); }
      for (const b of this.bodies) if (b.u.uCloudShift) b.u.uCloudShift.value = -this.time * .00006;
      const f = this.final.uniforms;
      if (c.halo) {
        const p = O.clone().project(cam), R = Math.tan(this.limb) / Math.tan(rad(cam.fov / 2)) / 2;
        f.uHalo.value.set(p.x * .5 + .5, p.y * .5 + .5, R, c.halo); f.uHaloDir.value.set(this.sun.x, this.sun.y);
      }
      if (c.flare) {
        const [deg, k, power, size] = c.flare, a = rad(deg), th = this.limb * k;
        const dir = new Vector3(Math.sin(th) * Math.cos(a), Math.sin(th) * Math.sin(a), -Math.cos(th));
        const off = Math.acos(clamp(dir.dot(cam.position.clone().normalize().negate()), -1, 1)) / this.limb;
        const p = dir.multiplyScalar(500).add(cam.position).project(cam);
        f.uFlarePos.value.set(p.x * .5 + .5, p.y * .5 + .5); f.uFlareSize.value = size; f.uFlare.value = power * smoothstep(off, .955, 1.012);
      }
    }
    this.composer.render();
  }
}
customElements.get('cosmos-scene') || customElements.define('cosmos-scene', CosmosScene);
