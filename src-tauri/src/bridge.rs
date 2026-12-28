use serde_json::{json, Value};
use std::{
    collections::HashMap,
    io::{self, Write},
    path::PathBuf,
    process::Stdio,
    sync::{
        atomic::{AtomicU64, Ordering},
        Arc, Mutex,
    },
    time::{Duration, Instant},
};
use tauri::{AppHandle, Emitter, Manager, State};
use tokio::{
    io::{AsyncBufReadExt, AsyncReadExt, AsyncWriteExt, BufReader},
    process::{Child, ChildStderr, Command},
    sync::{mpsc, oneshot, watch},
    time::{sleep, timeout},
};

const DOWN: &str = "Sidecar unavailable";
type Reply = oneshot::Sender<Value>;
type Queue = mpsc::Sender<Value>;

#[derive(Default)]
struct Connection {
    tx: Option<Queue>,
    pending: HashMap<String, Reply>,
    login: Option<Reply>,
}

#[derive(Default, Clone)]
pub struct Bridge(Arc<Mutex<Connection>>);

#[derive(Debug, PartialEq)]
enum Route {
    Host,
    Response,
    Event,
    Drop,
}

// A malformed host frame is never reinterpreted as a public response or event.
fn route(v: &Value) -> Route {
    if v.get("hostId").is_some() || v.get("host").is_some() {
        if v["hostId"].is_string() && v["host"].is_string() {
            Route::Host
        } else {
            Route::Drop
        }
    } else if v.get("shell").is_some() {
        Route::Drop
    } else if v["id"].is_string() && (v.get("result").is_some() ^ v.get("error").is_some()) {
        Route::Response
    } else if v["event"].is_string() && v.get("data").is_some() {
        Route::Event
    } else {
        Route::Drop
    }
}

fn validate(frame: &Value) -> Result<&str, &'static str> {
    let id = frame["id"].as_str().unwrap_or_default();
    let method = frame["method"].as_str().unwrap_or_default();
    if frame.as_object().map(|o| o.len()) != Some(3)
        || id.is_empty()
        || id.len() > 256
        || !frame["params"].is_object()
        || !method.contains('.')
        || method.len() > 128
        || method.starts_with("shell.")
        || method.starts_with("secrets.")
        || !method
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b == b'.')
    {
        return Err("Invalid RPC request");
    }
    Ok(id)
}

impl Bridge {
    pub fn submit_login(&self, cookie: String) -> Result<oneshot::Receiver<Value>, &'static str> {
        let mut conn = self.0.lock().unwrap();
        // A late result must never validate a different sign-in attempt.
        if conn.login.is_some() {
            return Err("Sign-in already pending");
        }
        let (tx, rx) = oneshot::channel();
        conn.tx
            .as_ref()
            .ok_or(DOWN)?
            .try_send(json!({"shell":"shell.loginCookies","data":{"cookie":cookie}}))
            .map_err(|_| DOWN)?;
        conn.login = Some(tx);
        Ok(rx)
    }

    fn login_result(&self, result: &Value) {
        if let Some(tx) = self.0.lock().unwrap().login.take() {
            let _ = tx.send(json!({"ok":result["ok"],"code":result["code"]}));
        }
    }

    pub fn send(&self, v: Value) -> Result<(), &'static str> {
        self.0
            .lock()
            .unwrap()
            .tx
            .as_ref()
            .ok_or(DOWN)?
            .try_send(v)
            .map_err(|_| DOWN)
    }

    // Replace client ids: windows and reloads can independently produce the same id.
    async fn request(&self, mut frame: Value) -> Result<Value, &'static str> {
        static NEXT: AtomicU64 = AtomicU64::new(1);
        let id = validate(&frame)?.to_owned();
        let wire = NEXT.fetch_add(1, Ordering::Relaxed).to_string();
        frame["id"] = json!(wire);
        let (tx, rx) = oneshot::channel();
        {
            let mut conn = self.0.lock().unwrap();
            if conn.pending.len() >= 512 {
                return Err("Too many pending requests");
            }
            conn.tx
                .as_ref()
                .ok_or(DOWN)?
                .try_send(frame)
                .map_err(|_| DOWN)?;
            conn.pending.insert(wire.clone(), tx);
        }
        let mut response = match timeout(Duration::from_secs(300), rx).await {
            Ok(result) => result.map_err(|_| DOWN)?,
            Err(_) => {
                self.0.lock().unwrap().pending.remove(&wire);
                return Err("Sidecar timed out");
            }
        };
        response["id"] = json!(id);
        Ok(response)
    }

    fn resolve(&self, v: Value) {
        if let Some(reply) = self
            .0
            .lock()
            .unwrap()
            .pending
            .remove(v["id"].as_str().unwrap_or_default())
        {
            let _ = reply.send(v);
        }
    }
}

fn allows_rpc(label: &str, method: &str) -> bool {
    match label {
        "main" => true,
        // The shared store reopens its own snapshots after a sidecar restart.
        "quick-entry" => matches!(
            method,
            "app.bootstrap" | "sessions.create" | "sessions.send" | "sessions.open"
        ),
        _ => false,
    }
}

#[tauri::command]
pub async fn rpc_call(
    webview: tauri::Webview,
    bridge: State<'_, Bridge>,
    frame: Value,
) -> Result<Value, &'static str> {
    if !allows_rpc(
        webview.label(),
        frame["method"].as_str().unwrap_or_default(),
    ) {
        return Err("Request not available in this window");
    }
    #[cfg(debug_assertions)]
    let handshake = matches!(
        frame["method"].as_str(),
        Some("app.hello" | "app.bootstrap")
    );
    let reply = bridge.request(frame).await?;
    #[cfg(debug_assertions)]
    if handshake && reply.get("result").is_some() {
        eprintln!("[pcd] webview RPC handshake OK");
    }
    Ok(reply)
}

fn broadcast(app: &AppHandle, event: &str, payload: Value) {
    for label in ["main", "quick-entry"] {
        let _ = app.emit_to(label, event, &payload);
    }
}

fn spawn_node(app: &AppHandle) -> io::Result<Child> {
    let (node, script) = if cfg!(dev) {
        (
            PathBuf::from("node"),
            PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../packages/sidecar/dist/sidecar.cjs"),
        )
    } else {
        let node = std::env::current_exe()?.with_file_name(if cfg!(windows) {
            "pcd-node.exe"
        } else {
            "pcd-node"
        });
        (
            node,
            app.path()
                .resource_dir()
                .map_err(io::Error::other)?
                .join("sidecar/sidecar.cjs"),
        )
    };
    let mut cmd = Command::new(node);
    #[cfg(windows)]
    cmd.creation_flags(0x08000000); // CREATE_NO_WINDOW
    cmd.arg(script)
        .env_remove("NODE_OPTIONS")
        .env_remove("NODE_PATH")
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .kill_on_drop(true)
        .spawn()
}

async fn log_stderr(mut pipe: ChildStderr, dir: Option<PathBuf>) {
    let mut buf = [0; 8192];
    while let Ok(n) = pipe.read(&mut buf).await {
        if n == 0 {
            break;
        }
        if let Some(dir) = &dir {
            let path = dir.join("sidecar.log");
            let _ = std::fs::create_dir_all(dir);
            if path.metadata().is_ok_and(|m| m.len() >= 2_097_152) {
                let _ = std::fs::rename(&path, dir.join("sidecar.log.1"));
            }
            let mut file = std::fs::OpenOptions::new();
            #[cfg(unix)]
            {
                use std::os::unix::fs::OpenOptionsExt;
                file.mode(0o600);
            }
            if let Ok(mut out) = file.create(true).append(true).open(path) {
                let _ = out.write_all(&buf[..n]);
            }
        }
    }
}

async fn serve(
    app: &AppHandle,
    bridge: &Bridge,
    mut child: Child,
    stop: &mut watch::Receiver<bool>,
) {
    let mut stdin = child.stdin.take().unwrap();
    let mut lines = BufReader::new(child.stdout.take().unwrap()).lines();
    let log_dir = app.path().app_log_dir().ok();
    tokio::spawn(log_stderr(child.stderr.take().unwrap(), log_dir));
    let (tx, mut rx) = mpsc::channel::<Value>(128);
    bridge.0.lock().unwrap().tx = Some(tx.clone());
    let writer = tokio::spawn(async move {
        while let Some(v) = rx.recv().await {
            let mut bytes = serde_json::to_vec(&v).unwrap();
            bytes.push(b'\n');
            if stdin.write_all(&bytes).await.is_err() || v["shell"] == "shell.shutdown" {
                break;
            }
        }
    });
    let probe = bridge.clone();
    let handle = app.clone();
    tokio::spawn(async move {
        let frame = json!({"id":"startup","method":"app.hello","params":{
            "clientVersion":handle.package_info().version.to_string(),"protocolVersion":1
        }});
        if let Ok(v) = probe.request(frame).await {
            if v["result"]["protocolVersion"] == 1 {
                eprintln!(
                    "[pcd] app.hello OK protocol=1 node={}",
                    v["result"]["nodeVersion"]
                );
                broadcast(&handle, "pcd://sidecar", json!("ready"));
                #[cfg(debug_assertions)]
                if let Some(mode) = std::env::var_os("PCD_SMOKE_TEST") {
                    if mode == "quick" {
                        sleep(Duration::from_secs(1)).await;
                        crate::desktop::show_quick_entry(handle.clone());
                        sleep(Duration::from_secs(3)).await;
                        let Some(window) = handle.get_webview_window("quick-entry") else {
                            return handle.exit(1);
                        };
                        let size = window
                            .inner_size()
                            .ok()
                            .zip(window.scale_factor().ok())
                            .map(|(size, scale)| size.to_logical::<u32>(scale));
                        let focused = window.is_focused().unwrap_or_default();
                        crate::desktop::focus(&handle, None);
                        sleep(Duration::from_millis(500)).await;
                        let hidden = matches!(window.is_visible(), Ok(false));
                        eprintln!("[pcd] Quick Entry size={size:?} focused={focused} hidden-on-blur={hidden}");
                        // Native frame rounding can add a logical point on Retina displays.
                        let passed = size
                            .is_some_and(|s| s.width == 680 && s.height.abs_diff(180) <= 1)
                            && focused
                            && hidden;
                        return handle.exit(i32::from(!passed));
                    }
                    sleep(Duration::from_secs(3)).await;
                    handle.exit(0);
                }
            }
        }
    });
    loop {
        tokio::select! {
            _ = stop.changed() => {
                let _ = tx.try_send(json!({"shell":"shell.shutdown","data":{}}));
                let _ = timeout(Duration::from_millis(900), child.wait()).await;
                break;
            },
            _ = child.wait() => break,
            line = lines.next_line() => {
                let Ok(Some(line)) = line else {break};
                let Ok(v) = serde_json::from_str::<Value>(&line) else { continue };
                match route(&v) {
                    Route::Host => {
                        let app = app.clone();
                        // Reply on this generation only, never to a replacement process.
                        let tx = tx.clone();
                        tokio::task::spawn_blocking(move || {
                            let _ = tx.blocking_send(crate::host::answer(app, v));
                        });
                    }
                    Route::Response => bridge.resolve(v),
                    Route::Event => {
                        if v["event"] == "accounts.loginResult" {
                            bridge.login_result(&v["data"]);
                        }
                        broadcast(app, "pcd://frame", json!({"event":v["event"],"data":v["data"]}));
                    }
                    Route::Drop => {}
                }
            }
        }
    }
    *bridge.0.lock().unwrap() = Connection::default();
    writer.abort();
    let _ = child.kill().await;
}

pub struct Supervisor {
    stop: watch::Sender<bool>,
    done: Mutex<std::sync::mpsc::Receiver<()>>,
}
impl Supervisor {
    pub fn shutdown(&self) {
        let _ = self.stop.send(true);
        let _ = self
            .done
            .lock()
            .unwrap()
            .recv_timeout(Duration::from_secs(2));
    }
}

pub fn start(app: &AppHandle) {
    let (stop, mut stopped) = watch::channel(false);
    let (finished, done) = std::sync::mpsc::channel();
    app.manage(Supervisor {
        stop,
        done: Mutex::new(done),
    });
    let bridge = Bridge::default();
    app.manage(bridge.clone());
    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        let mut delay = 1;
        while !*stopped.borrow() {
            broadcast(&app, "pcd://sidecar", json!("starting"));
            let started = Instant::now();
            match spawn_node(&app) {
                Ok(child) => serve(&app, &bridge, child, &mut stopped).await,
                Err(e) => eprintln!("[pcd] Node launch failed: {}", e.kind()),
            }
            if *stopped.borrow() {
                break;
            }
            broadcast(&app, "pcd://sidecar", json!("down"));
            if started.elapsed().as_secs() >= 60 {
                delay = 1;
            }
            tokio::select! { _ = stopped.changed() => break, _ = sleep(Duration::from_secs(delay)) => {} }
            delay = (delay * 2).min(30);
        }
        let _ = finished.send(());
    });
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn rpc_scope_follows_the_native_label() {
        for method in [
            "app.bootstrap",
            "sessions.create",
            "sessions.open",
            "sessions.send",
        ] {
            assert!(allows_rpc("quick-entry", method));
            assert!(!allows_rpc("login", method));
        }
        for method in [
            "settings.update",
            "accounts.list",
            "fs.write",
            "sessions.respond",
            "trust.set",
        ] {
            assert!(allows_rpc("main", method));
            assert!(!allows_rpc("quick-entry", method));
            assert!(!allows_rpc("login", method));
            assert!(!allows_rpc("other", method));
        }
    }

    #[test]
    fn deny_privileged_or_ambiguous_input() {
        let request = json!({"id":"c1","method":"app.hello","params":{}});
        assert_eq!(validate(&request), Ok("c1"));
        for key in ["hostId", "shell", "host", "event", "result", "error"] {
            let mut v = request.clone();
            v[key] = json!("x");
            assert!(validate(&v).is_err());
        }
        for method in ["shell.loginCookies", "secrets.get", "bad\nrequest"] {
            assert!(validate(&json!({"id":"x","method":method,"params":{}})).is_err());
        }
    }
    #[test]
    fn host_always_private() {
        assert_eq!(
            route(&json!({"hostId":"h","host":"secrets.get","event":"public","data":{}})),
            Route::Host
        );
        assert_eq!(
            route(&json!({"hostId":null,"id":"c","result":1})),
            Route::Drop
        );
        assert_eq!(route(&json!({"event":"app.ready","data":{}})), Route::Event);
        assert_eq!(route(&json!({"id":"c","error":{}})), Route::Response);
    }
    #[tokio::test(flavor = "current_thread")]
    async fn login_is_private_and_requires_acknowledgement() {
        let bridge = Bridge::default();
        let (tx, mut rx) = mpsc::channel(2);
        bridge.0.lock().unwrap().tx = Some(tx);
        let mut ack = bridge.submit_login("synthetic".into()).unwrap();
        assert!(bridge.submit_login("second".into()).is_err());
        assert_eq!(rx.recv().await.unwrap()["shell"], "shell.loginCookies");
        assert!(ack.try_recv().is_err());
        bridge.login_result(&json!({"ok":false,"code":"keychain_unavailable","message":"private"}));
        assert_eq!(
            ack.await.unwrap(),
            json!({"ok":false,"code":"keychain_unavailable"})
        );
    }

    #[tokio::test(flavor = "current_thread")]
    async fn concurrent_windows_reusing_one_id() {
        let bridge = Bridge::default();
        let (tx, mut rx) = mpsc::channel(4);
        let frame = json!({"id":"same","method":"settings.get","params":{}});
        assert_eq!(bridge.request(frame.clone()).await, Err(DOWN));
        bridge.0.lock().unwrap().tx = Some(tx);
        let respond = async {
            let a = rx.recv().await.unwrap();
            let b = rx.recv().await.unwrap();
            assert_ne!(a["id"], b["id"]);
            bridge.resolve(json!({"id":b["id"],"result":2}));
            bridge.resolve(json!({"id":a["id"],"result":1}));
        };
        let (a, b, ()) =
            tokio::join!(biased; bridge.request(frame.clone()),bridge.request(frame),respond);
        assert_eq!(a.unwrap(), json!({"id":"same","result":1}));
        assert_eq!(b.unwrap(), json!({"id":"same","result":2}));
    }
}
