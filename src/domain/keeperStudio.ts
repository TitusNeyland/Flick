import type { MediaAsset } from './types';

const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

function season(month: number): 'Winter' | 'Spring' | 'Summer' | 'Autumn' {
  if (month === 11 || month <= 1) {
    return 'Winter';
  }
  if (month <= 4) {
    return 'Spring';
  }
  if (month <= 7) {
    return 'Summer';
  }
  return 'Autumn';
}

function isWeekend(timestamp: number): boolean {
  const day = new Date(timestamp).getDay();
  return day === 0 || day === 6;
}

/**
 * Collection names derived only from capture dates and media types. We never guess places,
 * events or people. Names already in use are left out, and at most three are returned.
 */
export function suggestCollectionNames(
  assets: readonly MediaAsset[],
  existingNames: readonly string[] = [],
): string[] {
  const dated = assets.filter((asset) => asset.creationTime > 0);
  if (dated.length === 0) {
    return [];
  }
  const out: string[] = [];
  const taken = new Set(existingNames.map((name) => name.trim().toLowerCase()));
  const add = (name: string) => {
    if (!taken.has(name.toLowerCase()) && !out.includes(name) && out.length < 3) {
      out.push(name);
    }
  };

  const allVideos = dated.every((asset) => asset.mediaType === 'video');
  const noun = allVideos ? 'videos' : 'photos';

  const months = new Set(dated.map((asset) => new Date(asset.creationTime).getMonth()));
  const years = new Set(dated.map((asset) => new Date(asset.creationTime).getFullYear()));
  const sorted = [...dated].sort((a, b) => a.creationTime - b.creationTime);
  const spanMs = sorted[sorted.length - 1]!.creationTime - sorted[0]!.creationTime;

  if (dated.every((asset) => isWeekend(asset.creationTime)) && spanMs <= 3 * 86_400_000) {
    add(`Weekend ${noun}`);
  }

  if (months.size === 1 && years.size === 1) {
    const month = MONTHS[[...months][0]!]!;
    add(allVideos ? `${month} videos` : `${month} memories`);
    add(`Best of ${month}`);
  } else if (years.size === 1) {
    const year = [...years][0]!;
    const seasons = new Map<string, number>();
    for (const asset of dated) {
      const key = season(new Date(asset.creationTime).getMonth());
      seasons.set(key, (seasons.get(key) ?? 0) + 1);
    }
    const [topSeason, count] = [...seasons.entries()].sort((a, b) => b[1] - a[1])[0]!;
    if (count / dated.length >= 0.8) {
      add(`${topSeason} highlights`);
    }
    add(`${year} highlights`);
  } else {
    add(`Favorite ${noun}`);
  }

  add(allVideos ? 'Keeper videos' : 'Keepers');
  return out;
}
