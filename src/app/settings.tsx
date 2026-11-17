import { type ReactNode } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import Constants from 'expo-constants';
import { router } from 'expo-router';
import { Lock } from 'lucide-react-native';

import { Screen } from '@/components/Screen';
import { Card } from '@/components/ui/Card';
import { Icon } from '@/components/ui/Icon';
import { ScreenHeader } from '@/components/ui/ScreenHeader';
import { SectionHeader } from '@/components/ui/SectionHeader';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import type { BlurSensitivity, SimilaritySensitivity } from '@/domain/types';
import { useLibrary, useScan } from '@/features/library/LibraryProvider';
import { SCAN_STAGE_LABELS } from '@/features/library/scanLabels';
import { openSystemSettings } from '@/features/media-library/permissions';
import { KILO } from '@/features/promo/crossPromo';
import { openPromotedApp } from '@/features/promo/openPromotedApp';
import { useSession } from '@/hooks/useSession';
import { colors, typography } from '@/theme';
import { countLabel, formatCount, formatRelativeDay, formatTime } from '@/utils/format';

function Row({
  title,
  caption,
  right,
  onPress,
  destructive,
}: {
  title: string;
  caption?: string;
  right?: ReactNode;
  onPress?: () => void;
  destructive?: boolean;
}) {
  const body = (
    <View style={styles.row}>
      <View style={styles.flex}>
        <Text style={[styles.rowTitle, destructive && styles.destructive]}>{title}</Text>
        {caption ? <Text style={styles.caption}>{caption}</Text> : null}
      </View>
      {right}
    </View>
  );
  return onPress ? (
    <Pressable onPress={onPress} accessibilityRole="button">
      {body}
    </Pressable>
  ) : (
    body
  );
}

export default function SettingsScreen() {
  const library = useLibrary();
  const { scan, startScan, cancelScan } = useScan();
  const session = useSession();
  const { settings } = library;
  const access = session.permission.access;
  const rulesOn = [
    library.keepRules.protectFavorites,
    library.keepRules.protectCollections,
    library.keepRules.protectAlbumIds.length > 0,
    library.keepRules.flagDocuments,
    library.keepRules.flagTextScreenshots,
  ].filter(Boolean).length;

  return (
    <Screen edges={['top']}>
      <ScrollView contentContainerStyle={styles.list} showsVerticalScrollIndicator={false}>
        <ScreenHeader title="Settings" showSettings={false} />

        <SectionHeader title="Safety" />
        <Card style={styles.card}>
          <Row
            title="Smart Keep Rules"
            caption={`${rulesOn} of 5 rules on · ${countLabel(library.protectedIds.size, 'item')} protected`}
            right={<Icon name="chevronRight" size={16} color={colors.chevron} />}
            onPress={() => router.push('/keep-rules')}
          />
          <View style={styles.divider} />
          <Row
            title="Worth another look"
            caption="Before deleting, highlight favorites, collection photos, documents and other photos that may matter."
            right={
              <Switch
                value={settings.memoryRescue}
                onValueChange={(value) => void library.updateSettings({ memoryRescue: value })}
                trackColor={{ true: colors.blue, false: colors.disabled }}
                accessibilityLabel="Worth another look"
              />
            }
          />
        </Card>

        <SectionHeader title="Cleanup" />
        <Card style={styles.card}>
          <Text style={styles.label}>Blur sensitivity</Text>
          <View style={styles.segment}>
            <SegmentedControl<BlurSensitivity>
              value={settings.blurSensitivity}
              onChange={(value) => void library.updateSettings({ blurSensitivity: value })}
              options={[
                { value: 'conservative', label: 'Clear blur' },
                { value: 'balanced', label: 'Balanced' },
                { value: 'sensitive', label: 'Sensitive' },
              ]}
            />
          </View>
          <Text style={styles.label}>Similar photo grouping</Text>
          <View style={styles.segment}>
            <SegmentedControl<SimilaritySensitivity>
              value={settings.similaritySensitivity}
              onChange={(value) => void library.updateSettings({ similaritySensitivity: value })}
              options={[
                { value: 'strict', label: 'Strict' },
                { value: 'balanced', label: 'Balanced' },
                { value: 'loose', label: 'Loose' },
              ]}
            />
          </View>
          {library.dismissedGroups.size > 0 ? (
            <>
              <View style={styles.divider} />
              <Row
                title="Show skipped groups again"
                caption={`${countLabel(library.dismissedGroups.size, 'duplicate or similar group')} hidden`}
                onPress={() => void library.resetDismissed()}
              />
            </>
          ) : null}
        </Card>

        <SectionHeader title="On-device analysis" />
        <Card style={styles.card}>
          <Row
            title="Analyze automatically"
            caption="Scans in small batches while Flick is open, pauses while you swipe, and only re-reads what changed."
            right={
              <Switch
                value={settings.autoAnalyze}
                onValueChange={(value) => void library.updateSettings({ autoAnalyze: value })}
                trackColor={{ true: colors.blue, false: colors.disabled }}
                accessibilityLabel="Analyze automatically"
              />
            }
          />
          <View style={styles.divider} />
          <Row
            title={scan.running ? 'Pause scan' : 'Scan everything now'}
            caption={
              scan.running && scan.stage
                ? `${SCAN_STAGE_LABELS[scan.stage]} · ${formatCount(scan.done)} of ${formatCount(scan.total)}`
                : scan.lastCompletedAt
                  ? `Last full pass ${formatRelativeDay(scan.lastCompletedAt).toLowerCase()} at ${formatTime(scan.lastCompletedAt)}`
                  : 'Not scanned yet'
            }
            onPress={scan.running ? cancelScan : startScan}
          />
          {scan.error ? <Text style={styles.error}>{scan.error}</Text> : null}
          <View style={styles.divider} />
          <Row
            title="Status"
            caption={
              library.nativeAnalysis
                ? `${formatCount(library.analyses.size)} photos analyzed · ${formatCount(library.ocrIndexed)} screenshots searchable`
                : 'Image analysis and file sizes need the Flick iOS build. Basic cleanup still works.'
            }
          />
          {library.nativeAnalysis ? (
            <>
              <View style={styles.divider} />
              <Row
                title="Clear analysis cache"
                caption="Removes stored fingerprints and scores. Your photos are untouched."
                destructive
                onPress={() =>
                  Alert.alert('Clear analysis cache?', 'Flick will re-analyze your library next time it scans.', [
                    { text: 'Cancel', style: 'cancel' },
                    { text: 'Clear', style: 'destructive', onPress: () => void library.clearAnalysis() },
                  ])
                }
              />
            </>
          ) : null}
        </Card>

        <SectionHeader title="Photo access" />
        <Card style={styles.card}>
          <Row
            title={
              access === 'granted'
                ? 'Full access'
                : access === 'limited'
                  ? 'Limited access'
                  : access === 'denied'
                    ? 'Access turned off'
                    : 'Not requested yet'
            }
            caption={
              access === 'limited'
                ? 'Flick only sees the items you picked. Add more anytime.'
                : 'You can change this in the Settings app.'
            }
          />
          <View style={styles.divider} />
          {access === 'limited' ? (
            <Row title="Choose more photos" onPress={() => void session.expandAccess()} />
          ) : (
            <Row title="Open Settings" onPress={() => void openSystemSettings()} />
          )}
        </Card>

        <SectionHeader title="More from us" />
        <Card style={styles.card}>
          <Row
            title="Kilo"
            caption="Split subscriptions with friends. Kilo tracks who owes what, and friends pay their share in the app."
            right={<Icon name="arrowUpRight" size={16} color={colors.chevron} />}
            onPress={() => void openPromotedApp(KILO)}
          />
        </Card>

        <View style={styles.privacy}>
          <Lock color={colors.textSecondary} size={14} strokeWidth={2.4} />
          <Text style={styles.privacyText}>
            Everything Flick does happens on your phone. No photos, fingerprints or text ever leave it.
          </Text>
        </View>
        <Text style={styles.version}>Flick {Constants.expoConfig?.version ?? ''}</Text>
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  list: {
    paddingBottom: 40,
  },
  card: {
    marginHorizontal: 20,
    marginBottom: 24,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 4,
  },
  flex: {
    flex: 1,
  },
  rowTitle: {
    ...typography.bodyStrong,
  },
  destructive: {
    color: colors.coralDeep,
  },
  caption: {
    ...typography.caption,
    marginTop: 2,
  },
  label: {
    ...typography.captionStrong,
    marginTop: 4,
    marginBottom: 8,
  },
  segment: {
    marginHorizontal: -20,
    marginBottom: 12,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: colors.hairline,
    marginVertical: 12,
  },
  error: {
    ...typography.caption,
    color: colors.coralDeep,
    marginTop: 6,
  },
  privacy: {
    flexDirection: 'row',
    gap: 8,
    paddingHorizontal: 24,
    alignItems: 'flex-start',
  },
  privacyText: {
    ...typography.caption,
    flex: 1,
  },
  version: {
    ...typography.caption,
    textAlign: 'center',
    marginTop: 18,
    color: colors.textTertiary,
  },
});
