/* Connect Four rules. State is plain JSON so the server (Python) and every browser can share it.
 * b: 42 cells, index = row*7 + col, row 0 is the bottom. t: player to move (1 or 2). over: 0 playing, 1 or 2 winner, 3 draw. */
(function (root) {
  'use strict';
  const W = 7, H = 6;
  const DIRS = [[1, 0], [0, 1], [1, 1], [1, -1]];
  function init() { return { b: new Array(W * H).fill(0), t: 1, last: -1, win: null, over: 0 }; }
  function moves(s) { if (s.over) return []; const m = []; for (let c = 0; c < W; c++) if (!s.b[(H - 1) * W + c]) m.push(c); return m; }
  function line(b, i, p) {
    const r = Math.floor(i / W), c = i % W;
    for (const [dc, dr] of DIRS) {
      const cells = [i];
      for (const sg of [1, -1]) {
        let x = c + dc * sg, y = r + dr * sg;
        while (x >= 0 && x < W && y >= 0 && y < H && b[y * W + x] === p) { cells.push(y * W + x); x += dc * sg; y += dr * sg; }
      }
      if (cells.length >= 4) return cells.sort((a, z) => a - z);
    }
    return null;
  }
  function play(s, c) {
    const b = s.b.slice(); let r = 0; while (b[r * W + c]) r++;
    const i = r * W + c; b[i] = s.t;
    const win = line(b, i, s.t);
    return { b, t: 3 - s.t, last: i, win, over: win ? s.t : (b.every((x) => x) ? 3 : 0) };
  }
  function result(s) { return s.over; }
  function order(s, ms) { return ms.slice().sort((a, z) => Math.abs(a - 3) - Math.abs(z - 3)); }
  function evaluate(s, p) {       // score windows of four, plus a liking for the centre column
    const b = s.b, o = 3 - p; let sc = 0;
    for (let r = 0; r < H; r++) sc += (b[r * W + 3] === p ? 3 : b[r * W + 3] === o ? -3 : 0);
    for (const [dc, dr] of DIRS) for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) {
      const ex = c + dc * 3, ey = r + dr * 3; if (ex < 0 || ex >= W || ey < 0 || ey >= H) continue;
      let mine = 0, theirs = 0;
      for (let k = 0; k < 4; k++) { const v = b[(r + dr * k) * W + c + dc * k]; if (v === p) mine++; else if (v === o) theirs++; }
      if (mine && !theirs) sc += [0, 1, 5, 25, 0][mine]; else if (theirs && !mine) sc -= [0, 1, 5, 30, 0][theirs];
    }
    return sc;
  }
  const R = { id: 'connect4', init, moves, play, result, order, evaluate, W, H };
  root.ARC_RULES = root.ARC_RULES || {}; root.ARC_RULES.connect4 = R;
  if (typeof module !== 'undefined') module.exports = R;
})(typeof self !== 'undefined' ? self : globalThis);
