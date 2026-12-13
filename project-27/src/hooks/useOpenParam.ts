import { useEffect } from 'react';
import { useSearchParams } from 'react-router';

/** Opens the record named by `?open=<id>` once rows have loaded (used by global search), then clears the param. */
export function useOpenParam<T extends { id: string }>(rows: T[] | undefined, onOpen: (row: T) => void) {
  const [params, setParams] = useSearchParams();
  const id = params.get('open');
  useEffect(() => {
    if (!id || !rows) return;
    const row = rows.find((r) => r.id === id);
    if (row) onOpen(row);
    const next = new URLSearchParams(params); next.delete('open'); setParams(next, { replace: true });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, rows]);
}
