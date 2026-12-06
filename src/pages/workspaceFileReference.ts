import { extractStoragePath } from "@/lib/storagePaths";

/** File cards should only resolve workspace files and recordings in their own workspace. */
export function workspaceFileReference(workspaceId: string, storagePath?: string | null, url?: string | null) {
  const reference = storagePath || url;
  if (!reference || !workspaceId) return null;
  if (!storagePath && !/^(?:flowsync-local:\/\/files\/|firebase-storage:\/\/files\/|https?:\/\/|workspaces\/)/.test(reference)) return null;
  const path = extractStoragePath(reference);
  if (!path || /[\\%?#]/.test(path) || [...path].some((character) => character.charCodeAt(0) < 32)) return null;
  const parts = path.split("/");
  if (parts.some(part => !part || part === "." || part === "..") ||
      parts[0] !== "workspaces" || parts[1] !== workspaceId) return null;
  if ((parts[2] === "files" && parts.length === 4) || (parts[2] === "recordings" && parts.length === 5)) return path;
  return null;
}
