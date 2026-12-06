/**
 * Storage helpers — Phase 4d API.
 *
 * Thin, typed wrapper over the backend storage surface
 * (db.storage.from(BUCKET_NAME)) so pages and repositories never touch
 * the surface directly. Paths come from src/lib/storagePaths.ts — the
 * ONE path scheme.
 *
 * DEPRECATED-COMPAT NOTE: before 4d, uploadFile() returned the display
 * URL string and deleteFile() swallowed errors with a console.warn. The
 * old signatures are intentionally NOT kept: uploadFile now resolves
 * { path, url } and deleteFile throws. Pages still on the old signature
 * (Files, VideoRecording, Channels, Messages, Settings) are migrated in
 * the frontend pass.
 */
import { db } from './backend';
import { extractStoragePath } from './storagePaths';

export const BUCKET_NAME = 'files';

export interface UploadFileOptions {
  upsert?: boolean;
  contentType?: string;
}

export interface UploadFileResult {
  /** Raw storage path (store this in the row's storage_path). */
  path: string;
  /** Fresh display URL for the row's file_url / url field. */
  url: string;
}

async function ensureBucket(): Promise<void> {
  try {
    const { data: buckets } = await db.storage.listBuckets();
    if (!buckets?.find((b: any) => b.name === BUCKET_NAME)) {
      await db.storage.createBucket(BUCKET_NAME, { public: false });
    }
  } catch {
    // Silently fail — bucket may already exist or require admin privileges
  }
}

/**
 * Uploads a file/blob to `path` in the "files" bucket and returns
 * { path, url } where url is a fresh display (signed) URL.
 */
export async function uploadFile(
  path: string,
  file: File | Blob,
  options?: UploadFileOptions,
): Promise<UploadFileResult> {
  await ensureBucket();

  const uploadTarget = file instanceof Blob && !(file instanceof File)
    ? new File([file], path.split('/').pop() || 'file', { type: file.type || options?.contentType })
    : (file as File);

  const { error: uploadError } = await db.storage
    .from(BUCKET_NAME)
    .upload(path, uploadTarget, {
      upsert: options?.upsert ?? true,
      cacheControl: '3600',
      contentType: options?.contentType || uploadTarget.type,
    });

  if (uploadError) {
    const msg = uploadError.message?.toLowerCase() || '';
    if (
      msg.includes('bucket') ||
      msg.includes('not found') ||
      (uploadError as any).statusCode === 404 ||
      (uploadError as any).error === 'Bucket not found'
    ) {
      throw new Error('Storage bucket not found. Please create the "files" bucket in Firebase Storage.');
    }
    if (msg.includes('row-level security') || (uploadError as any).statusCode === 403) {
      throw new Error('Storage permission denied. Check the Firebase Storage security rules (storage.rules).');
    }
    throw uploadError;
  }

  let url: string;
  try {
    url = await getDisplayUrl(path);
  } catch {
    url = getPublicUrl(path);
  }
  return { path, url };
}

/** Fresh display (signed) URL for a raw storage path. */
export async function getDisplayUrl(path: string): Promise<string> {
  const { data, error } = await db.storage.from(BUCKET_NAME).createSignedUrl(path);
  const signed = data?.signedUrl ?? data?.signedURL;
  if (!error && signed) return signed;
  return getPublicUrl(path);
}

/**
 * Resolves any stored value (raw path, pseudo-URL, legacy http URL) to a
 * fresh display URL. A genuine external http(s) URL that is not one of
 * our forms is returned as-is; empty/'#' values resolve to ''.
 */
export async function resolveDisplayUrl(value: string | null | undefined): Promise<string> {
  if (!value || !String(value).trim() || String(value).trim() === '#') return '';
  const path = extractStoragePath(value);
  if (path) return getDisplayUrl(path);
  if (/^https?:\/\//i.test(String(value).trim())) return String(value).trim();
  return '';
}

/** Downloads the object at `path` as a Blob. Throws on failure. */
export async function downloadFileBlob(path: string): Promise<Blob> {
  const { data, error } = await db.storage.from(BUCKET_NAME).download(path);
  if (error) throw error;
  if (!data) throw new Error(`Storage download returned no data for "${path}".`);
  return data as Blob;
}

/**
 * Deletes the object at `path`. Throws on error — callers (repositories)
 * decide how to handle a failed storage delete.
 */
export async function deleteFile(path: string): Promise<void> {
  const { error } = await db.storage.from(BUCKET_NAME).remove([path]);
  if (error) throw error;
}

/**
 * The durable pseudo-URL for a path (what getPublicUrl on the backend
 * surface returns). Prefer getDisplayUrl()/resolveDisplayUrl() for
 * anything shown to a user.
 */
export function getPublicUrl(path: string): string {
  const { data } = db.storage.from(BUCKET_NAME).getPublicUrl(path);
  return data.publicUrl;
}
