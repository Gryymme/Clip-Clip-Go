//! Shell operations on native History targets only. No network or Explorer cache access.
use base64::{prelude::BASE64_STANDARD, Engine};
use std::{io::Cursor, path::Path};
use windows::{
    core::PCWSTR,
    Win32::{Foundation::SIZE, Graphics::Gdi::*, System::Com::*, UI::Shell::*},
};
type Result<T> = std::result::Result<T, String>;
struct Com;
impl Com {
    fn enter() -> Result<Self> {
        unsafe {
            CoInitializeEx(None, COINIT_APARTMENTTHREADED)
                .ok()
                .map_err(|e| e.to_string())?;
        }
        Ok(Self)
    }
}
impl Drop for Com {
    fn drop(&mut self) {
        unsafe {
            CoUninitialize();
        }
    }
}
fn wide(path: &Path) -> Result<Vec<u16>> {
    use std::os::windows::ffi::OsStrExt;
    let mut name: Vec<u16> = path.as_os_str().encode_wide().map(|c|if c==47 {92} else {c}).collect();
    if name.contains(&0) { return Err("NUL in Shell path".into()); }
    // Only the Shell parsing boundary uses DOS/UNC names. Filesystem checks
    // retain the original extended path, identity and reparse protections.
    let prefix: Vec<u16> = r"\\?\".encode_utf16().collect();
    if name.starts_with(&prefix) {
        let rest = &name[4..];
        if rest.len() >= 4 && String::from_utf16_lossy(&rest[..4]).eq_ignore_ascii_case(r"UNC\") {
            name = [vec![92,92], rest[4..].to_vec()].concat();
        } else if rest.len() >= 3 && rest[1] == 58 && rest[2] == 92 && ((65..=90).contains(&rest[0]) || (97..=122).contains(&rest[0])) {
            name = rest.to_vec();
        } else { return Err("Unsupported Shell path namespace".into()); }
    }
    if name.split(|c|*c==92).any(|part|part.last().is_some_and(|c|*c==32||*c==46)) {
        return Err("Shell-ambiguous trailing dot/space; output retained".into());
    }
    name.push(0);
    Ok(name)
}
pub fn thumbnail(path: &Path) -> Result<crate::preview::Thumbnail> {
    let _com = Com::enter()?;
    let path = wide(path)?;
    unsafe {
        let factory: IShellItemImageFactory =
            SHCreateItemFromParsingName(PCWSTR(path.as_ptr()), None).map_err(|e| e.to_string())?;
        let bitmap = factory
            .GetImage(SIZE { cx: 320, cy: 240 }, SIIGBF_THUMBNAILONLY)
            .map_err(|e| e.to_string())?;
        struct Bitmap(HBITMAP);
        impl Drop for Bitmap {
            fn drop(&mut self) {
                unsafe {
                    let _ = DeleteObject(self.0.into());
                }
            }
        }
        let _bitmap = Bitmap(bitmap);
        let mut object = BITMAP::default();
        if GetObjectW(
            bitmap.into(),
            std::mem::size_of::<BITMAP>() as i32,
            Some(&mut object as *mut _ as _),
        ) == 0
        {
            return Err("Thumbnail bitmap unavailable".into());
        }
        let (w, h) = (object.bmWidth, object.bmHeight.abs());
        if w <= 0 || h <= 0 || w > 320 || h > 240 {
            return Err("Thumbnail dimensions exceeded budget".into());
        }
        let mut info = BITMAPINFO::default();
        info.bmiHeader.biSize = std::mem::size_of::<BITMAPINFOHEADER>() as u32;
        info.bmiHeader.biWidth = w;
        info.bmiHeader.biHeight = -h;
        info.bmiHeader.biPlanes = 1;
        info.bmiHeader.biBitCount = 32;
        info.bmiHeader.biCompression = BI_RGB.0;
        let dc = CreateCompatibleDC(None);
        if dc.is_invalid() {
            return Err("Thumbnail DC unavailable".into());
        }
        let mut pixels = vec![0u8; (w * h * 4) as usize];
        let rows = GetDIBits(
            dc,
            bitmap,
            0,
            h as u32,
            Some(pixels.as_mut_ptr() as _),
            &mut info,
            DIB_RGB_COLORS,
        );
        let _ = DeleteDC(dc);
        if rows != h {
            return Err("Thumbnail pixels unavailable".into());
        }
        for p in pixels.chunks_exact_mut(4) {
            p.swap(0, 2);
            p[3] = 255;
        }
        let image =
            image::RgbaImage::from_raw(w as u32, h as u32, pixels).ok_or("Invalid thumbnail")?;
        let mut bytes = Cursor::new(Vec::new());
        image::DynamicImage::ImageRgba8(image)
            .write_to(&mut bytes, image::ImageFormat::Png)
            .map_err(|e| e.to_string())?;
        Ok(crate::preview::Thumbnail {
            data_url: format!(
                "data:image/png;base64,{}",
                BASE64_STANDARD.encode(bytes.into_inner())
            ),
            width: w as u32,
            height: h as u32,
            source_width: None,
            source_height: None,
        })
    }
}
pub fn recycle(path: &Path) -> Result<()> {
    let _com = Com::enter()?;
    let name = wide(path)?;
    unsafe {
        let item: IShellItem =
            SHCreateItemFromParsingName(PCWSTR(name.as_ptr()), None).map_err(|e| format!("Create Shell item: {e}"))?;
        let forbidden = windows::Win32::System::SystemServices::SFGAO_FOLDER
            | windows::Win32::System::SystemServices::SFGAO_LINK;
        if (item.GetAttributes(forbidden).map_err(|e| format!("Shell recycle operation: {e}"))? & forbidden).0 != 0 {
            return Err("Folders and Shell links cannot be recycled by History.".into());
        }
        let op: IFileOperation = CoCreateInstance(&FileOperation, None, CLSCTX_INPROC_SERVER)
            .map_err(|e| format!("Shell recycle operation: {e}"))?;
        op.SetOperationFlags(
            FOFX_RECYCLEONDELETE
                | FOFX_EARLYFAILURE
                | FOF_NOERRORUI
                | FOF_NOCONFIRMATION
                | FOF_SILENT,
        )
        .map_err(|e| format!("Shell recycle operation: {e}"))?;
        op.DeleteItem(&item, None).map_err(|e| format!("Shell recycle operation: {e}"))?;
        op.PerformOperations().map_err(|e| format!("Shell recycle operation: {e}"))?;
        if op
            .GetAnyOperationsAborted()
            .map_err(|e| format!("Shell recycle operation: {e}"))?
            .as_bool()
        {
            return Err("Recycling was cancelled; the History record was retained.".into());
        }
    }
    match std::fs::symlink_metadata(path) {
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(()),
        _ => Err("Output was not confirmed recycled; History retained.".into()),
    }
}
#[cfg(test)]
mod tests {
    #[test]
    fn missing_thumbnail_releases_com_and_returns_fallback_error() {
        let root = std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
            .join("target/shell-thumbnail-fixtures");
        std::fs::create_dir_all(&root).unwrap();
        let dir = tempfile::tempdir_in(root).unwrap();
        for _ in 0..8 {
            assert!(super::thumbnail(&dir.path().join("missing.png")).is_err());
        }
    }
}

#[cfg(test)]
mod recycle_integration {
    #[test]
    #[ignore = "Moves only generated project-local fixtures to the Windows Recycle Bin"]
    fn disposable_shell_recycling() {
        let root = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("target/recycle-fixtures");
        std::fs::create_dir_all(&root).unwrap();
        let dir = tempfile::tempdir_in(root).unwrap();
        for (name,extended) in [("District one and two aren't that similar.mp4",false),("Unicode-王秀英.txt",false),("Extended District aren't.mp4",true),("Extended-王秀英.txt",true)] {
            let path = dir.path().join(name);
            std::fs::write(&path, b"ClipClipGO disposable recycle fixture").unwrap();
            let canonical = path.canonicalize().unwrap();
            super::recycle(if extended {&canonical} else {&path}).unwrap_or_else(|e|panic!("{name} extended={extended}: {e}"));
            assert!(!path.exists());
            // Positive recovery evidence: read only the Bin item whose original
            // folder AND filename match this generated fixture, never empty it.
            let check = std::process::Command::new("powershell.exe")
                .args(["-NoProfile","-NonInteractive","-Command", r#"
$p=$env:CLIPCLIPGO_RECYCLE_FIXTURE
$folder=[IO.Path]::GetDirectoryName($p)
$name=[IO.Path]::GetFileName($p)
$bin=(New-Object -ComObject Shell.Application).Namespace(10)
$match=@($bin.Items() | Where-Object { $_.ExtendedProperty('System.Recycle.DeletedFrom') -eq $folder -and $_.Name -eq $name })
if($match.Count -ne 1){exit 5}
if([IO.File]::ReadAllText($match[0].Path) -ne 'ClipClipGO disposable recycle fixture'){exit 6}
"#]).env("CLIPCLIPGO_RECYCLE_FIXTURE",&path).output().unwrap();
            assert!(check.status.success(),"Recovery check: {:?} {}",check.status,String::from_utf8_lossy(&check.stderr));
        }
        assert!(super::recycle(&dir.path().join("missing.txt")).is_err());
    }
}

#[cfg(test)]
mod path_tests {
    #[test]
    fn shell_boundary_names_are_precise() {
        for (input,output) in [(r"\\?\C:\Test Files\aren't 王.mp4",r"C:\Test Files\aren't 王.mp4"),(r"\\?\UNC\server\share\王.mp4",r"\\server\share\王.mp4"),(r"\\server\share\one.txt",r"\\server\share\one.txt")] {
            let wide=super::wide(std::path::Path::new(input)).unwrap();assert_eq!(wide.last(),Some(&0));assert_eq!(String::from_utf16(&wide[..wide.len()-1]).unwrap(),output);
        }
        for invalid in ["C:\\one\0two",r"\\?\Volume{123}\one",r"\\?\C:\file."]{assert!(super::wide(std::path::Path::new(invalid)).is_err());}
    }
}
