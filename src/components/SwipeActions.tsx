import { type ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Check, Trash2, Undo2 } from 'lucide-react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';

import { lightImpact } from '@/services/haptics';
import { colors, shadows, springs } from '@/theme';

interface CircleButtonProps {
  onPress: () => void;
  disabled?: boolean;
  size: number;
  backgroundColor: string;
  accessibilityLabel: string;
  children: ReactNode;
}

function CircleButton({
  onPress,
  disabled = false,
  size,
  backgroundColor,
  accessibilityLabel,
  children,
}: CircleButtonProps) {
  const scale = useSharedValue(1);
  const style = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled }}
      disabled={disabled}
      hitSlop={8}
      onPressIn={() => {
        scale.value = withSpring(0.9, springs.press);
      }}
      onPressOut={() => {
        scale.value = withSpring(1, springs.snappy);
      }}
      onPress={() => {
        if (disabled) {
          return;
        }
        void lightImpact();
        onPress();
      }}
    >
      <Animated.View
        style={[
          styles.circle,
          shadows.button,
          { width: size, height: size, borderRadius: size / 2, backgroundColor },
          disabled && styles.disabled,
          style,
        ]}
      >
        {children}
      </Animated.View>
    </Pressable>
  );
}

interface SwipeActionsProps {
  onDelete: () => void;
  onKeep: () => void;
  onUndo: () => void;
  canUndo: boolean;
  disabled?: boolean;
}

export function SwipeActions({
  onDelete,
  onKeep,
  onUndo,
  canUndo,
  disabled = false,
}: SwipeActionsProps) {
  return (
    <View style={styles.row}>
      <CircleButton
        size={68}
        backgroundColor={colors.vibrantCoral}
        onPress={onDelete}
        disabled={disabled}
        accessibilityLabel="Delete photo"
      >
        <Trash2 color={colors.pureWhite} size={28} strokeWidth={2.4} />
      </CircleButton>
      <CircleButton
        size={52}
        backgroundColor={colors.pureWhite}
        onPress={onUndo}
        disabled={disabled || !canUndo}
        accessibilityLabel="Undo last decision"
      >
        <Undo2
          color={canUndo ? colors.darkCharcoal : colors.disabledText}
          size={22}
          strokeWidth={2.4}
        />
      </CircleButton>
      <CircleButton
        size={68}
        backgroundColor={colors.freshLime}
        onPress={onKeep}
        disabled={disabled}
        accessibilityLabel="Keep photo"
      >
        <Check color={colors.limeInk} size={30} strokeWidth={2.8} />
      </CircleButton>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 22,
    paddingTop: 8,
    paddingBottom: 4,
  },
  circle: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  disabled: {
    opacity: 0.45,
  },
});
