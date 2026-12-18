#!/usr/bin/env python3
"""Classroom Chess server. Python 3.7+ standard library only: nothing to install.

    python server.py           ->  http://<this computer's IP>:3000
    python server.py 8080      ->  custom port

What it does:
  - serves the web app from ./public
  - keeps online game rooms in memory (nothing is written to disk, no accounts)
  - validates EVERY online move with its own rules engine, so nobody can cheat
  - pushes live updates to players with Server-Sent Events (plain HTTP, any modern browser)
"""
import json
import os
import queue
import secrets
import socket
import sys
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, unquote, urlparse

from chess_engine import Chess

PORT = int(os.environ.get('PORT') or (sys.argv[1] if len(sys.argv) > 1 else 3000))
HOST = os.environ.get('HOST', '0.0.0.0')
PUBLIC = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'public')
MAX_ROOMS = 500
ROOM_IDLE = 3 * 60 * 60      # finished or abandoned rooms vanish after 3 hours idle
WAITING_GRACE = 3 * 60       # an unjoined game disappears 3 minutes after its creator leaves
KEEPALIVE = 5                # seconds between heartbeats; also how fast a closed tab is noticed

MIME = {'.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
        '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.json': 'application/json',
        '.txt': 'text/plain; charset=utf-8'}

ROOMS = {}
LOCK = threading.RLock()     # guards ROOMS and everything inside a room


import games as arcade          # the non-chess games


# ---------- helpers ----------
with open(os.path.join(PUBLIC, 'names.json'), encoding='utf-8') as _fh:
    NAMES = json.load(_fh)                      # the same word lists the browser uses
NUMBERS = [n for n in range(10, 100) if n != 69]


def random_name():
    return secrets.choice(NAMES['first']) + secrets.choice(NAMES['second']) + str(secrets.choice(NUMBERS))


def clean_name(s):
    """Students cannot type their own names: accept only a name built from the word lists, else hand out a new one."""
    s = str(s or '')
    if len(s) <= 40 and s[-2:].isdigit() and int(s[-2:]) in NUMBERS:
        for first in NAMES['first']:
            if s.startswith(first) and s[len(first):-2] in NAMES['second']:
                return s
    return random_name()


def new_code():
    for _ in range(200):
        c = str(1000 + secrets.randbelow(9000))   # digits only, so a code can never spell something rude
        if c not in ROOMS:
            return c
    return None


def lan_addresses():
    ips = []
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.connect(('10.255.255.255', 1))          # no packet is sent; this just asks the OS which adapter it would use
        ips.append(s.getsockname()[0])
        s.close()
    except OSError:
        pass
    try:
        for ip in socket.gethostbyname_ex(socket.gethostname())[2]:
            if ip not in ips:
                ips.append(ip)
    except OSError:
        pass
    return [ip for ip in ips if not ip.startswith('127.') and ip != '0.0.0.0']


# ---------- rooms ----------
def make_room(name, color_pref, kind='chess', vs_bot=None):
    code = new_code()
    if code is None:
        return None
    host = color_pref if color_pref in ('w', 'b') else secrets.choice('wb')
    tok = secrets.token_hex(12)
    room = {'code': code, 'kind': kind, 'last_active': time.time(), 'host_left_at': None,
            'players': {'w': None, 'b': None}, 'spectators': {},
            'game': Chess() if kind == 'chess' else arcade.make(kind), 'status': 'waiting', 'result': '*', 'reason': '', 'draw_offer': None,
            'rematch': {'w': False, 'b': False}, 'last': None, 'bot': None}
    room['players'][host] = {'token': tok, 'name': name, 'q': None}
    if vs_bot:                                              # a computer opponent that lives on the server (card games)
        other = 'b' if host == 'w' else 'w'
        room['players'][other] = {'token': None, 'name': random_name(), 'q': None, 'bot': True}
        room['bot'] = {'seat': other, 'level': vs_bot}
        room['status'] = 'playing'
        bot_run(room)
    ROOMS[code] = room
    return room, tok, host


def bot_run(room):
    """Let the computer take its turns (a turn can be several moves, e.g. draw then play)."""
    bot = room['bot']
    if not bot:
        return
    g = room['game']
    for _ in range(40):
        if room['status'] != 'playing' or g.turn != bot['seat']:
            break
        if not g.bot_move(bot['level']):
            break
        over, result, reason = g.status()
        if over:
            finish(room, result, reason)
            break


def find_client(room, tok):
    for c in ('w', 'b'):
        p = room['players'][c]
        if p and p['token'] == tok:
            return c, p
    s = room['spectators'].get(tok)
    if s:
        return 's', s
    return None, None


def watching(room):
    return sum(1 for s in room['spectators'].values() if s['q'] is not None)


def state_payload(room, role):
    g, pl = room['game'], room['players']
    base = {'code': room['code'], 'kind': room['kind'], 'you': role, 'status': room['status'],
            'names': {c: (pl[c]['name'] if pl[c] else None) for c in 'wb'},
            'connected': {c: bool(pl[c] and (pl[c].get('bot') or pl[c]['q'] is not None)) for c in 'wb'},
            'result': room['result'], 'reason': room['reason'], 'rematch': room['rematch'], 'spectators': watching(room),
            'bot': bool(room['bot']), 'botSeat': room['bot']['seat'] if room['bot'] else None}
    if room['kind'] != 'chess':
        base.update(view=g.view(role), turn=g.turn, moves=g.summary()['moves'])
        return base
    base.update(fen=g.fen(), turn='w' if g.turn == 1 else 'b', history=g.san_list(), last=room['last'],
                check=room['status'] == 'playing' and g.in_check(), drawOffer=room['draw_offer'])
    return base


def sse(room, role):
    return ('event: state\ndata: ' + json.dumps(state_payload(room, role)) + '\n\n').encode()


def broadcast(room):
    room['last_active'] = time.time()
    for c in 'wb':
        p = room['players'][c]
        if p and p['q'] is not None:
            p['q'].put(sse(room, c))
    for s in room['spectators'].values():
        if s['q'] is not None:
            s['q'].put(sse(room, 's'))


def finish(room, result, reason):
    room.update(status='over', result=result, reason=reason, draw_offer=None, rematch={'w': False, 'b': False})


class Handler(BaseHTTPRequestHandler):
    server_version = 'ClassroomChess/1.0'

    def log_message(self, *args):   # keep the console quiet
        pass

    def send_json(self, code, obj):
        body = json.dumps(obj).encode()
        self.send_response(code)
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Content-Length', str(len(body)))
        self.send_header('Cache-Control', 'no-store')
        self.end_headers()
        self.wfile.write(body)

    # ---------- GET ----------
    def do_GET(self):
        try:
            url = urlparse(self.path)
            if url.path == '/api/info':
                return self.send_json(200, {'urls': ['http://%s:%d' % (ip, PORT) for ip in lan_addresses()], 'port': PORT})
            if url.path == '/api/lobby':
                return self.lobby(parse_qs(url.query))
            if url.path == '/api/events':
                return self.events(parse_qs(url.query))
            if url.path.startswith('/api/'):
                return self.send_json(404, {'error': 'Not found'})
            return self.static(url.path)
        except (BrokenPipeError, ConnectionError, OSError):
            pass

    do_HEAD = do_GET

    def lobby(self, qs):
        kind = (qs.get('kind') or ['chess'])[0]
        open_games, active = [], []
        with LOCK:
            for r in ROOMS.values():
                if r['kind'] != kind:
                    continue
                pl = r['players']
                if r['status'] == 'waiting':
                    host_color = 'w' if pl['w'] else 'b'
                    open_games.append({'code': r['code'], 'host': pl[host_color]['name'], 'hostColor': host_color})
                elif r['status'] == 'playing':
                    moves = len(r['game'].history) if kind == 'chess' else r['game'].summary()['moves']
                    active.append({'code': r['code'], 'white': pl['w']['name'], 'black': pl['b']['name'],
                                   'moves': moves, 'watching': watching(r), 'bot': bool(r['bot'])})
        self.send_json(200, {'open': open_games, 'active': active})

    def events(self, qs):
        code = (qs.get('code') or [''])[0]
        tok = (qs.get('token') or [''])[0]
        q = queue.Queue()
        with LOCK:
            room = ROOMS.get(code)
            role, ref = find_client(room, tok) if room else (None, None)
            if not ref:
                self.send_response(404)
                self.send_header('Content-Length', '0')
                self.end_headers()
                return
            old = ref['q']
            ref['q'] = q
            if old is not None:
                old.put(None)                     # tell this client's previous connection (e.g. before a refresh) to stop
            room['host_left_at'] = None
            first = sse(room, role)
        self.send_response(200)
        self.send_header('Content-Type', 'text/event-stream')
        self.send_header('Cache-Control', 'no-cache, no-transform')
        self.send_header('X-Accel-Buffering', 'no')
        self.end_headers()
        try:
            self.wfile.write(b'retry: 1500\n\n' + first)
            self.wfile.flush()
            with LOCK:
                broadcast(room)
            while True:
                try:
                    item = q.get(timeout=KEEPALIVE)
                except queue.Empty:
                    item = b': ka\n\n'
                if item is None:
                    break
                self.wfile.write(item)
                self.wfile.flush()
        except (BrokenPipeError, ConnectionError, OSError):
            pass
        finally:
            with LOCK:
                if ref['q'] is q:
                    ref['q'] = None
                    r2, _ = find_client(room, tok)
                    if r2 != 's' and room['status'] == 'waiting':
                        room['host_left_at'] = time.time()
                    if ROOMS.get(code) is room:
                        broadcast(room)

    def static(self, path):
        rel = unquote(path).lstrip('/') or 'index.html'
        full = os.path.normpath(os.path.join(PUBLIC, rel))
        if not full.startswith(PUBLIC + os.sep) or not os.path.isfile(full):
            self.send_response(404)
            self.send_header('Content-Type', 'text/plain')
            self.send_header('Content-Length', '9')
            self.end_headers()
            if self.command != 'HEAD':
                self.wfile.write(b'Not found')
            return
        with open(full, 'rb') as fh:
            data = fh.read()
        self.send_response(200)
        self.send_header('Content-Type', MIME.get(os.path.splitext(full)[1].lower(), 'application/octet-stream'))
        self.send_header('Content-Length', str(len(data)))
        self.send_header('Cache-Control', 'no-cache')
        self.end_headers()
        if self.command != 'HEAD':
            self.wfile.write(data)

    # ---------- POST ----------
    def do_POST(self):
        try:
            try:
                length = int(self.headers.get('Content-Length') or 0)
            except ValueError:
                length = -1
            if length < 0 or length > 4096:
                return self.send_json(413, {'error': 'Too big'})
            try:
                body = json.loads(self.rfile.read(length).decode('utf-8') or '{}')
                if not isinstance(body, dict):
                    raise ValueError
            except (ValueError, UnicodeDecodeError):
                return self.send_json(400, {'error': 'Bad JSON'})
            with LOCK:
                code, obj = self.route(urlparse(self.path).path, body)
            self.send_json(code, obj)
        except (BrokenPipeError, ConnectionError, OSError):
            pass

    def route(self, path, body):
        if path == '/api/create':
            if len(ROOMS) >= MAX_ROOMS:
                return 503, {'error': 'Server is full. Try again in a bit.'}
            kind = str(body.get('kind') or 'chess')
            if kind != 'chess' and not arcade.known(kind):
                return 400, {'error': 'Unknown game.'}
            bot = body.get('bot')
            bot = bot if (kind != 'chess' and type(bot) is int and 1 <= bot <= 6) else None
            made = make_room(clean_name(body.get('name')), body.get('color'), kind, bot)
            if not made:
                return 503, {'error': 'No room codes left.'}
            room, tok, color = made
            return 200, {'code': room['code'], 'token': tok, 'color': color, 'kind': room['kind']}

        room = ROOMS.get(str(body.get('code') or ''))
        if not room:
            return 404, {'error': 'That game no longer exists.'}

        if path == '/api/join':
            want = body.get('kind')
            if want and want != room['kind']:
                titles = {'chess': 'Chess', 'connect4': 'Connect Four', 'reversi': 'Reversi', 'checkers': 'Checkers',
                          'crazy8': 'Crazy Eights', 'colorrush': 'Color Rush'}
                return 409, {'error': 'That code is for a game of %s. Pick %s on the home screen to join it.' % (titles.get(room['kind'], room['kind']), titles.get(room['kind'], 'that game'))}
            name, tok = clean_name(body.get('name')), secrets.token_hex(12)
            seat = 'w' if not room['players']['w'] else ('b' if not room['players']['b'] else None)
            if seat and not body.get('watch'):
                room['players'][seat] = {'token': tok, 'name': name, 'q': None}
                room['status'] = 'playing'
                broadcast(room)
                return 200, {'code': room['code'], 'token': tok, 'color': seat, 'kind': room['kind']}
            if room['status'] == 'waiting':
                return 409, {'error': 'Nobody is playing yet.'}
            room['spectators'][tok] = {'name': name, 'q': None}
            return 200, {'code': room['code'], 'token': tok, 'color': 's', 'kind': room['kind']}

        role, me = find_client(room, str(body.get('token') or ''))
        if not me:
            return 403, {'error': 'You are not part of this game.'}
        room['last_active'] = time.time()
        game = room['game']

        if path == '/api/move':
            if role == 's':
                return 403, {'error': 'Spectators cannot move.'}
            if room['status'] != 'playing':
                return 409, {'error': 'The game is not in progress.'}
            if ('w' if game.turn == 1 else 'b') != role if room['kind'] == 'chess' else game.turn != role:
                return 409, {'error': 'Not your turn.'}
            if room['kind'] != 'chess':
                if not game.move(role, body.get('move')):
                    return 400, {'error': 'That move is not allowed.'}
                over, result, reason = game.status()
                if over:
                    finish(room, result, reason)
                else:
                    bot_run(room)
                broadcast(room)
                return 200, {'ok': True}
            rec = game.move(body.get('from'), body.get('to'), body.get('promotion'))
            if not rec:
                return 400, {'error': 'Illegal move.'}
            room['last'] = {'from': rec['from'], 'to': rec['to']}
            room['draw_offer'] = None
            over, result, reason = game.status()
            if over:
                finish(room, result, reason)
            broadcast(room)
            return 200, {'ok': True}

        if path == '/api/action':
            a = str(body.get('action') or '')
            if a == 'cancel':                         # creator withdraws an unjoined game
                if room['status'] == 'waiting' and role != 's':
                    ROOMS.pop(room['code'], None)
                    if me['q'] is not None:
                        me['q'].put(None)
                return 200, {'ok': True}
            if role == 's':
                return 403, {'error': 'Spectators cannot do that.'}
            opp = 'b' if role == 'w' else 'w'
            if room['status'] == 'playing':
                if a == 'resign':
                    finish(room, '0-1' if role == 'w' else '1-0', 'resignation')
                elif a in ('offerDraw', 'acceptDraw', 'declineDraw') and room['kind'] != 'chess':
                    return 400, {'error': 'Not available in this game.'}
                elif a == 'offerDraw':
                    if not room['draw_offer']:
                        room['draw_offer'] = role
                elif a == 'acceptDraw':
                    if room['draw_offer'] == opp:
                        finish(room, '1/2-1/2', 'agreement')
                elif a == 'declineDraw':
                    if room['draw_offer'] == opp:
                        room['draw_offer'] = None
                else:
                    return 400, {'error': 'Unknown action.'}
            elif room['status'] == 'over' and a == 'rematch':
                room['rematch'][role] = True
                if room['bot']:
                    room['rematch'][room['bot']['seat']] = True
                if room['rematch']['w'] and room['rematch']['b']:     # swap colors and go again
                    pl = room['players']
                    pl['w'], pl['b'] = pl['b'], pl['w']
                    if room['bot']:
                        room['bot']['seat'] = 'b' if room['bot']['seat'] == 'w' else 'w'
                    room.update(game=Chess() if room['kind'] == 'chess' else arcade.make(room['kind']), status='playing', result='*',
                                reason='', draw_offer=None, rematch={'w': False, 'b': False}, last=None)
                    bot_run(room)
            else:
                return 409, {'error': 'Not available right now.'}
            broadcast(room)
            return 200, {'ok': True}

        return 404, {'error': 'Not found'}


def housekeeping():
    while True:
        time.sleep(60)
        now = time.time()
        with LOCK:
            for code, r in list(ROOMS.items()):
                clients = [r['players']['w'], r['players']['b']] + list(r['spectators'].values())
                anyone = any(c and c['q'] is not None for c in clients if not c.get('bot'))
                if (r['status'] == 'waiting' and r['host_left_at'] and now - r['host_left_at'] > WAITING_GRACE) \
                        or (now - r['last_active'] > ROOM_IDLE and not anyone) \
                        or now - r['last_active'] > 24 * 3600:
                    del ROOMS[code]
                    for c in clients:
                        if c and c['q'] is not None:
                            c['q'].put(None)


class Server(ThreadingHTTPServer):
    daemon_threads = True
    request_queue_size = 128                 # a whole class hitting Enter at once
    allow_reuse_address = os.name != 'nt'    # on Windows this would let two copies share a port silently


def main():
    try:
        httpd = Server((HOST, PORT), Handler)
    except OSError:
        print('\n  Port %d is already in use. Close the other copy, or run:  python server.py %d\n' % (PORT, PORT + 1))
        return 1
    threading.Thread(target=housekeeping, daemon=True).start()
    ips = lan_addresses()
    print('\n  Classroom Chess is running.\n')
    print('  Students open this in their browser:')
    if ips:
        for ip in ips:
            print('      http://%s:%d' % (ip, PORT))
    else:
        print('      (no network found - is this computer on wifi or ethernet?)')
    print('\n  On this computer:  http://localhost:%d' % PORT)
    print('  Leave this window open while students play. Close it (or press Ctrl+C) to stop.\n')
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        print('\n  Stopped.')
    return 0


if __name__ == '__main__':
    sys.exit(main())
