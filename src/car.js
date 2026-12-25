import { Vector2, Vector3, Color, Mesh, Group, Box3, MeshPhysicalMaterial, ShaderMaterial, Raycaster, PlaneGeometry, DoubleSide } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { Stage, PREMULTIPLIED, ADDITIVE, STILL, rad, clamp, damp } from './stage.js';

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

class CarScene extends Stage {
  static observedAttributes = ['car', 'color', 'view', 'stage', 'x', 'y', 'size', 'on', 'doors', 'drive', 'spin', 'interactive'];

  static source = 'car';   // the attribute that decides what is loaded

  setup() {
    this.now = { on: 0, doors: 0, speed: 0, brake: 0 }; this.paint = new Color();
    this.shared = { uFlake: { value: .5 }, uLamps: { value: 1 }, uTravel: { value: 0 }, uSpeed: { value: 0 }, uShift: { value: new Vector3() } };
  }

  get spec() { return CARS[this.getAttribute('car')] || CARS.aventador; }
  get viewSpec() { return VIEWS[this.getAttribute('view')] || VIEWS.hero; }

  /** Tapping the car: a door opens or closes it, a wheel drives or stops, anything else switches the car on or off. */
  tap() {
    if (!this.ready) return;
    const r = new Raycaster(); r.layers.set(0); r.setFromCamera(new Vector2(this.mouse.x, -this.mouse.y), this.camera); const hit = r.intersectObject(this.car, true).find(h => h.object.name !== 'shadow'); if (!hit) return;
    const part = hit.object.userData.part; this.toggleAttribute(/^door/.test(part) ? 'doors' : /^(wheel|caliper)/.test(part) ? 'drive' : 'on');
    this.dispatchEvent(new CustomEvent('change', { detail: { on: this.hasAttribute('on'), doors: this.hasAttribute('doors'), drive: this.hasAttribute('drive') } }));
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

  step(dt) {
    const n = this.now, drive = this.hasAttribute('drive'), on = drive || this.hasAttribute('on');
    this.onFor = on ? (this.onFor || 0) + dt : 0;
    const start = !on ? 0 : this.onFor < .09 ? .7 : this.onFor < .2 ? .05 : 1;                 // lamps flick once before they settle, like a real start-up
    n.on = damp(n.on, start, on ? 22 : 5, dt); const before = n.speed; n.speed = damp(n.speed, drive ? 1 : 0, drive ? .9 : 1.7, dt); if (!drive && n.speed < .002) n.speed = 0;
    n.brake = damp(n.brake, before - n.speed > .0004 && !drive ? 1 : 0, 9, dt); n.doors = damp(n.doors, this.hasAttribute('doors') && !drive ? 1 : 0, 2.6, dt);
    this.travel += n.speed * dt * 21;
  }

  draw(dt = 0) {
    if (!this.car || !this.clientWidth) return;
    const n = this.now, view = this.viewSpec, white = this.stage === 'white', t = this.time, col = new Color(this.getAttribute('color') || this.spec.color);
    if (!dt) { const d = this.hasAttribute('drive'); n.on = d || this.hasAttribute('on') ? 1 : 0; n.doors = this.hasAttribute('doors') && !d ? 1 : 0; n.speed = n.brake = 0; this.cam = null; }
    dt ? this.paint.lerp(col, 1 - Math.exp(-dt * 5)) : this.paint.copy(col); this.mats.paint.color.copy(this.paint);

    const cam = this.camera; this.aim(view, dt, n.speed ? Math.sin(t * 31) * .0012 * n.speed : 0);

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
