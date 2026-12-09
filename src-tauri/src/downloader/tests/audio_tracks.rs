use super::*;

const PUBLIC: &str = include_str!("../../../../tests/fixtures/audio-tracks/youtube-short.json");
fn fixture() -> Media {
    metadata::parse(
        PUBLIC.as_bytes(),
        "https://www.youtube.com/shorts/92MjLwVNc3o",
    )
    .unwrap()
}
fn fake_engines() -> Engines {
    Engines {
        ffmpeg: "ffmpeg.exe".into(),
        ffprobe: "ffprobe.exe".into(),
        encoders: [
            "libx264",
            "aac",
            "libopus",
            "libmp3lame",
            "flac",
            "libvpx-vp9",
        ]
        .map(str::to_owned)
        .into_iter()
        .collect(),
        report: crate::engine::EngineReport::missing("fixture".into()),
    }
}

#[test]
fn container_recommendations_copy_the_selected_track_without_changing_its_language() {
    let mut m=fixture();
    let mut s=settings();
    let original=audio::select(&m,None,None).unwrap().id.clone();
    s.audio_track=Some(original.clone());
    s.video_source=m.formats.iter().find(|f|f.video&&!f.audio).unwrap().id.clone();
    let v=m.formats.iter_mut().find(|f|f.id==s.video_source).unwrap();
    v.ext="webm".into();v.vcodec=Some("vp9".into());
    let p=plan::build(&m,&s,&fake_engines()).unwrap();
    assert_eq!(p.recommended_format.as_deref(),Some("webm"));
    let selected=p.audio_source.clone();
    s.format=p.recommended_format.unwrap();
    let copy=plan::build(&m,&s,&fake_engines()).unwrap();
    assert!(copy.copy_video&&copy.copy_audio);
    assert_eq!(copy.audio_source,selected);
    assert_eq!(copy.audio_track.unwrap().id,original);
    // A deliberately selected dub remains the selected track, including when remuxing.
    s.audio_track=Some(m.audio_tracks.iter().find(|t|t.id!=original).unwrap().id.clone());
    let dub=plan::build(&m,&s,&fake_engines()).unwrap();
    assert_ne!(dub.audio_track.unwrap().id,original);
    assert_eq!(dub.recommended_format.as_deref(),Some("webm"));
    s.quality="high".into();
    assert!(plan::build(&m,&s,&fake_engines()).unwrap().recommended_format.is_none());
    s.quality="preserve".into();
    let v=m.formats.iter_mut().find(|f|f.id==s.video_source).unwrap();
    v.ext="mp4".into();v.vcodec=Some("h264".into());
    s.keep_audio=false;
    let silent=plan::build(&m,&s,&fake_engines()).unwrap();
    assert_eq!(silent.recommended_format.as_deref(),Some("mp4"));
    assert!(silent.audio_source.is_none());
    assert!(s.audio_track.is_some(),"Removing audio does not discard its chosen identity");
    s.keep_audio=true;
    // The same chosen audio track can require a different remux container.
    for a in m.formats.iter_mut().filter(|f|f.audio_track==s.audio_track){a.acodec=Some("vorbis".into());}
    let remux=plan::build(&m,&s,&fake_engines()).unwrap();
    assert_eq!(remux.recommended_format.as_deref(),Some("mkv"));
    assert_eq!(remux.audio_track.unwrap().id,s.audio_track.clone().unwrap());
    m.formats.iter_mut().find(|f|f.id==s.video_source).unwrap().vcodec=None;
    assert!(plan::build(&m,&s,&fake_engines()).unwrap().recommended_format.is_none());
}
fn sample(formats: Value, extractor: &str) -> Media {
    metadata::parse(&serde_json::to_vec(&json!({"id":"same-item","extractor_key":extractor,"title":"English title is not original-language evidence","formats":formats})).unwrap(),"https://example.test/item").unwrap()
}
fn audio_format(id: &str, language: Option<&str>, note: &str, preference: f64, kbps: u32) -> Value {
    json!({"format_id":id,"ext":"m4a","vcodec":"none","acodec":"aac","language":language,"format_note":note,"language_preference":preference,"tbr":kbps,"asr":48000,"audio_channels":2})
}

#[test]
fn public_english_original_beats_higher_bitrate_tamil_and_groups_codec_variants() {
    let m = fixture();
    let old = m
        .formats
        .iter()
        .filter(|f| f.audio)
        .max_by(|a, b| a.bitrate.partial_cmp(&b.bitrate).unwrap())
        .unwrap();
    assert_eq!(old.id, "251-19");
    assert_eq!(old.audio_details.language.as_deref(), Some("ta"));
    assert_eq!(
        m.audio_tracks.len(),
        2,
        "HLS/DASH and codec variants are not separate tracks"
    );
    let chosen = audio::select(&m, None, None).unwrap();
    assert_eq!(chosen.language.as_deref(), Some("en-US"));
    assert!(chosen.original && chosen.is_default);
    let p = plan::build(&m, &settings(), &fake_engines()).unwrap();
    assert_eq!(p.audio_source.as_deref(), Some("251-20"));
    assert!(p.summary.contains("Original"));
    assert!(p.summary.contains("en-US"));
}

#[test]
fn original_non_english_and_source_default_do_not_follow_title_or_bitrate() {
    let m = sample(
        json!([
            audio_format("ja", "ja".into(), "日本語 original", 10.0, 64),
            audio_format("en", "en".into(), "English dubbed", -1.0, 320),
        ]),
        "Youtube",
    );
    assert_eq!(
        audio::select(&m, None, None).unwrap().language.as_deref(),
        Some("ja")
    );
    let unknown = sample(
        json!([
            audio_format("first", None, "Commentary", -1.0, 320),
            audio_format("preferred", None, "Main mix (default)", -1.0, 64),
        ]),
        "Generic",
    );
    let chosen = audio::select(&unknown, None, None).unwrap();
    assert_eq!(chosen.name.as_deref(), Some("Main mix"));
    assert!(!chosen.original);
    let generic = sample(
        json!([
            audio_format("a", Some("fr"), "", 10.0, 64),
            audio_format("b", Some("en"), "", -1.0, 320)
        ]),
        "Generic",
    );
    assert!(
        !generic.audio_tracks.iter().any(|t| t.original),
        "Generic language preference 10 is not original evidence"
    );
    let mut s = settings();
    s.mode = "audio".into();
    s.format = "m4a".into();
    assert!(plan::build(&generic, &s, &fake_engines())
        .unwrap()
        .summary
        .contains("Source default"));
}

#[test]
fn verified_item_track_hint_overrides_original_but_desktop_selection_wins() {
    let m = fixture();
    let original = audio::select(&m, None, None).unwrap();
    let dub = m
        .audio_tracks
        .iter()
        .find(|t| t.language.as_deref() == Some("ta"))
        .unwrap();
    // Policy seam only: the current companion supplies no such evidence over its wire protocol.
    let hint = audio::BrowserSelection {
        extractor: &m.source,
        item: m.item_id.as_deref().unwrap(),
        track: &dub.id,
    };
    assert_eq!(audio::select(&m, None, Some(&hint)).unwrap().id, dub.id);
    assert_eq!(
        audio::select(&m, Some(&original.id), Some(&hint))
            .unwrap()
            .id,
        original.id
    );
    let wrong = audio::BrowserSelection {
        item: "another-item",
        ..hint
    };
    assert_eq!(
        audio::select(&m, None, Some(&wrong)).unwrap().id,
        original.id
    );
    let ambiguous = audio::BrowserSelection {
        track: "ta",
        ..hint
    };
    assert_eq!(
        audio::select(&m, None, Some(&ambiguous)).unwrap().id,
        original.id,
        "Language alone is not a track hint"
    );
}

#[test]
fn descriptive_audio_and_same_language_named_tracks_stay_distinct() {
    let m = sample(
        json!([
            audio_format("ordinary", Some("en"), "English original", 10.0, 64),
            audio_format("ad", Some("en-desc"), "English descriptive", -10.0, 320),
        ]),
        "Youtube",
    );
    assert_eq!(m.audio_tracks.len(), 2);
    let chosen = audio::select(&m, None, None).unwrap();
    assert!(!chosen.descriptive);
    let ad = m.audio_tracks.iter().find(|t| t.descriptive).unwrap();
    assert!(!ad.original);
    let mut s = settings();
    s.mode = "audio".into();
    s.format = "m4a".into();
    s.audio_track = Some(ad.id.clone());
    assert_eq!(
        plan::build(&m, &s, &fake_engines())
            .unwrap()
            .audio_source
            .as_deref(),
        Some("ad")
    );
    let named = sample(
        json!([
            audio_format("main-aac", Some("en"), "Main mix, low", -1.0, 64),
            audio_format("main-opus", Some("en"), "Main mix, medium", -1.0, 128),
            audio_format("commentary", Some("en"), "Director commentary", -1.0, 192)
        ]),
        "Generic",
    );
    assert_eq!(named.audio_tracks.len(), 2);
    assert_eq!(named.formats[0].audio_track, named.formats[1].audio_track);
    assert_ne!(named.formats[0].audio_track, named.formats[2].audio_track);
    let named_youtube = sample(
        json!([
            audio_format(
                "original-aac",
                Some("en"),
                "English original, low",
                10.0,
                64
            ),
            audio_format(
                "original-opus",
                Some("en"),
                "English original, medium",
                10.0,
                128
            ),
            audio_format(
                "commentary",
                Some("en"),
                "English director commentary",
                -1.0,
                320
            )
        ]),
        "Youtube",
    );
    assert_eq!(named_youtube.audio_tracks.len(), 2);
    assert_eq!(
        named_youtube.formats[0].audio_track,
        named_youtube.formats[1].audio_track
    );
    assert_ne!(
        named_youtube.formats[0].audio_track,
        named_youtube.formats[2].audio_track
    );
    assert!(audio::select(&named_youtube, None, None).unwrap().original);
    let mut a = audio_format("main-aac", Some("en"), "English original", 10.0, 64);
    a["audio_track_id"] = json!("en.main");
    let mut b = a.clone();
    b["format_id"] = json!("main-opus");
    b["acodec"] = json!("opus");
    let mut c = audio_format("commentary", Some("en"), "English", -1.0, 320);
    c["audio_track_id"] = json!("en.commentary");
    let identified = sample(json!([a, b, c]), "Youtube");
    assert_eq!(identified.audio_tracks.len(), 2);
    assert_eq!(
        identified.formats[0].audio_track,
        identified.formats[1].audio_track
    );
    assert_ne!(
        identified.formats[0].audio_track,
        identified.formats[2].audio_track
    );
    let mut commentary = audio_format(
        "commentary-opus",
        Some("en"),
        "English director commentary",
        10.0,
        320,
    );
    commentary["acodec"] = json!("opus");
    let across_codecs = sample(
        json!([
            audio_format("main-aac", Some("en"), "English original", 10.0, 64),
            commentary
        ]),
        "Youtube",
    );
    assert_eq!(across_codecs.audio_tracks.len(), 2);
    assert!(
        !across_codecs
            .audio_tracks
            .iter()
            .find(|t| t.name.as_deref().is_some_and(|n| n.contains("commentary")))
            .unwrap()
            .original
    );
}

#[test]
fn combined_tamil_video_cannot_override_separately_selected_original_audio() {
    let mut raw: Value = serde_json::from_str(PUBLIC).unwrap();
    raw["formats"].as_array_mut().unwrap().push(json!({"format_id":"combined","ext":"mp4","vcodec":"h264","acodec":"aac","height":2160,"width":3840,"fps":60,"language":"ta","format_note":"Tamil, medium","tbr":9000}));
    let m = metadata::parse(
        &serde_json::to_vec(&raw).unwrap(),
        "https://example.test/item",
    )
    .unwrap();
    let p = plan::build(&m, &settings(), &fake_engines()).unwrap();
    assert_eq!(p.video_source.as_deref(), Some("combined"));
    assert_eq!(p.audio_source.as_deref(), Some("251-20"));
    let args = plan::ffmpeg_args(
        &["combined.mp4".into(), "english.webm".into()],
        Path::new("out.mp4"),
        &settings(),
        &p,
    );
    assert!(args.windows(2).any(|p| p == ["-map", "1:a:0"]));
    let mut s = settings();
    let tamil = m
        .audio_tracks
        .iter()
        .find(|t| t.language.as_deref() == Some("ta"))
        .unwrap();
    s.audio_track = Some(tamil.id.clone());
    let combined = plan::build(&m, &s, &fake_engines()).unwrap();
    assert_eq!(combined.audio_source.as_deref(), Some("combined"));
    assert_eq!(combined.sources, vec!["combined"]);
}

#[test]
fn bound_track_survives_replanning_and_missing_or_changed_tracks_fail_closed() {
    let m = fixture();
    let e = fake_engines();
    let mut s = settings();
    let p = plan::build(&m, &s, &e).unwrap();
    let bound = plan::bound_settings(&s, &p);
    assert_eq!(bound.audio_track.as_ref(), m.default_audio_track.as_ref());
    assert_eq!(bound.audio_source, "251-20");
    for format in ["mp4", "mkv", "webm"] {
        s.format = format.into();
        assert_eq!(
            plan::build(&m, &s, &e).unwrap().audio_track.unwrap().id,
            p.audio_track.as_ref().unwrap().id
        );
    }
    let mut changed = m.clone();
    changed.formats.retain(|f| f.id != "251-20");
    assert!(plan::reconcile(&changed, &s, &p, &e).is_err());
    assert!(
        plan::build(&changed, &bound, &e).is_err(),
        "No fallback to another language or encoding for a frozen format"
    );
    let mut changed = m.clone();
    changed
        .formats
        .iter_mut()
        .find(|f| f.id == "251-20")
        .unwrap()
        .audio_track = Some("changed".into());
    assert!(plan::reconcile(&changed, &s, &p, &e).is_err());
    let expected = m.formats.iter().find(|f| f.id == "251-20").unwrap();
    assert!(audio::validate_refresh(
        expected,
        &audio_format("251-20", Some("ta"), "Tamil", -1.0, 320),
        &m
    )
    .is_err());
    assert!(audio::validate_refresh(expected, &json!({"format_id":"251-20"}), &m).is_err());
    assert!(audio::validate_downloaded_source(
        expected,
        &json!({"streams":[{"codec_type":"audio","tags":{"language":"tam"}}]}),
        false,
    )
    .is_err());
    assert!(audio::validate_downloaded_source(
        expected,
        &json!({"streams":[{"codec_type":"audio"},{"codec_type":"audio"}]}),
        false,
    )
    .is_err());
    for tags in [json!({}), json!({"language":"eng"})] {
        let doc = json!({"streams":[{"codec_type":"audio","tags":tags}]});
        assert!(!audio::validate_downloaded_source(expected, &doc, false).unwrap());
    }
}

#[test]
fn queue_snapshot_freezes_audio_for_pasted_and_companion_origins_without_urls_in_summary() {
    let d = dir();
    let m = fixture();
    let e = fake_engines();
    let mut candidate = crate::companion::shared::tests::candidate();
    candidate.media_type = "page".into();
    candidate.media_url.clear();
    candidate.extractor_page_url = Some("https://www.youtube.com/shorts/92MjLwVNc3o".into());
    candidate.frame_url = candidate.extractor_page_url.clone().unwrap();
    candidate.context.referer = None;
    for input in [
        MediaInput::Page(candidate.extractor_page_url.clone().unwrap()),
        MediaInput::Browser(candidate),
    ] {
        let runtime = Runtime::default();
        runtime.inner.lock().unwrap().folder = Some(d.path().to_owned());
        let inspected = Inspected {
            id: 1,
            input,
            media: m.clone(),
        };
        let mut s = settings();
        let dub = m
            .audio_tracks
            .iter()
            .find(|t| t.language.as_deref() == Some("ta"))
            .unwrap();
        s.audio_track = Some(dub.id.clone());
        let p = plan::build(&m, &s, &e).unwrap();
        let bound = plan::bound_settings(&s, &p);
        let receipt = runtime
            .prepare_snapshot(inspected, bound, "audio".into())
            .unwrap();
        s.audio_track = m.default_audio_track.clone();
        let saved = runtime
            .inner
            .lock()
            .unwrap()
            .prepared
            .remove(&receipt["ticket"].as_u64().unwrap())
            .unwrap();
        assert_eq!(saved.settings.audio_track.as_ref(), Some(&dub.id));
        assert_eq!(
            plan::build(&saved.inspected.media, &saved.settings, &e)
                .unwrap()
                .audio_track
                .unwrap()
                .id,
            dub.id
        );
        assert!(receipt["audioSummary"].as_str().unwrap().contains("ta"));
        assert!(!receipt.to_string().contains("https:"));
    }
}

#[test]
fn bundled_yt_dlp_projection_retains_track_identity_and_preference_without_media_urls() {
    let d = dir();
    let t = tools_at(
        &Path::new(env!("CARGO_MANIFEST_DIR")).join("binaries"),
        true,
    )
    .unwrap();
    let mut doc: Value = serde_json::from_str(PUBLIC).unwrap();
    for f in doc["formats"].as_array_mut().unwrap() {
        f["url"] = json!("http://127.0.0.1:9/not-downloaded?signature=not-retained");
        f["ext"] = json!("mp4");
    }
    doc["webpage_url"] = json!("http://127.0.0.1:9/item");
    let input = d.path().join("tracks.info.json");
    fs::write(&input, serde_json::to_vec(&doc).unwrap()).unwrap();
    let args = vec![
        "--ignore-config".into(),
        "--no-plugin-dirs".into(),
        "--skip-download".into(),
        "--no-check-formats".into(),
        "--load-info-json".into(),
        input.to_string_lossy().into_owned(),
        "--print".into(),
        metadata::inspection_template(),
    ];
    let result = NativeRunner
        .run(
            &t.yt,
            &args,
            &Control::default(),
            Some(Duration::from_secs(20)),
            None,
        )
        .unwrap();
    assert!(result.success, "{}", result.stderr);
    assert!(!String::from_utf8_lossy(&result.stdout).contains("signature"));
    let reduced =
        metadata::parse(&result.stdout, "https://www.youtube.com/shorts/92MjLwVNc3o").unwrap();
    assert_eq!(reduced.audio_tracks.len(), 2);
    assert_eq!(
        audio::select(&reduced, None, None)
            .unwrap()
            .language
            .as_deref(),
        Some("en-US")
    );
}

struct TrackRunner {
    failure: &'static str,
    unmarked: bool,
    selectors: Mutex<Vec<String>>,
}
impl Runner for TrackRunner {
    fn run(
        &self,
        exe: &Path,
        args: &[String],
        control: &Control,
        _: Option<Duration>,
        mut handler: Option<LineHandler>,
    ) -> Result<crate::process::Captured> {
        control.check()?;
        let name = exe.to_string_lossy();
        let mut stdout = vec![];
        if name.contains("yt-dlp") {
            let selector = &args[args.iter().position(|a| a == "--format").unwrap() + 1];
            self.selectors.lock().unwrap().push(selector.clone());
            assert_eq!(selector, if self.unmarked { "all[format_id='140'][language='ar']" } else { "all[format_id='140-20'][language='en-US']" });
            if self.failure == "missing" {
                return Ok(crate::process::Captured {
                    stdout,
                    stderr: "Requested format is not available".into(),
                    success: false,
                    exit_code: Some(1),
                });
            }
            let output = &args[args.iter().position(|a| a == "--output").unwrap() + 1];
            fs::write(output, b"owned downloaded audio").unwrap();
            let mut record = if self.unmarked {
                let mut format = audio_format("140", Some("ar"), "medium", -1.0, 129);
                format["id"] = json!(if self.failure == "different-item" {"another-item"} else {"J6OIGfzgK_I"});
                format
            } else { audio_format(
                "140-20",
                Some("en-US"),
                "English (US) original (default), medium",
                10.0,
                129,
            ) };
            if self.failure == "changed" {
                record = audio_format("140-20", Some("ta"), "Tamil, medium", -1.0, 320);
            }
            if self.failure == "different-id" {
                record["format_id"] = json!("140-17");
            }
            record["filepath"] = json!(output);
            handler.as_mut().unwrap()(&format!("CCG_DONE:{record}"));
        } else if name.contains("ffprobe") {
            let output_probe = Path::new(args.last().unwrap()).file_stem().unwrap() == "output";
            let language = if self.failure == "probe-language" { "tam" }
                else if self.unmarked && output_probe && self.failure != "mislabelled-output" { "und" }
                else { "eng" };
            let stream = json!({"codec_type":"audio","codec_name":"aac","sample_rate":"48000","channels":2,"tags":{"language":language}});
            let streams = if self.failure == "ambiguous" {
                vec![stream.clone(), stream]
            } else {
                vec![stream]
            };
            stdout = serde_json::to_vec(
                &json!({"streams":streams,"format":{"format_name":"mov,mp4,m4a","duration":"4"}}),
            )
            .unwrap();
        } else {
            assert!(args.windows(2).any(|p| p == ["-map", "0:a:0"]));
            assert!(args
                .windows(2)
                .any(|p| p == ["-metadata:s:a:0", if self.unmarked { "language=und" } else { "language=eng" }]));
            fs::write(args.last().unwrap(), b"owned validated output").unwrap();
        }
        Ok(crate::process::Captured {
            stdout,
            stderr: String::new(),
            success: true,
            exit_code: Some(0),
        })
    }
}

#[test]
fn both_input_flows_execute_exact_track_and_reject_changed_missing_or_ambiguous_audio() {
    let d = dir();
    let m = fixture();
    let e = fake_engines();
    let t = Tools {
        yt: "yt-dlp.exe".into(),
        deno: "deno.exe".into(),
    };
    for browser in [false, true] {
        for failure in [
            "ok",
            "missing",
            "changed",
            "different-id",
            "probe-language",
            "ambiguous",
        ] {
            let url = "https://www.youtube.com/shorts/92MjLwVNc3o";
            let input = if browser {
                let mut c = crate::companion::shared::tests::candidate();
                c.media_type = "page".into();
                c.media_url.clear();
                c.frame_url = url.into();
                c.extractor_page_url = Some(url.into());
                c.context.referer = None;
                MediaInput::Browser(c)
            } else {
                MediaInput::Page(url.into())
            };
            let inspected = Inspected {
                id: 1,
                input,
                media: m.clone(),
            };
            let mut s = settings();
            s.mode = "audio".into();
            s.format = "m4a".into();
            s.audio_track = m.default_audio_track.clone();
            s.audio_source = "140-20".into();
            let p = plan::build(&m, &s, &e).unwrap();
            let runner = TrackRunner {
                failure,
                unmarked: false,
                selectors: Mutex::new(vec![]),
            };
            let control = Control::default();
            let name = format!("{browser}-{failure}");
            let result = execute(
                &t,
                &e,
                &inspected,
                &s,
                &p,
                d.path(),
                &name,
                &control,
                &runner,
                Arc::new(|_, _, _| {}),
            );
            assert_eq!(
                result.is_ok(),
                failure == "ok",
                "{browser} {failure}: {result:?}"
            );
            assert_eq!(
                d.path().join(format!("{name}.m4a")).exists(),
                failure == "ok"
            );
            assert_eq!(
                runner.selectors.lock().unwrap().len(),
                1,
                "No retry/substitution for a changed selected track"
            );
            control.cleanup();
        }
    }
}

#[test]
fn exact_youtube_item_with_conflicting_lone_track_tags_is_published_without_a_language_claim() {
    let url = "https://www.youtube.com/shorts/J6OIGfzgK_I";
    let e = fake_engines();
    let t = Tools { yt: "yt-dlp.exe".into(), deno: "deno.exe".into() };
    let dir = dir();
    for (case, another_track, expected_success) in [
        ("ok", false, true),
        ("different-item", false, false),
        ("ambiguous", false, false),
        ("mislabelled-output", false, false),
        ("other-language-track", true, false),
    ] {
        let mut hls = audio_format("233", Some("ar"), "Default", -1.0, 64);
        hls["protocol"] = json!("m3u8_native");
        hls["language_preference"] = Value::Null;
        let mut formats = vec![hls, audio_format("140", Some("ar"), "medium", -1.0, 129)];
        if another_track {
            formats.push(audio_format("141", Some("en"), "English", -1.0, 160));
        }
        let doc = json!({"id":"J6OIGfzgK_I","title":"Riverside fixture","extractor_key":"Youtube","duration":4,"formats":formats});
        let media = metadata::parse(&serde_json::to_vec(&doc).unwrap(), url).unwrap();
        let selected = media.formats.iter().find(|f| f.id == "140").unwrap();
        let mut s = settings();
        s.mode = "audio".into();
        s.format = "m4a".into();
        s.audio_source = "140".into();
        s.audio_track = selected.audio_track.clone();
        let p = plan::build(&media, &s, &e).unwrap();
        let inspected = Inspected { id: 1, input: MediaInput::Page(url.into()), media };
        let runner = TrackRunner { failure: case, unmarked: true, selectors: Mutex::new(vec![]) };
        let control = Control::default();
        let result = execute(&t, &e, &inspected, &s, &p, dir.path(), case, &control, &runner, Arc::new(|_, _, _| {}));
        assert_eq!(result.is_ok(), expected_success, "{case}: {result:?}");
        assert_eq!(dir.path().join(format!("{case}.m4a")).exists(), expected_success);
        assert_eq!(runner.selectors.lock().unwrap().len(), 1);
        control.cleanup();
    }
}

struct LocalTrackDownloads {
    combined: PathBuf,
    original: PathBuf,
}
impl Runner for LocalTrackDownloads {
    fn run(
        &self,
        exe: &Path,
        args: &[String],
        control: &Control,
        timeout: Option<Duration>,
        mut handler: Option<LineHandler>,
    ) -> Result<crate::process::Captured> {
        if !exe.to_string_lossy().contains("yt-dlp") {
            return NativeRunner.run(exe, args, control, timeout, handler);
        }
        let selector = &args[args.iter().position(|s| s == "--format").unwrap() + 1];
        let original = selector.contains("format_id='english'");
        let output = Path::new(&args[args.iter().position(|s| s == "--output").unwrap() + 1]);
        fs::copy(
            if original {
                &self.original
            } else {
                &self.combined
            },
            output,
        )
        .unwrap();
        let mut record = audio_format(
            if original { "english" } else { "combined" },
            Some(if original { "en-US" } else { "ta" }),
            if original {
                "English original"
            } else {
                "Tamil dubbed"
            },
            if original { 10.0 } else { -1.0 },
            128,
        );
        record["filepath"] = json!(output);
        handler.as_mut().unwrap()(&format!("CCG_DONE:{record}"));
        Ok(crate::process::Captured {
            stdout: vec![],
            stderr: String::new(),
            success: true,
            exit_code: Some(0),
        })
    }
}

#[test]
fn real_merge_retains_selected_audio_signal_and_language_in_both_flows() {
    let d = dir();
    let e = engines();
    let combined = d.path().join("tamil-tone.mp4");
    let original = d.path().join("original-tone.m4a");
    generate(
        &e,
        &combined,
        &[
            "-f",
            "lavfi",
            "-i",
            "testsrc2=size=128x72:rate=25:duration=1",
            "-f",
            "lavfi",
            "-i",
            "sine=frequency=440:sample_rate=48000:duration=1",
            "-c:v",
            "libx264",
            "-c:a",
            "aac",
            "-ac",
            "2",
            "-metadata:s:a:0",
            "language=tam",
        ],
    );
    generate(
        &e,
        &original,
        &[
            "-f",
            "lavfi",
            "-i",
            "sine=frequency=880:sample_rate=48000:duration=1",
            "-c:a",
            "aac",
            "-ac",
            "2",
            "-metadata:s:a:0",
            "language=eng",
        ],
    );
    let mut video = audio_format("combined", Some("ta"), "Tamil dubbed", -1.0, 1000);
    video["vcodec"] = json!("h264");
    video["height"] = json!(72);
    video["width"] = json!(128);
    video["fps"] = json!(25);
    let m = sample(
        json!([
            video,
            audio_format("english", Some("en-US"), "English original", 10.0, 128)
        ]),
        "Youtube",
    );
    let runner = LocalTrackDownloads { combined, original };
    let tools = Tools {
        yt: "yt-dlp.exe".into(),
        deno: "deno.exe".into(),
    };
    for browser in [false, true] {
        let input = if browser {
            let mut c = crate::companion::shared::tests::candidate();
            c.context.referer = None;
            MediaInput::Browser(c)
        } else {
            MediaInput::Page("https://example.test/fixture".into())
        };
        let inspected = Inspected {
            id: 1,
            input,
            media: m.clone(),
        };
        let s = settings();
        let p = plan::build(&m, &s, &e).unwrap();
        assert_eq!(p.audio_source.as_deref(), Some("english"));
        assert!(p.merge);
        let output = execute(
            &tools,
            &e,
            &inspected,
            &s,
            &p,
            d.path(),
            &format!("selected-{browser}"),
            &Control::default(),
            &runner,
            Arc::new(|_, _, _| {}),
        )
        .unwrap();
        let doc = probe(&output, &e, &NativeRunner, &Control::default()).unwrap();
        assert_eq!(stream(&doc, "audio").unwrap()["tags"]["language"], "eng");
        let args = [
            "-v",
            "error",
            "-i",
            output.to_str().unwrap(),
            "-vn",
            "-ac",
            "1",
            "-ar",
            "8000",
            "-t",
            "0.2",
            "-f",
            "s16le",
            "pipe:1",
        ]
        .map(str::to_owned);
        let pcm = NativeRunner
            .run(
                &e.ffmpeg,
                &args,
                &Control::default(),
                Some(Duration::from_secs(10)),
                None,
            )
            .unwrap();
        assert!(pcm.success);
        let samples: Vec<_> = pcm
            .stdout
            .chunks_exact(2)
            .skip(400)
            .map(|b| i16::from_le_bytes([b[0], b[1]]))
            .collect();
        assert!(samples.len() > 800);
        let crossings = samples
            .windows(2)
            .filter(|p| (p[0] < 0 && p[1] >= 0) || (p[0] >= 0 && p[1] < 0))
            .count();
        let hz = crossings as f64 * 8000.0 / (2.0 * samples.len() as f64);
        assert!(
            (820.0..940.0).contains(&hz),
            "Expected the selected 880 Hz fixture, not embedded 440 Hz audio: {hz}"
        );
    }
}
