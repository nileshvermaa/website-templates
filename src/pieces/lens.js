import { Group, Shape, SphereGeometry, CylinderGeometry, TorusGeometry } from 'three';
import { TAU, metal, solid, glass, mesh, turned, plate, circle, disc, copies, canvasMap, stagger } from './kit.js';

/** Lens element with two curved faces: radius, thickness at the edge, bulge at the front and at the back. */
const element = (r, edge, front, back) => { const p = []; for (let i = 0; i <= 24; i++) { const x = i / 24; p.push([r * x, -edge / 2 - back * (1 - x * x)]); } for (let i = 24; i >= 0; i--) { const x = i / 24; p.push([r * x, edge / 2 + front * (1 - x * x)]); } return turned(p, 128, 0, TAU, .7); };
const grip = (r, z, l, n, deep = .012) => { const s = new Shape(); for (let i = 0; i <= n * 4; i++) { const a = i / (n * 4) * TAU, q = r + (i % 4 < 2 ? 0 : -deep); s[i ? 'lineTo' : 'moveTo'](Math.cos(a) * q, Math.sin(a) * q); } s.holes.push(circle(r - .05)); return plate(s, l, .004, 6).translate(0, 0, z - l / 2); };

export default {
  name: 'Camera lens', toggles: { stop: ['Close aperture', .7], explode: ['Take apart', 1.6] },
  views: { hero: { az: 32, el: 10, at: [0, .82, 0], w: 1.3, h: .98 }, front: { az: 6, el: 5, at: [0, .82, .3], w: .8, h: .72 } },
  build() {
    const group = new Group(), body = new Group(); body.position.y = .84; group.add(body);
    const black = metal('#2b2d32', .36), satin = metal('#4a4e55', .3), rubber = solid('#141416', .7), silver = metal('#c5c9ce', .2), brass = metal('#c89a4e', .25), red = solid('#c3151b', .35, { clearcoat: 1 }), inside = solid('#050506', .75), blade = metal('#5c626b', .36);
    const coat = (c, t) => glass('#04050a', .05, { iridescence: 1, iridescenceIOR: 2.1, iridescenceThicknessMaximum: t, specularColor: c, ior: 1.75, envMapIntensity: .75 });
    const layers = [], layer = (z, lift, ...parts) => { const g = new Group(); g.add(...parts); g.position.z = z; g.userData = { z, lift }; layers.push(g); body.add(g); return g; };
    const wall = (r, r2, a, b, bevel = .012) => turned([[r2, a], [r - bevel, a], [r, a - bevel], [r, b + bevel], [r - bevel, b], [r2, b], [r2, a]], 200);
    const engraved = (r, len, z, draw) => { const g = turned([[r, z - len / 2], [r, z + len / 2]], 200, 0, TAU, 0); return mesh(g, solid('#ffffff', .4, { map: canvasMap(4096, 160, (c, w, h) => { c.fillStyle = '#101114'; c.fillRect(0, 0, w, h); c.textAlign = 'center'; c.textBaseline = 'middle'; draw(c, w, h); }) })); };

    // front ring with its engraving, filter thread, hood mount
    const name = plate(disc(.6, [circle(.475)]), .012, .001, 160), uv = name.attributes.uv, pos = name.attributes.position; for (let i = 0; i < uv.count; i++) uv.setXY(i, pos.getX(i) / 1.2 + .5, pos.getY(i) / 1.2 + .5);
    const legend = canvasMap(2048, 2048, (c, w) => { c.fillStyle = '#0e0f11'; c.fillRect(0, 0, w, w); c.translate(w / 2, w / 2); c.font = '600 62px "Segoe UI",sans-serif'; c.textAlign = 'center'; const arc = (text, mid, color) => { c.fillStyle = color; const step = .046; [...text].forEach((ch, i) => { c.save(); c.rotate(mid + (i - (text.length - 1) / 2) * step); c.fillText(ch, 0, -w * .432); c.restore(); }); }; arc('NV OPTICS  50 mm  1:1.2', 0, '#eceff2'); arc('ASPHERICAL', Math.PI * .66, '#e2b45b'); arc('Ø 82', -Math.PI * .66, '#eceff2'); });
    const thread = []; for (let i = 0; i < 14; i++) thread.push([.615 + (i % 2) * .008, .57 - i * .008]);
    layer(0, .62, mesh(wall(.67, .615, .58, .4), black), mesh(turned(thread, 160), satin), mesh(name, solid('#ffffff', .45, { map: legend }), [0, 0, .44]), mesh(new TorusGeometry(.672, .006, 12, 200), red, [0, 0, .415]));
    layer(.4, .95, mesh(element(.475, .05, .1, .03), coat('#9a7bff', 330)), mesh(turned([[.478, -.03], [.5, -.03], [.5, .03], [.478, .03]], 128), inside));
    layer(.24, .52, mesh(element(.42, .04, .055, -.045), coat('#6fd0a0', 420)), mesh(wall(.46, .422, .035, -.035, .004), brass));

    // iris: nine blades that turn on pins and slide over each other
    const iris = new Group(), blades = [], arc = new Shape(), mid = .405, half = .06, reach = 2.1; arc.absarc(0, 0, mid + half, -.12, reach, false); arc.absarc(Math.cos(reach) * mid, Math.sin(reach) * mid, half, reach, reach + Math.PI, false); arc.absarc(0, 0, mid - half, reach, -.12, true); arc.absarc(Math.cos(-.12) * mid, Math.sin(-.12) * mid, half, -.12 + Math.PI, -.12 + TAU, false);
    const leaf = plate(arc, .0035, .0006, 40).translate(-mid, 0, 0); for (let i = 0; i < 9; i++) { const g = new Group(), b = mesh(leaf, blade); g.rotation.z = i / 9 * TAU; b.position.set(mid, 0, i * .0042 - .018); b.rotation.x = .012; g.add(b); iris.add(g); blades.push(b); }
    layer(.08, .16, iris, mesh(plate(disc(.52, [circle(.4)]), .012, .002, 120), satin, [0, 0, -.045]), copies(new CylinderGeometry(.014, .014, .016, 20).rotateX(TAU / 4), brass, 9, i => ({ p: [Math.cos(i / 9 * TAU) * mid, Math.sin(i / 9 * TAU) * mid, .028] }))).traverse(o => o.userData.toggle = 'stop');
    layer(-.1, -.18, mesh(element(.36, .035, -.045, .05), coat('#ffb46a', 260)), mesh(wall(.42, .362, .035, -.035, .004), brass));
    layer(-.24, -.44, mesh(element(.33, .04, .05, .06), coat('#7ea4ff', 360)), mesh(wall(.4, .332, .04, -.04, .004), satin));

    // barrel: focus ring, scale, aperture ring, mount
    layer(0, .34, mesh(wall(.7, .55, .4, .33), satin), mesh(grip(.725, .2, .24, 84), rubber), mesh(wall(.7, .6, .08, .02), satin));
    const feet = [['∞', 0], ['10', .05], ['5', .095], ['3', .14], ['2', .185], ['1.5', .232], ['1', .285], ['0.7', .335], ['0.5', .388]];
    layer(0, -.05, engraved(.69, .13, -.05, (c, w, h) => { for (let k = 0; k < 2; k++) for (const [t, x] of feet) { const X = (x + k * .5 + .03) * w % w; c.fillStyle = '#f0f2f4'; c.font = '600 58px "Segoe UI",sans-serif'; c.fillText(t, X, 52); c.fillStyle = '#e2b45b'; c.fillRect(X - 2, 104, 4, 44); } }), mesh(turned([[.69, .015], [.6, .015], [.58, -.115], [.69, -.115]], 160), black));
    layer(0, -.4, mesh(wall(.68, .5, -.125, -.17), satin), mesh(grip(.69, -.225, .1, 60, .016), black), engraved(.665, .075, -.315, (c, w, h) => { for (let k = 0; k < 3; k++) ['1.2', '1.4', '2', '2.8', '4', '5.6', '8', '11', '16'].forEach((t, i) => { c.fillStyle = i ? '#f0f2f4' : '#ff6a4a'; c.font = '600 84px "Segoe UI",sans-serif'; c.fillText(t, (k / 3 + i * .034 + .02) * w, h / 2); }); }), mesh(turned([[.665, -.277], [.5, -.277], [.5, -.353], [.665, -.353]], 160), black)).traverse(o => o.userData.toggle = 'stop');
    layer(0, -.8, mesh(turned([[.45, -.36], [.66, -.36], [.66, -.4], [.6, -.45], [.45, -.45], [.45, -.36]], 160), black), mesh(turned([[.4, -.45], [.57, -.45], [.57, -.475], [.5, -.48], [.5, -.54], [.4, -.54], [.4, -.45]], 160), silver), copies(turned([[.5, -.505], [.545, -.505], [.545, -.53], [.5, -.53]], 24, 0, .8), silver, 3, i => ({ p: [0, 0, 0], r: [0, 0, i / 3 * TAU] })), mesh(new SphereGeometry(.028, 24, 16), red, [.36, .555, -.4]), mesh(turned([[.4, -.3], [.4, -.54]], 128), inside), copies(new CylinderGeometry(.013, .013, .012, 16).rotateX(TAU / 4), brass, 9, i => { const a = -.7 + i * .085 - TAU / 4 + .36; return { p: [Math.cos(a) * .45, Math.sin(a) * .45, -.54] }; }));
    for (const l of layers) l.traverse(o => { o.userData.toggle ??= 'explode'; if (o.material?.transparent) o.renderOrder = 3; });

    const cradle = new Group(); for (const z of [-.24, .3]) { const c = mesh(turned([[.732, z - .022], [.762, z - .022], [.762, z + .022], [.732, z + .022], [.732, z - .022]], 60, -.62, 1.24), silver); cradle.add(c); } for (const s of [-1, 1]) cradle.add(mesh(new CylinderGeometry(.016, .016, .6, 20).rotateX(TAU / 4), silver, [s * .3, -.72, .03])); for (const [x, z] of [[-.3, -.24], [.3, -.24], [-.3, .3], [.3, .3]]) cradle.add(mesh(new CylinderGeometry(.014, .03, .11, 24), silver, [x, -.785, z])); body.add(cradle);
    return { group, shadow: [.44, .42, .12, .4, .7], update({ stop, explode }, t) { const e = stagger(explode, 0, 1); for (const l of layers) l.position.z = l.userData.z + l.userData.lift * e * 1.05; for (const b of blades) b.rotation.z = stop * .7; body.rotation.y = -e * .55; group.scale.setScalar(1 - .22 * e); } };
  },
};
