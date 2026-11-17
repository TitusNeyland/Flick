import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { selectionHaptic } from '@/services/haptics';
import { colors, font, gutter, s, shadows } from '@/theme';

interface Option<T extends string> {
  value: T;
  label: string;
}

interface SegmentedControlProps<T extends string> {
  options: Option<T>[];
  value: T;
  onChange: (value: T) => void;
  scrollable?: boolean;
  /** `light` is the white-thumb control from Insights; `dark` is the filter chip row from Recipes. */
  variant?: 'light' | 'dark';
  /** Drops the page gutter when the control already sits inside a padded container. */
  flush?: boolean;
  accessibilityLabel?: string;
}

export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  scrollable = false,
  variant = 'light',
  flush = false,
  accessibilityLabel,
}: SegmentedControlProps<T>) {
  const dark = variant === 'dark' || scrollable;
  const items = options.map((option) => {
    const active = option.value === value;
    return (
      <Pressable
        key={option.value}
        onPress={() => {
          if (!active) {
            void selectionHaptic();
            onChange(option.value);
          }
        }}
        accessibilityRole="tab"
        accessibilityState={{ selected: active }}
        hitSlop={{ top: 6, bottom: 6 }}
        style={[
          styles.item,
          dark && styles.itemDark,
          scrollable && styles.itemScroll,
          active && (dark ? styles.itemActiveDark : [styles.itemActive, shadows.segment]),
        ]}
      >
        <Text
          style={[styles.label, dark && styles.labelDark, active && (dark ? styles.labelActiveDark : styles.labelActive)]}
          numberOfLines={1}
          maxFontSizeMultiplier={1.3}
        >
          {option.label}
        </Text>
      </Pressable>
    );
  });

  if (scrollable) {
    return (
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={[styles.scroll, flush && styles.flush]}
        accessibilityRole="tablist"
        accessibilityLabel={accessibilityLabel}
      >
        {items}
      </ScrollView>
    );
  }

  return (
    <View
      style={[styles.track, dark && styles.trackDark, flush && styles.flush]}
      accessibilityRole="tablist"
      accessibilityLabel={accessibilityLabel}
    >
      {items}
    </View>
  );
}

const styles = StyleSheet.create({
  track: {
    flexDirection: 'row',
    backgroundColor: colors.segment,
    borderRadius: s(11),
    padding: s(4),
    marginHorizontal: gutter,
  },
  trackDark: {
    backgroundColor: colors.chipTrack,
    gap: s(3),
  },
  flush: {
    marginHorizontal: 0,
    paddingHorizontal: 0,
  },
  scroll: {
    paddingHorizontal: gutter,
    gap: s(6),
  },
  item: {
    flex: 1,
    borderRadius: s(8),
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: s(9),
    paddingHorizontal: s(6),
  },
  itemDark: {
    paddingVertical: s(8),
    paddingHorizontal: s(2),
  },
  itemScroll: {
    flex: 0,
    backgroundColor: colors.chipTrack,
    paddingHorizontal: s(14),
  },
  itemActive: {
    backgroundColor: colors.surface,
  },
  itemActiveDark: {
    backgroundColor: colors.chipActive,
  },
  label: {
    ...font(11, 'semibold', { lineHeight: 13.5, color: '#6D7178' }),
  },
  labelDark: {
    ...font(10, 'semibold', { lineHeight: 12, color: '#757980' }),
  },
  labelActive: {
    color: '#17191D',
  },
  labelActiveDark: {
    color: colors.white,
  },
});
