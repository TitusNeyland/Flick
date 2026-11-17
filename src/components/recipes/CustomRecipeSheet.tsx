import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';

import { CUSTOM_RECIPE_LIMITS } from '@/domain/recipes';
import type { CustomRecipe, MediaKind, RecipeSort } from '@/domain/types';
import type { AlbumSummary } from '@/services/mediaIndex';
import { selectionHaptic } from '@/services/haptics';
import { colors, font, radii, s } from '@/theme';
import { makeId } from '@/utils/ids';

import { AnimatedButton } from '../AnimatedButton';
import { BottomSheet } from '../BottomSheet';
import { SegmentedControl } from '../ui/SegmentedControl';

type Types = 'photo' | 'video' | 'both';
type Range = 'any' | '30' | 'year' | 'lastYear';

const DAY = 86_400_000;

function rangeFor(value: Range, now: number): CustomRecipe['range'] {
  const date = new Date(now);
  switch (value) {
    case '30':
      return { start: now - 30 * DAY, end: now };
    case 'year':
      return { start: new Date(date.getFullYear(), 0, 1).getTime(), end: now };
    case 'lastYear':
      return {
        start: new Date(date.getFullYear() - 1, 0, 1).getTime(),
        end: new Date(date.getFullYear(), 0, 1).getTime() - 1,
      };
    default:
      return null;
  }
}

function typesOf(recipe: CustomRecipe | null): Types {
  if (!recipe || recipe.mediaTypes.length === 2) {
    return recipe ? 'both' : 'photo';
  }
  return recipe.mediaTypes[0] === 'video' ? 'video' : 'photo';
}

interface CustomRecipeSheetProps {
  visible: boolean;
  albums: AlbumSummary[];
  /** When set, the sheet edits this recipe instead of creating one. */
  initial?: CustomRecipe | null;
  onClose: () => void;
  onSave: (recipe: CustomRecipe) => Promise<void>;
}

export function CustomRecipeSheet({ visible, albums, initial = null, onClose, onSave }: CustomRecipeSheetProps) {
  const [name, setName] = useState('');
  const [types, setTypes] = useState<Types>('photo');
  const [albumId, setAlbumId] = useState<string | null>(null);
  const [range, setRange] = useState<Range>('any');
  const [sort, setSort] = useState<RecipeSort>('newest');
  const [limit, setLimit] = useState<number | null>(25);
  const [includeReviewed, setIncludeReviewed] = useState(false);
  const [respectProtection, setRespectProtection] = useState(true);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!visible) {
      return;
    }
    setName(initial?.name ?? '');
    setTypes(typesOf(initial));
    setAlbumId(initial?.albumId ?? null);
    setRange('any');
    setSort(initial?.sort ?? 'newest');
    setLimit(initial ? initial.limit : 25);
    setIncludeReviewed(initial?.includeReviewed ?? false);
    setRespectProtection(initial?.respectProtection ?? true);
  }, [initial, visible]);

  const save = async () => {
    const trimmed = name.trim();
    if (!trimmed || busy) {
      return;
    }
    setBusy(true);
    try {
      const now = Date.now();
      const mediaTypes: MediaKind[] = types === 'both' ? ['photo', 'video'] : [types];
      const album = albums.find((item) => item.id === albumId) ?? null;
      await onSave({
        id: initial?.id ?? makeId('recipe'),
        name: trimmed,
        mediaTypes,
        albumId: album?.id ?? null,
        albumTitle: album?.title ?? null,
        range: range === 'any' ? (initial?.range ?? null) : rangeFor(range, now),
        sort,
        limit,
        includeReviewed,
        respectProtection,
        createdAt: initial?.createdAt ?? now,
        updatedAt: now,
      });
      onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <BottomSheet visible={visible} title={initial ? 'Edit recipe' : 'Custom recipe'} onClose={onClose}>
      <ScrollView style={styles.scroll} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        <TextInput
          value={name}
          onChangeText={setName}
          placeholder="Recipe name"
          placeholderTextColor={colors.textTertiary}
          maxLength={40}
          returnKeyType="done"
          style={styles.input}
          accessibilityLabel="Recipe name"
        />

        <Text style={styles.label}>WHAT</Text>
        <SegmentedControl<Types>
          flush
          value={types}
          onChange={setTypes}
          options={[
            { value: 'photo', label: 'Photos' },
            { value: 'video', label: 'Videos' },
            { value: 'both', label: 'Both' },
          ]}
        />

        {albums.length > 0 ? (
          <>
            <Text style={styles.label}>ALBUM</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
              {[{ id: null as string | null, title: 'Whole library' }, ...albums].map((album) => {
                const on = album.id === albumId;
                return (
                  <Pressable
                    key={album.id ?? 'all'}
                    onPress={() => {
                      void selectionHaptic();
                      setAlbumId(album.id);
                    }}
                    accessibilityRole="radio"
                    accessibilityState={{ selected: on }}
                    style={[styles.chip, on && styles.chipOn]}
                  >
                    <Text style={[styles.chipText, on && styles.chipTextOn]} numberOfLines={1}>
                      {album.title}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          </>
        ) : null}

        <Text style={styles.label}>WHEN</Text>
        <SegmentedControl<Range>
          flush
          value={range}
          onChange={setRange}
          options={[
            { value: 'any', label: initial?.range ? 'Keep' : 'Any time' },
            { value: '30', label: '30 days' },
            { value: 'year', label: 'This year' },
            { value: 'lastYear', label: 'Last year' },
          ]}
        />

        <Text style={styles.label}>ORDER</Text>
        <SegmentedControl<RecipeSort>
          flush
          value={sort}
          onChange={setSort}
          options={[
            { value: 'newest', label: 'Newest' },
            { value: 'oldest', label: 'Oldest' },
            { value: 'largest', label: 'Largest' },
            { value: 'longest', label: 'Longest' },
          ]}
        />

        <Text style={styles.label}>HOW MANY</Text>
        <View style={styles.chipsRow}>
          {CUSTOM_RECIPE_LIMITS.map((value) => {
            const on = value === limit;
            return (
              <Pressable
                key={value ?? 'all'}
                onPress={() => {
                  void selectionHaptic();
                  setLimit(value);
                }}
                accessibilityRole="radio"
                accessibilityState={{ selected: on }}
                style={[styles.chip, styles.chipFlex, on && styles.chipOn]}
              >
                <Text style={[styles.chipText, on && styles.chipTextOn]}>{value ?? 'All'}</Text>
              </Pressable>
            );
          })}
        </View>

        <View style={styles.switchRow}>
          <View style={styles.flex}>
            <Text style={styles.switchTitle}>Include reviewed items</Text>
            <Text style={styles.switchCaption}>Off: only photos you have never decided on.</Text>
          </View>
          <Switch value={includeReviewed} onValueChange={setIncludeReviewed} trackColor={{ true: colors.blue, false: colors.disabled }} />
        </View>
        <View style={styles.switchRow}>
          <View style={styles.flex}>
            <Text style={styles.switchTitle}>Respect protected photos</Text>
            <Text style={styles.switchCaption}>Leaves out protected and rule-protected photos.</Text>
          </View>
          <Switch value={respectProtection} onValueChange={setRespectProtection} trackColor={{ true: colors.blue, false: colors.disabled }} />
        </View>

        <AnimatedButton label={initial ? 'Save changes' : 'Save recipe'} onPress={() => void save()} disabled={busy || !name.trim()} />
      </ScrollView>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  scroll: {
    maxHeight: s(520),
  },
  flex: {
    flex: 1,
  },
  input: {
    ...font(13, 'semibold', { lineHeight: 18 }),
    minHeight: s(48),
    borderRadius: radii.md,
    backgroundColor: colors.surfaceSunken,
    paddingHorizontal: s(14),
    marginBottom: s(6),
  },
  label: {
    ...font(9, 'bold', { letterSpacing: 1, lineHeight: 11, color: '#989BA0' }),
    marginTop: s(14),
    marginBottom: s(8),
  },
  chips: {
    gap: s(6),
  },
  chipsRow: {
    flexDirection: 'row',
    gap: s(6),
  },
  chip: {
    paddingVertical: s(8),
    paddingHorizontal: s(12),
    borderRadius: s(9),
    backgroundColor: colors.chipTrack,
    maxWidth: s(170),
  },
  chipFlex: {
    flex: 1,
    alignItems: 'center',
  },
  chipOn: {
    backgroundColor: colors.chipActive,
  },
  chipText: {
    ...font(10, 'semibold', { lineHeight: 12, color: '#757980' }),
  },
  chipTextOn: {
    color: colors.white,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: s(12),
    marginTop: s(14),
    marginBottom: s(4),
  },
  switchTitle: {
    ...font(12, 'bold', { lineHeight: 15 }),
  },
  switchCaption: {
    ...font(10, 'regular', { lineHeight: 13, color: colors.textSecondary }),
    marginTop: 2,
  },
});
