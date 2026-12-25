//! Say when a newer version of this app is published.
//!
//! Once a day this asks GitHub for the newest release. It shows a notification
//! once per version, and a tray item for as long as the app is older.

use super::AppState;
use semver::Version;
use std::{fs, process::Stdio, sync::atomic::Ordering, thread, time::Duration};
use tauri::{
    menu::{Menu, MenuItem},
    AppHandle, Manager, Wry,
};

const NEWEST_RELEASE: &str =
    "https://github.com/TheIceEagle/deepseek-harness-for-linux/releases/latest";
const DAY: Duration = Duration::from_secs(24 * 60 * 60);
/// The tray item's position, below the workspace status.
const TRAY_POSITION: usize = 1;

pub fn open_download_page() {
    let _ = open::that_detached(NEWEST_RELEASE);
}

pub fn watch(app: AppHandle, menu: Menu<Wry>) {
    thread::spawn(move || {
        let mut item: Option<MenuItem<Wry>> = None;
        while !app.state::<AppState>().exiting.load(Ordering::SeqCst) {
            if let Some(version) = newer_release(&app) {
                let label = format!("Download version {version}");
                match &item {
                    Some(item) => {
                        let _ = item.set_text(label);
                    }
                    None => {
                        item = MenuItem::with_id(&app, "update", label, true, None::<&str>)
                            .and_then(|item| menu.insert(&item, TRAY_POSITION).map(|()| item))
                            .ok();
                    }
                }
                notify_once(&app, &version);
            }
            thread::sleep(DAY);
        }
    });
}

fn newer_release(app: &AppHandle) -> Option<Version> {
    // Release the lock before the request, so it never delays the workspace.
    let mut command = {
        let state = app.state::<AppState>();
        let backend = state.backend.lock().ok()?;
        backend.runtime_command("latest-release.mjs").ok()?
    };
    let output = command
        .arg(NEWEST_RELEASE)
        .env("NODE_USE_ENV_PROXY", "1")
        .stdin(Stdio::null())
        .stderr(Stdio::null())
        .output()
        .ok()?;
    let newest = Version::parse(std::str::from_utf8(&output.stdout).ok()?.trim()).ok()?;
    (newest > app.package_info().version).then_some(newest)
}

fn notify_once(app: &AppHandle, version: &Version) {
    let announced = app.state::<AppState>().data_dir.join("announced-version");
    let version = version.to_string();
    if fs::read_to_string(&announced).is_ok_and(|earlier| earlier == version) {
        return;
    }
    let shown = notify_rust::Notification::new()
        .appname("DeepSeek Harness for Linux")
        .icon("harness-for-linux")
        .summary(&format!("DeepSeek Harness {version} is available"))
        .body(&format!(
            "You have {}. Click here to open the download page.",
            app.package_info().version
        ))
        .action("default", "Download")
        .show();
    if let Ok(shown) = shown {
        let _ = fs::write(announced, version);
        thread::spawn(move || {
            shown.wait_for_action(|action| {
                if action == "default" {
                    open_download_page();
                }
            });
        });
    }
}
