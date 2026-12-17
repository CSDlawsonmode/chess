/* Chess rules engine for the browser (UI + AI). chess_engine.py is the matching Python copy the server uses.
 * Board: 64 squares, index = rank*8 + file, a1 = 0, h8 = 63.
 * Pieces: +1..+6 white, -1..-6 black  (P N B R Q K).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Chess = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const P = 1, N = 2, B = 3, R = 4, Q = 5, K = 6;
  const F_CAP = 1, F_EP = 2, F_KS = 4, F_QS = 8, F_DBL = 16;
  const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
  const PIECE_LETTERS = ' pnbrqk';

  // ---------- precomputed geometry ----------
  const KNIGHT_T = [], KING_T = [], RAYS = [], PAWN_FROM = [[], []];
  const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]; // dr, df (first 4 straight)
  (function init() {
    const inb = (r, f) => r >= 0 && r < 8 && f >= 0 && f < 8;
    for (let sq = 0; sq < 64; sq++) {
      const r = sq >> 3, f = sq & 7;
      KNIGHT_T[sq] = []; KING_T[sq] = []; RAYS[sq] = []; PAWN_FROM[0][sq] = []; PAWN_FROM[1][sq] = [];
      for (const [dr, df] of [[1, 2], [2, 1], [-1, 2], [-2, 1], [1, -2], [2, -1], [-1, -2], [-2, -1]])
        if (inb(r + dr, f + df)) KNIGHT_T[sq].push((r + dr) * 8 + f + df);
      for (const [dr, df] of DIRS) {
        if (inb(r + dr, f + df)) KING_T[sq].push((r + dr) * 8 + f + df);
        const ray = [];
        for (let k = 1; inb(r + dr * k, f + df * k); k++) ray.push((r + dr * k) * 8 + f + df * k);
        RAYS[sq].push(ray);
      }
      for (const df of [-1, 1]) {
        if (inb(r - 1, f + df)) PAWN_FROM[0][sq].push((r - 1) * 8 + f + df); // white pawns attack up
        if (inb(r + 1, f + df)) PAWN_FROM[1][sq].push((r + 1) * 8 + f + df); // black pawns attack down
      }
    }
  })();

  const CMASK = new Array(64).fill(15);
  CMASK[0] &= ~2; CMASK[7] &= ~1; CMASK[4] &= ~3;
  CMASK[56] &= ~8; CMASK[63] &= ~4; CMASK[60] &= ~12;

  const sqName = (sq) => 'abcdefgh'[sq & 7] + ((sq >> 3) + 1);
  const sqIndex = (name) => (name.charCodeAt(0) - 97) + (name.charCodeAt(1) - 49) * 8;

  class Chess {
    constructor(fen) { this.load(fen || START_FEN); }

    // ---------- setup / FEN ----------
    load(fen) {
      const parts = fen.trim().split(/\s+/);
      this.board = new Int8Array(64);
      this.kingSq = [-1, -1];
      const rows = parts[0].split('/');
      if (rows.length !== 8) throw new Error('Bad FEN');
      for (let i = 0; i < 8; i++) {
        const r = 7 - i; let f = 0;
        for (const ch of rows[i]) {
          if (ch >= '1' && ch <= '8') f += +ch;
          else {
            const t = PIECE_LETTERS.indexOf(ch.toLowerCase());
            if (t < 1 || f > 7) throw new Error('Bad FEN');
            const v = ch === ch.toLowerCase() ? -t : t;
            this.board[r * 8 + f] = v;
            if (t === K) this.kingSq[v > 0 ? 0 : 1] = r * 8 + f;
            f++;
          }
        }
      }
      if (this.kingSq[0] < 0 || this.kingSq[1] < 0) throw new Error('Bad FEN: missing king');
      this.turn = (parts[1] || 'w') === 'w' ? 1 : -1;
      const c = parts[2] || '-';
      this.castling = (c.includes('K') ? 1 : 0) | (c.includes('Q') ? 2 : 0) | (c.includes('k') ? 4 : 0) | (c.includes('q') ? 8 : 0);
      this.ep = parts[3] && parts[3] !== '-' ? sqIndex(parts[3]) : -1;
      this.half = parseInt(parts[4]) || 0;
      this.full = parseInt(parts[5]) || 1;
      this.u = [];           // raw undo stack (5 numbers per move)
      this.history = [];     // public move records
      this.keys = [this.key()];
    }

    fen() {
      let s = '';
      for (let r = 7; r >= 0; r--) {
        let empty = 0;
        for (let f = 0; f < 8; f++) {
          const v = this.board[r * 8 + f];
          if (!v) { empty++; continue; }
          if (empty) { s += empty; empty = 0; }
          const ch = PIECE_LETTERS[Math.abs(v)];
          s += v > 0 ? ch.toUpperCase() : ch;
        }
        if (empty) s += empty;
        if (r) s += '/';
      }
      const c = (this.castling & 1 ? 'K' : '') + (this.castling & 2 ? 'Q' : '') + (this.castling & 4 ? 'k' : '') + (this.castling & 8 ? 'q' : '');
      return `${s} ${this.turn === 1 ? 'w' : 'b'} ${c || '-'} ${this.ep >= 0 ? sqName(this.ep) : '-'} ${this.half} ${this.full}`;
    }

    key() { return Array.prototype.join.call(this.board, ',') + '|' + this.turn + '|' + this.castling + '|' + this.ep; }

    // ---------- attacks ----------
    isAttacked(sq, by) {
      const b = this.board;
      for (const s of PAWN_FROM[by === 1 ? 0 : 1][sq]) if (b[s] === by * P) return true;
      for (const s of KNIGHT_T[sq]) if (b[s] === by * N) return true;
      for (const s of KING_T[sq]) if (b[s] === by * K) return true;
      for (let d = 0; d < 8; d++) {
        for (const s of RAYS[sq][d]) {
          const p = b[s];
          if (p === 0) continue;
          if (p * by > 0) { const t = p * by; if (t === Q || (d < 4 ? t === R : t === B)) return true; }
          break;
        }
      }
      return false;
    }

    inCheck() { return this.isAttacked(this.kingSq[this.turn === 1 ? 0 : 1], -this.turn); }

    // ---------- move generation (pseudo-legal ints) ----------
    genMoves(capsOnly) {
      const out = [], b = this.board, us = this.turn;
      const add = (from, to, promo, fl) => out.push(from | (to << 6) | (promo << 12) | (fl << 15));
      for (let sq = 0; sq < 64; sq++) {
        const p = b[sq];
        if (p === 0 || (p > 0) !== (us > 0)) continue;
        const t = p * us;
        if (t === P) {
          const r = sq >> 3, f = sq & 7, fwd = sq + 8 * us;
          const promoRank = us === 1 ? 6 : 1, startRank = us === 1 ? 1 : 6;
          for (let df = -1; df <= 1; df += 2) {
            const nf = f + df; if (nf < 0 || nf > 7) continue;
            const to = fwd + df, tg = b[to];
            if (tg * us < 0) {
              if (r === promoRank) { add(sq, to, Q, F_CAP); add(sq, to, R, F_CAP); add(sq, to, B, F_CAP); add(sq, to, N, F_CAP); }
              else add(sq, to, 0, F_CAP);
            } else if (to === this.ep && tg === 0) add(sq, to, 0, F_EP | F_CAP);
          }
          if (b[fwd] === 0 && (!capsOnly || r === promoRank)) {
            if (r === promoRank) { add(sq, fwd, Q, 0); add(sq, fwd, R, 0); add(sq, fwd, B, 0); add(sq, fwd, N, 0); }
            else {
              add(sq, fwd, 0, 0);
              if (r === startRank && b[fwd + 8 * us] === 0) add(sq, fwd + 8 * us, 0, F_DBL);
            }
          }
        } else if (t === N || t === K) {
          for (const to of (t === N ? KNIGHT_T[sq] : KING_T[sq])) {
            const tg = b[to];
            if (tg === 0) { if (!capsOnly) add(sq, to, 0, 0); }
            else if (tg * us < 0) add(sq, to, 0, F_CAP);
          }
          if (t === K && !capsOnly) {
            const home = us === 1 ? 4 : 60;
            if (sq === home && !this.isAttacked(home, -us)) {
              const ks = us === 1 ? 1 : 4, qs = us === 1 ? 2 : 8;
              if ((this.castling & ks) && b[home + 1] === 0 && b[home + 2] === 0 && b[home + 3] === R * us &&
                !this.isAttacked(home + 1, -us) && !this.isAttacked(home + 2, -us)) add(sq, home + 2, 0, F_KS);
              if ((this.castling & qs) && b[home - 1] === 0 && b[home - 2] === 0 && b[home - 3] === 0 && b[home - 4] === R * us &&
                !this.isAttacked(home - 1, -us) && !this.isAttacked(home - 2, -us)) add(sq, home - 2, 0, F_QS);
            }
          }
        } else {
          const d0 = t === B ? 4 : 0, d1 = t === R ? 4 : 8;
          for (let d = d0; d < d1; d++) {
            for (const to of RAYS[sq][d]) {
              const tg = b[to];
              if (tg === 0) { if (!capsOnly) add(sq, to, 0, 0); continue; }
              if (tg * us < 0) add(sq, to, 0, F_CAP);
              break;
            }
          }
        }
      }
      return out;
    }

    // ---------- raw make / unmake (no history bookkeeping; used by search) ----------
    makeMove(m) {
      const from = m & 63, to = (m >> 6) & 63, promo = (m >> 12) & 7, fl = m >> 15;
      const b = this.board, us = this.turn, piece = b[from], cap = b[to];
      this.u.push(m, cap, this.castling, this.ep, this.half);
      b[to] = promo ? us * promo : piece; b[from] = 0;
      if (fl & F_EP) b[to - 8 * us] = 0;
      else if (fl & F_KS) { b[to - 1] = b[to + 1]; b[to + 1] = 0; }
      else if (fl & F_QS) { b[to + 1] = b[to - 2]; b[to - 2] = 0; }
      if (piece * us === K) this.kingSq[us === 1 ? 0 : 1] = to;
      this.castling &= CMASK[from] & CMASK[to];
      this.ep = -1;
      if (fl & F_DBL) {
        const f = to & 7, enemyPawn = -us * P;
        if ((f > 0 && b[to - 1] === enemyPawn) || (f < 7 && b[to + 1] === enemyPawn)) this.ep = (from + to) >> 1;
      }
      this.half = (piece * us === P || cap !== 0 || (fl & F_EP)) ? 0 : this.half + 1;
      if (us === -1) this.full++;
      this.turn = -us;
    }

    unmakeMove() {
      const u = this.u;
      this.half = u.pop(); this.ep = u.pop(); this.castling = u.pop();
      const cap = u.pop(), m = u.pop();
      const from = m & 63, to = (m >> 6) & 63, promo = (m >> 12) & 7, fl = m >> 15;
      const b = this.board, us = -this.turn;
      const piece = promo ? us * P : b[to];
      b[from] = piece; b[to] = cap;
      if (fl & F_EP) b[to - 8 * us] = -us * P;
      else if (fl & F_KS) { b[to + 1] = b[to - 1]; b[to - 1] = 0; }
      else if (fl & F_QS) { b[to - 2] = b[to + 1]; b[to + 1] = 0; }
      if (piece * us === K) this.kingSq[us === 1 ? 0 : 1] = from;
      if (us === -1) this.full--;
      this.turn = us;
    }

    legalMoves() {
      const out = [], us = this.turn, ki = us === 1 ? 0 : 1;
      for (const m of this.genMoves(false)) {
        this.makeMove(m);
        if (!this.isAttacked(this.kingSq[ki], -us)) out.push(m);
        this.unmakeMove();
      }
      return out;
    }

    hasLegalMove() {
      const us = this.turn, ki = us === 1 ? 0 : 1;
      for (const m of this.genMoves(false)) {
        this.makeMove(m);
        const ok = !this.isAttacked(this.kingSq[ki], -us);
        this.unmakeMove();
        if (ok) return true;
      }
      return false;
    }

    // ---------- public API with readable move objects ----------
    toObj(m) {
      const promo = (m >> 12) & 7;
      return { from: sqName(m & 63), to: sqName((m >> 6) & 63), promotion: promo ? PIECE_LETTERS[promo] : undefined };
    }

    /** Legal moves as [{from,to,promotion,capture}] using square names */
    moves() {
      return this.legalMoves().map((m) => {
        const o = this.toObj(m); o.capture = !!((m >> 15) & (F_CAP | F_EP)); return o;
      });
    }

    san(m, legal) {
      const from = m & 63, to = (m >> 6) & 63, promo = (m >> 12) & 7, fl = m >> 15;
      const t = Math.abs(this.board[from]);
      let s;
      if (fl & F_KS) s = 'O-O';
      else if (fl & F_QS) s = 'O-O-O';
      else if (t === P) {
        s = ((fl & (F_CAP | F_EP)) ? 'abcdefgh'[from & 7] + 'x' : '') + sqName(to) + (promo ? '=' + PIECE_LETTERS[promo].toUpperCase() : '');
      } else {
        s = PIECE_LETTERS[t].toUpperCase();
        let sameFile = false, sameRank = false, ambiguous = false;
        for (const o of legal) {
          if (o === m) continue;
          const of = o & 63;
          if (((o >> 6) & 63) === to && Math.abs(this.board[of]) === t) {
            ambiguous = true;
            if ((of & 7) === (from & 7)) sameFile = true;
            if ((of >> 3) === (from >> 3)) sameRank = true;
          }
        }
        if (ambiguous) {
          if (!sameFile) s += 'abcdefgh'[from & 7];
          else if (!sameRank) s += (from >> 3) + 1;
          else s += sqName(from);
        }
        if (fl & F_CAP) s += 'x';
        s += sqName(to);
      }
      this.makeMove(m);
      if (this.inCheck()) s += this.hasLegalMove() ? '+' : '#';
      this.unmakeMove();
      return s;
    }

    /** Play a move {from,to,promotion}. Returns the move record, or null if illegal. */
    move(obj) {
      if (!obj || typeof obj.from !== 'string' || typeof obj.to !== 'string') return null;
      const from = sqIndex(obj.from), to = sqIndex(obj.to);
      if (!(from >= 0 && from < 64 && to >= 0 && to < 64) || obj.from.length !== 2 || obj.to.length !== 2) return null;
      const legal = this.legalMoves();
      const wanted = obj.promotion ? PIECE_LETTERS.indexOf(String(obj.promotion).toLowerCase()) : 0;
      let found = null;
      for (const m of legal) {
        if ((m & 63) !== from || ((m >> 6) & 63) !== to) continue;
        const promo = (m >> 12) & 7;
        if (promo) { if ((wanted || Q) === promo) { found = m; break; } }
        else { found = m; break; }
      }
      if (found === null) return null;
      const rec = {
        san: this.san(found, legal), from: obj.from, to: obj.to,
        promotion: ((found >> 12) & 7) ? PIECE_LETTERS[(found >> 12) & 7] : undefined,
        color: this.turn === 1 ? 'w' : 'b',
        captured: !!((found >> 15) & (F_CAP | F_EP)),
      };
      this.makeMove(found);
      this.history.push(rec);
      this.keys.push(this.key());
      return rec;
    }

    undo() {
      if (!this.history.length) return null;
      this.unmakeMove();
      this.keys.pop();
      return this.history.pop();
    }

    sanList() { return this.history.map((h) => h.san); }

    // ---------- game state ----------
    isCheckmate() { return this.inCheck() && !this.hasLegalMove(); }
    isStalemate() { return !this.inCheck() && !this.hasLegalMove(); }
    isFiftyMove() { return this.half >= 100; }
    isThreefold() {
      const k = this.keys[this.keys.length - 1]; let n = 0;
      for (const x of this.keys) if (x === k) n++;
      return n >= 3;
    }
    isInsufficientMaterial() {
      const minors = []; // [type, squareColor]
      for (let sq = 0; sq < 64; sq++) {
        const t = Math.abs(this.board[sq]);
        if (t === 0 || t === K) continue;
        if (t === P || t === R || t === Q) return false;
        minors.push([t, ((sq >> 3) + (sq & 7)) & 1]);
      }
      if (minors.length <= 1) return true;
      return minors.every((m) => m[0] === B && m[1] === minors[0][1]);
    }

    /** {over, result:'1-0'|'0-1'|'1/2-1/2'|'*', reason} */
    status() {
      if (!this.hasLegalMove()) {
        if (this.inCheck()) return { over: true, result: this.turn === 1 ? '0-1' : '1-0', reason: 'checkmate' };
        return { over: true, result: '1/2-1/2', reason: 'stalemate' };
      }
      if (this.isInsufficientMaterial()) return { over: true, result: '1/2-1/2', reason: 'insufficient material' };
      if (this.isThreefold()) return { over: true, result: '1/2-1/2', reason: 'threefold repetition' };
      if (this.isFiftyMove()) return { over: true, result: '1/2-1/2', reason: 'fifty-move rule' };
      return { over: false, result: '*', reason: '' };
    }

    perft(depth) {
      if (depth === 0) return 1;
      let n = 0;
      for (const m of this.legalMoves()) {
        if (depth === 1) { n++; continue; }
        this.makeMove(m); n += this.perft(depth - 1); this.unmakeMove();
      }
      return n;
    }
  }

  Chess.START_FEN = START_FEN;
  Chess.sqName = sqName;
  Chess.sqIndex = sqIndex;
  Chess.PIECE_LETTERS = PIECE_LETTERS;
  Chess.consts = { P, N, B, R, Q, K, F_CAP, F_EP, F_KS, F_QS, F_DBL };
  return Chess;
});
