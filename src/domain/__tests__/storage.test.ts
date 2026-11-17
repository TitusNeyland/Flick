import { makeAsset } from '@/test-utils/fixtures';

import { formatBytes, summarizeStorage } from '../storage';
import type { CleanupHistoryEntry } from '../types';

function entry(deleted: number, bytesRemoved: number, unsized = 0): CleanupHistoryEntry {
  return {
    id: `h${deleted}-${bytesRemoved}`,
    createdAt: 1,
    startedAt: 0,
    sources: [],
    reviewed: deleted,
    kept: 0,
    selected: deleted,
    deleted,
    failed: 0,
    bytesRemoved,
    unsized,
    status: 'success',
    deletedIds: [],
  };
}

describe('summarizeStorage', () => {
  const assets = [
    makeAsset('photo', { fileSize: 1000 }),
    makeAsset('live', { fileSize: 1000, pairedVideoSize: 500 }),
    makeAsset('shot', { isScreenshot: true, fileSize: 200 }),
    makeAsset('video', { mediaType: 'video', fileSize: 5000 }),
    makeAsset('rec', { mediaType: 'video', isScreenRecording: true, fileSize: 3000 }),
    makeAsset('unknown', { fileSize: null }),
  ];

  it('totals measured bytes by category and counts unmeasured items separately', () => {
    const summary = summarizeStorage(assets, [], []);
    expect(summary.photoCount).toBe(4);
    expect(summary.videoCount).toBe(2);
    expect(summary.total).toEqual({ count: 6, bytes: 10_700, unsized: 1 });
    expect(summary.categories.photos).toEqual({ count: 3, bytes: 2000, unsized: 1 });
    expect(summary.categories.livePhotoMotion).toEqual({ count: 1, bytes: 500, unsized: 0 });
    expect(summary.categories.screenshots.bytes).toBe(200);
    expect(summary.categories.videos.bytes).toBe(5000);
    expect(summary.categories.screenRecordings.bytes).toBe(3000);
  });

  it('counts pending deletions once, including Live Photo motion, and ignores unknown ids', () => {
    const summary = summarizeStorage(assets, ['live', 'live', 'unknown', 'missing'], []);
    expect(summary.pending).toEqual({ count: 2, bytes: 1500, unsized: 1 });
  });

  it('sums removed space from history and counts only batches that deleted something', () => {
    const summary = summarizeStorage([], [], [entry(3, 900, 1), entry(0, 0), entry(2, 100)]);
    expect(summary.removed).toEqual({ count: 5, bytes: 1000, unsized: 1, batches: 2 });
  });
});

describe('formatBytes', () => {
  it('uses decimal units like iOS Settings', () => {
    expect(formatBytes(0)).toBe('0 MB');
    expect(formatBytes(1500)).toBe('2 KB');
    expect(formatBytes(2_500_000)).toBe('2.5 MB');
    expect(formatBytes(150_000_000)).toBe('150 MB');
    expect(formatBytes(3_210_000_000)).toBe('3.2 GB');
  });
});
