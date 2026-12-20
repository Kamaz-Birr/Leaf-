use serde::Serialize;
use std::collections::HashSet;
use std::fs::{self, OpenOptions};
use std::net::{SocketAddr, TcpStream};
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::sync::Mutex;
use std::time::{Duration, UNIX_EPOCH};
use tauri::{Manager, RunEvent};

#[cfg(target_os = "windows")]
use std::os::windows::process::CommandExt;

#[cfg(target_os = "windows")]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

const LLAMA_PORT: u16 = 8080;
const ORPHEUS_PORT: u16 = 8005;

struct ManagedProcesses {
    llama: Mutex<Option<Child>>,
    orpheus: Mutex<Option<Child>>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct RuntimeInfo {
    data_dir: String,
    log_dir: String,
    project_root: Option<String>,
    llama_installed: bool,
    gguf_installed: bool,
    python_found: bool,
}

fn port_is_open(port: u16) -> bool {
    let addr = SocketAddr::from(([127, 0, 0, 1], port));
    TcpStream::connect_timeout(&addr, Duration::from_millis(250)).is_ok()
}

fn resolve_data_dir() -> PathBuf {
    if let Ok(custom) = std::env::var("LEAF_DATA_DIR") {
        let trimmed = custom.trim();
        if !trimmed.is_empty() {
            return PathBuf::from(trimmed);
        }
    }

    #[cfg(target_os = "windows")]
    {
        let f_drive = Path::new(r"F:\");
        if f_drive.exists() {
            return PathBuf::from(r"F:\Leaf");
        }
        if let Ok(local_app_data) = std::env::var("LOCALAPPDATA") {
            return PathBuf::from(local_app_data).join("Leaf");
        }
        return PathBuf::from(r"C:\Leaf");
    }

    #[cfg(not(target_os = "windows"))]
    {
        if let Ok(home) = std::env::var("HOME") {
            return PathBuf::from(home).join("Leaf");
        }
        PathBuf::from("./leaf-data")
    }
}

fn find_project_root() -> Option<PathBuf> {
    if let Ok(explicit) = std::env::var("LEAF_PROJECT_ROOT") {
        let candidate = PathBuf::from(explicit.trim());
        if candidate.join("desktop").join("orpheus_server.py").exists() {
            return Some(candidate);
        }
    }

    let mut roots: Vec<PathBuf> = Vec::new();
    if let Ok(cwd) = std::env::current_dir() {
        roots.push(cwd);
    }
    if let Ok(exe) = std::env::current_exe() {
        if let Some(dir) = exe.parent() {
            roots.push(dir.to_path_buf());
        }
    }

    for start in roots {
        let mut cursor = Some(start.as_path());
        for _ in 0..8 {
            if let Some(dir) = cursor {
                if dir.join("desktop").join("orpheus_server.py").exists() {
                    return Some(dir.to_path_buf());
                }
                cursor = dir.parent();
            } else {
                break;
            }
        }
    }
    None
}

fn llama_binary_path(data_dir: &Path) -> PathBuf {
    #[cfg(target_os = "windows")]
    {
        data_dir.join("llama_cpp").join("llama-server.exe")
    }
    #[cfg(not(target_os = "windows"))]
    {
        data_dir.join("llama_cpp").join("llama-server")
    }
}

fn gguf_model_path(data_dir: &Path) -> PathBuf {
    data_dir.join("models").join("Orpheus-3b-FT-Q8_0.gguf")
}

fn resolve_python_bin(project_root: &Path) -> Option<PathBuf> {
    #[cfg(target_os = "windows")]
    let venv_py = project_root
        .join("desktop")
        .join(".venv")
        .join("Scripts")
        .join("python.exe");

    #[cfg(not(target_os = "windows"))]
    let venv_py = project_root
        .join("desktop")
        .join(".venv")
        .join("bin")
        .join("python");

    if venv_py.exists() {
        return Some(venv_py);
    }

    #[cfg(target_os = "windows")]
    let fallback = PathBuf::from("python");
    #[cfg(not(target_os = "windows"))]
    let fallback = PathBuf::from("python3");

    Some(fallback)
}

fn open_log_stdio(log_path: &Path) -> (Stdio, Stdio) {
    if let Ok(file) = OpenOptions::new().create(true).append(true).open(log_path) {
        if let Ok(err_file) = file.try_clone() {
            return (Stdio::from(file), Stdio::from(err_file));
        }
        return (Stdio::from(file), Stdio::null());
    }
    (Stdio::null(), Stdio::null())
}

fn hide_console_if_windows(cmd: &mut Command) {
    #[cfg(target_os = "windows")]
    {
        cmd.creation_flags(CREATE_NO_WINDOW);
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = cmd;
    }
}

fn spawn_local_services(state: &ManagedProcesses) {
    let data_dir = resolve_data_dir();
    let log_dir = data_dir.join("logs");
    let hf_cache = data_dir.join("hf_cache");
    let _ = fs::create_dir_all(&log_dir);
    let _ = fs::create_dir_all(&hf_cache);

    let llama_exe = llama_binary_path(&data_dir);
    let gguf_model = gguf_model_path(&data_dir);
    let has_llama = llama_exe.exists() && gguf_model.exists();

    if has_llama && !port_is_open(LLAMA_PORT) {
        let log_path = log_dir.join("llama-server.log");
        let (stdout, stderr) = open_log_stdio(&log_path);
        let mut cmd = Command::new(&llama_exe);
        cmd.args([
            "-m",
            &gguf_model.to_string_lossy(),
            "--host",
            "127.0.0.1",
            "--port",
            &LLAMA_PORT.to_string(),
            "-ngl",
            "99",
            "-c",
            "4096",
            "-np",
            "1",
        ])
        .stdout(stdout)
        .stderr(stderr);
        hide_console_if_windows(&mut cmd);

        if let Ok(child) = cmd.spawn() {
            if let Ok(mut guard) = state.llama.lock() {
                *guard = Some(child);
            }
        }
    }

    if !port_is_open(ORPHEUS_PORT) {
        if let Some(project_root) = find_project_root() {
            if let Some(python_bin) = resolve_python_bin(&project_root) {
                let log_path = log_dir.join("orpheus-server.log");
                let (stdout, stderr) = open_log_stdio(&log_path);
                let mut cmd = Command::new(&python_bin);
                cmd.current_dir(&project_root)
                    .args([
                        "-m",
                        "uvicorn",
                        "desktop.orpheus_server:app",
                        "--host",
                        "127.0.0.1",
                        "--port",
                        &ORPHEUS_PORT.to_string(),
                    ])
                    .env(
                        "HF_HOME",
                        std::env::var("HF_HOME")
                            .unwrap_or_else(|_| hf_cache.to_string_lossy().into_owned()),
                    )
                    .env(
                        "LLAMA_SERVER_URL",
                        std::env::var("LLAMA_SERVER_URL")
                            .unwrap_or_else(|_| format!("http://127.0.0.1:{}", LLAMA_PORT)),
                    )
                    .env(
                        "ORPHEUS_BACKEND",
                        if has_llama { "llamacpp" } else { "auto" },
                    )
                    .stdout(stdout)
                    .stderr(stderr);
                hide_console_if_windows(&mut cmd);

                if let Ok(child) = cmd.spawn() {
                    if let Ok(mut guard) = state.orpheus.lock() {
                        *guard = Some(child);
                    }
                }
            }
        }
    }
}

fn stop_child(slot: &Mutex<Option<Child>>) {
    if let Ok(mut guard) = slot.lock() {
        if let Some(mut child) = guard.take() {
            let _ = child.kill();
            let _ = child.wait();
        }
    }
}

#[tauri::command]
fn get_runtime_info() -> RuntimeInfo {
    let data_dir = resolve_data_dir();
    let project_root = find_project_root();
    let llama_installed = llama_binary_path(&data_dir).exists();
    let gguf_installed = gguf_model_path(&data_dir).exists();
    let python_found = project_root
        .as_ref()
        .and_then(|root| resolve_python_bin(root))
        .is_some();

    RuntimeInfo {
        data_dir: data_dir.to_string_lossy().into_owned(),
        log_dir: data_dir.join("logs").to_string_lossy().into_owned(),
        project_root: project_root.map(|p| p.to_string_lossy().into_owned()),
        llama_installed,
        gguf_installed,
        python_found,
    }
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct ScannedBookEntry {
    path: String,
    file_name: String,
    extension: String,
    size_bytes: u64,
    modified_ms: u64,
    folder_root: String,
}

fn is_supported_ebook_ext(ext: &str) -> bool {
    matches!(ext, "pdf" | "epub" | "mobi" | "azw" | "azw3" | "djvu" | "djv")
}

fn walk_folder_for_books(
    dir: &Path,
    folder_root: &str,
    depth: usize,
    seen: &mut HashSet<String>,
    out: &mut Vec<ScannedBookEntry>,
) {
    const MAX_DEPTH: usize = 6;
    const MAX_FILES: usize = 10000;
    if depth > MAX_DEPTH || out.len() >= MAX_FILES {
        return;
    }

    let entries = match fs::read_dir(dir) {
        Ok(e) => e,
        Err(_) => return,
    };

    for entry in entries.flatten() {
        if out.len() >= MAX_FILES {
            break;
        }
        let path = entry.path();
        let file_name = entry.file_name().to_string_lossy().into_owned();
        if file_name.starts_with('.') {
            continue;
        }
        let file_type = match entry.file_type() {
            Ok(ft) => ft,
            Err(_) => continue,
        };
        if file_type.is_dir() {
            walk_folder_for_books(&path, folder_root, depth + 1, seen, out);
        } else if file_type.is_file() {
            let ext = path
                .extension()
                .and_then(|s| s.to_str())
                .map(|s| s.to_ascii_lowercase())
                .unwrap_or_default();
            if !is_supported_ebook_ext(&ext) {
                continue;
            }
            let path_str = path.to_string_lossy().into_owned();
            let dedup_key = path_str.to_ascii_lowercase();
            if !seen.insert(dedup_key) {
                continue;
            }
            let meta = match entry.metadata() {
                Ok(m) => m,
                Err(_) => continue,
            };
            let modified_ms = meta
                .modified()
                .ok()
                .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
                .map(|d| d.as_millis() as u64)
                .unwrap_or(0);

            out.push(ScannedBookEntry {
                path: path_str,
                file_name,
                extension: ext,
                size_bytes: meta.len(),
                modified_ms,
                folder_root: folder_root.to_string(),
            });
        }
    }
}

#[tauri::command]
fn pick_library_folder() -> Option<String> {
    #[cfg(target_os = "windows")]
    {
        let script = concat!(
            "Add-Type -AssemblyName System.Windows.Forms; ",
            "$f = New-Object System.Windows.Forms.FolderBrowserDialog; ",
            "$f.Description = 'Select a folder containing your ebooks'; ",
            "$f.ShowNewFolderButton = $false; ",
            "if ($f.ShowDialog() -eq [System.Windows.Forms.DialogResult]::OK) { ",
            "  [Console]::OutputEncoding = [System.Text.Encoding]::UTF8; ",
            "  Write-Output $f.SelectedPath ",
            "}"
        );
        let mut cmd = Command::new("powershell");
        cmd.args(["-NoProfile", "-NonInteractive", "-STA", "-Command", script]);
        hide_console_if_windows(&mut cmd);
        let output = cmd.output().ok()?;
        let selected = String::from_utf8_lossy(&output.stdout).trim().to_string();
        if selected.is_empty() {
            None
        } else {
            Some(selected)
        }
    }

    #[cfg(target_os = "macos")]
    {
        let output = Command::new("osascript")
            .args([
                "-e",
                "POSIX path of (choose folder with prompt \"Select a folder containing your ebooks\")",
            ])
            .output()
            .ok()?;
        if !output.status.success() {
            return None;
        }
        let selected = String::from_utf8_lossy(&output.stdout)
            .trim()
            .trim_end_matches('/')
            .to_string();
        if selected.is_empty() {
            None
        } else {
            Some(selected)
        }
    }

    #[cfg(all(not(target_os = "windows"), not(target_os = "macos")))]
    {
        let output = Command::new("zenity")
            .args(["--file-selection", "--directory", "--title=Select ebook folder"])
            .output()
            .ok()?;
        if !output.status.success() {
            return None;
        }
        let selected = String::from_utf8_lossy(&output.stdout).trim().to_string();
        if selected.is_empty() {
            None
        } else {
            Some(selected)
        }
    }
}

#[tauri::command]
fn scan_library_folders(folders: Vec<String>) -> Vec<ScannedBookEntry> {
    let mut results = Vec::new();
    let mut seen = HashSet::new();
    for raw_folder in folders {
        let trimmed = raw_folder.trim();
        if trimmed.is_empty() {
            continue;
        }
        let path = Path::new(trimmed);
        if path.is_dir() {
            walk_folder_for_books(path, trimmed, 0, &mut seen, &mut results);
        }
    }
    results
}

#[tauri::command]
fn read_library_file(
    path: String,
    allowed_roots: Vec<String>,
) -> Result<tauri::ipc::Response, String> {
    let target = PathBuf::from(path.trim());
    let ext = target
        .extension()
        .and_then(|s| s.to_str())
        .map(|s| s.to_ascii_lowercase())
        .unwrap_or_default();
    if !is_supported_ebook_ext(&ext) {
        return Err("Unsupported ebook file extension.".to_string());
    }

    let canonical_target =
        fs::canonicalize(&target).map_err(|_| "Could not locate that file on disk.".to_string())?;

    let is_allowed = allowed_roots.iter().any(|root| {
        let root_path = Path::new(root.trim());
        fs::canonicalize(root_path)
            .map(|canon_root| canonical_target.starts_with(&canon_root))
            .unwrap_or(false)
    });

    if !is_allowed {
        return Err("That file is outside your configured library folders.".to_string());
    }

    let bytes =
        fs::read(&canonical_target).map_err(|_| "Failed to read ebook file from disk.".to_string())?;
    Ok(tauri::ipc::Response::new(bytes))
}

fn cache_root_dir() -> PathBuf {
    resolve_data_dir().join("cache")
}

fn covers_cache_dir() -> PathBuf {
    cache_root_dir().join("covers")
}

/// Deterministic 64-bit FNV-1a hex hash so book IDs map safely to flat filenames
/// with zero risk of path traversal across OSes or Rust upgrades.
fn hash_book_id_hex(book_id: &str) -> String {
    let mut hash: u64 = 0xcbf2_9ce4_8422_2325;
    for byte in book_id.as_bytes() {
        hash ^= u64::from(*byte);
        hash = hash.wrapping_mul(0x0100_0000_01b3);
    }
    format!("{hash:016x}")
}

fn write_atomic_bytes(target: &Path, bytes: &[u8]) -> Result<(), String> {
    if let Some(parent) = target.parent() {
        fs::create_dir_all(parent).map_err(|_| "Could not create cache directory.".to_string())?;
    }
    let tmp_name = format!(
        "{}.tmp",
        target
            .file_name()
            .and_then(|n| n.to_str())
            .unwrap_or("cache")
    );
    let tmp_path = target.with_file_name(tmp_name);
    fs::write(&tmp_path, bytes).map_err(|_| "Could not write cache file.".to_string())?;
    fs::rename(&tmp_path, target).map_err(|_| {
        let _ = fs::remove_file(&tmp_path);
        "Could not finalize cache file.".to_string()
    })
}

#[tauri::command]
fn load_library_cache() -> Result<Option<String>, String> {
    let index_path = cache_root_dir().join("library_index.json");
    if !index_path.exists() {
        return Ok(None);
    }
    let meta = fs::metadata(&index_path).map_err(|_| "Could not inspect library cache.".to_string())?;
    if meta.len() > 50_000_000 {
        return Err("Library cache exceeds size limit.".to_string());
    }
    let content = fs::read_to_string(&index_path).map_err(|_| "Could not read library cache.".to_string())?;
    Ok(Some(content))
}

#[tauri::command]
fn save_library_cache(json: String) -> Result<(), String> {
    if json.len() > 50_000_000 {
        return Err("Library cache exceeds size limit.".to_string());
    }
    let index_path = cache_root_dir().join("library_index.json");
    write_atomic_bytes(&index_path, json.as_bytes())
}

#[tauri::command]
fn save_cover_cache(book_id: String, data_url: String) -> Result<(), String> {
    let trimmed = data_url.trim();
    if !trimmed.starts_with("data:image/") || trimmed.len() > 2_500_000 {
        return Err("Invalid or oversized cover image data.".to_string());
    }
    let file_path = covers_cache_dir().join(format!("{}.cover", hash_book_id_hex(&book_id)));
    write_atomic_bytes(&file_path, trimmed.as_bytes())
}

#[tauri::command]
fn load_cover_cache(book_id: String) -> Result<Option<String>, String> {
    let file_path = covers_cache_dir().join(format!("{}.cover", hash_book_id_hex(&book_id)));
    if !file_path.exists() {
        return Ok(None);
    }
    let content = fs::read_to_string(&file_path).map_err(|_| "Could not read cached cover.".to_string())?;
    if !content.starts_with("data:image/") {
        return Ok(None);
    }
    Ok(Some(content))
}

#[tauri::command]
fn delete_cover_cache(book_id: String) -> Result<(), String> {
    let file_path = covers_cache_dir().join(format!("{}.cover", hash_book_id_hex(&book_id)));
    if file_path.exists() {
        let _ = fs::remove_file(&file_path);
    }
    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let app = tauri::Builder::default()
        .manage(ManagedProcesses {
            llama: Mutex::new(None),
            orpheus: Mutex::new(None),
        })
        .invoke_handler(tauri::generate_handler![
            get_runtime_info,
            pick_library_folder,
            scan_library_folders,
            read_library_file,
            load_library_cache,
            save_library_cache,
            save_cover_cache,
            load_cover_cache,
            delete_cover_cache
        ])
        .setup(|app| {
            let state = app.state::<ManagedProcesses>();
            spawn_local_services(&state);
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("error while building Leaf desktop application");

    app.run(|app_handle, event| {
        if matches!(event, RunEvent::Exit) {
            let state = app_handle.state::<ManagedProcesses>();
            stop_child(&state.orpheus);
            stop_child(&state.llama);
        }
    });
}
