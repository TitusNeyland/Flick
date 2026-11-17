import { forwardRef, memo, useCallback, useEffect, useImperativeHandle, useMemo, useRef } from 'react';
import { StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  interpolate,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';

import { selectionHaptic } from '@/services/haptics';
import { colors, gutter, s, springs, swipe, typography } from '@/theme';
import type { PhotoAsset, SwipeAction } from '@/types';

import { LibraryImage } from './LibraryImage';
import { PhotoCard } from './PhotoCard';

const BACK_TILT_DEG = 2.4;
const BACK_LIFT = -s(7);
const BACK_INSET = 0.05;
const TAP_SLOP = 12;
const TAP_VELOCITY = 400;

export interface SwipeStackHandle {
  swipe: (action: SwipeAction) => void;
}

interface SwipeStackProps {
  current: PhotoAsset | null;
  next: PhotoAsset | null;
  /** Photos after `next`: decoded invisibly at the card's size so they appear without a load. */
  upcoming?: readonly PhotoAsset[];
  incomingFrom?: SwipeAction | null;
  disabled?: boolean;
  reduceMotion?: boolean;
  onCommit: (action: SwipeAction) => void;
  onPreview: () => void;
  onLongPress?: () => void;
}

/**
 * A card-sized, invisible image whose only job is to warm the image cache. It sits in the same
 * layer geometry as the front card, so expo-image requests (and caches) the identical rendition.
 */
const WarmCard = memo(function WarmCard({ photo }: { photo: PhotoAsset }) {
  return (
    <View style={[styles.layer, styles.warm]} pointerEvents="none" accessibilityElementsHidden>
      <View style={styles.warmCard}>
        <LibraryImage photo={photo} contentFit="contain" priority="low" />
      </View>
    </View>
  );
});

export const SwipeStack = forwardRef<SwipeStackHandle, SwipeStackProps>(function SwipeStack(
  {
    current,
    next,
    upcoming = [],
    incomingFrom = null,
    disabled = false,
    reduceMotion = false,
    onCommit,
    onPreview,
    onLongPress,
  },
  ref,
) {
  const { width: screenWidth } = useWindowDimensions();
  const threshold = screenWidth * swipe.thresholdRatio;
  const translateX = useSharedValue(0);
  const translateY = useSharedValue(0);
  /** Set on the UI thread the instant a swipe commits, so a second gesture can never double-count. */
  const locked = useSharedValue(false);
  const previousIdRef = useRef(current?.id);
  const committedRef = useRef<string | null>(null);

  /**
   * Called from the UI thread once the fly-off animation has finished. The card's position is
   * *not* reset here: the current photo must change first, otherwise the old photo would snap
   * back to centre for a frame. The reset happens in the effect below, keyed on the photo id.
   */
  const commit = useCallback(
    (action: SwipeAction, photoId: string) => {
      committedRef.current = photoId;
      onCommit(action);
    },
    [onCommit],
  );

  const haptic = useCallback(() => {
    void selectionHaptic();
  }, []);

  useEffect(() => {
    const nextId = current?.id;
    const previousId = previousIdRef.current;
    previousIdRef.current = nextId;

    if (nextId === previousId) {
      return;
    }

    if (incomingFrom && nextId) {
      // Undo: the card slides back in from the side it left on.
      translateY.value = 0;
      translateX.value = incomingFrom === 'keep' ? screenWidth : -screenWidth;
      translateX.value = withSpring(0, springs.card);
      locked.value = false;
      committedRef.current = null;
      return;
    }

    // A new photo is on top (after a commit, a skip or a source change): place it at rest.
    translateX.value = 0;
    translateY.value = 0;
    locked.value = false;
    committedRef.current = null;
  }, [current?.id, incomingFrom, locked, screenWidth, translateX, translateY]);

  useEffect(() => {
    // If a commit did not change the photo (e.g. the reducer rejected it) release the lock.
    if (!committedRef.current) {
      return;
    }
    const timer = setTimeout(() => {
      if (committedRef.current === current?.id) {
        committedRef.current = null;
        translateX.value = withSpring(0, springs.card);
        translateY.value = withSpring(0, springs.card);
        locked.value = false;
      }
    }, 300);
    return () => clearTimeout(timer);
  });

  const flyOff = useCallback(
    (action: SwipeAction, velocityX: number) => {
      if (locked.value || !current) {
        return;
      }
      locked.value = true;
      void selectionHaptic();
      const dest = (action === 'keep' ? 1 : -1) * screenWidth * 1.45;
      const duration = reduceMotion ? 1 : Math.min(220, Math.max(140, 220 - Math.abs(velocityX) / 10));
      const photoId = current.id;
      translateX.value = withTiming(dest, { duration }, (finished) => {
        if (finished) {
          runOnJS(commit)(action, photoId);
        }
      });
    },
    [commit, current, locked, reduceMotion, screenWidth, translateX],
  );

  useImperativeHandle(
    ref,
    () => ({
      swipe: (action) => {
        if (disabled || !current) {
          return;
        }
        flyOff(action, 1400);
      },
    }),
    [current, disabled, flyOff],
  );

  const currentId = current?.id ?? null;
  const flyDuration = reduceMotion ? 1 : 0;

  const pan = useMemo(
    () =>
      Gesture.Pan()
        .maxPointers(1)
        .activeOffsetX([-TAP_SLOP, TAP_SLOP])
        .onUpdate((event) => {
          'worklet';
          if (locked.value) {
            return;
          }
          translateX.value = event.translationX;
          translateY.value = event.translationY * 0.35;
        })
        .onEnd((event) => {
          'worklet';
          if (locked.value || currentId === null) {
            return;
          }
          const shouldKeep = event.translationX > threshold || event.velocityX > swipe.velocityCommit;
          const shouldDelete = event.translationX < -threshold || event.velocityX < -swipe.velocityCommit;

          if (shouldKeep || shouldDelete) {
            // Decide and launch the fly-off entirely on the UI thread: no bridge round trip
            // between finger-up and the card leaving, and no window for a second commit.
            locked.value = true;
            const action: SwipeAction = shouldKeep ? 'keep' : 'delete';
            const dest = (shouldKeep ? 1 : -1) * screenWidth * 1.45;
            const duration =
              flyDuration > 0 ? flyDuration : Math.min(220, Math.max(140, 220 - Math.abs(event.velocityX) / 10));
            runOnJS(haptic)();
            translateX.value = withTiming(dest, { duration }, (finished) => {
              if (finished) {
                runOnJS(commit)(action, currentId);
              }
            });
            return;
          }

          translateX.value = withSpring(0, springs.card);
          translateY.value = withSpring(0, springs.card);
        }),
    [commit, currentId, flyDuration, haptic, locked, screenWidth, threshold, translateX, translateY],
  );

  const tap = useMemo(
    () =>
      Gesture.Tap()
        .maxDistance(TAP_SLOP)
        .onEnd((_event, success) => {
          'worklet';
          if (success && !locked.value && Math.abs(translateX.value) < TAP_VELOCITY) {
            runOnJS(onPreview)();
          }
        }),
    [locked, onPreview, translateX],
  );

  const longPress = useMemo(
    () =>
      Gesture.LongPress()
        .minDuration(380)
        .maxDistance(TAP_SLOP)
        .onStart(() => {
          'worklet';
          if (!locked.value && onLongPress) {
            runOnJS(onLongPress)();
          }
        }),
    [locked, onLongPress],
  );

  const gesture = useMemo(() => Gesture.Exclusive(pan, longPress, tap), [longPress, pan, tap]);

  const frontStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: translateX.value },
      { translateY: translateY.value },
      {
        rotate: `${interpolate(
          translateX.value,
          [-screenWidth, 0, screenWidth],
          [-swipe.maxRotationDeg, 0, swipe.maxRotationDeg],
        )}deg`,
      },
    ],
  }));

  const keepOpacity = useAnimatedStyle(() => ({
    opacity: interpolate(translateX.value, [20, threshold], [0, 1], 'clamp'),
  }));

  const deleteOpacity = useAnimatedStyle(() => ({
    opacity: interpolate(translateX.value, [-20, -threshold], [0, 1], 'clamp'),
  }));

  const backStyle = useAnimatedStyle(() => {
    const distance = Math.min(Math.abs(translateX.value) / threshold, 1);
    // At rest the next card peeks out behind the current one, tilted as in the mockup, and
    // settles into place as the front card is dragged away.
    const rest = 1 - distance;
    return {
      transform: [
        { translateY: BACK_LIFT * rest },
        { scaleX: 1 - BACK_INSET * rest },
        { rotate: `${BACK_TILT_DEG * rest}deg` },
      ],
    };
  });

  return (
    <View style={styles.stage}>
      {upcoming.map((photo) => (
        <WarmCard key={photo.id} photo={photo} />
      ))}
      {next ? (
        <Animated.View style={[styles.layer, styles.back, backStyle]} pointerEvents="none">
          <PhotoCard photo={next} priority="low" bare />
        </Animated.View>
      ) : (
        <View style={[styles.layer, styles.backPlaceholder]} />
      )}
      {current ? (
        <GestureDetector gesture={gesture}>
          <Animated.View
            style={[styles.layer, frontStyle]}
            accessibilityRole="imagebutton"
            accessibilityLabel="Photo card. Swipe right to keep, left to delete, or use the keep and delete buttons."
            accessibilityHint="Tap for a full screen preview. Touch and hold for more options"
          >
            <PhotoCard photo={current} />
            <Animated.View pointerEvents="none" style={[styles.stamp, styles.keepStamp, keepOpacity]}>
              <Text style={[styles.stampLabel, styles.keepLabel]}>KEEP</Text>
            </Animated.View>
            <Animated.View
              pointerEvents="none"
              style={[styles.stamp, styles.deleteStamp, deleteOpacity]}
            >
              <Text style={[styles.stampLabel, styles.deleteLabel]}>DELETE</Text>
            </Animated.View>
          </Animated.View>
        </GestureDetector>
      ) : null}
    </View>
  );
});

const styles = StyleSheet.create({
  stage: {
    flex: 1,
    marginHorizontal: gutter + s(4),
    marginTop: s(8),
  },
  layer: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
  },
  warm: {
    opacity: 0,
    zIndex: -1,
  },
  // Mirrors PhotoCard's clipping so the warmed rendition matches the front card pixel for pixel.
  warmCard: {
    flex: 1,
    borderRadius: s(18),
    overflow: 'hidden',
  },
  back: {
    zIndex: 0,
  },
  backPlaceholder: {
    zIndex: 0,
  },
  stamp: {
    position: 'absolute',
    top: s(52),
    paddingHorizontal: s(12),
    paddingVertical: s(7),
    borderRadius: s(12),
    borderWidth: 3,
  },
  keepStamp: {
    left: 18,
    backgroundColor: colors.overlayKeep,
    borderColor: colors.limeInk,
    transform: [{ rotate: '-12deg' }],
  },
  deleteStamp: {
    right: 18,
    backgroundColor: colors.overlayDelete,
    borderColor: colors.pureWhite,
    transform: [{ rotate: '12deg' }],
  },
  stampLabel: {
    ...typography.overlay,
  },
  keepLabel: {
    color: colors.limeInk,
  },
  deleteLabel: {
    color: colors.pureWhite,
  },
});
