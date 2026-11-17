import { StyleSheet, Text, View } from 'react-native';

import { font, s } from '@/theme';

/** Kilo's own look, taken from its ad campaign: white type with a violet accent on dark photos. */
export const KILO_COLORS = {
  purple: '#A764FA',
  purpleDeep: '#8A4BE0',
  ink: '#150E21',
  muted: '#B9B3C6',
  /** The square on Kilo's app icon is a deeper indigo than the campaign violet. */
  iconIndigo: '#554BE8',
};

/** The swipe banner's line, as [white part, violet part]. */
export const KILO_BANNER_HEADLINE: [string, string] = ['Split your subscriptions ', 'with Kilo.'];

export const KILO_TAGLINE = 'Shared subscriptions & bills, handled together.';

export interface KiloAd {
  key: string;
  /** The full ad, cropped to 5:6 so every slide in the carousel is the same height. */
  image: number;
  /** What the ad says, for screen readers (the words are part of the picture). */
  label: string;
}

/** The ads in the Home carousel. Each is the finished artwork with its own headline. */
export const KILO_ADS: readonly [KiloAd, ...KiloAd[]] = [
  {
    key: 'split',
    image: require('../../../assets/promo/kilo-ad-split.jpg') as number,
    label: 'Split subscriptions, all in one place.',
  },
  {
    key: 'sky',
    image: require('../../../assets/promo/kilo-ad-sky.jpg') as number,
    label: 'More than a payment app. A simpler way to share bills.',
  },
  {
    key: 'ocean',
    image: require('../../../assets/promo/kilo-ad-ocean.jpg') as number,
    label: 'Is everything turning into a subscription? Download Kilo to stay above water.',
  },
  {
    key: 'wallets',
    image: require('../../../assets/promo/kilo-ad-wallets.jpg') as number,
    label: 'One subscription. Two wallets. Share the subscription. Split the cost.',
  },
];

/** Width ÷ height of every ad image. */
export const KILO_AD_ASPECT = 5 / 6;

/**
 * "Kilo" with the square violet full stop from the campaign. The square sits on the baseline,
 * which in Inter at this line height is about 0.18em above the bottom of the line box.
 */
export function KiloWordmark({
  size,
  color = '#FFFFFF',
  dotColor = KILO_COLORS.purple,
  roundDot = false,
}: {
  size: number;
  color?: string;
  dotColor?: string;
  /** The ocean ad uses a round full stop; the earlier campaign uses a square one. */
  roundDot?: boolean;
}) {
  const dot = s(size * 0.2);
  return (
    <View style={styles.wordmarkRow} accessible accessibilityLabel="Kilo">
      <Text
        style={font(size, 'bold', { letterSpacing: -size * 0.045, lineHeight: size * 1.1, color })}
        maxFontSizeMultiplier={1}
      >
        Kilo
      </Text>
      <View
        style={{
          width: dot,
          height: dot,
          marginLeft: s(size * 0.06),
          marginBottom: s(size * 0.185),
          borderRadius: roundDot ? dot / 2 : 0,
          backgroundColor: dotColor,
        }}
      />
    </View>
  );
}

/**
 * Kilo's App Store icon, drawn in code so it stays sharp at any size: black "Kilo" on white
 * with an indigo square dropped just below the baseline.
 */
export function KiloAppIcon({ size }: { size: number }) {
  const px = s(size);
  const type = size * 0.35;
  const dot = s(size * 0.076);
  return (
    <View
      style={[styles.icon, { width: px, height: px, borderRadius: px * 0.2237 }]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <View style={[styles.wordmarkRow, { marginLeft: s(size * 0.07) }]}>
        <Text
          style={font(type, 'bold', { letterSpacing: -type * 0.03, lineHeight: type, color: '#000000' })}
          maxFontSizeMultiplier={1}
        >
          Kilo
        </Text>
        <View
          style={{
            width: dot,
            height: dot,
            marginLeft: s(size * 0.03),
            marginBottom: -s(size * 0.03),
            backgroundColor: KILO_COLORS.iconIndigo,
          }}
        />
      </View>
    </View>
  );
}

/** A headline in white with its second half in Kilo violet. */
export function KiloHeadline({
  parts,
  size,
  numberOfLines,
}: {
  parts: [string, string];
  size: number;
  numberOfLines?: number;
}) {
  return (
    <Text
      numberOfLines={numberOfLines}
      // On narrow phones a one-line headline shrinks a little instead of cutting off.
      adjustsFontSizeToFit={numberOfLines === 1}
      minimumFontScale={0.85}
      maxFontSizeMultiplier={1.25}
      style={font(size, 'bold', { letterSpacing: -size * 0.035, lineHeight: size * 1.12, color: '#FFFFFF' })}
    >
      {parts[0]}
      <Text style={styles.dot}>{parts[1]}</Text>
    </Text>
  );
}

const styles = StyleSheet.create({
  wordmarkRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
  },
  icon: {
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  dot: {
    color: KILO_COLORS.purple,
  },
});
