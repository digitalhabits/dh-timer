//! Updates, for the copies that people download from us: the Mac .dmg and
//! the Windows installer, built with the `direct` feature. A store updates
//! what it installed, so a store build has no updater in it at all: there,
//! and in dev, `check_for_update` finds nothing.
//!
//! The page asks (main.ts), and only after the welcome note is agreed to.
//! Nothing is downloaded or installed until the reader clicks "Update".
//!
//! `latest.json` is in the newest published release on GitHub, so an update
//! reaches nobody before a person publishes the release. The updater refuses
//! a file that was not signed with our key (tauri.direct.conf.json).

#[cfg(feature = "direct")]
mod direct {
  use std::sync::Mutex;
  use std::time::Duration;

  use tauri::Manager;
  use tauri_plugin_updater::{Update, UpdaterExt};

  /// Set TIMER_UPDATE_URL when compiling to try an update from another place.
  const MANIFEST_URL: &str = match option_env!("TIMER_UPDATE_URL") {
    Some(url) => url,
    None => "https://github.com/digitalhabits/dh-timer/releases/latest/download/latest.json",
  };
  /// Also the longest a download can take.
  const TIMEOUT: Duration = Duration::from_secs(10 * 60);

  /// The newer version that was found.
  #[derive(Default)]
  pub struct Found(Mutex<Option<Update>>);

  pub async fn check(app: &tauri::AppHandle) -> Result<Option<String>, String> {
    // A dev build must not replace itself with a release.
    if cfg!(debug_assertions) {
      return Ok(None);
    }
    let url = tauri::Url::parse(MANIFEST_URL).map_err(|e| e.to_string())?;
    let update = app
      .updater_builder()
      .endpoints(vec![url])
      .map_err(|e| e.to_string())?
      .timeout(TIMEOUT)
      .build()
      .map_err(|e| e.to_string())?
      .check()
      .await
      .map_err(|e| e.to_string())?;
    let version = update.as_ref().map(|u| u.version.clone());
    *app.state::<Found>().0.lock().map_err(|e| e.to_string())? = update;
    Ok(version)
  }

  pub async fn install(app: &tauri::AppHandle) -> Result<(), String> {
    let found = app.state::<Found>().0.lock().map_err(|e| e.to_string())?.clone();
    let update = found.ok_or("no update was found")?;
    // On Windows the installer closes the app here, and opens the new one.
    update
      .download_and_install(|_, _| {}, || {})
      .await
      .map_err(|e| e.to_string())?;
    app.request_restart();
    Ok(())
  }
}

#[cfg(feature = "direct")]
pub fn init(app: &tauri::AppHandle) -> tauri::Result<()> {
  use tauri::Manager;
  app.manage(direct::Found::default());
  app.plugin(tauri_plugin_updater::Builder::new().build())
}

/// The number of a newer version, if there is one.
#[tauri::command]
pub async fn check_for_update(app: tauri::AppHandle) -> Result<Option<String>, String> {
  #[cfg(feature = "direct")]
  return direct::check(&app).await;
  #[cfg(not(feature = "direct"))]
  {
    let _ = app;
    Ok(None)
  }
}

/// Download the version that was found, install it, and open it.
#[tauri::command]
pub async fn install_update(app: tauri::AppHandle) -> Result<(), String> {
  #[cfg(feature = "direct")]
  return direct::install(&app).await;
  #[cfg(not(feature = "direct"))]
  {
    let _ = app;
    Err("this build does not update itself".into())
  }
}
