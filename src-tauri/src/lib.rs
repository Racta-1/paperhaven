#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        // Lets the app fetch papers and PDFs from any site, without the browser's cross-site limits.
        .plugin(tauri_plugin_http::init())
        // Opens links in the user's normal web browser.
        .plugin(tauri_plugin_opener::init())
        // Save backups and exported notes where the user chooses.
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .run(tauri::generate_context!())
        .expect("error while running PaperHaven");
}
