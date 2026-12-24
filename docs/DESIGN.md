# Sessa Chess: design and decisions

Named after the inventor of chess in the legend of the wheat and the chessboard. The logo, colours, type and voice are in [`brand/README.md`](../brand/README.md).

**North star:** help every player understand their chess and make real progress, in an app that feels effortless, powerful and delightful. Free, Windows 10/11, offline-first.

## The product

Everything feeds one idea: *your own games are the curriculum.*

| Area | What it does |
|---|---|
| **Home** | What to do next: a game to review, today's training, a practice calendar |
| **Play** | Human-like bots with personalities, clocks, takebacks, hints, Chess960 |
| **Review** | The flagship. Accuracy, move classes, key moments, explanations, retry-your-mistakes |
| **Analysis** | A workspace of open boards. Paste, open or set up anything; multi-line engine, variations, notes, explorer, tablebase |
| **Library** | Chess.com and Lichess sync, PGN import/export, search and filters |
| **Puzzles** | Adaptive puzzles, themes, mate patterns, rush, missed puzzles, your own mistakes |
| **Learn** | Interactive lessons, board vision, endings against perfect defence |
| **Openings** | Ready-made repertoires and your own lines, practised as whole lines; gaps found in your games |
| **Insights** | Accuracy by phase, openings, time use, recurring weaknesses |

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

## Not decided yet

- The final name, and the licence for this code.
- Automatic updates. They need a signing key and a place to host releases.
- Code signing. Without a certificate, Windows warns people the first time they run the installer.
