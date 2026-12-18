# Classroom Games

Chess plus six more games (Connect Four, Reversi, Checkers, Crazy Eights, Color Rush and Solitaire) that students play in a web browser over the school's local network. One computer runs a small
Python program; everyone else just opens a web address. Nothing to install on student devices, no accounts,
no internet needed once it is running.

## What students can do

- **Play the computer** at six levels, from Rookie (moves at random) to Master.
- **Play a classmate**, each on their own device. Create a game, and the other player picks it from the
  Open games list or types the 4-digit code.
- **Two players, one screen**, passing a device back and forth.
- **Watch** any game in progress.
- Switch between a **2D** board and a **3D** board with real 3D piece models. Each device remembers its choices.
- **Skins:** five plain boards plus two animated stages. On the **disco dance floor** the squares flash and (in 3D)
  the pieces dance; in **outer space** the board sits in a twinkling starfield and (in 3D) the pieces float.
- **Piece sets:** Classic, Googly eyes, Blob buddies (round characters who wear their job as a hat), and three
  team sets: Cats vs Dogs and Aliens vs Astronauts (built on the blobs), plus Ninjas vs Samurai with their own
  figures (ninjas = white: hoods, sashes, pagoda rooks; samurai = black: armour, crests, castle-keep rooks,
  and a horse for each knight). All are original designs. In 3D the funny pieces turn to look at whoever is watching.
- In 3D, drag empty space to swing the camera round the board; double-click the board to reset the view.
  Dragging one of your pieces moves the piece.
- **Flip board** turns the board to the other side (in 3D the camera swings round).
- **Castling:** move the king two squares toward the rook, or put the king on the rook. Either works, by tap or drag.
- Hints and undo against the computer; draw offers, resign and rematch (colors swap) against a classmate.

## The other games

Pick a game on the home screen. Every one has a flat 2D view and a lit WebGL 3D view (drag to orbit, double-click to reset).

| Game | Players | Notes |
| --- | --- | --- |
| Connect Four | vs computer, vs classmate, hot-seat | Six computer levels. |
| Reversi | same | Passes happen automatically when a player has no move. |
| Checkers | same | Forced jumps, kings, 80 quiet moves is a draw. |
| Crazy Eights | vs computer (Easy/Smart) or a classmate | Eights are wild. Hands are kept on the server, so nobody can peek. |
| Color Rush | same | An original Uno-style card game. Each color also has a shape for color-blind players. No Mattel art or branding. |
| Solitaire | alone | Klondike, draw 1 or 3, undo, tap-to-play, drag and drop, auto-finish. |

Online games work like chess: create a game, the other player joins from the Open games list or types the 4-digit code,
and anyone else can Watch. When a game ends, **Play again** swaps seats. Board games against the computer run in the
student's own browser and cannot be watched; card games against the computer run on the server and can be.
A code only joins the game it was made for.

## Running it (Windows)

1. Install Python 3 if the computer does not have it: <https://www.python.org/downloads/>
   (tick "Add python.exe to PATH" in the installer). Python 3.7 or newer; no extra packages.
2. Double-click **`start.bat`**.
3. The first time, Windows Firewall asks whether to allow Python. Tick **Private networks** and allow it,
   or students will not be able to connect.
4. The window prints an address such as `http://10.1.2.34:3000`. Students type that into their browser.
   The same address is shown at the top right of the game's home page.
5. Leave the window open while students play. Close it to stop.

On a Mac, Chromebook (Linux) or Linux machine: `python3 server.py`.
To use a different port: `start.bat 8080` or `python3 server.py 8080`.

## If students cannot connect

- **Same network?** The host computer and the student devices must be on the same network. Many school
  Wi-Fi setups block devices from talking to each other ("client isolation"), or put staff and student
  devices on separate networks. If the address works on the host computer but not on a student device,
  this is the likely cause, and it is a question for IT.
- **Firewall.** If the firewall prompt was dismissed, allow Python through Windows Defender Firewall for
  private networks.
- **Wrong address.** A computer with both Wi-Fi and Ethernet prints more than one address. Try each.
- **Port in use.** Run on another port (see above).

## Privacy

- No accounts and no sign-in. Students do not type a name: each device gets a random one such as
  `SkibidiRook42` (slang word + chess word + number), with a "New name" button to reroll. The server rejects
  any name that is not built from the word lists in `public/names.json`; edit that file to change the words.
- Nothing is written to disk. Games live in memory and are gone when the window closes.
- The server makes no outside connections. The only data that leaves a student device goes to the host computer.
- Board look, nickname and difficulty are remembered in that browser's own local storage.

## How it is put together

| File | Job |
| --- | --- |
| `start.bat` | Finds Python and starts the server. |
| `server.py` | Web server, game rooms, lobby, live updates. Standard library only. |
| `chess_engine.py` | Chess rules in Python. The server uses it to check every online move, so a player cannot send an illegal one. |
| `public/engine.js` | The same rules in JavaScript, for the browser. |
| `public/ai.js`, `public/ai-worker.js` | The computer opponent. Runs in each student's own browser, so the host computer does no heavy lifting. |
| `public/app.js`, `index.html`, `style.css`, `pieces.js` | The page, the 2D board, skins and 2D piece artwork. |
| `public/board3d.js` | The 3D board: a small WebGL renderer with no libraries. The piece models are generated in this file from outlines. |
| `public/names.json` | Word lists for the random player names. |
| `games/` | Server-side rules for the other games (`board.py`, `cards.py`). The board-game rules also exist in JavaScript in `public/arcade/` and were cross-checked over ~31,000 random moves. |
| `public/arcade/` | The shared search AI, 3D scene (`gl.js`), board views, card tables and the game screens. |
| `tests/test_engine.py` | Checks the Python rules engine against published reference counts: `python tests/test_engine.py` |

Online games use room codes made of digits only. Rooms that nobody is using are removed automatically.

## Known limits

- The 3D models are generated by code (turned shapes, like lathe-made pieces; the knight is cut from a side
  outline). They are simple and a little chunky, not artist-sculpted.
- The 3D board has no rank and file labels. Switch to 2D when teaching notation.
- 3D needs WebGL. A device without it (some locked-down or very old machines) automatically gets a
  simpler tilted version of the flat board instead.
- The animated stages redraw continuously in 3D, which uses more battery than a still board. Devices set to
  reduce motion get the colours without the animation.
- No chess clocks and no chat.
- If the host window closes, online games in progress are lost. Games against the computer keep working
  on a device until the page is reloaded.
- The Master level thinks for up to four seconds a move on the student's device; slow Chromebooks will
  search less deeply in that time, so it plays a little weaker there.
- One browser can hold about six online game tabs open at once. This only matters when testing by yourself.
