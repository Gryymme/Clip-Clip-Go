#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod bundled;
mod appearance;
mod companion;
mod conversion;
mod downloader;
mod engine;
#[path = "../engine_integrity.rs"]
mod engine_integrity;
mod gif;
mod history;
mod history_shell;
mod history_cache;
mod images;
mod media;
mod pdf;
mod preview;
mod process;
mod process_tree;
mod session;
mod sign_pdf;
use sign_pdf::signatures;
mod startup_position;
mod text;

fn main() {
    use std::ffi::OsStr;
    let mut args = std::env::args_os().skip(1);
    let command = args.next();
    if command.as_deref() == Some(OsStr::new("--installer-remove-bridge")) {
        let version = args.next();
        std::process::exit(companion::installer_remove_bridge(
            version.as_deref().and_then(OsStr::to_str),
        ));
    }
    let mut builder = tauri::Builder::default();
    let launch = if command.as_deref() == Some(OsStr::new("--convert")) {
        // Signal the initial page before rendering. The path stays native until claimed.
        builder = builder
            .append_invoke_initialization_script("window.__CLIPCLIPGO_CONVERTER_LAUNCH__ = true;");
        Some(media::parse_launch_path(args))
    } else {
        None
    };
    builder
        .manage(media::ConverterLaunch::new(launch))
        .manage(appearance::Appearance::default())
        .manage(history::Runtime::default())
        .manage(session::Session::default())
        .manage(sign_pdf::Runtime::default())
        .manage(conversion::Runtime::default())
        .manage(downloader::Runtime::default())
        .manage(companion::Runtime::default())
        .setup(|app| {
            use tauri::Manager;
            if let Some(window) = app.get_webview_window("main") {
                appearance::round(&window)?;
                startup_position::center(&window)?;
            }
            let runtime = app.state::<companion::Runtime>();
            if let Err(e) = runtime.start(app.handle().clone()) {
                runtime.record_start_error(e);
            }
            Ok(())
        })
        .plugin(tauri_plugin_dialog::init())
        .on_window_event(|window, event| {
            sign_pdf::window_event(window, event);
            if window.label() != "main" {
                return;
            }
            session::close_requested(window, event);
            if matches!(event, tauri::WindowEvent::Focused(_)) {
                appearance::refresh_frame(window);
            }
            if let tauri::WindowEvent::DragDrop(tauri::DragDropEvent::Drop { paths, .. }) = event {
                use tauri::Manager;
                let state = window.state::<conversion::Runtime>();
                *state.drops.lock().unwrap() = if paths.len() <= 100 {
                    paths.clone()
                } else {
                    Vec::new()
                };
            }
        })
        .invoke_handler(tauri::generate_handler![
            appearance::set_appearance,
            conversion::choose_queue_destination,
            downloader::prepare_download,
            downloader::discard_download,
            history::history_change,
            history::history_open,
            history::history_thumbnail,
            history_cache::history_thumbnail_cache,
            history::history_delete,
            history::history_removal_paths,
            history::queue_removal_paths,
            history::queue_delete_output,
            session::history_flush_done,
            session::queue_counts,
            session::confirm_queue_close,
            session::open_queue_output,
            session::queue_destination_folder,
            downloader::inspect_download,
            downloader::inspect_browser_download,
            companion::companion_status,
            companion::dismiss_browser_source,
            companion::setup_browser_companion,
            companion::connect_browser_companion,
            companion::browser_companion_action,
            companion::remove_browser_bridge,
            downloader::download_status,
            downloader::cancel_download,
            downloader::download_capabilities,
            downloader::plan_download,
            downloader::choose_download_folder,
            downloader::start_download,
            media::select_media_file,
            media::take_converter_launch,
            conversion::configure_engines,
            conversion::probe_media,
            conversion::probe_image,
            conversion::probe_pdf,
            media::select_images,
            media::select_pdfs,
            conversion::start_merge_pdf,
            conversion::probe_split_pdf,
            conversion::choose_split_folder,
            conversion::start_split_pdf,
            sign_pdf::probe_sign_pdf,
            sign_pdf::open_sign_pdf,
            sign_pdf::sign_pdf_document,
            signatures::pick_signature_image,
            signatures::read_dropped_signature_image,
            signatures::list_saved_signatures,
            signatures::use_saved_signature,
            signatures::delete_saved_signature,
            signatures::rename_saved_signature,
            signatures::adjust_signature_image,
            signatures::create_signature_asset,
            signatures::preview_signature_asset,
            signatures::release_signature_resource,
            sign_pdf::sign_pdf_font,
            sign_pdf::render_sign_pdf_page,
            sign_pdf::stage_sign_pdf_draft,
            sign_pdf::sign_pdf_state,
            sign_pdf::clear_sign_pdf_draft,
            sign_pdf::close_sign_pdf,
            sign_pdf::prepare_sign_pdf_export,
            sign_pdf::run_sign_pdf_save,
            sign_pdf::cancel_sign_pdf_save,
            media::claim_drop,
            conversion::start_images_pdf,
            conversion::start_conversion,
            conversion::get_conversion_status,
            conversion::cancel_conversion,
            preview::generate_preview,
            preview::cancel_preview
        ])
        .build(tauri::generate_context!())
        .expect("error while building Clip-Clip-Go")
        .run(|app, event| {
            if matches!(
                event,
                tauri::RunEvent::ExitRequested { .. } | tauri::RunEvent::Exit
            ) {
                use tauri::Manager;
                app.state::<conversion::Runtime>().core.shutdown();
                app.state::<conversion::Runtime>().previews.cancel_all();
                app.state::<downloader::Runtime>().shutdown();
                app.state::<companion::Runtime>().stop();
            }
        });
}
