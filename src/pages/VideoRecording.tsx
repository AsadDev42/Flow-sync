import { useState, useEffect, useCallback } from "react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Search, MonitorUp, FileVideo, Folder, Hash, Link as LinkIcon } from "lucide-react";
import { toast } from "sonner";
import ScreenRecorder from "@/components/ScreenRecorder";
import RecordingCard, { type RecordingNode } from "@/components/recordings/RecordingCard";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import { copyToClipboard } from "@/lib/utils";
import { appUrl } from "@/lib/appRouting";
import { isRecordingVideo } from "@/components/recordings/recordingTypes";
import { getDisplayUrl, resolveDisplayUrl, downloadFileBlob } from "@/lib/storage";
import { saveRecording, formatDuration } from "@/lib/recordings";
import { useDisplayUrl } from "@/hooks/useDisplayUrl";

type FileNode = {
  id: string;
  name: string;
  type: "folder" | "file";
  size: string;
  date: string;
  owner: string;
  url?: string;
  storagePath?: string | null;
  parentId: string | null;
  durationSeconds?: number | null;
  duration?: string;
};

export default function VideoRecording() {
  const { activeWorkspace, userProfile } = useWorkspace();
  return <RecordingWorkspace key={JSON.stringify([activeWorkspace?.id, userProfile?.id])} />;
}

function RecordingWorkspace() {
  const { activeWorkspace } = useWorkspace();
  const [items, setItems] = useState<FileNode[]>([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [isMoveOpen, setIsMoveOpen] = useState(false);
  const [isShareOpen, setIsShareOpen] = useState(false);
  const [itemToMove, setItemToMove] = useState<string | null>(null);
  const [itemToShare, setItemToShare] = useState<FileNode | null>(null);
  const [channels, setChannels] = useState<any[]>([]);
  const [isSharing, setIsSharing] = useState(false);
  const [playbackItem, setPlaybackItem] = useState<FileNode | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [recordingToDelete, setRecordingToDelete] = useState<FileNode | null>(null);

  const fetchRecordings = useCallback(async () => {
    if (!activeWorkspace?.id) { setLoading(false); return; }
    setLoadError(false);
    try {
      const { db } = await import("@/lib/db");
      const [foldersRes, filesRes] = await Promise.all([
        db.folders.list(activeWorkspace.id),
        db.files.list(activeWorkspace.id),
      ]);

      const folders: FileNode[] = (foldersRes || []).filter(f => f.workspace_id === activeWorkspace.id).map((f: any) => ({
        id: f.id,
        name: f.name,
        type: "folder",
        size: "-",
        date: new Date(f.created_at).toLocaleDateString(),
        owner: "System",
        parentId: f.parent_id,
      }));

      const files: FileNode[] = (filesRes || []).filter(f => f.workspace_id === activeWorkspace.id && isRecordingVideo(f.name, f.file_type)).map((f: any) => ({
        id: f.id,
        name: f.name,
        type: "file",
        size: f.size_bytes ? `${(f.size_bytes / (1024 * 1024)).toFixed(2)} MB` : "-",
        date: new Date(f.created_at).toLocaleDateString(),
        owner: "User",
        url: f.file_url,
        storagePath: f.storage_path ?? null,
        parentId: f.folder_id,
        durationSeconds: f.duration_seconds ?? null,
        duration: f.duration_seconds != null ? formatDuration(f.duration_seconds) : undefined,
      }));

      setItems([...folders, ...files]);
    } catch (err) {
      console.error("Error fetching recordings:", err);
      setLoadError(true);
    } finally {
      setLoading(false);
    }
  }, [activeWorkspace?.id]);

  useEffect(() => { fetchRecordings(); }, [fetchRecordings]);

  useEffect(() => {
    const handleRecordingSaved = () => { fetchRecordings(); };
    window.addEventListener("onScreenRecordingSaved", handleRecordingSaved);
    return () => { window.removeEventListener("onScreenRecordingSaved", handleRecordingSaved); };
  }, [fetchRecordings]);

  /** The ONE save handler for recordings made on this page. */
  const handleSaveRecording = async (file: { name: string; blob?: Blob; durationSeconds?: number }) => {
    if (!activeWorkspace || !file.blob) return;
    try {
      toast.info("Uploading recording...");
      const { db: backendDb } = await import("@/lib/backend");
      const { data: { user } } = await backendDb.auth.getUser();
      if (!user) throw new Error("Not authenticated");
      await saveRecording({
        workspaceId: activeWorkspace.id,
        userId: user.id,
        blob: file.blob,
        name: file.name,
        durationSeconds: file.durationSeconds ?? 0,
      });
      window.dispatchEvent(new CustomEvent("onScreenRecordingSaved", { detail: file }));
      await fetchRecordings();
      toast.success("Recording saved successfully");
    } catch (error: any) {
      console.error("Recording save error:", error);
      toast.error("Failed to save recording: " + (error.message || "Unknown error"));
    }
  };

  const handleDelete = async () => {
    if (!recordingToDelete) return;
    const id = recordingToDelete.id;
    try {
      const { db } = await import("@/lib/db");
      await db.files.deleteWithStorage(id);
      setItems((prev) => prev.filter((f) => f.id !== id));
      setRecordingToDelete(null);
      toast.success("Recording deleted successfully");
    } catch (error: any) {
      toast.error("Failed to delete recording: " + error.message);
    }
  };

  const handleDownload = async (recording: FileNode) => {
    try {
      if (recording.storagePath) {
        const blob = await downloadFileBlob(recording.storagePath);
        const objectUrl = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = objectUrl;
        a.download = recording.name || "recording.webm";
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
        return;
      }
      const displayUrl = await resolveDisplayUrl(recording.url);
      if (!displayUrl) { toast.error("File URL not found"); return; }
      const a = document.createElement("a");
      a.href = displayUrl;
      a.download = recording.name || "recording.webm";
      a.click();
    } catch (error: any) {
      toast.error("Download failed: " + (error.message || "Unknown error"));
    }
  };

  const handleMove = async (targetFolderId: string | null) => {
    if (!itemToMove) return;
    try {
      const { db } = await import("@/lib/db");
      await db.files.update(itemToMove, { folder_id: targetFolderId });
      setItems((prev) => prev.map((i) => (i.id === itemToMove ? { ...i, parentId: targetFolderId } : i)));
      setIsMoveOpen(false);
      setItemToMove(null);
      toast.success("Recording moved successfully");
    } catch (error: any) {
      toast.error("Failed to move: " + error.message);
    }
  };

  const openShare = async (recording: FileNode) => {
    setItemToShare(recording);
    setIsShareOpen(true);
    if (!activeWorkspace) return;
    try {
      const { db } = await import("@/lib/db");
      const list = await db.channels.list(activeWorkspace.id);
      setChannels(list || []);
    } catch (error: any) {
      console.error("Failed to load channels:", error);
      setChannels([]);
    }
  };

  const freshDisplayUrl = async (recording: FileNode): Promise<string> => {
    if (recording.storagePath) return getDisplayUrl(recording.storagePath);
    return resolveDisplayUrl(recording.url);
  };

  const handleShareToChannel = async (channel: any) => {
    if (!itemToShare || !activeWorkspace) return;
    setIsSharing(true);
    try {
      const { db } = await import("@/lib/db");
      const { db: backendDb } = await import("@/lib/backend");
      const { data: { user } } = await backendDb.auth.getUser();
      if (!user) throw new Error("Not authenticated");
      const displayUrl = await freshDisplayUrl(itemToShare);
      await db.messages.create({
        channel_id: channel.id,
        user_id: user.id,
        content: `Shared a recording: ${itemToShare.name}`,
        message_type: "video",
        file_url: displayUrl || itemToShare.url || null,
        file_name: itemToShare.name,
        file_path: itemToShare.storagePath ?? null,
      });
      setIsShareOpen(false);
      setItemToShare(null);
      toast.success(`Recording shared to #${channel.name}`);
    } catch (error: any) {
      toast.error("Failed to share recording: " + (error.message || "Unknown error"));
    } finally {
      setIsSharing(false);
    }
  };

  const handleCopyLink = async () => {
    if (!itemToShare) return;
    try {
      const query = new URLSearchParams({ file: itemToShare.id });
      await copyToClipboard(appUrl(`/files?${query}`));
      toast.success("Workspace recording link copied", {
        description: "The recipient must have access to the file’s workspace.",
      });
    } catch (error: any) {
      toast.error("Failed to copy link: " + (error.message || "Unknown error"));
    }
  };

  const query = searchQuery.trim().toLowerCase();
  const recordings = items.filter((i) => i.type === "file" && i.name.toLowerCase().includes(query));

  return (
    <div className="h-full flex flex-col space-y-6 animate-in fade-in duration-300">
      <div className="flex flex-col items-start justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">Video Recording</h1>
          <p className="text-muted-foreground mt-1">Record your screen or find videos uploaded in Files.</p>
        </div>
        <ScreenRecorder
          onSave={handleSaveRecording}
          customTrigger={
            <Button className="bg-primary text-primary-foreground hover:bg-primary/90">
              <MonitorUp className="w-4 h-4 mr-2" />
              Record Screen
            </Button>
          }
        />
      </div>

      <div className="flex items-center gap-4">
        <div className="relative flex-1 max-w-md">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <Input
            aria-label="Search recordings"
            placeholder="Search recordings..."
            className="pl-9 bg-card border-border/50"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
        </div>
      </div>

      <Card className="flex-1 glass-panel border-border/50 overflow-hidden flex flex-col">
        <div className="p-4 border-b border-border/50 bg-muted/30">
          <h2 className="font-semibold text-foreground flex items-center gap-2">
            <FileVideo className="w-4 h-4 text-primary" />
            Workspace videos
          </h2>
        </div>

        <div className="p-4 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 overflow-y-auto">
          {loading ? (
            <div className="col-span-full py-12 text-center text-muted-foreground text-sm">Loading recordings…</div>
          ) : loadError ? (
            <div className="col-span-full py-12 text-center">
              <p className="text-sm text-muted-foreground">Couldn’t load recordings.</p>
              <Button className="mt-3" variant="outline" onClick={() => { setLoading(true); void fetchRecordings(); }}>Retry</Button>
            </div>
          ) : recordings.length > 0 ? (
            recordings.map((recording) => {
              const node: RecordingNode = {
                id: recording.id,
                name: recording.name,
                size: recording.size,
                date: recording.date,
                url: recording.url,
                storagePath: recording.storagePath,
                duration: recording.duration,
              };
              return (
                <RecordingCardWithDurationProbe
                  key={recording.id}
                  node={node}
                  recording={recording}
                  onPlay={() => setPlaybackItem(recording)}
                  onDownload={() => handleDownload(recording)}
                  onShare={() => openShare(recording)}
                  onMove={() => { setItemToMove(recording.id); setIsMoveOpen(true); }}
                  onDelete={() => setRecordingToDelete(recording)}
                />
              );
            })
          ) : query ? (
            <div className="col-span-full py-12 text-center">
              <h3 className="text-lg font-medium">No recordings match your search</h3>
              <Button className="mt-3" variant="outline" onClick={() => setSearchQuery("")}>Clear search</Button>
            </div>
          ) : (
            <div className="col-span-full py-12 flex flex-col items-center justify-center text-center">
              <div className="w-16 h-16 rounded-full bg-primary/10 flex items-center justify-center mb-4">
                <MonitorUp className="w-8 h-8 text-primary" />
              </div>
              <h3 className="text-lg font-medium text-foreground mb-1">No recordings yet</h3>
              <p className="text-muted-foreground text-sm max-w-sm mb-6">
                Choose Record Screen above, or upload a video in Files.
              </p>
            </div>
          )}
        </div>
      </Card>

      {/* In-page playback */}
      <Dialog open={!!playbackItem} onOpenChange={(open) => !open && setPlaybackItem(null)}>
        <DialogContent className="max-w-3xl w-[calc(100%-2rem)] rounded-lg">
          <DialogHeader>
            <DialogTitle className="truncate pr-8">{playbackItem?.name}</DialogTitle>
          </DialogHeader>
          {playbackItem && <PlaybackVideo item={playbackItem} />}
        </DialogContent>
      </Dialog>

      <Dialog open={isMoveOpen} onOpenChange={setIsMoveOpen}>
        <DialogContent className="sm:max-w-[425px]">
          <DialogHeader>
            <DialogTitle>Move Recording</DialogTitle>
          </DialogHeader>
          <div className="py-4 space-y-2 max-h-[300px] overflow-y-auto">
            <Button variant="ghost" className="w-full justify-start font-medium" onClick={() => handleMove(null)}>
              <Folder className="w-4 h-4 mr-2 text-primary" />
              Root Directory
            </Button>
            {items.filter((i) => i.type === "folder").map((folder) => (
              <Button
                key={folder.id}
                variant="ghost"
                className="w-full justify-start pl-8"
                onClick={() => handleMove(folder.id)}
              >
                <Folder className="w-4 h-4 mr-2 text-primary" />
                {folder.name}
              </Button>
            ))}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsMoveOpen(false)}>Cancel</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Share to a workspace channel or copy the durable workspace file link. */}
      <Dialog open={isShareOpen} onOpenChange={setIsShareOpen}>
        <DialogContent className="sm:max-w-[425px]">
          <DialogHeader>
            <DialogTitle>Share Recording</DialogTitle>
          </DialogHeader>
          <div className="py-4 space-y-2 max-h-[320px] overflow-y-auto">
            {channels.length === 0 ? (
              <p className="text-sm text-muted-foreground">No channels in this workspace yet — create a channel to share recordings into it.</p>
            ) : (
              channels.map((channel) => (
                <Button
                  key={channel.id}
                  variant="outline"
                  className="w-full justify-start"
                  disabled={isSharing}
                  onClick={() => handleShareToChannel(channel)}
                >
                  <Hash className="w-4 h-4 mr-2" /> {channel.name}
                </Button>
              ))
            )}
            <Button variant="outline" className="w-full justify-start" onClick={handleCopyLink}>
              <LinkIcon className="w-4 h-4 mr-2" /> Copy workspace link
            </Button>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsShareOpen(false)}>Cancel</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!recordingToDelete} onOpenChange={(open) => !open && setRecordingToDelete(null)}>
        <AlertDialogContent className="glass text-foreground">
          <AlertDialogHeader>
            <AlertDialogTitle>Delete Recording</AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to delete &quot;{recordingToDelete?.name}&quot;? This action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={handleDelete} className="bg-destructive hover:bg-destructive/90 text-destructive-foreground">Delete</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function PlaybackVideo({ item }: { item: FileNode }) {
  const displayUrl = useDisplayUrl(item.storagePath ?? item.url);
  if (!displayUrl) {
    return <p className="text-sm text-muted-foreground py-8 text-center">No preview available for this recording.</p>;
  }
  return <video src={displayUrl} controls autoPlay className="w-full rounded-lg bg-black aspect-video" />;
}

/**
 * Wraps RecordingCard with a metadata probe fallback: only when the row
 * has no persisted duration_seconds do we load the video metadata to
 * measure it. The persisted value always wins when present.
 */
function RecordingCardWithDurationProbe({
  node,
  recording,
  onPlay,
  onDownload,
  onShare,
  onMove,
  onDelete,
}: {
  node: RecordingNode;
  recording: FileNode;
  onPlay: () => void;
  onDownload: () => void;
  onShare: () => void;
  onMove: () => void;
  onDelete: () => void;
}) {
  const displayUrl = useDisplayUrl(recording.storagePath ?? recording.url);
  const [probedDuration, setProbedDuration] = useState<string | undefined>(undefined);
  const needsProbe = recording.durationSeconds == null && Boolean(displayUrl);

  useEffect(() => {
    if (!needsProbe || !displayUrl) return;
    const video = document.createElement("video");
    video.preload = "metadata";
    video.src = displayUrl;
    const onLoaded = () => {
      if (Number.isFinite(video.duration)) setProbedDuration(formatDuration(video.duration));
    };
    video.addEventListener("loadedmetadata", onLoaded);
    return () => video.removeEventListener("loadedmetadata", onLoaded);
  }, [needsProbe, displayUrl]);

  return (
    <RecordingCard
      recording={{ ...node, duration: node.duration ?? probedDuration }}
      onPlay={onPlay}
      onDownload={onDownload}
      onShare={onShare}
      onMove={onMove}
      onDelete={onDelete}
    />
  );
}
