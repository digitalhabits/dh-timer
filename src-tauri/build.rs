fn main() {
  tauri_build::try_build(
    tauri_build::Attributes::new()
      .app_manifest(tauri_build::AppManifest::new().commands(&["quit_timer", "open_page"])),
  )
  .expect("failed to run tauri-build");
}
