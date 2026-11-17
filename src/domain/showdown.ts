import { exposurePenalty, pixelCount, QUALITY_SIGNAL_LABELS } from './quality';
import { formatBytes } from './storage';
import type { MediaAnalysis, MediaAsset, QualitySignal } from './types';

/**
 * Shot Showdown is a tournament over one similar-photo group. The reigning keeper faces one
 * challenger at a time; the user picks the better shot, keeps both, or undoes the last call.
 * The state is immutable so every step can be undone exactly.
 */
export interface ShowdownState {
  memberIds: string[];
  /** Photos the user has chosen to keep so far. The last one is the champion on screen. */
  keeperIds: string[];
  loserIds: string[];
  /** Index into `memberIds` of the next photo that has not been judged yet. */
  nextIndex: number;
  previous: ShowdownState | null;
}

export interface ShowdownPair {
  champion: string;
  challenger: string;
}

export function createShowdown(memberIds: readonly string[], startId?: string | null): ShowdownState {
  const unique = [...new Set(memberIds)];
  const first = startId && unique.includes(startId) ? startId : unique[0];
  if (!first) {
    return { memberIds: [], keeperIds: [], loserIds: [], nextIndex: 0, previous: null };
  }
  const order = [first, ...unique.filter((id) => id !== first)];
  return { memberIds: order, keeperIds: [first], loserIds: [], nextIndex: 1, previous: null };
}

export function currentPair(state: ShowdownState): ShowdownPair | null {
  const champion = state.keeperIds[state.keeperIds.length - 1];
  const challenger = state.memberIds[state.nextIndex];
  if (!champion || !challenger) {
    return null;
  }
  return { champion, challenger };
}

export function isComplete(state: ShowdownState): boolean {
  return currentPair(state) === null;
}

/** Progress as "round x of y", where y is the number of comparisons the group needs. */
export function progress(state: ShowdownState): { round: number; total: number } {
  return { round: Math.min(state.nextIndex, state.memberIds.length - 1), total: Math.max(0, state.memberIds.length - 1) };
}

/** The user tapped `winnerId` as the better of the current pair. */
export function pick(state: ShowdownState, winnerId: string): ShowdownState {
  const pair = currentPair(state);
  if (!pair || (winnerId !== pair.champion && winnerId !== pair.challenger)) {
    return state;
  }
  const loser = winnerId === pair.champion ? pair.challenger : pair.champion;
  const keeperIds =
    winnerId === pair.champion
      ? state.keeperIds
      : [...state.keeperIds.filter((id) => id !== pair.champion), pair.challenger];
  return {
    ...state,
    keeperIds,
    loserIds: [...state.loserIds, loser],
    nextIndex: state.nextIndex + 1,
    previous: state,
  };
}

/** Both shots are worth keeping; the challenger becomes the new champion. */
export function keepBoth(state: ShowdownState): ShowdownState {
  const pair = currentPair(state);
  if (!pair) {
    return state;
  }
  return {
    ...state,
    keeperIds: [...state.keeperIds, pair.challenger],
    nextIndex: state.nextIndex + 1,
    previous: state,
  };
}

/** Puts a different keeper on screen as the champion without judging anything. */
export function focusKeeper(state: ShowdownState, keeperId: string): ShowdownState {
  if (!state.keeperIds.includes(keeperId) || state.keeperIds[state.keeperIds.length - 1] === keeperId) {
    return state;
  }
  return { ...state, keeperIds: [...state.keeperIds.filter((id) => id !== keeperId), keeperId] };
}

export function undo(state: ShowdownState): ShowdownState {
  return state.previous ?? state;
}

export function canUndo(state: ShowdownState): boolean {
  return state.previous !== null;
}

export function showdownResult(state: ShowdownState): { keeperIds: string[]; loserIds: string[] } {
  return { keeperIds: [...state.keeperIds], loserIds: [...state.loserIds] };
}

// ---------------------------------------------------------------------------------------------
// Measured indicators shown under each candidate

export type IndicatorKey = 'sharpness' | 'resolution' | 'exposure' | 'size' | 'time';

export interface Indicator {
  key: IndicatorKey;
  label: string;
  /** Human-readable value, or `null` when it was never measured. */
  value: string | null;
  /** True when this side measurably beats the other on this indicator. */
  leads: boolean;
}

function sharpnessOf(analysis: MediaAnalysis | undefined): number | null {
  if (!analysis || analysis.status !== 'ok') {
    return null;
  }
  return analysis.sharpnessMaxTile ?? analysis.sharpness;
}

function megapixels(asset: MediaAsset): string {
  const mp = pixelCount(asset) / 1_000_000;
  return `${mp >= 10 ? mp.toFixed(0) : mp.toFixed(1)} MP · ${asset.width}×${asset.height}`;
}

function exposureLabel(analysis: MediaAnalysis | undefined): string | null {
  if (!analysis || analysis.status !== 'ok' || analysis.meanLuma == null) {
    return null;
  }
  const clipped = (analysis.darkClip ?? 0) + (analysis.brightClip ?? 0);
  const tone = `${Math.round(analysis.meanLuma * 100)}% brightness`;
  return clipped >= 0.01 ? `${tone} · ${Math.round(clipped * 100)}% clipped` : tone;
}

/** Margins mirror `assessBestShot`, so an indicator only "leads" when a suggestion would say so. */
const SHARPER_RATIO = 1.3;
const RESOLUTION_RATIO = 1.1;
const EXPOSURE_DELTA = 0.08;

/**
 * Side-by-side indicators for two candidates. Every value is read from the index or the
 * analysis cache; nothing is estimated, and unmeasured values are reported as such.
 */
export function compareCandidates(
  a: MediaAsset,
  b: MediaAsset,
  analyses: ReadonlyMap<string, MediaAnalysis>,
  formatTime: (timestamp: number) => string,
): { a: Indicator[]; b: Indicator[] } {
  const analysisA = analyses.get(a.id);
  const analysisB = analyses.get(b.id);
  const sharpA = sharpnessOf(analysisA);
  const sharpB = sharpnessOf(analysisB);
  const maxSharp = Math.max(sharpA ?? 0, sharpB ?? 0);
  const exposureA = exposurePenalty(analysisA);
  const exposureB = exposurePenalty(analysisB);

  const relativeSharpness = (value: number | null) =>
    value == null || maxSharp <= 0 ? null : `${Math.round((value / maxSharp) * 100)}% of the sharper shot`;

  const build = (
    asset: MediaAsset,
    sharp: number | null,
    otherSharp: number | null,
    exposure: number | null,
    otherExposure: number | null,
    other: MediaAsset,
    analysis: MediaAnalysis | undefined,
  ): Indicator[] => [
    {
      key: 'sharpness',
      label: 'Sharpness',
      value: relativeSharpness(sharp),
      leads: sharp != null && otherSharp != null && sharp >= SHARPER_RATIO * otherSharp,
    },
    {
      key: 'resolution',
      label: 'Resolution',
      value: pixelCount(asset) > 0 ? megapixels(asset) : null,
      leads: pixelCount(asset) >= RESOLUTION_RATIO * pixelCount(other) && pixelCount(other) > 0,
    },
    {
      key: 'exposure',
      label: 'Exposure',
      value: exposureLabel(analysis),
      leads: exposure != null && otherExposure != null && exposure + EXPOSURE_DELTA <= otherExposure,
    },
    {
      key: 'size',
      label: 'File size',
      value: asset.fileSize != null ? formatBytes(asset.fileSize) : null,
      leads: false,
    },
    {
      key: 'time',
      label: 'Taken',
      value: asset.creationTime > 0 ? formatTime(asset.creationTime) : null,
      leads: false,
    },
  ];

  return {
    a: build(a, sharpA, sharpB, exposureA, exposureB, b, analysisA),
    b: build(b, sharpB, sharpA, exposureB, exposureA, a, analysisB),
  };
}

const SIGNAL_PHRASES: Record<QualitySignal, string> = {
  sharper: 'sharper details',
  higherResolution: 'higher resolution',
  betterExposure: 'better exposure',
};

/** "Sharper details and higher resolution." Built only from measured signals. */
export function explainSuggestion(signals: readonly QualitySignal[]): string {
  const phrases = signals.map((signal) => SIGNAL_PHRASES[signal] ?? QUALITY_SIGNAL_LABELS[signal].toLowerCase());
  if (phrases.length === 0) {
    return '';
  }
  const sentence =
    phrases.length === 1
      ? phrases[0]!
      : `${phrases.slice(0, -1).join(', ')} and ${phrases[phrases.length - 1]}`;
  return `${sentence.charAt(0).toUpperCase()}${sentence.slice(1)}.`;
}
