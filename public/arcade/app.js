/* The other games: Connect Four, Reversi, Checkers (board games, with a computer opponent that thinks in a Web Worker)
 * and the card games (arcade/cardgames.js plugs into the same screen, lobby and online plumbing through window.Arc).
 * Everything online goes through the same room API as chess; the server checks every move. */
(() => {
  'use strict';
  const CC = window.CC; if (!CC) return;
  const { $, $$, el, store, toast, openModal, closeModal, confirmBox, api, show } = CC;

  const GAMES = {
    chess: { id: 'chess', title: 'Chess', tag: 'The classic', swatch: ['#ebecd0', '#739552'] },
    connect4: { id: 'connect4', title: 'Connect Four', tag: 'Drop discs and line up four', kind: 'board', seats: ['Red', 'Yellow'], first: 'Red', swatch: ['#1f4fd8', '#fbc02d'] },
    reversi: { id: 'reversi', title: 'Reversi', tag: 'Trap and flip their discs', kind: 'board', seats: ['Black', 'White'], first: 'Black', swatch: ['#2f8a3a', '#f4f1ea'] },
    checkers: { id: 'checkers', title: 'Checkers', tag: 'Jump your way across', kind: 'board', seats: ['Red', 'Black'], first: 'Red', swatch: ['#8b5a2b', '#d32f2f'] },
    crazy8: { id: 'crazy8', title: 'Crazy Eights', tag: 'Match the suit or number', kind: 'cards', seats: ['Player 1', 'Player 2'], swatch: ['#1b6b3a', '#ffffff'] },
    colorrush: { id: 'colorrush', title: 'Color Rush', tag: 'First one out of cards wins', kind: 'cards', seats: ['Player 1', 'Player 2'], swatch: ['#e53935', '#1e88e5'] },
    solitaire: { id: 'solitaire', title: 'Solitaire', tag: 'Klondike, just you', kind: 'solo', swatch: ['#1b6b3a', '#c62828'] },
  };
  const ORDER = ['chess', 'connect4', 'reversi', 'checkers', 'crazy8', 'colorrush', 'solitaire'];
  const CARD_LEVELS = { 1: ['Easy', 'Plays any legal card it finds.'], 3: ['Smart', 'Saves its wild cards and counts what you hold.'] };

  const A = {
    id: null, mode: null, state: null, my: 1, orient: 1, level: store.get('arc.level', 3), human: 1, stack: [], thinking: false, over: null,
    ui: { sel: null, targets: [], hint: [], myTurn: false }, path: [], view: null, online: null, worker: null, reqId: 0, cbs: {}, adapter: null,
    names: { 1: '', 2: '' }, scene: undefined, stage: null,
  };
  const BOARD = () => GAMES[A.id] && GAMES[A.id].kind === 'board';
  const rules = () => window.ARC_RULES[A.id];
  const seatOf = (c) => (c === 'w' ? 1 : c === 'b' ? 2 : 's');
  const roleOf = (n) => (n === 1 ? 'w' : 'b');

  // ================= game picker + setup cards on the home screen =================
  let lobbyTimer = null;
  function mountPicker() {
    const nav = $('#gamepick'); nav.innerHTML = '';
    for (const id of ORDER) {
      const g = GAMES[id], b = el('button', 'gp'); b.dataset.game = id;
      const sw = el('span', 'gpsw'); sw.style.background = `linear-gradient(135deg, ${g.swatch[0]} 50%, ${g.swatch[1]} 50%)`;
      const t = el('span', 'gptx'); t.append(el('b', '', g.title), el('small', '', g.tag));
      b.append(sw, t); b.onclick = () => pickGame(id); nav.append(b);
    }
    pickGame(store.get('arc.game', 'chess'));
  }
  function pickGame(id) {
    if (!GAMES[id]) id = 'chess';
    store.set('arc.game', id); A.pick = id;
    $$('#gamepick .gp').forEach((b) => b.classList.toggle('on', b.dataset.game === id));
    $('#chess-cards').classList.toggle('hidden', id !== 'chess');
    $('#arc-cards').classList.toggle('hidden', id === 'chess');
    $('#home .namebar .look').classList.toggle('hidden', id !== 'chess');
    if (id !== 'chess') buildCards(id);
    pollLobby();
  }
  function seg(key, opts, dflt, on) {
    const d = el('div', 'seg'); d.dataset.key = key;
    const set = (v) => { d.dataset.value = v; store.set(key, v); $$('button', d).forEach((b) => b.classList.toggle('on', b.dataset.v === v)); if (on) on(v); };
    for (const [v, label] of opts) { const b = el('button', '', label); b.dataset.v = v; b.onclick = () => set(v); d.append(b); }
    set(store.get(key, dflt)); return d;
  }
  function buildCards(id) {
    const g = GAMES[id], host = $('#arc-cards'); host.innerHTML = '';
    const order = [['first', 'Go first'], ['second', 'Go second'], ['random', 'Random']];
    const card = (title, sub) => { const c = el('section', 'card'); c.append(el('h2', '', title), el('p', 'sub', sub)); host.append(c); return c; };
    const row = (c, label, node) => { const r = el('div', 'row'); r.append(el('span', 'lbl', label), node); c.append(r); };
    if (g.kind === 'solo') {
      const c = card('Play ' + g.title, 'Deal a fresh game, turn one or three cards at a time.');
      row(c, 'Draw', seg('arc.sol.draw', [['1', 'One card'], ['3', 'Three cards']], '1'));
      const b = el('button', 'btn primary big', 'Deal'); b.onclick = () => startSolo(id); c.append(b);
      return;
    }
    // --- the computer
    const c1 = card('Play the computer', 'Pick how tough you want it.');
    const lv = el('div', 'levels');
    const levels = g.kind === 'cards' ? CARD_LEVELS : null, S = window.ARC_SEARCH;
    const blurb = el('p', 'blurb');
    const paint = () => { $$('button', lv).forEach((b) => b.classList.toggle('on', +b.dataset.l === A.level)); blurb.textContent = levels ? levels[A.level][1] : S.LEVELS[A.level].blurb; };
    if (levels && !levels[A.level]) A.level = 3;
    for (const l of levels ? Object.keys(levels).map(Number) : [1, 2, 3, 4, 5, 6]) {
      const b = el('button'); b.dataset.l = l; b.append(el('b', '', levels ? (l === 1 ? 1 : 2) : l), el('span', '', levels ? levels[l][0] : S.LEVELS[l].name));
      b.onclick = () => { A.level = l; store.set('arc.level', l); paint(); }; lv.append(b);
    }
    c1.append(lv, blurb); paint();
    c1.append(el('span', 'hidden'));
    row(c1, 'You', seg('arc.aiSide', order, 'random'));
    const s1 = el('button', 'btn primary big', 'Start game'); s1.id = 'a-start-ai'; s1.onclick = () => startAI(id); c1.append(s1);
    // --- a classmate
    const c2 = card('Play a classmate', 'Each of you on your own device. Others can watch.');
    row(c2, 'You', seg('arc.netSide', order, 'random'));
    const cr = el('button', 'btn primary big', 'Create a game'); cr.id = 'a-create';
    cr.onclick = async () => { try { connectOnline(await api('/api/create', { name: CC.getName(), color: sideRole($('.seg[data-key="arc.netSide"]', c2).dataset.value), kind: id })); } catch (e) { toast(e.message); } };
    c2.append(cr);
    const jr = el('div', 'join'), jc = el('input'); jc.id = 'a-code'; jc.setAttribute('inputmode', 'numeric'); jc.maxLength = 4; jc.placeholder = 'Game code'; jc.autocomplete = 'off';
    jc.oninput = () => { jc.value = jc.value.replace(/\D/g, '').slice(0, 4); };
    const jb = el('button', 'btn', 'Join'); jb.id = 'a-join'; jb.onclick = () => { if (jc.value.length === 4) joinGame(jc.value, false); else toast('Enter the 4-digit game code.'); };
    jc.onkeydown = (e) => { if (e.key === 'Enter') jb.click(); };
    jr.append(jc, jb); c2.append(jr);
    const h1 = el('h3', '', 'Open games '), hs = el('span', 'hint', 'waiting for an opponent'); h1.append(hs); const ol = el('ul', 'lobby'); ol.id = 'a-open';
    const h2 = el('h3', '', 'Games in progress'), al = el('ul', 'lobby'); al.id = 'a-active'; c2.append(h1, ol, h2, al);
    // --- same screen
    if (g.kind === 'board') {
      const c3 = card('Two players, one screen', 'Pass the device back and forth.');
      const s3 = el('button', 'btn primary big', 'Start game'); s3.id = 'a-start-local'; s3.onclick = () => startLocal(id); c3.append(s3);
    }
  }
  const sideRole = (v) => (v === 'first' ? 'w' : v === 'second' ? 'b' : 'random');
  async function joinGame(code, watch) {
    try { connectOnline(await api('/api/join', { code, name: CC.getName(), watch, kind: A.pick })); } catch (e) { toast(e.message); }
  }
  async function pollLobby() {
    if (!CC.isHome() || A.pick === 'chess' || !A.pick) return;
    const open = $('#a-open'), act = $('#a-active'); if (!open || !act) return;
    let data; try { data = await (await fetch('/api/lobby?kind=' + A.pick)).json(); } catch (e) { data = null; }
    open.innerHTML = ''; act.innerHTML = '';
    if (!data) { open.append(el('li', 'empty', 'Cannot reach the server.')); return; }
    const g = GAMES[A.pick];
    if (!data.open.length) open.append(el('li', 'empty', 'None yet. Create one!'));
    for (const o of data.open) {
      const li = el('li'); li.append(el('span', '', `${o.host} (plays ${o.hostColor === 'w' ? g.seats[0] : g.seats[1]})`));
      const b = el('button', 'btn', 'Join'); b.onclick = () => joinGame(o.code, false); li.append(b); open.append(li);
    }
    if (!data.active.length) act.append(el('li', 'empty', 'None right now.'));
    for (const o of data.active) {
      const li = el('li'); li.append(el('span', '', `${o.white} vs ${o.black}${o.bot ? ' (computer)' : ''}`));
      const b = el('button', 'btn', 'Watch'); b.onclick = () => joinGame(o.code, true); li.append(b); act.append(li);
    }
  }

  // ================= the game screen =================
  function stageSetup() {
    const st = $('#arc-stage'); A.stage = A.stage || { c2: $('#arc2d'), c3: $('#arc3d'), dom: $('#arc-dom'), scene: null, host: st, mode: () => (store.get('arc.view', '2d') === '3d' && A.stage.scene ? '3d' : '2d') };
    if (A.scene === undefined) { A.scene = window.Scene3D ? window.Scene3D.create(A.stage.c3) : null; A.stage.scene = A.scene; if (A.scene) A.scene.onLost = () => { A.stage.scene = A.scene = null; applyLook(); }; }
    return A.stage;
  }
  function enter(id) {
    A.id = id; const g = GAMES[id];
    stageSetup(); show('arc');
    $('#arc').dataset.game = id; $('#arc-stage').dataset.game = id;
    $('#arc').classList.toggle('cards', g.kind !== 'board');
    A.adapter = g.kind === 'board' ? boardAdapter : window.ArcCards;
    A.adapter.enter(id);
    mountLook();
    applyLook();
  }
  function mountLook() {
    const c = $('#a-look'); c.innerHTML = '';
    const g = GAMES[A.id], ad = A.adapter; if (!ad) return;
    if (A.stage.scene) {
      const s = el('div', 'seg');
      for (const v of ['2d', '3d']) { const b = el('button', '', v.toUpperCase()); b.dataset.view = v; b.onclick = () => { store.set('arc.view', v); applyLook(); }; s.append(b); }
      c.append(el('span', 'lbl', 'View'), s);
    }
    const themes = ad.themes ? ad.themes() : [];
    if (themes.length) {
      const sw = el('div', 'swatches');
      for (const t of themes) {
        const b = el('button', 'sw'); b.dataset.theme = t.id; b.title = t.label; b.setAttribute('aria-label', t.label + ' theme');
        b.style.background = `linear-gradient(135deg, ${t.sw[0]} 50%, ${t.sw[1]} 50%)`; b.onclick = () => { store.set('arc.theme.' + A.id, t.id); applyLook(); }; sw.append(b);
      }
      c.append(el('span', 'lbl', 'Theme'), sw);
    }
  }
  function applyLook() {
    if (!A.adapter) return;
    const v3 = A.stage.mode() === '3d';
    $('#arc2d').classList.toggle('hidden', v3 || !!A.adapter.usesDom); $('#arc3d').classList.toggle('hidden', !v3);
    $$('#a-look [data-view]').forEach((b) => b.classList.toggle('on', b.dataset.view === (v3 ? '3d' : '2d')));
    const th = store.get('arc.theme.' + A.id, null);
    A.adapter.setTheme && A.adapter.setTheme(th);
    const cur = A.adapter.theme ? A.adapter.theme() : th;
    $$('#a-look [data-theme]').forEach((b) => b.classList.toggle('on', b.dataset.theme === cur));
    document.body.dataset.arctheme = cur || '';
    A.adapter.relayout && A.adapter.relayout();
    renderPanel();
  }

  // ---- the bars above/below the board, status line, buttons
  function chipColor(seat) { return A.adapter && A.adapter.chip ? A.adapter.chip(seat) : (seat === 1 ? '#ffffff' : '#333333'); }
  function renderBars() {
    const bottomSeat = A.my === 2 ? 2 : 1, topSeat = 3 - bottomSeat;
    for (const [id, seat] of [['#a-top', topSeat], ['#a-bottom', bottomSeat]]) {
      const bar = $(id), name = A.names[seat] || '';
      $('.pname', bar).textContent = name + (A.mode === 'online' && A.my === seat ? ' (you)' : '');
      $('.chip', bar).style.background = chipColor(seat);
      bar.classList.toggle('turn', !A.over && A.state && A.adapter.turnSeat && A.adapter.turnSeat() === seat);
      const conn = A.mode === 'online' && A.online && A.online.state ? A.online.state.connected[roleOf(seat)] : true;
      bar.classList.toggle('off', !conn);
      $('.aux', bar).textContent = A.adapter.aux ? A.adapter.aux(seat) : '';
    }
  }
  const isPlayer = () => A.mode !== 'online' || A.my === 1 || A.my === 2;
  function renderPanel() {
    if (!A.adapter || !A.id) return;
    renderBars(); $('#a-top').classList.toggle('hidden', A.mode === 'solo'); $('#a-bottom .aux').textContent = A.mode === 'solo' ? '' : $('#a-bottom .aux').textContent;
    const online = A.mode === 'online', st = online && A.online ? A.online.state : null;
    const vis = (id, on) => $(id).classList.toggle('hidden', !on);
    $('#a-status').innerHTML = ''; const t = A.adapter.statusText ? A.adapter.statusText() : { main: '' };
    $('#a-status').append(document.createTextNode(t.main)); if (t.sub) $('#a-status').append(el('small', '', t.sub));
    const ri = $('#a-room');
    if (online && st) {
      ri.classList.remove('hidden'); ri.innerHTML = '';
      ri.append(el('span', '', 'Game code '), el('b', '', st.code));
      const w = st.spectators; if (w) ri.append(el('span', '', ` · ${w} watching`));
      if (st.status === 'waiting') ri.append(el('div', '', 'Waiting for a classmate to join…'));
      if (A.my === 's') ri.append(el('div', '', 'You are watching.'));
    } else ri.classList.add('hidden');
    vis('#a-again', !!A.over && isPlayer()); $('#a-again').textContent = online ? 'Rematch' : 'Play again';
    const canHelp = (A.mode === 'ai' || A.mode === 'local') && !A.over && A.adapter.hint;
    vis('#a-hint', !!canHelp); vis('#a-undo', (A.mode === 'ai' || A.mode === 'local' || A.mode === 'solo') && !!A.adapter.undo);
    vis('#a-view', A.stage.mode() === '3d');
    vis('#a-resign', online && isPlayer() && st && st.status === 'playing' || (A.mode === 'ai' && !A.over && !!A.adapter.resignable));
    $('#a-menu').textContent = online ? (st && st.status === 'waiting' ? 'Cancel game' : 'Leave game') : 'Main menu';
    if (A.adapter.panel) A.adapter.panel();
  }

  // ================= sessions =================
  function reset() {
    A.reqId++; if (A.worker) { A.worker.terminate(); A.worker = null; } A.cbs = {};
    if (A.online && A.online.es) A.online.es.close();
    if (A.adapter && A.adapter.stop) A.adapter.stop();
    Object.assign(A, { mode: null, online: null, thinking: false, over: null, stack: [], state: null, path: [], solo: null });
    A.ui = { sel: null, targets: [], hint: [], myTurn: false };
  }
  function goHome() {
    reset(); try { sessionStorage.removeItem('cc.arc'); } catch (e) { /* ignore */ }
    A.id = null; closeModal(); CC.show('home'); pollLobby();
  }
  async function startBotRoom(id) {
    const pref = $('.seg[data-key="arc.aiSide"]').dataset.value;
    try { connectOnline(await api('/api/create', { name: CC.getName(), color: sideRole(pref), kind: id, bot: A.level })); }
    catch (e) { toast(e.message); }
  }
  function startAI(id) {
    if (GAMES[id].kind === 'cards') return startBotRoom(id);
    reset(); A.mode = 'ai'; A.id = id;
    const pref = $('.seg[data-key="arc.aiSide"]').dataset.value;
    A.human = pref === 'first' ? 1 : pref === 'second' ? 2 : (Math.random() < 0.5 ? 1 : 2);
    A.aiCfg = { id, level: A.level };
    enter(id); A.adapter.begin('ai');
  }
  function startLocal(id) { reset(); A.mode = 'local'; A.id = id; enter(id); A.adapter.begin('local'); }
  function startSolo(id) { reset(); A.mode = 'solo'; A.id = id; enter(id); A.adapter.begin('solo'); }
  function playAgain() {
    if (A.mode === 'online') return act('rematch');
    const id = A.id, level = A.level, human = A.human, mode = A.mode;
    reset(); A.mode = mode; A.id = id; A.level = level; A.human = mode === 'ai' ? 3 - human : 1;     // swap sides, like a rematch
    closeModal(); enter(id); A.adapter.begin(mode);
  }

  // ---- online
  let unloading = false;
  window.addEventListener('beforeunload', () => { unloading = true; }); window.addEventListener('pagehide', () => { unloading = true; }); window.addEventListener('pageshow', () => { unloading = false; });
  function connectOnline(info) {
    const kind = info.kind || A.id || A.pick;
    reset(); A.mode = 'online'; A.id = kind; A.my = seatOf(info.color); A.orient = A.my === 2 ? 2 : 1;
    A.online = { code: info.code, token: info.token, es: null, state: null, got: false, overKey: '' };
    try { sessionStorage.setItem('cc.arc', JSON.stringify({ code: info.code, token: info.token, color: info.color, kind })); } catch (e) { /* ignore */ }
    enter(kind); A.adapter.begin('online');
    const o = A.online, es = new EventSource(`/api/events?code=${encodeURIComponent(info.code)}&token=${encodeURIComponent(info.token)}`);
    o.es = es;
    es.addEventListener('state', (e) => { if (A.online === o) onState(JSON.parse(e.data)); });
    es.onerror = () => {
      if (A.online !== o || unloading) return;
      if (es.readyState === 2) { toast(o.got ? 'This game has ended on the server.' : 'That game no longer exists.'); goHome(); }
      else { A.netDown = true; renderPanel(); }
    };
  }
  function onState(st) {
    const o = A.online; o.got = true; o.state = st; A.netDown = false;
    A.my = seatOf(st.you); A.orient = A.my === 2 ? 2 : 1;
    A.names = { 1: st.names.w || '…', 2: st.names.b || '…' };
    if (st.botSeat) A.names[seatOf(st.botSeat)] += ' (computer)';
    A.over = st.status === 'over' ? { result: st.result, reason: st.reason } : null;
    A.adapter.onState(st);
    if (A.over) {
      const key = st.moves + st.result + st.reason;
      if (o.overKey !== key) { o.overKey = key; showOver(); } else if (CC.S.modalKind === 'over') showOver();
    } else { o.overKey = ''; if (CC.S.modalKind === 'over') closeModal(); }
    renderPanel();
  }
  function act(action) { return api('/api/action', { code: A.online.code, token: A.online.token, action }).catch((e) => toast(e.message)); }
  function sendMove(mv) {
    return api('/api/move', { code: A.online.code, token: A.online.token, move: mv }).catch((e) => toast(e.message));
  }

  // ---- the end-of-game box
  function overTexts() {
    const custom = A.adapter.overTexts && A.adapter.overTexts(); if (custom) return custom;
    const r = A.over.result, w = r === '1-0' ? 1 : r === '0-1' ? 2 : 0, g = GAMES[A.id];
    const who = (n) => (A.mode === 'online' || A.mode === 'ai' ? A.names[n] : g.seats[n - 1]);
    if (!w) return { title: 'It is a draw', msg: 'Nobody wins this one.' };
    const reason = A.over.reason === 'resignation' ? ' by resignation' : '';
    if (A.mode === 'ai') return w === A.human ? { title: 'You win!', msg: 'Nicely done.' } : { title: 'The computer wins', msg: 'Try again, or lower the level.' };
    if (A.mode === 'online' && (A.my === 1 || A.my === 2)) return w === A.my ? { title: 'You win!', msg: `${who(3 - w)} was beaten${reason}.` } : { title: `${who(w)} wins`, msg: 'Good game.' };
    return { title: `${who(w)} wins`, msg: A.adapter.overDetail ? A.adapter.overDetail() : 'Good game.' };
  }
  function showOver() {
    if (!A.over) return;
    const t = overTexts(), on = A.mode === 'online', st = on ? A.online.state : null;
    openModal('over', (box) => {
      box.append(el('h2', '', t.title), el('p', '', t.msg));
      const stack = el('div', 'stack');
      if (!on) { const b = el('button', 'btn primary', 'Play again'); b.onclick = playAgain; stack.append(b); }
      else if (isPlayer()) {
        const me = roleOf(A.my), opp = roleOf(3 - A.my), r = el('button', 'btn primary');
        if (st.rematch[me]) { r.textContent = 'Waiting for your opponent…'; r.disabled = true; }
        else { r.textContent = st.rematch[opp] ? `${st.names[opp]} wants a rematch. Accept` : 'Play again (swap sides)'; r.onclick = () => act('rematch'); }
        stack.append(r);
      } else stack.append(el('p', 'sub', 'The players can start a rematch. Stay here to watch it.'));
      const v = el('button', 'btn', 'Look at the board'); v.onclick = closeModal;
      const m = el('button', 'btn', on ? 'Leave game' : 'Main menu'); m.onclick = goHome; stack.append(v, m); box.append(stack);
    });
  }

  // ================= board games =================
  const boardAdapter = {
    themes() { return A.view ? A.view.themes : []; },
    theme() { return A.view && A.view.theme.id; },
    setTheme(id) { if (A.view) A.view.setTheme(id || A.view.themes[0].id); },
    chip(seat) {
      if (!A.view) return '#fff'; const t = A.view.theme;
      return A.id === 'reversi' ? (seat === 1 ? t.black : t.white) : (seat === 1 ? t.p1 : t.p2);
    },
    turnSeat() { return A.state && !A.state.over ? A.state.t : 0; },
    enter(id) {
      const stage = A.stage;
      if (A.view) { A.view.dispose(); A.view = null; }
      A.view = window.ARC_VIEWS[id](stage); A.view.id = id; A.state = null;
      stage.c2.classList.remove('hidden');
    },
    begin(mode) {
      const R = rules();
      A.state = R.init(); A.stack = [];
      if (mode === 'ai') { A.my = A.human; A.orient = A.human; A.names = { 1: A.human === 1 ? CC.getName() : 'Computer', 2: A.human === 2 ? CC.getName() : 'Computer' }; if (A.human === 2) A.names[1] = 'Computer (' + window.ARC_SEARCH.LEVELS[A.level].name + ')'; else A.names[2] = 'Computer (' + window.ARC_SEARCH.LEVELS[A.level].name + ')'; }
      else if (mode === 'local') { A.my = 'both'; A.orient = 1; A.names = { 1: GAMES[A.id].seats[0], 2: GAMES[A.id].seats[1] }; }
      else { A.names = { 1: '…', 2: '…' }; }
      A.view.snapOrient(A.orient);
      closeModal(); this.refresh();
      if (mode === 'ai' && A.state.t !== A.human) think();
    },
    onState(st) { A.state = st.view.state; A.over = st.status === 'over' ? { result: st.result, reason: st.reason } : null; A.path = []; this.refresh(); },
    stop() { if (A.view) A.view.dispose(); A.view = null; },
    refresh() {
      const s = A.state, R = rules(); if (!s) return;
      const mine = canAct(), legal = R.moves(s);
      A.over = A.mode === 'online' ? A.over : (s.over ? { result: s.over === 1 ? '1-0' : s.over === 2 ? '0-1' : '1/2-1/2', reason: '' } : null);
      A.ui.myTurn = mine; A.view.setOrient(A.orient);
      let targets = [], sel = null;
      if (A.id === 'reversi') targets = legal;
      if (A.id === 'checkers' && A.path.length) { sel = A.path[A.path.length - 1]; targets = nextSquares(legal, A.path); }
      A.ui.sel = sel; A.ui.targets = mine ? targets : [];
      A.view.update(s, A.ui); renderPanel();
    },
    statusText() {
      const s = A.state; if (!s) return { main: '' }; const g = GAMES[A.id];
      if (A.mode === 'online' && A.online && A.online.state && A.online.state.status === 'waiting') return { main: 'Waiting for a classmate…', sub: 'Tell them the game code.' };
      if (A.netDown) return { main: 'Connection lost. Trying again…' };
      if (s.over) { const r = s.over; return { main: r === 3 ? 'Draw' : `${A.names[r] || g.seats[r - 1]} wins` }; }
      let sub = ''; if (s.pass) sub = `${g.seats[s.pass - 1]} had no move and was skipped.`;
      if (A.id === 'checkers' && A.path.length) sub = 'Keep jumping: tap the next square.';
      if (A.thinking) return { main: 'Computer is thinking…', sub };
      if (A.mode === 'local') return { main: `${g.seats[s.t - 1]} to move`, sub };
      if (A.my === 's') return { main: `${A.names[s.t]} to move (${g.seats[s.t - 1]})`, sub };
      return { main: s.t === A.my ? 'Your turn' : `${A.names[s.t]} to move`, sub: sub || `You play ${g.seats[A.my - 1]}.` };
    },
    aux(seat) { const s = A.state; if (!s) return ''; if (A.id === 'reversi') return String(s.b.filter((v) => v === seat).length); if (A.id === 'checkers') return String(s.b.filter((v) => v && ((v - 1) % 2) + 1 === seat).length); return ''; },
    hint() { if (!canAct() || A.thinking) return; think(true); },
    undo() {
      if (!A.stack.length || A.mode === 'online') return;
      A.reqId++; A.thinking = false;
      if (A.mode === 'ai') { do { A.state = A.stack.pop(); } while (A.stack.length && A.state.t !== A.human); } else A.state = A.stack.pop();
      A.path = []; A.ui.hint = []; A.over = null; closeModal(); this.refresh();
      if (A.mode === 'ai' && A.state.t !== A.human) think();
    },
    resignable: true,
    relayout() { if (A.view) A.view.again(); },
  };
  function canAct() {
    const s = A.state; if (!s || s.over || A.thinking) return false;
    if (A.mode === 'local') return true;
    if (A.mode === 'ai') return s.t === A.human;
    return A.mode === 'online' && A.online && A.online.state && A.online.state.status === 'playing' && s.t === A.my;
  }
  function nextSquares(legal, path) {
    const out = new Set();
    for (const m of legal) if (m.length > path.length && path.every((q, i) => m[i] === q)) out.add(m[path.length]);
    return Array.from(out);
  }
  function doMove(mv) {
    A.ui.hint = []; A.path = [];
    if (A.mode === 'online') { A.thinking = false; sendMove(mv); return; }
    A.stack.push(A.state); A.state = rules().play(A.state, mv); boardAdapter.refresh();
    if (A.state.over) { showOver(); return; }
    if (A.mode === 'ai' && A.state.t !== A.human) think();
  }
  function onIntent(it) {
    if (!it || !BOARD() || !canAct()) return;
    const s = A.state, legal = rules().moves(s); A.ui.hint = [];
    if (A.id === 'connect4') { if (legal.includes(it.col)) doMove(it.col); return; }
    if (A.id === 'reversi') { if (legal.includes(it.sq)) doMove(it.sq); return; }
    // checkers: build the path square by square
    const sq = it.sq;
    if (A.path.length) {
      if (nextSquares(legal, A.path).includes(sq)) {
        const np = A.path.concat(sq), full = legal.find((m) => m.length === np.length && np.every((q, i) => m[i] === q));
        if (full) return doMove(full);
        A.path = np; return boardAdapter.refresh();
      }
      if (A.path.length === 1 && A.path[0] === sq) { A.path = []; return boardAdapter.refresh(); }
    }
    A.path = legal.some((m) => m[0] === sq) ? [sq] : [];
    boardAdapter.refresh();
  }
  function think(forHint) {
    const id = ++A.reqId; A.thinking = !forHint; if (!forHint) boardAdapter.refresh();
    if (!A.worker) { try { A.worker = new Worker('arcade/worker.js'); A.worker.onmessage = (e) => { const cb = A.cbs[e.data.id]; delete A.cbs[e.data.id]; if (cb) cb(e.data.move); }; A.worker.onerror = () => { A.workerBroken = true; }; } catch (e) { A.workerBroken = true; } }
    const level = forHint ? 5 : A.level, st = A.state, gid = A.id;
    const done = (mv) => {
      if (id !== A.reqId || A.id !== gid) return;
      if (mv === undefined) { const ms = rules().moves(st); mv = ms[Math.floor(Math.random() * ms.length)]; }
      A.thinking = false;
      if (forHint) { A.ui.hint = hintSquares(mv); A.view.update(A.state, A.ui); renderPanel(); return; }
      const wait = Math.max(0, (A.level <= 2 ? 450 : 250) - (Date.now() - t0));
      setTimeout(() => { if (id === A.reqId && A.mode === 'ai') { A.ui.hint = []; A.stack.push(A.state); A.state = rules().play(A.state, mv); boardAdapter.refresh(); if (A.state.over) showOver(); } }, wait);
    };
    const t0 = Date.now();
    if (A.workerBroken || !A.worker) return setTimeout(() => done(window.ARC_SEARCH.best(rules(), st, level)), 30);
    A.cbs[id] = done; A.worker.postMessage({ id, game: gid, state: st, level });
  }
  function hintSquares(mv) { return Array.isArray(mv) ? [mv[0], mv[1]] : [mv]; }

  // ---- input on the stage
  (function wire() {
    const st = $('#arc-stage'); let down = null;
    st.addEventListener('pointerdown', (e) => { if (e.button !== 0 && e.pointerType === 'mouse') return; down = { x: e.clientX, y: e.clientY, lx: e.clientX, ly: e.clientY, moved: false }; try { st.setPointerCapture(e.pointerId); } catch (x) { /* ignore */ } });
    st.addEventListener('pointermove', (e) => {
      if (!A.view || !BOARD()) return;
      if (down) {
        if (!down.moved && Math.hypot(e.clientX - down.x, e.clientY - down.y) > 7) down.moved = true;
        if (down.moved && A.stage.mode() === '3d') { A.view.orbit(e.clientX - down.lx, e.clientY - down.ly); }
        down.lx = e.clientX; down.ly = e.clientY;
      } else A.view.hover(e.clientX, e.clientY);
    });
    st.addEventListener('pointerleave', () => { if (A.view && A.view.leave) A.view.leave(); });
    const up = (e, cancel) => { const d = down; down = null; if (!d || cancel || d.moved || !A.view || !BOARD()) return; onIntent(A.view.pick(e.clientX, e.clientY)); };
    st.addEventListener('pointerup', (e) => up(e, false)); st.addEventListener('pointercancel', (e) => up(e, true));
    st.addEventListener('dblclick', () => { if (A.view && A.view.resetCam) A.view.resetCam(); });
    window.addEventListener('resize', () => { if (A.view) A.view.again(); });
    if (window.ResizeObserver) new ResizeObserver(() => { if (A.view) A.view.again(); }).observe(st);
  })();

  // ================= buttons =================
  $('#a-again').onclick = () => (A.mode === 'online' ? showOver() : playAgain());
  $('#a-hint').onclick = () => A.adapter.hint && A.adapter.hint();
  $('#a-undo').onclick = () => A.adapter.undo && A.adapter.undo();
  $('#a-view').onclick = () => A.view && A.view.resetCam && A.view.resetCam();
  $('#a-resign').onclick = () => {
    if (A.mode === 'online') return confirmBox('Resign?', 'Your opponent will win this game.', 'Yes, resign', () => act('resign'));
    confirmBox('Give up?', 'The computer will win this game.', 'Give up', () => { A.over = { result: A.human === 1 ? '0-1' : '1-0', reason: 'resignation' }; A.state = Object.assign({}, A.state, { over: 3 - A.human }); boardAdapter.refresh(); showOver(); });
  };
  $('#a-menu').onclick = () => {
    if (A.mode === 'online') {
      const st = A.online && A.online.state, os = st ? st.status : 'connecting';
      if ((A.my === 1 || A.my === 2) && os === 'playing') return confirmBox('Leave this game?', 'Leaving counts as resigning.', 'Resign and leave', async () => { await act('resign'); goHome(); });
      if ((A.my === 1 || A.my === 2) && os === 'waiting') { act('cancel'); return goHome(); }
      return goHome();
    }
    if (A.mode === 'solo') return goHome();
    if (A.state && !A.over && (A.stack.length || (A.adapter.busy && A.adapter.busy()))) return confirmBox('Quit this game?', 'The game will not be saved.', 'Quit', goHome);
    goHome();
  };

  // ================= boot =================
  mountPicker();
  setInterval(pollLobby, 3000);
  let resume = null; try { resume = JSON.parse(sessionStorage.getItem('cc.arc')); } catch (e) { /* ignore */ }
  if (resume && resume.code && resume.token && GAMES[resume.kind]) setTimeout(() => connectOnline(resume), 0);
  window.Arc = { A, GAMES, CC, el, $, $$, store, api, toast, openModal, closeModal, confirmBox, act, sendMove, showOver, renderPanel, renderBars, goHome, startAI, onState, stageSetup, seatOf, roleOf, applyLook, isPlayer, canvasMode: () => A.stage.mode() };
  window.__arc = A;
})();
