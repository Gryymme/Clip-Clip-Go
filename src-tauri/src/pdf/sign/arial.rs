use super::*;

pub(super) struct FaceSpec {
    pub local: &'static str,
    pub postscript: &'static str,
    file: &'static str,
}

pub(super) const FACES: [FaceSpec; 4] = [
    FaceSpec {
        local: "Arial",
        postscript: "ArialMT",
        file: "arial.ttf",
    },
    FaceSpec {
        local: "Arial Bold",
        postscript: "Arial-BoldMT",
        file: "arialbd.ttf",
    },
    FaceSpec {
        local: "Arial Italic",
        postscript: "Arial-ItalicMT",
        file: "ariali.ttf",
    },
    FaceSpec {
        local: "Arial Bold Italic",
        postscript: "Arial-BoldItalicMT",
        file: "arialbi.ttf",
    },
];

static FONTS: OnceLock<Result<[Vec<u8>; 4]>> = OnceLock::new();

pub(super) fn bytes() -> Result<&'static [Vec<u8>; 4]> {
    FONTS.get_or_init(|| {
        // Use the installed Windows faces. No font binaries ship with ClipClipGO.
        let root = std::env::var_os("SystemRoot").map(PathBuf::from)
            .filter(|path| path.is_absolute()).ok_or("Cannot locate the Windows Fonts folder.")?;
        let mut fonts = [const { Vec::new() }; 4];
        for (index, spec) in FACES.iter().enumerate() {
            let error = || format!("The installed {} face is missing, unreadable, or does not permit editable outline embedding.", spec.local);
            let path = root.join("Fonts").join(spec.file);
            if std::fs::metadata(&path).map_err(|_| error())?.len() > 8 * 1024 * 1024 {
                return Err(error());
            }
            let data = std::fs::read(path).map_err(|_| error())?;
            let face = ttf_parser::Face::parse(&data, 0).map_err(|_| error())?;
            let os2 = face.raw_face().table(ttf_parser::Tag::from_bytes(b"OS/2")).ok_or_else(error)?;
            let raw = os2.get(8..10).ok_or_else(error)?;
            let flags = u16::from_be_bytes([raw[0], raw[1]]);
            if !editable_embedding(flags)
                || face.tables().glyf.is_none()
                || !face.names().into_iter().filter(|name| name.name_id == 6)
                    .any(|name| name.to_string().as_deref() == Some(spec.postscript)) {
                return Err(error());
            }
            fonts[index] = data;
        }
        Ok(fonts)
    }).as_ref().map_err(Clone::clone)
}

fn editable_embedding(flags: u16) -> bool {
    // Embed complete outline fonts. Preview & Print requires read-only output.
    flags & !0x0108 == 0
}

pub(super) fn face(index: usize) -> Result<ttf_parser::Face<'static>> {
    ttf_parser::Face::parse(&bytes()?[index], 0).map_err(err)
}

#[derive(Clone, Serialize)]
pub struct FontMetrics {
    local: &'static str,
    pub(super) ascent: f32,
    pub(super) descent: f32,
}

pub(super) fn metrics(index: usize) -> Result<FontMetrics> {
    let face = face(index)?;
    let em = f32::from(face.units_per_em());
    Ok(FontMetrics {
        local: FACES[index].local,
        ascent: f32::from(face.ascender()) / em,
        descent: -f32::from(face.descender()) / em,
    })
}

#[cfg(test)]
#[test]
fn requires_editable_outline_embedding() {
    for allowed in [0, 8, 0x108] {
        assert!(editable_embedding(allowed));
    }
    for denied in [2, 4, 0x204, 0x208, 0x400, 0x000c] {
        assert!(!editable_embedding(denied));
    }
}
