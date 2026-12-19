use std::fs;
use std::path::PathBuf;
use tauri::{AppHandle, Manager};

fn data_dir(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("Impossible de résoudre le dossier de données : {}", e))?;
    if !dir.exists() {
        fs::create_dir_all(&dir)
            .map_err(|e| format!("Impossible de créer le dossier de données : {}", e))?;
    }
    Ok(dir)
}

#[tauri::command]
fn load_database(app: AppHandle) -> Result<Option<String>, String> {
    let path = data_dir(&app)?.join("lmnp_studio_db.json");
    if !path.exists() {
        return Ok(None);
    }
    let content = fs::read_to_string(path)
        .map_err(|e| format!("Lecture impossible de la base locale : {}", e))?;
    Ok(Some(content))
}

#[tauri::command]
fn save_database(app: AppHandle, payload: String) -> Result<String, String> {
    let dir = data_dir(&app)?;
    let path = dir.join("lmnp_studio_db.json");
    fs::write(&path, &payload)
        .map_err(|e| format!("Écriture impossible de la base locale : {}", e))?;

    // Sauvegarde automatique horodatée (conservation réglementaire ≥ 6 ans)
    let backup_dir = dir.join("backups");
    if !backup_dir.exists() {
        let _ = fs::create_dir_all(&backup_dir);
    }
    let date_stamp = chrono::Local::now().format("%Y%m%d").to_string();
    let backup_path = backup_dir.join(format!("lmnp_backup_{}.json", date_stamp));
    let _ = fs::write(&backup_path, &payload);

    Ok(path.to_string_lossy().to_string())
}

#[tauri::command]
fn list_backups(app: AppHandle) -> Result<Vec<String>, String> {
    let backup_dir = data_dir(&app)?.join("backups");
    if !backup_dir.exists() {
        return Ok(vec![]);
    }
    let mut files: Vec<String> = fs::read_dir(backup_dir)
        .map_err(|e| e.to_string())?
        .filter_map(|entry| entry.ok())
        .map(|entry| entry.file_name().to_string_lossy().to_string())
        .filter(|name| name.ends_with(".json"))
        .collect();
    files.sort();
    files.reverse();
    Ok(files)
}

#[tauri::command]
fn export_text_file(app: AppHandle, filename: String, content: String) -> Result<String, String> {
    let export_dir = data_dir(&app)?.join("exports");
    if !export_dir.exists() {
        fs::create_dir_all(&export_dir)
            .map_err(|e| format!("Impossible de créer le dossier exports : {}", e))?;
    }
    let safe_name = filename.replace(['/', '\\'], "_");
    let path = export_dir.join(safe_name);
    fs::write(&path, content.as_bytes())
        .map_err(|e| format!("Écriture du fichier impossible : {}", e))?;
    Ok(path.to_string_lossy().to_string())
}

fn resolve_safe_relative_path(app: &AppHandle, relative_path: &str) -> Result<PathBuf, String> {
    let normalized = relative_path.replace('\\', "/");
    if normalized.starts_with('/') || normalized.contains("..") {
        return Err("Chemin de pièce justificative invalide.".to_string());
    }
    if !normalized.starts_with("justificatifs/") {
        return Err("Les pièces justificatives doivent résider dans justificatifs/.".to_string());
    }
    Ok(data_dir(app)?.join(normalized))
}

#[tauri::command]
fn save_attachment(app: AppHandle, relative_path: String, bytes: Vec<u8>) -> Result<String, String> {
    let target = resolve_safe_relative_path(&app, &relative_path)?;
    if let Some(parent) = target.parent() {
        fs::create_dir_all(parent)
            .map_err(|e| format!("Impossible de créer le dossier justificatifs : {}", e))?;
    }
    fs::write(&target, bytes)
        .map_err(|e| format!("Impossible d'enregistrer le justificatif : {}", e))?;
    Ok(relative_path)
}

#[tauri::command]
fn read_attachment(app: AppHandle, relative_path: String) -> Result<Vec<u8>, String> {
    let target = resolve_safe_relative_path(&app, &relative_path)?;
    if !target.exists() {
        return Err("Fichier justificatif introuvable sur le disque.".to_string());
    }
    fs::read(&target).map_err(|e| format!("Lecture impossible du justificatif : {}", e))
}

#[tauri::command]
fn delete_attachment(app: AppHandle, relative_path: String) -> Result<(), String> {
    let target = resolve_safe_relative_path(&app, &relative_path)?;
    if target.exists() {
        fs::remove_file(&target)
            .map_err(|e| format!("Suppression impossible du justificatif : {}", e))?;
    }
    Ok(())
}

fn collect_attachments_recursive(base: &PathBuf, current: &PathBuf, out: &mut Vec<String>) {
    if let Ok(entries) = fs::read_dir(current) {
        for entry in entries.flatten() {
            let path = entry.path();
            if path.is_dir() {
                collect_attachments_recursive(base, &path, out);
            } else if path.is_file() {
                if let Ok(rel) = path.strip_prefix(base) {
                    out.push(rel.to_string_lossy().replace('\\', "/"));
                }
            }
        }
    }
}

#[tauri::command]
fn list_attachments(app: AppHandle) -> Result<Vec<String>, String> {
    let base = data_dir(&app)?;
    let root = base.join("justificatifs");
    if !root.exists() {
        return Ok(vec![]);
    }
    let mut files = Vec::new();
    collect_attachments_recursive(&base, &root, &mut files);
    files.sort();
    Ok(files)
}

#[tauri::command]
fn open_attachment_system(app: AppHandle, relative_path: String) -> Result<(), String> {
    let target = resolve_safe_relative_path(&app, &relative_path)?;
    if !target.exists() {
        return Err("Fichier justificatif introuvable sur le disque.".to_string());
    }
    #[cfg(target_os = "windows")]
    {
        std::process::Command::new("cmd")
            .args(["/C", "start", "", &target.to_string_lossy()])
            .spawn()
            .map_err(|e| format!("Impossible d'ouvrir le fichier : {}", e))?;
    }
    #[cfg(target_os = "macos")]
    {
        std::process::Command::new("open")
            .arg(&target)
            .spawn()
            .map_err(|e| format!("Impossible d'ouvrir le fichier : {}", e))?;
    }
    #[cfg(target_os = "linux")]
    {
        std::process::Command::new("xdg-open")
            .arg(&target)
            .spawn()
            .map_err(|e| format!("Impossible d'ouvrir le fichier : {}", e))?;
    }
    Ok(())
}

fn is_allowed_github_url(url: &str) -> bool {
    let trimmed = url.trim();
    if trimmed.is_empty()
        || trimmed.chars().any(|c| {
            c.is_whitespace()
                || c.is_control()
                || matches!(c, '"' | '\'' | '`' | ';' | '&' | '|' | '<' | '>')
        })
    {
        return false;
    }
    trimmed.starts_with("https://github.com/")
        || trimmed.starts_with("https://objects.githubusercontent.com/")
        || trimmed.starts_with("https://release-assets.githubusercontent.com/")
}

#[tauri::command]
fn open_external_url(url: String) -> Result<(), String> {
    if !is_allowed_github_url(&url) {
        return Err("URL externe non autorisée (seuls les liens HTTPS GitHub sont acceptés).".to_string());
    }
    #[cfg(target_os = "windows")]
    {
        // rundll32 évite toute interprétation de métacaractères shell par cmd.exe
        std::process::Command::new("rundll32")
            .args(["url.dll,FileProtocolHandler", url.trim()])
            .spawn()
            .map_err(|e| format!("Impossible d'ouvrir le lien GitHub : {}", e))?;
    }
    #[cfg(target_os = "macos")]
    {
        std::process::Command::new("open")
            .arg(url.trim())
            .spawn()
            .map_err(|e| format!("Impossible d'ouvrir le lien GitHub : {}", e))?;
    }
    #[cfg(target_os = "linux")]
    {
        std::process::Command::new("xdg-open")
            .arg(url.trim())
            .spawn()
            .map_err(|e| format!("Impossible d'ouvrir le lien GitHub : {}", e))?;
    }
    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder = tauri::Builder::default()
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_process::init());

    #[cfg(desktop)]
    let builder = builder.plugin(tauri_plugin_updater::Builder::new().build());

    builder
        .invoke_handler(tauri::generate_handler![
            load_database,
            save_database,
            list_backups,
            export_text_file,
            save_attachment,
            read_attachment,
            delete_attachment,
            list_attachments,
            open_attachment_system,
            open_external_url
        ])
        .run(tauri::generate_context!())
        .expect("Erreur au démarrage de LMNP Studio");
}
