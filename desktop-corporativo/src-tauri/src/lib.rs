use serde::Serialize;
use std::fs;
use std::path::{Path, PathBuf};

#[derive(Serialize)]
struct ConfigLocalDetectada {
    encontrado: bool,
    url: Option<String>,
    anon_key: Option<String>,
    origen: Option<String>,
}

fn leer_env_archivo(path: &Path) -> Option<(Option<String>, Option<String>)> {
    let contenido = fs::read_to_string(path).ok()?;
    let mut url: Option<String> = None;
    let mut anon_key: Option<String> = None;

    for linea in contenido.lines() {
        let limpia = linea.trim();
        if limpia.is_empty() || limpia.starts_with('#') {
            continue;
        }
        if let Some((clave, valor)) = limpia.split_once('=') {
            let k = clave.trim();
            let v = valor.trim().trim_matches('"').trim_matches('\'').to_string();
            if v.is_empty() {
                continue;
            }
            if k == "VITE_SUPABASE_URL" {
                url = Some(v);
            } else if k == "VITE_SUPABASE_ANON_KEY" {
                anon_key = Some(v);
            }
        }
    }

    if url.is_some() || anon_key.is_some() {
        Some((url, anon_key))
    } else {
        None
    }
}

fn buscar_candidatos_env() -> Vec<PathBuf> {
    let mut raices: Vec<PathBuf> = Vec::new();
    if let Ok(cwd) = std::env::current_dir() {
        raices.push(cwd.clone());
        if let Some(p1) = cwd.parent() {
            raices.push(p1.to_path_buf());
            if let Some(p2) = p1.parent() {
                raices.push(p2.to_path_buf());
            }
        }
    }
    if let Ok(exe) = std::env::current_exe() {
        let mut cur = exe.parent().map(|p| p.to_path_buf());
        for _ in 0..5 {
            if let Some(dir) = cur {
                raices.push(dir.clone());
                cur = dir.parent().map(|p| p.to_path_buf());
            } else {
                break;
            }
        }
    }

    let mut candidatos: Vec<PathBuf> = Vec::new();
    for r in raices {
        candidatos.push(r.join("app").join(".env"));
        candidatos.push(r.join("app").join(".env.local"));
        candidatos.push(r.join(".env"));
    }
    candidatos
}

#[tauri::command]
fn detectar_config_local() -> ConfigLocalDetectada {
    for path in buscar_candidatos_env() {
        if path.exists() {
            if let Some((url, anon_key)) = leer_env_archivo(&path) {
                return ConfigLocalDetectada {
                    encontrado: true,
                    url,
                    anon_key,
                    origen: Some(path.display().to_string()),
                };
            }
        }
    }

    ConfigLocalDetectada {
        encontrado: false,
        url: None,
        anon_key: None,
        origen: None,
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_http::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .invoke_handler(tauri::generate_handler![detectar_config_local])
        .run(tauri::generate_context!())
        .expect("error al iniciar la consola corporativa de Pensión Señora Myriam");
}
