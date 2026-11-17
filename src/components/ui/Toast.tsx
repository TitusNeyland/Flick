import { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';
import Animated, { FadeInDown, FadeOutDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { colors, radii, shadows, typography } from '@/theme';

export interface ToastMessage {
  text: string;
  actionLabel?: string;
  onAction?: () => void;
}

export function useToast(bottomOffset = 24) {
  const [message, setMessage] = useState<ToastMessage | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const insets = useSafeAreaInsets();

  const show = useCallback((next: ToastMessage) => {
    if (timer.current) {
      clearTimeout(timer.current);
    }
    setMessage(next);
    timer.current = setTimeout(() => setMessage(null), 3600);
  }, []);

  useEffect(
    () => () => {
      if (timer.current) {
        clearTimeout(timer.current);
      }
    },
    [],
  );

  const element = message ? (
    <Animated.View
      key={message.text}
      entering={FadeInDown.springify().damping(18)}
      exiting={FadeOutDown.duration(160)}
      style={[styles.toast, shadows.tabBar, { bottom: Math.max(insets.bottom, 12) + bottomOffset }]}
      accessibilityLiveRegion="polite"
    >
      <Text style={styles.text} numberOfLines={2}>
        {message.text}
      </Text>
      {message.actionLabel && message.onAction ? (
        <Pressable
          onPress={() => {
            setMessage(null);
            message.onAction?.();
          }}
          accessibilityRole="button"
          hitSlop={8}
        >
          <Text style={styles.action}>{message.actionLabel}</Text>
        </Pressable>
      ) : null}
    </Animated.View>
  ) : null;

  return { toast: element, showToast: show };
}

const styles = StyleSheet.create({
  toast: {
    position: 'absolute',
    left: 16,
    right: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 18,
    paddingVertical: 14,
    borderRadius: radii.lg,
    backgroundColor: colors.charcoal,
  },
  text: {
    ...typography.captionStrong,
    color: colors.white,
    flex: 1,
  },
  action: {
    ...typography.captionStrong,
    color: colors.lime,
  },
});
