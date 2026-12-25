import { skyShader } from './kit.js';

export default {
  name: 'Open ocean', fov: 46, toggles: { night: ['Night', 2.2], storm: ['Storm', 3] },
  views: { hero: { az: 0, el: 6, at: [0, 1.1, 0], w: 4, h: 2.2 }, low: { az: 25, el: 2, at: [0, .9, 0], w: 3, h: 1.6 } },
  build() {
    let flash = 0, next = 3;
    const sky = skyShader({ uNight: { value: 0 }, uStorm: { value: 0 }, uFlash: { value: 0 } }, `
      uniform float uNight, uStorm, uFlash; const vec3 SUN = normalize(vec3(-.22, .085, -1.)), MOON = normalize(vec3(.2, .27, -1.));
      // each wave train pushes the next one sideways, which sharpens the crests the way wind does
      float swell(vec2 p, int n){ float f = .32, a = 1., v = 1.05, s = 0., w = 0., g = .6; for (int i = 0; i < n; i++) { vec2 d = vec2(sin(g), cos(g)); float x = dot(d, p) * f + uTime * v, e = exp(sin(x) - 1.); p -= d * e * cos(x) * a * (.42 + .1 * uStorm); s += e * a; w += a; a *= .815; f *= 1.185; v *= 1.065; g += 2.39996; } return s / w; }
      float cover(vec2 p){ return fbm(p + vec2(uTime * .012, 0.)) * .62 + fbm(p * 2.7 - vec2(uTime * .02, 3.)) * .38; }
      vec3 stars(vec3 d){ vec2 g = vec2(atan(d.x, -d.z), d.y) * 90., i = floor(g), f = fract(g) - .5; float h = h2(i); vec2 o = (vec2(h2(i + 4.), h2(i + 9.)) - .5) * .7; return vec3(.8, .88, 1.) * step(.93, h) * exp(-dot(f - o, f - o) * 120.) * (h - .92) * 14. * (.7 + .3 * sin(uTime * 3. + h * 900.)); }
      vec3 heaven(vec3 d, bool sharp){
        float y = max(d.y, 0.), s = max(dot(d, SUN), 0.), m = max(dot(d, MOON), 0.), dim = 1. - .82 * uStorm;
        vec3 day = mix(vec3(.80, .30, .11), vec3(.36, .24, .30), smoothstep(0., .2, y)); day = mix(day, vec3(.055, .11, .26), smoothstep(.1, .6, y)); day += vec3(1., .52, .2) * (pow(s, 8.) * .3 + pow(s, 90.) * .8) * dim;
        vec3 night = mix(vec3(.022, .04, .075), vec3(.003, .007, .02), smoothstep(0., .5, y)) + vec3(.35, .46, .7) * (pow(m, 26.) * .1 + pow(m, 300.) * .22) * dim;
        if (sharp) { day += vec3(1., .72, .4) * smoothstep(.99985, .99991, s) * 26. * (1. - uStorm); float disc = smoothstep(.9996, .99972, m); vec2 q = (d.xy - MOON.xy) * 40.; night += disc * vec3(.95, .97, 1.) * (1.5 + .9 * fbm(q * 2. + 3.)) * (1. - uStorm) + stars(d) * smoothstep(0., .2, y) * (1. - uStorm) * (1. - disc); }
        vec3 c = mix(day, night, uNight); vec3 grey = mix(vec3(.17, .2, .225), vec3(.012, .017, .024), uNight); c = mix(c, grey * (.7 + 1.1 * exp(-y * 7.)), uStorm * .97);
        vec2 p = d.xz / (y + .09) * .8; float k = cover(p), edge = mix(.52, .3, uStorm), a = smoothstep(edge, edge + .3, k) * smoothstep(.0, .13, y + .015), lit = clamp((k - cover(p + (uNight > .5 ? MOON.xz : SUN.xz) * .09)) * 5. + .42, 0., 1.);
        vec3 cloud = mix(mix(vec3(.24, .17, .24), vec3(1.3, .62, .34), lit * (.45 + .7 * pow(s, 3.))), mix(vec3(.007, .011, .022), vec3(.12, .15, .22), lit * (.3 + pow(m, 8.))), uNight); cloud = mix(cloud, mix(vec3(.055, .065, .075), vec3(.27, .3, .32), lit), uStorm * (1. - uNight * .93));
        c = mix(c, cloud, a * .92); return c + vec3(.65, .75, 1.) * uFlash * (.25 + 1.4 * a * k) * exp(-y * 2.); }
      vec3 shade(vec3 o, vec3 d){
        if (d.y > -.0015) return heaven(d, true);
        float H = .85 + 1.55 * uStorm, top = -(o.y) / d.y, t = max(top, 0.), end = -(o.y + H) / d.y; vec3 p = o + d * t;
        for (int i = 0; i < 48; i++) { float h = (swell(p.xz, 11) - 1.) * H; float gap = p.y - h; if (gap < .004 * t || t > end) break; t += gap * .92; p = o + d * t; }
        float far = exp(-t * .012), e = .006 + t * .0011; float h0 = swell(p.xz, 30), hx = swell(p.xz + vec2(e, 0.), 30), hz = swell(p.xz + vec2(0., e), 30); vec3 n = normalize(vec3((h0 - hx) * H, e, (h0 - hz) * H)); n = normalize(mix(vec3(0., 1., 0.), n, .12 + .88 * exp(-t * .018)));
        vec3 r = reflect(d, n); r.y = abs(r.y); float fr = .02 + .98 * pow(1. - max(dot(n, -d), 0.), 5.); fr *= .92; vec3 L = uNight > .5 ? MOON : SUN;
        float height = clamp((p.y + H) / H, 0., 1.); vec3 deep = mix(mix(vec3(.004, .034, .055), vec3(.012, .03, .036), uStorm), vec3(.001, .004, .008), uNight), thin = mix(mix(vec3(.02, .24, .22), vec3(.035, .11, .11), uStorm), vec3(.004, .018, .028), uNight);
        vec3 c = deep + thin * pow(height, 2.2) * (.5 + .9 * max(dot(d, L), 0.)); c = mix(c, heaven(r, false), fr);
        float gl = max(dot(r, L), 0.); c += mix(vec3(1.5, .72, .3), vec3(.42, .52, .7), uNight) * (pow(gl, 420.) * mix(7., 2.2, uNight) + pow(gl, 60.) * mix(.16, .05, uNight)) * (1. - uStorm);
        float foam = smoothstep(.72 - .24 * uStorm, .98 - .2 * uStorm, height + (fbm(p.xz * 2.3 + uTime * .1) - .5) * .5) * smoothstep(.35, .75, fbm(p.xz * 7. - uTime * .22)) * exp(-t * .03); c = mix(c, mix(vec3(.82, .72, .68), vec3(.10, .13, .17), uNight) * mix(1., .75, uStorm), foam * (.25 + .6 * uStorm));
        return mix(heaven(normalize(vec3(d.x, .004, d.z)), false), c, smoothstep(0., .5, far * 1.15)) + vec3(.5, .6, .8) * uFlash * fr * .4; }`);
    return { sky, update({ night, storm }, t, dt) { const u = sky.uniforms; u.uNight.value = night; u.uStorm.value = storm; flash *= Math.exp(-dt * 7); if (storm > .7 && (next -= dt) < 0) { flash = .7 + Math.random() * .5; next = Math.random() < .35 ? .14 : 4 + Math.random() * 7; } u.uFlash.value = flash; } };
  },
};
