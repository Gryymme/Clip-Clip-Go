use super::*;
mod library;
use crate::pdf::sign::signature::{
    self, AssetInfo, Original, Placed, Placement, Sensitivity, Stroke,
};
use crate::pdf::sign::Color;
use image::RgbaImage;
use serde::Deserialize;
use std::collections::BTreeMap;
use std::time::{Duration, Instant};
use tauri_plugin_dialog::DialogExt;

#[derive(Default)]
struct Memory {
    next: u32,
    originals: BTreeMap<u32, Arc<Original>>,
    upload: Option<(u32, Arc<UploadImage>)>,
    dropped: Option<(u32, Instant, Option<PathBuf>)>,
}

struct UploadImage {
    image: RgbaImage,
    extracted: Mutex<Option<(Sensitivity, Arc<Original>)>>,
}

impl UploadImage {
    fn ink(&self, sensitivity: Sensitivity) -> Result<Arc<Original>> {
        let mut cache = self.extracted.lock().unwrap();
        if let Some((_, original)) = cache
            .as_ref()
            .filter(|(setting, _)| *setting == sensitivity)
        {
            return Ok(original.clone());
        }
        let ink = signature::extract(&self.image, sensitivity, &Control::default())?;
        let original = Arc::new(Original::Image(ink, None));
        *cache = Some((sensitivity, original.clone()));
        Ok(original)
    }
}

impl Drop for UploadImage {
    fn drop(&mut self) {
        signature::wipe(self.image.as_mut());
    }
}

#[derive(Default)]
pub(super) struct Assets {
    memory: Mutex<Memory>,
    converting: AtomicBool,
    previewing: AtomicBool,
}

impl Assets {
    pub(super) fn reopen(placed: &[Placed]) -> Self {
        let mut memory = Memory::default();
        for item in placed {
            let id = item.placement.asset_id;
            memory.next = memory.next.max(id);
            memory.originals.insert(id, item.original.clone());
        }
        Self {
            memory: Mutex::new(memory),
            ..Self::default()
        }
    }

    pub(super) fn details(&self) -> Vec<AssetInfo> {
        self.memory
            .lock()
            .unwrap()
            .originals
            .iter()
            .map(|(&id, item)| item.info(id))
            .collect()
    }

    pub(super) fn snapshot(&self, placements: Vec<Placement>) -> Result<Vec<Placed>> {
        if placements.len() > signature::MAX_SIGNATURES {
            return Err("A PDF supports up to eight placed signatures.".into());
        }
        let memory = self.memory.lock().unwrap();
        placements
            .into_iter()
            .map(|placement| {
                let original = memory
                    .originals
                    .get(&placement.asset_id)
                    .ok_or("A signature is no longer available in this editor.")?
                    .clone();
                Ok(Placed {
                    placement,
                    original,
                })
            })
            .collect()
    }

    fn start(&self) -> Result<ClearFlag<'_>> {
        if self.converting.swap(true, Ordering::SeqCst) {
            return Err("Wait for the current signature image operation.".into());
        }
        Ok(ClearFlag(&self.converting))
    }

    fn can_add(&self) -> Result<()> {
        if self.memory.lock().unwrap().originals.len() >= 2 * signature::MAX_SIGNATURES {
            return Err(
                "Remove an existing signature before adding another (eight per draft).".into(),
            );
        }
        Ok(())
    }

    fn add(&self, original: Arc<Original>, weight: i8) -> AssetInfo {
        let mut memory = self.memory.lock().unwrap();
        memory.next += 1;
        let id = memory.next;
        let mut info = original.info(id);
        info.initial_weight = weight;
        memory.originals.insert(id, original);
        info
    }

    fn upload(&self, id: u32) -> Result<Arc<UploadImage>> {
        self.memory
            .lock()
            .unwrap()
            .upload
            .as_ref()
            .filter(|(token, _)| *token == id)
            .map(|(_, image)| image.clone())
            .ok_or_else(|| "Upload the signature image again.".into())
    }
}

#[derive(Serialize)]
pub struct ImagePreview {
    id: u32,
    preview: Option<String>,
    issue: Option<String>,
}

fn process_image(
    id: u32,
    image: &UploadImage,
    sensitivity: Sensitivity,
    weight: i8,
    ink_color: Option<Color>,
) -> ImagePreview {
    match image
        .ink(sensitivity)
        .and_then(|ink| ink.preview(weight, ink_color))
    {
        Ok(preview) => ImagePreview {
            id,
            preview: Some(preview),
            issue: None,
        },
        Err(issue) => ImagePreview {
            id,
            preview: None,
            issue: Some(issue),
        },
    }
}

#[derive(Serialize)]
#[serde(tag = "kind", rename_all = "lowercase")]
pub enum UploadAnswer {
    Ready { image: ImagePreview },
    Rejected { issue: String },
    Unsupported,
}

fn import_image(
    assets: &Assets,
    path: &std::path::Path,
    sensitivity: Sensitivity,
    weight: i8,
    ink: Option<Color>,
) -> Result<UploadAnswer> {
    let image = match signature::decode(path, &Control::default()) {
        Ok(image) => Arc::new(UploadImage {
            image,
            extracted: Mutex::default(),
        }),
        Err(signature::InputError::Unsupported) => return Ok(UploadAnswer::Unsupported),
        Err(signature::InputError::Failed(message)) => return Err(message.into()),
    };
    let id = {
        let mut memory = assets.memory.lock().unwrap();
        memory.next += 1;
        memory.next
    };
    let preview = process_image(id, &image, sensitivity, weight, ink);
    let mut memory = assets.memory.lock().unwrap();
    if memory.upload.is_some() {
        if let Some(issue) = preview.issue {
            return Ok(UploadAnswer::Rejected { issue });
        }
    }
    memory.upload = Some((id, image));
    Ok(UploadAnswer::Ready { image: preview })
}

#[tauri::command]
pub async fn pick_signature_image(
    window: WebviewWindow,
    sensitivity: Option<Sensitivity>,
    weight: Option<i8>,
    ink: Option<Color>,
) -> Result<Option<UploadAnswer>> {
    check_window(&window, LABEL)?;
    let doc = document(window.app_handle())?;
    tauri::async_runtime::spawn_blocking(move || {
        let _gate = doc.signatures.start()?;
        let file = window
            .dialog()
            .file()
            .set_parent(&window)
            .set_title("Upload signature image")
            .add_filter(
                "Still image",
                &["png", "jpg", "jpeg", "webp", "bmp", "tif", "tiff"],
            )
            .blocking_pick_file();
        let Some(file) = file else {
            return Ok(None);
        };
        let path = file
            .into_path()
            .map_err(|_| "Could not access the signature image.")?;
        import_image(
            &doc.signatures,
            &path,
            sensitivity.unwrap_or(Sensitivity::Standard),
            weight.unwrap_or_default(),
            ink,
        )
        .map(Some)
    })
    .await
    .map_err(|_| "Could not process the uploaded signature.")?
}

pub(super) fn drag_drop(window: &tauri::Window, event: &tauri::DragDropEvent) {
    use tauri::DragDropEvent::{Drop, Enter, Leave, Over};
    let Ok(doc) = document(window.app_handle()) else {
        return;
    };
    let (kind, position, token) = match event {
        Enter { position, .. } | Over { position } => ("over", Some(position), None),
        Leave => ("leave", None, None),
        Drop { paths, position } => {
            let path = if paths.len() == 1 {
                Some(paths[0].clone())
            } else {
                None
            };
            let mut memory = doc.signatures.memory.lock().unwrap();
            memory.next += 1;
            let token = memory.next;
            memory.dropped = Some((token, Instant::now(), path));
            ("drop", Some(position), Some(token))
        }
        _ => return,
    };
    let _ = window.emit(
        "sign-signature-drop",
        serde_json::json!({
            "kind": kind, "position": position, "token": token,
        }),
    );
}

#[tauri::command]
pub async fn read_dropped_signature_image(
    window: WebviewWindow,
    token: u32,
    sensitivity: Option<Sensitivity>,
    weight: Option<i8>,
    ink: Option<Color>,
) -> Result<UploadAnswer> {
    check_window(&window, LABEL)?;
    let doc = document(window.app_handle())?;
    tauri::async_runtime::spawn_blocking(move || {
        let _gate = doc.signatures.start()?;
        let path = {
            let mut memory = doc.signatures.memory.lock().unwrap();
            if !memory.dropped.as_ref().is_some_and(|(id, received, _)| {
                *id == token && received.elapsed() <= Duration::from_secs(5)
            }) {
                return Err("Drop the image again or use Upload.".into());
            }
            memory.dropped.take().and_then(|(_, _, path)| path)
        };
        match path {
            Some(path) => import_image(
                &doc.signatures,
                &path,
                sensitivity.unwrap_or(Sensitivity::Standard),
                weight.unwrap_or_default(),
                ink,
            ),
            None => Ok(UploadAnswer::Unsupported),
        }
    })
    .await
    .map_err(|_| "Could not process the dropped signature.")?
}

fn saved_library(window: &WebviewWindow) -> Result<library::Library> {
    window
        .app_handle()
        .path()
        .app_data_dir()
        .map(|path| library::Library::new(path.join("signatures-v1")))
        .map_err(|_| "Could not locate saved signature storage.".into())
}

#[tauri::command]
pub async fn list_saved_signatures(window: WebviewWindow) -> Result<library::Listing> {
    check_window(&window, LABEL)?;
    document(window.app_handle())?;
    let library = saved_library(&window)?;
    tauri::async_runtime::spawn_blocking(move || library.list())
        .await
        .map_err(|_| "Could not list saved signatures.")?
}

#[tauri::command]
pub async fn use_saved_signature(window: WebviewWindow, key: library::Key) -> Result<AssetInfo> {
    check_window(&window, LABEL)?;
    let doc = document(window.app_handle())?;
    let library = saved_library(&window)?;
    tauri::async_runtime::spawn_blocking(move || {
        let _gate = doc.signatures.start()?;
        doc.signatures.can_add()?;
        let (original, weight) = library.load(&key)?;
        Ok(doc.signatures.add(Arc::new(original), weight))
    })
    .await
    .map_err(|_| "Could not use the saved signature.")?
}

#[tauri::command]
pub async fn rename_saved_signature(
    window: WebviewWindow,
    key: library::Key,
    name: String,
) -> Result<String> {
    check_window(&window, LABEL)?;
    let doc = document(window.app_handle())?;
    let library = saved_library(&window)?;
    tauri::async_runtime::spawn_blocking(move || {
        let _gate = doc.signatures.start()?;
        library.rename(&key, &name)
    })
    .await
    .map_err(|_| "Could not rename the saved signature.")?
}

#[tauri::command]
pub async fn delete_saved_signature(window: WebviewWindow, key: library::Key) -> Result<()> {
    check_window(&window, LABEL)?;
    let doc = document(window.app_handle())?;
    let library = saved_library(&window)?;
    tauri::async_runtime::spawn_blocking(move || {
        let _gate = doc.signatures.start()?;
        library.remove(&key)
    })
    .await
    .map_err(|_| "Could not delete the saved signature.")?
}

#[tauri::command]
pub async fn adjust_signature_image(
    window: WebviewWindow,
    id: u32,
    sensitivity: Sensitivity,
    weight: Option<i8>,
    ink: Option<Color>,
) -> Result<ImagePreview> {
    check_window(&window, LABEL)?;
    let doc = document(window.app_handle())?;
    tauri::async_runtime::spawn_blocking(move || {
        let _gate = doc.signatures.start()?;
        let upload = doc.signatures.upload(id)?;
        Ok(process_image(
            id,
            &upload,
            sensitivity,
            weight.unwrap_or_default(),
            ink,
        ))
    })
    .await
    .map_err(|_| "Could not adjust the signature image.")?
}

#[derive(Deserialize)]
#[serde(tag = "kind", rename_all = "lowercase", deny_unknown_fields)]
pub enum Input {
    Draw {
        strokes: Vec<Stroke>,
    },
    Image {
        id: u32,
        sensitivity: Sensitivity,
        ink: Option<Color>,
    },
}

#[tauri::command]
pub async fn create_signature_asset(
    window: WebviewWindow,
    input: Input,
    weight: Option<i8>,
) -> Result<AssetInfo> {
    let weight = weight.unwrap_or_default();
    signature::validate_weight(weight)?;
    check_window(&window, LABEL)?;
    let doc = document(window.app_handle())?;
    let library = saved_library(&window)?;
    tauri::async_runtime::spawn_blocking(move || {
        let _gate = doc.signatures.start()?;
        doc.signatures.can_add()?;
        let original = match input {
            Input::Draw { strokes } => Arc::new(signature::drawing(strokes)?),
            Input::Image {
                id,
                sensitivity,
                ink,
            } => {
                let extracted = doc.signatures.upload(id)?.ink(sensitivity)?;
                let Original::Image(pixels, _) = extracted.as_ref() else {
                    return Err("Could not load the extracted signature.".into());
                };
                Arc::new(Original::Image(pixels.clone(), ink))
            }
        };
        library.insert(&original, weight)?;
        let info = doc.signatures.add(original, weight);
        doc.signatures.memory.lock().unwrap().upload.take();
        Ok(info)
    })
    .await
    .map_err(|_| "Could not create the signature.")?
}

#[tauri::command]
pub async fn preview_signature_asset(
    window: WebviewWindow,
    id: u32,
    weight: i8,
    ink: Option<Color>,
) -> Result<String> {
    check_window(&window, LABEL)?;
    let doc = document(window.app_handle())?;
    let original = doc
        .signatures
        .memory
        .lock()
        .unwrap()
        .originals
        .get(&id)
        .cloned()
        .ok_or("This signature is no longer available.")?;
    tauri::async_runtime::spawn_blocking(move || {
        if doc.signatures.previewing.swap(true, Ordering::SeqCst) {
            return Err("Another signature preview is loading.".into());
        }
        let _preview = ClearFlag(&doc.signatures.previewing);
        original.preview(weight, ink)
    })
    .await
    .map_err(|_| "Could not preview the signature.")?
}

#[tauri::command]
pub fn release_signature_resource(window: WebviewWindow, id: u32) -> Result<()> {
    check_window(&window, LABEL)?;
    let doc = document(window.app_handle())?;
    let mut memory = doc.signatures.memory.lock().unwrap();
    memory.originals.remove(&id);
    if memory
        .upload
        .as_ref()
        .is_some_and(|(token, _)| *token == id)
    {
        memory.upload.take();
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use image::Rgba;
    use std::path::Path;

    #[test]
    fn rejected_replacements_leave_the_native_upload_usable() {
        let root = Path::new(env!("CARGO_MANIFEST_DIR")).join("target/sign-pdf-tests");
        std::fs::create_dir_all(&root).unwrap();
        let dir = tempfile::tempdir_in(root).unwrap();
        let file = dir.path().join("faint.png");
        let mut paper = RgbaImage::from_pixel(64, 40, Rgba([240, 230, 220, 255]));
        for x in 16..48 {
            paper.put_pixel(x, 20, Rgba([234, 223, 215, 255]));
        }
        paper.save(&file).unwrap();
        let assets = Assets::default();
        let UploadAnswer::Ready { image } =
            import_image(&assets, &file, Sensitivity::Faint, -3, None).unwrap()
        else {
            panic!("expected faint ink");
        };
        assert!(image.preview.is_some());
        let id = image.id;
        let uploaded = assets.upload(id).unwrap();
        let accepted = process_image(id, &uploaded, Sensitivity::Faint, 8, Some(Color::Blue));
        let original = uploaded.ink(Sensitivity::Faint).unwrap();
        assert_eq!(
            accepted.preview.unwrap(),
            original.preview(8, Some(Color::Blue)).unwrap()
        );
        assert_eq!(
            process_image(id, &uploaded, Sensitivity::Faint, -3, None).preview,
            image.preview
        );
        let image_without_ink = dir.path().join("blank.png");
        RgbaImage::from_pixel(64, 40, Rgba([255, 255, 255, 255]))
            .save(&image_without_ink)
            .unwrap();
        assert!(matches!(
            import_image(&assets, &image_without_ink, Sensitivity::Faint, -3, None).unwrap(),
            UploadAnswer::Rejected { .. }
        ));
        let unsupported = dir.path().join("unsupported.png");
        std::fs::write(&unsupported, b"not an image").unwrap();
        assert!(matches!(
            import_image(&assets, &unsupported, Sensitivity::Faint, -3, None).unwrap(),
            UploadAnswer::Unsupported
        ));
        assert!(import_image(
            &assets,
            &dir.path().join("missing.png"),
            Sensitivity::Faint,
            -3,
            None
        )
        .is_err());
        assert!(process_image(
            id,
            &assets.upload(id).unwrap(),
            Sensitivity::Faint,
            -3,
            None
        )
        .preview
        .is_some());

        let UploadAnswer::Ready { image } =
            import_image(&assets, &file, Sensitivity::Faint, -3, None).unwrap()
        else {
            panic!("expected accepted replacement");
        };
        assert!(image.preview.is_some());
        assert_ne!(image.id, id);
        assert!(assets.upload(id).is_err());
    }
}
