import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSpring,
} from 'react-native-reanimated';

import { colors, radii, springs } from '@/theme';

function MiniPhoto({
  rotate,
  color,
  offsetX,
  delay,
  reduceMotion,
}: {
  rotate: string;
  color: string;
  offsetX: number;
  delay: number;
  reduceMotion: boolean;
}) {
  const appear = useSharedValue(reduceMotion ? 1 : 0);

  useEffect(() => {
    appear.value = reduceMotion
      ? 1
      : withDelay(delay, withSpring(1, springs.gentle));
  }, [appear, delay, reduceMotion]);

  const style = useAnimatedStyle(() => ({
    opacity: appear.value,
    transform: [
      { translateY: (1 - appear.value) * 18 },
      { translateX: offsetX },
      { rotate },
      { scale: 0.92 + appear.value * 0.08 },
    ],
  }));

  return (
    <Animated.View style={[styles.card, { backgroundColor: color }, style]}>
      <View style={styles.sky} />
      <View style={[styles.sun, { backgroundColor: colors.sunshineYellow }]} />
      <View style={styles.hill} />
    </Animated.View>
  );
}

export function CardStackIllustration({ reduceMotion = false }: { reduceMotion?: boolean }) {
  return (
    <View style={styles.stage} accessibilityElementsHidden>
      <MiniPhoto
        rotate="-14deg"
        color={colors.vibrantCoral}
        offsetX={-38}
        delay={80}
        reduceMotion={reduceMotion}
      />
      <MiniPhoto
        rotate="11deg"
        color={colors.electricBlue}
        offsetX={42}
        delay={160}
        reduceMotion={reduceMotion}
      />
      <MiniPhoto
        rotate="-3deg"
        color={colors.freshLime}
        offsetX={0}
        delay={240}
        reduceMotion={reduceMotion}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  stage: {
    width: 280,
    height: 230,
    alignItems: 'center',
    justifyContent: 'center',
  },
  card: {
    position: 'absolute',
    width: 138,
    height: 176,
    borderRadius: radii.lg,
    padding: 10,
    overflow: 'hidden',
  },
  sky: {
    flex: 1,
    backgroundColor: 'rgba(255,255,255,0.35)',
    borderRadius: 16,
  },
  sun: {
    position: 'absolute',
    width: 28,
    height: 28,
    borderRadius: 14,
    top: 22,
    right: 22,
  },
  hill: {
    position: 'absolute',
    left: -10,
    right: -10,
    bottom: 10,
    height: 54,
    borderTopLeftRadius: 80,
    borderTopRightRadius: 80,
    backgroundColor: 'rgba(25,25,25,0.12)',
  },
});
