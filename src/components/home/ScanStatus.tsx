import { memo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeIn, FadeOut } from 'react-native-reanimated';

import { useScan } from '@/features/library/LibraryProvider';
import { SCAN_STAGE_LABELS } from '@/features/library/scanLabels';
import { colors, font, s } from '@/theme';
import { formatCount } from '@/utils/format';

import { ProgressBar } from '../ui/ProgressBar';

export const ScanStatus = memo(function ScanStatus() {
  const { scan, cancelScan } = useScan();

  if (!scan.running || !scan.stage) {
    return null;
  }

  const ratio = scan.total > 0 ? scan.done / scan.total : 0;

  return (
    <Animated.View entering={FadeIn} exiting={FadeOut} style={styles.wrap} accessibilityLiveRegion="polite">
      <View style={styles.row}>
        <Text style={styles.title} numberOfLines={1}>
          {SCAN_STAGE_LABELS[scan.stage]}…
        </Text>
        <Pressable onPress={cancelScan} accessibilityRole="button" hitSlop={8}>
          <Text style={styles.action}>Pause</Text>
        </Pressable>
      </View>
      <ProgressBar value={ratio} height={s(4)} />
      <Text style={styles.caption}>
        {scan.total > 0 ? `${formatCount(scan.done)} of ${formatCount(scan.total)}` : 'Getting started'} · results
        appear as they are ready · nothing is uploaded
      </Text>
    </Animated.View>
  );
});

const styles = StyleSheet.create({
  wrap: {
    paddingVertical: s(12),
    paddingHorizontal: s(13),
    borderRadius: s(13),
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    gap: s(8),
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: s(10),
  },
  title: {
    ...font(12, 'bold', { lineHeight: 15 }),
    flexShrink: 1,
  },
  action: {
    ...font(11, 'bold', { lineHeight: 14, color: colors.blue }),
  },
  caption: {
    ...font(10, 'regular', { lineHeight: 13, color: colors.textMuted }),
  },
});
