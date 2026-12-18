"""Two-player card games with hidden hands: Crazy Eights, and Color Rush (an original colour-matching game).
The server owns the deck. Each player is sent only their own hand, plus how many cards the other player holds.
Seat 1 is 'w', seat 2 is 'b', as in every other game."""
import random

_RNG = random.SystemRandom()
SUITS = 'SHDC'
RANKS = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A']


def _int(x):
    return type(x) is int


class CardGame:
    kind = None
    hidden = True

    def __init__(self):
        self.t = 1                  # whose turn: 1 or 2
        self.over = 0               # 0 playing, 1 or 2 winner, 3 draw
        self.last = None            # what just happened, for the animations
        self.moves_made = 0
        self.deal()

    @property
    def turn(self):
        return 'w' if self.t == 1 else 'b'

    def status(self):
        if not self.over:
            return False, '*', ''
        if self.over == 3:
            return True, '1/2-1/2', 'draw'
        return True, '1-0' if self.over == 1 else '0-1', 'win'

    def summary(self):
        return {'moves': self.moves_made}

    def _refill(self):
        """Draw pile ran out: shuffle the discard pile (keeping the top card) back in."""
        if not self.draw and len(self.discard) > 1:
            top = self.discard.pop()
            self.draw = self.discard
            self.discard = [top]
            _RNG.shuffle(self.draw)

    def _take(self, seat, n):
        got = 0
        for _ in range(n):
            self._refill()
            if not self.draw:
                break
            self.hands[seat].append(self.draw.pop())
            got += 1
        return got


# ---------------------------------------------------------------- Crazy Eights
class Crazy8(CardGame):
    kind = 'crazy8'

    def deal(self):
        deck = [r + s for s in SUITS for r in RANKS]
        _RNG.shuffle(deck)
        self.hands = {1: [deck.pop() for _ in range(7)], 2: [deck.pop() for _ in range(7)]}
        while deck[-1].startswith('8'):          # never start on an eight
            _RNG.shuffle(deck)
        self.discard = [deck.pop()]
        self.draw = deck
        self.suit = self.discard[-1][-1]
        self.passes = 0

    def _playable(self, seat, c):
        top = self.discard[-1]
        return c.startswith('8') or c[-1] == self.suit or c[:-1] == top[:-1]

    def legal(self, seat):
        return [c for c in dict.fromkeys(self.hands[seat]) if self._playable(seat, c)]

    def move(self, role, mv):
        seat = 1 if role == 'w' else 2
        if self.over or seat != self.t or not isinstance(mv, dict):
            return False
        a = mv.get('a')
        if a == 'play':
            c, s = mv.get('c'), mv.get('s')
            if c not in self.hands[seat] or not self._playable(seat, c):
                return False
            if c.startswith('8'):
                if s not in SUITS:
                    return False
            elif s is not None:
                return False
            self.hands[seat].remove(c)
            self.discard.append(c)
            self.suit = s if c.startswith('8') else c[-1]
            self.passes = 0
            self.last = {'who': seat, 'a': 'play', 'c': c, 's': self.suit}
            if not self.hands[seat]:
                self.over = seat
            else:
                self.t = 3 - seat
        elif a == 'draw':
            if self.legal(seat):                 # you may only draw when you have nothing to play
                return False
            n, found = 0, False
            while True:
                if not self._take(seat, 1):
                    break
                n += 1
                if self._playable(seat, self.hands[seat][-1]):
                    found = True
                    break
            self.last = {'who': seat, 'a': 'draw', 'n': n}
            if found:
                self.passes = 0                  # still your turn: play the card you drew
            else:
                self.last['pass'] = True
                self.passes += 1
                self.t = 3 - seat
                if self.passes >= 2:             # nobody can move: fewest cards wins
                    a1, a2 = len(self.hands[1]), len(self.hands[2])
                    self.over = 1 if a1 < a2 else 2 if a2 < a1 else 3
        else:
            return False
        self.moves_made += 1
        return True

    def view(self, role):
        seat = 1 if role == 'w' else 2 if role == 'b' else 0
        v = {'top': self.discard[-1], 'suit': self.suit, 'deck': len(self.draw), 'last': self.last, 't': self.t, 'over': self.over,
             'counts': {'1': len(self.hands[1]), '2': len(self.hands[2])}, 'hand': list(self.hands[seat]) if seat else [],
             'discards': len(self.discard)}
        if seat and seat == self.t and not self.over:
            v['legal'] = self.legal(seat)
            v['mustDraw'] = not v['legal']
        else:
            v['legal'], v['mustDraw'] = [], False
        if self.over:                            # at the end everyone may see what was left
            v['reveal'] = {'1': list(self.hands[1]), '2': list(self.hands[2])}
        return v

    # ---- the computer
    def bot_move(self, level):
        seat = self.t
        if self.over:
            return False
        legal = self.legal(seat)
        if not legal:
            return self.move(self.turn, {'a': 'draw'})
        hand = self.hands[seat]
        counts = {s: sum(1 for c in hand if c[-1] == s and not c.startswith('8')) for s in SUITS}
        best_suit = max(SUITS, key=lambda s: (counts[s], _RNG.random()))
        if level <= 1:
            c = _RNG.choice(legal)
            return self.move(self.turn, {'a': 'play', 'c': c, 's': (_RNG.choice(SUITS) if c.startswith('8') else None)})
        non8 = [c for c in legal if not c.startswith('8')]
        pool = non8 or legal
        # prefer cards that keep us in (or move us to) the suit we hold the most of
        pick = max(pool, key=lambda c: (counts.get(c[-1], 0) if not c.startswith('8') else 0, RANKS.index(c[:-1]), _RNG.random()))
        return self.move(self.turn, {'a': 'play', 'c': pick, 's': best_suit if pick.startswith('8') else None})


# ---------------------------------------------------------------- Color Rush
COLORS = 'RYGB'
SYMBOLS = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9', 'S', 'V', 'P']      # S skip, V reverse, P draw two


def _crdeck():
    d = []
    for col in COLORS:
        d.append(col + '0')
        for sym in SYMBOLS[1:]:
            d += [col + sym, col + sym]
    d += ['W'] * 4 + ['F'] * 4                                                  # wild, wild draw four
    return d


class ColorRush(CardGame):
    kind = 'colorrush'

    def deal(self):
        deck = _crdeck()
        _RNG.shuffle(deck)
        self.hands = {1: [deck.pop() for _ in range(7)], 2: [deck.pop() for _ in range(7)]}
        while deck[-1] in ('W', 'F') or deck[-1][1] in 'SVP':      # start on a plain number
            _RNG.shuffle(deck)
        self.discard = [deck.pop()]
        self.draw = deck
        self.color = self.discard[-1][0]
        self.drawn = None

    def _playable(self, c):
        if c in ('W', 'F'):
            return True
        top = self.discard[-1]
        return c[0] == self.color or (top not in ('W', 'F') and c[1:] == top[1:])

    def legal(self, seat):
        if self.drawn:
            return [self.drawn] if self.drawn in self.hands[seat] else []
        return [c for c in dict.fromkeys(self.hands[seat]) if self._playable(c)]

    def move(self, role, mv):
        seat = 1 if role == 'w' else 2
        if self.over or seat != self.t or not isinstance(mv, dict):
            return False
        opp = 3 - seat
        a = mv.get('a')
        if a == 'play':
            c, col = mv.get('c'), mv.get('s')
            if c not in self.legal(seat):
                return False
            wild = c in ('W', 'F')
            if wild and col not in COLORS:
                return False
            if not wild and col is not None:
                return False
            self.hands[seat].remove(c)
            self.discard.append(c)
            self.color = col if wild else c[0]
            self.drawn = None
            fx, took = None, 0
            if c == 'F':
                took, fx = self._take(opp, 4), 'draw4'
            elif c[1:] == 'P':
                took, fx = self._take(opp, 2), 'draw2'
            elif c[1:] == 'S':
                fx = 'skip'
            elif c[1:] == 'V':
                fx = 'reverse'
            self.last = {'who': seat, 'a': 'play', 'c': c, 's': self.color, 'fx': fx, 'took': took}
            if not self.hands[seat]:
                self.over = seat
            elif fx:                              # with two players every special card gives you another go
                pass
            else:
                self.t = opp
        elif a == 'draw':
            if self.drawn or self.legal(seat):
                return False
            n = self._take(seat, 1)
            c = self.hands[seat][-1] if n else None
            self.last = {'who': seat, 'a': 'draw', 'n': n}
            if c and self._playable(c):
                self.drawn = c                    # you may play the card you just drew, or keep it
            else:
                self.last['pass'] = True
                self.t = opp
        elif a == 'pass':
            if not self.drawn:
                return False
            self.drawn = None
            self.last = {'who': seat, 'a': 'keep'}
            self.t = opp
        else:
            return False
        self.moves_made += 1
        return True

    def view(self, role):
        seat = 1 if role == 'w' else 2 if role == 'b' else 0
        v = {'top': self.discard[-1], 'color': self.color, 'deck': len(self.draw), 'last': self.last, 't': self.t, 'over': self.over,
             'counts': {'1': len(self.hands[1]), '2': len(self.hands[2])}, 'hand': list(self.hands[seat]) if seat else [],
             'drawn': self.drawn if seat and seat == self.t else None, 'discards': len(self.discard)}
        if seat and seat == self.t and not self.over:
            v['legal'] = self.legal(seat)
            v['mustDraw'] = not self.drawn and not v['legal']
            v['canKeep'] = bool(self.drawn)
        else:
            v['legal'], v['mustDraw'], v['canKeep'] = [], False, False
        if self.over:
            v['reveal'] = {'1': list(self.hands[1]), '2': list(self.hands[2])}
        return v

    def bot_move(self, level):
        seat = self.t
        if self.over:
            return False
        legal = self.legal(seat)
        if not legal:
            return self.move(self.turn, {'a': 'draw'})
        hand = self.hands[seat]
        counts = {c: sum(1 for x in hand if x[0] == c) for c in COLORS}
        best = max(COLORS, key=lambda c: (counts[c], _RNG.random()))
        if level <= 1:
            c = _RNG.choice(legal)
            return self.move(self.turn, {'a': 'play', 'c': c, 's': (_RNG.choice(COLORS) if c in ('W', 'F') else None)})
        plain = [c for c in legal if c not in ('W', 'F')]
        opp_low = len(self.hands[3 - seat]) <= 2
        pool = plain or legal
        if opp_low:                                # make them draw rather than let them go out
            hit = [c for c in legal if c == 'F' or c[1:] in ('P', 'S', 'V')]
            pool = hit or pool

        def score(c):
            if c in ('W', 'F'):
                return (-1, 0, _RNG.random())
            return (1 if c[1:] in ('P', 'S', 'V') and opp_low else 0, counts.get(c[0], 0), _RNG.random())
        pick = max(pool, key=score)
        return self.move(self.turn, {'a': 'play', 'c': pick, 's': best if pick in ('W', 'F') else None})


def make(kind):
    return {'crazy8': Crazy8, 'colorrush': ColorRush}[kind]()
