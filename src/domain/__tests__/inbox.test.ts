import { BASE_TIME, makeAsset } from '@/test-utils/fixtures';

import { inboxBaseline, inboxCandidates, takeInbox } from '../inbox';
import type { CleanupHistoryEntry } from '../types';

const HOUR = 3_600_000;

function entry(createdAt: number): CleanupHistoryEntry {
  return {
    id: `h${createdAt}`,
    createdAt,
    startedAt: createdAt - HOUR,
    sources: [],
    reviewed: 1,
    kept: 0,
    selected: 1,
    deleted: 1,
    failed: 0,
    bytesRemoved: 0,
    unsized: 0,
    status: 'success',
    deletedIds: ['x'],
  };
}

describe('Cleanup Inbox eligibility', () => {
  const baseline = BASE_TIME;
  const assets = [
    // Imported yesterday with an old capture date: still new, because discovery time wins.
    makeAsset('import', { creationTime: BASE_TIME - 365 * 24 * HOUR, firstSeenAt: BASE_TIME + 2 * HOUR }),
    makeAsset('fresh', { creationTime: BASE_TIME + HOUR, firstSeenAt: BASE_TIME + HOUR }),
    makeAsset('old', { firstSeenAt: BASE_TIME - HOUR }),
    makeAsset('legacy', { firstSeenAt: 0 }),
    makeAsset('decided', { firstSeenAt: BASE_TIME + 3 * HOUR }),
    makeAsset('protected', { firstSeenAt: BASE_TIME + 3 * HOUR }),
  ];

  it('lists only unreviewed, unprotected assets discovered after the baseline, newest first', () => {
    const list = inboxCandidates(assets, {
      baseline,
      decidedIds: new Set(['decided']),
      protectedIds: new Set(['protected']),
    });
    expect(list.map((asset) => asset.id)).toEqual(['import', 'fresh']);
  });

  it('is stable: the same inputs always give the same order', () => {
    const twins = [
      makeAsset('b', { firstSeenAt: BASE_TIME + HOUR }),
      makeAsset('a', { firstSeenAt: BASE_TIME + HOUR }),
    ];
    const ctx = { baseline, decidedIds: new Set<string>(), protectedIds: new Set<string>() };
    expect(inboxCandidates(twins, ctx).map((a) => a.id)).toEqual(['a', 'b']);
    expect(inboxCandidates([...twins].reverse(), ctx).map((a) => a.id)).toEqual(['a', 'b']);
  });

  it('offers 10, 25 or everything', () => {
    const list = Array.from({ length: 40 }, (_, i) => makeAsset(`p${i}`, { firstSeenAt: BASE_TIME + i }));
    expect(takeInbox(list, 10)).toHaveLength(10);
    expect(takeInbox(list, 25)).toHaveLength(25);
    expect(takeInbox(list, null)).toHaveLength(40);
  });
});

describe('inbox baseline', () => {
  it('uses the later of a manual catch-up and the last confirmed deletion', () => {
    expect(inboxBaseline({ caughtUpAt: 50, history: [entry(10), entry(80)], firstScanCompletedAt: 1 })).toBe(80);
    expect(inboxBaseline({ caughtUpAt: 90, history: [entry(80)], firstScanCompletedAt: 1 })).toBe(90);
  });

  it('falls back to the first complete scan, and has no baseline before one exists', () => {
    expect(inboxBaseline({ caughtUpAt: null, history: [], firstScanCompletedAt: 1234 })).toBe(1234);
    expect(inboxBaseline({ caughtUpAt: null, history: [], firstScanCompletedAt: null })).toBeNull();
  });
});
