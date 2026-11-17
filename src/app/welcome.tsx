import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { ArrowRight, Lock } from 'lucide-react-native';

import { AnimatedButton } from '@/components/AnimatedButton';
import { CardStackIllustration } from '@/components/CardStackIllustration';
import { EmptyState } from '@/components/EmptyState';
import { Screen } from '@/components/Screen';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { useSession } from '@/hooks/useSession';
import { openSystemSettings } from '@/features/media-library/permissions';
import { colors, typography } from '@/theme';
import { APP_NAME } from '@/utils/constants';
import { routes } from '@/utils/routes';

export default function WelcomeScreen() {
  const { requestAccess, completeOnboarding, permission } = useSession();
  const reduceMotion = useReducedMotion();
  const [busy, setBusy] = useState(false);
  const denied = permission.access === 'denied';

  const start = async () => {
    setBusy(true);
    const result = await requestAccess();
    setBusy(false);

    if (result.access === 'granted' || result.access === 'limited') {
      completeOnboarding();
      router.replace(routes.home);
    }
  };

  if (denied) {
    return (
      <Screen>
        <EmptyState
          icon={<Lock color={colors.electricBlue} size={32} strokeWidth={2.4} />}
          title="Photo access is turned off."
          subtitle="Flick needs permission to show photos from your camera roll. You can turn it on in Settings."
          actionLabel="Open Settings"
          onAction={() => {
            void openSystemSettings();
          }}
          secondaryLabel="I've allowed access"
          onSecondary={() => {
            void start();
          }}
        />
      </Screen>
    );
  }

  return (
    <Screen>
      <View style={styles.top}>
        <Text style={styles.wordmark}>{APP_NAME}</Text>
      </View>
      <View style={styles.hero}>
        <CardStackIllustration reduceMotion={reduceMotion} />
      </View>
      <View style={styles.copy}>
        <Text style={styles.headline}>Your camera roll needs a glow-up.</Text>
        <Text style={styles.subtitle}>Swipe to keep the good stuff and clear out the rest.</Text>
      </View>
      <View style={styles.bottom}>
        <AnimatedButton
          label={busy ? 'Asking nicely…' : "Let's get swiping"}
          onPress={() => {
            void start();
          }}
          disabled={busy}
          icon={<ArrowRight color={colors.pureWhite} size={20} strokeWidth={2.6} />}
        />
        <View style={styles.privacy}>
          <Lock color={colors.mutedGray} size={14} strokeWidth={2.4} />
          <Text style={styles.privacyText}>Your photos stay on your phone.</Text>
        </View>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  top: {
    paddingHorizontal: 24,
    paddingTop: 8,
  },
  wordmark: {
    ...typography.wordmark,
    color: colors.electricBlue,
  },
  hero: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  copy: {
    paddingHorizontal: 24,
    gap: 10,
  },
  headline: {
    ...typography.display,
  },
  subtitle: {
    ...typography.body,
    fontSize: 17,
  },
  bottom: {
    paddingHorizontal: 24,
    paddingTop: 28,
    paddingBottom: 12,
    gap: 16,
  },
  privacy: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  privacyText: {
    ...typography.caption,
  },
});
