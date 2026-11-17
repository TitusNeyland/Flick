import { analysisMap, makeAnalysis, makeAsset } from '@/test-utils/fixtures';

import { BLUR_THRESHOLDS, findBlurCandidates, isBlurCandidate } from '../blur';

const soft = (id: string, maxTile = 20) =>
  makeAnalysis(id, { sharpness: 10, sharpnessMaxTile: maxTile, meanLuma: 0.4 });

describe('isBlurCandidate', () => {
  it('flags a photo only when every tile is soft', () => {
    expect(isBlurCandidate(makeAsset('a'), soft('a'), 'balanced')).toBe(true);
    const sharpSubject = makeAnalysis('a', { sharpness: 10, sharpnessMaxTile: 500 });
    expect(isBlurCandidate(makeAsset('a'), sharpSubject, 'sensitive')).toBe(false);
  });

  it('skips portrait mode, panoramas, screenshots, videos and unanalysed photos', () => {
    expect(isBlurCandidate(makeAsset('a', { subtypes: ['depthEffect'] }), soft('a'), 'sensitive')).toBe(false);
    expect(isBlurCandidate(makeAsset('a', { subtypes: ['panorama'] }), soft('a'), 'sensitive')).toBe(false);
    expect(isBlurCandidate(makeAsset('a', { isScreenshot: true }), soft('a'), 'sensitive')).toBe(false);
    expect(isBlurCandidate(makeAsset('a', { mediaType: 'video' }), soft('a'), 'sensitive')).toBe(false);
    expect(isBlurCandidate(makeAsset('a'), undefined, 'sensitive')).toBe(false);
    expect(isBlurCandidate(makeAsset('a'), makeAnalysis('a', { status: 'unavailable' }), 'sensitive')).toBe(false);
  });

  it('leaves very dark frames alone unless sensitivity is sensitive', () => {
    const dark = makeAnalysis('a', { sharpness: 5, sharpnessMaxTile: 10, meanLuma: 0.05 });
    expect(isBlurCandidate(makeAsset('a'), dark, 'balanced')).toBe(false);
    expect(isBlurCandidate(makeAsset('a'), dark, 'sensitive')).toBe(true);
  });

  it('widens the net as sensitivity rises', () => {
    const borderline = makeAnalysis('a', {
      sharpness: BLUR_THRESHOLDS.balanced.overall - 1,
      sharpnessMaxTile: BLUR_THRESHOLDS.balanced.maxTile - 1,
    });
    expect(isBlurCandidate(makeAsset('a'), borderline, 'conservative')).toBe(false);
    expect(isBlurCandidate(makeAsset('a'), borderline, 'balanced')).toBe(true);
    expect(isBlurCandidate(makeAsset('a'), borderline, 'sensitive')).toBe(true);
  });
});

describe('findBlurCandidates', () => {
  it('lists the softest photos first', () => {
    const assets = [makeAsset('a'), makeAsset('b'), makeAsset('sharp')];
    const analyses = analysisMap(soft('a', 30), soft('b', 5), makeAnalysis('sharp'));
    expect(findBlurCandidates(assets, analyses, 'balanced').map((a) => a.id)).toEqual(['b', 'a']);
  });
});
