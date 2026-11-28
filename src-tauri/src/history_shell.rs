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
fn wide(path: &Path) -> Vec<u16> {
    use std::os::windows::ffi::OsStrExt;
    path.as_os_str().encode_wide().chain(Some(0)).collect()
}
pub fn thumbnail(path: &Path) -> Result<crate::preview::Thumbnail> {
    let _com = Com::enter()?;
    let path = wide(path);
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
    let name = wide(path);
    unsafe {
        let item: IShellItem =
            SHCreateItemFromParsingName(PCWSTR(name.as_ptr()), None).map_err(|e| e.to_string())?;
        let forbidden = windows::Win32::System::SystemServices::SFGAO_FOLDER
            | windows::Win32::System::SystemServices::SFGAO_LINK;
        if (item.GetAttributes(forbidden).map_err(|e| e.to_string())? & forbidden).0 != 0 {
            return Err("Folders and Shell links cannot be recycled by History.".into());
        }
        let op: IFileOperation = CoCreateInstance(&FileOperation, None, CLSCTX_INPROC_SERVER)
            .map_err(|e| e.to_string())?;
        op.SetOperationFlags(
            FOFX_RECYCLEONDELETE
                | FOFX_EARLYFAILURE
                | FOF_NOERRORUI
                | FOF_NOCONFIRMATION
                | FOF_SILENT,
        )
        .map_err(|e| e.to_string())?;
        op.DeleteItem(&item, None).map_err(|e| e.to_string())?;
        op.PerformOperations().map_err(|e| e.to_string())?;
        if op
            .GetAnyOperationsAborted()
            .map_err(|e| e.to_string())?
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
