use super::{err, library, load, MAX_PAGES, MAX_PDF, SERIAL};
use crate::{
    conversion::stage_output,
    engine::OutputFormat,
    history::{checked_file, PublishedFile},
    process::{Control, Result},
};
use pdfium_render::prelude::*;
use serde::Deserialize;
use std::{
    fs::{File, OpenOptions},
    io::Write,
    path::{Path, PathBuf},
};

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) enum SplitMode {
    EveryPage,
    PageRanges,
}

#[derive(Clone, Copy, Deserialize)]
#[serde(deny_unknown_fields)]
pub(crate) struct PageRange {
    first: u16,
    last: u16,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(crate) struct SplitSettings {
    mode: SplitMode,
    ranges: Vec<PageRange>,
    pub output_count: u16,
}

impl SplitSettings {
    fn plan(&self, pages: u16) -> Result<Vec<PageRange>> {
        let ranges = match self.mode {
            SplitMode::EveryPage => (1..=pages)
                .map(|page| PageRange {
                    first: page,
                    last: page,
                })
                .collect(),
            SplitMode::PageRanges => self.ranges.clone(),
        };
        if ranges.len() != usize::from(self.output_count) {
            return Err(
                "The PDF page count changed. Select the PDF again before splitting.".into(),
            );
        }
        if ranges.is_empty() || ranges.len() > usize::from(MAX_PAGES) {
            return Err("Choose between 1 and 500 PDF outputs.".into());
        }
        for (index, range) in ranges.iter().enumerate() {
            if range.first == 0 || range.first > pages || range.last == 0 || range.last > pages {
                return Err(format!("Entry {} must use page numbers from 1 to {pages}. Select the PDF again if it changed.", index + 1));
            }
            if range.first > range.last {
                return Err(format!("Entry {} starts after it ends.", index + 1));
            }
        }
        Ok(ranges)
    }
}

pub(crate) struct SplitOutput {
    pub path: PathBuf,
    pub receipts: Vec<PublishedFile>,
}

pub(crate) fn inspect_pages(input: &Path, control: &Control) -> Result<u16> {
    let _lock = SERIAL.lock().unwrap();
    control.check()?;
    let source = load(library()?, input)?;
    control.check()?;
    Ok(source.pages().len() as u16)
}

fn source_stem(input: &Path) -> String {
    let stem: String = input
        .file_stem()
        .unwrap_or_default()
        .to_string_lossy()
        .chars()
        .take(100)
        .collect();
    let stem = stem.trim_end();
    if stem.is_empty() {
        "document".into()
    } else {
        stem.to_owned()
    }
}

pub(crate) fn folder_name(input: &Path) -> String {
    format!("{}-split", source_stem(input))
}

fn output_filename(stem: &str, position: usize, PageRange { first, last }: PageRange) -> String {
    if first == last {
        format!("{stem}-{position:03}-page-{first}.pdf")
    } else {
        format!("{stem}-{position:03}-pages-{first}-{last}.pdf")
    }
}

fn page_geometry(page: &PdfPage<'_>) -> Result<(f32, f32, PdfPageRenderRotation)> {
    let (width, height) = (page.width().value, page.height().value);
    if !width.is_finite() || !height.is_finite() || width <= 0.0 || height <= 0.0 {
        return Err("The PDF has a page with invalid dimensions.".into());
    }
    Ok((width, height, page.rotation().map_err(err)?))
}

fn write_range(
    pdf: &Pdfium,
    source: &PdfDocument<'_>,
    range: PageRange,
    mut file: File,
    staged_path: &Path,
    control: &Control,
) -> Result<u64> {
    control.check()?;
    let start = i32::from(range.first) - 1;
    let end = i32::from(range.last) - 1;
    let mut output = pdf.create_new_pdf().map_err(err)?;
    output
        .pages_mut()
        .copy_page_range_from_document(source, start..=end, 0)
        .map_err(err)?;
    control.check()?;
    output.save_to_writer(&mut file).map_err(err)?;
    file.flush().map_err(err)?;
    file.sync_all().map_err(err)?;
    let len = file.metadata().map_err(err)?.len();
    drop(file);
    drop(output);
    control.check()?;
    if len == 0 || len > MAX_PDF {
        return Err("A split PDF output is empty or exceeds 128 MiB.".into());
    }
    let verified = load(pdf, staged_path)?;
    if verified.pages().len() != end - start + 1 {
        return Err("A split PDF has the wrong page count. No output was published.".into());
    }
    for (position, index) in (start..=end).enumerate() {
        control.check()?;
        let original = source.pages().get(index).map_err(err)?;
        let copied = verified.pages().get(position as i32).map_err(err)?;
        let (width, height, rotation) = page_geometry(&original)?;
        let (copied_width, copied_height, copied_rotation) = page_geometry(&copied)?;
        if (width - copied_width).abs() > 0.01
            || (height - copied_height).abs() > 0.01
            || rotation != copied_rotation
        {
            return Err(
                "A split PDF changed page dimensions or rotation. No output was published.".into(),
            );
        }
    }
    Ok(len)
}

pub(crate) fn split_pdfs(
    input: &Path,
    chosen: &Path,
    settings: &SplitSettings,
    control: &Control,
    progress: &mut dyn FnMut(u16, u16),
    publishing: &mut dyn FnMut(),
) -> Result<SplitOutput> {
    let _lock = SERIAL.lock().unwrap();
    control.check()?;
    let pdf = library()?;
    let source = load(pdf, input)?;
    let ranges = settings.plan(source.pages().len() as u16)?;
    let count = ranges.len() as u16;
    progress(0, count);

    if let [range] = ranges.as_slice() {
        let mut staged = stage_output(input, chosen, OutputFormat::Pdf, control)?;
        let file = staged.file.take().ok_or("Missing PDF staging handle.")?;
        write_range(pdf, &source, *range, file, &staged.path, control)?;
        progress(1, 1);
        publishing();
        let receipt = checked_file(&staged.path).ok();
        let output = staged.publish()?;
        let receipts = receipt
            .into_iter()
            .map(|mut file| {
                file.path = output.to_string_lossy().into_owned();
                file
            })
            .collect();
        return Ok(SplitOutput {
            path: output,
            receipts,
        });
    }

    let folder = chosen
        .parent()
        .ok_or("Choose an output folder.")?
        .canonicalize()
        .map_err(err)?;
    let destination = folder.join(folder_name(input));
    if destination != chosen {
        return Err("The destination folder changed. Choose it again.".into());
    }
    super::check_new_output_directory(&destination)?;
    let staged = tempfile::Builder::new()
        .prefix(".clip-clip-go-split-")
        .tempdir_in(&folder)
        .map_err(|_| {
            "Cannot create temporary output in the chosen folder. Check folder permissions."
        })?;
    let stem = source_stem(input);
    let mut written = 0;
    let mut receipts = Vec::with_capacity(ranges.len());
    for (index, range) in ranges.into_iter().enumerate() {
        control.check()?;
        let name = output_filename(&stem, index + 1, range);
        let path = staged.path().join(&name);
        let file = OpenOptions::new()
            .create_new(true)
            .write(true)
            .open(&path)
            .map_err(err)?;
        written += write_range(pdf, &source, range, file, &path, control)?;
        if written > 512 * 1024 * 1024 {
            return Err("The split PDFs exceed the 512 MiB combined output limit.".into());
        }
        if let Ok(mut receipt) = checked_file(&path) {
            receipt.path = destination.join(name).to_string_lossy().into_owned();
            receipts.push(receipt);
        }
        progress(index as u16 + 1, count);
    }
    publishing();
    let _publication = control.publication.lock().unwrap();
    control.check()?;
    // Same-volume directory rename is the only commit point for the entire split.
    super::publish_directory(staged.path(), &destination)?;
    if receipts.len() != usize::from(count) {
        receipts.clear();
    }
    Ok(SplitOutput {
        path: destination,
        receipts,
    })
}
