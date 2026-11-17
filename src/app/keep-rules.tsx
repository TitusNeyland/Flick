import { useEffect, useMemo } from 'react';
import { Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { router } from 'expo-router';

import { Screen } from '@/components/Screen';
import { Icon } from '@/components/ui/Icon';
import { ScreenHeader } from '@/components/ui/ScreenHeader';
import { SectionHeader } from '@/components/ui/SectionHeader';
import { DOCUMENT_CONFIDENCE, TEXT_SCREENSHOT_MIN_CHARS, type KeepReason, type KeepRules } from '@/domain/keepRules';
import { useLibrary } from '@/features/library/LibraryProvider';
import { selectionHaptic } from '@/services/haptics';
import { colors, font, gutter, s } from '@/theme';
import { countLabel, formatCount } from '@/utils/format';

function Rule({
  title,
  caption,
  value,
  onChange,
  note,
  disabled,
}: {
  title: string;
  caption: string;
  value: boolean;
  onChange: (value: boolean) => void;
  note?: string;
  disabled?: boolean;
}) {
  return (
    <View style={styles.rule}>
      <View style={styles.flex}>
        <Text style={styles.ruleTitle}>{title}</Text>
        <Text style={styles.ruleCaption}>{caption}</Text>
        {note ? <Text style={styles.ruleNote}>{note}</Text> : null}
      </View>
      <Switch
        value={value}
        disabled={disabled}
        onValueChange={(next) => {
          void selectionHaptic();
          onChange(next);
        }}
        trackColor={{ true: colors.blue, false: colors.disabled }}
        accessibilityLabel={title}
      />
    </View>
  );
}

export default function KeepRulesScreen() {
  const library = useLibrary();
  const rules = library.keepRules;
  const { refreshAlbums } = library;

  useEffect(() => {
    void refreshAlbums();
  }, [refreshAlbums]);

  const counts = useMemo(() => {
    const tally: Record<KeepReason['kind'], number> = {
      manual: 0,
      favorite: 0,
      collection: 0,
      album: 0,
      document: 0,
      textScreenshot: 0,
    };
    for (const reasons of library.keepReasons.values()) {
      for (const reason of reasons) {
        tally[reason.kind] += 1;
      }
    }
    return tally;
  }, [library.keepReasons]);

  const update = (patch: Partial<KeepRules>) => {
    void library.updateKeepRules(patch);
  };

  const toggleAlbum = (albumId: string) => {
    void selectionHaptic();
    const next = rules.protectAlbumIds.includes(albumId)
      ? rules.protectAlbumIds.filter((id) => id !== albumId)
      : [...rules.protectAlbumIds, albumId];
    update({ protectAlbumIds: next });
  };

  const protectedNow = library.protectedIds.size;

  return (
    <Screen edges={['top']}>
      <ScrollView contentContainerStyle={styles.list} showsVerticalScrollIndicator={false}>
        <ScreenHeader
          eyebrow="Smart Keep Rules"
          title="Keep what matters."
          subtitle="Rules keep photos out of automatic cleanup selections. Nothing is ever deleted without your say-so."
        />

        <View style={styles.body}>
          <Pressable
            onPress={() => router.push('/protected')}
            accessibilityRole="button"
            accessibilityLabel={`${countLabel(protectedNow, 'item')} protected right now. Open protected memories`}
            style={styles.summary}
          >
            <View style={styles.summaryIcon}>
              <Icon name="shield" size={20} color={colors.limeInk} />
            </View>
            <View style={styles.flex}>
              <Text style={styles.summaryTitle}>{countLabel(protectedNow, 'item')} protected right now</Text>
              <Text style={styles.summarySub}>
                {formatCount(counts.manual)} by hand · {formatCount(counts.favorite)} favorites ·{' '}
                {formatCount(counts.collection)} in collections · {formatCount(counts.album)} in albums
              </Text>
            </View>
            <Icon name="chevronRight" size={16} color={colors.chevron} />
          </Pressable>
        </View>

        <SectionHeader title="Protect" />
        <View style={styles.body}>
          <View style={styles.card}>
            <Rule
              title="Protect Favorites"
              caption="Keep your favorite photos out of automatic cleanup selections."
              value={rules.protectFavorites}
              onChange={(value) => update({ protectFavorites: value })}
            />
            <View style={styles.divider} />
            <Rule
              title="Protect collection photos"
              caption="Anything you have saved to a Flick collection stays out of recipes and deletions."
              value={rules.protectCollections}
              onChange={(value) => update({ protectCollections: value })}
            />
          </View>
        </View>

        <SectionHeader title="Protected albums" subtitle="Photos in these Photos albums are treated as protected." />
        <View style={styles.body}>
          {library.albums.length === 0 ? (
            <Text style={styles.empty}>No albums found in your Photos library.</Text>
          ) : (
            <View style={styles.card}>
              {library.albums.map((album, index) => {
                const on = rules.protectAlbumIds.includes(album.id);
                return (
                  <View key={album.id}>
                    {index > 0 ? <View style={styles.divider} /> : null}
                    <Pressable
                      onPress={() => toggleAlbum(album.id)}
                      accessibilityRole="checkbox"
                      accessibilityState={{ checked: on }}
                      accessibilityLabel={`${album.title}, ${countLabel(album.assetCount, 'item')}`}
                      style={styles.album}
                    >
                      <View style={styles.flex}>
                        <Text style={styles.ruleTitle} numberOfLines={1}>
                          {album.title}
                        </Text>
                        <Text style={styles.ruleCaption}>{countLabel(album.assetCount, 'item')}</Text>
                      </View>
                      <View style={[styles.check, on && styles.checkOn]}>
                        {on ? <Icon name="check" size={14} color={colors.white} strokeWidth={2.6} /> : null}
                      </View>
                    </Pressable>
                  </View>
                );
              })}
            </View>
          )}
        </View>

        <SectionHeader
          title="Flag for a second look"
          subtitle="Flags never block a deletion. They put the photo in “Worth another look” on the Review screen."
        />
        <View style={styles.body}>
          <View style={styles.card}>
            <Rule
              title="Flag potential documents"
              caption="Photos that Apple's on-device document detection is very confident about: receipts, forms, whiteboards."
              note={
                library.nativeAnalysis
                  ? `${countLabel(counts.document, 'photo')} flagged so far. Only detections above ${Math.round(DOCUMENT_CONFIDENCE * 100)}% confidence count, so this will miss some documents rather than cry wolf.`
                  : 'Needs the Flick iOS build.'
              }
              value={rules.flagDocuments}
              disabled={!library.nativeAnalysis}
              onChange={(value) => update({ flagDocuments: value })}
            />
            <View style={styles.divider} />
            <Rule
              title="Flag screenshots with text"
              caption="Screenshots with a meaningful amount of readable text, like confirmations, addresses and codes."
              note={
                library.nativeAnalysis
                  ? `${countLabel(counts.textScreenshot, 'screenshot')} flagged so far (${TEXT_SCREENSHOT_MIN_CHARS}+ characters). Text is read on your phone and never leaves it.`
                  : 'Needs the Flick iOS build.'
              }
              value={rules.flagTextScreenshots}
              disabled={!library.nativeAnalysis}
              onChange={(value) => update({ flagTextScreenshots: value })}
            />
          </View>
          <Text style={styles.footnote}>
            When Flick holds a protected photo back, it tells you why. You can include it anyway, or remove protection
            from any photo at any time.
          </Text>
        </View>
      </ScrollView>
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
  summary: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: s(12),
    backgroundColor: colors.limeNotice,
    borderRadius: s(14),
    padding: s(13),
    marginTop: -s(6),
  },
  summaryIcon: {
    width: s(38),
    height: s(38),
    borderRadius: s(11),
    backgroundColor: colors.lime,
    alignItems: 'center',
    justifyContent: 'center',
  },
  summaryTitle: {
    ...font(12, 'bold', { lineHeight: 15, color: colors.limeNoticeInk }),
  },
  summarySub: {
    ...font(10, 'regular', { lineHeight: 13, color: colors.limeNoticeInk }),
    marginTop: s(3),
  },
  card: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: s(15),
    paddingHorizontal: s(14),
    paddingVertical: s(4),
  },
  rule: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: s(12),
    paddingVertical: s(12),
  },
  ruleTitle: {
    ...font(13, 'bold', { lineHeight: 16 }),
  },
  ruleCaption: {
    ...font(11, 'regular', { lineHeight: 15, color: colors.textSecondary }),
    marginTop: s(3),
  },
  ruleNote: {
    ...font(10, 'regular', { lineHeight: 13, color: colors.textMuted }),
    marginTop: s(5),
  },
  divider: {
    height: 1,
    backgroundColor: colors.border,
  },
  album: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: s(12),
    paddingVertical: s(11),
  },
  check: {
    width: s(24),
    height: s(24),
    borderRadius: s(12),
    borderWidth: 1.5,
    borderColor: colors.hairline,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkOn: {
    backgroundColor: colors.blue,
    borderColor: colors.blue,
  },
  empty: {
    ...font(11, 'regular', { lineHeight: 15, color: colors.textSecondary }),
  },
  footnote: {
    ...font(10, 'regular', { lineHeight: 15, color: colors.textMuted }),
    marginTop: s(14),
  },
});
