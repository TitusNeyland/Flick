import { makeAsset } from '@/test-utils/fixtures';

import { TEXT_SCREENSHOT_MIN_CHARS } from '../keepRules';
import {
  buildCustomQueue,
  buildRecipeQueue,
  describeCustomRecipe,
  RECENT_CLUTTER_DAYS,
  type RecipeContext,
} from '../recipes';
import type { CustomRecipe, MediaAsset } from '../types';

const DAY = 86_400_000;
const NOW = new Date(2025, 2, 12, 12, 0, 0).getTime();

function ctx(assets: MediaAsset[], overrides: Partial<RecipeContext> = {}): RecipeContext {
  return {
    assets,
    decidedIds: new Set(),
    protectedIds: new Set(),
    duplicateGroups: [],
    now: NOW,
    ...overrides,
  };
}

function recipe(overrides: Partial<CustomRecipe> = {}): CustomRecipe {
  return {
    id: 'r1',
    name: 'Mine',
    mediaTypes: ['photo', 'video'],
    albumId: null,
    albumTitle: null,
    range: null,
    sort: 'newest',
    limit: null,
    includeReviewed: false,
    respectProtection: true,
    createdAt: 0,
    updatedAt: 0,
    ...overrides,
  };
}

describe('new built-in recipes', () => {
  it('Recent Clutter takes screenshots and recordings from the last two weeks by capture or discovery', () => {
    const assets = [
      makeAsset('newShot', { isScreenshot: true, creationTime: NOW - 2 * DAY }),
      makeAsset('oldShotImportedNow', { isScreenshot: true, creationTime: NOW - 400 * DAY, firstSeenAt: NOW - DAY }),
      makeAsset('oldShot', { isScreenshot: true, creationTime: NOW - 40 * DAY, firstSeenAt: NOW - 40 * DAY }),
      makeAsset('rec', { mediaType: 'video', isScreenRecording: true, creationTime: NOW - 3 * DAY }),
      makeAsset('photo', { creationTime: NOW - DAY }),
    ];
    const queue = buildRecipeQueue('recent-clutter', {}, ctx(assets));
    expect(queue.assets.map((a) => a.id)).toEqual(['newShot', 'rec', 'oldShotImportedNow']);
    expect(RECENT_CLUTTER_DAYS).toBe(14);
  });

  it('Last 30 Days returns all unreviewed media from the past month, newest first', () => {
    const assets = [
      makeAsset('a', { creationTime: NOW - 29 * DAY }),
      makeAsset('b', { creationTime: NOW - DAY, mediaType: 'video' }),
      makeAsset('c', { creationTime: NOW - 31 * DAY }),
      makeAsset('d', { creationTime: NOW - 2 * DAY }),
    ];
    const queue = buildRecipeQueue('last-30-days', {}, ctx(assets, { decidedIds: new Set(['d']) }));
    expect(queue.assets.map((a) => a.id)).toEqual(['b', 'a']);
  });

  it('Document Check only lists screenshots with enough recognised text', () => {
    const assets = [
      makeAsset('text', { isScreenshot: true }),
      makeAsset('blank', { isScreenshot: true }),
      makeAsset('photoWithText'),
    ];
    const lengths = new Map([
      ['text', TEXT_SCREENSHOT_MIN_CHARS + 5],
      ['blank', 3],
      ['photoWithText', 500],
    ]);
    expect(buildRecipeQueue('document-check', {}, ctx(assets, { ocrLengths: lengths })).assets.map((a) => a.id)).toEqual([
      'text',
    ]);
    expect(buildRecipeQueue('document-check', {}, ctx(assets)).assets).toEqual([]);
  });
});

describe('custom recipes', () => {
  const assets = [
    makeAsset('p1', { creationTime: NOW - DAY, fileSize: 100 }),
    makeAsset('p2', { creationTime: NOW - 10 * DAY, fileSize: 900 }),
    makeAsset('v1', { mediaType: 'video', creationTime: NOW - 5 * DAY, fileSize: 5000, duration: 30 }),
    makeAsset('reviewed', { creationTime: NOW - 2 * DAY, fileSize: 50 }),
    makeAsset('prot', { creationTime: NOW - 3 * DAY, fileSize: 70 }),
  ];
  const context = ctx(assets, { decidedIds: new Set(['reviewed']), protectedIds: new Set(['prot']) });

  it('filters by media type, date range, review state and protection', () => {
    expect(buildCustomQueue(recipe(), context, null).assets.map((a) => a.id)).toEqual(['p1', 'v1', 'p2']);
    expect(buildCustomQueue(recipe({ mediaTypes: ['video'] }), context, null).assets.map((a) => a.id)).toEqual(['v1']);
    expect(
      buildCustomQueue(recipe({ range: { start: NOW - 6 * DAY, end: NOW } }), context, null).assets.map((a) => a.id),
    ).toEqual(['p1', 'v1']);
    expect(
      buildCustomQueue(recipe({ includeReviewed: true, respectProtection: false }), context, null).assets.map((a) => a.id),
    ).toEqual(['p1', 'reviewed', 'prot', 'v1', 'p2']);
  });

  it('restricts to an album using its live membership and returns nothing when that is unknown', () => {
    const inAlbum = recipe({ albumId: 'alb', albumTitle: 'Trip' });
    expect(buildCustomQueue(inAlbum, context, new Set(['p2', 'v1'])).assets.map((a) => a.id)).toEqual(['v1', 'p2']);
    expect(buildCustomQueue(inAlbum, context, null).assets).toEqual([]);
  });

  it('sorts and limits, falling back honestly when sizes are missing', () => {
    expect(buildCustomQueue(recipe({ sort: 'oldest', limit: 2 }), context, null).assets.map((a) => a.id)).toEqual([
      'p2',
      'v1',
    ]);
    const largest = buildCustomQueue(recipe({ sort: 'largest' }), context, null);
    expect(largest.sizeBased).toBe(true);
    expect(largest.assets.map((a) => a.id)).toEqual(['v1', 'p2', 'p1']);
    const unsized = ctx([makeAsset('x', { fileSize: null, duration: 0 }), makeAsset('y', { fileSize: 10 })]);
    expect(buildCustomQueue(recipe({ sort: 'largest' }), unsized, null).sizeBased).toBe(false);
  });

  it('describes itself in one line', () => {
    const format = (t: number) => (t === 1 ? 'Jan 1' : 'Feb 1');
    expect(describeCustomRecipe(recipe({ mediaTypes: ['video'], albumTitle: 'Trip', albumId: 'a', range: { start: 1, end: 2 }, limit: 50 }), format)).toBe(
      'Videos · in Trip · Jan 1 – Feb 1 · newest first, up to 50',
    );
    expect(describeCustomRecipe(recipe({ sort: 'largest', includeReviewed: true }), format)).toBe(
      'Photos & videos · largest first · incl. reviewed',
    );
  });
});
