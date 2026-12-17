/* Chess piece artwork as an inline SVG sprite (no fonts, no image files).
 * Colors come from CSS custom properties set by the skin: --pf (fill), --ps (outline), --pd (detail lines). */
(function () {
  const S = 'style="fill:var(--pf);stroke:var(--ps);stroke-width:1.6;stroke-linejoin:round;stroke-linecap:round"';
  const D = 'style="fill:none;stroke:var(--pd);stroke-width:1.2;stroke-linecap:round;stroke-linejoin:round"';
  const DOT = 'style="fill:var(--pd);stroke:none"';
  const plinth = '<path d="M10 39.6v-2.4a2.2 2.2 0 0 1 2.2-2.2h20.6a2.2 2.2 0 0 1 2.2 2.2v2.4z"/>';
  const sym = {
    p: `<g ${S}><path d="M17.4 35c-.3-6.4 2.2-10.6 3-14.6h4.2c.8 4 3.3 8.2 3 14.6z"/><rect x="16.4" y="18.2" width="12.2" height="3.2" rx="1.6"/><circle cx="22.5" cy="12.6" r="5.3"/>${plinth}</g>`,
    r: `<g ${S}><path d="M14.2 35l1.2-17h14.2l1.2 17z"/><path d="M12.4 18V9.2h4.4v3.2h3.6V9.2h4.2v3.2h3.6V9.2h4.4V18z"/>${plinth}</g><path ${D} d="M16.4 21.5h12.2M15.6 30.4h13.8"/>`,
    b: `<g ${S}><path d="M22.5 9.2c5.6 4.6 8 10 5.8 15.4-.9 2.1-.3 6.3.9 10.4H15.8c1.2-4.1 1.8-8.3.9-10.4-2.2-5.4.2-10.8 5.8-15.4z"/><circle cx="22.5" cy="7.4" r="2.4"/><rect x="14.8" y="28.6" width="15.4" height="3.2" rx="1.6"/>${plinth}</g><path ${D} d="M24.6 15.4l-4.4 6.2"/>`,
    n: `<g ${S}><path d="M13.3 35c-.2-8.4 3.6-11.7 6.4-14.6-2.6.4-4.8 2.8-7.3 4-1.8.9-3.5-.3-3.1-2 .4-1.8 4-6.3 5.500-9.100l-.1-4.6 4.1 2.300c1.5-.9 3.2-1.4 5-1.4 8.3.9 13.7 8.500 13.7 18.500 0 2.600-.4 5.200-.9 7.900z"/>${plinth}</g><circle ${DOT} cx="19.2" cy="14.8" r="1.2"/><circle ${DOT} cx="11.8" cy="22.4" r=".8"/><path ${D} d="M27 13c3.800 3 5.800 7.600 5.600 13.200"/>`,
    q: `<g ${S}><path d="M13 35L9.5 14.5l5.600 9.600L16 11.200l3.700 12.200 2.800-14.200 2.800 14.200 3.700-12.200.9 12.900 5.600-9.600L32 35z"/><circle cx="9.4" cy="13" r="2.300"/><circle cx="16" cy="9.800" r="2.300"/><circle cx="22.5" cy="7.600" r="2.300"/><circle cx="29" cy="9.800" r="2.300"/><circle cx="35.6" cy="13" r="2.300"/>${plinth}</g><path ${D} d="M15.400 30.400h14.200"/>`,
    k: `<g ${S}><path d="M14.200 35c-2.200-6.600-1.600-11.800 2.600-14.400.7-2.600 2.800-4.200 5.700-4.200s5 1.600 5.700 4.200c4.200 2.600 4.800 7.800 2.600 14.400z"/><path d="M21 16.400v-3.700h-3.500v-3H21V6.200h3v3.500h3.500v3H24v3.700z"/>${plinth}</g><path ${D} d="M16 30.400h13"/>`,
  };
  // ----- funny sets -----
  const EYE = 'style="fill:#fff;stroke:var(--ps);stroke-width:1"', PUPIL = 'style="fill:#111;stroke:none"';
  const eye = (x, y, r, dx, dy) => `<circle ${EYE} cx="${x}" cy="${y}" r="${r}"/><circle ${PUPIL} cx="${x + dx * r}" cy="${y + dy * r}" r="${r * 0.5}"/>`;
  const eyes = (x1, x2, y, r) => eye(x1, y, r, 0.3, 0.25) + eye(x2, y, r, -0.35, -0.15);
  // "Googly": the classic pieces with googly eyes stuck on
  const googly = {
    p: sym.p + eyes(20.5, 24.5, 12.3, 2), r: sym.r + eyes(19.4, 25.6, 25, 2.6), b: sym.b + eyes(20.3, 24.7, 19.6, 2.1),
    n: sym.n + eye(19.4, 14.6, 3, 0.3, 0.3), q: sym.q + eyes(19.6, 25.4, 26.5, 2.5), k: sym.k + eyes(19.6, 25.4, 25.5, 2.5),
  };
  // "Blob buddies": round little characters who wear their job as a hat
  const body = '<path d="M10.5 39.5c-2-10 2.500-21.500 12-21.500s14 11.500 12 21.500z"/>';
  const face = eyes(18.4, 26.600, 27.500, 3.200), smile = `<path ${D} d="M19 33.500c2 2.200 5 2.200 7 0"/>`;
  const blobs = {
    p: `<g ${S}><path d="M13 39.500c-1.500-8 2-16.500 9.500-16.500s11 8.500 9.500 16.500z"/></g><path ${D} d="M22.500 23c-1-2.500-.3-4.500 1.800-5.800"/>${eyes(19.400, 25.600, 30.500, 2.600)}<path ${D} d="M20 35c1.500 1.500 3.500 1.500 5 0"/>`,
    r: `<g ${S}>${body}<path d="M13.500 20.500v-11h4v3.200h3v-3.200h4v3.200h3v-3.200h4v11z"/></g>${face}${smile}`,
    b: `<g ${S}>${body}<path d="M13 20.500l9.500-15 9.500 15z"/><circle cx="22.5" cy="4.800" r="2"/></g>${face}${smile}`,
    n: `<g ${S}><path d="M13.500 21l.3-9.500 6.700 6.500z"/><path d="M31.500 21l-.3-9.500-6.700 6.500z"/>${body}<ellipse cx="22.5" cy="33.500" rx="6" ry="3.800"/></g>${face}<circle ${PUPIL} cx="20.500" cy="33.500" r=".8"/><circle ${PUPIL} cx="24.500" cy="33.500" r=".8"/>`,
    q: `<g ${S}>${body}<path d="M12 20.500l-2-10 6.200 4.700 6.300-9 6.300 9 6.200-4.700-2 10z"/><circle cx="10" cy="9.800" r="1.700"/><circle cx="22.5" cy="5.500" r="1.700"/><circle cx="35" cy="9.800" r="1.700"/></g>${face}${smile}`,
    k: `<g ${S}>${body}<path d="M13.500 20.500v-6.500h18v6.500z"/><path d="M21 14v-3h-3v-3h3v-3h3v3h3v3h-3v3z"/></g>${face}<path style="fill:none;stroke:var(--pd);stroke-width:2.200;stroke-linecap:round" d="M22.500 33c-1.800 1.800-4.500 1.800-6.500-.3M22.500 33c1.800 1.800 4.500 1.800 6.500-.3"/>`,
  };
  // Team costumes drawn over a blob buddy (white side wears the first, black side the second)
  const W = 'style="fill:#eceff1;stroke:var(--ps);stroke-width:.8"', G = 'style="fill:#f1b62d;stroke:var(--ps);stroke-width:.8"';
  const wear = {
    cats: `<g ${S}><path d="M12.300 25l-2.300-7 6 2.800z"/><path d="M32.700 25l2.300-7-6 2.800z"/></g><path ${D} d="M15.500 31.500l-6-1.200M15.500 33l-6 1M29.500 31.500l6-1.200M29.500 33l6 1"/><path style="fill:#f06292;stroke:none" d="M21.300 31.200h2.400l-1.200 1.600z"/>`,
    dogs: `<g ${S}><ellipse cx="10.800" cy="28" rx="2.900" ry="6"/><ellipse cx="34.200" cy="28" rx="2.900" ry="6"/><ellipse cx="22.5" cy="33.800" rx="5" ry="3.400"/></g><circle ${PUPIL} cx="22.5" cy="32.300" r="1.400"/><path style="fill:#f06292;stroke:var(--ps);stroke-width:.6" d="M21.500 36.500h2v2a1 1 0 0 1-2 0z"/>`,
    ninjas: `<path style="fill:#1b1b1f;stroke:none" d="M10.300 32h24.400c.5 2.300.5 4.800.2 6.800H10.100c-.3-2-.3-4.500.2-6.800zM12.800 21.300h19.400l1 2.400H11.800zM33 21.800l5-2 .3 1.800-4.600 1.600zM33.400 23.200l4.800 1.300-.6 1.700-4.400-1.700z"/>`,
    samurai: `<path style="fill:#c62828;stroke:var(--ps);stroke-width:.8" d="M10.600 27l-3.500 7 4 1.500zM34.400 27l3.500 7-4 1.500z"/><path ${G} d="M16.500 32.500h12l-2 4.500h-8z"/><path style="fill:none;stroke:#f1b62d;stroke-width:1.600;stroke-linecap:round" d="M14.800 22.600l5.500 1.800M30.200 22.600l-5.500 1.800"/>`,
    aliens: `<path ${D} d="M13 25l-3.500-6.500M32 25l3.500-6.500"/><g ${S}><circle cx="9.200" cy="17.800" r="1.700"/><circle cx="35.800" cy="17.800" r="1.700"/></g>` + eye(22.5, 22.400, 2.100, 0, 0.2),
    astronauts: `<circle ${W} cx="10.800" cy="28" r="2.800"/><circle ${W} cx="34.200" cy="28" r="2.800"/><path style="fill:none;stroke:#eceff1;stroke-width:1.200;stroke-linecap:round" d="M11.500 30.500c1 3 4 4.500 7 4"/><path ${W} d="M10.500 37.200h24v2.300h-24z"/>`,
  };
  const TEAMS = { catsdogs: ['cats', 'dogs'], ninjas: ['ninjas', 'samurai'], space: ['aliens', 'astronauts'] };
  const sets = { classic: sym, googly, blobs };
  for (const name in TEAMS) TEAMS[name].forEach((who, side) => {
    const o = {};
    for (const k in blobs) o[k] = blobs[k] + (k === 'p' ? `<g transform="translate(22.5 39.5) scale(.76) translate(-22.5 -39.5)">${wear[who]}</g>` : wear[who]);   // pawns are smaller
    sets[name + '-' + 'wb'[side]] = o;
  });
  let out = '<svg xmlns="http://www.w3.org/2000/svg" width="0" height="0" style="position:absolute" aria-hidden="true"><defs>';
  for (const name in sets) for (const k in sets[name]) out += `<symbol id="pc-${name}-${k}" viewBox="0 0 45 45">${sets[name][k]}</symbol>`;
  out += '</defs></svg>';
  const el = document.createElement('div');
  el.innerHTML = out;
  document.body.insertBefore(el.firstChild, document.body.firstChild);
  window.PIECE_SETS = [['classic', 'Classic'], ['googly', 'Googly eyes'], ['blobs', 'Blob buddies'], ['catsdogs', 'Cats vs Dogs'], ['ninjas', 'Ninjas vs Samurai'], ['space', 'Aliens vs Astronauts']];
  window.pieceSVG = (color, type) => {
    let set = document.body.dataset.pieces;
    if (TEAMS[set]) set += '-' + color; else if (!sets[set]) set = 'classic';
    return `<svg class="pc ${color}" viewBox="0 0 45 45" aria-hidden="true"><use href="#pc-${set}-${type}"/></svg>`;
  };
})();
