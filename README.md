# Tabiya

A free chess app for Windows that helps you understand your own games. *Tabiya* is a working title: it is the position where opening theory ends and your own thinking begins.

![Reviewing a game](docs/review.png)

## What it does

- **Game review.** Accuracy, move classes, key moments and explanations, and a chance to retry each mistake. Reasons are only given when they can be checked on the board or in the engine's line.
- **Analysis.** Stockfish 19 with several lines, variations, a masters explorer and endgame tablebases. Paste a FEN or PGN anywhere, or drop a file on the window.
- **Your games.** Sync from Chess.com and Lichess with just a public username, or open PGN files.
- **Opponents.** Nine bots. Up to 1900 they choose among moves people really play; their ratings are measured, not guessed. Clocks, hints, takebacks and Chess960.
- **Training.** 92,983 puzzles that adjust to your level, your own mistakes on spaced repetition, an opening repertoire, and endings to play out.
- **Insights.** Where you lose points, by phase, opening and kind of error.

Everything runs and stays on your computer. The app goes online only to sync the accounts you enter, and to ask Lichess about a position when you use the masters explorer or tablebase.

## Building it

You need [Rust](https://rustup.rs), [Node.js](https://nodejs.org) 24 or later, and the Visual Studio C++ build tools.

```sh
rustup target add wasm32-unknown-unknown
cargo install wasm-bindgen-cli --version 0.2.130
npm ci --prefix ui
node scripts/fetch-assets.mjs     # downloads Stockfish and checks it
node scripts/runtime.mjs          # copies the Visual C++ runtime files to ship
node scripts/notices.mjs          # collects the licences of everything used
```

Two files are too large for git and have to be made once:

| File | How |
|---|---|
| `resources/data/puzzles.db` | Download `lichess_db_puzzle.csv.zst` from [database.lichess.org](https://database.lichess.org/#puzzles), then `node scripts/build-puzzles.mjs <file>` |
| `resources/models/maia2-rapid.onnx` | `python scripts/export-maia.py`, which explains what it needs |

Then, from `src-tauri`:

```sh
../ui/node_modules/.bin/tauri dev      # run it
../ui/node_modules/.bin/tauri build    # make the installer, in target/release/bundle/nsis
```

Set `TABIYA_DATA` to a folder to keep the library there instead of in your user profile. Do this when testing, so your own games stay out of it.

## Testing

```sh
bash scripts/test.sh          # every Rust test
npm test --prefix ui          # the interface logic
cargo run --release -p chess-services --example calibrate -- 45 1500:0.8:0.045:1:1.8:1:0.7@1500    # a bot's real strength
```

## Finding your way around

| Folder | What is in it |
|---|---|
| `crates/core` | Rules, PGN, accuracy, move classes, tactics, ratings. No input or output |
| `crates/services` | Engine, bots, sync, library, training |
| `crates/wasm` | The core compiled for the interface |
| `src-tauri` | The Windows app that joins them |
| `ui` | The interface, in React |
| `docs/DESIGN.md` | What was decided, and why |

## Credits

[Stockfish](https://stockfishchess.org) (GPL-3.0, a separate and unmodified program), [Maia-2](https://github.com/CSSLab/maia2) (MIT), and the [Lichess open databases](https://database.lichess.org) (CC0). Pieces by Maurizio Monge (MIT), Colin M.L. Burnett (CC BY-SA 3.0), Alexis Luengas (Apache 2.0) and RhosGFX (CC0). The full list ships with the app, under Settings.

No licence has been chosen for this repository's own code yet.
