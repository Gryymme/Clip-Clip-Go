//! Build an in-memory PDF with the added text, vector ink, and masked images.
//! Import each overlay as a Form so original pages remain vector and extractable.
use super::{arial, drawing, signature, Color, DocumentInfo, TextBox, POINTS_PER_CSS_PIXEL};
use crate::process::{Control, Result};
use image::{ImageEncoder, RgbaImage};
use std::{collections::BTreeMap, fmt::Write as _, io::Write as _};

pub(super) fn build(
    info: &DocumentInfo,
    boxes: &[TextBox],
    signatures: &[signature::Placed],
    drawings: &[drawing::PageStroke],
    control: &Control,
) -> Result<(Vec<u8>, Vec<usize>)> {
    let mut codes: [BTreeMap<char, u16>; 4] = Default::default();
    for item in boxes {
        let face_codes = &mut codes[item.face_index()];
        for c in item.text.chars().filter(|c| *c != '\n') {
            let next = (face_codes.len() + 1) as u16;
            face_codes.entry(c).or_insert(next);
        }
    }
    let metrics = super::font_metrics()?;
    let mut content = BTreeMap::<usize, (String, [bool; 4])>::new();
    for item in boxes {
        control.check()?;
        let page = usize::from(item.page);
        let transform = &info.transforms[page];
        let (a, b) = transform.right;
        let (c, d) = (-transform.down.0, -transform.down.1);
        let face_index = item.face_index();
        let font = &metrics[face_index];
        let (output, faces) = content.entry(page).or_default();
        faces[face_index] = true;
        let font_size = item.size_px * POINTS_PER_CSS_PIXEL;
        let spacing = item.spacing_px * POINTS_PER_CSS_PIXEL;
        let line_height = item.line_spacing * font_size;
        let first_baseline =
            item.y + (line_height + (font.ascent - font.descent) * font_size) / 2.0;
        let color = item.color.pdf();
        let channel = |v| f32::from(v) / 255.0;
        let (r, g, blue) = (
            channel(color.red()),
            channel(color.green()),
            channel(color.blue()),
        );
        for (index, line) in item.text.split('\n').enumerate() {
            if line.trim().is_empty() {
                continue;
            }
            let baseline = first_baseline + index as f32 * line_height;
            let (x, y) = transform.local_text_origin(info.pages[page], item.x, baseline);
            write!(output, "q {r:.6} {g:.6} {blue:.6} rg BT /TextFont{face_index} {font_size:.6} Tf {spacing:.6} Tc {a:.6} {b:.6} {c:.6} {d:.6} {x:.6} {y:.6} Tm <").unwrap();
            for char in line.chars() {
                write!(output, "{:04X}", codes[face_index][&char]).unwrap();
            }
            output.push_str("> Tj ET Q\n");
        }
    }

    let mut raster = BTreeMap::new();
    let mut page_images = BTreeMap::<usize, Vec<(u32, i8, Option<Color>)>>::new();
    for sig in signatures {
        let page = usize::from(sig.placement.page);
        let (output, _) = content.entry(page).or_default();
        if let signature::Original::Image(image, _) = sig.original.as_ref() {
            let key = (
                sig.placement.asset_id,
                sig.placement.weight,
                sig.placement.ink,
            );
            raster.entry(key).or_insert(image);
            let names = page_images.entry(page).or_default();
            if !names.contains(&key) {
                names.push(key);
            }
        }
        add_ink(output, info, sig)?;
    }

    for stroke in drawings {
        control.check()?;
        let (output, _) = content.entry(usize::from(stroke.page)).or_default();
        add_drawing(output, info, stroke);
    }
    let highlighter = drawings
        .iter()
        .any(|stroke| stroke.brush == drawing::Brush::Highlighter);
    let page_indices: Vec<_> = content.keys().copied().collect();
    let used_fonts = codes
        .iter()
        .filter(|face_codes| !face_codes.is_empty())
        .count();
    let first_page = 3 + 6 * used_fonts + 2 * raster.len() + usize::from(highlighter);
    let kids = (0..page_indices.len())
        .map(|n| format!("{} 0 R", first_page + n * 2))
        .collect::<Vec<_>>()
        .join(" ");
    let mut pdf = OverlayPdf::new();
    pdf.object("<< /Type /Catalog /Pages 2 0 R >>");
    pdf.object(format!(
        "<< /Type /Pages /Count {} /Kids [{kids}] >>",
        page_indices.len()
    ));
    let mut font_ids = [0; 4];
    for (index, face_codes) in codes
        .iter()
        .enumerate()
        .filter(|(_, codes)| !codes.is_empty())
    {
        font_ids[index] = add_font(&mut pdf, index, face_codes)?;
    }
    let mut image_ids = BTreeMap::new();
    for ((id, weight, ink), image) in raster {
        let pixels = signature::styled_image(image, weight, ink, control)?;
        image_ids.insert((id, weight, ink), add_image(&mut pdf, &pixels)?);
    }
    let states = if highlighter {
        let alpha = drawing::HIGHLIGHTER_ALPHA;
        let id = pdf.offsets.len() + 1;
        pdf.object(format!(
            "<< /Type /ExtGState /CA {alpha} /ca {alpha} /BM /Normal >>"
        ));
        format!("/ExtGState << /Highlighter {id} 0 R >>")
    } else {
        String::new()
    };
    for (offset, (index, (data, faces))) in content.into_iter().enumerate() {
        let page = info.transforms[index].unrotated_size(info.pages[index]);
        let stream_id = first_page + offset * 2 + 1;
        let fonts = faces
            .iter()
            .enumerate()
            .filter(|(_, used)| **used)
            .map(|(i, _)| format!("/TextFont{i} {} 0 R", font_ids[i]))
            .collect::<Vec<_>>()
            .join(" ");
        let images = page_images
            .get(&index)
            .into_iter()
            .flatten()
            .map(|&(id, weight, ink)| {
                format!(
                    "/{} {} 0 R",
                    ink_resource(id, weight, ink),
                    image_ids[&(id, weight, ink)]
                )
            })
            .collect::<Vec<_>>()
            .join(" ");
        pdf.object(format!("<< /Type /Page /Parent 2 0 R /MediaBox [0 0 {:.6} {:.6}] /Resources << /Font << {fonts} >> /XObject << {images} >> {states} >> /Contents {stream_id} 0 R >>", page.width, page.height));
        pdf.stream(data.as_bytes(), "");
    }
    Ok((pdf.finish(), page_indices))
}

fn add_font(pdf: &mut OverlayPdf, index: usize, codes: &BTreeMap<char, u16>) -> Result<usize> {
    let face = arial::face(index)?;
    let font = &arial::bytes()?[index];
    let name = arial::FACES[index].postscript;
    let mut mapping = Vec::with_capacity(codes.len());
    for (&c, &cid) in codes {
        let glyph = face
            .glyph_index(c)
            .ok_or("A textbox contains an unsupported Arial glyph.")?;
        let advance = face
            .glyph_hor_advance(glyph)
            .ok_or("A glyph has no Arial advance.")?;
        mapping.push((cid, c, glyph.0, advance));
    }
    mapping.sort_unstable_by_key(|entry| entry.0);
    let em = |value| f32::from(value) * 1000.0 / f32::from(face.units_per_em());
    let bbox = face.global_bounding_box();
    let (left, bottom, right, top) = (
        em(bbox.x_min),
        em(bbox.y_min),
        em(bbox.x_max),
        em(bbox.y_max),
    );
    let (ascent, descent) = (em(face.ascender()), em(face.descender()));
    let cap = em(face.capital_height().unwrap_or(face.ascender()));
    let widths = mapping
        .iter()
        .map(|entry| {
            format!(
                "{:.4}",
                f32::from(entry.3) * 1000.0 / f32::from(face.units_per_em())
            )
        })
        .collect::<Vec<_>>()
        .join(" ");
    let flags = if face.is_italic() { 96 } else { 32 };
    let angle = face.italic_angle();
    let mut glyph_map = vec![0, 0];
    let mut cmap = String::from("/CIDInit /ProcSet findresource begin\n12 dict begin\nbegincmap\n/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def\n/CMapName /ClipClipGOText def\n/CMapType 2 def\n1 begincodespacerange\n<0000> <FFFF>\nendcodespacerange\n");
    for group in mapping.chunks(100) {
        writeln!(cmap, "{} beginbfchar", group.len()).unwrap();
        for &(cid, c, glyph, _) in group {
            glyph_map.extend(glyph.to_be_bytes());
            write!(cmap, "<{cid:04X}> <").unwrap();
            for value in c.encode_utf16(&mut [0; 2]) {
                write!(cmap, "{value:04X}").unwrap();
            }
            cmap.push_str(">\n");
        }
        cmap.push_str("endbfchar\n");
    }
    cmap.push_str("endcmap\nCMapName currentdict /CMap defineresource pop\nend\nend\n");

    let base = pdf.offsets.len() + 1;
    let [cid, descriptor, file, glyphs, unicode] =
        [base + 1, base + 2, base + 3, base + 4, base + 5];
    pdf.object(format!("<< /Type /Font /Subtype /Type0 /BaseFont /{name} /Encoding /Identity-H /DescendantFonts [{cid} 0 R] /ToUnicode {unicode} 0 R >>"));
    pdf.object(format!("<< /Type /Font /Subtype /CIDFontType2 /BaseFont /{name} /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >> /FontDescriptor {descriptor} 0 R /CIDToGIDMap {glyphs} 0 R /W [1 [{widths}]] >>"));
    pdf.object(format!("<< /Type /FontDescriptor /FontName /{name} /Flags {flags} /FontBBox [{left:.4} {bottom:.4} {right:.4} {top:.4}] /ItalicAngle {angle:.4} /Ascent {ascent:.4} /Descent {descent:.4} /CapHeight {cap:.4} /StemV 80 /FontFile2 {file} 0 R >>"));
    pdf.stream(font, &format!("/Length1 {}", font.len()));
    pdf.stream(&glyph_map, "");
    pdf.stream(cmap.as_bytes(), "");
    Ok(base)
}

// Only generated objects, never used to parse or reconstruct a source PDF.
struct OverlayPdf {
    bytes: Vec<u8>,
    offsets: Vec<usize>,
}

impl OverlayPdf {
    fn new() -> Self {
        Self {
            bytes: b"%PDF-1.7\n%\xC0\xC1\xC2\xC3\n".to_vec(),
            offsets: Vec::new(),
        }
    }

    fn start(&mut self) {
        self.offsets.push(self.bytes.len());
        writeln!(self.bytes, "{} 0 obj", self.offsets.len()).unwrap();
    }

    fn object(&mut self, body: impl AsRef<str>) {
        self.start();
        writeln!(self.bytes, "{}\nendobj", body.as_ref()).unwrap();
    }

    fn stream(&mut self, body: &[u8], dictionary: &str) {
        self.start();
        writeln!(
            self.bytes,
            "<< /Length {} {dictionary} >>\nstream",
            body.len()
        )
        .unwrap();
        self.bytes.extend(body);
        self.bytes.extend(b"\nendstream\nendobj\n");
    }

    fn finish(mut self) -> Vec<u8> {
        let xref = self.bytes.len();
        let count = self.offsets.len() + 1;
        writeln!(self.bytes, "xref\n0 {count}\n0000000000 65535 f ").unwrap();
        for offset in self.offsets {
            writeln!(self.bytes, "{offset:010} 00000 n ").unwrap();
        }
        writeln!(
            self.bytes,
            "trailer\n<< /Size {count} /Root 1 0 R >>\nstartxref\n{xref}\n%%EOF"
        )
        .unwrap();
        self.bytes
    }
}

fn add_drawing(output: &mut String, info: &DocumentInfo, stroke: &drawing::PageStroke) {
    let page = usize::from(stroke.page);
    let size = info.pages[page];
    let geometry = &info.transforms[page];
    let [r, g, b] = stroke.color.map(|channel| f32::from(channel) / 255.0);
    let first = stroke.points[0];
    let (x, y) = geometry.local_text_origin(size, first.x, first.y);
    let highlighter = stroke.brush == drawing::Brush::Highlighter;
    let transparency = if highlighter { "/Highlighter gs " } else { "" };
    write!(output, "q {transparency}").unwrap();
    if stroke
        .points
        .iter()
        .all(|p| p.x == first.x && p.y == first.y)
    {
        write!(output, "{r:.6} {g:.6} {b:.6} rg ").unwrap();
        if highlighter {
            let width = stroke.thickness;
            let half = width / 2.0;
            writeln!(
                output,
                "{:.6} {:.6} {width:.6} {width:.6} re f",
                x - half,
                y - half
            )
            .unwrap();
        } else {
            circle(output, x, y, stroke.thickness / 2.0);
        }
    } else {
        let width = stroke.thickness;
        let shape = if highlighter { "0 J 2 j" } else { "1 J 1 j" };
        write!(
            output,
            "{r:.6} {g:.6} {b:.6} RG {shape} {width:.6} w {x:.6} {y:.6} m "
        )
        .unwrap();
        let mut breaks = stroke.breaks.iter().copied().map(usize::from).peekable();
        for (index, point) in stroke.points.iter().enumerate().skip(1) {
            let (x, y) = geometry.local_text_origin(size, point.x, point.y);
            let operation = if breaks.peek() == Some(&index) {
                breaks.next();
                'm'
            } else {
                'l'
            };
            write!(output, "{x:.6} {y:.6} {operation} ").unwrap();
        }
        output.push_str("S\n");
    }
    output.push_str("Q\n");
}

fn ink_resource(id: u32, weight: i8, ink: Option<Color>) -> String {
    let color = ink.map_or(0, |ink| ink as u8 + 1);
    format!("Ink{id}_{weight}_{color}")
}

fn add_ink(output: &mut String, info: &DocumentInfo, sig: &signature::Placed) -> Result<()> {
    let p = &sig.placement;
    let page = usize::from(p.page);
    let size = info.pages[page];
    let geometry = &info.transforms[page];
    let (right_x, right_y) = geometry.right;
    let (down_x, down_y) = geometry.down;
    let (sine, cosine) = p.angle.to_radians().sin_cos();
    let (rx, ry) = (
        right_x * cosine + down_x * sine,
        right_y * cosine + down_y * sine,
    );
    let (dx, dy) = (
        down_x * cosine - right_x * sine,
        down_y * cosine - right_y * sine,
    );
    let asset = sig.original.info(p.asset_id);
    let width = p.width;
    let height = width * asset.height / asset.width;
    let (cx, cy) = geometry.local_text_origin(size, p.x + width / 2.0, p.y + height / 2.0);
    let (left, top) = (
        cx - (rx * width + dx * height) / 2.0,
        cy - (ry * width + dy * height) / 2.0,
    );
    match sig.original.as_ref() {
        signature::Original::Image(..) => {
            let (x, y) = (left + dx * height, top + dy * height);
            let [a, b, c, d] = [rx * width, ry * width, -dx * height, -dy * height];
            writeln!(
                output,
                "q {a:.6} {b:.6} {c:.6} {d:.6} {x:.6} {y:.6} cm /{} Do Q",
                ink_resource(p.asset_id, p.weight, p.ink)
            )
            .unwrap();
        }
        signature::Original::Draw {
            origin,
            strokes,
            fixed_weight,
            ..
        } => {
            let (x, y) = (left, top);
            let scale = p.width / asset.width;
            let [a, b, c, d] = [rx * scale, ry * scale, dx * scale, dy * scale];
            let radius = signature::draw_radius(p.weight, asset.width, *fixed_weight)?;
            let line = radius * 2.0;
            writeln!(
                output,
                "q {a:.6} {b:.6} {c:.6} {d:.6} {x:.6} {y:.6} cm 1 J 1 j {line:.6} w"
            )
            .unwrap();
            for stroke in strokes {
                let color = p.ink.unwrap_or(stroke.color).pdf();
                let [r, g, b] =
                    [color.red(), color.green(), color.blue()].map(|v| f32::from(v) / 255.0);
                let first = stroke.points[0];
                let (x, y) = (first.x - origin.x, first.y - origin.y);
                if stroke
                    .points
                    .iter()
                    .all(|p| p.x == first.x && p.y == first.y)
                {
                    write!(output, "{r:.6} {g:.6} {b:.6} rg ").unwrap();
                    circle(output, x, y, radius);
                } else {
                    write!(output, "{r:.6} {g:.6} {b:.6} RG {x:.6} {y:.6} m ").unwrap();
                    for p in &stroke.points[1..] {
                        write!(output, "{:.6} {:.6} l ", p.x - origin.x, p.y - origin.y).unwrap();
                    }
                    output.push_str("S\n");
                }
            }
            output.push_str("Q\n");
        }
    }
    Ok(())
}

fn circle(output: &mut String, x: f32, y: f32, r: f32) {
    let k = r * 0.552_284_8;
    let [left, right, top, bottom] = [x - r, x + r, y - r, y + r];
    let (west, east, north, south) = (x - k, x + k, y - k, y + k);
    writeln!(output, "{right:.6} {y:.6} m {right:.6} {south:.6} {east:.6} {bottom:.6} {x:.6} {bottom:.6} c {west:.6} {bottom:.6} {left:.6} {south:.6} {left:.6} {y:.6} c {left:.6} {north:.6} {west:.6} {top:.6} {x:.6} {top:.6} c {east:.6} {top:.6} {right:.6} {north:.6} {right:.6} {y:.6} c h f").unwrap();
}

fn add_image(pdf: &mut OverlayPdf, image: &RgbaImage) -> Result<usize> {
    let (width, height) = image.dimensions();
    let rgb: Vec<_> = image.pixels().flat_map(|p| [p[0], p[1], p[2]]).collect();
    let alpha: Vec<_> = image.pixels().map(|p| p[3]).collect();
    let mask = pdf.offsets.len() + 1;
    for (data, space, colors, color_type) in [
        (&alpha, "DeviceGray", 1, image::ExtendedColorType::L8),
        (&rgb, "DeviceRGB", 3, image::ExtendedColorType::Rgb8),
    ] {
        let masked = if colors == 3 {
            format!("/SMask {mask} 0 R")
        } else {
            String::new()
        };
        let compressed = png_flate(data, width, height, color_type)?;
        pdf.stream(&compressed,&format!("/Type /XObject /Subtype /Image /Width {width} /Height {height} /ColorSpace /{space} /BitsPerComponent 8 /Interpolate true /Filter /FlateDecode /DecodeParms << /Predictor 15 /Colors {colors} /Columns {width} /BitsPerComponent 8 >> {masked}"));
    }
    Ok(mask + 1)
}

// PNG IDAT uses the same zlib stream and row predictors as PDF's PNG predictor.
// Parse only a PNG we just encoded, never the uploaded bytestream.
fn png_flate(
    data: &[u8],
    width: u32,
    height: u32,
    color: image::ExtendedColorType,
) -> Result<Vec<u8>> {
    let mut png = Vec::new();
    image::codecs::png::PngEncoder::new(&mut png)
        .write_image(data, width, height, color)
        .map_err(super::err)?;
    let mut offset = 8;
    let mut payload = Vec::new();
    while let Some(header) = png.get(offset..offset + 8) {
        let len = u32::from_be_bytes(header[..4].try_into().unwrap()) as usize;
        if &header[4..] == b"IDAT" {
            payload.extend_from_slice(
                png.get(offset + 8..offset + 8 + len)
                    .ok_or("Could not compress the signature image.")?,
            );
        }
        offset += 12 + len;
    }
    if payload.is_empty() {
        return Err("Could not compress the signature image.".into());
    }
    Ok(payload)
}
