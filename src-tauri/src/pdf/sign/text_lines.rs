use super::{signature::Point, Geometry, PageSize};
use crate::process::{Control, Result};
use pdfium_render::prelude::*;
use serde::Serialize;

const MAX_GLYPHS: usize = 24_000;
const MAX_LINES: usize = 512;

#[derive(Clone, Copy, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TextLine {
    pub start: Point,
    pub end: Point,
    pub half_height: f32,
}

struct Glyph {
    baseline: Point,
    direction: Point,
    corners: [Point; 4],
}

struct Run {
    direction: Point,
    normal: Point,
    baseline: f32,
    along: (f32, f32),
    across: (f32, f32),
}

fn dot(a: Point, b: Point) -> f32 {
    a.x * b.x + a.y * b.y
}

fn span(points: &[Point], axis: Point) -> (f32, f32) {
    points
        .iter()
        .map(|&point| dot(point, axis))
        .fold((f32::INFINITY, f32::NEG_INFINITY), |(lo, hi), value| {
            (lo.min(value), hi.max(value))
        })
}

fn display_vector(geometry: &Geometry, x: f32, y: f32) -> Point {
    Point {
        x: x * geometry.right.0 + y * geometry.right.1,
        y: x * geometry.down.0 + y * geometry.down.1,
    }
}

fn display_point(geometry: &Geometry, x: f32, y: f32) -> Point {
    display_vector(geometry, x - geometry.origin.0, y - geometry.origin.1)
}

impl Glyph {
    fn read(glyph: &PdfPageTextChar<'_>, geometry: &Geometry, page: PageSize) -> Option<Self> {
        let (x, y) = glyph.origin().ok()?;
        let matrix = glyph.matrix().ok()?;
        let mut direction = display_vector(geometry, matrix.a(), matrix.b());
        let length = direction.x.hypot(direction.y);
        if !length.is_finite() || length < 0.001 {
            return None;
        }
        let sign = if direction.x < -0.001 || (direction.x.abs() <= 0.001 && direction.y < 0.0) {
            -1.0
        } else {
            1.0
        };
        direction.x *= sign / length;
        direction.y *= sign / length;
        let bounds = glyph
            .loose_bounds()
            .or_else(|_| glyph.tight_bounds())
            .ok()?;
        let corners = [
            (bounds.left(), bounds.bottom()),
            (bounds.left(), bounds.top()),
            (bounds.right(), bounds.bottom()),
            (bounds.right(), bounds.top()),
        ]
        .map(|(x, y)| display_point(geometry, x.value, y.value));
        let baseline = display_point(geometry, x.value, y.value);
        if std::iter::once(&baseline)
            .chain(corners.iter())
            .any(|point| !point.x.is_finite() || !point.y.is_finite())
        {
            return None;
        }
        let (left, right) = span(&corners, Point { x: 1.0, y: 0.0 });
        let (top, bottom) = span(&corners, Point { x: 0.0, y: 1.0 });
        if right <= 0.0 || bottom <= 0.0 || left >= page.width || top >= page.height {
            return None;
        }
        Some(Self {
            baseline,
            direction,
            corners,
        })
    }
}

impl Run {
    fn new(glyph: &Glyph) -> Self {
        let direction = glyph.direction;
        let normal = Point {
            x: -direction.y,
            y: direction.x,
        };
        Self {
            direction,
            normal,
            baseline: dot(glyph.baseline, normal),
            along: span(&glyph.corners, direction),
            across: span(&glyph.corners, normal),
        }
    }

    fn append(&mut self, glyph: &Glyph) -> bool {
        if dot(self.direction, glyph.direction) < 0.996 {
            return false;
        }
        let along = span(&glyph.corners, self.direction);
        let across = span(&glyph.corners, self.normal);
        let height = (self.across.1 - self.across.0)
            .min(across.1 - across.0)
            .max(1.0);
        let offset = (dot(glyph.baseline, self.normal) - self.baseline).abs();
        let gap = (along.0 - self.along.1).max(self.along.0 - along.1);
        if offset > (height * 0.22).max(1.0) || gap > (height * 1.75).max(12.0) {
            return false;
        }
        self.along = (self.along.0.min(along.0), self.along.1.max(along.1));
        self.across = (self.across.0.min(across.0), self.across.1.max(across.1));
        true
    }

    fn finish(self, page: PageSize) -> Option<TextLine> {
        let center = (self.across.0 + self.across.1) / 2.0;
        let offset = Point {
            x: self.normal.x * center,
            y: self.normal.y * center,
        };
        let (mut start, mut end) = self.along;
        for (origin, step, edge) in [
            (offset.x, self.direction.x, page.width),
            (offset.y, self.direction.y, page.height),
        ] {
            if step.abs() <= 1e-6 {
                if !(0.0..=edge).contains(&origin) {
                    return None;
                }
            } else {
                let (a, b) = (-origin / step, (edge - origin) / step);
                start = start.max(a.min(b));
                end = end.min(a.max(b));
            }
        }
        let height = self.across.1 - self.across.0;
        if end - start < 1.0 || !(0.5..=144.0).contains(&height) {
            return None;
        }
        let position = |value: f32| Point {
            x: (offset.x + self.direction.x * value).clamp(0.0, page.width),
            y: (offset.y + self.direction.y * value).clamp(0.0, page.height),
        };
        Some(TextLine {
            start: position(start),
            end: position(end),
            half_height: height / 2.0,
        })
    }
}

pub(super) fn detect(
    page: &PdfPage<'_>,
    size: PageSize,
    geometry: &Geometry,
    control: &Control,
) -> Result<Vec<TextLine>> {
    let Ok(text) = page.text() else {
        return Ok(Vec::new());
    };
    let mut lines = Vec::new();
    let mut current: Option<Run> = None;
    let flush = |current: &mut Option<Run>, lines: &mut Vec<TextLine>| {
        if let Some(line) = current.take().and_then(|run| run.finish(size)) {
            lines.push(line);
        }
    };
    for (index, character) in text.chars().iter().take(MAX_GLYPHS).enumerate() {
        if index % 128 == 0 {
            control.check()?;
        }
        if lines.len() >= MAX_LINES {
            break;
        }
        match character.unicode_char() {
            Some('\n' | '\r') => flush(&mut current, &mut lines),
            Some(value) if !value.is_control() && !value.is_whitespace() => {
                if let Some(glyph) = Glyph::read(&character, geometry, size) {
                    if !current.as_mut().is_some_and(|run| run.append(&glyph)) {
                        flush(&mut current, &mut lines);
                        current = Some(Run::new(&glyph));
                    }
                }
            }
            _ => {}
        }
    }
    if lines.len() < MAX_LINES {
        flush(&mut current, &mut lines);
    }
    Ok(lines)
}
