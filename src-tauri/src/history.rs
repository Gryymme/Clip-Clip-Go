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
    #[serde(default, skip_serializing_if="Option::is_none")]
    pub diagnostics: Option<SavedDiagnostics>,
    pub status: String,
    pub started_at: u64,
    pub finished_at: u64,
    pub summary: String,
    pub source: String,
    pub output: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub output_count: Option<u16>,
    #[serde(default)]
    pub published_files: Vec<PublishedFile>,
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub output_deleted: bool,
    pub failure: Option<String>,
    pub category: String,
    #[serde(default, skip_serializing_if="Option::is_none")]
    pub thumbnail: Option<ThumbnailReference>,
}
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all="camelCase", deny_unknown_fields)]
pub struct ThumbnailReference { pub key:String, pub output:String, pub size:u64, pub modified:u64 }
// History retains only a bounded execution summary, never engine stderr or browser context.
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all="camelCase", deny_unknown_fields)]
pub struct SavedDiagnostics { version:u8, items:Vec<DiagnosticSummary> }
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all="camelCase", deny_unknown_fields)]
pub struct DiagnosticSummary { stage:String, engine:String, exit_code:Option<i32>, selected_ids:Vec<String> }
impl SavedDiagnostics {
    fn sanitize(mut self) -> Option<Self> {
        if self.version!=1 {return None;}
        self.items=self.items.into_iter().rev().take(12).filter_map(|mut item| {
            if !["inspecting","downloading","source validation","merging","converting","finalizing","final validation"].contains(&item.stage.as_str())||!["yt-dlp","FFmpeg","FFprobe"].contains(&item.engine.as_str()){return None;}
            item.selected_ids=item.selected_ids.into_iter().filter(|id|!id.is_empty()&&id.len()<=80&&id.bytes().all(|b|b.is_ascii_alphanumeric()||b"_.-".contains(&b))).take(8).collect();
            Some(item)
        }).collect();
        self.items.reverse();
        (!self.items.is_empty()).then_some(self)
    }
}
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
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
pub(crate) fn checked_file(path: &Path) -> Result<PublishedFile> {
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
fn clean_title(value:&str)->String {
    let mut result=String::new();
    for (n,line) in value.lines().enumerate() {
        if n>0 {result.push(' ');}
        let lower=line.to_ascii_lowercase();let mut i=0;
        while i<line.len() {
            let previous=line[..i].chars().next_back();
            let boundary=previous.is_none_or(|c|!c.is_ascii_alphanumeric()&&c!='_'&&c!='-');
            let rest=&lower[i..];
            if boundary {
                if ["authorization:","proxy-authorization:","cookie:","set-cookie:","referer:"].iter().any(|key|rest.starts_with(key)){result.push_str("[redacted]");break;}
                let url=rest.split_once("://").is_some_and(|(scheme,_)|!scheme.is_empty()&&scheme.len()<=31&&scheme.as_bytes()[0].is_ascii_alphabetic()&&scheme.bytes().all(|b|b.is_ascii_alphanumeric()||b"+.-".contains(&b)))||rest.strip_prefix("data:").is_some_and(|tail|tail.chars().next().is_some_and(|c|!c.is_whitespace()));
                if url {
                    while i<line.len() {let c=line[i..].chars().next().unwrap();if c.is_whitespace()||"<>\"'".contains(c){break;}i+=c.len_utf8();}
                    result.push_str("[redacted URL]");continue;
                }
                let key=["access_token","refresh_token","access-token","refresh-token","api_key","api-key","apikey","x-api-key","client_secret","x-amz-signature","x-goog-signature","token","signature","password","secret","credential"].into_iter().find(|key|rest.strip_prefix(key).is_some_and(|suffix|suffix.trim_start().starts_with([':', '='])));
                if key.is_some()||rest.starts_with("bearer ") {
                    i+=key.map_or(7,str::len);
                    while i<line.len()&&line[i..].starts_with(char::is_whitespace){i+=line[i..].chars().next().unwrap().len_utf8();}
                    if key.is_some(){i+=1;while i<line.len()&&line[i..].starts_with(char::is_whitespace){i+=line[i..].chars().next().unwrap().len_utf8();}}
                    let quote=line[i..].chars().next().filter(|c|*c=='\"'||*c=='\'');if quote.is_some(){i+=1;}
                    while i<line.len(){let c=line[i..].chars().next().unwrap();if quote.map_or(c.is_whitespace()||",;".contains(c),|q|c==q){break;}i+=c.len_utf8();}
                    if quote.is_some()&&i<line.len(){i+=1;}
                    result.push_str("[redacted]");continue;
                }
                let word=&line[i..line[i..].find(|c:char|c.is_whitespace()||"<>\"'".contains(c)).map_or(line.len(),|end|i+end)];
                let jwt=word.starts_with("eyJ")&&word.split('.').count()==3&&word.len()>20;
                let credential=["ghp_","gho_","ghu_","ghs_","ghr_","github_pat_"].iter().any(|prefix|word.starts_with(prefix))||word.strip_prefix("sk-").is_some_and(|v|v.bytes().take(20).filter(u8::is_ascii_alphanumeric).count()==20);
                if jwt||credential {i+=word.len();result.push_str("[redacted]");continue;}
            }
            let c=line[i..].chars().next().unwrap();i+=c.len_utf8();if !c.is_control(){result.push(c);}
        }
    }
    result.trim().chars().take(300).collect()
}
impl Record {
    fn sanitize(mut self) -> Result<Self> {
        if self.id.len() > 100
            || !self
                .id
                .chars()
                .all(|c| c.is_ascii_alphanumeric() || c == '-')
            || self.id.is_empty()
            || !["Converter", "Images to PDF", "Merge PDF", "Split PDF", "Sign PDF", "Downloader"]
                .contains(&self.task.as_str())
            || !["completed", "failed", "cancelled"].contains(&self.status.as_str())
            || !["image", "video", "audio", "document"].contains(&self.category.as_str())
            || self.started_at == 0
            || self.finished_at < self.started_at
        {
            return Err("Invalid History record.".into());
        }
        if self.thumbnail.as_ref().is_some_and(|t|t.key!=self.id||(!self.published_files.iter().any(|p|p.path==t.output)&&self.output.as_ref()!=Some(&t.output))) {self.thumbnail=None;}
        self.title = clean_title(&self.title);
        self.diagnostics = self.diagnostics.and_then(SavedDiagnostics::sanitize);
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
        if self.task != "Split PDF" || self.output.is_none() || !self.output_count.is_some_and(|count| (1..=500).contains(&count)) {
            self.output_count = None;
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
        if self.title.is_empty()||self.title=="[redacted]" {
            if let Some(name)=self.published_files.first().map(|p|p.path.as_str()).or(self.output.as_deref()).and_then(|p|Path::new(p).file_name()).and_then(|n|n.to_str()) {
                self.title=clean_title(name);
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
            Change::Thumbnail {id,thumbnail} => {if let Some(record)=next.records.iter_mut().find(|r|r.id==id){record.thumbnail=thumbnail;}},
            Change::Remove { id } => next.records.retain(|r| r.id != id),
            Change::OutputDeleted { id } => {
                if let Some(record) = next.records.iter_mut().find(|r| r.id == id) {
                    record.output_deleted = true;
                    record.published_files.clear();
                    record.thumbnail = None;
                }
            }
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
    Thumbnail {id:String,thumbnail:Option<ThumbnailReference>},
    Append { record: Record },
    Remove { id: String },
    #[serde(skip_deserializing)]
    OutputDeleted { id: String },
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
    publication_id: Option<u64>,
) -> Result<Saved> {
    if matches!(change,Change::Thumbnail{..}) {return Err("Thumbnail references are native-owned".into());}
    if let Change::Append { record } = &mut change {
        record.published_files.clear();
        record.output_deleted = false;
        record.thumbnail=None;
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
                record.published_files = core.core.publication(Path::new(output))
                    .filter(|(id, _)| Some(*id) == publication_id)
                    .map(|(_, files)| files).unwrap_or_default();
                if let Some(file) = record.published_files.first() {
                    let ext = Path::new(&file.path)
                        .extension()
                        .unwrap_or_default()
                        .to_string_lossy()
                        .to_lowercase();
                    record.category = match ext.as_str() {
                        "png" | "jpg" | "jpeg" | "webp" | "gif" | "bmp" | "tiff" | "ico" => "image",
                        "mp4" | "mkv" | "webm" | "mov" => "video",
                        "mp3" | "wav" | "flac" | "ogg" | "opus" | "m4a" => "audio",
                        _ => "document",
                    }
                    .into();
                }
            }
        }
    }
    let saved=state.0.lock().unwrap().change(&location(&app)?, change)?;
    schedule_previews(&app);
    Ok(saved)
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
            .find(|r| r.id == id && r.status == "completed" && !r.output_deleted)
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
            diagnostics: None,
            status: status.into(),
            started_at: 1,
            finished_at: n + 1,
            summary: "FLAC".into(),
            source: "tone.wav".into(),
            output: Some(r"C:\fixture.flac".into()),
            output_count: None,
            published_files: vec![],
            output_deleted: false,
            failure: Some("https://media.test/item?signature=private Cookie: password".into()),
            category: "audio".into(),
            thumbnail: None,
        }
    }
    #[test]
    fn split_pdf_history_persists_output_count_and_respects_disabled_recording() {
        let d = dir();
        let path = d.path().join("history.json");
        let mut store = Store::default();
        let mut split = record(1, "completed");
        split.task = "Split PDF".into();
        split.output = Some(r"C:\PDFs\report-split".into());
        split.output_count = Some(3);
        store.change(&path, Change::Append { record: split.clone() }).unwrap();
        let saved = Store::default().change(&path, Change::Load).unwrap();
        assert_eq!(saved.records[0].task, "Split PDF");
        assert_eq!(saved.records[0].output_count, Some(3));
        assert_eq!(saved.records[0].output, split.output);
        store.change(&path, Change::Enabled { enabled: false }).unwrap();
        split.id = "disabled-split".into();
        let saved = store.change(&path, Change::Append { record: split }).unwrap();
        assert_eq!(saved.records.len(), 1);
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
    fn titles_preserve_human_text_and_redact_only_sensitive_portions() {
        let fixtures:serde_json::Value=serde_json::from_str(include_str!("../../tests/fixtures/history-titles.json")).unwrap();
        for case in fixtures.as_array().unwrap() {
            let input=case["input"].as_str().unwrap();let expected=case["expected"].as_str().unwrap();
            assert_eq!(clean_title(input),expected);assert_eq!(clean_title(&clean_title(input)),expected);
            let mut r=record(1,"completed");r.title=input.into();assert_eq!(r.sanitize().unwrap().title,expected);
        }
        assert_eq!(clean_title(&"🦊".repeat(400)).chars().count(),300);
    }
    #[test]
    fn legacy_redacted_title_recovers_output_filename_without_fetching() {
        let mut r=record(1,"completed");r.title="[redacted]".into();r.output=Some(r"C:\Fixture outputs\Secret Cookie recipe.webm".into());
        assert_eq!(r.clone().sanitize().unwrap().title,"Secret Cookie recipe.webm");
        r.output=None;assert_eq!(r.clone().sanitize().unwrap().title,"[redacted]");
        r.output=Some(r"C:\Fixture outputs\Pages".into());r.published_files=vec![PublishedFile{path:r"C:\Fixture outputs\Pages\Published page.png".into(),size:1,modified:1,identity:String::new()}];
        assert_eq!(r.sanitize().unwrap().title,"Published page.png");
    }
    #[test]
    fn diagnostics_summary_is_versioned_bounded_and_survives_restart_without_logs() {
        let d=dir();let path=d.path().join("history.json");let mut r=record(1,"failed");
        let raw=serde_json::json!({"version":1,"items":(0..20).map(|_|serde_json::json!({"stage":"downloading","engine":"yt-dlp","exitCode":1,"selectedIds":["137","140","https://cdn.test/?token=private"]})).collect::<Vec<_>>()});
        r.diagnostics=Some(serde_json::from_value(raw.clone()).unwrap());
        Store::default().change(&path,Change::Append{record:r}).unwrap();
        let mut restarted=Store::default();let loaded=&restarted.load(&path).unwrap().records[0];
        assert_eq!(loaded.diagnostics.as_ref().unwrap().items.len(),12);
        assert_eq!(loaded.diagnostics.as_ref().unwrap().items[0].selected_ids,vec!["137","140"]);
        let json=std::fs::read_to_string(&path).unwrap();assert!(!json.contains("private"));assert!(!json.contains("detail"));
        let mut invalid=raw.clone();invalid["version"]=serde_json::json!(2);assert!(serde_json::from_value::<SavedDiagnostics>(invalid).unwrap().sanitize().is_none());
        let mut invalid=raw.clone();invalid["items"][0]["detail"]=serde_json::json!("Cookie: private");assert!(serde_json::from_value::<SavedDiagnostics>(invalid).is_err());
        let invalid=serde_json::json!({"version":1,"items":[{"stage":"Cookie: private","engine":"yt-dlp","exitCode":null,"selectedIds":[]}]});assert!(serde_json::from_value::<SavedDiagnostics>(invalid).unwrap().sanitize().is_none());
        let mut old=serde_json::to_value(loaded).unwrap();old.as_object_mut().unwrap().remove("diagnostics");assert!(serde_json::from_value::<Record>(old).unwrap().sanitize().unwrap().diagnostics.is_none());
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
    let _ = state;
    tauri::async_runtime::spawn_blocking(move||{
        if let Some(image)=fast_preview(&app,&id){return Ok(image);}
        let _worker=PREVIEW_SERIAL.lock().map_err(|_|"Thumbnail worker unavailable")?;
        reconcile_preview(&app,&id)
    }).await.map_err(|e|e.to_string())?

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
    recycle: impl FnMut(&Path) -> Result<()>,
) -> Result<()> {
    if record.status != "completed" || record.output_deleted {
        return Err("No verified output is available. You can remove the job from the list.".into());
    }
    recycle_files(&record.published_files, saved, Some(&record.id), recycle)
}

fn verify_published_file(file: &PublishedFile) -> Result<bool> {
    let path = Path::new(&file.path);
    if !output_exists(path)? { return Ok(false); }
    let current = checked_file(path)?;
    if file.identity.is_empty() || current != *file {
        return Err("An output has changed since publication. Record retained.".into());
    }
    Ok(true)
}

fn recycle_files(
    files: &[PublishedFile],
    saved: &Saved,
    own_record: Option<&str>,
    mut recycle: impl FnMut(&Path) -> Result<()>,
) -> Result<()> {
    if files.is_empty() {
        return Err("No verified output is available. You can remove the job from the list.".into());
    }
    for file in files {
        let path = Path::new(&file.path);
        if saved.records.iter().any(|r| {
            Some(r.id.as_str()) != own_record && !r.output_deleted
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
        verify_published_file(file)?;
    }
    let mut recycled = 0;
    for file in files {
        let path = Path::new(&file.path);
        let result = (|| -> Result<bool> {
            if !verify_published_file(file)? {
                return Ok(false);
            }
            recycle(path)?;
            Ok(true)
        })();
        match result {
            Ok(true)=>recycled+=1,
            Ok(false)=>{},
            Err(error)=>return Err(format!("Could not recycle {}: {}. {} earlier output(s) were recycled; record retained.",path.file_name().unwrap_or_default().to_string_lossy(),error,recycled)),
        }
    }
    Ok(())
}
#[tauri::command]
pub async fn history_delete(app: tauri::AppHandle, id: String) -> Result<Option<u64>> {
    // Serialize with record mutations and duplicate removals throughout the operation.
    let location = location(&app)?;
    let handle = app.clone();
    tauri::async_runtime::spawn_blocking(move||{
 let state=handle.state::<Runtime>();let mut store=state.0.lock().unwrap();let saved=store.load(&location)?.clone();
 let record=saved.records.iter().find(|r|r.id==id).ok_or("Record unavailable")?;
 if record.status!="completed"||record.published_files.is_empty(){return Err("This older record has no verified file manifest. Remove history only; files were not deleted.".into());}
 for file in &record.published_files {if handle.state::<crate::conversion::Runtime>().core.selected_input(Path::new(&file.path)){return Err("An output is selected as an input in this session. Record retained.".into());}}
 if let Err(error)=recycle_outputs(record,&saved,crate::history_shell::recycle){drop(store);schedule_previews(&handle);return Err(error);}
 let core=&handle.state::<crate::conversion::Runtime>().core;
 let publication=record.output.as_ref().and_then(|path|core.publication(Path::new(path))
     .filter(|(_, files)| *files==record.published_files).map(|(id, _)|(PathBuf::from(path),id)));
 store.change(&location,Change::Remove{id})?;
 if let Some((path,id))=&publication { core.forget_publication(path,*id); }
 drop(store);schedule_previews(&handle);Ok(publication.map(|(_,id)|id))
 }).await.map_err(|e|e.to_string())?
}

fn queue_publication(core: &crate::conversion::Core, output: &Path, publication_id: u64) -> Result<Vec<PublishedFile>> {
    core.publication(output).filter(|(id, _)| *id == publication_id).map(|(_, files)| files)
        .ok_or_else(|| "This job has no verified output available. You can remove it from the list.".into())
}

fn removal_paths(files: &[PublishedFile]) -> Result<Vec<String>> {
    let mut existing = false;
    for file in files { existing |= verify_published_file(file)?; }
    Ok(if existing { files.iter().map(|file| file.path.clone()).collect() } else { vec![] })
}

#[tauri::command]
pub async fn history_removal_paths(app: tauri::AppHandle, id: String) -> Result<Vec<String>> {
    let path = location(&app)?;
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<Runtime>();
        let files = state.0.lock().unwrap().load(&path)?.records.iter()
            .find(|record| record.id == id && record.status == "completed" && !record.output_deleted)
            .map(|record| record.published_files.clone()).unwrap_or_default();
        removal_paths(&files)
    }).await.map_err(|error| error.to_string())?
}

#[tauri::command]
pub async fn queue_removal_paths(app: tauri::AppHandle, output: String, publication_id: u64) -> Result<Vec<String>> {
    tauri::async_runtime::spawn_blocking(move || {
        let core = &app.state::<crate::conversion::Runtime>().core;
        let files = queue_publication(core, Path::new(&output), publication_id)?;
        removal_paths(&files)
    }).await.map_err(|error| error.to_string())?
}

fn recycle_queue_output(
    store: &mut Store, location: &Path, core: &crate::conversion::Core,
    output: &Path, publication_id: u64, attempt_id: Option<&str>,
    recycle: impl FnMut(&Path) -> Result<()>,
) -> Result<()> {
    let files = queue_publication(core, output, publication_id)?;
    let saved = store.load(location)?;
    let own_record = saved.records.iter().find(|record| {
        Some(record.id.as_str()) == attempt_id && record.published_files == files
            && record.output.as_deref().is_some_and(|path| same_output(Path::new(path), output))
    }).map(|record| record.id.clone());
    if files.iter().any(|file| core.selected_input(Path::new(&file.path))) {
        return Err("An output is selected as an input in this session. Record retained.".into());
    }
    recycle_files(&files, saved, own_record.as_deref(), recycle)?;
    if let Some(id) = own_record { store.change(location, Change::OutputDeleted { id })?; }
    core.forget_publication(output, publication_id);
    Ok(())
}

#[tauri::command]
pub async fn queue_delete_output(app: tauri::AppHandle, output: String, publication_id: u64, attempt_id: Option<String>) -> Result<()> {
    let location = location(&app)?;
    tauri::async_runtime::spawn_blocking(move || {
        let history = app.state::<Runtime>();
        let core = &app.state::<crate::conversion::Runtime>().core;
        let result = recycle_queue_output(&mut history.0.lock().unwrap(), &location, core,
            Path::new(&output), publication_id, attempt_id.as_deref(), crate::history_shell::recycle);
        schedule_previews(&app);
        result
    }).await.map_err(|error| error.to_string())?
}

#[cfg(test)]
mod removal_tests {
    use super::*;

    #[test]
    fn canonical_windows_output_has_a_publication_manifest() {
        let (dir, _, _) = fixture();
        let output = dir.path().join("one.png").canonicalize().unwrap();
        assert!(output.exists(), "Open output can resolve the exact target");
        let core = crate::conversion::Core::default();
        let id = core.record_output(&output).unwrap();
        assert!(core.owned_output(&output));
        let manifest = queue_publication(&core, &output, id).unwrap();
        assert_eq!(removal_paths(&manifest).unwrap(), vec![output.to_string_lossy()]);
    }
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
            diagnostics: None,
            status: "completed".into(),
            started_at: 1,
            finished_at: 2,
            summary: "PNG".into(),
            source: "source.pdf".into(),
            output: Some(dir.path().to_string_lossy().into()),
            output_count: None,
            failure: None,
            category: "image".into(),
            thumbnail: None,
            published_files: files,
            output_deleted: false,
        };
        let mut saved = Saved::default();
        saved.records.push(r.clone());
        (dir, r, saved)
    }

    #[test]
    fn thumbnail_and_record_survive_disk_reinitialization() {
        use base64::Engine;
        let (dir,r,_)=fixture();let file=dir.path().join("history-v1.json");let cache=dir.path().join("history-thumbnails-v1");
        let mut store=Store::default();store.change(&file,Change::Append{record:r.clone()}).unwrap();
        let image=image::RgbaImage::from_pixel(32,24,image::Rgba([42,99,155,255]));
        let mut png=std::io::Cursor::new(Vec::new());image.write_to(&mut png,image::ImageFormat::Png).unwrap();
        let url=format!("data:image/png;base64,{}",base64::prelude::BASE64_STANDARD.encode(png.into_inner()));
        let hash=url.bytes().fold(2166136261u32,|hash,b|(hash^b as u32).wrapping_mul(16777619));
        let row=serde_json::json!({"key":r.id,"image":{"dataUrl":url,"width":32,"height":24},"hash":hash,"bytes":url.len()*2,"at":1});
        crate::history_cache::change(&cache,serde_json::from_value(serde_json::json!({"action":"put","row":row})).unwrap()).unwrap();
        drop(store); // No cached Store/bitmap/IndexedDB state participates in restore.
        let mut restarted=Store::default();let saved=restarted.load(&file).unwrap();assert_eq!(saved.records[0].id,r.id);
        let read=||crate::history_cache::change(&cache,serde_json::from_value(serde_json::json!({"action":"get","key":r.id})).unwrap()).unwrap();
        let restored=read();assert_eq!(restored["image"]["dataUrl"],url);
        if let Some(output)=std::env::var_os("CLIPCLIPGO_THUMBNAIL_FIXTURE") {
            let output=PathBuf::from(output);let workspace=Path::new(env!("CARGO_MANIFEST_DIR")).parent().unwrap().canonicalize().unwrap();
            assert!(output.parent().unwrap().canonicalize().unwrap().starts_with(&workspace));
            std::fs::write(output,serde_json::to_vec(&restored).unwrap()).unwrap();
        }
        let bytes=base64::prelude::BASE64_STANDARD.decode(restored["image"]["dataUrl"].as_str().unwrap().strip_prefix("data:image/png;base64,").unwrap()).unwrap();assert!(image::load_from_memory(&bytes).is_ok());
        // Only cache files are touched; missing/corrupt PNGs are optional previews.
        std::fs::write(cache.join("fixture.png"),b"corrupt").unwrap();assert!(read().is_null());
        std::fs::remove_file(cache.join("fixture.png")).unwrap();assert!(read().is_null());
        assert_eq!(restarted.load(&file).unwrap().records.len(),1);
        assert!(crate::history_cache::change(&cache,serde_json::from_value(serde_json::json!({"action":"get","key":"../source"})).unwrap()).unwrap().is_null());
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
    fn queue_recycling_uses_its_own_receipt_even_with_history_off() {
        let (dir, _, _) = fixture();
        let output = dir.path().join("one.png");
        let location = dir.path().join("history-v1.json");
        let core = crate::conversion::Core::default();
        let old_id = core.record_output(&output).unwrap();
        std::fs::rename(&output, dir.path().join("old.png")).unwrap();
        std::fs::write(&output, b"new publication").unwrap();
        let id = core.record_output(&output).unwrap();
        let mut store = Store::default();
        store.change(&location, Change::Enabled { enabled: false }).unwrap();
        assert!(recycle_queue_output(&mut store, &location, &core, &output, old_id, None,
            |_| panic!("An older Queue job must not recycle a newer output")).is_err());
        let error = recycle_queue_output(&mut store, &location, &core, &output, id, None,
            |_| Err("Mock locked output".into())).unwrap_err();
        assert!(error.contains("Mock locked output") && error.contains("record retained"));
        assert!(output.exists());
        assert!(core.publication(&output).is_some());
        recycle_queue_output(&mut store, &location, &core, &output, id, None,
            |path| std::fs::rename(path, dir.path().join("mock-recycled.png")).map_err(|err| err.to_string())).unwrap();
        assert!(!output.exists());
        assert!(!core.owned_output(&output));
        assert!(store.load(&location).unwrap().records.is_empty());
    }

    #[test]
    fn queue_recycling_marks_only_its_matching_history_destination_deleted() {
        let (dir, mut record, _) = fixture();
        let output = dir.path().join("one.png");
        let location = dir.path().join("history-v1.json");
        let core = crate::conversion::Core::default();
        let id = core.record_output(&output).unwrap();
        record.output = Some(output.to_string_lossy().into_owned());
        record.published_files = core.publication(&output).unwrap().1;
        let mut store = Store::default();
        store.change(&location, Change::Append { record: record.clone() }).unwrap();
        assert!(recycle_queue_output(&mut store, &location, &core, &output, id, Some("another-attempt"),
            |_| panic!("An unrelated History reference still protects the output")).is_err());
        recycle_queue_output(&mut store, &location, &core, &output, id, Some(&record.id),
            |path| std::fs::rename(path, dir.path().join("mock-recycled.png")).map_err(|err| err.to_string())).unwrap();
        let mut reloaded = Store::default();
        let history = &reloaded.load(&location).unwrap().records[0];
        assert!(history.output_deleted);
        assert_eq!(history.output, record.output);
        assert!(history.published_files.is_empty());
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

// All writes, reference updates and orphan cleanup share this worker gate.
static PREVIEW_SERIAL: Mutex<()> = Mutex::new(());
static PREVIEW_FAILURES: std::sync::LazyLock<Mutex<std::collections::HashSet<String>>> = std::sync::LazyLock::new(||Mutex::new(std::collections::HashSet::new()));
static PREVIEW_RUNNING: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);
static PREVIEW_DIRTY: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);
fn cache_root(app:&tauri::AppHandle)->Result<PathBuf>{Ok(location(app)?.parent().ok_or("No app data")?.join("history-thumbnails-v1"))}
fn cache_op(root:&Path,op:crate::history_cache::Change)->Result<serde_json::Value>{
    let _guard=crate::history_cache::LOCK.lock().map_err(|_|"Cache unavailable")?;
    crate::history_cache::change(root,op)
}
#[derive(Debug,PartialEq)]
enum OutputState { Present(u64,u64), Missing, Unavailable }
fn output_state(path:&Path)->OutputState {
    use std::os::windows::fs::MetadataExt;
    match std::fs::symlink_metadata(path) {
        Ok(meta) if meta.is_file() && meta.file_attributes()&0x400==0 => OutputState::Present(meta.len(),meta.last_write_time()),
        Err(error) if error.kind()==std::io::ErrorKind::NotFound => {
            if path.parent().is_some_and(|p|std::fs::read_dir(p).is_ok()){return OutputState::Missing;}
            // A missing parent on an online fixed local volume is confirmed gone.
            // Disconnected shares/removable drives remain unavailable, not deleted.
            let text=path.to_string_lossy();let text=text.strip_prefix(r"\\?\").unwrap_or(&text);
            if text.as_bytes().get(1)==Some(&b':') {
                let root=format!(r"{}:\",&text[..1]);let wide:Vec<u16>=root.encode_utf16().chain(Some(0)).collect();
                if unsafe{windows_sys::Win32::Storage::FileSystem::GetDriveTypeW(wide.as_ptr())}==3 && std::fs::read_dir(&root).is_ok(){return OutputState::Missing;}
            }
            OutputState::Unavailable
        },
        _=>OutputState::Unavailable,
    }
}
fn record_preview(store:&mut Store,path:&Path,id:&str,thumbnail:Option<ThumbnailReference>)->Result<()> {
    store.change(path,Change::Thumbnail{id:id.into(),thumbnail})?;Ok(())
}
fn read_cached(root:&Path,key:&str)->Option<crate::preview::Thumbnail>{
    let row=cache_op(root,crate::history_cache::Change::Get{key:key.into()}).ok()?;
    let image=row.get("image")?;
    Some(crate::preview::Thumbnail{data_url:image["dataUrl"].as_str()?.into(),width:image["width"].as_u64()? as u32,height:image["height"].as_u64()? as u32,source_width:None,source_height:None})
}
fn write_preview(root:&Path,key:&str,image:crate::preview::Thumbnail)->Result<()> {
    use base64::Engine;
    if image.data_url.len()>524310 || image.width==0 || image.height==0 || image.width>320 || image.height>240 {return Err("Invalid thumbnail dimensions or byte budget".into());}
    let mut bytes=base64::prelude::BASE64_STANDARD.decode(image.data_url.strip_prefix("data:image/png;base64,").ok_or("Invalid PNG")?).map_err(|e|e.to_string())?;
    // Validate before resizing: migration pixels arrive over IPC, not only from native generators.
    let decoded=crate::history_cache::decode(&bytes)?;
    if decoded.width()!=image.width || decoded.height()!=image.height {return Err("Invalid thumbnail dimensions".into());}
    let (mut width,mut height)=(image.width,image.height);
    if bytes.len()>262144 {
        let scaled=decoded.thumbnail(256,192);
        width=scaled.width();height=scaled.height();let mut out=std::io::Cursor::new(Vec::new());scaled.write_to(&mut out,image::ImageFormat::Png).map_err(|e|e.to_string())?;bytes=out.into_inner();
    }
    let data_url=format!("data:image/png;base64,{}",base64::prelude::BASE64_STANDARD.encode(bytes));
    let hash=data_url.bytes().fold(2166136261u32,|hash,b|(hash^b as u32).wrapping_mul(16777619));
    let row=crate::history_cache::Row{key:key.into(),bytes:data_url.len() as u64*2,hash,at:std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap_or_default().as_millis() as u64,image:crate::history_cache::Image{data_url,width,height}};
    cache_op(root,crate::history_cache::Change::Put{row})?;Ok(())
}
fn permits_output_preview(record: &Record) -> bool {
    record.status == "completed" && !record.output_deleted && record.task != "Sign PDF"
}

fn fast_preview(app:&tauri::AppHandle,id:&str)->Option<crate::preview::Thumbnail>{
    let state=app.state::<Runtime>();let reference={let mut store=state.0.lock().ok()?;store.load(&location(app).ok()?).ok()?.records.iter().find(|r|r.id==id&&permits_output_preview(r))?.thumbnail.clone()?};
    match output_state(Path::new(&reference.output)){OutputState::Unavailable=>{},OutputState::Present(size,modified) if size==reference.size&&modified==reference.modified=>{},_=>return None}
    read_cached(&cache_root(app).ok()?,&reference.key)
}
fn reconcile_preview(app:&tauri::AppHandle,id:&str)->Result<crate::preview::Thumbnail>{
    let state=app.state::<Runtime>();let location=location(app)?;let root=cache_root(app)?;
    reconcile_record(&mut ||{let mut store=state.0.lock().unwrap();Ok(store.load(&location)?.records.iter().find(|r|r.id==id&&permits_output_preview(r)).cloned())},&root,&mut |reference|{let mut store=state.0.lock().unwrap();record_preview(&mut store,&location,id,reference)},&mut |path|{
        {let mut store=state.0.lock().unwrap();let saved=store.load(&location)?;clean_preview_orphans(&root,&saved.records)?;}
        let fingerprint=format!("{}:{:?}",path.to_string_lossy(),output_state(path));
        if PREVIEW_FAILURES.lock().unwrap().contains(&fingerprint){return Err("Preview unavailable for this output fingerprint".into());}
        let result=(||{if crate::images::is_image_input(path){crate::preview::history_output(path,None)}
        else if crate::engine::is_video_input(path).unwrap_or(false){let core=app.state::<crate::conversion::Runtime>();let engines=core.core.engines()?;crate::preview::history_output(path,Some(&engines))}
        else {crate::history_shell::thumbnail(path)}})();
        if result.is_err(){let mut failures=PREVIEW_FAILURES.lock().unwrap();if failures.len()>=500{failures.clear();}failures.insert(fingerprint);}
        result
    },&mut output_state)
}
fn reconcile_record(
    load:&mut impl FnMut()->Result<Option<Record>>,root:&Path,
    save:&mut impl FnMut(Option<ThumbnailReference>)->Result<()>,
    generate:&mut impl FnMut(&Path)->Result<crate::preview::Thumbnail>,
    probe:&mut impl FnMut(&Path)->OutputState,
)->Result<crate::preview::Thumbnail>{
    let record=load()?.ok_or("Record unavailable")?;
    if let Some(reference)=&record.thumbnail {
        match probe(Path::new(&reference.output)) {
            OutputState::Unavailable=>return read_cached(root,&reference.key).ok_or("Output temporarily unavailable".into()),
            OutputState::Present(size,modified) if size==reference.size&&modified==reference.modified=>{if let Some(image)=read_cached(root,&reference.key){return Ok(image);}},
            _=>{cache_op(root,crate::history_cache::Change::Remove{key:reference.key.clone()})?;save(None)?;},
        }
    }
    let candidates:Vec<_>=if record.published_files.is_empty(){record.output.iter().map(|path|(path.clone(),None)).collect()}else{record.published_files.iter().map(|f|(f.path.clone(),Some((f.size,f.modified)))).collect()};
    if record.thumbnail.is_none() && !candidates.is_empty() && candidates.iter().all(|(path,_)|probe(Path::new(path))==OutputState::Missing){cache_op(root,crate::history_cache::Change::Remove{key:record.id.clone()})?;}
    for (path,published) in candidates.into_iter().take(32) {
        let OutputState::Present(size,modified)=probe(Path::new(&path)) else{continue;};
        if record.thumbnail.is_none() && published.is_some_and(|fingerprint|fingerprint!=(size,modified)){cache_op(root,crate::history_cache::Change::Remove{key:record.id.clone()})?;}
        // Recover existing native/legacy copies only when their publication
        // fingerprint is still current. Otherwise generate from the local output.
        let image=if record.thumbnail.is_none()&&published==Some((size,modified)){read_cached(root,&record.id).map(Ok).unwrap_or_else(||generate(Path::new(&path)))}else{generate(Path::new(&path))};
        let Ok(image)=image else{continue;};
        if probe(Path::new(&path))!=OutputState::Present(size,modified){continue;}
        if load()?.is_none(){return Err("Record removed while generating".into());}
        write_preview(root,&record.id,image)?;
        let reference=ThumbnailReference{key:record.id.clone(),output:path,size,modified};
        // A separate field update merges against the latest native record; late
        // append/progress snapshots can never replace this reference.
        save(Some(reference))?;
        return read_cached(root,&record.id).ok_or("Cached preview unreadable".into());
    }
    Err("No available local output preview".into())
}
fn clean_preview_orphans(root:&Path,records:&[Record])->Result<()> {
    let keep:std::collections::HashSet<_>=records.iter().flat_map(|r|[r.id.clone(),r.thumbnail.as_ref().map(|t|t.key.clone()).unwrap_or_else(||r.id.clone())]).collect();
    if !root.exists(){return Ok(());}
    for entry in std::fs::read_dir(root).map_err(|e|e.to_string())?.take(2048).flatten(){
        let path=entry.path();
        if path.file_name().is_some_and(|n|n.to_string_lossy().starts_with("thumbnail-write-")) {crate::history_cache::safe(&path)?;if path.is_file(){std::fs::remove_file(&path).map_err(|e|e.to_string())?;}continue;}
        let Some(key)=path.file_stem().and_then(|k|k.to_str()) else{continue;};
        if path.extension().is_some_and(|e|e=="png"||e=="json") && !keep.contains(key) && !key.is_empty() && key.len()<=100 && key.bytes().all(|b|b.is_ascii_alphanumeric()||b==b'-') {
            cache_op(root,crate::history_cache::Change::Remove{key:key.into()})?;
        }
    }Ok(())
}
fn schedule_previews(app:&tauri::AppHandle){
    use std::sync::atomic::Ordering::SeqCst;
    PREVIEW_DIRTY.store(true,SeqCst);
    if PREVIEW_RUNNING.swap(true,SeqCst){return;}
    let app=app.clone();tauri::async_runtime::spawn_blocking(move||{
        loop {
            PREVIEW_DIRTY.store(false,SeqCst);
            let ids={let state=app.state::<Runtime>();let mut store=state.0.lock().unwrap();location(&app).and_then(|path|store.load(&path)).map(|saved|saved.records.iter().filter(|r|permits_output_preview(r)).map(|r|r.id.clone()).collect::<Vec<_>>()).unwrap_or_default()};
            for id in ids.into_iter().take(500){
                {let _serial=PREVIEW_SERIAL.lock().unwrap();let _=reconcile_preview(&app,&id);}
                use tauri::Emitter;let _=app.emit("history-preview-ready",&id);
                std::thread::sleep(std::time::Duration::from_millis(10));
            }
            {let _serial=PREVIEW_SERIAL.lock().unwrap();let state=app.state::<Runtime>();let mut store=state.0.lock().unwrap();if let Ok(path)=location(&app){if let Ok(saved)=store.load(&path){if let Ok(root)=cache_root(&app){let _=clean_preview_orphans(&root,&saved.records);}}}}
            if !PREVIEW_DIRTY.swap(false,SeqCst){break;}
        }
        PREVIEW_RUNNING.store(false,SeqCst);
        if PREVIEW_DIRTY.load(SeqCst){schedule_previews(&app);}
    });
}
pub(crate) fn preview_cache_request(app:&tauri::AppHandle,change:crate::history_cache::Change)->Result<serde_json::Value>{
    if let crate::history_cache::Change::Get{key}=&change {if let Some(image)=fast_preview(app,key){let hash=image.data_url.bytes().fold(2166136261u32,|h,b|(h^b as u32).wrapping_mul(16777619));return Ok(serde_json::json!({"key":key,"image":{"dataUrl":image.data_url,"width":image.width,"height":image.height},"hash":hash,"bytes":image.data_url.len()*2,"at":0}));}}
    let _serial=PREVIEW_SERIAL.lock().map_err(|_|"Preview worker unavailable")?;
    let root=cache_root(app)?;
    match change {
        crate::history_cache::Change::Put{row}=>{
            let state=app.state::<Runtime>();let mut store=state.0.lock().unwrap();let location=location(app)?;
            let record=store.load(&location)?.records.iter().find(|r|r.id==row.key&&permits_output_preview(r)).cloned().ok_or("Record unavailable")?;
            if record.thumbnail.is_some(){return Ok(serde_json::Value::Null);}
            clean_preview_orphans(&root,&store.load(&location)?.records)?;
            let output=record.published_files.iter().find(|p|output_state(Path::new(&p.path))==OutputState::Present(p.size,p.modified)).ok_or("Output unavailable or changed")?;
            write_preview(&root,&record.id,crate::preview::Thumbnail{data_url:row.image.data_url,width:row.image.width,height:row.image.height,source_width:None,source_height:None})?;
            record_preview(&mut store,&location,&record.id,Some(ThumbnailReference{key:record.id.clone(),output:output.path.clone(),size:output.size,modified:output.modified}))?;
            Ok(serde_json::Value::Null)
        },
        crate::history_cache::Change::Get{key}=>{
            let image=reconcile_preview(app,&key)?;let data_url=image.data_url;
            let hash=data_url.bytes().fold(2166136261u32,|hash,b|(hash^b as u32).wrapping_mul(16777619));
            Ok(serde_json::json!({"key":key,"image":{"dataUrl":data_url,"width":image.width,"height":image.height},"hash":hash,"bytes":data_url.len()*2,"at":0}))
        },
        crate::history_cache::Change::Remove{key}=>{
            let state=app.state::<Runtime>();let mut store=state.0.lock().unwrap();if store.load(&location(app)?)?.records.iter().any(|r|r.id==key||r.thumbnail.as_ref().is_some_and(|t|t.key==key)){return Ok(serde_json::Value::Null);}
            cache_op(&root,crate::history_cache::Change::Remove{key})
        },
        op=>cache_op(&root,op),
    }
}

#[cfg(test)]
mod thumbnail_tests {
    use super::*;
    use std::cell::RefCell;
    fn setup()->(tempfile::TempDir,PathBuf,PathBuf){
        let root=Path::new(env!("CARGO_MANIFEST_DIR")).join("target/history-persistence-fixtures");std::fs::create_dir_all(&root).unwrap();
        let dir=tempfile::tempdir_in(root).unwrap();let history=dir.path().join("history-v1.json");let cache=dir.path().join("history-thumbnails-v1");
        let output=dir.path().join("Published 王's image.png");image::RgbaImage::from_pixel(640,360,image::Rgba([30,70,100,255])).save(&output).unwrap();
        let record=Record{id:"persistent-job".into(),task:"Converter".into(),title:"Generated fixture".into(),diagnostics:None,status:"completed".into(),started_at:1,finished_at:2,summary:"PNG".into(),source:"source.png".into(),output:Some(output.to_string_lossy().into()),output_count:None,published_files:publication_files(&output),output_deleted:false,failure:None,category:"image".into(),thumbnail:None};
        Store::default().change(&history,Change::Append{record}).unwrap();(dir,history,cache)
    }
    fn run(history:&Path,cache:&Path,generate:&mut impl FnMut(&Path)->Result<crate::preview::Thumbnail>,probe:&mut impl FnMut(&Path)->OutputState)->Result<crate::preview::Thumbnail>{
        let state=RefCell::new(Store::default());
        reconcile_record(&mut ||Ok(state.borrow_mut().load(history)?.records.first().cloned()),cache,&mut |reference|record_preview(&mut state.borrow_mut(),history,"persistent-job",reference),generate,probe)
    }
    fn local(path:&Path)->Result<crate::preview::Thumbnail>{crate::preview::history_output(path,None)}
    #[test]
    fn sign_pdf_outputs_are_excluded_from_history_preview_storage() {
        let (_dir, history, _cache) = setup();
        let mut record = Store::default().load(&history).unwrap().records[0].clone();
        assert!(permits_output_preview(&record));
        record.task = "Sign PDF".into();
        assert!(!permits_output_preview(&record));
    }
    #[test]
    fn migration_rejects_oversized_and_mismatched_pngs_before_resizing() {
        use base64::Engine;
        let (_dir,_history,cache)=setup();
        let mut png=std::io::Cursor::new(Vec::new());
        image::DynamicImage::new_rgba8(321,1).write_to(&mut png,image::ImageFormat::Png).unwrap();
        let mut bytes=png.into_inner();
        // A small compressed image with trailing bytes used to enter the unbounded resize path.
        bytes.resize(270000,0);
        let image=crate::preview::Thumbnail{data_url:format!("data:image/png;base64,{}",base64::prelude::BASE64_STANDARD.encode(bytes)),width:320,height:1,source_width:None,source_height:None};
        assert!(write_preview(&cache,"untrusted",image).is_err());
        let oversized=crate::preview::Thumbnail{data_url:format!("data:image/png;base64,{}","A".repeat(524312)),width:1,height:1,source_width:None,source_height:None};
        assert!(write_preview(&cache,"untrusted",oversized).is_err());
        let mut image=local(&_dir.path().join("Published 王's image.png")).unwrap();
        image.width=1;
        assert!(write_preview(&cache,"untrusted",image).is_err());
        assert!(!cache.exists(),"Rejected pixels must not create cache files");
        // A legitimate noisy native preview may exceed the on-disk PNG cap; it still shrinks safely.
        let mut seed=42u32;
        let pixels=image::RgbaImage::from_fn(320,240,|_,_|{seed=seed.wrapping_mul(1664525).wrapping_add(1013904223);image::Rgba(seed.to_le_bytes())});
        let mut png=std::io::Cursor::new(Vec::new());
        image::DynamicImage::ImageRgba8(pixels).write_to(&mut png,image::ImageFormat::Png).unwrap();
        let bytes=png.into_inner();assert!(bytes.len()>262144);
        write_preview(&cache,"bounded",crate::preview::Thumbnail{data_url:format!("data:image/png;base64,{}",base64::prelude::BASE64_STANDARD.encode(bytes)),width:320,height:240,source_width:None,source_height:None}).unwrap();
        assert!(std::fs::metadata(cache.join("bounded.png")).unwrap().len()<=262144);
        let image=read_cached(&cache,"bounded").unwrap();assert!(image.width<=256&&image.height<=192);
    }
    #[test]
    fn persistence_child(){
        let Some(root)=std::env::var_os("CLIPCLIPGO_PERSISTENCE_CHILD") else{return;};let root=PathBuf::from(root);
        assert!(root.canonicalize().unwrap().starts_with(Path::new(env!("CARGO_MANIFEST_DIR")).join("target/history-persistence-fixtures").canonicalize().unwrap()));
        let history=root.join("history-v1.json");let cache=root.join("history-thumbnails-v1");
        let image=if std::env::var("CLIPCLIPGO_PERSISTENCE_MODE").unwrap()=="create"{run(&history,&cache,&mut local,&mut output_state).unwrap()}
            else {run(&history,&cache,&mut |_|panic!("Restart must read the saved PNG, not generate"),&mut output_state).unwrap()};
        let mut store=Store::default();let saved=store.load(&history).unwrap();let reference=saved.records[0].thumbnail.as_ref().unwrap();assert!(cache.join(format!("{}.png",reference.key)).is_file());
        assert_eq!((image.width,image.height),(320,180));
        let row=cache_op(&cache,crate::history_cache::Change::Get{key:reference.key.clone()}).unwrap();
        std::fs::write(root.join("restored-presentation.json"),serde_json::to_vec(&row).unwrap()).unwrap();
    }
    #[test]
    fn separate_process_record_png_and_presentation_restore(){
        let (dir,history,cache)=setup();
        for mode in ["create","restore"] {
            let child=std::process::Command::new(std::env::current_exe().unwrap()).args(["--exact","history::thumbnail_tests::persistence_child","--nocapture"])
                .env("CLIPCLIPGO_PERSISTENCE_CHILD",dir.path()).env("CLIPCLIPGO_PERSISTENCE_MODE",mode).output().unwrap();
            assert!(child.status.success(),"{} {}",String::from_utf8_lossy(&child.stdout),String::from_utf8_lossy(&child.stderr));
        }
        let mut store=Store::default();let saved=store.load(&history).unwrap();assert!(saved.records[0].thumbnail.is_some());
        // A late append without the reference cannot overwrite the separate native field.
        let mut late=saved.records[0].clone();late.thumbnail=None;store.change(&history,Change::Append{record:late}).unwrap();assert!(store.load(&history).unwrap().records[0].thumbnail.is_some());
        if let Some(output)=std::env::var_os("CLIPCLIPGO_THUMBNAIL_FIXTURE") {
            let output=PathBuf::from(output);assert!(output.parent().unwrap().canonicalize().unwrap().starts_with(Path::new(env!("CARGO_MANIFEST_DIR")).parent().unwrap().canonicalize().unwrap()));
            std::fs::copy(dir.path().join("restored-presentation.json"),output).unwrap();
        }
        // Orphan/incomplete writes are removed while referenced PNGs survive.
        std::fs::write(cache.join("orphan.png"),b"interrupted").unwrap();std::fs::write(cache.join("thumbnail-write-interrupted"),b"partial").unwrap();
        clean_preview_orphans(&cache,&store.load(&history).unwrap().records).unwrap();assert!(!cache.join("orphan.png").exists());assert!(!cache.join("thumbnail-write-interrupted").exists());assert!(cache.join("persistent-job.png").exists());
        store.change(&history,Change::Clear).unwrap();clean_preview_orphans(&cache,&[]).unwrap();assert!(!cache.join("persistent-job.png").exists());
    }
    #[test]
    fn changed_missing_corrupt_and_temporary_access(){
        let (dir,history,cache)=setup();run(&history,&cache,&mut local,&mut output_state).unwrap();
        // Simulated access-denied/disconnected metadata, not a missing file.
        run(&history,&cache,&mut |_|panic!("Unavailable output must retain existing cache"),&mut |_|OutputState::Unavailable).unwrap();assert!(cache.join("persistent-job.png").exists());
        let output=dir.path().join("Published 王's image.png");image::RgbaImage::from_pixel(400,400,image::Rgba([100,0,0,255])).save(&output).unwrap();
        let mut generated=0;let image=run(&history,&cache,&mut |path|{generated+=1;local(path)},&mut output_state).unwrap();assert_eq!(generated,1);assert_eq!((image.width,image.height),(240,240));
        std::fs::write(cache.join("persistent-job.png"),b"corrupt").unwrap();assert!(run(&history,&cache,&mut local,&mut output_state).is_ok());
        std::fs::remove_file(output).unwrap();assert!(run(&history,&cache,&mut local,&mut output_state).is_err());assert!(!cache.join("persistent-job.png").exists());
        let mut store=Store::default();assert!(store.load(&history).unwrap().records[0].thumbnail.is_none());assert_eq!(store.load(&history).unwrap().records[0].status,"completed");
    }
    #[test]
    fn removal_during_generation_and_multioutput_recovery(){
        let (dir,history,cache)=setup();
        let state=RefCell::new(Store::default());
        let result=reconcile_record(&mut ||Ok(state.borrow_mut().load(&history)?.records.first().cloned()),&cache,&mut |reference|record_preview(&mut state.borrow_mut(),&history,"persistent-job",reference),&mut |path|{let image=local(path)?;state.borrow_mut().change(&history,Change::Clear).unwrap();Ok(image)},&mut output_state);assert!(result.is_err());assert!(!cache.join("persistent-job.png").exists());
        let (_other_dir,other_history,other_cache)=setup();
        let mut store=Store::default();let mut record=store.load(&other_history).unwrap().records[0].clone();
        let second=other_history.parent().unwrap().join("second.png");image::RgbaImage::from_pixel(20,30,image::Rgba([0,100,0,255])).save(&second).unwrap();record.published_files.extend(publication_files(&second));record.output=Some(other_history.parent().unwrap().to_string_lossy().into());
        store.change(&other_history,Change::Clear).unwrap();record.id="multi-output".into();store.change(&other_history,Change::Append{record:record.clone()}).unwrap();
        let state=RefCell::new(store);
        let mut load=||Ok(state.borrow_mut().load(&other_history)?.records.first().cloned());
        let mut save=|reference|record_preview(&mut state.borrow_mut(),&other_history,"multi-output",reference);
        reconcile_record(&mut load,&other_cache,&mut save,&mut local,&mut output_state).unwrap();
        let saved=state.borrow_mut().load(&other_history).unwrap().clone();let mut recycled=0;
        let failure=recycle_outputs(&saved.records[0],&saved,|path|{recycled+=1;if recycled==1 {std::fs::remove_file(path).map_err(|e|e.to_string())}else{Err("Simulated locked second output".into())}});
        assert!(failure.is_err());assert!(second.is_file());assert_eq!(state.borrow_mut().load(&other_history).unwrap().records.len(),1);
        let image=reconcile_record(&mut load,&other_cache,&mut save,&mut local,&mut output_state).unwrap();assert_eq!((image.width,image.height),(160,240));assert_eq!(load().unwrap().unwrap().thumbnail.unwrap().output,second.to_string_lossy());
        // The unrelated first fixture's source/output paths were never cache cleanup targets.
        assert!(dir.path().is_dir());
    }
    #[test]
    fn downloaded_video_recovers_a_local_frame_without_queue_or_network(){
        use crate::process::Runner;
        let (_dir,history,cache)=setup();let (ffmpeg,ffprobe)=crate::bundled::test_sidecars().unwrap();
        let control=crate::process::Control::default();let runner=crate::process::NativeRunner;
        let engines=crate::engine::inspect_engines(ffmpeg,ffprobe,None,&runner,&control).unwrap();
        let output=history.parent().unwrap().join("downloaded fixture.mp4");
        let mut args=["-hide_banner","-nostdin","-loglevel","error","-f","lavfi","-i","testsrc=size=96x64:rate=4","-t","1","-an","-c:v","libx264","-pix_fmt","yuv420p"].map(String::from).to_vec();args.push(output.to_string_lossy().into());
        let generated=runner.run(&engines.ffmpeg,&args,&control,Some(std::time::Duration::from_secs(15)),None).unwrap();assert!(generated.success,"{}",generated.stderr);
        let mut store=Store::default();let mut record=store.load(&history).unwrap().records[0].clone();store.change(&history,Change::Clear).unwrap();record.id="persistent-job".into();record.output=Some(output.to_string_lossy().into());record.task="Downloader".into();record.category="video".into();record.published_files=publication_files(&output);
        // Clear preserves seen IDs by design, so use another independent native store file.
        let history=history.with_file_name("video-history.json");Store::default().change(&history,Change::Append{record}).unwrap();
        let image=run(&history,&cache,&mut |path|crate::preview::history_output(path,Some(&engines)),&mut output_state).unwrap();assert!(image.width<=320&&image.height<=240);assert!(cache.join("persistent-job.png").is_file());
        run(&history,&cache,&mut |_|panic!("Cached video frame must survive service recreation"),&mut output_state).unwrap();
    }

}
