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
    aliens: `<path ${D} d="M13 25l-3.500-6.500M32 25l3.500-6.500"/><g ${S}><circle cx="9.200" cy="17.800" r="1.700"/><circle cx="35.800" cy="17.800" r="1.700"/></g>` + eye(22.5, 22.400, 2.100, 0, 0.2),
    astronauts: `<circle ${W} cx="10.800" cy="28" r="2.800"/><circle ${W} cx="34.200" cy="28" r="2.800"/><path style="fill:none;stroke:#eceff1;stroke-width:1.200;stroke-linecap:round" d="M11.500 30.500c1 3 4 4.500 7 4"/><path ${W} d="M10.500 37.200h24v2.300h-24z"/>`,
  };
  const TEAMS = { catsdogs: ['cats', 'dogs'], space: ['aliens', 'astronauts'] };
  const sets = { classic: sym, googly, blobs };
  for (const name in TEAMS) TEAMS[name].forEach((who, side) => {
    const o = {};
    for (const k in blobs) o[k] = blobs[k] + (k === 'p' ? `<g transform="translate(22.5 39.5) scale(.76) translate(-22.5 -39.5)">${wear[who]}</g>` : wear[who]);   // pawns are smaller
    sets[name + '-' + 'wb'[side]] = o;
  });
  // ----- Ninjas vs Samurai: their own figures (white side = ninjas, black side = samurai) -----
  const SKIN = 'style="fill:#f2c9a0;stroke:var(--ps);stroke-width:.9"', RED = 'style="fill:#c62828;stroke:var(--ps);stroke-width:.8;stroke-linejoin:round"';
  const WOOD = 'style="fill:none;stroke:#8d6e3a;stroke-width:1.500;stroke-linecap:round"', BAND = 'style="fill:none;stroke:#d32f2f;stroke-width:1.500;stroke-linecap:round"';
  const dots = (x1, x2, y) => `<circle ${PUPIL} cx="${x1}" cy="${y}" r=".75"/><circle ${PUPIL} cx="${x2}" cy="${y}" r=".75"/>`;
  const small = (inner) => `<g transform="translate(22.5 39.6) scale(.78) translate(-22.5 -39.6)">${inner}</g>`;
  const ninjaFig = (behind, front, hat) => `${behind}<g ${S}><path d="M15.800 35l1.700-11.500c.3-2 2-3 5-3s4.700 1 5 3l1.700 11.500z"/>${plinth}<circle cx="22.5" cy="14.500" r="5.800"/></g>` +
    `<rect ${SKIN} x="18" y="13.100" width="9" height="3.200" rx="1.400"/>${dots(20.600, 24.400, 14.700)}<path ${BAND} d="M17 28.500h11"/>` +
    (hat ? '' : `<path ${BAND} d="M17.300 11h10.400M27.600 11l3.600-1.400M27.600 11.300l3.400 1.700"/>`) + front;
  const ninjaSet = {
    p: small(ninjaFig('', '')),
    n: sym.n + `<path ${BAND} d="M14.800 10l8.700-2.300M23.500 7.700l4-1.200M23.500 7.900l3.600 1.900"/>`,
    b: ninjaFig(`<path ${WOOD} d="M32.500 37.500V4.500"/>`, ''),
    r: `<g ${S}>${plinth}<path d="M15 35h15v-5H15z"/><path d="M17 25.500h11V21H17z"/><path d="M18.500 16.500h8V13h-8z"/></g><g ${RED}><path d="M10.500 30l4-4.500h16l4 4.500z"/><path d="M12.500 21l4-4.500h12l4 4.500z"/><path d="M14.500 13l8-7.500 8 7.500z"/></g><circle ${G} cx="22.5" cy="4.300" r="1.400"/>`,
    q: ninjaFig('', `<circle ${S} cx="22.5" cy="7.400" r="2.400"/><path ${G} d="M14.500 27l-7.500-5.500 1.500 8.500z"/><path ${G} d="M30.500 27l7.500-5.500-1.500 8.500z"/>`),
    k: ninjaFig(`<path style="stroke:var(--ps);stroke-width:2;stroke-linecap:round" d="M28.500 20l3.800-9"/><path ${G} d="M29.300 15.200l3.600 1.500-.5 1.200-3.600-1.500z"/>`, `<path style="fill:#c9a15a;stroke:var(--ps);stroke-width:1.200;stroke-linejoin:round" d="M11 12.200l11.500-8 11.500 8z"/>`, true),
  };
  const CREST = `<path ${G} d="M22.500 8.200c-1.200-2.200-3.200-3.600-6-4 .4 2.800 2.400 4.600 6 5 3.600-.4 5.600-2.200 6-5-2.800.4-4.800 1.800-6 4z"/>`;
  const HELMET = `<g ${S}><path d="M16.800 13.500c0-4.500 2.500-6.500 5.700-6.500s5.700 2 5.700 6.500z"/><path d="M16.800 13.200l-2.300 4.300 2.600-.3zM28.200 13.200l2.300 4.300-2.600-.3z"/></g>`;
  const samuraiFig = (behind, head, front) => `${behind}<g ${S}><path d="M14.500 35l1.500-9-3.200-1.500 1.200-4.500c2-.8 5-1.200 8.500-1.200s6.500.4 8.500 1.200l1.200 4.500-3.200 1.500 1.500 9z"/>${plinth}</g><path ${G} d="M15.800 27.500h13.400v1.800H15.800z"/>` +
    `<circle ${SKIN} cx="22.5" cy="14.800" r="4.600"/>${dots(20.700, 24.300, 15.300)}<path style="fill:none;stroke:#111;stroke-width:.9;stroke-linecap:round" d="M19.200 13.500l2.300.9M25.800 13.500l-2.300.9"/>${head}${front || ''}`;
  const samuraiSet = {
    p: small(samuraiFig(`<path ${WOOD} d="M32.500 37.500V6"/><path ${G} d="M32.500 1.500l1.600 4.500h-3.200z"/>`, `<path ${G} d="M14 12.500l8.500-5.200 8.500 5.200z"/>`)),
    n: sym.n + `<path ${G} d="M17.500 8c-.8-3.200.2-5.500 2.800-6.800.6 2.700-.3 5-2.800 6.800z"/><path ${G} d="M21.500 9c.3-3 2-5 4.800-5.800 0 2.700-1.700 4.800-4.800 5.800z"/>`,
    b: samuraiFig(`<path ${WOOD} d="M31.500 26V2.500"/><path ${RED} d="M31.500 3h6.500v9.500h-6.500z"/>`, HELMET + CREST),
    r: `<g ${S}>${plinth}<path d="M12.500 35.500l2.500-8.500h15l2.500 8.500z"/></g><path ${W} d="M16 27h13v-5H16z"/><path ${W} d="M17.500 18h10v-4.500h-10z"/><g ${S}><path d="M11.500 22.500l4.500-4.500h13l4.500 4.500z"/><path d="M13 14l9.500-8 9.500 8z"/></g><circle ${G} cx="20.800" cy="5.600" r="1.200"/><circle ${G} cx="24.200" cy="5.600" r="1.200"/>`,
    q: samuraiFig(`<path ${WOOD} d="M33.500 37.500V8"/><path ${W} d="M33.500 8.500c-.3-3.200.6-5.500 2.700-7 .5 2.800-.4 5.200-2.700 7z"/><path style="fill:#1b1b1f;stroke:none" d="M17.800 12.500c-2 4.500-2.500 8.500-2.200 12h3.200zM27.200 12.500c2 4.500 2.500 8.500 2.200 12h-3.200z"/>`, HELMET + CREST),
    k: samuraiFig('', HELMET + `<g transform="translate(22.5 8.800) scale(1.550) translate(-22.5 -8.800)">${CREST}</g>`, `<path ${WOOD} d="M34 34V25"/><circle ${G} cx="34" cy="21.500" r="3.700"/>`),
  };
  sets['ninjas-w'] = ninjaSet; sets['ninjas-b'] = samuraiSet;
  let out = '<svg xmlns="http://www.w3.org/2000/svg" width="0" height="0" style="position:absolute" aria-hidden="true"><defs>';
  for (const name in sets) for (const k in sets[name]) out += `<symbol id="pc-${name}-${k}" viewBox="0 0 45 45">${sets[name][k]}</symbol>`;
  out += '</defs></svg>';
  const el = document.createElement('div');
  el.innerHTML = out;
  document.body.insertBefore(el.firstChild, document.body.firstChild);
  window.PIECE_SETS = [['classic', 'Classic'], ['googly', 'Googly eyes'], ['blobs', 'Blob buddies'], ['catsdogs', 'Cats vs Dogs'], ['ninjas', 'Ninjas vs Samurai'], ['space', 'Aliens vs Astronauts']];
  window.pieceSVG = (color, type) => {
    let set = document.body.dataset.pieces;
    if (sets[set + '-' + color]) set += '-' + color; else if (!sets[set]) set = 'classic';
    return `<svg class="pc ${color}" viewBox="0 0 45 45" aria-hidden="true"><use href="#pc-${set}-${type}"/></svg>`;
  };
})();
