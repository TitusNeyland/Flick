import type { MediaAnalysis, MediaAsset, QualityAssessment, QualitySignal } from './types';

/** Margins a photo must clear against *every* alternative before we name a signal. */
export const QUALITY_MARGINS = {
  sharperRatio: 1.3,
  resolutionRatio: 1.1,
  exposureDelta: 0.08,
} as const;

export function pixelCount(asset: Pick<MediaAsset, 'width' | 'height'>): number {
  return Math.max(0, asset.width) * Math.max(0, asset.height);
}

/** Distance from mid-tone plus clipped highlights/shadows. Lower is better; `null` if unmeasured. */
export function exposurePenalty(analysis: MediaAnalysis | undefined): number | null {
  if (
    !analysis ||
    analysis.status !== 'ok' ||
    analysis.meanLuma == null ||
    analysis.darkClip == null ||
    analysis.brightClip == null
  ) {
    return null;
  }
  return Math.abs(analysis.meanLuma - 0.48) + analysis.darkClip * 1.5 + analysis.brightClip * 1.5;
}

function sharpnessOf(analysis: MediaAnalysis | undefined): number | null {
  if (!analysis || analysis.status !== 'ok') {
    return null;
  }
  return analysis.sharpnessMaxTile ?? analysis.sharpness;
}

/**
 * Picks a suggested best shot and the measured reasons for it. Returns `null` when no
 * candidate clearly beats all the others on at least one measured signal, so the UI never
 * shows a suggestion it can't justify.
 */
export function assessBestShot(
  members: readonly MediaAsset[],
  analyses: ReadonlyMap<string, MediaAnalysis>,
): QualityAssessment | null {
  if (members.length < 2) {
    return null;
  }

  const rows = members.map((asset) => {
    const analysis = analyses.get(asset.id);
    return {
      asset,
      sharpness: sharpnessOf(analysis),
      exposure: exposurePenalty(analysis),
      pixels: pixelCount(asset),
    };
  });

  const maxSharp = Math.max(0, ...rows.map((row) => row.sharpness ?? 0));
  const maxPixels = Math.max(1, ...rows.map((row) => row.pixels));
  const maxExposure = Math.max(0.0001, ...rows.map((row) => row.exposure ?? 0));

  const scored = rows.map((row) => {
    const sharp = maxSharp > 0 && row.sharpness != null ? row.sharpness / maxSharp : 0;
    const exposure = row.exposure != null ? 1 - row.exposure / maxExposure : 0;
    const resolution = row.pixels / maxPixels;
    return { ...row, score: sharp * 0.6 + exposure * 0.25 + resolution * 0.15 };
  });

  scored.sort((a, b) => b.score - a.score || a.asset.creationTime - b.asset.creationTime);
  const best = scored[0];
  if (!best) {
    return null;
  }
  const others = scored.slice(1);
  const signals: QualitySignal[] = [];

  const otherSharp = others.map((row) => row.sharpness);
  if (
    best.sharpness != null &&
    otherSharp.every((value) => value != null) &&
    best.sharpness >= QUALITY_MARGINS.sharperRatio * Math.max(...(otherSharp as number[]))
  ) {
    signals.push('sharper');
  }

  if (best.pixels >= QUALITY_MARGINS.resolutionRatio * Math.max(...others.map((row) => row.pixels))) {
    signals.push('higherResolution');
  }

  const otherExposure = others.map((row) => row.exposure);
  if (
    best.exposure != null &&
    otherExposure.every((value) => value != null) &&
    best.exposure + QUALITY_MARGINS.exposureDelta <= Math.min(...(otherExposure as number[]))
  ) {
    signals.push('betterExposure');
  }

  if (signals.length === 0) {
    return null;
  }
  return { assetId: best.asset.id, signals };
}

export const QUALITY_SIGNAL_LABELS: Record<QualitySignal, string> = {
  sharper: 'Sharper image',
  higherResolution: 'Higher resolution',
  betterExposure: 'Better exposure',
};
