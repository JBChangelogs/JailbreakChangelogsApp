mod analytics;
mod auth;
mod discord;
mod legacy;
mod notify;
#[cfg(not(all(target_os = "macos", target_arch = "x86_64")))]
mod ocr;
mod overlay;
mod roblox;
mod scanner;
mod uninstall;
mod updater;

use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Mutex, OnceLock};
use std::time::Duration;

use serde::Deserialize;
use serde_json::Value;
use tauri::{AppHandle, Emitter, Manager, RunEvent, WebviewUrl, WebviewWindow, WebviewWindowBuilder, WindowEvent};
use tauri_plugin_autostart::ManagerExt;
use tauri_plugin_deep_link::DeepLinkExt;
use tauri_plugin_opener::OpenerExt;

pub const API_BASE: &str = "https://api.jailbreakchangelogs.com";
pub const APP_USER_MODEL_ID: &str = "com.jailbreakchangelogs.desktop";
const PROTOCOL: &str = "jailbreakchangelogs";
const OAUTH_LOGIN_URL: &str = "https://api.jailbreakchangelogs.com/oauth?application=true";
const PRIVILEGED_FLAGS: [&str; 4] = ["is_developer", "is_owner", "is_tester", "website_moderator"];

#[cfg(windows)]
pub const NODE_PLATFORM: &str = "win32";
#[cfg(target_os = "macos")]
pub const NODE_PLATFORM: &str = "darwin";
#[cfg(target_os = "linux")]
pub const NODE_PLATFORM: &str = "linux";

#[cfg(target_arch = "x86_64")]
pub const NODE_ARCH: &str = "x64";
#[cfg(target_arch = "aarch64")]
pub const NODE_ARCH: &str = "arm64";

static DATA_DIR: OnceLock<PathBuf> = OnceLock::new();
static USER_AGENT: OnceLock<String> = OnceLock::new();
static CLIENT: OnceLock<reqwest::Client> = OnceLock::new();
static DEVTOOLS_ACCESS: Mutex<Option<(String, bool)>> = Mutex::new(None);
static QUITTING: AtomicBool = AtomicBool::new(false);
static AUTOSTARTED: AtomicBool = AtomicBool::new(false);
static PENDING_PROTOCOL_URLS: Mutex<Vec<String>> = Mutex::new(Vec::new());
static UNREAD: Mutex<[u32; 2]> = Mutex::new([0, 0]);

pub fn data_dir() -> &'static Path {
    DATA_DIR.get().expect("data dir is set in setup")
}

pub fn is_packaged() -> bool {
    !tauri::is_dev()
}

pub fn api_client() -> &'static reqwest::Client {
    CLIENT.get_or_init(|| {
        let mut headers = reqwest::header::HeaderMap::new();
        headers.insert("X-Application", reqwest::header::HeaderValue::from_static("true"));
        reqwest::Client::builder()
            .user_agent(USER_AGENT.get().cloned().unwrap_or_default())
            .default_headers(headers)
            .timeout(Duration::from_secs(30))
            .build()
            .expect("http client")
    })
}

#[cfg(windows)]
pub fn os_release() -> String {
    let v = windows_version::OsVersion::current();
    format!("{}.{}.{}", v.major, v.minor, v.build)
}

#[cfg(unix)]
pub fn os_release() -> String {
    unsafe {
        let mut name: libc::utsname = std::mem::zeroed();
        if libc::uname(&mut name) != 0 {
            return String::new();
        }
        std::ffi::CStr::from_ptr(name.release.as_ptr()).to_string_lossy().into_owned()
    }
}

pub fn locale() -> String {
    sys_locale::get_locale().unwrap_or_else(|| "en-US".into())
}

fn main_window(app: &AppHandle) -> Option<WebviewWindow> {
    app.get_webview_window("main")
}

pub fn focus_main(app: &AppHandle) {
    if let Some(w) = main_window(app) {
        let _ = w.unminimize();
        let _ = w.show();
        let _ = w.set_focus();
        discord::set_visible(true);
    }
}

fn hide_main(app: &AppHandle) {
    if let Some(w) = main_window(app) {
        let _ = w.hide();
        discord::set_visible(false);
    }
}

fn scaled_icon(icon: &tauri::image::Image, size: u32) -> tauri::image::Image<'static> {
    let (w, h, src) = (icon.width(), icon.height(), icon.rgba());
    let mut out = vec![0u8; (size * size * 4) as usize];
    for y in 0..size {
        for x in 0..size {
            let (x0, x1) = (x * w / size, ((x + 1) * w / size).max(x * w / size + 1));
            let (y0, y1) = (y * h / size, ((y + 1) * h / size).max(y * h / size + 1));
            let mut sum = [0u32; 4];
            for sy in y0..y1 {
                for sx in x0..x1 {
                    let i = ((sy * w + sx) * 4) as usize;
                    let a = src[i + 3] as u32;
                    for c in 0..3 {
                        sum[c] += src[i + c] as u32 * a;
                    }
                    sum[3] += a;
                }
            }
            let n = (x1 - x0) * (y1 - y0);
            let o = ((y * size + x) * 4) as usize;
            if sum[3] > 0 {
                for c in 0..3 {
                    out[o + c] = (sum[c] / sum[3]) as u8;
                }
            }
            out[o + 3] = (sum[3] / n) as u8;
        }
    }
    tauri::image::Image::new_owned(out, size, size)
}

fn with_unread_dot(mut rgba: Vec<u8>, size: u32) -> tauri::image::Image<'static> {
    let r = size as f32 * 0.22;
    let ring = r + size as f32 * 0.06;
    let (cx, cy) = (size as f32 - ring, size as f32 - ring);
    for y in 0..size {
        for x in 0..size {
            let d = ((x as f32 + 0.5 - cx).powi(2) + (y as f32 + 0.5 - cy).powi(2)).sqrt();
            let i = ((y * size + x) * 4) as usize;
            if d <= r {
                rgba[i..i + 4].copy_from_slice(&[0xf2, 0x3f, 0x43, 0xff]);
            } else if d <= ring {
                rgba[i + 3] = 0;
            }
        }
    }
    tauri::image::Image::new_owned(rgba, size, size)
}

fn unread_total() -> u32 {
    UNREAD.lock().unwrap().iter().sum()
}

#[cfg_attr(not(all(windows, feature = "tray")), allow(dead_code))]
fn unread_tooltip() -> String {
    let [messages, notifications] = *UNREAD.lock().unwrap();
    let plural = |n: u32, word: &str| format!("{n} {word}{}", if n == 1 { "" } else { "s" });
    let mut parts = Vec::new();
    if messages > 0 {
        parts.push(plural(messages, "unread message"));
    }
    if notifications > 0 {
        parts.push(plural(notifications, "notification"));
    }
    if parts.is_empty() {
        "Jailbreak Changelogs".into()
    } else {
        format!("Jailbreak Changelogs\n{}", parts.join(", "))
    }
}

#[cfg_attr(not(all(windows, feature = "tray")), allow(dead_code))]
fn tray_icon(app: &AppHandle) -> Option<tauri::image::Image<'static>> {
    let icon = scaled_icon(app.default_window_icon()?, 64);
    Some(if unread_total() > 0 { with_unread_dot(icon.rgba().to_vec(), 64) } else { icon })
}

fn sync_unread_badge(app: &AppHandle) {
    let total = unread_total();
    #[cfg(windows)]
    if let Some(w) = main_window(app) {
        let dot = (total > 0).then(|| with_unread_dot(vec![0; 32 * 32 * 4], 32));
        let _ = w.set_overlay_icon(dot);
    }
    #[cfg(not(windows))]
    if let Some(w) = main_window(app) {
        let _ = w.set_badge_count((total > 0).then_some(total as i64));
    }
    #[cfg(all(windows, feature = "tray"))]
    if let Some(tray) = app.tray_by_id("main") {
        let _ = tray.set_icon(tray_icon(app));
        let _ = tray.set_tooltip(Some(unread_tooltip()));
    }
}

#[cfg(windows)]
fn sync_memory_target(w: &WebviewWindow) {
    use std::sync::atomic::{AtomicBool, Ordering};
    use webview2_com::Microsoft::Web::WebView2::Win32::{
        ICoreWebView2_19, COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_LOW, COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_NORMAL,
    };
    use windows_core::Interface;
    static LOW: AtomicBool = AtomicBool::new(false);
    let low = w.is_minimized().unwrap_or(false);
    if LOW.swap(low, Ordering::Relaxed) == low {
        return;
    }
    let level = if low { COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_LOW } else { COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_NORMAL };
    let _ = w.with_webview(move |wv| unsafe {
        let _ = wv.controller().SetIsVisible(!low);
        if let Ok(core) = wv.controller().CoreWebView2().and_then(|c| c.cast::<ICoreWebView2_19>()) {
            let _ = core.SetMemoryUsageTargetLevel(level);
        }
    });
}

fn is_allowed_external_url(url: &str) -> bool {
    let lower = url.to_ascii_lowercase();
    if lower.starts_with("http://") || lower.starts_with("https://") {
        return true;
    }
    let Some(query) = lower.strip_prefix("roblox://experiences/start?placeid=") else { return false };
    let Some((place, job)) = query.split_once("&gameinstanceid=") else { return false };
    !place.is_empty()
        && place.bytes().all(|b| b.is_ascii_digit())
        && !job.is_empty()
        && job.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'_' || b == b'-')
}

fn open_url(app: &AppHandle, url: &str) {
    if let Err(e) = app.opener().open_url(url, None::<&str>) {
        eprintln!("[shell] failed to open {url}: {e}");
    }
}

async fn refresh_devtools_access() {
    let Some(token) = auth::load_token() else {
        *DEVTOOLS_ACCESS.lock().unwrap() = None;
        return;
    };
    let response = api_client().get(format!("{API_BASE}/v2/users/me")).header("Authorization", &token).send().await;
    let allowed = match response {
        Ok(r) => r.json::<Value>().await.ok().is_some_and(|data| {
            data["flags"].as_array().is_some_and(|flags| {
                flags.iter().any(|f| {
                    f["enabled"].as_bool() == Some(true) && f["flag"].as_str().is_some_and(|n| PRIVILEGED_FLAGS.contains(&n))
                })
            })
        }),
        Err(e) => {
            eprintln!("[devtools-access] failed to check user flags: {e}");
            false
        }
    };
    *DEVTOOLS_ACCESS.lock().unwrap() = Some((token, allowed));
}

fn devtools_allowed() -> bool {
    if !is_packaged() {
        return true;
    }
    let Some(token) = auth::load_token() else { return false };
    DEVTOOLS_ACCESS.lock().unwrap().as_ref().is_some_and(|(t, allowed)| *t == token && *allowed)
}

fn deliver_protocol_url(app: &AppHandle, url: &str) {
    let Ok(parsed) = tauri::Url::parse(url) else { return };
    if parsed.host_str() != Some("auth") {
        PENDING_PROTOCOL_URLS.lock().unwrap().push(url.to_string());
        let _ = app.emit_to("main", "protocol:url", url);
        return;
    }
    let param = |name: &str| parsed.query_pairs().find(|(k, _)| k == name).map(|(_, v)| v.into_owned());
    if let Some(token) = param("token").filter(|t| !t.is_empty()) {
        analytics::track("login_success", None);
        auth::save_token(&token);
        let _ = app.emit_to("main", "auth:login-success", &token);
        discord::refresh();
        tauri::async_runtime::spawn(refresh_devtools_access());
    } else if let Some(error) = param("error").filter(|e| !e.is_empty()) {
        let short = error.len() <= 40 && error.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'_' || b == b'-');
        analytics::track("login_error", Some(serde_json::json!({ "reason": if short { error.as_str() } else { "other" } })));
        let _ = app.emit_to("main", "auth:login-error", &error);
    }
}

fn handle_protocol_url(app: &AppHandle, url: &str) {
    if !url.starts_with(&format!("{PROTOCOL}://")) {
        return;
    }
    focus_main(app);
    deliver_protocol_url(app, url);
}

pub fn before_quit() {
    if QUITTING.swap(true, Ordering::SeqCst) {
        return;
    }
    analytics::track_app_close();
    let discord = std::thread::spawn(|| discord::stop(Duration::from_secs(3)));
    tauri::async_runtime::block_on(async {
        let _ = tokio::time::timeout(Duration::from_secs(3), analytics::flush()).await;
    });
    let _ = discord.join();
}

#[cfg_attr(not(target_os = "linux"), allow(dead_code))]
fn with_default_handler(mimeapps: &str, mime: &str, desktop: &str) -> String {
    let entry = format!("{mime}={desktop}");
    let mut lines: Vec<String> = mimeapps.lines().map(String::from).collect();
    match lines.iter().position(|l| l.trim() == "[Default Applications]") {
        Some(header) => {
            let end = lines[header + 1..].iter().position(|l| l.trim_start().starts_with('[')).map_or(lines.len(), |i| header + 1 + i);
            match lines[header + 1..end].iter().position(|l| l.split('=').next().map(str::trim) == Some(mime)) {
                Some(i) => lines[header + 1 + i] = entry,
                None => lines.insert(header + 1, entry),
            }
        }
        None => {
            if lines.last().is_some_and(|l| !l.trim().is_empty()) {
                lines.push(String::new());
            }
            lines.push("[Default Applications]".into());
            lines.push(entry);
        }
    }
    lines.join("\n") + "\n"
}

#[cfg(target_os = "linux")]
fn ensure_linux_protocol_handler(icon_png: &Path) {
    use std::process::{Command, Stdio};
    const DESKTOP_FILE: &str = "jailbreak-changelogs.desktop";
    let Some(app_image) = std::env::var_os("APPIMAGE") else { return };
    let Some(home) = std::env::var_os("HOME").map(PathBuf::from) else { return };
    let apps_dir = home.join(".local/share/applications");
    let scheme = format!("x-scheme-handler/{PROTOCOL}");
    let entry = format!(
        "[Desktop Entry]\nName=Jailbreak Changelogs\nExec=\"{}\" %u\nTerminal=false\nType=Application\nIcon=jailbreak-changelogs\nStartupWMClass=jailbreak-changelogs\nMimeType={scheme};\nCategories=Network;\n",
        app_image.to_string_lossy()
    );
    if let Err(e) = std::fs::create_dir_all(&apps_dir).and_then(|_| std::fs::write(apps_dir.join(DESKTOP_FILE), entry)) {
        eprintln!("[linux-protocol] failed to write the desktop entry: {e}");
        return;
    }
    let config = std::env::var_os("XDG_CONFIG_HOME").map(PathBuf::from).filter(|p| p.is_absolute()).unwrap_or_else(|| home.join(".config"));
    let mimeapps = config.join("mimeapps.list");
    let current = std::fs::read_to_string(&mimeapps).unwrap_or_default();
    let next = with_default_handler(&current, &scheme, DESKTOP_FILE);
    if next != current {
        if let Err(e) = std::fs::create_dir_all(&config).and_then(|_| std::fs::write(&mimeapps, next)) {
            eprintln!("[linux-protocol] failed to set the default URL handler: {e}");
        }
    }
    let quiet = |cmd: &str, args: &[&str]| Command::new(cmd).args(args).stdout(Stdio::null()).stderr(Stdio::null()).status();
    let _ = quiet("update-desktop-database", &[&apps_dir.to_string_lossy()]);
    let _ = quiet("xdg-mime", &["default", DESKTOP_FILE, &scheme]);
    let _ = quiet("kbuildsycoca6", &[]).or_else(|_| quiet("kbuildsycoca5", &[]));
    let hicolor = home.join(".local/share/icons/hicolor");
    let icon_dir = hicolor.join("512x512/apps");
    let installed = std::fs::create_dir_all(&icon_dir)
        .and_then(|_| std::fs::copy(icon_png, icon_dir.join("jailbreak-changelogs.png")))
        .and_then(|_| quiet("gtk-update-icon-cache", &[&hicolor.to_string_lossy()]));
    if let Err(e) = installed {
        eprintln!("[linux-protocol] failed to install app icon: {e}");
    }
}

#[cfg(windows)]
fn remove_velopack_install() {
    let Some(local) = std::env::var_os("LOCALAPPDATA").map(PathBuf::from) else { return };
    let current_exe = std::env::current_exe().ok();
    let installs: Vec<PathBuf> = ["com.jailbreakchangelogs.desktop", "jailbreak-changelogs-desktop"]
        .iter()
        .map(|name| local.join(name))
        .filter(|root| root.join("Update.exe").is_file() && root.join("current").join("Jailbreak Changelogs.exe").is_file())
        .filter(|root| !current_exe.as_ref().is_some_and(|exe| exe.starts_with(root)))
        .collect();
    for root in installs {
        uninstall_velopack(root.join("Update.exe"));
    }
}

#[cfg(windows)]
fn uninstall_velopack(update_exe: PathBuf) {
    use std::os::windows::process::CommandExt;
    std::thread::spawn(move || {
        std::thread::sleep(Duration::from_secs(5));
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        match std::process::Command::new(&update_exe).args(["uninstall", "--silent"]).creation_flags(CREATE_NO_WINDOW).status() {
            Ok(s) if s.success() => println!("[migration] removed the previous Electron install"),
            other => eprintln!("[migration] could not remove the previous Electron install: {other:?}"),
        }
    });
}

#[cfg(windows)]
pub const WEBVIEW2_ARGS: &str = "--disable-features=msWebOOUI,msPdfOOUI,msSmartScreenProtection,CalculateNativeWinOcclusion";

#[cfg(windows)]
pub fn webview2_data_dir(app: &AppHandle) -> tauri::Result<PathBuf> {
    Ok(app.path().local_data_dir()?.join("jailbreak-changelogs").join("WebView2"))
}

fn create_main_window(app: &AppHandle) -> tauri::Result<WebviewWindow> {
    let navigation_app = app.clone();
    let new_window_app = app.clone();
    let builder = WebviewWindowBuilder::new(app, "main", WebviewUrl::App("index.html".into()))
        .title("Jailbreak Changelogs")
        .inner_size(1100.0, 720.0)
        .min_inner_size(720.0, 480.0)
        .visible(false)
        .background_color(tauri::window::Color(0x12, 0x13, 0x17, 0xff))
        .user_agent(USER_AGENT.get().unwrap())
        .initialization_script(format!("window.__JBCL_PLATFORM__ = {NODE_PLATFORM:?};"))
        .disable_drag_drop_handler()
        .on_navigation(move |url| {
            let internal = matches!(url.scheme(), "tauri" | "ipc" | "asset")
                || matches!(url.host_str(), Some("tauri.localhost" | "ipc.localhost" | "asset.localhost"))
                || (!is_packaged() && url.host_str() == Some("localhost"));
            if !internal && is_allowed_external_url(url.as_str()) {
                open_url(&navigation_app, url.as_str());
            }
            internal
        })
        .on_new_window(move |url, _| {
            if is_allowed_external_url(url.as_str()) {
                open_url(&new_window_app, url.as_str());
            }
            tauri::webview::NewWindowResponse::Deny
        })
        .on_page_load(|window, payload| {
            if payload.event() == tauri::webview::PageLoadEvent::Finished {
                let quiet_start = AUTOSTARTED.swap(false, Ordering::SeqCst) && start_minimized();
                if quiet_start && close_to_tray() {
                    return;
                }
                let _ = window.show();
                discord::set_visible(true);
                if quiet_start {
                    let _ = window.minimize();
                }
            }
        });

    #[cfg(target_os = "macos")]
    let builder = builder
        .title_bar_style(tauri::TitleBarStyle::Overlay)
        .hidden_title(true)
        .traffic_light_position(tauri::LogicalPosition::new(14.0, 18.0));
    #[cfg(not(target_os = "macos"))]
    let builder = builder.decorations(false);
    #[cfg(windows)]
    let builder = builder
        .additional_browser_args(WEBVIEW2_ARGS)
        .scroll_bar_style(tauri::webview::ScrollBarStyle::FluentOverlay)
        .data_directory(webview2_data_dir(app)?);

    let window = builder.build()?;
    #[cfg(target_os = "linux")]
    window.with_webview(|webview| {
        use webkit2gtk::WebViewExt;
        webview.inner().connect_web_process_terminated(|_, reason| {
            analytics::track(
                "webview_crash",
                Some(serde_json::json!({
                    "reason": format!("{reason:?}"),
                    "session_type": std::env::var("XDG_SESSION_TYPE").unwrap_or_default(),
                    "desktop": std::env::var("XDG_CURRENT_DESKTOP").unwrap_or_default(),
                })),
            );
            tauri::async_runtime::spawn(analytics::flush());
        });
    })?;
    Ok(window)
}

#[tauri::command]
fn open_external(app: AppHandle, url: String) {
    if is_allowed_external_url(&url) {
        open_url(&app, &url);
    }
}

const MESSAGE_IMAGE_PREFIX: &str = "https://uploads.jailbreakchangelogs.com/message-images/";

async fn fetch_message_image(url: &str) -> Result<Vec<u8>, String> {
    if !url.starts_with(MESSAGE_IMAGE_PREFIX) {
        return Err("Not a message image".into());
    }
    let res = api_client().get(url).send().await.map_err(|e| e.to_string())?;
    if !res.status().is_success() {
        return Err(format!("Image unavailable ({})", res.status()));
    }
    res.bytes().await.map(|b| b.to_vec()).map_err(|e| e.to_string())
}

#[tauri::command]
async fn message_image_bytes(url: String) -> Result<tauri::ipc::Response, String> {
    Ok(tauri::ipc::Response::new(fetch_message_image(&url).await?))
}

#[tauri::command]
async fn message_image_save(app: AppHandle, url: String) -> Result<String, String> {
    let bytes = fetch_message_image(&url).await?;
    let dir = app.path().download_dir().map_err(|e| e.to_string())?;
    let name = url.rsplit('/').next().unwrap_or_default();
    let stem: String = name
        .split('.')
        .next()
        .unwrap_or_default()
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || *c == '-' || *c == '_')
        .take(32)
        .collect();
    let stem = if stem.is_empty() { "image".to_string() } else { format!("jbcl-{stem}") };
    let mut path = dir.join(format!("{stem}.webp"));
    let mut n = 1;
    while path.exists() {
        path = dir.join(format!("{stem} ({n}).webp"));
        n += 1;
    }
    std::fs::write(&path, bytes).map_err(|e| e.to_string())?;
    Ok(path.to_string_lossy().into_owned())
}

#[tauri::command]
fn protocol_take_pending() -> Vec<String> {
    std::mem::take(&mut *PENDING_PROTOCOL_URLS.lock().unwrap())
}

#[tauri::command]
fn auth_login(app: AppHandle) {
    open_url(&app, OAUTH_LOGIN_URL);
}

#[tauri::command]
fn auth_get_token() -> Option<String> {
    auth::load_token()
}

#[tauri::command]
fn auth_logout() {
    auth::clear_token();
}

#[tauri::command]
fn updater_check_now(app: AppHandle) {
    tauri::async_runtime::spawn(updater::check(app, "poll"));
}

#[tauri::command]
fn updater_download(app: AppHandle) {
    tauri::async_runtime::spawn(updater::download(app));
}

#[tauri::command]
fn updater_quit_and_install(app: AppHandle) {
    updater::quit_and_install(&app);
}

#[derive(Deserialize)]
struct NotificationOptions {
    id: String,
    title: String,
    body: Option<String>,
}

#[tauri::command]
fn notifications_show(app: AppHandle, options: NotificationOptions) -> Result<(), String> {
    let icon = app.path().resource_dir().map_err(|e| e.to_string())?.join("icon.png");
    notify::show(&app, options.id, &options.title, options.body.as_deref(), &icon);
    Ok(())
}

#[tauri::command]
async fn roblox_game_icons() -> HashMap<String, String> {
    roblox::game_icons().await
}

#[tauri::command]
async fn scanner_status() -> Value {
    scanner::status().await
}

#[tauri::command]
async fn scanner_install(app: AppHandle) -> Value {
    scanner::install(app).await
}

#[tauri::command]
async fn scanner_snip(app: AppHandle) -> Value {
    scanner::snip(app).await
}

#[tauri::command]
fn scanner_get_auto() -> scanner::AutoScanSettings {
    scanner::get_auto()
}

#[tauri::command]
fn scanner_set_auto_enabled(enabled: bool) -> scanner::AutoScanSettings {
    scanner::set_auto_enabled(enabled)
}

#[tauri::command]
fn overlay_take_feature() -> Option<String> {
    overlay::take_requested_feature()
}

#[tauri::command]
fn scanner_set_pity_enabled(enabled: bool) -> scanner::AutoScanSettings {
    scanner::set_pity_enabled(enabled)
}

#[derive(Deserialize)]
struct PickedRect {
    x: f64,
    y: f64,
    width: f64,
    height: f64,
}

#[tauri::command]
fn scanner_pick_done(window: tauri::Window, rect: Option<PickedRect>) {
    if window.label() == "picker" {
        scanner::pick_done(rect.map(|r| (r.x, r.y, r.width, r.height)));
    }
}

fn window_settings() -> Value {
    std::fs::read(data_dir().join("window.json"))
        .ok()
        .and_then(|b| serde_json::from_slice::<Value>(&b).ok())
        .filter(Value::is_object)
        .unwrap_or_else(|| serde_json::json!({}))
}

fn save_window_setting(key: &str, value: bool) -> Result<(), String> {
    let mut settings = window_settings();
    settings[key] = Value::Bool(value);
    std::fs::write(data_dir().join("window.json"), settings.to_string()).map_err(|e| e.to_string())
}

fn start_minimized() -> bool {
    window_settings()["startMinimized"] == true
}

fn close_to_tray() -> bool {
    cfg!(all(windows, feature = "tray")) && window_settings()["closeToTray"] == true
}

#[cfg(all(windows, feature = "tray"))]
fn tray_check_for_updates(app: &AppHandle) {
    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        if updater::check(app.clone(), "poll").await {
            focus_main(&app);
        } else if let Ok(dir) = app.path().resource_dir() {
            let body = Some("Jailbreak Changelogs is on the latest version.");
            notify::show(&app, "updater:up-to-date".into(), "You're up to date", body, &dir.join("icon.png"));
        }
    });
}

#[cfg(all(windows, feature = "tray"))]
fn sync_tray(app: &AppHandle) -> tauri::Result<()> {
    use tauri::menu::{IconMenuItem, Menu, MenuItem, PredefinedMenuItem};
    use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
    const TRAY_ID: &str = "main";
    if !close_to_tray() {
        app.remove_tray_by_id(TRAY_ID);
        return Ok(());
    }
    if app.tray_by_id(TRAY_ID).is_some() {
        return Ok(());
    }
    let header_icon = app.default_window_icon().map(|i| scaled_icon(i, 16));
    let header = IconMenuItem::with_id(app, "header", "Jailbreak Changelogs", false, header_icon, None::<&str>)?;
    let open = MenuItem::with_id(app, "open", "Open App", true, None::<&str>)?;
    let website = MenuItem::with_id(app, "website", "Visit Website", true, None::<&str>)?;
    let updates = MenuItem::with_id(app, "updates", "Check for Updates…", true, None::<&str>)?;
    let quit = MenuItem::with_id(app, "quit", "Quit Jailbreak Changelogs", true, None::<&str>)?;
    let menu = Menu::with_items(
        app,
        &[
            &header,
            &PredefinedMenuItem::separator(app)?,
            &open,
            &website,
            &PredefinedMenuItem::separator(app)?,
            &updates,
            &PredefinedMenuItem::separator(app)?,
            &quit,
        ],
    )?;
    let mut tray = TrayIconBuilder::with_id(TRAY_ID)
        .tooltip(unread_tooltip())
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| match event.id.as_ref() {
            "open" => focus_main(app),
            "website" => open_url(app, "https://jailbreakchangelogs.com"),
            "updates" => tray_check_for_updates(app),
            "quit" => app.exit(0),
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } = event {
                focus_main(tray.app_handle());
            }
        });
    if let Some(icon) = tray_icon(app) {
        tray = tray.icon(icon);
    }
    tray.build(app)?;
    Ok(())
}

#[cfg(not(all(windows, feature = "tray")))]
fn sync_tray(_: &AppHandle) -> tauri::Result<()> {
    Ok(())
}

#[tauri::command]
fn close_to_tray_get() -> bool {
    close_to_tray()
}

#[tauri::command]
fn close_to_tray_set(app: AppHandle, enabled: bool) -> Result<bool, String> {
    save_window_setting("closeToTray", enabled)?;
    sync_tray(&app).map_err(|e| e.to_string())?;
    Ok(close_to_tray())
}

#[tauri::command]
fn app_set_unread(app: AppHandle, kind: String, count: u32) {
    let slot = match kind.as_str() {
        "messages" => 0,
        "notifications" => 1,
        _ => return,
    };
    if std::mem::replace(&mut UNREAD.lock().unwrap()[slot], count) != count {
        sync_unread_badge(&app);
    }
}

#[tauri::command]
fn autostart_get(app: AppHandle) -> Value {
    serde_json::json!({ "enabled": app.autolaunch().is_enabled().unwrap_or(false), "minimized": start_minimized() })
}

#[tauri::command]
fn autostart_set(app: AppHandle, enabled: bool, minimized: bool) -> Result<Value, String> {
    let launcher = app.autolaunch();
    if enabled {
        launcher.enable().map_err(|e| e.to_string())?;
    } else if launcher.is_enabled().unwrap_or(false) {
        launcher.disable().map_err(|e| e.to_string())?;
    }
    save_window_setting("startMinimized", minimized)?;
    Ok(autostart_get(app))
}

#[tauri::command]
fn overlay_get_shortcut() -> Option<String> {
    overlay::shortcut()
}

#[tauri::command]
fn overlay_set_shortcut(app: AppHandle, shortcut: Option<String>) -> Result<Option<String>, String> {
    overlay::set_shortcut(&app, shortcut)
}

#[tauri::command]
fn overlay_hide(app: AppHandle) {
    overlay::hide(&app);
}

#[tauri::command]
fn analytics_track(name: String, props: Option<Value>) {
    analytics::track(&name, props);
}

#[tauri::command]
fn analytics_get_enabled() -> bool {
    analytics::is_enabled()
}

#[tauri::command]
fn analytics_set_enabled(enabled: bool) {
    analytics::set_enabled(enabled);
}

#[tauri::command]
fn discord_set_preference(key: String, value: bool) {
    discord::set_preference(&key, value);
}

#[tauri::command]
fn legacy_local_storage() -> Option<HashMap<String, String>> {
    legacy::local_storage()
}

#[tauri::command]
fn legacy_local_storage_done() {
    legacy::mark_local_storage_imported();
}

#[tauri::command]
fn devtools_open(window: WebviewWindow) {
    if devtools_allowed() {
        window.open_devtools();
    }
}

#[tauri::command]
fn app_reload(window: WebviewWindow) {
    let _ = window.reload();
}

#[tauri::command]
fn app_can_uninstall() -> bool {
    uninstall::supported()
}

#[tauri::command]
fn app_uninstall(app: AppHandle, purge: bool) -> Result<(), String> {
    uninstall::run(&app, purge)
}

pub fn run() {
    #[cfg(target_os = "linux")]
    if std::env::var_os("WEBKIT_DISABLE_DMABUF_RENDERER").is_none() {
        std::env::set_var("WEBKIT_DISABLE_DMABUF_RENDERER", "1");
    }

    let _ = rustls::crypto::ring::default_provider().install_default();
    AUTOSTARTED.store(std::env::args().any(|a| a == "--autostart"), Ordering::SeqCst);

    let app = tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, argv, _cwd| {
            analytics::track("app_open", Some(serde_json::json!({ "cold_start": false })));
            if !argv.iter().any(|a| a.starts_with(&format!("{PROTOCOL}://"))) {
                focus_main(app);
            }
        }))
        .plugin(tauri_plugin_deep_link::init())
        .plugin(tauri_plugin_opener::Builder::new().open_js_links_on_click(false).build())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_autostart::Builder::new().args(["--autostart"]).build())
        .plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_handler(|app, _, event| {
                    if event.state() == tauri_plugin_global_shortcut::ShortcutState::Pressed {
                        overlay::toggle(app);
                    }
                })
                .build(),
        )
        .invoke_handler(tauri::generate_handler![
            open_external,
            message_image_bytes,
            message_image_save,
            protocol_take_pending,
            auth_login,
            auth_get_token,
            auth_logout,
            updater_check_now,
            updater_download,
            updater_quit_and_install,
            notifications_show,
            roblox_game_icons,
            scanner_status,
            scanner_install,
            scanner_snip,
            scanner_get_auto,
            scanner_set_auto_enabled,
            scanner_set_pity_enabled,
            overlay_take_feature,
            scanner_pick_done,
            overlay_get_shortcut,
            overlay_set_shortcut,
            overlay_hide,
            autostart_get,
            autostart_set,
            close_to_tray_get,
            close_to_tray_set,
            analytics_track,
            analytics_get_enabled,
            analytics_set_enabled,
            discord_set_preference,
            legacy_local_storage,
            legacy_local_storage_done,
            devtools_open,
            app_reload,
            app_can_uninstall,
            app_uninstall,
            app_set_unread,
        ])
        .setup(|app| {
            let handle = app.handle().clone();
            let dir = app.path().config_dir()?.join("jailbreak-changelogs");
            std::fs::create_dir_all(&dir)?;
            let _ = DATA_DIR.set(dir);
            let _ = USER_AGENT.set(format!(
                "JailbreakChangelogsApp/{} ({NODE_PLATFORM}; {NODE_ARCH})",
                app.package_info().version
            ));

            let resources = app.path().resource_dir()?;
            legacy::clear_electron_caches();
            #[cfg(windows)]
            {
                notify::register_windows_toast_identity(APP_USER_MODEL_ID, &resources.join("icon.png"));
                #[cfg(not(debug_assertions))]
                if let Err(e) = app.deep_link().register(PROTOCOL) {
                    eprintln!("[protocol] failed to register: {e}");
                }
                remove_velopack_install();
            }
            #[cfg(target_os = "linux")]
            {
                let icon = resources.join("icon.png");
                std::thread::spawn(move || ensure_linux_protocol_handler(&icon));
            }
            let _ = resources;

            create_main_window(&handle)?;
            if let Err(e) = sync_tray(&handle) {
                eprintln!("[tray] failed to create the tray icon: {e}");
            }
            analytics::init(&handle);
            scanner::init(&handle);
            overlay::init(&handle);
            discord::start();
            updater::start(&handle);
            tauri::async_runtime::spawn(refresh_devtools_access());

            let roblox_app = handle.clone();
            roblox::start(move |activity| {
                let _ = roblox_app.emit_to("main", "roblox:activity-changed", &activity);
                scanner::set_roblox_place(activity.place_id.clone());
                discord::set_roblox_activity(&activity);
            });

            let link_app = handle.clone();
            app.deep_link().on_open_url(move |event| {
                for url in event.urls() {
                    handle_protocol_url(&link_app, url.as_str());
                }
            });
            if let Some(urls) = app.deep_link().get_current().ok().flatten() {
                for url in urls {
                    handle_protocol_url(&handle, url.as_str());
                }
            }
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("error while building the app");

    app.run(|app, event| match event {
        #[cfg(windows)]
        RunEvent::WindowEvent { label, event: WindowEvent::CloseRequested { api, .. }, .. } if label == "main" && close_to_tray() => {
            api.prevent_close();
            hide_main(app);
        }
        #[cfg(target_os = "macos")]
        RunEvent::WindowEvent { label, event: WindowEvent::CloseRequested { api, .. }, .. } if label == "main" => {
            api.prevent_close();
            hide_main(app);
        }
        #[cfg(target_os = "macos")]
        RunEvent::Reopen { .. } => focus_main(app),
        RunEvent::WindowEvent { label, event: WindowEvent::Focused(false), .. } if label == "main" => {
            tauri::async_runtime::spawn(analytics::flush());
        }
        #[cfg(windows)]
        RunEvent::WindowEvent { label, event: WindowEvent::Resized(_), .. } if label == "main" => {
            if let Some(w) = main_window(app) {
                sync_memory_target(&w);
            }
        }
        RunEvent::ExitRequested { .. } => before_quit(),
        _ => {
            let _ = app;
        }
    });
}

#[cfg(test)]
mod tests {
    use super::{is_allowed_external_url, scaled_icon, with_default_handler, with_unread_dot};

    #[test]
    fn scales_icons_and_draws_the_unread_dot() {
        let big = tauri::image::Image::new_owned([10u8, 20, 30, 255].repeat(64 * 64), 64, 64);
        let small = scaled_icon(&big, 16);
        assert_eq!((small.width(), small.height()), (16, 16));
        assert!(small.rgba().chunks(4).all(|p| p == [10, 20, 30, 255]));
        let dotted = with_unread_dot(small.rgba().to_vec(), 16);
        let px = |x: u32, y: u32| dotted.rgba()[((y * 16 + x) * 4) as usize..][..4].to_vec();
        assert_eq!(px(12, 12), [0xf2, 0x3f, 0x43, 0xff]);
        assert_eq!(px(0, 0), [10, 20, 30, 255]);
    }

    #[test]
    fn sets_the_default_url_handler() {
        let mime = "x-scheme-handler/jailbreakchangelogs";
        assert_eq!(with_default_handler("", mime, "a.desktop"), "[Default Applications]\nx-scheme-handler/jailbreakchangelogs=a.desktop\n");
        let existing = "[Added Associations]\nx-scheme-handler/jailbreakchangelogs=old.desktop;\n\n[Default Applications]\ntext/html=firefox.desktop\nx-scheme-handler/jailbreakchangelogs=old.desktop\n";
        assert_eq!(
            with_default_handler(existing, mime, "a.desktop"),
            "[Added Associations]\nx-scheme-handler/jailbreakchangelogs=old.desktop;\n\n[Default Applications]\ntext/html=firefox.desktop\nx-scheme-handler/jailbreakchangelogs=a.desktop\n"
        );
        let other = "[Default Applications]\ntext/html=firefox.desktop\n";
        assert_eq!(with_default_handler(other, mime, "a.desktop"), "[Default Applications]\nx-scheme-handler/jailbreakchangelogs=a.desktop\ntext/html=firefox.desktop\n");
        let done = with_default_handler(other, mime, "a.desktop");
        assert_eq!(with_default_handler(&done, mime, "a.desktop"), done);
    }

    #[test]
    fn only_web_and_roblox_join_links_open_externally() {
        assert!(is_allowed_external_url("https://jailbreakchangelogs.com/values"));
        assert!(is_allowed_external_url("HTTP://example.com"));
        assert!(is_allowed_external_url("roblox://experiences/start?placeId=606849621&gameInstanceId=a1b2-c3_d4"));
        assert!(!is_allowed_external_url("roblox://experiences/start?placeId=606849621&gameInstanceId=a b"));
        assert!(!is_allowed_external_url("roblox://experiences/start?placeId=60x&gameInstanceId=a"));
        assert!(!is_allowed_external_url("file:///C:/Windows/System32/calc.exe"));
        assert!(!is_allowed_external_url("javascript:alert(1)"));
        assert!(!is_allowed_external_url("jailbreakchangelogs://auth?token=x"));
    }
}
