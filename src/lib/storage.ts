import { supabase } from './supabase';

export const BUCKET_NAME = 'files';

async function ensureBucket(): Promise<void> {
  try {
    const { data: buckets } = await supabase.storage.listBuckets();
    if (!buckets?.find(b => b.name === BUCKET_NAME)) {
      await supabase.storage.createBucket(BUCKET_NAME, { public: true });
    }
  } catch {
    // Silently fail — bucket may already exist or require admin privileges
  }
}

/**
 * Uploads a file to Supabase Storage and returns its public URL.
 */
export async function uploadFile(
  path: string,
  file: File | Blob,
  options?: { upsert?: boolean; contentType?: string }
): Promise<string> {
  // Ensure bucket exists before uploading
  await ensureBucket();

  const uploadTarget = file instanceof Blob && !(file instanceof File)
    ? new File([file], path.split('/').pop() || 'file', { type: file.type || options?.contentType })
    : file as File;

  const { error: uploadError } = await supabase.storage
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
      throw new Error('Storage bucket not found. Please create the "files" bucket in Supabase Storage.');
    }
    if (msg.includes('row-level security') || (uploadError as any).statusCode === 403) {
      throw new Error('Storage permission denied. Please run fix_files_rls.sql in your Supabase SQL Editor.');
    }
    throw uploadError;
  }

  const { data } = supabase.storage.from(BUCKET_NAME).getPublicUrl(path);
  return `${data.publicUrl}?t=${Date.now()}`;
}

/**
 * Deletes a file from Supabase Storage.
 */
export async function deleteFile(path: string): Promise<void> {
  const { error } = await supabase.storage.from(BUCKET_NAME).remove([path]);
  if (error) console.warn('Storage delete failed (non-critical):', error);
}

/**
 * Gets the public URL for a stored file.
 */
export function getPublicUrl(path: string): string {
  const { data } = supabase.storage.from(BUCKET_NAME).getPublicUrl(path);
  return data.publicUrl;
}
