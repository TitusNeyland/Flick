import { type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { gutter } from '@/theme';

import { SettingsButton, TopRow, Wordmark } from './ui/ScreenHeader';

interface AppHeaderProps {
  right?: ReactNode;
}

/** Top row for the three tab screens: the Flick wordmark and the settings control. */
export function AppHeader({ right }: AppHeaderProps) {
  return (
    <View style={styles.row}>
      <TopRow left={<Wordmark />} right={right ?? <SettingsButton />} />
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    paddingHorizontal: gutter,
  },
});
