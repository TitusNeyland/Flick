import { useState } from 'react';
import { Alert, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { ArrowLeft, Sparkles } from 'lucide-react-native';

import { AnimatedButton } from '@/components/AnimatedButton';
import { EmptyState } from '@/components/EmptyState';
import { PhotoGrid } from '@/components/PhotoGrid';
import { Screen } from '@/components/Screen';
import { useSession } from '@/hooks/useSession';
import { colors, typography } from '@/theme';
import { formatCount, pluralize } from '@/utils/format';

export default function ReviewScreen() {
  const session = useSession();
  const [busy, setBusy] = useState(false);
  const count = session.pendingCount;

  const confirmNativeDelete = () => {
    Alert.alert(
      `Delete ${formatCount(count)} ${pluralize(count, 'photo')}?`,
      Platform.OS === 'ios'
        ? 'Your phone will ask you to confirm. Deleted photos usually move to Recently Deleted for 30 days.'
        : 'Your phone may ask you to confirm. Some Android versions delete photos permanently.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: `Delete ${formatCount(count)}`,
          style: 'destructive',
          onPress: () => {
            void runDelete();
          },
        },
      ],
    );
  };

  const runDelete = async () => {
    setBusy(true);
    const result = await session.confirmDelete();
    setBusy(false);

    if (result.status === 'success') {
      Alert.alert(
        'Photos deleted',
        Platform.OS === 'ios'
          ? 'They should now be in Recently Deleted, where you can recover them for a while.'
          : 'Those photos were removed from your library.',
        [{ text: 'Nice', onPress: () => router.replace('/swipe') }],
      );
      return;
    }

    if (result.status === 'partial') {
      Alert.alert(
        'Some photos were deleted',
        `${formatCount(result.deletedIds.length)} made it through. ${formatCount(result.remainingIds.length)} are still selected so you can retry.`,
      );
      return;
    }

    if (result.status === 'cancelled') {
      Alert.alert('Nothing was deleted', 'Your selections are still here if you want to try again.');
      return;
    }

    Alert.alert("We couldn't delete these photos", result.message);
  };

  if (count === 0) {
    return (
      <Screen>
        <Pressable
          onPress={() => router.back()}
          accessibilityRole="button"
          accessibilityLabel="Back to swiping"
          style={styles.back}
        >
          <ArrowLeft color={colors.darkCharcoal} size={22} strokeWidth={2.4} />
        </Pressable>
        <EmptyState
          icon={<Sparkles color={colors.electricBlue} size={32} strokeWidth={2.4} />}
          title="Nothing to delete!"
          subtitle="Swipe left on photos you no longer want."
          actionLabel="Back to swiping"
          onAction={() => router.replace('/swipe')}
        />
      </Screen>
    );
  }

  return (
    <Screen>
      <View style={styles.header}>
        <Pressable
          onPress={() => router.back()}
          accessibilityRole="button"
          accessibilityLabel="Back"
          style={styles.backInline}
        >
          <ArrowLeft color={colors.darkCharcoal} size={22} strokeWidth={2.4} />
        </Pressable>
        <Text style={styles.title}>Ready to clear some space?</Text>
        <Text style={styles.subtitle}>Give these photos one last look.</Text>
      </View>
      <PhotoGrid
        photos={session.pendingPhotos}
        onPreview={(photo) => {
          session.setPreviewPhoto(photo);
          router.push('/preview');
        }}
        onRemove={session.removeFromPending}
      />
      <View style={styles.footer}>
        <Text style={styles.count}>
          {formatCount(count)} {pluralize(count, 'photo')} selected
        </Text>
        <AnimatedButton
          label={busy ? 'Deleting…' : `Delete ${formatCount(count)} ${pluralize(count, 'photo')}`}
          variant="danger"
          disabled={busy}
          onPress={confirmNativeDelete}
        />
        <AnimatedButton
          label="Keep all"
          variant="ghost"
          disabled={busy}
          onPress={() => {
            session.keepAllPending();
            router.replace('/swipe');
          }}
        />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: {
    paddingHorizontal: 20,
    paddingBottom: 12,
  },
  back: {
    marginLeft: 16,
    marginTop: 4,
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  backInline: {
    width: 44,
    height: 44,
    marginLeft: -8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    ...typography.title,
  },
  subtitle: {
    ...typography.body,
    marginTop: 4,
  },
  footer: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 18,
    backgroundColor: colors.warmCream,
    gap: 6,
  },
  count: {
    ...typography.counter,
    textAlign: 'center',
    marginBottom: 4,
  },
});
