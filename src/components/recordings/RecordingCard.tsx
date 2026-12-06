import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Play, Download, Share2, Trash2, FileVideo, Clock, Calendar as CalendarIcon, FolderInput } from "lucide-react";
import { useDisplayUrl } from "@/hooks/useDisplayUrl";

export type RecordingNode = {
  id: string;
  name: string;
  size: string;
  date: string;
  url?: string;
  storagePath?: string | null;
  duration?: string;
};

export interface RecordingCardProps {
  recording: RecordingNode;
  onPlay: () => void;
  onDownload: () => void;
  onShare: () => void;
  onMove: () => void;
  onDelete: () => void;
}

export default function RecordingCard({ recording, onPlay, onDownload, onShare, onMove, onDelete }: RecordingCardProps) {
  const displayUrl = useDisplayUrl(recording.storagePath ?? recording.url);
  const hasPreview = Boolean(displayUrl);

  return (
    <Card className="overflow-hidden group hover:shadow-md transition-all border-border/50 bg-card">
      <div className="aspect-video bg-black relative flex items-center justify-center">
        {hasPreview ? (
          <video src={displayUrl} className="w-full h-full object-cover opacity-80" preload="metadata" />
        ) : (
          <FileVideo className="w-12 h-12 text-white/20" />
        )}
        <div className="absolute inset-0 flex items-center justify-center opacity-100 transition-opacity bg-black/30 [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover:opacity-100 [@media(hover:hover)]:focus-within:opacity-100">
          <Button
            size="icon"
            variant="secondary"
            className="rounded-full w-12 h-12"
            onClick={onPlay}
            disabled={!hasPreview}
            aria-label={`Play ${recording.name}`}
          >
            <Play className="w-6 h-6 ml-1" />
          </Button>
        </div>
        <div className="absolute bottom-2 right-2 bg-black/70 px-2 py-1 rounded text-xs text-white font-mono">
          {recording.size}
        </div>
      </div>
      <div className="p-4 space-y-3">
        <h3 className="font-medium text-sm truncate text-foreground" title={recording.name}>
          {recording.name}
        </h3>
        <div className="flex items-center text-xs text-muted-foreground gap-4">
          <span className="flex items-center gap-1">
            <CalendarIcon className="w-3 h-3" />
            {recording.date}
          </span>
          <span className="flex items-center gap-1">
            <Clock className="w-3 h-3" />
            {recording.duration ?? "—"}
          </span>
        </div>
        <div className="pt-2 grid grid-cols-2 items-center gap-1 border-t border-border/50">
          <Button variant="ghost" size="sm" className="justify-start text-xs min-h-10" onClick={onDownload}>
            <Download className="w-3 h-3 mr-1" /> Download
          </Button>
          <Button variant="ghost" size="sm" className="justify-start text-xs min-h-10" onClick={onShare}>
            <Share2 className="w-3 h-3 mr-1" /> Share
          </Button>
          <Button variant="ghost" size="sm" className="justify-start text-xs min-h-10" onClick={onMove}>
            <FolderInput className="w-3 h-3 mr-1" /> Move
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="h-10 w-10 justify-self-end text-destructive hover:text-destructive hover:bg-destructive/10"
            onClick={onDelete}
            aria-label={`Delete ${recording.name}`}
          >
            <Trash2 className="w-3 h-3" />
          </Button>
        </div>
      </div>
    </Card>
  );
}
