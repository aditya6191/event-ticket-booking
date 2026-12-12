import { useCallback, useEffect, useState } from 'react';
import { toFormError } from './errors';

/** Loads data once and on demand, tracking loading and error state. */
export function useAsync<T>(load: () => Promise<T>) {
  const [data, setData] = useState<T | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const run = useCallback(
    async (loader: () => Promise<T> = load) => {
      setLoading(true);
      setError(null);
      try {
        setData(await loader());
      } catch (err) {
        setError(toFormError(err).message);
      } finally {
        setLoading(false);
      }
    },
    [load],
  );

  useEffect(() => {
    void run();
  }, [run]);

  return { data, setData, error, loading, reload: run };
}
