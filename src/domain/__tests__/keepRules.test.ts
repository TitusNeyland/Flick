import { analysisMap, makeAnalysis, makeAsset } from '@/test-utils/fixtures';

import {
  buildProtection,
  DEFAULT_KEEP_RULES,
  DOCUMENT_CONFIDENCE,
  isProtectingReason,
  keepReasonLabel,
  keepReasonsFor,
  parseKeepRules,
  TEXT_SCREENSHOT_MIN_CHARS,
  type KeepRuleContext,
  type KeepRules,
} from '../keepRules';

function ctx(overrides: Partial<KeepRuleContext> = {}): KeepRuleContext {
  return {
    manualProtectedIds: new Set(),
    collectionNamesByAsset: new Map(),
    albumsByAsset: new Map(),
    albumTitles: new Map(),
    analyses: new Map(),
    ocrLengths: new Map(),
    ...overrides,
  };
}

const allOn: KeepRules = { ...DEFAULT_KEEP_RULES, protectAlbumIds: ['alb1'] };
const allOff: KeepRules = {
  protectFavorites: false,
  protectCollections: false,
  protectAlbumIds: [],
  flagDocuments: false,
  flagTextScreenshots: false,
};

describe('Smart Keep Rules', () => {
  it('protects favorites, collection members and album members when those rules are on', () => {
    const context = ctx({
      collectionNamesByAsset: new Map([['col', ['Trip']]]),
      albumsByAsset: new Map([['alb', ['alb1']], ['other', ['alb2']]]),
      albumTitles: new Map([['alb1', 'Family']]),
    });
    expect(keepReasonsFor(makeAsset('fav', { isFavorite: true }), allOn, context)).toEqual([{ kind: 'favorite' }]);
    expect(keepReasonsFor(makeAsset('col'), allOn, context)).toEqual([{ kind: 'collection', names: ['Trip'] }]);
    expect(keepReasonsFor(makeAsset('alb'), allOn, context)).toEqual([{ kind: 'album', title: 'Family' }]);
    // An album that is not in the rule does not protect.
    expect(keepReasonsFor(makeAsset('other'), allOn, context)).toEqual([]);
  });

  it('gives nothing when every rule is off, except manual protection', () => {
    const context = ctx({ manualProtectedIds: new Set(['m']), collectionNamesByAsset: new Map([['m', ['Trip']]]) });
    expect(keepReasonsFor(makeAsset('m', { isFavorite: true }), allOff, context)).toEqual([{ kind: 'manual' }]);
  });

  it('flags documents and text screenshots conservatively, and never lets flags block deletion', () => {
    const context = ctx({
      analyses: analysisMap(
        makeAnalysis('doc', { documentConfidence: DOCUMENT_CONFIDENCE }),
        makeAnalysis('maybe', { documentConfidence: DOCUMENT_CONFIDENCE - 0.01 }),
        makeAnalysis('shotdoc', { documentConfidence: 0.99 }),
      ),
      ocrLengths: new Map([
        ['text', TEXT_SCREENSHOT_MIN_CHARS],
        ['short', TEXT_SCREENSHOT_MIN_CHARS - 1],
      ]),
    });
    const doc = keepReasonsFor(makeAsset('doc'), allOn, context);
    expect(doc).toEqual([{ kind: 'document', confidence: DOCUMENT_CONFIDENCE }]);
    expect(doc.some(isProtectingReason)).toBe(false);
    expect(keepReasonsFor(makeAsset('maybe'), allOn, context)).toEqual([]);
    // Document detection is for photos of paper, not screenshots.
    expect(keepReasonsFor(makeAsset('shotdoc', { isScreenshot: true }), allOn, context)).toEqual([]);
    expect(keepReasonsFor(makeAsset('text', { isScreenshot: true }), allOn, context)).toEqual([
      { kind: 'textScreenshot', characters: TEXT_SCREENSHOT_MIN_CHARS },
    ]);
    expect(keepReasonsFor(makeAsset('short', { isScreenshot: true }), allOn, context)).toEqual([]);
    // A camera photo with lots of recognised text is not a "text screenshot".
    expect(keepReasonsFor(makeAsset('text'), allOn, context)).toEqual([]);
  });

  it('builds the effective protected set from manual picks plus protecting rules only', () => {
    const assets = [
      makeAsset('fav', { isFavorite: true }),
      makeAsset('doc'),
      makeAsset('plain'),
    ];
    const context = ctx({
      manualProtectedIds: new Set(['manual-only']),
      analyses: analysisMap(makeAnalysis('doc', { documentConfidence: 0.95 })),
    });
    const protection = buildProtection(assets, allOn, context);
    expect([...protection.protectedIds].sort()).toEqual(['fav', 'manual-only']);
    expect(protection.reasons.get('doc')).toEqual([{ kind: 'document', confidence: 0.95 }]);
    expect(protection.reasons.get('manual-only')).toEqual([{ kind: 'manual' }]);
    expect(protection.reasons.has('plain')).toBe(false);
  });

  it('parses stored rules leniently and falls back to defaults', () => {
    expect(parseKeepRules(null)).toEqual(DEFAULT_KEEP_RULES);
    expect(parseKeepRules('{bad')).toEqual(DEFAULT_KEEP_RULES);
    expect(parseKeepRules(JSON.stringify({ protectFavorites: false, protectAlbumIds: ['a', 7] }))).toEqual({
      ...DEFAULT_KEEP_RULES,
      protectFavorites: false,
      protectAlbumIds: ['a'],
    });
  });

  it('explains every reason in plain words', () => {
    expect(keepReasonLabel({ kind: 'collection', names: ['Trip'] })).toBe('In your Trip collection');
    expect(keepReasonLabel({ kind: 'collection', names: ['A', 'B'] })).toBe('In 2 of your collections');
    expect(keepReasonLabel({ kind: 'album', title: 'Family' })).toBe('In your Family album');
    expect(keepReasonLabel({ kind: 'document', confidence: 0.9 })).toBe('Looks like a document');
  });
});
