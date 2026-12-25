import { Group, BoxGeometry, CylinderGeometry, Color, PlaneGeometry, PointLight } from 'three';
import { TAU, metal, solid, mesh, plate, roundRect, copies, canvasMap, random, stagger } from './kit.js';

/** Copper routes that leave the socket and spread over the board, always turning by 45 degrees. */
function routes(rnd) {
  const out = [], used = new Set(), key = (x, y) => x * 400 + y, N = 170;
  for (let side = 0; side < 4; side++) for (let i = -26; i <= 26; i++) {
    let x = i, y = 37, dx = 0; const path = [[x, y]], want = Math.sign(i) * (rnd() < .75 ? 1 : 0); let run = 3 + Math.abs(26 - Math.abs(i)) * .9 + rnd() * 3 | 0; const len = 24 + rnd() * 70 | 0;
    for (let s = 0; s < len; s++) { if (--run < 0) { dx = dx ? 0 : want; run = 5 + rnd() * 22 | 0; } const nx = x + dx, ny = y + 1; if (ny > N / 2 - 4 || Math.abs(nx) > N / 2 - 4) break; const q = [[nx, ny], [ny, -nx], [-nx, -ny], [-ny, nx]][side]; if (used.has(key(...q))) { if (!dx) break; dx = 0; continue; } used.add(key(...q)); x = nx; y = ny; path.push([x, y]); }
    if (path.length > 5) out.push(path.map(([a, b]) => [[a, b], [b, -a], [-a, -b], [-b, a]][side].map(v => (v / N + .5))));
  }
  return out;
}

export default {
  name: 'Processor', toggles: { on: ['Power', 1.2], open: ['Lift the lid', 1.4] },
  views: { hero: { az: 32, el: 33, at: [0, .2, 0], w: 1.5, h: .8 }, close: { az: 48, el: 24, at: [0, .16, 0], w: .56, h: .38 } },
  build() {
    const group = new Group(), rnd = random(21), color = new Color('#36c5ff'), wires = routes(rnd), S = 2048;
    const line = (c, w, style) => { c.lineCap = c.lineJoin = 'round'; for (const p of wires) { c.strokeStyle = style; c.lineWidth = w; c.beginPath(); p.forEach(([x, y], i) => c[i ? 'lineTo' : 'moveTo'](x * S, y * S)); c.stroke(); } };
    const pads = (c, a, b) => { for (const p of wires) { const [x, y] = p[p.length - 1]; c.fillStyle = a; c.beginPath(); c.arc(x * S, y * S, 9, 0, TAU); c.fill(); c.fillStyle = b; c.beginPath(); c.arc(x * S, y * S, 4, 0, TAU); c.fill(); } };
    const chips = []; for (let i = 0; i < 400 && chips.length < 26; i++) { const x = (rnd() - .5) * 1.96, y = (rnd() - .5) * 1.96, w = .06 + rnd() * .13, h = .05 + rnd() * .1; if (Math.max(Math.abs(x) - w, Math.abs(y) - h) < .62 || Math.max(Math.abs(x) + w, Math.abs(y) + h) > 1.03 || chips.some(q => Math.abs(q[0] - x) < q[2] / 2 + w / 2 + .05 && Math.abs(q[1] - y) < q[3] / 2 + h / 2 + .05)) continue; chips.push([x, y, w, h]); }
    const map = canvasMap(S, S, c => { c.fillStyle = '#0a1512'; c.fillRect(0, 0, S, S); line(c, 6.4, '#1b4a3a'); pads(c, '#c99a4b', '#0a0a0a'); c.strokeStyle = c.fillStyle = '#c9d2cf'; c.lineWidth = 2; c.font = '15px Consolas,monospace'; chips.forEach(([x, y, w, h], i) => { const X = (x / 2.1 + .5) * S, Y = (y / 2.1 + .5) * S; c.strokeRect(X - w / 4.2 * S - 8, Y - h / 4.2 * S - 8, w / 2.1 * S + 16, h / 2.1 * S + 16); c.fillText('U' + (100 + i), X - w / 4.2 * S - 6, Y - h / 4.2 * S - 13); }); for (let i = 0; i < 1400; i++) { c.fillStyle = '#7f8f63'; c.fillRect(rnd() * S, rnd() * S, 2.5, 2.5); } });
    const rough = canvasMap(S, S, c => { c.fillStyle = 'rgb(0,95,0)'; c.fillRect(0, 0, S, S); line(c, 6.4, 'rgb(0,60,0)'); pads(c, 'rgb(0,60,255)', 'rgb(0,200,0)'); }, false);
    // red marks the copper, green how far along the route we are, blue which route it is
    const pulse = canvasMap(S, S, c => { c.fillStyle = '#000'; c.fillRect(0, 0, S, S); c.lineCap = 'round'; c.lineWidth = 5; wires.forEach((p, k) => { for (let i = 1; i < p.length; i++) { c.strokeStyle = `rgb(255,${Math.min(255, i * 2.4) | 0},${k * 67 % 256})`; c.beginPath(); c.moveTo(p[i - 1][0] * S, p[i - 1][1] * S); c.lineTo(p[i][0] * S, p[i][1] * S); c.stroke(); } }); }, false);
    const shared = { uOn: { value: 0 }, uT: { value: 0 }, uGlow: { value: color } }, board = solid('#ffffff', 1, { map, roughnessMap: rough, metalnessMap: rough, metalness: 1, bumpMap: rough, bumpScale: -1.2, clearcoat: .7, clearcoatRoughness: .25, emissive: '#ffffff', emissiveMap: pulse });
    board.onBeforeCompile = s => { Object.assign(s.uniforms, shared); s.fragmentShader = 'uniform float uOn, uT; uniform vec3 uGlow;\n' + s.fragmentShader.replace('#include <emissivemap_fragment>', `vec3 e = texture2D(emissiveMap, vEmissiveMapUv).rgb; float d = e.g / max(e.r, .01) * 255. / 2.4, f = fract(uT * (.35 + .4 * fract(e.b / max(e.r, .01) * 7.)) + e.b / max(e.r, .01) * 9.13 - d * .012); totalEmissiveRadiance = uGlow * smoothstep(.25, .85, e.r) * uOn * (.12 + 9. * exp(-f * 14.) + 1.2 * exp(-f * 3.5)) * smoothstep(0., .15, uOn * 1.4 - d * .01);`); };
    const pcb = mesh(new PlaneGeometry(2.1, 2.1).rotateX(-TAU / 4), board, [0, .0605, 0]); group.add(pcb); const flat = g => g.rotateX(-TAU / 4);
    group.add(mesh(flat(plate(roundRect(2.1, 2.1, .03), .04, .002)), solid('#0b1a15', .6), [0, .02, 0]));

    // socket, substrate, lid
    const steel = metal('#a9adb3', .24, { anisotropy: .5 }), black = solid('#0c0d0e', .5), gold = metal('#d6a552', .26), green = solid('#0e3a28', .3, { clearcoat: .8 }), epoxy = solid('#17181b', .42), solder = metal('#b4b8bd', .42), tan = solid('#8b6a4a', .5);
    const ring = roundRect(1.16, 1.16, .05); ring.holes.push(roundRect(.9, .9, .03)); group.add(mesh(flat(plate(ring, .055, .006)), black, [0, .06, 0])); const clip = roundRect(1.1, 1.1, .05); clip.holes.push(roundRect(.94, .94, .04)); group.add(mesh(flat(plate(clip, .014, .003)), steel, [0, .115, 0]));
    const lever = mesh(new CylinderGeometry(.011, .011, 1.0, 20).rotateX(TAU / 4), solder, [.605, .12, 0]); group.add(lever, copies(new CylinderGeometry(.03, .03, .03, 6), steel, 4, i => ({ p: [(i & 1 ? 1 : -1) * .53, .135, (i & 2 ? 1 : -1) * .53] })));
    group.add(mesh(flat(plate(roundRect(.88, .88, .012), .03, .002)), green, [0, .085, 0]));
    const small = []; for (let i = 0; i < 76; i++) { const a = i % 4, t = ((i / 4 | 0) - 9) * .041, q = .375 + (i / 4 & 1) * .026; small.push([[t, q], [q, t], [-t, -q], [-q, -t]][a].concat(a & 1)); }
    group.add(copies(new BoxGeometry(.02, .014, .011), tan, small.length, i => ({ p: [small[i][0], .121, small[i][1]], r: [0, small[i][2] ? TAU / 4 : 0, 0] })), copies(new BoxGeometry(.03, .0145, .011), solder, small.length, i => ({ p: [small[i][0], .1205, small[i][1]], r: [0, small[i][2] ? TAU / 4 : 0, 0], s: [.98, .9, .94] })));

    // die: blocks of cores, cache and links etched so finely that they split light like a mirrored disc
    const plan = canvasMap(1024, 1024, (c, w) => { c.fillStyle = '#20262f'; c.fillRect(0, 0, w, w); const block = (x, y, W, H, d) => { if (d && (W > 60 || H > 60)) { const v = W > H, k = .35 + rnd() * .3; v ? (block(x, y, W * k, H, d - 1), block(x + W * k, y, W * (1 - k), H, d - 1)) : (block(x, y, W, H * k, d - 1), block(x, y + H * k, W, H * (1 - k), d - 1)); return; } const l = 28 + rnd() * 34, hue = 190 + rnd() * 90; c.fillStyle = `hsl(${hue} 38% ${l}%)`; c.fillRect(x + 1.5, y + 1.5, W - 3, H - 3); const n = 3 + rnd() * 5, u = rnd() > .5; c.fillStyle = `hsl(${hue + 20} 45% ${l + 16}%)`; for (let i = 3; i < (u ? W : H) - 4; i += n) u ? c.fillRect(x + i, y + 4, n * .45, H - 8) : c.fillRect(x + 4, y + i, W - 8, n * .45); };
      for (let i = 0; i < 4; i++) for (let j = 0; j < 2; j++) { const s = i * 7 + 3; block(24 + i * 246, j ? 660 : 24, 238, 340, 5 + s % 2); } block(24, 376, 976, 272, 7); });
    const die = metal('#ffffff', .16, { map: plan, iridescence: 1, iridescenceIOR: 1.9, iridescenceThicknessMaximum: 260, emissiveMap: plan, emissive: '#ffffff', emissiveIntensity: 0 }); die.emissive = color;
    group.add(mesh(new BoxGeometry(.42, .018, .42), epoxy, [0, .124, 0]), mesh(new PlaneGeometry(.415, .415).rotateX(-TAU / 4), die, [0, .1335, 0]));
    const lid = new Group(), engrave = canvasMap(1024, 1024, (c, w) => { c.fillStyle = '#fff'; c.fillRect(0, 0, w, w); c.fillStyle = '#4b4f55'; c.textAlign = 'center'; c.font = '600 92px "Segoe UI",sans-serif'; c.fillText('NV-1', w / 2, 430); c.font = '40px Consolas,monospace'; c.fillText('ARCHITECTED IN 3D', w / 2, 520); c.fillText('64 CORES   5.2 GHz', w / 2, 580); c.fillRect(150, 640, 90, 90); c.fillStyle = '#fff'; for (let i = 0; i < 40; i++) c.fillRect(156 + (rnd() * 8 | 0) * 10, 646 + (rnd() * 8 | 0) * 10, 10, 10); });
    const lidMetal = metal('#c4c8cd', .3, { anisotropy: .6 }), top = metal('#c4c8cd', .3, { map: engrave, anisotropy: .6 }); lid.add(mesh(flat(plate(roundRect(.72, .72, .035), .02, .004)), lidMetal, [0, 0, 0]), mesh(flat(plate(roundRect(.58, .58, .03), .026, .006)), lidMetal, [0, .018, 0]), mesh(new PlaneGeometry(.56, .56).rotateX(-TAU / 4), top, [0, .0448, 0])); lid.traverse(o => o.userData.toggle = 'open'); group.add(lid);

    // parts around the socket
    group.add(copies(new BoxGeometry(1, .035, 1), epoxy, chips.length, i => ({ p: [chips[i][0], .079, chips[i][1]], s: [chips[i][2], 1, chips[i][3]] })));
    const legs = chips.flatMap(([x, y, w, h]) => { const n = Math.round(w / .02), o = []; for (let i = 0; i < n; i++) for (const s of [-1, 1]) o.push([x - w / 2 + (i + .5) * w / n, y + s * (h / 2 + .007)]); return o; }); group.add(copies(new BoxGeometry(.009, .012, .02), solder, legs.length, i => ({ p: [legs[i][0], .066, legs[i][1]] })));
    const row = i => { const s = i < 9 ? 0 : 1, k = i % 9; return s ? [-.74, (k - 4) * .135] : [(k - 4) * .135, -.74]; };
    group.add(copies(plate(roundRect(.105, .105, .012), .075, .008).rotateX(-TAU / 4), metal('#3b3e44', .45), 18, i => ({ p: [row(i)[0], .061, row(i)[1]] })), copies(new CylinderGeometry(.036, .036, .1, 40), metal('#b8bcc2', .28), 18, i => ({ p: [row(i)[0] - (i < 9 ? 0 : .13), .112, row(i)[1] - (i < 9 ? .13 : 0)] })), copies(new CylinderGeometry(.0365, .0365, .018, 40), solid('#101114', .4), 18, i => ({ p: [row(i)[0] - (i < 9 ? 0 : .13), .07, row(i)[1] - (i < 9 ? .13 : 0)] })));
    for (let k = 0; k < 2; k++) { group.add(mesh(new BoxGeometry(.055, .09, 1.5), solid(k ? '#15171a' : '#1f2227', .45), [.76 + k * .1, .105, 0]), mesh(new BoxGeometry(.012, .012, 1.44), port(), [.76 + k * .1, .1512, 0])); } function port() { return solid('#020202', .8); }
    group.add(copies(new CylinderGeometry(.035, .035, .012, 40), gold, 4, i => ({ p: [(i & 1 ? 1 : -1) * .97, .064, (i & 2 ? 1 : -1) * .97] })));
    const light = new PointLight('#ffffff', 0, 1.2, 1.6); light.position.set(0, .22, 0); group.add(light);
    return { group, color, shadow: [1.05, 1.05, .03, .14, .85], update({ on, open }, t) { const e = stagger(open, 0, 1); shared.uOn.value = on; shared.uT.value = t; lid.position.y = .115 + e * .44 + Math.sin(t * 1.1) * .012 * e; lid.rotation.set(e * -.35, e * .5, e * .12); die.emissiveIntensity = on * (.9 + .25 * Math.sin(t * 3.1) + .1 * Math.sin(t * 17)); light.color.copy(color); light.intensity = on * open * .22; } };
  },
};
