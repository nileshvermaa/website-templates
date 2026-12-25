import { skyShader } from './kit.js';

export default {
  name: 'Black hole', toggles: { feed: ['Feed it', 1.6], tilt: ['Edge on', 2] },
  views: { hero: { az: 20, el: 9, at: [0, 0, 0], w: 11, h: 6.6 }, close: { az: -30, el: 24, at: [0, 0, 0], w: 6, h: 4 } },
  build(stage) {
    const sky = skyShader({ uFeed: { value: 0 }, uTilt: { value: 0 } }, `
      uniform float uFeed, uTilt;
      vec3 stars(vec3 d){ vec3 c = vec3(0.); vec2 uv = vec2(atan(d.z, d.x), asin(clamp(d.y, -1., 1.))); for (float k = 0.; k < 3.; k++) { vec2 g = uv * (38. + k * 46.), i = floor(g), f = fract(g) - .5; float h = h2(i + k * 17.); vec2 o = vec2(h2(i + 3.1), h2(i + 7.7)) - .5; float s = step(.86, h) * exp(-dot(f - o * .7, f - o * .7) * (260. - k * 40.)); c += s * mix(vec3(1., .78, .55), vec3(.62, .78, 1.), h2(i + 1.3)) * (1. + 5. * pow(h2(i + 5.5), 6.)); }
        float band = exp(-pow(uv.y * 2.4 + .7 * sin(uv.x + 1.), 2.)), n = fbm(uv * vec2(3., 6.)); return c + band * n * n * vec3(.045, .04, .065) + vec3(.10, .045, .03) * band * pow(n, 5.) * 2.; }
      // glowing gas: hot white inside, deep orange outside, sheared into streaks by the faster inner orbits
      vec4 gas(vec3 p, vec3 d){ float r = length(p.xz); if (r < 2.6 || r > 10.5) return vec4(0.); float w = 1.9 * pow(r, -1.5), a = atan(p.z, p.x);
        float f = 0.; for (float k = 0.; k < 2.; k++) { float ph = fract(uTime * .05 + k * .5), rot = a - w * (ph - .5) * 20. * .62 + k * 2.1; vec2 q = vec2(cos(rot), sin(rot)) * r; float streak = fbm(vec2(r * 3.4 + k * 9., 0.) + q * .55) * .65 + fbm(q * 1.7 + 4.) * .35; f += streak * (1. - abs(2. * ph - 1.)); }
        float ring = .72 + .28 * sin(r * 11. + fbm(vec2(r * 2., 1.)) * 6.), dens = smoothstep(2.6, 3.3, r) * smoothstep(10.5, 5., r); dens *= pow(clamp(f * 1.75 - .28, 0., 1.4), 1.6) * ring;
        vec3 v = normalize(vec3(-p.z, 0., p.x)); float beta = .62 / sqrt(r / 2.6), g = sqrt(1. - beta * beta) / (1. + beta * dot(v, d)); g *= sqrt(max(1. - 1.6 / r, .05));    // approaching side brightens and shifts blue
        float T = pow(2.9 / r, .85) * g * (1. + .35 * uFeed); vec3 c = mix(vec3(.55, .05, .008), vec3(1., .36, .07), smoothstep(.12, .5, T)); c = mix(c, vec3(1., .78, .48), smoothstep(.45, .85, T)); c = mix(c, vec3(.86, .93, 1.15), smoothstep(.95, 1.5, T));
        return vec4(c * dens * pow(g, 3.) * (1.7 + 3. * uFeed) * pow(3.2 / r, 1.3) * 2.4, clamp(dens * .85, 0., 1.)); }
      vec3 shade(vec3 o, vec3 d){
        float c0 = cos(uTilt), s0 = sin(uTilt); mat3 R = mat3(1., 0., 0., 0., c0, s0, 0., -s0, c0); o = R * o; d = R * d;
        vec3 p = o, v = d, col = vec3(0.); float clear = 1., near = 1e9; vec3 h = cross(o, d); float h2_ = dot(h, h); bool gone = false;
        float skip = max(length(o) - 16., 0.); p += v * skip;
        for (int i = 0; i < 150; i++) {                                   // follow the light backwards as gravity bends it
          float r = length(p); if (r < 1.) { gone = true; break; } if (r > 17. && dot(p, v) > 0.) break; near = min(near, r);
          float s = clamp(r * .085, .03, .9); s = min(s, max(abs(p.y) * .5, .06) + r * .02); vec3 a = -1.5 * h2_ * p / pow(r, 5.); vec3 q = p + v * s + .5 * a * s * s; v += a * s;
          if (p.y * q.y < 0.) { vec3 x = mix(p, q, p.y / (p.y - q.y)); vec4 g = gas(x, normalize(v)); col += clear * g.rgb; clear *= 1. - g.a; }
          float rr = length(p.xz); col += clear * vec3(1., .42, .13) * exp(-abs(p.y) * 5.) * smoothstep(2.2, 3.4, rr) * smoothstep(9., 3.5, rr) * s * .028 * (1. + 2. * uFeed);
          p = q; if (clear < .02) break; }
        if (!gone) col += clear * stars(normalize(v));
        col += vec3(1., .62, .30) * exp(-pow((near - 1.5) * 7., 2.)) * .22 * clear * float(!gone);
        // jets along the axis while it is being fed
        float k = dot(d.xz, d.xz), t = -dot(o.xz, d.xz) / k; vec3 j = o + d * t; float w = length(j.xz), len = abs(j.y); col += uFeed * vec3(.34, .55, 1.) * exp(-w * w / (.012 + len * .018)) * smoothstep(1.2, 2.2, len) * exp(-len * .2) * (.75 + .5 * n2(vec2(len * 2.5 - uTime * 6., 0.))) * 1.6;
        return col * 1.05; }`);
    return { sky, update({ feed, tilt }) { sky.uniforms.uFeed.value = feed; sky.uniforms.uTilt.value = -tilt * .13; } };
  },
};
