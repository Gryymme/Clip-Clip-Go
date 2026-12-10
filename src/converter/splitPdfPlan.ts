export type SplitMode = 'everyPage' | 'pageRanges';
export type PageRange = {first: number; last: number};
export type SplitRequest = {mode: SplitMode; ranges: PageRange[]; outputCount: number};

export const maxRangeLength = 8192;

export function splitPlan(mode: SplitMode, ranges: string, pages: number):
  {count: number; first: PageRange; ranges: PageRange[]} | {error: string} {
  if (!Number.isInteger(pages) || pages < 1 || pages > 500) return {error: 'The PDF must contain 1–500 pages.'};
  if (mode === 'everyPage') return {count: pages, first: {first: 1, last: 1}, ranges: []};
  if (ranges.length > maxRangeLength) return {error: 'The page range list is too long.'};
  if (!ranges.trim()) return {error: 'Enter at least one page number or range.'};
  const entries = ranges.split(',');
  if (entries.length > 500) return {error: 'Enter up to 500 page ranges.'};
  const parsed: PageRange[] = [];
  for (const [index, entry] of entries.entries()) {
    const match = /^([0-9]+)(?:\s*[-–]\s*([0-9]+))?$/.exec(entry.trim());
    const label = `Entry ${index + 1}`;
    if (!match) return {error: `${label} must be a page number or a range such as 1–3.`};
    const first = Number(match[1]);
    const last = Number(match[2] ?? match[1]);
    if (first < 1 || first > pages || last < 1 || last > pages) return {error: `${label} must use page numbers from 1 to ${pages}.`};
    if (first > last) return {error: `${label} starts after it ends.`};
    parsed.push({first, last});
  }
  return {count: parsed.length, first: parsed[0], ranges: parsed};
}

export function splitFilename(name: string, {first, last}: PageRange) {
  const stem = Array.from(name.replace(/\.pdf$/i, '')).slice(0, 100).join('').trimEnd() || 'document';
  return `${stem}-${first === last ? `page-${first}` : `pages-${first}-${last}`}.pdf`;
}
