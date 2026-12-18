/* Classroom Chess: browser app. Modes: vs computer, two players on one screen, online on the local network. */
(() => {
  'use strict';
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
  const AI = window.ChessAI;
  const store = {
    get(k, d) { try { const v = localStorage.getItem('cc.' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem('cc.' + k, JSON.stringify(v)); } catch (e) { /* private mode */ } },
  };
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const CNAME = { w: 'White', b: 'Black' };
  const SKINS = [['classic', 'Classic', '#ebecd0', '#739552'], ['walnut', 'Walnut', '#e9cfa3', '#a36f3e'], ['ocean', 'Ocean', '#dce9f3', '#5a8cb7'],
    ['midnight', 'Midnight neon', '#7df9ff', '#2a3042'], ['royal', 'Blue and gold', '#ffd24d', '#2f5597'],
    ['disco', 'Disco dance floor (animated)', '#ff3399', '#33ccff'], ['space', 'Outer space (animated)', '#8fa3e8', '#070b1d']];

  const S = {
    mode: null, game: null, orient: 'w', my: null, human: 'w', level: store.get('level', 3),
    thinking: false, sel: null, targets: new Map(), last: null, hint: null, over: null,
    online: null, pending: false, legal: [], legalSig: '', history: [],
    modalKind: null, reqId: 0, worker: null, cbs: {}, netDown: false, renderedOrient: null,
  };

  // ================= small UI helpers =================
  let toastTimer = null;
  function toast(msg) {
    const t = $('#toast'); t.textContent = msg; t.classList.remove('hidden');
    clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.add('hidden'), 3500);
  }
  function openModal(kind, build) {
    const box = $('#modal-box'); box.innerHTML = ''; build(box);
    S.modalKind = kind; $('#modal').classList.remove('hidden');
    const b = $('button', box); if (b) b.focus();
  }
  function closeModal() { S.modalKind = null; $('#modal').classList.add('hidden'); }
  function confirmBox(title, text, okLabel, onOk) {
    openModal('confirm', (box) => {
      box.append(el('h2', '', title), el('p', '', text));
      const st = el('div', 'stack');
      const ok = el('button', 'btn primary', okLabel); ok.onclick = () => { closeModal(); onOk(); };
      const no = el('button', 'btn', 'Cancel'); no.onclick = closeModal;
      st.append(ok, no); box.append(st);
    });
  }
  async function api(path, body) {
    let res;
    try { res = await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }); }
    catch (e) { throw new Error('Cannot reach the chess server.'); }
    let j = {}; try { j = await res.json(); } catch (e) { /* ignore */ }
    if (!res.ok) throw new Error(j.error || 'Something went wrong.');
    return j;
  }
  // Names are generated, never typed: slang word + chess word + two digits. The server only accepts names of this shape.
  let NAMES = null;
  const pick = (a) => a[Math.floor(Math.random() * a.length)];
  function validName(n) {
    if (!NAMES || typeof n !== 'string' || !/[1-9]\d$/.test(n) || n.slice(-2) === '69') return false;
    return NAMES.first.some((f) => n.startsWith(f) && NAMES.second.includes(n.slice(f.length, -2)));
  }
  function newName() {
    if (!NAMES) return;
    let num; do { num = 10 + Math.floor(Math.random() * 90); } while (num === 69);
    S.name = pick(NAMES.first) + pick(NAMES.second) + num;
    store.set('name', S.name); $('#name').textContent = S.name;
  }
  const getName = () => S.name || 'Player';
  const turnColor = () => (S.game.turn === 1 ? 'w' : 'b');
  function show(screen) {
    $('#home').classList.toggle('hidden', screen !== 'home');
    $('#game').classList.toggle('hidden', screen !== 'game');
    $('#arc').classList.toggle('hidden', screen !== 'arc');
  }

  // ================= look: 2D / 3D and skins =================
  const reduceMotion = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const glOn = () => document.body.dataset.view === 'gl';
  function mountLook() {
    $$('[data-look]').forEach((c) => {
      const seg = el('div', 'seg');
      for (const v of ['2d', '3d']) { const b = el('button', '', v.toUpperCase()); b.dataset.view = v; b.onclick = () => setLook('view', v); seg.append(b); }
      const sw = el('div', 'swatches');
      for (const [id, label, a, b2] of SKINS) {
        const b = el('button', 'sw'); b.dataset.skin = id; b.title = label; b.setAttribute('aria-label', label + ' skin');
        b.style.background = `linear-gradient(135deg, ${a} 50%, ${b2} 50%)`;
        b.onclick = () => setLook('skin', id); sw.append(b);
      }
      const ps = el('select', 'pick'); ps.dataset.piecepick = '1'; ps.setAttribute('aria-label', 'Piece set');
      for (const [id, label] of window.PIECE_SETS) { const o = el('option', '', label); o.value = id; ps.append(o); }
      ps.onchange = () => setLook('pieces', ps.value);
      c.append(el('span', 'lbl', 'View'), seg, el('span', 'lbl', 'Skin'), sw, el('span', 'lbl', 'Pieces'), ps);
    });
    applyLook();
  }
  function setLook(k, v) { stopSpin(); store.set(k, v); applyLook(); render(); }
  function applyLook() {
    const view = store.get('view', '2d') === '3d' ? '3d' : '2d';
    let skin = store.get('skin', 'classic'); if (!SKINS.some((s) => s[0] === skin)) skin = 'classic';
    document.body.dataset.skin = skin;
    let pieces = store.get('pieces', 'classic'); if (!window.PIECE_SETS.some((p) => p[0] === pieces)) pieces = 'classic';
    if (document.body.dataset.pieces !== pieces) { document.body.dataset.pieces = pieces; sqEls.forEach((d) => { d._pc = null; }); }   // redraw every piece
    $$('[data-look] [data-piecepick]').forEach((b) => { b.value = pieces; });
    // 3D uses real models drawn with WebGL. If this device cannot do WebGL, fall back to the tilted flat board ('3d').
    if (view === '3d' && S.gl === undefined) {
      S.gl = !!(window.Board3D && Board3D.init($('#board3d')));
      if (S.gl) { Board3D.noAnim = reduceMotion; Board3D.onLost = () => { S.gl = false; applyLook(); render(); }; }
    }
    document.body.dataset.view = view === '3d' && S.gl ? 'gl' : view;
    if (S.gl) { Board3D.setPieces(pieces); Board3D.refreshSkin(); }
    $$('[data-look] [data-view]').forEach((b) => b.classList.toggle('on', b.dataset.view === view));
    $$('[data-look] [data-skin]').forEach((b) => b.classList.toggle('on', b.dataset.skin === skin));
  }

  // ================= home screen =================
  let lobbyTimer = null;
  function initHome() {
    fetch('names.json').then((r) => r.json()).then((n) => {
      NAMES = n;
      const saved = store.get('name', '');
      if (validName(saved)) { S.name = saved; $('#name').textContent = saved; } else newName();
    }).catch(() => {});
    $('#name-new').onclick = newName;

    const lv = $('#levels');
    for (let l = 1; l <= 6; l++) {
      const b = el('button'); b.dataset.l = l;
      b.append(el('b', '', l), el('span', '', AI.LEVELS[l].name));
      b.onclick = () => { S.level = l; store.set('level', l); paintLevels(); };
      lv.append(b);
    }
    paintLevels();

    $$('.seg[data-key]').forEach((seg) => {
      const key = seg.dataset.key;
      const set = (v) => { seg.dataset.value = v; store.set(key, v); $$('button', seg).forEach((b) => b.classList.toggle('on', b.dataset.v === v)); };
      $$('button', seg).forEach((b) => { b.onclick = () => set(b.dataset.v); });
      set(store.get(key, key === 'aiColor' ? 'w' : 'random'));
    });
    const af = $('#autoflip'); af.checked = store.get('autoflip', false); af.onchange = () => store.set('autoflip', af.checked);

    $('#start-ai').onclick = startAI;
    $('#start-local').onclick = startLocal;
    $('#create-game').onclick = async () => {
      try { const c = $('#online-color').dataset.value; connectOnline(await api('/api/create', { name: getName(), color: c })); }
      catch (e) { toast(e.message); }
    };
    const jc = $('#join-code');
    jc.addEventListener('input', () => { jc.value = jc.value.replace(/\D/g, '').slice(0, 4); });
    jc.addEventListener('keydown', (e) => { if (e.key === 'Enter') $('#join-btn').click(); });
    $('#join-btn').onclick = () => { if (jc.value.length === 4) joinGame(jc.value, false); else toast('Enter the 4-digit game code.'); };

    fetch('/api/info').then((r) => r.json()).then((i) => {
      if (!i.urls || !i.urls.length) return;
      const n = $('#netinfo'); n.textContent = 'Join at '; n.append(el('b', '', i.urls[0])); n.title = i.urls.join('\n');
    }).catch(() => {});
  }
  function paintLevels() {
    $$('#levels button').forEach((b) => b.classList.toggle('on', +b.dataset.l === S.level));
    $('#level-blurb').textContent = AI.LEVELS[S.level].blurb;
  }
  async function joinGame(code, watch) {
    try { connectOnline(await api('/api/join', { code, name: getName(), watch, kind: 'chess' })); }
    catch (e) { toast(e.message); }
  }
  async function pollLobby() {
    if ($('#home').classList.contains('hidden')) return;
    let data;
    try { data = await (await fetch('/api/lobby?kind=chess')).json(); }
    catch (e) { data = null; }
    const open = $('#open-list'), act = $('#active-list'); open.innerHTML = ''; act.innerHTML = '';
    if (!data) { open.append(el('li', 'empty', 'Cannot reach the chess server.')); return; }
    if (!data.open.length) open.append(el('li', 'empty', 'None yet. Create one!'));
    for (const g of data.open) {
      const li = el('li'); li.append(el('span', '', `${g.host} (plays ${CNAME[g.hostColor]})`));
      const b = el('button', 'btn', 'Join'); b.onclick = () => joinGame(g.code, false); li.append(b); open.append(li);
    }
    if (!data.active.length) act.append(el('li', 'empty', 'None right now.'));
    for (const g of data.active) {
      const li = el('li'); li.append(el('span', '', `${g.white} vs ${g.black} · move ${Math.floor(g.moves / 2) + 1}`));
      const b = el('button', 'btn', 'Watch'); b.onclick = () => joinGame(g.code, true); li.append(b); act.append(li);
    }
  }
  function goHome() {
    resetSession();
    try { sessionStorage.removeItem('cc.online'); } catch (e) { /* ignore */ }
    closeModal(); show('home'); pollLobby();
  }

  // ================= session setup =================
  function resetSession() {
    stopSpin();
    S.reqId++;
    if (S.worker) { S.worker.terminate(); S.worker = null; }
    S.cbs = {};
    if (S.online && S.online.es) S.online.es.close();
    Object.assign(S, { mode: null, online: null, thinking: false, sel: null, last: null, hint: null, over: null, pending: false, history: [], netDown: false, legalSig: '' });
    S.targets = new Map();
  }
  function startAI() {
    const pref = $('#ai-color').dataset.value;
    resetSession();
    S.mode = 'ai'; S.human = pref === 'random' ? (Math.random() < 0.5 ? 'w' : 'b') : pref;
    S.my = S.human; S.orient = S.human; S.game = new Chess();
    closeModal(); show('game'); render();
    if (S.human === 'b') requestAI('move');
  }
  function startLocal() {
    resetSession();
    S.mode = 'local'; S.my = 'both'; S.orient = 'w'; S.game = new Chess();
    closeModal(); show('game'); render();
  }

  // ================= online =================
  let unloading = false;
  window.addEventListener('beforeunload', () => { unloading = true; });
  window.addEventListener('pagehide', () => { unloading = true; });
  window.addEventListener('pageshow', () => { unloading = false; });
  function connectOnline(info) {
    resetSession();
    S.mode = 'online'; S.my = info.color; S.orient = info.color === 'b' ? 'b' : 'w'; S.game = new Chess();
    S.online = { code: info.code, token: info.token, es: null, state: null, got: false, overKey: '' };
    try { sessionStorage.setItem('cc.online', JSON.stringify({ code: info.code, token: info.token, color: info.color })); } catch (e) { /* ignore */ }
    closeModal(); show('game'); render();
    const o = S.online;
    const es = new EventSource(`/api/events?code=${encodeURIComponent(info.code)}&token=${encodeURIComponent(info.token)}`);
    o.es = es;
    es.addEventListener('state', (e) => { if (S.online === o) onState(JSON.parse(e.data)); });
    es.onerror = () => {
      if (S.online !== o || unloading) return;   // a page refresh closes the stream; that is not a dead game
      if (es.readyState === 2) { toast(o.got ? 'This game has ended on the server.' : 'That game no longer exists.'); goHome(); }
      else { S.netDown = true; renderPanel(); }
    };
  }
  function onState(st) {
    const o = S.online; o.got = true; o.state = st; S.netDown = false;
    if (st.you !== S.my) { S.my = st.you; if (st.you === 'w' || st.you === 'b') S.orient = st.you; }
    try { S.game = new Chess(st.fen); } catch (e) { return; }
    S.history = st.history; S.last = st.last; S.pending = false; S.sel = null; S.targets = new Map();
    S.over = st.status === 'over' ? { result: st.result, reason: st.reason } : null;
    render();
    if (S.over) {
      const key = st.history.length + st.result + st.reason;
      if (o.overKey !== key) { o.overKey = key; showOver(); }
      else if (S.modalKind === 'over') showOver();
    } else { o.overKey = ''; if (S.modalKind === 'over') closeModal(); }
  }
  function act(action) {
    return api('/api/action', { code: S.online.code, token: S.online.token, action }).catch((e) => toast(e.message));
  }
  const isPlayer = () => S.mode === 'online' && (S.my === 'w' || S.my === 'b');
  const onlineStatus = () => (S.online && S.online.state ? S.online.state.status : 'connecting');

  // ================= computer opponent =================
  function ensureWorker() {
    if (S.worker || S.workerBroken) return;
    try {
      S.worker = new Worker('ai-worker.js');
      S.worker.onmessage = (e) => { const cb = S.cbs[e.data.id]; delete S.cbs[e.data.id]; if (cb) cb(e.data.move); };
      S.worker.onerror = () => { S.workerBroken = true; S.worker = null; const cbs = S.cbs; S.cbs = {}; Object.values(cbs).forEach((cb) => cb(undefined)); };
    } catch (e) { S.workerBroken = true; }
  }
  function requestAI(kind) {
    const id = ++S.reqId, fen = S.game.fen(), level = kind === 'hint' ? 4 : S.level, t0 = Date.now();
    if (kind === 'move') { S.thinking = true; render(); }
    const done = (move) => {
      if (id !== S.reqId) return;
      if (move === undefined) move = AI.choose(new Chess(fen), Math.min(level, 4)); // worker failed: think on the page instead
      setTimeout(() => {
        if (id !== S.reqId || S.mode !== 'ai') return;
        if (kind === 'hint') { S.hint = move; render(); return; }
        S.thinking = false;
        if (move && S.game.move(move)) S.last = { from: move.from, to: move.to };
        afterLocalMove();
      }, kind === 'move' ? Math.max(0, 450 - (Date.now() - t0)) : 0);
    };
    ensureWorker();
    if (S.worker) { S.cbs[id] = done; S.worker.postMessage({ id, fen, level }); }
    else setTimeout(() => done(undefined), 30);
  }

  // ================= moves =================
  function canInteract() {
    if (!S.game || S.over || S.thinking || S.pending) return false;
    if (S.mode === 'local') return true;
    if (S.mode === 'ai') return turnColor() === S.human;
    return onlineStatus() === 'playing' && S.my === turnColor();
  }
  function legalMoves() {
    const sig = S.game.fen();
    if (sig !== S.legalSig) { S.legalSig = sig; S.legal = S.game.moves(); }
    return S.legal;
  }
  function select(i) {
    S.sel = i; S.targets = new Map();
    const from = Chess.sqName(i);
    for (const m of legalMoves()) if (m.from === from) {
      const t = Chess.sqIndex(m.to);
      if (!S.targets.has(t)) S.targets.set(t, []);
      S.targets.get(t).push(m);
      // Castling can also be played by putting the king on its own rook, as many chess sites allow.
      if (Math.abs(S.game.board[i]) === 6 && Math.abs((t & 7) - (i & 7)) === 2) {
        const rookSq = (i & 56) + ((t & 7) > (i & 7) ? 7 : 0);
        if (!S.targets.has(rookSq)) S.targets.set(rookSq, [m]);
      }
    }
    renderBoard();
  }
  function clearSel() { S.sel = null; S.targets = new Map(); renderBoard(); }
  function attemptMove(from, to) {
    const ms = S.targets.get(to); if (!ms || !ms.length) return;
    if (ms[0].promotion) {
      const color = turnColor();
      openModal('promo', (box) => {
        box.append(el('h2', '', 'Promote your pawn'));
        const row = el('div', 'promo');
        for (const t of ['q', 'r', 'b', 'n']) {
          const b = el('button'); b.innerHTML = pieceSVG(color, t);
          b.setAttribute('aria-label', { q: 'Queen', r: 'Rook', b: 'Bishop', n: 'Knight' }[t]);
          b.onclick = () => { closeModal(); doMove({ from: ms[0].from, to: ms[0].to, promotion: t }); };
          row.append(b);
        }
        const c = el('button', 'btn', 'Cancel'); c.onclick = () => { closeModal(); clearSel(); };
        box.append(row, c);
      });
    } else doMove({ from: ms[0].from, to: ms[0].to });
  }
  function doMove(mv) {
    if (S.mode === 'online') {
      if (S.pending) return;
      S.pending = true; S.sel = null; S.targets = new Map();
      if (S.game.move(mv)) S.last = { from: mv.from, to: mv.to };      // show it right away; the server confirms
      render();
      api('/api/move', { code: S.online.code, token: S.online.token, from: mv.from, to: mv.to, promotion: mv.promotion })
        .catch((e) => { toast(e.message); S.pending = false; if (S.online && S.online.state) onState(S.online.state); });
      return;
    }
    if (!S.game.move(mv)) return;
    S.last = { from: mv.from, to: mv.to };
    afterLocalMove();
  }
  function afterLocalMove() {
    const st = S.game.status();
    S.over = st.over ? { result: st.result, reason: st.reason } : null;
    S.sel = null; S.targets = new Map(); S.hint = null;
    render();
    if (S.over) { setTimeout(() => { if (S.over) showOver(); }, 350); return; }
    if (S.mode === 'local' && $('#autoflip').checked) {
      const g = S.game;
      setTimeout(() => { if (S.mode === 'local' && S.game === g) flipTo(turnColor()); }, 450);
    }
    if (S.mode === 'ai' && turnColor() !== S.human) requestAI('move');
  }
  function undo() {
    if (S.mode === 'online' || S.thinking || !S.game.history.length) return;
    S.reqId++;
    if (S.mode === 'local') S.game.undo();
    else { do { S.game.undo(); } while (S.game.history.length && turnColor() !== S.human); }
    const h = S.game.history, l = h[h.length - 1];
    S.last = l ? { from: l.from, to: l.to } : null; S.over = null; S.sel = null; S.targets = new Map(); S.hint = null;
    if (S.mode === 'local' && $('#autoflip').checked) S.orient = turnColor();
    closeModal(); render();
    if (S.mode === 'ai' && turnColor() !== S.human) requestAI('move');
  }

  // ================= board rendering =================
  const boardEl = $('#board'), sqEls = [];
  for (let i = 0; i < 64; i++) {
    const d = el('div', 'sq ' + ((((i >> 3) + (i & 7)) % 2 === 0) ? 'dark' : 'light'));
    d.dataset.sq = i; d.innerHTML = '<b class="rk"></b><b class="fl"></b><span class="slot"></span>';
    d._pc = 0; d.style.setProperty('--dd', (-((i * 7 + (i >> 3) * 3) % 5) * 0.6) + 's'); sqEls.push(d);
  }
  function renderBoard() {
    if (!S.game || S.spin) return;   // mid-rotation: the finished spin redraws
    if (S.renderedOrient !== S.orient) {
      S.renderedOrient = S.orient;
      const order = [];
      if (S.orient === 'w') { for (let r = 7; r >= 0; r--) for (let f = 0; f < 8; f++) order.push(r * 8 + f); }
      else { for (let r = 0; r < 8; r++) for (let f = 7; f >= 0; f--) order.push(r * 8 + f); }
      S.order = order;
      boardEl.replaceChildren(...order.map((i) => sqEls[i]), ...markers);
      const leftFile = S.orient === 'w' ? 0 : 7, bottomRank = S.orient === 'w' ? 0 : 7;
      for (let i = 0; i < 64; i++) {
        sqEls[i].children[0].textContent = (i & 7) === leftFile ? (i >> 3) + 1 : '';
        sqEls[i].children[1].textContent = (i >> 3) === bottomRank ? 'abcdefgh'[i & 7] : '';
      }
    }
    const g = S.game, b = g.board, can = canInteract(), tv = g.turn;
    const lastA = S.last ? Chess.sqIndex(S.last.from) : -1, lastB = S.last ? Chess.sqIndex(S.last.to) : -1;
    const hintA = S.hint ? Chess.sqIndex(S.hint.from) : -1, hintB = S.hint ? Chess.sqIndex(S.hint.to) : -1;
    const checkSq = g.inCheck() ? g.kingSq[tv === 1 ? 0 : 1] : -1;
    for (let i = 0; i < 64; i++) {
      const d = sqEls[i], v = b[i];
      if (d._pc !== v) {
        d._pc = v;
        d.children[2].innerHTML = v ? '<i class="sh"></i>' + pieceSVG(v > 0 ? 'w' : 'b', Chess.PIECE_LETTERS[Math.abs(v)]) : '';
      }
      const c = d.classList;
      c.toggle('last', i === lastA || i === lastB);
      c.toggle('hint', i === hintA || i === hintB);
      c.toggle('sel', i === S.sel);
      c.toggle('check', i === checkSq);
      c.toggle('target', S.targets.has(i));
      c.toggle('cap', S.targets.has(i) && (v !== 0 || S.targets.get(i)[0].capture));
      c.toggle('can', can && v !== 0 && (v > 0) === (tv > 0));
      c.remove('dragging');
    }
    if (glOn()) {
      const targets = new Map(); S.targets.forEach((ms, i) => targets.set(i, b[i] !== 0 || !!ms[0].capture));
      Board3D.setState({ board: b, orient: S.orient, last: S.last ? { from: lastA, to: lastB } : null, sel: S.sel, targets, hint: S.hint ? [hintA, hintB] : null, check: checkSq });
    }
  }

  // ---- pointer input: tap-tap or drag ----
  let drag = null, ghost = null, orbit = null;
  const glCanvas = $('#board3d');
  glCanvas.addEventListener('dblclick', () => Board3D.resetView());
  glCanvas.addEventListener('contextmenu', (e) => e.preventDefault());
  function movable(i) { const v = S.game.board[i]; return canInteract() && v !== 0 && (v > 0) === (S.game.turn > 0); }
  // ---- flipping: the board turns half a circle while the pieces stay upright ----
  function stopSpin() {
    if (!S.spin) return;
    const sp = S.spin; S.spin = null;
    sp.anims.forEach((a) => a.cancel());
    boardEl.classList.remove('spinning');
  }
  function flipTo(orient) {
    if (S.spin || orient === S.orient) return;
    if (glOn()) { S.orient = orient; render(); return; }      // the 3D camera swings round by itself
    if (reduceMotion || !boardEl.animate || $('#game').classList.contains('hidden')) { S.orient = orient; render(); return; }
    const is3d = document.body.dataset.view === '3d';
    const base = is3d ? 'rotateX(48deg) scale(.8) ' : '';      // must match the 3D board transform in style.css
    const opts = { duration: 750, easing: 'ease-in-out' };
    // shrink a little at the halfway point so the corners do not sweep over the side panel
    const frames = (f) => [f(0, 1), f(90, 0.72), f(180, 1)].map((t, i) => ({ transform: t, offset: i / 2 }));
    const anims = [boardEl.animate(frames((a, sc) => `${base}rotateZ(${a}deg) scale(${sc})`), opts)];
    for (const d of sqEls) {
      const pc = d.querySelector('svg.pc'); if (!pc) continue;
      // counter-rotate each piece about the centre of its square so it stays upright
      anims.push(pc.animate(frames((a) => (is3d
        ? `translateY(-38%) rotateZ(${-a}deg) translateY(38%) translateY(-16%) rotateX(-48deg) scale(1.1)`
        : `rotateZ(${-a}deg)`)), opts));
      const sh = d.querySelector('.sh');
      if (is3d && sh) anims.push(sh.animate(frames((a) => `translateY(-50%) rotateZ(${-a}deg) translateY(50%)`), opts));
    }
    const sp = S.spin = { anims };
    boardEl.classList.add('spinning');
    anims[0].onfinish = () => {
      if (S.spin !== sp) return;
      S.spin = null; S.orient = orient;
      render();                                  // same picture, now with the squares really reordered
      sp.anims.forEach((a) => a.cancel());
      boardEl.classList.remove('spinning');
    };
  }

  // ---- which square is under the pointer? ----
  // Worked out from geometry instead of the browser's hit-testing, so 2D and 3D behave the same everywhere:
  // four invisible markers sit on the board's corners; their on-screen positions give the board's projection.
  const markers = [[0, 0], [100, 0], [100, 100], [0, 100]].map(([l, t]) => {
    const m = el('i', 'cm'); m.style.left = l + '%'; m.style.top = t + '%'; return m;
  });
  function planeSquare(x, y) {
    const p = markers.map((m) => { const r = m.getBoundingClientRect(); return [r.left, r.top]; });
    const [x0, y0] = p[0], [x1, y1] = p[1], [x2, y2] = p[2], [x3, y3] = p[3];
    const dx1 = x1 - x2, dx2 = x3 - x2, dx3 = x0 - x1 + x2 - x3, dy1 = y1 - y2, dy2 = y3 - y2, dy3 = y0 - y1 + y2 - y3;
    const det = dx1 * dy2 - dx2 * dy1; if (!det) return -1;
    const g = (dx3 * dy2 - dx2 * dy3) / det, h = (dx1 * dy3 - dx3 * dy1) / det;
    const a = x1 - x0 + g * x1, b = x3 - x0 + h * x3, c = x0, d = y1 - y0 + g * y1, e2 = y3 - y0 + h * y3, f = y0;
    // invert the 3x3 [a b c; d e f; g h 1] to go from screen back to board coordinates
    const A = e2 - f * h, B = c * h - b, C = b * f - c * e2, D = f * g - d, E = a - c * g, F = c * d - a * f, G = d * h - e2 * g, H = b * g - a * h, I = a * e2 - b * d;
    const w = G * x + H * y + I; if (!w) return -1;
    const u = (A * x + B * y + C) / w, v = (D * x + E * y + F) / w;
    if (!(u >= 0 && u < 1 && v >= 0 && v < 1)) return -1;
    return S.order[Math.floor(v * 8) * 8 + Math.floor(u * 8)];
  }
  // In 3D a standing piece covers part of the squares behind it; pointing at its body means that piece.
  const TOPS = [0, 0.2, 0.23, 0.15, 0.24, 0.16, 0.18];   // where each piece's artwork starts, as a fraction of its box (P N B R Q K)
  function standingPiece(x, y, skip) {
    if (document.body.dataset.view !== '3d') return -1;
    let best = -1, bestY = -1;
    for (let i = 0; i < 64; i++) {
      if (!S.game.board[i] || i === skip) continue;
      const svg = sqEls[i].querySelector('svg.pc'); if (!svg) continue;
      const r = svg.getBoundingClientRect();
      const nx = (x - r.left) / r.width - 0.5, ny = (y - r.top) / r.height;      // position inside the piece's picture
      const top = TOPS[Math.abs(S.game.board[i])];
      if (ny < top || ny > 0.9) continue;
      const half = 0.07 + 0.2 * (ny - top) / (0.9 - top);                         // pieces are narrow at the top, wide at the base
      if (Math.abs(nx) < half && r.bottom > bestY) { best = i; bestY = r.bottom; }
    }
    return best;
  }
  function pickBoth(x, y, skip) {
    if (glOn()) { const r = Board3D.pick(x, y, skip); return [r.plane, r.piece]; }
    return [planeSquare(x, y), standingPiece(x, y, skip)];
  }
  S._pick = (x, y) => pickBoth(x, y, -1);   // exposed for testing
  function pickSquare(x, y, skip) {
    const [plane, piece] = pickBoth(x, y, skip);
    if (piece >= 0 && S.targets.has(piece)) return piece;      // capturing the piece you pointed at
    if (plane >= 0 && S.targets.has(plane)) return plane;      // moving to a highlighted square
    // a piece you cannot move must not block the one standing behind it
    if (piece >= 0 && plane >= 0 && piece !== plane && !movable(piece) && movable(plane)) return plane;
    return piece >= 0 ? piece : plane;
  }
  $('.boardwrap').addEventListener('pointerdown', (e) => {
    if (!S.game || S.spin || e.target.closest('button')) return;
    const i = pickSquare(e.clientX, e.clientY, -1);
    if (glOn() && e.target === glCanvas) {
      // in 3D, dragging anything that is not one of your pieces turns the camera
      const act = i >= 0 && e.button === 0 && ((S.sel !== null && S.targets.has(i) && canInteract()) || movable(i));
      if (!act) { orbit = { x: e.clientX, y: e.clientY, moved: false, pid: e.pointerId, left: e.button === 0 }; e.preventDefault(); return; }
    }
    if (i < 0) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (S.sel !== null && S.targets.has(i) && canInteract()) { e.preventDefault(); attemptMove(S.sel, i); return; }
    if (movable(i)) {
      const wasSel = S.sel === i;
      select(i);
      drag = { i, x: e.clientX, y: e.clientY, started: false, wasSel, pid: e.pointerId };
      e.preventDefault();
    } else if (S.sel !== null) clearSel();
  });
  window.addEventListener('pointermove', (e) => {
    if (orbit && e.pointerId === orbit.pid) {
      const dx = e.clientX - orbit.x, dy = e.clientY - orbit.y;
      if (!orbit.moved && Math.hypot(dx, dy) < 6) return;
      orbit.moved = true; orbit.x = e.clientX; orbit.y = e.clientY;
      Board3D.orbitBy(dx, dy);
      return;
    }
    if (!drag || e.pointerId !== drag.pid) return;
    if (!drag.started) {
      if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 7) return;
      drag.started = true;
      if (!glOn()) {
        const v = S.game.board[drag.i];
        ghost = el('div', 'ghost'); ghost.innerHTML = pieceSVG(v > 0 ? 'w' : 'b', Chess.PIECE_LETTERS[Math.abs(v)]);
        document.body.append(ghost); sqEls[drag.i].classList.add('dragging');
      }
    }
    if (ghost) { ghost.style.left = e.clientX + 'px'; ghost.style.top = e.clientY + 'px'; }
    else if (glOn()) Board3D.setDrag(drag.i, e.clientX, e.clientY);     // the model itself follows the pointer
  });
  function endDrag(e, cancel) {
    if (orbit && (e.pointerId === undefined || e.pointerId === orbit.pid)) {
      const o = orbit; orbit = null;
      if (!o.moved && o.left && S.sel !== null) clearSel();          // a plain tap on nothing deselects
      return;
    }
    if (!drag || (e.pointerId !== undefined && e.pointerId !== drag.pid)) return;
    const d = drag; drag = null;
    if (ghost) { ghost.remove(); ghost = null; }
    if (d.started) {
      sqEls[d.i].classList.remove('dragging');
      const t = cancel ? -1 : pickSquare(e.clientX, e.clientY, d.i);
      const good = t >= 0 && S.sel === d.i && S.targets.has(t) && canInteract();
      if (window.Board3D) Board3D.clearDrag(good);
      if (good) attemptMove(d.i, t);
    } else if (d.wasSel) clearSel();
  }
  window.addEventListener('pointerup', (e) => endDrag(e, false));
  window.addEventListener('pointercancel', (e) => endDrag(e, true));

  // ================= side panel =================
  function playerName(c) {
    if (S.mode === 'ai') return c === S.human ? getName() : `Computer (${AI.LEVELS[S.level].name})`;
    if (S.mode === 'local') return CNAME[c];
    const st = S.online && S.online.state;
    if (!st) return '…';
    if (!st.names[c]) return 'Waiting for an opponent…';
    return st.names[c] + (st.you === c ? ' (you)' : '');
  }
  function captured() {
    const cnt = { w: [0, 0, 0, 0, 0, 0, 0], b: [0, 0, 0, 0, 0, 0, 0] }, init = [0, 8, 2, 2, 2, 1, 1], val = [0, 1, 3, 3, 5, 9, 0];
    for (const v of S.game.board) { if (v > 0) cnt.w[v]++; else if (v < 0) cnt.b[-v]++; }
    const res = { w: '', b: '' }; let diff = 0;
    for (let t = 1; t <= 5; t++) diff += (cnt.w[t] - cnt.b[t]) * val[t];
    for (const c of ['w', 'b']) {
      const opp = c === 'w' ? 'b' : 'w'; let html = '';
      for (const t of [5, 4, 3, 2, 1]) for (let k = 0; k < Math.max(0, init[t] - cnt[opp][t]); k++) html += pieceSVG(opp, Chess.PIECE_LETTERS[t]);
      const lead = c === 'w' ? diff : -diff;
      if (lead > 0) html += `<span class="plus">+${lead}</span>`;
      res[c] = html;
    }
    return res;
  }
  function overTexts() {
    const o = S.over, winner = o.result === '1-0' ? 'w' : o.result === '0-1' ? 'b' : null;
    let title;
    if (!winner) title = 'Draw';
    else if (S.my === 'w' || S.my === 'b') title = winner === S.my ? 'You win!' : 'You lost';
    else title = CNAME[winner] + ' wins!';
    const why = {
      checkmate: 'by checkmate', resignation: 'by resignation',
      stalemate: 'Stalemate: no legal moves, but the king is not in check.',
      'insufficient material': 'Neither side has enough pieces left to checkmate.',
      'threefold repetition': 'The same position came up three times.',
      'fifty-move rule': 'Fifty moves passed with no capture or pawn move.',
      agreement: 'Both players agreed to a draw.',
    }[o.reason] || '';
    return { title, msg: winner ? `${CNAME[winner]} wins ${why}.` : why };
  }
  function renderPanel() {
    if (!S.game) return;
    const g = S.game, on = S.mode === 'online', st = on ? S.online.state : null, os = onlineStatus();
    const waiting = on && os !== 'playing' && os !== 'over';
    $('#game').classList.toggle('waiting', waiting);

    // player bars
    const cap = captured();
    const fill = (sel, c) => {
      const p = $(sel);
      $('.pname', p).textContent = playerName(c);
      $('.chip', p).className = 'chip ' + c;
      $('.captured', p).innerHTML = cap[c];
      p.classList.toggle('turn', !S.over && !waiting && turnColor() === c);
      p.classList.toggle('off', !!(st && st.status === 'playing' && st.names[c] && !st.connected[c]));
    };
    fill('#p-top', S.orient === 'w' ? 'b' : 'w'); fill('#p-bottom', S.orient);

    // status line
    const status = $('#status'); status.innerHTML = '';
    let main = '', sub = '';
    if (S.over) { const t = overTexts(); main = t.title; sub = t.msg; }
    else if (on && !st) main = 'Connecting…';
    else if (waiting) { main = 'Waiting for an opponent'; }
    else {
      const tc = turnColor();
      if (S.mode === 'ai') main = S.thinking ? 'Computer is thinking…' : 'Your move';
      else if (isPlayer()) main = S.my === tc ? 'Your move' : `${st.names[tc]}'s move`;
      else main = `${CNAME[tc]} to move`;
      if (g.inCheck()) sub = 'Check!';
      if (S.mode === 'ai' && S.hint) sub = (sub ? sub + ' ' : '') + 'Hint shown in blue.';
    }
    if (S.netDown) sub = 'Connection lost. Reconnecting…';
    status.append(document.createTextNode(main)); if (sub) status.append(el('small', '', sub));

    // room info
    const ri = $('#roominfo'); ri.classList.toggle('hidden', !on); ri.innerHTML = '';
    if (on) {
      if (waiting) ri.append(document.createTextNode('Game code'), el('span', 'code', S.online.code), document.createTextNode('A classmate can pick your game from the Open games list, or type this code and press Join.'));
      else ri.append(document.createTextNode(`Game ${S.online.code}` + (S.my === 's' ? ' · you are watching' : '') + (st && st.spectators ? ` · ${st.spectators} watching` : '')));
    }

    // draw offer
    const db = $('#drawbar'); db.innerHTML = '';
    const opp = S.my === 'w' ? 'b' : 'w';
    const offered = isPlayer() && st && st.status === 'playing' && st.drawOffer === opp;
    db.classList.toggle('hidden', !offered);
    if (offered) {
      const y = el('button', 'btn primary', 'Accept'); y.onclick = () => act('acceptDraw');
      const n = el('button', 'btn', 'Decline'); n.onclick = () => act('declineDraw');
      db.append(el('span', '', `${st.names[opp]} offers a draw.`), y, n);
    }

    // move list
    const san = on ? S.history : g.sanList(), ol = $('#moves'); ol.innerHTML = '';
    for (let i = 0; i < san.length; i += 2) {
      const li = el('li');
      li.append(el('span', 'n', (i / 2 + 1) + '.'), el('span', i === san.length - 1 ? 'cur' : '', san[i]), el('span', i + 1 === san.length - 1 ? 'cur' : '', san[i + 1] || ''));
      ol.append(li);
    }
    ol.scrollTop = ol.scrollHeight;

    // buttons
    const vis = (id, v) => $(id).classList.toggle('hidden', !v);
    const playing = isPlayer() && st && st.status === 'playing';
    vis('#btn-again', !!S.over && S.my !== 's'); $('#btn-again').textContent = on ? 'Rematch' : 'Play again';
    vis('#btn-hint', S.mode === 'ai'); $('#btn-hint').disabled = !canInteract();
    vis('#btn-undo', !on);
    $('#btn-undo').disabled = S.thinking || g.history.length < (S.mode === 'ai' && S.human === 'b' ? 2 : 1);
    vis('#btn-draw', playing); vis('#btn-resign', playing);
    if (playing) { const mine = st.drawOffer === S.my; $('#btn-draw').disabled = !!st.drawOffer; $('#btn-draw').textContent = mine ? 'Draw offered…' : 'Offer draw'; }
    $('#btn-menu').textContent = on ? (waiting ? 'Cancel game' : 'Leave game') : 'Main menu';
  }
  function render() { renderBoard(); renderPanel(); }

  // ================= game over =================
  function showOver() {
    if (!S.over) return;
    const t = overTexts(), on = S.mode === 'online', st = on ? S.online.state : null;
    openModal('over', (box) => {
      box.append(el('h2', '', t.title), el('p', '', t.msg));
      const stack = el('div', 'stack');
      if (!on) {
        const again = el('button', 'btn primary', 'Play again'); again.onclick = S.mode === 'ai' ? startAI : startLocal; stack.append(again);
      } else if (isPlayer()) {
        const opp = S.my === 'w' ? 'b' : 'w';
        const r = el('button', 'btn primary');
        if (st.rematch[S.my]) { r.textContent = 'Waiting for your opponent…'; r.disabled = true; }
        else { r.textContent = st.rematch[opp] ? `${st.names[opp]} wants a rematch. Accept` : 'Rematch (swap colors)'; r.onclick = () => act('rematch'); }
        stack.append(r);
      }
      const view = el('button', 'btn', 'Look at the board'); view.onclick = closeModal;
      const menu = el('button', 'btn', on ? 'Leave game' : 'Main menu'); menu.onclick = goHome;
      stack.append(view, menu); box.append(stack);
    });
  }

  // ================= buttons =================
  $('#btn-flip').onclick = () => flipTo(S.orient === 'w' ? 'b' : 'w');
  $('#btn-undo').onclick = undo;
  $('#btn-hint').onclick = () => { if (canInteract()) requestAI('hint'); };
  $('#btn-again').onclick = showOver;
  $('#btn-draw').onclick = () => act('offerDraw');
  $('#btn-resign').onclick = () => confirmBox('Resign?', 'Your opponent will win this game.', 'Yes, resign', () => act('resign'));
  $('#btn-menu').onclick = () => {
    if (S.mode === 'online') {
      const os = onlineStatus();
      if (isPlayer() && os === 'playing') return confirmBox('Leave this game?', 'Leaving counts as resigning.', 'Resign and leave', async () => { await act('resign'); goHome(); });
      if (isPlayer() && os === 'waiting') { act('cancel'); return goHome(); }
      return goHome();
    }
    if (S.game && S.game.history.length && !S.over) return confirmBox('Quit this game?', 'The game will not be saved.', 'Quit', goHome);
    goHome();
  };
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && (S.modalKind === 'over' || S.modalKind === 'confirm')) closeModal(); });

  // ================= boot =================
  mountLook();
  initHome();
  lobbyTimer = setInterval(pollLobby, 3000);
  pollLobby();
  let resume = null;
  try { resume = JSON.parse(sessionStorage.getItem('cc.online')); } catch (e) { /* ignore */ }
  if (resume && resume.code && resume.token) connectOnline(resume);   // survive an accidental page refresh mid-game
  window.__chess = S; // handy for debugging from the console
  // a few helpers the other games (arcade/app.js) share, so there is one name, one set of dialogs, one way to talk to the server
  window.CC = { $, $$, el, store, toast, openModal, closeModal, confirmBox, api, show, getName, S, goHome, reduceMotion,
    isHome: () => !$('#home').classList.contains('hidden'), hasName: () => !!S.name };
})();
