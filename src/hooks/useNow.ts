import { useEffect, useState } from 'react';
import { AppState } from 'react-native';

/** A render-stable "now" that refreshes when the app returns to the foreground. */
export function useNow(): number {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        setNow(Date.now());
      }
    });
    return () => subscription.remove();
  }, []);

  return now;
}
