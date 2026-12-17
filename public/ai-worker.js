importScripts('engine.js', 'ai.js');
onmessage = function (e) {
  const { id, fen, level } = e.data;
  let move = null;
  try { move = ChessAI.choose(new Chess(fen), level); } catch (err) { move = null; }
  postMessage({ id, move });
};
