import { StyleSheet, Text, View } from 'react-native';

import { colors, radii, typography } from '@/theme';
import { formatCount } from '@/utils/format';

interface StatTileProps {
  label: string;
  value: number;
  accent: string;
}

export function StatTile({ label, value, accent }: StatTileProps) {
  return (
    <View style={styles.tile}>
      <View style={[styles.dot, { backgroundColor: accent }]} />
      <Text style={styles.value}>{formatCount(value)}</Text>
      <Text style={styles.label}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  tile: {
    flex: 1,
    backgroundColor: colors.pureWhite,
    borderRadius: radii.md,
    paddingVertical: 16,
    paddingHorizontal: 10,
    alignItems: 'center',
    gap: 4,
  },
  dot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    marginBottom: 6,
  },
  value: {
    ...typography.stat,
    fontSize: 26,
    lineHeight: 32,
  },
  label: {
    ...typography.caption,
    fontSize: 12,
  },
});
