// looks.js — utseendet på verdenen: materialer, teksturer, trær, veier og gatelys.
// Alt lages i nettleseren (ingen bildefiler lastes ned). Materialene er three.js' vanlige Lambert-materiale med små
// tillegg i shaderen, så lys, skygger og tåke virker som før. Detaljene regnes ut fra stedet i verden: gress, grus,
// asfalt, panel, vinduer og takstein. Felles «uniforms» (U) styres av himmelen: sol, natt, snø, regn og tid.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const mulberry = seed => () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };

// ------------------------------------------------------------------ støytekstur (flislegges uten skjøter)
function noiseTexture(aniso) {
  const N = 256, rnd = mulberry(7), d = new Uint8Array(N * N * 4);
  const fbm = (f0, oct) => {
    const out = new Float32Array(N * N); let amp = 1;
    for (let o = 0, f = f0; o < oct; o++, f *= 2, amp *= 0.55) {
      const g = new Float32Array(f * f).map(() => rnd());
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
        const u = x / N * f, v = y / N * f, i = u | 0, j = v | 0; let a = u - i, b = v - j; a = a * a * (3 - 2 * a); b = b * b * (3 - 2 * b);
        const i1 = (i + 1) % f, j1 = (j + 1) % f;
        out[y * N + x] += amp * ((g[j * f + i] * (1 - a) + g[j * f + i1] * a) * (1 - b) + (g[j1 * f + i] * (1 - a) + g[j1 * f + i1] * a) * b);
      }
    }
    let mn = 9, mx = -9; for (const v of out) { if (v < mn) mn = v; if (v > mx) mx = v; }
    return out.map(v => (v - mn) / (mx - mn));
  };
  const A = fbm(4, 6), B = fbm(16, 4), C = fbm(64, 2);
  for (let k = 0; k < N * N; k++) { d[k * 4] = A[k] * 255; d[k * 4 + 1] = B[k] * 255; d[k * 4 + 2] = C[k] * 255; d[k * 4 + 3] = rnd() * 255; }
  const t = new THREE.DataTexture(d, N, N); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = aniso; t.needsUpdate = true;
  return t;
}

// ------------------------------------------------------------------ felles verdier
const v3 = (x = 0, y = 0, z = 0) => ({ value: new THREE.Vector3(x, y, z) });
export const U = {
  uNoise: { value: null }, uGround: { value: null }, uGBox: { value: new THREE.Vector4(0, 0, 1, 1) },
  uZenL: v3(.1, .2, .6), uHorL: v3(.5, .6, .8), uSunW: v3(0, 1, 0), uSunL: v3(1, 1, 1),
  uNight: { value: 0 }, uSnow: { value: 0 }, uWet: { value: 0 }, uTime: { value: 0 },
};
export function initLooks(renderer) { U.uNoise.value = noiseTexture(Math.min(8, renderer.capabilities.getMaxAnisotropy())); }

const PARS = `
varying vec3 vWP;
uniform sampler2D uNoise, uGround; uniform vec4 uGBox;
uniform vec3 uZenL, uHorL, uSunW, uSunL; uniform float uNight, uSnow, uWet, uTime;
float h11(float n) { return fract(sin(n * 12.9898) * 43758.5453); }
float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
vec4 ground4(vec2 p) { vec2 q = (p - uGBox.xy) * uGBox.zw; if (q.x < 0.0 || q.y < 0.0 || q.x > 1.0 || q.y > 1.0) return vec4(0.0); return texture2D(uGround, q); }
vec3 skyL(vec3 r) { return mix(uHorL, uZenL, pow(clamp(r.y, 0.0, 1.0), 0.5)); }
const vec3 LAMP = vec3(1.0, 0.72, 0.42);
`;
// bias: løfter flaten mot kameraet i dybdebufferen (andel av avstanden, mer langt unna der man ser flatt bortover), så veier ikke skjæres av terrenget
function patch(mat, o) {
  mat.onBeforeCompile = s => {
    Object.assign(s.uniforms, U, o.uniforms || {});
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nvarying vec3 vWP; uniform float uTime;\n${o.vpars || ''}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${o.vbegin || ''}`)
      .replace('#include <project_vertex>', `#include <project_vertex>
        vec4 wp0 = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
        wp0 = instanceMatrix * wp0;
        #endif
        vWP = (modelMatrix * wp0).xyz; ${o.vend || ''}`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${PARS}\n${o.pars || ''}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${o.color || ''}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${o.normal || ''}`)
      .replace('#include <opaque_fragment>', `${o.light || ''}\n#include <opaque_fragment>`);
    if (o.bias) s.fragmentShader = s.fragmentShader.replace('#include <logdepthbuf_fragment>', `#if defined( USE_LOGDEPTHBUF )
      gl_FragDepth = log2( max(1.0, vFragDepth * (1.0 - ${o.bias.toFixed(5)} * clamp(vFragDepth / 12.0, 1.0, 2.5))) ) * logDepthBufFC * 0.5;
      #endif`);
  };
  mat.customProgramCacheKey = () => o.key;
  return mat;
}

// ------------------------------------------------------------------ bakken
// vertexfarge = grunnfarge. aMat = (vann, gress, jorde, bystrøk) 0–1. far = den fjerne utsikten.
export function groundMaterial(far) {
  return patch(new THREE.MeshLambertMaterial({ vertexColors: true }), {
    key: 'ground' + (far ? 'F' : 'N'), vpars: 'attribute vec4 aMat; varying vec4 vMat; varying vec3 vNW;', vend: 'vMat = aMat; vNW = normal;', pars: 'varying vec4 vMat; varying vec3 vNW; float gWater;',
    color: `
      vec2 p = vWP.xz; vec3 base = diffuseColor.rgb;
      vec4 n1 = texture2D(uNoise, p / 5.3), n2 = texture2D(uNoise, p / 41.0 + 0.31), n3 = texture2D(uNoise, p / 330.0 + 0.7);
      float big = n3.r * 0.6 + n2.r * 0.4;
      base *= 0.74 + 0.52 * mix(n1.g, n2.g, 0.35);
      base *= mix(vec3(0.86, 0.98, 0.84), vec3(1.13, 1.03, 0.9), smoothstep(0.3, 0.72, big) * (0.4 + 0.6 * vMat.y));
      ${far ? `// fjern skog: mørke og lyse kroner, så lia ikke ser ut som filt
      float fo = texture2D(uNoise, p / 210.0).b * 0.55 + texture2D(uNoise, p / 730.0).g * 0.45; base *= 0.66 + 0.68 * fo;` : `
      // tuster og jord nær kameraet
      float near = smoothstep(90.0, 8.0, distance(vWP, cameraPosition));
      vec4 n0 = texture2D(uNoise, p / 1.37 + n1.rg * 0.12);
      base *= 1.0 + near * vMat.y * (n0.b * 0.55 + n0.g * 0.5 - 0.52);
      base = mix(base, base * vec3(1.35, 1.12, 0.72), near * vMat.y * smoothstep(0.66, 0.85, n0.r) * 0.5);
      // jorder: rader
      float row = dot(p, vec2(0.83, 0.56)), rf = 1.0 - smoothstep(0.25, 0.9, fwidth(row));
      base *= 1.0 + vMat.z * rf * 0.13 * sin(row * 4.2 + n2.r * 2.0);
      vec4 g = ground4(p);
      vec3 grus = vec3(0.23, 0.205, 0.175) * (0.6 + 0.8 * n0.b);
      base = mix(base, grus, smoothstep(0.25, 0.8, g.g + (n1.g - 0.5) * 0.7) * 0.8);
      // bystrøk: asfalt og belegning i stedet for plen
      vec3 pav = vec3(0.17, 0.168, 0.165) * (0.75 + 0.5 * n1.g) * (0.86 + 0.28 * n0.b);
      base = mix(base, pav, smoothstep(0.35, 0.65, vMat.w + (n2.g - 0.5) * 0.35));
      base *= 1.0 - 0.5 * smoothstep(0.1, 0.9, g.r);`}
      float sl = normalize(vNW).y, rk = smoothstep(0.80, 0.66, sl + (n2.g - 0.5) * 0.12) * (1.0 - vMat.w);
      base = mix(base, vec3(0.215, 0.205, 0.19) * (0.55 + 0.6 * n1.r + 0.35 * n2.g), rk);
      base = mix(base, vec3(0.80, 0.85, 0.92) * (0.9 + 0.15 * n2.g), uSnow * smoothstep(0.5, 0.75, sl + (n1.g - 0.5) * 0.25));
      base *= 1.0 - 0.32 * uWet;
      gWater = smoothstep(0.42, 0.58, vMat.x + (n1.g - 0.5) * 0.22) * smoothstep(0.965, 0.99, sl);      // vann ligger flatt, ikke oppover skråninger
      diffuseColor.rgb = base;`,
    normal: far ? '' : `
      { float e = 0.35, nd = smoothstep(60.0, 6.0, distance(vWP, cameraPosition)) * (1.0 - vMat.w) * 0.55;
        float a0 = texture2D(uNoise, vWP.xz / 2.1).g, ax = texture2D(uNoise, (vWP.xz + vec2(e, 0.0)) / 2.1).g, az = texture2D(uNoise, (vWP.xz + vec2(0.0, e)) / 2.1).g;
        normal = normalize(normal - (viewMatrix * vec4(ax - a0, 0.0, az - a0, 0.0)).xyz * nd); }`,
    light: `
      if (gWater > 0.0) {                                      // vann: himmelspeiling, krusninger og solglitter
        vec3 V = normalize(cameraPosition - vWP); vec2 q = vWP.xz;
        float calm = 1.0 / (1.0 + distance(cameraPosition, vWP) * 0.012);
        vec2 r1 = texture2D(uNoise, q / 9.0 + vec2(uTime * 0.018, uTime * 0.011)).gb - 0.5, r2 = texture2D(uNoise, q / 23.0 - vec2(uTime * 0.012, uTime * 0.02)).gr - 0.5;
        vec3 N = normalize(vec3((r1.x + r2.x) * 0.22 * calm, 1.0, (r1.y + r2.y) * 0.22 * calm));
        vec3 R = reflect(-V, N); R.y = abs(R.y);
        float F = 0.03 + 0.97 * pow(1.0 - max(dot(N, V), 0.0), 5.0);
        vec3 deep = vec3(0.012, 0.045, 0.055) * (0.25 + dot(uHorL, vec3(0.6)));
        vec3 w = mix(deep, skyL(R), clamp(F, 0.0, 0.9)) + uSunL * pow(max(dot(R, uSunW), 0.0), 220.0) * 2.5;
        outgoingLight = mix(outgoingLight, w, gWater);
      }
      ${far ? '' : 'outgoingLight += diffuseColor.rgb * LAMP * ground4(vWP.xz).b * uNight * 2.6 * (1.0 - gWater);'}`,
  });
}

// ------------------------------------------------------------------ veier
// aRoad = (tvers −1…1, meter langs veien, halv bredde, type).
// type: 0 grus/sti, 1 asfalt, 2 asfalt med midtlinje, 3 fortau, 4 bane, 5 merking, 6 kantstein. Desimalen = hvor synlig merkingen er (0 ved kryss).
// Flatene skriver ikke dybde og tegnes i fast rekkefølge (ORDER) rett etter bakken: vei, bane og merking kan da aldri skjære gjennom hverandre.
export const ORDER = { ground: -20, walk: -18, road: -17, track: -16, mark: -15, line: -14 };
export function roadMaterial(key, bias = 0.022) {
  return patch(new THREE.MeshLambertMaterial({ vertexColors: true, depthWrite: false }), {
    key: 'road' + key, bias, vpars: 'attribute vec4 aRoad; varying vec4 vR;', vend: 'vR = aRoad;', pars: 'varying vec4 vR; float gAsph;',
    color: `
      vec2 p = vWP.xz; float ty = floor(vR.w + 0.001), mk = clamp((vR.w - ty) * 1.12, 0.0, 1.0), ac = abs(vR.x) * vR.z, al = vR.y;
      vec4 n0 = texture2D(uNoise, p / 1.1), n1 = texture2D(uNoise, p / 7.0), n2 = texture2D(uNoise, p / 47.0);
      vec3 base = diffuseColor.rgb; float wa = fwidth(vR.x) * vR.z + 0.004, wl = fwidth(al) + 0.004; gAsph = 0.0;
      if (ty > 0.5 && ty < 2.5 || ty > 3.5 && ty < 4.5) {
        gAsph = 1.0;
        base *= (0.80 + 0.40 * n0.b) * (0.82 + 0.36 * n2.r);
        base *= 1.0 - 0.13 * smoothstep(0.75, 0.0, abs(ac - vR.z * 0.46));                      // hjulspor
        float crack = smoothstep(0.022, 0.0, abs(n1.r - 0.5)) * smoothstep(0.52, 0.75, n2.g); base *= 1.0 - 0.26 * crack;
        vec2 pc = floor(vec2(vR.x * 1.5, al / 9.0)); if (ty < 3.0 && h21(pc + floor(vR.z * 7.0)) > 0.93) base *= 0.78;         // lappet asfalt
        if (ty > 1.5 && ty < 2.5) {
          float mid = 1.0 - smoothstep(0.07, 0.07 + wa, ac), dash = smoothstep(0.0, wl, 3.0 - mod(al, 9.0));
          float edge = 1.0 - smoothstep(0.06, 0.06 + wa, abs(vR.z - 0.32 - ac)), wear = 0.55 + 0.45 * smoothstep(0.25, 0.5, n1.g), fade = 1.0 / (1.0 + wa * 4.0);
          base = mix(base, vec3(0.78, 0.55, 0.10), mid * dash * mk * wear * fade); base = mix(base, vec3(0.72), edge * mk * wear * 0.85 * fade);
        }
      } else if (ty > 2.5 && ty < 3.5) {                       // fortau: heller
        base *= 0.82 + 0.36 * n0.b; vec2 q = vec2(ac, al); float f = 1.0 - smoothstep(0.08, 0.5, wl);
        float jl = min(abs(fract(q.y / 1.2) - 0.5), abs(fract(q.x / 1.2) - 0.5)); base *= 1.0 - 0.28 * f * smoothstep(0.03, 0.0, jl);
      } else if (ty < 0.5) base *= (0.62 + 0.76 * n0.b) * (0.75 + 0.5 * n1.g);
      else {
        if (ty > 5.5) { float k = 2.4, s = abs(fract(al / (2.0 * k)) - 0.5) * 2.0 * k; base = mix(vec3(0.74, 0.74, 0.72), vec3(0.5, 0.022, 0.022), smoothstep(-wl, wl, s - k * 0.5)); }   // kantstein: skarpe felt
        base *= (0.80 + 0.30 * n1.g) * (0.92 + 0.16 * n0.b);
      }
      base = mix(base, vec3(0.74, 0.79, 0.86) * (0.8 + 0.3 * n1.g), uSnow * (ty > 3.5 ? 0.12 : smoothstep(0.25, 0.6, n1.r * 0.6 + n2.g * 0.3 + 0.35 * smoothstep(0.25, 0.9, abs(ac - vR.z * 0.46)))));
      base *= 1.0 - 0.45 * uWet;
      diffuseColor.rgb = base;`,
    light: `
      { vec3 V = normalize(cameraPosition - vWP); vec4 nn = texture2D(uNoise, vWP.xz / 3.0); vec3 N = normalize(vec3((nn.g - 0.5) * 0.12, 1.0, (nn.b - 0.5) * 0.12)), R = reflect(-V, N); R.y = abs(R.y);
        float F = pow(1.0 - max(dot(N, V), 0.0), 5.0), pud = smoothstep(0.42, 0.62, texture2D(uNoise, vWP.xz / 13.0).r);
        outgoingLight += gAsph * (1.0 - uSnow) * (skyL(R) * F * (0.10 + uWet * (0.35 + 0.55 * pud)) + uSunL * pow(max(dot(R, uSunW), 0.0), 24.0) * 0.05 * (1.0 - uWet));
        outgoingLight = mix(outgoingLight, skyL(R) * (0.12 + 0.88 * F), uWet * pud * gAsph * 0.45);          // vanndammer
        outgoingLight += (diffuseColor.rgb + 0.05 * uWet) * LAMP * ground4(vWP.xz).b * uNight * 2.6; }`,
  });
}

// ------------------------------------------------------------------ hus
// aWall: vegg = (meter langs, meter over bakken, vegglengde, høyde til takskjegg·10 + frø). Tak = (langs mønet, ned taket).
export function houseMaterial() {
  return patch(new THREE.MeshLambertMaterial(), {
    key: 'house',
    vpars: 'attribute vec4 aWall; attribute vec4 aCol; varying vec2 vUV2; flat varying vec4 vF; flat varying vec3 vC; varying vec3 vNW;',
    vend: 'vC = aCol.rgb; vUV2 = aWall.xy; vF = vec4(aWall.zw, floor(aCol.a * 255.0 / 20.0 + 0.5), 0.0); vNW = normal;',
    pars: `varying vec2 vUV2; flat varying vec4 vF; flat varying vec3 vC; varying vec3 vNW; float gGlass, gLit; vec3 gLitC;
      float bx(vec2 q, vec2 h, vec2 a) { vec2 d = 1.0 - smoothstep(h - a, h + a, abs(q)); return d.x * d.y; }`,
    color: `
      vec3 base = vC; float kind = vF.z; vec2 w = vUV2, aa = fwidth(w) * 0.7 + 0.002; gGlass = 0.0; gLit = 0.0; gLitC = vec3(1.0, 0.72, 0.38);
      vec4 nn = texture2D(uNoise, vec2(vWP.x + vWP.z, vWP.y) / 6.0), nb = texture2D(uNoise, vWP.xz / 19.0);
      if (kind < 4.5 && kind > 0.5 || kind > 6.5) {
        float len = vF.x, eh = floor(vF.y) / 10.0, sf = fract(vF.y) * 4.0, flags = floor(sf), seed = fract(sf);
        bool door = mod(flags, 2.0) > 0.5, attic = flags > 1.5;
        vec3 trim = dot(base, vec3(0.33)) > 0.55 && seed > 0.8 ? vec3(0.05) : vec3(0.76, 0.75, 0.71);
        base *= 0.88 + 0.24 * nn.g;
        if (kind < 1.5 || kind > 6.5) {                        // trepanel, liggende eller stående
          float c = seed < 0.62 ? w.y / 0.17 : w.x / 0.19, f = 1.0 - smoothstep(0.12, 0.5, fwidth(c));
          base *= 1.0 - f * 0.34 * smoothstep(0.80, 0.97, fract(c)) + f * 0.05 * (h11(floor(c)) - 0.5);
          base = mix(base, trim, (1.0 - smoothstep(0.13 - aa.x, 0.13 + aa.x, min(w.x, len - w.x))) * step(1.6, len));   // hjørnebord
        } else if (kind > 3.5) {                               // plater
          float c = w.x / 0.42, f = 1.0 - smoothstep(0.15, 0.6, fwidth(c)); base *= 1.0 - f * 0.26 * smoothstep(0.3, 0.5, abs(fract(c) - 0.5));
        }
        float fr = 0.0, gl = 0.0, id = 0.0;
        if (kind < 2.5) {
          float fl = max(1.0, floor((eh + 0.25) / 2.75)), fh = eh / fl, rw = floor(w.y / fh); bool ap = kind > 1.5;
          float nw = floor((len - 0.7) / (ap ? 2.9 : 2.5 + seed * 0.9));
          if (nw > 0.5 && rw >= 0.0 && rw < fl) {
            float cw = len / nw, cc = floor(w.x / cw); vec2 q = vec2((fract(w.x / cw) - 0.5) * cw, w.y - rw * fh); id = cc * 7.13 + rw * 3.7 + seed * 91.0;
            bool isDoor = door && rw < 0.5 && cc == floor(nw * 0.5), balk = ap && fl > 2.5 && rw > 0.5 && h11(cc * 3.1 + seed * 50.0) > 0.62;
            if (isDoor) {
              base = mix(base, trim, bx(q - vec2(0.0, 1.06), vec2(0.62, 1.12), aa)); vec3 dc = seed < 0.4 ? vec3(0.045, 0.06, 0.07) : seed < 0.7 ? vec3(0.22, 0.035, 0.02) : vec3(0.05, 0.10, 0.06);
              base = mix(base, dc, bx(q - vec2(0.0, 1.03), vec2(0.48, 1.03), aa)); gl = bx(q - vec2(0.0, 1.62), vec2(0.24, 0.26), aa); gLit = gl * step(0.3, seed);
            } else if (balk) {
              gl = bx(q - vec2(0.0, fh * 0.5 - 0.1), vec2(cw * 0.42, fh * 0.42), aa); base *= 1.0 - 0.35 * smoothstep(fh - 0.55, fh, q.y);
              float rail = bx(q - vec2(0.0, 0.5), vec2(cw * 0.47, 0.55), aa); base = mix(base, vec3(0.42), rail); gl *= 1.0 - rail; gLit = gl * step(0.55, h11(id));
            } else if (h11(id * 1.7) > (ap ? 0.03 : 0.16)) {
              vec2 hs = ap ? vec2(0.72, 0.72) : vec2(seed > 0.5 ? 0.78 : 0.56, 0.64); hs.x = min(hs.x, cw * 0.38); hs.y = min(hs.y, fh * 0.3); vec2 c = q - vec2(0.0, min(1.55, fh * 0.55));
              float o1 = bx(c, hs + (ap ? 0.06 : 0.12), aa), i1 = bx(c, hs, aa); fr = o1 - i1; gl = i1;
              float bar = 1.0 - smoothstep(0.035, 0.035 + aa.x, abs(hs.x > 0.6 ? c.x : c.y - 0.2)); fr += gl * bar * 0.9; gl *= 1.0 - bar * 0.9;
              base *= 1.0 - 0.30 * bx(c + vec2(0.0, hs.y + 0.22), vec2(hs.x, 0.07), aa + 0.05); gLit = gl * step(0.52, h11(id));
            }
          }
          if (attic && w.y > eh + 0.1) { vec2 c = vec2(w.x - len * 0.5, w.y - eh - 0.62); float o1 = bx(c, vec2(0.55), aa), i1 = bx(c, vec2(0.44), aa); fr = o1 - i1; gl = i1; id = seed * 77.0; gLit = gl * step(0.6, seed); }
          if (w.y < 0.0) base = vec3(0.24, 0.235, 0.225) * (0.8 + 0.4 * nn.g);                                              // grunnmur
        } else if (kind < 3.5) {                              // kontor og butikk: vindusbånd, høyere glass i første etasje
          float fl = max(1.0, floor(eh / 3.4)), fh = eh / fl, rw = floor(w.y / fh); vec2 q = vec2(w.x, w.y - rw * fh);
          if (rw >= 0.0 && rw < fl && len > 2.0) {
            bool shop = rw < 0.5; float m = shop ? 2.4 : 1.35, y0 = shop ? 0.25 : 0.95, y1 = shop ? fh - 0.75 : fh - 0.45;
            float band = smoothstep(y0 - aa.y, y0 + aa.y, q.y) * (1.0 - smoothstep(y1 - aa.y, y1 + aa.y, q.y)) * smoothstep(0.4 - aa.x, 0.4 + aa.x, min(w.x, len - w.x));
            float mul = 1.0 - smoothstep(0.05, 0.05 + aa.x, abs(fract(w.x / m) - 0.5) * m); gl = band * (1.0 - 0.85 * mul);
            id = floor(w.x / m + 0.5) + rw * 17.0 + seed * 31.0; gLit = gl * step(shop ? 0.4 : 0.84, h11(id)); gLitC = shop ? vec3(0.9, 0.66, 0.4) : vec3(0.62, 0.6, 0.5);
          }
        } else if (kind < 4.5) {                              // lager og låve: port og noen høye vinduer
          if (door) { float pw = min(2.0, len * 0.3), ph = min(3.4, eh * 0.72); vec2 c = vec2(abs(abs(w.x - len * 0.5) - (len > 16.0 ? 3.2 : 0.0)), w.y - ph * 0.5); base = mix(base, vec3(0.42, 0.43, 0.44) * (0.85 + 0.15 * step(0.5, fract(w.y / 0.6))), bx(c, vec2(pw, ph * 0.5), aa) * step(0.0, w.y)); }
          float c = fract(w.x / 5.0) - 0.5; if (eh > 4.0) gl = bx(vec2(c * 5.0, w.y - eh + 1.1), vec2(0.8, 0.32), aa) * step(0.35, h11(floor(w.x / 5.0) + seed * 9.0)); gLit = gl * step(0.7, seed);
        } else if (door) {                                    // garasjeport
          vec2 c = vec2(w.x - len * 0.5, w.y - 1.05); float o1 = bx(c, vec2(min(1.35, len * 0.42), 1.12), aa), i1 = bx(c, vec2(min(1.25, len * 0.38), 1.02), aa); fr = o1 - i1;
          base = mix(base, vec3(0.62, 0.61, 0.58) * (1.0 - 0.25 * smoothstep(0.85, 0.97, fract(w.y / 0.5))), i1);
        }
        base = mix(base, trim, clamp(fr, 0.0, 1.0)); gGlass = gl;
        base = mix(base, vec3(0.018, 0.024, 0.03) + 0.03 * h11(id * 2.3), gl);
        base *= mix(0.62, 1.0, smoothstep(-0.3, 1.1, w.y)) * mix(1.0, 0.72, smoothstep(eh - 0.7, eh + 0.05, w.y) * (attic ? 0.4 : 1.0));   // mørkere mot bakken og under takskjegget
        base *= 0.92 + 0.14 * texture2D(uNoise, vec2((vWP.x + vWP.z) / 3.0, vWP.y / 40.0)).g;
      } else if (kind > 4.5 && kind < 5.5) {                  // takstein
        vec2 c = vec2(w.x / 0.30, w.y / 0.36), f = 1.0 - smoothstep(vec2(0.15), vec2(0.6), fwidth(c)); base *= (0.86 + 0.28 * nn.r) * (0.88 + 0.24 * nb.g);
        base *= 1.0 - f.y * 0.38 * smoothstep(0.75, 1.0, fract(c.y)); base *= 1.0 - f.x * 0.22 * smoothstep(0.5, 1.0, abs(fract(c.x + 0.5 * floor(c.y)) * 2.0 - 1.0));
        base *= 1.0 + f.x * f.y * 0.16 * (h21(floor(vec2(c.x + 0.5 * floor(c.y), c.y))) - 0.5);
      } else if (kind > 5.5) base *= 0.75 + 0.5 * texture2D(uNoise, vWP.xz / 4.0).g;
      base = mix(base, vec3(0.80, 0.85, 0.92), uSnow * smoothstep(0.45, 0.7, vNW.y) * 0.96);
      base *= 1.0 - 0.22 * uWet;
      diffuseColor.rgb = base;`,
    light: `
      { vec3 N = normalize(vNW), V = normalize(cameraPosition - vWP), R = reflect(-V, N);
        float F = 0.05 + 0.95 * pow(1.0 - max(dot(N, V), 0.0), 5.0); vec3 rc = mix(uHorL * 0.3, skyL(R), smoothstep(-0.05, 0.12, R.y));
        float wob = 0.75 + 0.5 * texture2D(uNoise, vWP.xz / 3.0 + vWP.y / 5.0).r;
        outgoingLight += gGlass * (rc * (0.22 + 0.78 * F) * wob + uSunL * pow(max(dot(R, uSunW), 0.0), 180.0) * 1.5);
        outgoingLight = mix(outgoingLight, gLitC * (0.28 + 0.36 * wob), gLit * uNight * 0.92);
        outgoingLight += diffuseColor.rgb * LAMP * ground4(vWP.xz + N.xz * 1.5).b * uNight * 1.3 * smoothstep(9.0, 2.0, vUV2.y) * step(vF.z, 4.9); }`,
  });
}
// husene slås sammen i ruter på 250 m, så det som er bak kameraet ikke tegnes
export class HouseTiles {
  constructor(scene, count, geoOf, posOf, shadow) {
    Object.assign(this, { scene, geoOf, shadow, mat: houseMaterial(), tiles: new Map(), was: new Set() });
    for (let k = 0; k < count; k++) { const [x, y] = posOf(k), key = Math.floor(x / 250) + ',' + Math.floor(y / 250); let t = this.tiles.get(key); if (!t) this.tiles.set(key, t = { ids: [], mesh: null }); t.ids.push(k); }
  }
  update(hidden) {                                            // bare ruter der noe er endret, bygges på nytt
    for (const t of this.tiles.values()) {
      if (t.mesh && !t.ids.some(k => hidden.has(k) !== this.was.has(k))) continue;
      if (t.mesh) { this.scene.remove(t.mesh); t.mesh.geometry.dispose(); }
      const gs = t.ids.filter(k => !hidden.has(k)).map(this.geoOf), n = gs.reduce((s, g) => s + g.n, 0), g = new THREE.BufferGeometry();
      const pos = new Float32Array(n * 3), nor = new Int8Array(n * 4), col = new Uint8Array(n * 4), w = new Float32Array(n * 4); let o = 0;
      for (const q of gs) { pos.set(q.pos, o * 3); nor.set(q.nor, o * 4); col.set(q.col, o * 4); w.set(q.w, o * 4); o += q.n; }
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 4, true));
      g.setAttribute('aCol', new THREE.BufferAttribute(col, 4, true)); g.setAttribute('aWall', new THREE.BufferAttribute(w, 4));
      t.mesh = new THREE.Mesh(g, this.mat); t.mesh.castShadow = this.shadow; t.mesh.receiveShadow = true; this.scene.add(t.mesh);
    }
    this.was = new Set(hidden);
  }
}

// ------------------------------------------------------------------ trær
function paint(g, f) { g = g.index ? g.toNonIndexed() : g; g.deleteAttribute('uv'); const p = g.attributes.position, c = new Float32Array(p.count * 3); for (let i = 0; i < p.count; i++) c.set(f(p.getX(i), p.getY(i), p.getZ(i)), i * 3); g.setAttribute('color', new THREE.BufferAttribute(c, 3)); return g; }
const trunkGeo = (r, h, c, seg) => paint(new THREE.CylinderGeometry(r * 0.55, r, h, seg, 1, true).translate(0, h / 2, 0), () => c);
function spruce(tiers, pts, seed) {                           // høyde 1, radius 1. Greinkranser med takkete kant
  const rnd = mulberry(seed), pos = [], col = [], nor = [];
  for (let t = 0; t < tiers; t++) {
    const f = t / tiers, y0 = 0.1 + 0.86 * Math.pow(f, 0.92), top = Math.min(1, y0 + 1.9 / tiers + 0.03), R = 1.02 * Math.pow(1 - f, 0.85) + 0.05, ph = rnd() * 6;
    const ring = Array.from({ length: pts * 2 }, (_, i) => { const a = ph + i / (pts * 2) * 6.2832, r = R * (i % 2 ? 0.62 + rnd() * 0.12 : 0.92 + rnd() * 0.22); return [Math.cos(a) * r, y0 - (i % 2 ? 0 : 0.035) - rnd() * 0.015, Math.sin(a) * r]; });
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i], b = ring[(i + 1) % ring.length], mx = (a[0] + b[0]) / 2, mz = (a[2] + b[2]) / 2;
      for (const [p, k, up] of [[[0, top, 0], 0.42, 1.2], [b, i % 2 ? 1.12 : 0.78, 0.55], [a, i % 2 ? 0.78 : 1.12, 0.55]]) { pos.push(...p); col.push(0.036 * k, 0.082 * k, 0.036 * k); const nx = p[0] || mx, nz = p[2] || mz, l = Math.hypot(nx, nz) || 1; nor.push(nx / l, up, nz / l); }
    }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.normalizeNormals();
  const all = mergeGeometries([g, trunkGeo(0.09, 0.2, [0.07, 0.045, 0.03], 5)]); all.setAttribute('aLeaf', new THREE.BufferAttribute(new Float32Array(all.attributes.position.count * 2).fill(-1), 2)); return all;
}
// løvtrær og furu: mørk kjerne med mange små flater med bladtekstur utenpå, som lyses som om krona var en kule
function leafy(cards, blobs, seed, R, size, col, trunkC, trunkH, tr) {
  const rnd = mulberry(seed), gs = [trunkGeo(tr / R * 0.3, trunkH + 0.15, trunkC, 6)], tot = blobs.reduce((s, b) => s + b[3] * b[3], 0), cy = blobs.reduce((s, b) => s + b[1] * b[3] * b[3], 0) / tot;
  for (const [x, y, z, r, ry] of blobs) gs.push(paint(new THREE.IcosahedronGeometry(1, 1).applyMatrix4(new THREE.Matrix4().makeScale(r * 0.74, ry * 0.74, r * 0.74)).translate(x, y, z), () => col.map(c => c * 0.5)));
  for (const g of gs) g.setAttribute('aLeaf', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2).fill(-1), 2));
  const pos = [], nor = [], cl = [], lf = [], a = new THREE.Vector3(), b = new THREE.Vector3(), d = new THREE.Vector3(), o = new THREE.Vector3(), N = new THREE.Vector3();
  for (let i = 0; i < cards; i++) {
    let k = rnd() * tot, B = blobs[0]; for (const q of blobs) { k -= q[3] * q[3]; if (k <= 0) { B = q; break; } }
    o.set(rnd() - 0.5, rnd() - 0.42, rnd() - 0.5).normalize(); const e = 0.78 + rnd() * 0.26, px = B[0] * R + o.x * B[3] * R * e, py = B[1] + o.y * B[4] * e, pz = B[2] * R + o.z * B[3] * R * e;
    d.set(o.x + (rnd() - 0.5) * 1.1, o.y + (rnd() - 0.5) * 1.1, o.z + (rnd() - 0.5) * 1.1).normalize(); a.set(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).cross(d).normalize(); b.crossVectors(d, a);
    const s = size * (0.75 + rnd() * 0.5), u0 = rnd() < 0.5 ? 0 : 0.5, v0 = rnd() < 0.5 ? 0 : 0.5, sh = 0.8 + 0.6 * clamp((py - cy) / 0.5 + 0.5, 0, 1) + (rnd() - 0.5) * 0.24;
    const Q = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([m, n]) => [px + (a.x * m + b.x * n) * s, py + (a.y * m + b.y * n) * s, pz + (a.z * m + b.z * n) * s, u0 + (m + 1) / 4, v0 + (n + 1) / 4]);
    for (const j of [0, 1, 2, 0, 2, 3]) { const q = Q[j]; pos.push(q[0] / R, q[1], q[2] / R); N.set(q[0], (q[1] - cy) * 0.8 + 0.16, q[2]).normalize(); nor.push(N.x, N.y, N.z); cl.push(col[0] * sh, col[1] * sh, col[2] * sh); lf.push(q[3], q[4]); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(cl, 3)); g.setAttribute('aLeaf', new THREE.Float32BufferAttribute(lf, 2)); gs.push(g);
  return mergeGeometries(gs);
}
function leafTexture() {                                      // fire klynger med blader på gjennomsiktig bunn
  const N = 256, c = document.createElement('canvas'); c.width = c.height = N; const g = c.getContext('2d'), rnd = mulberry(17);
  for (let q = 0; q < 4; q++) for (let i = 0; i < 74; i++) {
    const a = rnd() * 6.283, r = Math.sqrt(rnd()) * 46, x = (q % 2) * 128 + 64 + Math.cos(a) * r, y = (q >> 1) * 128 + 64 + Math.sin(a) * r, s = 5 + rnd() * 5, v = Math.round(120 + rnd() * 135);
    g.save(); g.translate(x, y); g.rotate(a + (rnd() - 0.5) * 2); g.fillStyle = `rgb(${v},${v},${v})`; g.beginPath(); g.ellipse(0, 0, s * 1.25, s * 0.62, 0, 0, 7); g.fill(); g.restore();
  }
  const d = g.getImageData(0, 0, N, N), t = new THREE.DataTexture(new Uint8Array(d.data.buffer), N, N); t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t;
}
const BR = [[0, .62, 0, .62, .3], [.42, .5, .15, .42, .2], [-.36, .52, .28, .44, .2], [.05, .47, -.45, .42, .19], [-.1, .8, -.05, .42, .19]];
const BJ = [[0, .55, 0, .48, .27], [.22, .42, .12, .36, .17], [-.2, .68, -.1, .34, .19], [.04, .84, .02, .25, .15]];
const FU = [[0, .76, 0, .55, .15], [.3, .68, .2, .4, .1], [-.34, .7, -.1, .4, .11], [.05, .88, -.08, .36, .11]];
const C_FU = [0.055, 0.105, 0.045], C_BJ = [0.115, 0.165, 0.045], C_LA = [0.07, 0.115, 0.034], T_FU = [0.17, 0.085, 0.045], T_BJ = [0.5, 0.49, 0.45], T_LA = [0.085, 0.06, 0.04];
const SPECIES = {                                             // r = kroneradius i forhold til høyden
  gran: { r: 0.19, hi: () => spruce(9, 9, 3), lo: () => spruce(4, 4, 5) },
  furu: { r: 0.24, hi: () => leafy(120, FU, 11, 0.24, 0.055, C_FU, T_FU, 0.72, 0.075), lo: () => leafy(18, FU.slice(0, 3), 12, 0.24, 0.1, C_FU, T_FU, 0.72, 0.075) },
  bjork: { r: 0.26, hi: () => leafy(170, BJ, 21, 0.26, 0.055, C_BJ, T_BJ, 0.4, 0.05), lo: () => leafy(20, BJ.slice(0, 3), 22, 0.26, 0.12, C_BJ, T_BJ, 0.4, 0.05) },
  lauv: { r: 0.36, hi: () => leafy(210, BR, 31, 0.36, 0.068, C_LA, T_LA, 0.4, 0.08), lo: () => leafy(24, BR, 32, 0.36, 0.15, C_LA, T_LA, 0.4, 0.08) },
};
export class Forest {
  // trees: [x, y, høyde]. Trærne ligger i ruter på 180 m; nære ruter får detaljerte modeller, de fjerneste skjules i tåka.
  constructor(scene, trees, { terrainZ, clsAt, shadow, hiR }) {
    this.tiles = []; this.hiR = hiR; this.shadow = shadow;
    const mat = patch(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), {
      key: 'tree', uniforms: { uLeaf: { value: leafTexture() } }, vbegin: `
        #ifdef USE_INSTANCING
        { float ph = instanceMatrix[3][0] * 0.13 + instanceMatrix[3][2] * 0.17, k = position.y * position.y * 0.012; transformed.x += sin(uTime * 1.3 + ph) * k * (1.0 + length(position.xz)); transformed.z += cos(uTime * 1.05 + ph * 1.3) * k; }
        #endif`,
      vpars: 'attribute vec2 aLeaf; varying vec2 vLf; varying float vR0; varying vec3 vNW;', vend: 'vR0 = length(position.xz); vNW = normal; vLf = aLeaf;', pars: 'varying vec2 vLf; varying float vR0; varying vec3 vNW; uniform sampler2D uLeaf;',
      color: `
        float nr = smoothstep(140.0, 20.0, distance(vWP, cameraPosition));
        float lf = texture2D(uNoise, vWP.xy * 0.55).g * 0.5 + texture2D(uNoise, vWP.zy * 0.55 + 0.37).g * 0.5, fine = texture2D(uNoise, vWP.xy * 1.9 + vWP.z).b * 0.5 + texture2D(uNoise, vWP.zy * 1.9 + vWP.x).b * 0.5;
        if (vLf.x >= 0.0) {                                    // bladflate
          vec4 lt = texture2D(uLeaf, vLf); if (lt.a < 0.42) discard; diffuseColor.rgb *= (0.45 + 0.85 * lt.r) * (0.8 + 0.4 * lf);
        } else if (vR0 > 0.13) {
          diffuseColor.rgb *= mix(1.0, 0.25 + 1.5 * mix(lf, fine, 0.55), 0.25 + 0.75 * nr);
          float edge = 1.0 - abs(dot(normalize(vNormal), normalize(vViewPosition)));
          if (nr > 0.05 && fine + lf * 0.6 < 0.42 + edge * 0.36 * nr) discard;                     // bladverk med hull og ujevn kant
        }
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.78, 0.83, 0.9), uSnow * smoothstep(0.25, 0.7, vNW.y + (lf - 0.5) * 0.8) * step(0.13, vR0) * 0.85);`,
      normal: 'normal = normalize(vNormal);                      // også baksiden av bladene lyses etter kronas form',
      light: `{ vec3 V = normalize(cameraPosition - vWP); outgoingLight += diffuseColor.rgb * uSunL * pow(max(dot(-V, uSunW), 0.0), 3.0) * 0.35 * step(0.13, vR0);        // sol gjennom bladverket
        outgoingLight += diffuseColor.rgb * LAMP * ground4(vWP.xz).b * uNight * 1.6; }`,
    });
    const geo = {}; for (const k in SPECIES) geo[k] = { hi: SPECIES[k].hi(), lo: SPECIES[k].lo() };
    const S = 180, map = new Map(), rnd = mulberry(99);
    for (const t of trees) {
      const [x, y] = t, h = Math.min(t[2], 30), c = clsAt(x, y), k = rnd();
      const sp = c === 1 || c === 8 ? (k < 0.7 ? 'gran' : k < 0.84 ? 'furu' : 'bjork') : h > 17 ? (k < 0.3 ? 'gran' : k < 0.42 ? 'bjork' : 'lauv') : (k < 0.24 ? 'gran' : k < 0.32 ? 'furu' : k < 0.6 ? 'bjork' : 'lauv');
      const i = Math.floor(x / S), j = Math.floor(y / S), key = i + ',' + j; let q = map.get(key); if (!q) map.set(key, q = { x: (i + 0.5) * S, y: (j + 0.5) * S, s: {} }); (q.s[sp] || (q.s[sp] = [])).push([x, y, h]);
    }
    const m = new THREE.Matrix4(), q4 = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), s = new THREE.Vector3(), p = new THREE.Vector3(), col = new THREE.Color();
    for (const q of map.values()) {
      const tile = { x: q.x, y: q.y, m: [] };
      for (const sp in q.s) {
        const L = q.s[sp], im = new THREE.InstancedMesh(geo[sp].lo, mat, L.length);
        L.forEach(([x, y, h], i) => {
          const r = Math.max(0.9, h * SPECIES[sp].r) * (0.85 + rnd() * 0.35), v = 0.78 + rnd() * 0.5;
          q4.setFromAxisAngle(up, rnd() * 6.283); p.set(x, terrainZ(x, y) - 0.1, -y); s.set(r, h, r); im.setMatrixAt(i, m.compose(p, q4, s));
          im.setColorAt(i, col.setRGB(v * (0.92 + rnd() * 0.28), v, v * (0.85 + rnd() * 0.2)));
        });
        im.computeBoundingSphere(); scene.add(im); tile.m.push({ im, g: geo[sp], L, off: new Map() });
      }
      this.tiles.push(tile);
    }
  }
  show(f) {                                                   // f(x, y) = false skjuler treet (står i banen)
    const z = new THREE.Matrix4().makeScale(0, 0, 0), m = new THREE.Matrix4();
    for (const t of this.tiles) for (const q of t.m) q.L.forEach(([x, y], i) => {
      const on = f(x, y), old = q.off.get(i); if (on === !old) return;
      if (on) { q.im.setMatrixAt(i, old); q.off.delete(i); } else { q.im.getMatrixAt(i, m); q.off.set(i, m.clone()); q.im.setMatrixAt(i, z); }
      q.im.instanceMatrix.needsUpdate = true;
    });
  }
  update(x, y, farR) { for (const t of this.tiles) { const d = Math.hypot(t.x - x, t.y - y), hi = d < this.hiR; for (const q of t.m) { q.im.visible = d < farR; const g = hi ? q.g.hi : q.g.lo; if (q.im.geometry !== g) q.im.geometry = g; q.im.castShadow = this.shadow && d < 330; } } }
}

// ------------------------------------------------------------------ gress i veikanten (bare på PC): tuster som følger bilen
// heights: terrenghøyde per punkt i rutenettet, −1e4 der det ikke skal vokse gress
export function grassField(scene, T, heights, R = 46, N = 26000) {
  const tex = new THREE.DataTexture(heights, T.nx, T.ny, THREE.RedFormat, THREE.FloatType); tex.magFilter = tex.minFilter = THREE.NearestFilter; tex.needsUpdate = true;
  const pos = [], idx = [], rnd = mulberry(5), S = (R * 2).toFixed(1);
  for (let b = 0; b < 4; b++) { const a = rnd() * 6.28, ox = (rnd() - 0.5) * 0.3, oz = (rnd() - 0.5) * 0.3, w = 0.022 + rnd() * 0.02, h = 0.6 + rnd() * 0.4, lx = (rnd() - 0.5) * 0.4, lz = (rnd() - 0.5) * 0.4, k = pos.length / 3; pos.push(ox - Math.cos(a) * w, 0, oz - Math.sin(a) * w, ox + Math.cos(a) * w, 0, oz + Math.sin(a) * w, ox + lx, h, oz + lz); idx.push(k, k + 1, k + 2); }
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => i % 3 === 1 ? 1 : 0), 3)); g.setIndex(idx);
  g.setAttribute('aOff', new THREE.InstancedBufferAttribute(new Float32Array(N * 3).map(() => rnd()), 3)); g.instanceCount = N;
  const un = { uH: { value: tex }, uT: { value: new THREE.Vector4(T.x0, T.y0, T.cell, 0) }, uTN: { value: new THREE.Vector2(T.nx, T.ny) }, uC: { value: new THREE.Vector2() } };
  const mat = patch(new THREE.MeshLambertMaterial({ side: THREE.DoubleSide }), {
    key: 'grass', uniforms: un,
    vpars: `attribute vec3 aOff; uniform highp sampler2D uH; uniform sampler2D uGround, uNoise; uniform vec4 uT, uGBox; uniform vec2 uTN, uC; varying float vGy; varying vec3 vGc;
      float hz(ivec2 i) { return texelFetch(uH, clamp(i, ivec2(0), ivec2(uTN) - 1), 0).r; }`,
    vbegin: `
      { vec2 o = aOff.xy * ${S}, c = vec2(uC.x, -uC.y), wp = c + mod(o - c + ${S} * 0.5, ${S}) - ${S} * 0.5;
        vec2 f = (vec2(wp.x, -wp.y) - uT.xy) / uT.z; ivec2 i = ivec2(floor(f)); vec2 q = fract(f);
        float z = mix(mix(hz(i), hz(i + ivec2(1, 0)), q.x), mix(hz(i + ivec2(0, 1)), hz(i + ivec2(1, 1)), q.x), q.y);
        vec4 gm = textureLod(uGround, (wp - uGBox.xy) * uGBox.zw, 0.0); float n = textureLod(uNoise, wp / 9.0, 0.0).g;
        float ok = step(-400.0, z) * step(gm.a, 0.08) * step(gm.g, 0.72) * smoothstep(${S} * 0.5, ${S} * 0.32, distance(wp, c)) * step(0.3, n + aOff.z * 0.5);
        float hh = (0.13 + 0.34 * n * aOff.z + 0.22 * smoothstep(0.1, 0.5, gm.g)) * ok;
        transformed = vec3(wp.x + position.x * (0.6 + n), z - 0.02 + position.y * hh, wp.y + position.z * (0.6 + n)); transformed.x += sin(uTime * 2.1 + wp.x * 0.6 + wp.y * 0.4) * 0.2 * position.y * hh;
        if (ok < 0.02) transformed = vec3(0.0, -9999.0, 0.0);
        vGy = position.y; vGc = mix(vec3(0.075, 0.1, 0.03), vec3(0.2, 0.175, 0.075), smoothstep(0.4, 0.95, aOff.z * 0.6 + n * 0.5)); }`,
    pars: 'varying float vGy; varying vec3 vGc;', color: 'diffuseColor.rgb = mix(vGc * (0.55 + 0.65 * vGy), vec3(0.8, 0.85, 0.92), uSnow * 0.8);',
    normal: 'normal = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);', light: 'outgoingLight += diffuseColor.rgb * LAMP * ground4(vWP.xz).b * uNight * 2.4;',
  });
  const mesh = new THREE.Mesh(g, mat); mesh.frustumCulled = false; mesh.receiveShadow = true; scene.add(mesh);
  return { update(x, y) { un.uC.value.set(x, y); } };
}

// ------------------------------------------------------------------ bakkekart: én tekstur over hele området
// R = skygge inntil hus, G = grus langs veikanten, B = lys fra gatelykter, A = vei eller hus (her vokser ikke gress)
export function buildGroundMap({ T, roads, buildings, lamps, max, aniso }) {
  const w = T.x1 - T.x0, h = T.y1 - T.y0, k = Math.min(1.25, max / Math.max(w, h)), W = Math.max(4, Math.round(w * k)), H = Math.max(4, Math.round(h * k));
  const mk = () => { const c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d', { willReadFrequently: true }); g.lineCap = g.lineJoin = 'round'; return g; };
  const path = (g, p, close) => { g.beginPath(); p.forEach((q, i) => i ? g.lineTo((q[0] - T.x0) * k, (T.y1 - q[1]) * k) : g.moveTo((q[0] - T.x0) * k, (T.y1 - q[1]) * k)); if (close) g.closePath(); };
  const g = mk(); g.fillStyle = '#000'; g.fillRect(0, 0, W, H); g.globalCompositeOperation = 'lighter';
  g.fillStyle = g.strokeStyle = '#f00'; g.lineWidth = 1.2 * k; for (const b of buildings) { path(g, b.p, true); g.fill(); g.stroke(); }
  g.strokeStyle = '#0f0'; for (const r of roads) { g.lineWidth = (r.w + (r.drive ? 2.2 : 0.7)) * k; path(g, r.p); g.stroke(); }
  for (const [x, y] of lamps) {
    const cx = (x - T.x0) * k, cy = (T.y1 - y) * k, R = 15 * k, gr = g.createRadialGradient(cx, cy, 0, cx, cy, R);
    gr.addColorStop(0, 'rgb(0,0,205)'); gr.addColorStop(0.25, 'rgb(0,0,120)'); gr.addColorStop(0.6, 'rgb(0,0,28)'); gr.addColorStop(1, 'rgb(0,0,0)'); g.fillStyle = gr; g.fillRect(cx - R, cy - R, 2 * R, 2 * R);
  }
  const a = mk(); a.fillStyle = a.strokeStyle = '#fff'; for (const b of buildings) { path(a, b.p, true); a.fill(); } for (const r of roads) { a.lineWidth = (r.w + 0.5) * k; path(a, r.p); a.stroke(); }
  const d = g.getImageData(0, 0, W, H).data, m = a.getImageData(0, 0, W, H).data, out = new Uint8Array(W * H * 4); out.set(d); for (let i = 3; i < out.length; i += 4) out[i] = m[i];
  const blur = (ch, r) => {
    const n = 2 * r + 1;
    for (const [A, B, sa, sb] of [[H, W, W * 4, 4], [W, H, 4, W * 4]]) {
      const t = new Uint8Array(B);
      for (let i = 0; i < A; i++) { const o = i * sa + ch; let s = 0; for (let j = -r; j <= r; j++) s += out[o + clamp(j, 0, B - 1) * sb]; for (let j = 0; j < B; j++) { t[j] = s / n; s += out[o + Math.min(B - 1, j + r + 1) * sb] - out[o + Math.max(0, j - r) * sb]; } for (let j = 0; j < B; j++) out[o + j * sb] = t[j]; }
    }
  };
  blur(0, Math.max(1, Math.round(1.6 * k))); blur(1, Math.max(1, Math.round(0.9 * k)));
  const t = new THREE.DataTexture(out, W, H); t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = aniso; t.needsUpdate = true;
  U.uGround.value = t; U.uGBox.value.set(T.x0, -T.y1, 1 / w, 1 / h);
}

// merk løypa i bakkekartet, så det ikke vokser gress i banen. pts = [] fjerner merket igjen
let alpha0 = null;
export function markTrack(T, pts, w) {
  const t = U.uGround.value; if (!t) return; const { data: d, width: W, height: H } = t.image, k = W / (T.x1 - T.x0);
  if (alpha0) for (const [i, a] of alpha0) d[i] = a; alpha0 = new Map();
  pts.forEach((p, n) => {
    const r = (w[n] / 2 + 1.1) * k, cx = (p[0] - T.x0) * k, cy = (T.y1 - p[1]) * k;
    for (let y = Math.max(0, Math.floor(cy - r)); y <= Math.min(H - 1, cy + r); y++) for (let x = Math.max(0, Math.floor(cx - r)); x <= Math.min(W - 1, cx + r); x++) { const i = (y * W + x) * 4 + 3; if (Math.hypot(x + 0.5 - cx, y + 0.5 - cy) <= r + 0.5 && d[i] < 255) { if (!alpha0.has(i)) alpha0.set(i, d[i]); d[i] = 255; } }
  });
  t.needsUpdate = true;
}

// ------------------------------------------------------------------ gatelykter
export class Lamps {
  constructor(scene, list, terrainZ, shadow) {                // list: [x, y, retning mot veien]
    this.list = list; const n = list.length; if (!n) return;
    const pole = mergeGeometries([new THREE.CylinderGeometry(0.055, 0.085, 6.6, 6).translate(0, 3.3, 0), new THREE.BoxGeometry(1.5, 0.07, 0.07).translate(0.7, 6.55, 0)]);
    this.a = new THREE.InstancedMesh(pole, new THREE.MeshLambertMaterial({ color: 0x5b6066 }), n); this.headMat = new THREE.MeshBasicMaterial({ color: 0x888888 });
    this.b = new THREE.InstancedMesh(new THREE.BoxGeometry(0.62, 0.09, 0.24).translate(1.45, 6.5, 0), this.headMat, n);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), one = new THREE.Vector3(1, 1, 1);
    this.mats = list.map(([x, y, a]) => m.compose(new THREE.Vector3(x, terrainZ(x, y) - 0.1, -y), q.setFromAxisAngle(up, a), one).clone());
    this.show(() => true); this.a.castShadow = shadow; this.a.computeBoundingSphere(); this.b.computeBoundingSphere(); scene.add(this.a); scene.add(this.b);
  }
  show(f) { if (!this.a) return; const z = new THREE.Matrix4().makeScale(0, 0, 0); this.list.forEach((l, i) => { const m = f(l) ? this.mats[i] : z; this.a.setMatrixAt(i, m); this.b.setMatrixAt(i, m); }); this.a.instanceMatrix.needsUpdate = this.b.instanceMatrix.needsUpdate = true; }
  night(v) { this.headMat?.color.setRGB(0.32 + v * 2.6, 0.32 + v * 1.9, 0.33 + v * 1.1); }
}
