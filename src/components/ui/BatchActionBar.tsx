import { type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeInDown, FadeOutDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Check, FolderPlus, ShieldCheck, Trash2 } from 'lucide-react-native';

import { lightImpact } from '@/services/haptics';
import { colors, radii, shadows, typography } from '@/theme';
import { formatCount } from '@/utils/format';

interface BatchActionBarProps {
  count: number;
  totalEligible: number;
  onSelectAll: () => void;
  onClear: () => void;
  onDelete?: () => void;
  onKeep?: () => void;
  onProtect?: () => void;
  onCollect?: () => void;
  deleteLabel?: string;
}

function Action({
  label,
  icon,
  onPress,
  tone,
  disabled,
}: {
  label: string;
  icon: ReactNode;
  onPress: () => void;
  tone: string;
  disabled: boolean;
}) {
  return (
    <Pressable
      onPress={() => {
        void lightImpact();
        onPress();
      }}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      style={[styles.action, disabled && styles.disabled]}
    >
      <View style={[styles.actionIcon, { backgroundColor: tone }]}>{icon}</View>
      <Text style={styles.actionLabel}>{label}</Text>
    </Pressable>
  );
}

export function BatchActionBar({
  count,
  totalEligible,
  onSelectAll,
  onClear,
  onDelete,
  onKeep,
  onProtect,
  onCollect,
  deleteLabel = 'Delete',
}: BatchActionBarProps) {
  const insets = useSafeAreaInsets();
  const none = count === 0;
  const allSelected = count > 0 && count >= totalEligible;

  return (
    <Animated.View
      entering={FadeInDown.springify().damping(18)}
      exiting={FadeOutDown.duration(160)}
      style={[styles.bar, shadows.tabBar, { bottom: Math.max(insets.bottom, 12) + 4 }]}
    >
      <View style={styles.top}>
        <Text style={styles.count} accessibilityLiveRegion="polite">
          {none ? 'Select items' : `${formatCount(count)} selected`}
        </Text>
        <View style={styles.topActions}>
          <Pressable onPress={allSelected ? onClear : onSelectAll} accessibilityRole="button" hitSlop={8}>
            <Text style={styles.link}>{allSelected ? 'Deselect all' : 'Select all'}</Text>
          </Pressable>
          <Pressable onPress={onClear} accessibilityRole="button" hitSlop={8}>
            <Text style={styles.done}>Done</Text>
          </Pressable>
        </View>
      </View>
      <View style={styles.actions}>
        {onDelete ? (
          <Action
            label={deleteLabel}
            tone={colors.coral}
            disabled={none}
            onPress={onDelete}
            icon={<Trash2 color={colors.white} size={18} strokeWidth={2.4} />}
          />
        ) : null}
        {onKeep ? (
          <Action
            label="Keep"
            tone={colors.lime}
            disabled={none}
            onPress={onKeep}
            icon={<Check color={colors.limeInk} size={18} strokeWidth={2.8} />}
          />
        ) : null}
        {onProtect ? (
          <Action
            label="Protect"
            tone={colors.limeTint}
            disabled={none}
            onPress={onProtect}
            icon={<ShieldCheck color={colors.limeInk} size={18} strokeWidth={2.4} />}
          />
        ) : null}
        {onCollect ? (
          <Action
            label="Collect"
            tone={colors.blueTint}
            disabled={none}
            onPress={onCollect}
            icon={<FolderPlus color={colors.blueDeep} size={18} strokeWidth={2.4} />}
          />
        ) : null}
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  bar: {
    position: 'absolute',
    left: 12,
    right: 12,
    borderRadius: radii.xl,
    backgroundColor: colors.surface,
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 12,
  },
  top: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  topActions: {
    flexDirection: 'row',
    gap: 16,
  },
  count: {
    ...typography.cardTitle,
    fontVariant: ['tabular-nums'],
  },
  link: {
    ...typography.captionStrong,
    color: colors.blue,
  },
  done: {
    ...typography.captionStrong,
  },
  actions: {
    flexDirection: 'row',
    justifyContent: 'space-around',
  },
  action: {
    alignItems: 'center',
    gap: 6,
    minWidth: 64,
  },
  actionIcon: {
    width: 44,
    height: 44,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionLabel: {
    ...typography.caption,
    color: colors.charcoal,
  },
  disabled: {
    opacity: 0.4,
  },
});
