import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';

import { CustomRecipeSheet } from '@/components/recipes/CustomRecipeSheet';
import { Screen } from '@/components/Screen';
import { Icon, type IconName } from '@/components/ui/Icon';
import { ScreenHeader } from '@/components/ui/ScreenHeader';
import { SectionHeader } from '@/components/ui/SectionHeader';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import { describeCustomRecipe, lastWeekendRange, type RecipeId, type RecipeParams } from '@/domain/recipes';
import { formatBytes } from '@/domain/storage';
import type { CustomRecipe } from '@/domain/types';
import { useCleanupStats, useSessionLauncher } from '@/features/cleanup/hooks';
import { useLibrary } from '@/features/library/LibraryProvider';
import { useNow } from '@/hooks/useNow';
import { lightImpact, selectionHaptic } from '@/services/haptics';
import { colors, font, gutter, s } from '@/theme';
import { countLabel, formatCaptureDate, formatCount } from '@/utils/format';

interface RecipeArt {
  title: string;
  description: string;
  icon: IconName;
  tint: string;
  ink: string;
  noun: string;
}

// Display copy and icon treatment from the approved Recipes mockup.
const ART: Record<RecipeId, RecipeArt> = {
  'one-minute': {
    title: 'Quick 25',
    description: 'A quick stack of 25 unreviewed photos',
    icon: 'clock',
    tint: colors.limeTint,
    ink: colors.limeInk,
    noun: 'photo',
  },
  'last-30-days': {
    title: 'Last 30 days',
    description: 'Everything unreviewed from the past month',
    icon: 'clock',
    tint: '#E8EAFF',
    ink: colors.blue,
    noun: 'item',
  },
  'recent-clutter': {
    title: 'Recent clutter',
    description: 'Fresh screenshots and screen recordings',
    icon: 'images',
    tint: colors.coralTint,
    ink: colors.coralInk,
    noun: 'item',
  },
  'screenshot-sweep': {
    title: 'Screenshot sweep',
    description: 'Clear the clutter you no longer need.',
    icon: 'images',
    tint: colors.yellowTint,
    ink: colors.yellowInk,
    noun: 'screenshot',
  },
  'big-file-hunt': {
    title: 'Biggest space users',
    description: 'Your largest files, first',
    icon: 'film',
    tint: '#E8EAFF',
    ink: colors.blue,
    noun: 'item',
  },
  'weekend-cleanup': {
    title: 'Weekend cleanup',
    description: 'Relive the weekend, keep the best',
    icon: 'sparkles',
    tint: colors.coralTint,
    ink: colors.coralInk,
    noun: 'item',
  },
  'duplicate-detox': {
    title: 'Duplicate detox',
    description: 'Extra copies, with your keepers left out',
    icon: 'copy',
    tint: '#E8EAFF',
    ink: colors.blue,
    noun: 'copy',
  },
  'document-check': {
    title: 'Document check',
    description: 'Screenshots with readable text, reviewed with care',
    icon: 'shield',
    tint: colors.limeTint,
    ink: colors.limeInk,
    noun: 'screenshot',
  },
  'old-memories': {
    title: 'Old memories',
    description: 'Revisit a year from your past',
    icon: 'camera',
    tint: colors.yellowTint,
    ink: colors.yellowInk,
    noun: 'item',
  },
};

function RecipeItem({
  id,
  params,
  title,
  controls,
  note,
  expanded,
  onToggle,
}: {
  id: RecipeId;
  params: RecipeParams;
  title?: string;
  controls?: ReactNode;
  note?: string;
  expanded: boolean;
  onToggle: () => void;
}) {
  const { previewRecipe, launchRecipe } = useSessionLauncher();
  const art = ART[id];
  const queue = useMemo(() => previewRecipe(id, params), [id, params, previewRecipe]);
  const count = queue.assets.length;
  const bytes = queue.sizeBased ? queue.assets.reduce((sum, asset) => sum + (asset.fileSize ?? 0), 0) : 0;
  const plural = art.noun === 'copy' ? 'copies' : undefined;

  const icon = (
    <View style={[styles.icon, { backgroundColor: art.tint }]}>
      <Icon name={art.icon} size={22} color={art.ink} />
    </View>
  );

  if (!expanded) {
    return (
      <Pressable
        onPress={() => {
          void selectionHaptic();
          onToggle();
        }}
        accessibilityRole="button"
        accessibilityState={{ expanded: false }}
        accessibilityLabel={`${art.title}. ${art.description}. ${count > 0 ? `${formatCount(count)} ready` : 'Nothing to review right now'}`}
        style={({ pressed }) => [styles.row, pressed && styles.pressed]}
      >
        {icon}
        <View style={styles.flex}>
          <Text style={styles.rowTitle}>{art.title}</Text>
          <Text style={styles.rowDescription}>{art.description}</Text>
          {count > 0 ? (
            <Text style={styles.rowReady}>
              {id === 'one-minute' ? `${formatCount(count)} ready` : `${countLabel(count, 'item')} ready`}
            </Text>
          ) : null}
        </View>
        <Icon name="chevronRight" size={18} color={colors.chevron} />
      </Pressable>
    );
  }

  return (
    <View style={styles.selected}>
      <Pressable
        onPress={onToggle}
        accessibilityRole="button"
        accessibilityState={{ expanded: true }}
        accessibilityLabel={`${art.title}. ${art.description}`}
        style={styles.head}
      >
        {icon}
        <View style={styles.flex}>
          <Text style={styles.headTitle}>{art.title}</Text>
          <Text style={styles.headDescription}>{art.description}</Text>
        </View>
        <View style={styles.check}>
          <Icon name="check" size={15} color={colors.white} />
        </View>
      </Pressable>
      {controls ? <View style={styles.controls}>{controls}</View> : null}
      <View style={styles.stat}>
        <Text style={styles.statCount} numberOfLines={1}>
          {count === 0 ? 'Nothing to review right now' : countLabel(count, art.noun, plural)}
        </Text>
        {bytes > 0 ? <Text style={styles.statSize}>≈ {formatBytes(bytes)} measured</Text> : null}
      </View>
      {note ? <Text style={styles.note}>{note}</Text> : null}
      <Pressable
        onPress={() => {
          void lightImpact();
          launchRecipe(id, params, title);
        }}
        disabled={count === 0}
        accessibilityRole="button"
        accessibilityState={{ disabled: count === 0 }}
        accessibilityLabel={count === 0 ? 'All caught up' : `Start ${art.title}`}
        style={({ pressed }) => [styles.button, pressed && styles.buttonPressed, count === 0 && styles.buttonDisabled]}
      >
        <Text style={[styles.buttonText, count === 0 && styles.buttonTextDisabled]}>
          {count === 0 ? 'All caught up' : 'Start this cleanup   →'}
        </Text>
      </Pressable>
    </View>
  );
}

function CustomRow({
  recipe,
  onEdit,
  onRemove,
}: {
  recipe: CustomRecipe;
  onEdit: () => void;
  onRemove: () => void;
}) {
  const { previewCustomRecipe, launchCustomRecipe } = useSessionLauncher();
  const [busy, setBusy] = useState(false);
  const estimate = useMemo(() => previewCustomRecipe(recipe, null), [previewCustomRecipe, recipe]);
  const needsAlbum = Boolean(recipe.albumId);

  return (
    <View style={styles.custom}>
      <View style={styles.customHead}>
        <View style={[styles.icon, { backgroundColor: colors.blueTintSoft }]}>
          <Icon name="flag" size={20} color={colors.blue} />
        </View>
        <View style={styles.flex}>
          <Text style={styles.rowTitle} numberOfLines={1}>
            {recipe.name}
          </Text>
          <Text style={styles.rowDescription} numberOfLines={2}>
            {describeCustomRecipe(recipe, formatCaptureDate)}
          </Text>
          <Text style={styles.rowReady}>
            {needsAlbum ? 'Count is checked when you start' : `${countLabel(estimate.assets.length, 'item')} ready`}
          </Text>
        </View>
      </View>
      <View style={styles.customActions}>
        <Pressable
          onPress={async () => {
            void lightImpact();
            setBusy(true);
            try {
              const started = await launchCustomRecipe(recipe);
              if (started === 0) {
                Alert.alert('Nothing to review', 'This recipe matches nothing right now. Try widening it.');
              }
            } finally {
              setBusy(false);
            }
          }}
          disabled={busy || (!needsAlbum && estimate.assets.length === 0)}
          accessibilityRole="button"
          accessibilityLabel={`Start ${recipe.name}`}
          style={({ pressed }) => [
            styles.customStart,
            pressed && styles.buttonPressed,
            (busy || (!needsAlbum && estimate.assets.length === 0)) && styles.buttonDisabled,
          ]}
        >
          <Text style={styles.buttonText}>{busy ? 'Starting…' : 'Start'}</Text>
        </Pressable>
        <Pressable onPress={onEdit} accessibilityRole="button" accessibilityLabel={`Edit ${recipe.name}`} hitSlop={8} style={styles.customGhost}>
          <Text style={styles.customGhostText}>Edit</Text>
        </Pressable>
        <Pressable
          onPress={() =>
            Alert.alert(`Remove "${recipe.name}"?`, 'Only the recipe is removed. Your photos are untouched.', [
              { text: 'Cancel', style: 'cancel' },
              { text: 'Remove', style: 'destructive', onPress: onRemove },
            ])
          }
          accessibilityRole="button"
          accessibilityLabel={`Remove ${recipe.name}`}
          hitSlop={8}
          style={styles.customGhost}
        >
          <Text style={[styles.customGhostText, styles.destructive]}>Remove</Text>
        </Pressable>
      </View>
    </View>
  );
}

export default function RecipesScreen() {
  const library = useLibrary();
  const stats = useCleanupStats();
  const [open, setOpen] = useState<RecipeId | null>('screenshot-sweep');
  const [age, setAge] = useState<'30' | '90' | '365'>('30');
  const [weeksBack, setWeeksBack] = useState<'0' | '1' | '2'>('0');
  const [editing, setEditing] = useState<CustomRecipe | null | 'new'>(null);
  const now = useNow();
  const { refreshAlbums } = library;

  useEffect(() => {
    if (editing !== null) {
      void refreshAlbums();
    }
  }, [editing, refreshAlbums]);

  const years = useMemo(() => {
    const set = new Set<number>();
    for (const asset of library.assets) {
      if (asset.creationTime > 0) {
        set.add(new Date(asset.creationTime).getFullYear());
      }
    }
    return [...set].sort((a, b) => a - b);
  }, [library.assets]);
  const [year, setYear] = useState<string | null>(null);
  const chosenYear = year ?? (years[0] != null ? String(years[0]) : null);

  const screenshotParams = useMemo(() => ({ olderThanDays: Number(age) }), [age]);
  const weekendRange = useMemo(() => lastWeekendRange(now, Number(weeksBack)), [now, weeksBack]);
  const weekendParams = useMemo(() => ({ range: weekendRange }), [weekendRange]);
  const yearParams = useMemo(() => ({ year: chosenYear ? Number(chosenYear) : undefined }), [chosenYear]);
  const empty = useMemo(() => ({}), []);
  const bigParams = useMemo(() => ({ limit: 60 }), []);
  const quickParams = useMemo(() => ({ limit: 25 }), []);

  const videosUnsized = library.assets.some((asset) => asset.fileSize == null);
  const item = (id: RecipeId) => ({
    id,
    expanded: open === id,
    onToggle: () => setOpen((current) => (current === id ? null : id)),
  });

  return (
    <Screen edges={['top']}>
      <ScrollView contentContainerStyle={styles.list} showsVerticalScrollIndicator={false}>
        <ScreenHeader
          eyebrow="Curated cleanups"
          title={'Small sessions.\nBig difference.'}
          subtitle="Choose a focus and start swiping."
        />

        <SectionHeader title="Quick cleanups" tight />
        <View style={styles.body}>
          <RecipeItem {...item('one-minute')} params={quickParams} />
          <RecipeItem {...item('last-30-days')} params={empty} />
          <RecipeItem
            {...item('recent-clutter')}
            params={empty}
            note="Screenshots and screen recordings captured or added in the last two weeks."
          />
          <RecipeItem
            {...item('screenshot-sweep')}
            params={screenshotParams}
            controls={
              <SegmentedControl
                variant="dark"
                flush
                value={age}
                onChange={setAge}
                options={[
                  { value: '30', label: '30+ days' },
                  { value: '90', label: '3+ months' },
                  { value: '365', label: '1+ year' },
                ]}
              />
            }
          />
        </View>

        <SectionHeader title="Smart cleanups" tight />
        <View style={styles.body}>
          <Pressable
            onPress={() => {
              void selectionHaptic();
              router.push('/cleanup/showdown');
            }}
            accessibilityRole="button"
            accessibilityLabel={`Shot Showdown. Pick the keeper from similar shots. ${
              stats.similar.groups > 0 ? `${countLabel(stats.similar.groups, 'group')} ready` : 'Nothing to compare right now'
            }`}
            style={({ pressed }) => [styles.row, pressed && styles.pressed]}
          >
            <View style={[styles.icon, { backgroundColor: colors.limeTint }]}>
              <Icon name="sparkles" size={22} color={colors.limeInk} />
            </View>
            <View style={styles.flex}>
              <Text style={styles.rowTitle}>Shot Showdown</Text>
              <Text style={styles.rowDescription}>Pick the keeper from near-identical shots</Text>
              {stats.similar.groups > 0 ? (
                <Text style={styles.rowReady}>
                  {countLabel(stats.similar.groups, 'group')} ready
                  {stats.similar.bursts > 0 ? ` · ${countLabel(stats.similar.bursts, 'burst')}` : ''}
                </Text>
              ) : null}
            </View>
            <Icon name="chevronRight" size={18} color={colors.chevron} />
          </Pressable>
          <RecipeItem
            {...item('big-file-hunt')}
            params={bigParams}
            note={
              videosUnsized
                ? library.nativeAnalysis
                  ? 'Some sizes are still being measured. Until then, this uses only measured items.'
                  : 'Without file sizes, this shows your longest videos first.'
                : undefined
            }
          />
          <RecipeItem
            {...item('weekend-cleanup')}
            params={weekendParams}
            title={`Weekend of ${formatCaptureDate(weekendRange.start)}`}
            controls={
              <SegmentedControl
                variant="dark"
                flush
                value={weeksBack}
                onChange={setWeeksBack}
                options={[
                  { value: '0', label: 'Last weekend' },
                  { value: '1', label: '2 ago' },
                  { value: '2', label: '3 ago' },
                ]}
              />
            }
            note={`${formatCaptureDate(weekendRange.start)} to ${formatCaptureDate(weekendRange.end)}`}
          />
          <RecipeItem
            {...item('duplicate-detox')}
            params={empty}
            note={
              library.nativeAnalysis
                ? 'Suggested keepers are left out. Review groups first if you want to pick keepers yourself.'
                : 'Duplicate detection needs the Flick iOS build.'
            }
          />
          <RecipeItem
            {...item('document-check')}
            params={empty}
            note={
              library.nativeAnalysis
                ? library.ocrIndexed > 0
                  ? 'Receipts, confirmations and addresses tend to live here. Keep what you still need.'
                  : 'Index your screenshots in Screenshot Search first so Flick can read their text.'
                : 'Text recognition needs the Flick iOS build.'
            }
          />
          {chosenYear ? (
            <RecipeItem
              {...item('old-memories')}
              params={yearParams}
              title={`Memories from ${chosenYear}`}
              controls={
                <SegmentedControl
                  value={chosenYear}
                  onChange={setYear}
                  scrollable
                  flush
                  options={years.map((value) => ({ value: String(value), label: String(value) }))}
                />
              }
              note="For a single month, open it from the Memory timeline in Library."
            />
          ) : null}
        </View>

        <SectionHeader title="Your recipes" actionLabel="+ New" onAction={() => setEditing('new')} />
        <View style={styles.body}>
          {library.customRecipes.length === 0 ? (
            <Pressable
              onPress={() => setEditing('new')}
              accessibilityRole="button"
              accessibilityLabel="Create a custom recipe"
              style={({ pressed }) => [styles.row, styles.rowDashed, pressed && styles.pressed]}
            >
              <View style={[styles.icon, { backgroundColor: colors.blueWash }]}>
                <Icon name="plus" size={22} color={colors.blue} />
              </View>
              <View style={styles.flex}>
                <Text style={styles.rowTitle}>Build your own</Text>
                <Text style={styles.rowDescription}>Pick media type, album, dates, order and size. Saved on your phone.</Text>
              </View>
            </Pressable>
          ) : (
            library.customRecipes.map((recipe) => (
              <CustomRow
                key={recipe.id}
                recipe={recipe}
                onEdit={() => setEditing(recipe)}
                onRemove={() => void library.removeCustomRecipe(recipe.id)}
              />
            ))
          )}
          <Text style={styles.footnote}>Sessions can be paused, resumed, skipped and undone. Protected items are always left out.</Text>
        </View>
      </ScrollView>
      <CustomRecipeSheet
        visible={editing !== null}
        albums={library.albums}
        initial={editing === 'new' ? null : editing}
        onClose={() => setEditing(null)}
        onSave={library.saveCustomRecipe}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  list: {
    paddingBottom: s(40),
  },
  body: {
    paddingHorizontal: gutter,
  },
  flex: {
    flex: 1,
  },
  pressed: {
    opacity: 0.7,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: s(13),
    backgroundColor: colors.surface,
    paddingVertical: s(15),
    paddingHorizontal: s(13),
    borderWidth: 1,
    borderColor: '#F0EDE6',
    borderRadius: s(15),
    marginBottom: s(10),
  },
  rowDashed: {
    borderStyle: 'dashed',
    borderColor: colors.blueOutline,
  },
  icon: {
    width: s(43),
    height: s(43),
    borderRadius: s(13),
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowTitle: {
    ...font(13, 'bold', { lineHeight: 16 }),
  },
  rowDescription: {
    ...font(10, 'regular', { lineHeight: 15, color: '#80858C' }),
    marginTop: s(4),
  },
  rowReady: {
    ...font(10, 'bold', { lineHeight: 12, color: colors.blue }),
    marginTop: s(6),
    fontVariant: ['tabular-nums'],
  },
  selected: {
    backgroundColor: colors.surface,
    borderWidth: 1.5,
    borderColor: colors.blueOutline,
    borderRadius: s(17),
    padding: s(16),
    marginBottom: s(16),
  },
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: s(10),
  },
  headTitle: {
    ...font(14, 'bold', { lineHeight: 17 }),
  },
  headDescription: {
    ...font(10, 'regular', { lineHeight: 13.5, color: '#87898E' }),
    marginTop: s(5),
  },
  check: {
    width: s(23),
    height: s(23),
    borderRadius: s(12),
    backgroundColor: colors.blue,
    alignItems: 'center',
    justifyContent: 'center',
  },
  controls: {
    marginTop: s(14),
  },
  stat: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: s(8),
    marginTop: s(15),
    marginBottom: s(12),
  },
  statCount: {
    ...font(12, 'bold', { lineHeight: 14.5 }),
    flexShrink: 1,
    fontVariant: ['tabular-nums'],
  },
  statSize: {
    ...font(10, 'regular', { lineHeight: 12, color: '#8A8D92' }),
    fontVariant: ['tabular-nums'],
  },
  note: {
    ...font(10, 'regular', { lineHeight: 14, color: '#8A8D92' }),
    marginTop: -s(4),
    marginBottom: s(12),
  },
  button: {
    backgroundColor: colors.blue,
    borderRadius: s(12),
    padding: s(14),
    alignItems: 'center',
  },
  buttonPressed: {
    backgroundColor: colors.blueDeep,
  },
  buttonDisabled: {
    backgroundColor: colors.disabled,
  },
  buttonText: {
    ...font(12, 'bold', { lineHeight: 14.5, color: colors.white }),
  },
  buttonTextDisabled: {
    color: colors.disabledText,
  },
  custom: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: '#F0EDE6',
    borderRadius: s(15),
    padding: s(13),
    marginBottom: s(10),
  },
  customHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: s(13),
  },
  customActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: s(14),
    marginTop: s(12),
  },
  customStart: {
    backgroundColor: colors.blue,
    borderRadius: s(10),
    paddingVertical: s(9),
    paddingHorizontal: s(18),
  },
  customGhost: {
    paddingVertical: s(6),
  },
  customGhostText: {
    ...font(11, 'bold', { lineHeight: 14, color: colors.textSecondary }),
  },
  destructive: {
    color: colors.coralDeep,
  },
  footnote: {
    ...font(10, 'regular', { lineHeight: 15, color: colors.textMuted }),
    marginTop: s(8),
  },
});
