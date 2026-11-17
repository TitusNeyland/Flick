import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, Alert, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Image } from 'expo-image';
import * as Sharing from 'expo-sharing';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CloudDownload, FolderPlus, Info, Share2, ShieldCheck, ShieldOff, X } from 'lucide-react-native';

import { PreviewVideo } from '@/components/preview/PreviewVideo';
import { CollectionPickerSheet } from '@/components/ui/CollectionPickerSheet';
import { PhotoActionSheet } from '@/components/ui/PhotoActionSheet';
import { useToast } from '@/components/ui/Toast';
import { useLibrary } from '@/features/library/LibraryProvider';
import { useSession } from '@/hooks/useSession';
import { lightImpact } from '@/services/haptics';
import {
  copyLibraryVideo,
  getPhotoInfo,
  libraryVideoUri,
  resolvePreviewUri,
  resolveShareableUri,
} from '@/services/photoService';
import { colors, radii, typography } from '@/theme';
import { formatCaptureDate } from '@/utils/format';

function BarButton({
  label,
  icon,
  onPress,
  disabled,
}: {
  label: string;
  icon: ReactNode;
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
      style={[styles.barButton, disabled && styles.disabled]}
    >
      {icon}
      <Text style={styles.barLabel}>{label}</Text>
    </Pressable>
  );
}

export default function PreviewScreen() {
  const insets = useSafeAreaInsets();
  const { previewPhoto } = useSession();
  const library = useLibrary();
  const isVideo = previewPhoto?.mediaType === 'video';
  const [uri, setUri] = useState(isVideo ? null : (previewPhoto?.uri ?? null));
  const [loading, setLoading] = useState(Boolean(previewPhoto));
  const [failed, setFailed] = useState(!previewPhoto);
  const [cloudOnly, setCloudOnly] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [collecting, setCollecting] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const triedCopy = useRef(false);
  const { toast, showToast } = useToast(110);

  const scale = useSharedValue(1);
  const savedScale = useSharedValue(1);
  const translateX = useSharedValue(0);
  const translateY = useSharedValue(0);
  const savedX = useSharedValue(0);
  const savedY = useSharedValue(0);

  useEffect(() => {
    if (!previewPhoto) {
      setFailed(true);
      setLoading(false);
      return;
    }

    let cancelled = false;
    const load = async () => {
      const info = await getPhotoInfo(previewPhoto.id);
      if (cancelled) {
        return;
      }
      if (!info) {
        setFailed(true);
        setLoading(false);
        return;
      }
      if (previewPhoto.mediaType === 'video') {
        if (Platform.OS === 'ios') {
          // The player fetches the video from Photos (and iCloud) itself; the spinner stays up
          // until it reports it's ready.
          setCloudOnly(Boolean(info.isNetworkAsset));
          setUri(libraryVideoUri(previewPhoto.id));
          return;
        }
        if (info.localUri) {
          setUri(info.localUri);
        } else {
          setCloudOnly(true);
        }
        setLoading(false);
        return;
      }
      if (info.isNetworkAsset) {
        setCloudOnly(true);
      }
      const resolved = await resolvePreviewUri(previewPhoto.id);
      if (cancelled) {
        return;
      }
      setUri(resolved ?? info.localUri ?? info.uri);
      setLoading(false);
    };

    void load();
    return () => {
      cancelled = true;
    };
  }, [previewPhoto]);

  const onVideoReady = useCallback(() => {
    setLoading(false);
    setCloudOnly(false);
  }, []);

  /** If the player can't open the video, play a copy in Flick's own storage instead; then give up. */
  const onVideoError = useCallback(async () => {
    if (!previewPhoto || triedCopy.current) {
      setFailed(true);
      setLoading(false);
      return;
    }
    triedCopy.current = true;
    setLoading(true);
    const copy = await copyLibraryVideo(previewPhoto.id, true);
    if (copy) {
      setUri(copy);
    } else {
      setFailed(true);
      setLoading(false);
    }
  }, [previewPhoto]);

  const downloadVideo = async () => {
    if (!previewPhoto) {
      return;
    }
    setDownloading(true);
    const local = await resolveShareableUri(previewPhoto.id, true);
    setDownloading(false);
    if (local) {
      setCloudOnly(false);
      setUri(local);
    } else {
      Alert.alert("Couldn't download this video", 'Check your connection and iCloud settings, then try again.');
    }
  };

  const share = async () => {
    if (!previewPhoto || sharing) {
      return;
    }
    setSharing(true);
    try {
      if (!(await Sharing.isAvailableAsync())) {
        Alert.alert('Sharing is unavailable on this device.');
        return;
      }
      const local = await resolveShareableUri(previewPhoto.id, false);
      if (local) {
        await Sharing.shareAsync(local);
        return;
      }
      Alert.alert('Download from iCloud?', 'This item is stored in iCloud. Flick needs to download it to share.', [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Download',
          onPress: async () => {
            const downloaded = await resolveShareableUri(previewPhoto.id, true);
            if (downloaded) {
              await Sharing.shareAsync(downloaded);
            } else {
              Alert.alert("Couldn't download this item.");
            }
          },
        },
      ]);
    } catch {
      // The share sheet was dismissed.
    } finally {
      setSharing(false);
    }
  };

  const pinch = useMemo(
    () =>
      Gesture.Pinch()
        .onUpdate((event) => {
          scale.value = Math.min(4, Math.max(1, savedScale.value * event.scale));
        })
        .onEnd(() => {
          savedScale.value = scale.value;
          if (scale.value <= 1.05) {
            scale.value = withTiming(1);
            savedScale.value = 1;
            translateX.value = withTiming(0);
            translateY.value = withTiming(0);
            savedX.value = 0;
            savedY.value = 0;
          }
        }),
    [savedScale, savedX, savedY, scale, translateX, translateY],
  );

  const pan = useMemo(
    () =>
      Gesture.Pan()
        .onUpdate((event) => {
          if (scale.value <= 1) {
            return;
          }
          translateX.value = savedX.value + event.translationX;
          translateY.value = savedY.value + event.translationY;
        })
        .onEnd(() => {
          savedX.value = translateX.value;
          savedY.value = translateY.value;
        }),
    [savedX, savedY, scale, translateX, translateY],
  );

  const doubleTap = useMemo(
    () =>
      Gesture.Tap()
        .numberOfTaps(2)
        .onEnd(() => {
          if (scale.value > 1.2) {
            scale.value = withTiming(1);
            savedScale.value = 1;
            translateX.value = withTiming(0);
            translateY.value = withTiming(0);
            savedX.value = 0;
            savedY.value = 0;
          } else {
            scale.value = withTiming(2.2);
            savedScale.value = 2.2;
          }
        }),
    [savedScale, savedX, savedY, scale, translateX, translateY],
  );

  const gesture = useMemo(() => Gesture.Simultaneous(pinch, pan, doubleTap), [doubleTap, pan, pinch]);

  const imageStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: translateX.value }, { translateY: translateY.value }, { scale: scale.value }],
  }));

  const date = previewPhoto ? formatCaptureDate(previewPhoto.creationTime) : '';
  const isProtected = previewPhoto ? library.protectedIds.has(previewPhoto.id) : false;
  const indexedAsset = previewPhoto ? (library.assetsById.get(previewPhoto.id) ?? null) : null;
  const indexed = indexedAsset !== null;

  return (
    <View style={styles.root}>
      {isVideo ? (
        <View style={styles.canvas}>
          {uri && !failed ? (
            <PreviewVideo key={uri} uri={uri} onReady={onVideoReady} onError={() => void onVideoError()} />
          ) : null}
        </View>
      ) : (
        <GestureDetector gesture={gesture}>
          <Animated.View style={[styles.canvas, imageStyle]}>
            {uri ? (
              <Image
                source={{ uri }}
                style={StyleSheet.absoluteFill}
                contentFit="contain"
                cachePolicy="memory-disk"
                recyclingKey={previewPhoto?.id}
                onLoad={() => setLoading(false)}
                onError={() => {
                  setFailed(true);
                  setLoading(false);
                }}
              />
            ) : null}
          </Animated.View>
        </GestureDetector>
      )}
      {loading ? (
        <View style={styles.center} pointerEvents="none">
          <ActivityIndicator color={colors.white} />
          {cloudOnly ? <Text style={styles.cloud}>Fetching from iCloud…</Text> : null}
        </View>
      ) : null}
      {isVideo && cloudOnly && !uri ? (
        <View style={styles.center}>
          <Text style={styles.fail}>This video is stored in iCloud.</Text>
          <Pressable onPress={() => void downloadVideo()} disabled={downloading} style={styles.download}>
            {downloading ? (
              <ActivityIndicator color={colors.charcoal} />
            ) : (
              <CloudDownload color={colors.charcoal} size={18} strokeWidth={2.4} />
            )}
            <Text style={styles.downloadText}>{downloading ? 'Downloading…' : 'Download to play'}</Text>
          </Pressable>
        </View>
      ) : null}
      {failed ? (
        <View style={styles.center}>
          <Text style={styles.fail}>We couldn&apos;t load this {isVideo ? 'video' : 'photo'}.</Text>
        </View>
      ) : null}
      <View style={[styles.topBar, { paddingTop: insets.top + 8 }]}>
        <Pressable
          onPress={() => router.back()}
          accessibilityRole="button"
          accessibilityLabel="Close preview"
          style={styles.close}
        >
          <X color={colors.white} size={22} strokeWidth={2.4} />
        </Pressable>
        {date ? <Text style={styles.date}>{date}</Text> : <View />}
        <View style={styles.close} />
      </View>
      {previewPhoto && !failed ? (
        <View style={[styles.bottomBar, { paddingBottom: insets.bottom + 10 }]}>
          <BarButton
            label={isProtected ? 'Protected' : 'Protect'}
            disabled={!indexed}
            icon={
              isProtected ? (
                <ShieldCheck color={colors.lime} size={22} strokeWidth={2.4} />
              ) : (
                <ShieldOff color={colors.white} size={22} strokeWidth={2.2} />
              )
            }
            onPress={() => {
              if (isProtected) {
                Alert.alert('Remove protection?', 'This memory could then be selected for deletion again.', [
                  { text: 'Keep protected', style: 'cancel' },
                  { text: 'Remove', style: 'destructive', onPress: () => void library.unprotect([previewPhoto.id]) },
                ]);
              } else {
                void library.protect([previewPhoto.id]);
              }
            }}
          />
          <BarButton
            label="Collect"
            disabled={!indexed}
            icon={<FolderPlus color={colors.white} size={22} strokeWidth={2.2} />}
            onPress={() => setCollecting(true)}
          />
          <BarButton
            label={sharing ? 'Sharing…' : 'Share'}
            disabled={sharing}
            icon={<Share2 color={colors.white} size={22} strokeWidth={2.2} />}
            onPress={() => void share()}
          />
          <BarButton
            label="More"
            disabled={!indexed}
            icon={<Info color={colors.white} size={22} strokeWidth={2.2} />}
            onPress={() => setMenuOpen(true)}
          />
        </View>
      ) : null}
      {previewPhoto ? (
        <CollectionPickerSheet visible={collecting} assetIds={[previewPhoto.id]} onClose={() => setCollecting(false)} />
      ) : null}
      <PhotoActionSheet
        asset={indexedAsset}
        visible={menuOpen && indexedAsset !== null}
        onClose={() => setMenuOpen(false)}
        sourceTitle="Preview"
        onChanged={(text) => showToast({ text })}
      />
      {toast}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.letterbox,
  },
  canvas: {
    flex: 1,
  },
  center: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
  },
  cloud: {
    ...typography.caption,
    color: colors.white,
  },
  fail: {
    ...typography.bodyStrong,
    color: colors.white,
  },
  download: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 18,
    height: 46,
    borderRadius: radii.pill,
    backgroundColor: colors.white,
  },
  downloadText: {
    ...typography.captionStrong,
  },
  topBar: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    paddingHorizontal: 16,
    paddingBottom: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  close: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(25,25,25,0.45)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  date: {
    ...typography.bodyStrong,
    color: colors.white,
  },
  bottomBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingTop: 12,
    flexDirection: 'row',
    justifyContent: 'space-evenly',
    backgroundColor: 'rgba(20,20,20,0.55)',
  },
  barButton: {
    alignItems: 'center',
    gap: 4,
    minWidth: 72,
    paddingVertical: 4,
  },
  barLabel: {
    ...typography.caption,
    fontSize: 12,
    color: colors.white,
  },
  disabled: {
    opacity: 0.4,
  },
});
