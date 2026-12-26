![Sessa Chess. Every move adds up.](brand/hero.jpg)

# Sessa Chess

A free chess app for Windows that helps you understand your own games. It is named after the sage who, in the legend, invented chess and asked for one grain of wheat on the first square, two on the second, four on the third. Small things add up.

<p align="center">
  <a href="https://github.com/SardarUsmanNiaz/Sessa-Chess/releases/latest/download/Sessa-Chess-setup.exe"><img src="docs/download.png" width="300" alt="Download for Windows"></a><br>
  <sub>Free, for Windows 10 and 11. 162 MB.</sub>
</p>

If Windows says it protected your PC, choose **More info**, then **Run anyway**. It says this about new apps without a paid certificate.

![Reviewing a game](docs/review.png)

## What it does

- **Game review.** Accuracy, move classes, key moments, and the reason behind most mistakes, played out on the board. Then a chance to find the better move yourself. Reasons are only given when they can be checked on the board or in the engine's line.
- **Analysis.** Stockfish 19 with several lines, variations, notes, a masters explorer and endgame tablebases. Paste a PGN, a FEN or a Lichess link, drop a file on the window, or set up a position by hand. Games open in tabs, like pages in a browser.
- **Your games.** Sync from Chess.com and Lichess with just a public username, or open PGN files.
- **Opponents.** Ten characters who talk about the game without ever giving a move away. Nine to climb, from a beginner to Stockfish, each worth twice the grains of the one before, and Sessa, who always plays at your level. Up to 1900 they choose among moves people really play; their ratings are measured, not guessed. A warning before big mistakes if you like, clocks, premoves, hints, takebacks and Chess960. When a game ends you see at once how well you played and where it was decided.
- **Prepare for a real opponent.** Look up anyone on Chess.com or Lichess to see how they open and where they lose, then practise against a bot that opens the way they do.
- **Puzzles.** 92,983 of them, adjusting to your level, by theme or by mate pattern. Rush against the clock, try the ones you missed again, and fix the mistakes from your own games.
- **Learn.** 24 lessons you play instead of read, board vision exercises, and endings to play out against perfect defence.
- **Openings.** Seven ready-made repertoires, or your own lines, practised from the first move on spaced repetition, or played out against a bot that follows them. It also shows which moves you keep meeting without an answer.
- **Insights.** What your mistakes are about and what they cost you, how you use your time, and where you lose points by phase and opening.
- **Pictures to share.** Your best move, or a whole game with both accuracies, copied and ready to paste into a message.
- **A plan for today.** Your own mistakes, puzzles on what costs you most, and the lesson that goes with it.

![Choosing an opponent](docs/play.png)

![A picture made with Share: Morphy’s queen sacrifice](docs/share.png)

Everything runs and stays on your computer. The app goes online only to sync the accounts you enter, to look up an opponent you name, to ask Lichess about a position when you use the masters explorer or tablebase, and to ask GitHub whether there is a newer version. You can turn that last one off.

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
node ../scripts/release.mjs            # make the installer, in target/release/bundle/nsis
```

How a version gets published is in [docs/RELEASING.md](docs/RELEASING.md).

Set `SESSA_DATA` to a folder to keep the library there instead of in your user profile. Do this when testing, so your own games stay out of it.

## Testing

```sh
bash scripts/test.sh          # every Rust test
npm test --prefix ui          # the interface logic
node --test scripts/publish-files.test.mjs    # what a release consists of
node scripts/check-lessons.mjs    # every answer in the lessons and repertoires, against Stockfish
cargo run --release -p chess-services --example explanations -- analyse games.pgn lines.jsonl    # then: report lines.jsonl
cargo run --release -p chess-services --example calibrate -- 45 1500:0.8:0.045:1:1.8:1:0.7@1500    # a bot's real strength
```

## Finding your way around

| Folder | What is in it |
|---|---|
| `crates/core` | Rules, PGN, accuracy, move classes, tactics, ratings. No input or output |
| `crates/services` | Engine, bots, sync, library, training, coach |
| `crates/wasm` | The core compiled for the interface |
| `src-tauri` | The Windows app that joins them |
| `ui` | The interface, in React |
| `brand` | Logo, colours, type and voice, with a guide |
| `docs/DESIGN.md` | What was decided, and why |

## Credits

[Stockfish](https://stockfishchess.org) (GPL-3.0, a separate and unmodified program), [Maia-2](https://github.com/CSSLab/maia2) (MIT), and the [Lichess open databases](https://database.lichess.org) (CC0). Pieces by Maurizio Monge (MIT), Colin M.L. Burnett (CC BY-SA 3.0), Alexis Luengas (Apache 2.0) and RhosGFX (CC0). The full list ships with the app, under Settings.

No licence has been chosen for this repository's own code yet.
