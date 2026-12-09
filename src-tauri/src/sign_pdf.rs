use crate::{
    conversion::{destination_path, save_destination, Runtime as Conversion},
    engine::OutputFormat,
    pdf::sign::{self, DocumentInfo, TextBox},
    process::{Control, Result},
};
pub mod signatures;

use crate::pdf::sign::drawing::{self, PageStroke};
use crate::pdf::sign::signature::{self, AssetInfo, Placed, Placement};
use serde::Serialize;
use std::{
    fs::File,
    path::PathBuf,
    sync::{
        atomic::{AtomicBool, AtomicU32, Ordering},
        Arc, Mutex,
    },
};
use tauri::{Emitter, Manager, WebviewUrl, WebviewWindow, WebviewWindowBuilder};

const LABEL: &str = "sign-pdf";

#[derive(Default)]
pub struct Runtime {
    opening: AtomicBool,
    next_ticket: AtomicU32,
    document: Mutex<Option<Arc<EditorDocument>>>,
    drafts: DraftSlot,
    export: Mutex<Export>,
}

struct Source {
    path: PathBuf,
    file: File,
    info: DocumentInfo,
    name: String,
}

struct EditorDocument {
    source: Arc<Source>,
    ready: AtomicBool,
    rendering: AtomicBool,
    staging: AtomicBool,
    return_to_main: AtomicBool,
    signatures: signatures::Assets,
}

struct Draft {
    source: Arc<Source>,
    boxes: Vec<TextBox>,
    signatures: Vec<Placed>,
    drawings: Vec<PageStroke>,
}

#[derive(Default)]
struct DraftSlot(Mutex<Option<Arc<Draft>>>);

impl DraftSlot {
    fn current(&self) -> Option<Arc<Draft>> {
        self.0.lock().unwrap().clone()
    }

    fn stage(
        &self,
        source: Arc<Source>,
        boxes: Vec<TextBox>,
        signatures: Vec<Placed>,
        drawings: Vec<PageStroke>,
    ) {
        *self.0.lock().unwrap() = Some(Arc::new(Draft {
            source,
            boxes,
            signatures,
            drawings,
        }));
    }

    fn clear(&self) {
        self.0.lock().unwrap().take();
    }

    fn on_published(&self, published: &Arc<Draft>) {
        let mut current = self.0.lock().unwrap();
        if current
            .as_ref()
            .is_some_and(|item| Arc::ptr_eq(item, published))
        {
            current.take();
        }
    }
}

#[derive(Default)]
enum Export {
    #[default]
    Idle,
    Choosing,
    Waiting(Work),
    Running {
        ticket: u32,
        control: Arc<Control>,
    },
}

struct Work {
    ticket: u32,
    path: PathBuf,
    draft: Arc<Draft>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct EditorInfo {
    name: String,
    #[serde(flatten)]
    info: DocumentInfo,
    boxes: Vec<TextBox>,
    signatures: Vec<Placement>,
    signature_assets: Vec<AssetInfo>,
    drawings: Vec<PageStroke>,
}

#[derive(Serialize)]
pub struct SaveTicket {
    ticket: u32,
    name: String,
    source: String,
    destination: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct State {
    staged: bool,
    editor_open: bool,
    exporting: bool,
}

struct ClearFlag<'a>(&'a AtomicBool);
impl Drop for ClearFlag<'_> {
    fn drop(&mut self) {
        self.0.store(false, Ordering::SeqCst);
    }
}

impl Runtime {
    fn editor_open(&self) -> bool {
        self.opening.load(Ordering::SeqCst) || self.document.lock().unwrap().is_some()
    }
}

fn announce(app: &tauri::AppHandle) {
    let _ = app.emit_to("main", "sign-pdf-state-changed", ());
}

fn document(app: &tauri::AppHandle) -> Result<Arc<EditorDocument>> {
    app.state::<Runtime>()
        .document
        .lock()
        .unwrap()
        .clone()
        .ok_or_else(|| "The editor document is no longer available.".into())
}

fn check_window(window: &WebviewWindow, label: &str) -> Result<()> {
    if window.label() == label {
        Ok(())
    } else {
        Err("This window cannot access that PDF command.".into())
    }
}

fn bring_forward(window: &WebviewWindow) {
    if window.is_minimized().unwrap_or(true) {
        let _ = window.unminimize();
    }
    let _ = window.set_focus();
}

pub fn has_staged_draft(app: &tauri::AppHandle) -> bool {
    app.state::<Runtime>().drafts.current().is_some()
}

pub fn resolve_before_exit(app: &tauri::AppHandle) -> bool {
    if let Some(editor) = app.get_webview_window(LABEL) {
        bring_forward(&editor);
        if editor_ready(app) {
            let _ = app.emit_to(LABEL, "sign-pdf-close-requested", true);
        } else {
            let _ = editor.close();
        }
        return true;
    }
    let state = app.state::<Runtime>();
    // The native Save dialog must settle before starting app shutdown.
    state.opening.load(Ordering::SeqCst)
        || matches!(*state.export.lock().unwrap(), Export::Choosing)
}

fn editor_ready(app: &tauri::AppHandle) -> bool {
    document(app).is_ok_and(|doc| doc.ready.load(Ordering::SeqCst))
}

pub fn window_event(window: &tauri::Window, event: &tauri::WindowEvent) {
    if window.label() != LABEL {
        return;
    }
    match event {
        tauri::WindowEvent::CloseRequested { api, .. } if editor_ready(window.app_handle()) => {
            api.prevent_close();
            let _ = window
                .app_handle()
                .emit_to(LABEL, "sign-pdf-close-requested", false);
        }
        tauri::WindowEvent::DragDrop(event) => signatures::drag_drop(window, event),
        tauri::WindowEvent::Destroyed => {
            let app = window.app_handle();
            let document = window.state::<Runtime>().document.lock().unwrap().take();
            announce(app);
            if document.is_some_and(|doc| doc.return_to_main.load(Ordering::SeqCst)) {
                if let Some(main) = app.get_webview_window("main") {
                    // Restore focus after Windows finishes destroying the editor.
                    let _ = app.run_on_main_thread(move || bring_forward(&main));
                }
            }
        }
        _ => {}
    }
}

#[tauri::command]
pub async fn probe_sign_pdf(window: WebviewWindow, input_path: String) -> Result<usize> {
    check_window(&window, "main")?;
    let core = window.state::<Conversion>().core.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let lease = core.inspect()?;
        let source = sign::open_source(&core.authorize(&input_path)?)?;
        Ok(sign::inspect_source(&source, &lease.control)?.pages.len())
    })
    .await
    .map_err(|_| "Could not validate the PDF.")?
}

#[tauri::command]
pub async fn open_sign_pdf(window: WebviewWindow, input_path: String) -> Result<()> {
    check_window(&window, "main")?;
    let app = window.app_handle().clone();
    if let Some(editor) = app.get_webview_window(LABEL) {
        bring_forward(&editor);
        return Ok(());
    }
    let state = app.state::<Runtime>();
    if state.opening.swap(true, Ordering::SeqCst) {
        return Ok(());
    }
    let opening = ClearFlag(&state.opening);
    if crate::session::is_closing(&app) {
        return Err("The application is closing.".into());
    }
    if !matches!(*state.export.lock().unwrap(), Export::Idle) {
        return Err("Wait for the PDF export to finish before opening the editor.".into());
    }
    let staged = state.drafts.current();
    let assets = signatures::Assets::reopen(
        staged
            .as_ref()
            .map_or(&[], |draft| draft.signatures.as_slice()),
    );
    let core = app.state::<Conversion>().core.clone();
    let source = tauri::async_runtime::spawn_blocking(move || -> Result<_> {
        let lease = core.inspect()?;
        let path = core.authorize(&input_path)?;
        sign::font_metrics()?;
        if let Some(draft) = staged {
            if draft.source.path != path {
                return Err("Replace the current selection before editing a different PDF.".into());
            }
            return Ok(draft.source.clone());
        }
        let file = sign::open_source(&path)?;
        let info = sign::inspect_source(&file, &lease.control)?;
        let name = path
            .file_name()
            .unwrap_or_default()
            .to_string_lossy()
            .into_owned();
        Ok(Arc::new(Source {
            path,
            file,
            info,
            name,
        }))
    })
    .await
    .map_err(|_| "Could not open the PDF.")??;

    *state.document.lock().unwrap() = Some(Arc::new(EditorDocument {
        source,
        ready: AtomicBool::new(false),
        rendering: AtomicBool::new(false),
        staging: AtomicBool::new(false),
        return_to_main: AtomicBool::new(false),
        signatures: assets,
    }));
    let opened = WebviewWindowBuilder::new(&app, LABEL, WebviewUrl::App("sign-pdf.html".into()))
        .title("Sign PDF · ClipClipGO")
        .decorations(true)
        .visible(false)
        .min_inner_size(540.0, 400.0)
        .inner_size(1100.0, 820.0)
        .on_navigation(|url| {
            url.path() == "/sign-pdf.html"
                && (matches!(
                    (url.scheme(), url.host_str()),
                    ("tauri", Some("localhost")) | ("http" | "https", Some("tauri.localhost"))
                ) || (cfg!(debug_assertions)
                    && url.scheme() == "http"
                    && url.host_str() == Some("127.0.0.1")
                    && url.port() == Some(1420)))
        })
        .build();
    let editor = opened.map_err(|error| {
        state.document.lock().unwrap().take();
        format!("Could not create the Sign PDF window: {error}")
    })?;
    let monitor = window
        .current_monitor()
        .ok()
        .flatten()
        .or_else(|| editor.primary_monitor().ok().flatten());
    if let Some(monitor) = monitor {
        let _ = crate::startup_position::center_on_monitor(&editor, &monitor, true);
    }
    if let Err(error) = editor.show() {
        state.document.lock().unwrap().take();
        let _ = editor.destroy();
        return Err(format!("Could not show the Sign PDF window: {error}"));
    }
    let _ = editor.set_focus();
    drop(opening);
    announce(&app);
    Ok(())
}

#[tauri::command]
pub fn sign_pdf_document(window: WebviewWindow) -> Result<EditorInfo> {
    check_window(&window, LABEL)?;
    let doc = document(window.app_handle())?;
    let state = window.state::<Runtime>();
    let draft = state
        .drafts
        .current()
        .filter(|draft| Arc::ptr_eq(&draft.source, &doc.source));
    let (boxes, signatures, drawings) = draft.map_or_else(Default::default, |draft| {
        (
            draft.boxes.clone(),
            draft
                .signatures
                .iter()
                .map(|signature| signature.placement.clone())
                .collect(),
            draft.drawings.clone(),
        )
    });
    doc.ready.store(true, Ordering::SeqCst);
    Ok(EditorInfo {
        name: doc.source.name.clone(),
        info: doc.source.info.clone(),
        boxes,
        signatures,
        signature_assets: doc.signatures.details(),
        drawings,
    })
}

#[tauri::command]
pub fn sign_pdf_font(window: WebviewWindow) -> Result<Vec<sign::FontMetrics>> {
    check_window(&window, LABEL)?;
    document(window.app_handle())?;
    sign::font_metrics()
}

#[tauri::command]
pub async fn render_sign_pdf_page(
    window: WebviewWindow,
    page: u16,
    edge: u16,
    include_text: bool,
) -> Result<sign::PagePreview> {
    check_window(&window, LABEL)?;
    let doc = document(window.app_handle())?;
    let core = window.state::<Conversion>().core.clone();
    tauri::async_runtime::spawn_blocking(move || {
        if doc.rendering.swap(true, Ordering::SeqCst) {
            return Err("Another page preview is loading.".into());
        }
        let _rendering = ClearFlag(&doc.rendering);
        let lease = core.inspect()?;
        sign::render(&doc.source.file, page, edge, include_text, &lease.control)
    })
    .await
    .map_err(|_| "Could not render the PDF page.")?
}

#[tauri::command]
pub async fn stage_sign_pdf_draft(
    window: WebviewWindow,
    boxes: Vec<TextBox>,
    signatures: Vec<Placement>,
    drawings: Vec<PageStroke>,
) -> Result<()> {
    check_window(&window, LABEL)?;
    let app = window.app_handle();
    let result = stage_editor_draft(app, boxes, signatures, drawings).await;
    if let Err(error) = &result {
        let _ = app.emit_to("main", "sign-pdf-stage-failed", error);
    }
    result
}

async fn stage_editor_draft(
    app: &tauri::AppHandle,
    boxes: Vec<TextBox>,
    signatures: Vec<Placement>,
    drawings: Vec<PageStroke>,
) -> Result<()> {
    let doc = document(app)?;
    if doc.staging.swap(true, Ordering::SeqCst) {
        return Err("The PDF draft is already being staged.".into());
    }
    let _staging = ClearFlag(&doc.staging);
    let source = doc.source.clone();
    let placed = doc.signatures.snapshot(signatures)?;
    let (boxes, placed, drawings) = tauri::async_runtime::spawn_blocking(move || -> Result<_> {
        sign::validate_boxes(&boxes, &source.info)?;
        signature::validate(&placed, &source.info)?;
        drawing::validate(&drawings, &source.info)?;
        Ok((boxes, placed, drawings))
    })
    .await
    .map_err(|_| "Could not validate the PDF draft.")??;
    let state = app.state::<Runtime>();
    let active = state.document.lock().unwrap();
    if !active
        .as_ref()
        .is_some_and(|current| Arc::ptr_eq(current, &doc))
    {
        return Err("The editor closed before the draft could be staged.".into());
    }
    state
        .drafts
        .stage(doc.source.clone(), boxes, placed, drawings);
    drop(active);
    announce(app);
    Ok(())
}

#[tauri::command]
pub fn sign_pdf_state(window: WebviewWindow) -> Result<State> {
    check_window(&window, "main")?;
    let state = window.state::<Runtime>();
    let editor_open = state.editor_open();
    let exporting = !matches!(*state.export.lock().unwrap(), Export::Idle);
    Ok(State {
        staged: state.drafts.current().is_some(),
        editor_open,
        exporting,
    })
}

#[tauri::command]
pub fn clear_sign_pdf_draft(window: WebviewWindow) -> Result<()> {
    check_window(&window, "main")?;
    let state = window.state::<Runtime>();
    if state.editor_open() {
        return Err("Close the editor before changing the selected PDF.".into());
    }
    state.drafts.clear();
    announce(window.app_handle());
    Ok(())
}

#[tauri::command]
pub async fn prepare_sign_pdf_export(window: WebviewWindow) -> Result<Option<SaveTicket>> {
    check_window(&window, "main")?;
    let app = window.app_handle().clone();
    let state = app.state::<Runtime>();
    if crate::session::is_closing(&app) || !crate::session::queue_ready(&app) {
        return Err("The main window's Queue is unavailable. Try again in a moment.".into());
    }
    let draft = {
        let mut export = state.export.lock().unwrap();
        if !matches!(*export, Export::Idle) || state.editor_open() {
            return Err("Close the editor or wait for the current export to finish.".into());
        }
        let draft = state
            .drafts
            .current()
            .ok_or("Save your edits in the editor before exporting.")?;
        *export = Export::Choosing;
        draft
    };
    announce(&app);
    let source = draft.source.clone();
    let destination = tauri::async_runtime::spawn_blocking(move || -> Result<_> {
        let stem: String = source
            .path
            .file_stem()
            .unwrap_or_default()
            .to_string_lossy()
            .chars()
            .take(100)
            .collect();
        save_destination(&window, format!("{stem} - edited.pdf"), "pdf", false)?
            .map(|path| destination_path(&source.path, &path, OutputFormat::Pdf))
            .transpose()
    })
    .await
    .map_err(|_| "Could not prepare the PDF export.".into())
    .and_then(|result| result);
    let path = match destination {
        Ok(Some(path)) => path,
        other => {
            *state.export.lock().unwrap() = Export::Idle;
            announce(&app);
            return other.map(|_| None);
        }
    };
    let ticket = state.next_ticket.fetch_add(1, Ordering::SeqCst) + 1;
    let metadata = SaveTicket {
        ticket,
        name: draft.source.name.clone(),
        source: draft.source.path.to_string_lossy().into_owned(),
        destination: path.to_string_lossy().into_owned(),
    };
    *state.export.lock().unwrap() = Export::Waiting(Work {
        ticket,
        path,
        draft,
    });
    Ok(Some(metadata))
}

#[tauri::command]
pub async fn run_sign_pdf_save(window: WebviewWindow, ticket: u32) -> Result<serde_json::Value> {
    check_window(&window, "main")?;
    let app = window.app_handle().clone();
    let state = app.state::<Runtime>();
    let core = window.state::<Conversion>().core.clone();
    let (operation, work) = {
        let mut export = state.export.lock().unwrap();
        if !matches!(&*export, Export::Waiting(work) if work.ticket == ticket) {
            return Err("This PDF export is no longer queued.".into());
        }
        let operation = core.reserve()?;
        let Export::Waiting(work) = std::mem::replace(
            &mut *export,
            Export::Running {
                ticket,
                control: operation.control.clone(),
            },
        ) else {
            unreachable!()
        };
        (operation, work)
    };
    let snapshot = work.draft.clone();
    let result = tauri::async_runtime::spawn_blocking(move || {
        let draft = work.draft;
        let result = sign::export(
            &draft.source.file,
            &draft.source.path,
            &work.path,
            &draft.source.info,
            &draft.boxes,
            &draft.signatures,
            &draft.drawings,
            &operation.control,
            |_| {},
        );
        let publication_id = result.as_ref().ok().and_then(|path| core.record_output(path));
        operation.control.cleanup();
        result.map(|path| serde_json::json!({"destination":path.to_string_lossy(),"publicationId":publication_id}))
    })
    .await
    .map_err(|_| "Could not finish the PDF export.".into())
    .and_then(|result| result);
    if result.is_ok() {
        state.drafts.on_published(&snapshot);
    }
    *state.export.lock().unwrap() = Export::Idle;
    announce(&app);
    result
}

#[tauri::command]
pub fn cancel_sign_pdf_save(window: WebviewWindow, ticket: u32) -> Result<()> {
    check_window(&window, "main")?;
    let state = window.state::<Runtime>();
    let control = {
        let mut export = state.export.lock().unwrap();
        match &*export {
            Export::Waiting(work) if work.ticket == ticket => {
                *export = Export::Idle;
                None
            }
            Export::Running {
                ticket: active,
                control,
            } if *active == ticket => Some(control.clone()),
            _ => return Ok(()),
        }
    };
    if let Some(control) = control {
        control.cancel();
    }
    announce(window.app_handle());
    Ok(())
}

#[tauri::command]
pub fn close_sign_pdf(window: WebviewWindow, return_to_main: Option<bool>) -> Result<()> {
    check_window(&window, LABEL)?;
    let doc = document(window.app_handle())?;
    if doc.staging.swap(true, Ordering::SeqCst) {
        return Err("Wait for the PDF draft to finish staging before closing.".into());
    }
    doc.return_to_main
        .store(return_to_main.unwrap_or(false), Ordering::SeqCst);
    window.destroy().map_err(|_| {
        doc.return_to_main.store(false, Ordering::SeqCst);
        doc.staging.store(false, Ordering::SeqCst);
        "Could not close the PDF editor.".into()
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn staged_draft_survives_editor_discard_and_failed_export_and_jobs_own_snapshots() {
        let root = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("target/sign-pdf-tests");
        std::fs::create_dir_all(&root).unwrap();
        let temp = tempfile::tempdir_in(root).unwrap();
        let path = temp.path().join("source.pdf");
        sign::tests::make_source(&path);
        let file = sign::open_source(&path).unwrap();
        let control = Control::default();
        let info = sign::inspect_source(&file, &control).unwrap();
        let source = Arc::new(Source {
            path,
            file,
            info,
            name: "source.pdf".into(),
        });
        let state = Runtime::default();
        let mut pixels = image::RgbaImage::new(100, 40);
        for x in 12..80 {
            pixels.put_pixel(x, 16, image::Rgba([120, 25, 60, 180]));
        }
        let original = Arc::new(signature::Original::Image(pixels, None));
        let ink = Placed {
            placement: Placement {
                asset_id: 3,
                page: 1,
                x: 15.0,
                y: 44.0,
                width: 90.0,
                weight: -3,
                ink: Some(sign::Color::Green),
                angle: 37.0,
            },
            original: original.clone(),
        };
        state.drafts.stage(
            source.clone(),
            vec![sign::tests::textbox(0, 25.0, 40.0, "Staged text")],
            vec![ink],
            vec![PageStroke {
                page: 2,
                brush: drawing::Brush::Highlighter,
                color: [220, 170, 53],
                thickness: 12.0,
                breaks: vec![2],
                points: vec![
                    signature::Point { x: 22.0, y: 64.0 },
                    signature::Point { x: 83.0, y: 64.0 },
                    signature::Point { x: 22.0, y: 81.0 },
                    signature::Point { x: 83.0, y: 81.0 },
                ],
            }],
        );
        let saved = state.drafts.current().unwrap();
        let draft_strokes: Vec<PageStroke> =
            serde_json::from_value(serde_json::to_value(&saved.drawings).unwrap()).unwrap();
        assert_eq!(draft_strokes[0].page, 2);
        assert_eq!(draft_strokes[0].points[1].x, 83.0);
        assert_eq!(draft_strokes[0].breaks, vec![2]);
        assert_eq!(draft_strokes[0].color, [220, 170, 53]);

        // Reopen reads the native snapshot. An edited scratch copy leaves it untouched on discard.
        let mut editing = saved.boxes.clone();
        editing.clear();
        let assets = signatures::Assets::reopen(&saved.signatures);
        assert_eq!(assets.details()[0].id, 3);
        assert!(assets.details()[0].is_image);
        let mut signature_edit = assets
            .snapshot(vec![saved.signatures[0].placement.clone()])
            .unwrap();
        assert!(Arc::ptr_eq(&original, &signature_edit[0].original));
        assert!(signature_edit[0].placement.ink == Some(sign::Color::Green));
        assert_eq!(signature_edit[0].placement.angle, 37.0);
        signature_edit[0].placement.angle = 90.0;
        signature_edit[0].placement.weight = 0;
        signature_edit[0].placement.ink = None;
        drop(signature_edit);
        drop(assets);
        assert_eq!(saved.signatures[0].placement.weight, -3);
        assert_eq!(saved.signatures[0].placement.angle, 37.0);
        assert!(saved.signatures[0].placement.ink == Some(sign::Color::Green));
        assert!(Arc::ptr_eq(&saved, &state.drafts.current().unwrap()));

        let path = temp.path().join("export.pdf");
        std::fs::write(&path, b"existing file").unwrap();
        assert!(sign::export(
            &source.file,
            &source.path,
            &path,
            &source.info,
            &saved.boxes,
            &saved.signatures,
            &saved.drawings,
            &control,
            |_| {}
        )
        .is_err());
        assert_eq!(std::fs::read(&path).unwrap(), b"existing file");
        let cancelled = temp.path().join("cancelled.pdf");
        let interrupted = Control::default();
        let error = sign::export(
            &source.file,
            &source.path,
            &cancelled,
            &source.info,
            &saved.boxes,
            &saved.signatures,
            &saved.drawings,
            &interrupted,
            |stage| {
                if stage == "Publishing edited PDF…" {
                    interrupted.cancel();
                }
            },
        )
        .unwrap_err();
        assert_eq!(error, crate::process::CANCELLED);
        assert!(!cancelled.exists());
        assert!(Arc::ptr_eq(&saved, &state.drafts.current().unwrap()));

        // Stage the same reset payload the editor sends, then reopen it for export.
        let mut reset_text = serde_json::to_value(&saved.boxes[0]).unwrap();
        reset_text["color"] = serde_json::json!("black");
        reset_text["sizePx"] = serde_json::json!(16.0);
        let mut reset_ink = saved.signatures[0].clone();
        reset_ink.placement.weight = 0;
        reset_ink.placement.angle = 0.0;
        reset_ink.placement.ink = Some(sign::Color::Black);
        state.drafts.stage(
            source.clone(),
            vec![serde_json::from_value(reset_text.clone()).unwrap()],
            vec![reset_ink],
            saved.drawings.clone(),
        );
        let reset_draft = state.drafts.current().unwrap();
        let reopened = signatures::Assets::reopen(&reset_draft.signatures)
            .snapshot(vec![reset_draft.signatures[0].placement.clone()])
            .unwrap();
        let p = &reopened[0].placement;
        assert_eq!(
            (p.weight, p.angle, p.x, p.y, p.width),
            (0, 0.0, 15.0, 44.0, 90.0)
        );
        assert!(p.ink == Some(sign::Color::Black));
        assert_eq!(
            serde_json::to_value(&reset_draft.boxes[0]).unwrap(),
            reset_text
        );

        // A queued job still owns its source and annotation data after removal.
        let work = Work {
            ticket: 7,
            path: temp.path().join("queued.pdf"),
            draft: reset_draft,
        };
        state.drafts.clear();
        assert!(state.drafts.current().is_none());
        state.drafts.stage(
            source.clone(),
            vec![sign::tests::textbox(1, 35.0, 30.0, "A newer draft")],
            Vec::new(),
            Vec::new(),
        );
        assert!(sign::export(
            &work.draft.source.file,
            &work.draft.source.path,
            &work.path,
            &work.draft.source.info,
            &work.draft.boxes,
            &work.draft.signatures,
            &work.draft.drawings,
            &control,
            |_| {}
        )
        .is_ok());
        state.drafts.on_published(&work.draft);
        let newer = state.drafts.current().unwrap();
        assert!(!Arc::ptr_eq(&work.draft, &newer));
        state.drafts.on_published(&newer);
        assert!(state.drafts.current().is_none());

        state.drafts.stage(
            source.clone(),
            Vec::new(),
            saved.signatures.clone(),
            saved.drawings.clone(),
        );
        assert!(state.drafts.current().is_some());
        state
            .drafts
            .stage(source.clone(), saved.boxes.clone(), Vec::new(), Vec::new());
        let partial = state.drafts.current().unwrap();
        let mixed_path = temp.path().join("only-text-remains.pdf");
        sign::export(
            &source.file,
            &source.path,
            &mixed_path,
            &source.info,
            &partial.boxes,
            &partial.signatures,
            &partial.drawings,
            &control,
            |_| {},
        )
        .unwrap();
        let mixed = sign::open_source(&mixed_path).unwrap();
        for page in 0..=2 {
            let old = sign::render(&source.file, page, 640, false, &control)
                .unwrap()
                .url;
            let new = sign::render(&mixed, page, 640, false, &control)
                .unwrap()
                .url;
            assert_eq!(old == new, page != 0, "unexpected overlay on page {page}");
        }
        state
            .drafts
            .stage(source.clone(), Vec::new(), Vec::new(), Vec::new());
        let erased = state.drafts.current().unwrap();
        assert!(
            erased.boxes.is_empty() && erased.signatures.is_empty() && erased.drawings.is_empty()
        );
        let cleared = temp.path().join("all-overlays-erased.pdf");
        sign::export(
            &source.file,
            &source.path,
            &cleared,
            &source.info,
            &erased.boxes,
            &erased.signatures,
            &erased.drawings,
            &control,
            |_| {},
        )
        .unwrap();
        assert_eq!(
            std::fs::read(cleared).unwrap(),
            std::fs::read(&source.path).unwrap()
        );
    }
}
