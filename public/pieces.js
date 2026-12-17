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
  let out = '<svg xmlns="http://www.w3.org/2000/svg" width="0" height="0" style="position:absolute" aria-hidden="true"><defs>';
  for (const k in sym) out += `<symbol id="pc-${k}" viewBox="0 0 45 45">${sym[k]}</symbol>`;
  out += '</defs></svg>';
  const el = document.createElement('div');
  el.innerHTML = out;
  document.body.insertBefore(el.firstChild, document.body.firstChild);
  window.pieceSVG = (color, type) =>
    `<svg class="pc ${color}" viewBox="0 0 45 45" aria-hidden="true"><use href="#pc-${type}"/></svg>`;
})();
