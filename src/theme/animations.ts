export const springs = {
  snappy: { damping: 16, stiffness: 280, mass: 0.7 },
  press: { damping: 18, stiffness: 420, mass: 0.45 },
  card: { damping: 18, stiffness: 190, mass: 0.85 },
  gentle: { damping: 20, stiffness: 140, mass: 0.9 },
} as const;

export const durations = {
  instant: 1,
  fast: 180,
  base: 240,
  slow: 360,
} as const;

export const swipe = {
  thresholdRatio: 0.28,
  velocityCommit: 950,
  maxRotationDeg: 10,
  backCardScale: 0.96,
} as const;
