# Sessa Chess: design and decisions

Named after the inventor of chess in the legend of the wheat and the chessboard. The logo, colours, type and voice are in [`brand/README.md`](../brand/README.md).

**North star:** help every player understand their chess and make real progress, in an app that feels effortless, powerful and delightful. Free, Windows 10/11, offline-first.

## The product

Everything feeds one idea: *your own games are the curriculum.*

| Area | What it does |
|---|---|
| **Home** | What to do next: a game to review, training built around what costs you most, how the week went, a practice calendar |
| **Play** | Human-like bots with faces and voices, a climb, an opponent at your level, preparation for a real one, your own openings against a bot, clocks, premoves, takebacks, hints, warnings, Chess960 |
| **Review** | The flagship. Accuracy, move classes, key moments, reasons that play out on the board, retry-your-mistakes, a picture to share |
| **Analysis** | A workspace of open boards. Paste, open or set up anything; multi-line engine, variations, notes, explorer, tablebase |
| **Library** | Chess.com and Lichess sync, PGN import/export, search and filters |
| **Puzzles** | Adaptive puzzles, themes, mate patterns, rush, missed puzzles, your own mistakes |
| **Learn** | Interactive lessons, board vision, endings against perfect defence |
| **Openings** | Ready-made repertoires and your own lines, practised as whole lines; gaps found in your games |
| **Insights** | Accuracy by phase, what mistakes are about and what they cost, time use, openings |

Across all of it: command palette, full keyboard control, dark and light themes, board and piece themes, designed sound, onboarding, backup and restore.

## Decisions

| Decision | Choice | Why | Rejected |
|---|---|---|---|
| Shell | Tauri 2 | Rust core, small installer, uses the WebView2 already on Windows, best typography and motion | Slint, iced, GPUI: more work for less polish. Electron: heavy, not Rust |
| UI | React 19, TypeScript, Vite | Mature; the board is a custom imperative component, so React never sits in the animation path | chessground: GPL |
| Rules | `cozy-chess` in our own core crate | MIT, fast, supports Chess960 | `shakmaty`, `pgn-reader`: GPL-3.0 |
| Rules in the UI | The same core compiled to WASM | One source of truth, synchronous legal moves | A second JavaScript rules library |
| Engine | Stockfish 19, separate UCI process | Strongest available; one binary adapts to any CPU | Linking it into the app |
| Bots | Maia-2 through ONNX Runtime, Stockfish above its range | MIT; predicts human moves by rating | Maia-1: GPL. Maia-3: AGPL. Weakened Stockfish alone: inhuman mistakes |
| Storage | SQLite | One local file, easy to back up | |
| The old name | On first start the library of Tabiya, as the app was called, is copied over; the old file is only read | Nobody loses a game over a name | Keeping the old folder name for ever |
| If the display stops | The app starts again with its boards, three times at most, then says why | WebView2 runs in its own processes, and overlays such as RivaTuner can bring them down. Seen in testing | An empty window |
| New versions | Signed releases on GitHub. The app looks at each start, and downloads and installs only when asked | Nobody should lose a game or a connection to it. The library is copied first, and open boards come back. The engine, the model and the puzzles are nine tenths of the download and hardly ever change, so whoever has the right ones gets an installer without them | Silent updates; a server of our own; patching files in place |
| Puzzles, openings | Lichess databases | CC0 | |

**Licensing:** our own code links no GPL code, so its licence stays the owner's choice. Stockfish is GPL-3.0; we ship it unmodified as a separate program with its licence and a source link.

## How it looks

- **Three materials.** Field green frames the app and runs into the title bar. Ivory is the ink on it. Grain gold marks the move, square or button that matters now.
- **One green card a page**, for the one thing to do next. If everything is highlighted, nothing is.
- **Boards, not words.** Themes, lessons, openings and games are shown as small boards.
- **Everything has a visible place.** A feature that exists only as a shortcut does not count as present.
- **Everything can be put away.** Whatever opens can be closed, and closing can be undone.
- Sentence case, plain words, visible focus, and no motion for those who ask Windows for none.

## Lessons that are right

Every answer, alternative and refutation in the lessons and repertoires is checked by `scripts/check-lessons.mjs` against Stockfish. A lesson never calls a good move bad: if a move is playable but not the point, it says so.

## Accuracy you can trust

- **Win chance** from centipawns uses the published Lichess curve, `50 + 50 * (2 / (1 + exp(-0.00368208 * cp)) - 1)`.
- **Move and game accuracy** implement the Lichess definition: exponential decay on win chance lost, then the mean of a volatility-weighted mean and a harmonic mean.
- **Move classes** use win chance lost, with Chess.com's published bands: 2, 5, 10 and 20 points.
- Forced and book moves never earn praise. Short games show no accuracy rather than a misleading one.
- Every explanation comes from a verified engine line or a board fact checked in code. If we cannot prove a reason, we show the line and say nothing more.

## The coach

A mistake is explained by playing out two lines from the same position: what happened, and what was better. A reason must be true of the first and not of the second. Material is counted over the whole line, the move itself included, so an even trade is never called a loss. If nothing passes, the review gives the change in winning chances and offers to show what follows.

Each reason also has a subject: loose pieces, forks, king safety and so on. Over the last 20 reviewed games these become habits, ranked by the winning chances they cost and compared with the 40 games before. The costliest one with puzzles decides half of the day's puzzles; the costliest of all decides the lesson. A habit needs three cases in five games before the app speaks of it, and a change needs to be 25% or more.

Clock times say two things: which mistakes were rushed (under a third of the player's usual time, with over a third of the clock left), and whether they go wrong more often when short of time.

How it was tested: on Lichess games from January 2013, every claim was checked again with a separate chess library.

| Games | Mistakes with a reason | Claims confirmed | False |
|---|---|---|---|
| 41 used while building it | 453 of 577 (before: 300) | 511 | 0 |
| 40 kept aside, one false claim found and fixed | 416 of 586 (before: 291) | 471 | 0 |
| 47 of one player, looked at only once it was finished | 490 of 692 | 571 | 0 |

`cargo run --release -p chess-services --example explanations` measures this on any games.

## Architecture

```
crates/core    pure Rust: rules, SAN, PGN tree, accuracy, classification, tactics, ratings
crates/wasm    thin WASM bindings over core, for the UI
src-tauri      app shell: engine processes, review queue, SQLite, sync, bots
ui             React interface
scripts        fetch and verify engine, model and data (not stored in git)
```

## Bots with honest ratings

Up to Ingrid, a bot picks among the moves Maia-2 expects from people of its rating, bent by its taste (checks, trades, opening, endgame). Maia alone hangs far too much, so a quick Stockfish look makes moves less likely the more winning chances they give away. How strict that look is sets the strength.

Each bot was played against Stockfish held to a known rating with the `calibrate` example. Between 27 and 45 games each, so the margins are wide (roughly 100 to 250 points):

| Bot | Label | Measured |
|---|---|---|
| Pip | 800 | about 790 |
| Juniper | 1100 | about 1040 |
| Otto | 1300 | about 1350 |
| Marisol | 1500 | about 1490 |
| Kenji | 1700 | between settings that measured 1630 and 1880 |
| Ingrid | 1900 | a little below a setting that measured 2030 |

Viktor and Adaeze use Stockfish's own rating limit. These are engine ratings, not Chess.com or Lichess ratings.

**Sessa** plays at the player's level: a blend of the measured bots on either side of it (`mindAt`), and Stockfish's rating limit above 1950. Set to 1000, 1200, 1400 and 1600, it measured about 880, 1210, 1540 and 1550 over 60 games each, give or take 100 to 170. It does not need to be exact, because every game moves it: up after a win, down after a loss, by 100 points at first and 30 once it has settled.

## Bots with something to say

- **The figures** (`Figure.tsx`) are turned wood with painted faces, drawn in code: one body, ten sets of clothes and hair, five moods. They sit on the squares of a board.
- **Talk never helps.** A bot speaks only about what has already happened in plain sight: a piece won for good, a check, the queens leaving, the name of the opening. What the engine thinks never reaches it. `momentOf` in `talk.ts` decides what happened, `voices.ts` holds the lines.
- **Every line must be true whenever it can be said.** Nobody says "checkmate" in a line that is also used for a win on time. The tests hold the rules for length, form and repeats.
- **They do not chatter.** Nothing is said twice in a game, and small things wait until it has been quiet for six plies.
- **The climb** is the legend: beating a bot earns 1, 2, 4 up to 256 grains. It counts only without help, which means hints, moves taken back and warnings that were heeded. Everything is worked out from the games in the library, so there is nothing to lose or to keep in step.
- **"Are you sure?"** comes when a move throws away 20 points of winning chance, about a piece in an even game. The engine judges the position while the player thinks, so the answer takes about a tenth of a second. The clocks stand still while the question is open.

## Preparing for a real opponent

- **Only what anyone can see.** Up to 300 public games of a Chess.com or Lichess account, kept in a library of their own (`scout.rs`), so they never mix with the player's games or count in the insights. They can be removed on the same page.
- **Numbers before words.** Every opening line shows how often it was played and how it went. Nothing is called a weakness on fewer games than would make it one, and their kinds of mistakes are only named after the engine has gone through some of their games.
- **The bot is a stand-in, not an imitation.** It plays the moves they played, as often as they played them. Where their games end it says so and goes on like any player of that rating. It never gets lines to say in their name, only facts such as "They were here 14 times, and played this in 9."
- **Practice stays practice.** Games against a stand-in are saved as "name (practice bot)" with the event "Opening practice", and do not change the level Sessa plays at.

The same book of moves (`book.ts`) lets a bot follow the player's own repertoire. When the player leaves the line, the clock stops and the app says what was prepared. A line played through from memory counts as a review of its cards.

## Premoves

Only in games with a clock. While the other side thinks, a move can be made that any piece could make on an empty board, so that taking back is possible. It is played if it is legal when the time comes, and forgotten if not. A right click, Escape or another click takes it back.

## A picture to share

One SVG of 1600 by 900 with the player's own board and pieces, the font inside it, turned into a PNG in the app (`picture.ts`). The preview is that very file. What it says comes from the review (`share.ts`), names can be left out, and nothing is uploaded anywhere: it goes to the clipboard or into a file.

## Not decided yet

- The licence for this code.
- Code signing. Without a certificate, Windows warns people the first time they run the installer.
