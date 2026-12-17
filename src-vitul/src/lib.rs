#[cfg(target_os = "macos")]
mod clipboard;
#[cfg(target_os = "macos")]
mod file_picker;
mod system_info;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder = tauri::Builder::default();

    #[cfg(target_os = "windows")]
    let builder = builder.setup(|app| {
        use tauri::Manager;

        if let Some(window) = app.get_webview_window("main") {
            window.set_decorations(false)?;
        }
        Ok(())
    });

    builder
        .invoke_handler(tauri::generate_handler![
            #[cfg(target_os = "macos")]
            clipboard::write_clipboard_text,
            #[cfg(target_os = "macos")]
            file_picker::pick_chat_images,
            system_info::get_system_info,
        ])
        .run(tauri::generate_context!())
        .expect("could not start AgentOS Chat");
}
