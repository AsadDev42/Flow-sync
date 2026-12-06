import { FileText, Image as ImageIcon, Film, Music, Archive, File } from "lucide-react";

/** Semantic-token icon styling per file kind — no raw palette classes. */
export function getFileIcon(fileType?: string) {
  const ext = (fileType || "").toLowerCase();
  if (["jpg", "jpeg", "png", "gif", "webp", "svg", "bmp"].includes(ext))
    return { Icon: ImageIcon, color: "text-primary", bg: "bg-primary/10" };
  if (["mp4", "mov", "avi", "mkv", "webm"].includes(ext))
    return { Icon: Film, color: "text-accent-foreground", bg: "bg-accent" };
  if (["mp3", "wav", "ogg", "flac", "m4a"].includes(ext))
    return { Icon: Music, color: "text-primary", bg: "bg-primary/10" };
  if (["pdf"].includes(ext))
    return { Icon: FileText, color: "text-destructive", bg: "bg-destructive/10" };
  if (["doc", "docx", "txt", "rtf", "odt", "xls", "xlsx", "csv"].includes(ext))
    return { Icon: FileText, color: "text-primary", bg: "bg-primary/10" };
  if (["zip", "rar", "7z", "tar", "gz"].includes(ext))
    return { Icon: Archive, color: "text-muted-foreground", bg: "bg-muted" };
  return { Icon: File, color: "text-muted-foreground", bg: "bg-muted" };
}

export function isPreviewable(fileType?: string) {
  const ext = (fileType || "").toLowerCase();
  return ["jpg", "jpeg", "png", "gif", "webp", "svg", "mp4", "webm", "pdf"].includes(ext);
}
