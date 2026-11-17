import { type ReactNode } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { Cpu } from 'lucide-react-native';

import { useLibrary, useScan } from '@/features/library/LibraryProvider';
import { SCAN_STAGE_LABELS } from '@/features/library/scanLabels';
import { colors, typography } from '@/theme';
import { formatCount } from '@/utils/format';

import { AnimatedButton } from '../AnimatedButton';
import { EmptyState } from '../EmptyState';

/**
 * Wraps screens that depend on on-device image analysis. Shows an honest state when the native
 * module is missing (Expo Go, Android) or when no analysis has produced results yet. Once any
 * result exists the children render, so progressive results show while scanning continues.
 */
export function AnalysisGate({
  feature,
  hasResults = false,
  children,
}: {
  feature: string;
  /** When true the screen already has something to show, so it renders even mid-scan. */
  hasResults?: boolean;
  children: ReactNode;
}) {
  const { nativeAnalysis, settings } = useLibrary();
  const { scan, startScan } = useScan();

  if (!nativeAnalysis) {
    return (
      <EmptyState
        icon={<Cpu color={colors.blue} size={32} strokeWidth={2.4} />}
        title={`${feature} needs the Flick build.`}
        subtitle="This check runs on your phone using Apple's Vision framework, so it's only available in the Flick development or release build on iPhone, not in Expo Go."
      />
    );
  }

  if (hasResults) {
    return <>{children}</>;
  }

  if (scan.lastCompletedAt == null && scan.running) {
    return (
      <View style={styles.scanning}>
        <ActivityIndicator color={colors.blue} />
        <Text style={styles.title}>{scan.stage ? SCAN_STAGE_LABELS[scan.stage] : 'Scanning'}…</Text>
        <Text style={styles.caption}>
          {scan.total > 0 ? `${formatCount(scan.done)} of ${formatCount(scan.total)} · ` : ''}Results appear here as soon
          as they're ready. You can keep using Flick.
        </Text>
      </View>
    );
  }

  if (scan.lastCompletedAt == null && !scan.running) {
    return (
      <View style={styles.scanning}>
        <Text style={styles.title}>Your library hasn&apos;t been scanned yet.</Text>
        <Text style={styles.caption}>
          {settings.autoAnalyze
            ? 'Scanning starts automatically when Flick is open.'
            : 'Automatic scanning is off in Settings.'}
        </Text>
        <AnimatedButton label="Scan now" onPress={startScan} style={styles.button} />
      </View>
    );
  }

  return <>{children}</>;
}

const styles = StyleSheet.create({
  scanning: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 32,
    gap: 10,
  },
  title: {
    ...typography.headline,
    textAlign: 'center',
  },
  caption: {
    ...typography.body,
    textAlign: 'center',
  },
  button: {
    marginTop: 12,
    alignSelf: 'stretch',
  },
});
