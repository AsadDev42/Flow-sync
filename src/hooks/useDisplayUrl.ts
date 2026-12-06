import { useEffect, useState } from "react";
import { resolveDisplayUrl } from "@/lib/storage";

/**
 * Resolves a stored file value (storage_path, pseudo-URL or legacy URL)
 * to a fresh, renderable display URL. Returns '' while pending or when
 * the value cannot be resolved (e.g. seed rows with no stored bytes).
 */
export function useDisplayUrl(value: string | null | undefined): string {
  const [url, setUrl] = useState("");

  useEffect(() => {
    let cancelled = false;
    if (!value) {
      setUrl("");
      return;
    }
    setUrl("");
    resolveDisplayUrl(value)
      .then((resolved) => {
        if (!cancelled) setUrl(resolved);
      })
      .catch(() => {
        if (!cancelled) setUrl("");
      });
    return () => {
      cancelled = true;
    };
  }, [value]);

  return url;
}

export default useDisplayUrl;
