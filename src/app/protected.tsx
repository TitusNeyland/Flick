import { useMemo } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';
import { ShieldCheck } from 'lucide-react-native';

import { AnimatedButton } from '@/components/AnimatedButton';
import { EmptyState } from '@/components/EmptyState';
import { Screen } from '@/components/Screen';
import { ScreenHeader } from '@/components/ui/ScreenHeader';
import { SelectableGrid } from '@/components/ui/SelectableGrid';
import { useToast } from '@/components/ui/Toast';
import type { MediaAsset } from '@/domain/types';
import { useCleanupActions } from '@/features/cleanup/hooks';
import { useSelection } from '@/features/cleanup/useSelection';
import { useLibrary } from '@/features/library/LibraryProvider';
import { colors, typography } from '@/theme';
import { countLabel } from '@/utils/format';

const NONE: ReadonlySet<string> = new Set();

export default function ProtectedScreen() {
  const library = useLibrary();
  const actions = useCleanupActions('Protected');
  const { toast, showToast } = useToast(110);

  const items = useMemo(
    () =>
      [...library.protectedList]
        .sort((a, b) => b.protectedAt - a.protectedAt)
        .map((row) => library.assetsById.get(row.assetId))
        .filter((asset): asset is MediaAsset => Boolean(asset)),
    [library.assetsById, library.protectedList],
  );
  const ids = useMemo(() => items.map((item) => item.id), [items]);
  const selection = useSelection(ids, NONE);

  const header = (
    <View>
      <ScreenHeader
        title="Protected memories"
        subtitle={
          items.length
            ? `${countLabel(items.length, 'memory', 'memories')} Flick will never select for deletion by default.`
            : undefined
        }
      />
      {items.length > 0 ? (
        <Text style={styles.hint}>
          Protected items show a lime shield everywhere. Long-press to select and remove protection.
        </Text>
      ) : null}
    </View>
  );

  return (
    <Screen edges={['top']}>
      <SelectableGrid
        items={items}
        selected={selection.selected}
        selecting={selection.selecting}
        protectedIds={library.protectedIds}
        onToggle={selection.toggle}
        onStartSelecting={selection.start}
        onOpen={actions.openPreview}
        header={header}
        empty={
          <View style={styles.empty}>
            <EmptyState
              icon={<ShieldCheck color={colors.limeInk} size={32} strokeWidth={2.4} />}
              title="Nothing protected yet."
              subtitle="Protect photos from the preview screen, Memory Rescue, or any multi-select. They'll be skipped when you clean up."
            />
          </View>
        }
      />
      {selection.selecting ? (
        <View style={styles.footer}>
          <AnimatedButton
            label={
              selection.selected.size
                ? `Remove protection from ${countLabel(selection.selected.size, 'item')}`
                : 'Select items'
            }
            variant="ghost"
            style={styles.unprotect}
            disabled={selection.selected.size === 0}
            onPress={() => {
              const selected = [...selection.selected];
              Alert.alert(
                'Remove protection?',
                'These could then be selected for deletion. Nothing is deleted now.',
                [
                  { text: 'Cancel', style: 'cancel' },
                  {
                    text: 'Remove',
                    style: 'destructive',
                    onPress: () => {
                      void library.unprotect(selected).then(() => {
                        selection.finish();
                        showToast({ text: `Removed protection from ${countLabel(selected.length, 'item')}` });
                      });
                    },
                  },
                ],
              );
            }}
          />
          <AnimatedButton label="Done" variant="ghost" onPress={selection.finish} />
        </View>
      ) : null}
      {toast}
    </Screen>
  );
}

const styles = StyleSheet.create({
  hint: {
    ...typography.caption,
    paddingHorizontal: 20,
    marginBottom: 14,
  },
  empty: {
    paddingTop: 60,
    minHeight: 360,
  },
  footer: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 30,
    backgroundColor: colors.cream,
  },
  unprotect: {
    backgroundColor: colors.surface,
  },
});
