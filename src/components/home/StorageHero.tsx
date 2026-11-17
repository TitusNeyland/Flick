import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import { ChevronRight, HardDrive } from 'lucide-react-native';

import { formatBytes, type StorageSummary } from '@/domain/storage';
import type { DeviceStorage } from '@/hooks/useDeviceStorage';
import { colors, radii, shadows, typography } from '@/theme';
import { countLabel, formatCount } from '@/utils/format';

interface StorageHeroProps {
  summary: StorageSummary;
  device: DeviceStorage | null;
  sizesAvailable: boolean;
  onPress: () => void;
}

function sizeLine(bytes: number, unsized: number, sizesAvailable: boolean): string {
  if (!sizesAvailable) {
    return 'Size unavailable';
  }
  if (bytes === 0 && unsized > 0) {
    return 'Measuring…';
  }
  return `≈ ${formatBytes(bytes)}${unsized > 0 ? '+' : ''}`;
}

export function StorageHero({ summary, device, sizesAvailable, onPress }: StorageHeroProps) {
  const { total, pending, removed } = summary;
  const measuredAll = total.unsized === 0;

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel="Open storage insights"
      style={[styles.card, shadows.raised]}
    >
      <View style={styles.top}>
        <Text style={styles.eyebrow}>Your media</Text>
        <ChevronRight color="rgba(255,255,255,0.8)" size={20} strokeWidth={2.4} />
      </View>
      <Animated.Text key={`${total.bytes}-${total.unsized}`} entering={FadeIn.duration(260)} style={styles.size}>
        {sizesAvailable && total.bytes > 0 ? `≈ ${formatBytes(total.bytes)}` : formatCount(total.count)}
      </Animated.Text>
      <Text style={styles.sizeCaption}>
        {sizesAvailable && total.bytes > 0
          ? measuredAll
            ? `across ${countLabel(total.count, 'item')}`
            : `measured so far · ${formatCount(total.unsized)} still to measure`
          : sizesAvailable
            ? 'items in your library · measuring sizes'
            : 'items in your library'}
      </Text>

      <View style={styles.row}>
        <View style={styles.cell}>
          <Text style={styles.cellValue}>{formatCount(summary.photoCount)}</Text>
          <Text style={styles.cellLabel}>Photos</Text>
        </View>
        <View style={styles.cell}>
          <Text style={styles.cellValue}>{formatCount(summary.videoCount)}</Text>
          <Text style={styles.cellLabel}>Videos</Text>
        </View>
      </View>

      <View style={styles.divider} />

      <View style={styles.row}>
        <View style={styles.cell}>
          <View style={styles.dotRow}>
            <View style={[styles.dot, { backgroundColor: colors.coral }]} />
            <Text style={styles.cellLabel}>Marked to delete</Text>
          </View>
          <Text style={styles.cellSmall}>
            {pending.count === 0
              ? 'Nothing yet'
              : `${countLabel(pending.count, 'item')} · ${sizeLine(pending.bytes, pending.unsized, sizesAvailable)}`}
          </Text>
        </View>
        <View style={styles.cell}>
          <View style={styles.dotRow}>
            <View style={[styles.dot, { backgroundColor: colors.lime }]} />
            <Text style={styles.cellLabel}>Removed with Flick</Text>
          </View>
          <Text style={styles.cellSmall}>
            {removed.count === 0
              ? 'Nothing yet'
              : `${countLabel(removed.count, 'item')}${removed.bytes > 0 ? ` · ≈ ${formatBytes(removed.bytes)}${removed.unsized > 0 ? '+' : ''}` : ''}`}
          </Text>
        </View>
      </View>

      {device ? (
        <View style={styles.device}>
          <HardDrive color="rgba(255,255,255,0.85)" size={14} strokeWidth={2.4} />
          <Text style={styles.deviceText}>
            Phone storage: {formatBytes(device.available)} free of {formatBytes(device.total)}
          </Text>
        </View>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    marginHorizontal: 20,
    borderRadius: radii.xl,
    backgroundColor: colors.blue,
    padding: 22,
  },
  top: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  eyebrow: {
    ...typography.eyebrow,
    color: 'rgba(255,255,255,0.78)',
  },
  size: {
    ...typography.hero,
    color: colors.white,
    marginTop: 8,
    fontVariant: ['tabular-nums'],
  },
  sizeCaption: {
    ...typography.caption,
    color: 'rgba(255,255,255,0.82)',
    marginTop: 2,
  },
  row: {
    flexDirection: 'row',
    marginTop: 18,
    gap: 12,
  },
  cell: {
    flex: 1,
  },
  cellValue: {
    ...typography.statSmall,
    color: colors.white,
  },
  cellLabel: {
    ...typography.caption,
    color: 'rgba(255,255,255,0.82)',
  },
  cellSmall: {
    ...typography.captionStrong,
    color: colors.white,
    marginTop: 3,
    fontVariant: ['tabular-nums'],
  },
  dotRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: 'rgba(255,255,255,0.35)',
    marginTop: 18,
    marginBottom: -2,
  },
  device: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 18,
    paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(255,255,255,0.35)',
  },
  deviceText: {
    ...typography.caption,
    color: 'rgba(255,255,255,0.88)',
  },
});
