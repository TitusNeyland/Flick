import { type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Info } from 'lucide-react-native';

import { colors, gutter, s, typography } from '@/theme';

interface NoticeProps {
  title?: string;
  message: string;
  tone?: 'info' | 'warning' | 'success';
  icon?: ReactNode;
  actionLabel?: string;
  onAction?: () => void;
}

const TONE = {
  info: { bg: colors.blueTint, ink: colors.blueDeep },
  warning: { bg: colors.yellowTint, ink: colors.yellowInk },
  success: { bg: colors.limeTint, ink: colors.limeInk },
} as const;

export function Notice({ title, message, tone = 'info', icon, actionLabel, onAction }: NoticeProps) {
  const palette = TONE[tone];
  return (
    <View style={[styles.wrap, { backgroundColor: palette.bg }]} accessibilityRole="summary">
      <View style={styles.icon}>{icon ?? <Info color={palette.ink} size={18} strokeWidth={2.4} />}</View>
      <View style={styles.copy}>
        {title ? <Text style={[styles.title, { color: palette.ink }]}>{title}</Text> : null}
        <Text style={[styles.message, { color: palette.ink }]}>{message}</Text>
        {actionLabel && onAction ? (
          <Pressable onPress={onAction} accessibilityRole="button" hitSlop={8}>
            <Text style={[styles.action, { color: palette.ink }]}>{actionLabel}</Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    flexDirection: 'row',
    gap: s(8),
    paddingVertical: s(12),
    paddingHorizontal: s(10),
    borderRadius: s(12),
    marginHorizontal: gutter,
  },
  icon: {
    paddingTop: 1,
  },
  copy: {
    flex: 1,
    gap: 2,
  },
  title: {
    ...typography.captionStrong,
  },
  message: {
    ...typography.caption,
  },
  action: {
    ...typography.captionStrong,
    marginTop: 6,
    textDecorationLine: 'underline',
  },
});
