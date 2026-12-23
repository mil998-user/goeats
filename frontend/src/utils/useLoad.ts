import { useCallback, useEffect, useState } from "react";

export const errorText = (err: unknown, fallback = "Algo salió mal. Inténtalo otra vez.") =>
  err instanceof Error && err.message ? err.message : fallback;

// Loads the data of a section. `load` must be a function that doesn't change between renders
export function useLoad<T>(load: () => Promise<T>) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState("");

  const reload = useCallback(async () => {
    try {
      setData(await load());
      setError("");
    } catch (err) {
      setError(errorText(err, "No se pudo cargar esta sección."));
    }
  }, [load]);

  useEffect(() => {
    load().then(setData, (err) => setError(errorText(err, "No se pudo cargar esta sección.")));
  }, [load]);

  return { data, error, reload };
}
