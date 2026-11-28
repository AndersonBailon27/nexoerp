import { useCallback, useEffect, useState } from "react";
import * as db from "./db";
import type { TableName, Tables } from "./types";

/** Carga una tabla y permite recargarla tras guardar cambios. */
export function useTable<K extends TableName>(t: K) {
  const [rows, setRows] = useState<Tables[K][]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const reload = useCallback(async () => {
    setLoading(true);
    try {
      setRows(await db.list(t));
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }, [t]);
  useEffect(() => { reload(); }, [reload]);
  return { rows, loading, error, reload };
}
