// Bullies Royale — arena geometry helpers (owned by the Arena builder).
//
// Batch: accumulates many small primitives (each with a per-vertex colour and optional custom float
// attributes) and merges them into ONE indexed BufferGeometry, so a whole family of props (stone trim,
// steel, emissive strips...) costs a single draw call. Build-time only; nothing here runs per frame.
import * as THREE from 'three';

const _c = new THREE.Color();
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _s = new THREE.Vector3();
const _p = new THREE.Vector3();

export class Batch {
  // extra: { attrName: itemSize } custom attributes every part provides (default value 0)
  constructor(extra = {}) {
    this.extra = extra;
    this.parts = [];
  }

  // geo is consumed. color: hex | THREE.Color, scaled by `intensity` (HDR emissive colours > 1 are fine).
  add(geo, color = 0xffffff, intensity = 1, extra = null) {
    const g = geo.index ? geo : withTrivialIndex(geo);
    if (!g.attributes.normal) g.computeVertexNormals();
    const n = g.attributes.position.count;
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
    _c.set(color).multiplyScalar(intensity);
    const col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { col[i * 3] = _c.r; col[i * 3 + 1] = _c.g; col[i * 3 + 2] = _c.b; }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    for (const [name, size] of Object.entries(this.extra)) {
      if (g.attributes[name]) continue;
      const arr = new Float32Array(n * size);
      const v = extra && extra[name];
      if (v !== undefined) for (let i = 0; i < n; i++) for (let k = 0; k < size; k++) arr[i * size + k] = Array.isArray(v) ? v[k] : v;
      g.setAttribute(name, new THREE.BufferAttribute(arr, size));
    }
    this.parts.push(g);
    return g;
  }

  // Convenience: axis-aligned (optionally Y-rotated) box centred at x,y,z.
  box(w, h, d, x, y, z, color, intensity = 1, rotY = 0, extra = null) {
    const g = new THREE.BoxGeometry(w, h, d);
    if (rotY) g.rotateY(rotY);
    g.translate(x, y, z);
    return this.add(g, color, intensity, extra);
  }

  // Geometry placed with position / euler rotation / scale.
  place(geo, pos, rot = null, scale = null, color = 0xffffff, intensity = 1, extra = null) {
    _e.set(rot ? rot[0] : 0, rot ? rot[1] : 0, rot ? rot[2] : 0);
    _q.setFromEuler(_e);
    _s.set(scale ? scale[0] : 1, scale ? scale[1] : 1, scale ? scale[2] : 1);
    _p.set(pos[0], pos[1], pos[2]);
    _m.compose(_p, _q, _s);
    geo.applyMatrix4(_m);
    return this.add(geo, color, intensity, extra);
  }

  get empty() { return this.parts.length === 0; }

  build() {
    const parts = this.parts;
    const names = ['position', 'normal', 'uv', 'color', ...Object.keys(this.extra)];
    let vCount = 0, iCount = 0;
    for (const g of parts) { vCount += g.attributes.position.count; iCount += g.index.count; }
    const out = new THREE.BufferGeometry();
    for (const name of names) {
      const size = parts.length ? parts[0].attributes[name].itemSize : 3;
      const arr = new Float32Array(vCount * size);
      let off = 0;
      for (const g of parts) {
        const a = g.attributes[name];
        // interleaved / non-float sources are copied element-wise
        if (a.isInterleavedBufferAttribute || !(a.array instanceof Float32Array) || a.itemSize !== size) {
          for (let i = 0; i < a.count; i++) for (let k = 0; k < size; k++) arr[off + i * size + k] = k < a.itemSize ? a.getComponent(i, k) : 0;
        } else arr.set(a.array.subarray(0, a.count * size), off);
        off += a.count * size;
      }
      out.setAttribute(name, new THREE.BufferAttribute(arr, size));
    }
    const IndexArr = vCount > 65535 ? Uint32Array : Uint16Array;
    const idx = new IndexArr(iCount);
    let io = 0, vo = 0;
    for (const g of parts) {
      const src = g.index.array;
      for (let i = 0; i < g.index.count; i++) idx[io + i] = src[i] + vo;
      io += g.index.count; vo += g.attributes.position.count;
    }
    out.setIndex(new THREE.BufferAttribute(idx, 1));
    out.computeBoundingSphere();
    out.computeBoundingBox();
    for (const g of parts) g.dispose();
    this.parts = [];
    return out;
  }
}

function withTrivialIndex(g) {
  const n = g.attributes.position.count;
  const idx = n > 65535 ? new Uint32Array(n) : new Uint16Array(n);
  for (let i = 0; i < n; i++) idx[i] = i;
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  return g;
}

// Thin bar (box) from point a to point b with a square section `t`.
export function barBetween(a, b, t) {
  const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
  const len = Math.hypot(dx, dy, dz);
  const g = new THREE.BoxGeometry(t, len, t);
  const dir = new THREE.Vector3(dx, dy, dz).normalize();
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
  g.applyQuaternion(q);
  g.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
  return g;
}

// Open cylinder (tube segment) from a to b, radius r, `seg` sides (cheap lattice members).
export function rodBetween(a, b, r, seg = 6, capped = false) {
  const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
  const len = Math.hypot(dx, dy, dz);
  const g = new THREE.CylinderGeometry(r, r, len, seg, 1, !capped);
  const dir = new THREE.Vector3(dx, dy, dz).normalize();
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir));
  g.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
  return g;
}

// Box truss (4 chords + zig-zag diagonals on each face) between a and b. Adds to batch `B`.
export function addTruss(B, a, b, size, color, chordR = 0.03, diagR = 0.016, step = 0.5) {
  const A = new THREE.Vector3(...a), Bv = new THREE.Vector3(...b);
  const dir = Bv.clone().sub(A);
  const len = dir.length();
  dir.normalize();
  const up = Math.abs(dir.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
  const s1 = new THREE.Vector3().crossVectors(dir, up).normalize();
  const s2 = new THREE.Vector3().crossVectors(dir, s1).normalize();
  const h = size / 2;
  const corners = [[1, 1], [-1, 1], [-1, -1], [1, -1]].map(([u, v]) => s1.clone().multiplyScalar(u * h).add(s2.clone().multiplyScalar(v * h)));
  const P = (c, s) => A.clone().addScaledVector(dir, s).add(c).toArray();
  for (const c of corners) B.add(rodBetween(P(c, 0), P(c, len), chordR, 6), color);
  const n = Math.max(1, Math.round(len / step));
  const ds = len / n;
  for (let f = 0; f < 4; f++) {
    const c0 = corners[f], c1 = corners[(f + 1) % 4];
    for (let i = 0; i < n; i++) {
      const s0 = i * ds, s1v = (i + 1) * ds;
      const from = i % 2 === 0 ? c0 : c1, to = i % 2 === 0 ? c1 : c0;
      B.add(rodBetween(P(from, s0), P(to, s1v), diagR, 4), color);
    }
  }
}

// Closed polygon outline (array of [x,z]) extruded vertically from y0 to y1. Flat normals, side + caps.
export function prism(outline, y0, y1, caps = true) {
  const shape = new THREE.Shape(outline.map(([x, z]) => new THREE.Vector2(x, -z)));
  const g = new THREE.ExtrudeGeometry(shape, { depth: y1 - y0, bevelEnabled: false, steps: 1 });
  g.rotateX(-Math.PI / 2);
  g.translate(0, y0, 0);
  if (!caps) {
    // drop cap triangles (normal.y != 0) — keeps only the walls
    const pos = g.attributes.position, nor = g.attributes.normal;
    const keep = [];
    for (let i = 0; i < pos.count; i += 3) if (Math.abs(nor.getY(i)) < 0.5) keep.push(i);
    const out = new THREE.BufferGeometry();
    const P = new Float32Array(keep.length * 9), N = new Float32Array(keep.length * 9);
    keep.forEach((i, k) => { for (let j = 0; j < 3; j++) for (let c = 0; c < 3; c++) { P[k * 9 + j * 3 + c] = pos.getComponent(i + j, c); N[k * 9 + j * 3 + c] = nor.getComponent(i + j, c); } });
    out.setAttribute('position', new THREE.BufferAttribute(P, 3));
    out.setAttribute('normal', new THREE.BufferAttribute(N, 3));
    g.dispose();
    return out;
  }
  return g;
}

// Art-deco notched square plan: half extents hx/hz with each corner stepped in `notches` times by `nd`.
export function notchedPlan(hx, hz, notches = 1, nd = 2) {
  // build one quadrant (x>0, z>0) from the +X axis to the +Z axis, then mirror
  const q = [];
  q.push([hx, 0]);
  let x = hx, z = hz - notches * nd;
  q.push([x, z]);
  for (let i = 0; i < notches; i++) { x -= nd; q.push([x, z]); z += nd; q.push([x, z]); }
  q.push([0, hz]);
  const pts = [];
  const quad = (sx, sz, rev) => { const a = q.map(([px, pz]) => [px * sx, pz * sz]); return rev ? a.reverse() : a; };
  // counter-clockwise in (x, z): +X+Z, -X+Z, -X-Z, +X-Z
  const parts = [quad(1, 1, false), quad(-1, 1, true), quad(-1, -1, false), quad(1, -1, true)];
  for (const part of parts) for (const p of part) {
    const last = pts[pts.length - 1];
    if (!last || Math.abs(last[0] - p[0]) > 1e-6 || Math.abs(last[1] - p[1]) > 1e-6) pts.push(p);
  }
  const f = pts[0], l = pts[pts.length - 1];
  if (Math.abs(f[0] - l[0]) < 1e-6 && Math.abs(f[1] - l[1]) < 1e-6) pts.pop();
  return pts;
}

// Set a vertex-colour-style float attribute for all vertices of a geometry (used before Batch.add).
export function setAttr(g, name, value, size = 1) {
  const n = g.attributes.position.count;
  const arr = new Float32Array(n * size);
  for (let i = 0; i < n; i++) for (let k = 0; k < size; k++) arr[i * size + k] = Array.isArray(value) ? value[k] : value;
  g.setAttribute(name, new THREE.BufferAttribute(arr, size));
  return g;
}
