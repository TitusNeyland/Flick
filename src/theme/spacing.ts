import { s } from './scale';

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
  xxxl: 32,
  huge: 40,
} as const;

/** Corner radii measured from the mockups: chips, rows/buttons, cards, feature cards. */
export const radii = {
  sm: s(11),
  md: s(13),
  lg: s(16),
  xl: s(21),
  pill: 999,
  full: 999,
} as const;

/** Horizontal page margin used by every screen in the mockups. */
export const gutter = s(20);

export const hitSlop = {
  top: 10,
  bottom: 10,
  left: 10,
  right: 10,
} as const;
