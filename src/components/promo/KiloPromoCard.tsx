import { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  AppState,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type ScrollViewInstance,
} from 'react-native';
import { Image } from 'expo-image';
import { useIsFocused } from 'expo-router';

import { Icon } from '@/components/ui/Icon';
import { CAROUSEL_INTERVAL_MS, KILO, pickStartAd } from '@/features/promo/crossPromo';
import { openPromotedApp } from '@/features/promo/openPromotedApp';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { useScreenReaderEnabled } from '@/hooks/useScreenReaderEnabled';
import { lightImpact } from '@/services/haptics';
import { font, s } from '@/theme';

import { KILO_AD_ASPECT, KILO_ADS, KILO_COLORS, KILO_TAGLINE, KiloAppIcon, KiloWordmark } from './kiloBrand';

const COUNT = KILO_ADS.length;
/**
 * The first ad repeated after the last. The carousel always moves forward onto it, then swaps to
 * the real first ad without animating, so it loops instead of rewinding.
 */
const SLIDES = [...KILO_ADS, KILO_ADS[0]];
/** Chosen once when the app starts, so each launch opens on a random ad. */
const START = pickStartAd(COUNT);
/** Roughly how long the paging animation takes before swapping the repeated ad for the real one. */
const LOOP_SETTLE_MS = 450;

/**
 * Kilo's ads in a carousel at the bottom of Home, one at a time, moving on every 10 seconds, with
 * Kilo's icon and a Get Kilo button underneath. Built into Flick: no ad network and no tracking.
 */
export function KiloPromoCard() {
  const [opening, setOpening] = useState(false);
  const [width, setWidth] = useState(0);
  /** 0…COUNT, where COUNT is the repeated first ad. */
  const [page, setPage] = useState(START);
  const scroller = useRef<ScrollViewInstance>(null);
  const dragging = useRef(false);
  const focused = useIsFocused();
  const reduceMotion = useReducedMotion();
  const screenReader = useScreenReaderEnabled();

  // Move on every 10 seconds while Home is on screen. Swiping by hand restarts the wait.
  useEffect(() => {
    if (!focused || width === 0 || screenReader) {
      return;
    }
    const timer = setInterval(() => {
      if (AppState.currentState !== 'active' || dragging.current) {
        return;
      }
      const next = Math.min(page + 1, COUNT);
      scroller.current?.scrollTo({ x: next * width, animated: !reduceMotion });
      setPage(next);
    }, CAROUSEL_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [focused, page, reduceMotion, screenReader, width]);

  // After landing on the repeated first ad, jump to the real one; they look identical.
  useEffect(() => {
    if (page < COUNT || width === 0) {
      return;
    }
    const timer = setTimeout(
      () => {
        scroller.current?.scrollTo({ x: 0, animated: false });
        setPage(0);
      },
      reduceMotion ? 0 : LOOP_SETTLE_MS,
    );
    return () => clearTimeout(timer);
  }, [page, reduceMotion, width]);

  const onSettled = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    dragging.current = false;
    if (width > 0) {
      setPage(Math.max(0, Math.min(COUNT, Math.round(event.nativeEvent.contentOffset.x / width))));
    }
  };

  const open = async () => {
    if (opening) {
      return;
    }
    void lightImpact();
    setOpening(true);
    try {
      await openPromotedApp(KILO);
    } finally {
      setOpening(false);
    }
  };

  const shown = page % COUNT;

  return (
    <View style={styles.card}>
      <View style={styles.viewport} onLayout={(event) => setWidth(Math.round(event.nativeEvent.layout.width))}>
        {width > 0 ? (
          <ScrollView
            ref={scroller}
            horizontal
            pagingEnabled
            decelerationRate="fast"
            showsHorizontalScrollIndicator={false}
            contentOffset={{ x: START * width, y: 0 }}
            onScrollBeginDrag={() => {
              dragging.current = true;
            }}
            onScrollEndDrag={() => {
              dragging.current = false;
            }}
            onMomentumScrollEnd={onSettled}
          >
            {SLIDES.map((ad, index) => {
              const repeat = index === COUNT;
              return (
                <Pressable
                  key={repeat ? `${ad.key}-loop` : ad.key}
                  onPress={() => void open()}
                  accessibilityRole="button"
                  accessibilityLabel={`Kilo ad ${index + 1} of ${COUNT}: ${ad.label}`}
                  accessibilityHint="Opens kilosplit.com"
                  accessibilityElementsHidden={repeat}
                  importantForAccessibility={repeat ? 'no-hide-descendants' : 'auto'}
                  style={({ pressed }) => [{ width }, pressed && styles.pressed]}
                >
                  <Image source={ad.image} contentFit="cover" transition={0} style={styles.image} />
                </Pressable>
              );
            })}
          </ScrollView>
        ) : null}
        <View style={styles.dots} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          {KILO_ADS.map((ad, index) => (
            <View key={ad.key} style={[styles.dot, index === shown && styles.dotActive]} />
          ))}
        </View>
      </View>

      <Pressable
        onPress={() => void open()}
        accessibilityRole="button"
        accessibilityLabel={`Get Kilo. ${KILO_TAGLINE} From the makers of Flick. Opens kilosplit.com`}
        style={({ pressed }) => [styles.footer, pressed && styles.pressed]}
      >
        <KiloAppIcon size={38} />
        <View style={styles.flex}>
          <KiloWordmark size={18} />
          <Text style={styles.tagline} numberOfLines={2} maxFontSizeMultiplier={1.2}>
            {KILO_TAGLINE}
          </Text>
        </View>
        <View style={styles.cta}>
          {opening ? (
            <ActivityIndicator size="small" color="#FFFFFF" />
          ) : (
            <>
              <Text style={styles.ctaText} maxFontSizeMultiplier={1.2}>
                Get Kilo
              </Text>
              <Icon name="arrowUpRight" size={13} color="#FFFFFF" strokeWidth={2.6} />
            </>
          )}
        </View>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: s(20),
    overflow: 'hidden',
    backgroundColor: KILO_COLORS.ink,
    marginBottom: s(8),
  },
  viewport: {
    width: '100%',
    aspectRatio: KILO_AD_ASPECT,
    backgroundColor: KILO_COLORS.ink,
  },
  image: {
    width: '100%',
    height: '100%',
  },
  pressed: {
    opacity: 0.92,
  },
  dots: {
    position: 'absolute',
    bottom: s(10),
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: s(5),
    paddingVertical: s(5),
    paddingHorizontal: s(7),
    borderRadius: s(8),
    backgroundColor: 'rgba(21,14,33,0.38)',
  },
  dot: {
    width: s(6),
    height: s(6),
    borderRadius: s(3),
    backgroundColor: 'rgba(255,255,255,0.5)',
  },
  dotActive: {
    width: s(16),
    backgroundColor: '#FFFFFF',
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: s(10),
    padding: s(12),
  },
  flex: {
    flex: 1,
  },
  tagline: {
    ...font(10, 'regular', { lineHeight: 13, color: KILO_COLORS.muted }),
    marginTop: s(1),
  },
  cta: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: s(5),
    minWidth: s(92),
    minHeight: s(36),
    paddingHorizontal: s(14),
    borderRadius: s(18),
    // The deeper violet keeps white button text readable.
    backgroundColor: KILO_COLORS.purpleDeep,
  },
  ctaText: {
    ...font(12, 'bold', { lineHeight: 15, color: '#FFFFFF' }),
  },
});
