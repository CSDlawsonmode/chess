/* Chess AI: negamax / alpha-beta with quiescence, PST evaluation, and 6 difficulty levels.
 * Runs inside a Web Worker (see ai-worker.js) so the page never freezes.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./engine.js'));
  else root.ChessAI = factory(root.Chess);
})(typeof self !== 'undefined' ? self : this, function (Chess) {
  'use strict';
  const { P, N, B, R, Q, K, F_CAP, F_EP } = Chess.consts;

  const LEVELS = [
    null,
    { name: 'Rookie',   blurb: 'Moves more or less at random.',                    random: true },
    { name: 'Beginner', blurb: 'Grabs free pieces, but hangs plenty of its own.',  depth: 1, noise: 160, qs: false },
    { name: 'Casual',   blurb: 'Thinks two moves ahead. Makes regular mistakes.',  depth: 2, noise: 70,  qs: true },
    { name: 'Club',     blurb: 'Thinks three moves ahead. Punishes simple blunders.', depth: 3, noise: 25, qs: true },
    { name: 'Advanced', blurb: 'Thinks four to five moves ahead. Few mistakes.',    depth: 5, time: 1500, noise: 0, qs: true },
    { name: 'Master',   blurb: 'Deepest search this tool offers. Bring snacks.',    depth: 8, time: 4000, noise: 0, qs: true },
  ];

  const VAL = [0, 100, 320, 330, 500, 900, 0];
  // Piece-square tables, written from White's point of view, rank 8 first (a8 = index 0).
  const PST = [null,
    [0,0,0,0,0,0,0,0, 50,50,50,50,50,50,50,50, 10,10,20,30,30,20,10,10, 5,5,10,25,25,10,5,5, 0,0,0,20,20,0,0,0, 5,-5,-10,0,0,-10,-5,5, 5,10,10,-20,-20,10,10,5, 0,0,0,0,0,0,0,0],
    [-50,-40,-30,-30,-30,-30,-40,-50, -40,-20,0,0,0,0,-20,-40, -30,0,10,15,15,10,0,-30, -30,5,15,20,20,15,5,-30, -30,0,15,20,20,15,0,-30, -30,5,10,15,15,10,5,-30, -40,-20,0,5,5,0,-20,-40, -50,-40,-30,-30,-30,-30,-40,-50],
    [-20,-10,-10,-10,-10,-10,-10,-20, -10,0,0,0,0,0,0,-10, -10,0,5,10,10,5,0,-10, -10,5,5,10,10,5,5,-10, -10,0,10,10,10,10,0,-10, -10,10,10,10,10,10,10,-10, -10,5,0,0,0,0,5,-10, -20,-10,-10,-10,-10,-10,-10,-20],
    [0,0,0,0,0,0,0,0, 5,10,10,10,10,10,10,5, -5,0,0,0,0,0,0,-5, -5,0,0,0,0,0,0,-5, -5,0,0,0,0,0,0,-5, -5,0,0,0,0,0,0,-5, -5,0,0,0,0,0,0,-5, 0,0,0,5,5,0,0,0],
    [-20,-10,-10,-5,-5,-10,-10,-20, -10,0,0,0,0,0,0,-10, -10,0,5,5,5,5,0,-10, -5,0,5,5,5,5,0,-5, 0,0,5,5,5,5,0,-5, -10,5,5,5,5,5,0,-10, -10,0,5,0,0,0,0,-10, -20,-10,-10,-5,-5,-10,-10,-20],
    [-30,-40,-40,-50,-50,-40,-40,-30, -30,-40,-40,-50,-50,-40,-40,-30, -30,-40,-40,-50,-50,-40,-40,-30, -30,-40,-40,-50,-50,-40,-40,-30, -20,-30,-30,-40,-40,-30,-30,-20, -10,-20,-20,-20,-20,-20,-20,-10, 20,20,0,0,0,0,20,20, 20,30,10,0,0,10,30,20],
  ];
  const KING_END = [-50,-40,-30,-20,-20,-30,-40,-50, -30,-20,-10,0,0,-10,-20,-30, -30,-10,20,30,30,20,-10,-30, -30,-10,30,40,40,30,-10,-30, -30,-10,30,40,40,30,-10,-30, -30,-10,20,30,30,20,-10,-30, -30,-30,0,0,0,0,-30,-30, -50,-30,-30,-30,-30,-30,-30,-50];

  const MATE = 100000;
  let nodes = 0, deadline = Infinity, aborted = false, useQS = true;

  /** Static evaluation in centipawns from the side-to-move's point of view. */
  function evaluate(g) {
    const b = g.board;
    let score = 0, nonPawn = 0, queens = 0;
    for (let sq = 0; sq < 64; sq++) {
      const v = b[sq]; if (!v) continue;
      const t = v > 0 ? v : -v;
      if (t !== P && t !== K) nonPawn += VAL[t];
      if (t === Q) queens++;
    }
    const endgame = queens === 0 || nonPawn <= 1600;
    for (let sq = 0; sq < 64; sq++) {
      const v = b[sq]; if (!v) continue;
      const t = v > 0 ? v : -v;
      const idx = v > 0 ? ((7 - (sq >> 3)) << 3) | (sq & 7) : sq; // mirror for black
      const tbl = t === K && endgame ? KING_END : PST[t];
      const s = VAL[t] + tbl[idx];
      score += v > 0 ? s : -s;
    }
    return g.turn === 1 ? score : -score;
  }

  function orderMoves(g, moves, pv) {
    const b = g.board, scored = [];
    for (const m of moves) {
      let s = 0;
      if (m === pv) s = 1e7;
      else {
        const fl = m >> 15, promo = (m >> 12) & 7;
        if (fl & F_CAP) {
          const victim = (fl & F_EP) ? P : Math.abs(b[(m >> 6) & 63]);
          s = 10000 + VAL[victim] * 10 - VAL[Math.abs(b[m & 63])];
        }
        if (promo) s += 9000 + VAL[promo];
      }
      scored.push([s, m]);
    }
    scored.sort((x, y) => y[0] - x[0]);
    return scored.map((x) => x[1]);
  }

  function quiesce(g, alpha, beta, ply) {
    nodes++;
    if ((nodes & 2047) === 0 && Date.now() > deadline) aborted = true;
    if (aborted) return 0;
    const stand = evaluate(g);
    if (ply > 40) return stand;
    if (stand >= beta) return stand;
    if (stand > alpha) alpha = stand;
    const us = g.turn, ki = us === 1 ? 0 : 1;
    for (const m of orderMoves(g, g.genMoves(true), 0)) {
      g.makeMove(m);
      if (g.isAttacked(g.kingSq[ki], -us)) { g.unmakeMove(); continue; }
      const sc = -quiesce(g, -beta, -alpha, ply + 1);
      g.unmakeMove();
      if (aborted) return 0;
      if (sc >= beta) return sc;
      if (sc > alpha) alpha = sc;
    }
    return alpha;
  }

  function search(g, depth, alpha, beta, ply) {
    nodes++;
    if ((nodes & 2047) === 0 && Date.now() > deadline) aborted = true;
    if (aborted) return 0;
    if (g.half >= 100) return 0;
    const inChk = g.inCheck();
    if (inChk && ply < 30) depth++;
    if (depth <= 0) return useQS ? quiesce(g, alpha, beta, ply) : evaluate(g);
    const us = g.turn, ki = us === 1 ? 0 : 1;
    let best = -MATE, any = false;
    for (const m of orderMoves(g, g.genMoves(false), 0)) {
      g.makeMove(m);
      if (g.isAttacked(g.kingSq[ki], -us)) { g.unmakeMove(); continue; }
      any = true;
      const sc = -search(g, depth - 1, -beta, -alpha, ply + 1);
      g.unmakeMove();
      if (aborted) return 0;
      if (sc > best) best = sc;
      if (sc > alpha) alpha = sc;
      if (alpha >= beta) break;
    }
    if (!any) return inChk ? -MATE + ply : 0;
    return best;
  }

  function shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = (Math.random() * (i + 1)) | 0; [a[i], a[j]] = [a[j], a[i]]; } return a; }

  /** Pick a move for the side to move. Returns {from,to,promotion} or null. */
  function choose(game, level) {
    const cfg = LEVELS[Math.max(1, Math.min(6, level | 0))];
    const g = new Chess(game.fen());
    g.keys = game.keys ? game.keys.slice() : g.keys;
    const legal = shuffle(g.legalMoves());
    if (!legal.length) return null;
    if (cfg.random) {
      // Even Rookie will take a checkmate if it's staring at one.
      for (const m of legal) { g.makeMove(m); const mate = g.inCheck() && !g.hasLegalMove(); g.unmakeMove(); if (mate) return g.toObj(m); }
      return g.toObj(legal[0]);
    }
    useQS = cfg.qs; aborted = false; nodes = 0;
    if (cfg.noise > 0 || !cfg.time) {
      // Weak levels: score every root move with a full window, add noise, pick the best.
      deadline = Infinity;
      let bestM = legal[0], bestS = -Infinity;
      for (const m of legal) {
        g.makeMove(m);
        const sc = -search(g, cfg.depth - 1, -MATE, MATE, 1) + (Math.random() * 2 - 1) * cfg.noise;
        g.unmakeMove();
        if (sc > bestS) { bestS = sc; bestM = m; }
      }
      return g.toObj(bestM);
    }
    // Strong levels: iterative deepening with a time budget.
    const start = Date.now();
    let ordered = orderMoves(g, legal, 0), bestM = ordered[0];
    for (let d = 1; d <= cfg.depth; d++) {
      deadline = d === 1 ? Infinity : start + cfg.time;
      let alpha = -MATE, beta = MATE, iterBest = null, iterScore = -Infinity;
      for (const m of ordered) {
        g.makeMove(m);
        const sc = -search(g, d - 1, -beta, -alpha, 1);
        g.unmakeMove();
        if (aborted) break;
        if (sc > iterScore) { iterScore = sc; iterBest = m; }
        if (sc > alpha) alpha = sc;
      }
      if (aborted) break;
      bestM = iterBest;
      ordered = [bestM].concat(ordered.filter((m) => m !== bestM));
      if (iterScore > MATE - 100) break; // found a forced mate
      if (Date.now() - start > cfg.time * 0.6) break; // next depth would not finish
    }
    return g.toObj(bestM);
  }

  return { choose, evaluate, LEVELS };
});
