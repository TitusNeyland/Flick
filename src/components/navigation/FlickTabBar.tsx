import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { BottomTabBarProps } from 'expo-router/js-tabs';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon, type IconName } from '@/components/ui/Icon';
import { selectionHaptic } from '@/services/haptics';
import { colors, font, s } from '@/theme';

const TABS: Record<string, { label: string; icon: IconName }> = {
  index: { label: 'Home', icon: 'home' },
  swipe: { label: 'Swipe', icon: 'layers' },
  library: { label: 'Library', icon: 'images' },
};

const PAD_TOP = s(8);
const TAB_HEIGHT = s(45);
const MIN_PAD_BOTTOM = s(15);

/** Height of the tab row itself, without the bottom safe area. */
export const TAB_BAR_HEIGHT = PAD_TOP + TAB_HEIGHT;

function bottomPadding(inset: number): number {
  // The home indicator sits inside the mockup's 22pt bottom band, so most of the inset is reused.
  return Math.max(inset - s(8), MIN_PAD_BOTTOM);
}

/** Space a tab screen must leave free at the bottom so content clears the bar. */
export function useTabBarSpace(): number {
  const insets = useSafeAreaInsets();
  return TAB_BAR_HEIGHT + bottomPadding(insets.bottom);
}

export function FlickTabBar({ state, emitter, navigateToTab }: BottomTabBarProps) {
  const insets = useSafeAreaInsets();

  return (
    <View style={[styles.bar, { paddingBottom: bottomPadding(insets.bottom) }]} role="tablist">
      {state.routes.map((route, index) => {
        const meta = TABS[route.name];
        if (!meta) {
          return null;
        }
        const focused = index === state.index;

        return (
          <Pressable
            key={route.key}
            accessibilityRole="tab"
            accessibilityState={{ selected: focused }}
            accessibilityLabel={meta.label}
            onPress={() => {
              const event = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
              if (!focused && !event.defaultPrevented) {
                void selectionHaptic();
                navigateToTab(route.key);
              }
            }}
            onLongPress={() => emitter.emit({ type: 'tabLongPress', target: route.key })}
            style={[styles.tab, focused && styles.tabActive]}
          >
            <Icon name={meta.icon} size={19} color={focused ? colors.blue : colors.tabInactive} />
            <Text style={[styles.label, focused && styles.labelActive]} numberOfLines={1} maxFontSizeMultiplier={1.3}>
              {meta.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingTop: PAD_TOP,
    paddingHorizontal: s(16),
    backgroundColor: colors.surfaceRaised,
    borderTopWidth: 1,
    borderTopColor: colors.tabBorder,
  },
  tab: {
    width: '31%',
    height: TAB_HEIGHT,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: s(7),
    borderRadius: s(13),
  },
  tabActive: {
    backgroundColor: colors.blueTint,
  },
  label: {
    ...font(11, 'bold', { lineHeight: 14, color: colors.tabInactive }),
  },
  labelActive: {
    color: colors.blue,
  },
});
