import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { Redirect } from 'expo-router';
import { Tabs } from 'expo-router/js-tabs';

import { FlickTabBar } from '@/components/navigation/FlickTabBar';
import { useSession } from '@/hooks/useSession';
import { colors } from '@/theme';

export default function TabsLayout() {
  const { hydrated, hasCompletedOnboarding } = useSession();

  if (!hydrated) {
    return (
      <View style={styles.boot}>
        <ActivityIndicator color={colors.blue} />
      </View>
    );
  }

  if (!hasCompletedOnboarding) {
    return <Redirect href="/welcome" />;
  }

  return (
    <Tabs
      tabBar={(props) => <FlickTabBar {...props} />}
      screenOptions={{
        headerShown: false,
        sceneStyle: { backgroundColor: colors.cream },
        animation: 'fade',
        // Unfocused tabs stay mounted (so switching back is instant) but stop rendering, so a
        // swipe never re-renders Home and Library in the background.
        freezeOnBlur: true,
        lazy: true,
      }}
    >
      <Tabs.Screen name="index" options={{ title: 'Home' }} />
      <Tabs.Screen name="swipe" options={{ title: 'Swipe' }} />
      <Tabs.Screen name="library" options={{ title: 'Library' }} />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  boot: {
    flex: 1,
    backgroundColor: colors.cream,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
