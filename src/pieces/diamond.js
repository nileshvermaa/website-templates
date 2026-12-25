import { Group, Color, Vector3, Vector4, ShaderMaterial, Matrix4, FrontSide, SphereGeometry } from 'three';
import { ConvexGeometry } from 'three/examples/jsm/geometries/ConvexGeometry.js';
import { TAU, metal, mesh, lathe, tube } from './kit.js';

/** The 57 facets of a round brilliant as planes: dot(n, p) = d. */
function facets() {
  const planes = [], add = (az, tilt, r, y) => { const n = new Vector3(Math.sin(tilt) * Math.cos(az), Math.cos(tilt), Math.sin(tilt) * Math.sin(az)).normalize(); planes.push(new Vector4(n.x, n.y, n.z, n.x * r * Math.cos(az) + n.y * y + n.z * r * Math.sin(az))); };
  const deg = Math.PI / 180, top = .325, cos = Math.cos(TAU / 16);
  planes.push(new Vector4(0, 1, 0, top));                                                                               // table
  for (let i = 0; i < 8; i++) { const a = i / 8 * TAU; add(a, 34.5 * deg, 1, .02); add(a + TAU / 16, 21.5 * deg, .56 * cos, top); add(a, 180 * deg - 40.8 * deg, 1, -.02); }    // crown mains, stars, pavilion mains
  for (let i = 0; i < 16; i++) { const a = (i + .5) / 16 * TAU; add(a, 41.5 * deg, 1, .02); add(a, 180 * deg - 42.2 * deg, 1, -.02); }                                          // girdle halves
  return planes;
}
/** Corner points of the solid those planes enclose. */
function corners(P) {
  const out = [];
  for (let i = 0; i < P.length; i++) for (let j = i + 1; j < P.length; j++) for (let k = j + 1; k < P.length; k++) {
    const a = new Vector3(P[i].x, P[i].y, P[i].z), b = new Vector3(P[j].x, P[j].y, P[j].z), c = new Vector3(P[k].x, P[k].y, P[k].z), bc = b.clone().cross(c), det = a.dot(bc); if (Math.abs(det) < 1e-5) continue;
    const p = bc.multiplyScalar(P[i].w).add(c.clone().cross(a).multiplyScalar(P[j].w)).add(a.clone().cross(b).multiplyScalar(P[k].w)).divideScalar(det);
    if (P.every(q => q.x * p.x + q.y * p.y + q.z * p.z <= q.w + 1e-4) && !out.some(o => o.distanceToSquared(p) < 1e-6)) out.push(p);
  }
  return out;
}

export default {
  name: 'Brilliant diamond', toggles: { fire: ['Rainbow fire', .8], turn: ['Turn', 1] },
  views: { hero: { az: 20, el: 17, at: [0, .98, 0], w: 1.45, h: 1.08 }, close: { az: 40, el: 34, at: [0, 1.15, 0], w: .8, h: .62 } },
  build() {
    const planes = facets(), color = new Color('#ffffff'), gem = new Group(), group = new Group();
    const material = new ShaderMaterial({ side: FrontSide, uniforms: { P: { value: planes }, uColor: { value: color }, uFire: { value: 0 }, uInv: { value: new Matrix4() }, uRot: { value: new Matrix4() } },
      vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: `#define N ${planes.length}
        varying vec3 vP; uniform vec4 P[N]; uniform vec3 uColor; uniform float uFire; uniform mat4 uInv, uRot;
        // the jeweller's light box: a dark room, a bright ring overhead and a scatter of point lights that make the sparkle
        vec3 room(vec3 d){ d = mat3(uRot) * d; float up = d.y, a = atan(d.z, d.x);
          float v = .035 + .26 * smoothstep(-.2, 1., up) + 3.4 * smoothstep(.10, .02, abs(up - .62)) * (.55 + .45 * step(.0, sin(a * 5.))) + 1.8 * smoothstep(.93, .97, up) + .9 * smoothstep(.12, .02, abs(up - .12)) * step(.35, sin(a * 3. + 1.));
          vec2 g = vec2(a * 3.2, up * 7.), c = fract(g) - .5; float h = fract(sin(dot(floor(g), vec2(12.9, 78.2))) * 43758.5); v += step(.62, h) * smoothstep(.2, .04, length(c)) * 12. * h * (.6 + uFire);
          return vec3(v) * mix(vec3(.93, .97, 1.05), vec3(1.06, 1., .93), h); }
        void hit(vec3 o, vec3 d, out float t, out vec3 n){ t = 1e9; n = vec3(0.); for (int i = 0; i < N; i++) { float k = dot(P[i].xyz, d); if (k > 1e-5) { float s = (P[i].w - dot(P[i].xyz, o)) / k; if (s < t) { t = s; n = P[i].xyz; } } } }
        float fresnel(float c, float eta){ float s = eta * eta * (1. - c * c); if (s > 1.) return 1.; float t = sqrt(1. - s), a = (eta * c - t) / (eta * c + t), b = (c - eta * t) / (c + eta * t); return .5 * (a * a + b * b); }
        void main(){
          vec3 eye = (uInv * vec4(cameraPosition, 1.)).xyz, d = normalize(vP - eye), n = vec3(0., 1., 0.); float best = 1e9; for (int i = 0; i < N; i++) { float e = abs(P[i].w - dot(P[i].xyz, vP)); if (e < best) { best = e; n = P[i].xyz; } }
          float c = max(-dot(d, n), 0.), F0 = .172; vec3 col = room(reflect(d, n)) * (F0 + (1. - F0) * pow(1. - c, 5.)) * .8, path;
          for (int w = 0; w < 3; w++) {                                    // red, green and blue bend by different amounts: that is the fire
            float ior = 2.417 + (float(w) - 1.) * (.022 + .05 * uFire), left = 1. - fresnel(c, 1. / ior), sum = 0., len = 0.; vec3 r = refract(d, n, 1. / ior), o = vP;
            for (int b = 0; b < 7; b++) { float t; vec3 m; hit(o - r * 1e-4, r, t, m); o += r * t; len += t; float k = dot(r, m), f = fresnel(k, ior); if (f < 1.) { vec3 q = refract(r, -m, ior); sum += left * (1. - f) * room(q)[w]; } left *= f; r = reflect(r, m); }
            sum += left * .12; col[w] += sum * pow(uColor[w], len * .55); }
          gl_FragColor = vec4(col, 1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }` });
    gem.add(mesh(new ConvexGeometry(corners(planes)), material)); gem.children[0].scale.setScalar(.86); gem.position.y = 1.12; group.add(gem);
    // four claws on a turned stand
    const gold = metal('#d8dade', .14);
    group.add(mesh(lathe([[0, 0], [.5, 0], [.52, .015], [.5, .04], [.14, .075], [.05, .16], [.036, .3], [.05, .345], [0, .35]], 128), gold));
    for (let i = 0; i < 4; i++) { const g = new Group(); g.add(mesh(tube([[.02, -.79, 0], [.2, -.6, 0], [.5, -.33, 0], [.8, -.065, 0], [.89, .0, 0], [.868, .055, 0], [.795, .092, 0]], .017, 90), gold), mesh(new SphereGeometry(.022, 24, 16), gold, [.79, .094, 0])); g.rotation.y = i / 4 * TAU + TAU / 8; gem.add(g); }
    let angle = 0;
    return { group, color, shadow: [.5, .5, .5, .42, .75], update({ fire, turn: fast }, t, dt) { angle += dt * (.12 + fast * .8); gem.rotation.y = angle; gem.updateWorldMatrix(true, true); const m = gem.children[0]; material.uniforms.uInv.value.copy(m.matrixWorld).invert(); material.uniforms.uRot.value.extractRotation(m.matrixWorld); material.uniforms.uFire.value = fire; } };
  },
};
