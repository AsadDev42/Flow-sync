/**
 * Screen-recording persistence — Phase 4d.
 *
 * Shared by the VideoRecording page and the Layout quick-record action so
 * both save a recording the same way: the blob goes to the recordings
 * path family (src/lib/storagePaths.ts), a files row is created in the
 * "Screen Recordings" folder, and a screen_recordings row is created
 * alongside it so db.recordings stays a real surface.
 */
import { db } from './db';
import { uploadFile } from './storage';
import { recordingPath, uniqueFileName } from './storagePaths';

export interface SaveRecordingParams {
  workspaceId: string;
  userId: string;
  blob: Blob;
  name: string;
  durationSeconds: number;
  folderName?: string;
}

/** "m:ss" — e.g. 0 → "0:00", 75 → "1:15", 3600 → "60:00". */
export function formatDuration(seconds: number): string {
  const total = Math.max(0, Math.round(Number.isFinite(seconds) ? seconds : 0));
  const minutes = Math.floor(total / 60);
  const secs = total % 60;
  return `${minutes}:${String(secs).padStart(2, '0')}`;
}

export async function saveRecording(params: SaveRecordingParams): Promise<any> {
  const { workspaceId, userId, blob, name, durationSeconds } = params;
  const folderName = params.folderName ?? 'Screen Recordings';

  // Find-or-create the recordings folder (top level).
  const folders = (await db.folders.list(workspaceId)) ?? [];
  let folder = folders.find((f: any) => f.name === folderName && (f.parent_id ?? null) === null);
  if (!folder) {
    folder = await db.folders.create({
      workspace_id: workspaceId,
      name: folderName,
      parent_id: null,
      created_by: userId,
    });
  }

  // One stable key per recording: the storage folder and the file name
  // both derive from it, generated once here.
  const recordingKey = `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 9)}`;
  const fileName = uniqueFileName(name && name.includes('.') ? name : `${name || 'recording'}.webm`);
  const path = recordingPath(workspaceId, recordingKey, fileName);

  const { url } = await uploadFile(path, blob, { contentType: blob.type || 'video/webm' });

  const fileRow = await db.files.create({
    workspace_id: workspaceId,
    folder_id: folder?.id ?? null,
    name,
    file_url: url,
    storage_path: path,
    file_type: blob.type || 'video/webm',
    size_bytes: blob.size,
    duration_seconds: durationSeconds,
    uploaded_by: userId,
  });

  await db.recordings.create({
    workspace_id: workspaceId,
    user_id: userId,
    name,
    url,
    storage_path: path,
    file_id: fileRow?.id ?? null,
    duration: durationSeconds,
    size: blob.size,
  });

  return fileRow;
}
