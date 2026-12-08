/** Do not trust the file chooser's type hint on its own. */
export async function normalizeComposerGif(file: File): Promise<File | null> {
  if (!/\.gif$/i.test(file.name) || (file.type && file.type !== "image/gif" && file.type !== "application/octet-stream")) return null;
  if (file.size < 14) return null;
  const signature = await file.slice(0, 6).text();
  if (signature !== "GIF87a" && signature !== "GIF89a") return null;
  return file.type === "image/gif" ? file
    : new File([file], file.name, { type: "image/gif", lastModified: file.lastModified });
}
