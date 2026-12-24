//! Windows draws the interface in processes of its own, WebView2. Overlays such as RivaTuner hook
//! into them and sometimes bring them down, which would leave an empty window. The app starts
//! again instead: the open boards and a running game are in the library, so they come back.
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Manager};
use webview2_com::Microsoft::Web::WebView2::Win32::{
    COREWEBVIEW2_PROCESS_FAILED_KIND_BROWSER_PROCESS_EXITED, COREWEBVIEW2_PROCESS_FAILED_KIND_RENDER_PROCESS_EXITED,
};
use webview2_com::ProcessFailedEventHandler;

/// Tells the next start how often the display has failed in a row, and when it last did.
const FLAG: &str = "--display-failed=";
/// Failures further apart than this have nothing to do with each other.
const IN_A_ROW: Duration = Duration::from_secs(60);
const MOST: u32 = 3;

/// How often the display had failed before this start, and when it last did.
fn failures(arguments: impl IntoIterator<Item = String>) -> Option<(u32, u64)> {
    arguments.into_iter().find_map(|a| {
        let (times, at) = a.strip_prefix(FLAG)?.split_once('@')?;
        Some((times.parse().ok()?, at.parse().ok()?))
    })
}

/// Whether the display has only just failed.
pub fn after_failure(arguments: impl IntoIterator<Item = String>, now: u64) -> bool {
    failures(arguments).is_some_and(|(_, at)| now.saturating_sub(at) < IN_A_ROW.as_secs())
}

pub fn now() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |t| t.as_secs())
}

/// The arguments to start again with, or none when that has not helped.
fn next_start(arguments: &[String], now: u64) -> Option<Vec<String>> {
    let times = failures(arguments.iter().cloned()).filter(|(_, at)| now.saturating_sub(*at) < IN_A_ROW.as_secs()).map_or(0, |(times, _)| times) + 1;
    // A file the app was opened with is on its board by now.
    (times <= MOST).then(|| vec![format!("{FLAG}{times}@{now}")])
}

/// Watches the processes that draw the interface.
pub fn watch(app: &AppHandle) {
    let Some(window) = app.get_webview_window("main") else { return };
    let app = app.clone();
    let _ = window.with_webview(move |view| {
        let failed = ProcessFailedEventHandler::create(Box::new(move |page, what| {
            let mut kind = Default::default();
            if let Some(what) = what {
                // SAFETY: `kind` outlives the call that fills it in.
                unsafe { what.ProcessFailedKind(&mut kind)? };
            }
            match (kind, page) {
                (COREWEBVIEW2_PROCESS_FAILED_KIND_BROWSER_PROCESS_EXITED, _) => start_again(&app),
                // SAFETY: called on the thread that owns the page, as every event is.
                (COREWEBVIEW2_PROCESS_FAILED_KIND_RENDER_PROCESS_EXITED, Some(page)) => unsafe { page.Reload()? },
                // Windows replaces the others by itself.
                _ => {}
            }
            Ok(())
        }));
        let mut token = 0;
        // SAFETY: runs on the thread that owns the page, and the handler is reference counted.
        unsafe {
            if let Ok(page) = view.controller().CoreWebView2() {
                let _ = page.add_ProcessFailed(&failed, &mut token);
            }
        }
    });
}

fn start_again(app: &AppHandle) {
    let arguments: Vec<String> = std::env::args().collect();
    let started = next_start(&arguments, now()).and_then(|next| {
        // Otherwise the new start would only bring this window forward.
        tauri_plugin_single_instance::destroy(app);
        std::process::Command::new(std::env::current_exe().ok()?).args(next).spawn().ok()
    });
    if started.is_none() {
        rfd::MessageDialog::new()
            .set_level(rfd::MessageLevel::Error)
            .set_title("Sessa Chess cannot be shown")
            .set_description(
                "WebView2, the part of Windows that shows this app, keeps stopping.\n\n\
                 Overlays such as RivaTuner Statistics Server, which comes with MSI Afterburner, can cause this. \
                 Close them and open Sessa Chess again. Your games are safe.",
            )
            .show();
    }
    app.exit(i32::from(started.is_none()));
}

#[cfg(test)]
mod tests {
    use super::{after_failure, next_start};

    fn args(list: &[&str]) -> Vec<String> {
        list.iter().map(|a| a.to_string()).collect()
    }

    #[test]
    fn it_starts_again_but_not_for_ever() {
        let mut run = args(&["sessa-chess.exe", "game.pgn"]);
        assert!(!after_failure(run.clone(), 1000));
        for second in 0..3 {
            run = next_start(&run, 1000 + second * 5).expect("another start");
            assert!(after_failure(run.clone(), 1001 + second * 5));
        }
        assert_eq!(next_start(&run, 1015), None);
        // The next failure comes much later, so it is a new one.
        assert_eq!(next_start(&run, 5000), Some(args(&["--display-failed=1@5000"])));
    }

    /// An update starts the app again with the arguments it had, however old they are.
    #[test]
    fn an_old_failure_is_not_reported_again() {
        assert!(!after_failure(args(&["sessa-chess.exe", "--display-failed=1@1000"]), 9000));
    }

    #[test]
    fn nonsense_in_the_arguments_is_no_failure_count() {
        assert_eq!(next_start(&args(&["sessa-chess.exe", "--display-failed=x@y"]), 50), Some(args(&["--display-failed=1@50"])));
    }
}
