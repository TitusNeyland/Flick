import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { Redirect } from 'expo-router';

import { useSession } from '@/hooks/useSession';
import { colors } from '@/theme';

export default function IndexScreen() {
  const { hydrated, hasCompletedOnboarding } = useSession();

  if (!hydrated) {
    return (
      <View style={styles.boot}>
        <ActivityIndicator color={colors.electricBlue} />
      </View>
    );
  }

  if (!hasCompletedOnboarding) {
    return <Redirect href="/welcome" />;
  }

  return <Redirect href="/swipe" />;
}

const styles = StyleSheet.create({
  boot: {
    flex: 1,
    backgroundColor: colors.warmCream,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
