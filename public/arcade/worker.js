/* Runs the computer opponent off the main thread so the page never freezes while it thinks. */
'use strict';
const loaded = {};
importScripts('search.js');
self.onmessage = (e) => {
  const { id, game, state, level } = e.data;
  if (!loaded[game]) { importScripts('rules-' + game + '.js'); loaded[game] = true; }
  let move; try { move = self.ARC_SEARCH.best(self.ARC_RULES[game], state, level); } catch (err) { move = undefined; }
  self.postMessage({ id, move });
};
