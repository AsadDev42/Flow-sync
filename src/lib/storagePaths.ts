/**
 * Storage path scheme — Phase 4d.
 *
 * THE one place that knows where objects live in the "files" bucket.
 * Every upload in the app must build its path with one of these builders
 * (pages are migrated to them in the frontend pass), and every read of a
 * legacy row must resolve its stored value through extractStoragePath().
 *
 * Scheme (all inside the single private bucket, see storage.rules):
 *   workspaces/{workspaceId}/files/{fileName}                       workspace files
 *   workspaces/{workspaceId}/task-attachments/{taskId}/{fileName}   task attachments
 *   workspaces/{workspaceId}/recordings/{recordingId}/{fileName}    screen recordings
 *   workspaces/{workspaceId}/messages/{channelId}/{fileName}        message attachments
 *   workspaces/{workspaceId}/{fileName}                             workspace assets (logo…)
 *   users/{userId}/{fileName}                                       profile assets (avatar…)
 *
 * Rows store the durable value in `storage_path` (the raw path) and a
 * display URL in `file_url`/`url`. In Firebase mode the display URL is a
 * `firebase-storage://files/<path>` pseudo-URL or a signed https URL; in
 * local demo mode it is a `flowsync-local://files/<path>` pseudo-URL.
 * extractStoragePath() recovers the raw path from any of those forms so
 * deletes and fresh signed URLs keep working for pre-4d rows.
 */

/** Strip any directory portion (both separators) from a file name. */
function sanitiseFileName(fileName: string): string {
  const base = String(fileName ?? '')
    .split(/[\\/]+/)
    .filter((part) => part && part !== '.' && part !== '..')
    .pop();
  const cleaned = (base ?? '').trim();
  return cleaned || 'file';
}

export function workspaceFilePath(workspaceId: string, fileName: string): string {
  return `workspaces/${workspaceId}/files/${sanitiseFileName(fileName)}`;
}

export function taskAttachmentPath(workspaceId: string, taskId: string, fileName: string): string {
  return `workspaces/${workspaceId}/task-attachments/${taskId}/${sanitiseFileName(fileName)}`;
}

export function recordingPath(workspaceId: string, recordingId: string, fileName: string): string {
  return `workspaces/${workspaceId}/recordings/${recordingId}/${sanitiseFileName(fileName)}`;
}

export function messageAttachmentPath(workspaceId: string, channelId: string, fileName: string): string {
  return `workspaces/${workspaceId}/messages/${channelId}/${sanitiseFileName(fileName)}`;
}

export function profileAssetPath(userId: string, fileName: string): string {
  return `users/${userId}/${sanitiseFileName(fileName)}`;
}

export function workspaceAssetPath(workspaceId: string, fileName: string): string {
  return `workspaces/${workspaceId}/${sanitiseFileName(fileName)}`;
}

/**
 * Timestamp+random prefixed file name preserving the extension — the
 * pattern pages have always used inline (`<ts>_<rand>.<ext>`), now shared.
 */
export function uniqueFileName(originalName: string): string {
  const base = sanitiseFileName(originalName);
  const prefix = `${Date.now()}_${Math.random().toString(36).slice(2)}`;
  const dot = base.lastIndexOf('.');
  if (dot > 0 && dot < base.length - 1) {
    return `${prefix}.${base.slice(dot + 1)}`;
  }
  return prefix;
}

const PSEUDO_SCHEMES = ['firebase-storage://', 'flowsync-local://'];

/**
 * Legacy resolver: recover the storage path from anything a row might
 * have stored before (or after) Phase 4d:
 *   - a raw path                       → returned as-is
 *   - firebase-storage://files/<path>  → <path>
 *   - flowsync-local://files/<path>    → <path>
 *   - http(s) URL containing /files/<path> (e.g. an old public/signed
 *     URL)                             → <path>, query string stripped
 * Returns null for empty / '#' / unparseable values.
 */
export function extractStoragePath(value: string | null | undefined): string | null {
  if (!value) return null;
  const v = String(value).trim();
  if (!v || v === '#') return null;

  for (const scheme of PSEUDO_SCHEMES) {
    if (v.startsWith(scheme)) {
      const rest = v.slice(scheme.length); // "{bucket}/{path}"
      const slash = rest.indexOf('/');
      if (slash === -1) return null;
      const path = rest.slice(slash + 1).split(/[?#]/)[0];
      return path || null;
    }
  }

  if (/^https?:\/\//i.test(v)) {
    const noQuery = v.split(/[?#]/)[0];
    const marker = '/files/';
    const idx = noQuery.indexOf(marker);
    if (idx === -1) return null;
    const path = noQuery.slice(idx + marker.length);
    if (!path) return null;
    try {
      return decodeURIComponent(path);
    } catch {
      return path;
    }
  }

  if (v.includes('://')) return null; // some other scheme — not ours

  // Raw path.
  const path = v.replace(/^\/+/, '').split(/[?#]/)[0];
  return path || null;
}
