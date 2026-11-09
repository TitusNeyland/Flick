export const colors = {
  electricBlue: '#5271FF',
  electricBlueDark: '#3D5CF0',
  vibrantCoral: '#FF6B6B',
  coralDark: '#E85A5A',
  freshLime: '#B9F45D',
  limeInk: '#1F3B0A',
  sunshineYellow: '#FFD85A',
  warmCream: '#FFF9EF',
  creamDark: '#F3E8D6',
  pureWhite: '#FFFFFF',
  darkCharcoal: '#191919',
  mutedGray: '#777777',
  softBorder: '#EAE7E1',
  letterbox: '#141414',
  overlayKeep: 'rgba(185, 244, 93, 0.92)',
  overlayDelete: 'rgba(255, 107, 107, 0.92)',
  scrim: 'rgba(25, 25, 25, 0.72)',
  disabled: '#D9D4CB',
  disabledText: '#9A958C',
} as const;

export type ColorName = keyof typeof colors;
