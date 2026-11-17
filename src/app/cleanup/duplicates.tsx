import { useMemo, useState } from 'react';
import { FlatList, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { CheckCircle2 } from 'lucide-react-native';

import { AnalysisGate } from '@/components/cleanup/AnalysisGate';
import { GroupReviewCard } from '@/components/cleanup/GroupReviewCard';
import { EmptyState } from '@/components/EmptyState';
import { Screen } from '@/components/Screen';
import { ScreenHeader } from '@/components/ui/ScreenHeader';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import { useToast } from '@/components/ui/Toast';
import { formatBytes } from '@/domain/storage';
import type { DuplicateGroup, MediaAsset } from '@/domain/types';
import { useCleanupActions } from '@/features/cleanup/hooks';
import { useLibrary } from '@/features/library/LibraryProvider';
import { colors, typography } from '@/theme';
import { countLabel } from '@/utils/format';

type Filter = 'all' | 'exact' | 'near';

export default function DuplicatesScreen() {
  const library = useLibrary();
  const actions = useCleanupActions('Duplicates');
  const { toast, showToast } = useToast();
  const [filter, setFilter] = useState<Filter>('all');

  const groups = useMemo(
    () =>
      library.duplicateGroups.filter(
        (group) => !library.dismissedGroups.has(group.id) && (filter === 'all' || group.kind === filter),
      ),
    [filter, library.dismissedGroups, library.duplicateGroups],
  );

  const reclaimable = useMemo(() => {
    let bytes = 0;
    let unknown = 0;
    for (const group of groups) {
      if (group.reclaimableBytes == null) {
        unknown += 1;
      } else {
        bytes += group.reclaimableBytes;
      }
    }
    return { bytes, unknown };
  }, [groups]);

  const membersOf = (group: DuplicateGroup): MediaAsset[] =>
    group.assetIds.map((id) => library.assetsById.get(id)).filter((m): m is MediaAsset => Boolean(m));

  const header = (
    <View>
      <ScreenHeader
        title="Duplicates"
        subtitle={
          groups.length === 0
            ? undefined
            : `${countLabel(groups.length, 'group')}${
                reclaimable.bytes > 0 ? ` · ≈ ${formatBytes(reclaimable.bytes)}${reclaimable.unknown ? '+' : ''} to free` : ''
              }`
        }
      />
      <SegmentedControl<Filter>
        value={filter}
        onChange={setFilter}
        options={[
          { value: 'all', label: 'All' },
          { value: 'exact', label: 'Exact copies' },
          { value: 'near', label: 'Near copies' },
        ]}
      />
      <Text style={styles.explain}>
        {filter === 'near'
          ? 'Near copies share dimensions and look almost pixel-identical, like a re-saved or edited export.'
          : 'Exact copies have byte-for-byte identical originals. We suggest a keeper; you choose.'}
      </Text>
    </View>
  );

  return (
    <Screen edges={['top']}>
      <AnalysisGate feature="Duplicate detection" hasResults={groups.length > 0}>
        <FlatList
          data={groups}
          keyExtractor={(group) => group.id}
          ListHeaderComponent={header}
          contentContainerStyle={styles.list}
          ItemSeparatorComponent={() => <View style={styles.separator} />}
          ListEmptyComponent={
            <View style={styles.empty}>
              <EmptyState
                icon={<CheckCircle2 color={colors.limeInk} size={32} strokeWidth={2.4} />}
                title="No duplicates here."
                subtitle={
                  library.dismissedGroups.size > 0
                    ? 'Groups you skipped stay hidden. You can bring them back in Settings.'
                    : 'Your camera roll is copy-free right now.'
                }
              />
            </View>
          }
          renderItem={({ item: group }) => {
            const members = membersOf(group);
            if (members.length < 2) {
              return null;
            }
            return (
              <GroupReviewCard
                title={group.kind === 'exact' ? 'Identical copies' : 'Near-identical copies'}
                subtitle={`${countLabel(members.length, 'copy', 'copies')}${
                  group.reclaimableBytes != null && group.reclaimableBytes > 0
                    ? ` · ≈ ${formatBytes(group.reclaimableBytes)} to free`
                    : ''
                }`}
                members={members}
                suggestedId={group.suggestedKeeperId}
                suggestionLabel="Suggested keeper"
                protectedIds={library.protectedIds}
                markedIds={actions.pendingSet}
                onOpen={actions.openPreview}
                onSkip={() => void library.dismissGroup(group.id)}
                onApply={({ keepers, toMark }) => {
                  actions.keep(keepers);
                  actions.markForDeletion(toMark);
                  void library.dismissGroup(group.id);
                  if (toMark.length > 0) {
                    showToast({
                      text: `${countLabel(toMark.length, 'copy', 'copies')} added to your deletion review`,
                      actionLabel: 'Review',
                      onAction: () => router.push('/review'),
                    });
                  }
                }}
              />
            );
          }}
        />
      </AnalysisGate>
      {toast}
    </Screen>
  );
}

const styles = StyleSheet.create({
  list: {
    paddingBottom: 120,
  },
  explain: {
    ...typography.caption,
    paddingHorizontal: 20,
    marginTop: 10,
    marginBottom: 16,
  },
  separator: {
    height: 14,
  },
  empty: {
    paddingTop: 60,
    minHeight: 360,
  },
});
