import { Pressable, StyleSheet, Text, View } from 'react-native';
import { ArrowDownWideNarrow, ArrowUpNarrowWide, Check, ChevronRight, Layers, RotateCcw } from 'lucide-react-native';

import { SORT_ORDERS } from '@/features/swipe-session/sortOrder';
import { colors, radii, typography } from '@/theme';
import type { SortOrder } from '@/types';
import { countLabel } from '@/utils/format';

import { BottomSheet } from './BottomSheet';

interface SwipeOptionsSheetProps {
  visible: boolean;
  onClose: () => void;
  order: SortOrder;
  onOrder: (order: SortOrder) => void;
  sourceTitle: string;
  /** Photos reviewed so far in the current source. */
  reviewed: number;
  onStartOver: () => void;
  onResetOther: () => void;
}

const ORDER_ICON = { newest: ArrowDownWideNarrow, oldest: ArrowUpNarrowWide } as const;

/** Swipe tab options: which end of the library to start from, and starting a source over. */
export function SwipeOptionsSheet({
  visible,
  onClose,
  order,
  onOrder,
  sourceTitle,
  reviewed,
  onStartOver,
  onResetOther,
}: SwipeOptionsSheetProps) {
  return (
    <BottomSheet visible={visible} title="Swipe options" onClose={onClose}>
      <Text style={styles.section}>Order</Text>
      {SORT_ORDERS.map((option) => {
        const active = option.value === order;
        const OrderIcon = ORDER_ICON[option.value];
        return (
          <Pressable
            key={option.value}
            onPress={() => {
              onOrder(option.value);
              onClose();
            }}
            accessibilityRole="radio"
            accessibilityState={{ checked: active }}
            accessibilityLabel={`${option.title}. ${option.caption}`}
            style={[styles.row, active && styles.rowActive]}
          >
            <OrderIcon color={active ? colors.blue : colors.charcoal} size={20} strokeWidth={2.2} />
            <View style={styles.copy}>
              <Text style={styles.name}>{option.title}</Text>
              <Text style={styles.caption}>{option.caption}</Text>
            </View>
            {active ? <Check color={colors.blue} size={20} strokeWidth={2.6} /> : null}
          </Pressable>
        );
      })}

      <Text style={styles.section}>Start over</Text>
      <Pressable
        onPress={onStartOver}
        disabled={reviewed === 0}
        accessibilityRole="button"
        accessibilityState={{ disabled: reviewed === 0 }}
        accessibilityLabel={`Start ${sourceTitle} over`}
        accessibilityHint={reviewed > 0 ? 'Asks before resetting' : 'Nothing reviewed here yet'}
        style={[styles.row, reviewed === 0 && styles.rowDisabled]}
      >
        <RotateCcw color={colors.charcoal} size={20} strokeWidth={2.2} />
        <View style={styles.copy}>
          <Text style={styles.name} numberOfLines={1}>
            Start {sourceTitle} over
          </Text>
          <Text style={styles.caption}>
            {reviewed > 0
              ? `${countLabel(reviewed, 'photo')} reviewed · go back to the first one`
              : 'Nothing reviewed here yet'}
          </Text>
        </View>
      </Pressable>
      <Pressable
        onPress={onResetOther}
        accessibilityRole="button"
        accessibilityLabel="Reset another category"
        accessibilityHint="Opens your categories, each with a reset button"
        style={styles.row}
      >
        <Layers color={colors.charcoal} size={20} strokeWidth={2.2} />
        <View style={styles.copy}>
          <Text style={styles.name}>Reset another category</Text>
          <Text style={styles.caption}>Go through an album or set you&apos;ve already done again</Text>
        </View>
        <ChevronRight color={colors.textSecondary} size={18} strokeWidth={2.2} />
      </Pressable>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  section: {
    ...typography.eyebrow,
    marginTop: 6,
    marginBottom: 8,
  },
  row: {
    minHeight: 64,
    borderRadius: radii.md,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: 8,
    backgroundColor: colors.cream,
  },
  rowActive: {
    backgroundColor: colors.blueTint,
  },
  rowDisabled: {
    opacity: 0.5,
  },
  copy: {
    flex: 1,
  },
  name: {
    ...typography.bodyStrong,
  },
  caption: {
    ...typography.caption,
    marginTop: 2,
  },
});
