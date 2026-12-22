// houses.js — husene: takform, fasader og farger.
// 1) roofParts() deler omrisset i omtrent rektangulære deler (L-hus blir to) og finner takformen for hver del.
//    Finnes laserdata, måles den: takflaten prøves mot flatt tak, saltak begge veier og pulttak, og den som passer
//    best brukes. Uten laserdata gjettes det ut fra størrelsen. Brukes både av kartbyggeren (worker) og av spillet.
// 2) HouseMesh lager trekantene. Vinduer, dører, panel og takstein tegnes av shaderen i looks.js ut fra
//    målene som følger med hvert hjørne (meter langs veggen, meter over bakken), så de koster ingen ekstra trekanter.

const EPS = 1e-6;
const area2 = p => { let a = 0; for (let i = 0, j = p.length - 1; i < p.length; j = i++) a += p[j][0] * p[i][1] - p[i][0] * p[j][1]; return a / 2; };
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
export function hash(n, k = 0) { let t = (Math.floor(n % 4294967296) ^ Math.imul(k + 1, 0x9E3779B1)) >>> 0; t = Math.imul(t ^ t >>> 15, 0x2C1B3C6D); t = Math.imul(t ^ t >>> 12, 0x297A2D39); return ((t ^ t >>> 15) >>> 0) / 4294967296; }

function clean(poly) {                                       // mot klokka, uten doble punkter og punkter midt på en rett vegg
  let p = poly.map(q => [q[0], q[1]]); if (area2(p) < 0) p.reverse();
  for (let pass = 0; pass < 2; pass++) p = p.filter((q, i) => {
    const a = p[(i - 1 + p.length) % p.length], b = p[(i + 1) % p.length];
    const ux = q[0] - a[0], uy = q[1] - a[1], vx = b[0] - q[0], vy = b[1] - q[1], lu = Math.hypot(ux, uy), lv = Math.hypot(vx, vy);
    return lu > 0.05 && (lv < 0.05 || Math.abs(ux * vy - uy * vx) / (lu * lv + EPS) > 0.05 || ux * vx + uy * vy < 0);
  });
  return p;
}
function obb(p) {                                            // minste rektangel rundt, u = langsiden
  let best = null;
  for (let i = 0; i < p.length; i++) {
    const a = p[i], b = p[(i + 1) % p.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L < 0.5) continue;
    const c = (b[0] - a[0]) / L, s = (b[1] - a[1]) / L; let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
    for (const q of p) { const u = q[0] * c + q[1] * s, v = -q[0] * s + q[1] * c; if (u < u0) u0 = u; if (u > u1) u1 = u; if (v < v0) v0 = v; if (v > v1) v1 = v; }
    const A = (u1 - u0) * (v1 - v0); if (!best || A < best.A - 0.01) best = { A, c, s, u0, u1, v0, v1 };
  }
  if (!best) return null;
  let { A, c, s, u0, u1, v0, v1 } = best, hu = (u1 - u0) / 2, hv = (v1 - v0) / 2; const mu = (u0 + u1) / 2, mv = (v0 + v1) / 2, cx = mu * c - mv * s, cy = mu * s + mv * c;
  if (hv > hu) { [hu, hv] = [hv, hu]; [c, s] = [-s, c]; }
  return { A, c, s, hu, hv, cx, cy };
}
function split(p, depth = 0) {                               // del ved innoverhjørner, korteste snitt først
  const n = p.length; if (depth > 4 || n < 5 || n > 28) return [p];
  let best = null;
  for (let i = 0; i < n; i++) {
    const a = p[(i - 1 + n) % n], q = p[i], b = p[(i + 1) % n];
    const ux = q[0] - a[0], uy = q[1] - a[1], vx = b[0] - q[0], vy = b[1] - q[1], lu = Math.hypot(ux, uy), lv = Math.hypot(vx, vy);
    if ((ux * vy - uy * vx) / (lu * lv + EPS) > -0.35 || lu < 0.9 || lv < 0.9) continue;
    for (const [dx, dy] of [[ux / lu, uy / lu], [-vx / lv, -vy / lv]]) {
      let hit = null;
      for (let k = 0; k < n; k++) {
        if (k === i || k === (i - 1 + n) % n) continue;
        const c = p[k], d = p[(k + 1) % n], ex = d[0] - c[0], ey = d[1] - c[1], den = dx * ey - dy * ex; if (Math.abs(den) < 1e-9) continue;
        const t = ((c[0] - q[0]) * ey - (c[1] - q[1]) * ex) / den, w = ((c[0] - q[0]) * dy - (c[1] - q[1]) * dx) / den;
        if (t > 0.3 && w >= -1e-6 && w <= 1 + 1e-6 && (!hit || t < hit.t)) hit = { t, k, x: q[0] + dx * t, y: q[1] + dy * t };
      }
      if (!hit) continue;
      const A = [[hit.x, hit.y]], B = [q]; for (let k = (hit.k + 1) % n; ; k = (k + 1) % n) { A.push(p[k]); if (k === i) break; }
      for (let k = (i + 1) % n; ; k = (k + 1) % n) { B.push(p[k]); if (k === hit.k) break; } B.push([hit.x, hit.y]);
      const ma = Math.min(Math.abs(area2(A)), Math.abs(area2(B))); if (ma < 5) continue;
      if (!best || hit.t < best.t) best = { t: hit.t, A, B };
    }
  }
  if (!best) return [p];
  const a = clean(best.A), b = clean(best.B); if (a.length < 3 || b.length < 3) return [p];
  return [...split(a, depth + 1), ...split(b, depth + 1)];
}
// takform fra laserpunkter [x, y, z, x, y, z, …]. null = for få punkter eller rotete (f.eks. tre over taket)
function fit(o, pts, area) {
  const u = [], v = [], z = [], m = 0.35;
  for (let i = 0; i < pts.length; i += 3) {
    const dx = pts[i] - o.cx, dy = pts[i + 1] - o.cy, a = dx * o.c + dy * o.s, b = -dx * o.s + dy * o.c;
    if (Math.abs(a) > o.hu - m || Math.abs(b) > o.hv - m) continue; u.push(a); v.push(b); z.push(pts[i + 2]);
  }
  const n = z.length; if (n < 8) return null;
  const reg = f => {                                          // rett linje z = a + s·f, der de 15 % verste punktene kastes én gang
    let use = z.map((_, i) => i), a = 0, s = 0, res = null;
    for (let pass = 0; pass < 2; pass++) {
      let mx = 0, mz = 0; for (const i of use) { mx += f(i); mz += z[i]; } mx /= use.length; mz /= use.length;
      let sxx = 0, sxz = 0; for (const i of use) { const d = f(i) - mx; sxx += d * d; sxz += d * (z[i] - mz); }
      s = sxx > 1e-4 ? sxz / sxx : 0; a = mz - s * mx;
      res = use.map(i => [Math.abs(z[i] - a - s * f(i)), i]).sort((p, q) => p[0] - q[0]);
      if (!pass) use = res.slice(0, Math.max(6, Math.floor(use.length * 0.85))).map(r => r[1]);
    }
    let e = 0; for (const r of res) e += r[0] * r[0]; return { a, s, e: Math.sqrt(e / res.length) };
  };
  const flat = reg(() => 0), c = [];
  const g1 = reg(i => Math.abs(v[i])), g2 = reg(i => Math.abs(u[i])), s1 = reg(i => v[i]), s2 = reg(i => u[i]);
  if (g1.s < -0.14 && -g1.s * o.hv > 0.5) c.push({ t: 'g', r: 0, top: g1.a, s: -g1.s, e: g1.e });
  if (g2.s < -0.14 && -g2.s * o.hu > 0.5 && o.hu < 9) c.push({ t: 'g', r: 1, top: g2.a, s: -g2.s, e: g2.e * 1.1 });
  if (Math.abs(s1.s) > 0.06 && Math.abs(s1.s) * o.hv > 0.35) c.push({ t: 's', r: s1.s > 0 ? 0 : 2, top: s1.a + Math.abs(s1.s) * o.hv, s: Math.abs(s1.s), e: s1.e * 1.1 });
  if (Math.abs(s2.s) > 0.06 && Math.abs(s2.s) * o.hu > 0.35) c.push({ t: 's', r: s2.s > 0 ? 1 : 3, top: s2.a + Math.abs(s2.s) * o.hu, s: Math.abs(s2.s), e: s2.e * 1.15 });
  c.sort((a, b) => a.e - b.e);
  if (c[0] && c[0].e < flat.e * 0.72 && c[0].e < 1.6) return c[0];
  if (flat.e < 0.45 || area > 350) return { t: 'f', r: 0, top: flat.a, s: 0, e: flat.e };
  return null;
}
const r2 = v => Math.round(v * 100) / 100;
// b: { id, p, h, zb, zt, top }. sample(del) → laserpunkter i delen, eller null
export function roofParts(b, sample) {
  const p = clean(b.p); if (p.length < 3) return [];
  const A = area2(p), h = b.top - b.zt, small = A < 900 && h < 15 && p.length <= 28;
  const parts = small ? split(p) : [p], out = [];
  for (const q of parts) {
    const a = area2(q), o = obb(q); if (!o || a < 1.5) continue;
    const pts = sample ? sample(q) : null; let f = pts ? fit(o, pts, a) : null;
    if (!f) {
      const k = hash(b.id, 3), k2 = hash(b.id, 4), pitched = a < 60 ? k < 0.7 : a < 280 ? k < 0.94 : a < 520 && h < 11 && o.hv < 8 ? k < 0.7 : false;
      if (pitched && o.hv > 1) { const s = a < 60 ? 0.36 + k2 * 0.25 : 0.42 + k2 * 0.42; f = { t: 'g', r: 0, s, top: b.top + s * o.hv * 0.22 }; } else f = { t: 'f', r: 0, s: 0, top: b.top };
    }
    let { c, s, hu, hv } = o, sl = f.t === 'g' ? clamp(f.s * 1.06, 0.22, 1.2) : f.s;
    for (let k = 0; k < (f.t === 'f' ? 0 : f.r); k++) { [hu, hv] = [hv, hu]; [c, s] = f.t === 's' ? [s, -c] : [-s, c]; }
    let top = clamp(f.top, b.zt + 2.3, b.zt + 160);
    const drop = f.t === 'g' ? hv : f.t === 's' ? 2 * hv : 0; if (drop) { const eave = Math.max(b.zt + 2.05, top - sl * drop); sl = Math.max(0, (top - eave) / drop); }
    out.push({ p: q.map(w => [r2(w[0]), r2(w[1])]), t: sl < 0.03 ? 'f' : f.t, c: Math.round(c * 1e5) / 1e5, s: Math.round(s * 1e5) / 1e5, x: r2(o.cx), y: r2(o.cy), hu: r2(hu), hv: r2(hv), top: r2(top), k: Math.round(sl * 1000) / 1000, q: r2(a / o.A) });
  }
  return out;
}

// ------------------------------------------------------------------ farger
const WOOD = [[0xe9e6dc, 30], [0xf1efe9, 10], [0x8a2f24, 13], [0x9c3b2b, 5], [0xd9b45c, 10], [0xcfa972, 4], [0x8d9294, 8], [0x5b6063, 8], [0x2f3133, 7], [0x4a3a2e, 6], [0x7f93a0, 5], [0x6e7f66, 4], [0xc9bfa8, 8]];
const PLASTER = [[0xd8d2c4, 20], [0xc9b48c, 14], [0xb9b5ad, 14], [0xa9654a, 14], [0x8f4b38, 10], [0xe6e0d2, 12], [0xc98d5a, 5], [0x9aa3a2, 8], [0x6f6a66, 6]];
const METAL = [[0xb9bdc0, 20], [0x8d9499, 16], [0xdadcdc, 14], [0x5c656c, 12], [0x4d6275, 6], [0x7a2f28, 5], [0xb3a88f, 6]];
const ROOF = [[0x3a3b3e, 32], [0x4b4c50, 14], [0x26272a, 12], [0x8a4634, 18], [0x74392b, 8], [0x5a4a40, 8], [0x6a6d70, 6]];
const pick = (t, h) => { let s = 0; for (const q of t) s += q[1]; let k = h * s; for (const q of t) { k -= q[1]; if (k <= 0) return q[0]; } return t[0][0]; };
const lin = c => { c /= 255; return Math.round((c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4) * 255); };
const rgb = c => [lin(c >> 16), lin(c >> 8 & 255), lin(c & 255)];
export const KIND = { plain: 0, wood: 1, plaster: 2, office: 3, metal: 4, tile: 5, flat: 6, garage: 7 };
// type hus ut fra størrelse, høyde og (når kartet har det) bruk. cls = arealklasse på stedet (3 = jorde, 7 = industri)
function styleOf(b, A, h, cls, urban) {
  const k = i => hash(b.id, i), t = b.t || 'yes';
  if (urban > 0.6 && A > 130 && !/church|chapel|garage|shed/.test(t)) return k(12) < (h > 13 ? 0.36 : 0.22) ? { kind: KIND.office, wall: pick(PLASTER, k(10)), roof: 0x4c4e52, trim: 0x4c4e52 } : { kind: KIND.plaster, wall: pick(PLASTER, k(10)), roof: pick(ROOF, k(11)), trim: 0xd8d5cc };
  if (/church|chapel/.test(t)) return { kind: KIND.plain, wall: 0xefece4, roof: 0x33353a, trim: 0xefece4 };
  if (/garage|shed|carport/.test(t) || (A < 48 && h < 5.5)) return { kind: KIND.garage, wall: pick(WOOD, k(10)), roof: pick(ROOF, k(11)), trim: 0xe9e7e0 };
  if (/barn|farm_aux|cowshed|stable/.test(t) || (cls === 3 && A > 170 && h < 14)) return { kind: KIND.metal, wall: k(10) < 0.72 ? 0x8a2f24 : 0xe3dfd2, roof: k(11) < 0.5 ? 0x5d6063 : 0x7b4434, trim: 0xe9e7e0 };
  if (/industrial|warehouse|hangar/.test(t) || (cls === 7 && A > 350) || (A > 1600 && h < 13)) return { kind: k(12) < 0.72 ? KIND.metal : KIND.office, wall: pick(METAL, k(10)), roof: 0x55585c, trim: 0x55585c };
  if (/office|commercial|retail|civic|public|hospital|university/.test(t) || (h > 14 && A > 500 && k(12) < 0.55)) return { kind: KIND.office, wall: pick(k(13) < 0.5 ? METAL : PLASTER, k(10)), roof: 0x4c4e52, trim: 0x4c4e52 };
  if (/apartments|school|kindergarten|hotel/.test(t) || A > 420 || h > 10.5 || (urban > 0.45 && A > 150 && k(12) < 0.7)) return { kind: KIND.plaster, wall: pick(PLASTER, k(10)), roof: pick(ROOF, k(11)), trim: 0xd8d5cc };
  const wall = pick(WOOD, k(10)); return { kind: KIND.wood, wall, roof: pick(ROOF, k(11)), trim: wall === 0xe9e6dc || wall === 0xf1efe9 ? (k(14) < 0.2 ? 0x3a3d40 : 0xf4f2ec) : 0xf0eee6 };
}

// ------------------------------------------------------------------ trekanter
class Out {
  constructor() { this.pos = []; this.nor = []; this.col = []; this.w = []; }
  tri(a, b, c, col, kind, wa, wb, wc) {                      // punkter i kartkoordinater (x, y, z opp)
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const L = Math.hypot(nx, ny, nz); if (L < 1e-7) return; nx /= L; ny /= L; nz /= L;
    for (const [p, w] of [[a, wa], [b, wb], [c, wc]]) { this.pos.push(p[0], p[2], -p[1]); this.nor.push(nx * 127, nz * 127, -ny * 127, 0); this.col.push(col[0], col[1], col[2], kind * 20); this.w.push(w[0], w[1], w[2], w[3]); }
  }
  quad(a, b, c, d, col, kind = 0, wa = Z4, wb = Z4, wc = Z4, wd = Z4) { this.tri(a, b, c, col, kind, wa, wb, wc); this.tri(a, c, d, col, kind, wa, wc, wd); }
  box(cx, cy, z0, z1, c, s, hu, hv, col) {
    const q = [[-hu, -hv], [hu, -hv], [hu, hv], [-hu, hv]].map(([u, v]) => [cx + u * c - v * s, cy + u * s + v * c]);
    for (let i = 0; i < 4; i++) { const a = q[i], b = q[(i + 1) % 4]; this.quad([a[0], a[1], z0], [b[0], b[1], z0], [b[0], b[1], z1], [a[0], a[1], z1], col); }
    this.quad([...q[0], z1], [...q[1], z1], [...q[2], z1], [...q[3], z1], col);
  }
  done() { return { n: this.pos.length / 3, pos: new Float32Array(this.pos), nor: new Int8Array(this.nor), col: new Uint8Array(this.col), w: new Float32Array(this.w) }; }
}
const Z4 = [0, 0, 0, 0];
const segDist = (x, y, a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1], t = clamp(((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy + EPS), 0, 1); return Math.hypot(x - a[0] - dx * t, y - a[1] - dy * t); };
function clipHalf(poly, f) {                                 // behold siden der f(p) >= 0
  const out = []; for (let i = 0; i < poly.length; i++) { const a = poly[i], b = poly[(i + 1) % poly.length], fa = f(a), fb = f(b); if (fa >= 0) out.push(a); if ((fa > 0 && fb < 0) || (fa < 0 && fb > 0)) { const t = fa / (fa - fb); out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); } } return out;
}
// triangulate(poly) → [[i,j,k]…] (THREE.ShapeUtils)
export function houseGeo(b, { cls = 0, urban = 0, triangulate }) {
  const o = new Out(), A = Math.abs(area2(b.p)), parts = b.r || (b.r = roofParts(b, null)), hTot = b.top - b.zt;
  const st = styleOf(b, A, hTot, cls, urban), wall = rgb(st.wall), roof = rgb(st.roof), trim = rgb(st.trim), z0 = b.zb - 1.5, base = b.zt + 0.05;
  // lengste yttervegg får døra (garasje: korteste ordentlige vegg får porten)
  let doorKey = '', doorL = st.kind === KIND.garage ? Infinity : 0;
  const outer = (a, c) => { const mx = (a[0] + c[0]) / 2, my = (a[1] + c[1]) / 2; for (let i = 0; i < b.p.length; i++) if (segDist(mx, my, b.p[i], b.p[(i + 1) % b.p.length]) < 0.12) return true; return false; };
  for (let pi = 0; pi < parts.length; pi++) for (let i = 0; i < parts[pi].p.length; i++) { const a = parts[pi].p[i], c = parts[pi].p[(i + 1) % parts[pi].p.length], L = Math.hypot(c[0] - a[0], c[1] - a[1]); if (!outer(a, c)) continue; if (st.kind === KIND.garage ? L > 2.6 && L < doorL - 0.05 : L > doorL) { doorL = L; doorKey = pi + ',' + i; } }
  parts.forEach((q, pi) => {
    const V = p => -(p[0] - q.x) * q.s + (p[1] - q.y) * q.c, U = p => (p[0] - q.x) * q.c + (p[1] - q.y) * q.s;
    const Zr = q.t === 'g' ? p => q.top - q.k * Math.abs(V(p)) : q.t === 's' ? p => q.top - q.k * (q.hv - V(p)) : () => q.top;
    const eave = q.t === 'g' ? q.top - q.k * q.hv : q.t === 's' ? q.top - 2 * q.k * q.hv : q.top, eh = Math.max(2, eave - base);
    const n = q.p.length;
    for (let i = 0; i < n; i++) {                             // vegger, delt der mønet krysser
      const a = q.p[i], c = q.p[(i + 1) % n], L = Math.hypot(c[0] - a[0], c[1] - a[1]); if (L < 0.05) continue;
      const seq = [a]; if (q.t === 'g') { const va = V(a), vc = V(c); if (va * vc < -0.01) { const t = va / (va - vc); seq.push([a[0] + (c[0] - a[0]) * t, a[1] + (c[1] - a[1]) * t]); } } seq.push(c);
      const out = outer(a, c), attic = seq.length === 3 && q.k * q.hv > 1.9 ? 2 : 0, door = doorKey === pi + ',' + i ? 1 : 0;
      const kind = out ? st.kind : KIND.plain, w3 = Math.floor(eh * 10) + (attic + door + 0.05 + 0.9 * hash(b.id, 20 + i + pi * 7)) / 4;
      let u = 0;
      for (let k = 0; k + 1 < seq.length; k++) {
        const s = seq[k], e = seq[k + 1], u2 = u + Math.hypot(e[0] - s[0], e[1] - s[1]), zs = Zr(s), ze = Zr(e);
        o.quad([s[0], s[1], z0], [e[0], e[1], z0], [e[0], e[1], ze], [s[0], s[1], zs], wall, kind, [u, z0 - base, L, w3], [u2, z0 - base, L, w3], [u2, ze - base, L, w3], [u, zs - base, L, w3]);
        u = u2;
      }
    }
    const P = (u, v, z) => [q.x + u * q.c - v * q.s, q.y + u * q.s + v * q.c, z];
    if (q.t === 'f') {
      for (const t of triangulate(q.p)) { const [a, c, d] = t.map(i => [...q.p[i], q.top]), f = p => [p[0], p[1], 0, 0]; o.tri(a, c, d, roof, KIND.flat, f(a), f(c), f(d)); }
      if (A > 300 && hTot > 5) for (let k = 0; k < Math.min(5, A / 350); k++) { const u = (hash(b.id, 40 + k) - 0.5) * q.hu * 1.2, v = (hash(b.id, 50 + k) - 0.5) * q.hv * 1.2, c0 = P(u, v, 0); if (inside(c0, q.p)) o.box(c0[0], c0[1], q.top, q.top + 0.8 + hash(b.id, 60 + k) * 1.6, q.c, q.s, 0.8 + hash(b.id, 70 + k) * 1.6, 0.8 + hash(b.id, 80 + k), rgb(0x8f9396)); }
      return;
    }
    const slabs = q.t === 'g' ? [1, -1] : [0], T = 0.16, cosr = Math.sqrt(1 + q.k * q.k);
    if (q.q > 0.84) {                                          // vanlig hus: takplater med utstikk, vindski og takrenne
      const ou = st.kind === KIND.garage ? 0.2 : 0.4, ov = st.kind === KIND.garage ? 0.25 : 0.5, U1 = q.hu + ou;
      for (const sg of slabs) {
        const v0 = sg ? 0 : q.hv + 0.25, v1 = sg ? sg * (q.hv + ov) : -(q.hv + ov), z = v => (q.t === 'g' ? q.top - q.k * Math.abs(v) : q.top - q.k * (q.hv - v)), tex = (u, v) => [u, Math.abs(v - v0) * cosr, 0, 0];
        const a = P(-U1, v0, z(v0) + T), c = P(U1, v0, z(v0) + T), d = P(U1, v1, z(v1) + T), e = P(-U1, v1, z(v1) + T), dn = p => [p[0], p[1], p[2] - T - 0.03];
        const flip = sg > 0, Q = (p1, p2, p3, p4, col, kind, w1, w2, w3, w4) => flip ? o.quad(p1, p2, p3, p4, col, kind, w1, w2, w3, w4) : o.quad(p4, p3, p2, p1, col, kind, w4, w3, w2, w1);
        Q(a, c, d, e, roof, KIND.tile, tex(-U1, v0), tex(U1, v0), tex(U1, v1), tex(-U1, v1));
        Q(dn(e), dn(d), dn(c), dn(a), trim, 0);                // underside
        Q(e, d, dn(d), dn(e), trim, 0); Q(dn(a), a, e, dn(e), trim, 0); Q(c, dn(c), dn(d), d, trim, 0);
        if (!sg) Q(dn(a), dn(c), c, a, trim, 0);
      }
      if (q.t === 'g' && st.kind === KIND.wood && q.hu * q.hv > 11 && hash(b.id, 30) < 0.75 && pi === 0) { const c0 = P((hash(b.id, 31) - 0.5) * q.hu, 0.35, 0); o.box(c0[0], c0[1], q.top - 0.8, q.top + 0.75, q.c, q.s, 0.32, 0.32, rgb(hash(b.id, 32) < 0.5 ? 0x8a4634 : 0x3d3e41)); }
    } else for (const sg of slabs) {                           // skjeve omriss: taket følger veggene
      const pl = sg ? clipHalf(q.p, p => sg * V(p)) : q.p; if (pl.length < 3) continue;
      for (const t of triangulate(pl)) { const v = t.map(i => [...pl[i], Zr(pl[i]) + 0.06]), w = v.map(p => [U(p), Math.abs(V(p)) * cosr, 0, 0]); o.tri(v[0], v[1], v[2], roof, KIND.tile, w[0], w[1], w[2]); }
    }
  });
  return o.done();
}
function inside(c, p) { let r = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) if ((p[i][1] > c[1]) !== (p[j][1] > c[1]) && c[0] < (p[j][0] - p[i][0]) * (c[1] - p[i][1]) / (p[j][1] - p[i][1]) + p[i][0]) r = !r; return r; }
