import { Group, IcosahedronGeometry, Color, Vector3 } from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { metal, mesh } from './kit.js';
import { COARSE } from '../stage.js';

const flow = /* glsl */`
  uniform float uT, uWild, uSeed, uAmp; uniform vec3 uPull;
  vec3 md(vec3 x){ return x - floor(x / 289.) * 289.; } vec4 md(vec4 x){ return x - floor(x / 289.) * 289.; } vec4 pm(vec4 x){ return md((x * 34. + 1.) * x); }
  // smooth 3D gradient noise
  vec3 gr(vec3 i){ vec3 q = fract(i * vec3(.1031, .1030, .0973)); q += dot(q, q.yxz + 33.33); return normalize(fract((q.xxy + q.yxx) * q.zyx) * 2. - 1.); }
  float gn(vec3 p){ vec3 i = floor(p), f = p - i, u = f * f * f * (f * (f * 6. - 15.) + 10.); float r = 0.; for (int k = 0; k < 8; k++) { vec3 c = vec3(k & 1, (k >> 1) & 1, (k >> 2) & 1); vec3 w = mix(1. - u, u, c); r += w.x * w.y * w.z * dot(gr(i + c), f - c); } return r; }
  vec3 bulge(vec3 d){ float a = .42 + .2 * uWild; float n = gn(d * (1.05 + .3 * uWild) + vec3(0., uT * .32, uSeed)) * a + gn(d * (2. + .5 * uWild) + vec3(uT * .4, uSeed, 0.)) * a * .3; n *= uAmp;
    float pull = max(dot(d, normalize(uPull + 1e-4)), 0.); n += pow(pull, 5.) * length(uPull) * .22 * uAmp; return d * (1. + n); }\n`;

export default {
  name: 'Liquid metal', toggles: { wild: ['Stir', 1.4], gold: ['Gold', .8] },
  views: { hero: { az: 0, el: 7, at: [0, 1.12, 0], w: 1.7, h: 1.3 }, close: { az: 30, el: 20, at: [0, 1.2, 0], w: 1, h: .8 } },
  build(stage) {
    stage.envs.chrome ??= stage.room('#56657a', '#2b313b', [[0, 9, 0, 7, .2, 9, 5], [-9.5, 3.4, 1, .2, 3.4, 13, 3.6, '#eaf1ff'], [9.5, 2.6, -1, .2, 1.4, 13, 3.4, '#ffe9d0'], [0, 4, 13, 7, 2.6, .2, 3], [0, 2.4, 12, 14, .5, .2, .01], [0, 3, -13, 12, 2, .2, 3, '#cfe0ff'], [0, .3, 12.5, 30, .9, .2, .02]]);
    const group = new Group(), color = new Color('#d9dde2'), gold = new Color('#ffb84a'), material = metal('#ffffff', .035, { iridescence: .3, iridescenceIOR: 1.7, iridescenceThicknessMaximum: 420, envMap: stage.envs.chrome.texture, envMapIntensity: 1.15 }), shared = { uT: { value: 0 }, uWild: { value: 0 }, uPull: { value: new Vector3() } };
    const make = (r, seed) => {
      const geo = mergeVertices(new IcosahedronGeometry(1, r > .5 ? (COARSE ? 60 : 110) : 28).deleteAttribute('uv').deleteAttribute('normal')); geo.setAttribute('normal', geo.attributes.position.clone());
      const m = material.clone(); m.onBeforeCompile = s => { Object.assign(s.uniforms, shared, { uSeed: { value: seed }, uAmp: { value: r > .5 ? 1 : .55 } }); s.vertexShader = flow + s.vertexShader
        .replace('#include <beginnormal_vertex>', 'vec3 dd = normalize(position), t1 = normalize(cross(dd, abs(dd.y) < .9 ? vec3(0., 1., 0.) : vec3(1., 0., 0.))), t2 = cross(dd, t1), b0 = bulge(dd); const float e_ = .012; vec3 objectNormal = normalize(cross(bulge(normalize(dd + t1 * e_)) - b0, bulge(normalize(dd + t2 * e_)) - b0)); if (dot(objectNormal, dd) < 0.) objectNormal = -objectNormal;')
        .replace('#include <begin_vertex>', 'vec3 transformed = b0;'); };
      m.customProgramCacheKey = () => 'liquid'; const o = mesh(geo, m); o.scale.setScalar(r); group.add(o); return o; };
    const main = make(.74, 0), drops = [.13, .09, .16, .07, .11, .06].map((r, i) => make(r, i * 7 + 3)); main.position.y = 1.15; for (const o of group.children) o.frustumCulled = false;
    const tint = new Color(), pull = shared.uPull.value;
    return { group, color, shadow: [.5, .5, .5, .8, .55], update({ wild, gold: g }, t, dt) {
      shared.uT.value += dt * (1 + 1.6 * wild); shared.uWild.value = wild; pull.set(stage.look.x * 1.3, -stage.look.y * 1.3, .55);
      tint.copy(color).lerp(gold, g); for (const o of group.children) { o.material.color.copy(tint); o.material.iridescence = .3 * (1 - g); }
      main.position.y = 1.15 + Math.sin(t * .8) * .03; drops.forEach((o, i) => { const a = t * (.16 + i * .035) * (1 + wild) + i * 1.9, r = 1.06 + .16 * Math.sin(t * .4 + i * 2.2) + wild * .16; o.position.set(Math.cos(a) * r, 1.15 + Math.sin(a * 1.4 + i) * .48, Math.sin(a) * r); }); } };
  },
};
