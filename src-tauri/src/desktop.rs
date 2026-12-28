use crate::{bridge::Bridge, host};
use serde_json::json;
use std::{
    path::Path,
    sync::{
        atomic::{AtomicBool, Ordering},
        Mutex,
    },
};
use tauri::{
    menu::{Menu, MenuItem, PredefinedMenuItem as Native, Submenu},
    tray::TrayIconBuilder,
    AppHandle, Emitter, Manager, Url, WindowEvent, Wry,
};
use tauri_plugin_deep_link::DeepLinkExt;
use tauri_plugin_dialog::DialogExt;
use tauri_plugin_global_shortcut::{GlobalShortcutExt, ShortcutState};
use tauri_plugin_opener::OpenerExt;

#[derive(Default)]
struct Links {
    ready: bool,
    pending: Vec<String>,
}

#[derive(Default)]
struct Desktop {
    tray: AtomicBool,
    shortcut: Mutex<String>,
    links: Mutex<Links>,
}

pub fn focus(app: &AppHandle, session: Option<&str>) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.show();
        let _ = w.unminimize();
        let _ = w.set_focus();
        if let Some(id) = session {
            let _ = app.emit_to("main", "pcd://open-session", id);
        }
    }
}

#[tauri::command]
pub fn show_main(app: AppHandle, session_id: Option<String>) {
    focus(&app, session_id.as_deref());
}

#[tauri::command]
pub fn show_quick_entry(app: AppHandle) {
    if let Some(w) = app.get_webview_window("quick-entry") {
        let _ = w.center();
        let _ = w.show();
        let _ = w.set_focus();
    }
}

#[tauri::command]
pub fn hide_quick_entry(app: AppHandle) {
    if let Some(w) = app.get_webview_window("quick-entry") {
        let _ = w.hide();
    }
}

#[tauri::command]
pub fn set_close_to_tray(app: AppHandle, enabled: bool) {
    app.state::<Desktop>().tray.store(
        enabled && app.tray_by_id("desktop").is_some(),
        Ordering::Relaxed,
    );
}

#[tauri::command]
pub fn set_quick_entry_shortcut(app: AppHandle, shortcut: String) -> Result<(), String> {
    let desktop = app.state::<Desktop>();
    let mut old = desktop.shortcut.lock().unwrap();
    if *old == shortcut {
        return Ok(());
    }
    let hotkey = app.global_shortcut();
    if !shortcut.is_empty() {
        hotkey
            .on_shortcut(shortcut.as_str(), |app, _, event| {
                if event.state == ShortcutState::Pressed {
                    if app
                        .get_webview_window("quick-entry")
                        .is_some_and(|w| w.is_visible().unwrap_or_default())
                    {
                        hide_quick_entry(app.clone());
                    } else {
                        show_quick_entry(app.clone());
                    }
                }
            })
            .map_err(|e| e.to_string())?;
    }
    if !old.is_empty() {
        if let Err(e) = hotkey.unregister(old.as_str()) {
            if !shortcut.is_empty() {
                let _ = hotkey.unregister(shortcut.as_str());
            }
            return Err(e.to_string());
        }
    }
    *old = shortcut;
    Ok(())
}

fn accept_link(url: &Url) -> bool {
    url.scheme() == "perplexicode"
        && url.username().is_empty()
        && url.password().is_none()
        && url.port().is_none()
        && url.as_str().len() <= 16384
        && match url.host_str() {
            Some("new" | "connectors" | "onboarding" | "chat" | "cowork" | "code") => {
                matches!(url.path(), "" | "/")
            }
            Some("settings" | "library") if matches!(url.path(), "" | "/") => true,
            Some("session" | "settings" | "library") => {
                url.path().strip_prefix('/').is_some_and(|id| {
                    !id.is_empty()
                        && id
                            .bytes()
                            .all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_')
                })
            }
            _ => false,
        }
}

fn receive_links(app: &AppHandle, urls: Vec<Url>) {
    for url in urls.into_iter().filter(accept_link) {
        focus(app, None);
        let desktop = app.state::<Desktop>();
        let mut links = desktop.links.lock().unwrap();
        if links.ready {
            let _ = app.emit_to("main", "pcd://deep-link", url.as_str());
        } else if links.pending.len() < 64 && !links.pending.iter().any(|l| l == url.as_str()) {
            links.pending.push(url.into());
        }
    }
}

#[tauri::command]
pub fn flush_deep_links(app: AppHandle) {
    let desktop = app.state::<Desktop>();
    let mut links = desktop.links.lock().unwrap();
    links.ready = true;
    for url in links.pending.drain(..) {
        let _ = app.emit_to("main", "pcd://deep-link", url);
    }
}

#[tauri::command]
pub async fn pick_folder(app: AppHandle) -> Option<String> {
    app.dialog()
        .file()
        .blocking_pick_folder()?
        .into_path()
        .ok()?
        .into_os_string()
        .into_string()
        .ok()
}

#[tauri::command]
pub async fn save_file(app: AppHandle, filename: String, content: String) -> Result<bool, String> {
    let name = Path::new(&filename)
        .file_name()
        .and_then(|s| s.to_str())
        .unwrap_or("export.txt");
    let Some(chosen) = app.dialog().file().set_file_name(name).blocking_save_file() else {
        return Ok(false);
    };
    std::fs::write(chosen.into_path().map_err(|e| e.to_string())?, content)
        .map_err(|e| e.to_string())?;
    Ok(true)
}

#[tauri::command]
pub async fn open_external(app: AppHandle, url: String) -> Result<(), String> {
    let url = Url::parse(&url).map_err(|e| e.to_string())?;
    if !matches!(url.scheme(), "http" | "https" | "mailto") {
        return Err("Unsupported URL".into());
    }
    app.opener()
        .open_url(url.to_string(), None::<&str>)
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn reveal_in_folder(app: AppHandle, path: String) -> Result<(), String> {
    if !Path::new(&path).is_absolute() {
        return Err("Absolute path required".into());
    }
    app.opener()
        .reveal_item_in_dir(path)
        .map_err(|e| e.to_string())
}

pub fn action(app: &AppHandle, event: tauri::menu::MenuEvent) {
    match event.id().as_ref() {
        "show" => focus(app, None),
        "quick" => show_quick_entry(app.clone()),
        "quit" => app.exit(0),
        id @ ("new-chat" | "settings" | "search" | "toggle-sidebar" | "command-palette") => {
            focus(app, None);
            let _ = app.emit_to("main", "pcd://menu", id);
        }
        _ => {}
    }
}

struct TrayItems([MenuItem<Wry>; 4]);

fn menus(app: &AppHandle, ru: bool) -> tauri::Result<()> {
    macro_rules! tr {
        ($en:literal,$ru:literal) => {
            if ru {
                $ru
            } else {
                $en
            }
        };
    }
    let labels = [
        tr!("New chat", "Новый чат"),
        tr!("Quick entry", "Быстрый ввод"),
        tr!("Show", "Показать"),
        tr!("Quit", "Выйти"),
    ];
    let new_chat = MenuItem::with_id(app, "new-chat", labels[0], true, Some("CmdOrCtrl+N"))?;
    let settings = MenuItem::with_id(
        app,
        "settings",
        tr!("Settings…", "Настройки…"),
        true,
        Some("CmdOrCtrl+,"),
    )?;
    let app_menu = Submenu::with_items(
        app,
        "PerplexiCode",
        true,
        &[
            &new_chat,
            &settings,
            &Native::separator(app)?,
            &Native::quit(app, Some(labels[3]))?,
        ],
    )?;
    let edit = Submenu::with_items(
        app,
        tr!("Edit", "Правка"),
        true,
        &[
            &Native::undo(app, Some(tr!("Undo", "Отменить")))?,
            &Native::redo(app, Some(tr!("Redo", "Повторить")))?,
            &Native::separator(app)?,
            &Native::cut(app, Some(tr!("Cut", "Вырезать")))?,
            &Native::copy(app, Some(tr!("Copy", "Скопировать")))?,
            &Native::paste(app, Some(tr!("Paste", "Вставить")))?,
            &Native::select_all(app, Some(tr!("Select all", "Выбрать всё")))?,
        ],
    )?;
    let view = Submenu::with_items(
        app,
        tr!("View", "Вид"),
        true,
        &[
            &MenuItem::with_id(
                app,
                "search",
                tr!("Search", "Поиск"),
                true,
                Some("CmdOrCtrl+K"),
            )?,
            &MenuItem::with_id(
                app,
                "command-palette",
                tr!("Command palette", "Палитра команд"),
                true,
                Some("CmdOrCtrl+Shift+P"),
            )?,
            &MenuItem::with_id(
                app,
                "toggle-sidebar",
                tr!("Toggle sidebar", "Боковая панель"),
                true,
                Some("CmdOrCtrl+B"),
            )?,
            &Native::fullscreen(app, Some(tr!("Full screen", "Полный экран")))?,
        ],
    )?;
    let window = Submenu::with_items(
        app,
        tr!("Window", "Окно"),
        true,
        &[
            &Native::minimize(app, Some(tr!("Minimize", "Свернуть")))?,
            &Native::maximize(app, Some(tr!("Maximize", "Развернуть")))?,
            &Native::close_window(app, Some(tr!("Close", "Закрыть")))?,
        ],
    )?;
    app.set_menu(Menu::with_items(app, &[&app_menu, &edit, &view, &window])?)?;
    if let Some(items) = app.try_state::<TrayItems>() {
        for (item, label) in items.0.iter().zip(labels) {
            item.set_text(label)?;
        }
    } else {
        let items = [
            MenuItem::with_id(app, "new-chat", labels[0], true, None::<&str>)?,
            MenuItem::with_id(app, "quick", labels[1], true, None::<&str>)?,
            MenuItem::with_id(app, "show", labels[2], true, None::<&str>)?,
            MenuItem::with_id(app, "quit", labels[3], true, None::<&str>)?,
        ];
        let tray = Menu::with_items(
            app,
            &[
                &items[0],
                &items[1],
                &items[2],
                &Native::separator(app)?,
                &items[3],
            ],
        )?;
        TrayIconBuilder::with_id("desktop")
            .icon(app.default_window_icon().unwrap().clone())
            .tooltip("PerplexiCode Desktop")
            .menu(&tray)
            .build(app)?;
        app.manage(TrayItems(items));
    }
    Ok(())
}

#[tauri::command]
pub fn set_menu_language(app: AppHandle, language: String) -> Result<(), String> {
    menus(&app, language == "ru").map_err(|e| e.to_string())
}

pub fn setup(app: &AppHandle) {
    app.manage(Desktop::default());
    #[cfg(target_os = "macos")]
    if let Some(main) = app.get_webview_window("main") {
        use tauri::window::{Effect, EffectsBuilder};
        let _ = main.set_effects(EffectsBuilder::new().effect(Effect::Sidebar).build());
    }
    if let Err(err) = menus(app, false) {
        eprintln!("[pcd] Native menus unavailable: {err}");
    }
    if let Err(err) = set_quick_entry_shortcut(app.clone(), "Alt+Space".into()) {
        eprintln!("[pcd] Quick Entry shortcut unavailable: {err}");
    }
    #[cfg(target_os = "linux")]
    if app.env().appimage.is_some() {
        let _ = app.deep_link().register_all();
    }
    let handle = app.clone();
    app.deep_link()
        .on_open_url(move |event| receive_links(&handle, event.urls()));
    if let Ok(Some(urls)) = app.deep_link().get_current() {
        receive_links(app, urls);
    }
}

pub fn window_event(window: &tauri::Window, event: &WindowEvent) {
    let app = window.app_handle();
    match event {
        WindowEvent::CloseRequested { api, .. } if window.label() == "quick-entry" => {
            api.prevent_close();
            let _ = window.hide();
        }
        WindowEvent::CloseRequested { api, .. } if window.label() == "main" => {
            if app.state::<Desktop>().tray.load(Ordering::Relaxed) {
                api.prevent_close();
                let _ = window.hide();
            } else {
                app.exit(0);
            }
        }
        WindowEvent::Focused(focused) => {
            if !focused && window.label() == "quick-entry" {
                let _ = window.hide();
            }
            if let Some(bridge) = app.try_state::<Bridge>() {
                let _=bridge.send(json!({"shell":"shell.windowFocus","data":{"focused":*focused || host::focused(app)}}));
            }
        }
        _ => {}
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn deep_links_are_navigation_only() {
        for url in [
            "perplexicode://new?prompt=hello",
            "perplexicode://session/id-1",
            "perplexicode://settings/models",
            "perplexicode://library/skills",
            "perplexicode://connectors",
            "perplexicode://onboarding",
            "perplexicode://chat",
            "perplexicode://cowork",
            "perplexicode://code",
        ] {
            assert!(accept_link(&Url::parse(url).unwrap()));
        }
        for url in [
            "file:///etc",
            "perplexicode://run",
            "perplexicode://session/a/b",
            "perplexicode://session/%2f",
            "perplexicode://settings/advanced/run",
            "perplexicode://library/%zz",
            "perplexicode://chat/unknown",
        ] {
            assert!(!accept_link(&Url::parse(url).unwrap()));
        }
    }
}
