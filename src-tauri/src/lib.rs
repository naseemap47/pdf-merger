use std::sync::Mutex;

use tauri::State;

struct InitialFiles(Mutex<Vec<String>>);

#[tauri::command]
fn get_initial_files(state: State<'_, InitialFiles>) -> Vec<String> {
    state.0.lock().map(|g| g.clone()).unwrap_or_default()
}

#[tauri::command]
async fn read_pdf_bytes(path: String) -> Result<Vec<u8>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        std::fs::read(&path).map_err(|e| format!("Failed to read '{}': {}", path, e))
    })
    .await
    .map_err(|e| format!("Task failed: {}", e))?
}

#[tauri::command]
async fn merge_pdfs(files: Vec<String>, output_path: String) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || pdf_core::merge_pdfs(&files, &output_path))
        .await
        .map_err(|e| format!("Task failed: {}", e))?
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let raw_args: Vec<String> = std::env::args().skip(1).collect();
    let initial = pdf_core::filter_pdf_args(&raw_args);

    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .manage(InitialFiles(Mutex::new(initial)))
        .invoke_handler(tauri::generate_handler![
            get_initial_files,
            read_pdf_bytes,
            merge_pdfs
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}

