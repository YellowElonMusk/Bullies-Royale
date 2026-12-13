// Bullies Royale — turns layout parts (box / slant / prism / twist / sphere) into merged vertex buffers.
// Pure JS (typed arrays only) so it can be profiled from Node; city.js wraps the result in BufferGeometry.
//
// Vertex layout (all Float32):
//   position(3) normal(3)
//   uv(2)     facade metres: u = distance along the face from its left edge (seen from outside),
//             v = world height (window floors line up across setbacks); roofs: world x,z
//   aInfo(4)  seed, style, lit ratio (or animation id for trims), kind
//   aCol(3)   albedo (walls/roofs) or HDR emissive colour (trims, floodlights, beacons)
//   aFace(2)  face width (m) — lets the shader centre the window grid — and the part's top height
import { KIND } from './layout.js';

const STRIDE = { position: 3, normal: 3, uv: 2, aInfo: 4, aCol: 3, aFace: 2 };

class Buf {
  constructor(n) { this.a = new Float32Array(n); this.n = 0; }
  push(...v) {
    if (this.n + v.length > this.a.length) { const b = new Float32Array(Math.max(this.a.length * 2, this.n + v.length)); b.set(this.a); this.a = b; }
    for (let i = 0; i < v.length; i++) this.a[this.n++] = v[i];
  }
  out() { return this.a.subarray(0, this.n); }
}

export class GeoBuilder {
  constructor() {
    this.b = {};
    for (const k in STRIDE) this.b[k] = new Buf(4096 * STRIDE[k]);
    this.idx = new Buf(8192);
    this.v = 0;
  }
  get vertexCount() { return this.v; }
  get triangleCount() { return this.idx.n / 3; }

  vert(x, y, z, nx, ny, nz, u, v, p, fw, top) {
    const b = this.b;
    b.position.push(x, y, z); b.normal.push(nx, ny, nz); b.uv.push(u, v);
    b.aInfo.push(p.seed, p.s, p.lit, p.k); b.aCol.push(p.col[0], p.col[1], p.col[2]); b.aFace.push(fw, top);
    return this.v++;
  }
  tri(a, b, c) { this.idx.push(a, b, c); }

  // General quad BL, BR, TR, TL (counter-clockwise seen from outside). Flat normal unless n0/n1 given
  // (per-row normals for smooth twisted faces). Facade uv: u from 0 at the left edge.
  quad(BL, BR, TR, TL, p, opt = {}) {
    let n0 = opt.n0, n1 = opt.n1;
    if (!n0) {
      const e1 = [BR[0] - BL[0], BR[1] - BL[1], BR[2] - BL[2]], e2 = [TL[0] - BL[0], TL[1] - BL[1], TL[2] - BL[2]];
      let nx = e1[1] * e2[2] - e1[2] * e2[1], ny = e1[2] * e2[0] - e1[0] * e2[2], nz = e1[0] * e2[1] - e1[1] * e2[0];
      const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
      n0 = n1 = [nx, ny, nz];
    }
    const wb = Math.hypot(BR[0] - BL[0], BR[2] - BL[2]), wt = Math.hypot(TR[0] - TL[0], TR[2] - TL[2]);
    const local = p.k === KIND.FLOOD; // floodlit crowns use local height (uplight gradient)
    const y0 = opt.yBase ?? Math.min(BL[1], BR[1]);
    const vy = (y) => (local ? y - y0 : y);
    const top = opt.top ?? p.y1 ?? Math.max(TL[1], TR[1]);
    const ub = opt.u0 ?? 0;
    const a = this.vert(BL[0], BL[1], BL[2], n0[0], n0[1], n0[2], ub, vy(BL[1]), p, wb, top);
    const b = this.vert(BR[0], BR[1], BR[2], n0[0], n0[1], n0[2], ub + wb, vy(BR[1]), p, wb, top);
    const c = this.vert(TR[0], TR[1], TR[2], n1[0], n1[1], n1[2], ub + wt, vy(TR[1]), p, wt, top);
    const d = this.vert(TL[0], TL[1], TL[2], n1[0], n1[1], n1[2], ub, vy(TL[1]), p, wt, top);
    this.tri(a, b, c); this.tri(a, c, d);
  }

  // Horizontal roof polygon (convex, CCW seen from above), uv = world xz, flat +y normal (or given).
  roof(pts, p, n = [0, 1, 0]) {
    const top = p.y1 ?? pts[0][1];
    const rp = { ...p, k: p.k === KIND.WALL ? KIND.ROOF : p.k };
    const i0 = this.vert(pts[0][0], pts[0][1], pts[0][2], n[0], n[1], n[2], pts[0][0], pts[0][2], rp, 0, top);
    let prev = this.vert(pts[1][0], pts[1][1], pts[1][2], n[0], n[1], n[2], pts[1][0], pts[1][2], rp, 0, top);
    for (let i = 2; i < pts.length; i++) {
      const cur = this.vert(pts[i][0], pts[i][1], pts[i][2], n[0], n[1], n[2], pts[i][0], pts[i][2], rp, 0, top);
      this.tri(i0, prev, cur);
      prev = cur;
    }
  }

  part(p) {
    switch (p.t) {
      case 'box': return this.box(p);
      case 'slant': return this.slant(p);
      case 'prism': return this.prism(p);
      case 'twist': return this.twist(p);
      case 'sphere': return this.sphere(p);
      default: return undefined;
    }
  }

  box(p) {
    const { x0, x1, y0, y1, z0, z1 } = p;
    this.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], p); // +z
    this.quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], p); // -z
    this.quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], p); // +x
    this.quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], p); // -x
    if (p.cap !== false) this.roof([[x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]], p);
    // underside (lamp heads, bridge under-lights, cantilevers seen from the street)
    if (p.bottom) this.roof([[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], { ...p, y1: p.y1 }, [0, -1, 0]);
  }

  // box whose roof slopes down by `drop` along x or z (Citigroup-like wedge tops)
  slant(p) {
    const { x0, x1, y0, y1, z0, z1, drop } = p;
    const lo = y1 - drop;
    const hy = (x, z) => {
      const t = p.axis === 'x' ? (x - x0) / (x1 - x0) : (z - z0) / (z1 - z0);
      return p.flip ? lo + (y1 - lo) * t : y1 - (y1 - lo) * t;
    };
    const q = (ax, az, bx, bz) => this.quad([ax, y0, az], [bx, y0, bz], [bx, hy(bx, bz), bz], [ax, hy(ax, az), az], p, { top: y1 });
    q(x0, z1, x1, z1); q(x1, z0, x0, z0); q(x1, z1, x1, z0); q(x0, z0, x0, z1);
    const pts = [[x0, hy(x0, z1), z1], [x1, hy(x1, z1), z1], [x1, hy(x1, z0), z0], [x0, hy(x0, z0), z0]];
    // sloped roof normal
    const e1 = [pts[1][0] - pts[0][0], pts[1][1] - pts[0][1], pts[1][2] - pts[0][2]], e2 = [pts[3][0] - pts[0][0], pts[3][1] - pts[0][1], pts[3][2] - pts[0][2]];
    let nx = e1[1] * e2[2] - e1[2] * e2[1], ny = e1[2] * e2[0] - e1[0] * e2[2], nz = e1[0] * e2[1] - e1[1] * e2[0];
    const l = Math.hypot(nx, ny, nz); nx /= l; ny /= l; nz /= l;
    if (ny < 0) { nx = -nx; ny = -ny; nz = -nz; }
    // the slope is glazed: FLOOD kind + a sloped normal = dark mirror with LED floor lines (facade.js)
    const rp = { ...p, k: KIND.FLOOD, col: [0.05, 0.11, 0.17], s: p.s };
    this.roof(pts, rp, [nx, ny, nz]);
  }

  prism(p) {
    const { cx, cz, r0, r1, y0, y1, sides, rot = 0 } = p;
    const ring = (r, y) => {
      const a = [];
      for (let i = 0; i < sides; i++) { const t = rot + (i / sides) * Math.PI * 2; a.push([cx + Math.sin(t) * r, y, cz + Math.cos(t) * r]); }
      return a;
    };
    const B = ring(r0, y0), T = ring(r1, y1);
    // (a cone has r1 = 0: its top edge is degenerate, the second triangle of each quad has zero area)
    for (let i = 0; i < sides; i++) { const j = (i + 1) % sides; this.quad(B[i], B[j], T[j], T[i], p); }
    if (p.cap && r1 > 0.01) {
      // fan (centre, v_i, v_i+1) is CCW seen from above for this vertex order
      const top = p.y1;
      const rp = { ...p, k: p.k === KIND.WALL ? KIND.ROOF : p.k };
      const c = this.vert(cx, y1, cz, 0, 1, 0, cx, cz, rp, 0, top);
      for (let i = 0; i < sides; i++) {
        const a = this.vert(T[i][0], y1, T[i][2], 0, 1, 0, T[i][0], T[i][2], rp, 0, top);
        const b = this.vert(T[(i + 1) % sides][0], y1, T[(i + 1) % sides][2], 0, 1, 0, T[(i + 1) % sides][0], T[(i + 1) % sides][2], rp, 0, top);
        this.tri(c, a, b);
      }
    }
  }

  // Twisting square tower: side s, rotation rot0 -> rot1 over [y0, y1], top scaled by s2 (only on the
  // last ring if segs is small — used for tapering crowns). Smooth per-row normals; neon corner ribbons.
  twist(p) {
    const { cx, cz, s, y0, y1, rot0, rot1, segs } = p;
    const s2 = p.s2 ?? 1;
    const half = Math.SQRT1_2 * s;
    const sc = (k) => (segs <= 6 ? 1 + (s2 - 1) * (k / segs) : 1);
    const corner = (k, j) => {
      const t = rot0 + (rot1 - rot0) * (k / segs) + Math.PI / 4 + j * (Math.PI / 2);
      const r = half * sc(k);
      return [cx + Math.sin(t) * r, y0 + (y1 - y0) * (k / segs), cz + Math.cos(t) * r];
    };
    const faceN = (k, j) => {
      const t = rot0 + (rot1 - rot0) * (k / segs) + Math.PI / 2 + j * (Math.PI / 2);
      return [Math.sin(t), 0, Math.cos(t)];
    };
    for (let k = 0; k < segs; k++) {
      for (let j = 0; j < 4; j++) {
        const BL = corner(k, j), BR = corner(k, j + 1), TL = corner(k + 1, j), TR = corner(k + 1, j + 1);
        this.quad(BL, BR, TR, TL, p, { n0: faceN(k, j), n1: faceN(k + 1, j), top: y1 });
      }
    }
    // flat cap
    const T = [0, 1, 2, 3].map((j) => corner(segs, j));
    this.roof([T[0], T[3], T[2], T[1]].reverse(), { ...p, y1 }, [0, 1, 0]);
    if (p.edge) {
      // corner ribbons: thin strips facing outward along each corner's bisector
      const ep = { seed: p.seed, s: 6, lit: 2, k: KIND.TRIM, col: p.edge };
      for (let j = 0; j < 4; j++) {
        for (let k = 0; k < segs; k++) {
          const a = corner(k, j), b = corner(k + 1, j);
          const ta = rot0 + (rot1 - rot0) * (k / segs) + Math.PI / 4 + j * (Math.PI / 2);
          const tb = rot0 + (rot1 - rot0) * ((k + 1) / segs) + Math.PI / 4 + j * (Math.PI / 2);
          const o = 0.35, w = 1.8; // ~3.6 m wide: still reads as a line from the far rooftop views
          const na = [Math.sin(ta), 0, Math.cos(ta)], nb = [Math.sin(tb), 0, Math.cos(tb)];
          const pa = [Math.cos(ta), 0, -Math.sin(ta)], pb = [Math.cos(tb), 0, -Math.sin(tb)]; // tangent around the ring
          const A0 = [a[0] + na[0] * o - pa[0] * w, a[1], a[2] + na[2] * o - pa[2] * w], A1 = [a[0] + na[0] * o + pa[0] * w, a[1], a[2] + na[2] * o + pa[2] * w];
          const B0 = [b[0] + nb[0] * o - pb[0] * w, b[1], b[2] + nb[2] * o - pb[2] * w], B1 = [b[0] + nb[0] * o + pb[0] * w, b[1], b[2] + nb[2] * o + pb[2] * w];
          this.quad(A0, A1, B1, B0, ep, { n0: na, n1: nb, top: y1 });
        }
      }
    }
  }

  sphere(p) {
    const { cx, cy, cz, r } = p;
    const ws = p.ws || 24, hs = p.hs || 16;
    const base = this.v;
    for (let i = 0; i <= hs; i++) {
      const th = (i / hs) * Math.PI; // 0 = top
      const y = Math.cos(th), rr = Math.sin(th);
      for (let j = 0; j <= ws; j++) {
        const ph = (j / ws) * Math.PI * 2;
        const nx = Math.sin(ph) * rr, nz = Math.cos(ph) * rr;
        // uv: metres around the equator, latitude in metres (arc length from the top)
        this.vert(cx + nx * r, cy + y * r, cz + nz * r, nx, y, nz, (j / ws) * Math.PI * 2 * r, cy + y * r, p, Math.PI * 2 * r, cy + r);
      }
    }
    for (let i = 0; i < hs; i++) for (let j = 0; j < ws; j++) {
      const a = base + i * (ws + 1) + j, b = a + ws + 1;
      // CCW seen from outside
      this.tri(a, b, a + 1); this.tri(a + 1, b, b + 1);
    }
  }

  arrays() {
    const o = {};
    for (const k in STRIDE) o[k] = { array: this.b[k].out(), itemSize: STRIDE[k] };
    const idx = this.idx.out();
    o.index = this.v > 65535 ? Uint32Array.from(idx) : Uint16Array.from(idx);
    return o;
  }
}
