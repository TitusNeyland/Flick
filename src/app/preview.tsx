import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Image } from 'expo-image';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { X } from 'lucide-react-native';

import { useSession } from '@/hooks/useSession';
import { getPhotoInfo, resolvePreviewUri } from '@/services/photoService';
import { colors, typography } from '@/theme';
import { formatCaptureDate } from '@/utils/format';

export default function PreviewScreen() {
  const insets = useSafeAreaInsets();
  const { previewPhoto } = useSession();
  const [uri, setUri] = useState(previewPhoto?.uri ?? null);
  const [loading, setLoading] = useState(Boolean(previewPhoto));
  const [failed, setFailed] = useState(!previewPhoto);
  const [cloud, setCloud] = useState(false);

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
      if (info.isNetworkAsset) {
        setCloud(true);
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

  const gesture = useMemo(
    () => Gesture.Simultaneous(pinch, pan, doubleTap),
    [doubleTap, pan, pinch],
  );

  const imageStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: translateX.value },
      { translateY: translateY.value },
      { scale: scale.value },
    ],
  }));

  const date = previewPhoto ? formatCaptureDate(previewPhoto.creationTime) : '';

  return (
    <View style={styles.root}>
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
      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator color={colors.pureWhite} />
          {cloud ? <Text style={styles.cloud}>Fetching from iCloud…</Text> : null}
        </View>
      ) : null}
      {failed ? (
        <View style={styles.center}>
          <Text style={styles.fail}>We couldn't load this photo.</Text>
        </View>
      ) : null}
      <View style={[styles.topBar, { paddingTop: insets.top + 8 }]}>
        <Pressable
          onPress={() => router.back()}
          accessibilityRole="button"
          accessibilityLabel="Close preview"
          style={styles.close}
        >
          <X color={colors.pureWhite} size={22} strokeWidth={2.4} />
        </Pressable>
        {date ? <Text style={styles.date}>{date}</Text> : <View />}
        <View style={styles.close} />
      </View>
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
    gap: 10,
  },
  cloud: {
    ...typography.caption,
    color: colors.pureWhite,
  },
  fail: {
    ...typography.bodyStrong,
    color: colors.pureWhite,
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
    color: colors.pureWhite,
  },
});
