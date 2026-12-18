/* Cards for the card games: drawn once into a texture atlas, then shown on a table either flat (2D canvas) or lit in WebGL.
 * Table coordinates: x runs left to right, z runs from the far edge (negative) to the player's edge (positive), y is up. One unit is about a card width.
 *   const kit = CardKit.atlas('crazy8' | 'colorrush')        { canvas, cols, rows, cell(id), back, blank, chip(x) }
 *   const T = CardKit.table(stage, kit)
 *   T.set(items)   items: { key, id|cell, faceUp, x, y, z, ry, s, glow, dim, from: {x,y,z,ry,faceUp,t0,dur} }
 *   T.draw()   T.toTable(clientX, clientY) -> {x, z}   T.again()   T.orbit(dx, dy)   T.dispose()
 */
(function () {
  'use strict';
  const K = window.Board3D && window.Board3D.kit;
  const ease = (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const CW = 128, CH = 180, COLS = 8;
  const RED = '#c62828', INK = '#1b1b1f';

  function rrect(ctx, x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
  function suit(ctx, s, cx, cy, r, col) {
    ctx.fillStyle = col || (s === 'H' || s === 'D' ? RED : INK); ctx.beginPath();
    if (s === 'H') { ctx.moveTo(cx, cy + r * 0.95); ctx.bezierCurveTo(cx - r * 1.5, cy - r * 0.1, cx - r * 0.9, cy - r * 1.1, cx, cy - r * 0.4); ctx.bezierCurveTo(cx + r * 0.9, cy - r * 1.1, cx + r * 1.5, cy - r * 0.1, cx, cy + r * 0.95); }
    else if (s === 'D') { ctx.moveTo(cx, cy - r); ctx.lineTo(cx + r * 0.75, cy); ctx.lineTo(cx, cy + r); ctx.lineTo(cx - r * 0.75, cy); }
    else if (s === 'S') { ctx.moveTo(cx, cy - r * 0.95); ctx.bezierCurveTo(cx - r * 1.5, cy + r * 0.1, cx - r * 0.9, cy + r * 1.1, cx, cy + r * 0.4); ctx.bezierCurveTo(cx + r * 0.9, cy + r * 1.1, cx + r * 1.5, cy + r * 0.1, cx, cy - r * 0.95); ctx.fill(); ctx.beginPath(); ctx.moveTo(cx - r * 0.12, cy + r * 0.3); ctx.lineTo(cx - r * 0.45, cy + r * 1.0); ctx.lineTo(cx + r * 0.45, cy + r * 1.0); ctx.lineTo(cx + r * 0.12, cy + r * 0.3); }
    else { for (const [dx, dy] of [[0, -0.5], [-0.52, 0.18], [0.52, 0.18]]) { ctx.moveTo(cx + dx * r + r * 0.48, cy + dy * r); ctx.arc(cx + dx * r, cy + dy * r, r * 0.48, 0, Math.PI * 2); } ctx.fill(); ctx.beginPath(); ctx.moveTo(cx - r * 0.12, cy); ctx.lineTo(cx - r * 0.4, cy + r * 1.0); ctx.lineTo(cx + r * 0.4, cy + r * 1.0); ctx.lineTo(cx + r * 0.12, cy); }
    ctx.closePath(); ctx.fill();
  }
  const CR = { R: '#e53935', Y: '#fdd835', G: '#43a047', B: '#1e88e5' };
  function shape(ctx, c, cx, cy, r, col) {        // a different shape for each colour, so colour-blind players can tell them apart
    ctx.fillStyle = col; ctx.beginPath();
    if (c === 'R') ctx.arc(cx, cy, r, 0, Math.PI * 2);
    else if (c === 'Y') { ctx.moveTo(cx, cy - r); ctx.lineTo(cx + r * 0.95, cy + r * 0.8); ctx.lineTo(cx - r * 0.95, cy + r * 0.8); }
    else if (c === 'G') ctx.rect(cx - r * 0.85, cy - r * 0.85, r * 1.7, r * 1.7);
    else { ctx.moveTo(cx, cy - r * 1.1); ctx.lineTo(cx + r * 0.85, cy); ctx.lineTo(cx, cy + r * 1.1); ctx.lineTo(cx - r * 0.85, cy); }
    ctx.closePath(); ctx.fill();
  }

  function faceStd(ctx, x, y, id) {
    const s = id.slice(-1), r = id.slice(0, -1), col = s === 'H' || s === 'D' ? RED : INK;
    ctx.fillStyle = '#fdfcf8'; rrect(ctx, x + 2, y + 2, CW - 4, CH - 4, 12); ctx.fill(); ctx.strokeStyle = '#b9b5a8'; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = col; ctx.font = '700 ' + (r === '10' ? 25 : 30) + 'px "Segoe UI", Arial, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(r, x + 20, y + 24); suit(ctx, s, x + 20, y + 54, 9);
    ctx.save(); ctx.translate(x + CW, y + CH); ctx.rotate(Math.PI); ctx.fillText(r, 20, 24); suit(ctx, s, 20, 54, 9); ctx.restore();
    if ('JQK'.includes(r)) {
      ctx.strokeStyle = col; ctx.lineWidth = 3; rrect(ctx, x + 30, y + 40, CW - 60, CH - 80, 8); ctx.stroke();
      ctx.font = '700 62px Georgia, serif'; ctx.fillStyle = col; ctx.fillText(r, x + CW / 2, y + CH / 2 + 2); suit(ctx, s, x + CW / 2, y + 56, 11); suit(ctx, s, x + CW / 2, y + CH - 56, 11);
    } else suit(ctx, s, x + CW / 2, y + CH / 2, r === 'A' ? 38 : 28);
  }
  function faceRush(ctx, x, y, id) {
    const c = id === 'W' || id === 'F' ? null : id[0], sym = id === 'W' || id === 'F' ? id : id.slice(1), base = c ? CR[c] : '#1c1c22';
    ctx.fillStyle = '#fff'; rrect(ctx, x + 2, y + 2, CW - 4, CH - 4, 14); ctx.fill();
    ctx.fillStyle = base; rrect(ctx, x + 8, y + 8, CW - 16, CH - 16, 10); ctx.fill();
    ctx.save(); ctx.translate(x + CW / 2, y + CH / 2); ctx.rotate(-0.5); ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.ellipse(0, 0, 40, 64, 0, 0, Math.PI * 2); ctx.fill(); ctx.restore();
    const ink = c ? (c === 'Y' ? '#8a6d00' : base) : '#1c1c22', cx = x + CW / 2, cy = y + CH / 2;
    ctx.fillStyle = ink; ctx.strokeStyle = ink; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineWidth = 9; ctx.lineCap = 'round';
    const corner = (txt) => { ctx.save(); ctx.fillStyle = c === 'Y' ? '#3a2e00' : '#fff'; ctx.font = '700 22px "Segoe UI", Arial, sans-serif'; ctx.fillText(txt, x + 24, y + 28); ctx.restore(); };
    if (/^[0-9]$/.test(sym)) { ctx.font = '800 76px "Segoe UI", Arial, sans-serif'; ctx.fillText(sym, cx, cy + 3); corner(sym); }
    else if (sym === 'S') { ctx.beginPath(); ctx.arc(cx, cy, 26, 0, Math.PI * 2); ctx.moveTo(cx - 18, cy + 18); ctx.lineTo(cx + 18, cy - 18); ctx.stroke(); corner('S'); }
    else if (sym === 'V') { for (const d of [1, -1]) { ctx.beginPath(); ctx.moveTo(cx - 22 * d, cy - 12 * d); ctx.lineTo(cx + 20 * d, cy - 12 * d); ctx.stroke(); ctx.beginPath(); ctx.moveTo(cx + 30 * d, cy - 12 * d); ctx.lineTo(cx + 14 * d, cy - 26 * d); ctx.lineTo(cx + 14 * d, cy + 2 * d); ctx.closePath(); ctx.fill(); } corner('R'); }
    else if (sym === 'P') { ctx.font = '800 54px "Segoe UI", Arial, sans-serif'; ctx.fillText('+2', cx, cy + 2); corner('+2'); }
    else if (sym === 'W') { ctx.save(); ctx.translate(cx, cy); ctx.rotate(-0.5); for (let k = 0; k < 4; k++) { ctx.fillStyle = Object.values(CR)[k]; ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, 36, k * Math.PI / 2, (k + 1) * Math.PI / 2); ctx.fill(); } ctx.restore(); }
    else { ctx.save(); ctx.translate(cx, cy); ctx.rotate(-0.5); ctx.fillStyle = '#1c1c22'; ctx.beginPath(); ctx.ellipse(0, 0, 36, 58, 0, 0, Math.PI * 2); ctx.fill(); ctx.restore(); ctx.fillStyle = '#fff'; ctx.font = '800 46px "Segoe UI", Arial, sans-serif'; ctx.fillText('+4', cx, cy - 8); Object.values(CR).forEach((v, k) => { ctx.fillStyle = v; ctx.fillRect(cx - 24 + k * 13, cy + 22, 11, 11); }); }
    if (c) { shape(ctx, c, x + CW - 24, y + CH - 26, 9, c === 'Y' ? '#3a2e00' : '#fff'); }
    else { ctx.fillStyle = '#fff'; ctx.font = '700 20px "Segoe UI", Arial, sans-serif'; ctx.fillText(sym === 'F' ? '+4' : 'W', x + 24, y + 28); }
  }
  function backCell(ctx, x, y, kind) {
    ctx.fillStyle = '#fff'; rrect(ctx, x + 2, y + 2, CW - 4, CH - 4, 14); ctx.fill();
    if (kind === 'colorrush') {
      ctx.fillStyle = '#16161c'; rrect(ctx, x + 8, y + 8, CW - 16, CH - 16, 10); ctx.fill();
      ctx.save(); ctx.translate(x + CW / 2, y + CH / 2); ctx.rotate(-0.5);
      Object.values(CR).forEach((v, k) => { ctx.fillStyle = v; ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, 46, k * Math.PI / 2 + 0.06, (k + 1) * Math.PI / 2 - 0.06); ctx.closePath(); ctx.fill(); });
      ctx.restore();
    } else {
      ctx.fillStyle = '#1e3a8a'; rrect(ctx, x + 8, y + 8, CW - 16, CH - 16, 10); ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,.55)'; ctx.lineWidth = 2; ctx.save(); rrect(ctx, x + 8, y + 8, CW - 16, CH - 16, 10); ctx.clip();
      for (let k = -CH; k < CW + CH; k += 16) { ctx.beginPath(); ctx.moveTo(x + k, y); ctx.lineTo(x + k + CH, y + CH); ctx.moveTo(x + k + CH, y); ctx.lineTo(x + k, y + CH); ctx.stroke(); }
      ctx.restore(); ctx.strokeStyle = '#fff'; ctx.lineWidth = 3; rrect(ctx, x + 14, y + 14, CW - 28, CH - 28, 6); ctx.stroke();
    }
  }
  const cache = {};
  function atlas(kind) {
    if (cache[kind]) return cache[kind];
    const ids = [];
    if (kind === 'colorrush') { for (const c of 'RYGB') for (const s of ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9', 'S', 'V', 'P']) ids.push(c + s); ids.push('W', 'F'); }
    else for (const s of 'SHDC') for (const r of ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A']) ids.push(r + s);
    const index = {}; ids.forEach((id, i) => { index[id] = i; });
    const back = ids.length, blank = ids.length + 1, chip0 = ids.length + 2, rows = Math.ceil((chip0 + 4) / COLS);
    const cv = document.createElement('canvas'); cv.width = COLS * CW; cv.height = rows * CH; const ctx = cv.getContext('2d');
    const at = (i) => [(i % COLS) * CW, Math.floor(i / COLS) * CH];
    ids.forEach((id, i) => { const [x, y] = at(i); (kind === 'colorrush' ? faceRush : faceStd)(ctx, x, y, id); });
    { const [x, y] = at(back); backCell(ctx, x, y, kind); }
    { const [x, y] = at(blank); ctx.fillStyle = '#f3f1ea'; rrect(ctx, x + 2, y + 2, CW - 4, CH - 4, 12); ctx.fill(); ctx.strokeStyle = '#c9c5b8'; ctx.lineWidth = 2; ctx.stroke(); }
    const chips = kind === 'colorrush' ? 'RYGB' : 'SHDC';                       // the suit / colour a wild card asked for
    chips.split('').forEach((c, k) => {
      const [x, y] = at(chip0 + k); ctx.fillStyle = '#fff'; rrect(ctx, x + 14, y + 40, CW - 28, CW - 28, 22); ctx.fill();
      if (kind === 'colorrush') { ctx.fillStyle = CR[c]; rrect(ctx, x + 22, y + 48, CW - 44, CW - 44, 16); ctx.fill(); shape(ctx, c, x + CW / 2, y + 40 + (CW - 28) / 2, 20, c === 'Y' ? '#3a2e00' : '#fff'); }
      else suit(ctx, c, x + CW / 2, y + 40 + (CW - 28) / 2, 30);
    });
    return (cache[kind] = { canvas: cv, cols: COLS, rows, cell: (id) => index[id], back, blank, chip: (c) => chip0 + chips.indexOf(c), cw: CW, ch: CH });
  }

  // ---------------------------------------------------------------- the table
  function table(stage, kit, opts) {
    opts = opts || {};
    const T = {
      items: [], cam: Object.assign({ az: 0, el: 1.02, dist: 17, tx: 0, ty: 0, tz: 0.6, fov: 0.56, minAspect: 1.3 }, opts.cam), felt: '#1b6b3a', rim: '#5a3a1c', dead: false, raf: 0, extra: [], cardH: 1.4,
      set(items) { T.items = items; T.again(); },
      again() { if (T.dead) return; if (!T.raf) T.raf = requestAnimationFrame(() => { T.raf = 0; T.draw(); }); },
      dispose() { T.dead = true; if (T.raf) cancelAnimationFrame(T.raf); },
      orbit(dx, dy) { const c = T.cam; c.az = clamp(c.az - dx * 0.006, -0.8, 0.8); c.el = clamp(c.el + dy * 0.006, 0.6, 1.5); T.again(); },
      resetCam() { Object.assign(T.cam, { az: 0, el: opts.cam && opts.cam.el || 1.02 }); T.again(); },
      is3d: () => stage.mode() === '3d' && stage.scene,
      pos(it, now) {            // where an item is right now, flights included
        let { x, y, z, ry } = it, up = it.faceUp, rx = it.faceUp ? 0 : Math.PI, busy = false;
        const f = it.from;
        if (f) {
          const t = clamp((now - f.t0) / f.dur, 0, 1);
          if (t < 1) {
            busy = true; const e = ease(t);
            x = f.x + (it.x - f.x) * e; z = f.z + (it.z - f.z) * e; y = f.y + (it.y - f.y) * e + Math.sin(t * Math.PI) * (f.arc == null ? 1.3 : f.arc);
            ry = (f.ry || 0) + ((it.ry || 0) - (f.ry || 0)) * e;
            const r0 = f.faceUp ? 0 : Math.PI, r1 = it.faceUp ? 0 : Math.PI; rx = r0 + (r1 - r0) * e; up = Math.cos(rx) > 0;
          }
        }
        return { x, y, z, ry: ry || 0, rx, up, busy };
      },
      draw() {
        if (T.dead) return; const now = performance.now(); let busy = false;
        const ps = T.items.map((it) => { const p = T.pos(it, now); if (p.busy) busy = true; return p; });
        if (T.is3d()) busy = draw3d(ps, now) || busy; else busy = draw2d(ps, now) || busy;
        if (busy) T.again();
      },
    };
    const geo2 = (W, H) => { const u = Math.min(W / 17.5, H / 11.5); return { u, ox: W / 2, oy: H / 2 + 0.2 * u }; };
    function draw2d(ps) {
      const c = stage.c2, dpr = Math.min(window.devicePixelRatio || 1, 2), W = c.clientWidth, H = c.clientHeight; if (!W || !H) return false;
      if (c.width !== Math.round(W * dpr) || c.height !== Math.round(H * dpr)) { c.width = Math.round(W * dpr); c.height = Math.round(H * dpr); }
      const ctx = c.getContext('2d'); ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W, H);
      const g = geo2(W, H), a = kit.canvas;
      ctx.fillStyle = T.felt; rrect(ctx, g.ox - 9.6 * g.u, g.oy - 5.9 * g.u, 19.2 * g.u, 11.8 * g.u, 18); ctx.fill();
      ctx.lineWidth = 8; ctx.strokeStyle = T.rim; ctx.stroke();
      const order = ps.map((p, i) => i).sort((i, j) => ps[i].y - ps[j].y);
      for (const i of order) {
        const it = T.items[i], p = ps[i], w = (it.s || 1.15) * g.u, h = w * T.cardH, k = Math.cos(p.rx), cell = p.up && (it.cell != null || it.id) ? (it.cell != null ? it.cell : kit.cell(it.id)) : kit.back;
        ctx.save(); ctx.translate(g.ox + p.x * g.u, g.oy + p.z * g.u - p.y * g.u * 0.5); ctx.rotate(-p.ry);
        ctx.fillStyle = 'rgba(0,0,0,.22)'; ctx.fillRect(-w / 2 + 2, -h / 2 + 4 + p.y * g.u * 0.25, w, h);
        ctx.scale(Math.max(0.05, Math.abs(k)), 1);
        if (it.dim != null && it.dim < 1) ctx.globalAlpha = 0.5 + 0.5 * it.dim;
        const sx = (cell % kit.cols) * kit.cw, sy = Math.floor(cell / kit.cols) * kit.ch;
        ctx.drawImage(a, sx, sy, kit.cw, kit.ch, -w / 2, -h / 2, w, h);
        if (it.glow) { ctx.globalAlpha = 1; ctx.strokeStyle = 'rgb(' + it.glow.map((v) => Math.round(v * 255)).join(',') + ')'; ctx.lineWidth = 3; rrect(ctx, -w / 2, -h / 2, w, h, w * 0.1); ctx.stroke(); }
        ctx.restore();
      }
      return false;
    }
    function draw3d(ps, now) {
      const sc = stage.scene; if (!sc.atlasFor || sc.atlasFor !== kit) { sc.setAtlas(kit.canvas, kit.cols, kit.rows); sc.atlasFor = kit; }
      if (!sc.meshes.felt) { const f = [], r = []; K.box(f, 0, -0.16, 0, 20, 0.3, 12.4, 0); sc.mesh('felt', f); K.box(r, 0, -0.1, -6.5, 21.6, 0.42, 0.9, 0); K.box(r, 0, -0.1, 6.5, 21.6, 0.42, 0.9, 0); K.box(r, -10.45, -0.1, 0, 0.9, 0.42, 12.4, 0); K.box(r, 10.45, -0.1, 0, 0.9, 0.42, 12.4, 0); sc.mesh('rim', r); }
      const hexv = (h) => { const v = parseInt(h.slice(1), 16); return [(v >> 16 & 255) / 255, (v >> 8 & 255) / 255, (v & 255) / 255]; };
      const under = [{ m: 'felt', x: 0, y: 0, z: 0, c: hexv(T.felt), spec: 0.05 }, { m: 'rim', x: 0, y: 0, z: 0, c: hexv(T.rim), spec: 0.3 }];
      const over = [], flats = [];
      T.items.forEach((it, i) => {
        const p = ps[i], s = it.s || 1.15, cell = it.cell != null ? it.cell : (it.id ? kit.cell(it.id) : kit.back);
        flats.push({ x: p.x + 0.12 + p.y * 0.2, z: p.z + 0.12 + p.y * 0.25, y: 0.006, w: s * 1.45, d: s * 1.95, ry: p.ry, c: [0, 0, 0, Math.max(0.1, 0.3 - p.y * 0.08)], mode: 1 });
        over.push({ card: cell, back: kit.back, x: p.x, y: 0.02 + p.y, z: p.z, ry: p.ry, rx: p.rx, s: [s, 1, s], glow: it.glow ? it.glow.map((v) => v * 0.35) : null, dim: it.dim });
      });
      sc.draw({ under, flats, over }, T.cam);
      return false;
    }
    T.toTable = (cx, cy) => {
      if (T.is3d()) return stage.scene.hitY(cx, cy, T.cam, 0.05);
      const r = stage.c2.getBoundingClientRect(), g = geo2(r.width, r.height);
      return { x: (cx - r.left - g.ox) / g.u, z: (cy - r.top - g.oy) / g.u };
    };
    return T;
  }
  window.CardKit = { atlas, table };
})();
