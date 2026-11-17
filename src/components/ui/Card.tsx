import { type ReactNode } from 'react';
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';

import { lightImpact } from '@/services/haptics';
import { colors, radii, s, springs } from '@/theme';

interface CardProps {
  children: ReactNode;
  onPress?: () => void;
  style?: StyleProp<ViewStyle>;
  tone?: 'surface' | 'blue' | 'coral' | 'lime' | 'yellow' | 'ink' | 'sunken';
  accessibilityLabel?: string;
  accessibilityHint?: string;
  disabled?: boolean;
}

const TONES: Record<NonNullable<CardProps['tone']>, string> = {
  surface: colors.surface,
  blue: colors.blue,
  coral: colors.coral,
  lime: colors.lime,
  yellow: colors.yellow,
  ink: colors.charcoal,
  sunken: colors.surfaceSunken,
};

export function Card({
  children,
  onPress,
  style,
  tone = 'surface',
  accessibilityLabel,
  accessibilityHint,
  disabled,
}: CardProps) {
  const scale = useSharedValue(1);
  const animated = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  const body = [
    styles.card,
    tone === 'surface' ? styles.bordered : null,
    { backgroundColor: TONES[tone] },
    style,
  ];

  if (!onPress) {
    return <View style={body}>{children}</View>;
  }

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityHint={accessibilityHint}
      disabled={disabled}
      onPressIn={() => {
        scale.value = withSpring(0.975, springs.press);
      }}
      onPressOut={() => {
        scale.value = withSpring(1, springs.snappy);
      }}
      onPress={() => {
        void lightImpact();
        onPress();
      }}
    >
      <Animated.View style={[body, animated]}>{children}</Animated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: radii.lg,
    padding: s(14),
    overflow: 'hidden',
  },
  bordered: {
    borderWidth: 1,
    borderColor: colors.border,
  },
});
