use std::fs;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Mutex, OnceLock};
use std::time::{Duration, Instant};

use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use tauri::{AppHandle, Emitter, Manager, WebviewUrl, WebviewWindowBuilder};
use tokio::sync::oneshot;

use crate::data_dir;

const MAX_WIDTH: u32 = 4000;
const MAX_HEIGHT: u32 = 3000;
const TRADING_PLACE_ID: &str = "9780994092";
#[cfg(windows)]
const ROBLOX_WINDOW_TITLE: &str = "Roblox";
const TRADE_MENU_WORDS: [&str; 3] = ["exit", "ready", "decline"];
const TRADE_WINDOW_LEFT_SPANS: f64 = 4.0;
const TRADE_WINDOW_TOP_SPANS: f64 = 2.9;

type Extent = (f64, f64, f64, f64);
const AUTO_SCAN_INTERVAL: Duration = Duration::from_millis(150);
const AUTO_IDLE_INTERVAL: Duration = Duration::from_millis(500);
const AUTO_IDLE_AFTER: u32 = 10;
const AUTO_SCAN_CHANGE_THRESHOLD: f64 = 2.0;
const OCR_IDLE_UNLOAD: Duration = Duration::from_secs(120);
const OCR_LOAD_RETRY_DELAY: Duration = Duration::from_millis(500);
const AUTO_SEARCH_INTERVAL: Duration = Duration::from_secs(1);
const AUTO_LOCK_LOST_SCANS: u32 = 10;
const PITY_PLACE_ID: &str = "606849621";
const PITY_POLL: Duration = Duration::from_millis(500);
const PITY_OCR_INTERVAL: Duration = Duration::from_secs(1);
const PITY_REARM_AFTER: Duration = Duration::from_millis(1500);
const PITY_MAX_ATTEMPTS: u32 = 3;
#[cfg(windows)]
const PITY_CROP_HALF_WIDTH: f64 = 0.35;
#[cfg(windows)]
const PITY_CROP_TOP: f64 = 0.03;
#[cfg(windows)]
const PITY_CROP_HEIGHT: f64 = 0.33;
const PITY_GATE_FRACTION: f64 = 0.01;

#[derive(Serialize, Deserialize, Clone, Copy, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ScanArea {
    display_id: f64,
    x: f64,
    y: f64,
    width: f64,
    height: f64,
}

#[derive(Serialize, Deserialize, Clone, Copy, PartialEq)]
pub struct AutoScanSettings {
    #[serde(default)]
    enabled: bool,
    #[serde(default = "pity_default")]
    pity: bool,
}

fn pity_default() -> bool {
    true
}

static APP: OnceLock<AppHandle> = OnceLock::new();
static SETTINGS: Mutex<Option<AutoScanSettings>> = Mutex::new(None);
static PLACE_ID: Mutex<Option<String>> = Mutex::new(None);
static AUTO_RUNNING: AtomicBool = AtomicBool::new(false);
static PITY_RUNNING: AtomicBool = AtomicBool::new(false);
static PITY_GENERATION: AtomicU64 = AtomicU64::new(0);
static OVERLAY_OPEN: AtomicBool = AtomicBool::new(false);
static AUTO_GENERATION: AtomicU64 = AtomicU64::new(0);
static PICKING: AtomicBool = AtomicBool::new(false);
static PICK_RESULT: Mutex<Option<oneshot::Sender<Option<(f64, f64, f64, f64)>>>> = Mutex::new(None);

#[cfg(not(all(target_os = "macos", target_arch = "x86_64")))]
mod engine {
    use super::*;
    use crate::ocr::{Image, Ocr};
    use std::io::{Cursor, Read};
    use std::path::PathBuf;

    #[derive(Deserialize)]
    struct Pack {
        url: String,
        sha256: String,
        size: u64,
        library: String,
    }

    const MODEL_FILES: [&str; 5] = ["det.onnx", "rec.onnx", "dict.txt", "NOTICE.md", "ONNXRUNTIME-LICENSE.txt"];
    #[cfg(target_os = "macos")]
    const PROVIDER: &str = "coreml";
    #[cfg(not(target_os = "macos"))]
    const PROVIDER: &str = "cpu";

    static OCR: Mutex<Option<(Ocr, Instant)>> = Mutex::new(None);
    static LOAD_FAILURE_REPORTED: AtomicBool = AtomicBool::new(false);
    static INSTALLING: tokio::sync::Mutex<()> = tokio::sync::Mutex::const_new(());

    fn pack() -> Option<Pack> {
        serde_json::from_str(env!("OCR_PACK")).ok()
    }

    fn packs_dir() -> Result<PathBuf, String> {
        let app = APP.get().ok_or("not ready")?;
        Ok(app.path().local_data_dir().map_err(|e| e.to_string())?.join("jailbreak-changelogs").join("ocr"))
    }

    fn install_dir(pack: &Pack) -> Result<PathBuf, String> {
        Ok(packs_dir()?.join(&pack.sha256[..16]))
    }

    fn installed(pack: &Pack) -> Option<PathBuf> {
        let dir = install_dir(pack).ok()?;
        let complete = ["det.onnx", "rec.onnx", "dict.txt", pack.library.as_str()].iter().all(|f| dir.join(f).is_file());
        complete.then_some(dir)
    }

    fn with_ocr<T>(f: impl FnOnce(&mut Ocr) -> T) -> Result<T, String> {
        let mut guard = OCR.lock().unwrap();
        if guard.is_none() {
            let pack = pack().ok_or("The scanner isn't included in this build.")?;
            let dir = installed(&pack).ok_or("The trade scanner hasn't been downloaded yet.")?;
            let load = || Ocr::load(&dir.join(&pack.library), &dir.join("det.onnx"), &dir.join("rec.onnx"), &dir.join("dict.txt"));
            let started = Instant::now();
            let loaded = load().or_else(|first| {
                eprintln!("[scanner] init failed, retrying: {first}");
                std::thread::sleep(OCR_LOAD_RETRY_DELAY);
                load().map_err(|second| (first, second))
            });
            match loaded {
                Ok(ocr) => {
                    *guard = Some((ocr, Instant::now()));
                    spawn_idle_unload();
                }
                Err((first, second)) => {
                    eprintln!("[scanner] init failed: {second}");
                    if !LOAD_FAILURE_REPORTED.swap(true, Ordering::SeqCst) {
                        crate::analytics::track(
                        "scanner_load_failed",
                        Some(json!({
                            "error": second.chars().take(300).collect::<String>(),
                            "first_error": first.chars().take(300).collect::<String>(),
                            "provider": PROVIDER,
                            "load_ms": started.elapsed().as_millis() as u64,
                        })),
                        );
                    }
                    return Err("The scanner couldn't start on this computer.".into());
                }
            }
        }
        let (ocr, used) = guard.as_mut().unwrap();
        *used = Instant::now();
        Ok(f(ocr))
    }

    fn spawn_idle_unload() {
        std::thread::spawn(|| loop {
            std::thread::sleep(Duration::from_secs(30));
            let mut guard = OCR.lock().unwrap();
            match guard.as_ref() {
                Some((_, used)) if used.elapsed() >= OCR_IDLE_UNLOAD => {
                    *guard = None;
                    return;
                }
                Some(_) => {}
                None => return,
            }
        });
    }

    pub fn status() -> Value {
        let Some(pack) = pack() else {
            return json!({ "available": false, "reason": "The scanner isn't included in this build." });
        };
        if installed(&pack).is_some() {
            std::thread::spawn(|| {
                let _ = with_ocr(|_| ());
            });
            json!({ "available": true, "provider": PROVIDER })
        } else {
            json!({ "available": false, "reason": "The trade scanner needs a one-time download.", "installSize": pack.size })
        }
    }

    async fn download(app: &AppHandle, pack: &Pack) -> Result<Vec<u8>, String> {
        let local = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("ocr-pack").join(format!("{}.zip", pack.sha256));
        if cfg!(debug_assertions) && local.is_file() {
            return fs::read(&local).map_err(|e| e.to_string());
        }
        let mut res = crate::api_client().get(&pack.url).timeout(Duration::from_secs(30 * 60)).send().await.map_err(|e| e.to_string())?;
        if !res.status().is_success() {
            return Err(format!("download failed ({})", res.status()));
        }
        let mut bytes = Vec::with_capacity(pack.size as usize);
        let mut last = 0u64;
        while let Some(chunk) = res.chunk().await.map_err(|e| e.to_string())? {
            bytes.extend_from_slice(&chunk);
            if bytes.len() as u64 > pack.size {
                return Err("download is larger than expected".into());
            }
            let percent = bytes.len() as u64 * 100 / pack.size.max(1);
            if percent != last {
                last = percent;
                let _ = app.emit_to("main", "scanner:install-progress", json!({ "transferred": bytes.len(), "total": pack.size }));
            }
        }
        Ok(bytes)
    }

    fn extract(pack: &Pack, bytes: Vec<u8>) -> Result<(), String> {
        let digest = ring::digest::digest(&ring::digest::SHA256, &bytes);
        let hex: String = digest.as_ref().iter().map(|b| format!("{b:02x}")).collect();
        if hex != pack.sha256 {
            return Err("the download didn't match its checksum".into());
        }
        let target = install_dir(pack)?;
        let staging = target.with_extension("partial");
        let _ = fs::remove_dir_all(&staging);
        fs::create_dir_all(&staging).map_err(|e| e.to_string())?;
        let mut archive = zip::ZipArchive::new(Cursor::new(bytes)).map_err(|e| e.to_string())?;
        for i in 0..archive.len() {
            let mut file = archive.by_index(i).map_err(|e| e.to_string())?;
            let name = file.name().to_owned();
            if name != pack.library && !MODEL_FILES.contains(&name.as_str()) {
                return Err(format!("unexpected file in scanner download: {name}"));
            }
            let mut data = Vec::with_capacity(file.size() as usize);
            file.read_to_end(&mut data).map_err(|e| e.to_string())?;
            fs::write(staging.join(&name), data).map_err(|e| e.to_string())?;
        }
        let _ = fs::remove_dir_all(&target);
        fs::rename(&staging, &target).map_err(|e| e.to_string())?;
        if let Ok(entries) = fs::read_dir(packs_dir()?) {
            for entry in entries.flatten() {
                if entry.path() != target {
                    let _ = fs::remove_dir_all(entry.path());
                }
            }
        }
        Ok(())
    }

    pub async fn install(app: AppHandle) -> Value {
        let _installing = INSTALLING.lock().await;
        let Some(pack) = pack() else { return status() };
        if installed(&pack).is_none() {
            let result = match download(&app, &pack).await {
                Ok(bytes) => tauri::async_runtime::spawn_blocking(move || {
                    let pack = pack;
                    extract(&pack, bytes)
                })
                .await
                .unwrap_or_else(|e| Err(e.to_string())),
                Err(e) => Err(e),
            };
            if let Err(e) = result {
                eprintln!("[scanner] install failed: {e}");
                crate::analytics::track("scanner_install_failed", Some(json!({ "error": e.chars().take(300).collect::<String>() })));
                return json!({ "available": false, "reason": "The scanner couldn't be downloaded. Please try again.", "installSize": pack_size() });
            }
        }
        status()
    }

    fn pack_size() -> u64 {
        pack().map_or(0, |p| p.size)
    }

    pub fn run(rgba: &[u8], width: u32, height: u32) -> Value {
        let img = Image { rgba, width: width as usize, height: height as usize };
        let started = Instant::now();
        match with_ocr(|ocr| ocr.scan(&img)) {
            Ok(Ok((detections, det, rec))) => json!({
                "ok": true,
                "width": width,
                "height": height,
                "detections": detections,
                "timings": {
                    "ocr_ms": started.elapsed().as_millis() as u64,
                    "det_ms": det.as_millis() as u64,
                    "rec_ms": rec.as_millis() as u64,
                },
            }),
            Ok(Err(e)) => {
                eprintln!("[scanner] scan failed: {e}");
                json!({ "ok": false, "code": "scan_failed", "message": "Couldn't read that area. Please try again." })
            }
            Err(reason) => json!({ "ok": false, "code": "unavailable", "message": reason }),
        }
    }
}

#[cfg(all(target_os = "macos", target_arch = "x86_64"))]
mod engine {
    use serde_json::{json, Value};
    use tauri::AppHandle;
    const REASON: &str = "Scanning needs a Mac with Apple silicon.";
    pub fn status() -> Value {
        json!({ "available": false, "reason": REASON })
    }
    pub async fn install(_: AppHandle) -> Value {
        status()
    }
    pub fn run(_: &[u8], _: u32, _: u32) -> Value {
        json!({ "ok": false, "code": "unavailable", "message": REASON })
    }
}

pub async fn status() -> Value {
    engine::status()
}

pub async fn install(app: AppHandle) -> Value {
    engine::install(app).await
}

async fn run_ocr(image: xcap::image::RgbaImage) -> Value {
    let (width, height) = image.dimensions();
    if width > MAX_WIDTH || height > MAX_HEIGHT {
        return json!({ "ok": false, "code": "image_too_large", "message": "That area is too large to scan." });
    }
    tauri::async_runtime::spawn_blocking(move || engine::run(image.as_raw(), width, height))
        .await
        .unwrap_or(Value::Null)
}

fn xcap_monitor_at(physical: (i32, i32), scale: f64) -> Option<xcap::Monitor> {
    let near = |a: i32, b: f64| (a as f64 - b).abs() <= 1.0;
    xcap::Monitor::all().ok()?.into_iter().find(|m| {
        let (x, y) = (m.x().unwrap_or(i32::MIN), m.y().unwrap_or(i32::MIN));
        (near(x, physical.0 as f64) && near(y, physical.1 as f64))
            || (near(x, physical.0 as f64 / scale) && near(y, physical.1 as f64 / scale))
    })
}

fn logical_width(app: &AppHandle, monitor: &xcap::Monitor) -> Option<f64> {
    app.available_monitors().ok()?.into_iter().find_map(|m| {
        let scale = m.scale_factor();
        let pos = (m.position().x, m.position().y);
        let same = xcap_monitor_at(pos, scale).is_some_and(|x| x.id().ok() == monitor.id().ok());
        same.then(|| m.size().width as f64 / scale)
    })
}

fn find_monitor(display_id: f64) -> Option<xcap::Monitor> {
    let monitors = xcap::Monitor::all().ok()?;
    let index = monitors
        .iter()
        .position(|m| m.id().ok().map(f64::from) == Some(display_id))
        .or_else(|| (monitors.len() == 1).then_some(0))
        .or_else(|| monitors.iter().position(|m| m.is_primary().unwrap_or(false)))?;
    monitors.into_iter().nth(index)
}

fn pixels_per_point(monitor: &xcap::Monitor, pixel_width: u32) -> Option<f64> {
    Some(pixel_width as f64 / logical_width(APP.get()?, monitor)?)
}

fn area_rect(area: &ScanArea, k: f64, max_w: u32, max_h: u32) -> Option<(u32, u32, u32, u32)> {
    let x = (area.x * k).round().max(0.0) as u32;
    let y = (area.y * k).round().max(0.0) as u32;
    let w = ((area.width * k).round() as u32).min(max_w.saturating_sub(x));
    let h = ((area.height * k).round() as u32).min(max_h.saturating_sub(y));
    (w > 0 && h > 0).then_some((x, y, w, h))
}

struct Frozen {
    image: xcap::image::RgbaImage,
    k: f64,
    took: Duration,
}

fn capture_monitor(display_id: f64) -> Option<Frozen> {
    let started = Instant::now();
    let monitor = find_monitor(display_id)?;
    let image = monitor.capture_image().ok()?;
    let k = pixels_per_point(&monitor, image.width())?;
    Some(Frozen { image, k, took: started.elapsed() })
}

fn crop_frozen(frozen: &Frozen, area: &ScanArea) -> Option<xcap::image::RgbaImage> {
    let (x, y, w, h) = area_rect(area, frozen.k, frozen.image.width(), frozen.image.height())?;
    Some(xcap::image::imageops::crop_imm(&frozen.image, x, y, w, h).to_image())
}

fn capture_area(area: &ScanArea) -> Option<xcap::image::RgbaImage> {
    #[cfg(windows)]
    {
        let monitor = find_monitor(area.display_id)?;
        let (width, height) = (monitor.width().ok()?, monitor.height().ok()?);
        let (x, y, w, h) = area_rect(area, pixels_per_point(&monitor, width)?, width, height)?;
        monitor.capture_region(x, y, w, h).ok()
    }
    #[cfg(not(windows))]
    {
        crop_frozen(&capture_monitor(area.display_id)?, area)
    }
}

pub fn pick_done(rect: Option<(f64, f64, f64, f64)>) {
    let valid = rect.filter(|(x, y, w, h)| [*x, *y, *w, *h].iter().all(|v| v.is_finite() && *v >= 0.0));
    if let Some(tx) = PICK_RESULT.lock().unwrap().take() {
        let _ = tx.send(valid);
    }
}

async fn pick_area(app: &AppHandle) -> Option<(ScanArea, Option<Frozen>)> {
    if PICKING.swap(true, Ordering::SeqCst) {
        return None;
    }
    let result = async {
        let cursor = app.cursor_position().ok()?;
        let monitor = app.monitor_from_point(cursor.x, cursor.y).ok().flatten().or_else(|| app.primary_monitor().ok().flatten())?;
        let (pos, size, scale) = (*monitor.position(), *monitor.size(), monitor.scale_factor());
        let display_id = xcap_monitor_at((pos.x, pos.y), scale)?.id().ok()? as f64;
        let frozen = tauri::async_runtime::spawn_blocking(move || capture_monitor(display_id)).await.ok().flatten();
        let (tx, rx) = oneshot::channel();
        *PICK_RESULT.lock().unwrap() = Some(tx);
        let builder = WebviewWindowBuilder::new(app, "picker", WebviewUrl::App("picker.html".into()))
            .title("Select an area")
            .decorations(false)
            .transparent(true)
            .always_on_top(true)
            .skip_taskbar(true)
            .resizable(false)
            .shadow(false)
            .visible(false);
        #[cfg(windows)]
        let builder = builder
            .additional_browser_args(crate::WEBVIEW2_ARGS)
            .scroll_bar_style(tauri::webview::ScrollBarStyle::FluentOverlay)
            .data_directory(crate::webview2_data_dir(app).ok()?);
        let overlay = builder.build().ok()?;
        let _ = overlay.set_position(pos);
        let _ = overlay.set_size(size);
        let _ = overlay.show();
        let _ = overlay.set_focus();
        overlay.on_window_event(|e| {
            if matches!(e, tauri::WindowEvent::Destroyed) {
                pick_done(None);
            }
        });
        let rect = rx.await.ok().flatten();
        let _ = overlay.destroy();
        let (x, y, width, height) = rect?;
        Some((ScanArea { display_id, x, y, width, height }, frozen))
    }
    .await;
    PICKING.store(false, Ordering::SeqCst);
    result
}

async fn with_app_hidden<T>(app: &AppHandle, f: impl std::future::Future<Output = T>) -> T {
    let main = app.get_webview_window("main");
    if let Some(w) = &main {
        let _ = w.minimize();
        tokio::time::sleep(Duration::from_millis(250)).await;
    }
    let result = f.await;
    if let Some(w) = &main {
        let _ = w.unminimize();
        let _ = w.set_focus();
    }
    result
}

pub async fn snip(app: AppHandle) -> Value {
    let captured = with_app_hidden(&app, async {
        let (area, frozen) = pick_area(&app).await?;
        Some(match frozen {
            Some(frozen) => crop_frozen(&frozen, &area).map(|image| (image, frozen.took)),
            None => {
                tokio::time::sleep(Duration::from_millis(150)).await;
                tauri::async_runtime::spawn_blocking(move || {
                    let started = Instant::now();
                    capture_area(&area).map(|image| (image, started.elapsed()))
                })
                .await
                .ok()
                .flatten()
            }
        })
    })
    .await;
    match captured {
        None => Value::Null,
        Some(None) => json!({ "ok": false, "code": "capture_failed", "message": "Couldn't capture the screen." }),
        Some(Some((image, took))) => with_capture_ms(run_ocr(image).await, took),
    }
}

fn with_capture_ms(mut result: Value, took: Duration) -> Value {
    if result["ok"] == true {
        result["timings"]["capture_ms"] = json!(took.as_millis() as u64);
    }
    result
}

pub fn get_auto() -> AutoScanSettings {
    *SETTINGS.lock().unwrap().get_or_insert_with(|| {
        fs::read(data_dir().join("scanner.json"))
            .ok()
            .and_then(|b| serde_json::from_slice(&b).ok())
            .unwrap_or(AutoScanSettings { enabled: false, pity: true })
    })
}

fn save(next: AutoScanSettings) -> AutoScanSettings {
    *SETTINGS.lock().unwrap() = Some(next);
    if let Err(e) = fs::write(data_dir().join("scanner.json"), serde_json::to_vec(&next).unwrap()) {
        eprintln!("[scanner] failed to save settings: {e}");
    }
    update_auto_scan();
    update_pity_scan();
    next
}

pub fn set_auto_enabled(enabled: bool) -> AutoScanSettings {
    save(AutoScanSettings { enabled, ..get_auto() })
}

pub fn set_pity_enabled(pity: bool) -> AutoScanSettings {
    save(AutoScanSettings { pity, ..get_auto() })
}

fn fingerprint(image: &xcap::image::RgbaImage) -> Vec<u8> {
    let (w, h) = image.dimensions();
    let (tw, th) = (96u32.min(w), (h * 96.min(w) / w.max(1)).max(1));
    let mut grey = Vec::with_capacity((tw * th) as usize);
    for ty in 0..th {
        for tx in 0..tw {
            let p = image.get_pixel(tx * w / tw, ty * h / th).0;
            grey.push(((p[0] as u32 + p[1] as u32 + p[2] as u32) / 3) as u8);
        }
    }
    grey
}

fn same_frame(a: &[u8], b: &[u8]) -> bool {
    a.len() == b.len() && !a.is_empty() && {
        let diff: u64 = a.iter().zip(b).map(|(x, y)| (*x as i32 - *y as i32).unsigned_abs() as u64).sum();
        (diff as f64 / a.len() as f64) < AUTO_SCAN_CHANGE_THRESHOLD
    }
}

type Origin = (i32, i32);

#[cfg(windows)]
fn roblox_window() -> Option<xcap::Window> {
    xcap::Window::all().ok()?.into_iter().find(|w| w.title().is_ok_and(|t| t == ROBLOX_WINDOW_TITLE))
}

#[cfg(windows)]
pub fn roblox_point() -> Option<(f64, f64)> {
    let w = roblox_window().filter(|w| !w.is_minimized().unwrap_or(true))?;
    Some(((w.x().ok()? + w.width().ok()? as i32 / 2) as f64, (w.y().ok()? + w.height().ok()? as i32 / 2) as f64))
}

#[cfg(not(windows))]
pub fn roblox_point() -> Option<(f64, f64)> {
    None
}

#[cfg(windows)]
fn capture_roblox() -> Option<(xcap::image::RgbaImage, Origin)> {
    let window = roblox_window()?;
    if window.is_minimized().unwrap_or(true) {
        return None;
    }
    let overlay = OVERLAY_OPEN.load(Ordering::SeqCst);
    if !overlay && window.is_focused().unwrap_or(false) {
        if let Some(captured) = capture_window_region(&window) {
            return Some(captured);
        }
    }
    let image = window.capture_image().ok()?;
    if overlay || !fingerprint(&image).iter().all(|&p| p < 4) {
        return Some((image, (window.x().ok()?, window.y().ok()?)));
    }
    capture_window_region(&window)
}

#[cfg(windows)]
fn capture_window_region(window: &xcap::Window) -> Option<(xcap::image::RgbaImage, Origin)> {
    let monitor = window.current_monitor().ok()?;
    let (mx, my) = (monitor.x().ok()?, monitor.y().ok()?);
    let x = (window.x().ok()? - mx).max(0) as u32;
    let y = (window.y().ok()? - my).max(0) as u32;
    let w = window.width().ok()?.min(monitor.width().ok()?.saturating_sub(x));
    let h = window.height().ok()?.min(monitor.height().ok()?.saturating_sub(y));
    Some((monitor.capture_region(x, y, w, h).ok()?, (mx + x as i32, my + y as i32)))
}

#[cfg(not(windows))]
fn capture_roblox() -> Option<(xcap::image::RgbaImage, Origin)> {
    None
}

fn trade_menu_extent(result: &Value) -> Option<Extent> {
    let (width, height) = (result["width"].as_f64()?, result["height"].as_f64()?);
    let buttons: Vec<&Value> = result["detections"]
        .as_array()?
        .iter()
        .filter(|d| {
            let text = d["text"].as_str().unwrap_or_default().to_lowercase();
            let word = text.split('(').next().unwrap_or_default().trim();
            d["conf"].as_f64().unwrap_or(0.0) > 0.5 && TRADE_MENU_WORDS.contains(&word)
        })
        .collect();
    if buttons.is_empty() {
        return None;
    }
    let max = |key: &str| buttons.iter().filter_map(|d| d[key].as_f64()).fold(0.0, f64::max);
    let min = |key: &str| buttons.iter().filter_map(|d| d[key].as_f64()).fold(f64::INFINITY, f64::min);
    let button_height = buttons.iter().filter_map(|d| Some(d["y1"].as_f64()? - d["y0"].as_f64()?)).fold(0.0, f64::max);
    let span = max("x1") - min("x0");
    let paired = buttons.iter().any(|d| {
        let text = d["text"].as_str().unwrap_or_default().to_lowercase();
        text.starts_with("exit") || text.starts_with("ready")
    });
    if !paired {
        return Some((0.0, 0.0, 1.0, (max("y1") + button_height).min(height) / height));
    }
    let (left, top) = if span > button_height * 3.0 {
        (min("x0") - span * TRADE_WINDOW_LEFT_SPANS, min("y0") - span * TRADE_WINDOW_TOP_SPANS)
    } else {
        (0.0, 0.0)
    };
    let right = (max("x1") + button_height * 1.5).min(width);
    let bottom = (max("y1") + button_height).min(height);
    Some((left.max(0.0) / width, top.max(0.0) / height, right / width, bottom / height))
}

fn crop_extent(
    (image, (ox, oy)): &(xcap::image::RgbaImage, Origin),
    (fx0, fy0, fx1, fy1): Extent,
) -> Option<(xcap::image::RgbaImage, Origin)> {
    let (iw, ih) = (image.width() as f64, image.height() as f64);
    let (x, y) = ((iw * fx0).round() as u32, (ih * fy0).round() as u32);
    let w = ((iw * fx1).round() as u32).min(image.width()).saturating_sub(x);
    let h = ((ih * fy1).round() as u32).min(image.height()).saturating_sub(y);
    (w > 0 && h > 0).then(|| (xcap::image::imageops::crop_imm(image, x, y, w, h).to_image(), (ox + x as i32, oy + y as i32)))
}

fn with_origin(mut result: Value, (x, y): Origin) -> Value {
    if result["ok"] == true {
        result["origin"] = json!([x, y]);
    }
    result
}

fn update_auto_scan() {
    let should_run = OVERLAY_OPEN.load(Ordering::SeqCst)
        || (get_auto().enabled && PLACE_ID.lock().unwrap().as_deref() == Some(TRADING_PLACE_ID));
    if should_run == AUTO_RUNNING.swap(should_run, Ordering::SeqCst) {
        return;
    }
    let generation = AUTO_GENERATION.fetch_add(1, Ordering::SeqCst) + 1;
    if !should_run {
        return;
    }
    let Some(app) = APP.get().cloned() else { return };
    tauri::async_runtime::spawn(async move {
        let mut last: Option<(Vec<u8>, Value)> = None;
        let mut lock: Option<Extent> = None;
        let mut misses = 0;
        let mut searched_at: Option<Instant> = None;
        let mut unchanged = 0u32;
        while AUTO_GENERATION.load(Ordering::SeqCst) == generation {
            tokio::time::sleep(if unchanged >= AUTO_IDLE_AFTER { AUTO_IDLE_INTERVAL } else { AUTO_SCAN_INTERVAL }).await;
            if lock.is_none() && searched_at.is_some_and(|t| t.elapsed() < AUTO_SEARCH_INTERVAL) {
                continue;
            }
            let started = Instant::now();
            let Some(window) = tauri::async_runtime::spawn_blocking(capture_roblox).await.ok().flatten() else { continue };
            let Some(captured) = (match lock {
                Some(extent) => crop_extent(&window, extent),
                None => Some(window),
            }) else {
                lock = None;
                continue;
            };
            let took = started.elapsed();
            let print = fingerprint(&captured.0);
            let still = matches!(&last, Some((prev, _)) if same_frame(prev, &print));
            unchanged = if still { unchanged.saturating_add(1) } else { 0 };
            let result = match &last {
                Some((_, result)) if still => result.clone(),
                _ if lock.is_none() => {
                    searched_at = Some(Instant::now());
                    let mut result = with_origin(with_capture_ms(run_ocr(captured.0.clone()).await, took), captured.1);
                    lock = trade_menu_extent(&result);
                    misses = 0;
                    if let Some((trade, origin)) = lock.and_then(|extent| crop_extent(&captured, extent)) {
                        result = with_origin(with_capture_ms(run_ocr(trade).await, took), origin);
                    }
                    if result["ok"] == true {
                        result["scope"] = json!(if lock.is_some() { "trade" } else { "window" });
                    }
                    result
                }
                _ => {
                    let mut result = with_origin(with_capture_ms(run_ocr(captured.0).await, took), captured.1);
                    if result["ok"] == true {
                        result["scope"] = json!("trade");
                    }
                    if trade_menu_extent(&result).is_some() {
                        misses = 0;
                    } else {
                        misses += 1;
                        if misses >= AUTO_LOCK_LOST_SCANS {
                            lock = None;
                        }
                    }
                    result
                }
            };
            let _ = app.emit("scanner:auto-result", &result);
            last = Some((print, result));
        }
    });
}

#[cfg(windows)]
fn capture_banner() -> Option<xcap::image::RgbaImage> {
    let window = roblox_window()?;
    if window.is_minimized().unwrap_or(true) || !window.is_focused().unwrap_or(false) {
        return None;
    }
    let monitor = window.current_monitor().ok()?;
    let (mw, mh) = (monitor.width().ok()? as f64, monitor.height().ok()? as f64);
    let (ww, wh) = (window.width().ok()? as f64, window.height().ok()? as f64);
    let wx = (window.x().ok()? - monitor.x().ok()?) as f64;
    let wy = (window.y().ok()? - monitor.y().ok()?) as f64;
    let x = (wx + ww / 2.0 - wh * PITY_CROP_HALF_WIDTH).max(0.0);
    let y = (wy + wh * PITY_CROP_TOP).max(0.0);
    let w = (wh * PITY_CROP_HALF_WIDTH * 2.0).min(mw - x);
    let h = (wh * PITY_CROP_HEIGHT).min(mh - y);
    if w < 1.0 || h < 1.0 {
        return None;
    }
    monitor.capture_region(x as u32, y as u32, w as u32, h as u32).ok()
}

#[cfg(not(windows))]
fn capture_banner() -> Option<xcap::image::RgbaImage> {
    None
}

fn has_banner(image: &xcap::image::RgbaImage) -> bool {
    let lilac = image
        .pixels()
        .filter(|p| {
            let (r, g, b) = (p.0[0] as i32, p.0[1] as i32, p.0[2] as i32);
            r > 170 && b > 220 && (91..200).contains(&g) && b - g > 50 && r - g > 30
        })
        .count();
    lilac as f64 >= image.width() as f64 * image.height() as f64 * PITY_GATE_FRACTION
}

fn update_pity_scan() {
    let should_run = cfg!(windows)
        && get_auto().pity
        && !OVERLAY_OPEN.load(Ordering::SeqCst)
        && PLACE_ID.lock().unwrap().as_deref() == Some(PITY_PLACE_ID);
    if should_run == PITY_RUNNING.swap(should_run, Ordering::SeqCst) {
        return;
    }
    let generation = PITY_GENERATION.fetch_add(1, Ordering::SeqCst) + 1;
    if !should_run {
        return;
    }
    let Some(app) = APP.get().cloned() else { return };
    tauri::async_runtime::spawn(async move {
        let mut attempts = 0;
        let mut last_ocr: Option<Instant> = None;
        let mut gone_since: Option<Instant> = None;
        while PITY_GENERATION.load(Ordering::SeqCst) == generation {
            tokio::time::sleep(PITY_POLL).await;
            let Some(crop) = tauri::async_runtime::spawn_blocking(capture_banner).await.ok().flatten() else { continue };
            if !has_banner(&crop) {
                if gone_since.get_or_insert_with(Instant::now).elapsed() >= PITY_REARM_AFTER {
                    attempts = 0;
                }
                continue;
            }
            gone_since = None;
            if attempts >= PITY_MAX_ATTEMPTS || last_ocr.is_some_and(|t| t.elapsed() < PITY_OCR_INTERVAL) {
                continue;
            }
            attempts += 1;
            last_ocr = Some(Instant::now());
            let result = run_ocr(crop).await;
            if result["ok"] == true {
                let _ = app.emit("pity:scan", &result["detections"]);
            }
        }
    });
}

pub fn init(app: &AppHandle) {
    let _ = APP.set(app.clone());
    update_auto_scan();
    update_pity_scan();
}

pub fn set_overlay_open(open: bool) {
    OVERLAY_OPEN.store(open, Ordering::SeqCst);
    update_auto_scan();
    update_pity_scan();
}

pub fn set_roblox_place(place_id: Option<String>) {
    *PLACE_ID.lock().unwrap() = place_id;
    update_auto_scan();
    update_pity_scan();
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_electron_scanner_json() {
        let s: AutoScanSettings =
            serde_json::from_str(r#"{"enabled":true,"area":{"displayId":2528732444,"x":10,"y":20.5,"width":300,"height":200}}"#).unwrap();
        assert!(s.enabled);
        let empty: AutoScanSettings = serde_json::from_str("{}").unwrap();
        assert!(!empty.enabled && empty.pity);
    }

    #[test]
    fn spots_the_pity_banner_by_its_colour() {
        let mut image = xcap::image::RgbaImage::from_pixel(100, 100, xcap::image::Rgba([20, 20, 20, 255]));
        assert!(!has_banner(&image));
        for x in 0..100 {
            image.put_pixel(x, 0, xcap::image::Rgba([203, 145, 234, 255]));
        }
        assert!(has_banner(&image));
    }

    #[test]
    fn locks_onto_the_trade_buttons() {
        let det = |text: &str, x0: f64, y0: f64, x1: f64, y1: f64| json!({ "text": text, "conf": 0.9, "x0": x0, "y0": y0, "x1": x1, "y1": y1 });
        let result = json!({
            "width": 1480,
            "height": 942,
            "detections": [det("VEHICLE", 472.0, 353.0, 538.0, 381.0), det("EXIT (3)", 1207.0, 869.0, 1264.0, 905.0), det("READY", 1344.0, 869.0, 1425.0, 904.0)],
        });
        let (x0, y0, x1, y1) = trade_menu_extent(&result).unwrap();
        let near = |a: f64, b: f64| (a - b).abs() < 0.01;
        assert!(near(x0 * 1480.0, 335.0) && near(y0 * 942.0, 236.8) && near(x1 * 1480.0, 1479.0) && near(y1 * 942.0, 941.0));
        let lone = json!({ "width": 1480, "height": 942, "detections": [det("READY", 1344.0, 869.0, 1425.0, 904.0)] });
        assert_eq!(trade_menu_extent(&lone).unwrap().0, 0.0);
        let countdown = json!({ "width": 1840, "height": 1176, "detections": [det("DECLINE", 1364.0, 1094.0, 1517.0, 1144.0), det("WA", 1599.0, 1098.0, 1659.0, 1140.0)] });
        let (x0, y0, x1, y1) = trade_menu_extent(&countdown).unwrap();
        assert!(x0 == 0.0 && y0 == 0.0 && x1 == 1.0 && near(y1 * 1176.0, 1176.0));
        let no_menu = json!({ "width": 100, "height": 100, "detections": [det("ACCEPT", 0.0, 0.0, 10.0, 10.0)] });
        assert!(trade_menu_extent(&no_menu).is_none());
    }

    #[test]
    fn detects_unchanged_frames() {
        assert!(same_frame(&[10, 10, 10], &[11, 9, 10]));
        assert!(!same_frame(&[10, 10, 10], &[20, 20, 20]));
        assert!(!same_frame(&[], &[]));
    }
}
