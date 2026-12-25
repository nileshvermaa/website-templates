import {
  WebGLRenderer, Scene, PerspectiveCamera, Vector2, Vector3, Color, Mesh, Group, Box3, Quaternion, MeshPhysicalMaterial, MeshBasicMaterial, ShaderMaterial, Raycaster,
  PlaneGeometry, BoxGeometry, SphereGeometry, PMREMGenerator, NeutralToneMapping, CustomBlending, OneFactor, ZeroFactor, OneMinusSrcAlphaFactor, AddEquation, BackSide, DoubleSide, MathUtils,
} from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';

/* color: factory paint. flake: size of the sparkle. accents override the colour of a material role. */
export const CARS = {
  aventador: { name: 'Lamborghini Aventador LP 700-4', color: '#f07800', flake: .55, caliper: '#c4120a', rim: '#4a4d53', leather: '#17171a', doors: true },
  '488gtb': { name: 'Ferrari 488 GTB', color: '#c40404', flake: .35, caliper: '#e8b400', rim: '#a9adb3', leather: '#3a1a10', glass: .84 },
  one77: { name: 'Aston Martin One-77', color: '#0b4f45', flake: .8, caliper: '#25272b', rim: '#c3c7cc', leather: '#8a6844' },
};
/* azimuth and height of the camera in degrees, what it looks at, and how much of the car has to fit (metres either side, metres up) */
export const VIEWS = {
  hero: { az: 38, el: 8, at: [0, .52, 0], w: 2.55, h: 1.05 }, front: { az: 0, el: 5, at: [0, .55, 0], w: 1.45, h: 1 }, side: { az: 90, el: 4, at: [0, .55, 0], w: 2.6, h: 1 },
  rear: { az: 146, el: 9, at: [0, .55, 0], w: 2.55, h: 1.05 }, top: { az: 32, el: 48, at: [0, .4, 0], w: 2.6, h: 1.7 }, wheel: { az: 62, el: 5, at: [.8, .4, 1.25], w: .8, h: .52 },
};

const { degToRad: rad, clamp, damp } = MathUtils;
const COARSE = matchMedia('(pointer: coarse)').matches, STILL = matchMedia('(prefers-reduced-motion: reduce)');
const PREMULTIPLIED = { transparent: true, depthWrite: false, premultipliedAlpha: true, blending: CustomBlending, blendEquation: AddEquation, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor };
const ADDITIVE = { ...PREMULTIPLIED, blendDst: OneFactor, blendSrcAlpha: ZeroFactor, blendDstAlpha: OneFactor };   // adds light without covering the page behind the canvas

// role: [colour, metalness, roughness, extra]
const ROLES = {
  chrome: ['#e6e8ea', 1, .06], metal: ['#8d9095', 1, .28], disc: ['#8a8c90', 1, .32], badge: ['#c9a84c', 1, .25], tyre: ['#0b0b0c', 0, .82], satin: ['#0c0d0e', .1, .42], gloss: ['#050506', 0, .3, { clearcoat: 1, clearcoatRoughness: .02 }],
  trim: ['#101113', 0, .62], liner: ['#050505', 0, .95], cabin: ['#0a0a0b', 0, .85], grille: ['#0a0b0c', .6, .4], mirror: ['#dfe6ee', 1, .02], display: ['#0a1c2a', 0, .15, { emissive: '#3aa8ff' }],
  reflector: ['#5a5d62', 1, .2], taillamp: ['#3a0505', .3, .25],
  headlight: ['#cfd6de', .6, .1, { emissive: '#eaf2ff' }], drl: ['#dfe4ea', .5, .15, { emissive: '#dcebff' }], tail: ['#5c0404', .1, .2, { emissive: '#ff1206' }], reverse: ['#d8d8d8', .2, .2],
};

const paintGLSL = {
  vertex: ['#include <common>', `#include <common>
    attribute float _ao; varying float vAo; varying vec3 vObj; varying vec3 vWorldP;`, '#include <project_vertex>', `#include <project_vertex>
    vAo = _ao; vObj = (modelMatrix * vec4(transformed, 1.)).xyz - uShift; vWorldP = (modelMatrix * vec4(transformed, 1.)).xyz;`],
  head: `#include <common>
    varying float vAo; varying vec3 vObj; varying vec3 vWorldP; uniform float uFlake, uLamps, uLampPower, uTravel, uSpeed;
    vec3 hash3(vec3 p){ p = fract(p * vec3(.1031,.1030,.0973)); p += dot(p, p.yxz + 33.33); return fract((p.xxy + p.yxx) * p.zyx); }
    // Studio ceiling: rows of light tubes at a real height, so their reflections slide across the body as car or camera move
    float lamps(vec3 r, float soft){
      if (r.y < .02) return 0.;
      vec2 p = vWorldP.xz + r.xz * (2.9 - vWorldP.y) / r.y; float e = .06 + soft * 1.3;
      float still = 0.; for (int i = -1; i < 2; i++) still += smoothstep(e, -e, abs(p.x - float(i) * 1.55) - .07) ;
      still *= smoothstep(3.4 + e, 3.4 - e, abs(p.y));
      float c = abs(fract((p.y + uTravel) / 4.) - .5) * 4.; float moving = smoothstep(e, -e, c - .16 - .1 * uSpeed) * smoothstep(3.2, 2.2, abs(p.x)) * smoothstep(26., 8., abs(p.y));
      return mix(still, moving * 1.6, uSpeed) * smoothstep(.02, .14, r.y);
    }`,
  flakes: `#include <clearcoat_normal_fragment_begin>
    #ifdef FLAKES
      { vec3 g = vObj / .0011, k = hash3(floor(g)) * 2. - 1.; float px = length(fwidth(g));
        normal = normalize(normal + k * uFlake * .26 * smoothstep(.55, .25, length(fract(g) - .5)) * smoothstep(2.6, .7, px)); }
    #endif`,
  ao: `{
      float ao = vAo, nv = saturate(dot(geometryNormal, geometryViewDir));
      vec3 V = normalize(cameraPosition - vWorldP), Nw = inverseTransformDirection(geometryNormal, viewMatrix);
      reflectedLight.indirectDiffuse *= computeMultiBounceOcclusion(ao, material.diffuseContribution);
      float so = computeSpecularOcclusion(nv, ao, material.roughness); reflectedLight.indirectSpecular *= so;
      float L = lamps(reflect(-V, Nw), material.roughness * material.roughness) * uLamps * so;
      reflectedLight.indirectSpecular += L * mix(material.specularColorBlended, vec3(1.), pow(1. - nv, 5.) * (1. - material.roughness)) * (1. - material.roughness * .8);
      #ifdef USE_CLEARCOAT
        vec3 Nc = inverseTransformDirection(geometryClearcoatNormal, viewMatrix); float cv = saturate(dot(geometryClearcoatNormal, geometryViewDir)), co = computeSpecularOcclusion(cv, ao, .05);
        #ifdef FLAKES
          if (!gl_FrontFacing) co *= .15;
        #endif
        clearcoatSpecularIndirect *= co; clearcoatSpecularIndirect += lamps(reflect(-V, Nc), 0.) * uLamps * 1.5 * co * (.04 + .96 * pow(1. - cv, 5.));
      #endif
    }`,
  // glass: reflections stay at full strength however clear the pane is
  glass: `{ float a = clamp(max(opacity, max(outgoingLight.r, max(outgoingLight.g, outgoingLight.b))), 0., 1.); diffuseColor.a = a; gl_FragColor = vec4(outgoingLight / max(a, .001), a); }`,
};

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

class CarScene extends HTMLElement {
  static observedAttributes = ['car', 'color', 'view', 'stage', 'x', 'y', 'size', 'on', 'doors', 'drive', 'spin', 'interactive'];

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
    this.now = { on: 0, doors: 0, speed: 0, brake: 0 }; this.paint = new Color(); this.cam = null; this.base = new Color(); this.key = 1;
    this.shared = { uFlake: { value: .5 }, uLamps: { value: 1 }, uTravel: { value: 0 }, uSpeed: { value: 0 }, uShift: { value: new Vector3() } };
    this.buildStage(); this.events(); this.load();
  }

  disconnectedCallback() {
    if (!this.gl) return;
    this.abort.abort(); this.ro.disconnect(); this.io.disconnect(); this.gl.setAnimationLoop(null); this.job++;
    this.scene.traverse(o => { o.geometry?.dispose(); o.material?.dispose?.(); }); this.floor.dispose(); for (const e of Object.values(this.envs)) e.dispose();
    this.gl.dispose(); this.gl.forceContextLoss(); this.gl = null; this.ready = this.running = false;
  }

  attributeChangedCallback(name, a, b) {
    if (!this.gl || a === b) return;
    if (name === 'car') { this.canvas.style.opacity = 0; clearTimeout(this.swap); this.swap = setTimeout(() => this.gl && this.load(), this.ready ? 450 : 0); return; }
    if (name === 'view') { this.orbit.set(0, 0); this.vel.set(0, 0); this.turn = 0; }
    if (name === 'stage') this.setStage();
    if (name === 'x' || name === 'y' || name === 'size') this.layout();
    if (STILL.matches) this.draw();
  }

  num(name, fallback) { const v = parseFloat(this.getAttribute(name)); return Number.isFinite(v) ? v : fallback; }
  get spec() { return CARS[this.getAttribute('car')] || CARS.aventador; }
  get viewSpec() { return VIEWS[this.getAttribute('view')] || VIEWS.hero; }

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

  /** Tapping the car: a door opens or closes it, a wheel drives or stops, anything else switches the car on or off. */
  tap() {
    if (!this.ready) return;
    const r = new Raycaster(); r.layers.set(0); r.setFromCamera(new Vector2(this.mouse.x, -this.mouse.y), this.camera); const hit = r.intersectObject(this.car, true).find(h => h.object.name !== 'shadow'); if (!hit) return;
    const part = hit.object.userData.part; this.toggleAttribute(/^door/.test(part) ? 'doors' : /^(wheel|caliper)/.test(part) ? 'drive' : 'on');
    this.dispatchEvent(new CustomEvent('change', { detail: { on: this.hasAttribute('on'), doors: this.hasAttribute('doors'), drive: this.hasAttribute('drive') } }));
  }

  // ---------- studio ----------
  buildStage() {
    const pm = new PMREMGenerator(this.gl), room = (sky, floor, panels) => {
      const s = new Scene(); s.add(new Mesh(new SphereGeometry(20, 32, 16), new ShaderMaterial({ side: BackSide, uniforms: { a: { value: new Color(sky) }, b: { value: new Color(floor) } }, vertexShader: 'varying vec3 v; void main(){ v = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
        fragmentShader: 'varying vec3 v; uniform vec3 a, b; void main(){ gl_FragColor = vec4(mix(b, a, smoothstep(-.06, .5, v.y)), 1.); }' })));
      for (const [x, y, z, w, h, d, p, c = '#ffffff'] of panels) { const m = new Mesh(new BoxGeometry(w, h, d), new MeshBasicMaterial({ color: new Color(c).multiplyScalar(p) })); m.position.set(x, y, z); s.add(m); }
      const e = pm.fromScene(s, .012, .1, 60, { size: COARSE ? 256 : 512 }); s.traverse(o => { o.geometry?.dispose(); o.material?.dispose(); }); return e;
    };
    this.envs = {
      studio: room('#0a0c10', '#030304', [[0, 9, 0, 5, .2, 11, 5.5], [-9.5, 3.4, 1, .2, 2.6, 13, 4.2, '#eef4ff'], [9.5, 3.2, -1, .2, 2, 13, 3.4, '#fff4e6'], [0, 2.6, 13, 9, 1.5, .2, 2.2], [0, 3, -13, 10, 1.2, .2, 4, '#dfeaff'], [-8, 5, -9, .2, 3, 4, 5], [8, 5, -9, .2, 3, 4, 5]]),
      white: room('#c9d0d8', '#8d9196', [[0, 9, 0, 9, .2, 13, 3], [-12, 4, 0, .2, 5, 15, 1.7], [12, 4, 0, .2, 5, 15, 1.7], [-11, .9, 0, .2, 1.1, 18, .02], [11, .9, 0, .2, 1.1, 18, .02], [0, .9, 13, 12, 1, .2, .03], [0, .9, -13, 12, 1, .2, .03]]),
    };
    pm.dispose();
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

  // ---------- car ----------
  material(role) {
    const c = this.spec, glass = role === 'glass' || role === 'lens';
    let m;
    if (role === 'shadow') return new ShaderMaterial({ ...PREMULTIPLIED, vertexShader: 'attribute float _ao; varying float v; varying vec2 q; void main(){ v = _ao; q = (modelMatrix * vec4(position, 1.)).xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: 'varying float v; varying vec2 q; void main(){ gl_FragColor = vec4(0., 0., 0., clamp(pow(max(1. - v, 0.), 1.25) * 1.12, 0., .97) * smoothstep(1.8, 1.25, abs(q.x)) * smoothstep(3.4, 2.75, abs(q.y))); }' });
    if (role === 'paint') m = new MeshPhysicalMaterial({ color: this.paint, metalness: .5, roughness: .38, clearcoat: 1, clearcoatRoughness: .015, side: DoubleSide });
    else if (glass) m = new MeshPhysicalMaterial({ color: '#050607', metalness: 0, roughness: .02, ior: 1.6, transparent: true, opacity: role === 'glass' ? c.glass || .5 : .06, depthWrite: false, side: DoubleSide });
    else { const [color, metalness, roughness, extra] = ROLES[role] || ROLES.satin; m = new MeshPhysicalMaterial({ color: c[role] || color, metalness, roughness, side: DoubleSide, ...extra }); }
    if (role === 'rim') m.setValues({ color: c.rim, metalness: 1, roughness: .2, clearcoat: .6, clearcoatRoughness: .04 });
    if (role === 'caliper') m.setValues({ color: c.caliper, metalness: .1, roughness: .35, clearcoat: 1, clearcoatRoughness: .05 });
    if (role === 'leather') m.setValues({ color: c.leather, metalness: 0, roughness: .6, sheen: .4, sheenRoughness: .5, sheenColor: new Color(c.leather) });
    if (m.emissive) m.emissiveIntensity = 0;
    if (role === 'paint') m.defines.FLAKES = 1;
    m.onBeforeCompile = s => {
      Object.assign(s.uniforms, this.shared); s.uniforms.uLampPower = { value: 1 }; const v = paintGLSL.vertex;
      s.vertexShader = 'uniform vec3 uShift;\n' + s.vertexShader.replace(v[0], v[1]).replace(v[2], v[3]);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', paintGLSL.head).replace('#include <clearcoat_normal_fragment_begin>', paintGLSL.flakes).replace('#include <aomap_fragment>', paintGLSL.ao);
      if (glass) s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', paintGLSL.glass);
    if (role === 'paint') s.fragmentShader = s.fragmentShader.replace('#include <color_fragment>', 'if (!gl_FrontFacing) diffuseColor.rgb = vec3(.006);');
    };
    m.customProgramCacheKey = () => (glass ? 'glass' : role === 'paint' ? 'paint' : 'part');
    return m;
  }

  async load() {
    const job = this.job = (this.job || 0) + 1; this.ready = false; this.toggle();
    const id = CARS[this.getAttribute('car')] ? this.getAttribute('car') : 'aventador';
    const url = new URL(`${id}.glb`, new URL(this.getAttribute('assets') || './cars/', this.hasAttribute('assets') ? document.baseURI : import.meta.url));
    let gltf;
    try { gltf = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(url.href); }
    catch (e) { if (job === this.job) { console.error(`car-scene: could not load ${url}`, e); this.dispatchEvent(new CustomEvent('error', { detail: e })); } return; }
    if (job !== this.job || !this.gl) return;
    if (this.car) { this.scene.remove(this.car); this.car.traverse(o => { o.geometry?.dispose(); o.material?.dispose?.(); }); }
    this.car = new Group(); this.chassis = new Group(); this.car.add(this.chassis); this.scene.add(this.car);
    this.paint.set(this.getAttribute('color') || this.spec.color); this.shared.uFlake.value = this.spec.flake;
    this.wheels = []; this.doorParts = []; this.lit = []; const mats = this.mats = {}, ends = { drl: new Map(), tail: new Map() };
    for (const part of [...gltf.scene.children[0]?.isGroup && gltf.scene.children.length === 1 ? gltf.scene.children[0].children : gltf.scene.children]) {
      const name = part.name;
      part.traverse(o => {
        if (!o.isMesh) return; const role = o.material.name; o.material.dispose(); o.name = role; o.userData.part = name;
        o.material = mats[role] ??= this.material(role); if (role === 'glass' || role === 'lens') o.renderOrder = role === 'lens' ? 4 : 3; if (role === 'shadow') { o.renderOrder = -4; o.layers.set(1); this.ground = o; }
        if (role === 'drl' || role === 'tail') this.lampPoints(o, ends[role]);
      });
      if (/^(wheel|caliper)/.test(name)) { const hub = this.wheels[name.slice(-2)] ??= Object.assign(new Group(), { spin: null, front: name.includes('_f') }); hub.position.copy(part.position); part.position.set(0, 0, 0); hub.add(part); if (name.startsWith('wheel')) { hub.spin = part; hub.radius = part.userData.radius; } this.car.add(hub); }
      else { this.chassis.add(part); if (name.startsWith('door')) this.doorParts.push({ part, home: part.position.clone(), axis: new Vector3(...part.userData.axis), slide: new Vector3(...part.userData.slide), angle: part.userData.angle }); }
    }
    this.car.add(this.ground);
    const box = new Box3().setFromObject(mats.paint ? this.chassis : this.car); this.floor.material.uniforms.uLen.value = box.max.z - .02;
    this.glares = [...this.glare(ends.drl, '#dbe9ff', 1), ...this.glare(ends.tail, '#ff1a0a', -1)];
    this.cam = null; this.layout();
    this.now.doors = this.hasAttribute('doors') ? 1 : 0; this.ready = true; this.last = 0; this.draw(); this.canvas.style.opacity = 1; this.toggle(); this.dispatchEvent(new Event('ready'));
  }

  /** Collect lamp vertices per side so a glow can be centred on each lamp, favouring the outermost part where the main lamp sits. */
  lampPoints(o, map) {
    o.updateWorldMatrix(true, false); const p = o.geometry.attributes.position, v = new Vector3();
    for (let i = 0; i < p.count; i += 3) { v.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld); if (Math.abs(v.x) < .3) continue; const k = v.x > 0 ? 1 : -1; const b = map.get(k) || map.set(k, { sum: new Vector3(), n: 0 }).get(k); const w = Math.exp(Math.abs(v.z) * 9); b.sum.addScaledVector(v, w); b.n += w; }
  }
  glare(map, color, dir) {
    return [...map.values()].map(({ sum, n }) => {
      const g = new Mesh(new PlaneGeometry(1, 1), new ShaderMaterial({ ...ADDITIVE, depthTest: false, uniforms: { uColor: { value: new Color(color) }, uPower: { value: 0 } },
        vertexShader: 'varying vec2 v; void main(){ v = uv * 2. - 1.; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
        fragmentShader: `varying vec2 v; uniform vec3 uColor; uniform float uPower; void main(){ float r = length(v), f = smoothstep(1., 0., r); float g = f * f * f * .014 + .03 / (r * r * 60. + .03) * f * f + exp(-abs(v.y) * 46.) * pow(max(0., 1. - abs(v.x)), 4.) * .22;
          gl_FragColor = vec4(uColor * g * uPower, 0.);
          #include <colorspace_fragment>
        }` }));
      g.position.copy(sum.divideScalar(n)); g.position.z += dir * .06; g.renderOrder = 6; g.layers.set(1); g.dir = dir; this.car.add(g); return g;
    });
  }

  layout() {
    const w = this.clientWidth, h = this.clientHeight; if (!w || !h || !this.gl) return;
    this.gl.setPixelRatio(this.ratio); this.gl.setSize(w, h, false); this.camera.aspect = w / h; this.back.material.uniforms.uAspect.value = w / h;
    const k = Math.min(1, 1400 / Math.max(w, h)) * Math.min(this.ratio, 1.5) * .75; this.floor.getRenderTarget().setSize(Math.max(64, w * k | 0), Math.max(64, h * k | 0));
    this.camera.updateProjectionMatrix(); const e = this.camera.projectionMatrix.elements; e[8] = 1 - 2 * this.num('x', .5); e[9] = 2 * this.num('y', .5) - 1; this.camera.projectionMatrixInverse.copy(this.camera.projectionMatrix).invert();
  }
  distance(v) { const t = Math.tan(rad(this.camera.fov / 2)); return Math.max(v.w / (t * this.camera.aspect * .9), v.h / (t * .86)) / this.num('size', 1) + v.w * .45; }

  // ---------- loop ----------
  toggle() {
    if (!this.gl) return;
    const run = !!(this.ready && this.visible && !document.hidden && !STILL.matches && this.clientWidth); if (run === !!this.running) return;
    this.running = run; this.last = 0; this.gl.setAnimationLoop(run ? t => this.tick(t) : null); if (!run && this.ready && STILL.matches) this.draw();
  }

  tick(now) {
    const ms = this.last ? now - this.last : 16; this.last = now; const dt = Math.min(ms, 60) / 1000, n = this.now, drive = this.hasAttribute('drive'), on = drive || this.hasAttribute('on');
    this.time += dt; this.onFor = on ? (this.onFor || 0) + dt : 0;
    const start = !on ? 0 : this.onFor < .09 ? .7 : this.onFor < .2 ? .05 : 1;                 // lamps flick once before they settle, like a real start-up
    n.on = damp(n.on, start, on ? 22 : 5, dt); const before = n.speed; n.speed = damp(n.speed, drive ? 1 : 0, drive ? .9 : 1.7, dt); if (!drive && n.speed < .002) n.speed = 0;
    n.brake = damp(n.brake, before - n.speed > .0004 && !drive ? 1 : 0, 9, dt); n.doors = damp(n.doors, this.hasAttribute('doors') && !drive ? 1 : 0, 2.6, dt);
    this.travel += n.speed * dt * 21; if (!this.held) { this.orbit.add(this.vel); this.vel.multiplyScalar(Math.exp(-dt * 4)); } this.turn += dt * this.num('spin', 0); this.look.lerp(this.mouse, 1 - Math.exp(-dt * 2.4));
    this.draw(dt);
    if (ms < 250) { this.slow = (this.slow ?? 16) * .97 + ms * .03; this.frames = (this.frames || 0) + 1; }   // slow GPU: lower the resolution instead of dropping frames
    if (this.frames > 90 && this.slow > 27 && this.ratio > .8) { this.ratio = Math.max(.75, this.ratio * .8); this.frames = 0; this.slow = 16; this.layout(); }
  }

  draw(dt = 0) {
    if (!this.car || !this.clientWidth) return;
    const n = this.now, view = this.viewSpec, white = this.stage === 'white', t = this.time, col = new Color(this.getAttribute('color') || this.spec.color);
    if (!dt) { const d = this.hasAttribute('drive'); n.on = d || this.hasAttribute('on') ? 1 : 0; n.doors = this.hasAttribute('doors') && !d ? 1 : 0; n.speed = n.brake = 0; this.cam = null; }
    dt ? this.paint.lerp(col, 1 - Math.exp(-dt * 5)) : this.paint.copy(col); this.mats.paint.color.copy(this.paint);

    // camera: move between views on a sphere, never through the car
    const want = { az: view.az, el: view.el, d: this.distance(view), at: new Vector3(...view.at) }, c = this.cam ??= { ...want, at: want.at.clone() }, k = dt ? 1 - Math.exp(-dt * 3.2) : 1;
    c.az += (((want.az - c.az + 540) % 360 + 360) % 360 - 180) * k; c.el += (want.el - c.el) * k; c.d += (want.d - c.d) * k; c.at.lerp(want.at, k);
    this.orbit.y = clamp(this.orbit.y, 1.5 - view.el, 80 - view.el);
    const az = rad(c.az + this.orbit.x + this.turn - this.look.x * 5), el = Math.max(rad(1.2), rad(c.el + this.orbit.y + this.look.y * 2.2)), cam = this.camera;
    cam.position.set(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)).multiplyScalar(c.d).add(c.at); if (n.speed) cam.position.y += Math.sin(t * 31) * .0012 * n.speed; cam.lookAt(c.at); cam.updateMatrixWorld();

    // body: idle shiver, squat and pitch
    const idle = n.on * (1 - n.speed); this.chassis.position.y = Math.sin(t * 57) * .00035 * idle + (Math.sin(t * 9.1) + Math.sin(t * 14.7)) * .0011 * n.speed; this.chassis.rotation.x = Math.sin(t * 5.3) * .0011 * n.speed + n.brake * .008; this.chassis.rotation.z = Math.sin(t * 43) * .00022 * idle;
    const steer = rad(clamp(-this.look.x * 5 + 16 * this.now.doors, -16, 16)) * (this.hasAttribute('interactive') || this.now.doors ? 1 : .4);
    for (const w of Object.values(this.wheels)) { if (w.front) w.rotation.y = steer * (1 - .7 * n.speed); w.spin.rotation.x = this.travel / w.radius % (Math.PI * 2); }
    const s = n.doors * n.doors * (3 - 2 * n.doors); for (const d of this.doorParts) { d.part.quaternion.setFromAxisAngle(d.axis, d.angle * s); d.part.position.copy(d.home).addScaledVector(d.slide, s); }

    // light
    const dim = white ? 1 : 1 - .42 * n.on; this.key = dim; this.scene.environmentIntensity = (white ? .8 : 1.35) * dim; this.scene.environmentRotation.y = rad(-this.look.x * 9);
    this.shared.uLamps.value = (white ? 1.2 : 4.6) * (.55 + .45 * dim); this.shared.uSpeed.value = n.speed; this.shared.uTravel.value = -this.travel;
    this.back.material.uniforms.uKey.value = dim; const f = this.floor.material.uniforms; f.uKey.value = white ? 1.5 : dim * 1.5; f.uHead.value = n.on * (white ? .35 : this.stage === 'none' ? .45 : 1); f.uTail.value = (n.on * .6 + n.brake * 1.6) * (white ? .5 : 1); f.uTravel.value = this.travel; f.uSpeed.value = n.speed;
    const lum = { headlight: 9 * n.on, drl: 7 * n.on, tail: 1.1 * n.on + 1.6 * n.brake, display: .5 * n.on }; for (const r in lum) if (this.mats[r]) this.mats[r].emissiveIntensity = lum[r];
    const toCam = new Vector3(); for (const g of this.glares) { toCam.copy(cam.position).sub(g.position).normalize(); const face = Math.max(0, toCam.z * g.dir); g.quaternion.copy(cam.quaternion); g.scale.setScalar(g.dir > 0 ? 1.7 : 1.15 + .5 * n.brake); g.material.uniforms.uPower.value = Math.pow(face, 1.6) * (g.dir > 0 ? n.on : n.on * .45 + n.brake * .8) * (white ? .45 : 1); }
    this.gl.render(this.scene, cam);
  }
}
customElements.get('car-scene') || customElements.define('car-scene', CarScene);
