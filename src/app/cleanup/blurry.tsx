import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import Animated, { FadeIn } from 'react-native-reanimated';
import { CheckCircle2, Layers, Maximize2 } from 'lucide-react-native';

import { AnimatedButton } from '@/components/AnimatedButton';
import { AnalysisGate } from '@/components/cleanup/AnalysisGate';
import { EmptyState } from '@/components/EmptyState';
import { LibraryImage } from '@/components/LibraryImage';
import { Screen } from '@/components/Screen';
import { ScreenHeader } from '@/components/ui/ScreenHeader';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import { formatBytes } from '@/domain/storage';
import type { BlurSensitivity } from '@/domain/types';
import { useCleanupActions, useSessionLauncher } from '@/features/cleanup/hooks';
import { useLibrary } from '@/features/library/LibraryProvider';
import { useSession } from '@/hooks/useSession';
import { lightImpact } from '@/services/haptics';
import { colors, radii, shadows, typography } from '@/theme';
import { countLabel, formatCaptureDate, formatCount } from '@/utils/format';

const SENSITIVITY_COPY: Record<BlurSensitivity, string> = {
  conservative: 'Only clearly blurry photos.',
  balanced: 'Blurry and noticeably soft photos.',
  sensitive: 'Anything soft, including dim shots. Expect more false alarms.',
};

export default function BlurryScreen() {
  const library = useLibrary();
  const session = useSession();
  const actions = useCleanupActions('Blurry photos');
  const { launchAssets } = useSessionLauncher();
  const [skipped, setSkipped] = useState<Set<string>>(() => new Set());

  const queue = useMemo(
    () =>
      library.blurCandidates.filter(
        (asset) => !session.decisions[asset.id] && !skipped.has(asset.id) && !library.protectedIds.has(asset.id),
      ),
    [library.blurCandidates, library.protectedIds, session.decisions, skipped],
  );
  const current = queue[0];

  return (
    <Screen edges={['top', 'bottom']}>
      <ScreenHeader
        title="Let's sharpen things up."
        subtitle={queue.length ? `${countLabel(queue.length, 'photo')} that look out of focus` : undefined}
        right={
          queue.length > 1 ? (
            <Pressable
              onPress={() => launchAssets({ id: 'blurry', title: 'Blurry photos', kind: 'list', assets: queue })}
              accessibilityRole="button"
              accessibilityLabel="Review all in swipe mode"
              hitSlop={8}
              style={styles.swipeBtn}
            >
              <Layers color={colors.blue} size={16} strokeWidth={2.4} />
              <Text style={styles.swipeText}>Swipe all</Text>
            </Pressable>
          ) : null
        }
      />
      <AnalysisGate feature="Blur detection" hasResults={queue.length > 0}>
        <SegmentedControl<BlurSensitivity>
          value={library.settings.blurSensitivity}
          onChange={(value) => void library.updateSettings({ blurSensitivity: value })}
          accessibilityLabel="Blur sensitivity"
          options={[
            { value: 'conservative', label: 'Clear blur' },
            { value: 'balanced', label: 'Balanced' },
            { value: 'sensitive', label: 'Sensitive' },
          ]}
        />
        <Text style={styles.explain}>{SENSITIVITY_COPY[library.settings.blurSensitivity]}</Text>

        {current ? (
          <View style={styles.body}>
            <Animated.View key={current.id} entering={FadeIn.duration(220)} style={[styles.card, shadows.card]}>
              <Pressable
                style={styles.flex}
                onPress={() => actions.openPreview(current)}
                accessibilityRole="imagebutton"
                accessibilityLabel="Zoom in to check focus"
              >
                <LibraryImage photo={current} contentFit="contain" priority="high" />
                <View style={styles.zoom}>
                  <Maximize2 color={colors.white} size={14} strokeWidth={2.4} />
                  <Text style={styles.zoomText}>Tap to zoom</Text>
                </View>
              </Pressable>
            </Animated.View>
            <Text style={styles.meta}>
              {formatCaptureDate(current.creationTime)}
              {current.fileSize != null ? ` · ${formatBytes(current.fileSize)}` : ''}
              {queue.length > 1 ? ` · ${formatCount(queue.length - 1)} more` : ''}
            </Text>
            <View style={styles.actions}>
              <AnimatedButton
                label="Delete"
                variant="danger"
                style={styles.action}
                onPress={() => actions.markForDeletion([current])}
              />
              <AnimatedButton
                label="Keep"
                variant="lime"
                style={styles.action}
                onPress={() => actions.keep([current])}
              />
            </View>
            <AnimatedButton
              label="Skip"
              variant="ghost"
              onPress={() => {
                void lightImpact();
                setSkipped((prev) => new Set(prev).add(current.id));
              }}
            />
          </View>
        ) : (
          <EmptyState
            icon={<CheckCircle2 color={colors.limeInk} size={32} strokeWidth={2.4} />}
            title="Everything looks sharp."
            subtitle={
              actions.pendingCount > 0
                ? 'Nothing else to check. Your selections are waiting in Review.'
                : 'No blurry photos at this sensitivity.'
            }
            actionLabel={actions.pendingCount > 0 ? 'Review deletions' : undefined}
            onAction={actions.pendingCount > 0 ? () => router.push('/review') : undefined}
          />
        )}
      </AnalysisGate>
    </Screen>
  );
}

const styles = StyleSheet.create({
  explain: {
    ...typography.caption,
    paddingHorizontal: 20,
    marginTop: 10,
  },
  body: {
    flex: 1,
    paddingHorizontal: 20,
    paddingTop: 14,
  },
  card: {
    flex: 1,
    borderRadius: radii.lg,
    overflow: 'hidden',
    backgroundColor: colors.letterbox,
  },
  flex: {
    flex: 1,
  },
  zoom: {
    position: 'absolute',
    right: 12,
    bottom: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radii.pill,
    backgroundColor: 'rgba(25,25,25,0.6)',
  },
  zoomText: {
    ...typography.captionStrong,
    fontSize: 12,
    color: colors.white,
  },
  meta: {
    ...typography.caption,
    textAlign: 'center',
    marginTop: 10,
  },
  actions: {
    flexDirection: 'row',
    gap: 12,
    marginTop: 12,
  },
  action: {
    flex: 1,
  },
  swipeBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    height: 36,
    borderRadius: radii.pill,
    backgroundColor: colors.blueTint,
  },
  swipeText: {
    ...typography.captionStrong,
    color: colors.blue,
  },
});
