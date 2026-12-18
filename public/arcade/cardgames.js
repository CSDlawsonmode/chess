/* Crazy Eights, Color Rush (the server deals and keeps each hand secret) and Klondike Solitaire (all on this device).
 * Plugs into the shared game screen in arcade/app.js as window.ArcCards. */
(() => {
  'use strict';
  const Arc = window.Arc; if (!Arc || !window.CardKit) return;
  const { A, el, $, $$, store, toast, openModal, closeModal, sendMove, act } = Arc;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const THEMES = [
    { id: 'green', label: 'Green felt', sw: ['#1b6b3a', '#5a3a1c'], felt: '#1b6b3a', rim: '#5a3a1c' },
    { id: 'blue', label: 'Blue felt', sw: ['#1d4f91', '#2b2b33'], felt: '#1d4f91', rim: '#2b2b33' },
    { id: 'crimson', label: 'Crimson', sw: ['#8e1b3a', '#d9b45a'], felt: '#8e1b3a', rim: '#7a5a1c' },
  ];
  const RANK_VAL = { A: 1, J: 11, Q: 12, K: 13 };
  const rankOf = (id) => { const r = id.slice(0, -1); return RANK_VAL[r] || +r; };
  const suitOf = (id) => id.slice(-1);
  const isRed = (id) => 'HD'.includes(suitOf(id));
  const SUIT_ORDER = 'SHDC', COLOR_ORDER = 'RYGB';
  const NAMES = { S: 'Spades', H: 'Hearts', D: 'Diamonds', C: 'Clubs', R: 'Red', Y: 'Yellow', G: 'Green', B: 'Blue' };

  const C = {
    kit: null, T: null, themeId: 'green', hover: -1, prevView: null, prevMoves: -1, view: null, drag: null, sol: null, mode: null, timer: 0,
    usesDom: false,
    themes: () => THEMES, theme: () => C.themeId,
    setTheme(id) { const t = THEMES.find((x) => x.id === id) || THEMES[0]; C.themeId = t.id; if (C.T) { C.T.felt = t.felt; C.T.rim = t.rim; C.T.again(); } },
    chip: () => '#fff',
  };
  window.ArcCards = C;

  C.enter = (id) => {
    const st = A.stage; if (C.T) C.T.dispose();
    C.kit = CardKit.atlas(id === 'colorrush' ? 'colorrush' : 'crazy8');
    C.T = CardKit.table(st, C.kit, { cam: id === 'solitaire' ? { el: 1.2, dist: 17.5 } : { el: 1.02 } });
    C.mode = id; C.view = null; C.prevView = null; C.prevMoves = -1; C.hover = -1; C.drag = null; C.sol = null;
    const t = THEMES.find((x) => x.id === store.get('arc.theme.' + id, 'green')) || THEMES[0]; C.themeId = t.id; C.T.felt = t.felt; C.T.rim = t.rim;
    st.c2.classList.remove('hidden');
  };
  C.stop = () => { if (C.T) C.T.dispose(); C.T = null; clearTimeout(C.timer); };
  C.relayout = () => { if (C.T) C.T.again(); };
  C.begin = (mode) => {
    closeModal();
    if (C.mode === 'solitaire') { A.names = { 1: Arc.CC.getName(), 2: '' }; A.my = 1; Solo.deal(); return; }
    A.names = { 1: '…', 2: '…' };
    render();
  };

  // ================================================================= Crazy Eights + Color Rush (online rooms)
  const HAND_Z = 3.95, DECK = { x: -1.9, z: 0 }, DISC = { x: 1.9, z: 0 };
  const rushVal = (id) => (id === 'W' ? 90 : id === 'F' ? 91 : COLOR_ORDER.indexOf(id[0]) * 20 + (+id[1] >= 0 && /\d/.test(id[1]) ? +id[1] : 10 + 'SVP'.indexOf(id[1])));
  const sortHand = (ids) => (C.mode === 'colorrush' ? ids.map((id, i) => [id, i]).sort((a, b) => rushVal(a[0]) - rushVal(b[0])) : ids.map((id, i) => [id, i]).sort((a, b) => SUIT_ORDER.indexOf(suitOf(a[0])) * 20 + rankOf(a[0]) - (SUIT_ORDER.indexOf(suitOf(b[0])) * 20 + rankOf(b[0]))));
  function fanItems(prefix, ids, top, faceUp, legal, extra) {
    const n = ids.length, sp = Math.min(1.12, 11.4 / Math.max(1, n - 1)), items = [];
    ids.forEach((e, k) => {
      const id = typeof e === 'string' ? e : e[0], orig = typeof e === 'string' ? k : e[1], off = k - (n - 1) / 2, curve = (off * off) / Math.max(4, n * n / 4);
      const mine = faceUp && legal, ok = mine && legal.includes(id), hov = faceUp && C.hover === k && (ok || !legal || true);
      const it = { key: prefix + k, id: faceUp ? id : null, faceUp, orig, x: off * sp, z: (top ? -HAND_Z + 0.25 * curve : HAND_Z - 0.35 * curve) - (hov && ok ? 0.4 : 0), y: 0.03 + k * 0.012 + (hov && ok ? 0.35 : 0), ry: (top ? Math.PI : 0) - off * 0.03, s: 1.15 };
      if (faceUp && legal) { it.dim = ok ? 1 : 0.74; if (ok) it.glow = [1, 0.86, 0.2]; }
      items.push(it);
    });
    return items;
  }
  function render() {
    const v = C.view, kit = C.kit, T = C.T; if (!v || !T) return;
    const now = performance.now(), st = A.online && A.online.state;
    const bottom = A.my === 2 ? 2 : 1, top = 3 - bottom, seeBottom = A.my === 1 || A.my === 2, over = !!v.over;
    const items = [];
    // deck and discard piles
    const dn = Math.min(6, Math.ceil(v.deck / 6));
    for (let k = 0; k < dn; k++) items.push({ key: 'd' + k, id: null, faceUp: false, x: DECK.x + k * 0.012, y: 0.03 + k * 0.03, z: DECK.z - k * 0.012, ry: 0, s: 1.15 });
    const un = Math.min(5, (v.discards || 6) - 1);
    for (let k = 0; k < un; k++) items.push({ key: 'u' + k, cell: kit.blank, faceUp: true, x: DISC.x + Math.sin(k * 2.1) * 0.08, y: 0.03 + k * 0.03, z: DISC.z + Math.cos(k * 1.7) * 0.08, ry: Math.sin(k * 3.3) * 0.18, s: 1.15 });
    const topIt = { key: 'top', id: v.top, faceUp: true, x: DISC.x, y: 0.03 + un * 0.03, z: DISC.z, ry: (v.top.charCodeAt(0) % 7 - 3) * 0.035, s: 1.15 };
    items.push(topIt);
    const chipCell = kit.chip(C.mode === 'colorrush' ? v.color : v.suit);
    items.push({ key: 'chip', cell: chipCell, faceUp: true, x: DISC.x + 2.1, y: 0.03, z: 0, ry: 0, s: 0.72 });
    // hands
    const reveal = v.reveal;
    let mine = [];
    if (seeBottom && !reveal) {
      const sorted = sortHand(v.hand); mine = fanItems('h', sorted, false, true, v.legal && v.legal.length ? v.legal : (A.over ? null : []), null);
      if (!v.legal || !v.legal.length) mine.forEach((it) => { it.dim = 1; it.glow = null; });
    } else if (reveal) mine = fanItems('h', sortHand(reveal[String(bottom)]), false, true, null);
    else mine = fanItems('h', new Array(v.counts[String(bottom)]).fill(null).map((x, i) => [null, i]), false, false, null);
    const theirs = reveal ? fanItems('o', sortHand(reveal[String(top)]), true, true, null) : fanItems('o', new Array(v.counts[String(top)]).fill(null).map((x, i) => [null, i]), true, false, null);
    theirs.forEach((it) => { it.x = -it.x; it.s = 1.0; it.z += 0.3; });
    items.push(...mine, ...theirs);
    C.mineItems = mine; C.count = { mine: mine.length, theirs: theirs.length, bottom, top };
    // flights for what just happened
    const ev = v.last, moves = st ? st.moves : 0;
    if (C.prevMoves >= 0 && moves > C.prevMoves && ev && !C.noFlight) {
      const seatPos = (s) => (s === bottom ? { x: 0, z: HAND_Z } : { x: 0, z: -HAND_Z });
      if (ev.a === 'play') {
        const sp = seatPos(ev.who); topIt.from = { x: sp.x, y: 0.4, z: sp.z, ry: 0, faceUp: ev.who === bottom && seeBottom, t0: now, dur: 520 };
        if (ev.took) { const tgt = ev.who === bottom ? theirs : mine; fly(tgt, ev.took, 380, now + 560); }
      } else if (ev.a === 'draw' && ev.n) { const tgt = ev.who === bottom ? mine : theirs; fly(tgt, ev.n, 0, now, ev.who === bottom && seeBottom ? 'mine' : 'theirs'); }
    }
    function fly(list, n, delay, t0) {
      // the newest cards in the hand slide in from the deck
      const fresh = list.filter((it) => it.orig != null).sort((a, b) => b.orig - a.orig).slice(0, n);
      fresh.forEach((it, i) => { it.from = { x: DECK.x, y: 0.2, z: DECK.z, ry: 0, faceUp: false, t0: (t0 || now) + i * 230, dur: 480 }; it.from.faceUp = false; });
    }
    C.prevMoves = moves; C.noFlight = false;
    T.set(items);
  }
  C.onState = (st) => {
    const v = st.view; if (st.moves < C.prevMoves) C.prevMoves = -1;          // a rematch started
    C.view = v; render();
    A.over = st.status === 'over' ? { result: st.result, reason: st.reason } : null;
    A.state = v;
    renderLog(st);
  };
  function renderLog(st) {
    const v = C.view, log = $('#a-log'); log.textContent = ''; if (!v || !v.last) return;
    const e = v.last, who = A.names[e.who] || 'Someone', kind = C.mode;
    const nice = (id) => (kind === 'colorrush' ? cardWords(id) : `${id.slice(0, -1)} of ${NAMES[suitOf(id)]}`);
    let t = '';
    if (e.a === 'play') t = `${who} played ${nice(e.c)}` + (e.c === 'W' || e.c === 'F' || e.c.startsWith('8') ? ` and picked ${NAMES[e.s]}` : '') + (e.fx === 'draw2' ? `. ${e.took} cards drawn and a turn lost` : e.fx === 'draw4' ? `. ${e.took} cards drawn and a turn lost` : e.fx === 'skip' || e.fx === 'reverse' ? '. Skips a turn' : '') + '.';
    else if (e.a === 'draw') t = `${who} drew ${e.n} card${e.n === 1 ? '' : 's'}${e.pass ? ' and passed' : ''}.`;
    else if (e.a === 'keep') t = `${who} kept the card.`;
    log.textContent = t;
  }
  const cardWords = (id) => (id === 'W' ? 'a Wild' : id === 'F' ? 'a Wild +4' : `${NAMES[id[0]]} ${id[1] === 'S' ? 'Skip' : id[1] === 'V' ? 'Reverse' : id[1] === 'P' ? '+2' : id[1]}`);
  C.turnSeat = () => (C.mode === 'solitaire' || !C.view || C.view.over ? 0 : C.view.t);
  C.aux = (seat) => (C.view && C.view.counts ? C.view.counts[String(seat)] + ' cards' : '');
  C.statusText = () => {
    const st = A.online && A.online.state, v = C.view;
    if (C.mode === 'solitaire') { const s = C.sol; return s ? { main: s.won ? 'You won!' : `Moves: ${s.moves}`, sub: `Stock ${s.stock.length} · Foundations ${s.found.reduce((a, f) => a + f.length, 0)}/52` } : { main: '' }; }
    if (A.netDown) return { main: 'Connection lost. Trying again…' };
    if (!st || st.status === 'waiting') return { main: 'Waiting for a classmate…', sub: 'Tell them the game code.' };
    if (!v) return { main: '' };
    if (v.over) return { main: v.over === 3 ? 'Nobody can move: draw' : `${A.names[v.over]} wins` };
    const mine = A.my === v.t;
    if (A.my === 's') return { main: `${A.names[v.t]} to play` };
    if (!mine) return { main: `${A.names[v.t]} is playing…`, sub: st.bot ? 'The computer is thinking.' : '' };
    if (v.mustDraw) return { main: 'Nothing to play', sub: 'Draw a card from the pile.' };
    if (v.canKeep) return { main: 'Play the card you drew, or keep it', sub: '' };
    return { main: 'Your turn', sub: C.mode === 'crazy8' ? 'Match the suit or the number. Eights are wild.' : 'Match the color or the symbol. Wilds go on anything.' };
  };
  C.panel = () => {
    const v = C.view, mine = v && A.my === v.t && !v.over;
    const draw = $('#a-draw'), keep = $('#a-keep');
    draw.classList.toggle('hidden', !(C.mode !== 'solitaire' && mine && v.mustDraw));
    keep.classList.toggle('hidden', !(C.mode === 'colorrush' && mine && v.canKeep));
    if (C.mode === 'solitaire') { $('#a-again').classList.remove('hidden'); $('#a-again').textContent = 'New deal'; $('#a-undo').classList.remove('hidden'); $('#a-hint').classList.add('hidden'); $('#a-resign').classList.add('hidden'); $('#a-auto').classList.toggle('hidden', !Solo.canAuto()); }
    else $('#a-auto').classList.add('hidden');
  };
  $('#a-draw').onclick = () => { if (C.view && C.view.mustDraw) sendMove({ a: 'draw' }); };
  $('#a-keep').onclick = () => { if (C.view && C.view.canKeep) sendMove({ a: 'pass' }); };

  function chooser(kind, done) {
    const ids = kind === 'colorrush' ? COLOR_ORDER : SUIT_ORDER;
    openModal('pick', (box) => {
      box.append(el('h2', '', kind === 'colorrush' ? 'Pick a color' : 'Pick a suit'));
      const row = el('div', 'promo');
      for (const c of ids) {
        const b = el('button'); b.setAttribute('aria-label', NAMES[c]); b.title = NAMES[c];
        const cv = document.createElement('canvas'); cv.width = 64; cv.height = 64; const cell = C.kit.chip(c);
        cv.getContext('2d').drawImage(C.kit.canvas, (cell % C.kit.cols) * C.kit.cw + 14, Math.floor(cell / C.kit.cols) * C.kit.ch + 40, C.kit.cw - 28, C.kit.cw - 28, 0, 0, 64, 64);
        b.append(cv); b.onclick = () => { closeModal(); done(c); }; row.append(b);
      }
      box.append(row); const cancel = el('button', 'btn', 'Cancel'); cancel.onclick = closeModal; box.append(cancel);
    });
  }
  function cardClick(k) {
    const v = C.view, it = C.mineItems && C.mineItems[k]; if (!v || !it || !it.id) return;
    if (A.my !== v.t || v.over) return;
    if (!v.legal.includes(it.id)) { toast(v.mustDraw ? 'Nothing you hold can be played. Draw a card.' : 'That card cannot be played right now.'); return; }
    const wild = C.mode === 'colorrush' ? it.id === 'W' || it.id === 'F' : it.id.startsWith('8');
    if (wild) chooser(C.mode, (s) => sendMove({ a: 'play', c: it.id, s })); else sendMove({ a: 'play', c: it.id });
  }
  function hitHand(pt) {
    const n = C.mineItems ? C.mineItems.length : 0; if (!pt || !n) return -1;
    for (let k = n - 1; k >= 0; k--) { const it = C.mineItems[k]; if (Math.abs(pt.x - it.x) <= 0.575 && Math.abs(pt.z - (it.z + (C.hover === k ? 0.4 : 0))) <= 0.8) return k; }
    return -1;
  }
  const nearDeck = (pt) => pt && Math.abs(pt.x - DECK.x) < 0.7 && Math.abs(pt.z - DECK.z) < 0.9;

  // ================================================================= Klondike Solitaire
  const Solo = {
    deal() {
      const ids = []; for (const s of SUIT_ORDER) for (const r of ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K']) ids.push(r + s);
      for (let i = ids.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [ids[i], ids[j]] = [ids[j], ids[i]]; }
      const tab = []; for (let c = 0; c < 7; c++) { const col = []; for (let r = 0; r <= c; r++) col.push({ id: ids.pop(), up: r === c }); tab.push(col); }
      C.sol = { stock: ids, waste: [], found: [[], [], [], []], tab, draw: +store.get('arc.sol.draw', '1') === 3 ? 3 : 1, moves: 0, hist: [], won: false };
      A.over = null; closeModal(); C.prevPos = null; Solo.layout(true); Arc.renderPanel();
    },
    snap() { const s = C.sol; C.sol.hist.push(JSON.stringify({ stock: s.stock, waste: s.waste, found: s.found, tab: s.tab, moves: s.moves })); if (s.hist.length > 300) s.hist.shift(); },
    undo() { const s = C.sol; if (!s || !s.hist.length) return; Object.assign(s, JSON.parse(s.hist.pop()), { won: false }); A.over = null; closeModal(); Solo.layout(); Arc.renderPanel(); },
    canStack(id, onto) { return onto ? isRed(id) !== isRed(onto) && rankOf(id) === rankOf(onto) - 1 : rankOf(id) === 13; },
    foundFor(id) { const s = C.sol; for (let f = 0; f < 4; f++) { const p = s.found[f]; if (p.length && suitOf(p[0]) === suitOf(id) && rankOf(id) === p.length + 1) return f; } if (rankOf(id) === 1) for (let f = 0; f < 4; f++) if (!s.found[f].length) return f; return -1; },
    draw() {
      const s = C.sol; Solo.snap();
      if (s.stock.length) { for (let i = 0; i < s.draw && s.stock.length; i++) s.waste.push(s.stock.pop()); }
      else if (s.waste.length) { s.stock = s.waste.reverse(); s.waste = []; } else { s.hist.pop(); return; }
      s.moves++; Solo.layout(); Arc.renderPanel();
    },
    grab(src) {              // src: {from:'tab',col,idx} | {from:'waste'} | {from:'found',f} -> array of ids
      const s = C.sol;
      if (src.from === 'tab') return s.tab[src.col].slice(src.idx).map((c) => c.id);
      if (src.from === 'waste') return s.waste.length ? [s.waste[s.waste.length - 1]] : [];
      return s.found[src.f].length ? [s.found[src.f][s.found[src.f].length - 1]] : [];
    },
    take(src, n) {
      const s = C.sol;
      if (src.from === 'tab') { s.tab[src.col].splice(src.idx, n); const col = s.tab[src.col]; if (col.length) col[col.length - 1].up = true; }
      else if (src.from === 'waste') s.waste.pop(); else s.found[src.f].pop();
    },
    put(dst, ids) {
      const s = C.sol;
      if (dst.to === 'tab') ids.forEach((id) => s.tab[dst.col].push({ id, up: true })); else s.found[dst.f].push(ids[0]);
    },
    legal(ids, dst) {
      const s = C.sol, first = ids[0];
      if (dst.to === 'found') return ids.length === 1 && Solo.foundFor(first) === dst.f;
      const col = s.tab[dst.col], top = col.length ? col[col.length - 1] : null;
      return top ? top.up && Solo.canStack(first, top.id) : rankOf(first) === 13;
    },
    move(src, dst) {
      const ids = Solo.grab(src); if (!ids.length || !Solo.legal(ids, dst)) return false;
      if (src.from === 'tab' && dst.to === 'tab' && src.col === dst.col) return false;
      Solo.snap(); Solo.take(src, ids.length); Solo.put(dst, ids); C.sol.moves++;
      Solo.afterMove(); return true;
    },
    auto(src) {              // tap a card: foundation first, then the first column it fits on
      const ids = Solo.grab(src); if (!ids.length) return false;
      if (ids.length === 1) { const f = Solo.foundFor(ids[0]); if (f >= 0 && src.from !== 'found') return Solo.move(src, { to: 'found', f }); }
      const s = C.sol;
      for (let c = 0; c < 7; c++) { if (src.from === 'tab' && src.col === c) continue; const col = s.tab[c]; if (col.length && Solo.legal(ids, { to: 'tab', col: c })) return Solo.move(src, { to: 'tab', col: c }); }
      for (let c = 0; c < 7; c++) { if (src.from === 'tab' && src.col === c) continue; if (!s.tab[c].length && Solo.legal(ids, { to: 'tab', col: c }) && !(src.from === 'tab' && src.idx === 0)) return Solo.move(src, { to: 'tab', col: c }); }
      return false;
    },
    afterMove() {
      const s = C.sol; Solo.layout();
      if (s.found.every((p) => p.length === 13)) { s.won = true; A.over = { result: '1-0', reason: 'win' }; Arc.renderPanel(); setTimeout(Arc.showOver, 700); } else Arc.renderPanel();
    },
    canAuto() { const s = C.sol; return !!s && !s.won && !s.stock.length && !s.waste.length && s.tab.every((c) => c.every((x) => x.up)); },
    autoComplete() {
      const s = C.sol; if (!Solo.canAuto()) return;
      let moved = false;
      for (let c = 0; c < 7 && !moved; c++) { const col = s.tab[c]; if (col.length) { const id = col[col.length - 1].id, f = Solo.foundFor(id); if (f >= 0) { Solo.move({ from: 'tab', col: c, idx: col.length - 1 }, { to: 'found', f }); moved = true; } } }
      if (moved && !s.won) C.timer = setTimeout(Solo.autoComplete, 140);
    },
    // ---- positions
    colX: (i) => (i - 3) * 2.2,
    layout(first) {
      const s = C.sol, T = C.T, kit = C.kit, items = [], now = performance.now(), pos = new Map();
      const z0 = -1.55, TOP = -4.0, S = 1.2;
      const add = (key, id, up, x, y, z, extra) => { const it = Object.assign({ key, id: up ? id : null, faceUp: up, x, y, z, ry: 0, s: S }, extra); items.push(it); if (id) pos.set(id, it); return it; };
      // empty slots
      items.push({ key: 'sl0', cell: kit.blank, faceUp: true, x: Solo.colX(0), y: 0.01, z: TOP, ry: 0, s: S, dim: 0.62 });
      for (let f = 0; f < 4; f++) items.push({ key: 'sf' + f, cell: kit.blank, faceUp: true, x: Solo.colX(3 + f), y: 0.01, z: TOP, ry: 0, s: S, dim: 0.62 });
      for (let c = 0; c < 7; c++) items.push({ key: 'st' + c, cell: kit.blank, faceUp: true, x: Solo.colX(c), y: 0.01, z: z0, ry: 0, s: S, dim: 0.5 });
      s.stock.forEach((id, i) => { if (i % 3 === 0 || i === s.stock.length - 1) add('k' + id, id, false, Solo.colX(0), 0.04 + (i / 3) * 0.012, TOP); });
      const wn = s.waste.length;
      s.waste.forEach((id, i) => { const back = wn - 1 - i, shown = s.draw === 3 ? clamp(2 - back, 0, 2) : 0; add('w' + id, id, true, Solo.colX(1) + (back < 3 && s.draw === 3 ? (2 - back) * 0.5 - 0.0 : 0) * (1), 0.04 + i * 0.012, TOP); void shown; });
      s.found.forEach((p, f) => p.forEach((id, i) => add('f' + id, id, true, Solo.colX(3 + f), 0.04 + i * 0.012, TOP)));
      s.tab.forEach((col, c) => {
        const down = 0.26, up = 0.56; let total = 0; col.forEach((card, i) => { if (i < col.length - 1) total += card.up ? up : down; });
        const k = total > 6.4 ? 6.4 / total : 1; let z = z0;
        col.forEach((card, i) => { add('t' + card.id, card.id, card.up, Solo.colX(c), 0.04 + i * 0.012, z); z += (card.up ? up : down) * k; });
      });
      // cards that moved glide from where they were
      const prev = C.prevPos;
      if (prev && !first) for (const [id, it] of pos) { const p = prev.get(id); if (p && (Math.abs(p.x - it.x) > 0.02 || Math.abs(p.z - it.z) > 0.02)) it.from = { x: p.x, y: Math.max(0.05, p.y), z: p.z, ry: 0, faceUp: p.faceUp, t0: now, dur: 240, arc: 0.5 }; }
      if (first) { let n = 0; for (const [id, it] of pos) if (it.key[0] === 't') it.from = { x: Solo.colX(0), y: 0.1, z: TOP, ry: 0, faceUp: false, t0: now + (n++) * 28, dur: 420, arc: 0.8 }; }
      // a card being dragged follows the pointer
      if (C.drag && C.drag.moved) C.drag.ids.forEach((id, k) => { const it = pos.get(id); if (it) { it.from = null; it.x = C.drag.x; it.z = C.drag.z + k * 0.5; it.y = 1.2 + k * 0.02; it.ry = 0; it.glow = [1, 0.86, 0.2]; } });
      C.prevPos = new Map(Array.from(pos, ([id, it]) => [id, { x: it.x, y: it.y, z: it.z, faceUp: it.faceUp }]));
      T.set(items); C.items = items;
    },
    // ---- pointer
    pick(pt) {                // what is under the table point -> {src, ids} | {stock:true} | null
      const s = C.sol; if (!pt) return null;
      for (let c = 0; c < 7; c++) {
        if (Math.abs(pt.x - Solo.colX(c)) > 0.6) continue;
        const col = s.tab[c]; if (!col.length) continue;
        let items = C.items.filter((it) => it.key[0] === 't' && col.some((k) => 't' + k.id === it.key));
        items.sort((a, b) => a.z - b.z);
        for (let i = items.length - 1; i >= 0; i--) if (pt.z >= items[i].z - 0.78 && pt.z <= items[i].z + 0.78) { const card = col[i]; if (!card.up) return null; return { src: { from: 'tab', col: c, idx: i } }; }
      }
      if (Math.abs(pt.z + 4.0) < 0.85) {
        if (Math.abs(pt.x - Solo.colX(0)) < 0.65) return { stock: true };
        if (s.waste.length) { const wi = C.items.find((it) => it.key === 'w' + s.waste[s.waste.length - 1]); if (wi && Math.abs(pt.x - wi.x) < 0.65) return { src: { from: 'waste' } }; }
        for (let f = 0; f < 4; f++) if (Math.abs(pt.x - Solo.colX(3 + f)) < 0.65 && s.found[f].length) return { src: { from: 'found', f } };
      }
      return null;
    },
    target(pt) {
      if (!pt) return null;
      if (pt.z < -2.7) { for (let f = 0; f < 4; f++) if (Math.abs(pt.x - Solo.colX(3 + f)) < 1.05) return { to: 'found', f }; return null; }
      for (let c = 0; c < 7; c++) if (Math.abs(pt.x - Solo.colX(c)) < 1.05) return { to: 'tab', col: c };
      return null;
    },
  };

  // ================================================================= pointer wiring (cards screen only)
  const stage = $('#arc-stage'); let down = null;
  const active = () => A.adapter === C && C.T;
  stage.addEventListener('pointerdown', (e) => {
    if (!active() || (e.button !== 0 && e.pointerType === 'mouse')) return;
    try { stage.setPointerCapture(e.pointerId); } catch (x) { /* ignore */ }
    down = { x: e.clientX, y: e.clientY, lx: e.clientX, ly: e.clientY, moved: false, pt: C.T.toTable(e.clientX, e.clientY) };
    if (C.mode === 'solitaire' && C.sol && !C.sol.won) { const h = Solo.pick(down.pt); if (h && h.src) { const ids = Solo.grab(h.src); if (ids.length) C.drag = { src: h.src, ids, moved: false, x: down.pt.x, z: down.pt.z, off: 0 }; } }
  });
  stage.addEventListener('pointermove', (e) => {
    if (!active()) return;
    const pt = C.T.toTable(e.clientX, e.clientY);
    if (down) {
      if (!down.moved && Math.hypot(e.clientX - down.x, e.clientY - down.y) > 7) down.moved = true;
      if (down.moved) {
        if (C.drag) { C.drag.moved = true; if (pt) { C.drag.x = pt.x; C.drag.z = pt.z; } Solo.layout(); }
        else if (A.stage.mode() === '3d') C.T.orbit(e.clientX - down.lx, e.clientY - down.ly);
      }
      down.lx = e.clientX; down.ly = e.clientY;
    } else if (C.mode !== 'solitaire') { const k = hitHand(pt); if (k !== C.hover) { C.hover = k; render(); } }
  });
  const finish = (e, cancel) => {
    if (!active()) return; const d = down; down = null; if (!d) return;
    const pt = C.T.toTable(e.clientX, e.clientY);
    if (C.mode === 'solitaire') {
      const drag = C.drag; C.drag = null;
      if (cancel) return Solo.layout();
      if (drag && drag.moved) { const dst = Solo.target(pt); const ok = dst && Solo.move(drag.src, dst); if (!ok) { C.prevPos = C.prevPos; Solo.layout(); } return; }
      if (d.moved) return Solo.layout();
      const h = Solo.pick(d.pt); if (!h) return Solo.layout();
      if (h.stock) return Solo.draw();
      if (!Solo.auto(h.src)) { toast('No move for that card.'); Solo.layout(); }
      return;
    }
    if (cancel || d.moved) return;
    const k = hitHand(d.pt); if (k >= 0) return cardClick(k);
    if (nearDeck(d.pt) && C.view && C.view.mustDraw && A.my === C.view.t) sendMove({ a: 'draw' });
  };
  stage.addEventListener('pointerup', (e) => finish(e, false)); stage.addEventListener('pointercancel', (e) => finish(e, true));
  stage.addEventListener('pointerleave', () => { if (active() && C.mode !== 'solitaire' && C.hover !== -1) { C.hover = -1; render(); } });
  stage.addEventListener('dblclick', () => { if (active()) C.T.resetCam(); });
  C.undo = () => Solo.undo();
  C.hint = null;
  C.overTexts = () => (C.mode === 'solitaire' ? { title: 'You won!', msg: `Cleared in ${C.sol.moves} moves.` } : null);
  $('#a-auto').onclick = () => Solo.autoComplete();
  window.__solo = Solo; window.__cards = C;
})();
