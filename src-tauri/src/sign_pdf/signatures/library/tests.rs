use super::*;
use crate::pdf::sign::signature::{drawing, Placement};
use crate::pdf::sign::Color;
use image::{Rgba, RgbaImage};
use std::sync::Arc;

fn fixture() -> tempfile::TempDir {
    let root = Path::new(env!("CARGO_MANIFEST_DIR")).join("target/signature-library-tests");
    fs::create_dir_all(&root).unwrap();
    tempfile::tempdir_in(root).unwrap()
}

fn drawn() -> Original {
    drawing(
        serde_json::from_str(
            r#"[{"color":"red","points":[{"x":13.625,"y":7.125},{"x":45.25,"y":10.5}]}]"#,
        )
        .unwrap(),
    )
    .unwrap()
}

#[test]
fn protected_records_restore_across_processes_and_deletion_leaves_placed_ink() {
    let dir = fixture();
    let library = Library::new(dir.path().to_owned());
    let art = drawn();
    let preview = art.library_preview(-3).unwrap();
    library.insert(&art, -3).unwrap();
    let mut pixels = RgbaImage::new(30, 32);
    pixels.put_pixel(12, 14, Rgba([27, 104, 183, 165]));
    library
        .insert(&Original::Image(pixels, Some(Color::Blue)), 4)
        .unwrap();
    let cards_before = library.list().unwrap().cards;
    let image_key = &cards_before[1].key;
    assert_eq!(cards_before[1].name, "Saved signature 2");
    assert!(library.rename(image_key, "  ").is_err());
    assert!(library.rename(image_key, &"💠".repeat(41)).is_err());
    let (original, weight) = library.load(image_key).unwrap();
    let legacy_name = "Previously saved long signature name";
    library
        .write(image_key, &original, weight, Some(legacy_name))
        .unwrap();
    assert_eq!(library.list().unwrap().cards[1].name, legacy_name);
    assert!(library.rename(image_key, "1234567890123456789").is_err());
    assert_eq!(library.list().unwrap().cards[1].name, legacy_name);
    let name = "審査 – Approved";
    assert_eq!(
        library.rename(image_key, &format!(" {name} ")).unwrap(),
        name
    );
    let renamed = library.list().unwrap().cards.pop().unwrap();
    assert_eq!(renamed.key.token, image_key.token);
    assert_eq!(renamed.key.slot, image_key.slot);
    assert_eq!(renamed.preview, cards_before[1].preview);
    assert_eq!(renamed.name, name);
    let image_ciphertext = fs::read(library.slot(2)).unwrap();
    assert!(!image_ciphertext
        .windows(name.len())
        .any(|part| part == name.as_bytes()));
    assert!(library.load(image_key).is_ok());
    let encrypted = fs::read(library.slot(1)).unwrap();
    assert!(!encrypted.starts_with(MAGIC));
    assert!(!encrypted.windows(6).any(|chunk| chunk == b"13.625"));
    assert!(!encrypted.windows(5).any(|chunk| chunk == b"data:"));
    assert_eq!(fs::read_dir(dir.path()).unwrap().count(), 3);
    let restored = std::process::Command::new(std::env::current_exe().unwrap())
        .args([
            "--exact",
            "sign_pdf::signatures::library::tests::library_restart_child",
            "--nocapture",
        ])
        .env("CLIPCLIPGO_SIGNATURE_TEST_ROOT", dir.path())
        .output()
        .unwrap();
    assert!(restored.status.success(), "restart probe failed");
    let cards = library.list().unwrap().cards;
    assert_eq!(cards[0].preview, preview);
    let (placed, weight) = library.load(&cards[0].key).unwrap();
    assert_eq!(weight, -3);
    assert!(placed.info(0).initial_ink == Some(Color::Red));
    let owner = super::super::Assets::reopen(&[signature::Placed {
        placement: Placement {
            asset_id: 1,
            page: 0,
            x: 20.0,
            y: 20.0,
            width: 80.0,
            weight: 0,
            ink: None,
            angle: 0.0,
        },
        original: Arc::new(placed),
    }]);
    library.remove(&cards[0].key).unwrap();
    assert!(!library.slot(1).exists());
    assert_eq!(library.list().unwrap().cards.len(), 1);
    assert_eq!(owner.details().len(), 1);
    let reopened = owner
        .snapshot(vec![Placement {
            asset_id: 1,
            page: 0,
            x: 20.0,
            y: 20.0,
            width: 80.0,
            weight: 1,
            ink: None,
            angle: 0.0,
        }])
        .unwrap();
    assert_eq!(reopened[0].original.library_preview(-3).unwrap(), preview);
    library.insert(&art, 0).unwrap();
    assert!(
        library.remove(&cards[0].key).is_err(),
        "stale card must not delete a replacement"
    );
}

#[test]
fn library_restart_child() {
    let Some(root) = std::env::var_os("CLIPCLIPGO_SIGNATURE_TEST_ROOT") else {
        return;
    };
    let library = Library::new(root.into());
    let listing = library.list().unwrap();
    assert_eq!(listing.skipped, 0);
    assert_eq!(listing.cards.len(), 2);
    assert_eq!(
        listing.cards[0].preview,
        drawn().library_preview(-3).unwrap()
    );
    assert_eq!(listing.cards[1].name, "審査 – Approved");
    let (image, weight) = library.load(&listing.cards[1].key).unwrap();
    assert_eq!(weight, 4);
    assert!(image.info(0).initial_ink == Some(Color::Blue));
    assert_eq!(listing.cards[1].preview, image.library_preview(4).unwrap());
    let Original::Image(image, _) = &image else {
        panic!("signature kind changed");
    };
    assert_eq!(image.get_pixel(12, 14).0, [27, 104, 183, 165]);
}

#[test]
fn older_protected_records_keep_the_original_default() {
    let dir = fixture();
    let library = Library::new(dir.path().to_owned());
    let mut plain = Secret(Vec::from(MAGIC_V1.as_slice()));
    plain.0.push(1);
    plain
        .0
        .extend_from_slice(b"0123456789abcdef0123456789abcdef");
    let tag = plain.0.len();
    drawn().write_record(&mut plain.0).unwrap();
    plain.0[tag] = 0;
    let encrypted = protect(&plain.0, true).unwrap();
    fs::write(library.slot(1), &encrypted.0).unwrap();
    let listing = library.list().unwrap();
    assert_eq!(listing.cards.len(), 1);
    let (original, weight) = library.load(&listing.cards[0].key).unwrap();
    assert_eq!(weight, 0);
    assert_eq!(
        original.library_preview(weight).unwrap(),
        drawn().library_preview(0).unwrap()
    );
    assert_eq!(fs::read(library.slot(1)).unwrap(), encrypted.0);
}

#[test]
fn corrupt_records_are_retained_and_failed_write_does_not_clobber() {
    let dir = fixture();
    let library = Library::new(dir.path().to_owned());
    let art = drawn();
    library.insert(&art, 0).unwrap();
    let slot = library.slot(1);
    let ciphertext = fs::read(&slot).unwrap();
    assert!(write_record(dir.path(), &slot, b"test ciphertext placeholder", false).is_err());
    assert_eq!(fs::read(&slot).unwrap(), ciphertext);
    fs::write(&slot, b"damaged protected record").unwrap();
    let listing = library.list().unwrap();
    assert_eq!(listing.skipped, 1);
    assert!(listing.cards.is_empty());
    library.insert(&art, 0).unwrap();
    assert_eq!(library.list().unwrap().cards.len(), 1);
    assert_eq!(fs::read(&slot).unwrap(), b"damaged protected record");
    assert!(write_record(&dir.path().join("missing"), &slot, &ciphertext, false).is_err());
}

#[test]
fn library_respects_capacity_and_a_failed_create_leaves_existing_records() {
    let dir = fixture();
    let library = Library::new(dir.path().to_owned());
    for _ in 0..CAPACITY {
        library.insert(&drawn(), 0).unwrap();
    }
    let first = fs::read(library.slot(1)).unwrap();
    assert!(library.insert(&drawn(), 0).is_err());
    assert_eq!(fs::read(library.slot(1)).unwrap(), first);
    assert_eq!(library.list().unwrap().cards.len(), usize::from(CAPACITY));
}

#[test]
fn actual_dpapi_rejects_truncated_ciphertext_and_bounds_input() {
    let bytes = b"synthetic signature payload";
    let encrypted = protect(bytes, true).unwrap();
    assert_ne!(&encrypted.0, bytes);
    let restored = protect(&encrypted.0, false).unwrap();
    assert_eq!(restored.0, bytes);
    assert!(protect(&encrypted.0[..encrypted.0.len() / 2], false).is_err());
    assert!(protect(&vec![0; MAX_RECORD + 1], false).is_err());
}
