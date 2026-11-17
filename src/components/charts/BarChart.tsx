import { StyleSheet, Text, View } from 'react-native';

import { colors, font, s } from '@/theme';

export interface Bar {
  key: string;
  label: string;
  value: number;
  display: string;
}

/** Horizontal bars: readable labels and values at any count, no axis guessing. */
export function BarChart({
  bars,
  color = colors.blue,
  valueWidth = 34,
}: {
  bars: Bar[];
  color?: string;
  /** Width of the value column in mockup pixels; widen it for byte sizes. */
  valueWidth?: number;
}) {
  const max = Math.max(1, ...bars.map((bar) => bar.value));
  return (
    <View style={styles.wrap}>
      {bars.map((bar) => (
        <View key={bar.key} style={styles.row} accessible accessibilityLabel={`${bar.label}: ${bar.display}`}>
          <Text style={styles.label} numberOfLines={1}>
            {bar.label}
          </Text>
          <View style={styles.track}>
            <View style={[styles.fill, { width: `${(bar.value / max) * 100}%`, backgroundColor: color }]} />
          </View>
          <Text style={[styles.value, { width: s(valueWidth) }]} numberOfLines={1}>
            {bar.display}
          </Text>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    gap: s(18),
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: s(12),
  },
  label: {
    ...font(11, 'bold', { lineHeight: 13.5 }),
    width: s(33),
    fontVariant: ['tabular-nums'],
  },
  track: {
    flex: 1,
    height: s(8),
    borderRadius: s(20),
    backgroundColor: colors.barTrack,
    overflow: 'hidden',
  },
  fill: {
    height: '100%',
    borderRadius: s(20),
  },
  value: {
    ...font(10, 'regular', { lineHeight: 12, color: '#848890' }),
    textAlign: 'right',
    fontVariant: ['tabular-nums'],
  },
});
