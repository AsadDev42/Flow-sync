import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { followKey, readThreadFollows, updateThreadFollows, type ThreadFollows } from "./followedThreads";

function getFollows(key: string): ThreadFollows {
  try { return key ? readThreadFollows(localStorage.getItem(key)) : {}; } catch { return {}; }
}

export function useFollowedThreads(workspaceId?: string, channelId?: string, userId?: string) {
  const key = followKey(workspaceId, channelId, userId);
  const [snapshot, setSnapshot] = useState(() => ({ key, rows: getFollows(key) }));
  const rows = key === snapshot.key ? snapshot.rows : getFollows(key);
  useEffect(() => {
    const update = (event: StorageEvent) => {
      if (event.key === key || event.key === null) setSnapshot({ key, rows: getFollows(key) });
    };
    window.addEventListener("storage", update);
    return () => window.removeEventListener("storage", update);
  }, [key]);

  const save = useCallback((rootId: string, mark: { time: number; id: string } | null, manual = false) => {
    if (!key) return false;
    const current = getFollows(key);
    const before = Object.prototype.hasOwnProperty.call(current, rootId) ? current[rootId] : undefined;
    // Do not convert an unfollow into a follow when updating read state.
    if (!manual && (!before || !mark || (before.time > mark.time || (before.time === mark.time && before.id >= mark.id)))) return false;
    const next = updateThreadFollows(current, rootId, mark);
    if (!next) {
      if (manual) toast.error("This channel already has 300 followed threads. Unfollow one first.");
      return false;
    }
    try {
      localStorage.setItem(key, JSON.stringify(Object.entries(next)));
      setSnapshot({ key, rows: next });
      return true;
    } catch {
      if (manual) toast.error("Couldn’t update your followed threads. Check browser storage.");
      return false;
    }
  }, [key]);
  return { rows, save, enabled: Boolean(key) };
}
