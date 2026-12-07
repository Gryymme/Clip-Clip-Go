use super::*;

pub(super) fn work() -> tempfile::TempDir {
    let root = Path::new(env!("CARGO_MANIFEST_DIR")).join("target/sign-pdf-tests");
    std::fs::create_dir_all(&root).unwrap();
    tempfile::tempdir_in(root).unwrap()
}

pub(super) fn write_pdf(path: &Path, objects: &[String], extra_trailer: &str) {
    let mut data = String::from("%PDF-1.7\n");
    let mut offsets = Vec::new();
    for (index, object) in objects.iter().enumerate() {
        offsets.push(data.len());
        data.push_str(&format!("{} 0 obj\n{object}\nendobj\n", index + 1));
    }
    let xref = data.len();
    data.push_str(&format!(
        "xref\n0 {}\n0000000000 65535 f \n",
        offsets.len() + 1
    ));
    for offset in offsets {
        data.push_str(&format!("{offset:010} 00000 n \n"));
    }
    data.push_str(&format!(
        "trailer\n<< /Size {} /Root 1 0 R {extra_trailer} >>\nstartxref\n{xref}\n%%EOF\n",
        objects.len() + 1
    ));
    std::fs::write(path, data).unwrap();
}

pub(crate) fn make_source(path: &Path) {
    let mut objects = vec![
        "<< /Type /Catalog /Pages 2 0 R /AcroForm << /Fields [14 0 R] >> >>".into(),
        "<< /Type /Pages /Count 5 /Kids [4 0 R 5 0 R 6 0 R 7 0 R 8 0 R] /Resources << /Font << /F1 3 0 R >> >> >>".into(),
        "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>".into(),
    ];
    for (index, (media, crop, rotation)) in [
        ("-40 -20 360 420", "-10 25 310 390", 0),
        ("-30 -30 390 450", "40 60 360 260", 90),
        ("0 0 390 450", "20 40 300 400", 180),
        ("0 0 600 390", "48 16 550 380", 270),
        ("0 0 500 290", "10 0 450 250", 0),
    ]
    .into_iter()
    .enumerate()
    {
        let annotation = if index == 0 { " /Annots [14 0 R]" } else { "" };
        objects.push(format!("<< /Type /Page /Parent 2 0 R /MediaBox [{media}] /CropBox [{crop}] /Rotate {rotation} /Contents {} 0 R{annotation} >>", index + 9));
    }
    for index in 0..5 {
        let stream = format!(
            "q 0.6 0.3 0.5 rg 72 76 28 30 re f Q BT /F1 14 Tf 110 95 Td (Original {index}) Tj ET"
        );
        objects.push(format!(
            "<< /Length {} >>\nstream\n{stream}\nendstream",
            stream.len()
        ));
    }
    // Marker to exercise signature detection, not a valid digital signature.
    objects.push("<< /Type /Annot /Subtype /Widget /FT /Sig /Rect [0 0 0 0] /T (Signature) /V 15 0 R /P 4 0 R >>".into());
    objects.push("<< /Type /Sig /Filter /Adobe.PPKLite /SubFilter /adbe.pkcs7.detached /ByteRange [0 1 2 3] /Contents <00> >>".into());
    write_pdf(path, &objects, "");
}

pub(crate) fn textbox(page: u16, x: f32, y: f32, text: &str) -> TextBox {
    TextBox {
        page,
        x,
        y,
        text: text.into(),
        color: Color::Black,
        size_px: 16.0,
        bold: false,
        italic: false,
        spacing_px: 0.0,
        line_spacing: 1.4,
    }
}

pub(super) fn bitmap(page: &PdfPage<'_>, factor: f32) -> image::RgbImage {
    let width = (page.width().value * factor).round() as i32;
    let height = (page.height().value * factor).round() as i32;
    page.render_with_config(&render_config(width, height))
        .unwrap()
        .as_image()
        .unwrap()
        .to_rgb8()
}

fn color_bounds(image: &image::RgbImage, color: Color) -> (f32, f32, f32, f32) {
    let color = color.pdf();
    let (mut left, mut top, mut right, mut bottom) = (image.width(), image.height(), 0, 0);
    for (x, y, pixel) in image.enumerate_pixels() {
        if pixel
            .0
            .iter()
            .zip([color.red(), color.green(), color.blue()])
            .all(|(actual, expected)| actual.abs_diff(expected) <= 32)
        {
            left = left.min(x);
            top = top.min(y);
            right = right.max(x);
            bottom = bottom.max(y);
        }
    }
    assert!(
        right > left && bottom > top,
        "No solid pixels for RGB {}, {}, {}",
        color.red(),
        color.green(),
        color.blue()
    );
    (
        left as f32 / 2.0,
        top as f32 / 2.0,
        right as f32 / 2.0,
        bottom as f32 / 2.0,
    )
}

#[test]
fn exports_extractable_text_at_expected_raster_positions_on_all_rotations() {
    let dir = work();
    let input = dir.path().join("source.pdf");
    let destination = dir.path().join("edited.pdf");
    make_source(&input);
    let before = std::fs::read(&input).unwrap();
    let source = open_source(&input).unwrap();
    let control = Control::default();
    let info = inspect_source(&source, &control).unwrap();
    assert!(info.signed);
    assert_eq!(
        info.pages
            .iter()
            .map(|page| (page.width, page.height))
            .collect::<Vec<_>>(),
        [
            (320.0, 365.0),
            (200.0, 320.0),
            (280.0, 360.0),
            (364.0, 502.0),
            (440.0, 250.0)
        ]
    );
    let preview = render(&source, 1, 640, true, &control).unwrap().url;
    let png = BASE64_STANDARD
        .decode(preview.strip_prefix("data:image/png;base64,").unwrap())
        .unwrap();
    let image = image::load_from_memory(&png).unwrap();
    assert_eq!((image.width(), image.height()), (400, 640));

    let mut boxes = vec![
        textbox(0, 25.0, 34.0, "Mélanie\nSecond line"),
        textbox(1, 40.0, 64.0, "Move Ω\nSecond"),
        textbox(2, 62.0, 51.0, "Victor Ж"),
        textbox(3, 100.0, 125.0, "Lower"),
        textbox(3, 35.0, 40.0, "Upper"),
    ];
    boxes[0].color = Color::Blue;
    boxes[1].color = Color::Red;
    boxes[1].size_px = 20.0;
    boxes[1].bold = true;
    boxes[2].italic = true;
    boxes[3].bold = true;
    boxes[3].italic = true;
    boxes[1].spacing_px = 1.25;
    boxes[1].line_spacing = 1.8;
    // Reposition after initial placement.
    boxes[1].x += 10.0;
    boxes[1].y -= 3.0;
    boxes[2].color = Color::Green;
    boxes[3].color = Color::Blue;
    boxes[4].color = Color::Red;
    export(
        &source,
        &input,
        &destination,
        &info,
        &boxes,
        &[],
        &[],
        &control,
        |_| {},
    )
    .unwrap();
    assert_eq!(std::fs::read(&input).unwrap(), before);
    let exported = std::fs::read(&destination).unwrap();
    let dictionaries = String::from_utf8_lossy(&exported);
    for font in &arial::FACES {
        assert!(
            dictionaries.contains(&format!("/BaseFont/{}", font.postscript))
                || dictionaries.contains(&format!("/BaseFont /{}", font.postscript))
        );
    }

    let artifacts = Path::new(env!("CARGO_MANIFEST_DIR")).join("target/sign-pdf-tests/verified");
    std::fs::create_dir_all(&artifacts).unwrap();
    std::fs::copy(&destination, artifacts.join("edited.pdf")).unwrap();
    let _serial = SERIAL.lock().unwrap();
    let library = library().unwrap();
    let output = load(library, &destination).unwrap();
    let original = load(library, &input).unwrap();
    assert_eq!(output.pages().len(), 5);
    for index in 0..5 {
        let page = output.pages().get(index).unwrap();
        let previous = original.pages().get(index).unwrap();
        assert_eq!(page_boxes(&page).unwrap(), page_boxes(&previous).unwrap());
        let text = page
            .text()
            .unwrap()
            .inside_rect(page.boundaries().bounding().unwrap().bounds);
        assert!(text.contains(&format!("Original {index}")), "{text:?}");
        let previous_objects = previous.objects().len();
        if index == 4 {
            assert_eq!(page.objects().len(), previous_objects);
            assert_eq!(bitmap(&page, 1.0), bitmap(&previous, 1.0));
            continue;
        }
        // Exported page content still has the original vector objects.
        assert_eq!(
            page.objects().get(0).unwrap().object_type(),
            previous.objects().get(0).unwrap().object_type()
        );
        let first = page.objects().get(previous_objects).unwrap();
        let form = first.as_x_object_form_object().unwrap();
        let child = form.first().unwrap();
        let first = child.as_text_object().unwrap();
        assert!(first.font().is_embedded().unwrap());
        assert_eq!(
            first.unscaled_font_size().value,
            boxes[index as usize].size_px * 0.75
        );
        let rendered = bitmap(&page, 2.0);
        rendered
            .save(artifacts.join(format!("page-{}.png", index + 1)))
            .unwrap();
        let original_image = bitmap(&previous, 2.0);
        for item in boxes.iter().filter(|b| i32::from(b.page) == index) {
            let (left, top, right, bottom) = color_bounds(&rendered, item.color);
            assert!(
                (left - item.x).abs() < 3.0 && top >= item.y - 1.0 && top < item.y + 11.0,
                "page {index}: bounds {left},{top},{right},{bottom}, textbox {},{}",
                item.x,
                item.y
            );
            for line in item.text.lines() {
                assert!(
                    text.contains(line),
                    "page {index}, expected {line:?}, got {text:?}"
                );
            }
            if index == 1 {
                assert!(
                    bottom - top > 31.0 && bottom - top < 45.0,
                    "{top}..{bottom}"
                );
            }
        }
        // Outside the overlay bands, exported pixels still match the source.
        for (x, y, pixel) in original_image.enumerate_pixels() {
            if !boxes.iter().any(|box_| {
                i32::from(box_.page) == index
                    && y as f32 >= (box_.y - 1.0) * 2.0
                    && y as f32 <= (box_.y + 60.0) * 2.0
            }) {
                assert_eq!(rendered.get_pixel(x, y), pixel);
            }
        }
    }
}

#[test]
fn white_ink_is_preserved_in_signature_previews_and_exported_text_and_signatures() {
    use base64::{prelude::BASE64_STANDARD, Engine};
    use signature::{Original, Placed, Placement, Point, Stroke};
    use std::sync::Arc;

    let dir = work();
    let input = dir.path().join("dark-page.pdf");
    let output = dir.path().join("white-ink.pdf");
    let content = "0.25 0.3 0.35 rg 0 0 320 240 re f";
    write_pdf(&input, &[
        "<< /Type /Catalog /Pages 2 0 R >>".into(),
        "<< /Type /Pages /Count 1 /Kids [3 0 R] >>".into(),
        "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 320 240] /Resources << >> /Contents 4 0 R >>".into(),
        format!("<< /Length {} >>\nstream\n{content}\nendstream",content.len()),
    ], "");
    let source = open_source(&input).unwrap();
    let control = Control::default();
    let info = inspect_source(&source, &control).unwrap();
    let drawing = Arc::new(
        signature::drawing(vec![Stroke {
            color: Color::White,
            points: vec![Point { x: 10.0, y: 20.0 }, Point { x: 57.0, y: 20.0 }],
        }])
        .unwrap(),
    );
    let preview = drawing.preview(0, None).unwrap();
    let svg = BASE64_STANDARD
        .decode(preview.split_once(',').unwrap().1)
        .unwrap();
    assert!(String::from_utf8(svg)
        .unwrap()
        .contains(r##"stroke="#ffffff""##));

    let mut synthetic = image::RgbaImage::new(40, 24);
    for y in 8..16 {
        for x in 8..32 {
            synthetic.put_pixel(x, y, image::Rgba([37, 105, 166, 255]));
        }
    }
    let uploaded = Arc::new(Original::Image(synthetic, None));
    let preview = uploaded.preview(0, Some(Color::White)).unwrap();
    let png = BASE64_STANDARD
        .decode(preview.split_once(',').unwrap().1)
        .unwrap();
    let rgba = image::load_from_memory(&png).unwrap().into_rgba8();
    assert_eq!(rgba[(20, 12)].0, [255, 255, 255, 255]);
    assert_eq!(rgba[(1, 1)].0[3], 0);

    let draw_height = drawing.info(1).height * 80.0 / drawing.info(1).width;
    let signatures = [
        Placed {
            placement: Placement {
                asset_id: 1,
                page: 0,
                x: 25.0,
                y: 60.0,
                width: 80.0,
                weight: 0,
                ink: None,
                angle: 0.0,
            },
            original: drawing,
        },
        Placed {
            placement: Placement {
                asset_id: 2,
                page: 0,
                x: 25.0,
                y: 130.0,
                width: 80.0,
                weight: 0,
                ink: Some(Color::White),
                angle: 0.0,
            },
            original: uploaded,
        },
    ];
    let mut text = textbox(0, 25.0, 24.0, "White ink");
    text.color = Color::White;
    export(
        &source,
        &input,
        &output,
        &info,
        &[text],
        &signatures,
        &[],
        &control,
        |_| {},
    )
    .unwrap();
    let _serial = SERIAL.lock().unwrap();
    let pdfium = library().unwrap();
    let published = load(pdfium, &output).unwrap();
    let page = published.pages().get(0).unwrap();
    assert!(page.text().unwrap().all().contains("White ink"));
    let pixels = bitmap(&page, 2.0);
    assert!(pixels
        .enumerate_pixels()
        .any(|(x, y, p)| (50..190).contains(&x) && (48..90).contains(&y) && p.0 == [255; 3]));
    assert_eq!(
        pixels[(130, (120.0 + draw_height).round() as u32)].0,
        [255; 3]
    );
    assert_eq!(pixels[(130, 308)].0, [255; 3]);
    assert_eq!(
        pixels[(54, 264)],
        pixels[(30, 264)],
        "transparent image corner"
    );
}

#[test]
fn exports_drawn_and_uploaded_signatures_at_expected_positions_with_transparency() {
    use signature::{Original, Placed, Placement};
    use std::sync::Arc;

    let dir = work();
    let input = dir.path().join("source.pdf");
    let destination = dir.path().join("signatures.pdf");
    make_source(&input);
    let before = std::fs::read(&input).unwrap();
    let source = open_source(&input).unwrap();
    let control = Control::default();
    let info = inspect_source(&source, &control).unwrap();
    let drawing = Arc::new(signature::drawing(serde_json::from_str(
        r#"[{"color":"red","points":[{"x":8,"y":10},{"x":32,"y":17},{"x":52,"y":10}]},{"color":"green","points":[{"x":12,"y":25},{"x":38,"y":27}]}]"#,
    ).unwrap()).unwrap());
    let mut image = image::RgbaImage::new(40, 30);
    for y in 8..16 {
        for x in 8..18 {
            image.put_pixel(x, y, image::Rgba([12, 60, 190, 128]));
        }
    }
    for y in 18..23 {
        for x in 22..33 {
            image.put_pixel(x, y, image::Rgba([220, 25, 35, 255]));
        }
    }
    let raster = Arc::new(Original::Image(image, None));
    let mut signatures: Vec<_> = (0..4)
        .map(|page| Placed {
            placement: Placement {
                asset_id: 1,
                page,
                x: 20.0,
                y: 34.0,
                width: 80.0,
                weight: if page == 3 { 8 } else { 0 },
                ink: if page == 2 { Some(Color::Black) } else { None },
                angle: 0.0,
            },
            original: raster.clone(),
        })
        .collect();
    signatures.push(Placed {
        placement: Placement {
            asset_id: 2,
            page: 0,
            x: 115.0,
            y: 40.0,
            width: 80.0,
            weight: 2,
            ink: None,
            angle: 0.0,
        },
        original: drawing,
    });
    let mut text = textbox(0, 25.0, 120.0, "Added beside the signature");
    text.italic = true;
    export(
        &source,
        &input,
        &destination,
        &info,
        &[text],
        &signatures,
        &[],
        &control,
        |_| {},
    )
    .unwrap();
    assert_eq!(std::fs::read(&input).unwrap(), before);
    let baseline_path = dir.path().join("baseline.pdf");
    let mut baseline_signatures = signatures.clone();
    baseline_signatures[3].placement.weight = 0;
    export(
        &source,
        &input,
        &baseline_path,
        &info,
        &[],
        &baseline_signatures,
        &[],
        &control,
        |_| {},
    )
    .unwrap();
    // Draw-only drafts also export without needing a textbox.
    let draw_only = dir.path().join("draw-only.pdf");
    export(
        &source,
        &input,
        &draw_only,
        &info,
        &[],
        &signatures[4..],
        &[],
        &control,
        |_| {},
    )
    .unwrap();

    let artifacts = Path::new(env!("CARGO_MANIFEST_DIR")).join("target/sign-pdf-tests/verified");
    std::fs::create_dir_all(&artifacts).unwrap();
    std::fs::copy(&destination, artifacts.join("signatures.pdf")).unwrap();
    let _serial = SERIAL.lock().unwrap();
    let library = library().unwrap();
    let output = load(library, &destination).unwrap();
    let original = load(library, &input).unwrap();
    assert_eq!(output.pages().len(), 5);
    let baseline = load(library, &baseline_path).unwrap();
    let baseline_ink = bitmap(&baseline.pages().get(3).unwrap(), 2.0);
    for index in 0..5 {
        let previous = original.pages().get(index).unwrap();
        let page = output.pages().get(index).unwrap();
        assert_eq!(page_boxes(&page).unwrap(), page_boxes(&previous).unwrap());
        let text = page
            .text()
            .unwrap()
            .inside_rect(page.boundaries().bounding().unwrap().bounds);
        assert!(text.contains(&format!("Original {index}")), "{text:?}");
        let rendered = bitmap(&page, 2.0);
        let original_image = bitmap(&previous, 2.0);
        if index == 4 {
            assert_eq!(rendered, original_image);
            continue;
        }
        let blended = rendered.get_pixel(90, 115).0;
        let background = original_image.get_pixel(90, 115).0;
        let expected_blend = background
            .into_iter()
            .zip(if index == 2 { [0, 0, 0] } else { [12, 60, 190] })
            .map(|(base, ink)| ((127 * u16::from(base) + 128 * ink) / 255) as u8);
        assert!(
            blended
                .iter()
                .zip(expected_blend)
                .all(|(actual, expected)| actual.abs_diff(expected) < 4),
            "page {index}: {blended:?} over {background:?}"
        );
        let red = rendered.get_pixel(150, 150).0;
        assert!(
            red.iter()
                .zip(if index == 2 { [0, 0, 0] } else { [220, 25, 35] })
                .all(|(actual, expected)| actual.abs_diff(expected) < 4),
            "page {index}: {red:?}"
        );
        assert_eq!(
            rendered.get_pixel(48, 76),
            original_image.get_pixel(48, 76),
            "transparent margin, page {index}"
        );
        if index == 3 {
            let edge = rendered.get_pixel(69, 115).0;
            let original_edge = baseline_ink.get_pixel(69, 115).0;
            let increase = edge
                .into_iter()
                .zip(original_edge)
                .map(|(weighted, original)| weighted.abs_diff(original))
                .max()
                .unwrap();
            assert!(
                (1..=28).contains(&increase),
                "fractional weight changes the edge by {increase}"
            );
        }
        if index == 0 {
            assert!(text.contains("Added beside the signature"), "{text:?}");
            color_bounds(&rendered, Color::Green);
            color_bounds(&rendered, Color::Red);
        }
    }
}

#[test]
fn exports_center_rotated_vector_and_raster_ink_on_rotated_crops() {
    use signature::{Original, Placed, Placement};
    use std::sync::Arc;

    let dir = work();
    let input = dir.path().join("source.pdf");
    let destination = dir.path().join("rotated-signatures.pdf");
    make_source(&input);
    let before = std::fs::read(&input).unwrap();
    let source = open_source(&input).unwrap();
    let control = Control::default();
    let info = inspect_source(&source, &control).unwrap();
    let vector = Arc::new(signature::drawing(serde_json::from_str(
        r#"[{"color":"red","points":[{"x":8,"y":16},{"x":58,"y":16}]},{"color":"green","points":[{"x":40,"y":31},{"x":50,"y":34}]}]"#,
    ).unwrap()).unwrap());
    let mut pixels = image::RgbaImage::new(64, 40);
    for y in 6..18 {
        for x in 11..27 {
            pixels.put_pixel(x, y, image::Rgba([182, 31, 45, 128]));
        }
    }
    let raster = Arc::new(Original::Image(pixels, None));
    let mut placed = Vec::new();
    for (index, angle) in [37.0, 90.0, 213.0, 315.0].into_iter().enumerate() {
        let page = index as u16;
        placed.push(Placed {
            placement: Placement {
                asset_id: 1,
                page,
                x: 25.0,
                y: 43.0,
                width: 70.0,
                weight: -3,
                ink: Some(Color::Blue),
                angle,
            },
            original: raster.clone(),
        });
        placed.push(Placed {
            placement: Placement {
                asset_id: 2,
                page,
                x: 124.0,
                y: 33.0,
                width: 62.0,
                weight: -4,
                ink: (index % 2 == 0).then_some(Color::Green),
                angle,
            },
            original: vector.clone(),
        });
    }
    let mut invalid = placed[0].clone();
    for angle in [360.0, -1.0, f32::NAN] {
        invalid.placement.angle = angle;
        assert!(signature::validate(&[invalid.clone()], &info).is_err());
    }
    let older: Placement =
        serde_json::from_str(r#"{"assetId":1,"page":0,"x":25,"y":43,"width":70,"weight":0}"#)
            .unwrap();
    assert_eq!(older.angle, 0.0);

    export(
        &source,
        &input,
        &destination,
        &info,
        &[],
        &placed,
        &[],
        &control,
        |_| {},
    )
    .unwrap();
    assert_eq!(std::fs::read(&input).unwrap(), before);

    let artifacts = Path::new(env!("CARGO_MANIFEST_DIR")).join("target/sign-pdf-tests/verified");
    std::fs::create_dir_all(&artifacts).unwrap();
    std::fs::copy(&destination, artifacts.join("rotated-signatures.pdf")).unwrap();
    let _serial = SERIAL.lock().unwrap();
    let library = library().unwrap();
    let output = load(library, &destination).unwrap();
    let original = load(library, &input).unwrap();
    let locate = |sig: &Placed, local_x: f32, local_y: f32| {
        let p = &sig.placement;
        let asset = sig.original.info(p.asset_id);
        let scale = p.width / asset.width;
        let x = (local_x - asset.width / 2.0) * scale;
        let y = (local_y - asset.height / 2.0) * scale;
        let a = p.angle.to_radians();
        let display_x = p.x + p.width / 2.0 + a.cos() * x - a.sin() * y;
        let display_y = p.y + asset.height * scale / 2.0 + a.sin() * x + a.cos() * y;
        (
            (display_x * 2.0).floor() as u32,
            (display_y * 2.0).floor() as u32,
        )
    };
    for index in 0..4 {
        let page = output.pages().get(index).unwrap();
        let before = original.pages().get(index).unwrap();
        assert_eq!(page_boxes(&page).unwrap(), page_boxes(&before).unwrap());
        let original_text = page
            .text()
            .unwrap()
            .inside_rect(page.boundaries().bounding().unwrap().bounds);
        assert!(original_text.contains(&format!("Original {index}")));
        let after_pixels = bitmap(&page, 2.0);
        let before_pixels = bitmap(&before, 2.0);
        let raster = &placed[index as usize * 2];
        let vector = &placed[index as usize * 2 + 1];
        let (x, y) = locate(raster, 19.0, 12.0);
        let expected = before_pixels
            .get_pixel(x, y)
            .0
            .into_iter()
            .zip([44, 116, 207])
            .map(|(base, ink)| ((127 * u16::from(base) + 128 * ink) / 255) as u8);
        let blended = after_pixels.get_pixel(x, y).0;
        assert!(
            blended
                .iter()
                .zip(expected)
                .all(|(actual, expected)| actual.abs_diff(expected) < 4),
            "raster at ({x},{y}) on page {index}: {blended:?}"
        );
        let (clear_x, clear_y) = locate(raster, 5.0, 4.0);
        assert_eq!(
            before_pixels.get_pixel(clear_x, clear_y),
            after_pixels.get_pixel(clear_x, clear_y)
        );
        let Original::Draw { origin, .. } = vector.original.as_ref() else {
            unreachable!()
        };
        let (x, y) = locate(vector, 33.0 - origin.x, 16.0 - origin.y);
        let ink = after_pixels.get_pixel(x, y).0;
        let expected = if index % 2 == 0 {
            [34, 123, 33]
        } else {
            [197, 37, 23]
        };
        assert!(
            ink.iter()
                .zip(expected)
                .all(|(actual, expected)| actual.abs_diff(expected) < 8),
            "vector at ({x},{y}) on page {index}: {ink:?}"
        );
    }
}

#[test]
fn exports_brush_colors_thickness_and_single_stroke_highlight_opacity_on_rotated_pages() {
    use drawing::{Brush, PageStroke};
    use signature::Point;

    let dir = work();
    let input = dir.path().join("source.pdf");
    let destination = dir.path().join("drawing.pdf");
    make_source(&input);
    let original_bytes = std::fs::read(&input).unwrap();
    let source = open_source(&input).unwrap();
    let control = Control::default();
    let info = inspect_source(&source, &control).unwrap();
    let mut strokes = Vec::new();
    for page in 0..4 {
        for (brush, color, thickness, path) in [
            (
                Brush::Pen,
                [26, 145, 72],
                1.5,
                &[(25.0, 30.0), (160.0, 30.0)][..],
            ),
            (
                Brush::Marker,
                [175, 40, 113],
                6.0,
                &[(25.0, 56.0), (160.0, 56.0)][..],
            ),
            (
                Brush::Highlighter,
                [250, 20, 47],
                12.0,
                &[(30.0, 95.0), (140.0, 125.0), (30.0, 125.0), (140.0, 95.0)][..],
            ),
            (
                Brush::Pen,
                [17, 57, 186],
                4.0,
                &[(20.0, 150.0), (-8.0, 155.0), (-5.0, 160.0), (20.0, 165.0)][..],
            ),
            (
                Brush::Highlighter,
                [60, 100, 205],
                12.0,
                &[(160.0, 160.0)][..],
            ),
        ] {
            strokes.push(PageStroke {
                page,
                brush,
                color,
                thickness,
                points: path.iter().map(|&(x, y)| Point { x, y }).collect(),
                breaks: Vec::new(),
            });
        }
    }
    assert!(drawing::validate(&strokes, &info).is_ok());
    let mut invalid = strokes[0].clone();
    invalid.thickness = 28.0;
    assert!(drawing::validate(&[invalid], &info).is_err());

    export(
        &source,
        &input,
        &destination,
        &info,
        &[],
        &[],
        &strokes,
        &control,
        |_| {},
    )
    .unwrap();
    assert_eq!(std::fs::read(&input).unwrap(), original_bytes);
    let artifacts = Path::new(env!("CARGO_MANIFEST_DIR")).join("target/sign-pdf-tests/verified");
    std::fs::create_dir_all(&artifacts).unwrap();
    std::fs::copy(&destination, artifacts.join("drawing.pdf")).unwrap();
    let _serial = SERIAL.lock().unwrap();
    let library = library().unwrap();
    let before = load(library, &input).unwrap();
    let after = load(library, &destination).unwrap();
    for index in 0..4 {
        let source_page = before.pages().get(index).unwrap();
        let output_page = after.pages().get(index).unwrap();
        assert_eq!(
            page_boxes(&source_page).unwrap(),
            page_boxes(&output_page).unwrap()
        );
        let text = output_page
            .text()
            .unwrap()
            .inside_rect(output_page.boundaries().bounding().unwrap().bounds);
        assert!(text.contains(&format!("Original {index}")));
        let original = bitmap(&source_page, 2.0);
        let drawn = bitmap(&output_page, 2.0);
        let rgb_close = |actual: [u8; 3], expected: [u8; 3]| {
            actual
                .into_iter()
                .zip(expected)
                .all(|(a, b)| a.abs_diff(b) < 5)
        };
        assert!(rgb_close(drawn.get_pixel(120, 60).0, [26, 145, 72]));
        assert_eq!(drawn.get_pixel(120, 64), original.get_pixel(120, 64));
        assert!(rgb_close(drawn.get_pixel(120, 116).0, [175, 40, 113]));
        assert_eq!(drawn.get_pixel(120, 122), original.get_pixel(120, 122));
        assert!(rgb_close(drawn.get_pixel(38, 300).0, [17, 57, 186]));
        for (x, y, ink) in [
            (170, 220, [250, 20, 47]),
            (115, 205, [250, 20, 47]),
            (320, 320, [60, 100, 205]),
        ] {
            let expected = std::array::from_fn(|c| {
                (0.68 * f32::from(original.get_pixel(x, y).0[c]) + 0.32 * ink[c] as f32).round()
                    as u8
            });
            let actual = drawn.get_pixel(x, y).0;
            assert!(
                rgb_close(actual, expected),
                "page {index}, ({x},{y}): {actual:?}, expected {expected:?}"
            );
        }
    }
}

#[test]
fn failed_or_cancelled_export_leaves_source_and_destination_untouched() {
    let dir = work();
    let input = dir.path().join("source.pdf");
    make_source(&input);
    let source = open_source(&input).unwrap();
    let control = Control::default();
    let info = inspect_source(&source, &control).unwrap();
    let edited = dir.path().join("edit.pdf");
    let valid = [textbox(0, 20.0, 20.0, "Allowed")];
    for unsupported in ["No 🦊", "A\u{0301}", "一", "One\tTwo"] {
        let boxes = [textbox(0, 20.0, 20.0, unsupported)];
        assert!(export(
            &source,
            &input,
            &edited,
            &info,
            &boxes,
            &[],
            &[],
            &control,
            |_| {}
        )
        .is_err());
        assert!(!edited.exists());
    }
    assert!(validate_boxes(&[textbox(0, 319.0, 20.0, "Off-page")], &info).is_err());
    assert!(export(
        &source,
        &input,
        &input,
        &info,
        &valid,
        &[],
        &[],
        &control,
        |_| {}
    )
    .is_err());
    // Race a different writer after stage creation, before publication.
    let result = export(
        &source,
        &input,
        &edited,
        &info,
        &valid,
        &[],
        &[],
        &control,
        |stage| {
            if stage == "Publishing edited PDF…" {
                std::fs::write(&edited, b"other writer").unwrap();
            }
        },
    );
    assert!(result.is_err());
    assert_eq!(std::fs::read(&edited).unwrap(), b"other writer");
    let cancelled = dir.path().join("cancelled.pdf");
    let result = export(
        &source,
        &input,
        &cancelled,
        &info,
        &valid,
        &[],
        &[],
        &control,
        |stage| {
            if stage == "Publishing edited PDF…" {
                control.cancel();
            }
        },
    );
    assert_eq!(result.unwrap_err(), crate::process::CANCELLED);
    assert!(!cancelled.exists());
}

#[test]
fn rejects_missing_malformed_and_password_protected_documents() {
    let dir = work();
    let path = dir.path().join("document.pdf");
    assert!(open_source(&path).is_err());
    std::fs::write(&path, b"not a PDF").unwrap();
    let control = Control::default();
    assert!(inspect_source(&open_source(&path).unwrap(), &control).is_err());
    let security = "<< /Filter /Standard /V 1 /R 2 /Length 40 /P -4 /O <0000000000000000000000000000000000000000000000000000000000000000> /U <0000000000000000000000000000000000000000000000000000000000000000> >>";
    write_pdf(
        &path,
        &[
            "<< /Type /Catalog /Pages 2 0 R >>".into(),
            "<< /Type /Pages /Kids [3 0 R] /Count 1 >>".into(),
            "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 200] >>".into(),
            security.into(),
        ],
        "/Encrypt 4 0 R /ID [<00000000000000000000000000000000><00000000000000000000000000000000>]",
    );
    assert!(inspect_source(&open_source(&path).unwrap(), &control)
        .err()
        .unwrap()
        .contains("password"));
}
