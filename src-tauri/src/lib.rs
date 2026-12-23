// MailTrace runs entirely in the webview: no custom commands, plugins or backend logic.
#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .run(tauri::generate_context!())
        .expect("error while running MailTrace");
}
