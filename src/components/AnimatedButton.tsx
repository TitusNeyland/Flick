import { type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';

import { lightImpact } from '@/services/haptics';
import { colors, radii, springs, typography } from '@/theme';

interface AnimatedButtonProps {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  variant?: 'primary' | 'danger' | 'ghost' | 'lime';
  icon?: ReactNode;
  accessibilityHint?: string;
  style?: StyleProp<ViewStyle>;
}

export function AnimatedButton({
  label,
  onPress,
  disabled = false,
  variant = 'primary',
  icon,
  accessibilityHint,
  style,
}: AnimatedButtonProps) {
  const scale = useSharedValue(1);
  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPressIn={() => {
        scale.value = withSpring(0.96, springs.press);
      }}
      onPressOut={() => {
        scale.value = withSpring(1, springs.snappy);
      }}
      onPress={() => {
        void lightImpact();
        onPress();
      }}
    >
      <Animated.View
        style={[
          styles.base,
          variant === 'primary' && styles.primary,
          variant === 'danger' && styles.danger,
          variant === 'ghost' && styles.ghost,
          variant === 'lime' && styles.lime,
          disabled && styles.disabled,
          animatedStyle,
          style,
        ]}
      >
        {icon}
        <Text
          style={[
            styles.label,
            variant === 'ghost' && styles.ghostLabel,
            variant === 'lime' && styles.limeLabel,
            disabled && styles.disabledLabel,
          ]}
        >
          {label}
        </Text>
      </Animated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    minHeight: 56,
    borderRadius: radii.md,
    paddingHorizontal: 22,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  primary: {
    backgroundColor: colors.electricBlue,
  },
  danger: {
    backgroundColor: colors.vibrantCoral,
  },
  lime: {
    backgroundColor: colors.freshLime,
  },
  ghost: {
    backgroundColor: 'transparent',
  },
  disabled: {
    backgroundColor: colors.disabled,
  },
  label: {
    ...typography.button,
    color: colors.pureWhite,
  },
  ghostLabel: {
    color: colors.darkCharcoal,
  },
  limeLabel: {
    color: colors.limeInk,
  },
  disabledLabel: {
    color: colors.disabledText,
  },
});
