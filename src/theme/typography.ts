export const fonts = {
  regular: 'PlusJakartaSans_400Regular',
  medium: 'PlusJakartaSans_500Medium',
  semibold: 'PlusJakartaSans_600SemiBold',
  bold: 'PlusJakartaSans_700Bold',
  extraBold: 'PlusJakartaSans_800ExtraBold',
} as const;

export const typography = {
  display: {
    fontFamily: fonts.extraBold,
    fontSize: 34,
    lineHeight: 40,
    letterSpacing: -0.8,
    color: '#191919',
  },
  title: {
    fontFamily: fonts.extraBold,
    fontSize: 28,
    lineHeight: 34,
    letterSpacing: -0.5,
    color: '#191919',
  },
  headline: {
    fontFamily: fonts.bold,
    fontSize: 22,
    lineHeight: 28,
    letterSpacing: -0.3,
    color: '#191919',
  },
  wordmark: {
    fontFamily: fonts.extraBold,
    fontSize: 22,
    lineHeight: 26,
    letterSpacing: -0.6,
    color: '#191919',
  },
  body: {
    fontFamily: fonts.medium,
    fontSize: 16,
    lineHeight: 24,
    color: '#777777',
  },
  bodyStrong: {
    fontFamily: fonts.semibold,
    fontSize: 16,
    lineHeight: 22,
    color: '#191919',
  },
  caption: {
    fontFamily: fonts.medium,
    fontSize: 13,
    lineHeight: 18,
    color: '#777777',
  },
  button: {
    fontFamily: fonts.bold,
    fontSize: 17,
    lineHeight: 22,
    letterSpacing: -0.2,
  },
  overlay: {
    fontFamily: fonts.extraBold,
    fontSize: 28,
    lineHeight: 32,
    letterSpacing: 1.4,
  },
  counter: {
    fontFamily: fonts.bold,
    fontSize: 15,
    lineHeight: 20,
    fontVariant: ['tabular-nums'] as const,
    color: '#191919',
  },
  stat: {
    fontFamily: fonts.extraBold,
    fontSize: 32,
    lineHeight: 38,
    fontVariant: ['tabular-nums'] as const,
    letterSpacing: -0.6,
    color: '#191919',
  },
} as const;
