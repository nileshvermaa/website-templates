import { Group, Shape, BoxGeometry, CylinderGeometry, TorusGeometry, SphereGeometry, Path } from 'three';
import { TAU, metal, solid, glass, mesh, turned, plate, circle, disc, tube, copies, canvasMap, stagger } from './kit.js';

/** Spoked wheel with pointed teeth. */
function wheel(teeth, r, spokes, depth = .022) {
  const s = new Shape(), tooth = TAU * r / teeth * .55;
  for (let i = 0; i < teeth; i++) for (const [f, d] of [[0, -tooth], [.22, -tooth], [.42, 0], [.58, 0], [.78, -tooth]]) { const a = (i + f) / teeth * TAU, q = r + d; s[i || f ? 'lineTo' : 'moveTo'](Math.cos(a) * q, Math.sin(a) * q); }
  s.closePath(); const inner = r * .8 - tooth, hub = r * .24;
  for (let i = 0; i < spokes; i++) { const p = new Path(), a = i / spokes * TAU, g = .11, b = a + TAU / spokes; p.absarc(0, 0, inner, a + g * .5, b - g * .5, false); p.absarc(0, 0, hub, b - g * 1.6, a + g * 1.6, true); p.closePath(); s.holes.push(p); }
  return plate(s, depth, .003, 24);
}
const bridge = (points, holes) => { const s = new Shape(); s.moveTo(...points[0]); for (let i = 1; i < points.length; i++) { const p = points[i], q = points[(i + 1) % points.length]; s.quadraticCurveTo(...p, (p[0] + q[0]) / 2, (p[1] + q[1]) / 2); } s.closePath(); s.holes.push(...holes); return plate(s, .05, .009, 32); };

export default {
  name: 'Skeleton watch', toggles: { explode: ['Take apart', 1.5], glow: ['Night glow', .7] },
  views: { hero: { az: 24, el: 12, at: [0, 1.14, 0], w: 1.5, h: 1.24 }, close: { az: -18, el: 10, at: [-.3, .95, .1], w: .62, h: .5 } },
  build() {
    const group = new Group(), body = new Group(); body.position.y = 1.16; group.add(body); body.rotation.x = -.1;
    const steel = metal('#c9ccd1', .16), brushed = metal('#aeb2b8', .34, { anisotropy: .7 }), brass = metal('#d9a951', .24), rose = metal('#e0a184', .2), blue = metal('#1c3f9e', .18, { clearcoat: .6 }), dark = metal('#33363b', .36);
    const ruby = solid('#a3062c', .08, { transmission: 0, clearcoat: 1, emissive: '#4a0012', emissiveIntensity: .35 }), lume = solid('#dfe8dc', .6, { emissive: '#3dffb0', emissiveIntensity: 0 });
    // Geneva stripes and perlage are ground into the metal: they change how rough it is, not its colour
    const stripes = canvasMap(1024, 1024, (c, w) => { for (let i = 0; i < 16; i++) { const g = c.createLinearGradient(i * 64, 0, i * 64 + 64, 0); g.addColorStop(0, '#404040'); g.addColorStop(.92, '#d0d0d0'); g.addColorStop(1, '#303030'); c.fillStyle = g; c.fillRect(i * 64, 0, 64, w); } }, false, [.8, .8]);
    const perlage = canvasMap(1024, 1024, c => { c.fillStyle = '#777'; c.fillRect(0, 0, 1024, 1024); for (let y = 0; y < 18; y++) for (let x = 0; x < 18; x++) { const X = x * 58 + (y % 2) * 29, Y = y * 58; const g = c.createRadialGradient(X - 10, Y - 10, 2, X, Y, 38); g.addColorStop(0, '#ddd'); g.addColorStop(1, '#333'); c.fillStyle = g; c.beginPath(); c.arc(X, Y, 38, 0, TAU); c.fill(); } }, false, [1.1, 1.1]);
    const striped = metal('#c3c6ca', 1, { roughnessMap: stripes, bumpMap: stripes, bumpScale: .6 }), base = metal('#8f9399', .8, { roughnessMap: perlage, bumpMap: perlage, bumpScale: .8 });
    const layer = (z, lift, ...parts) => { const g = new Group(); g.add(...parts); g.position.z = z; g.userData = { z, lift }; body.add(g); return g; }, layers = [];

    // case, lugs, crown
    const lug = () => { const s = new Shape(); s.moveTo(-.1, 0); s.lineTo(.1, 0); s.quadraticCurveTo(.1, .26, .05, .42); s.quadraticCurveTo(0, .47, -.05, .42); s.quadraticCurveTo(-.1, .26, -.1, 0); return plate(s, .16, .022); };
    const caseParts = [mesh(turned([[.93, -.17], [1.02, -.17], [1.08, -.12], [1.1, -.02], [1.1, .05], [1.07, .1], [.93, .1], [.93, -.17]], 220), brushed)];
    for (const [x, y] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) { const l = mesh(lug(), steel, [x * .56, y * .82, -.14]); l.rotation.z = (y < 0 ? Math.PI : 0) - x * y * .16; caseParts.push(l); }
    const crown = mesh(plate((() => { const s = new Shape(); for (let i = 0; i <= 120; i++) { const a = i / 120 * TAU, r = .13 + .008 * Math.sign(Math.sin(a * 30)); s[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r); } return s; })(), .14, .015), steel, [1.12, 0, -.02]); crown.rotation.y = TAU / 4; caseParts.push(crown);
    layers.push(layer(0, 0, ...caseParts));
    layers.push(layer(-.16, -.75, mesh(plate(disc(.94), .05, .006), base)));

    // going train, laid out so neighbouring wheels really mesh
    const at = { barrel: [-.36, .4], center: [0, 0], third: [.18, -.312], fourth: [-.106, -.362], escape: [-.341, -.447], balance: [-.5, -.06] };
    const spin = {}; const add = (key, z, ...parts) => { const g = new Group(); g.add(...parts); g.position.set(...at[key], z); spin[key] = g; return g; };
    const arbor = (h, r = .022) => { const m = mesh(new CylinderGeometry(r, r, h, 24), steel); m.rotation.x = TAU / 4; return m; };
    layers.push(layer(-.085, -.38,
      add('barrel', 0, mesh(plate(disc(.3), .055, .006), striped), mesh(wheel(84, .36, 0, .03), brass), arbor(.14, .05)),
      add('center', .035, mesh(wheel(80, .3, 5), rose), arbor(.12)), add('third', .005, mesh(wheel(75, .24, 5), brass), arbor(.12)),
      add('fourth', .06, mesh(wheel(70, .21, 4), rose), arbor(.12)), add('escape', .02, mesh(wheel(15, .13, 4), steel), arbor(.1, .014))));

    // bridges hold the pivots, each in a ruby set in gold
    const jewel = ([x, y], r = .045) => { const g = new Group(); g.add(mesh(new TorusGeometry(r * 1.25, r * .28, 12, 48), brass), mesh(new CylinderGeometry(r, r, .02, 40).rotateX(TAU / 4), ruby), mesh(new SphereGeometry(r * .3, 16, 12), steel, [0, 0, .008])); g.position.set(x, y, .053); return g; };
    const screw = (x, y, r = .034) => { const g = new Group(); g.add(mesh(new CylinderGeometry(r, r, .022, 32).rotateX(TAU / 4), blue), mesh(new BoxGeometry(r * 1.9, r * .28, .008), dark, [0, 0, .011])); g.rotation.z = x * 9 + y * 5; g.position.set(x, y, .058); return g; };
    const top = bridge([[-.84, .3], [-.78, .74], [-.3, .92], [.2, .9], [.3, .62], [-.02, .52], [-.1, .26], [-.42, .16]], [circle(.17, ...at.barrel), circle(.05, .06, .74)]);
    const cock = bridge([[.76, -.1], [.8, -.44], [.4, -.86], [-.1, -.88], [-.22, -.7], [-.2, -.3], [.02, -.18], [.16, .16], [.5, .1]], [circle(.1, .47, -.2), circle(.12, .3, -.56)]);
    layers.push(layer(.012, .16, mesh(top, striped), mesh(cock, striped), jewel(at.third), jewel(at.fourth), jewel([.0, 0], .05), screw(-.68, .42), screw(-.1, .8), screw(.17, .76), screw(.66, -.28), screw(.38, -.76), screw(.62, -.02), screw(-.08, -.78)));

    // balance wheel and its hairspring swing 3 times a second
    const spiral = []; for (let i = 0; i <= 420; i++) { const a = i / 420 * TAU * 9; spiral.push([Math.cos(a) * (.03 + .115 * i / 420), Math.sin(a) * (.03 + .115 * i / 420), 0]); }
    const spring = mesh(tube(spiral, .0024, 900), blue, [0, 0, .03]), balance = add('balance', 0, mesh(new TorusGeometry(.25, .017, 16, 120), brass), mesh(new BoxGeometry(.49, .034, .018), brass), mesh(new BoxGeometry(.034, .49, .018), brass), arbor(.14, .016),
      copies(new CylinderGeometry(.013, .013, .03, 16), rose, 16, i => ({ p: [Math.cos(i / 16 * TAU + .2) * .275, Math.sin(i / 16 * TAU + .2) * .275, 0], r: [0, 0, i / 16 * TAU + .2 - TAU / 4] })));
    const arm = mesh(bridge([[-.56, -.12], [-.82, -.2], [-.9, .04], [-.78, .16], [-.46, .02]], []), striped, [0, 0, .055]); const springAt = new Group(); springAt.position.set(...at.balance, 0); springAt.add(spring);
    const stone = jewel(at.balance, .038); stone.position.z = .108;
    layers.push(layer(.05, .4, balance, springAt, arm, stone, (() => { const s = screw(-.8, .0); s.position.z = .11; return s; })()));

    // chapter ring, markers, hands
    const print = canvasMap(2048, 2048, (c, w) => { c.fillStyle = '#0b0d11'; c.fillRect(0, 0, w, w); c.translate(w / 2, w / 2); c.fillStyle = '#e9ecef'; for (let i = 0; i < 240; i++) { c.save(); c.rotate(i / 240 * TAU); const m = i % 4 === 0; c.fillRect(-(m ? 3 : 1.5), -w * .492, m ? 6 : 3, m ? 40 : 24); c.restore(); } c.font = '600 44px "Segoe UI",sans-serif'; c.textAlign = 'center'; for (let i = 5; i <= 60; i += 5) { c.save(); c.rotate(i / 60 * TAU); c.fillText(String(i).padStart(2, '0'), 0, -w * .443); c.restore(); } });
    const ring = plate(disc(.925, [circle(.765)]), .035, .004, 128), uv = ring.attributes.uv, pos = ring.attributes.position; for (let i = 0; i < uv.count; i++) uv.setXY(i, pos.getX(i) / 1.88 + .5, pos.getY(i) / 1.88 + .5);
    const marks = i => { const a = i / 12 * TAU; return { p: [Math.sin(a) * .765, Math.cos(a) * .765, .045], r: [0, 0, -a] }; };
    layers.push(layer(.1, .72, mesh(ring, solid('#ffffff', .42, { map: print, clearcoat: .5 })), copies(new BoxGeometry(.05, .17, .035), steel, 12, marks), copies(new BoxGeometry(.026, .14, .04), lume, 12, marks)));
    const hand = (length, width, m) => { const s = new Shape(); s.moveTo(-width * .3, -.1); s.lineTo(width * .3, -.1); s.lineTo(width, length * .22); s.lineTo(0, length); s.lineTo(-width, length * .22); s.closePath(); const i = new Path(); i.moveTo(0, length * .82); i.lineTo(-width * .55, length * .26); i.lineTo(width * .55, length * .26); i.closePath(); s.holes.push(i); const g = new Group(), t = new Shape(); t.moveTo(0, length * .82); t.lineTo(-width * .55, length * .26); t.lineTo(width * .55, length * .26); g.add(mesh(plate(s, .018, .004), m), mesh(plate(t, .012, .001), lume)); return g; };
    const hour = hand(.5, .055, steel), minute = hand(.76, .042, steel), second = new Group(); minute.position.z = .024; second.position.z = .05;
    second.add(mesh(new BoxGeometry(.009, 1.02, .008), blue, [0, .26, 0]), mesh(new TorusGeometry(.036, .009, 10, 40), blue, [0, -.2, 0]), mesh(new CylinderGeometry(.034, .034, .02, 32).rotateX(TAU / 4), steel));
    layers.push(layer(.155, 1.05, hour, minute, second));
    layers.push(layer(.1, 1.45, mesh(turned([[.93, 0], [1.075, 0], [1.05, .1], [.985, .14], [.95, .135], [.93, .1], [.93, 0]], 220), steel), mesh(turned([[0, .15], [.5, .146], [.85, .135], [.952, .11]], 128, 0, TAU, 0), glass())));
    for (const l of layers) l.traverse(o => { if (l.userData.lift) o.userData.toggle = 'explode'; });

    return {
      group, shadow: [.95, .2, .2, .5, .7],
      update({ explode, glow }, t) {
        const e = stagger(explode, 0, 1); for (const l of layers) l.position.z = l.userData.z + l.userData.lift * e; body.rotation.y = -.5 * e; body.position.z = -.35 * e;
        const d = new Date(), s = d.getSeconds() + d.getMilliseconds() / 1000, m = d.getMinutes() + s / 60, h = d.getHours() % 12 + m / 60, beat = Math.floor(s * 6) / 6;
        second.rotation.z = -beat / 60 * TAU; minute.rotation.z = -m / 60 * TAU; hour.rotation.z = -h / 12 * TAU;
        const swing = Math.sin(t * TAU * 3); balance.rotation.z = swing * 3.6; spring.rotation.z = swing * .5; const breathe = 1 + swing * .05; spring.scale.set(breathe, breathe, 1);
        spin.fourth.rotation.z = -beat / 60 * TAU; spin.escape.rotation.z = beat * TAU / 5; spin.third.rotation.z = beat / 60 * TAU * .25; spin.center.rotation.z = -m / 60 * TAU; spin.barrel.rotation.z = m / 60 * TAU * .2;
        lume.emissiveIntensity = glow * 1.5;
      },
    };
  },
};
