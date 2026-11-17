import { useEffect } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import {
  useFonts,
  Inter_400Regular,
  Inter_500Medium,
  Inter_600SemiBold,
  Inter_700Bold,
  Inter_800ExtraBold,
} from '@expo-google-fonts/inter';
import * as SplashScreen from 'expo-splash-screen';

import { LibraryProvider } from '@/features/library/LibraryProvider';
import { SessionProvider } from '@/features/swipe-session/SessionProvider';
import { colors } from '@/theme';

/** On a fast phone the fonts load almost instantly, so the logo would only flash. */
const SPLASH_MIN_MS = 1500;
/** A gentle fade from the logo into the app. */
const SPLASH_FADE_MS = 400;

SplashScreen.preventAutoHideAsync().catch(() => undefined);
SplashScreen.setOptions({ duration: SPLASH_FADE_MS, fade: true });

/** When the app's JavaScript started; the splash stays at least `SPLASH_MIN_MS` from here. */
const LAUNCHED_AT = Date.now();

export default function RootLayout() {
  const [fontsLoaded] = useFonts({
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    Inter_700Bold,
    Inter_800ExtraBold,
  });

  useEffect(() => {
    if (!fontsLoaded) {
      return;
    }
    const remaining = Math.max(0, LAUNCHED_AT + SPLASH_MIN_MS - Date.now());
    const timer = setTimeout(() => {
      SplashScreen.hideAsync().catch(() => undefined);
    }, remaining);
    return () => clearTimeout(timer);
  }, [fontsLoaded]);

  if (!fontsLoaded) {
    return (
      <View style={styles.boot}>
        <ActivityIndicator color={colors.blue} />
      </View>
    );
  }

  return (
    <GestureHandlerRootView style={styles.root}>
      <LibraryProvider>
        <SessionProvider>
          <StatusBar style="dark" />
          <Stack
            screenOptions={{
              headerShown: false,
              contentStyle: { backgroundColor: colors.cream },
              animation: 'slide_from_right',
            }}
          >
            <Stack.Screen name="(tabs)" options={{ animation: 'fade' }} />
            <Stack.Screen name="welcome" options={{ animation: 'fade' }} />
            <Stack.Screen name="review" options={{ animation: 'fade_from_bottom' }} />
            <Stack.Screen
              name="preview"
              options={{
                presentation: 'fullScreenModal',
                animation: 'fade',
                contentStyle: { backgroundColor: colors.letterbox },
              }}
            />
          </Stack>
        </SessionProvider>
      </LibraryProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.cream,
  },
  boot: {
    flex: 1,
    backgroundColor: colors.cream,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
