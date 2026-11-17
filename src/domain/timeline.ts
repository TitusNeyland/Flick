import type { MediaAsset } from './types';

function pad(value: number): string {
  return value < 10 ? `0${value}` : String(value);
}

export function dayKey(timestamp: number): string {
  const date = new Date(timestamp);
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function monthKey(timestamp: number): string {
  const date = new Date(timestamp);
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}`;
}

export function parseMonthKey(key: string): { year: number; month: number } | null {
  const match = /^(\d{4})-(\d{2})$/.exec(key);
  if (!match) {
    return null;
  }
  return { year: Number(match[1]), month: Number(match[2]) - 1 };
}

export function monthRange(year: number, month: number): { start: number; end: number } {
  return {
    start: new Date(year, month, 1).getTime(),
    end: new Date(year, month + 1, 1).getTime() - 1,
  };
}

export interface TimelineMonth {
  key: string;
  year: number;
  month: number;
  count: number;
  photoCount: number;
  videoCount: number;
  /** Newest few items, for the cover mosaic. */
  coverIds: string[];
}

export interface TimelineYear {
  year: number;
  count: number;
  months: TimelineMonth[];
}

/** Groups dated media into years and months, newest first. */
export function buildTimeline(assets: readonly MediaAsset[], coverSize = 4): TimelineYear[] {
  const months = new Map<string, TimelineMonth & { newest: MediaAsset[] }>();

  for (const asset of assets) {
    if (asset.creationTime <= 0) {
      continue;
    }
    const key = monthKey(asset.creationTime);
    let entry = months.get(key);
    if (!entry) {
      const date = new Date(asset.creationTime);
      entry = {
        key,
        year: date.getFullYear(),
        month: date.getMonth(),
        count: 0,
        photoCount: 0,
        videoCount: 0,
        coverIds: [],
        newest: [],
      };
      months.set(key, entry);
    }
    entry.count += 1;
    if (asset.mediaType === 'video') {
      entry.videoCount += 1;
    } else {
      entry.photoCount += 1;
    }
    if (!asset.isScreenshot) {
      entry.newest.push(asset);
    }
  }

  const years = new Map<number, TimelineYear>();
  for (const entry of [...months.values()].sort((a, b) => b.key.localeCompare(a.key))) {
    const { newest, ...month } = entry;
    month.coverIds = newest
      .sort((a, b) => b.creationTime - a.creationTime)
      .slice(0, coverSize)
      .map((asset) => asset.id);
    let year = years.get(month.year);
    if (!year) {
      year = { year: month.year, count: 0, months: [] };
      years.set(month.year, year);
    }
    year.count += month.count;
    year.months.push(month);
  }

  return [...years.values()].sort((a, b) => b.year - a.year);
}

export interface TimelineEvent {
  id: string;
  start: number;
  end: number;
  assetIds: string[];
}

export const EVENT_GAP_MS = 3 * 60 * 60 * 1000;

/**
 * Splits media into "moments": runs of captures with no gap longer than `gapMs`. These are
 * purely time-based; we never name or locate them.
 */
export function inferEvents(assets: readonly MediaAsset[], gapMs = EVENT_GAP_MS): TimelineEvent[] {
  const sorted = assets
    .filter((asset) => asset.creationTime > 0)
    .sort((a, b) => a.creationTime - b.creationTime);
  const events: TimelineEvent[] = [];
  let current: MediaAsset[] = [];

  const flush = () => {
    if (current.length === 0) {
      return;
    }
    const first = current[0]!;
    const last = current[current.length - 1]!;
    events.push({
      id: `${first.id}..${last.id}`,
      start: first.creationTime,
      end: last.creationTime,
      assetIds: current.map((asset) => asset.id),
    });
    current = [];
  };

  for (const asset of sorted) {
    const last = current[current.length - 1];
    if (last && asset.creationTime - last.creationTime > gapMs) {
      flush();
    }
    current.push(asset);
  }
  flush();

  return events.reverse();
}

export function countByDay(assets: readonly MediaAsset[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const asset of assets) {
    if (asset.creationTime <= 0 || asset.isScreenshot) {
      continue;
    }
    const key = dayKey(asset.creationTime);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return counts;
}
