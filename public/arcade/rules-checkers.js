/* American checkers. b: 64 cells, index = row*8 + col, row 0 at the top; pieces live on squares where (row+col) is odd.
 * 1/2 = player one / two man, 3/4 = king. Player one starts at the bottom and moves up the board.
 * A move is the list of squares the piece visits: [from, to] for a step, [from, land1, land2...] for jumps (jumping is compulsory).
 * nc counts plies since a capture or a man moved; 80 of them is a draw. over: 0 playing, 1 or 2 winner, 3 draw. */
(function (root) {
  'use strict';
  const owner = (v) => (v ? ((v - 1) % 2) + 1 : 0), isKing = (v) => v > 2;
  function init() {
    const b = new Array(64).fill(0);
    for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) if ((r + c) % 2 === 1) { if (r < 3) b[r * 8 + c] = 2; else if (r > 4) b[r * 8 + c] = 1; }
    return { b, t: 1, last: [], nc: 0, over: 0 };
  }
  const dirs = (v) => (isKing(v) ? [[-1, -1], [-1, 1], [1, -1], [1, 1]] : owner(v) === 1 ? [[-1, -1], [-1, 1]] : [[1, -1], [1, 1]]);
  const crowns = (v, r) => !isKing(v) && ((owner(v) === 1 && r === 0) || (owner(v) === 2 && r === 7));
  function jumps(b, from, v, path, taken, out) {
    let any = false; const r = from >> 3, c = from & 7;
    for (const [dr, dc] of dirs(v)) {
      const mr = r + dr, mc = c + dc, lr = r + 2 * dr, lc = c + 2 * dc;
      if (lr < 0 || lr > 7 || lc < 0 || lc > 7) continue;
      const mid = mr * 8 + mc, land = lr * 8 + lc;
      if (b[mid] && owner(b[mid]) !== owner(v) && !taken.includes(mid) && (!b[land] || land === path[0])) {
        any = true; const np = path.concat(land), nt = taken.concat(mid);
        if (crowns(v, lr)) out.push(np); else jumps(b, land, v, np, nt, out);
      }
    }
    if (!any && path.length > 1) out.push(path);
  }
  function moves(s) {
    if (s.over) return [];
    const b = s.b, p = s.t, caps = [], steps = [];
    for (let i = 0; i < 64; i++) {
      const v = b[i]; if (owner(v) !== p) continue;
      jumps(b, i, v, [i], [], caps);
      const r = i >> 3, c = i & 7;
      for (const [dr, dc] of dirs(v)) { const y = r + dr, x = c + dc; if (y >= 0 && y < 8 && x >= 0 && x < 8 && !b[y * 8 + x]) steps.push([i, y * 8 + x]); }
    }
    return caps.length ? caps : steps;
  }
  function play(s, mv) {
    const b = s.b.slice(), from = mv[0], v = b[from], p = s.t; let cap = false;
    b[from] = 0;
    for (let k = 1; k < mv.length; k++) {
      const a = mv[k - 1], z = mv[k];
      if (Math.abs((z >> 3) - (a >> 3)) === 2) { b[(((a >> 3) + (z >> 3)) / 2) * 8 + (((a & 7) + (z & 7)) / 2)] = 0; cap = true; }
    }
    const end = mv[mv.length - 1]; let nv = v;
    if (crowns(v, end >> 3)) nv = v + 2;
    b[end] = nv;
    const ns = { b, t: 3 - p, last: mv.slice(), nc: cap || !isKing(v) ? 0 : s.nc + 1, over: 0 };
    if (!moves(ns).length) ns.over = p; else if (ns.nc >= 80) ns.over = 3;
    return ns;
  }
  function result(s) { return s.over; }
  function evaluate(s, p) {
    let sc = 0;
    for (let i = 0; i < 64; i++) {
      const v = s.b[i]; if (!v) continue;
      const o = owner(v), r = i >> 3, c = i & 7; let x = isKing(v) ? 170 + (c > 1 && c < 6 && r > 1 && r < 6 ? 6 : 0) : 100 + (o === 1 ? 7 - r : r) * 5;
      if (!isKing(v) && ((o === 1 && r === 7) || (o === 2 && r === 0))) x += 8;          // keeping the back row home guards against kings
      sc += o === p ? x : -x;
    }
    return sc;
  }
  function order(s, ms) { return ms.slice().sort((a, z) => z.length - a.length); }
  const R = { id: 'checkers', noiseScale: 0.3, depthAdd: 1, init, moves, play, result, order, evaluate, owner, isKing };
  root.ARC_RULES = root.ARC_RULES || {}; root.ARC_RULES.checkers = R;
  if (typeof module !== 'undefined') module.exports = R;
})(typeof self !== 'undefined' ? self : globalThis);
