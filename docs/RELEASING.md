# Publishing a version

The app looks at the newest release on GitHub when it starts. A release is therefore not finished until all three files are in it.

1. Raise `version` in `Cargo.toml`. It is the only place.
2. Say what is new in `docs/releases/<version>.md`, for players. The app and the release page both show it.
3. Run the tests, then `node scripts/release.mjs`. The files land in `target/release/publish`:

| File | What it is for |
|---|---|
| `Sessa-Chess-setup.exe` | The installer. The name never changes, so links to the newest one keep working |
| `latest.json` | What the app reads: the version, the notes, and the signature of the installer |
| `page.md` | The text for the release page. It is not uploaded |

4. On GitHub, draft a release with the tag `v<version>` on `main`. Paste `page.md`, attach the other two files, and publish. A draft or a pre-release is not offered to anyone.

## The signing key

The app only installs updates signed with the key in `%USERPROFILE%\.tauri\sessa-chess.key`. It is not in this repository and must never be.

- **Lose it**, and nobody who has the app can be updated again. They would have to download a new one by hand. Keep a copy somewhere else.
- **Let someone else have it**, and they could sign an update of their own.

A signature also names its version, so an old installer cannot be passed off as a new one.

## Testing an update

Build two versions under a different `productName` and `identifier`, with `endpoints` pointing at a server on your own computer, all through `tauri build --config`. Install the older one and let it update itself. This never touches a real installation or its library.
