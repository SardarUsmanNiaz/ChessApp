//! New versions come from the project's releases on GitHub, signed with a key only their maker has.
use crate::App;
use crate::commands::fresh_stop;
use chess_services::library::Library;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::io::Read;
use std::path::Path;
use std::time::Duration;
use tauri::ipc::Channel;
use tauri::{AppHandle, State, Url};
use tauri_plugin_updater::{Error, Update, UpdaterExt};

/// The setting that remembers an update while the installer runs and the app is closed.
const UNDER_WAY: &str = "updating";
const ANSWER_WITHIN: Duration = Duration::from_secs(15);
const TELL_EVERY: u64 = 500_000;

/// Nearly all of the download, and hardly ever different. The same names are in scripts/publish-files.mjs
/// and installer/light.nsh.
const BIG_FILES: [&str; 3] = ["engine/stockfish.exe", "models/maia2-rapid.onnx", "data/puzzles.db"];

/// One number for the big files that are really there.
fn fingerprint(folder: &Path) -> std::io::Result<String> {
    let mut hash = Sha256::new();
    let mut part = vec![0; 1 << 20];
    for name in BIG_FILES {
        let mut file = std::fs::File::open(folder.join(name))?;
        hash.update(format!("{name}\0{}\0", file.metadata()?.len()));
        loop {
            match file.read(&mut part)? {
                0 => break,
                read => hash.update(&part[..read]),
            }
        }
    }
    Ok(hash.finalize().iter().map(|byte| format!("{byte:02x}")).collect())
}

/// An installer without the big files, for those who have the right ones.
#[derive(Debug, Deserialize)]
struct Light {
    needs: String,
    url: Url,
    signature: String,
    size: Option<u64>,
}

fn lighter(news: &serde_json::Value, have: impl FnOnce() -> Option<String>) -> Option<Light> {
    let light = Light::deserialize(&news["light"]).ok()?;
    (have()? == light.needs).then_some(light)
}

/// A newer version, with its installer once that has been downloaded.
pub struct Found {
    update: Update,
    size: Option<u64>,
    installer: Option<Vec<u8>>,
}

#[derive(Serialize)]
pub struct Offer {
    version: String,
    notes: String,
    size: Option<u64>,
    /// Downloaded already, so it only has to be installed.
    ready: bool,
}

#[derive(Clone, Serialize)]
pub struct Loaded {
    got: u64,
    total: Option<u64>,
}

#[derive(Serialize, Deserialize)]
struct Left {
    from: String,
    to: String,
    notes: String,
}

/// How the update went that the app was closed for.
#[derive(Debug, PartialEq, Serialize)]
pub struct Outcome {
    version: String,
    notes: String,
    done: bool,
}

fn outcome(left: &str, running: &str) -> Option<Outcome> {
    let Left { from, to, notes } = serde_json::from_str(left).ok()?;
    // Neither of the two: something else was installed by hand since.
    (running == to || running == from).then(|| Outcome { done: running == to, version: to, notes })
}

/// Called once at the start: what became of an update, if one was under way.
pub fn finish(library: &Library, running: &str) -> Option<Outcome> {
    let left = library.setting(UNDER_WAY).ok().flatten().filter(|left| !left.is_empty())?;
    let _ = library.set_setting(UNDER_WAY, "");
    outcome(&left, running)
}

fn explain(problem: Error) -> String {
    match problem {
        Error::Reqwest(_) | Error::Network(_) => "GitHub could not be reached. Check your internet connection and try again.".into(),
        Error::ReleaseNotFound => "GitHub has no version to compare with right now. Try again later.".into(),
        Error::Minisign(_) | Error::Base64(_) | Error::SignatureUtf8(_) | Error::SignedVersionMismatch { .. } | Error::MissingSignedVersion => {
            "The download is damaged or is not from the makers of Sessa Chess, so it was not used. Try again later.".into()
        }
        other => format!("The update did not work: {other}"),
    }
}

/// Looks for a newer version.
#[tauri::command]
pub async fn check_update(handle: AppHandle, app: State<'_, App>) -> Result<Option<Offer>, String> {
    let updater = handle.updater_builder().timeout(ANSWER_WITHIN).build().map_err(explain)?;
    let mut newest = updater.check().await.map_err(explain)?;
    let mut size = None;
    if let Some(update) = &mut newest {
        size = update.raw_json["size"].as_u64();
        let (news, folder) = (update.raw_json.clone(), app.resources.clone());
        // Reading the big files takes a moment, so it is only done when there is something to gain.
        let light = tauri::async_runtime::spawn_blocking(move || lighter(&news, || fingerprint(&folder).ok())).await;
        if let Ok(Some(light)) = light {
            (update.download_url, update.signature, size) = (light.url, light.signature, light.size);
        }
    }
    let mut found = app.update.lock().await;
    let earlier = found.take();
    *found = newest.map(|update| Found { installer: earlier.filter(|e| e.update.signature == update.signature).and_then(|e| e.installer), update, size });
    Ok(found.as_ref().map(|Found { update, size, installer }| Offer {
        version: update.version.clone(),
        notes: update.body.clone().unwrap_or_default(),
        size: *size,
        ready: installer.is_some(),
    }))
}

/// Downloads the version that was found, and says whether it got to the end.
#[tauri::command]
pub async fn download_update(app: State<'_, App>, progress: Channel<Loaded>) -> Result<bool, String> {
    let mut stop = fresh_stop(&app.stop_update);
    let mut found = app.update.lock().await;
    let found = found.as_mut().ok_or("There is no new version to download.")?;
    let (mut got, mut told) = (0, 0);
    let tell = |chunk: usize, total| {
        got += chunk as u64;
        if got - told >= TELL_EVERY {
            told = got;
            let _ = progress.send(Loaded { got, total });
        }
    };
    let installer = tokio::select! {
        installer = found.update.download(tell, || {}) => installer.map_err(explain)?,
        _ = stop.wait_for(|stop| *stop) => return Ok(false),
    };
    found.installer = Some(installer);
    Ok(true)
}

#[tauri::command]
pub fn cancel_update(app: State<App>) {
    fresh_stop(&app.stop_update);
}

/// Whether a program's file can be replaced, waiting a little for the program to end.
async fn is_free(program: &Path, patience: Duration) -> bool {
    let end = tokio::time::Instant::now() + patience;
    // Windows does not let anyone write to a program that is running.
    while std::fs::OpenOptions::new().write(true).open(program).is_err() {
        if tokio::time::Instant::now() >= end {
            return false;
        }
        tokio::time::sleep(Duration::from_millis(50)).await;
    }
    true
}

/// Closes the app and installs the downloaded version, which then opens. Returns only if that fails.
#[tauri::command]
pub async fn install_update(handle: AppHandle, app: State<'_, App>) -> Result<(), String> {
    let found = app.update.lock().await;
    let Some(Found { update, installer: Some(installer), .. }) = &*found else {
        return Err("The new version has not been downloaded yet.".into());
    };
    fresh_stop(&app.stop_analysis);
    fresh_stop(&app.stop_review);
    // Held until the app closes, so that no engine starts again meanwhile.
    let (mut analysis, mut opponent) = (app.analysis.lock().await, app.opponent.lock().await);
    (*analysis, *opponent) = (None, None);
    if !is_free(&app.engine_path, Duration::from_secs(5)).await {
        return Err("The chess engine is still busy. Close any other Sessa Chess window and try again.".into());
    }
    let library = app.library.lock().unwrap_or_else(|e| e.into_inner());
    library.back_up(&app.data.join("before-update.backup")).map_err(|e| format!("Your library could not be copied to be safe, so nothing was changed: {e}"))?;
    let left = Left { from: handle.package_info().version.to_string(), to: update.version.clone(), notes: update.body.clone().unwrap_or_default() };
    library.set_setting(UNDER_WAY, &serde_json::to_string(&left).map_err(|e| e.to_string())?)?;
    let problem = update.install(installer).map_err(explain);
    let _ = library.set_setting(UNDER_WAY, "");
    problem
}

/// How the last update went, once.
#[tauri::command]
pub fn updated(app: State<App>) -> Option<Outcome> {
    app.updated.lock().unwrap_or_else(|e| e.into_inner()).take()
}

#[cfg(test)]
mod tests {
    use super::{BIG_FILES, Left, Outcome, fingerprint, is_free, lighter, outcome};
    use serde_json::json;
    use std::path::Path;
    use std::process::{Command, Stdio};
    use std::time::Duration;

    fn left(from: &str, to: &str) -> String {
        serde_json::to_string(&Left { from: from.into(), to: to.into(), notes: "- Better".into() }).unwrap()
    }

    #[test]
    fn the_first_start_after_an_update_says_how_it_went() {
        assert_eq!(outcome(&left("1.0.0", "1.1.0"), "1.1.0"), Some(Outcome { version: "1.1.0".into(), notes: "- Better".into(), done: true }));
        // The installer was closed or failed, so the old version is running again.
        assert_eq!(outcome(&left("1.0.0", "1.1.0"), "1.0.0"), Some(Outcome { version: "1.1.0".into(), notes: "- Better".into(), done: false }));
    }

    #[test]
    fn nothing_is_said_when_something_else_was_installed_since() {
        assert_eq!(outcome(&left("1.0.0", "1.1.0"), "1.2.0"), None);
        assert_eq!(outcome("", "1.0.0"), None);
        assert_eq!(outcome("nonsense", "1.0.0"), None);
    }

    /// The same three files and the same answer are in scripts/publish-files.test.mjs: both sides have to agree.
    #[test]
    fn the_big_files_have_one_fingerprint() {
        let folder = std::env::temp_dir().join(format!("sessa-fingerprint-{}", std::process::id()));
        for (name, text) in BIG_FILES.iter().zip(["engine", "model", "puzzles"]) {
            std::fs::create_dir_all(folder.join(name).parent().unwrap()).unwrap();
            std::fs::write(folder.join(name), text).unwrap();
        }
        assert_eq!(fingerprint(&folder).unwrap(), "a659f704eab85c4597333b5f2aa2c10fe75291743af2f0179a06108845963ebb");
        std::fs::write(folder.join(BIG_FILES[2]), "puzzled").unwrap();
        assert_ne!(fingerprint(&folder).unwrap(), "a659f704eab85c4597333b5f2aa2c10fe75291743af2f0179a06108845963ebb");
        std::fs::remove_file(folder.join(BIG_FILES[1])).unwrap();
        assert!(fingerprint(&folder).is_err());
        std::fs::remove_dir_all(&folder).unwrap();
    }

    #[test]
    fn the_small_download_is_only_for_those_who_have_the_big_files() {
        let news = json!({ "size": 160, "light": { "needs": "abc", "url": "https://example.org/u.exe", "signature": "sig", "size": 12 } });
        let light = lighter(&news, || Some("abc".into())).unwrap();
        assert_eq!((light.url.as_str(), light.signature.as_str(), light.size), ("https://example.org/u.exe", "sig", Some(12)));
        assert!(lighter(&news, || Some("other".into())).is_none());
        assert!(lighter(&news, || None).is_none());
        // Releases without one, or with one that makes no sense, are downloaded whole, and nothing is read from the disk.
        for news in [json!({ "size": 160 }), json!({ "light": null }), json!({ "light": { "needs": "abc", "url": "nowhere", "signature": "sig" } })] {
            assert!(lighter(&news, || panic!("the files were read")).is_none());
        }
    }

    #[tokio::test]
    async fn the_engine_can_be_replaced_only_once_it_has_ended() {
        let folder = std::env::temp_dir().join(format!("sessa-update-{}", std::process::id()));
        std::fs::create_dir_all(&folder).unwrap();
        let copy = folder.join("stockfish.exe");
        std::fs::copy(Path::new(env!("CARGO_MANIFEST_DIR")).join("../resources/engine/stockfish.exe"), &copy).unwrap();
        let mut engine = Command::new(&copy).stdin(Stdio::piped()).stdout(Stdio::null()).spawn().unwrap();
        assert!(!is_free(&copy, Duration::from_millis(200)).await);
        engine.kill().unwrap();
        assert!(is_free(&copy, Duration::from_secs(5)).await);
        engine.wait().unwrap();
        std::fs::remove_dir_all(&folder).unwrap();
    }
}
