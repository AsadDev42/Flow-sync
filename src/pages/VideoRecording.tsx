import { useState, useEffect } from "react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Search, Play, Download, Share2, Trash2, MonitorUp, FileVideo, Clock, Calendar as CalendarIcon, FolderInput, Folder } from "lucide-react";
import { toast } from "sonner";
import ScreenRecorder from "@/components/ScreenRecorder";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import { uploadFile, deleteFile, BUCKET_NAME } from "@/lib/storage";

type FileNode = {
  id: string;
  name: string;
  type: 'folder' | 'file';
  fileType?: string;
  size: string;
  date: string;
  owner: string;
  url?: string;
  parentId: string | null;
  duration?: string;
};

export default function VideoRecording() {
  const { activeWorkspace } = useWorkspace();
  const [items, setItems] = useState<FileNode[]>([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [isMoveOpen, setIsMoveOpen] = useState(false);
  const [isShareOpen, setIsShareOpen] = useState(false);
  const [itemToMove, setItemToMove] = useState<string | null>(null);
  const [itemToShare, setItemToShare] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [recordingToDelete, setRecordingToDelete] = useState<FileNode | null>(null);

  const fetchRecordings = async () => {
    if (!activeWorkspace?.id) return;
    try {
      const { db } = await import('@/lib/db');
      const [foldersRes, filesRes] = await Promise.all([
        db.folders.list(activeWorkspace.id),
        db.files.list(activeWorkspace.id)
      ]);
      
      const folders: FileNode[] = (foldersRes || []).map(f => ({
        id: f.id,
        name: f.name,
        type: 'folder',
        size: '-',
        date: new Date(f.created_at).toLocaleDateString(),
        owner: 'System',
        parentId: f.parent_id
      }));

      const files: FileNode[] = (filesRes || []).map(f => ({
        id: f.id,
        name: f.name,
        type: 'file',
        fileType: f.name.split('.').pop() || 'file',
        size: f.size_bytes ? `${(f.size_bytes / (1024 * 1024)).toFixed(2)} MB` : '-',
        date: new Date(f.created_at).toLocaleDateString(),
        owner: 'User',
        url: f.file_url,
        parentId: f.folder_id
      }));

      setItems([...folders, ...files]);
    } catch (err) {
      console.error("Error fetching files:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchRecordings();
  }, [activeWorkspace?.id]);

  useEffect(() => {
    const handleRecordingSaved = () => {
      fetchRecordings();
    };

    window.addEventListener('onScreenRecordingSaved', handleRecordingSaved);
    return () => {
      window.removeEventListener('onScreenRecordingSaved', handleRecordingSaved);
    };
  }, [activeWorkspace?.id]);

  const handleDelete = async () => {
    if (!recordingToDelete) return;
    const id = recordingToDelete.id;
    try {
      const { db } = await import('@/lib/db');

      const fileToDelete = items.find(f => f.id === id);
      if (fileToDelete && fileToDelete.url) {
        try {
          const urlObj = new URL(fileToDelete.url.split('?')[0]);
          const pathParts = urlObj.pathname.split(`/${BUCKET_NAME}/`);
          if (pathParts.length > 1) await deleteFile(pathParts[1]);
        } catch { /* skip if path extraction fails */ }
      }

      await db.files.delete(id);
      setItems(items.filter(f => f.id !== id));
      setRecordingToDelete(null);
      toast.success("Recording deleted successfully");
    } catch (error: any) {
      toast.error("Failed to delete recording: " + error.message);
    }
  };

  const handleDownload = (url?: string, name?: string) => {
    if (url) {
      const a = document.createElement("a");
      a.href = url;
      a.download = name || "recording.webm";
      a.click();
    } else {
      toast.error("File URL not found");
    }
  };

  const handleMove = async (targetFolderId: string | null) => {
    if (!itemToMove) return;
    try {
      const { db } = await import('@/lib/db');
      await db.files.update(itemToMove, { folder_id: targetFolderId });
      setItems(items.map(i => i.id === itemToMove ? { ...i, parentId: targetFolderId } : i));
      setIsMoveOpen(false);
      setItemToMove(null);
      toast.success("Recording moved successfully");
    } catch (error: any) {
      toast.error("Failed to move: " + error.message);
    }
  };

  const handleShare = (target?: string) => {
    setIsShareOpen(false);
    setItemToShare(null);
    if (target) {
      toast.success(`Recording shared to ${target}`);
    } else {
      toast.success("Recording link copied to clipboard");
    }
  };

  const recordings = items
    .filter(i => i.type === "file" && (i.fileType === "video" || i.name.toLowerCase().endsWith('.webm')))
    .filter(i => i.name.toLowerCase().includes(searchQuery.toLowerCase()));

  return (
    <div className="h-full flex flex-col space-y-6 animate-in fade-in duration-300">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">Video Recording</h1>
          <p className="text-muted-foreground mt-1">Record your screen and manage your video library</p>
        </div>
        <ScreenRecorder onSave={async (file) => {
          if (!activeWorkspace || !file.blob) return;
          try {
            toast.info("Uploading recording...");
            const { db } = await import('@/lib/db');

            // Find or create "Screen Recordings" folder
            const folders = await db.folders.list(activeWorkspace.id);
            let screenRecFolder: any = folders?.find((f: any) => f.name === "Screen Recordings" && !f.parent_id);

            if (!screenRecFolder) {
              screenRecFolder = await db.folders.create({
                workspace_id: activeWorkspace.id,
                name: "Screen Recordings",
                parent_id: null
              });
            }

            const fileName = `recording_${Date.now()}.webm`;
            const filePath = `screen-recordings/${activeWorkspace.id}/${fileName}`;

            const publicUrl = await uploadFile(filePath, file.blob as any as File, { upsert: false });

            const dbFile = await db.files.create({
              workspace_id: activeWorkspace.id,
              folder_id: (screenRecFolder as any).id,
              name: file.name,
              file_url: publicUrl,
              size_bytes: file.blob.size,
            });

            window.dispatchEvent(new CustomEvent('onScreenRecordingSaved', { detail: file }));
            
            // Update local UI
            setItems(prev => [{
              id: (dbFile as any).id,
              name: file.name,
              type: 'file' as const,
              fileType: 'video',
              size: (file.blob!.size / (1024 * 1024)).toFixed(1) + ' MB',
              date: new Date().toLocaleDateString(),
              owner: 'You',
              url: publicUrl,
              parentId: screenRecFolder.id,
              duration: (file as any).duration
            }, ...prev]);

            toast.success("Recording saved successfully");
          } catch (error: any) {
            console.error('Recording save error:', error);
            toast.error("Failed to save recording: " + (error.message || "Unknown error"));
          }
        }} customTrigger={
          <Button className="bg-primary text-primary-foreground hover:bg-primary/90">
            <MonitorUp className="w-4 h-4 mr-2" />
            Record Screen
          </Button>
        } />
      </div>

      <div className="flex items-center gap-4">
        <div className="relative flex-1 max-w-md">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <Input 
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
            Recent Recordings
          </h2>
        </div>
        
        <div className="p-4 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 overflow-y-auto">
          {recordings.length > 0 ? (
            recordings.map((recording) => (
              <Card key={recording.id} className="overflow-hidden group hover:shadow-md transition-all border-border/50 bg-card">
                <div className="aspect-video bg-black relative flex items-center justify-center group-hover:bg-black/90 transition-colors">
                  {recording.url ? (
                    <video src={recording.url} className="w-full h-full object-cover opacity-80" />
                  ) : (
                    <FileVideo className="w-12 h-12 text-white/20" />
                  )}
                  <div className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity bg-black/40">
                    <Button size="icon" variant="secondary" className="rounded-full w-12 h-12" onClick={() => {
                      if(recording.url) {
                        window.open(recording.url, '_blank');
                      }
                    }}>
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
                      {recording.duration || 'Just now'}
                    </span>
                  </div>
                  <div className="pt-2 flex items-center gap-2 border-t border-border/50">
                    <Button variant="ghost" size="sm" className="flex-1 text-xs h-8" onClick={() => handleDownload(recording.url, recording.name)}>
                      <Download className="w-3 h-3 mr-1" /> Download
                    </Button>
                    <Button variant="ghost" size="sm" className="flex-1 text-xs h-8" onClick={() => { setItemToShare(recording.id); setIsShareOpen(true); }}>
                      <Share2 className="w-3 h-3 mr-1" /> Share
                    </Button>
                    <Button variant="ghost" size="sm" className="flex-1 text-xs h-8" onClick={() => { setItemToMove(recording.id); setIsMoveOpen(true); }}>
                      <FolderInput className="w-3 h-3 mr-1" /> Move
                    </Button>
                    <Button variant="ghost" size="icon" className="h-8 w-8 text-destructive hover:text-destructive hover:bg-destructive/10" onClick={() => setRecordingToDelete(recording)}>
                      <Trash2 className="w-3 h-3" />
                    </Button>
                  </div>
                </div>
              </Card>
            ))
          ) : (
            <div className="col-span-full py-12 flex flex-col items-center justify-center text-center">
              <div className="w-16 h-16 rounded-full bg-primary/10 flex items-center justify-center mb-4">
                <MonitorUp className="w-8 h-8 text-primary" />
              </div>
              <h3 className="text-lg font-medium text-foreground mb-1">No recordings yet</h3>
              <p className="text-muted-foreground text-sm max-w-sm mb-6">
                Record your screen to create tutorials, presentations, or bug reports.
              </p>
              <ScreenRecorder onSave={async (file) => {
                if (!activeWorkspace || !file.blob) return;
                try {
                  toast.info("Uploading recording...");
                  const { db } = await import('@/lib/db');
                  const folders = await db.folders.list(activeWorkspace.id);
                  let screenRecFolder = folders?.find((f: any) => f.name === "Screen Recordings" && !f.parent_id);

                  if (!screenRecFolder) {
                    screenRecFolder = await db.folders.create({
                      workspace_id: activeWorkspace.id,
                      name: "Screen Recordings",
                      parent_id: null
                    });
                  }

                  const fileName = `recording_${Date.now()}.webm`;
                  const filePath = `screen-recordings/${activeWorkspace.id}/${fileName}`;
                  const publicUrl = await uploadFile(filePath, file.blob as any as File, { upsert: false });

                  await db.files.create({
                    workspace_id: activeWorkspace.id,
                    folder_id: screenRecFolder.id,
                    name: file.name,
                    file_url: publicUrl,
                    size_bytes: file.blob.size,
                  });

                  fetchRecordings();
                  toast.success("Recording saved successfully");
                } catch (error: any) {
                  toast.error("Failed to save recording: " + error.message);
                }
              }} customTrigger={
                <Button>
                  <MonitorUp className="w-4 h-4 mr-2" />
                  Start First Recording
                </Button>
              } />
            </div>
          )}
        </div>
      </Card>

      <Dialog open={isMoveOpen} onOpenChange={setIsMoveOpen}>
        <DialogContent className="sm:max-w-[425px]">
          <DialogHeader>
            <DialogTitle>Move Recording</DialogTitle>
          </DialogHeader>
          <div className="py-4 space-y-2 max-h-[300px] overflow-y-auto">
            <Button 
              variant="ghost" 
              className="w-full justify-start font-medium" 
              onClick={() => handleMove(null)}
            >
              <Folder className="w-4 h-4 mr-2 text-primary" />
              Root Directory
            </Button>
            {items.filter(i => i.type === 'folder').map(folder => (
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

      <Dialog open={isShareOpen} onOpenChange={setIsShareOpen}>
        <DialogContent className="sm:max-w-[425px]">
          <DialogHeader>
            <DialogTitle>Share Recording</DialogTitle>
          </DialogHeader>
          <div className="py-4 space-y-4">
            <div className="space-y-2">
              <Label>Share with</Label>
              <Input placeholder="Type name, email, or channel..." />
            </div>
            <div className="flex flex-col gap-2">
              <Button variant="outline" className="justify-start" onClick={() => handleShare('#general')}>
                <Share2 className="w-4 h-4 mr-2" /> Share to #general
              </Button>
              <Button variant="outline" className="justify-start" onClick={() => handleShare('#design')}>
                <Share2 className="w-4 h-4 mr-2" /> Share to #design
              </Button>
              <Button variant="outline" className="justify-start" onClick={() => handleShare('Client: Acme Corp')}>
                <Share2 className="w-4 h-4 mr-2" /> Share with Client
              </Button>
              <Button variant="outline" className="justify-start" onClick={() => handleShare()}>
                <Share2 className="w-4 h-4 mr-2" /> Copy Link
              </Button>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsShareOpen(false)}>Cancel</Button>
            <Button onClick={() => handleShare('selected team members')}>Share</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      
      <AlertDialog open={!!recordingToDelete} onOpenChange={(open) => !open && setRecordingToDelete(null)}>
        <AlertDialogContent className="glass text-foreground">
          <AlertDialogHeader>
            <AlertDialogTitle>Delete Recording</AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to delete "{recordingToDelete?.name}"? This action cannot be undone.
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
