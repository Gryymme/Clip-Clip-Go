use super::{err, Color, DocumentInfo};
use crate::process::{Control, Result};
use base64::{prelude::BASE64_STANDARD, Engine};
use image::{DynamicImage, ImageDecoder, ImageFormat, ImageReader, Limits, Rgba, RgbaImage};
use serde::{Deserialize, Serialize};
use std::{
    fmt::Write as _,
    fs::File,
    io::{Cursor, Read},
    path::Path,
    sync::Arc,
    time::{Duration, Instant},
};

pub const MAX_WEIGHT: i8 = 8;
const WEIGHT_STEP: f32 = 0.0005;
const BASE_RADIUS: f32 = 1.65;
const DRAW_WEIGHT_WIDTH: f32 = 652.0;
pub const MAX_SIGNATURES: usize = 8;
const MAX_SIDE: u32 = 2048;
const MAX_PIXELS: u64 = 1_000_000;
const MAX_FILE: u64 = 8 * 1024 * 1024;
const PAPER: &str =
    "Use a tightly framed signature on evenly lit, solid paper with a little blank margin.";
const MARGIN: u32 = 12;

#[derive(Clone, Copy, Deserialize, Serialize)]
pub struct Point {
    pub x: f32,
    pub y: f32,
}

#[derive(Deserialize, Serialize)]
pub struct Stroke {
    pub(super) color: Color,
    pub points: Vec<Point>,
}

pub enum Original {
    Draw {
        origin: Point,
        width: f32,
        height: f32,
        strokes: Vec<Stroke>,
        fixed_weight: bool,
    },
    Image(RgbaImage, Option<Color>),
}

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Placement {
    pub asset_id: u32,
    pub page: u16,
    pub x: f32,
    pub y: f32,
    pub width: f32,
    pub weight: i8,
    #[serde(default)]
    pub ink: Option<Color>,
    // Clockwise degrees in the display-oriented coordinates of the cropped page.
    #[serde(default)]
    pub angle: f32,
}

#[derive(Clone)]
pub struct Placed {
    pub placement: Placement,
    pub original: Arc<Original>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AssetInfo {
    pub id: u32,
    pub width: f32,
    pub height: f32,
    pub is_image: bool,
    pub initial_weight: i8,
    pub initial_ink: Option<Color>,
}

impl Original {
    pub fn info(&self, id: u32) -> AssetInfo {
        let (width, height) = match self {
            Self::Draw { width, height, .. } => (*width, *height),
            Self::Image(image, _) => (image.width() as f32, image.height() as f32),
        };
        AssetInfo {
            id,
            width,
            height,
            is_image: matches!(self, Self::Image(..)),
            initial_weight: 0,
            initial_ink: match self {
                Self::Image(_, ink) => *ink,
                Self::Draw { strokes, .. } => strokes
                    .first()
                    .map(|stroke| stroke.color)
                    .filter(|&color| strokes.iter().all(|stroke| stroke.color == color)),
            },
        }
    }

    pub fn write_record(&self, output: &mut Vec<u8>) -> Result<()> {
        match self {
            Self::Draw {
                strokes,
                fixed_weight,
                ..
            } => {
                output.push(if *fixed_weight { 2 } else { 0 });
                serde_json::to_writer(output, strokes)
                    .map_err(|_| "Could not encode drawing.".into())
            }
            Self::Image(image, ink) => {
                output.push(3);
                output.push(ink.map_or(0, |color| color as u8 + 1));
                output.extend_from_slice(&image.width().to_le_bytes());
                output.extend_from_slice(&image.height().to_le_bytes());
                output.extend_from_slice(image.as_raw());
                Ok(())
            }
        }
    }

    pub fn read_record(data: &[u8]) -> Result<Self> {
        let invalid = "Invalid saved signature data.";
        match data.split_first() {
            Some((&tag @ (0 | 2), strokes)) if strokes.len() <= 256 * 1024 => {
                draw_with_weight_basis(
                    serde_json::from_slice(strokes).map_err(|_| invalid)?,
                    tag == 2,
                )
            }
            Some((&tag @ (1 | 3), payload)) => {
                let (ink, dimensions) = if tag == 1 {
                    (Some(Color::Black), payload)
                } else {
                    let (&code, dimensions) = payload.split_first().ok_or(invalid)?;
                    let ink = if code == 0 {
                        None
                    } else {
                        Some(
                            *[
                                Color::Black,
                                Color::Blue,
                                Color::Red,
                                Color::Green,
                                Color::White,
                            ]
                            .get(usize::from(code - 1))
                            .ok_or(invalid)?,
                        )
                    };
                    (ink, dimensions)
                };
                if dimensions.len() < 8 {
                    return Err(invalid.into());
                }
                let width = u32::from_le_bytes(dimensions[..4].try_into().unwrap());
                let height = u32::from_le_bytes(dimensions[4..8].try_into().unwrap());
                let w = width.saturating_sub(2 * MARGIN);
                let h = height.saturating_sub(2 * MARGIN);
                let pixels = &dimensions[8..];
                if !allowed_dimensions(w, h)
                    || pixels.len() != width as usize * height as usize * 4
                    || !pixels.chunks_exact(4).any(|pixel| pixel[3] != 0)
                {
                    return Err(invalid.into());
                }
                RgbaImage::from_raw(width, height, pixels.to_vec())
                    .map(|image| Self::Image(image, ink))
                    .ok_or_else(|| invalid.into())
            }
            _ => Err(invalid.into()),
        }
    }

    pub fn library_preview(&self, weight: i8) -> Result<String> {
        match self {
            Self::Image(image, ink) => {
                let scale = (224.0 / image.width() as f32)
                    .min(112.0 / image.height() as f32)
                    .min(1.0);
                let w = (image.width() as f32 * scale).round().max(1.0) as u32;
                let h = (image.height() as f32 * scale).round().max(1.0) as u32;
                let mut thumbnail = image::imageops::thumbnail(image, w, h);
                let mut styled = styled_image(&thumbnail, weight, *ink, &Control::default())?;
                let preview = png(&styled);
                wipe(styled.as_mut());
                wipe(thumbnail.as_mut());
                preview
            }
            Self::Draw { .. } => self.preview(weight, None),
        }
    }

    pub fn object_count(&self) -> usize {
        match self {
            Self::Draw { strokes, .. } => strokes.len(),
            Self::Image(..) => 1,
        }
    }

    pub fn preview(&self, weight: i8, ink: Option<Color>) -> Result<String> {
        match self {
            Self::Image(image, _) => {
                let mut styled = styled_image(image, weight, ink, &Control::default())?;
                let preview = png(&styled);
                wipe(styled.as_mut());
                preview
            }
            Self::Draw {
                origin,
                width,
                height,
                strokes,
                fixed_weight,
            } => {
                let radius = draw_radius(weight, *width, *fixed_weight)?;
                let mut svg = format!(
                    r#"<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {width} {height}">"#
                );
                for stroke in strokes {
                    let c = ink.unwrap_or(stroke.color).pdf();
                    let color = format!("#{:02x}{:02x}{:02x}", c.red(), c.green(), c.blue());
                    let first = stroke.points[0];
                    if stroke.points.len() == 1
                        || stroke
                            .points
                            .iter()
                            .all(|p| p.x == first.x && p.y == first.y)
                    {
                        write!(
                            svg,
                            r#"<circle cx="{}" cy="{}" r="{radius}" fill="{color}"/>"#,
                            first.x - origin.x,
                            first.y - origin.y
                        )
                        .unwrap();
                    } else {
                        write!(svg, r#"<polyline fill="none" stroke="{color}" stroke-width="{}" stroke-linecap="round" stroke-linejoin="round" points=""#, 2.0 * radius).unwrap();
                        for p in &stroke.points {
                            write!(svg, "{:.4},{:.4} ", p.x - origin.x, p.y - origin.y).unwrap();
                        }
                        svg.push_str("\"/>");
                    }
                }
                svg.push_str("</svg>");
                Ok(format!(
                    "data:image/svg+xml;base64,{}",
                    BASE64_STANDARD.encode(svg.as_bytes())
                ))
            }
        }
    }
}

impl Drop for Original {
    fn drop(&mut self) {
        match self {
            Self::Image(image, _) => wipe(image.as_mut()),
            Self::Draw { strokes, .. } => {
                for point in strokes.iter_mut().flat_map(|stroke| &mut stroke.points) {
                    // These buffers are about to be freed. The volatile store prevents dead-store elimination.
                    unsafe { std::ptr::write_volatile(point, Point { x: 0.0, y: 0.0 }) };
                }
            }
        }
    }
}

pub fn wipe(bytes: &mut [u8]) {
    for byte in bytes {
        // Exclusive access to each byte precedes releasing this allocation.
        unsafe { std::ptr::write_volatile(byte, 0) };
    }
}

fn allowed_dimensions(width: u32, height: u32) -> bool {
    (1..=MAX_SIDE).contains(&width)
        && (1..=MAX_SIDE).contains(&height)
        && u64::from(width) * u64::from(height) <= MAX_PIXELS
}

pub fn validate_weight(weight: i8) -> Result<()> {
    if !(-MAX_WEIGHT..=MAX_WEIGHT).contains(&weight) {
        return Err("Invalid signature weight.".into());
    }
    Ok(())
}

pub fn radius(weight: i8, width: f32) -> Result<f32> {
    validate_weight(weight)?;
    let step = if weight < 0 {
        (WEIGHT_STEP * width).min(BASE_RADIUS / (2.0 * f32::from(MAX_WEIGHT)))
    } else {
        WEIGHT_STEP * width
    };
    Ok(BASE_RADIUS + f32::from(weight) * step)
}

pub(super) fn draw_radius(weight: i8, width: f32, fixed_weight: bool) -> Result<f32> {
    radius(
        weight,
        if fixed_weight {
            DRAW_WEIGHT_WIDTH
        } else {
            width
        },
    )
}

pub fn drawing(strokes: Vec<Stroke>) -> Result<Original> {
    draw_with_weight_basis(strokes, true)
}

fn draw_with_weight_basis(strokes: Vec<Stroke>, fixed_weight: bool) -> Result<Original> {
    if strokes.is_empty()
        || strokes.len() > 64
        || strokes.iter().any(|s| s.points.is_empty())
        || strokes.iter().map(|s| s.points.len()).sum::<usize>() > 4096
    {
        return Err("Draw a signature with up to 64 strokes and 4,096 points.".into());
    }
    let (mut left, mut top, mut right, mut bottom) = (640.0_f32, 220.0_f32, 0.0_f32, 0.0_f32);
    for point in strokes.iter().flat_map(|s| &s.points) {
        if !(0.0..=640.0).contains(&point.x) || !(0.0..=220.0).contains(&point.y) {
            return Err("A stroke is outside the signature pad.".into());
        }
        left = left.min(point.x);
        right = right.max(point.x);
        top = top.min(point.y);
        bottom = bottom.max(point.y);
    }
    if !strokes.iter().any(|s| {
        s.points
            .iter()
            .any(|p| (p.x - s.points[0].x).hypot(p.y - s.points[0].y) >= 3.0)
    }) {
        return Err("Draw a longer stroke before creating the signature.".into());
    }
    let pad = radius(MAX_WEIGHT, DRAW_WEIGHT_WIDTH)? + 1.0;
    Ok(Original::Draw {
        origin: Point {
            x: left - pad,
            y: top - pad,
        },
        width: right - left + pad * 2.0,
        height: bottom - top + pad * 2.0,
        strokes,
        fixed_weight,
    })
}

pub fn validate(placed: &[Placed], info: &DocumentInfo) -> Result<()> {
    if placed.len() > MAX_SIGNATURES {
        return Err(format!(
            "A draft supports up to {MAX_SIGNATURES} signatures."
        ));
    }
    for sig in placed {
        let p = &sig.placement;
        let page = info
            .pages
            .get(usize::from(p.page))
            .ok_or("A signature is on an invalid page.")?;
        if !(0.0..360.0).contains(&p.angle) {
            return Err("A signature has an invalid rotation.".into());
        }
        let asset = sig.original.info(p.asset_id);
        let height = p.width * asset.height / asset.width;
        validate_weight(p.weight)?;
        if p.width <= 0.0
            || height <= 0.0
            || !(0.0..=page.width).contains(&p.x)
            || !(0.0..=page.height).contains(&p.y)
            || !(0.0..=page.width + 0.01).contains(&(p.x + p.width))
            || !(0.0..=page.height + 0.01).contains(&(p.y + height))
        {
            return Err("A signature extends outside the page. Move or resize it.".into());
        }
    }
    Ok(())
}

#[derive(Debug, PartialEq, Eq)]
pub enum InputError {
    Unsupported,
    Failed(&'static str),
}
pub fn decode(path: &Path, control: &Control) -> std::result::Result<RgbaImage, InputError> {
    use InputError::{Failed, Unsupported};
    let start = Instant::now();
    if path.is_dir() {
        return Err(Unsupported);
    }
    let file = File::open(path).map_err(|_| Failed("Could not read the signature image."))?;
    let metadata = file
        .metadata()
        .map_err(|_| Failed("Could not read the signature image."))?;
    if !metadata.is_file() || metadata.len() > MAX_FILE {
        return Err(Unsupported);
    }
    let mut bytes = Vec::new();
    file.take(MAX_FILE + 1)
        .read_to_end(&mut bytes)
        .map_err(|_| Failed("Could not read the signature image."))?;
    if bytes.len() as u64 > MAX_FILE {
        return Err(Unsupported);
    }
    let reader = ImageReader::new(Cursor::new(&bytes))
        .with_guessed_format()
        .map_err(|_| Failed("Could not identify the signature image."))?;
    let format = reader.format().ok_or(Unsupported)?;
    if !matches!(
        format,
        ImageFormat::Png
            | ImageFormat::Jpeg
            | ImageFormat::WebP
            | ImageFormat::Bmp
            | ImageFormat::Tiff
    ) {
        return Err(Unsupported);
    }
    crate::images::single_image(
        &mut Cursor::new(&bytes),
        format,
        bytes.len() as u64,
        control,
    )
    .map_err(|_| {
        if control.check().is_err() {
            Failed("Signature upload cancelled.")
        } else {
            Unsupported
        }
    })?;
    let mut reader = reader;
    let mut limits = Limits::default();
    limits.max_image_width = Some(MAX_SIDE);
    limits.max_image_height = Some(MAX_SIDE);
    limits.max_alloc = Some(16 * 1024 * 1024);
    reader.limits(limits);
    let decode_error = |e: image::ImageError| match e {
        image::ImageError::IoError(e)
            if !matches!(
                e.kind(),
                std::io::ErrorKind::UnexpectedEof | std::io::ErrorKind::InvalidData
            ) =>
        {
            Failed("The image decoder could not finish. Try another image.")
        }
        image::ImageError::Encoding(_) => {
            Failed("The image decoder could not finish. Try another image.")
        }
        _ => Unsupported,
    };
    let mut decoder = reader.into_decoder().map_err(decode_error)?;
    let (w, h) = decoder.dimensions();
    if !allowed_dimensions(w, h) {
        return Err(Unsupported);
    }
    let orientation = decoder.orientation().map_err(decode_error)?;
    let check = || {
        control
            .check()
            .map_err(|_| Failed("Signature upload cancelled."))
    };
    check()?;
    let mut image = DynamicImage::from_decoder(decoder).map_err(decode_error)?;
    check()?;
    image.apply_orientation(orientation);
    if start.elapsed() > Duration::from_secs(5) {
        return Err(Failed("Decoding took too long. Choose a smaller image."));
    }
    Ok(image.into_rgba8())
}

#[derive(Clone, Copy, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum Sensitivity {
    Faint,
    Standard,
    Clean,
}
impl Sensitivity {
    fn cutoff(self) -> u8 {
        match self {
            Self::Faint => 3,
            Self::Standard => 10,
            Self::Clean => 19,
        }
    }
}

fn difference(rgb: &[u8], paper: [u8; 3]) -> u8 {
    rgb[..3]
        .iter()
        .zip(paper)
        .map(|(value, background)| value.abs_diff(background))
        .max()
        .unwrap()
}

pub fn extract(
    original: &RgbaImage,
    sensitivity: Sensitivity,
    control: &Control,
) -> Result<RgbaImage> {
    let (w, h) = original.dimensions();
    let start = Instant::now();
    let mut ink = if original.pixels().filter(|p| p[3] < 245).count() * 100 >= (w * h) as usize {
        original.clone()
    } else {
        let border: Vec<_> = original
            .enumerate_pixels()
            .filter(|(x, y, _)| *x == 0 || *y == 0 || *x + 1 == w || *y + 1 == h)
            .map(|(_, _, pixel)| pixel)
            .collect();
        let paper = std::array::from_fn(|c| {
            let mut samples: Vec<_> = border.iter().map(|p| p[c]).collect();
            let len = samples.len();
            *samples.select_nth_unstable(len / 2).1
        });
        let mut variation: Vec<_> = border.iter().map(|p| difference(&p.0, paper)).collect();
        let percentile = variation.len() * 9 / 10;
        let noise = *variation.select_nth_unstable(percentile).1;
        if noise > 18 {
            return Err(format!("The border has uneven color. {PAPER}"));
        }
        let threshold = sensitivity.cutoff().max(noise.saturating_add(2));
        let deltas: Vec<_> = original.pixels().map(|p| difference(&p.0, paper)).collect();
        let count = deltas.iter().filter(|&&d| d > threshold).count();
        if count == 0 {
            return Err(
                "No clear ink found. Try Keep faint ink or upload an image with more contrast."
                    .into(),
            );
        }
        if count * 100 > (w * h) as usize * 55 {
            return Err(format!(
                "Too much of the image differs from the paper color. {PAPER}"
            ));
        }
        let id = |x, y| (y * w + x) as usize;
        let mut ink = RgbaImage::new(w, h);
        for y in 0..h {
            control.check()?;
            if start.elapsed() > Duration::from_secs(4) {
                return Err("Image processing took too long. Choose a smaller image.".into());
            }
            for x in 0..w {
                let delta = deltas[id(x, y)];
                if delta <= threshold {
                    continue;
                }
                let pixel = original.get_pixel(x, y);
                let mut peak = delta;
                for ny in y.saturating_sub(2)..=(y + 2).min(h - 1) {
                    for nx in x.saturating_sub(2)..=(x + 2).min(w - 1) {
                        let nearby = deltas[id(nx, ny)];
                        if nearby <= peak {
                            continue;
                        }
                        let other = original.get_pixel(nx, ny);
                        let similar_hue = (0..3).all(|c| {
                            let a = i32::from(pixel[c]) - i32::from(paper[c]);
                            let b = i32::from(other[c]) - i32::from(paper[c]);
                            (a * i32::from(nearby) - b * i32::from(delta)).abs() * 3
                                <= i32::from(nearby) * i32::from(delta)
                        });
                        if similar_hue {
                            peak = nearby;
                        }
                    }
                }
                let coverage = f32::from(delta) / f32::from(peak);
                let fade = (f32::from(delta - threshold) / 5.0).min(1.0);
                let alpha = (coverage * fade * f32::from(pixel[3])).round() as u8;
                let channel = |c: usize| {
                    (f32::from(paper[c]) + (f32::from(pixel[c]) - f32::from(paper[c])) / coverage)
                        .round()
                        .clamp(0.0, 255.0) as u8
                };
                ink.put_pixel(x, y, Rgba([channel(0), channel(1), channel(2), alpha]));
            }
        }
        ink
    };
    // Preserve the weakest nonzero pixels and leave room for maximum dilation.
    let (mut left, mut top, mut right, mut bottom) = (w, h, 0, 0);
    for (x, y, p) in ink.enumerate_pixels() {
        if p[3] != 0 {
            left = left.min(x);
            top = top.min(y);
            right = right.max(x);
            bottom = bottom.max(y);
        }
    }
    if left == w {
        return Err("This image contains no visible signature.".into());
    }
    let trimmed =
        image::imageops::crop(&mut ink, left, top, right - left + 1, bottom - top + 1).to_image();
    let mut padded = RgbaImage::new(trimmed.width() + 2 * MARGIN, trimmed.height() + 2 * MARGIN);
    image::imageops::replace(&mut padded, &trimmed, i64::from(MARGIN), i64::from(MARGIN));
    Ok(padded)
}

pub fn png(image: &RgbaImage) -> Result<String> {
    let mut bytes = Cursor::new(Vec::new());
    image.write_to(&mut bytes, ImageFormat::Png).map_err(err)?;
    if bytes.position() > 5 * 1024 * 1024 {
        return Err("The signature preview exceeds the size limit. Choose a smaller image.".into());
    }
    let mut buffer = bytes.into_inner();
    let encoded = BASE64_STANDARD.encode(&buffer);
    wipe(&mut buffer);
    Ok(format!("data:image/png;base64,{encoded}"))
}

pub fn styled_image(
    original: &RgbaImage,
    weight: i8,
    ink: Option<Color>,
    control: &Control,
) -> Result<RgbaImage> {
    validate_weight(weight)?;
    let radius = f32::from(weight.unsigned_abs()) * WEIGHT_STEP * original.width() as f32;
    let thinner = weight < 0;
    let mut current = original.clone();
    if radius > 0.0 {
        let start = Instant::now();
        let mut next = original.clone();
        let width = original.width() as usize;
        let height = original.height() as usize;
        for pass in 0..radius.ceil() as usize {
            let fraction = (radius - pass as f32).min(1.0);
            for y in 0..height {
                control.check()?;
                if start.elapsed() > Duration::from_secs(5) {
                    return Err("Stroke adjustment took too long. Try a smaller image.".into());
                }
                for x in 0..width {
                    let i = (y * width + x) * 4;
                    let alpha = current.as_raw()[i + 3];
                    let mut best = alpha;
                    let mut donor = i;
                    if (thinner && best > 0) || (!thinner && best < 255) {
                        for ny in y.saturating_sub(1)..=(y + 1).min(height - 1) {
                            let row = ny * width;
                            for nx in x.saturating_sub(1)..=(x + 1).min(width - 1) {
                                let j = (row + nx) * 4;
                                let mut candidate = current.as_raw()[j + 3];
                                if nx != x && ny != y {
                                    candidate = if thinner {
                                        255 - (u16::from(255 - candidate) * 181 / 255) as u8
                                    } else {
                                        (u16::from(candidate) * 181 / 255) as u8
                                    };
                                }
                                if (thinner && candidate < best) || (!thinner && candidate > best) {
                                    best = candidate;
                                    donor = j;
                                }
                            }
                        }
                    }
                    let color = if original.as_raw()[i + 3] > 0 {
                        &original.as_raw()[i..i + 3]
                    } else {
                        &current.as_raw()[donor..donor + 3]
                    };
                    let target = &mut next.as_mut()[i..i + 4];
                    target[..3].copy_from_slice(color);
                    target[3] = (f32::from(alpha)
                        + f32::from(i16::from(best) - i16::from(alpha)) * fraction)
                        .round() as u8;
                }
            }
            std::mem::swap(&mut current, &mut next);
        }
    }
    if thinner {
        // Keep hairlines visible even when a minimum filter would remove them.
        let remaining = 1.0 - f32::from(weight.unsigned_abs()) * 0.075;
        for (pixel, source) in current.pixels_mut().zip(original.pixels()) {
            if source[3] > 0 {
                pixel[3] = pixel[3].max((f32::from(source[3]) * remaining).ceil() as u8);
            }
        }
    }
    if let Some(ink) = ink {
        let c = ink.pdf();
        for pixel in current.pixels_mut().filter(|p| p[3] > 0) {
            pixel.0[..3].copy_from_slice(&[c.red(), c.green(), c.blue()]);
        }
    }
    Ok(current)
}
#[cfg(test)]
mod tests;
