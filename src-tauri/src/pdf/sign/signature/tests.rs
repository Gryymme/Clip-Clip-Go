use super::*;
use image::{ImageEncoder, RgbImage};

#[test]
fn transparent_ink_and_weight_preserve_original_pixels() {
    let mut source = RgbaImage::new(24, 20);
    source.put_pixel(10, 10, Rgba([27, 94, 181, 233]));
    source.put_pixel(11, 10, Rgba([27, 94, 181, 100]));
    let control = Control::default();
    let ink = extract(&source, Sensitivity::Standard, &control).unwrap();
    assert_eq!(ink.get_pixel(MARGIN, MARGIN), source.get_pixel(10, 10));
    assert_eq!(ink.get_pixel(MARGIN + 1, MARGIN), source.get_pixel(11, 10));
    assert_eq!(styled_image(&ink, 0, None, &control).unwrap(), ink);
    let fine = styled_image(&ink, 1, None, &control).unwrap();
    let thick = styled_image(&ink, 8, None, &control).unwrap();
    let fine_edge = fine.get_pixel(MARGIN - 1, MARGIN)[3];
    assert!(fine_edge > 0 && fine_edge <= 4);
    assert!(thick.get_pixel(MARGIN - 1, MARGIN)[3] > fine_edge);
    for color in [Color::Black, Color::Blue, Color::Red, Color::Green] {
        let recolored = styled_image(&ink, 8, Some(color), &control).unwrap();
        let c = color.pdf();
        for (x, y, pixel) in thick.enumerate_pixels() {
            let recolored = recolored.get_pixel(x, y);
            assert_eq!(recolored[3], pixel[3]);
            if pixel[3] != 0 {
                assert_eq!(recolored.0[..3], [c.red(), c.green(), c.blue()]);
            }
        }
    }
    assert_eq!(styled_image(&ink, 8, None, &control).unwrap(), thick);
    assert!(thick.get_pixel(MARGIN - 1, MARGIN)[3] > 0);
    assert_eq!(thick.get_pixel(MARGIN, MARGIN).0[..3], [27, 94, 181]);
    assert_eq!(thick.get_pixel(0, 0)[3], 0);
    for (x, y, original) in ink.enumerate_pixels() {
        assert!(thick.get_pixel(x, y)[3] >= original[3]);
    }
    assert_eq!(styled_image(&ink, 0, None, &control).unwrap(), ink);
    assert!(styled_image(&ink, 9, None, &control).is_err());
}

#[test]
fn separates_thin_colored_ink_and_antialiased_edges_on_two_paper_colors() {
    let control = Control::default();
    for paper in [[255, 255, 255], [230, 196, 147]] {
        let mut source = RgbaImage::from_pixel(44, 28, Rgba([paper[0], paper[1], paper[2], 255]));
        let core = [27, 79, 146];
        let half: [u8; 3] =
            std::array::from_fn(|c| ((u16::from(paper[c]) + u16::from(core[c])) / 2) as u8);
        for x in 8..36 {
            source.put_pixel(x, 12, Rgba([core[0], core[1], core[2], 255]));
            source.put_pixel(x, 13, Rgba([half[0], half[1], half[2], 255]));
        }
        let original_copy = source.clone();
        let ink = extract(&source, Sensitivity::Standard, &control).unwrap();
        assert_eq!(ink.dimensions(), (28 + MARGIN * 2, 2 + MARGIN * 2));
        assert_eq!(ink.get_pixel(MARGIN, MARGIN), &Rgba([27, 79, 146, 255]));
        let edge = ink.get_pixel(MARGIN, MARGIN + 1);
        assert!((125..=131).contains(&edge[3]));
        for (actual, expected) in edge.0[..3].iter().zip(core) {
            assert!(actual.abs_diff(expected) <= 2, "{edge:?}");
        }
        assert_eq!(source, original_copy);
        assert_eq!(ink.get_pixel(0, 0)[3], 0);
    }
}

#[test]
fn sensitivity_recovers_faint_ink_and_surfaces_uneven_background_and_empty_images() {
    let control = Control::default();
    let mut faint = RgbaImage::from_pixel(36, 26, Rgba([240, 230, 220, 255]));
    for x in 4..32 {
        faint.put_pixel(x, 10, Rgba([234, 223, 215, 255]));
    }
    assert!(extract(&faint, Sensitivity::Standard, &control)
        .unwrap_err()
        .contains("Keep faint ink"));
    let ink = extract(&faint, Sensitivity::Faint, &control).unwrap();
    assert!(ink.get_pixel(MARGIN, MARGIN)[3] > 100);
    assert!(extract(&faint, Sensitivity::Clean, &control).is_err());
    for y in 0..26 {
        faint.put_pixel(0, y, Rgba([37, 42, 44, 255]));
    }
    assert!(extract(&faint, Sensitivity::Faint, &control)
        .unwrap_err()
        .contains("uneven"));
    assert!(extract(&RgbaImage::new(16, 16), Sensitivity::Standard, &control).is_err());
}

#[test]
fn validates_image_content_bounds_and_exif_orientation() {
    let root = Path::new(env!("CARGO_MANIFEST_DIR")).join("target/sign-pdf-tests");
    std::fs::create_dir_all(&root).unwrap();
    let temp = tempfile::tempdir_in(root).unwrap();
    let path = temp.path().join("source.png");
    let control = Control::default();
    let mut source = RgbImage::from_pixel(32, 16, image::Rgb([245, 230, 190]));
    for y in 2..7 {
        for x in 2..7 {
            source.put_pixel(x, y, image::Rgb([20, 35, 150]));
        }
    }
    let file = File::create(&path).unwrap();
    let mut encoder = image::codecs::png::PngEncoder::new(file);
    // TIFF IFD with a single orientation entry (rotate 90° clockwise).
    encoder
        .set_exif_metadata(vec![
            b'I', b'I', 42, 0, 8, 0, 0, 0, 1, 0, 0x12, 0x01, 3, 0, 1, 0, 0, 0, 6, 0, 0, 0, 0, 0, 0,
            0,
        ])
        .unwrap();
    encoder
        .write_image(source.as_raw(), 32, 16, image::ExtendedColorType::Rgb8)
        .unwrap();
    let decoded = decode(&path, &control).unwrap();
    assert_eq!(decoded.dimensions(), (16, 32));
    assert_eq!(decoded.get_pixel(11, 4).0, [20, 35, 150, 255]);

    let malformed = temp.path().join("not-an-image.png");
    std::fs::write(&malformed, b"%PDF-1.7").unwrap();
    assert!(decode(&malformed, &control).is_err());
    let mut opaque = RgbImage::from_pixel(1024, 1024, image::Rgb([255, 255, 255]));
    opaque.put_pixel(24, 30, image::Rgb([60, 70, 85]));
    opaque.save(&path).unwrap();
    assert_eq!(
        decode(&path, &control).unwrap_err(),
        InputError::Unsupported
    );
    for (width, height) in [(2049, 1), (1, 2049)] {
        RgbImage::new(width, height).save(&path).unwrap();
        assert_eq!(
            decode(&path, &control).unwrap_err(),
            InputError::Unsupported
        );
    }
    File::create(&path).unwrap().set_len(MAX_FILE + 1).unwrap();
    assert_eq!(
        decode(&path, &control).unwrap_err(),
        InputError::Unsupported
    );
    std::fs::write(&path, b"GIF89a\x01\x00\x01\x00").unwrap();
    assert_eq!(
        decode(&path, &control).unwrap_err(),
        InputError::Unsupported
    );
    assert!(matches!(
        decode(&temp.path().join("missing.png"), &control),
        Err(InputError::Failed(_))
    ));
}

#[test]
fn drawn_signature_keeps_colors_at_each_weight_and_validates_input() {
    let point = |x, y| Point { x, y };
    let ink = drawing(vec![
        Stroke {
            color: Color::Red,
            points: vec![point(0.0, 12.0), point(32.0, 20.0)],
        },
        Stroke {
            color: Color::Green,
            points: vec![point(15.0, 17.0)],
        },
    ])
    .unwrap();
    let data = |weight| {
        let preview = ink.preview(weight, None).unwrap();
        let bytes = BASE64_STANDARD
            .decode(preview.strip_prefix("data:image/svg+xml;base64,").unwrap())
            .unwrap();
        String::from_utf8(bytes).unwrap()
    };
    let baseline = data(0);
    let thick = data(4);
    assert!(baseline.contains("#c52517") && baseline.contains("#227b21"));
    assert!(baseline.contains("stroke-width=\"3.3\""));
    assert_ne!(thick, baseline);
    let width = ink.info(1).width;
    let step = (radius(1, width).unwrap() - radius(0, width).unwrap()) / width;
    assert!((step - 0.0005).abs() < 0.000001);
    assert!(baseline.contains("<circle") && baseline.contains("<polyline"));
    assert!(!baseline.contains("<rect") && !baseline.contains("Draw here"));
    assert_eq!(data(0), baseline);
    assert!(drawing(vec![Stroke {
        color: Color::Black,
        points: vec![point(0.0, 0.0)]
    }])
    .is_err());
    assert!(drawing(vec![Stroke {
        color: Color::Black,
        points: vec![point(0.0, 0.0), point(f32::NAN, 7.0)]
    }])
    .is_err());
}

#[test]
fn thinning_is_reversible_and_keeps_color_and_a_visible_mask() {
    let control = Control::default();
    let mut image = RgbaImage::new(200, 80);
    for x in 20..180 {
        image.put_pixel(x, 30, Rgba([201, 30, 90, 255]));
        image.put_pixel(x, 31, Rgba([201, 30, 90, 120]));
    }
    let thinner = styled_image(&image, -8, None, &control).unwrap();
    let subtle = styled_image(&image, -1, None, &control).unwrap();
    assert!(thinner.get_pixel(50, 30)[3] >= 102);
    assert!(thinner.get_pixel(50, 30)[3] < subtle.get_pixel(50, 30)[3]);
    assert!(subtle.get_pixel(50, 30)[3] < 255);
    assert_eq!(thinner.get_pixel(50, 30).0[..3], [201, 30, 90]);
    assert_eq!(thinner.get_pixel(50, 29)[3], 0);
    assert_eq!(styled_image(&image, 0, None, &control).unwrap(), image);

    let original = radius(0, 500.0).unwrap();
    assert!(radius(-1, 500.0).unwrap() < original);
    assert!(radius(-8, 500.0).unwrap() < radius(-1, 500.0).unwrap());
    assert!(radius(-8, 500.0).unwrap() >= original / 2.0);
    assert!(radius(-9, 500.0).is_err());
}
