import { Group, BoxGeometry, ShaderMaterial, PointLight, Color, CylinderGeometry } from 'three';
import { metal, solid, glass, mesh, copies, tube, canvasMap, random, plate, roundRect, TAU } from './kit.js';

const W = .6, H = 1.98, D = .92, U = .0445, GAP = .66;
/** Status lamps: they start from the bottom up when the power comes on, then flicker with traffic. */
const lamps = () => new ShaderMaterial({ uniforms: { uOn: { value: 0 }, uT: { value: 0 } },
  vertexShader: 'varying vec3 c; varying vec2 k; void main(){ vec4 p = instanceMatrix * vec4(position, 1.); c = instanceColor; vec3 o = instanceMatrix[3].xyz; k = vec2(o.y, fract(sin(dot(o, vec3(12.9, 78.2, 37.7))) * 43758.5)); gl_Position = projectionMatrix * modelViewMatrix * p; }',
  fragmentShader: `varying vec3 c; varying vec2 k; uniform float uOn, uT; void main(){ float up = smoothstep(0., .08, uOn * 1.12 - k.x / 2.05), n = fract(sin(floor(uT * (4. + k.y * 9.) + k.y * 60.) * 91.7 + k.y * 311.) * 4375.85); float busy = k.y < .4 ? 1. : mix(.12, 1., step(.45, n));
    gl_FragColor = vec4(mix(vec3(.02), c * 3.2, up * busy), 1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }` });

export default {
  name: 'Data centre', toggles: { on: ['Power', 2.2], door: ['Open doors', 1.5] },
  views: { hero: { az: 28, el: 6, at: [0, 1, 0], w: 1.5, h: 1.12 }, close: { az: 16, el: 3, at: [0, 1.12, .4], w: .5, h: .36 } },
  build() {
    const group = new Group(), rnd = random(7), led = lamps(), color = new Color('#2f8cff');
    const frame = metal('#25282d', .42), panel = solid('#0c0d0f', .5), face = metal('#7d838c', .6, { metalness: .8 }), bay = metal('#3b4048', .6, { metalness: .8 }), bright = metal('#b9bec6', .26), port = solid('#050506', .5), strip = solid('#0a0a0a', .5, { emissive: '#ffffff', emissiveIntensity: 0 }); strip.emissive = color;
    const perforated = (w, h) => { const map = canvasMap(w, h, c => { c.fillStyle = '#fff'; c.fillRect(0, 0, w, h); c.fillStyle = '#000'; for (let y = 0; y * 16 < h + 16; y++) for (let x = 0; x * 16 < w + 16; x++) { c.beginPath(); for (let i = 0; i < 6; i++) { const a = i / 6 * TAU + TAU / 12; c.lineTo(x * 16 + (y % 2) * 8 + Math.cos(a) * 7.4, y * 16 + Math.sin(a) * 7.4); } c.fill(); } }, false); return metal('#8b929c', .45, { map }); }, grille = perforated(1024, 192), grid = perforated(320, 320);
    const boxes = { face: [], bay: [], bright: [], port: [], grille: [], grid: [], frame: [], panel: [] }, lights = [], cables = [], put = (k, x, y, z, w, h, d) => boxes[k].push({ p: [x, y, z], s: [w, h, d] }), lamp = (x, y, z, c, w = .005, h = .005) => lights.push({ p: [x, y, z], s: [w * 1.7, h * 1.7, .003], c });
    const doors = [], wire = [solid('#1d6fe0', .45), solid('#e7b416', .45), solid('#d5d9de', .45), solid('#d8442c', .45)];
    for (let r = -1; r < 2; r++) {
      const x0 = r * GAP, front = D / 2 - .1;
      for (const s of [-1, 1]) { put('frame', x0 + s * (W / 2 - .012), H / 2 + .03, front - .02, .024, H, .05); put('frame', x0 + s * (W / 2 - .012), H / 2 + .03, -D / 2 + .03, .024, H, .05); put('panel', x0 + s * (W / 2 - .003), H / 2 + .03, 0, .006, H, D); put('bright', x0 + s * (W / 2 - .045), H / 2 + .03, front - .03, .022, H - .06, .012); }
      put('frame', x0, H + .03, 0, W, .03, D); put('frame', x0, .035, 0, W, .05, D); put('panel', x0, H / 2, -D / 2 + .01, W, H, .01);
      let u = 1; const plan = r ? ['s', 's', 'd', 's', 'g', 's', 's', 'd', 'd', 'n', 's', 'g', 's', 'n', 's', 's', 'd', 's'] : ['d', 'd', 's', 's', 's', 'g', 's', 's', 'n', 'n', 's', 's', 'd', 's', 'g', 's', 'd', 's'];
      for (const kind of plan) {
        const units = kind === 'n' ? 1 : kind === 'g' ? 4 : 2, h = units * U - .004, y = .07 + u * U + h / 2, z = front, w = W - .11; if (u + units > 43) break; u += units;
        put('face', x0, y, z - .36, w, h, .7); for (const s of [-1, 1]) { put('face', x0 + s * (w / 2 + .008), y, z, .02, h, .008); put('bright', x0 + s * (w / 2 + .008), y, z + .014, .005, h * .6, .018); }
        if (kind === 's') { put('grille', x0 - .055, y, z - .006, w - .13, h * .86, .012); for (let i = 0; i < 4; i++) { put('bay', x0 + w / 2 - .035, y - h * .33 + i * h * .22, z - .003, .055, h * .18, .014); lamp(x0 + w / 2 - .014, y - h * .33 + i * h * .22, z + .006, i ? '#19ff7a' : '#36a3ff'); } lamp(x0 - w / 2 + .02, y, z + .004, '#ffffff', .003, h * .35); }
        if (kind === 'd') for (let i = 0; i < 24; i++) { const X = x0 - w / 2 + .012 + (i + .5) * (w - .024) / 24; put('bay', X, y, z, (w - .024) / 24 - .0025, h * .92, .014); put('bright', X, y - h * .1, z + .009, .006, h * .44, .006); lamp(X - .003, y + h * .36, z + .008, '#2bff8c', .0035, .0035); lamp(X + .004, y + h * .36, z + .008, rnd() > .93 ? '#ffae1f' : '#2f9bff', .0035, .0035); }
        if (kind === 'g') { for (let i = 0; i < 4; i++) { const X = x0 - w / 2 + (i + .5) * w / 4; put('grid', X, y, z - .004, w / 4 - .008, h * .72, .016); put('bright', X, y + h * .42, z + .006, w / 4 - .03, .006, .02); lamp(X, y - h * .43, z + .004, 'strip', w / 7 - .02, .003); } }
        if (kind === 'n') { for (let i = 0; i < 24; i++) { const X = x0 - w / 2 + .03 + i * (w - .1) / 24; for (const s of [-1, 1]) { put('port', X, y + s * .009, z - .001, .013, .011, .012); lamp(X, y + s * .0172, z + .005, i % 5 ? '#24ff86' : '#ffb52b', .004, .002); } if (rnd() < .62) { const side = i < 12 ? -1 : 1, tx = x0 + side * (W / 2 - .034), drop = .1 + rnd() * .5; cables.push([[X, y + (rnd() > .5 ? .009 : -.009), z], [X, y - .004, z + .035 + rnd() * .02], [X + side * .03, y - .03 - rnd() * .02, z + .045 + rnd() * .012], [tx, y - .07, z + .028 + rnd() * .02], [tx, y - drop, z + .018]]); } } put('bright', x0 + w / 2 - .022, y, z, .022, .02, .01); }
      }
      // glass door in a steel frame, hinged on the left
      const door = new Group(), out = roundRect(W, H, .012), hole = roundRect(W - .07, H - .09, .008); out.holes.push(hole); const f = mesh(plate(out, .022, .003, 6), frame, [W / 2, H / 2 + .035, 0]), pane = mesh(new BoxGeometry(W - .07, H - .09, .004), glass('#0a1016', .07, { roughness: .3 }), [W / 2, H / 2 + .035, .011]); pane.renderOrder = 3; door.add(f, pane, mesh(new BoxGeometry(.014, .2, .022), bright, [W - .018, 1.04, .03])); door.position.set(x0 - W / 2, 0, D / 2 - .03); door.traverse(o => o.userData.toggle = 'door'); doors.push(door); group.add(door);
      const edge = mesh(new BoxGeometry(.006, H - .1, .006), strip, [x0 - W / 2 + .03, H / 2 + .03, front + .012]), edge2 = edge.clone(); edge2.position.x = x0 + W / 2 - .03; group.add(edge, edge2);
    }
    const cube = new BoxGeometry(1, 1, 1), mats = { face, bay, bright, port, grille, grid, frame, panel };
    for (const k in boxes) group.add(copies(cube, mats[k], boxes[k].length, i => boxes[k][i]));
    group.add(copies(cube, led, lights.length, i => ({ ...lights[i], c: lights[i].c === 'strip' ? '#4aa8ff' : lights[i].c })));
    cables.forEach((c, i) => group.add(mesh(tube(c, .0032, 26), wire[(i * 7 + (i >> 3)) % 4])));
    group.add(mesh(new BoxGeometry(GAP * 3, .02, .16), frame, [0, H + .16, -.1])); group.add(copies(new CylinderGeometry(.008, .008, .11, 12), bright, 6, i => ({ p: [(i - 2.5) * .36, H + .1, -.1] })));
    const glow = [0, 1, 2, 3].map(i => { const l = new PointLight('#5aa8ff', 0, 3, 1.6); l.position.set((i % 2 - .5) * GAP * 1.6, i < 2 ? .55 : 1.55, D / 2 + .55); group.add(l); return l; });
    return { group, color, shadow: [GAP * 1.5, D / 2, .03, .32, .85], update({ on, door }, t) { led.uniforms.uOn.value = on; led.uniforms.uT.value = t; strip.emissiveIntensity = on * 2.6; for (const l of glow) { l.color.copy(color); l.intensity = on * 1.1; } doors.forEach((d, i) => d.rotation.y = -Math.min(1, Math.max(0, door * 1.4 - i * .2)) * 1.85); } };
  },
};
