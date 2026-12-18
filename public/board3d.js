/* Real 3D board: WebGL with no libraries. The piece models are built here from outlines
 * (turned on a lathe like real chess pieces; the knight is cut from a side silhouette).
 * World units: one square = 1. Square i sits at x = file - 3.5, z = 3.5 - rank. Up is +y.
 */
(function () {
  'use strict';

  // ---------- small matrix helpers (column-major, as WebGL expects) ----------
  function persp(fovy, aspect, n, f) {
    const t = 1 / Math.tan(fovy / 2), o = new Float32Array(16);
    o[0] = t / aspect; o[5] = t; o[10] = (f + n) / (n - f); o[11] = -1; o[14] = 2 * f * n / (n - f);
    return o;
  }
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const norm = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
  function lookAt(e, c, u) {
    const z = norm(sub(e, c)), x = norm(cross(u, z)), y = cross(z, x);
    return new Float32Array([x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -dot(x, e), -dot(y, e), -dot(z, e), 1]);
  }
  function mul(a, b) {
    const o = new Float32Array(16);
    for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) {
      let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k];
      o[c * 4 + r] = s;
    }
    return o;
  }
  function invert(m) {
    const a00 = m[0], a01 = m[1], a02 = m[2], a03 = m[3], a10 = m[4], a11 = m[5], a12 = m[6], a13 = m[7],
      a20 = m[8], a21 = m[9], a22 = m[10], a23 = m[11], a30 = m[12], a31 = m[13], a32 = m[14], a33 = m[15];
    const b00 = a00 * a11 - a01 * a10, b01 = a00 * a12 - a02 * a10, b02 = a00 * a13 - a03 * a10, b03 = a01 * a12 - a02 * a11,
      b04 = a01 * a13 - a03 * a11, b05 = a02 * a13 - a03 * a12, b06 = a20 * a31 - a21 * a30, b07 = a20 * a32 - a22 * a30,
      b08 = a20 * a33 - a23 * a30, b09 = a21 * a32 - a22 * a31, b10 = a21 * a33 - a23 * a31, b11 = a22 * a33 - a23 * a32;
    let det = b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06;
    if (!det) return null;
    det = 1 / det;
    return new Float32Array([
      (a11 * b11 - a12 * b10 + a13 * b09) * det, (a02 * b10 - a01 * b11 - a03 * b09) * det, (a31 * b05 - a32 * b04 + a33 * b03) * det, (a22 * b04 - a21 * b05 - a23 * b03) * det,
      (a12 * b08 - a10 * b11 - a13 * b07) * det, (a00 * b11 - a02 * b08 + a03 * b07) * det, (a32 * b02 - a30 * b05 - a33 * b01) * det, (a20 * b05 - a22 * b02 + a23 * b01) * det,
      (a10 * b10 - a11 * b08 + a13 * b06) * det, (a01 * b08 - a00 * b10 - a03 * b06) * det, (a30 * b04 - a31 * b02 + a33 * b00) * det, (a21 * b02 - a20 * b04 - a23 * b00) * det,
      (a11 * b07 - a10 * b09 - a12 * b06) * det, (a00 * b09 - a01 * b07 + a02 * b06) * det, (a31 * b01 - a30 * b03 - a32 * b00) * det, (a20 * b03 - a21 * b01 + a22 * b00) * det]);
  }
  function modelMat(x, y, z, rotY, sx, sy, sz) {
    const c = Math.cos(rotY || 0), s = Math.sin(rotY || 0);
    sx = sx == null ? 1 : sx; sy = sy == null ? 1 : sy; sz = sz == null ? 1 : sz;
    return new Float32Array([c * sx, 0, -s * sx, 0, 0, sy, 0, 0, s * sz, 0, c * sz, 0, x, y, z, 1]);
  }

  // ---------- model building: each vertex is position(3) + normal(3) ----------
  function tri(g, a, b, c, na, nb, nc) { g.push(a[0], a[1], a[2], na[0], na[1], na[2], b[0], b[1], b[2], nb[0], nb[1], nb[2], c[0], c[1], c[2], nc[0], nc[1], nc[2]); }
  function quad(g, a, b, c, d, na, nb, nc, nd) { tri(g, a, b, c, na, nb, nc); tri(g, a, c, d, na, nc, nd); }

  /** Spin an outline of [radius, height] points around the vertical axis. Repeat a point to make a sharp edge. */
  function lathe(g, pts, ox, oy, oz, segs, arc) {
    ox = ox || 0; oy = oy || 0; oz = oz || 0; segs = segs || 28;
    const A0 = arc ? arc[0] : 0, AS = (arc ? arc[1] - arc[0] : Math.PI * 2);       // arc: sweep only part of the way round (front is +z, angle pi/2)
    const n = pts.length, sn = [];
    for (let k = 0; k < n - 1; k++) {
      const dr = pts[k + 1][0] - pts[k][0], dy = pts[k + 1][1] - pts[k][1], l = Math.hypot(dr, dy);
      sn.push(l < 1e-6 ? null : [dy / l, -dr / l]);
    }
    const blend = (a, b) => { if (!b) return a; const x = a[0] + b[0], y = a[1] + b[1], l = Math.hypot(x, y) || 1; return [x / l, y / l]; };
    for (let k = 0; k < n - 1; k++) {
      if (!sn[k]) continue;
      const n0 = blend(sn[k], k > 0 ? sn[k - 1] : null), n1 = blend(sn[k], k < n - 2 ? sn[k + 1] : null);
      const [r0, y0] = pts[k], [r1, y1] = pts[k + 1];
      for (let j = 0; j < segs; j++) {
        const a0 = A0 + j / segs * AS, a1 = A0 + (j + 1) / segs * AS;
        const c0 = Math.cos(a0), s0 = Math.sin(a0), c1 = Math.cos(a1), s1 = Math.sin(a1);
        quad(g,
          [ox + r0 * c0, oy + y0, oz + r0 * s0], [ox + r1 * c0, oy + y1, oz + r1 * s0], [ox + r1 * c1, oy + y1, oz + r1 * s1], [ox + r0 * c1, oy + y0, oz + r0 * s1],
          [n0[0] * c0, n0[1], n0[0] * s0], [n1[0] * c0, n1[1], n1[0] * s0], [n1[0] * c1, n1[1], n1[0] * s1], [n0[0] * c1, n0[1], n0[0] * s1]);
      }
    }
  }
  function sphere(g, x, y, z, rad, segs) {
    const pts = [];
    for (let i = 0; i <= 10; i++) { const a = -Math.PI / 2 + i / 10 * Math.PI; pts.push([Math.cos(a) * rad, Math.sin(a) * rad]); }
    lathe(g, pts, x, y, z, segs || 14);
  }
  function box(g, cx, cy, cz, sx, sy, sz, rotY) {
    const c = Math.cos(rotY || 0), s = Math.sin(rotY || 0);
    const P = (x, y, z) => [cx + x * c + z * s, cy + y, cz - x * s + z * c], Nn = (x, y, z) => [x * c + z * s, y, -x * s + z * c];
    const hx = sx / 2, hy = sy / 2, hz = sz / 2;
    const faces = [[[1, 0, 0], [hx, -hy, -hz], [hx, hy, -hz], [hx, hy, hz], [hx, -hy, hz]], [[-1, 0, 0], [-hx, -hy, hz], [-hx, hy, hz], [-hx, hy, -hz], [-hx, -hy, -hz]],
      [[0, 1, 0], [-hx, hy, -hz], [-hx, hy, hz], [hx, hy, hz], [hx, hy, -hz]], [[0, -1, 0], [-hx, -hy, hz], [-hx, -hy, -hz], [hx, -hy, -hz], [hx, -hy, hz]],
      [[0, 0, 1], [-hx, -hy, hz], [hx, -hy, hz], [hx, hy, hz], [-hx, hy, hz]], [[0, 0, -1], [hx, -hy, -hz], [-hx, -hy, -hz], [-hx, hy, -hz], [hx, hy, -hz]]];
    for (const f of faces) { const nn = Nn(...f[0]); quad(g, P(...f[1]), P(...f[2]), P(...f[3]), P(...f[4]), nn, nn, nn, nn); }
  }
  /** Ear-clipping triangulation of a simple polygon given as [[a,b],...]. Returns index triples. */
  function triangulate(p) {
    let area = 0; const n = p.length;
    for (let i = 0; i < n; i++) { const q = p[(i + 1) % n]; area += p[i][0] * q[1] - q[0] * p[i][1]; }
    const idx = []; for (let i = 0; i < n; i++) idx.push(area > 0 ? i : n - 1 - i);
    const out = [], cr = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    let guard = 0;
    while (idx.length > 3 && guard++ < 5000) {
      let clipped = false;
      for (let i = 0; i < idx.length; i++) {
        const ia = idx[(i + idx.length - 1) % idx.length], ib = idx[i], ic = idx[(i + 1) % idx.length];
        const a = p[ia], b = p[ib], c = p[ic];
        if (cr(a, b, c) <= 1e-9) continue;
        let inside = false;
        for (const j of idx) {
          if (j === ia || j === ib || j === ic) continue;
          const q = p[j];
          if (cr(a, b, q) >= 0 && cr(b, c, q) >= 0 && cr(c, a, q) >= 0) { inside = true; break; }
        }
        if (inside) continue;
        out.push([ia, ib, ic]); idx.splice(i, 1); clipped = true; break;
      }
      if (!clipped) break;
    }
    if (idx.length === 3) out.push([idx[0], idx[1], idx[2]]);
    return out;
  }
  /** Cut a shape from a side outline of [forward, height] points and give it thickness, with softened edges. */
  function extrude(g, P, half, chamfer) {
    const n = P.length;
    let area = 0;
    for (let i = 0; i < n; i++) { const q = P[(i + 1) % n]; area += P[i][0] * q[1] - q[0] * P[i][1]; }
    const sgn = area > 0 ? 1 : -1, en = [];
    for (let i = 0; i < n; i++) { const a = P[i], b = P[(i + 1) % n], dz = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dz, dy) || 1; en.push([sgn * dy / l, -sgn * dz / l]); }
    const vn = [], Q = [];
    for (let i = 0; i < n; i++) {
      const a = en[(i + n - 1) % n], b = en[i]; let x = a[0] + b[0], y = a[1] + b[1]; const l = Math.hypot(x, y) || 1; x /= l; y /= l;
      vn.push([x, y]); Q.push([P[i][0] - x * chamfer, P[i][1] - y * chamfer]);
    }
    const w = half - chamfer;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, e = en[i];
      const smooth = (v) => (v[0] * e[0] + v[1] * e[1] > 0.8 ? v : e);       // keep sharp corners sharp
      const ni = smooth(vn[i]), nj = smooth(vn[j]);
      quad(g, [-w, P[i][1], P[i][0]], [w, P[i][1], P[i][0]], [w, P[j][1], P[j][0]], [-w, P[j][1], P[j][0]],
        [0, ni[1], ni[0]], [0, ni[1], ni[0]], [0, nj[1], nj[0]], [0, nj[1], nj[0]]);
      for (const s of [-1, 1]) {
        const nc = norm([s * 0.7, e[1] * 0.7, e[0] * 0.7]);
        quad(g, [s * w, P[i][1], P[i][0]], [s * half, Q[i][1], Q[i][0]], [s * half, Q[j][1], Q[j][0]], [s * w, P[j][1], P[j][0]], nc, nc, nc, nc);
      }
    }
    for (const t of triangulate(Q)) for (const s of [-1, 1]) {
      const nn = [s, 0, 0];
      tri(g, [s * half, Q[t[0]][1], Q[t[0]][0]], [s * half, Q[t[1]][1], Q[t[1]][0]], [s * half, Q[t[2]][1], Q[t[2]][0]], nn, nn, nn);
    }
  }

  // ---------- piece sets ----------
  // Each piece is a few coloured parts: body (the side's colour), white and black (eyes), gold (hats).
  const P_PAWN = [[.30, 0], [.30, .06], [.27, .10], [.20, .14], [.15, .20], [.11, .32], [.095, .44], [.17, .47], [.17, .47], [.17, .50], [.17, .50], [.08, .53], [0, .53]];
  const P_KNIGHT = [[.32, 0], [.32, .06], [.29, .10], [.22, .15], [.20, .20], [.25, .24], [.25, .24], [.25, .27], [.25, .27], [.18, .30], [0, .30]];
  const P_BISHOP = [[.31, 0], [.31, .06], [.28, .10], [.20, .15], [.14, .22], [.10, .38], [.085, .52], [.17, .55], [.17, .55], [.17, .58], [.17, .58], [.09, .61], [.09, .61],
    [.13, .67], [.155, .75], [.14, .84], [.09, .92], [.03, .975], [0, .98]];
  const P_ROOK = [[.32, 0], [.32, .06], [.29, .10], [.23, .15], [.20, .22], [.18, .55], [.20, .60], [.26, .63], [.26, .63], [.27, .66], [.27, .80], [.27, .80],
    [.18, .80], [.18, .80], [.18, .72], [.18, .72], [0, .72]];
  const P_QUEEN = [[.34, 0], [.34, .06], [.31, .10], [.22, .16], [.15, .24], [.11, .45], [.095, .66], [.18, .69], [.18, .69], [.18, .72], [.18, .72], [.11, .75], [.11, .75],
    [.12, .85], [.17, .98], [.21, 1.04], [.21, 1.04], [.15, 1.03], [.08, 1.07], [0, 1.09]];
  const P_KING = [[.35, 0], [.35, .06], [.32, .10], [.23, .16], [.16, .24], [.12, .48], [.10, .72], [.19, .75], [.19, .75], [.19, .78], [.19, .78], [.12, .81], [.12, .81],
    [.13, .90], [.20, 1.04], [.20, 1.04], [.20, 1.08], [.20, 1.08], [.13, 1.10], [.05, 1.12], [0, 1.125]];
  const HORSE = [[-.20, .27], [-.25, .45], [-.24, .62], [-.19, .78], [-.11, .90], [-.04, .97], [.00, 1.05], [.06, .95], [.15, .88], [.26, .75],
    [.35, .63], [.37, .55], [.32, .50], [.24, .51], [.17, .57], [.12, .51], [.13, .40], [.20, .27]];
  const BLOB = [[.27, 0], [.32, .05], [.34, .15], [.33, .28], [.28, .42], [.19, .53], [.08, .59], [0, .6]];

  /** How wide a piece is at every height, for accurate pointing (bins of 0.02 from the base up). */
  function shapeTable(pts, extras) {
    const t = new Float32Array(72);
    const put = (y0, y1, r0, r1) => {
      const lo = Math.min(y0, y1), hi = Math.max(y0, y1);
      for (let b = Math.max(0, Math.floor(lo / 0.02)); b <= Math.min(71, Math.floor(hi / 0.02)); b++) {
        const y = (b + 0.5) * 0.02, k = hi - lo < 1e-6 ? 0 : Math.max(0, Math.min(1, (y - y0) / (y1 - y0))), r = r0 + (r1 - r0) * k;
        if (r > t[b]) t[b] = r;
      }
    };
    for (let k = 0; k < pts.length - 1; k++) put(pts[k][1], pts[k + 1][1], pts[k][0], pts[k + 1][0]);
    for (const e of extras || []) put(e[0], e[1], e[2], e[2]);
    return t;
  }
  function eye(p, x, y, z, r, dx, dy, dz) { sphere(p.white, x, y, z, r, 12); sphere(p.black, x + dx * r * .62, y + dy * r * .62, z + dz * r * .62, r * .55, 10); }
  function eyes(p, x, y, z, r) { eye(p, -x, y, z, r, .28, -.2, .9); eye(p, x, y, z, r, -.32, .12, .9); }      // a little cross-eyed
  function ring(n, fn) { for (let k = 0; k < n; k++) { const a = k / n * Math.PI * 2; fn(Math.cos(a), Math.sin(a), a); } }

  function classicPiece(t, p, googly) {
    const g = p.body;
    if (t === 1) { lathe(g, P_PAWN); sphere(g, 0, .66, 0, .165, 20); if (googly) eyes(p, .07, .69, .135, .062); }
    if (t === 2) { lathe(g, P_KNIGHT); extrude(g, HORSE, .15, .045); if (googly) { eye(p, -.15, .78, .13, .065, -.9, -.1, .3); eye(p, .15, .78, .13, .065, .9, -.1, .3); } }
    if (t === 3) { lathe(g, P_BISHOP); sphere(g, 0, 1.01, 0, .05, 12); if (googly) eyes(p, .065, .78, .125, .058); }
    if (t === 4) { lathe(g, P_ROOK); ring(6, (c, s, a) => box(g, c * .225, .855, s * .225, .09, .11, .15, -a)); if (googly) eyes(p, .095, .72, .25, .068); }
    if (t === 5) { lathe(g, P_QUEEN); ring(8, (c, s) => sphere(g, c * .2, 1.06, s * .2, .04, 10)); sphere(g, 0, 1.13, 0, .055, 12); if (googly) eyes(p, .07, .92, .125, .06); }
    if (t === 6) { lathe(g, P_KING); box(g, 0, 1.22, 0, .055, .22, .055, 0); box(g, 0, 1.235, 0, .17, .055, .055, 0); if (googly) eyes(p, .078, .98, .15, .062); }
  }
  /** "Blob buddies": round little characters who wear their job as a hat. */
  function blobPiece(t, p) {
    const k = t === 1 ? 0.8 : 1;
    lathe(p.body, BLOB.map((q) => [q[0] * k, q[1] * k]));
    eyes(p, .115 * k, .37 * k, .275 * k, .08 * k);
    if (t === 1) sphere(p.body, 0, .5, 0, .055, 10);                                                    // pawn: just a tuft
    if (t === 2) {                                                                                       // knight: ears and a snout
      for (const x of [-.14, .14]) lathe(p.body, [[.075, 0], [.05, .12], [0, .24]], x, .5, 0, 10);
      sphere(p.body, 0, .21, .3, .14, 14); sphere(p.black, -.05, .25, .425, .022, 8); sphere(p.black, .05, .25, .425, .022, 8);
    }
    if (t === 3) { lathe(p.gold, [[.30, .5], [.30, .53], [.30, .53], [.22, .53], [.22, .53], [.13, .78], [.04, 1.0], [0, 1.02]]); sphere(p.gold, 0, 1.03, 0, .05, 10); }   // bishop: wizard hat
    if (t === 4) {                                                                                       // rook: castle-tower hat
      lathe(p.gold, [[.22, .48], [.22, .48], [.23, .74], [.23, .74], [.15, .74], [.15, .74], [.15, .66], [.15, .66], [0, .66]]);
      ring(5, (c, s, a) => box(p.gold, c * .19, .79, s * .19, .08, .1, .14, -a));
    }
    if (t === 5) { lathe(p.gold, [[.21, .5], [.21, .5], [.26, .68], [.26, .68], [.21, .67], [.21, .67], [.18, .55], [0, .55]]); ring(6, (c, s) => sphere(p.gold, c * .25, .71, s * .25, .042, 10)); }   // queen: crown
    if (t === 6) {                                                                                       // king: crown, cross and a moustache
      lathe(p.gold, [[.21, .5], [.21, .5], [.24, .72], [.24, .72], [.18, .72], [.18, .72], [.18, .57], [0, .57]]);
      box(p.gold, 0, .86, 0, .055, .2, .055, 0); box(p.gold, 0, .875, 0, .16, .055, .055, 0);
      box(p.black, -.085, .245, .315, .16, .045, .05, 0.28); box(p.black, .085, .245, .315, .16, .045, .05, -0.28);
    }
  }
  /** Team costumes worn on top of a blob buddy. k is the body scale (pawns are smaller). */
  function costume(who, p, k) {
    const S2 = [-1, 1];
    if (who === 'cats') {
      for (const x of S2) { lathe(p.body, [[.085 * k, 0], [0, .2 * k]], x * .25 * k, .4 * k, 0, 10); for (const dy of [-.025, .025]) box(p.black, x * .2 * k, (.25 + dy) * k, .29 * k, .2 * k, .012, .012, x * .35); }
      sphere(p.pink, 0, .27 * k, .335 * k, .03 * k, 8);
    } else if (who === 'dogs') {
      for (const x of S2) { sphere(p.shade, x * .33 * k, .33 * k, .03 * k, .085 * k, 10); sphere(p.shade, x * .34 * k, .22 * k, .05 * k, .075 * k, 10); }
      sphere(p.body, 0, .22 * k, .29 * k, .13 * k, 14); sphere(p.black, 0, .27 * k, .41 * k, .04 * k, 8); box(p.pink, 0, .15 * k, .4 * k, .06 * k, .02 * k, .07 * k, 0);
    } else if (who === 'aliens') {
      eye(p, 0, .49 * k, .215 * k, .055 * k, 0, -.2, .9);                                                // a third eye
      for (const x of S2) { lathe(p.body, [[.018 * k, 0], [.018 * k, .3 * k]], x * .3 * k, .38 * k, 0, 6); sphere(p.body, x * .3 * k, .7 * k, 0, .045 * k, 10); }
    } else if (who === 'astronauts') {
      for (const x of S2) sphere(p.white, x * .34 * k, .37 * k, 0, .075 * k, 10);                         // headset
      lathe(p.white, [[.345 * k, .02 * k], [.372 * k, .06 * k], [.345 * k, .1 * k]]);
      for (let i = 0; i < 4; i++) sphere(p.black, (.3 - .06 * i) * k, (.28 - .027 * i) * k, (.12 + .07 * i) * k, .018 * k, 6);
      box(p.white, 0, .3 * k, -.3 * k, .3 * k, .3 * k, .14 * k, 0);
    }
  }
  const TEAMS = { catsdogs: ['cats', 'dogs'], space: ['aliens', 'astronauts'] };

  // ---------- Ninjas vs Samurai: little figures with their own models ----------
  const fresh = () => ({ body: [], white: [], black: [], gold: [], pink: [], red: [], shade: [], skin: [], wood: [] });
  const SIDES = [-1, 1], SQUARE = [Math.PI / 4, Math.PI / 4 + Math.PI * 2];
  function addScaled(p, q, k) { for (const key in q) { const a = q[key], o = p[key]; for (let i = 0; i < a.length; i += 6) o.push(a[i] * k, a[i + 1] * k, a[i + 2] * k, a[i + 3], a[i + 4], a[i + 5]); } }
  const pole = (g, x, z, h) => lathe(g, [[.017, 0], [.017, h], [0, h + .012]], x, 0, z, 6);
  function ninja(q, hat) {                                              // one figure at full size, facing +z
    lathe(q.shade, [[.29, 0], [.29, .05], [.25, .08], [0, .08]]);
    lathe(q.body, [[.2, .08], [.21, .2], [.16, .42], [.19, .52], [.19, .57], [.13, .62], [.06, .64]]);
    lathe(q.red, [[.166, .4], [.182, .425], [.166, .45]]);                                              // sash
    for (const x of SIDES) { sphere(q.body, x * .2, .5, .02, .065, 10); sphere(q.body, x * .22, .4, .08, .055, 10); }
    sphere(q.body, 0, .76, 0, .14, 16);                                                                 // hood
    box(q.skin, 0, .765, .1, .17, .05, .09, 0);                                                         // the gap the eyes look out of
    for (const x of SIDES) sphere(q.black, x * .04, .768, .147, .014, 6);
    if (!hat) { lathe(q.red, [[.132, .805], [.12, .84]], 0, 0, 0, 16); sphere(q.red, 0, .82, -.135, .03, 8); box(q.red, .035, .74, -.155, .03, .14, .02, 0); box(q.red, -.03, .76, -.155, .03, .1, .02, 0); }
  }
  function crest(q, size) { for (const x of SIDES) for (let i = 0; i <= 12; i++) { const u = i / 3; sphere(q.gold, x * (.03 + .03 * u) * size, .88 + (.035 * u + .004 * u * u) * size, .125, (.026 - .003 * u) * Math.sqrt(size), 8); } }
  function samurai(q, footSoldier) {
    lathe(q.shade, [[.29, 0], [.29, .05], [.25, .08], [0, .08]]);
    lathe(q.body, [[.22, .08], [.24, .2], [.19, .4], [.22, .5], [.22, .57], [.14, .62], [.06, .64]]);
    lathe(q.shade, [[.2, .42], [.275, .3], [.255, .27]]);                                               // armour skirt
    lathe(q.gold, [[.195, .4], [.207, .43], [.195, .46]]);                                              // belt
    for (const x of SIDES) { box(q.shade, x * .26, .53, 0, .1, .13, .22, 0); sphere(q.body, x * .24, .4, .08, .055, 10); }
    sphere(q.skin, 0, .75, 0, .12, 16);
    for (const x of SIDES) { sphere(q.black, x * .042, .755, .116, .014, 6); box(q.black, x * .045, .79, .104, .055, .014, .03, x * .0); }   // eyes and stern brows
    if (footSoldier) lathe(q.gold, [[.24, .8], [.24, .815], [0, .9]]);                                 // a foot soldier's flat hat
    else {
      lathe(q.body, [[.155, .78], [.15, .84], [.11, .9], [.05, .93], [0, .935]]);                       // helmet
      lathe(q.shade, [[.155, .8], [.215, .72], [.2, .7]], 0, 0, 0, 18, [Math.PI * .88, Math.PI * 2.12]); // neck guard round the back and sides
      sphere(q.gold, 0, .945, 0, .028, 8);
    }
  }
  function horse(p, who) {
    lathe(p.body, P_KNIGHT); extrude(p.body, HORSE, .15, .045);
    for (const x of SIDES) sphere(p.black, x * .152, .78, .13, .022, 8);
    if (who === 'ninja') { box(p.red, 0, .9, .02, .335, .05, .2, 0); sphere(p.red, 0, .9, -.14, .04, 8); }
    else for (const x of SIDES) for (let i = 0; i <= 9; i++) sphere(p.gold, x * (.05 + .013 * i), .98 + .017 * i, .03, .03 - .0015 * i, 8);
  }
  function ninjaPiece(t) {
    const p = fresh(), q = fresh();
    if (t === 2) { horse(p, 'ninja'); return p; }
    if (t === 4) {                                                                                       // rook: a pagoda hideout
      lathe(p.shade, [[.33, 0], [.33, .1], [.2, .1]], 0, 0, 0, 4, SQUARE); lathe(p.body, [[.2, .1], [.2, .36]], 0, 0, 0, 4, SQUARE);
      lathe(p.red, [[.35, .34], [.35, .36], [.17, .48]], 0, 0, 0, 4, SQUARE); lathe(p.body, [[.16, .47], [.16, .66]], 0, 0, 0, 4, SQUARE);
      lathe(p.red, [[.29, .64], [.29, .66], [.13, .77]], 0, 0, 0, 4, SQUARE); lathe(p.body, [[.12, .76], [.12, .88]], 0, 0, 0, 4, SQUARE);
      lathe(p.red, [[.23, .86], [.23, .88], [0, 1.02]], 0, 0, 0, 4, SQUARE); sphere(p.gold, 0, 1.04, 0, .04, 8);
      return p;
    }
    ninja(q, t === 6);
    if (t === 3) pole(q.wood, .28, .06, 1.12);                                                           // bishop: a long staff
    if (t === 5) { sphere(q.black, 0, .9, -.05, .065, 10); for (const x of SIDES) box(q.gold, x * .33, .47, .1, .2, .17, .02, x * -.4); }   // queen: hair bun and two fans
    if (t === 6) { lathe(q.wood, [[.25, .83], [.25, .85], [0, 1.0]]); box(q.black, .1, .72, -.16, .03, .46, .03, 0); box(q.gold, .1, .9, -.16, .09, .02, .05, 0); }   // king: straw hat, sword on his back
    addScaled(p, q, [0, .72, 1, 1, 1, 1.05, 1.14][t]);
    return p;
  }
  function samuraiPiece(t) {
    const p = fresh(), q = fresh();
    if (t === 2) { horse(p, 'samurai'); return p; }
    if (t === 4) {                                                                                       // rook: a castle keep
      lathe(p.shade, [[.35, 0], [.27, .3], [.22, .3]], 0, 0, 0, 4, SQUARE); lathe(p.white, [[.22, .3], [.22, .5]], 0, 0, 0, 4, SQUARE);
      lathe(p.body, [[.37, .48], [.37, .5], [.18, .61]], 0, 0, 0, 4, SQUARE); lathe(p.white, [[.17, .6], [.17, .77]], 0, 0, 0, 4, SQUARE);
      lathe(p.body, [[.31, .75], [.31, .77], [0, .96]], 0, 0, 0, 4, SQUARE);
      for (const x of SIDES) sphere(p.gold, x * .04, .97, 0, .035, 8);
      return p;
    }
    samurai(q, t === 1);
    if (t === 1) { pole(q.wood, .29, .06, 1.25); sphere(q.gold, .29, 1.27, .06, .03, 6); }               // pawn: foot soldier with a spear
    if (t === 3) { crest(q, .8); pole(q.wood, 0, -.2, 1.4); box(q.red, .13, 1.2, -.2, .24, .36, .015, 0); }   // bishop: a banner on his back
    if (t === 5) { crest(q, .8); sphere(q.black, 0, .68, -.13, .1, 10); pole(q.wood, .3, .06, 1.15); box(q.white, .3, 1.24, .06, .02, .22, .07, 0); }   // queen: long hair and a pole-arm
    if (t === 6) { crest(q, 1.7); pole(q.wood, .32, .1, .62); box(q.gold, .32, .72, .1, .22, .2, .02, 0); }   // king: huge crest and a war fan
    addScaled(p, q, [0, .72, 1, 1, 1, 1.05, 1.14][t]);
    return p;
  }
  const NINJA_TOP = [0, .66, 1.07, .92, 1.07, 1.03, 1.15], SAMURAI_TOP = [0, .66, 1.12, 1.1, 1.0, 1.16, 1.4];   // head height, ignoring thin poles
  const CLASSIC_EXTRA = [null, [[.52, .60, .13], [.60, .72, .165], [.72, .82, .12]], [[.27, .9, .22], [.9, 1.05, .12]], [[.96, 1.06, .05]], [[.8, .91, .28]],
    [[1.02, 1.1, .24], [1.08, 1.19, .06]], [[1.11, 1.33, .06], [1.2, 1.27, .09]]];
  const CLASSIC_PROFILE = [null, P_PAWN, P_KNIGHT, P_BISHOP, P_ROOK, P_QUEEN, P_KING];
  const BLOB_HATS = [null, [[.4, .56, .07]], [[.5, .76, .22]], [[.5, .56, .31], [.56, .78, .23], [.78, 1.09, .1]], [[.48, .86, .25]], [[.5, .77, .3]], [[.5, .74, .25], [.74, .98, .1]]];
  const BLOB_TOP = [0, 0.56, 0.76, 1.09, 0.86, 0.77, 0.98];
  /** Returns { w: [type] -> coloured parts, b: the same for the other side, shape, height, radius, faceCamera } */
  function buildSet(name) {
    const warriors = name === 'ninjas', blob = name === 'blobs' || !!TEAMS[name], classic = !blob && !warriors;
    const set = { w: [null], b: [null], shape: [null], height: [0], radius: [0], faceCamera: name !== 'classic', knightTurn: blob ? 0 : 0.95, scale: blob ? 1.2 : 1 };
    for (let t = 1; t <= 6; t++) {
      const k = t === 1 ? 0.8 : 1;
      const make = (who) => { const p = fresh(); if (classic) classicPiece(t, p, name === 'googly'); else { blobPiece(t, p); if (who) costume(who, p, k); } return p; };
      if (warriors) { set.w.push(ninjaPiece(t)); set.b.push(samuraiPiece(t)); }
      else if (TEAMS[name]) { set.w.push(make(TEAMS[name][0])); set.b.push(make(TEAMS[name][1])); } else { const p = make(null); set.w.push(p); set.b.push(p); }
      if (warriors) {
        const f = [0, .72, 1, 1, 1, 1.05, 1.14][t];
        const table = (top, hat) => (t === 2 ? shapeTable(P_KNIGHT, CLASSIC_EXTRA[2].concat([[1.0, top, .12]])) : t === 4 ? shapeTable([], [[0, .5, .36], [.5, top, .27]])
          : shapeTable([], [[0, .64 * f, .28 * f], [.64 * f, top, .19 * f]].concat(hat || [])));
        set.shape.push(table(NINJA_TOP[t], t === 6 ? [[.94, 1.15, .29]] : null)); set.height.push(NINJA_TOP[t]); set.radius.push(0.38);
        if (!set.shapeB) { set.shapeB = [null]; set.heightB = [0]; }
        set.shapeB.push(table(SAMURAI_TOP[t])); set.heightB.push(SAMURAI_TOP[t]);
      } else if (blob) {
        set.shape.push(shapeTable(BLOB.map((q) => [q[0] * k, q[1] * k]), BLOB_HATS[t].concat([[.1, .5 * k, TEAMS[name] || t === 2 ? .36 * k : 0]])));
        set.height.push(BLOB_TOP[t] + 0.02); set.radius.push(0.4);
      } else {
        set.shape.push(shapeTable(CLASSIC_PROFILE[t], CLASSIC_EXTRA[t]));
        set.height.push([0, 0.83, 1.06, 1.07, 0.92, 1.2, 1.34][t]); set.radius.push([0, 0.31, 0.33, 0.32, 0.33, 0.35, 0.36][t]);
      }
    }
    return set;
  }

  const VS = 'attribute vec3 aPos,aN;uniform mat4 uVP,uM;varying vec3 vN,vP;void main(){vec4 p=uM*vec4(aPos,1.);vP=p.xyz;vN=mat3(uM)*aN;gl_Position=uVP*p;}';
  const FS = 'precision mediump float;varying vec3 vN,vP;uniform vec3 uColor,uEye,uL1,uL2;uniform float uSpec;void main(){vec3 n=normalize(vN);vec3 v=normalize(uEye-vP);' +
    'float d=max(dot(n,uL1),0.)*.72+max(dot(n,uL2),0.)*.22;float hemi=.5+.5*n.y;vec3 h=normalize(uL1+v);float s=pow(max(dot(n,h),0.),48.)*uSpec;' +
    'float rim=pow(1.-max(dot(n,v),0.),3.)*.22*uSpec;gl_FragColor=vec4(uColor*(.27+.15*hemi+.52*d)+vec3(s+rim),1.);}';
  const VS2 = 'attribute vec3 aPos;uniform mat4 uVP,uM;varying vec2 vUv;void main(){vUv=aPos.xz*2.;gl_Position=uVP*uM*vec4(aPos,1.);}';
  const FS2 = 'precision mediump float;varying vec2 vUv;uniform vec4 uColor;uniform float uMode;void main(){float r=length(vUv);float a=uColor.a;' +
    'if(uMode>3.5)a*=1.-smoothstep(.15,1.,r);else if(uMode>2.5)a*=smoothstep(.66,.72,r)*(1.-smoothstep(.88,.94,r));else if(uMode>1.5)a*=1.-smoothstep(.28,.34,r);else if(uMode>.5)a*=1.-smoothstep(.25,1.,r);' +
    'gl_FragColor=vec4(uColor.rgb*a,a);}';

  const hex = (h) => { h = h.trim().replace('#', ''); if (h.length === 3) h = h.replace(/./g, '$&$&'); const v = parseInt(h, 16); return [(v >> 16 & 255) / 255, (v >> 8 & 255) / 255, (v & 255) / 255]; };
  const ease = (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
  const DISCO = [[1, .2, .6], [.2, .8, 1], [1, .84, .2], [.5, 1, .4], [.7, .4, 1]];
  const EL0 = 0.7, DIST = 16.4, FOV = 0.56;

  const B = {
    ok: false, pieceSet: 'classic', canvas: null, gl: null, st: null, az: 0, el: EL0, camAnim: null, slide: null, drag: null, pending: false, skipSlide: false, colors: null, vp: null, eye: null,

    init(canvas) {
      let gl = null;
      try { gl = canvas.getContext('webgl', { antialias: true, alpha: true }) || canvas.getContext('experimental-webgl', { antialias: true, alpha: true }); } catch (e) { gl = null; }
      if (!gl) return false;
      const prog = (vs, fs) => {
        const p = gl.createProgram();
        for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
          const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
          if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
          gl.attachShader(p, s);
        }
        gl.bindAttribLocation(p, 0, 'aPos'); gl.bindAttribLocation(p, 1, 'aN');
        gl.linkProgram(p);
        if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
        const u = {}, nu = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
        for (let i = 0; i < nu; i++) { const name = gl.getActiveUniform(p, i).name; u[name] = gl.getUniformLocation(p, name); }
        return { p, u };
      };
      try {
        this.lit = prog(VS, FS); this.flat = prog(VS2, FS2);
        const buf = (arr) => { const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(arr), gl.STATIC_DRAW); return { b, n: arr.length / 6 }; };
        this.sets = {};
        for (const name of ['classic', 'googly', 'blobs', 'catsdogs', 'ninjas', 'space']) {
          const set = buildSet(name), done = new Map();
          const upload = (p) => { if (!p) return null; if (!done.has(p)) { const o = {}; for (const key in p) if (p[key].length) o[key] = buf(p[key]); done.set(p, o); } return done.get(p); };
          set.w = set.w.map(upload); set.b = set.b.map(upload);
          this.sets[name] = set;
        }
        const light = [], dark = [], up = [0, 1, 0];
        for (let i = 0; i < 64; i++) {
          const x = (i & 7) - 4, z = 3 - (i >> 3), g = ((i >> 3) + (i & 7)) % 2 === 0 ? dark : light;
          quad(g, [x, 0, z], [x, 0, z + 1], [x + 1, 0, z + 1], [x + 1, 0, z], up, up, up, up);
        }
        const frame = []; box(frame, 0, -0.176, 0, 8.6, 0.35, 8.6, 0);
        const unit = []; quad(unit, [-.5, 0, -.5], [-.5, 0, .5], [.5, 0, .5], [.5, 0, -.5], up, up, up, up);
        this.light = buf(light); this.dark = buf(dark); this.frame = buf(frame); this.unit = buf(unit);
      } catch (e) { return false; }
      this.canvas = canvas; this.gl = gl; this.ok = true;
      canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.ok = false; if (this.onLost) this.onLost(); });
      if (window.ResizeObserver) new ResizeObserver(() => this.request()).observe(canvas);
      window.addEventListener('resize', () => this.request());
      this.refreshSkin();
      return true;
    },

    refreshSkin() {
      const cs = getComputedStyle(document.body), g = (n) => hex(cs.getPropertyValue(n));
      this.colors = { light: g('--light'), dark: g('--dark'), edge: g('--edge'), w: g('--wf'), b: g('--bf'), neon: ['midnight', 'space', 'disco'].includes(document.body.dataset.skin), disco: document.body.dataset.skin === 'disco', space: document.body.dataset.skin === 'space' };
      this.request();
    },

    setPieces(name) { this.pieceSet = this.sets && this.sets[name] ? name : 'classic'; this.request(); },

    /** st: { board (64 ints), orient 'w'|'b', last {from,to} as indexes or null, sel, targets Map(index -> isCapture), hint [a,b] or null, check index or -1 } */
    setState(st) {
      const prev = this.st, now = performance.now();
      if (prev && st.last && !this.skipSlide && prev.board[st.last.from] !== 0 && st.board[st.last.from] === 0 && st.board[st.last.to] !== 0 &&
        (prev.board[st.last.to] !== st.board[st.last.to] || !prev.last || prev.last.to !== st.last.to)) {
        this.slide = { sq: st.last.to, from: st.last.from, t0: now };
      }
      this.skipSlide = false;
      const target = st.orient === 'b' ? Math.PI : 0;
      if (!prev || this.noAnim) { this.az = target; this.el = EL0; this.camAnim = null; }
      else if (prev.orient !== st.orient) {
        let from = this.az % (Math.PI * 2); if (from < 0) from += Math.PI * 2;
        let to = target; if (to < from - 1e-6) to += Math.PI * 2;                 // always turn the same way round
        this.camAnim = { from, to, el0: this.el, t0: now, dur: 800 };
      }
      this.st = { board: Array.from(st.board), orient: st.orient, last: st.last, sel: st.sel, targets: st.targets, hint: st.hint, check: st.check };
      this.request();
    },

    orbitBy(dx, dy) {
      this.camAnim = null;
      this.az -= dx * 0.008; this.el = Math.max(0.3, Math.min(1.5, this.el + dy * 0.006));
      this.request();
    },
    resetView() { if (this.st) { this.az = this.st.orient === 'b' ? Math.PI : 0; this.el = EL0; this.camAnim = null; this.request(); } },

    camera() {
      const c = this.canvas, aspect = (c.clientWidth || 1) / (c.clientHeight || 1);
      const sa = Math.sin(this.az), ca = Math.cos(this.az), ce = Math.cos(this.el);
      const target = [sa * 0.9, 0.1, ca * 0.9];                         // look slightly toward the near edge, leaving headroom for the far pieces
      const dist = (DIST + 3.2 * Math.pow(Math.sin(2 * this.az), 2)) * (aspect < 1.1 ? 1.1 / aspect : 1);   // back off when the corners swing round
      const eye = [target[0] + dist * sa * ce, target[1] + dist * Math.sin(this.el), target[2] + dist * ca * ce];
      this.eye = eye;
      this.vp = mul(persp(FOV, aspect, 1, 80), lookAt(eye, target, [0, 1, 0]));
      return this.vp;
    },
    ray(cx, cy) {
      const r = this.canvas.getBoundingClientRect();
      if (cx < r.left || cx > r.right || cy < r.top || cy > r.bottom) return null;
      const inv = invert(this.camera()); if (!inv) return null;
      const nx = (cx - r.left) / r.width * 2 - 1, ny = 1 - (cy - r.top) / r.height * 2;
      const un = (z) => { const w = inv[3] * nx + inv[7] * ny + inv[11] * z + inv[15]; return [(inv[0] * nx + inv[4] * ny + inv[8] * z + inv[12]) / w, (inv[1] * nx + inv[5] * ny + inv[9] * z + inv[13]) / w, (inv[2] * nx + inv[6] * ny + inv[10] * z + inv[14]) / w]; };
      const o = un(-1), f = un(1);
      return { o, d: norm(sub(f, o)) };
    },
    /** What is under a screen point: the piece whose body is hit first, and the square on the board surface. */
    pick(cx, cy, skip) {
      const res = { piece: -1, plane: -1 }, ry = this.st && this.ray(cx, cy);
      if (!ry) return res;
      const { o, d } = ry;
      if (d[1] < -1e-6) {
        const t = -o[1] / d[1], x = o[0] + t * d[0], z = o[2] + t * d[2], f = Math.floor(x + 4), r = Math.floor(4 - z);
        if (f >= 0 && f < 8 && r >= 0 && r < 8) res.plane = r * 8 + f;
      }
      let best = Infinity; const set = this.sets[this.pieceSet];
      for (let i = 0; i < 64; i++) {
        const v = this.st.board[i]; if (!v || i === skip) continue;
        const t = Math.abs(v), px = (i & 7) - 3.5, pz = 3.5 - (i >> 3), sc = set.scale, rad = set.radius[t] * sc, h = (v < 0 && set.heightB ? set.heightB : set.height)[t] * sc;
        const ox = o[0] - px, oz = o[2] - pz, a = d[0] * d[0] + d[2] * d[2], b = 2 * (ox * d[0] + oz * d[2]), c = ox * ox + oz * oz - rad * rad;
        const disc = b * b - 4 * a * c; if (disc < 0 || a < 1e-9) continue;
        const root = Math.sqrt(disc), t0 = (-b - root) / (2 * a), t1 = (-b + root) / (2 * a), shape = (v < 0 && set.shapeB ? set.shapeB : set.shape)[t];
        if (t0 > best || t1 < 0) continue;
        for (let k = 0; k <= 24; k++) {                      // walk through the piece's space and compare with its real outline
          const tt = t0 + (t1 - t0) * k / 24, y = o[1] + tt * d[1];
          if (y < 0) break;
          if (y > h) continue;
          const hx = ox + tt * d[0], hz = oz + tt * d[2], lim = shape[Math.min(71, Math.floor(y / sc / 0.02))] * sc + 0.035;
          if (hx * hx + hz * hz <= lim * lim) { if (tt > 0 && tt < best) { best = tt; res.piece = i; } break; }
        }
      }
      return res;
    },
    setDrag(sq, cx, cy) {
      const ry = this.ray(cx, cy);
      if (ry && ry.d[1] < -1e-6) { const t = (0.3 - ry.o[1]) / ry.d[1]; this.drag = { sq, x: Math.max(-4.6, Math.min(4.6, ry.o[0] + t * ry.d[0])), z: Math.max(-4.6, Math.min(4.6, ry.o[2] + t * ry.d[2])) }; }
      else if (!this.drag) this.drag = { sq, x: (sq & 7) - 3.5, z: 3.5 - (sq >> 3) };
      this.request();
    },
    clearDrag(dropped) { if (this.drag) { this.drag = null; this.skipSlide = !!dropped; this.request(); } },

    request() { if (this.ok && !this.pending) { this.pending = true; requestAnimationFrame(() => { this.pending = false; this.draw(); }); } },

    draw() {
      const gl = this.gl, c = this.canvas, st = this.st;
      if (!this.ok || !st || !c.clientWidth) return;
      const now = performance.now(); let again = false;
      if (this.camAnim) {
        const a = this.camAnim, t = Math.min(1, (now - a.t0) / a.dur), e = ease(t);
        this.az = a.from + (a.to - a.from) * e; this.el = a.el0 + (EL0 - a.el0) * e;
        if (t >= 1) { this.camAnim = null; this.az = st.orient === 'b' ? Math.PI : 0; } else again = true;
      }
      const dpr = Math.min(window.devicePixelRatio || 1, 2), w = Math.round(c.clientWidth * dpr), h = Math.round(c.clientHeight * dpr);
      if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
      gl.viewport(0, 0, w, h); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE);
      const vp = this.camera(), col = this.colors, sa = Math.sin(this.az), ca = Math.cos(this.az);
      const rot = (v) => norm([v[0] * ca + v[2] * sa, v[1], -v[0] * sa + v[2] * ca]);          // lights travel with the camera
      const bind = (m, stride) => { gl.bindBuffer(gl.ARRAY_BUFFER, m.b); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 24, 0); if (stride) { gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 24, 12); } else gl.disableVertexAttribArray(1); };
      const ID = modelMat(0, 0, 0);

      // --- board ---
      let P = this.lit; gl.useProgram(P.p); gl.disable(gl.BLEND); gl.depthMask(true);
      gl.uniformMatrix4fv(P.u.uVP, false, vp); gl.uniform3fv(P.u.uEye, this.eye);
      gl.uniform3fv(P.u.uL1, rot([0.45, 1, 0.55])); gl.uniform3fv(P.u.uL2, rot([-0.6, 0.5, -0.5]));
      const lit = (m, color, spec, M) => { bind(m, true); gl.uniformMatrix4fv(P.u.uM, false, M || ID); gl.uniform3fv(P.u.uColor, color); gl.uniform1f(P.u.uSpec, spec); gl.drawArrays(gl.TRIANGLES, 0, m.n); };
      // animated stages: the disco floor flashes and everyone dances; in space everything floats
      const T = now / 1000, party = !this.noAnim && (col.disco || col.space);
      if (party) again = true;
      lit(this.frame, col.edge, 0.08);
      if (col.disco) {
        const beat = this.noAnim ? 0 : Math.floor(T * 1.7);
        for (let i = 0; i < 64; i++) {
          const c = DISCO[(beat + i * 7 + (i >> 3) * 3) % 5], dim = ((i >> 3) + (i & 7)) % 2 === 0 ? 0.5 : 1;
          lit(this.unit, [c[0] * dim, c[1] * dim, c[2] * dim], 0.25, modelMat((i & 7) - 3.5, 0, 3.5 - (i >> 3)));
        }
      } else { lit(this.light, col.light, 0.05); lit(this.dark, col.dark, 0.05); }

      // --- where every piece stands right now ---
      const items = [];
      let sl = this.slide;
      if (sl) { const t = (now - sl.t0) / 230; if (t >= 1 || st.board[sl.sq] === 0) { this.slide = sl = null; } else { sl.k = ease(t); again = true; } }
      for (let i = 0; i < 64; i++) {
        const v = st.board[i]; if (!v) continue;
        let x = (i & 7) - 3.5, z = 3.5 - (i >> 3), y = 0;
        if (this.drag && this.drag.sq === i) { x = this.drag.x; z = this.drag.z; y = 0.3; }
        else if (sl && sl.sq === i) { const fx = (sl.from & 7) - 3.5, fz = 3.5 - (sl.from >> 3); x = fx + (x - fx) * sl.k; z = fz + (z - fz) * sl.k; y = Math.sin(sl.k * Math.PI) * 0.18; }
        let turn = 0;
        if (party && !(this.drag && this.drag.sq === i)) {
          if (col.disco) { const ph = T * 5.3 + i * 1.7; y += Math.abs(Math.sin(ph)) * 0.08; turn = Math.sin(ph) * 0.22; }
          else y += 0.07 + 0.045 * Math.sin(T * 1.4 + i * 1.3);
        }
        items.push({ v, x, y, z, turn });
      }

      // --- flat overlays on the board: highlights, move markers, shadows ---
      P = this.flat; gl.useProgram(P.p); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
      gl.uniformMatrix4fv(P.u.uVP, false, vp); bind(this.unit, false);
      const flat = (x, z, y, size, color, mode) => { gl.uniformMatrix4fv(P.u.uM, false, modelMat(x, y, z, 0, size, 1, size)); gl.uniform4fv(P.u.uColor, color); gl.uniform1f(P.u.uMode, mode); gl.drawArrays(gl.TRIANGLES, 0, 6); };
      const sq = (i, color, mode, size) => flat((i & 7) - 3.5, 3.5 - (i >> 3), 0.003, size || 1, color, mode);
      if (st.last) { sq(st.last.from, [1, .87, .2, .5], 0); sq(st.last.to, [1, .87, .2, .5], 0); }
      if (st.hint) { sq(st.hint[0], [.25, .61, 1, .6], 0); sq(st.hint[1], [.25, .61, 1, .6], 0); }
      if (st.sel != null && st.sel >= 0) sq(st.sel, [1, .67, 0, .65], 0);
      if (st.check >= 0) sq(st.check, [.92, .12, .12, .95], 4);
      const mark = col.neon ? [1, 1, 1, .45] : [0, 0, 0, .3];
      if (st.targets) st.targets.forEach((cap, i) => sq(i, mark, cap ? 3 : 2));
      for (const it of items) flat(it.x + 0.05, it.z + 0.04, 0.006, 0.95 - it.y, [0, 0, 0, 0.42], 1);

      // --- pieces --- (knights turn a little so their profile shows)
      P = this.lit; gl.useProgram(P.p); gl.disable(gl.BLEND); gl.depthMask(true);
      const set = this.sets[this.pieceSet], tint = { white: [1, 1, 1], black: [.06, .06, .07], gold: [.96, .72, .17], pink: [.96, .45, .62], red: [.8, .15, .15], skin: [.95, .77, .6], wood: [.72, .55, .3] };
      for (const it of items) {
        const t = Math.abs(it.v), parts = (it.v > 0 ? set.w : set.b)[t], base = it.v > 0 ? col.w : col.b;
        tint.shade = [base[0] * .5, base[1] * .5, base[2] * .5];
        // the funny sets turn to look at whoever is watching; classic pieces face their opponent
        const M = modelMat(it.x, it.y, it.z, (set.faceCamera ? this.az : (it.v > 0 ? Math.PI : 0)) + (t === 2 ? set.knightTurn : 0) + it.turn, set.scale, set.scale, set.scale);
        for (const key in parts) lit(parts[key], key === 'body' ? base : tint[key], key === 'body' ? (it.v > 0 ? 0.3 : 0.55) : 0.5, M);
      }
      if (again) this.request();
    },
  };
  B.kit = { persp, lookAt, mul, invert, norm, sub, modelMat, tri, quad, lathe, sphere, box, hex, ease, VS, FS, VS2, FS2 };
  window.Board3D = B;
})();
