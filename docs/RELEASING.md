# Publishing a version

The app looks at the newest release on GitHub when it starts. A release is therefore not finished until all three files are in it.

1. Raise `version` in `Cargo.toml`. It is the only place.
2. Say what is new in `docs/releases/<version>.md`, for players. The app and the release page both show it.
3. Run the tests, then `node scripts/release.mjs`. The files land in `target/release/publish`:

| File | What it is for |
|---|---|
| `Sessa-Chess-setup.exe` | The installer. The name never changes, so links to the newest one keep working |
| `Sessa-Chess-update.exe` | The same version without the engine, the model and the puzzles, for the app to update itself with |
| `latest.json` | What the app reads: the version, the notes, and where the two are, with their signatures |

The text for the page is beside that folder, in `publish-page.md`.

4. On GitHub, draft a release with the tag `v<version>` on `main`. Paste the text, drag all three files in, and publish. A draft or a pre-release is not offered to anyone.

## The small update

`latest.json` names a fingerprint of the three big files. When there is a newer version, the app works out the fingerprint of the ones it has. If they are the same it downloads `Sessa-Chess-update.exe`, and otherwise the whole installer. So a release with a new engine, model or set of puzzles needs nothing special: everyone gets the whole one that time. Version 1.0.0 does not know about any of this and always downloads the whole one.

The names of the three files are in `src-tauri/src/update.rs`, `scripts/publish-files.mjs` and `src-tauri/installer/light.nsh`. If a fourth is added, it goes into all of them and into `src-tauri/tauri.light.json`.

## The signing key

The app only installs updates signed with the key in `%USERPROFILE%\.tauri\sessa-chess.key`. It is not in this repository and must never be.

- **Lose it**, and nobody who has the app can be updated again. They would have to download a new one by hand. Keep a copy somewhere else.
- **Let someone else have it**, and they could sign an update of their own.

A signature also names its version, so an old installer cannot be passed off as a new one.

## Testing an update

Build two versions under a different `productName` and `identifier`, with `endpoints` pointing at a server on your own computer, all through `tauri build --config`. Install the older one and let it update itself. This never touches a real installation or its library.
