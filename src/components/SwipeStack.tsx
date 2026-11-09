import { forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef } from 'react';
import { Dimensions, StyleSheet, Text, View } from 'react-native';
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
import { colors, springs, swipe, typography } from '@/theme';
import type { PhotoAsset, SwipeAction } from '@/types';

import { PhotoCard } from './PhotoCard';

const { width: SCREEN_WIDTH } = Dimensions.get('window');
const THRESHOLD = SCREEN_WIDTH * swipe.thresholdRatio;

export interface SwipeStackHandle {
  swipe: (action: SwipeAction) => void;
}

interface SwipeStackProps {
  current: PhotoAsset | null;
  next: PhotoAsset | null;
  incomingFrom?: SwipeAction | null;
  disabled?: boolean;
  reduceMotion?: boolean;
  onCommit: (action: SwipeAction) => void;
  onPreview: () => void;
}

export const SwipeStack = forwardRef<SwipeStackHandle, SwipeStackProps>(function SwipeStack(
  {
    current,
    next,
    incomingFrom = null,
    disabled = false,
    reduceMotion = false,
    onCommit,
    onPreview,
  },
  ref,
) {
  const translateX = useSharedValue(0);
  const translateY = useSharedValue(0);
  const locked = useSharedValue(false);
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const previousIdRef = useRef(current?.id);
  const busyRef = useRef(false);

  const clearTimer = useCallback(() => {
    if (timeoutRef.current) {
      clearTimeout(timeoutRef.current);
      timeoutRef.current = null;
    }
  }, []);

  const resetPosition = useCallback(() => {
    translateX.value = 0;
    translateY.value = 0;
    locked.value = false;
    busyRef.current = false;
  }, [locked, translateX, translateY]);

  const flyOff = useCallback(
    (action: SwipeAction, velocityX: number) => {
      if (busyRef.current || locked.value || !current) {
        return;
      }

      busyRef.current = true;
      locked.value = true;
      void selectionHaptic();

      const dest = (action === 'keep' ? 1 : -1) * SCREEN_WIDTH * 1.45;
      const duration = reduceMotion
        ? 1
        : Math.min(220, Math.max(140, 220 - Math.abs(velocityX) / 10));

      translateX.value = withTiming(dest, { duration });

      clearTimer();
      timeoutRef.current = setTimeout(() => {
        timeoutRef.current = null;
        resetPosition();
        onCommit(action);
      }, duration);
    },
    [clearTimer, current, locked, onCommit, reduceMotion, resetPosition, translateX],
  );

  useEffect(() => () => clearTimer(), [clearTimer]);

  useEffect(() => {
    const nextId = current?.id;
    const previousId = previousIdRef.current;
    previousIdRef.current = nextId;

    if (busyRef.current) {
      return;
    }

    if (incomingFrom && nextId && nextId !== previousId) {
      locked.value = false;
      translateY.value = 0;
      translateX.value = incomingFrom === 'keep' ? SCREEN_WIDTH : -SCREEN_WIDTH;
      translateX.value = withSpring(0, springs.card);
      return;
    }

    resetPosition();
  }, [current?.id, incomingFrom, locked, resetPosition, translateX, translateY]);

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

  const handleGestureEnd = useCallback(
    (translationX: number, velocityX: number, translationY: number) => {
      if (busyRef.current) {
        return;
      }

      const shouldKeep = translationX > THRESHOLD || velocityX > swipe.velocityCommit;
      const shouldDelete = translationX < -THRESHOLD || velocityX < -swipe.velocityCommit;
      const tapped =
        Math.abs(translationX) < 12 && Math.abs(translationY) < 12 && Math.abs(velocityX) < 400;

      if (shouldKeep) {
        flyOff('keep', velocityX);
        return;
      }
      if (shouldDelete) {
        flyOff('delete', velocityX);
        return;
      }
      if (tapped) {
        onPreview();
        return;
      }

      translateX.value = withSpring(0, springs.card);
      translateY.value = withSpring(0, springs.card);
    },
    [flyOff, onPreview, translateX, translateY],
  );

  const pan = useMemo(
    () =>
      Gesture.Pan()
        .maxPointers(1)
        .activeOffsetX([-12, 12])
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
          if (locked.value) {
            return;
          }
          runOnJS(handleGestureEnd)(event.translationX, event.velocityX, event.translationY);
        }),
    [handleGestureEnd, locked, translateX, translateY],
  );

  const frontStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: translateX.value },
      { translateY: translateY.value },
      {
        rotate: `${interpolate(
          translateX.value,
          [-SCREEN_WIDTH, 0, SCREEN_WIDTH],
          [-swipe.maxRotationDeg, 0, swipe.maxRotationDeg],
        )}deg`,
      },
    ],
  }));

  const keepOpacity = useAnimatedStyle(() => ({
    opacity: interpolate(translateX.value, [20, THRESHOLD], [0, 1], 'clamp'),
  }));

  const deleteOpacity = useAnimatedStyle(() => ({
    opacity: interpolate(translateX.value, [-20, -THRESHOLD], [0, 1], 'clamp'),
  }));

  const backStyle = useAnimatedStyle(() => {
    const distance = Math.min(Math.abs(translateX.value) / THRESHOLD, 1);
    const scale = swipe.backCardScale + (1 - swipe.backCardScale) * distance;
    return {
      transform: [{ scale }],
    };
  });

  return (
    <View style={styles.stage}>
      {next ? (
        <Animated.View style={[styles.layer, styles.back, backStyle]} pointerEvents="none">
          <PhotoCard photo={next} priority="low" />
        </Animated.View>
      ) : (
        <View style={[styles.layer, styles.backPlaceholder]} />
      )}
      {current ? (
        <GestureDetector gesture={pan}>
          <Animated.View
            style={[styles.layer, frontStyle]}
            accessibilityRole="imagebutton"
            accessibilityLabel="Photo card. Swipe right to keep, left to delete, or use the keep and delete buttons."
            accessibilityHint="Opens a full screen preview"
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
    marginHorizontal: 20,
    marginTop: 12,
    marginBottom: 8,
  },
  layer: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
  },
  back: {
    zIndex: 0,
  },
  backPlaceholder: {
    zIndex: 0,
  },
  stamp: {
    position: 'absolute',
    top: 24,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 14,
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
    fontSize: 22,
  },
  keepLabel: {
    color: colors.limeInk,
  },
  deleteLabel: {
    color: colors.pureWhite,
  },
});
