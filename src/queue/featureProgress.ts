import type {Entry} from './scheduler.ts';

const clampPercent = (value: number) => Math.min(99, Math.max(0, value));

export function progressReading(entry: Entry) {
  const percent = typeof entry.percent === 'number' && Number.isFinite(entry.percent)
    ? Math.min(100, Math.max(0, entry.percent)) : undefined;
  const download = entry.download;
  let observed = percent ?? 0;
  if (download?.stage === 'downloading') {
    const count = Math.max(1, download.streams ?? 1);
    const preceding = Math.min(count - 1, Math.max(0, (download.stream ?? 1) - 1));
    observed = 70 * (preceding + (percent ?? 0) / 100) / count;
  } else if (download?.stage === 'merging') observed = 72;
  else if (download?.stage === 'converting') observed = 80 + (percent ?? 0) * 0.14;
  else if (download?.stage === 'finalizing' || entry.conversion?.phase === 'verifying') observed = 95;
  return {observed:clampPercent(observed), percent};
}

export function advanceVisualProgress(previous: number, observed: number, interpolate: boolean) {
  const current = Math.max(previous, clampPercent(observed));
  const limit = observed >= 50 ? 80 : 60;
  return interpolate && current < limit ? Math.min(limit, current + (limit - current) * 0.035) : current;
}

export function progressEta(entry: Entry, now: number) {
  if (entry.status !== 'running') return;
  const download = entry.download;
  if (download?.stage === 'downloading' && (download.stream ?? 1) >= (download.streams ?? 1)
    && typeof download.eta === 'number' && Number.isFinite(download.eta) && download.eta > 0)
    return download.eta;
  const conversion = entry.conversion;
  const elapsed = (now - (entry.startedAt ?? now)) / 1000;
  if (conversion?.phase !== 'running' || !Number.isFinite(elapsed) || elapsed < 5) return;

  const byPage = conversion.pagesDone != null || conversion.pagesTotal != null;
  const done = byPage ? conversion.pagesDone : conversion.seconds;
  const total = byPage ? conversion.pagesTotal : conversion.duration;
  if (done == null || total == null || !Number.isFinite(total) || !Number.isFinite(done) || done >= total) return;
  if (byPage ? done < 2 : done <= 0 || done / total < 0.05) return;
  const estimate = (total - done) / (done / elapsed);
  if (Number.isFinite(estimate) && estimate > 0) return estimate;
}
