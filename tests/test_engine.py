"""Sanity check for the server's rules engine: run  python tests/test_engine.py
Compares move counts against the published "perft" reference numbers. Takes a few seconds."""
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
from chess_engine import Chess  # noqa: E402

CASES = [
    ('start position', None, [20, 400, 8902]),
    ('castling / en passant mix', 'r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1', [48, 2039, 97862]),
    ('endgame pins', '8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1', [14, 191, 2812, 43238]),
    ('promotions', 'r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1', [6, 264, 9467]),
]
failed = False
for name, fen, expected in CASES:
    game = Chess(fen) if fen else Chess()
    got = [game.perft(d + 1) for d in range(len(expected))]
    print('%-28s %s' % (name, 'ok' if got == expected else 'FAIL: got %s, expected %s' % (got, expected)))
    failed = failed or got != expected
g = Chess()
for a, b in [('f2', 'f3'), ('e7', 'e5'), ('g2', 'g4'), ('d8', 'h4')]:
    g.move(a, b)
ok = g.status() == (True, '0-1', 'checkmate') and g.san_list()[-1] == 'Qh4#' and Chess().move('e2', 'e5') is None
print('%-28s %s' % ("fool's mate + illegal move", 'ok' if ok else 'FAIL'))
sys.exit(1 if failed or not ok else 0)
