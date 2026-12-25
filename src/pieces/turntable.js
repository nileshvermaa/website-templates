import { Group, BoxGeometry, CylinderGeometry, Shape, Color, PlaneGeometry, ShaderMaterial, PointLight } from 'three';
import { TAU, metal, solid, mesh, lathe, plate, roundRect, copies, canvasMap, random, stagger, tube, circle } from './kit.js';
import { ADDITIVE } from '../stage.js';

const wood = (rnd, dark) => canvasMap(2048, 1024, (c, w, h) => { c.fillStyle = dark ? '#5a3115' : '#fff'; c.fillRect(0, 0, w, h); for (let i = 0; i < 1500; i++) { const y = rnd() * h, a = 6 + rnd() * 16, f = .001 + rnd() * .0022, p = rnd() * 7; c.strokeStyle = dark ? `hsla(${20 + rnd() * 10} ${50 + rnd() * 15}% ${8 + rnd() * 26}% / ${.05 + rnd() * .22})` : `rgba(0,0,0,${rnd() * .16})`; c.lineWidth = .6 + rnd() * rnd() * 7; c.beginPath(); for (let x = -20; x <= w + 20; x += 32) c.lineTo(x, y + Math.sin(x * f + p + y * .004) * a + Math.sin(x * .0071 + p) * 2); c.stroke(); } for (let i = 0; i < 5000; i++) { c.fillStyle = dark ? 'rgba(20,8,2,.35)' : 'rgba(0,0,0,.5)'; c.fillRect(rnd() * w, rnd() * h, 5 + rnd() * 22, 1); } }, dark);

export default {
  name: 'Turntable', toggles: { play: ['Play', 1.8], lamp: ['Mood light', 1] },
  views: { hero: { az: 30, el: 27, at: [0, .3, 0], w: 1.32, h: .84 }, close: { az: 58, el: 17, at: [.35, .34, .1], w: .62, h: .42 } },
  build(stage) {
    const group = new Group(), rnd = random(5), color = new Color('#e2572b');
    const walnut = solid('#ffffff', .42, { map: wood(rnd, true), bumpMap: wood(random(5), false), bumpScale: .5, clearcoat: .55, clearcoatRoughness: .22 }), alu = metal('#c9ccd0', .22), polish = metal('#e3e5e8', .08), deck = metal('#1b1c1f', .42), dark = solid('#0d0e10', .5), rubber = solid('#121315', .85), stylusRed = solid('#d1301c', .35, { clearcoat: 1 });
    const flat = g => g.rotateX(-TAU / 4), body = flat(plate(roundRect(2.05, 1.62, .07), .17, .014)), uv = body.attributes.uv, p = body.attributes.position; for (let i = 0; i < uv.count; i++) Math.abs(body.attributes.normal.getX(i)) > .72 ? uv.setXY(i, p.getZ(i) / 2.1 + .5, p.getY(i) / 1.8 + .2) : uv.setXY(i, p.getX(i) / 2.1 + .5, (p.getZ(i) + p.getY(i)) / 1.8 + .5);
    group.add(mesh(body, walnut, [0, .09, 0]), mesh(flat(plate(roundRect(1.93, 1.5, .045), .012, .004)), deck, [0, .256, 0]));
    group.add(copies(lathe([[0, 0], [.095, 0], [.1, .012], [.1, .05], [.08, .062], [.06, .062], [.06, .095], [0, .095]], 64), polish, 4, i => ({ p: [(i & 1 ? 1 : -1) * .86, 0, (i & 2 ? 1 : -1) * .64] })));

    // platter with strobe dots, record, label
    const X = -.27, platter = new Group(); platter.position.set(X, .272, 0); group.add(platter);
    platter.add(mesh(lathe([[0, 0], [.69, 0], [.705, .008], [.705, .052], [.695, .062], [.66, .064], [0, .064]], 220), alu), copies(new BoxGeometry(.011, .011, .006), dark, 360, i => { const a = (i >> 1) / 180 * TAU; return { p: [Math.sin(a) * .704, i & 1 ? .02 : .038, Math.cos(a) * .704], r: [0, a, 0] }; }), mesh(new CylinderGeometry(.66, .66, .008, 160), rubber, [0, .067, 0]));
    const groove = canvasMap(16, 2048, (c, w, h) => { const r = random(9); for (let y = 0; y < h; y++) { const v = 88 + r() * 60; c.fillStyle = `rgb(0,${v},0)`; c.fillRect(0, y, w, 1); } for (const y of [.2, .37, .55, .74]) { c.fillStyle = 'rgb(0,28,0)'; c.fillRect(0, y * h, w, 9); } }, false);
    const vinyl = metal('#0b0b0d', .75, { metalness: .35, roughnessMap: groove, anisotropy: .95, anisotropyRotation: Math.PI / 2, specularIntensity: 1 }), gloss = solid('#070708', .12), Y = .073;
    platter.add(mesh(lathe([[.222, Y + .0055], [.61, Y + .0055]], 256, 0, TAU, 0), vinyl), mesh(lathe([[.61, Y + .0055], [.625, Y + .007], [.632, Y + .004], [.625, Y], [0, Y]], 220, 0, TAU, 0), gloss), mesh(lathe([[0, Y + .005], [.222, Y + .0055]], 128, 0, TAU, 0), gloss));
    const label = canvasMap(1024, 1024, (c, w) => { c.fillStyle = '#f2ead9'; c.fillRect(0, 0, w, w); c.translate(w / 2, w / 2); for (let i = 0; i < 9; i++) { c.fillStyle = ['#e2572b', '#f0a63a', '#1f5f66'][i % 3]; c.beginPath(); c.arc(0, 150, 470 - i * 44, Math.PI, TAU); c.fill(); } c.fillStyle = '#f2ead9'; c.fillRect(-w / 2, 150, w, w); c.fillStyle = '#23201b'; c.textAlign = 'center'; c.font = '700 74px "Segoe UI",sans-serif'; c.fillText('NILESH.SYS', 0, 250); c.font = '38px "Segoe UI",sans-serif'; c.fillText('Side A  ·  33⅓ RPM  ·  Stereo', 0, 312); });
    const sticker = new CylinderGeometry(.205, .205, .002, 128); platter.add(mesh(sticker, solid('#ffffff', .62, { map: label }), [0, Y + .0065, 0]), mesh(lathe([[0, .13], [.006, .13], [.011, .122], [.011, .06]], 32), polish));

    // tonearm on its bearing
    const base = new Group(); base.position.set(.72, .268, -.42); group.add(base); base.add(mesh(lathe([[0, 0], [.155, 0], [.16, .008], [.155, .02], [.1, .024], [.095, .07], [.06, .075], [.055, .1], [0, .1]], 128), alu), mesh(new CylinderGeometry(.135, .135, .004, 96), deck, [0, .022, 0]));
    const arm = new Group(), tilt = new Group(); arm.position.y = .128; base.add(arm); arm.add(tilt, mesh(new BoxGeometry(.018, .1, .07), alu, [-.048, .0, 0]), mesh(new BoxGeometry(.018, .1, .07), alu, [.048, .0, 0]), mesh(new CylinderGeometry(.048, .055, .05, 48), polish, [0, -.045, 0]));
    tilt.add(mesh(tube([[0, 0, -.1], [0, 0, .12], [.012, 0, .3], [.055, 0, .5], [.05, 0, .68], [0, 0, .84]], .0125, 120), polish), mesh(new CylinderGeometry(.014, .014, .11, 24).rotateZ(TAU / 4), polish));
    tilt.add(mesh(lathe([[0, 0], [.055, 0], [.062, .008], [.062, .085], [.055, .093], [0, .093]], 96).rotateX(-TAU / 4), alu, [0, 0, -.1]), copies(new BoxGeometry(.004, .01, .05), dark, 40, i => { const a = i / 40 * TAU; return { p: [Math.cos(a) * .0615, Math.sin(a) * .0615, -.15], r: [0, 0, a + TAU / 4] }; }));
    const head = new Group(); head.position.set(-.006, -.004, .84); head.rotation.y = -.36; tilt.add(head); const shell = new Shape(); shell.moveTo(-.02, 0); shell.lineTo(-.036, .04); shell.lineTo(-.036, .15); shell.lineTo(.036, .15); shell.lineTo(.036, .04); shell.lineTo(.02, 0); shell.closePath(); shell.holes.push(circle(.008, 0, .06), circle(.006, 0, .085));
    head.add(mesh(new CylinderGeometry(.017, .017, .05, 32).rotateX(TAU / 4), alu, [0, 0, 0]), mesh(plate(shell, .008, .002).rotateX(TAU / 4), dark, [0, .008, .01]), mesh(new BoxGeometry(.046, .03, .07), stylusRed, [0, -.018, .105]), mesh(new BoxGeometry(.03, .014, .04), dark, [0, -.036, .13]), mesh(tube([[.036, .002, .12], [.07, .004, .13], [.085, .022, .15]], .0035, 24), polish)); const needle = mesh(new CylinderGeometry(.003, .001, .022, 12), polish, [0, -.048, .148]); head.add(needle);
    group.add(mesh(new CylinderGeometry(.012, .012, .1, 24), alu, [.86, .31, .02]), mesh(new BoxGeometry(.06, .014, .02), alu, [.845, .362, .02]));

    // controls
    const knob = lathe([[0, 0], [.058, 0], [.06, .006], [.056, .03], [.05, .034], [0, .034]], 96), start = mesh(knob, alu, [-.8, .268, .6]), lampMat = solid('#1a0703', .4, { emissive: '#ffffff', emissiveIntensity: .15 }); lampMat.emissive = color; start.userData.toggle = 'play'; group.add(start, mesh(new CylinderGeometry(.013, .013, .008, 24), lampMat, [-.68, .27, .6]));
    const slot = mesh(new BoxGeometry(.03, .004, .42), dark, [.82, .269, .4]), slider = mesh(plate(roundRect(.07, .04, .008), .025, .004).rotateX(-TAU / 4), alu, [.82, .27, .4]); group.add(slot, slider, copies(new BoxGeometry(.022, .003, .003), alu, 11, i => ({ p: [.86, .2695, .21 + i * .038] })));
    // light spilling from under the plinth onto the floor
    const spill = mesh(new PlaneGeometry(6, 6), new ShaderMaterial({ ...ADDITIVE, uniforms: { c: { value: color }, k: { value: 0 } }, vertexShader: 'varying vec2 p; void main(){ p = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: `varying vec2 p; uniform vec3 c; uniform float k; void main(){ float s = max(length(max(abs(p) - vec2(.96, .74), 0.)) - .05, 0.); gl_FragColor = vec4(c * k * (exp(-s * 7.) * .85 + exp(-s * 2.4) * .22) * smoothstep(1.9, .8, s), 0.);
        #include <colorspace_fragment>
      }` }), [0, .006, 0]); spill.rotation.x = -TAU / 4; spill.renderOrder = -3; spill.layers.set(1); group.add(spill); const glow = new PointLight('#fff', 0, 2.6, 1.7); glow.position.set(.3, .95, -.5); group.add(glow);
    let turn = 0, played = 0;
    return { group, color, shadow: [1.02, .8, .07, .16, .8], update({ play, lamp }, t, dt) {
      const lift = stagger(play, 0, .3) - stagger(play, .72, 1), over = stagger(play, .22, .75); played = play > .98 ? (played + dt * .004) % .22 : played * Math.exp(-dt * 2); turn += dt * TAU * (100 / 3 / 60) * stagger(play, .05, .5); platter.rotation.y = -turn;
      arm.rotation.y = -(over * (.40 + played)); tilt.rotation.x = .012 + (1 - over) * -.014 - lift * .07; tilt.rotation.z = Math.sin(turn) * .0015 * play; lampMat.emissiveIntensity = .15 + 3 * play; const beat = lamp * (1 + .14 * play * Math.sin(t * 8.4)); spill.material.uniforms.k.value = beat * (stage.stage === 'white' ? .25 : 1); glow.color.copy(color); glow.intensity = beat * .45;
    } };
  },
};
