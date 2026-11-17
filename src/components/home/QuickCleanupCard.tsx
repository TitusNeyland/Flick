import { Pressable, StyleSheet, Text, View } from 'react-native';

import { lightImpact } from '@/services/haptics';
import { colors, font, s } from '@/theme';

import { Icon, type IconName } from '../ui/Icon';

interface QuickCleanupCardProps {
  title: string;
  icon: IconName;
  iconColor: string;
  /** One short line under the title: a live count, "Scanning…", or why it is unavailable. */
  status: string;
  onPress: () => void;
}

/** A Quick cleanup tile: icon and arrow on top, title and live status pinned to the bottom. */
export function QuickCleanupCard({ title, icon, iconColor, status, onPress }: QuickCleanupCardProps) {
  return (
    <Pressable
      onPress={() => {
        void lightImpact();
        onPress();
      }}
      accessibilityRole="button"
      accessibilityLabel={`${title}, ${status}`}
      style={({ pressed }) => [styles.tile, pressed && styles.pressed]}
    >
      <View style={styles.top}>
        <Icon name={icon} size={21} color={iconColor} />
        <Icon name="arrowUpRight" size={16} color="#A5A8AF" />
      </View>
      <Text style={styles.title} numberOfLines={2} maxFontSizeMultiplier={1.4}>
        {title}
      </Text>
      <Text style={styles.status} numberOfLines={2} maxFontSizeMultiplier={1.4}>
        {status}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  tile: {
    flex: 1,
    minHeight: s(104),
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: s(16),
    paddingTop: s(13),
    paddingHorizontal: s(13),
    paddingBottom: s(11),
  },
  pressed: {
    opacity: 0.7,
  },
  top: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 'auto',
  },
  title: {
    ...font(13, 'bold', { letterSpacing: -0.22, lineHeight: 16 }),
  },
  status: {
    ...font(10, 'regular', { lineHeight: 12, color: '#8E9297' }),
    marginTop: s(3),
  },
});
