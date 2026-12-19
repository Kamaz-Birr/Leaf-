use serde::Serialize;
use std::fs::{self, OpenOptions};
use std::net::{SocketAddr, TcpStream};
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::sync::Mutex;
use std::time::Duration;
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

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let app = tauri::Builder::default()
        .manage(ManagedProcesses {
            llama: Mutex::new(None),
            orpheus: Mutex::new(None),
        })
        .invoke_handler(tauri::generate_handler![get_runtime_info])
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
