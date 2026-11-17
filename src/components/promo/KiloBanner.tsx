import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  FadeIn,
  FadeInDown,
  FadeOut,
  FadeOutDown,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';

import { Icon } from '@/components/ui/Icon';
import { KILO } from '@/features/promo/crossPromo';
import { openPromotedApp } from '@/features/promo/openPromotedApp';
import { lightImpact } from '@/services/haptics';
import { font, gutter, s } from '@/theme';

import { KILO_BANNER_HEADLINE, KILO_COLORS, KiloAppIcon, KiloHeadline } from './kiloBrand';

/**
 * A slim Kilo banner pinned just above the tab bar. It sits below the Keep and Delete buttons,
 * so it never covers the card or blocks a swipe.
 */
export function KiloBanner({
  bottom,
  ceiling,
  reduceMotion,
  onClose,
}: {
  bottom: number;
  /**
   * Where the Keep/Delete buttons end, in the same coordinates as the banner's parent. The hop
   * rises to just below this line and never covers the buttons, so nobody taps the ad by mistake.
   */
  ceiling: number | null;
  reduceMotion: boolean;
  onClose: () => void;
}) {
  const [top, setTop] = useState<number | null>(null);
  const height =
    ceiling != null && top != null ? Math.min(HOP_MAX, Math.max(0, top - ceiling - HOP_CLEARANCE)) : HOP_UNMEASURED;

  // A bouncy double hop every second and a half while the banner is up: a high hop right up to
  // the buttons, a squash on landing, then a smaller second hop.
  const lift = useSharedValue(0);
  const squash = useSharedValue(1);
  useEffect(() => {
    if (reduceMotion) {
      return;
    }
    const up = { easing: Easing.out(Easing.quad) };
    const down = { easing: Easing.in(Easing.quad) };
    // Both sequences last HOP_CYCLE_MS so they stay in step on every repeat.
    lift.value = withDelay(
      HOP_FIRST_MS,
      withRepeat(
        withSequence(
          withTiming(-height, { duration: 230, ...up }),
          withTiming(0, { duration: 210, ...down }),
          withTiming(-height * 0.4, { duration: 150, ...up }),
          withTiming(0, { duration: 150, ...down }),
          withTiming(0, { duration: HOP_CYCLE_MS - 740 }),
        ),
        -1,
      ),
    );
    squash.value = withDelay(
      HOP_FIRST_MS,
      withRepeat(
        withSequence(
          withTiming(1, { duration: 440 }),
          withTiming(0.86, { duration: 60 }),
          withTiming(1, { duration: 90 }),
          withTiming(1, { duration: 150 }),
          withTiming(0.94, { duration: 50 }),
          withTiming(1, { duration: 90 }),
          withTiming(1, { duration: HOP_CYCLE_MS - 880 }),
        ),
        -1,
      ),
    );
    return () => {
      cancelAnimation(lift);
      cancelAnimation(squash);
      lift.value = 0;
      squash.value = 1;
    };
  }, [height, lift, reduceMotion, squash]);
  const hopStyle = useAnimatedStyle(() => ({
    transform: [
      { translateY: lift.value },
      // Squashing only ever makes the banner shorter, so it can't reach the buttons.
      { scaleY: squash.value },
      { scaleX: 1 + (1 - squash.value) * 0.4 },
    ],
  }));

  return (
    // The outer view slides in and out; the inner one hops, so the two animations never fight.
    <Animated.View
      entering={reduceMotion ? FadeIn.duration(160) : FadeInDown.springify().damping(14).stiffness(190).mass(0.8)}
      exiting={reduceMotion ? FadeOut.duration(140) : FadeOutDown.duration(200)}
      onLayout={(event) => setTop(event.nativeEvent.layout.y)}
      style={[styles.anchor, { bottom }]}
    >
      <Animated.View style={[styles.wrap, hopStyle]}>
        <Pressable
          onPress={() => {
            void lightImpact();
            onClose();
            void openPromotedApp(KILO);
          }}
          accessibilityRole="button"
          accessibilityLabel={`${KILO_BANNER_HEADLINE.join('')} From the makers of Flick. Opens kilosplit.com`}
          style={({ pressed }) => [styles.banner, pressed && styles.pressed]}
        >
          <KiloAppIcon size={30} />
          <View style={styles.flex}>
            <KiloHeadline parts={KILO_BANNER_HEADLINE} size={11.5} numberOfLines={1} />
            <Text style={styles.sub} numberOfLines={1} maxFontSizeMultiplier={1.2}>
              Shared subscriptions & bills, handled together.
            </Text>
          </View>
          <View style={styles.get}>
            <Text style={styles.getText} maxFontSizeMultiplier={1.2}>
              Get
            </Text>
          </View>
        </Pressable>
        <Pressable
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel="Close the Kilo banner"
          hitSlop={10}
          style={styles.close}
        >
          <Icon name="x" size={11} color={KILO_COLORS.muted} strokeWidth={2.2} />
        </Pressable>
      </Animated.View>
    </Animated.View>
  );
}

/** The hop rises through the room up to the buttons, less a small gap, capped at HOP_MAX. */
const HOP_UNMEASURED = s(3);
const HOP_MAX = s(28);
const HOP_CLEARANCE = s(1.5);
/** First hop shortly after the banner lands, then one double hop per cycle. */
const HOP_FIRST_MS = 700;
const HOP_CYCLE_MS = 1500;

const styles = StyleSheet.create({
  anchor: {
    position: 'absolute',
    left: gutter,
    right: gutter,
  },
  wrap: {
    // Squash toward the bottom edge, as if landing on the floor.
    transformOrigin: 'bottom',
    flexDirection: 'row',
    alignItems: 'center',
    height: s(40),
    borderRadius: s(12),
    backgroundColor: KILO_COLORS.ink,
    paddingRight: s(8),
  },
  banner: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: s(9),
    height: '100%',
    paddingLeft: s(5),
    paddingRight: s(4),
  },
  pressed: {
    opacity: 0.75,
  },
  flex: {
    flex: 1,
  },
  sub: {
    ...font(9, 'regular', { lineHeight: 11, color: KILO_COLORS.muted }),
    marginTop: s(1),
  },
  get: {
    paddingVertical: s(5),
    paddingHorizontal: s(13),
    borderRadius: s(14),
    backgroundColor: KILO_COLORS.purpleDeep,
  },
  getText: {
    ...font(11, 'bold', { lineHeight: 13.5, color: '#FFFFFF' }),
  },
  close: {
    width: s(20),
    height: s(20),
    alignItems: 'center',
    justifyContent: 'center',
  },
});
