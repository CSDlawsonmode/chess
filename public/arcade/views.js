/* Views for the three board games. Each view draws the same game state two ways: flat on a 2D canvas, or as a real 3D scene.
 *   const v = ARC_VIEWS.connect4(stage)      stage = { c2, c3, scene (Scene3D or null), mode: () => '2d' | '3d' }
 *   v.update(state, ui)   ui = { sel, targets: [sq], hint: [sq], myTurn, orient }   (orient 1 or 2: whose side is at the bottom)
 *   v.draw()  v.pick(clientX, clientY) -> { sq } | { col } | null   v.hover(x, y)   v.orbit(dx, dy)   v.resetCam()
 */
(function () {
  'use strict';
  const K = window.Board3D && window.Board3D.kit;
  const ease = (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
  const hex = (h) => { h = h.replace('#', ''); const v = parseInt(h, 16); return [(v >> 16 & 255) / 255, (v >> 8 & 255) / 255, (v & 255) / 255]; };
  const mix = (a, b, t) => a.map((x, i) => x + (b[i] - x) * t);
  const shade = (c, k) => c.map((x) => Math.max(0, Math.min(1, x * k)));
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  function prep(c) {
    const dpr = Math.min(window.devicePixelRatio || 1, 2), w = c.clientWidth, h = c.clientHeight;
    if (!w || !h) return null;
    if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); }
    const ctx = c.getContext('2d'); ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, w, h);
    return { ctx, W: w, H: h };
  }
  const css = (c, a) => 'rgba(' + c.map((x) => Math.round(x * 255)).join(',') + ',' + (a == null ? 1 : a) + ')';
  function ball(ctx, x, y, r, col, lift) {                       // a shaded disc
    const g = ctx.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.1, x, y, r);
    g.addColorStop(0, css(shade(col, 1.35 + (lift || 0)))); g.addColorStop(0.7, css(col)); g.addColorStop(1, css(shade(col, 0.62)));
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  }

  // 3D helpers shared by the views
  function discMesh(g, r, h, rim) { K.lathe(g, [[0, 0], [r - rim, 0], [r, rim], [r, h - rim], [r - rim, h], [0, h]], 0, 0, 0, 28); }
  function squaresMesh(g, parity) {
    const up = [0, 1, 0];
    for (let i = 0; i < 64; i++) { const r = i >> 3, c = i & 7; if ((r + c) % 2 !== parity) continue; const x = c - 4, z = r - 4; K.quad(g, [x, 0, z], [x, 0, z + 1], [x + 1, 0, z + 1], [x + 1, 0, z], up, up, up, up); }
  }
  function boardMeshes(scene, key) {
    if (scene.meshes[key + 'L']) return;
    const a = [], b = [], f = [];
    squaresMesh(a, 0); squaresMesh(b, 1); K.box(f, 0, -0.2, 0, 8.7, 0.36, 8.7, 0);
    scene.mesh(key + 'L', a); scene.mesh(key + 'D', b); scene.mesh(key + 'F', f);
  }

  function makeCamera(base) {
    const cam = Object.assign({ az: 0, el: 0.8, dist: 16.4, tx: 0, ty: 0, tz: 0.4, fov: 0.56 }, base);
    return { cam, home: Object.assign({}, cam) };
  }

  // ---- shared skeleton: handles canvases, redraw loop, orbit ----
  function skeleton(stage, o) {
    const V = {
      state: null, prev: null, ui: {}, theme: null, anim: null, hoverv: null, orient: 1,
      is3d: () => stage.mode() === '3d' && stage.scene,
      cam: makeCamera(o.cam),
      raf: 0,
      dead: false,
      dispose() { V.dead = true; if (V.raf) cancelAnimationFrame(V.raf); V.raf = 0; },
      again() { if (V.dead) return; if (!V.raf) V.raf = requestAnimationFrame(() => { V.raf = 0; V.draw(); }); },
      draw() {
        const t = performance.now();
        const busy = V.is3d() ? V.draw3d(t) : V.draw2d(t);
        if (busy) V.again();
      },
      orbit(dx, dy) { const c = V.cam.cam; c.az -= dx * 0.008; c.el = clamp(c.el + dy * 0.006, o.minEl || 0.25, o.maxEl || 1.45); if (o.maxAz != null) c.az = clamp(c.az, V.cam.home.az - o.maxAz, V.cam.home.az + o.maxAz); V.again(); },
      resetCam() { Object.assign(V.cam.cam, V.cam.home); V.again(); },
      snapOrient(n) { V.orient = n; if (o.flipsCam) { V.cam.cam.az = n === 2 ? Math.PI : 0; V.cam.home.az = V.cam.cam.az; V.camTo = null; } },
      setOrient(n) { if (V.orient !== n) { V.orient = n; if (o.flipsCam) { V.camTo = { from: V.cam.cam.az, to: n === 2 ? Math.PI : 0, t0: performance.now() }; } V.again(); } },
    };
    return V;
  }
  function stepCam(V, now) {
    const a = V.camTo; if (!a) return false;
    const t = clamp((now - a.t0) / 700, 0, 1); V.cam.cam.az = a.from + (a.to - a.from) * ease(t);
    if (t >= 1) { V.camTo = null; V.cam.home.az = a.to; }
    return t < 1;
  }

  // =============================================================== CONNECT FOUR
  const C4THEMES = [
    { id: 'classic', label: 'Classic', sw: ['#1d4ed8', '#e53935'], board: '#1f4fd8', hole: '#0a1745', p1: '#e53935', p2: '#fbc02d' },
    { id: 'neon', label: 'Neon', sw: ['#5b21b6', '#22e1ff'], board: '#5b21b6', hole: '#12082b', p1: '#ff4fa3', p2: '#3df5ff' },
    { id: 'wood', label: 'Wood', sw: ['#8a5a2b', '#f2ede0'], board: '#9a6a36', hole: '#2f1d0c', p1: '#f4efe4', p2: '#222222' },
  ];
  function connect4(stage) {
    const V = skeleton(stage, { cam: { az: 0, el: 0.3, dist: 17.5, tx: 0, ty: 3.6, tz: 0, minAspect: 1.0 }, minEl: 0.12, maxEl: 0.9, maxAz: 0.8 });
    V.themes = C4THEMES; V.theme = C4THEMES[0];
    let fall = null;
    const th = () => ({ board: hex(V.theme.board), hole: hex(V.theme.hole), p1: hex(V.theme.p1), p2: hex(V.theme.p2) });
    V.update = (s, ui) => {
      const prev = V.state; V.state = s; V.ui = ui || {};
      if (prev && s.last >= 0 && !prev.b[s.last] && s.b[s.last]) { const rows = 5.5 - (s.last / 7 | 0) + 1.5; fall = { i: s.last, t0: performance.now(), dur: 200 + 85 * rows }; }
      else if (!prev || s.b.filter(Boolean).length < prev.b.filter(Boolean).length || s.b.every((x) => !x)) fall = null;
      V.again();
    };
    V.setTheme = (id) => { V.theme = C4THEMES.find((t) => t.id === id) || C4THEMES[0]; V.again(); };
    const fallY = (now) => {              // height offset in cells above the resting place, with a small bounce
      if (!fall) return 0;
      const t = (now - fall.t0) / fall.dur, rows = 7.2 - (fall.i / 7 | 0);
      if (t < 1) return rows * (1 - t * t);
      const b = (now - fall.t0 - fall.dur) / 220; if (b >= 1) { fall = null; return 0; }
      return Math.abs(Math.sin(b * Math.PI)) * 0.16 * (1 - b);
    };
    const mine = () => V.ui.myTurn && V.state && !V.state.over;
    // ---- 2D ----
    function geo(W, H) { const u = Math.min(W / 7.5, H / 7.7); return { u, x0: (W - 7 * u) / 2, y0: (H - 7 * u) / 2 + u }; }
    V.draw2d = (now) => {
      const p = prep(stage.c2); if (!p || !V.state) return false;
      const { ctx, W, H } = p, g = geo(W, H), u = g.u, T = th(), s = V.state;
      const cx = (c) => g.x0 + (c + 0.5) * u, cy = (r) => g.y0 + (5 - r + 0.5) * u;
      const dy = fallY(now);
      for (let i = 0; i < 42; i++) if (s.b[i]) { const r = i / 7 | 0; ball(ctx, cx(i % 7), cy(r) - (fall && fall.i === i ? dy * u : 0), u * 0.4, s.b[i] === 1 ? T.p1 : T.p2); }
      ctx.save(); ctx.fillStyle = css(T.board); ctx.beginPath();
      const rr = u * 0.25; ctx.roundRect ? ctx.roundRect(g.x0 - u * 0.15, g.y0 - u * 0.15, 7 * u + u * 0.3, 6 * u + u * 0.3, rr) : ctx.rect(g.x0 - u * 0.15, g.y0 - u * 0.15, 7 * u + u * 0.3, 6 * u + u * 0.3);
      for (let i = 0; i < 42; i++) { ctx.moveTo(cx(i % 7) + u * 0.4, cy(i / 7 | 0)); ctx.arc(cx(i % 7), cy(i / 7 | 0), u * 0.4, 0, Math.PI * 2, true); }
      ctx.fill('evenodd'); ctx.lineWidth = 2; ctx.strokeStyle = css(shade(T.board, 0.6));
      for (let i = 0; i < 42; i++) { ctx.beginPath(); ctx.arc(cx(i % 7), cy(i / 7 | 0), u * 0.4, 0, Math.PI * 2); ctx.stroke(); }
      ctx.restore();
      if (s.win) for (const i of s.win) { ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(255,255,255,.95)'; ctx.beginPath(); ctx.arc(cx(i % 7), cy(i / 7 | 0), u * 0.43, 0, Math.PI * 2); ctx.stroke(); }
      else if (s.last >= 0) { ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(255,255,255,.55)'; ctx.beginPath(); ctx.arc(cx(s.last % 7), cy(s.last / 7 | 0), u * 0.2, 0, Math.PI * 2); ctx.stroke(); }
      const hc = V.ui.hint && V.ui.hint.length ? V.ui.hint[0] : V.hoverv && V.hoverv.col != null ? V.hoverv.col : -1;
      if (hc >= 0 && mine()) { ctx.globalAlpha = V.ui.hint && V.ui.hint.length ? 1 : 0.7; ball(ctx, cx(hc), g.y0 - u * 0.75, u * 0.36, s.t === 1 ? T.p1 : T.p2); ctx.globalAlpha = 1; }
      return !!fall;
    };
    V.pick2d = (x, y) => { const r = stage.c2.getBoundingClientRect(), g = geo(r.width, r.height), c = Math.floor((x - r.left - g.x0) / g.u); return c >= 0 && c < 7 && y - r.top > g.y0 - g.u * 1.4 ? { col: c } : null; };
    // ---- 3D ----
    function build3d(sc) {
      if (sc.meshes.c4plate) return;
      const plate = [], up = [0, 0, 1], dn = [0, 0, -1], N = 24, R = 0.4;
      const sqpt = (a) => { const cs = Math.cos(a), sn = Math.sin(a), k = 0.5 / Math.max(Math.abs(cs), Math.abs(sn)); return [cs * k, sn * k]; };
      for (let c = 0; c < 7; c++) for (let r = 0; r < 6; r++) {
        const ox = c - 3, oy = r + 0.5;
        for (let k = 0; k < N; k++) {
          const a0 = k / N * Math.PI * 2, a1 = (k + 1) / N * Math.PI * 2, s0 = sqpt(a0), s1 = sqpt(a1);
          const c0 = [Math.cos(a0) * R, Math.sin(a0) * R], c1 = [Math.cos(a1) * R, Math.sin(a1) * R];
          for (const [z, nz] of [[0.26, up], [-0.26, dn]]) {
            K.tri(plate, [ox + c0[0], oy + c0[1], z], [ox + s0[0], oy + s0[1], z], [ox + s1[0], oy + s1[1], z], nz, nz, nz);
            K.tri(plate, [ox + c0[0], oy + c0[1], z], [ox + s1[0], oy + s1[1], z], [ox + c1[0], oy + c1[1], z], nz, nz, nz);
          }
          const n0 = [-Math.cos((a0 + a1) / 2), -Math.sin((a0 + a1) / 2), 0];                  // the wall of the hole, facing the middle
          K.quad(plate, [ox + c0[0], oy + c0[1], -0.26], [ox + c1[0], oy + c1[1], -0.26], [ox + c1[0], oy + c1[1], 0.26], [ox + c0[0], oy + c0[1], 0.26], n0, n0, n0, n0);
        }
      }
      sc.mesh('c4plate', plate);
      const frame = [];
      K.box(frame, -3.75, 3.1, 0, 0.5, 6.7, 0.7, 0); K.box(frame, 3.75, 3.1, 0, 0.5, 6.7, 0.7, 0); K.box(frame, 0, 6.35, 0, 8, 0.5, 0.7, 0);
      K.box(frame, 0, -0.15, 0, 8, 0.4, 0.7, 0); K.box(frame, -3.4, -0.55, 0, 0.7, 0.5, 2.6, 0); K.box(frame, 3.4, -0.55, 0, 0.7, 0.5, 2.6, 0); K.box(frame, 0, -0.75, 0, 8, 0.15, 3, 0);
      sc.mesh('c4frame', frame);
      const d = []; K.lathe(d, [[0, -0.17], [0.34, -0.17], [0.37, -0.13], [0.37, 0.13], [0.34, 0.17], [0.27, 0.17], [0.27, 0.14], [0, 0.14]], 0, 0, 0, 30); sc.mesh('c4disc', d);
    }
    V.draw3d = (now) => {
      const sc = stage.scene; build3d(sc); const s = V.state; if (!s) return false;
      sc.tick = null; const T = th(), cam = V.cam.cam, busy = stepCam(V, now);
      const dy = fallY(now), over = [], under = [{ m: 'c4plate', x: 0, y: 0, z: 0, c: mix(T.board, [1, 1, 1], 0.2), spec: 0.5 }, { m: 'c4frame', x: 0, y: 0, z: 0, c: mix(T.board, [1, 1, 1], 0.08), spec: 0.4 }];
      const pulse = 1 + 0.06 * Math.sin(now / 160);
      for (let i = 0; i < 42; i++) if (s.b[i]) {
        const win = s.win && s.win.includes(i);
        over.push({ m: 'c4disc', x: (i % 7) - 3, y: (i / 7 | 0) + 0.5 + (fall && fall.i === i ? dy : 0), z: 0, rx: Math.PI / 2, s: win ? [pulse, 1, pulse] : 1, c: win ? mix(s.b[i] === 1 ? T.p1 : T.p2, [1, 1, 1], 0.28) : (s.b[i] === 1 ? T.p1 : T.p2), spec: 0.6 });
      }
      const hc = V.ui.hint && V.ui.hint.length ? V.ui.hint[0] : V.hoverv && V.hoverv.col != null ? V.hoverv.col : -1;
      if (hc >= 0 && mine()) over.push({ m: 'c4disc', x: hc - 3, y: 7.1, z: 0, rx: Math.PI / 2, c: s.t === 1 ? T.p1 : T.p2, spec: 0.6 });
      const flats = [{ x: 0.2, z: 0.2, y: 0.01, w: 9.4, d: 3.4, c: [0, 0, 0, 0.35], mode: 1 }];
      sc.draw({ under, flats, over }, cam);
      return busy || !!fall || !!(s.win);
    };
    V.pick3d = (x, y) => { const h = stage.scene.hitZ(x, y, V.cam.cam, 0); if (!h) return null; const c = Math.floor(h.x + 3.5); return c >= 0 && c < 7 && h.y > -1 && h.y < 9 ? { col: c } : null; };
    V.pick = (x, y) => (V.is3d() ? V.pick3d(x, y) : V.pick2d(x, y));
    V.hover = (x, y) => { const p = V.pick(x, y); const k = p ? p.col : null; if ((V.hoverv ? V.hoverv.col : null) !== k) { V.hoverv = p; V.again(); } };
    V.leave = () => { V.hoverv = null; V.again(); };
    V.legend = () => { const T = th(); return { 1: V.theme.p1, 2: V.theme.p2 }; };
    return V;
  }

  // =============================================================== REVERSI
  const RVTHEMES = [
    { id: 'felt', label: 'Green felt', sw: ['#2e7d32', '#1b5e20'], a: '#2f8a3a', b: '#287a33', edge: '#4a2f17', black: '#16161a', white: '#f4f1ea' },
    { id: 'ocean', label: 'Ocean', sw: ['#4f86b8', '#2c5f8f'], a: '#5a93c4', b: '#4c82b3', edge: '#1d3a57', black: '#10202f', white: '#f2f8ff' },
    { id: 'neon', label: 'Neon', sw: ['#ff4fa3', '#3df5ff'], a: '#221a3d', b: '#2d2250', edge: '#0a0716', black: '#ff4fa3', white: '#3df5ff' },
  ];
  function squareGeo(W, H, orient) {
    const u = Math.min(W, H) * 0.95 / 8, x0 = (W - 8 * u) / 2, y0 = (H - 8 * u) / 2;
    const cell = (i) => { let r = i >> 3, c = i & 7; if (orient === 2) { r = 7 - r; c = 7 - c; } return [x0 + (c + 0.5) * u, y0 + (r + 0.5) * u]; };
    const at = (px, py) => { let c = Math.floor((px - x0) / u), r = Math.floor((py - y0) / u); if (c < 0 || c > 7 || r < 0 || r > 7) return -1; if (orient === 2) { r = 7 - r; c = 7 - c; } return r * 8 + c; };
    return { u, x0, y0, cell, at };
  }
  function squareBoard2d(ctx, g, T, orient, mark) {
    ctx.fillStyle = T.edge; ctx.fillRect(g.x0 - g.u * 0.2, g.y0 - g.u * 0.2, g.u * 8.4, g.u * 8.4);
    for (let i = 0; i < 64; i++) { const [x, y] = g.cell(i); ctx.fillStyle = ((i >> 3) + (i & 7)) % 2 ? T.b : T.a; ctx.fillRect(x - g.u / 2, y - g.u / 2, g.u, g.u); }
    ctx.fillStyle = 'rgba(255,255,255,.65)'; ctx.font = '600 ' + Math.round(g.u * 0.2) + 'px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (let k = 0; k < 8; k++) {
      const c = orient === 2 ? 7 - k : k, r = orient === 2 ? k : 7 - k;
      ctx.fillText('abcdefgh'[c], g.x0 + (k + 0.5) * g.u, g.y0 + 8.2 * g.u + g.u * 0.02); ctx.fillText(String(r + 1), g.x0 - g.u * 0.1 - g.u * 0.02, g.y0 + (k + 0.5) * g.u);
    }
  }
  function reversi(stage) {
    const V = skeleton(stage, { cam: { az: 0, el: 0.85, dist: 16, tz: 0.5 }, flipsCam: true });
    V.themes = RVTHEMES; V.theme = RVTHEMES[0];
    let flips = null, place = null;
    const th = () => ({ a: hex(V.theme.a), b: hex(V.theme.b), edge: hex(V.theme.edge), black: hex(V.theme.black), white: hex(V.theme.white) });
    V.update = (s, ui) => {
      const prev = V.state; V.state = s; V.ui = ui || {};
      const now = performance.now(); flips = null; place = null;
      if (prev && s.last >= 0 && !prev.b[s.last] && s.b[s.last]) {
        place = { i: s.last, t0: now }; flips = {};
        const r0 = s.last >> 3, c0 = s.last & 7;
        for (let i = 0; i < 64; i++) if (prev.b[i] && prev.b[i] !== s.b[i]) flips[i] = { from: prev.b[i], t0: now + 160 + 85 * (Math.max(Math.abs((i >> 3) - r0), Math.abs((i & 7) - c0)) - 1) };
      }
      V.again();
    };
    V.setTheme = (id) => { V.theme = RVTHEMES.find((t) => t.id === id) || RVTHEMES[0]; V.again(); };
    const FL = 420;
    const discState = (i, now) => {          // -> { owner shown as angle (0 = white up), lift, drop }
      const v = V.state.b[i]; let ang = v === 1 ? Math.PI : 0, lift = 0, scale = 1;
      if (flips && flips[i]) { const t = (now - flips[i].t0) / FL; if (t < 1) { const e = ease(clamp(t, 0, 1)), from = flips[i].from === 1 ? Math.PI : 0; ang = from + (ang - from) * e; lift = t > 0 ? Math.sin(clamp(t, 0, 1) * Math.PI) * 0.7 : 0; } }
      if (place && place.i === i) { const t = (now - place.t0) / 260; if (t < 1) { lift = (1 - t * t) * 1.6; scale = 1; } }
      return { ang, lift, scale };
    };
    const animating = (now) => (place && now - place.t0 < 260) || (flips && Object.values(flips).some((f) => now - f.t0 < FL));
    const mine = () => V.ui.myTurn && V.state && !V.state.over;
    V.draw2d = (now) => {
      const p = prep(stage.c2); if (!p || !V.state) return false;
      const { ctx, W, H } = p, g = squareGeo(W, H, V.orient), T = th(), s = V.state;
      squareBoard2d(ctx, g, V.theme, V.orient);
      if (s.last >= 0) { const [x, y] = g.cell(s.last); ctx.strokeStyle = 'rgba(255,221,51,.9)'; ctx.lineWidth = 3; ctx.strokeRect(x - g.u / 2 + 2, y - g.u / 2 + 2, g.u - 4, g.u - 4); }
      if (mine()) for (const i of V.ui.targets || []) { const [x, y] = g.cell(i); ctx.fillStyle = 'rgba(0,0,0,.28)'; ctx.beginPath(); ctx.arc(x, y, g.u * 0.12, 0, Math.PI * 2); ctx.fill(); }
      for (const i of V.ui.hint || []) { const [x, y] = g.cell(i); ctx.strokeStyle = 'rgba(70,160,255,.95)'; ctx.lineWidth = 4; ctx.strokeRect(x - g.u / 2 + 3, y - g.u / 2 + 3, g.u - 6, g.u - 6); }
      for (let i = 0; i < 64; i++) if (s.b[i]) {
        const d = discState(i, now), [x, y] = g.cell(i), k = Math.cos(d.ang), yy = y - d.lift * g.u * 0.35;
        const col = k >= 0 ? T.white : T.black;
        ctx.save(); ctx.translate(x, yy); ctx.scale(Math.max(0.06, Math.abs(k)), 1); ctx.translate(-x, -yy); ball(ctx, x, yy, g.u * 0.4, col, -0.1); ctx.restore();
      }
      return !!animating(now);
    };
    V.pick2d = (x, y) => { const r = stage.c2.getBoundingClientRect(), g = squareGeo(r.width, r.height, V.orient), i = g.at(x - r.left, y - r.top); return i >= 0 ? { sq: i } : null; };
    function build3d(sc) {
      if (sc.meshes.rvDiscA) return;
      boardMeshes(sc, 'rv');
      const a = [], b = []; K.lathe(a, [[0, 0.07], [0.37, 0.07], [0.4, 0.1], [0.4, 0.14], [0.36, 0.17], [0, 0.17]].reverse(), 0, 0, 0, 30); K.lathe(b, [[0, 0.07], [0.37, 0.07], [0.4, 0.1], [0.4, 0.14], [0.36, 0.17], [0, 0.17]].reverse().map((q) => [q[0], 0.24 - q[1]]), 0, 0, 0, 30);
      // upper half (white face) and lower half (black face) of a two-sided disc, centred on y = 0
      const top = [], bot = [];
      K.lathe(top, [[0, 0.17], [0.34, 0.17], [0.4, 0.1], [0.4, 0.0], [0, 0.0]], 0, 0, 0, 30); K.lathe(bot, [[0, -0.17], [0.34, -0.17], [0.4, -0.1], [0.4, 0.0], [0, 0.0]], 0, 0, 0, 30);
      sc.mesh('rvDiscA', top); sc.mesh('rvDiscB', bot);
    }
    V.draw3d = (now) => {
      const sc = stage.scene; build3d(sc); const s = V.state; if (!s) return false;
      const T = th(), cam = V.cam.cam, busy = stepCam(V, now), under = [], over = [], flats = [];
      under.push({ m: 'rvF', x: 0, y: 0, z: 0, c: T.edge, spec: 0.1 }, { m: 'rvL', x: 0, y: 0, z: 0, c: T.a, spec: 0.1 }, { m: 'rvD', x: 0, y: 0, z: 0, c: T.b, spec: 0.1 });
      const X = (i) => (i & 7) - 3.5, Z = (i) => (i >> 3) - 3.5;
      if (s.last >= 0) flats.push({ x: X(s.last), z: Z(s.last), w: 1, c: [1, 0.87, 0.2, 0.5], mode: 0 });
      if (mine()) for (const i of V.ui.targets || []) flats.push({ x: X(i), z: Z(i), w: 1, c: [0, 0, 0, 0.32], mode: 2 });
      for (const i of V.ui.hint || []) flats.push({ x: X(i), z: Z(i), w: 1, c: [0.25, 0.6, 1, 0.75], mode: 0 });
      for (let i = 0; i < 64; i++) if (s.b[i]) {
        const d = discState(i, now); flats.push({ x: X(i) + 0.05, z: Z(i) + 0.04, y: 0.006, w: 0.95 - d.lift * 0.12, c: [0, 0, 0, 0.4], mode: 1 });
        over.push({ m: 'rvDiscA', x: X(i), y: 0.11 + d.lift, z: Z(i), rx: d.ang, s: [1, 0.62, 1], c: T.white, spec: 0.55 }, { m: 'rvDiscB', x: X(i), y: 0.11 + d.lift, z: Z(i), rx: d.ang, s: [1, 0.62, 1], c: T.black, spec: 0.55 });
      }
      sc.draw({ under, flats, over }, cam);
      return busy || !!animating(now);
    };
    V.pick3d = (x, y) => { const h = stage.scene.hitY(x, y, V.cam.cam, 0.1); if (!h) return null; const c = Math.floor(h.x + 4), r = Math.floor(h.z + 4); return c >= 0 && c < 8 && r >= 0 && r < 8 ? { sq: r * 8 + c } : null; };
    V.pick = (x, y) => (V.is3d() ? V.pick3d(x, y) : V.pick2d(x, y));
    V.hover = () => {}; V.leave = () => {};
    return V;
  }

  // =============================================================== CHECKERS
  const CKTHEMES = [
    { id: 'classic', label: 'Classic', sw: ['#f0d9b5', '#8b5a2b'], a: '#f0d9b5', b: '#8b5a2b', edge: '#3c2410', p1: '#d32f2f', p2: '#26262b' },
    { id: 'ocean', label: 'Ocean', sw: ['#dce9f3', '#5a8cb7'], a: '#dce9f3', b: '#5a8cb7', edge: '#1d3a57', p1: '#f5b82e', p2: '#1d2b5a' },
    { id: 'midnight', label: 'Midnight neon', sw: ['#7df9ff', '#2a3042'], a: '#39425a', b: '#161a28', edge: '#06070d', p1: '#7df9ff', p2: '#ff4fa3' },
  ];
  function checkers(stage) {
    const V = skeleton(stage, { cam: { az: 0, el: 0.8, dist: 16.4, tz: 0.4 }, flipsCam: true });
    V.themes = CKTHEMES; V.theme = CKTHEMES[0];
    let an = null;
    const th = () => ({ a: hex(V.theme.a), b: hex(V.theme.b), edge: hex(V.theme.edge), p1: hex(V.theme.p1), p2: hex(V.theme.p2) });
    const own = (v) => (v ? ((v - 1) % 2) + 1 : 0);
    V.update = (s, ui) => {
      const prev = V.state; V.state = s; V.ui = ui || {}; an = null;
      if (prev && s.last && s.last.length > 1 && prev.b[s.last[0]] && !s.b[s.last[0]]) {
        const path = s.last, caps = [];
        for (let k = 1; k < path.length; k++) { const a = path[k - 1], z = path[k]; if (Math.abs((z >> 3) - (a >> 3)) === 2) caps.push({ sq: (((a >> 3) + (z >> 3)) / 2) * 8 + (((a & 7) + (z & 7)) / 2), v: prev.b[(((a >> 3) + (z >> 3)) / 2) * 8 + (((a & 7) + (z & 7)) / 2)], k }); }
        an = { path, t0: performance.now(), per: 260, v: prev.b[path[0]], caps, end: path[path.length - 1] };
      }
      V.again();
    };
    V.setTheme = (id) => { V.theme = CKTHEMES.find((t) => t.id === id) || CKTHEMES[0]; V.again(); };
    const mine = () => V.ui.myTurn && V.state && !V.state.over;
    const posOf = (i) => [(i & 7) - 3.5, (i >> 3) - 3.5];
    const live = (now) => an && now - an.t0 < an.per * (an.path.length - 1) + 40;
    const mover = (now) => {           // -> {x,z,lift,k (segment index)} of the piece in flight
      const t = (now - an.t0) / an.per, seg = clamp(Math.floor(t), 0, an.path.length - 2), f = clamp(t - seg, 0, 1);
      const a = posOf(an.path[seg]), b = posOf(an.path[seg + 1]);
      return { x: a[0] + (b[0] - a[0]) * ease(f), z: a[1] + (b[1] - a[1]) * ease(f), lift: Math.sin(f * Math.PI) * 0.35, seg };
    };
    const pieces = (now) => {          // everything on the board, with where it is right now
      const s = V.state, out = [], fly = live(now);
      for (let i = 0; i < 64; i++) {
        const v = s.b[i]; if (!v) continue;
        if (fly && i === an.end) { const m = mover(now); out.push({ v: Math.max(v, 0), x: m.x, z: m.z, lift: m.lift, sq: i, shown: (m.seg < an.path.length - 2 ? an.v : v) }); continue; }
        const p = posOf(i); out.push({ v, x: p[0], z: p[1], lift: 0, sq: i, shown: v });
      }
      if (fly) { const m = mover(now); for (const c of an.caps) if (m.seg < c.k - 1 || (m.seg === c.k - 1 && (now - an.t0) / an.per - m.seg < 0.55)) { const p = posOf(c.sq); out.push({ v: c.v, x: p[0], z: p[1], lift: 0, sq: -1, shown: c.v }); } }
      return out;
    };
    const kingNow = (pc) => pc.shown > 2;
    V.draw2d = (now) => {
      const p = prep(stage.c2); if (!p || !V.state) return false;
      const { ctx, W, H } = p, g = squareGeo(W, H, V.orient), T = th(), s = V.state;
      squareBoard2d(ctx, g, V.theme, V.orient);
      const sx = (x, z) => g.cell(Math.round(z + 3.5) * 8 + Math.round(x + 3.5)); void sx;
      const scr = (x, z) => { let c = x + 3.5, r = z + 3.5; if (V.orient === 2) { c = 7 - c; r = 7 - r; } return [g.x0 + (c + 0.5) * g.u, g.y0 + (r + 0.5) * g.u]; };
      const hi = (i, col) => { const [x, y] = g.cell(i); ctx.fillStyle = col; ctx.fillRect(x - g.u / 2, y - g.u / 2, g.u, g.u); };
      if (s.last && s.last.length) { hi(s.last[0], 'rgba(255,221,51,.35)'); hi(s.last[s.last.length - 1], 'rgba(255,221,51,.35)'); }
      if (V.ui.sel != null && V.ui.sel >= 0) hi(V.ui.sel, 'rgba(255,170,0,.55)');
      for (const i of V.ui.hint || []) hi(i, 'rgba(70,160,255,.55)');
      if (mine()) for (const i of V.ui.targets || []) { const [x, y] = g.cell(i); ctx.fillStyle = 'rgba(0,0,0,.3)'; ctx.beginPath(); ctx.arc(x, y, g.u * 0.13, 0, Math.PI * 2); ctx.fill(); }
      for (const pc of pieces(now)) {
        const [x, y0] = scr(pc.x, pc.z), y = y0 - pc.lift * g.u * 0.4, col = own(pc.shown) === 1 ? T.p1 : T.p2, r = g.u * 0.38;
        ctx.fillStyle = 'rgba(0,0,0,.3)'; ctx.beginPath(); ctx.ellipse(x + 2, y0 + 4, r, r * 0.92, 0, 0, Math.PI * 2); ctx.fill();
        ball(ctx, x, y, r, col); ctx.strokeStyle = css(shade(col, 0.55)); ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(x, y, r * 0.7, 0, Math.PI * 2); ctx.stroke();
        if (kingNow(pc)) { ctx.fillStyle = '#ffd24d'; ctx.strokeStyle = '#8a6a10'; ctx.lineWidth = 1.5; ctx.beginPath(); const w = r * 0.55; ctx.moveTo(x - w, y + r * 0.22); ctx.lineTo(x - w, y - r * 0.2); ctx.lineTo(x - w / 2, y); ctx.lineTo(x, y - r * 0.3); ctx.lineTo(x + w / 2, y); ctx.lineTo(x + w, y - r * 0.2); ctx.lineTo(x + w, y + r * 0.22); ctx.closePath(); ctx.fill(); ctx.stroke(); }
      }
      return !!live(now);
    };
    V.pick2d = (x, y) => { const r = stage.c2.getBoundingClientRect(), g = squareGeo(r.width, r.height, V.orient), i = g.at(x - r.left, y - r.top); return i >= 0 ? { sq: i } : null; };
    function build3d(sc) {
      if (sc.meshes.ckMan) return;
      boardMeshes(sc, 'ck');
      const m = []; K.lathe(m, [[0, 0], [0.37, 0], [0.4, 0.03], [0.4, 0.13], [0.37, 0.17], [0.31, 0.17], [0.31, 0.15], [0.25, 0.15], [0.25, 0.17], [0, 0.17]], 0, 0, 0, 30); sc.mesh('ckMan', m);
      const c = []; K.lathe(c, [[0.1, 0], [0.2, 0], [0.22, 0.04], [0.22, 0.09], [0.15, 0.09], [0.15, 0.05], [0.1, 0.05]], 0, 0, 0, 20);
      for (let k = 0; k < 5; k++) { const a = k / 5 * Math.PI * 2; K.sphere(c, Math.cos(a) * 0.2, 0.12, Math.sin(a) * 0.2, 0.045, 8); }
      sc.mesh('ckCrown', c);
    }
    V.draw3d = (now) => {
      const sc = stage.scene; build3d(sc); const s = V.state; if (!s) return false;
      const T = th(), cam = V.cam.cam, busy = stepCam(V, now), under = [], over = [], flats = [];
      under.push({ m: 'ckF', x: 0, y: 0, z: 0, c: T.edge, spec: 0.1 }, { m: 'ckL', x: 0, y: 0, z: 0, c: T.a, spec: 0.1 }, { m: 'ckD', x: 0, y: 0, z: 0, c: T.b, spec: 0.1 });
      const X = (i) => (i & 7) - 3.5, Z = (i) => (i >> 3) - 3.5;
      if (s.last && s.last.length) { flats.push({ x: X(s.last[0]), z: Z(s.last[0]), w: 1, c: [1, 0.87, 0.2, 0.45], mode: 0 }, { x: X(s.last[s.last.length - 1]), z: Z(s.last[s.last.length - 1]), w: 1, c: [1, 0.87, 0.2, 0.45], mode: 0 }); }
      if (V.ui.sel != null && V.ui.sel >= 0) flats.push({ x: X(V.ui.sel), z: Z(V.ui.sel), w: 1, c: [1, 0.67, 0, 0.65], mode: 0 });
      for (const i of V.ui.hint || []) flats.push({ x: X(i), z: Z(i), w: 1, c: [0.25, 0.6, 1, 0.7], mode: 0 });
      if (mine()) for (const i of V.ui.targets || []) flats.push({ x: X(i), z: Z(i), w: 1, c: [0, 0, 0, 0.34], mode: 2 });
      for (const pc of pieces(now)) {
        const col = own(pc.shown) === 1 ? T.p1 : T.p2, y = pc.lift;
        flats.push({ x: pc.x + 0.05, z: pc.z + 0.04, y: 0.006, w: 0.92 - pc.lift * 0.2, c: [0, 0, 0, 0.4], mode: 1 });
        over.push({ m: 'ckMan', x: pc.x, y, z: pc.z, c: col, spec: 0.55 });
        if (kingNow(pc)) { over.push({ m: 'ckMan', x: pc.x, y: y + 0.17, z: pc.z, c: col, spec: 0.55 }, { m: 'ckCrown', x: pc.x, y: y + 0.34, z: pc.z, c: [0.96, 0.75, 0.2], spec: 0.8 }); }
      }
      sc.draw({ under, flats, over }, cam);
      return busy || !!live(now);
    };
    V.pick3d = (x, y) => { const h = stage.scene.hitY(x, y, V.cam.cam, 0.15); if (!h) return null; const c = Math.floor(h.x + 4), r = Math.floor(h.z + 4); return c >= 0 && c < 8 && r >= 0 && r < 8 ? { sq: r * 8 + c } : null; };
    V.pick = (x, y) => (V.is3d() ? V.pick3d(x, y) : V.pick2d(x, y));
    V.hover = () => {}; V.leave = () => {};
    return V;
  }

  window.ARC_VIEWS = { connect4, reversi, checkers, prep, ball, css, hex, shade, mix, ease, clamp, skeleton, stepCam };
})();
