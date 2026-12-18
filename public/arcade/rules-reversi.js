/* Reversi (Othello) rules. b: 64 cells, index = row*8 + col, row 0 at the top. 1 = black (moves first), 2 = white.
 * A player with no legal move is skipped automatically ("pass" records who was skipped). over: 0 playing, 1 or 2 winner, 3 draw. */
(function (root) {
  'use strict';
  const D = [[-1, -1], [-1, 0], [-1, 1], [0, -1], [0, 1], [1, -1], [1, 0], [1, 1]];
  function init() {
    const b = new Array(64).fill(0); b[27] = 2; b[28] = 1; b[35] = 1; b[36] = 2;
    return { b, t: 1, last: -1, over: 0, pass: 0 };
  }
  function flips(b, i, p) {
    const out = [], r = i >> 3, c = i & 7;
    if (b[i]) return out;
    for (const [dr, dc] of D) {
      const run = []; let y = r + dr, x = c + dc;
      while (y >= 0 && y < 8 && x >= 0 && x < 8 && b[y * 8 + x] === 3 - p) { run.push(y * 8 + x); y += dr; x += dc; }
      if (run.length && y >= 0 && y < 8 && x >= 0 && x < 8 && b[y * 8 + x] === p) out.push(...run);
    }
    return out;
  }
  const movesFor = (b, p) => { const m = []; for (let i = 0; i < 64; i++) if (!b[i] && flips(b, i, p).length) m.push(i); return m; };
  function moves(s) { return s.over ? [] : movesFor(s.b, s.t); }
  function play(s, i) {
    const b = s.b.slice(), p = s.t;
    for (const f of flips(b, i, p)) b[f] = p;
    b[i] = p;
    let t = 3 - p, pass = 0, over = 0;
    if (!movesFor(b, t).length) {
      if (movesFor(b, p).length) { pass = t; t = p; }
      else { let a = 0, z = 0; for (const v of b) { if (v === 1) a++; else if (v === 2) z++; } over = a > z ? 1 : z > a ? 2 : 3; }
    }
    return { b, t, last: i, over, pass };
  }
  function result(s) { return s.over; }
  const CORNER = new Set([0, 7, 56, 63]);
  const W = [100, -20, 10, 5, 5, 10, -20, 100, -20, -50, -2, -2, -2, -2, -50, -20, 10, -2, 1, 1, 1, 1, -2, 10, 5, -2, 1, 0, 0, 1, -2, 5,
    5, -2, 1, 0, 0, 1, -2, 5, 10, -2, 1, 1, 1, 1, -2, 10, -20, -50, -2, -2, -2, -2, -50, -20, 100, -20, 10, 5, 5, 10, -20, 100];
  function evaluate(s, p) {
    const b = s.b, o = 3 - p; let pos = 0, cnt = 0, empties = 0;
    for (let i = 0; i < 64; i++) { const v = b[i]; if (v === p) { pos += W[i]; cnt++; } else if (v === o) { pos -= W[i]; cnt--; } else empties++; }
    const mob = movesFor(b, p).length - movesFor(b, o).length;
    return pos + mob * 6 + (empties < 12 ? cnt * 8 : 0);
  }
  function order(s, ms) { return ms.slice().sort((a, z) => W[z] - W[a]); }
  const R = { id: 'reversi', init, moves, play, result, order, evaluate, flips, CORNER };
  root.ARC_RULES = root.ARC_RULES || {}; root.ARC_RULES.reversi = R;
  if (typeof module !== 'undefined') module.exports = R;
})(typeof self !== 'undefined' ? self : globalThis);
