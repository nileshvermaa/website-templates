import { Group, BufferGeometry, Float32BufferAttribute, CylinderGeometry, BoxGeometry, PointLight, Color, SphereGeometry } from 'three';
import { TAU, metal, solid, mesh, turned, sector, copies, tube, canvasMap } from './kit.js';

/** Twisted blade standing along +y: chord, twist (radians from the axis) and sweep may change from root to tip. */
function blade(r0, r1, chord, twist, thick, sweep = () => 0, spans = 14, m = 10) {
  const pos = [], idx = [], n = m * 2;
  for (let i = 0; i <= spans; i++) { const u = i / spans, c = chord(u), a = twist(u), T = thick * (1 - .6 * u);
    for (let j = 0; j < n; j++) { const q = j / n * TAU, x = Math.cos(q) / 2, y = Math.sin(q) * T * (.75 + .5 * x) + (x * x - .25) * c * .35, X = x * c; pos.push(y * Math.cos(a) + X * Math.sin(a), r0 + (r1 - r0) * u, X * Math.cos(a) - y * Math.sin(a) + sweep(u)); }
    if (i) for (let j = 0; j < n; j++) { const a0 = (i - 1) * n + j, b0 = (i - 1) * n + (j + 1) % n; idx.push(a0, a0 + n, b0, b0, a0 + n, b0 + n); } }
  const g = new BufferGeometry(); g.setAttribute('position', new Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
const around = (count, z, from = 0, sweep = TAU) => i => ({ p: [0, 0, z], r: [0, 0, from + (i + .5) / count * sweep] });

export default {
  name: 'Jet engine', toggles: { run: ['Start engine', 5], open: ['Open cowl', 1.6] },
  views: { hero: { az: 58, el: 6, at: [0, 1.3, -.2], w: 1.7, h: 1.42 }, front: { az: 8, el: 4, at: [0, 1.12, 0], w: 1.25, h: 1.1 }, core: { az: 78, el: 9, at: [.2, 1.12, -.3], w: .9, h: .6 } },
  build() {
    const group = new Group(), engine = new Group(), color = new Color('#e9ebee'); engine.position.y = 1.16; group.add(engine);
    const paint = solid('#ffffff', .3, { clearcoat: 1, clearcoatRoughness: .04 }); paint.color = color; const lip = metal('#dfe2e6', .09), titan = metal('#7d8794', .26), steel = metal('#b9bdc3', .22), dark = metal('#3a3d42', .4), liner = solid('#23262a', .7), hot = metal('#8a6a4c', .38), bronze = metal('#b08a54', .3), carbon = solid('#15181d', .28, { clearcoat: .8, clearcoatRoughness: .12 });

    // nacelle: one piece inlet, then two halves; the near half is a door hinged along the top
    const N = [[.745, .3], [.752, .55], [.79, .84], [.83, .9], [.875, .86], [.925, .62], [.945, .3], [.745, .3]], C = [[.745, .288], [.945, .288], [.94, -.1], [.9, -.45], [.815, -.8], [.795, -.8], [.77, -.4], [.745, 0], [.745, .288]];
    engine.add(mesh(turned(N.slice(0, 3), 200), liner), mesh(turned([[.79, .84], [.798, .875], [.83, .9], [.86, .885], [.885, .83]], 200, 0, TAU, 0), lip), mesh(turned([[.885, .83], [.905, .74], [.925, .62], [.94, .45], [.945, .3], [.745, .3]], 200), paint));
    engine.add(sector(C, Math.PI, Math.PI, paint)); const door = new Group(), inner = sector(C, .1, Math.PI - .1, paint); door.position.y = .945; inner.position.y = -.945; door.add(inner); engine.add(door); door.traverse(o => o.userData.toggle = 'open');
    for (const z of [.12, -.25, -.6]) door.add(mesh(new BoxGeometry(.05, .018, .09), dark, [.06, -.006, z]));

    // fan
    const fan = new Group(), core = new Group(); engine.add(fan, core);
    fan.add(copies(blade(.2, .735, u => .2 + .13 * Math.sin(u * 2.4), u => .35 + .72 * u, .022, u => .07 * Math.sin(u * Math.PI) - .06 * u, 22, 12), carbon, 20, around(20, .47)));
    fan.add(copies(blade(.2, .735, u => .012, u => .35 + .72 * u, .012, u => .07 * Math.sin(u * Math.PI) - .06 * u + (.2 + .13 * Math.sin(u * 2.4)) * .49 * Math.cos(.35 + .72 * u), 22, 6), titan, 20, i => { const o = around(20, .47)(i); return { ...o, r: [0, 0, o.r[2]] }; }));
    const swirl = canvasMap(1024, 512, (c, w, h) => { c.fillStyle = '#17191d'; c.fillRect(0, 0, w, h); c.strokeStyle = '#f3f4f5'; c.lineCap = 'round'; for (let i = 0; i < 260; i++) { const u = i / 260; c.lineWidth = 3 + 26 * u; c.beginPath(); c.moveTo(u * w * .8, h * (.95 - u * .62)); c.lineTo((u + .005) * w * .8, h * (.95 - (u + .005) * .62)); c.stroke(); } });
    fan.add(mesh(turned([[.205, .36], [.207, .5], [.185, .6], [.14, .7], [.085, .775], [.035, .815], [0, .825]], 128, 0, TAU, 0), solid('#ffffff', .25, { map: swirl, clearcoat: 1 })));

    // outlet guide vanes and the core case, cut away on the side of the door
    engine.add(copies(blade(.43, .75, () => .13, u => -.22, .012), steel, 18, around(18, .06, .03, Math.PI * .98)));
    const cut = (points, m) => engine.add(sector(points, Math.PI * .94, Math.PI * 1.02, m));
    cut([[.4, .3], [.43, .26], [.435, 0], [.4, -.35], [.42, -.62], [.4, -.95], [.385, -.95], [.4, -.62], [.38, -.35], [.41, 0], [.4, .3]], titan);
    for (const z of [.2, -.06, -.37, -.6, -.93]) cut([[.4, z], [.45, z], [.45, z - .018], [.4, z - .018], [.4, z]], dark);

    // spool: booster, compressor, turbine
    core.add(mesh(turned([[.2, .36], [.24, .26], [.27, .1], [.2, .06], [.21, -.02], [.25, -.34], [.12, -.38], [.12, -.6], [.2, -.62], [.23, -.93], [.05, -.97]], 128), dark));
    const stage = (z, r0, r1, n, twist, m, chord) => { core.add(copies(blade(r0 - .02, r1, () => chord, u => twist + .3 * u, chord * .11, undefined, 6, 7), m, n, around(n, z)), mesh(turned([[r0 - .03, z + chord * .5], [r0, z + chord * .5], [r0, z - chord * .5], [r0 - .03, z - chord * .5]], 96), steel)); };
    const vanes = (z, r0, r1, n, twist, m, chord) => engine.add(copies(blade(r0, r1, () => chord, () => twist, chord * .1, undefined, 3, 6), m, n, around(n, z, Math.PI * .02 , Math.PI * .96)));
    for (let i = 0; i < 3; i++) { stage(.24 - i * .075, .255 + i * .01, .39, 46, .6, titan, .042); vanes(.2 - i * .075, .26, .395, 26, -.4, steel, .026); }
    for (let i = 0; i < 8; i++) { const z = -.02 - i * .042, r0 = .215 + i * .006, r1 = .39 - i * .013; stage(z, r0, r1, 40 + i * 4, .75, i < 4 ? titan : steel, .024); vanes(z - .021, r0, r1 + .004, 24 + i * 2, -.55, steel, .015); }
    for (let i = 0; i < 5; i++) { const z = -.65 - i * .066; stage(z, .215 + i * .003, .36 + i * .008, 52, -.8, i < 2 ? bronze : hot, .034); vanes(z + .034, .22, .37 + i * .008, 24, .6, hot, .024); }

    // combustor: a perforated ring that glows from inside
    const holes = canvasMap(1024, 128, (c, w, h) => { c.fillStyle = '#000'; c.fillRect(0, 0, w, h); c.fillStyle = '#fff'; for (let y = 0; y < 5; y++) for (let x = 0; x < 64; x++) { c.beginPath(); c.arc(x * 16 + (y % 2) * 8 + 4, 16 + y * 24, y === 2 ? 5.5 : 3, 0, TAU); c.fill(); } });
    const burner = metal('#9a7452', .42, { emissive: '#ff7a22', emissiveMap: holes, emissiveIntensity: 0 }), flame = solid('#1a0d06', .9, { emissive: '#ff5a14', emissiveIntensity: 0 });
    engine.add(mesh(turned([[.35, -.39], [.352, -.41], [.352, -.57], [.33, -.6]], 160), burner), mesh(turned([[.2, -.4], [.2, -.6]], 96), flame));
    engine.add(copies(new CylinderGeometry(.009, .009, .09, 12), steel, 18, i => { const a = (i + .5) / 18 * TAU; return { p: [Math.cos(a) * .385, Math.sin(a) * .385, -.42], r: [0, 0, a - TAU / 4] }; }));
    for (const [r, z] of [[.43, -.42], [.445, -.14]]) engine.add(mesh(tube([...Array(40)].map((_, i) => { const a = i / 40 * TAU; return [Math.cos(a) * r, Math.sin(a) * r, z]; }), .008, 200, true), bronze));
    for (let i = 0; i < 7; i++) { const a = Math.PI * (.62 + i * .13), w = .012 + (i % 3) * .005; engine.add(mesh(tube([[Math.cos(a) * .455, Math.sin(a) * .455, .16], [Math.cos(a + .1) * .47, Math.sin(a + .1) * .47, -.02], [Math.cos(a + .1) * .455, Math.sin(a + .1) * .455, -.3], [Math.cos(a - .06) * .45, Math.sin(a - .06) * .45, -.55], [Math.cos(a) * .43, Math.sin(a) * .43, -.8]], w, 80), i % 2 ? steel : dark)); }
    engine.add(mesh(turned([[.41, -.95], [.42, -.97], [.36, -1.14], [.345, -1.14], [.4, -.95]], 160), hot), mesh(turned([[.2, -.96], [.19, -1.05], [.12, -1.24], [.03, -1.36], [0, -1.365]], 128, 0, TAU, 0), hot));

    // cradle
    for (const z of [.16, -.52]) { const r = z > 0 ? .96 : .9; const g = new Group(); g.add(sector([[r, -.03], [r + .035, -.03], [r + .035, .03], [r, .03], [r, -.03]], -.9, 1.8, dark)); for (const s of [-1, 1]) { const leg = mesh(new CylinderGeometry(.026, .026, .56, 24), dark, [s * .66, -.89, 0]); leg.rotation.z = s * .1; g.add(leg, mesh(new CylinderGeometry(.06, .06, .02, 32), dark, [s * .69, -1.15, 0])); } g.position.z = z; engine.add(g); }
    for (const s of [-1, 1]) { const rail = mesh(new CylinderGeometry(.018, .018, .68, 20), dark, [s * .68, -1.02, -.18]); rail.rotation.x = TAU / 4; engine.add(rail); }
    const light = new PointLight('#ff7a2a', 0, 1.6, 1.6); light.position.set(.22, 0, -.5); engine.add(light); let turn = 0;
    return { group, color, shadow: [.72, .62, .1, .55, .75], update({ run, open }, t, dt) {
      const speed = run * run; turn += dt * speed * 17 + dt * .12; fan.rotation.z = -turn; core.rotation.z = -turn * 1.37; door.rotation.z = open * 1.42;
      const flicker = 1 + .08 * Math.sin(t * 47) + .06 * Math.sin(t * 31.3), burn = Math.max(0, run - .25) * 1.33 * flicker; burner.emissiveIntensity = burn * 5; flame.emissiveIntensity = burn * 2.2; light.intensity = burn * .7; engine.position.x = Math.sin(t * 90) * .0006 * run;
    } };
  },
};
