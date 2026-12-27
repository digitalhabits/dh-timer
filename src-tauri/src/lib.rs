//! The timer app is one window: a small sticky note with a countdown, which
//! floats above every other window. It has no title bar and no other
//! window. Close it with the button on the note or with ⌘Q.
//!
//! On macOS the window is an NSPanel, as the To-Do focus window, so it
//! also floats above full-screen apps and shows on every Space. Other
//! systems get a plain always-on-top window.

use tauri::Manager;

mod updates;

#[cfg(target_os = "macos")]
use tauri_nspanel::{
  CollectionBehavior, ManagerExt, PanelBuilder, PanelLevel, StyleMask, TrackingAreaOptions,
};

const LABEL: &str = "main";

/// The note, in points. On macOS the clear window is larger than the note,
/// with room for the note's shadow (timer.css, `note-room`).
const NOTE_WIDTH: f64 = 210.0;
const NOTE_HEIGHT: f64 = 106.0;
#[cfg(target_os = "macos")]
const ROOM_X: f64 = 20.0;
#[cfg(target_os = "macos")]
const ROOM_Y: f64 = 20.0;
#[cfg(not(target_os = "macos"))]
const ROOM_X: f64 = 0.0;
#[cfg(not(target_os = "macos"))]
const ROOM_Y: f64 = 0.0;

const MIN_WIDTH: f64 = 120.0;
const MIN_HEIGHT: f64 = 60.0;
const MAX_WIDTH: f64 = 900.0;
const MAX_HEIGHT: f64 = 520.0;

#[cfg(target_os = "macos")]
tauri_nspanel::tauri_panel! {
  panel!(TimerPanel {
    config: {
      can_become_key_window: true,
      can_become_main_window: false,
      needs_panel_to_become_key: true,
      accepts_first_responder: true,
      becomes_key_only_if_needed: true,
      works_when_modal: true,
      is_floating_panel: true
    }
    with: {
      tracking_area: {
        options: TrackingAreaOptions::new()
          .active_always()
          .mouse_entered_and_exited()
          .mouse_moved()
          .cursor_update(),
        auto_resize: true
      }
    }
  })

  panel_event!(TimerPanelEventHandler {})
}

/// The panel does not make the app active. Make it the key window when the
/// pointer comes on it, so the first click hits a button and keys reach the
/// page (the same as the To-Do focus window).
#[cfg(target_os = "macos")]
fn key_on_hover(app: &tauri::AppHandle) {
  if let Ok(panel) = app.get_webview_panel(LABEL) {
    let handler = TimerPanelEventHandler::new();
    let app_handle = app.clone();
    handler.on_mouse_entered(move |_event| {
      if let Ok(panel) = app_handle.get_webview_panel(LABEL) {
        if panel.is_visible() {
          panel.make_key_window();
          panel.order_front_regardless();
        }
      }
    });
    panel.set_event_handler(Some(handler.as_ref()));
  }
}

#[cfg(target_os = "macos")]
fn open_timer_window(app: &tauri::AppHandle) -> Result<tauri::WebviewWindow, Box<dyn std::error::Error>> {
  let behavior = CollectionBehavior::new()
    .can_join_all_spaces()
    .stationary()
    .full_screen_auxiliary()
    .ignores_cycle();

  let panel = PanelBuilder::<_, TimerPanel>::new(app, LABEL)
    .url(tauri::WebviewUrl::App("index.html".into()))
    .level(PanelLevel::Floating)
    .floating(true)
    .hides_on_deactivate(false)
    .movable_by_window_background(true)
    .collection_behavior(behavior)
    .style_mask(StyleMask::empty().resizable().nonactivating_panel())
    .corner_radius(8.0)
    .transparent(true)
    // The window's own shadow is square. The page draws the note's shadow.
    .has_shadow(false)
    .with_window(|w| {
      w.title("Digital Habits: Timer")
        .decorations(false)
        .resizable(true)
        .inner_size(NOTE_WIDTH + ROOM_X, NOTE_HEIGHT + ROOM_Y)
        .min_inner_size(MIN_WIDTH + ROOM_X, MIN_HEIGHT + ROOM_Y)
        .max_inner_size(MAX_WIDTH + ROOM_X, MAX_HEIGHT + ROOM_Y)
    })
    .build()
    .map_err(|e| e.to_string())?;

  key_on_hover(app);
  panel.show_and_make_key();
  panel.order_front_regardless();

  let win = app
    .get_webview_window(LABEL)
    .ok_or("the timer window did not open")?;
  let _ = win.set_background_color(Some(tauri::window::Color(0, 0, 0, 0)));
  Ok(win)
}

#[cfg(not(target_os = "macos"))]
fn open_timer_window(app: &tauri::AppHandle) -> Result<tauri::WebviewWindow, Box<dyn std::error::Error>> {
  let win = tauri::WebviewWindowBuilder::new(app, LABEL, tauri::WebviewUrl::App("index.html".into()))
    .title("Digital Habits: Timer")
    // The note's colour, so nothing shows white before the page paints.
    .background_color(tauri::window::Color(0xff, 0xf9, 0xc4, 0xff))
    .inner_size(NOTE_WIDTH, NOTE_HEIGHT)
    .min_inner_size(MIN_WIDTH, MIN_HEIGHT)
    .max_inner_size(MAX_WIDTH, MAX_HEIGHT)
    .resizable(true)
    .decorations(false)
    .always_on_top(true)
    .visible_on_all_workspaces(true)
    .skip_taskbar(false)
    .build()?;
  // Some Linux window managers drop "keep above" when it is asked before
  // the window is on screen. Ask again once it is.
  let _ = win.set_always_on_top(true);
  let _ = win.set_focus();
  Ok(win)
}

/// Top right of the main screen, clear of the menu bar.
fn place_top_right(win: &tauri::WebviewWindow) {
  let Ok(Some(monitor)) = win.primary_monitor() else {
    return;
  };
  let scale = monitor.scale_factor();
  let size = monitor.size().to_logical::<f64>(scale);
  let pos = monitor.position().to_logical::<f64>(scale);
  let _ = win.set_position(tauri::LogicalPosition::new(
    pos.x + size.width - NOTE_WIDTH - ROOM_X - 24.0,
    pos.y + 48.0,
  ));
}

/// The close button on the note.
#[tauri::command]
fn quit_timer(app: tauri::AppHandle) {
  app.exit(0);
}

/// The note's links. The page names one of these and can open
/// nothing else.
#[tauri::command]
fn open_page(page: &str) -> Result<(), String> {
  let url = match page {
    "eula" => "https://digitalhabits.org/eula",
    "privacy" => "https://digitalhabits.org/privacy-policy#usage-count",
    "home" => "https://digitalhabits.org",
    "support" => "https://digitalhabits.org/support",
    "download" => "https://github.com/digitalhabits/dh-timer/releases/latest",
    _ => return Err(format!("no such page: {page}")),
  };
  open_in_browser(url)
}

/// NSWorkspace, not `/usr/bin/open`, which can fail in the App Store's
/// sandbox (the same as To-Do's opener.rs).
#[cfg(target_os = "macos")]
fn open_in_browser(url: &str) -> Result<(), String> {
  use objc2_app_kit::NSWorkspace;
  use objc2_foundation::{NSString, NSURL};

  let ns_url = NSURL::URLWithString(&NSString::from_str(url)).ok_or("not a URL")?;
  if NSWorkspace::sharedWorkspace().openURL(&ns_url) {
    Ok(())
  } else {
    Err(format!("could not open {url}"))
  }
}

#[cfg(not(target_os = "macos"))]
fn open_in_browser(url: &str) -> Result<(), String> {
  tauri_plugin_opener::open_url(url, None::<&str>).map_err(|e| e.to_string())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
  let builder = tauri::Builder::default();

  #[cfg(target_os = "macos")]
  let builder = builder.plugin(tauri_nspanel::init());

  builder
    .setup(|app| {
      #[cfg(feature = "direct")]
      updates::init(app.handle())?;
      let win = open_timer_window(app.handle())?;
      place_top_right(&win);
      Ok(())
    })
    .invoke_handler(tauri::generate_handler![
      quit_timer,
      open_page,
      updates::check_for_update,
      updates::install_update
    ])
    .build(tauri::generate_context!())
    .expect("error while running Digital Habits: Timer")
    .run(|_app, _event| {
      // A click on the Dock icon brings the note to the front.
      #[cfg(target_os = "macos")]
      if let tauri::RunEvent::Reopen { .. } = _event {
        if let Ok(panel) = _app.get_webview_panel(LABEL) {
          panel.show_and_make_key();
          panel.order_front_regardless();
        }
      }
    });
}
