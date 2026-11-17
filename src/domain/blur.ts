import type { BlurSensitivity, MediaAnalysis, MediaAsset } from './types';

/**
 * Laplacian-variance cut-offs measured on a 512px grayscale render. A photo is only a candidate
 * when *every* cell of a 4x4 grid is soft (`maxTile`), so a sharp subject on a blurred
 * background — portrait mode, macro, shallow depth of field — is never flagged.
 */
export const BLUR_THRESHOLDS: Record<BlurSensitivity, { maxTile: number; overall: number }> = {
  conservative: { maxTile: 35, overall: 20 },
  balanced: { maxTile: 60, overall: 35 },
  sensitive: { maxTile: 95, overall: 55 },
};

/** Portrait-mode and panorama captures are often intentionally soft in places. */
const INTENTIONAL_SUBTYPES = new Set(['depthEffect', 'panorama']);

export function isBlurCandidate(
  asset: MediaAsset,
  analysis: MediaAnalysis | undefined,
  sensitivity: BlurSensitivity,
): boolean {
  if (asset.mediaType !== 'photo' || asset.isScreenshot) {
    return false;
  }
  if (asset.subtypes.some((subtype) => INTENTIONAL_SUBTYPES.has(subtype))) {
    return false;
  }
  if (
    !analysis ||
    analysis.status !== 'ok' ||
    analysis.sharpness == null ||
    analysis.sharpnessMaxTile == null
  ) {
    return false;
  }
  // Very dark frames have little measurable detail at all; leave them unless asked to be strict.
  if (sensitivity !== 'sensitive' && (analysis.meanLuma ?? 1) < 0.1) {
    return false;
  }
  const limits = BLUR_THRESHOLDS[sensitivity];
  return analysis.sharpnessMaxTile < limits.maxTile && analysis.sharpness < limits.overall;
}

export function findBlurCandidates(
  assets: readonly MediaAsset[],
  analyses: ReadonlyMap<string, MediaAnalysis>,
  sensitivity: BlurSensitivity,
): MediaAsset[] {
  return assets
    .filter((asset) => isBlurCandidate(asset, analyses.get(asset.id), sensitivity))
    .sort(
      (a, b) =>
        (analyses.get(a.id)?.sharpnessMaxTile ?? 0) - (analyses.get(b.id)?.sharpnessMaxTile ?? 0),
    );
}
