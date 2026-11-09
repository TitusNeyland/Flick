import { Pressable, StyleSheet, Text, View } from 'react-native';

import { colors, radii, typography } from '@/theme';

interface LimitedAccessBannerProps {
  onPress: () => void;
}

export function LimitedAccessBanner({ onPress }: LimitedAccessBannerProps) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel="Limited photo access. Choose more photos."
      style={styles.banner}
    >
      <View style={styles.dot} />
      <View style={styles.copy}>
        <Text style={styles.title}>Showing selected photos</Text>
        <Text style={styles.subtitle}>Tap to add more from your library.</Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  banner: {
    marginHorizontal: 20,
    marginTop: 8,
    backgroundColor: colors.pureWhite,
    borderRadius: radii.md,
    paddingHorizontal: 14,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  dot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: colors.sunshineYellow,
  },
  copy: {
    flex: 1,
  },
  title: {
    ...typography.bodyStrong,
    fontSize: 14,
  },
  subtitle: {
    ...typography.caption,
  },
});
