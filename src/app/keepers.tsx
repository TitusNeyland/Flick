import { useEffect, useMemo, useState } from 'react';
import { Alert, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import * as Sharing from 'expo-sharing';
import { FolderPlus, Share2, ShieldCheck, Sparkles } from 'lucide-react-native';

import { EmptyState } from '@/components/EmptyState';
import { Screen } from '@/components/Screen';
import { CollectionPickerSheet } from '@/components/ui/CollectionPickerSheet';
import { Icon } from '@/components/ui/Icon';
import { ScreenHeader } from '@/components/ui/ScreenHeader';
import { SelectableGrid } from '@/components/ui/SelectableGrid';
import { TextPromptSheet } from '@/components/ui/TextPromptSheet';
import { useToast } from '@/components/ui/Toast';
import { suggestCollectionNames } from '@/domain/keeperStudio';
import type { MediaAsset } from '@/domain/types';
import { useCleanupActions } from '@/features/cleanup/hooks';
import { useSelection } from '@/features/cleanup/useSelection';
import { useLibrary } from '@/features/library/LibraryProvider';
import { useSession } from '@/hooks/useSession';
import { shareAssets } from '@/services/analysisService';
import { lightImpact } from '@/services/haptics';
import { resolveShareableUri } from '@/services/photoService';
import { colors, font, gutter, s } from '@/theme';
import { countLabel, formatCount } from '@/utils/format';
import { routes } from '@/utils/routes';

const NONE: ReadonlySet<string> = new Set();

export default function KeepersScreen() {
  const library = useLibrary();
  const session = useSession();
  const actions = useCleanupActions('Keeper Studio');
  const { toast, showToast } = useToast(150);
  const [creating, setCreating] = useState<string | null>(null);
  const [collecting, setCollecting] = useState(false);
  const [sharing, setSharing] = useState(false);

  const items = useMemo(
    () =>
      [...session.activity.keptIds]
        .reverse()
        .map((id) => library.assetsById.get(id))
        .filter((asset): asset is MediaAsset => Boolean(asset)),
    [library.assetsById, session.activity.keptIds],
  );
  const ids = useMemo(() => items.map((item) => item.id), [items]);
  const selection = useSelection(ids, NONE);
  const { start } = selection;

  useEffect(() => {
    start();
  }, [start]);

  const selected = useMemo(
    () => items.filter((item) => selection.selected.has(item.id)),
    [items, selection.selected],
  );
  const chosen = selected.length > 0 ? selected : items;
  const suggestions = useMemo(
    () => suggestCollectionNames(chosen, library.collections.map((collection) => collection.name)),
    [chosen, library.collections],
  );
  const chosenIds = chosen.map((asset) => asset.id);

  const share = async () => {
    if (chosen.length === 0 || sharing) {
      return;
    }
    setSharing(true);
    try {
      if (library.nativeAnalysis && Platform.OS === 'ios') {
        const outcome = await shareAssets(chosenIds);
        if (outcome && outcome.failedIds.length > 0) {
          showToast({
            text: `${formatCount(outcome.failedIds.length)} ${outcome.failedIds.length === 1 ? 'item is' : 'items are'} only in iCloud and could not be exported`,
          });
        }
        return;
      }
      if (chosen.length > 1) {
        Alert.alert('One at a time here', 'Sharing several items at once needs the Flick iPhone build. Pick one photo to share.');
        return;
      }
      if (!(await Sharing.isAvailableAsync())) {
        Alert.alert('Sharing is unavailable on this device.');
        return;
      }
      const local = await resolveShareableUri(chosen[0]!.id, true);
      if (local) {
        await Sharing.shareAsync(local);
      } else {
        Alert.alert("Couldn't export this item.");
      }
    } finally {
      setSharing(false);
    }
  };

  const header = (
    <View>
      <ScreenHeader
        eyebrow="Keeper Studio"
        title="Let's do something with the good ones."
        subtitle={
          items.length
            ? `${countLabel(items.length, 'photo')} you kept this cleanup. Tap to choose, or use all of them.`
            : undefined
        }
      />
      {items.length > 0 ? (
        <View style={styles.body}>
          {suggestions.length > 0 ? (
            <View style={styles.suggestions}>
              <View style={styles.suggestHead}>
                <Sparkles color={colors.blue} size={14} strokeWidth={2.4} />
                <Text style={styles.suggestTitle}>New collection from {selected.length ? 'your selection' : 'all keepers'}</Text>
              </View>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
                {suggestions.map((name) => (
                  <Pressable
                    key={name}
                    onPress={() => {
                      void lightImpact();
                      setCreating(name);
                    }}
                    accessibilityRole="button"
                    accessibilityLabel={`Create collection ${name}`}
                    style={({ pressed }) => [styles.chip, pressed && styles.pressed]}
                  >
                    <Icon name="plus" size={13} color={colors.blue} strokeWidth={2.4} />
                    <Text style={styles.chipText}>{name}</Text>
                  </Pressable>
                ))}
                <Pressable
                  onPress={() => setCreating('')}
                  accessibilityRole="button"
                  accessibilityLabel="Create collection with your own name"
                  style={({ pressed }) => [styles.chip, styles.chipGhost, pressed && styles.pressed]}
                >
                  <Text style={styles.chipText}>Own name…</Text>
                </Pressable>
              </ScrollView>
              <Text style={styles.suggestNote}>Names come from dates only. Flick never guesses places or people.</Text>
            </View>
          ) : null}
          <View style={styles.toolRow}>
            <Tool
              icon={<FolderPlus color={colors.blue} size={18} strokeWidth={2.3} />}
              label="Add to collection"
              onPress={() => setCollecting(true)}
            />
            <Tool
              icon={<Share2 color={colors.blue} size={18} strokeWidth={2.3} />}
              label={sharing ? 'Sharing…' : `Share ${selected.length ? formatCount(selected.length) : 'all'}`}
              disabled={sharing}
              onPress={() => void share()}
            />
            <Tool
              icon={<ShieldCheck color={colors.limeInk} size={18} strokeWidth={2.3} />}
              label="Protect"
              onPress={() => {
                void library.protect(chosenIds).then(() => showToast({ text: `Protected ${countLabel(chosenIds.length, 'photo')}` }));
              }}
            />
          </View>
          <Text style={styles.hint}>
            {selected.length ? `${countLabel(selected.length, 'photo')} selected` : 'Nothing selected: actions use every keeper.'}
          </Text>
        </View>
      ) : null}
    </View>
  );

  return (
    <Screen edges={['top']}>
      <SelectableGrid
        items={items}
        selected={selection.selected}
        selecting
        protectedIds={library.protectedIds}
        onToggle={selection.toggle}
        onStartSelecting={selection.toggle}
        onOpen={actions.openPreview}
        header={header}
        bottomInset={60}
        empty={
          <View style={styles.empty}>
            <EmptyState
              icon={<Sparkles color={colors.blue} size={32} strokeWidth={2.4} />}
              title="No keepers yet this cleanup."
              subtitle="Photos you keep while swiping show up here, ready to organise, protect or share."
              actionLabel="Start swiping"
              onAction={() => router.navigate('/swipe')}
            />
          </View>
        }
      />
      <TextPromptSheet
        visible={creating !== null}
        title="New collection"
        placeholder="Collection name"
        confirmLabel="Create"
        initialValue={creating ?? ''}
        onClose={() => setCreating(null)}
        onSubmit={async (name) => {
          const id = await library.createCollection(name, chosenIds);
          showToast({ text: `Created ${name} with ${countLabel(chosenIds.length, 'photo')}` });
          router.push(routes.collection(id));
        }}
      />
      <CollectionPickerSheet
        visible={collecting}
        assetIds={chosenIds}
        onClose={() => setCollecting(false)}
        onDone={(name) => showToast({ text: `Added ${countLabel(chosenIds.length, 'photo')} to ${name}` })}
      />
      {toast}
    </Screen>
  );
}

function Tool({
  icon,
  label,
  onPress,
  disabled,
}: {
  icon: React.ReactNode;
  label: string;
  onPress: () => void;
  disabled?: boolean;
}) {
  return (
    <Pressable
      onPress={() => {
        void lightImpact();
        onPress();
      }}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => [styles.tool, pressed && styles.pressed, disabled && styles.disabled]}
    >
      {icon}
      <Text style={styles.toolText} numberOfLines={2}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  body: {
    paddingHorizontal: gutter,
    marginBottom: s(12),
  },
  pressed: {
    opacity: 0.7,
  },
  disabled: {
    opacity: 0.5,
  },
  suggestions: {
    backgroundColor: colors.blueWash,
    borderRadius: s(14),
    paddingVertical: s(12),
    marginBottom: s(12),
    marginTop: -s(6),
  },
  suggestHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: s(6),
    paddingHorizontal: s(12),
    marginBottom: s(8),
  },
  suggestTitle: {
    ...font(12, 'bold', { lineHeight: 15 }),
    flex: 1,
  },
  chips: {
    paddingHorizontal: s(12),
    gap: s(8),
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: s(4),
    backgroundColor: colors.surface,
    borderRadius: s(10),
    paddingVertical: s(8),
    paddingHorizontal: s(11),
    borderWidth: 1,
    borderColor: colors.blueOutline,
  },
  chipGhost: {
    borderStyle: 'dashed',
  },
  chipText: {
    ...font(11, 'bold', { lineHeight: 14, color: colors.blueInk }),
  },
  suggestNote: {
    ...font(9, 'regular', { lineHeight: 12, color: colors.textMuted }),
    paddingHorizontal: s(12),
    marginTop: s(8),
  },
  toolRow: {
    flexDirection: 'row',
    gap: s(8),
  },
  tool: {
    flex: 1,
    alignItems: 'center',
    gap: s(6),
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: s(13),
    paddingVertical: s(12),
    paddingHorizontal: s(6),
  },
  toolText: {
    ...font(10, 'bold', { lineHeight: 12.5 }),
    textAlign: 'center',
  },
  hint: {
    ...font(10, 'regular', { lineHeight: 13, color: colors.textMuted }),
    marginTop: s(10),
  },
  empty: {
    paddingTop: s(40),
    minHeight: s(360),
  },
});
