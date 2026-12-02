//! Narrow registration handoff. Never execute, replace or delete legacy files.
use super::{setup::{self, HostConfig, Registry}, shared::*, windows};
use serde::Serialize;
use sha2::{Digest, Sha256};
use std::path::{Path, PathBuf};
use std::sync::Mutex;

#[derive(Default)]
struct StartupState {
    attempted: bool,
    repaired: bool,
    failure: Option<String>,
}
// The runtime's startup worker, status reads and ordinary setup/removal share
// this gate. No frontend mount/poll can initiate another migration attempt.
#[derive(Default)]
pub struct Coordinator(Mutex<StartupState>);
impl Coordinator {
    pub fn startup_once(&self, installed: bool, repair: impl FnOnce() -> Result<bool>) -> Result<bool> {
        if !installed { return Ok(false); }
        let mut state = self.0.lock().map_err(|_| "Bridge setup coordination failed.")?;
        if state.attempted { return Ok(false); }
        state.attempted = true;
        match repair() {
            Ok(repaired) => { state.repaired = repaired; state.failure = None; Ok(repaired) }
            Err(error) => { state.failure = Some(error.clone()); Err(error) }
        }
    }
    pub fn setup<T>(&self, action: impl FnOnce() -> Result<T>) -> Result<T> {
        let mut state = self.0.lock().map_err(|_| "Bridge setup coordination failed.")?;
        let result = action();
        if result.is_ok() { state.failure = None; }
        result
    }
    pub fn read<T>(&self, read: impl FnOnce(Option<&str>) -> Result<T>) -> Result<T> {
        let state = self.0.lock().map_err(|_| "Bridge setup coordination failed.")?;
        read(state.failure.as_deref())
    }
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Assessment {
    pub kind: String,
    pub message: String,
    pub can_recover: bool,
    pub extension_id: Option<String>,
}
fn assessment(kind: &str, message: &str, id: Option<String>, recover: bool) -> Assessment {
    Assessment { kind: kind.into(), message: message.into(), extension_id: id, can_recover: recover }
}
pub fn installation_root(base: &Path, desktop: &Path, host_sha: &str) -> PathBuf {
    let key = format!("{}\0{}", setup::path_identity(desktop), host_sha);
    let hash: String = Sha256::digest(key.as_bytes()).iter().map(|b| format!("{b:02x}")).collect();
    base.join("installations").join(hash)
}
pub fn current_root(base: &Path, desktop: &Path, host: &Path, development: Option<&Path>) -> Result<PathBuf> {
    if let Some(root) = development { return Ok(root.to_owned()); }
    Ok(installation_root(base, desktop, &setup::digest(host)?))
}
fn manifest_root(value: &str) -> Result<PathBuf> {
    let path = windows::readable_path(Path::new(value));
    if !local_path(&path) || !path.file_name().is_some_and(|n| n.to_string_lossy().eq_ignore_ascii_case(setup::MANIFEST)) {
        return Err("registryTarget: not the ClipClipGO native-host manifest.".into());
    }
    std::path::absolute(&path).map_err(|_| "registryTarget: invalid local path.")?
        .parent().map(Path::to_owned).ok_or("registryTarget: missing directory.".into())
}
fn local_path(path: &Path) -> bool {
    path.is_absolute() && matches!(windows::readable_path(path).components().next(),
        Some(std::path::Component::Prefix(p)) if matches!(p.kind(), std::path::Prefix::Disk(_)))
}
fn lexical(path: &Path) -> String {
    setup::lexical_path_identity(path)
}
// Permit only the legacy per-user root, derived installation roots, or the
// historical project-relative development layout (bound to its desktop below).
fn location(base: &Path, root: &Path) -> Result<bool> {
    if !local_path(root) { return Err("registryTarget: only local bridge locations are supported; no network target was followed.".into()); }
    let legacy = lexical(root) == lexical(&base.join("chrome"));
    let scoped = root.parent().is_some_and(|p| lexical(p) == lexical(&base.join("installations")))
        && root.file_name().is_some_and(|n| n.to_string_lossy().len() == 64 && n.to_string_lossy().bytes().all(|b| b.is_ascii_hexdigit()));
    let development = root.file_name().is_some_and(|n| n.to_string_lossy().eq_ignore_ascii_case("chrome"))
        && root.parent().and_then(Path::file_name).is_some_and(|n| n.to_string_lossy().eq_ignore_ascii_case(".browser-companion"));
    if legacy || scoped || development {
        windows::no_reparse(root)?;
        return Ok(development);
    }
    Err("registryTarget: outside the supported ClipClipGO bridge locations. Registration was preserved. Run the installed runtime/bridge-diagnostics.ps1 and review the target; recovery cannot overwrite an external registration.".into())
}
fn inspect(base: &Path, root: &Path, current: &Path, desktop: &Path, host_sha: &str) -> Result<(HostConfig, bool)> {
    let development = location(base, root)?;
    let c = setup::metadata(root)?;
    if !local_path(&c.desktop_path) { return Err("desktopPath: unsupported nonlocal target; no old target was followed.".into()); }
    windows::no_reparse(&c.desktop_path)?;
    if development {
        let project = root.parent().and_then(Path::parent).ok_or("Invalid development root.")?;
        if !setup::same_path(&c.desktop_path, &project.join("src-tauri/target/debug/clip-clip-go.exe")) {
            return Err("desktopPath: development ownership does not match its project layout.".into());
        }
    } else if !setup::same_path(root, &base.join("chrome"))
        && !setup::same_path(root, &installation_root(base, &c.desktop_path, &c.host_sha256)) {
        return Err("registryTarget: installation-directory identity does not match ownership metadata.".into());
    }
    let is_current = setup::same_path(root, current) && setup::same_path(&c.desktop_path, desktop) && c.host_sha256 == host_sha;
    let mut extra = false;
    for item in std::fs::read_dir(root).map_err(|_| "Cannot inspect bridge directory.")?.take(65) {
        let item = item.map_err(|_| "Cannot inspect bridge entry.")?;
        if ![setup::CONFIG, setup::MANIFEST, setup::HOST_EXE].iter().any(|n| item.file_name() == *n) { extra = true; }
        else {
            windows::no_reparse(&item.path())?;
            if !item.file_type().map_err(|_| "Cannot inspect bridge entry type.")?.is_file() {
                return Err("Bridge entry type is invalid; nothing was replaced.".into());
            }
        }
    }
    // Only our derived current directory may be a partially staged transaction.
    if is_current && !extra && !root.join(setup::MANIFEST).exists() { return Ok((c, development)); }
    let known = c.host_sha256 == host_sha || serde_json::from_str::<serde_json::Value>(include_str!("trusted-releases.json"))
        .map_err(|_| "Invalid shipped provenance list.")?.as_array().is_some_and(|items|
            items.iter().any(|p| p["host_sha256"].as_str() == Some(c.host_sha256.as_str())));
    if root.join(setup::MANIFEST).exists() {
        setup::validate_manifest(root, &c)?;
    } else if !known {
        return Err("Native manifest is missing and host provenance is unknown. Registration was preserved; collect bridge-diagnostics.ps1 output for targeted review.".into());
    }
    if root.join(setup::HOST_EXE).exists() {
        let old_host = windows::executable(&root.join(setup::HOST_EXE), setup::HOST_EXE)?;
        if setup::digest(&old_host)? != c.host_sha256 && !is_current {
            return Err("hostSha256: stored host differs from the ownership record. Existing files and registration were preserved; collect diagnostics for targeted review.".into());
        }
    } else if !known {
        return Err("hostSha256: host is missing and recorded provenance is unknown. Registration was preserved; collect diagnostics for targeted review.".into());
    }
    // Consistent unsigned v1 records at an exact restricted legacy/project root
    // can identify that registration without the now-deleted desktop binary.
    // Unknown extra files need independent shipped-host provenance; they are
    // always retained, even when redirecting the recognizable registration.
    if extra && !known { return Err("Bridge contains unknown files without independent host provenance. Collect diagnostics; no files or registration were changed.".into()); }
    Ok((c, development))
}
pub fn assess(base: &Path, desktop: &Path, host: &Path, development: Option<&Path>, registry: &impl Registry) -> Assessment {
    let result = (|| -> Result<Assessment> {
        let current = current_root(base, desktop, host, development)?;
        let Some(value) = registry.get()? else {
            return Ok(assessment("fresh", "No Chrome registration is active. Connect prepares this installation without touching any legacy bridge.", None, false));
        };
        let root = manifest_root(&value)?;
        let host_sha = setup::digest(host)?;
        let (c, dev) = inspect(base, &root, &current, desktop, &host_sha)?;
        let same_desktop = setup::same_path(&c.desktop_path, desktop);
        let this = setup::same_path(&root, &current) && same_desktop;
        // Only a definite NotFound establishes an orphan. Permission/IO errors
        // must not be mistaken for an absent live installation.
        let target_exists = match std::fs::metadata(&c.desktop_path) {
            Ok(_) => true,
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => false,
            Err(_) => return Err("desktopPath: target existence is uncertain; automatic recovery is not permitted. Review the read-only diagnostic.".into()),
        };
        let (kind, message) = if this {
            ("current", "This installation owns the registered bridge. Connect can refresh its host; connection still requires an extension handshake.")
        } else if !target_exists {
            ("stale", "Recognizable ClipClipGO registration points to a missing desktop. Recover using this installation; the old executable is not needed and old bridge files will be retained.")
        } else if same_desktop {
            ("stale", "Recognizable ClipClipGO registration uses an older host directory for this same desktop installation. Recovery can refresh it using the current bundled host without changing another installation.")
        } else if dev {
            ("development", "A development installation is registered (its desktop still exists; running state is unknown). Explicitly use this installation to switch the browser connection; no old files will be removed.")
        } else {
            ("other-installation", "Another ClipClipGO installation is registered (its desktop still exists; running state is unknown). Explicitly use this installation to switch the browser connection; no old files will be removed.")
        };
        Ok(assessment(kind, message, Some(c.extension_id), !this))
    })();
    result.unwrap_or_else(|error| assessment("blocked", &error, None, false))
}
struct StagingRegistry;
impl Registry for StagingRegistry {
    fn get(&self) -> Result<Option<String>> { Ok(None) }
    fn set(&self, _: &str) -> Result<()> { Ok(()) }
    fn remove(&self) -> Result<()> { Err("Staging cannot remove registration.".into()) }
}
pub fn connect(base: &Path, desktop: &Path, host: &Path, development: Option<&Path>, id: &str, recover: bool, registry: &impl Registry) -> Result<PathBuf> {
    connect_checked(base, desktop, host, development, id, recover, false, registry)
}
// Automatic migration has a distinct policy: it may only redirect stale state,
// never a live other/development installation, even if classification changes
// between inspection and staging/commit. No prior configuration means no work.
pub fn startup_recover(base: &Path, desktop: &Path, host: &Path, registry: &impl Registry) -> Result<bool> {
    let state = assess(base, desktop, host, None, registry);
    if state.kind != "stale" || !state.can_recover { return Ok(false); }
    let id = state.extension_id.ok_or("Stale bridge has no validated extension ID.")?;
    connect_checked(base, desktop, host, None, &id, true, true, registry)?;
    Ok(true)
}
fn connect_checked(base: &Path, desktop: &Path, host: &Path, development: Option<&Path>, id: &str, recover: bool, stale_only: bool, registry: &impl Registry) -> Result<PathBuf> {
    let desktop = windows::executable(desktop, "clip-clip-go.exe")?;
    let host = windows::executable(host, setup::HOST_EXE)?;
    if !extension_id(id) { return Err("Use the actual Chrome extension ID.".into()); }
    let before = registry.get()?;
    let state = assess(base, &desktop, &host, development, registry);
    if state.kind == "blocked" { return Err(state.message); }
    if stale_only && (state.kind != "stale" || !state.can_recover) {
        return Err("Bridge state changed before automatic repair. Open Extension Installation Guide to review setup.".into());
    }
    if state.can_recover {
        if !recover { return Err(format!("{} Choose Recover / Use this installation in the setup guide.", state.message)); }
        if state.extension_id.as_deref() != Some(id) {
            return Err("Recovery preserves the registered extension ID. Use the ID shown in recovery diagnostics; no registration was changed.".into());
        }
    }
    let root = current_root(base, &desktop, &host, development)?;
    // Atomic individual-file writes in our own directory; registry changes last.
    // Old directories/hosts are never written or executed, including on failure.
    setup::register(&root, &desktop, &host, id, &StagingRegistry).map_err(|_| "Current bridge staging failed: ownership, unexpected files or a locked host. No registration was changed. Close the extension connection and retry; if it persists, collect bridge-diagnostics.ps1 output for targeted review.")?;
    let after = registry.get()?;
    let unchanged = match (&before, &after) {
        (None, None) => true,
        // A changed registration may now point outside supported locations.
        // Compare spelling without touching/canonicalizing that external target.
        (Some(a), Some(b)) => setup::lexical_path_identity(Path::new(a)) == setup::lexical_path_identity(Path::new(b)),
        _ => false,
    };
    if !unchanged { return Err("registryTarget changed while preparing recovery. Nothing was registered; refresh setup and review the current diagnostic.".into()); }
    if stale_only {
        let latest = assess(base, &desktop, &host, development, registry);
        if latest.kind != "stale" || !latest.can_recover || latest.extension_id.as_deref() != Some(id) {
            return Err("Bridge state changed during automatic repair. Existing registration was preserved; review Extension Installation Guide.".into());
        }
    }
    registry.set(&root.join(setup::MANIFEST).to_string_lossy())?;
    Ok(root)
}
pub fn remove_owned(base: &Path, desktop: &Path, registry: &impl Registry) -> Result<bool> {
    let Some(value) = registry.get()? else { return Ok(false); };
    let root = manifest_root(&value)?;
    location(base, &root)?;
    let c = setup::metadata(&root)?;
    if !local_path(&c.desktop_path) { return Err("desktopPath is nonlocal; cleanup preserved the registration.".into()); }
    // An old uninstaller must leave the newer installation's registration alone.
    if !setup::same_path(&c.desktop_path, desktop) { return Ok(false); }
    setup::validate_manifest(&root, &c)?;
    setup::remove(&root, desktop, registry)?;
    Ok(true)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::cell::{Cell, RefCell};
    const ID: &str = "abcdefghijklmnopabcdefghijklmnop";
    #[derive(Default)]
    struct Mock { value: RefCell<Option<String>>, fail_set: Cell<bool>, sets: Cell<usize> }
    impl Registry for Mock {
        fn get(&self) -> Result<Option<String>> { Ok(self.value.borrow().clone()) }
        fn set(&self, value: &str) -> Result<()> {
            if self.fail_set.get() { return Err("fixture registry failure".into()); }
            self.sets.set(self.sets.get() + 1);
            *self.value.borrow_mut() = Some(value.into()); Ok(())
        }
        fn remove(&self) -> Result<()> { *self.value.borrow_mut() = None; Ok(()) }
    }
    fn fixture() -> tempfile::TempDir {
        let p = Path::new(env!("CARGO_MANIFEST_DIR")).join("target/bridge-recovery-tests");
        std::fs::create_dir_all(&p).unwrap(); tempfile::tempdir_in(p).unwrap()
    }
    fn app(root: &Path, name: &str) -> (PathBuf, PathBuf) {
        let dir = root.join(name); std::fs::create_dir_all(dir.join("runtime")).unwrap();
        let app = dir.join("clip-clip-go.exe"); let host = dir.join("runtime").join(setup::HOST_EXE);
        std::fs::write(&app, b"MZ old desktop").unwrap(); std::fs::write(&host, b"MZ fixture host").unwrap();
        (app, host)
    }
    #[test]
    fn startup_automatically_repairs_only_stale_state_and_valid_launches_write_nothing() {
        let d = fixture(); let base = d.path().join("Bridge"); let r = Mock::default();
        let (old, old_host) = app(d.path(), "Old"); let (new, host) = app(d.path(), "Current");
        let legacy = base.join("chrome");
        setup::register(&legacy, &old, &old_host, ID, &r).unwrap();
        // Merely having a live other executable means no automatic takeover.
        let before = r.get().unwrap(); let sets = r.sets.get();
        assert!(!startup_recover(&base, &new, &host, &r).unwrap());
        assert_eq!(r.get().unwrap(), before); assert_eq!(r.sets.get(), sets);
        std::fs::remove_file(&old).unwrap();
        let coordinator = Coordinator::default();
        assert!(coordinator.startup_once(true, || startup_recover(&base, &new, &host, &r)).unwrap());
        assert!(coordinator.0.lock().unwrap().repaired);
        let root = current_root(&base, &new, &host, None).unwrap();
        let c = setup::config(&root).unwrap(); assert_eq!(c.extension_id, ID);
        setup::validate_manifest(&root, &c).unwrap();
        let manifest: serde_json::Value = serde_json::from_slice(&std::fs::read(root.join(setup::MANIFEST)).unwrap()).unwrap();
        assert_eq!(manifest["allowed_origins"], serde_json::json!([format!("chrome-extension://{ID}/")]));
        let files: Vec<_> = [setup::CONFIG, setup::MANIFEST, setup::HOST_EXE].iter().map(|n| {
            let p = root.join(n); (std::fs::read(&p).unwrap(), std::fs::metadata(p).unwrap().modified().unwrap())
        }).collect();
        let sets = r.sets.get();
        assert!(!coordinator.startup_once(true, || panic!("duplicate startup attempt")).unwrap());
        assert!(!Coordinator::default().startup_once(true, || startup_recover(&base, &new, &host, &r)).unwrap());
        assert_eq!(r.sets.get(), sets);
        for (index, name) in [setup::CONFIG, setup::MANIFEST, setup::HOST_EXE].iter().enumerate() {
            assert_eq!(std::fs::read(root.join(name)).unwrap(), files[index].0);
            assert_eq!(std::fs::metadata(root.join(name)).unwrap().modified().unwrap(), files[index].1);
        }
        let runtime = crate::companion::Runtime::default();
        assert_eq!(runtime.status(false, true, setup::choose_browser(0,false,false,false), Some(ID.into())).phase, "ready");
        assert!(legacy.join(setup::HOST_EXE).exists());
        // No browser configuration is created from an unconfigured/fresh state.
        let fresh = Mock::default();
        assert!(!startup_recover(&base, &new, &host, &fresh).unwrap()); assert!(fresh.get().unwrap().is_none());
        assert!(!Coordinator::default().startup_once(false, || panic!("development build ran installed migration")).unwrap());
    }
    #[test]
    fn startup_failure_does_not_loop_and_explicit_retry_completes_partial_staging() {
        let d = fixture(); let base = d.path().join("Bridge"); let r = Mock::default();
        let (old, old_host) = app(d.path(), "Old"); let (new, host) = app(d.path(), "Current");
        setup::register(&base.join("chrome"), &old, &old_host, ID, &r).unwrap(); std::fs::remove_file(old).unwrap();
        let before = r.get().unwrap(); let coordinator = Coordinator::default(); r.fail_set.set(true);
        assert!(coordinator.startup_once(true, || startup_recover(&base, &new, &host, &r)).is_err());
        assert!(!coordinator.0.lock().unwrap().repaired);
        assert!(coordinator.read(|failure| Ok(failure.is_some())).unwrap());
        assert_eq!(r.get().unwrap(), before);
        assert!(!coordinator.startup_once(true, || panic!("automatic retry loop")).unwrap());
        r.fail_set.set(false);
        coordinator.setup(|| connect(&base, &new, &host, None, ID, true, &r)).unwrap();
        assert!(!coordinator.read(|failure| Ok(failure.is_some())).unwrap());
        assert_eq!(assess(&base, &new, &host, None, &r).kind, "current");
    }
    #[test]
    fn startup_can_refresh_a_verified_previous_host_at_the_same_desktop_path() {
        let d = fixture(); let base = d.path().join("Bridge"); let r = Mock::default();
        let (desktop, host) = app(d.path(), "App"); let legacy = base.join("chrome");
        setup::register(&legacy, &desktop, &host, ID, &r).unwrap();
        std::fs::write(&host, b"MZ new current trusted host").unwrap();
        assert!(startup_recover(&base, &desktop, &host, &r).unwrap());
        assert_eq!(setup::config(&current_root(&base, &desktop, &host, None).unwrap()).unwrap().extension_id, ID);
    }
    #[test]
    fn startup_and_manual_setup_serialize_real_fixture_registration_and_staging() {
        use std::sync::{Arc, mpsc};
        #[derive(Default)]
        struct SyncRegistry(Mutex<Option<String>>);
        impl Registry for SyncRegistry {
            fn get(&self) -> Result<Option<String>> { Ok(self.0.lock().unwrap().clone()) }
            fn set(&self, value: &str) -> Result<()> { *self.0.lock().unwrap() = Some(value.into()); Ok(()) }
            fn remove(&self) -> Result<()> { *self.0.lock().unwrap() = None; Ok(()) }
        }
        let d = fixture(); let base = d.path().join("Bridge"); let r = Arc::new(SyncRegistry::default());
        let (old, old_host) = app(d.path(), "Old"); let (new, host) = app(d.path(), "App");
        setup::register(&base.join("chrome"), &old, &old_host, ID, r.as_ref()).unwrap(); std::fs::remove_file(old).unwrap();
        let coordinator = Arc::new(Coordinator::default());
        let (entered_tx, entered_rx) = mpsc::channel(); let (release_tx, release_rx) = mpsc::channel();
        let c = coordinator.clone(); let registry = r.clone(); let b = base.clone(); let app = new.clone(); let h = host.clone();
        let worker = std::thread::spawn(move || c.startup_once(true, || {
            entered_tx.send(()).unwrap(); release_rx.recv_timeout(std::time::Duration::from_secs(5)).unwrap();
            startup_recover(&b, &app, &h, registry.as_ref())
        }).unwrap());
        entered_rx.recv_timeout(std::time::Duration::from_secs(5)).unwrap();
        let c = coordinator.clone(); let registry = r.clone(); let b = base.clone(); let app = new.clone(); let h = host.clone();
        let (manual_tx, manual_rx) = mpsc::channel();
        let manual = std::thread::spawn(move || c.setup(|| {
            manual_tx.send(()).unwrap(); connect(&b, &app, &h, None, ID, false, registry.as_ref())
        }).unwrap());
        assert!(manual_rx.recv_timeout(std::time::Duration::from_millis(40)).is_err());
        release_tx.send(()).unwrap(); assert!(worker.join().unwrap()); manual.join().unwrap();
        assert_eq!(assess(&base, &new, &host, None, r.as_ref()).kind, "current");
        // If ordinary setup wins first, startup observes its completed current
        // state and performs no takeover or duplicate write.
        let c = Coordinator::default();
        c.setup(|| connect(&base, &new, &host, None, ID, false, r.as_ref())).unwrap();
        assert!(!c.startup_once(true, || startup_recover(&base, &new, &host, r.as_ref())).unwrap());
    }
    #[test]
    fn automatic_commit_rechecks_that_the_old_target_has_not_become_live() {
        struct Resurrect { registry: Mock, old: PathBuf, staged: PathBuf }
        impl Registry for Resurrect {
            fn get(&self) -> Result<Option<String>> {
                if self.staged.join(setup::MANIFEST).exists() && !self.old.exists() {
                    std::fs::write(&self.old, b"MZ live installation returned").unwrap();
                }
                self.registry.get()
            }
            fn set(&self, value: &str) -> Result<()> { self.registry.set(value) }
            fn remove(&self) -> Result<()> { self.registry.remove() }
        }
        let d = fixture(); let base = d.path().join("Bridge");
        let (old, old_host) = app(d.path(), "Old"); let (new, host) = app(d.path(), "Current");
        let r = Resurrect {registry: Mock::default(), old: old.clone(), staged: current_root(&base, &new, &host, None).unwrap()};
        setup::register(&base.join("chrome"), &old, &old_host, ID, &r).unwrap();
        std::fs::remove_file(old).unwrap(); let registered = r.registry.get().unwrap();
        assert!(startup_recover(&base, &new, &host, &r).unwrap_err().contains("state changed"));
        assert_eq!(r.registry.get().unwrap(), registered); assert_eq!(r.registry.sets.get(), 1);
    }
    #[test]
    fn external_registration_change_during_staging_is_preserved_without_following_it() {
        struct Retarget { registry: Mock, staged: PathBuf }
        const EXTERNAL: &str = r"\\untrusted.invalid\share\com.clipclipgo.companion.json";
        impl Registry for Retarget {
            fn get(&self) -> Result<Option<String>> {
                if self.staged.join(setup::MANIFEST).exists() { *self.registry.value.borrow_mut() = Some(EXTERNAL.into()); }
                self.registry.get()
            }
            fn set(&self, value: &str) -> Result<()> { self.registry.set(value) }
            fn remove(&self) -> Result<()> { self.registry.remove() }
        }
        let d = fixture(); let base = d.path().join("Bridge");
        let (old, old_host) = app(d.path(), "Old"); let (new, host) = app(d.path(), "Current");
        let r = Retarget {registry: Mock::default(), staged: current_root(&base, &new, &host, None).unwrap()};
        setup::register(&base.join("chrome"), &old, &old_host, ID, &r).unwrap(); std::fs::remove_file(old).unwrap();
        assert!(startup_recover(&base, &new, &host, &r).unwrap_err().contains("registryTarget changed"));
        assert_eq!(r.registry.get().unwrap().as_deref(), Some(EXTERNAL)); assert_eq!(r.registry.sets.get(), 1);
    }
    #[test]
    fn deleted_old_app_recovers_to_fresh_directory_and_old_uninstall_cannot_remove_it() {
        let d = fixture(); let base = d.path().join("user/BrowserBridge");
        let (old, old_host) = app(d.path(), "Old App"); let (new, host) = app(d.path(), "Current App");
        std::fs::write(&old_host, b"MZ historical unsigned host not in release hash list").unwrap();
        let legacy = base.join("chrome"); let r = Mock::default();
        setup::register(&legacy, &old, &old_host, ID, &r).unwrap();
        let before: Vec<_> = [setup::CONFIG, setup::MANIFEST, setup::HOST_EXE].iter().map(|n| std::fs::read(legacy.join(n)).unwrap()).collect();
        // Remove only generated disposable old installation, leaving the bridge.
        std::fs::remove_file(&old).unwrap(); std::fs::remove_file(&old_host).unwrap();
        std::fs::remove_dir(old.parent().unwrap().join("runtime")).unwrap(); std::fs::remove_dir(old.parent().unwrap()).unwrap();
        let state = assess(&base, &new, &host, None, &r);
        assert_eq!(state.kind, "stale"); assert_eq!(state.extension_id.as_deref(), Some(ID));
        std::fs::write(legacy.join("unknown-file"), b"keep").unwrap();
        assert_eq!(assess(&base, &new, &host, None, &r).kind, "blocked");
        assert!(connect(&base, &new, &host, None, ID, true, &r).is_err());
        assert_eq!(std::fs::read(legacy.join("unknown-file")).unwrap(), b"keep");
        std::fs::remove_file(legacy.join("unknown-file")).unwrap();
        assert!(connect(&base, &new, &host, None, ID, false, &r).is_err());
        assert!(connect(&base, &new, &host, None, "pppppppppppppppppppppppppppppppp", true, &r).is_err());
        r.fail_set.set(true);
        assert!(connect(&base, &new, &host, None, ID, true, &r).unwrap_err().contains("fixture registry"));
        assert!(setup::same_path(Path::new(&r.get().unwrap().unwrap()), &legacy.join(setup::MANIFEST)));
        r.fail_set.set(false);
        let repaired = connect(&base, &new, &host, None, ID, true, &r).unwrap();
        assert!(!setup::same_path(&legacy, &repaired));
        assert_eq!(assess(&base, &new, &host, None, &r).kind, "current");
        for (index, name) in [setup::CONFIG, setup::MANIFEST, setup::HOST_EXE].iter().enumerate() { assert_eq!(std::fs::read(legacy.join(name)).unwrap(), before[index]); }
        assert!(setup::same_path(&connect(&base, &new, &host, None, ID, true, &r).unwrap(), &repaired));
        let c = setup::config(&repaired).unwrap(); assert_eq!(c.extension_id, ID); setup::validate_manifest(&repaired, &c).unwrap();
        assert!(!remove_owned(&base, &old, &r).unwrap()); assert!(r.get().unwrap().is_some());
        assert!(remove_owned(&base, &new, &r).unwrap());
        assert!(legacy.exists()); assert!(new.exists());
    }
    #[test]
    fn development_historical_spelling_foreign_and_tampered_boundaries() {
        let d = fixture(); let base = d.path().join("BrowserBridge"); let (new, host) = app(d.path(), "Current App");
        let (dev, dev_host) = app(d.path(), "Project/src-tauri/target/debug");
        let project = d.path().join("Project"); let legacy = project.join(".browser-companion/chrome"); let r = Mock::default();
        setup::register(&legacy, &dev, &dev_host, ID, &r).unwrap();
        assert_eq!(assess(&base, &new, &host, None, &r).kind, "development");
        let unchanged = r.get().unwrap(); let sets = r.sets.get();
        assert!(!startup_recover(&base, &new, &host, &r).unwrap());
        assert_eq!(r.get().unwrap(), unchanged); assert_eq!(r.sets.get(), sets);
        assert!(connect(&base, &new, &host, None, ID, false, &r).is_err());
        let raw = std::fs::read(legacy.join(setup::CONFIG)).unwrap();
        let mut c = setup::metadata(&legacy).unwrap();
        c.desktop_path = PathBuf::from(format!(r"\\?\{}", setup::path_identity(&dev).to_uppercase()));
        std::fs::write(legacy.join(setup::CONFIG), serde_json::to_vec(&c).unwrap()).unwrap();
        assert_eq!(assess(&base, &new, &host, None, &r).kind, "development");
        assert!(setup::same_path(&dev, &dev.parent().unwrap().join("../debug/clip-clip-go.exe")));
        c.owner = "foreign.app".into(); std::fs::write(legacy.join(setup::CONFIG), serde_json::to_vec(&c).unwrap()).unwrap();
        assert_eq!(assess(&base, &new, &host, None, &r).kind, "blocked");
        let foreign = std::fs::read(legacy.join(setup::CONFIG)).unwrap();
        assert!(!startup_recover(&base, &new, &host, &r).unwrap());
        assert_eq!(std::fs::read(legacy.join(setup::CONFIG)).unwrap(), foreign);
        assert!(connect(&base, &new, &host, None, ID, true, &r).is_err());
        std::fs::write(legacy.join(setup::CONFIG), raw).unwrap();
        std::fs::write(legacy.join(setup::HOST_EXE), b"MZ tampered host").unwrap();
        assert!(assess(&base, &new, &host, None, &r).message.contains("hostSha256"));
        assert!(!startup_recover(&base, &new, &host, &r).unwrap());
        assert_eq!(std::fs::read(legacy.join(setup::HOST_EXE)).unwrap(), b"MZ tampered host");
        std::fs::write(legacy.join(setup::HOST_EXE), std::fs::read(&dev_host).unwrap()).unwrap();
        let m = std::fs::read(legacy.join(setup::MANIFEST)).unwrap();
        let mut wide: serde_json::Value = serde_json::from_slice(&m).unwrap(); wide["allowed_origins"] = serde_json::json!(["chrome-extension://*/"]);
        std::fs::write(legacy.join(setup::MANIFEST), serde_json::to_vec(&wide).unwrap()).unwrap();
        assert_eq!(assess(&base, &new, &host, None, &r).kind, "blocked");
        std::fs::write(legacy.join(setup::MANIFEST), m).unwrap();
        r.set(&d.path().join("Unrelated/com.clipclipgo.companion.json").to_string_lossy()).unwrap();
        assert!(assess(&base, &new, &host, None, &r).message.contains("outside"));
        let external = r.get().unwrap();
        assert!(!startup_recover(&base, &new, &host, &r).unwrap()); assert_eq!(r.get().unwrap(), external);
        r.set(r"\\untrusted.invalid\share\com.clipclipgo.companion.json").unwrap();
        assert_eq!(assess(&base, &new, &host, None, &r).kind, "blocked");
        // Explicit switch from a live recognized dev build is permitted once,
        // but ordinary dev setup cannot automatically take the registration back.
        r.set(&legacy.join(setup::MANIFEST).to_string_lossy()).unwrap();
        connect(&base, &new, &host, None, ID, true, &r).unwrap();
        assert!(connect(&base, &dev, &dev_host, Some(&legacy), ID, false, &r).is_err());
    }
    #[test]
    fn partial_staging_and_missing_known_host_are_recoverable_without_old_app() {
        let d = fixture(); let base = d.path().join("BrowserBridge"); let (new, host) = app(d.path(), "App"); let r = Mock::default();
        let current = current_root(&base, &new, &host, None).unwrap();
        setup::register(&current, &new, &host, ID, &r).unwrap();
        std::fs::remove_file(current.join(setup::MANIFEST)).unwrap(); std::fs::remove_file(current.join(setup::HOST_EXE)).unwrap();
        assert_eq!(assess(&base, &new, &host, None, &r).kind, "current");
        connect(&base, &new, &host, None, ID, false, &r).unwrap();
        let legacy = base.join("chrome"); let (old, old_host) = app(d.path(), "Gone App");
        let old_r = Mock::default(); setup::register(&legacy, &old, &old_host, ID, &old_r).unwrap();
        std::fs::remove_file(&old).unwrap(); std::fs::remove_file(legacy.join(setup::HOST_EXE)).unwrap();
        std::fs::remove_file(legacy.join(setup::MANIFEST)).unwrap();
        // Same recorded host as the current trusted host is independent evidence.
        assert_eq!(assess(&base, &new, &host, None, &old_r).kind, "stale");
        let mut c = setup::metadata(&legacy).unwrap(); c.host_sha256 = "0".repeat(64);
        std::fs::write(legacy.join(setup::CONFIG), serde_json::to_vec(&c).unwrap()).unwrap();
        assert_eq!(assess(&base, &new, &host, None, &old_r).kind, "blocked");
    }
    #[test]
    #[ignore = "isolated child desktop, launched only by the parent protocol fixture"]
    fn desktop_handshake_fixture() {
        use std::sync::{Arc, atomic::{AtomicBool, Ordering}};
        let Some(root) = std::env::var_os("CLIPCLIPGO_FIXTURE_BRIDGE") else { return; };
        let root = PathBuf::from(root);
        let own = std::env::current_exe().unwrap();
        let c = setup::config(&root).unwrap(); setup::validate_manifest(&root, &c).unwrap();
        assert!(setup::same_path(&c.desktop_path, &own));
        let runtime = crate::companion::Runtime::default();
        let received = Arc::new(AtomicBool::new(false)); let done = received.clone();
        let stop = Arc::new(AtomicBool::new(false));
        let expected_host = root.join(setup::HOST_EXE);
        let server = windows::serve(windows::pipe_name(&own).unwrap(), stop.clone(), move |envelope, client| {
            assert!(setup::same_path(&client.unwrap(), &expected_host));
            assert_eq!(sender_id(&envelope.origin).unwrap(), ID);
            let reply = runtime.accept(envelope);
            assert_eq!(runtime.status(false, true, setup::choose_browser(0,false,false,false), Some(ID.into())).phase, "connected");
            done.store(true, Ordering::SeqCst); reply
        }).unwrap();
        std::fs::write(root.join("fixture-ready"), b"ready").unwrap();
        let until = std::time::Instant::now() + std::time::Duration::from_secs(12);
        while !received.load(Ordering::SeqCst) && std::time::Instant::now() < until { std::thread::sleep(std::time::Duration::from_millis(10)); }
        // Let the framed reply leave the server before shutting its loop down.
        std::thread::sleep(std::time::Duration::from_millis(100));
        stop.store(true, Ordering::SeqCst); server.join().unwrap();
        assert!(received.load(Ordering::SeqCst));
    }
    #[test]
    fn deleted_app_recovery_current_host_and_authenticated_connection_integration() {
        use std::process::{Command, Stdio};
        let d = fixture(); let base = d.path().join("BrowserBridge"); let r = Mock::default();
        let (old, _) = app(d.path(), "Disappearing App"); let (new, host) = app(d.path(), "New App With Spaces");
        let source_host = std::env::var_os("CLIPCLIPGO_TEST_HOST").map(PathBuf::from).unwrap_or_else(||
            Path::new(env!("CARGO_MANIFEST_DIR")).join("binaries/clipclipgo-native-host-x86_64-pc-windows-msvc.exe"));
        std::fs::copy(source_host, &host).unwrap();
        setup::register(&base.join("chrome"), &old, &host, ID, &r).unwrap();
        std::fs::remove_file(&old).unwrap();
        // Use a copied test executable as a non-GUI desktop/server process. The
        // actual native host authenticates that exact process path over IPC.
        std::fs::copy(std::env::current_exe().unwrap(), &new).unwrap();
        assert!(Coordinator::default().startup_once(true, || startup_recover(&base, &new, &host, &r)).unwrap());
        let root = current_root(&base, &new, &host, None).unwrap();
        let mut desktop = Command::new(&new).args(["--ignored", "--exact", "companion::recovery::tests::desktop_handshake_fixture"])
            .env("CLIPCLIPGO_FIXTURE_BRIDGE", &root).stdout(Stdio::null()).stderr(Stdio::null()).spawn().unwrap();
        let deadline = std::time::Instant::now() + std::time::Duration::from_secs(8);
        while !root.join("fixture-ready").exists() && std::time::Instant::now() < deadline { std::thread::sleep(std::time::Duration::from_millis(20)); }
        if !root.join("fixture-ready").exists() { let _ = desktop.kill(); let _ = desktop.wait(); panic!("isolated desktop pipe did not become ready"); }
        let mut native = Command::new(root.join(setup::HOST_EXE)).arg(format!("chrome-extension://{ID}/")).env("PATH", "")
            .stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::piped()).spawn().unwrap();
        let mut input = native.stdin.take().unwrap();
        write_frame(&mut input, &Request::Hello { v: 1, request_id: "recovered".into() }).unwrap(); drop(input);
        let deadline = std::time::Instant::now() + std::time::Duration::from_secs(8);
        while native.try_wait().unwrap().is_none() && std::time::Instant::now() < deadline { std::thread::sleep(std::time::Duration::from_millis(20)); }
        if native.try_wait().unwrap().is_none() { let _ = native.kill(); let _ = desktop.kill(); panic!("native protocol fixture timed out"); }
        let output = native.wait_with_output().unwrap();
        let desktop_status = desktop.wait().unwrap();
        assert!(output.status.success(), "{}", String::from_utf8_lossy(&output.stderr)); assert!(desktop_status.success());
        let reply: Reply = read_frame(&mut &output.stdout[..]).unwrap().unwrap();
        assert!(reply.ok); assert_eq!(reply.code, "connected"); assert_eq!(reply.request_id, "recovered");
    }
}
