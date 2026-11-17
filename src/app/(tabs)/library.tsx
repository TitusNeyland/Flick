import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { Search } from 'lucide-react-native';

import { AppHeader } from '@/components/AppHeader';
import { LibraryImage } from '@/components/LibraryImage';
import { useTabBarSpace } from '@/components/navigation/FlickTabBar';
import { MoreFromUs } from '@/components/promo/MoreFromUs';
import { Screen } from '@/components/Screen';
import { Icon, type IconName } from '@/components/ui/Icon';
import { PageHeading } from '@/components/ui/ScreenHeader';
import { SectionHeader } from '@/components/ui/SectionHeader';
import { TextPromptSheet } from '@/components/ui/TextPromptSheet';
import { RECIPES } from '@/domain/recipes';
import { buildTimeline } from '@/domain/timeline';
import { useLibrary } from '@/features/library/LibraryProvider';
import { useFocusedMemo } from '@/hooks/useIsFocusedValue';
import { colors, font, gutter, s } from '@/theme';
import { countLabel, formatCount, formatMonthYear } from '@/utils/format';
import { routes } from '@/utils/routes';

function Tool({
  title,
  caption,
  icon,
  onPress,
}: {
  title: string;
  caption: string;
  icon: IconName | 'search';
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${title}. ${caption}`}
      style={({ pressed }) => [styles.tool, pressed && styles.pressed]}
    >
      <View style={styles.toolIcon}>
        {icon === 'search' ? (
          <Search color={colors.blue} size={s(19)} strokeWidth={2.2} />
        ) : (
          <Icon name={icon} size={21} color={colors.blue} />
        )}
      </View>
      <Text style={styles.toolTitle} numberOfLines={1}>
        {title}
      </Text>
      <Text style={styles.toolCaption} numberOfLines={1}>
        {caption}
      </Text>
    </Pressable>
  );
}

type Tile = { kind: 'collection'; id: string } | { kind: 'add' };

export default function LibraryScreen() {
  const library = useLibrary();
  const tabSpace = useTabBarSpace();
  const [creating, setCreating] = useState(false);

  const timeline = useFocusedMemo(() => buildTimeline(library.assets), [library.assets]);
  const recentMonths = useMemo(() => timeline.flatMap((year) => year.months).slice(0, 6), [timeline]);

  const tileRows = useMemo(() => {
    const tiles: Tile[] = [
      ...library.collections.map((collection): Tile => ({ kind: 'collection', id: collection.id })),
      { kind: 'add' },
    ];
    const rows: Tile[][] = [];
    for (let index = 0; index < tiles.length; index += 2) {
      rows.push(tiles.slice(index, index + 2));
    }
    return rows;
  }, [library.collections]);
  const collectionsById = useMemo(
    () => new Map(library.collections.map((collection) => [collection.id, collection])),
    [library.collections],
  );

  return (
    <Screen edges={['top']}>
      <ScrollView contentContainerStyle={{ paddingBottom: tabSpace + s(18) }} showsVerticalScrollIndicator={false}>
        <AppHeader />

        <View style={styles.body}>
          <PageHeading
            eyebrow="Your space"
            eyebrowTone="muted"
            title={
              <>
                Your library<Text style={styles.dot}>.</Text>
              </>
            }
            subtitle="Keep the moments that matter."
          />

          <View style={styles.tools}>
            <Tool
              title="Protected"
              caption={countLabel(library.protectedIds.size, 'photo')}
              icon="shield"
              onPress={() => router.push('/protected')}
            />
            <Tool
              title="Recipes"
              caption={countLabel(RECIPES.length + library.customRecipes.length, 'cleanup')}
              icon="sparkles"
              onPress={() => router.push('/recipes')}
            />
            <Tool
              title="Search"
              caption={library.ocrIndexed > 0 ? `${formatCount(library.ocrIndexed)} screenshots` : 'Screenshots'}
              icon="search"
              onPress={() => router.push('/search')}
            />
            <Tool title="Insights" caption="View stats" icon="bars" onPress={() => router.push('/insights')} />
          </View>
        </View>

        <SectionHeader title="Collections" actionLabel="+ New" onAction={() => setCreating(true)} />
        <View style={[styles.body, styles.collections]}>
          {tileRows.map((row, rowIndex) => (
            <View key={rowIndex} style={styles.collectionRow}>
              {row.map((tile) => {
                if (tile.kind === 'add') {
                  return (
                    <Pressable
                      key="add"
                      onPress={() => setCreating(true)}
                      accessibilityRole="button"
                      accessibilityLabel="New collection. Save photos together"
                      style={({ pressed }) => [styles.collection, styles.add, pressed && styles.pressed]}
                    >
                      <View style={styles.addIcon}>
                        <Icon name="plus" size={26} color={colors.blue} />
                      </View>
                      <Text style={styles.addTitle}>New collection</Text>
                      <Text style={styles.addCaption}>Save photos together</Text>
                    </Pressable>
                  );
                }
                const collection = collectionsById.get(tile.id);
                if (!collection) {
                  return null;
                }
                const cover =
                  (collection.coverAssetId && library.assetsById.get(collection.coverAssetId)) ||
                  collection.assetIds.map((id) => library.assetsById.get(id)).find(Boolean);
                const count = countLabel(collection.assetIds.length, 'item');
                return (
                  <Pressable
                    key={collection.id}
                    onPress={() => router.push(routes.collection(collection.id))}
                    accessibilityRole="button"
                    accessibilityLabel={`${collection.name}, ${count}`}
                    style={({ pressed }) => [styles.collection, styles.cover, pressed && styles.pressed]}
                  >
                    {cover ? <LibraryImage photo={cover} contentFit="cover" priority="low" /> : null}
                    <LinearGradient
                      colors={['rgba(17,17,17,0)', 'rgba(17,17,17,0.6)']}
                      locations={[0.3, 0.95]}
                      style={StyleSheet.absoluteFill}
                      pointerEvents="none"
                    />
                    <Text style={styles.coverTitle} numberOfLines={1}>
                      {collection.name}
                    </Text>
                    <Text style={styles.coverCaption} numberOfLines={1}>
                      {count}
                    </Text>
                  </Pressable>
                );
              })}
              {row.length === 1 ? <View style={styles.collection} /> : null}
            </View>
          ))}
        </View>

        {recentMonths.length > 0 ? (
          <>
            <SectionHeader title="Memory timeline" actionLabel="See all" onAction={() => router.push(routes.timeline)} />
            <View style={[styles.body, styles.months]}>
              {recentMonths.map((month) => {
                const covers = month.coverIds
                  .map((id) => library.assetsById.get(id))
                  .filter((asset): asset is NonNullable<typeof asset> => Boolean(asset))
                  .slice(0, 3);
                const label = formatMonthYear(month.year, month.month);
                return (
                  <Pressable
                    key={month.key}
                    onPress={() => router.push({ pathname: '/timeline/[month]', params: { month: month.key } })}
                    accessibilityRole="button"
                    accessibilityLabel={`${label}, ${countLabel(month.count, 'item')}`}
                    style={({ pressed }) => [styles.month, pressed && styles.pressed]}
                  >
                    <View style={styles.flex}>
                      <Text style={styles.monthTitle} numberOfLines={1}>
                        {label}
                      </Text>
                      <Text style={styles.monthCaption}>{countLabel(month.count, 'item')}</Text>
                    </View>
                    <View style={styles.monthThumbs}>
                      {covers.map((asset) => (
                        <View key={asset.id} style={styles.monthThumb}>
                          <LibraryImage photo={asset} contentFit="cover" priority="low" />
                        </View>
                      ))}
                    </View>
                    <Icon name="chevronRight" size={16} color="#AAAEB4" />
                  </Pressable>
                );
              })}
            </View>
          </>
        ) : null}

        <MoreFromUs />
      </ScrollView>

      <TextPromptSheet
        visible={creating}
        title="New collection"
        placeholder="Collection name"
        confirmLabel="Create"
        onClose={() => setCreating(false)}
        onSubmit={async (name) => {
          const id = await library.createCollection(name);
          router.push(routes.collection(id));
        }}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  body: {
    paddingHorizontal: gutter,
  },
  flex: {
    flex: 1,
  },
  pressed: {
    opacity: 0.7,
  },
  dot: {
    color: colors.blue,
  },
  tools: {
    flexDirection: 'row',
    gap: s(8),
    marginTop: s(5),
    marginBottom: s(6),
  },
  tool: {
    flex: 1,
    borderRadius: s(14),
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: '#EEECE6',
    paddingTop: s(14),
    paddingHorizontal: s(8),
    paddingBottom: s(12),
    gap: s(5),
  },
  toolIcon: {
    marginBottom: s(4),
  },
  toolTitle: {
    ...font(11.5, 'bold', { lineHeight: 14 }),
  },
  toolCaption: {
    ...font(9.5, 'regular', { lineHeight: 12, color: '#8E9096' }),
  },
  collections: {
    gap: s(11),
  },
  collectionRow: {
    flexDirection: 'row',
    gap: s(11),
  },
  collection: {
    flex: 1,
    height: s(145),
    borderRadius: s(16),
    overflow: 'hidden',
  },
  cover: {
    backgroundColor: colors.surfaceSunken,
  },
  coverTitle: {
    ...font(14, 'bold', { lineHeight: 17, color: colors.white }),
    position: 'absolute',
    left: s(14),
    right: s(14),
    bottom: s(29),
  },
  coverCaption: {
    ...font(10, 'regular', { lineHeight: 12, color: 'rgba(255,255,255,0.6)' }),
    position: 'absolute',
    left: s(14),
    right: s(14),
    bottom: s(14),
  },
  add: {
    backgroundColor: colors.blueWash,
    paddingVertical: s(17),
    paddingHorizontal: s(14),
  },
  addIcon: {
    width: s(32),
    height: s(32),
    borderRadius: s(11),
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 'auto',
  },
  addTitle: {
    ...font(13, 'bold', { lineHeight: 16 }),
  },
  addCaption: {
    ...font(10, 'regular', { lineHeight: 12, color: '#8387A1' }),
    marginTop: s(5),
  },
  months: {
    gap: s(6),
  },
  month: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: s(8),
    paddingVertical: s(8),
    borderBottomWidth: 1,
    borderBottomColor: '#EAE9E5',
  },
  monthTitle: {
    ...font(12, 'bold', { lineHeight: 14.5 }),
  },
  monthCaption: {
    ...font(10, 'regular', { lineHeight: 12, color: '#898D92' }),
    marginTop: s(4),
  },
  monthThumbs: {
    flexDirection: 'row',
    gap: s(3),
  },
  monthThumb: {
    width: s(33),
    height: s(38),
    borderRadius: s(6),
    overflow: 'hidden',
    backgroundColor: colors.surfaceSunken,
  },
});
