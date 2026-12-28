use crate::{bridge::Bridge, desktop::focus};
use serde_json::{json, Value};
use std::time::Duration;
use tauri::{AppHandle, Manager, WebviewUrl, WebviewWindowBuilder};

const SERVICE: &str = "dev.perplexicode.desktop";
const KEY_ERROR: &str = "keychain_unavailable";
const KEY_MESSAGE: &str = "System keychain unavailable. Unlock your keychain or enable a Secret Service provider. PCD_SECRET_BACKEND=file explicitly opts into local plaintext storage.";

#[cfg(any(windows, test))]
mod windows_store;

fn secret(method: &str, key: &str, value: Option<&str>) -> Result<Value, &'static str> {
    if key.is_empty() || key.contains('\0') {
        return Err("Invalid key");
    }
    #[cfg(debug_assertions)]
    if std::env::var_os("PCD_SMOKE_TEST").is_some() {
        return Err(KEY_ERROR);
    }
    platform_secret(method, key, value)
}

#[cfg(windows)]
fn platform_secret(method: &str, key: &str, value: Option<&str>) -> Result<Value, &'static str> {
    // Serialize readers and writers while changing a multi-part credential.
    static LOCK: std::sync::Mutex<()> = std::sync::Mutex::new(());
    let _guard = LOCK.lock().map_err(|_| KEY_ERROR)?;
    let mut store = windows_store::Vault;
    match method {
        "secrets.get" => Ok(json!({"value":windows_store::read(&store,key)?})),
        "secrets.set" => {
            windows_store::replace(&mut store, key, Some(value.ok_or("Missing value")?))?;
            Ok(json!({"ok":true}))
        }
        "secrets.delete" => {
            windows_store::replace(&mut store, key, None)?;
            Ok(json!({"ok":true}))
        }
        _ => Err("Unknown host method"),
    }
}

#[cfg(not(windows))]
fn platform_secret(method: &str, key: &str, value: Option<&str>) -> Result<Value, &'static str> {
    let entry = keyring::Entry::new(SERVICE, key).map_err(|_| KEY_ERROR)?;
    match method {
        "secrets.get" => match entry.get_password() {
            Ok(value) => Ok(json!({"value":value})),
            Err(keyring::Error::NoEntry) => Ok(json!({"value":null})),
            Err(_) => Err(KEY_ERROR),
        },
        "secrets.set" => {
            entry
                .set_password(value.ok_or("Missing value")?)
                .map_err(|_| KEY_ERROR)?;
            Ok(json!({"ok":true}))
        }
        "secrets.delete" => match entry.delete_credential() {
            Ok(()) | Err(keyring::Error::NoEntry) => Ok(json!({"ok":true})),
            Err(_) => Err(KEY_ERROR),
        },
        _ => Err("Unknown host method"),
    }
}

#[tauri::command]
pub async fn set_remote_token(token: String, endpoint: String) -> Result<(), &'static str> {
    tauri::async_runtime::spawn_blocking(move || {
        if token.is_empty() {
            secret("secrets.delete", "remote.core.token", None)?;
        } else {
            let value = json!({"endpoint":endpoint,"token":token}).to_string();
            secret("secrets.set", "remote.core.token", Some(&value))?;
        }
        Ok(())
    })
    .await
    .map_err(|_| KEY_ERROR)?
}

pub fn focused(app: &AppHandle) -> bool {
    app.webview_windows()
        .values()
        .any(|w| w.is_focused().unwrap_or(false))
}

fn notify(app: AppHandle, title: String, body: String, session: Option<String>) -> bool {
    if focused(&app) {
        return false;
    }
    // Native wait-for-activation APIs can block until dismissed. Never block RPC on a click.
    std::thread::Builder::new()
        .name("pcd-notify".into())
        .spawn(move || {
            let clicked = move || focus(&app, session.as_deref());
            #[cfg(target_os = "macos")]
            {
                use mac_notification_sys::{Notification, NotificationResponse};
                let _ = mac_notification_sys::set_application(SERVICE);
                if matches!(
                    Notification::new()
                        .title(&title)
                        .message(&body)
                        .wait_for_click(true)
                        .send(),
                    Ok(NotificationResponse::Click)
                ) {
                    clicked();
                }
            }
            #[cfg(target_os = "linux")]
            if let Ok(handle) = notify_rust::Notification::new()
                .summary(&title)
                .body(&body)
                .action("default", "")
                .show()
            {
                handle.wait_for_action(|action| {
                    if action == "default" {
                        clicked()
                    }
                });
            }
            #[cfg(windows)]
            let _ = tauri_winrt_notification::Toast::new(SERVICE)
                .title(&title)
                .text1(&body)
                .on_activated(move |_| {
                    clicked();
                    Ok(())
                })
                .show();
        })
        .is_ok()
}

pub fn answer(app: AppHandle, frame: Value) -> Value {
    let p = &frame["params"];
    let method = frame["host"].as_str().unwrap_or_default();
    let result = match method {
        "notify" => {
            let shown = notify(
                app,
                p["title"].as_str().unwrap_or_default().into(),
                p["body"].as_str().unwrap_or_default().into(),
                p["sessionId"].as_str().map(str::to_owned),
            );
            Ok(json!({"shown":shown}))
        }
        "secrets.get" | "secrets.set" | "secrets.delete" => secret(
            method,
            p["key"].as_str().unwrap_or_default(),
            p["value"].as_str(),
        ),
        _ => Err("Unknown host method"),
    };
    match result {
        Ok(value) => json!({"hostId":frame["hostId"],"result":value}),
        Err(KEY_ERROR) => {
            json!({"hostId":frame["hostId"],"error":{"code":KEY_ERROR,"message":KEY_MESSAGE}})
        }
        Err(message) => {
            json!({"hostId":frame["hostId"],"error":{"code":"internal","message":message}})
        }
    }
}

#[tauri::command]
pub async fn login_start(app: AppHandle) -> Result<Value, &'static str> {
    if let Some(window) = app.get_webview_window("login") {
        let _ = window.set_focus();
        return Err("Sign-in already in progress");
    }
    let url = "https://www.perplexity.ai/".parse().unwrap();
    let login = WebviewWindowBuilder::new(&app, "login", WebviewUrl::External(url))
        .title("Perplexity")
        .inner_size(940., 760.)
        .incognito(true)
        .devtools(false)
        .on_navigation(|url| url.scheme() == "https" && url.host_str() != Some("tauri.localhost"))
        .on_new_window(|_, _| tauri::webview::NewWindowResponse::Deny)
        .build()
        .map_err(|_| "Unable to open sign-in")?;
    let result = async {
        for _ in 0..600 {
            tokio::time::sleep(Duration::from_secs(1)).await;
            if app.get_webview_window("login").is_none() {
                return Err("Sign-in cancelled");
            }
            // WKWebView cookies_for_url matches only exact hosts, not parent domains.
            let cookies = login.cookies().map_err(|_| "Unable to check sign-in")?;
            let mut parts = Vec::new();
            let mut signed_in = false;
            for cookie in cookies {
                if !matches!(cookie.domain(), Some("www.perplexity.ai" | "perplexity.ai")) {
                    continue;
                }
                let name = cookie.name();
                let value = cookie.value();
                if name.contains([';', '\r', '\n']) || value.contains([';', '\r', '\n']) {
                    continue;
                }
                if name == "__Secure-next-auth.session-token" && !value.is_empty() {
                    signed_in = true;
                }
                parts.push(format!("{name}={value}"));
            }
            if signed_in {
                return app.state::<Bridge>().submit_login(parts.join("; "));
            }
        }
        Err("Sign-in timed out")
    }
    .await;
    let _ = login.clear_all_browsing_data();
    let _ = login.destroy();
    let ack = tokio::time::timeout(Duration::from_secs(120), result?)
        .await
        .map_err(|_| "Sign-in confirmation timed out")?
        .map_err(|_| "Sidecar unavailable")?;
    if ack["ok"] == true {
        Ok(json!({"ok":true}))
    } else if ack["code"] == KEY_ERROR {
        Err(KEY_ERROR)
    } else {
        Err("Sign-in could not be completed")
    }
}
