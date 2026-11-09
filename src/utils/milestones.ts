const COUNT_MILESTONES: { at: number; text: string }[] = [
  { at: 10, text: "You're on a roll!" },
  { at: 25, text: 'Looking good!' },
  { at: 50, text: 'Cleanup machine.' },
  { at: 100, text: 'Unstoppable!' },
];

const RATIO_MILESTONES: { ratio: number; text: string }[] = [
  { ratio: 0.5, text: 'Halfway there!' },
  { ratio: 0.9, text: 'Almost done!' },
];

export function milestoneForProgress(
  reviewed: number,
  total: number,
  previousReviewed: number,
): string | null {
  for (const milestone of COUNT_MILESTONES) {
    if (previousReviewed < milestone.at && reviewed >= milestone.at) {
      return milestone.text;
    }
  }

  if (total > 0) {
    for (const milestone of RATIO_MILESTONES) {
      const previousRatio = previousReviewed / total;
      const nextRatio = reviewed / total;
      if (previousRatio < milestone.ratio && nextRatio >= milestone.ratio) {
        return milestone.text;
      }
    }
  }

  return null;
}
