use super::*;

fn text_fixture(path: &Path) {
    let mut objects = vec![
        "<< /Type /Catalog /Pages 2 0 R >>".into(),
        "<< /Type /Pages /Count 5 /Kids [4 0 R 5 0 R 6 0 R 7 0 R 8 0 R] >>".into(),
        "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>".into(),
    ];
    for (index, rotation) in [0, 90, 180, 270, 0].into_iter().enumerate() {
        let content = 9 + index;
        objects.push(format!("<< /Type /Page /Parent 2 0 R /MediaBox [-15 0 360 320] /CropBox [35 40 305 275] /Rotate {rotation} /Resources << /Font << /F1 3 0 R >> /XObject << /Scan 14 0 R >> >> /Contents {content} 0 R >>"));
    }
    for index in 0..5 {
        let data = if index == 4 {
            "q 250 0 0 220 40 45 cm /Scan Do Q"
        } else {
            "BT /F1 16 Tf 1 0 0 1 60 205 Tm (First line of selectable text) Tj 1 0 0 1 60 168 Tm (Second line, separate band) Tj /F1 14 Tf 0.866025 0.5 -0.5 0.866025 74 87 Tm (Angled selectable words) Tj ET"
        };
        objects.push(format!(
            "<< /Length {} >>\nstream\n{data}\nendstream",
            data.len()
        ));
    }
    objects.push("<< /Type /XObject /Subtype /Image /Width 2 /Height 2 /BitsPerComponent 8 /ColorSpace /DeviceGray /Filter /ASCIIHexDecode /Length 9 >>\nstream\naaff77ee>\nendstream".into());
    super::tests::write_pdf(path, &objects, "");
}

#[test]
fn pdfium_lines_export_as_locked_flat_highlights_on_rotated_crops_and_scan_has_fallback() {
    use drawing::{Brush, PageStroke};
    use signature::Point;

    let dir = super::tests::work();
    let input = dir.path().join("line-geometry.pdf");
    let output = dir.path().join("snapped-highlights.pdf");
    text_fixture(&input);
    let file = open_source(&input).unwrap();
    let control = Control::default();
    let info = inspect_source(&file, &control).unwrap();
    let mut strokes = Vec::new();
    let mut untouched_neighbor = None;
    for page in 0..4 {
        let preview = render(&file, page, 640, true, &control).unwrap();
        assert_eq!(preview.text_lines.len(), 3, "page {page}");
        let zoomed = render(&file, page, 1100, true, &control).unwrap();
        assert_eq!(
            serde_json::to_value(&preview.text_lines).unwrap(),
            serde_json::to_value(&zoomed.text_lines).unwrap()
        );
        assert!(render(&file, page, 128, false, &control)
            .unwrap()
            .text_lines
            .is_empty());
        let index = usize::from(page);
        let size = info.pages[index];
        let geometry = &info.transforms[index];
        let (ox, oy) = geometry.bottom_left(size);
        let to_pdf = |p: Point| {
            let (x, y) = geometry.local_text_origin(size, p.x, p.y);
            (x + ox, y + oy)
        };
        let mut horizontal = Vec::new();
        let mut diagonal = Vec::new();
        for text in preview.text_lines {
            let (ax, ay) = to_pdf(text.start);
            let (bx, by) = to_pdf(text.end);
            if (ay - by).abs() < 0.1 {
                horizontal.push((ay, text));
            } else {
                let slope = (by - ay) / (bx - ax);
                assert!((slope - 0.57735).abs() < 0.01, "angle {slope}, page {page}");
                diagonal.push(text);
            }
        }
        horizontal.sort_by(|a, b| b.0.total_cmp(&a.0));
        assert_eq!(horizontal.len(), 2);
        assert_eq!(diagonal.len(), 1);
        assert!(
            (205.0..218.0).contains(&horizontal[0].0),
            "first {:?}",
            horizontal[0].0
        );
        assert!(
            (168.0..181.0).contains(&horizontal[1].0),
            "second {:?}",
            horizontal[1].0
        );
        if page == 0 {
            untouched_neighbor = Some(horizontal[1].1);
        }
        let count = if page == 0 { 1 } else { 2 };
        for line in horizontal
            .into_iter()
            .take(count)
            .map(|(_, line)| line)
            .chain(diagonal)
        {
            let interpolate = |t: f32| Point {
                x: line.start.x + (line.end.x - line.start.x) * t,
                y: line.start.y + (line.end.y - line.start.y) * t,
            };
            strokes.push(PageStroke {
                page,
                brush: Brush::Highlighter,
                color: [255, 166, 65],
                thickness: 12.0,
                points: vec![interpolate(0.12), interpolate(0.78)],
                breaks: Vec::new(),
            });
        }
    }
    assert!(render(&file, 4, 640, true, &control)
        .unwrap()
        .text_lines
        .is_empty());
    strokes.push(PageStroke {
        page: 4,
        brush: Brush::Highlighter,
        color: [80, 170, 251],
        thickness: 12.0,
        points: vec![
            Point { x: 35.0, y: 39.0 },
            Point { x: 110.0, y: 39.0 },
            Point { x: 160.0, y: 85.0 },
        ],
        breaks: Vec::new(),
    });
    let mut invalid = strokes[0].clone();
    invalid.breaks = vec![3, 2];
    assert!(drawing::validate(&[invalid], &info).is_err());
    export(
        &file,
        &input,
        &output,
        &info,
        &[],
        &[],
        &strokes,
        &control,
        |_| {},
    )
    .unwrap();
    let artifacts = Path::new(env!("CARGO_MANIFEST_DIR")).join("target/sign-pdf-tests/verified");
    std::fs::create_dir_all(&artifacts).unwrap();
    std::fs::copy(&output, artifacts.join("snapped-highlights.pdf")).unwrap();
    let _serial = SERIAL.lock().unwrap();
    let pdfium = library().unwrap();
    let original = load(pdfium, &input).unwrap();
    let published = load(pdfium, &output).unwrap();
    for index in 0..5 {
        let original_page = original.pages().get(index.into()).unwrap();
        let exported_page = published.pages().get(index.into()).unwrap();
        assert_eq!(
            page_boxes(&original_page).unwrap(),
            page_boxes(&exported_page).unwrap()
        );
        let before = super::tests::bitmap(&original_page, 2.0);
        let after = super::tests::bitmap(&exported_page, 2.0);
        let pixel = |p: Point| ((p.x * 2.0).round() as u32, (p.y * 2.0).round() as u32);
        if index == 0 {
            let line = untouched_neighbor.unwrap();
            let (x, y) = pixel(Point {
                x: (line.start.x + line.end.x) / 2.0,
                y: (line.start.y + line.end.y) / 2.0,
            });
            assert_eq!(
                before.get_pixel(x, y),
                after.get_pixel(x, y),
                "neighbor line"
            );
        }
        for stroke in strokes.iter().filter(|stroke| stroke.page == index) {
            for pair in stroke.points.chunks_exact(2) {
                let [a, b] = [pair[0], pair[1]];
                let (x, y) = pixel(Point {
                    x: (a.x + b.x) / 2.0,
                    y: (a.y + b.y) / 2.0,
                });
                let background = before.get_pixel(x, y).0;
                let colored = after.get_pixel(x, y).0;
                let expected = background.into_iter().zip(stroke.color).map(|(base, ink)| {
                    (f32::from(base) * 0.68 + f32::from(ink) * 0.32).round() as u8
                });
                assert!(
                    colored.iter().zip(expected).all(|(a, b)| a.abs_diff(b) < 5),
                    "page {index} at {x},{y}: {colored:?}"
                );
            }
            // A round cap would extend three points beyond this first endpoint.
            let a = stroke.points[0];
            let b = stroke.points[1];
            let length = (a.x - b.x).hypot(a.y - b.y);
            let (x, y) = pixel(Point {
                x: a.x - 3.0 * (b.x - a.x) / length,
                y: a.y - 3.0 * (b.y - a.y) / length,
            });
            assert_eq!(
                before.get_pixel(x, y),
                after.get_pixel(x, y),
                "flat end, page {index}"
            );
        }
    }
}
