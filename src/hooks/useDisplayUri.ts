import { useCallback, useEffect, useMemo, useState } from 'react';

import { getDisplayCandidates, resolveFallbackUris } from '@/services/photoService';
import type { PhotoAsset } from '@/types';

type Phase = 'trying' | 'resolving' | 'failed';

interface AttemptState {
  key: string;
  uris: string[];
  index: number;
  expanded: boolean;
  phase: Phase;
}

function initialState(key: string, uris: string[]): AttemptState {
  return { key, uris, index: 0, expanded: false, phase: uris.length > 0 ? 'trying' : 'resolving' };
}

/**
 * Picks a URI for a library photo and walks through fallbacks whenever the image fails to load:
 * first the fast native library URIs, then slower resolved file URIs. Reports `failed` only once
 * every option has been exhausted, so the UI never sits on a silent blank card.
 */
export function useDisplayUri(photo: PhotoAsset): {
  uri: string | null;
  loading: boolean;
  failed: boolean;
  onError: () => void;
} {
  const key = `${photo.id}|${photo.uri}`;
  const candidates = useMemo(
    () => getDisplayCandidates({ id: photo.id, uri: photo.uri }),
    [photo.id, photo.uri],
  );
  const [stored, setStored] = useState(() => initialState(key, candidates));
  const state = stored.key === key ? stored : initialState(key, candidates);

  const update = useCallback(
    (fn: (prev: AttemptState) => AttemptState) => {
      setStored((prev) => fn(prev.key === key ? prev : initialState(key, candidates)));
    },
    [candidates, key],
  );

  const onError = useCallback(() => {
    update((prev) => {
      if (prev.phase !== 'trying') {
        return prev;
      }
      if (prev.index + 1 < prev.uris.length) {
        return { ...prev, index: prev.index + 1 };
      }
      return { ...prev, phase: prev.expanded ? 'failed' : 'resolving' };
    });
  }, [update]);

  useEffect(() => {
    if (state.phase !== 'resolving') {
      return;
    }

    let cancelled = false;
    void resolveFallbackUris(photo.id, photo.uri)
      .catch(() => [] as string[])
      .then((extra) => {
        if (cancelled) {
          return;
        }
        update((prev) => {
          const fresh = extra.filter((uri) => !prev.uris.includes(uri));
          if (fresh.length === 0) {
            return { ...prev, expanded: true, phase: 'failed' };
          }
          return {
            ...prev,
            uris: [...prev.uris, ...fresh],
            index: prev.uris.length,
            expanded: true,
            phase: 'trying',
          };
        });
      });

    return () => {
      cancelled = true;
    };
  }, [photo.id, photo.uri, state.phase, update]);

  return {
    uri: state.phase === 'trying' ? (state.uris[state.index] ?? null) : null,
    loading: state.phase === 'resolving',
    failed: state.phase === 'failed',
    onError,
  };
}
