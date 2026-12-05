use super::{signature::Point, DocumentInfo};
use crate::process::Result;
use serde::{Deserialize, Serialize};

const MAX_STROKES: usize = 200;
const MAX_STROKE_POINTS: usize = 4096;
const MAX_POINTS: usize = 60_000;
pub(super) const HIGHLIGHTER_ALPHA: f32 = 0.32;

#[derive(Clone, Copy, PartialEq, Eq, Deserialize, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Brush {
    Pen,
    Marker,
    Highlighter,
}

impl Brush {
    fn thickness(self) -> std::ops::RangeInclusive<f32> {
        match self {
            Self::Pen => 0.5..=4.0,
            Self::Marker => 2.0..=12.0,
            Self::Highlighter => 5.0..=28.0,
        }
    }
}

#[derive(Clone, Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
pub struct PageStroke {
    pub page: u16,
    pub brush: Brush,
    pub color: [u8; 3],
    pub thickness: f32,
    pub points: Vec<Point>,
    // Indices of the first point in each additional subpath.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub breaks: Vec<u16>,
}

pub fn validate(strokes: &[PageStroke], info: &DocumentInfo) -> Result<()> {
    if strokes.len() > MAX_STROKES
        || strokes
            .iter()
            .map(|stroke| stroke.points.len())
            .sum::<usize>()
            > MAX_POINTS
    {
        return Err(
            "This draft exceeds the drawing limit. Undo a stroke before adding more.".into(),
        );
    }
    for stroke in strokes {
        let page = info
            .pages
            .get(usize::from(stroke.page))
            .ok_or("A stroke has an invalid page.")?;
        let starts_on_page = stroke.points.first().is_some_and(|point| {
            (0.0..=page.width).contains(&point.x) && (0.0..=page.height).contains(&point.y)
        });
        let mut previous = 0;
        let valid_breaks = (stroke.breaks.is_empty() || stroke.brush == Brush::Highlighter)
            && stroke.breaks.iter().copied().map(usize::from).all(|index| {
                let valid = index >= previous + 2 && index + 2 <= stroke.points.len();
                previous = index;
                valid
            });
        if !starts_on_page
            || !valid_breaks
            || !stroke.brush.thickness().contains(&stroke.thickness)
            || !(1..=MAX_STROKE_POINTS).contains(&stroke.points.len())
            || stroke.points.iter().any(|p| {
                !(-page.width..=2.0 * page.width).contains(&p.x)
                    || !(-page.height..=2.0 * page.height).contains(&p.y)
            })
        {
            return Err("A drawing stroke has invalid thickness or coordinates.".into());
        }
    }
    Ok(())
}
