/** Video uploads can be typed by MIME, by a known extension, or both. */
export function isRecordingVideo(name: string, fileType?: string | null) {
  const type = fileType?.trim().toLowerCase();
  return type === "video" || Boolean(type?.startsWith("video/")) || /\.(webm|mp4|m4v|mov|ogv)$/i.test(name.trim());
}
