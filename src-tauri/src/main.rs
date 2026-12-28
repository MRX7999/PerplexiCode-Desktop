#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod bridge;
mod desktop;
mod host;

use tauri::Manager;
use tauri_plugin_window_state::StateFlags;

const UPDATE_KEY: Option<&str> = option_env!("TAURI_UPDATER_PUBKEY");

#[tauri::command]
fn updater_enabled() -> bool {
    UPDATE_KEY.is_some_and(|k| !k.trim().is_empty())
}

fn main() {
    let mut context = tauri::generate_context!();
    let mut builder = tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _, _| {
            desktop::focus(app, None)
        }))
        .plugin(tauri_plugin_deep_link::init())
        .plugin(
            tauri_plugin_window_state::Builder::new()
                .with_state_flags(StateFlags::SIZE | StateFlags::POSITION | StateFlags::MAXIMIZED)
                .with_denylist(&["login", "quick-entry"])
                .build(),
        )
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(
            tauri_plugin_opener::Builder::new()
                .open_js_links_on_click(false)
                .build(),
        )
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .plugin(tauri_plugin_autostart::Builder::new().build())
        .plugin(
            tauri::plugin::Builder::<tauri::Wry>::new("navigation")
                .on_navigation(|view, url| {
                    if view.label() == "login" {
                        return url.scheme() == "https";
                    }
                    (url.scheme() == "tauri" && url.host_str() == Some("localhost"))
                        || (matches!(url.scheme(), "http" | "https")
                            && url.host_str() == Some("tauri.localhost"))
                        || (cfg!(dev)
                            && url.origin().ascii_serialization() == "http://127.0.0.1:1420")
                        || (url.scheme() == "about" && matches!(url.path(), "blank" | "srcdoc"))
                })
                .build(),
        );
    if let Some(key) = UPDATE_KEY.map(str::trim).filter(|k| !k.is_empty()) {
        context.config_mut().plugins.0.insert("updater".into(),serde_json::json!({
            "pubkey":key,
            "endpoints":["https://github.com/MRX7999/PerplexiCode-Desktop/releases/latest/download/latest.json"]
        }));
        builder = builder.plugin(tauri_plugin_updater::Builder::new().build());
    }
    let app = builder
        .invoke_handler(tauri::generate_handler![
            bridge::rpc_call,
            host::login_start,
            host::set_remote_token,
            updater_enabled,
            desktop::show_main,
            desktop::show_quick_entry,
            desktop::hide_quick_entry,
            desktop::set_close_to_tray,
            desktop::set_quick_entry_shortcut,
            desktop::set_menu_language,
            desktop::flush_deep_links,
            desktop::open_external,
            desktop::reveal_in_folder,
            desktop::pick_folder,
            desktop::save_file
        ])
        .on_menu_event(desktop::action)
        .on_window_event(desktop::window_event)
        .setup(|app| {
            bridge::start(app.handle());
            desktop::setup(app.handle());
            Ok(())
        })
        .build(context)
        .expect("Could not initialize PerplexiCode Desktop");
    app.run(|app, event| match event {
        tauri::RunEvent::Exit => app.state::<bridge::Supervisor>().shutdown(),
        #[cfg(target_os = "macos")]
        tauri::RunEvent::Reopen { .. } => desktop::focus(app, None),
        _ => {}
    });
}
