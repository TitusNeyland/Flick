import { useState, type ReactNode } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { FolderPlus, Info, Maximize2, ShieldCheck, ShieldOff, Trash2, Undo2 } from 'lucide-react-native';

import { keepReasonLabel } from '@/domain/keepRules';
import { formatBytes } from '@/domain/storage';
import type { MediaAsset } from '@/domain/types';
import { useCleanupActions } from '@/features/cleanup/hooks';
import { useLibrary } from '@/features/library/LibraryProvider';
import { lightImpact } from '@/services/haptics';
import { colors, font, radii, s } from '@/theme';
import { countLabel, formatCaptureDate, formatDuration, formatTime } from '@/utils/format';

import { BottomSheet } from '../BottomSheet';
import { CollectionPickerSheet } from './CollectionPickerSheet';
import { Icon } from './Icon';
import { Thumb } from './Thumb';

export interface ExtraAction {
  label: string;
  icon?: ReactNode;
  onPress: () => void;
  destructive?: boolean;
}

interface PhotoActionSheetProps {
  asset: MediaAsset | null;
  visible: boolean;
  onClose: () => void;
  /** Where the decision is attributed in the cleanup history. */
  sourceTitle: string;
  /** Screen-specific rows shown before the shared ones (for example "Skip" on Swipe). */
  extra?: ExtraAction[];
  /** Called after an action that changes the batch, so a toast can confirm it. */
  onChanged?: (message: string) => void;
}

function Row({
  icon,
  label,
  caption,
  onPress,
  destructive,
}: {
  icon: ReactNode;
  label: string;
  caption?: string;
  onPress: () => void;
  destructive?: boolean;
}) {
  return (
    <Pressable
      onPress={() => {
        void lightImpact();
        onPress();
      }}
      accessibilityRole="button"
      accessibilityLabel={caption ? `${label}. ${caption}` : label}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}
    >
      <View style={[styles.rowIcon, destructive && styles.rowIconDestructive]}>{icon}</View>
      <View style={styles.flex}>
        <Text style={[styles.rowLabel, destructive && styles.destructive]}>{label}</Text>
        {caption ? <Text style={styles.rowCaption}>{caption}</Text> : null}
      </View>
    </Pressable>
  );
}

function Detail({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.detail}>
      <Text style={styles.detailLabel}>{label}</Text>
      <Text style={styles.detailValue} numberOfLines={1}>
        {value}
      </Text>
    </View>
  );
}

/**
 * The long-press menu for any photo: real metadata on top, then the actions every screen
 * shares. Marking only queues the item for Review; nothing here deletes.
 */
export function PhotoActionSheet({ asset, visible, onClose, sourceTitle, extra = [], onChanged }: PhotoActionSheetProps) {
  const library = useLibrary();
  const actions = useCleanupActions(sourceTitle);
  const [collecting, setCollecting] = useState(false);
  const [showDetails, setShowDetails] = useState(false);

  if (!asset) {
    return null;
  }

  const pending = actions.pendingSet.has(asset.id);
  const manuallyProtected = library.manualProtectedIds.has(asset.id);
  const reasons = library.keepReasons.get(asset.id) ?? [];
  const collections = library.collectionNamesByAsset.get(asset.id) ?? [];
  const isVideo = asset.mediaType === 'video';
  const date = asset.creationTime > 0 ? `${formatCaptureDate(asset.creationTime)} · ${formatTime(asset.creationTime)}` : 'Unknown';

  const close = () => {
    setShowDetails(false);
    onClose();
  };

  return (
    <>
      <BottomSheet visible={visible} title={isVideo ? 'Video' : 'Photo'} onClose={close}>
        <ScrollView style={styles.scroll} showsVerticalScrollIndicator={false}>
          <View style={styles.head}>
            <Thumb asset={asset} size={64} radius={14} isProtected={library.protectedIds.has(asset.id)} />
            <View style={styles.flex}>
              <Text style={styles.headTitle} numberOfLines={1}>
                {date}
              </Text>
              <Text style={styles.headCaption} numberOfLines={2}>
                {[
                  `${asset.width}×${asset.height}`,
                  asset.fileSize != null ? formatBytes(asset.fileSize) : 'Size not measured',
                  isVideo ? formatDuration(asset.duration) : null,
                  pending ? 'Marked for deletion' : null,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </Text>
              {reasons.length > 0 ? (
                <Text style={styles.reasons} numberOfLines={2}>
                  {reasons.map(keepReasonLabel).join(' · ')}
                </Text>
              ) : null}
            </View>
          </View>

          {showDetails ? (
            <View style={styles.details}>
              <Detail label="Captured" value={date} />
              <Detail label="Type" value={isVideo ? 'Video' : asset.isScreenshot ? 'Screenshot' : 'Photo'} />
              <Detail label="Dimensions" value={`${asset.width} × ${asset.height}`} />
              <Detail
                label="File size"
                value={
                  asset.fileSize != null
                    ? `${formatBytes(asset.fileSize)}${asset.pairedVideoSize ? ` + ${formatBytes(asset.pairedVideoSize)} Live motion` : ''}`
                    : library.nativeAnalysis
                      ? 'Not measured yet'
                      : 'Needs the iOS build'
                }
              />
              {isVideo ? <Detail label="Duration" value={formatDuration(asset.duration)} /> : null}
              <Detail label="File" value={asset.filename || '—'} />
              <Detail label="Collections" value={collections.length ? collections.join(', ') : 'None'} />
              {asset.isFavorite ? <Detail label="Favorite" value="Yes" /> : null}
            </View>
          ) : null}

          {extra.map((action) => (
            <Row
              key={action.label}
              icon={action.icon ?? <Icon name="sparkles" size={18} color={colors.blue} />}
              label={action.label}
              destructive={action.destructive}
              onPress={() => {
                close();
                action.onPress();
              }}
            />
          ))}

          <Row
            icon={<Maximize2 color={colors.blue} size={18} strokeWidth={2.3} />}
            label="Preview"
            onPress={() => {
              close();
              actions.openPreview(asset);
            }}
          />
          <Row
            icon={<Info color={colors.blue} size={18} strokeWidth={2.3} />}
            label={showDetails ? 'Hide details' : 'View details'}
            onPress={() => setShowDetails((value) => !value)}
          />
          {pending ? (
            <Row
              icon={<Undo2 color={colors.blue} size={18} strokeWidth={2.3} />}
              label="Remove from deletion"
              caption="Keeps it in your library"
              onPress={() => {
                actions.keep([asset]);
                onChanged?.('Kept');
                close();
              }}
            />
          ) : (
            <>
              <Row
                icon={<Icon name="check" size={18} color={colors.limeIcon} strokeWidth={2.4} />}
                label="Keep"
                caption="Counts as reviewed"
                onPress={() => {
                  actions.keep([asset]);
                  onChanged?.('Kept');
                  close();
                }}
              />
              <Row
                icon={<Trash2 color={colors.coralDeep} size={18} strokeWidth={2.3} />}
                label="Mark for deletion"
                caption="Goes to your deletion review first"
                destructive
                onPress={() => {
                  if (library.protectedIds.has(asset.id)) {
                    Alert.alert(
                      'This photo is protected',
                      `${reasons.map(keepReasonLabel).join('. ') || 'You protected it.'}. Mark it anyway?`,
                      [
                        { text: 'Cancel', style: 'cancel' },
                        {
                          text: 'Mark anyway',
                          style: 'destructive',
                          onPress: () => {
                            actions.markForDeletion([asset]);
                            onChanged?.('Added to your deletion review');
                            close();
                          },
                        },
                      ],
                    );
                    return;
                  }
                  actions.markForDeletion([asset]);
                  onChanged?.('Added to your deletion review');
                  close();
                }}
              />
            </>
          )}
          <Row
            icon={
              manuallyProtected ? (
                <ShieldOff color={colors.blue} size={18} strokeWidth={2.3} />
              ) : (
                <ShieldCheck color={colors.limeIcon} size={18} strokeWidth={2.3} />
              )
            }
            label={manuallyProtected ? 'Remove protection' : 'Protect'}
            caption={manuallyProtected ? undefined : 'Never selected for deletion by default'}
            onPress={() => {
              if (manuallyProtected) {
                void library.unprotect([asset.id]);
                onChanged?.('Protection removed');
              } else {
                void library.protect([asset.id]);
                onChanged?.('Protected');
              }
              close();
            }}
          />
          <Row
            icon={<FolderPlus color={colors.blue} size={18} strokeWidth={2.3} />}
            label="Add to collection"
            onPress={() => {
              close();
              setTimeout(() => setCollecting(true), 250);
            }}
          />
        </ScrollView>
      </BottomSheet>
      <CollectionPickerSheet
        visible={collecting}
        assetIds={[asset.id]}
        onClose={() => setCollecting(false)}
        onDone={(name) => onChanged?.(`Added to ${name}`)}
      />
    </>
  );
}

/** Convenience for screens that want "Open the collection" after collecting. */
export function openCollection(id: string): void {
  router.push({ pathname: '/collection/[id]', params: { id } });
}

export function protectedCountLabel(count: number): string {
  return countLabel(count, 'protected item');
}

const styles = StyleSheet.create({
  scroll: {
    maxHeight: s(460),
  },
  flex: {
    flex: 1,
  },
  pressed: {
    opacity: 0.7,
  },
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: s(12),
    marginBottom: s(8),
  },
  headTitle: {
    ...font(13, 'bold', { lineHeight: 16 }),
  },
  headCaption: {
    ...font(11, 'regular', { lineHeight: 15, color: colors.textSecondary }),
    marginTop: s(3),
  },
  reasons: {
    ...font(10, 'semibold', { lineHeight: 13, color: colors.limeNoticeInk }),
    marginTop: s(4),
  },
  details: {
    backgroundColor: colors.surfaceSunken,
    borderRadius: radii.md,
    padding: s(12),
    gap: s(6),
    marginBottom: s(6),
  },
  detail: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: s(12),
  },
  detailLabel: {
    ...font(11, 'regular', { lineHeight: 15, color: colors.textSecondary }),
  },
  detailValue: {
    ...font(11, 'semibold', { lineHeight: 15 }),
    flexShrink: 1,
    textAlign: 'right',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: s(12),
    paddingVertical: s(9),
  },
  rowIcon: {
    width: s(36),
    height: s(36),
    borderRadius: s(11),
    backgroundColor: colors.blueTintSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowIconDestructive: {
    backgroundColor: colors.coralTint,
  },
  rowLabel: {
    ...font(13, 'semibold', { lineHeight: 16 }),
  },
  rowCaption: {
    ...font(10, 'regular', { lineHeight: 13, color: colors.textSecondary }),
    marginTop: 2,
  },
  destructive: {
    color: colors.coralDeep,
  },
});
