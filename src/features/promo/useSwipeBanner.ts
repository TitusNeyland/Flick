import { useCallback, useEffect, useRef, useState } from 'react';

import { BANNER_VISIBLE_MS, isBannerSwipe } from './crossPromo';

/**
 * Counts swipes on the Swipe screen and raises the Kilo banner on every 13th one. The banner
 * hides itself after a few seconds, or when the person closes or taps it.
 */
export function useSwipeBanner(): { visible: boolean; noteSwipe: () => void; hide: () => void } {
  const swipes = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [visible, setVisible] = useState(false);

  const clearTimer = useCallback(() => {
    if (timer.current) {
      clearTimeout(timer.current);
      timer.current = null;
    }
  }, []);

  const hide = useCallback(() => {
    clearTimer();
    setVisible(false);
  }, [clearTimer]);

  const noteSwipe = useCallback(() => {
    swipes.current += 1;
    if (!isBannerSwipe(swipes.current)) {
      return;
    }
    clearTimer();
    setVisible(true);
    timer.current = setTimeout(() => {
      timer.current = null;
      setVisible(false);
    }, BANNER_VISIBLE_MS);
  }, [clearTimer]);

  useEffect(() => clearTimer, [clearTimer]);

  return { visible, noteSwipe, hide };
}
