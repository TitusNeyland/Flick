import { useEffect, useState } from 'react';

import { getCachedDisplayUri, resolveDisplayUri } from '@/services/photoService';
import type { PhotoAsset } from '@/types';

export function useDisplayUri(photo: PhotoAsset): { uri: string | null; loading: boolean } {
  const cached = getCachedDisplayUri(photo.id);
  const [uri, setUri] = useState<string | null>(cached ?? null);
  const [loading, setLoading] = useState(!cached);

  useEffect(() => {
    let cancelled = false;
    const existing = getCachedDisplayUri(photo.id);
    if (existing) {
      setUri(existing);
      setLoading(false);
      return;
    }

    setLoading(true);
    void resolveDisplayUri(photo.id, photo.uri).then((resolved) => {
      if (!cancelled) {
        setUri(resolved);
        setLoading(false);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [photo.id, photo.uri]);

  return { uri, loading };
}
