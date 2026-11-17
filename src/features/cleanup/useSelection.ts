import { useCallback, useMemo, useState } from 'react';

import { selectAllEligible, toggleSelection, type BatchIntent } from '@/domain/selection';

export function useSelection(visibleIds: readonly string[], protectedIds: ReadonlySet<string>) {
  const [selecting, setSelecting] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(() => new Set());

  const visible = useMemo(() => new Set(visibleIds), [visibleIds]);
  const visibleSelected = useMemo(() => {
    const out = new Set<string>();
    for (const id of selected) {
      if (visible.has(id)) {
        out.add(id);
      }
    }
    return out;
  }, [selected, visible]);

  const start = useCallback((id?: string) => {
    setSelecting(true);
    if (id) {
      setSelected((prev) => new Set(prev).add(id));
    }
  }, []);

  const toggle = useCallback((id: string) => {
    setSelected((prev) => toggleSelection(prev, id));
  }, []);

  /** Protected items are left out of "select all" so they are never queued for deletion by default. */
  const selectAll = useCallback(
    (intent: BatchIntent = 'delete') => {
      setSelected(new Set(selectAllEligible(visibleIds, intent, protectedIds)));
    },
    [protectedIds, visibleIds],
  );

  const clear = useCallback(() => {
    setSelected(new Set());
  }, []);

  const finish = useCallback(() => {
    setSelected(new Set());
    setSelecting(false);
  }, []);

  return {
    selecting,
    selected: visibleSelected,
    eligibleCount: selectAllEligible(visibleIds, 'delete', protectedIds).length,
    start,
    toggle,
    selectAll,
    clear,
    finish,
  };
}

export type Selection = ReturnType<typeof useSelection>;
