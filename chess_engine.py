"""Chess rules engine used by the server to validate online moves.

It is a line-for-line port of public/engine.js (the copy the browser uses), so both sides agree.
Board: 64 squares, index = rank*8 + file, a1 = 0, h8 = 63.
Pieces: +1..+6 white, -1..-6 black (P N B R Q K).
"""

P, N, B, R, Q, K = 1, 2, 3, 4, 5, 6
F_CAP, F_EP, F_KS, F_QS, F_DBL = 1, 2, 4, 8, 16
START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'
LETTERS = ' pnbrqk'
FILES = 'abcdefgh'

KNIGHT_T, KING_T, RAYS, PAWN_FROM = [], [], [], [[], []]
DIRS = [(1, 0), (-1, 0), (0, 1), (0, -1), (1, 1), (1, -1), (-1, 1), (-1, -1)]  # first 4 are straight lines


def _init():
    def inb(r, f):
        return 0 <= r < 8 and 0 <= f < 8
    for sq in range(64):
        r, f = sq >> 3, sq & 7
        KNIGHT_T.append([(r + dr) * 8 + f + df for dr, df in
                         [(1, 2), (2, 1), (-1, 2), (-2, 1), (1, -2), (2, -1), (-1, -2), (-2, -1)] if inb(r + dr, f + df)])
        KING_T.append([(r + dr) * 8 + f + df for dr, df in DIRS if inb(r + dr, f + df)])
        rays = []
        for dr, df in DIRS:
            ray, k = [], 1
            while inb(r + dr * k, f + df * k):
                ray.append((r + dr * k) * 8 + f + df * k)
                k += 1
            rays.append(ray)
        RAYS.append(rays)
        PAWN_FROM[0].append([(r - 1) * 8 + f + df for df in (-1, 1) if inb(r - 1, f + df)])  # white pawns attack up
        PAWN_FROM[1].append([(r + 1) * 8 + f + df for df in (-1, 1) if inb(r + 1, f + df)])  # black pawns attack down


_init()

CMASK = [15] * 64
CMASK[0] &= ~2
CMASK[7] &= ~1
CMASK[4] &= ~3
CMASK[56] &= ~8
CMASK[63] &= ~4
CMASK[60] &= ~12


def sq_name(sq):
    return FILES[sq & 7] + str((sq >> 3) + 1)


def sq_index(name):
    """'e4' -> 28. Returns -1 for anything that is not a square name."""
    if not isinstance(name, str) or len(name) != 2 or name[0] not in FILES or name[1] not in '12345678':
        return -1
    return FILES.index(name[0]) + (int(name[1]) - 1) * 8


class Chess:
    def __init__(self, fen=START_FEN):
        self.load(fen)

    # ---------- setup / FEN ----------
    def load(self, fen):
        parts = fen.split()
        self.board = [0] * 64
        self.king_sq = [-1, -1]
        rows = parts[0].split('/')
        if len(rows) != 8:
            raise ValueError('Bad FEN')
        for i, row in enumerate(rows):
            r, f = 7 - i, 0
            for ch in row:
                if ch.isdigit():
                    f += int(ch)
                else:
                    t = LETTERS.find(ch.lower())
                    if t < 1 or f > 7:
                        raise ValueError('Bad FEN')
                    v = -t if ch.islower() else t
                    self.board[r * 8 + f] = v
                    if t == K:
                        self.king_sq[0 if v > 0 else 1] = r * 8 + f
                    f += 1
        if self.king_sq[0] < 0 or self.king_sq[1] < 0:
            raise ValueError('Bad FEN: missing king')
        self.turn = 1 if (parts[1] if len(parts) > 1 else 'w') == 'w' else -1
        c = parts[2] if len(parts) > 2 else '-'
        self.castling = (1 if 'K' in c else 0) | (2 if 'Q' in c else 0) | (4 if 'k' in c else 0) | (8 if 'q' in c else 0)
        self.ep = sq_index(parts[3]) if len(parts) > 3 and parts[3] != '-' else -1
        self.half = int(parts[4]) if len(parts) > 4 else 0
        self.full = int(parts[5]) if len(parts) > 5 else 1
        self.u = []          # raw undo stack
        self.history = []    # move records (dicts)
        self.keys = [self.key()]

    def fen(self):
        out = []
        for r in range(7, -1, -1):
            s, empty = '', 0
            for f in range(8):
                v = self.board[r * 8 + f]
                if not v:
                    empty += 1
                    continue
                if empty:
                    s += str(empty)
                    empty = 0
                ch = LETTERS[abs(v)]
                s += ch.upper() if v > 0 else ch
            if empty:
                s += str(empty)
            out.append(s)
        c = ('K' if self.castling & 1 else '') + ('Q' if self.castling & 2 else '') + \
            ('k' if self.castling & 4 else '') + ('q' if self.castling & 8 else '')
        return '%s %s %s %s %d %d' % ('/'.join(out), 'w' if self.turn == 1 else 'b', c or '-',
                                       sq_name(self.ep) if self.ep >= 0 else '-', self.half, self.full)

    def key(self):
        return (tuple(self.board), self.turn, self.castling, self.ep)

    # ---------- attacks ----------
    def is_attacked(self, sq, by):
        b = self.board
        for s in PAWN_FROM[0 if by == 1 else 1][sq]:
            if b[s] == by * P:
                return True
        for s in KNIGHT_T[sq]:
            if b[s] == by * N:
                return True
        for s in KING_T[sq]:
            if b[s] == by * K:
                return True
        rays = RAYS[sq]
        for d in range(8):
            for s in rays[d]:
                p = b[s]
                if p == 0:
                    continue
                if p * by > 0:
                    t = p * by
                    if t == Q or (t == R if d < 4 else t == B):
                        return True
                break
        return False

    def in_check(self):
        return self.is_attacked(self.king_sq[0 if self.turn == 1 else 1], -self.turn)

    # ---------- move generation (pseudo-legal, packed ints) ----------
    def gen_moves(self):
        out, b, us = [], self.board, self.turn

        def add(frm, to, promo, fl):
            out.append(frm | (to << 6) | (promo << 12) | (fl << 15))

        for sq in range(64):
            p = b[sq]
            if p == 0 or (p > 0) != (us > 0):
                continue
            t = p * us
            if t == P:
                r, f, fwd = sq >> 3, sq & 7, sq + 8 * us
                promo_rank, start_rank = (6, 1) if us == 1 else (1, 6)
                for df in (-1, 1):
                    nf = f + df
                    if nf < 0 or nf > 7:
                        continue
                    to = fwd + df
                    tg = b[to]
                    if tg * us < 0:
                        if r == promo_rank:
                            for pr in (Q, R, B, N):
                                add(sq, to, pr, F_CAP)
                        else:
                            add(sq, to, 0, F_CAP)
                    elif to == self.ep and tg == 0:
                        add(sq, to, 0, F_EP | F_CAP)
                if b[fwd] == 0:
                    if r == promo_rank:
                        for pr in (Q, R, B, N):
                            add(sq, fwd, pr, 0)
                    else:
                        add(sq, fwd, 0, 0)
                        if r == start_rank and b[fwd + 8 * us] == 0:
                            add(sq, fwd + 8 * us, 0, F_DBL)
            elif t == N or t == K:
                for to in (KNIGHT_T[sq] if t == N else KING_T[sq]):
                    tg = b[to]
                    if tg == 0:
                        add(sq, to, 0, 0)
                    elif tg * us < 0:
                        add(sq, to, 0, F_CAP)
                if t == K:
                    home = 4 if us == 1 else 60
                    if sq == home and not self.is_attacked(home, -us):
                        ks, qs = (1, 2) if us == 1 else (4, 8)
                        if (self.castling & ks) and b[home + 1] == 0 and b[home + 2] == 0 and b[home + 3] == R * us \
                                and not self.is_attacked(home + 1, -us) and not self.is_attacked(home + 2, -us):
                            add(sq, home + 2, 0, F_KS)
                        if (self.castling & qs) and b[home - 1] == 0 and b[home - 2] == 0 and b[home - 3] == 0 \
                                and b[home - 4] == R * us \
                                and not self.is_attacked(home - 1, -us) and not self.is_attacked(home - 2, -us):
                            add(sq, home - 2, 0, F_QS)
            else:
                d0 = 4 if t == B else 0
                d1 = 4 if t == R else 8
                for d in range(d0, d1):
                    for to in RAYS[sq][d]:
                        tg = b[to]
                        if tg == 0:
                            add(sq, to, 0, 0)
                            continue
                        if tg * us < 0:
                            add(sq, to, 0, F_CAP)
                        break
        return out

    # ---------- make / unmake ----------
    def make(self, m):
        frm, to, promo, fl = m & 63, (m >> 6) & 63, (m >> 12) & 7, m >> 15
        b, us = self.board, self.turn
        piece, cap = b[frm], b[to]
        self.u.append((m, cap, self.castling, self.ep, self.half))
        b[to] = us * promo if promo else piece
        b[frm] = 0
        if fl & F_EP:
            b[to - 8 * us] = 0
        elif fl & F_KS:
            b[to - 1] = b[to + 1]
            b[to + 1] = 0
        elif fl & F_QS:
            b[to + 1] = b[to - 2]
            b[to - 2] = 0
        if piece * us == K:
            self.king_sq[0 if us == 1 else 1] = to
        self.castling &= CMASK[frm] & CMASK[to]
        self.ep = -1
        if fl & F_DBL:
            f, enemy_pawn = to & 7, -us * P
            if (f > 0 and b[to - 1] == enemy_pawn) or (f < 7 and b[to + 1] == enemy_pawn):
                self.ep = (frm + to) >> 1
        self.half = 0 if (piece * us == P or cap != 0 or (fl & F_EP)) else self.half + 1
        if us == -1:
            self.full += 1
        self.turn = -us

    def unmake(self):
        m, cap, self.castling, self.ep, self.half = self.u.pop()
        frm, to, promo, fl = m & 63, (m >> 6) & 63, (m >> 12) & 7, m >> 15
        b, us = self.board, -self.turn
        piece = us * P if promo else b[to]
        b[frm] = piece
        b[to] = cap
        if fl & F_EP:
            b[to - 8 * us] = -us * P
        elif fl & F_KS:
            b[to + 1] = b[to - 1]
            b[to - 1] = 0
        elif fl & F_QS:
            b[to - 2] = b[to + 1]
            b[to + 1] = 0
        if piece * us == K:
            self.king_sq[0 if us == 1 else 1] = frm
        if us == -1:
            self.full -= 1
        self.turn = us

    def legal_moves(self):
        out, us = [], self.turn
        ki = 0 if us == 1 else 1
        for m in self.gen_moves():
            self.make(m)
            if not self.is_attacked(self.king_sq[ki], -us):
                out.append(m)
            self.unmake()
        return out

    def has_legal_move(self):
        us = self.turn
        ki = 0 if us == 1 else 1
        for m in self.gen_moves():
            self.make(m)
            ok = not self.is_attacked(self.king_sq[ki], -us)
            self.unmake()
            if ok:
                return True
        return False

    # ---------- notation ----------
    def san(self, m, legal):
        frm, to, promo, fl = m & 63, (m >> 6) & 63, (m >> 12) & 7, m >> 15
        t = abs(self.board[frm])
        if fl & F_KS:
            s = 'O-O'
        elif fl & F_QS:
            s = 'O-O-O'
        elif t == P:
            s = (FILES[frm & 7] + 'x' if fl & (F_CAP | F_EP) else '') + sq_name(to) + \
                ('=' + LETTERS[promo].upper() if promo else '')
        else:
            s = LETTERS[t].upper()
            same_file = same_rank = ambiguous = False
            for o in legal:
                if o == m:
                    continue
                of = o & 63
                if ((o >> 6) & 63) == to and abs(self.board[of]) == t:
                    ambiguous = True
                    if (of & 7) == (frm & 7):
                        same_file = True
                    if (of >> 3) == (frm >> 3):
                        same_rank = True
            if ambiguous:
                if not same_file:
                    s += FILES[frm & 7]
                elif not same_rank:
                    s += str((frm >> 3) + 1)
                else:
                    s += sq_name(frm)
            if fl & F_CAP:
                s += 'x'
            s += sq_name(to)
        self.make(m)
        if self.in_check():
            s += '+' if self.has_legal_move() else '#'
        self.unmake()
        return s

    # ---------- public API ----------
    def move(self, frm_name, to_name, promotion=None):
        """Play a move given as square names. Returns the move record, or None if it is not legal."""
        frm, to = sq_index(frm_name), sq_index(to_name)
        if frm < 0 or to < 0:
            return None
        wanted = LETTERS.find(str(promotion).lower()) if promotion else 0
        if wanted not in (0, N, B, R, Q):
            wanted = 0
        legal = self.legal_moves()
        found = None
        for m in legal:
            if (m & 63) != frm or ((m >> 6) & 63) != to:
                continue
            promo = (m >> 12) & 7
            if promo:
                if (wanted or Q) == promo:
                    found = m
                    break
            else:
                found = m
                break
        if found is None:
            return None
        rec = {'san': self.san(found, legal), 'from': frm_name, 'to': to_name}
        self.make(found)
        self.history.append(rec)
        self.keys.append(self.key())
        return rec

    def san_list(self):
        return [h['san'] for h in self.history]

    def is_insufficient_material(self):
        minors = []
        for sq in range(64):
            t = abs(self.board[sq])
            if t == 0 or t == K:
                continue
            if t in (P, R, Q):
                return False
            minors.append((t, ((sq >> 3) + (sq & 7)) & 1))
        if len(minors) <= 1:
            return True
        return all(m[0] == B and m[1] == minors[0][1] for m in minors)

    def status(self):
        """Returns (over, result, reason)."""
        if not self.has_legal_move():
            if self.in_check():
                return True, ('0-1' if self.turn == 1 else '1-0'), 'checkmate'
            return True, '1/2-1/2', 'stalemate'
        if self.is_insufficient_material():
            return True, '1/2-1/2', 'insufficient material'
        if self.keys.count(self.keys[-1]) >= 3:
            return True, '1/2-1/2', 'threefold repetition'
        if self.half >= 100:
            return True, '1/2-1/2', 'fifty-move rule'
        return False, '*', ''

    def perft(self, depth):
        if depth == 0:
            return 1
        n = 0
        for m in self.legal_moves():
            if depth == 1:
                n += 1
            else:
                self.make(m)
                n += self.perft(depth - 1)
                self.unmake()
        return n
