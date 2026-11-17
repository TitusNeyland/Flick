import { memo, useCallback } from 'react';
import { Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { Check, Play, ShieldCheck } from 'lucide-react-native';

import { colors, radii, typography } from '@/theme';
import type { PhotoAsset } from '@/types';
import { formatDuration } from '@/utils/format';

import { LibraryImage } from '../LibraryImage';

interface ThumbProps {
  asset: PhotoAsset;
  size?: number;
  style?: StyleProp<ViewStyle>;
  radius?: number;
  selected?: boolean;
  selectable?: boolean;
  isProtected?: boolean;
  label?: string;
  onPress?: () => void;
  onLongPress?: () => void;
  /** Id-based handlers keep `renderItem` closures stable in large grids. */
  onPressId?: (id: string) => void;
  onLongPressId?: (id: string) => void;
  accessibilityLabel?: string;
}

export const Thumb = memo(function Thumb({
  asset,
  size,
  style,
  radius = radii.md,
  selected = false,
  selectable = false,
  isProtected = false,
  label,
  onPress,
  onLongPress,
  onPressId,
  onLongPressId,
  accessibilityLabel,
}: ThumbProps) {
  const isVideo = asset.mediaType === 'video';
  const id = asset.id;
  const press = useCallback(() => {
    onPress?.();
    onPressId?.(id);
  }, [id, onPress, onPressId]);
  const longPress = useCallback(() => {
    onLongPress?.();
    onLongPressId?.(id);
  }, [id, onLongPress, onLongPressId]);
  const pressable = Boolean(onPress || onPressId);
  const longPressable = Boolean(onLongPress || onLongPressId);

  return (
    <Pressable
      onPress={pressable ? press : undefined}
      onLongPress={longPressable ? longPress : undefined}
      delayLongPress={280}
      disabled={!pressable && !longPressable}
      accessibilityRole={selectable ? 'checkbox' : 'imagebutton'}
      accessibilityState={selectable ? { checked: selected } : undefined}
      accessibilityLabel={accessibilityLabel ?? (isVideo ? 'Video' : 'Photo')}
      style={[
        styles.wrap,
        size != null && { width: size, height: size },
        { borderRadius: radius },
        style,
      ]}
    >
      <LibraryImage photo={asset} contentFit="cover" priority="low" />
      {selected ? <View style={[styles.selectedRing, { borderRadius: radius }]} /> : null}
      {isVideo ? (
        <View style={styles.video}>
          <Play color={colors.white} size={10} fill={colors.white} strokeWidth={0} />
          <Text style={styles.videoText} maxFontSizeMultiplier={1.3}>
            {formatDuration(asset.duration ?? 0)}
          </Text>
        </View>
      ) : null}
      {label ? (
        <View style={styles.label}>
          <Text style={styles.labelText} numberOfLines={1} maxFontSizeMultiplier={1.3}>
            {label}
          </Text>
        </View>
      ) : null}
      {isProtected ? (
        <View style={styles.shield} accessibilityLabel="Protected">
          <ShieldCheck color={colors.limeInk} size={13} strokeWidth={2.6} />
        </View>
      ) : null}
      {selectable ? (
        <View style={[styles.check, selected && styles.checkOn]}>
          {selected ? <Check color={colors.white} size={13} strokeWidth={3} /> : null}
        </View>
      ) : null}
    </Pressable>
  );
});

const styles = StyleSheet.create({
  wrap: {
    overflow: 'hidden',
    backgroundColor: colors.surfaceSunken,
  },
  selectedRing: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    borderWidth: 3,
    borderColor: colors.blue,
    backgroundColor: 'rgba(82,113,255,0.16)',
  },
  video: {
    position: 'absolute',
    left: 6,
    bottom: 6,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 8,
    backgroundColor: 'rgba(25,25,25,0.6)',
  },
  videoText: {
    ...typography.caption,
    fontSize: 11,
    lineHeight: 14,
    color: colors.white,
    fontVariant: ['tabular-nums'],
  },
  label: {
    position: 'absolute',
    right: 6,
    bottom: 6,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 8,
    backgroundColor: 'rgba(25,25,25,0.6)',
    maxWidth: '80%',
  },
  labelText: {
    ...typography.caption,
    fontSize: 11,
    lineHeight: 14,
    color: colors.white,
    fontVariant: ['tabular-nums'],
  },
  shield: {
    position: 'absolute',
    left: 6,
    top: 6,
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: colors.lime,
    alignItems: 'center',
    justifyContent: 'center',
  },
  check: {
    position: 'absolute',
    right: 6,
    top: 6,
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    borderColor: colors.white,
    backgroundColor: 'rgba(25,25,25,0.25)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkOn: {
    backgroundColor: colors.blue,
    borderColor: colors.blue,
  },
});
