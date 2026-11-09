import { type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { colors, typography } from '@/theme';
import { APP_NAME } from '@/utils/constants';

interface AppHeaderProps {
  right?: ReactNode;
  onWordmarkPress?: () => void;
}

export function AppHeader({ right, onWordmarkPress }: AppHeaderProps) {
  return (
    <View style={styles.row}>
      <Pressable
        onPress={onWordmarkPress}
        disabled={!onWordmarkPress}
        accessibilityRole="text"
        accessibilityLabel={`${APP_NAME} home`}
      >
        <Text style={styles.wordmark}>{APP_NAME}</Text>
      </Pressable>
      <View>{right}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    paddingHorizontal: 20,
    paddingTop: 4,
    paddingBottom: 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  wordmark: {
    ...typography.wordmark,
    color: colors.electricBlue,
  },
});
