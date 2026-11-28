use serde::{Deserialize, Serialize};
use std::{
    io::Write,
    path::{Path, PathBuf},
    sync::Mutex,
};
use tauri::Manager;
type Result<T> = std::result::Result<T, String>;
const READ_ERROR: &str = "History could not be read or uses an unsupported version. Preserve history-v1.json in app data, repair or move it aside, then Retry. It has not been overwritten.";
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Record {
    pub id: String,
    pub task: String,
    pub title: String,
    pub status: String,
    pub started_at: u64,
    pub finished_at: u64,
    pub summary: String,
    pub source: String,
    pub output: Option<String>,
    #[serde(default)]
    pub published_files: Vec<PublishedFile>,
    pub failure: Option<String>,
    pub category: String,
}
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct PublishedFile {
    pub path: String,
    pub size: u64,
    pub modified: u64,
    #[serde(default)]
    pub identity: String,
}
pub fn publication_files(path: &Path) -> Vec<PublishedFile> {
    if path.is_file() {
        return checked_file(path).into_iter().collect();
    }
    let Ok(items) = std::fs::read_dir(path) else {
        return vec![];
    };
    let mut files = Vec::new();
    for item in items.take(10001) {
        let Ok(item) = item else {
            return vec![];
        };
        let Ok(file) = checked_file(&item.path()) else {
            return vec![];
        };
        files.push(file);
    }
    if files.len() > 10000 {
        vec![]
    } else {
        files.sort_by(|a, b| a.path.cmp(&b.path));
        files
    }
}
fn checked_file(path: &Path) -> Result<PublishedFile> {
    use std::os::windows::fs::MetadataExt;
    for ancestor in path.ancestors() {
        let m = std::fs::symlink_metadata(ancestor).map_err(|_| "Output or parent unavailable")?;
        if m.file_attributes() & 0x400 != 0 {
            return Err("Reparse/symlink outputs are not eligible.".into());
        }
    }
    let m = std::fs::metadata(path).map_err(|_| "Output unavailable")?;
    if !m.is_file() {
        return Err("Only individually published files can be recycled.".into());
    }
    let file = std::fs::File::open(path).map_err(|_| "Cannot identify output")?;
    use std::os::windows::io::AsRawHandle;
    use windows::Win32::{
        Foundation::HANDLE,
        Storage::FileSystem::{GetFileInformationByHandle, BY_HANDLE_FILE_INFORMATION},
    };
    let mut info = BY_HANDLE_FILE_INFORMATION::default();
    unsafe {
        GetFileInformationByHandle(HANDLE(file.as_raw_handle()), &mut info)
            .map_err(|_| "Cannot identify output")?;
    }
    let identity = format!(
        "{}:{}:{}",
        info.dwVolumeSerialNumber, info.nFileIndexHigh, info.nFileIndexLow
    );
    Ok(PublishedFile {
        identity,
        path: path.to_string_lossy().into_owned(),
        size: m.len(),
        modified: m.last_write_time(),
    })
}
fn clean(s: &str, max: usize) -> String {
    let lower = s.to_lowercase();
    if [
        "http:",
        "https:",
        "data:",
        "token",
        "signature",
        "authorization",
        "cookie",
        "password",
        "secret",
        "referer",
        "?",
        "=",
    ]
    .iter()
    .any(|v| lower.contains(v))
    {
        return "[redacted]".into();
    }
    s.chars().filter(|c| !c.is_control()).take(max).collect()
}
impl Record {
    fn sanitize(mut self) -> Result<Self> {
        if self.id.len() > 100
            || !self
                .id
                .chars()
                .all(|c| c.is_ascii_alphanumeric() || c == '-')
            || self.id.is_empty()
            || !["Converter", "Images to PDF", "Merge PDF", "Downloader"]
                .contains(&self.task.as_str())
            || !["completed", "failed", "cancelled"].contains(&self.status.as_str())
            || !["image", "video", "audio", "document"].contains(&self.category.as_str())
            || self.started_at == 0
            || self.finished_at < self.started_at
        {
            return Err("Invalid History record.".into());
        }
        self.title = clean(&self.title, 300);
        self.source = clean(&self.source, 300);
        self.summary = clean(&self.summary, 300);
        // Persist only fixed failure categories, never arbitrary native diagnostics.
        self.failure = self.failure.map(|s| match s.as_str() {
            "Input unavailable. Select or inspect the source again."
            | "Output unavailable or already exists. Choose a new destination."
            | "Media unavailable or expired. Inspect it again." => s,
            _ => "The job failed. Check the source, output settings and destination.".into(),
        });
        if self.status != "completed" {
            self.output = None;
        }
        if let Some(p) = &self.output {
            if p.len() > 32768 || p.contains('\0') || !Path::new(p).is_absolute() {
                return Err("Invalid History output.".into());
            }
        }
        if self.published_files.len() > 10000 {
            return Err("Invalid publication manifest".into());
        }
        for file in &self.published_files {
            let path = Path::new(&file.path);
            if !path.is_absolute()
                || path.components().any(|p| {
                    matches!(
                        p,
                        std::path::Component::ParentDir | std::path::Component::CurDir
                    )
                })
                || !self.output.as_ref().is_some_and(|out| {
                    path == Path::new(out) || path.parent() == Some(Path::new(out))
                })
            {
                return Err("Invalid publication target".into());
            }
        }
        Ok(self)
    }
}
#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Saved {
    version: u8,
    pub enabled: bool,
    pub records: Vec<Record>,
    seen: Vec<String>,
}
impl Default for Saved {
    fn default() -> Self {
        Self {
            version: 1,
            enabled: true,
            records: vec![],
            seen: vec![],
        }
    }
}
#[derive(Default)]
pub struct Store {
    saved: Option<Saved>,
    suppressed: std::collections::HashSet<String>,
}
impl Store {
    fn load(&mut self, path: &Path) -> Result<&Saved> {
        if self.saved.is_none() {
            if std::fs::metadata(path).is_ok_and(|m| m.len() > 32 * 1024 * 1024) {
                return Err(READ_ERROR.into());
            }
            let value = match std::fs::read(path) {
                Err(e) if e.kind() == std::io::ErrorKind::NotFound => Saved::default(),
                Err(_) => return Err(READ_ERROR.into()),
                Ok(bytes) => {
                    if bytes.len() > 32 * 1024 * 1024 {
                        return Err(READ_ERROR.into());
                    }
                    let mut value: Saved =
                        serde_json::from_slice(&bytes).map_err(|_| READ_ERROR)?;
                    if value.version != 1 || value.records.len() > 500 || value.seen.len() > 2000 {
                        return Err(READ_ERROR.into());
                    }
                    value.records = value
                        .records
                        .into_iter()
                        .map(Record::sanitize)
                        .collect::<Result<_>>()
                        .map_err(|_| READ_ERROR)?;
                    value
                        .records
                        .sort_by(|a, b| b.finished_at.cmp(&a.finished_at));
                    value
                }
            };
            self.saved = Some(value);
        }
        Ok(self.saved.as_ref().unwrap())
    }
    fn change(&mut self, path: &Path, op: Change) -> Result<Saved> {
        let mut next = self.load(path)?.clone();
        match op {
            Change::Load => return Ok(next),
            Change::Append { record } => {
                let record = record.sanitize()?;
                if self.suppressed.contains(&record.id) {
                    return Ok(next);
                }
                if !next.enabled {
                    if self.suppressed.len() < 2000 {
                        self.suppressed.insert(record.id);
                    }
                    return Ok(next);
                }
                if next.seen.contains(&record.id) || next.records.iter().any(|r| r.id == record.id)
                {
                    return Ok(next);
                }
                next.seen.push(record.id.clone());
                if next.enabled {
                    next.records.insert(0, record);
                }
            }
            Change::Remove { id } => next.records.retain(|r| r.id != id),
            Change::Clear => next.records.clear(),
            Change::Enabled { enabled } => next.enabled = enabled,
        }
        next.records
            .sort_by(|a, b| b.finished_at.cmp(&a.finished_at));
        next.records.truncate(500);
        if next.seen.len() > 2000 {
            next.seen.drain(..next.seen.len() - 2000);
        }
        if serde_json::to_vec(&next)
            .map_err(|_| "History serialization failed")?
            .len()
            > 32 * 1024 * 1024
        {
            return Err("History publication metadata exceeds the storage budget. Existing history was preserved.".into());
        }
        let parent = path.parent().ok_or("History storage is unavailable.")?;
        std::fs::create_dir_all(parent).map_err(|_| {
            "History could not be saved. Check app-data permissions and disk space, then Retry."
        })?;
        let write = || -> std::io::Result<()> {
            let mut temp = tempfile::NamedTempFile::new_in(parent)?;
            temp.write_all(&serde_json::to_vec(&next)?)?;
            temp.as_file().sync_all()?;
            temp.persist(path).map_err(|e| e.error)?;
            Ok(())
        };
        write().map_err(|_| {
            "History could not be saved. Check app-data permissions and disk space, then Retry."
        })?;
        self.saved = Some(next.clone());
        Ok(next)
    }
}
#[derive(Deserialize)]
#[serde(tag = "action", rename_all = "camelCase", deny_unknown_fields)]
pub enum Change {
    Load,
    Append { record: Record },
    Remove { id: String },
    Clear,
    Enabled { enabled: bool },
}
#[derive(Default)]
pub struct Runtime(Mutex<Store>);
fn location(app: &tauri::AppHandle) -> Result<PathBuf> {
    Ok(app
        .path()
        .app_data_dir()
        .map_err(|_| "App-data storage is unavailable.")?
        .join("history-v1.json"))
}
#[tauri::command]
pub async fn history_change(
    app: tauri::AppHandle,
    state: tauri::State<'_, Runtime>,
    core: tauri::State<'_, crate::conversion::Runtime>,
    mut change: Change,
) -> Result<Saved> {
    if let Change::Append { record } = &mut change {
        record.published_files.clear();
        if record.status == "completed"
            && record
                .output
                .as_ref()
                .is_some_and(|p| !core.core.owned_output(Path::new(p)))
        {
            return Err("The output was not published by this session.".into());
        }
    }
    if let Change::Append { record } = &mut change {
        if record.status == "completed" {
            if let Some(output) = &record.output {
                record.published_files = core.core.published_files(Path::new(output));
                if let Some(file) = record.published_files.first() {
                    let ext = Path::new(&file.path)
                        .extension()
                        .unwrap_or_default()
                        .to_string_lossy()
                        .to_lowercase();
                    record.category = match ext.as_str() {
                        "png" | "jpg" | "jpeg" | "webp" | "gif" | "bmp" | "tiff" => "image",
                        "mp4" | "mkv" | "webm" | "mov" => "video",
                        "mp3" | "wav" | "flac" | "ogg" | "opus" | "m4a" => "audio",
                        _ => "document",
                    }
                    .into();
                }
            }
        }
    }
    state.0.lock().unwrap().change(&location(&app)?, change)
}
#[tauri::command]
pub fn history_open(
    app: tauri::AppHandle,
    state: tauri::State<'_, Runtime>,
    id: String,
    folder: bool,
) -> Result<()> {
    let output = {
        let mut store = state.0.lock().unwrap();
        let saved = store.load(&location(&app)?)?;
        saved
            .records
            .iter()
            .find(|r| r.id == id && r.status == "completed")
            .and_then(|r| r.output.clone())
            .ok_or("This History output is unavailable.")?
    };
    crate::session::open_saved_path(Path::new(&output), folder)
}

#[cfg(test)]
mod tests {
    use super::*;
    fn dir() -> tempfile::TempDir {
        let root = Path::new(env!("CARGO_MANIFEST_DIR")).join("target/history-tests");
        std::fs::create_dir_all(&root).unwrap();
        tempfile::tempdir_in(root).unwrap()
    }
    fn record(n: u64, status: &str) -> Record {
        Record {
            id: format!("attempt-{n}"),
            task: "Converter".into(),
            title: "Fixture 王秀英".into(),
            status: status.into(),
            started_at: 1,
            finished_at: n + 1,
            summary: "FLAC".into(),
            source: "tone.wav".into(),
            output: Some(r"C:\fixture.flac".into()),
            published_files: vec![],
            failure: Some("https://media.test/item?signature=private Cookie: password".into()),
            category: "audio".into(),
        }
    }
    #[test]
    fn persistence_order_dedup_removal_clear_and_toggle() {
        let d = dir();
        let path = d.path().join("history.json");
        let mut s = Store::default();
        assert!(s.change(&path, Change::Load).unwrap().records.is_empty());
        for n in 0..503 {
            s.change(
                &path,
                Change::Append {
                    record: record(
                        n,
                        if n % 3 == 0 {
                            "completed"
                        } else if n % 3 == 1 {
                            "failed"
                        } else {
                            "cancelled"
                        },
                    ),
                },
            )
            .unwrap();
        }
        let saved = Store::default().change(&path, Change::Load).unwrap();
        assert_eq!(saved.records.len(), 500);
        assert_eq!(saved.records[0].id, "attempt-502");
        s.change(
            &path,
            Change::Remove {
                id: "attempt-502".into(),
            },
        )
        .unwrap();
        assert_eq!(
            s.change(
                &path,
                Change::Append {
                    record: record(502, "failed")
                }
            )
            .unwrap()
            .records
            .len(),
            499
        );
        s.change(&path, Change::Enabled { enabled: false }).unwrap();
        assert_eq!(
            s.change(
                &path,
                Change::Append {
                    record: record(600, "completed")
                }
            )
            .unwrap()
            .records
            .len(),
            499
        );
        assert!(
            !Store::default()
                .change(&path, Change::Load)
                .unwrap()
                .enabled
        );
        s.change(&path, Change::Clear).unwrap();
        s.change(&path, Change::Enabled { enabled: true }).unwrap();
        assert!(s
            .change(
                &path,
                Change::Append {
                    record: record(600, "completed")
                }
            )
            .unwrap()
            .records
            .is_empty());
        let final_value = s
            .change(
                &path,
                Change::Append {
                    record: record(601, "completed"),
                },
            )
            .unwrap();
        assert_eq!(final_value.records.len(), 1);
        assert_eq!(final_value.records[0].status, "completed");
        // Missing output files do not rewrite historical success.
        assert_eq!(
            Store::default()
                .change(&path, Change::Load)
                .unwrap()
                .records[0]
                .status,
            "completed"
        );
    }
    #[test]
    fn malformed_unsupported_and_write_failure_preserve_bytes() {
        let d = dir();
        let path = d.path().join("history.json");
        for bytes in [
            b"not json".as_slice(),
            br#"{"version":2,"enabled":true,"records":[],"seen":[]}"#,
        ] {
            std::fs::write(&path, bytes).unwrap();
            assert!(Store::default().change(&path, Change::Clear).is_err());
            assert_eq!(std::fs::read(&path).unwrap(), bytes);
        }
        let bad = d.path().join("as-directory");
        std::fs::create_dir(&bad).unwrap();
        let mut s = Store {
            saved: Some(Saved::default()),
            ..Store::default()
        };
        assert!(s
            .change(
                &bad,
                Change::Append {
                    record: record(1, "failed")
                }
            )
            .is_err());
        assert!(s.saved.unwrap().records.is_empty());
    }
    #[test]
    fn privacy_allowlist_and_status_validation() {
        let mut r = record(1, "failed");
        r.title = "https://signed.test/?token=private".into();
        r.source = "Referer: secret".into();
        let r = r.sanitize().unwrap();
        let json = serde_json::to_string(&r).unwrap();
        for secret in [
            "signed.test",
            "token",
            "private",
            "Referer",
            "secret",
            "Cookie",
        ] {
            assert!(!json.contains(secret));
        }
        assert!(r.output.is_none());
        assert!(record(2, "waiting").sanitize().is_err());
    }
}

#[tauri::command]
pub async fn history_thumbnail(
    app: tauri::AppHandle,
    state: tauri::State<'_, Runtime>,
    id: String,
) -> Result<crate::preview::Thumbnail> {
    let path = {
        let mut store = state.0.lock().unwrap();
        let saved = store.load(&location(&app)?)?;
        let r = saved
            .records
            .iter()
            .find(|r| r.id == id && r.status == "completed")
            .ok_or("Record unavailable")?;
        let p = r
            .published_files
            .first()
            .map(|p| p.path.clone())
            .or_else(|| r.output.clone())
            .ok_or("No output")?;
        if !["image", "video", "audio"].contains(&r.category.as_str()) {
            return Err("No media thumbnail".into());
        }
        p
    };
    static SERIAL: std::sync::Mutex<()> = std::sync::Mutex::new(());
    tauri::async_runtime::spawn_blocking(move || {
        let _serial = SERIAL.try_lock().map_err(|_| "Thumbnail worker busy")?;
        checked_file(Path::new(&path))?;
        crate::history_shell::thumbnail(Path::new(&path))
    })
    .await
    .map_err(|e| e.to_string())?
}
fn same_output(a: &Path, b: &Path) -> bool {
    std::fs::canonicalize(a)
        .unwrap_or_else(|_| a.to_owned())
        .to_string_lossy()
        .eq_ignore_ascii_case(
            &std::fs::canonicalize(b)
                .unwrap_or_else(|_| b.to_owned())
                .to_string_lossy(),
        )
}
fn output_exists(path: &Path) -> Result<bool> {
    match std::fs::symlink_metadata(path) {
        Ok(_) => Ok(true),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(false),
        Err(_) => Err("Output is inaccessible; record retained.".into()),
    }
}
fn recycle_outputs(
    record: &Record,
    saved: &Saved,
    mut recycle: impl FnMut(&Path) -> Result<()>,
) -> Result<()> {
    if record.status != "completed" || record.published_files.is_empty() {
        return Err("No native publication manifest; remove history only.".into());
    }
    for file in &record.published_files {
        let path = Path::new(&file.path);
        if saved.records.iter().any(|r| {
            r.id != record.id
                && (r
                    .output
                    .as_deref()
                    .is_some_and(|p| same_output(Path::new(p), path) || path.parent().is_some_and(|parent|same_output(Path::new(p),parent)))
                    || r.published_files.iter().any(|p| {
                        same_output(Path::new(&p.path), path)
                            || (!p.identity.is_empty() && p.identity == file.identity)
                    }))
        }) {
            return Err("An output is referenced by another History record.".into());
        }
        if !output_exists(path)? {
            continue;
        }
        let current = checked_file(path)?;
        if current.size != file.size
            || current.modified != file.modified
            || file.identity.is_empty()
            || current.identity != file.identity
        {
            return Err("An output has changed since publication. History retained.".into());
        }
    }
    let mut recycled = 0;
    for file in &record.published_files {
        let path = Path::new(&file.path);
        let result = (|| -> Result<bool> {
            if !output_exists(path)? {
                return Ok(false);
            }
            let current = checked_file(path)?;
            if current.identity != file.identity
                || current.size != file.size
                || current.modified != file.modified
            {
                return Err("Output changed since publication".into());
            }
            recycle(path)?;
            Ok(true)
        })();
        match result {
            Ok(true)=>recycled+=1,
            Ok(false)=>{},
            Err(error)=>return Err(format!("Could not recycle {}: {}. {} earlier output(s) were recycled; History record retained.",path.file_name().unwrap_or_default().to_string_lossy(),error,recycled)),
        }
    }
    Ok(())
}
#[tauri::command]
pub async fn history_delete(app: tauri::AppHandle, id: String) -> Result<Saved> {
    // Serialize with record mutations and duplicate removals throughout the operation.
    let location = location(&app)?;
    let handle = app.clone();
    tauri::async_runtime::spawn_blocking(move||{
 let state=handle.state::<Runtime>();let mut store=state.0.lock().unwrap();let saved=store.load(&location)?.clone();
 let record=saved.records.iter().find(|r|r.id==id).ok_or("Record unavailable")?;
 if record.status!="completed"||record.published_files.is_empty(){return Err("This older record has no verified file manifest. Remove history only; files were not deleted.".into());}
 for file in &record.published_files {if handle.state::<crate::conversion::Runtime>().core.selected_input(Path::new(&file.path)){return Err("An output is selected as an input in this session. Record retained.".into());}}
 recycle_outputs(record,&saved,crate::history_shell::recycle)?;
 store.change(&location,Change::Remove{id})
 }).await.map_err(|e|e.to_string())?
}

#[cfg(test)]
mod removal_tests {
    use super::*;
    fn fixture() -> (tempfile::TempDir, Record, Saved) {
        let root = Path::new(env!("CARGO_MANIFEST_DIR")).join("target/history-removal-fixtures");
        std::fs::create_dir_all(&root).unwrap();
        let dir = tempfile::tempdir_in(root).unwrap();
        for name in ["one.png", "two.png"] {
            std::fs::write(dir.path().join(name), b"disposable mock output").unwrap();
        }
        let files = publication_files(dir.path());
        assert_eq!(files.len(), 2);
        let r = Record {
            id: "fixture".into(),
            task: "Converter".into(),
            title: "Generated fixtures".into(),
            status: "completed".into(),
            started_at: 1,
            finished_at: 2,
            summary: "PNG".into(),
            source: "source.pdf".into(),
            output: Some(dir.path().to_string_lossy().into()),
            failure: None,
            category: "image".into(),
            published_files: files,
        };
        let mut saved = Saved::default();
        saved.records.push(r.clone());
        (dir, r, saved)
    }
    #[test]
    fn recycling_failure_retains_manifest_and_retry_skips_missing_outputs() {
        let (_dir, r, s) = fixture();
        let mut calls = 0;
        assert!(recycle_outputs(&r, &s, |path| {
            calls += 1;
            if calls == 2 {
                return Err("Mock locked file".into());
            }
            std::fs::rename(path, path.with_extension("mock-recycled")).unwrap();
            Ok(())
        })
        .is_err());
        assert_eq!(calls, 2);
        assert_eq!(s.records.len(), 1);
        let mut retry = 0;
        recycle_outputs(&r, &s, |_| {
            retry += 1;
            Ok(())
        })
        .unwrap();
        assert_eq!(retry, 1);
    }
    #[test]
    fn changed_shared_and_unverified_targets_never_reach_recycler() {
        let (_dir, mut r, mut saved) = fixture();
        let mut other = r.clone();
        other.id = "other".into();
        saved.records.push(other);
        assert!(recycle_outputs(&r, &saved, |_| panic!("shared output must not recycle")).is_err());
        saved.records.pop();
        std::fs::write(&r.published_files[0].path, b"replacement").unwrap();
        assert!(
            recycle_outputs(&r, &saved, |_| panic!("changed output must not recycle")).is_err()
        );
        r.published_files.clear();
        assert!(recycle_outputs(&r, &saved, |_| panic!("legacy output must not recycle")).is_err());
    }
    #[test]
    fn publication_manifest_rejects_external_and_directory_targets() {
        let (d, mut r, _) = fixture();
        r.published_files[0].path = std::env::temp_dir()
            .join("unrelated.png")
            .to_string_lossy()
            .into();
        assert!(r.sanitize().is_err());
        assert!(checked_file(d.path()).is_err());
    }
}
