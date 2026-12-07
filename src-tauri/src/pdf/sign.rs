use super::*;
use std::{
    fs::File,
    io::{Read, Seek, SeekFrom},
    os::windows::fs::OpenOptionsExt,
};

mod arial;
pub mod drawing;
mod overlay;
pub mod signature;
mod text_lines;

pub use arial::FontMetrics;

#[derive(Clone, Copy, Debug, PartialEq, Serialize)]
pub struct PageSize {
    width: f32,
    height: f32,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DocumentInfo {
    pub pages: Vec<PageSize>,
    #[serde(skip)]
    transforms: Vec<Geometry>,
    signed: bool,
}

#[derive(Clone, Copy, Deserialize, Serialize, PartialEq, Eq, PartialOrd, Ord)]
#[serde(rename_all = "lowercase")]
pub(crate) enum Color {
    Black,
    Blue,
    Red,
    Green,
    White,
}

impl Color {
    fn pdf(self) -> PdfColor {
        let (r, g, b) = match self {
            Self::Black => (0, 0, 0),
            Self::Blue => (44, 116, 207),
            Self::Red => (197, 37, 23),
            Self::Green => (34, 123, 33),
            Self::White => (255, 255, 255),
        };
        PdfColor::new(r, g, b, 255)
    }
}

#[derive(Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct TextBox {
    page: u16,
    // Display-oriented points from the top left of the visible crop.
    x: f32,
    y: f32,
    text: String,
    color: Color,
    size_px: f32,
    spacing_px: f32,
    line_spacing: f32,
    #[serde(default)]
    bold: bool,
    #[serde(default)]
    italic: bool,
}

impl TextBox {
    fn face_index(&self) -> usize {
        usize::from(self.bold) + 2 * usize::from(self.italic)
    }
}

pub fn open_source(input: &Path) -> Result<File> {
    if !is_input(input) {
        return Err("Choose a PDF file.".into());
    }
    // Hold a read-only handle that allows other readers but prevents replacement
    // or modification while the editor is open.
    std::fs::OpenOptions::new()
        .read(true)
        .share_mode(1) // FILE_SHARE_READ
        .open(input)
        .map_err(|_| "The PDF is missing, unreadable, or open for writing in another app.".into())
}

pub fn font_metrics() -> Result<Vec<FontMetrics>> {
    (0..arial::FACES.len()).map(arial::metrics).collect()
}

fn size(page: &PdfPage<'_>) -> Result<PageSize> {
    let width = page.width().value;
    let height = page.height().value;
    if [width, height]
        .iter()
        .any(|v| !v.is_finite() || !(1.0..=14400.0).contains(v))
    {
        return Err("A page has invalid dimensions or exceeds 200 inches on a side.".into());
    }
    Ok(PageSize { width, height })
}

pub fn inspect_source(source: &File, control: &Control) -> Result<DocumentInfo> {
    let _serial = SERIAL.lock().unwrap();
    control.check()?;
    let doc = load_file(library()?, source.try_clone().map_err(err)?)?;
    let mut pages = Vec::new();
    let mut transforms = Vec::new();
    for index in doc.pages().as_range() {
        control.check()?;
        let page = doc.pages().get(index).map_err(err)?;
        let page_size = size(&page)?;
        transforms.push(Geometry::read(&page, page_size)?);
        pages.push(page_size);
    }
    Ok(DocumentInfo {
        pages,
        transforms,
        signed: !doc.signatures().is_empty(),
    })
}

fn render_config(width: i32, height: i32) -> PdfRenderConfig {
    PdfRenderConfig::new()
        .set_target_size(width, height)
        .set_clear_color(PdfColor::WHITE)
        .render_form_data(false)
        .render_annotations(true)
        .limit_render_image_cache_size(true)
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PagePreview {
    pub url: String,
    pub text_lines: Vec<text_lines::TextLine>,
}

pub fn render(
    source: &File,
    index: u16,
    requested: u16,
    include_text: bool,
    control: &Control,
) -> Result<PagePreview> {
    let _serial = SERIAL.lock().unwrap();
    control.check()?;
    let doc = load_file(library()?, source.try_clone().map_err(err)?)?;
    let page = doc.pages().get(i32::from(index)).map_err(err)?;
    let page_size = size(&page)?;
    let PageSize { width, height } = page_size;
    let scale = f32::from(requested.clamp(32, 1800)) / width.max(height);
    let image = page
        .render_with_config(&render_config(
            (width * scale).round().max(1.0) as i32,
            (height * scale).round().max(1.0) as i32,
        ))
        .map_err(err)?
        .as_image()
        .map_err(err)?;
    control.check()?;
    let mut png = Cursor::new(Vec::new());
    image
        .write_to(&mut png, image::ImageFormat::Png)
        .map_err(err)?;
    let text_lines = if include_text {
        text_lines::detect(
            &page,
            page_size,
            &Geometry::read(&page, page_size)?,
            control,
        )?
    } else {
        Vec::new()
    };
    Ok(PagePreview {
        url: format!(
            "data:image/png;base64,{}",
            BASE64_STANDARD.encode(png.into_inner())
        ),
        text_lines,
    })
}

#[derive(Clone)]
struct Geometry {
    origin: (f32, f32),
    right: (f32, f32),
    down: (f32, f32),
}

impl Geometry {
    fn read(page: &PdfPage<'_>, size: PageSize) -> Result<Self> {
        // Use PDFium's device transform with the same render settings as the
        // preview. Its transform incorporates crop origin and intrinsic rotation.
        const EDGE: i32 = 1024;
        let config = render_config(EDGE, EDGE);
        let point = |x, y| {
            page.pixels_to_points(x, y, &config)
                .map(|(x, y)| (x.value, y.value))
                .map_err(err)
        };
        let origin = point(0, 0)?;
        let right = point(EDGE, 0)?;
        let down = point(0, EDGE)?;
        if [origin.0, origin.1, right.0, right.1, down.0, down.1]
            .iter()
            .any(|v| !v.is_finite() || v.abs() > 1_000_000.0)
        {
            return Err("A PDF page has an unsupported coordinate origin.".into());
        }
        let right = (
            (right.0 - origin.0) / size.width,
            (right.1 - origin.1) / size.width,
        );
        let down = (
            (down.0 - origin.0) / size.height,
            (down.1 - origin.1) / size.height,
        );
        if (right.0.hypot(right.1) - 1.0).abs() > 0.01 || (down.0.hypot(down.1) - 1.0).abs() > 0.01
        {
            return Err("A PDF page has inconsistent display coordinates.".into());
        }
        Ok(Self {
            origin,
            right,
            down,
        })
    }

    fn bottom_left(&self, size: PageSize) -> (f32, f32) {
        (
            self.origin.0
                + (self.right.0 * size.width).min(0.0)
                + (self.down.0 * size.height).min(0.0),
            self.origin.1
                + (self.right.1 * size.width).min(0.0)
                + (self.down.1 * size.height).min(0.0),
        )
    }

    fn unrotated_size(&self, size: PageSize) -> PageSize {
        PageSize {
            width: self.right.0.abs() * size.width + self.down.0.abs() * size.height,
            height: self.right.1.abs() * size.width + self.down.1.abs() * size.height,
        }
    }

    fn local_text_origin(&self, size: PageSize, x: f32, baseline: f32) -> (f32, f32) {
        let (left, bottom) = self.bottom_left(size);
        (
            self.origin.0 - left + x * self.right.0 + baseline * self.down.0,
            self.origin.1 - bottom + x * self.right.1 + baseline * self.down.1,
        )
    }
}

const POINTS_PER_CSS_PIXEL: f32 = 72.0 / 96.0;

pub fn validate_boxes(boxes: &[TextBox], info: &DocumentInfo) -> Result<()> {
    if boxes.len() > 150 {
        return Err("A draft supports up to 150 textboxes.".into());
    }
    if boxes.iter().map(|item| item.text.len()).sum::<usize>() > 24_000 {
        return Err("The document exceeds the 24,000-byte added text limit.".into());
    }
    let faces = (0..4).map(arial::face).collect::<Result<Vec<_>>>()?;
    let metrics = font_metrics()?;
    for item in boxes {
        let face = &faces[item.face_index()];
        let font = &metrics[item.face_index()];
        let page = info
            .pages
            .get(usize::from(item.page))
            .ok_or("A textbox is on an invalid page.")?;
        let message = |reason| format!("Page {}: {reason}", u32::from(item.page) + 1);
        if item.text.trim().is_empty()
            || item.text.chars().count() > 1200
            || item.text.lines().count() > 40
        {
            return Err(message(
                "A textbox must have text, up to 1,200 characters and 40 lines.",
            ));
        }
        if !(6.0..=72.0).contains(&item.size_px)
            || !(0.0..=2.0).contains(&item.spacing_px)
            || !(1.0..=2.5).contains(&item.line_spacing)
            || !(0.0..page.width).contains(&item.x)
            || !(0.0..page.height).contains(&item.y)
        {
            return Err(message("A textbox has invalid placement or formatting."));
        }
        let font_size = item.size_px * POINTS_PER_CSS_PIXEL;
        let spacing = item.spacing_px * POINTS_PER_CSS_PIXEL;
        let line_height = font_size * item.line_spacing;
        for (index, line) in item.text.split('\n').enumerate() {
            if line.is_empty() {
                continue;
            }
            let mut width = 0.0;
            for c in line.chars() {
                if c.is_control() {
                    return Err(message("Tabs and other control characters are unsupported. Use spaces and line breaks."));
                }
                width += char_width(face, c, font_size).map_err(|message| {
                    message.replace("bundled PDF font", "selected Arial face")
                })? + spacing;
            }
            width -= spacing;
            let baseline = item.y
                + index as f32 * line_height
                + (line_height + (font.ascent - font.descent) * font_size) / 2.0;
            if item.x + width > page.width + 0.01
                || baseline + font.descent * font_size > page.height + 0.01
            {
                return Err(message("Text extends outside the page. Move the textbox, shorten its lines, or reduce the size."));
            }
        }
    }
    Ok(())
}

fn page_boxes(
    page: &PdfPage<'_>,
) -> Result<(PdfRect, Option<PdfRect>, PdfRect, PdfPageRenderRotation)> {
    Ok((
        page.boundaries().media().map_err(err)?.bounds,
        page.boundaries().crop().ok().map(|b| b.bounds),
        page.boundaries().bounding().map_err(err)?.bounds,
        page.rotation().map_err(err)?,
    ))
}

pub fn export(
    source: &File,
    input: &Path,
    chosen: &Path,
    info: &DocumentInfo,
    boxes: &[TextBox],
    signatures: &[signature::Placed],
    drawings: &[drawing::PageStroke],
    control: &Control,
    stage: impl Fn(&str),
) -> Result<PathBuf> {
    let _serial = SERIAL.lock().unwrap();
    control.check()?;
    if boxes.is_empty() && signatures.is_empty() && drawings.is_empty() {
        // With all overlays removed, publish an exact copy through the same
        // collision checks and staging path as any other Sign PDF export.
        stage("Writing edited PDF…");
        let mut output = stage_output(input, chosen, OutputFormat::Pdf, control)?;
        let mut file = output.file.take().ok_or("Missing PDF staging handle.")?;
        let mut source = source.try_clone().map_err(err)?;
        source.seek(SeekFrom::Start(0)).map_err(err)?;
        let limit = MAX_PDF + 1;
        let mut source = source.take(limit);
        let mut buffer = vec![0; 64 * 1024];
        loop {
            control.check()?;
            let size = source.read(&mut buffer).map_err(err)?;
            if size == 0 {
                break;
            }
            file.write_all(&buffer[..size]).map_err(err)?;
        }
        file.sync_all().map_err(err)?;
        drop(file);
        stage("Validating edited PDF…");
        if source.limit() == 0
            || load(library()?, &output.path)?.pages().len() as usize != info.pages.len()
        {
            return Err("The PDF copy could not be validated. No PDF was published.".into());
        }
        control.check()?;
        stage("Publishing edited PDF…");
        control.check()?;
        return output.publish();
    }
    signature::validate(signatures, info)?;
    drawing::validate(drawings, info)?;
    validate_boxes(boxes, info)?;
    let pdf = library()?;
    let (overlay_data, overlay_pages) = overlay::build(info, boxes, signatures, drawings, control)?;
    let overlay = pdf
        .load_pdf_from_byte_vec(overlay_data, None)
        .map_err(err)?;

    let source_pages = overlay
        .pages()
        .as_range()
        .map(|index| overlay.pages().get(index).map_err(err))
        .collect::<Result<Vec<_>>>()?;
    let mut doc = load_file(pdf, source.try_clone().map_err(err)?)?;
    let mut dimensions = Vec::with_capacity(info.pages.len());
    let mut overlays = Vec::new();
    for (index, &size) in info.pages.iter().enumerate() {
        control.check()?;
        let mut page = doc.pages().get(index as i32).map_err(err)?;
        dimensions.push(page_boxes(&page)?);
        let Ok(overlay_index) = overlay_pages.binary_search(&index) else {
            continue;
        };
        let (left, bottom) = info.transforms[index].bottom_left(size);
        let original_count = page.objects().len();
        let overlay_page = &source_pages[overlay_index];
        let mut object = overlay_page
            .objects()
            .copy_into_x_object_form_object(&mut doc)
            .map_err(err)?;
        object
            .translate(PdfPoints::new(left), PdfPoints::new(bottom))
            .map_err(err)?;
        page.set_content_regeneration_strategy(PdfPageContentRegenerationStrategy::Manual);
        page.objects_mut().add_object(object).map_err(err)?;
        page.regenerate_content().map_err(err)?;
        let lines = boxes
            .iter()
            .filter(|item| usize::from(item.page) == index)
            .flat_map(|item| item.text.lines())
            .filter(|line| !line.trim().is_empty())
            .count();
        let ink: usize = signatures
            .iter()
            .filter(|s| usize::from(s.placement.page) == index)
            .map(|s| s.original.object_count())
            .sum();
        let strokes = drawings
            .iter()
            .filter(|stroke| usize::from(stroke.page) == index)
            .count();
        overlays.push((index, original_count, lines, ink + strokes));
    }

    stage("Writing edited PDF…");
    let mut output = stage_output(input, chosen, OutputFormat::Pdf, control)?;
    let mut file = output.file.take().ok_or("Missing PDF staging handle.")?;
    doc.save_to_writer(&mut file).map_err(err)?;
    file.flush().map_err(err)?;
    file.sync_all().map_err(err)?;
    drop(file);
    drop(doc);

    stage("Validating edited PDF…");
    if std::fs::metadata(&output.path).map_err(err)?.len() > MAX_PDF {
        return Err(
            "The edited copy exceeds the 128 MiB output limit. No PDF was published.".into(),
        );
    }
    let verified = load(pdf, &output.path)?;
    if verified.pages().len() as usize != dimensions.len() {
        return Err("The output page count changed. No PDF was published.".into());
    }
    for (index, expected) in dimensions.into_iter().enumerate() {
        control.check()?;
        let page = verified.pages().get(index as i32).map_err(err)?;
        if page_boxes(&page)? != expected {
            return Err("A page box or rotation changed. No PDF was published.".into());
        }
        if let Some(&(_, original, lines, ink)) = overlays.iter().find(|(i, _, _, _)| *i == index) {
            let added = page.objects().get(original).map_err(err)?;
            let embedded = added.as_x_object_form_object().is_some_and(|form| {
                form.len() as usize == lines + ink
                    && form
                        .iter()
                        .filter(|object| object.as_text_object().is_some())
                        .count()
                        == lines
                    && form.iter().all(|object| {
                        object
                            .as_text_object()
                            .is_none_or(|text| text.font().is_embedded().unwrap_or(false))
                    })
            });
            if page.objects().len() != original + 1 || !embedded {
                return Err(
                    "Added annotations could not be validated. No PDF was published.".into(),
                );
            }
        }
    }
    drop(verified);
    stage("Publishing edited PDF…");
    output.publish()
}

#[cfg(test)]
mod highlight_tests;
#[cfg(test)]
pub(crate) mod tests;
