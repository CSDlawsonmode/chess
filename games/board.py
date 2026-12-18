"""Server-side rules for the board games. These mirror public/arcade/rules-*.js exactly; tests replay games between the two."""


def _is_int(x):
    return type(x) is int


# ---------------------------------------------------------------- Connect Four
class Connect4:
    W, H = 7, 6
    DIRS = [(1, 0), (0, 1), (1, 1), (1, -1)]

    def init(self):
        return {'b': [0] * 42, 't': 1, 'last': -1, 'win': None, 'over': 0}

    def moves(self, s):
        if s['over']:
            return []
        return [c for c in range(self.W) if not s['b'][(self.H - 1) * self.W + c]]

    def _line(self, b, i, p):
        W, H = self.W, self.H
        r, c = divmod(i, W)
        for dc, dr in self.DIRS:
            cells = [i]
            for sg in (1, -1):
                x, y = c + dc * sg, r + dr * sg
                while 0 <= x < W and 0 <= y < H and b[y * W + x] == p:
                    cells.append(y * W + x)
                    x += dc * sg
                    y += dr * sg
            if len(cells) >= 4:
                return sorted(cells)
        return None

    def play(self, s, c):
        b = list(s['b'])
        r = 0
        while b[r * self.W + c]:
            r += 1
        i = r * self.W + c
        b[i] = s['t']
        win = self._line(b, i, s['t'])
        return {'b': b, 't': 3 - s['t'], 'last': i, 'win': win, 'over': s['t'] if win else (3 if all(b) else 0)}

    def valid(self, mv):
        return _is_int(mv)


# ---------------------------------------------------------------- Reversi
class Reversi:
    D = [(-1, -1), (-1, 0), (-1, 1), (0, -1), (0, 1), (1, -1), (1, 0), (1, 1)]

    def init(self):
        b = [0] * 64
        b[27], b[28], b[35], b[36] = 2, 1, 1, 2
        return {'b': b, 't': 1, 'last': -1, 'over': 0, 'pass': 0}

    def flips(self, b, i, p):
        out = []
        if b[i]:
            return out
        r, c = divmod(i, 8)
        for dr, dc in self.D:
            run = []
            y, x = r + dr, c + dc
            while 0 <= y < 8 and 0 <= x < 8 and b[y * 8 + x] == 3 - p:
                run.append(y * 8 + x)
                y += dr
                x += dc
            if run and 0 <= y < 8 and 0 <= x < 8 and b[y * 8 + x] == p:
                out.extend(run)
        return out

    def _for(self, b, p):
        return [i for i in range(64) if not b[i] and self.flips(b, i, p)]

    def moves(self, s):
        return [] if s['over'] else self._for(s['b'], s['t'])

    def play(self, s, i):
        b, p = list(s['b']), s['t']
        for f in self.flips(b, i, p):
            b[f] = p
        b[i] = p
        t, pas, over = 3 - p, 0, 0
        if not self._for(b, t):
            if self._for(b, p):
                pas, t = t, p
            else:
                a, z = b.count(1), b.count(2)
                over = 1 if a > z else 2 if z > a else 3
        return {'b': b, 't': t, 'last': i, 'over': over, 'pass': pas}

    def valid(self, mv):
        return _is_int(mv)


# ---------------------------------------------------------------- Checkers
class Checkers:
    def init(self):
        b = [0] * 64
        for r in range(8):
            for c in range(8):
                if (r + c) % 2 == 1:
                    if r < 3:
                        b[r * 8 + c] = 2
                    elif r > 4:
                        b[r * 8 + c] = 1
        return {'b': b, 't': 1, 'last': [], 'nc': 0, 'over': 0}

    @staticmethod
    def owner(v):
        return ((v - 1) % 2) + 1 if v else 0

    @staticmethod
    def king(v):
        return v > 2

    def _dirs(self, v):
        if self.king(v):
            return [(-1, -1), (-1, 1), (1, -1), (1, 1)]
        return [(-1, -1), (-1, 1)] if self.owner(v) == 1 else [(1, -1), (1, 1)]

    def _crowns(self, v, r):
        return (not self.king(v)) and ((self.owner(v) == 1 and r == 0) or (self.owner(v) == 2 and r == 7))

    def _jumps(self, b, frm, v, path, taken, out):
        any_ = False
        r, c = frm >> 3, frm & 7
        for dr, dc in self._dirs(v):
            mr, mc, lr, lc = r + dr, c + dc, r + 2 * dr, c + 2 * dc
            if lr < 0 or lr > 7 or lc < 0 or lc > 7:
                continue
            mid, land = mr * 8 + mc, lr * 8 + lc
            if b[mid] and self.owner(b[mid]) != self.owner(v) and mid not in taken and (not b[land] or land == path[0]):
                any_ = True
                np_, nt = path + [land], taken + [mid]
                if self._crowns(v, lr):
                    out.append(np_)
                else:
                    self._jumps(b, land, v, np_, nt, out)
        if not any_ and len(path) > 1:
            out.append(path)

    def moves(self, s):
        if s['over']:
            return []
        b, p = s['b'], s['t']
        caps, steps = [], []
        for i in range(64):
            v = b[i]
            if self.owner(v) != p:
                continue
            self._jumps(b, i, v, [i], [], caps)
            r, c = i >> 3, i & 7
            for dr, dc in self._dirs(v):
                y, x = r + dr, c + dc
                if 0 <= y < 8 and 0 <= x < 8 and not b[y * 8 + x]:
                    steps.append([i, y * 8 + x])
        return caps if caps else steps

    def play(self, s, mv):
        b, frm = list(s['b']), mv[0]
        v, p, cap = b[frm], s['t'], False
        b[frm] = 0
        for k in range(1, len(mv)):
            a, z = mv[k - 1], mv[k]
            if abs((z >> 3) - (a >> 3)) == 2:
                b[(((a >> 3) + (z >> 3)) // 2) * 8 + (((a & 7) + (z & 7)) // 2)] = 0
                cap = True
        end = mv[-1]
        nv = v + 2 if self._crowns(v, end >> 3) else v
        b[end] = nv
        ns = {'b': b, 't': 3 - p, 'last': list(mv), 'nc': 0 if (cap or not self.king(v)) else s['nc'] + 1, 'over': 0}
        if not self.moves(ns):
            ns['over'] = p
        elif ns['nc'] >= 80:
            ns['over'] = 3
        return ns

    def valid(self, mv):
        return isinstance(mv, list) and 2 <= len(mv) <= 13 and all(_is_int(x) and 0 <= x < 64 for x in mv)


# ---------------------------------------------------------------- shared wrapper
LABELS = {'connect4': ('Red', 'Yellow'), 'reversi': ('Black', 'White'), 'checkers': ('Red', 'Black')}


class BoardGame:
    """One room's game. Seat 'w' is the first player, 'b' the second (the same seats chess uses)."""
    hidden = False

    def __init__(self, kind, rules):
        self.kind, self.rules = kind, rules
        self.s = rules.init()
        self.history = []

    @property
    def turn(self):
        return 'w' if self.s['t'] == 1 else 'b'

    def move(self, role, mv):
        if self.s['over'] or role != self.turn or not self.rules.valid(mv):
            return False
        if mv not in self.rules.moves(self.s):
            return False
        self.s = self.rules.play(self.s, mv)
        self.history.append(mv)
        return True

    def status(self):
        o = self.s['over']
        if not o:
            return False, '*', ''
        if o == 3:
            return True, '1/2-1/2', 'draw'
        return True, '1-0' if o == 1 else '0-1', 'win'

    def view(self, role):
        return {'state': self.s}

    def summary(self):
        return {'moves': len(self.history)}


def make(kind):
    rules = {'connect4': Connect4, 'reversi': Reversi, 'checkers': Checkers}[kind]()
    return BoardGame(kind, rules)
