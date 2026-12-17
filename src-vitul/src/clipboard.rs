use objc2_app_kit::{NSPasteboard, NSPasteboardTypeString};
use objc2_foundation::NSString;

#[tauri::command]
pub(crate) async fn write_clipboard_text(
    app: tauri::AppHandle,
    text: String,
) -> Result<(), String> {
    let (sender, mut receiver) = tauri::async_runtime::channel(1);

    app.run_on_main_thread(move || {
        let text = NSString::from_str(&text);
        let pasteboard = NSPasteboard::generalPasteboard();
        // AppKit exports this immutable pasteboard type for the lifetime of the process.
        let text_type = unsafe { NSPasteboardTypeString };
        pasteboard.clearContents();
        let _ = sender.try_send(pasteboard.setString_forType(&text, text_type));
    })
    .map_err(|error| error.to_string())?;

    match receiver.recv().await {
        Some(true) => Ok(()),
        Some(false) => Err("Could not write text to the clipboard.".into()),
        None => Err("Clipboard write did not complete.".into()),
    }
}
