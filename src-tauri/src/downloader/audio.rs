//! Logical audio tracks are chosen before encoding quality. No locale/title inference.
use super::metadata::{Format, Media};
use crate::process::Result;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use sha2::{Digest, Sha256};

pub const FIELDS: &str = "language,language_preference,format_note,preference,source_preference,quality,audio_track_id,audio_track";
#[derive(Clone, Debug, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Details {
    pub language: Option<String>,
    pub name: Option<String>,
    pub source_id: Option<String>,
    pub original: bool,
    pub is_default: bool,
    pub descriptive: bool,
    pub dubbed: bool,
    pub preference: Option<f64>,
    pub language_preference: Option<f64>,
    pub source_preference: Option<f64>,
    pub quality: Option<f64>,
    pub rank: usize,
    pub named_identity: bool,
}
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Track {
    pub id: String,
    pub language: Option<String>,
    pub name: Option<String>,
    pub original: bool,
    pub is_default: bool,
    pub descriptive: bool,
    pub dubbed: bool,
}
fn text(value: Option<&str>) -> Option<String> {
    value
        .filter(|s| !s.contains("://") && !s.is_empty() && s.len() <= 1024)
        .map(|s| {
            s.chars()
                .filter(|c| !c.is_control())
                .take(160)
                .collect::<String>()
                .trim()
                .to_owned()
        })
        .filter(|s| !s.is_empty())
}
fn numeric(value: &Value) -> Option<f64> {
    value.as_f64().filter(|n| n.is_finite())
}
fn word(note: &str, word: &str) -> bool {
    note.split(|c: char| !c.is_alphanumeric())
        .any(|part| part == word)
}
fn named_role(note: &str) -> bool {
    [
        "commentary",
        "commentaire",
        "commentario",
        "director",
        "narration",
    ]
    .iter()
    .any(|role| word(note, role))
}
pub fn details(f: &Value, youtube: bool, rank: usize) -> Details {
    let language = text(f["language"].as_str())
        .filter(|s| s.len() <= 64 && s.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-'));
    let note = text(f["format_note"].as_str()).unwrap_or_default();
    let lower = note.to_lowercase();
    let preference = numeric(&f["language_preference"]);
    let descriptive = language.as_deref().is_some_and(|s| s.ends_with("-desc"))
        || word(&lower, "descriptive")
        || lower.contains("audio description");
    // YouTube's pinned extractor assigns 10 to original, 5 to default, -10 to AD.
    // These numbers are NOT original-language evidence for other extractors.
    let original = !descriptive
        && !named_role(&lower)
        && (word(&lower, "original") || youtube && preference == Some(10.0));
    let is_default = word(&lower, "default") || youtube && preference == Some(5.0);
    let dubbed = word(&lower, "dubbed") || word(&lower, "dub");
    let mut name = note.split(',').next().unwrap_or("").trim().to_owned();
    for marker in [
        "(original)",
        "(default)",
        " - original",
        " - dubbed-auto",
        " - dubbed",
        " original",
        " descriptive",
        " audio description",
    ] {
        name = name.replace(marker, "");
    }
    if [
        "",
        "low",
        "medium",
        "high",
        "ultralow",
        "audio only",
        "default",
        "original",
    ]
    .contains(&name.to_lowercase().trim())
        || name
            .split_whitespace()
            .all(|w| w.ends_with('p') || w.ends_with("kbps"))
    {
        name.clear();
    }
    Details {
        language,
        name: text(Some(&name)),
        source_id: f["audio_track_id"]
            .as_str()
            .or(f["audio_track"]["id"].as_str())
            .filter(|s| {
                !s.is_empty()
                    && s.len() <= 256
                    && !s.contains("://")
                    && !s.chars().any(char::is_control)
            })
            .map(str::to_owned),
        original,
        is_default,
        descriptive,
        dubbed,
        preference: numeric(&f["preference"]),
        language_preference: preference,
        source_preference: numeric(&f["source_preference"]),
        quality: numeric(&f["quality"]),
        rank,
        named_identity: false,
    }
}
fn identity(details: &Details, youtube: bool) -> String {
    // YouTube emits translated HLS names and English DASH names for the same language.
    // Its ordinary/AD tracks must still remain distinct. Generic named tracks retain names.
    serde_json::to_string(&(
        &details.source_id,
        details.language.as_ref().map(|s| s.to_ascii_lowercase()),
        if youtube && details.language.is_some() && !details.named_identity
            || details.source_id.is_some()
        {
            None
        } else {
            details.name.as_ref().map(|s| s.to_lowercase())
        },
        details.descriptive,
    ))
    .unwrap()
}
pub fn group(media: &mut Media) {
    media.audio_tracks.clear();
    for f in &mut media.formats {
        f.audio_track = None;
    }
    let youtube = media.source.eq_ignore_ascii_case("youtube");
    let known_audio = media.formats.iter().any(|f| f.audio);
    // Distinct names within one encoding family prove that language alone is
    // ambiguous (e.g. English main mix vs English commentary). Preserve names then.
    let mut names = std::collections::HashMap::<
        _,
        std::collections::HashMap<_, std::collections::HashSet<_>>,
    >::new();
    for f in &media.formats {
        if let (Some(language), Some(name)) = (&f.audio_details.language, &f.audio_details.name) {
            if f.audio && f.audio_details.source_id.is_none() {
                names
                    .entry((language.to_lowercase(), f.audio_details.descriptive))
                    .or_default()
                    .entry(f.acodec.clone())
                    .or_default()
                    .insert(name.to_lowercase());
            }
        }
    }
    let ambiguous: std::collections::HashSet<_> = names
        .into_iter()
        .filter(|(_, families)| families.values().any(|names| names.len() > 1))
        .map(|(key, _)| key)
        .collect();
    for f in &mut media.formats {
        if !f.audio && (!f.uncertain || known_audio) {
            continue;
        }
        f.audio_details.named_identity = f
            .audio_details
            .name
            .as_ref()
            .is_some_and(|name| named_role(&name.to_lowercase()))
            || f.audio_details.language.as_ref().is_some_and(|language| {
                ambiguous.contains(&(language.to_lowercase(), f.audio_details.descriptive))
            });
        let digest = Sha256::digest(identity(&f.audio_details, youtube).as_bytes());
        let id = format!(
            "track-{}",
            digest[..16]
                .iter()
                .map(|b| format!("{b:02x}"))
                .collect::<String>()
        );
        f.audio_track = Some(id.clone());
        if let Some(track) = media.audio_tracks.iter_mut().find(|t| t.id == id) {
            track.original |= f.audio_details.original;
            track.is_default |= f.audio_details.is_default;
            track.dubbed |= f.audio_details.dubbed;
        } else {
            let d = &f.audio_details;
            media.audio_tracks.push(Track {
                id,
                language: d.language.clone(),
                name: d.name.clone(),
                original: d.original,
                is_default: d.is_default,
                descriptive: d.descriptive,
                dubbed: d.dubbed,
            });
        }
    }
    // Conflicting original/dub metadata for one language is not enough to merge tracks.
    // Split those rare cases conservatively by named format; do not guess a shared identity.
    let conflicts: Vec<_> = media
        .audio_tracks
        .iter()
        .filter(|t| t.original && t.dubbed)
        .map(|t| t.id.clone())
        .collect();
    for id in conflicts {
        media.audio_tracks.retain(|t| t.id != id);
        for f in media
            .formats
            .iter_mut()
            .filter(|f| f.audio_track.as_ref() == Some(&id))
        {
            let key = format!("{id}-{}", f.id);
            f.audio_track = Some(key.clone());
            let d = &f.audio_details;
            media.audio_tracks.push(Track {
                id: key,
                language: d.language.clone(),
                name: d.name.clone(),
                original: d.original,
                is_default: d.is_default,
                descriptive: d.descriptive,
                dubbed: d.dubbed,
            });
        }
    }
    media.default_audio_track = select(media, None, None).ok().map(|t| t.id.clone());
}

// No current extension field supplies this evidence. Kept separate from untrusted
// candidate URLs/request observations: a hint must name this exact item AND track.
pub struct BrowserSelection<'a> {
    pub extractor: &'a str,
    pub item: &'a str,
    pub track: &'a str,
}
pub fn select<'a>(
    media: &'a Media,
    explicit: Option<&str>,
    browser: Option<&BrowserSelection<'_>>,
) -> Result<&'a Track> {
    if let Some(id) = explicit {
        return media
            .audio_tracks
            .iter()
            .find(|t| t.id == id)
            .ok_or_else(|| {
                "The selected audio track is unavailable. Inspect the link and select it again."
                    .into()
            });
    }
    if let Some(hint) =
        browser.filter(|h| media.item_id.as_deref() == Some(h.item) && media.source == h.extractor)
    {
        if let Some(track) = media.audio_tracks.iter().find(|t| t.id == hint.track) {
            return Ok(track);
        }
    }
    let rank = |track: &&Track| {
        media
            .formats
            .iter()
            .filter(|f| f.audio_track.as_ref() == Some(&track.id))
            .map(|f| {
                let d = &f.audio_details;
                (
                    d.preference.unwrap_or(-1.0),
                    d.language_preference.unwrap_or(-1.0),
                    d.source_preference.unwrap_or(-1.0),
                    d.rank,
                )
            })
            .max_by(|a, b| a.partial_cmp(b).unwrap_or(std::cmp::Ordering::Equal))
            .unwrap_or((-1.0, -1.0, -1.0, 0))
    };
    let original = media
        .audio_tracks
        .iter()
        .any(|t| t.original && !t.descriptive);
    media
        .audio_tracks
        .iter()
        .filter(|t| !original || t.original && !t.descriptive)
        .max_by(|a, b| {
            (a.is_default, !a.descriptive)
                .cmp(&(b.is_default, !b.descriptive))
                .then_with(|| {
                    rank(a)
                        .partial_cmp(&rank(b))
                        .unwrap_or(std::cmp::Ordering::Equal)
                })
                .then_with(|| a.id.cmp(&b.id))
        })
        .ok_or_else(|| "This source has no reported audio track.".into())
}
impl Track {
    pub fn summary(&self) -> String {
        let mut parts = vec![self
            .language
            .clone()
            .unwrap_or_else(|| "Unknown language".into())];
        if let Some(name) = &self.name {
            parts.push(name.clone());
        }
        if self.original {
            parts.push("Original".into());
        } else if self.is_default {
            parts.push("Default".into());
        }
        if self.descriptive {
            parts.push("Audio description".into());
        }
        if self.dubbed {
            parts.push("Dub".into());
        }
        parts.join(" · ")
    }
}
pub fn validate_refresh(expected: &Format, value: &Value, media: &Media) -> Result<()> {
    let mut fresh = details(value, media.source.eq_ignore_ascii_case("youtube"), 0);
    let d = &expected.audio_details;
    fresh.named_identity = d.named_identity;
    if identity(d, media.source.eq_ignore_ascii_case("youtube"))
        != identity(&fresh, media.source.eq_ignore_ascii_case("youtube"))
        || d.original && !fresh.original
        || d.dubbed && !fresh.dubbed
        || media
            .audio_tracks
            .iter()
            .find(|t| Some(&t.id) == expected.audio_track.as_ref())
            .is_some_and(|t| t.original && fresh.dubbed || t.dubbed && fresh.original)
    {
        return Err("The selected audio track changed or cannot be identified after refresh. Inspect the link and select it again; no output was published.".into());
    }
    Ok(())
}
fn source_language(doc: &Value) -> Result<Option<&str>> {
    let streams = doc["streams"].as_array().ok_or("Missing source streams")?;
    let audio: Vec<_> = streams
        .iter()
        .filter(|s| s["codec_type"] == "audio")
        .collect();
    if audio.len() != 1 {
        return Err("The selected source has missing or ambiguous embedded audio tracks. Inspect the link and select a separate audio track.".into());
    }
    Ok(audio[0]["tags"]["language"].as_str())
}

fn language_conflicts(expected: &Format, actual: Option<&str>) -> bool {
    matches!((
        expected
            .audio_details
            .language
            .as_deref()
            .and_then(language_tag),
        actual.and_then(language_tag),
    ), (Some(wanted), Some(actual)) if wanted != actual)
}

const WRONG_LANGUAGE: &str = "The downloaded audio language differs from the selected track. No output was published.";

pub fn validate_downloaded_source(expected: &Format, doc: &Value, sole_unmarked_track: bool) -> Result<bool> {
    let conflict = language_conflicts(expected, source_language(doc)?);
    if conflict && !sole_unmarked_track {
        return Err(WRONG_LANGUAGE.into());
    }
    Ok(conflict)
}

pub fn validate_output(expected: &Format, doc: &Value, unverified_language: bool) -> Result<()> {
    let actual = source_language(doc)?;
    if unverified_language && actual.is_some_and(|tag| tag != "und")
        || !unverified_language && language_conflicts(expected, actual)
    {
        return Err(WRONG_LANGUAGE.into());
    }
    Ok(())
}
pub fn language_tag(value: &str) -> Option<&str> {
    match value.split('-').next()?.to_ascii_lowercase().as_str() {
        "en" | "eng" => Some("eng"),
        "ta" | "tam" => Some("tam"),
        "ja" | "jpn" => Some("jpn"),
        "fr" | "fra" | "fre" => Some("fra"),
        "de" | "deu" | "ger" => Some("deu"),
        "es" | "spa" => Some("spa"),
        "ar" | "ara" => Some("ara"),
        "bn" | "ben" => Some("ben"),
        "hi" | "hin" => Some("hin"),
        "id" | "ind" => Some("ind"),
        "it" | "ita" => Some("ita"),
        "ko" | "kor" => Some("kor"),
        "pt" | "por" => Some("por"),
        "ru" | "rus" => Some("rus"),
        "te" | "tel" => Some("tel"),
        "uk" | "ukr" => Some("ukr"),
        "zh" | "zho" | "chi" => Some("zho"),
        "nl" | "nld" | "dut" => Some("nld"),
        "pl" | "pol" => Some("pol"),
        "tr" | "tur" => Some("tur"),
        "vi" | "vie" => Some("vie"),
        "th" | "tha" => Some("tha"),
        _ => None,
    }
}
