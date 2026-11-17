import { analysisMap, makeAnalysis, makeAsset } from '@/test-utils/fixtures';

import {
  canUndo,
  compareCandidates,
  createShowdown,
  currentPair,
  explainSuggestion,
  focusKeeper,
  isComplete,
  keepBoth,
  pick,
  progress,
  showdownResult,
  undo,
} from '../showdown';

describe('Shot Showdown tournament', () => {
  it('starts with the suggested keeper as champion and walks every challenger', () => {
    let state = createShowdown(['a', 'b', 'c', 'd'], 'c');
    expect(currentPair(state)).toEqual({ champion: 'c', challenger: 'a' });
    expect(progress(state)).toEqual({ round: 1, total: 3 });

    state = pick(state, 'c'); // c beats a
    expect(currentPair(state)).toEqual({ champion: 'c', challenger: 'b' });
    state = pick(state, 'b'); // b beats c
    expect(currentPair(state)).toEqual({ champion: 'b', challenger: 'd' });
    state = pick(state, 'b');
    expect(isComplete(state)).toBe(true);
    expect(showdownResult(state)).toEqual({ keeperIds: ['b'], loserIds: ['a', 'c', 'd'] });
  });

  it('keeps both when asked and never sends a keeper to the losers', () => {
    let state = createShowdown(['a', 'b', 'c']);
    state = keepBoth(state); // a and b both stay; b is on screen
    expect(currentPair(state)).toEqual({ champion: 'b', challenger: 'c' });
    state = focusKeeper(state, 'a');
    expect(currentPair(state)).toEqual({ champion: 'a', challenger: 'c' });
    state = pick(state, 'c'); // c beats a: only a leaves
    expect(showdownResult(state)).toEqual({ keeperIds: ['b', 'c'], loserIds: ['a'] });
    expect(isComplete(state)).toBe(true);
  });

  it('undoes one call at a time and ignores invalid picks', () => {
    const start = createShowdown(['a', 'b']);
    expect(canUndo(start)).toBe(false);
    expect(pick(start, 'zzz')).toBe(start);
    const after = pick(start, 'b');
    expect(canUndo(after)).toBe(true);
    expect(undo(after)).toBe(start);
    expect(undo(start)).toBe(start);
  });

  it('is complete immediately for a group with fewer than two photos', () => {
    expect(isComplete(createShowdown(['only']))).toBe(true);
    expect(isComplete(createShowdown([]))).toBe(true);
    expect(showdownResult(createShowdown(['only']))).toEqual({ keeperIds: ['only'], loserIds: [] });
  });
});

describe('measured indicators', () => {
  const time = (t: number) => `t${t}`;

  it('reports relative sharpness, resolution and exposure from real analysis and marks leaders', () => {
    const a = makeAsset('a', { width: 8000, height: 6000, fileSize: 3_000_000 });
    const b = makeAsset('b', { fileSize: null });
    const analyses = analysisMap(
      makeAnalysis('a', { sharpnessMaxTile: 400, meanLuma: 0.5 }),
      makeAnalysis('b', { sharpnessMaxTile: 200, meanLuma: 0.9, brightClip: 0.2 }),
    );
    const { a: ia, b: ib } = compareCandidates(a, b, analyses, time);
    const byKey = (list: typeof ia) => Object.fromEntries(list.map((row) => [row.key, row]));
    const A = byKey(ia);
    const B = byKey(ib);
    expect(A.sharpness).toMatchObject({ value: '100% of the sharper shot', leads: true });
    expect(B.sharpness).toMatchObject({ value: '50% of the sharper shot', leads: false });
    expect(A.resolution).toMatchObject({ value: '48 MP · 8000×6000', leads: true });
    expect(B.resolution?.leads).toBe(false);
    expect(A.exposure).toMatchObject({ value: '50% brightness', leads: true });
    expect(B.exposure?.value).toBe('90% brightness · 20% clipped');
    expect(A.size?.value).toBe('3.0 MB');
    expect(B.size?.value).toBeNull();
    expect(A.time?.value).toBe(`t${a.creationTime}`);
  });

  it('shows unmeasured values as null rather than inventing them', () => {
    const { a } = compareCandidates(makeAsset('a'), makeAsset('b'), new Map(), time);
    const sharp = a.find((row) => row.key === 'sharpness');
    const exposure = a.find((row) => row.key === 'exposure');
    expect(sharp).toMatchObject({ value: null, leads: false });
    expect(exposure).toMatchObject({ value: null, leads: false });
  });

  it('explains a suggestion only from its measured signals', () => {
    expect(explainSuggestion([])).toBe('');
    expect(explainSuggestion(['sharper'])).toBe('Sharper details.');
    expect(explainSuggestion(['sharper', 'higherResolution'])).toBe('Sharper details and higher resolution.');
    expect(explainSuggestion(['sharper', 'higherResolution', 'betterExposure'])).toBe(
      'Sharper details, higher resolution and better exposure.',
    );
  });
});
