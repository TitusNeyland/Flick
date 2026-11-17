import type { TextStyle } from 'react-native';

import { s } from './scale';

/**
 * The mockups are set in Inter. Their variable-axis weights are mapped to the nearest static
 * cut: 400-450 Regular, 550 Medium, 650-710 SemiBold, 720-770 Bold, 780-820 ExtraBold.
 */
export const fonts = {
  regular: 'Inter_400Regular',
  medium: 'Inter_500Medium',
  semibold: 'Inter_600SemiBold',
  bold: 'Inter_700Bold',
  extraBold: 'Inter_800ExtraBold',
} as const;

const ink = '#18191C';
const muted = '#777B82';

type Weight = keyof typeof fonts;

/**
 * Builds a text style from mockup values. `size`, `letterSpacing` and `lineHeight` are given in
 * mockup pixels; line height defaults to Inter's natural 1.21 so stacked text keeps its rhythm.
 */
export function font(
  size: number,
  weight: Weight = 'regular',
  options: { color?: string; letterSpacing?: number; lineHeight?: number } = {},
): TextStyle {
  return {
    fontFamily: fonts[weight],
    fontSize: s(size),
    lineHeight: s(options.lineHeight ?? Math.round(size * 1.21 * 2) / 2),
    letterSpacing: options.letterSpacing != null ? options.letterSpacing * (s(100) / 100) : undefined,
    color: options.color ?? ink,
  };
}

const tabular = ['tabular-nums'] as TextStyle['fontVariant'];

export const typography = {
  hero: font(37, 'extraBold', { letterSpacing: -1.8, lineHeight: 38 }),
  display: font(31, 'extraBold', { letterSpacing: -1.3, lineHeight: 34 }),
  title: font(31, 'extraBold', { letterSpacing: -1.3, lineHeight: 34 }),
  headline: font(20, 'bold', { letterSpacing: -0.6, lineHeight: 25 }),
  section: font(18, 'bold', { letterSpacing: -0.55, lineHeight: 22 }),
  cardTitle: font(14, 'bold', { letterSpacing: -0.2, lineHeight: 18 }),
  eyebrow: {
    ...font(10, 'bold', { letterSpacing: 1.4, lineHeight: 13, color: '#858A91' }),
    textTransform: 'uppercase' as const,
  },
  wordmark: font(28, 'extraBold', { letterSpacing: -1.8, lineHeight: 34 }),
  body: font(13, 'regular', { lineHeight: 19, color: muted }),
  bodyStrong: font(13, 'semibold', { lineHeight: 18 }),
  caption: font(11, 'regular', { lineHeight: 15, color: muted }),
  captionStrong: font(11, 'bold', { lineHeight: 15 }),
  button: font(12, 'bold', { lineHeight: 16 }),
  overlay: font(24, 'extraBold', { letterSpacing: 1.2, lineHeight: 28 }),
  counter: { ...font(12, 'bold', { lineHeight: 16 }), fontVariant: tabular },
  stat: { ...font(25, 'bold', { letterSpacing: -0.8, lineHeight: 30 }), fontVariant: tabular },
  statSmall: { ...font(20, 'bold', { letterSpacing: -0.7, lineHeight: 24 }), fontVariant: tabular },
} as const;
