import { Pressable, StyleSheet, Text, View } from 'react-native';

import { colors, font, gutter, s } from '@/theme';

interface SectionHeaderProps {
  title: string;
  subtitle?: string;
  actionLabel?: string;
  onAction?: () => void;
  /** Drops the top margin when the element above already carries the gap (CSS margins collapse). */
  tight?: boolean;
}

export function SectionHeader({ title, subtitle, actionLabel, onAction, tight = false }: SectionHeaderProps) {
  return (
    <View style={[styles.wrap, tight && styles.tight]}>
      <View style={styles.row}>
        <Text style={styles.title} accessibilityRole="header" numberOfLines={1}>
          {title}
        </Text>
        {actionLabel && onAction ? (
          <Pressable onPress={onAction} accessibilityRole="button" hitSlop={12}>
            <Text style={styles.action}>{actionLabel}</Text>
          </Pressable>
        ) : null}
      </View>
      {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    paddingHorizontal: gutter,
    marginTop: s(12),
    marginBottom: s(12),
  },
  tight: {
    marginTop: 0,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    gap: s(12),
  },
  title: {
    ...font(18, 'bold', { letterSpacing: -0.55, lineHeight: 22 }),
    flexShrink: 1,
  },
  subtitle: {
    ...font(11, 'regular', { lineHeight: 15, color: colors.textMuted }),
    marginTop: s(3),
  },
  action: {
    ...font(11, 'bold', { lineHeight: 14, color: colors.blue }),
  },
});
