import { type ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';

import { lightImpact } from '@/services/haptics';
import { colors, s, springs } from '@/theme';

import { Icon } from './ui/Icon';

interface CircleButtonProps {
  onPress: () => void;
  disabled?: boolean;
  size: number;
  backgroundColor: string;
  bordered?: boolean;
  accessibilityLabel: string;
  children: ReactNode;
}

function CircleButton({
  onPress,
  disabled = false,
  size,
  backgroundColor,
  bordered = false,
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
          { width: s(size), height: s(size), borderRadius: s(size) / 2, backgroundColor },
          bordered && styles.bordered,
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
        size={64}
        backgroundColor={colors.coral}
        onPress={onDelete}
        disabled={disabled}
        accessibilityLabel="Delete photo"
      >
        <Icon name="x" size={30} color={colors.white} strokeWidth={2.5} />
      </CircleButton>
      <CircleButton
        size={49}
        backgroundColor={colors.white}
        bordered
        onPress={onUndo}
        disabled={!canUndo}
        accessibilityLabel="Undo last decision"
      >
        <Icon name="undo" size={22} color={colors.iconMuted} strokeWidth={1.9} />
      </CircleButton>
      <CircleButton
        size={64}
        backgroundColor={colors.lime}
        onPress={onKeep}
        disabled={disabled}
        accessibilityLabel="Keep photo"
      >
        <Icon name="check" size={31} color={colors.keepCheck} strokeWidth={2.6} />
      </CircleButton>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: s(25),
  },
  circle: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  bordered: {
    borderWidth: 1,
    borderColor: '#ECE9E5',
  },
  disabled: {
    opacity: 0.45,
  },
});
