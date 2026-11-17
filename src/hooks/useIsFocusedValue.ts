import { useRef } from 'react';
import { useIsFocused } from 'expo-router';

/**
 * Memoises an expensive derivation but only recomputes it while the screen is focused. Tab
 * scenes stay mounted while the user swipes elsewhere; without this, every swipe would re-run
 * Home's suggestion and storage maths for a screen nobody is looking at.
 */
export function useFocusedMemo<T>(compute: () => T, deps: readonly unknown[]): T {
  const focused = useIsFocused();
  const cache = useRef<{ deps: readonly unknown[]; value: T } | null>(null);
  const changed =
    !cache.current ||
    cache.current.deps.length !== deps.length ||
    cache.current.deps.some((dep, index) => !Object.is(dep, deps[index]));

  if (changed && (focused || !cache.current)) {
    cache.current = { deps, value: compute() };
  }
  return cache.current!.value;
}
