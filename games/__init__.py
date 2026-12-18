"""Game registry. Every game here exposes: turn, move(role, mv), status(), view(role), summary(), and optionally bot_turn()."""
from . import board

BOARD = ('connect4', 'reversi', 'checkers')
CARDS = ()          # filled in once the card games are loaded below
LABELS = {'chess': ('White', 'Black'), **board.LABELS}


def make(kind):
    if kind in BOARD:
        return board.make(kind)
    raise KeyError(kind)


def known(kind):
    return kind in BOARD or kind in CARDS
