/* One search for every board game: negamax with alpha-beta, iterative deepening and a time limit.
 * Each game supplies moves, play, result (0 = still going, 1/2 = winner, 3 = draw), evaluate(state, player) and optionally order. */
(function (root) {
  'use strict';
  const LEVELS = {
    1: { name: 'Rookie', blurb: 'Plays random legal moves. Good for learning the rules.', depth: 0, ms: 0, noise: 0 },
    2: { name: 'Casual', blurb: 'Looks one move ahead, and makes plenty of mistakes.', depth: 1, ms: 200, noise: 60 },
    3: { name: 'Club', blurb: 'Sees a couple of moves ahead. Beatable if you plan.', depth: 3, ms: 500, noise: 20 },
    4: { name: 'Strong', blurb: 'Plans several moves ahead and rarely blunders.', depth: 5, ms: 1200, noise: 4 },
    5: { name: 'Expert', blurb: 'Searches deep and punishes mistakes.', depth: 8, ms: 2200, noise: 0 },
    6: { name: 'Master', blurb: 'Takes its time. Good luck.', depth: 14, ms: 4000, noise: 0 },
  };
  const WIN = 100000;
  function best(R, s, level) {
    const L = LEVELS[level] || LEVELS[3], all = R.moves(s);
    if (!all.length) return undefined;
    if (all.length === 1 || L.depth === 0) return all[Math.floor(Math.random() * all.length)];
    const t0 = Date.now(); let nodes = 0, stop = false;
    const noise = L.noise * (R.noiseScale || 1);
    function nega(st, d, a, b, ply) {
      const res = R.result(st);
      if (res) return res === 3 ? 0 : (res === st.t ? WIN - ply : -WIN + ply);
      if (d === 0) return R.evaluate(st, st.t);
      if ((++nodes & 511) === 0 && Date.now() - t0 > L.ms) stop = true;
      if (stop) return 0;
      let ms = R.moves(st); if (R.order) ms = R.order(st, ms);
      let v = -Infinity;
      for (const m of ms) {
        const x = -nega(R.play(st, m), d - 1, -b, -a, ply + 1);
        if (stop) return 0;
        if (x > v) v = x; if (v > a) a = v; if (a >= b) break;
      }
      return v;
    }
    let ordered = R.order ? R.order(s, all) : all.slice(), pick = ordered[0];
    const maxD = L.depth + (R.depthAdd || 0);
    for (let d = 1; d <= maxD; d++) {
      let bestV = -Infinity, bestM = null, a = -Infinity; const scored = [];
      for (const m of ordered) {
        let x = -nega(R.play(s, m), d - 1, -Infinity, -a, 1);
        if (stop) break;
        x += (Math.random() - 0.5) * noise * 2;
        scored.push([x, m]);
        if (x > bestV) { bestV = x; bestM = m; }
        if (noise === 0 && x > a) a = x;
      }
      if (stop) break;
      pick = bestM; scored.sort((p, q) => q[0] - p[0]); ordered = scored.map((p) => p[1]);
      if (Math.abs(bestV) > WIN - 100) break;
      if (Date.now() - t0 > L.ms * 0.6) break;
    }
    return pick;
  }
  root.ARC_SEARCH = { LEVELS, best };
  if (typeof module !== 'undefined') module.exports = { LEVELS, best };
})(typeof self !== 'undefined' ? self : globalThis);
