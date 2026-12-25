import {
  MeshPhysicalMaterial, LatheGeometry, ExtrudeGeometry, Shape, Path, Vector2, Vector3, Matrix4, Quaternion, Euler, InstancedMesh, CanvasTexture, SRGBColorSpace, RepeatWrapping,
  DoubleSide, Mesh, Color, ShaderMaterial, CatmullRomCurve3, TubeGeometry, Group, ShapeGeometry,
} from 'three';
import { toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export const TAU = Math.PI * 2;
export const metal = (color, roughness = .25, extra) => new MeshPhysicalMaterial({ color, metalness: 1, roughness, side: DoubleSide, ...extra });
export const solid = (color, roughness = .5, extra) => new MeshPhysicalMaterial({ color, metalness: 0, roughness, side: DoubleSide, ...extra });
/** Clear glass whose reflections stay at full strength however thin the pane looks. */
export const glass = (color = '#050607', opacity = .06, extra) => {
  const m = new MeshPhysicalMaterial({ color, metalness: 0, roughness: .02, ior: 1.55, transparent: true, opacity, depthWrite: false, side: DoubleSide, ...extra });
  m.onBeforeCompile = s => { s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', '{ float a = clamp(max(opacity, max(outgoingLight.r, max(outgoingLight.g, outgoingLight.b))), 0., 1.); diffuseColor.a = a; gl_FragColor = vec4(outgoingLight / max(a, .001), a); }'); };
  m.customProgramCacheKey = () => 'clear'; return m;
};
export const mesh = (geometry, material, place) => { const m = new Mesh(geometry, material); if (place) m.position.set(...place); return m; };
/** Turned part from [radius, height] points; edges sharper than `crease` radians stay crisp. */
export const lathe = (points, segments = 160, start = 0, sweep = TAU, crease = .5) => { const g = new LatheGeometry(points.map(p => new Vector2(...p)), segments, start, sweep); return crease ? toCreasedNormals(g, crease) : g; };
/** The same, turned around the z axis: points are [radius, z]. */
export const turned = (...a) => lathe(...a).rotateX(Math.PI / 2);
export const plate = (shape, depth, bevel = .006, curveSegments = 48) => new ExtrudeGeometry(shape, { depth: depth - bevel * 2, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 2, curveSegments }).translate(0, 0, bevel);
export const circle = (r, x = 0, y = 0) => { const p = new Path(); p.absarc(x, y, r, 0, TAU, true); return p; };
export const disc = (r, holes = []) => { const s = new Shape(); s.absarc(0, 0, r, 0, TAU, false); s.holes.push(...holes); return s; };
export const roundRect = (w, h, r) => { const s = new Shape(), x = w / 2, y = h / 2; s.moveTo(-x + r, -y); s.lineTo(x - r, -y); s.absarc(x - r, -y + r, r, -TAU / 4, 0); s.lineTo(x, y - r); s.absarc(x - r, y - r, r, 0, TAU / 4); s.lineTo(-x + r, y); s.absarc(-x + r, y - r, r, TAU / 4, TAU / 2); s.lineTo(-x, -y + r); s.absarc(-x + r, -y + r, r, TAU / 2, TAU * .75); return s; };
export const tube = (points, radius, segments = 64, closed = false) => new TubeGeometry(new CatmullRomCurve3(points.map(p => new Vector3(...p)), closed), segments, radius, 14, closed);
/** Part of a turned wall between two angles, with its cut faces closed. Angles start at the bottom and run through +x. */
export const sector = (points, start, sweep, material) => {
  const g = new Group(); g.add(mesh(turned(points, Math.round(160 * sweep / TAU), start, sweep), material));
  for (const a of [start, start + sweep]) { const m = mesh(new ShapeGeometry(new Shape(points.map(p => new Vector2(...p)))), material); m.matrix.makeBasis(new Vector3(Math.sin(a), -Math.cos(a), 0), new Vector3(0, 0, 1), new Vector3(-Math.cos(a), -Math.sin(a), 0)); m.matrix.decompose(m.position, m.quaternion, m.scale); g.add(m); }
  return g;
};
/** Many copies of one part. place(i) returns { p, r, s, c }: position, rotation, scale, colour. */
export const copies = (geometry, material, count, place) => {
  const m = new InstancedMesh(geometry, material, count), M = new Matrix4(), q = new Quaternion(), e = new Euler();
  for (let i = 0; i < count; i++) { const { p, r = [0, 0, 0], s = [1, 1, 1], c } = place(i); m.setMatrixAt(i, M.compose(new Vector3(...p), q.setFromEuler(e.set(...r)), new Vector3(...s))); if (c) m.setColorAt(i, new Color(c)); }
  m.computeBoundingSphere(); return m;
};
export const canvasMap = (w, h, draw, color = true, repeat) => {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new CanvasTexture(c); t.anisotropy = 8; if (color) t.colorSpace = SRGBColorSpace; if (repeat) { t.wrapS = t.wrapT = RepeatWrapping; t.repeat.set(...repeat); } return t;
};
/** Repeatable random numbers, so a piece looks the same on every visit. */
export const random = seed => () => { seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
/** 0 to 1 share of a longer movement, for parts that follow one another. */
export const stagger = (v, from, to) => { const t = Math.min(1, Math.max(0, (v - from) / (to - from))); return t * t * (3 - 2 * t); };
/** Material for a piece that fills the frame: gets the eye position `E` and view ray `D`. */
export const skyShader = (uniforms, body) => new ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: { uTime: { value: 0 }, uEye: { value: new Vector3() }, uUnproject: { value: new Matrix4() }, uCam: { value: new Matrix4() }, ...uniforms },
  vertexShader: 'varying vec3 vRay; uniform mat4 uUnproject, uCam; void main(){ vec4 v = uUnproject * vec4(position.xy, 1., 1.); vRay = mat3(uCam) * (v.xyz / v.w); gl_Position = vec4(position.xy, 0., 1.); }',
  fragmentShader: `varying vec3 vRay; uniform vec3 uEye; uniform float uTime;
    float h2(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
    float n2(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * f * (f * (f * 6. - 15.) + 10.); return mix(mix(h2(i), h2(i + vec2(1, 0)), f.x), mix(h2(i + vec2(0, 1)), h2(i + 1.), f.x), f.y); }
    float fbm(vec2 p){ float s = 0., a = .5; for (int i = 0; i < 5; i++) { s += a * n2(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p + 3.1; a *= .5; } return s; }
    ${body}
    void main(){
      vec3 col = shade(uEye, normalize(vRay)); gl_FragColor = vec4(col, 1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      gl_FragColor.rgb += (h2(gl_FragCoord.xy + fract(uTime)) - .5) / 255.;
    }` });
