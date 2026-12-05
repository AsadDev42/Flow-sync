import { useState, useEffect, useRef } from "react";
import { copyToClipboard } from "@/lib/utils";

import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  Search, Upload, Folder, FolderOpen, FileText, Image as ImageIcon, 
  MoreHorizontal, Download, Trash2, Link as LinkIcon, MonitorUp, 
  ChevronRight, Edit2, MoveRight, Grid3X3, List, Eye, Film, 
  Music, Archive, File, Plus, SortAsc, RefreshCw, X, ExternalLink,
  AlertTriangle
} from "lucide-react";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger,
  DropdownMenuSub, DropdownMenuSubTrigger, DropdownMenuPortal, DropdownMenuSubContent,
  DropdownMenuSeparator
} from "@/components/ui/dropdown-menu";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle
} from "@/components/ui/alert-dialog";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "sonner";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import { uploadFile, deleteFile, BUCKET_NAME } from "@/lib/storage";

type FileNode = {
  id: string;
  name: string;
  type: 'folder' | 'file';
  fileType?: string;
  size: string;
  sizeBytes?: number;
  date: string;
  rawDate: Date;
  owner: string;
  ownerAvatar?: string;
  url?: string;
  parentId: string | null;
};

type SortKey = 'name' | 'date' | 'size' | 'type';
type ViewMode = 'grid' | 'list';



function getFileIcon(fileType?: string) {
  const ext = (fileType || '').toLowerCase();
  if (['jpg', 'jpeg', 'png', 'gif', 'webp', 'svg', 'bmp'].includes(ext)) return { Icon: ImageIcon, color: 'text-purple-500', bg: 'bg-purple-500/10' };
  if (['mp4', 'mov', 'avi', 'mkv', 'webm'].includes(ext)) return { Icon: Film, color: 'text-pink-500', bg: 'bg-pink-500/10' };
  if (['mp3', 'wav', 'ogg', 'flac', 'm4a'].includes(ext)) return { Icon: Music, color: 'text-green-500', bg: 'bg-green-500/10' };
  if (['pdf'].includes(ext)) return { Icon: FileText, color: 'text-red-500', bg: 'bg-red-500/10' };
  if (['doc', 'docx', 'txt', 'rtf', 'odt'].includes(ext)) return { Icon: FileText, color: 'text-blue-500', bg: 'bg-blue-500/10' };
  if (['xls', 'xlsx', 'csv'].includes(ext)) return { Icon: FileText, color: 'text-emerald-500', bg: 'bg-emerald-500/10' };
  if (['zip', 'rar', '7z', 'tar', 'gz'].includes(ext)) return { Icon: Archive, color: 'text-orange-500', bg: 'bg-orange-500/10' };
  return { Icon: File, color: 'text-muted-foreground', bg: 'bg-muted' };
}

function isPreviewable(fileType?: string) {
  const ext = (fileType || '').toLowerCase();
  return ['jpg', 'jpeg', 'png', 'gif', 'webp', 'svg', 'mp4', 'webm', 'pdf'].includes(ext);
}

export default function Files() {
  const { activeWorkspace } = useWorkspace();
  const [items, setItems] = useState<FileNode[]>([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);

  // Navigation
  const [currentFolderId, setCurrentFolderId] = useState<string | null>(null);

  // UI state
  const [viewMode, setViewMode] = useState<ViewMode>('grid');
  const [searchQuery, setSearchQuery] = useState("");
  const [sortKey, setSortKey] = useState<SortKey>('date');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');

  // Dialogs
  const [isRenameOpen, setIsRenameOpen] = useState(false);
  const [itemToRename, setItemToRename] = useState<FileNode | null>(null);
  const [newName, setNewName] = useState("");

  const [isCreateFolderOpen, setIsCreateFolderOpen] = useState(false);
  const [newFolderName, setNewFolderName] = useState("");
  const [isCreatingFolder, setIsCreatingFolder] = useState(false);

  const [itemToDelete, setItemToDelete] = useState<FileNode | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const [previewItem, setPreviewItem] = useState<FileNode | null>(null);

  const fetchData = async () => {
    if (!activeWorkspace?.id) {
      setItems([]);
      setLoading(false);
      return;
    }
    try {
      const { db } = await import('@/lib/db');
      const [foldersRes, filesRes] = await Promise.all([
        db.folders.list(activeWorkspace.id),
        db.files.list(activeWorkspace.id)
      ]);

      const { db: backendDb } = await import('@/lib/backend');
      const { data: { user } } = await backendDb.auth.getUser();

      const userIds = Array.from(new Set([
        ...(foldersRes || []).map((f: any) => f.created_by),
        ...(filesRes || []).map((f: any) => f.uploaded_by)
      ])).filter(Boolean);

      let profilesMap: Record<string, any> = {};
      if (userIds.length > 0) {
        const { data: profiles } = await backendDb.from('profiles').select('id, name, avatar_url').in('id', userIds);
        if (profiles) {
          profiles.forEach(p => {
            profilesMap[p.id] = p;
          });
        }
      }

      const folders: FileNode[] = (foldersRes || []).map((f: any) => ({
        id: f.id,
        name: f.name,
        type: 'folder',
        size: '-',
        sizeBytes: 0,
        date: new Date(f.created_at).toLocaleDateString(),
        rawDate: new Date(f.created_at),
        owner: profilesMap[f.created_by]?.name || (f.created_by === user?.id ? 'You' : 'Team Member'),
        ownerAvatar: profilesMap[f.created_by]?.avatar_url,
        parentId: f.parent_id ?? null
      }));

      const files: FileNode[] = (filesRes || []).map((f: any) => ({
        id: f.id,
        name: f.name,
        type: 'file',
        fileType: f.name.split('.').pop()?.toLowerCase() || 'file',
        size: f.size_bytes ? formatBytes(f.size_bytes) : '-',
        sizeBytes: f.size_bytes ?? 0,
        date: new Date(f.created_at).toLocaleDateString(),
        rawDate: new Date(f.created_at),
        owner: profilesMap[f.uploaded_by]?.name || (f.uploaded_by === user?.id ? 'You' : 'Team Member'),
        ownerAvatar: profilesMap[f.uploaded_by]?.avatar_url,
        url: f.file_url,
        parentId: f.folder_id ?? null
      }));

      setItems([...folders, ...files]);
    } catch (err: any) {
      console.error("Error fetching files:", err);
      toast.error(err.message || 'Failed to fetch files');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, [activeWorkspace?.id]);

  useEffect(() => {
    const handler = () => { if (activeWorkspace) fetchData(); };
    window.addEventListener('onScreenRecordingSaved', handler);
    return () => window.removeEventListener('onScreenRecordingSaved', handler);
  }, [activeWorkspace]);

  const formatBytes = (bytes: number) => {
    if (bytes === 0) return '0 B';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return `${parseFloat((bytes / Math.pow(k, i)).toFixed(1))} ${sizes[i]}`;
  };

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!e.target.files?.length || !activeWorkspace) return;
    const file = e.target.files[0];
    setUploading(true);

    try {
      const fileExt = file.name.split('.').pop();
      const fileName = `${Date.now()}_${Math.random().toString(36).slice(2)}.${fileExt}`;
      const filePath = `workspace-files/${activeWorkspace.id}/${fileName}`;

      const publicUrl = await uploadFile(filePath, file, { upsert: false });

      const { db } = await import('@/lib/db');
      const { db: backendDb } = await import('@/lib/backend');
      const { data: { user } } = await backendDb.auth.getUser();

      const newFile = await db.files.create({
        workspace_id: activeWorkspace.id,
        folder_id: currentFolderId,
        name: file.name,
        file_url: publicUrl,
        file_type: fileExt?.toLowerCase() || null,
        size_bytes: file.size,
        uploaded_by: user?.id ?? null,
      });

      const node: FileNode = {
        id: (newFile as any).id,
        name: (newFile as any).name,
        type: 'file',
        fileType: fileExt?.toLowerCase() || 'file',
        size: formatBytes(file.size),
        sizeBytes: file.size,
        date: new Date().toLocaleDateString(),
        rawDate: new Date(),
        owner: 'You',
        url: publicUrl,
        parentId: currentFolderId
      };
      setItems(prev => [node, ...prev]);
      toast.success("File uploaded successfully");
    } catch (error: any) {
      console.error('File upload error:', error);
      toast.error("Upload failed: " + (error.message || "Unknown error"));
    } finally {
      setUploading(false);
      if (e.target) e.target.value = '';
    }
  };

  const handleCreateFolder = async () => {
    if (!newFolderName.trim() || !activeWorkspace) return;
    setIsCreatingFolder(true);
    try {
      const { db } = await import('@/lib/db');
      const { db: backendDb } = await import('@/lib/backend');
      const { data: { user } } = await backendDb.auth.getUser();

      const newFolder = await db.folders.create({
        workspace_id: activeWorkspace.id,
        name: newFolderName.trim(),
        parent_id: currentFolderId,
        created_by: user?.id ?? null,
      });

      const node: FileNode = {
        id: (newFolder as any).id,
        name: (newFolder as any).name,
        type: 'folder',
        size: '-',
        sizeBytes: 0,
        date: new Date().toLocaleDateString(),
        rawDate: new Date(),
        owner: 'You',
        parentId: currentFolderId
      };
      setItems(prev => [node, ...prev]);
      setIsCreateFolderOpen(false);
      setNewFolderName("");
      toast.success("Folder created");
    } catch (error: any) {
      toast.error("Failed to create folder: " + error.message);
    } finally {
      setIsCreatingFolder(false);
    }
  };

  const handleDelete = async () => {
    if (!itemToDelete) return;
    setIsDeleting(true);
    const { id, type } = itemToDelete;
    try {
      const { db } = await import('@/lib/db');
      if (type === 'folder') {
        await db.folders.delete(id);
      } else {
        if (itemToDelete.url) {
          try {
            const url = itemToDelete.url.split('?')[0];
            const marker = `/${BUCKET_NAME}/`;
            const idx = url.indexOf(marker);
            if (idx !== -1) await deleteFile(url.substring(idx + marker.length));
          } catch { /* ignore storage errors */ }
        }
        await db.files.delete(id);
      }
      setItems(prev => prev.filter(f => f.id !== id));
      setItemToDelete(null);
      toast.success("Deleted successfully");
    } catch (error: any) {
      toast.error("Delete failed: " + error.message);
    } finally {
      setIsDeleting(false);
    }
  };

  const handleRename = async () => {
    if (!itemToRename || !newName.trim()) return;
    try {
      const { db } = await import('@/lib/db');
      if (itemToRename.type === 'folder') {
        await db.folders.update(itemToRename.id, { name: newName.trim() });
      } else {
        await db.files.update(itemToRename.id, { name: newName.trim() });
      }
      setItems(prev => prev.map(i => i.id === itemToRename.id ? { ...i, name: newName.trim() } : i));
      setIsRenameOpen(false);
      setItemToRename(null);
      setNewName("");
      toast.success("Renamed successfully");
    } catch (error: any) {
      toast.error("Rename failed: " + error.message);
    }
  };

  const handleMove = async (itemId: string, targetFolderId: string | null, type: 'folder' | 'file') => {
    if (targetFolderId !== null) {
      let curr: string | null = targetFolderId;
      while (curr !== null) {
        if (curr === itemId) { toast.error("Cannot move a folder into itself"); return; }
        const parent = items.find(i => i.id === curr);
        curr = parent ? parent.parentId : null;
      }
    }
    try {
      const { db } = await import('@/lib/db');
      if (type === 'folder') {
        await db.folders.update(itemId, { parent_id: targetFolderId });
      } else {
        await db.files.update(itemId, { folder_id: targetFolderId });
      }
      setItems(prev => prev.map(i => i.id === itemId ? { ...i, parentId: targetFolderId } : i));
      toast.success("Moved successfully");
    } catch (error: any) {
      toast.error("Move failed: " + error.message);
    }
  };

  const copyLink = (file: FileNode) => {
    const link = file.url || window.location.href;
    copyToClipboard(link).then(() => toast.success("Link copied to clipboard"));
  };

  // Breadcrumbs
  const getBreadcrumbs = () => {
    const crumbs: FileNode[] = [];
    let curr: string | null = currentFolderId;
    while (curr) {
      const folder = items.find(i => i.id === curr);
      if (folder) { crumbs.unshift(folder); curr = folder.parentId; }
      else break;
    }
    return crumbs;
  };

  const breadcrumbs = getBreadcrumbs();

  // Filtered & sorted items
  const currentItems = (() => {
    let filtered = searchQuery
      ? items.filter(i => i.name.toLowerCase().includes(searchQuery.toLowerCase()))
      : items.filter(i => i.parentId === currentFolderId);

    filtered.sort((a, b) => {
      // Folders always first unless searching
      if (!searchQuery) {
        if (a.type === 'folder' && b.type !== 'folder') return -1;
        if (a.type !== 'folder' && b.type === 'folder') return 1;
      }
      let cmp = 0;
      if (sortKey === 'name') cmp = a.name.localeCompare(b.name);
      else if (sortKey === 'date') cmp = a.rawDate.getTime() - b.rawDate.getTime();
      else if (sortKey === 'size') cmp = (a.sizeBytes ?? 0) - (b.sizeBytes ?? 0);
      else if (sortKey === 'type') cmp = (a.fileType || '').localeCompare(b.fileType || '');
      return sortDir === 'asc' ? cmp : -cmp;
    });
    return filtered;
  })();

  const folders = currentItems.filter(i => i.type === 'folder');
  const files = currentItems.filter(i => i.type === 'file');
  const allFolders = items.filter(i => i.type === 'folder');

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) setSortDir(d => d === 'asc' ? 'desc' : 'asc');
    else { setSortKey(key); setSortDir('asc'); }
  };



  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-foreground mb-1">Files & Documents</h1>
          <div className="flex items-center text-muted-foreground text-sm gap-1">
            <button onClick={() => setCurrentFolderId(null)} className="hover:text-foreground transition-colors font-medium">
              All Files
            </button>
            {breadcrumbs.map(crumb => (
              <div key={crumb.id} className="flex items-center gap-1">
                <ChevronRight className="w-3.5 h-3.5" />
                <button onClick={() => setCurrentFolderId(crumb.id)} className="hover:text-foreground transition-colors">
                  {crumb.name}
                </button>
              </div>
            ))}
          </div>
        </div>
        <div className="flex items-center gap-2">
          <div className="relative hidden sm:block">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <Input
              placeholder="Search files..."
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              className="pl-9 w-56 bg-background border-border"
            />
            {searchQuery && (
              <button onClick={() => setSearchQuery("")} className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground">
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Sort */}
          <Select value={sortKey} onValueChange={(v) => setSortKey(v as SortKey)}>
            <SelectTrigger className="w-32 bg-background border-border">
              <SortAsc className="w-3.5 h-3.5 mr-1.5" />
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="date">Date</SelectItem>
              <SelectItem value="name">Name</SelectItem>
              <SelectItem value="size">Size</SelectItem>
              <SelectItem value="type">Type</SelectItem>
            </SelectContent>
          </Select>

          {/* View toggle */}
          <div className="flex border border-border rounded-md overflow-hidden bg-background">
            <button
              onClick={() => setViewMode('grid')}
              className={`p-2 ${viewMode === 'grid' ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground'}`}
            >
              <Grid3X3 className="w-4 h-4" />
            </button>
            <button
              onClick={() => setViewMode('list')}
              className={`p-2 ${viewMode === 'list' ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground'}`}
            >
              <List className="w-4 h-4" />
            </button>
          </div>

          {/* New button */}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button disabled={uploading}>
                {uploading ? <RefreshCw className="w-4 h-4 mr-2 animate-spin" /> : <Plus className="w-4 h-4 mr-2" />}
                {uploading ? 'Uploading...' : 'New'}
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-48">
              <DropdownMenuItem onClick={() => fileInputRef.current?.click()}>
                <Upload className="w-4 h-4 mr-2" /> Upload File
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => setIsCreateFolderOpen(true)}>
                <Folder className="w-4 h-4 mr-2" /> Create Folder
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={() => {
                const btn = document.querySelector('[title="Record Screen"]') as HTMLButtonElement;
                if (btn) btn.click();
              }}>
                <MonitorUp className="w-4 h-4 mr-2" /> Record Screen
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>

          <input ref={fileInputRef} type="file" className="hidden" accept="*/*" onChange={handleUpload} multiple={false} />
        </div>
      </div>


      {loading ? (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          {[...Array(8)].map((_, i) => (
            <div key={i} className="h-24 rounded-lg bg-muted/40 animate-pulse" />
          ))}
        </div>
      ) : (
        <>
          {/* Folders */}
          {folders.length > 0 && (
            <div>
              {!searchQuery && <h2 className="text-sm font-medium text-muted-foreground mb-3">Folders</h2>}
              <div className={viewMode === 'grid'
                ? 'grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3'
                : 'space-y-1'
              }>
                {folders.map(folder => (
                  <FolderCard
                    key={folder.id}
                    folder={folder}
                    items={items}
                    viewMode={viewMode}
                    allFolders={allFolders}
                    onOpen={() => setCurrentFolderId(folder.id)}
                    onRename={() => { setItemToRename(folder); setNewName(folder.name); setIsRenameOpen(true); }}
                    onDelete={() => setItemToDelete(folder)}
                    onMove={(target) => handleMove(folder.id, target, 'folder')}
                  />
                ))}
              </div>
            </div>
          )}

          {/* Files */}
          {files.length > 0 && (
            <div>
              {!searchQuery && <h2 className="text-sm font-medium text-muted-foreground mb-3">Files</h2>}
              {viewMode === 'grid' ? (
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3">
                  {files.map(file => (
                    <FileCard
                      key={file.id}
                      file={file}
                      allFolders={allFolders}
                      onPreview={() => setPreviewItem(file)}
                      onDownload={() => downloadFile(file)}
                      onRename={() => { setItemToRename(file); setNewName(file.name); setIsRenameOpen(true); }}
                      onCopyLink={() => copyLink(file)}
                      onDelete={() => setItemToDelete(file)}
                      onMove={(target) => handleMove(file.id, target, 'file')}
                    />
                  ))}
                </div>
              ) : (
                <Card className="overflow-hidden">
                  <div className="grid grid-cols-12 gap-4 px-4 py-2.5 text-xs font-medium text-muted-foreground border-b border-border bg-muted/30">
                    <button className="col-span-4 text-left flex items-center gap-1" onClick={() => toggleSort('name')}>
                      Name {sortKey === 'name' && <SortAsc className={`w-3 h-3 ${sortDir === 'desc' ? 'rotate-180' : ''}`} />}
                    </button>
                    <button className="col-span-2 text-left flex items-center gap-1" onClick={() => toggleSort('size')}>
                      Size {sortKey === 'size' && <SortAsc className={`w-3 h-3 ${sortDir === 'desc' ? 'rotate-180' : ''}`} />}
                    </button>
                    <button className="col-span-2 text-left flex items-center gap-1" onClick={() => toggleSort('date')}>
                      Date {sortKey === 'date' && <SortAsc className={`w-3 h-3 ${sortDir === 'desc' ? 'rotate-180' : ''}`} />}
                    </button>
                    <div className="col-span-3 text-left">Uploaded By</div>
                    <div className="col-span-1 text-right">Actions</div>
                  </div>
                  <div className="divide-y divide-border">
                    {files.map(file => {
                      const { Icon, color, bg } = getFileIcon(file.fileType);
                      return (
                        <div key={file.id} className="grid grid-cols-12 gap-4 px-4 py-3 items-center hover:bg-muted/30 transition-colors group">
                          <div className="col-span-4 flex items-center gap-3 min-w-0">
                            <div className={`w-8 h-8 shrink-0 rounded ${bg} flex items-center justify-center`}>
                              <Icon className={`w-4 h-4 ${color}`} />
                            </div>
                            <span className="font-medium text-foreground text-sm truncate">{file.name}</span>
                          </div>
                          <div className="col-span-2 text-sm text-muted-foreground">{file.size}</div>
                          <div className="col-span-2 text-sm text-muted-foreground">{file.date}</div>
                          <div className="col-span-3 flex items-center gap-2 min-w-0">
                            {file.ownerAvatar ? (
                              <img src={file.ownerAvatar} alt={file.owner} className="w-5 h-5 rounded-full object-cover shrink-0" />
                            ) : (
                              <div className="w-5 h-5 rounded-full bg-primary/10 flex items-center justify-center shrink-0">
                                <span className="text-[10px] font-medium text-primary">{file.owner.charAt(0).toUpperCase()}</span>
                              </div>
                            )}
                            <span className="text-sm text-muted-foreground truncate">{file.owner}</span>
                          </div>
                          <div className="col-span-1 flex justify-end">
                            <FileActions
                              file={file}
                              allFolders={allFolders}
                              onPreview={() => setPreviewItem(file)}
                              onDownload={() => downloadFile(file)}
                              onRename={() => { setItemToRename(file); setNewName(file.name); setIsRenameOpen(true); }}
                              onCopyLink={() => copyLink(file)}
                              onDelete={() => setItemToDelete(file)}
                              onMove={(target) => handleMove(file.id, target, 'file')}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </Card>
              )}
            </div>
          )}

          {/* Empty state */}
          {currentItems.length === 0 && (
            <div className="flex flex-col items-center justify-center py-20 text-center border-2 border-dashed border-border rounded-xl">
              <div className="w-16 h-16 rounded-full bg-primary/10 flex items-center justify-center mb-4">
                {searchQuery ? <Search className="w-7 h-7 text-primary" /> : <FolderOpen className="w-7 h-7 text-primary" />}
              </div>
              <h3 className="text-lg font-semibold text-foreground mb-1">
                {searchQuery ? `No results for "${searchQuery}"` : 'This folder is empty'}
              </h3>
              <p className="text-sm text-muted-foreground mb-6 max-w-xs">
                {searchQuery ? 'Try a different search term.' : 'Upload files or create folders to organize your workspace.'}
              </p>
              {!searchQuery && (
                <div className="flex gap-3">
                  <Button variant="outline" onClick={() => setIsCreateFolderOpen(true)}>
                    <Folder className="w-4 h-4 mr-2" /> Create Folder
                  </Button>
                  <Button onClick={() => fileInputRef.current?.click()}>
                    <Upload className="w-4 h-4 mr-2" /> Upload File
                  </Button>
                </div>
              )}
            </div>
          )}
        </>
      )}

      {/* Rename Dialog */}
      <Dialog open={isRenameOpen} onOpenChange={setIsRenameOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>Rename</DialogTitle></DialogHeader>
          <div className="py-4">
            <Label>New Name</Label>
            <Input
              value={newName}
              onChange={e => setNewName(e.target.value)}
              placeholder="Enter new name"
              className="mt-2"
              autoFocus
              onKeyDown={e => e.key === 'Enter' && handleRename()}
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsRenameOpen(false)}>Cancel</Button>
            <Button onClick={handleRename}>Save</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Create Folder Dialog */}
      <Dialog open={isCreateFolderOpen} onOpenChange={setIsCreateFolderOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>Create Folder</DialogTitle></DialogHeader>
          <div className="py-4">
            <Label>Folder Name</Label>
            <Input
              value={newFolderName}
              onChange={e => setNewFolderName(e.target.value)}
              placeholder="e.g. Project Assets"
              className="mt-2"
              autoFocus
              onKeyDown={e => e.key === 'Enter' && handleCreateFolder()}
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsCreateFolderOpen(false)}>Cancel</Button>
            <Button onClick={handleCreateFolder} disabled={isCreatingFolder || !newFolderName.trim()}>
              {isCreatingFolder ? 'Creating...' : 'Create Folder'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation */}
      <AlertDialog open={!!itemToDelete} onOpenChange={(open) => !open && setItemToDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete "{itemToDelete?.name}"?</AlertDialogTitle>
            <AlertDialogDescription>
              This action cannot be undone. {itemToDelete?.type === 'folder' ? 'All contents of this folder will also be deleted.' : 'The file will be permanently removed.'}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleDelete}
              disabled={isDeleting}
              className="bg-destructive hover:bg-destructive/90 text-destructive-foreground"
            >
              {isDeleting ? 'Deleting...' : 'Delete'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Preview Dialog */}
      <Dialog open={!!previewItem} onOpenChange={(open) => !open && setPreviewItem(null)}>
        <DialogContent className="max-w-4xl w-full">
          <DialogHeader>
            <DialogTitle className="flex items-center justify-between gap-2 pr-8">
              <span className="truncate">{previewItem?.name}</span>
              {previewItem?.url && (
                <a href={previewItem.url} target="_blank" rel="noreferrer" className="shrink-0">
                  <Button variant="ghost" size="icon"><ExternalLink className="w-4 h-4" /></Button>
                </a>
              )}
            </DialogTitle>
          </DialogHeader>
          {previewItem && (
            <div className="flex items-center justify-center min-h-[300px] max-h-[70vh] overflow-auto">
              {['jpg','jpeg','png','gif','webp','svg','bmp'].includes(previewItem.fileType || '') ? (
                <img src={previewItem.url} alt={previewItem.name} className="max-w-full max-h-[65vh] object-contain rounded" />
              ) : ['mp4','webm'].includes(previewItem.fileType || '') ? (
                <video src={previewItem.url} controls className="max-w-full max-h-[65vh] rounded" />
              ) : previewItem.fileType === 'pdf' ? (
                <iframe src={previewItem.url} className="w-full h-[65vh] rounded border border-border" title={previewItem.name} />
              ) : (
                <div className="text-center">
                  <File className="w-16 h-16 text-muted-foreground mx-auto mb-4" />
                  <p className="text-muted-foreground">Preview not available for this file type.</p>
                  {previewItem.url && (
                    <a href={previewItem.url} target="_blank" rel="noreferrer">
                      <Button variant="outline" className="mt-4"><Download className="w-4 h-4 mr-2" /> Download File</Button>
                    </a>
                  )}
                </div>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>


    </div>
  );
}

// ── Sub-components ──────────────────────────────────────────────────────────

function downloadFile(file: FileNode) {
  if (!file.url) { toast.error("No download URL available"); return; }
  const a = document.createElement('a');
  a.href = file.url;
  a.download = file.name;
  a.target = '_blank';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

interface FolderCardProps {
  folder: FileNode;
  items: FileNode[];
  viewMode: ViewMode;
  allFolders: FileNode[];
  onOpen: () => void;
  onRename: () => void;
  onDelete: () => void;
  onMove: (targetId: string | null) => void;
}

function FolderCard({ folder, items, viewMode, allFolders, onOpen, onRename, onDelete, onMove }: FolderCardProps) {
  const childCount = items.filter(i => i.parentId === folder.id).length;

  if (viewMode === 'list') {
    return (
      <div className="flex items-center justify-between px-4 py-3 rounded-lg hover:bg-muted/30 transition-colors group border border-transparent hover:border-border">
        <div className="flex items-center gap-3 cursor-pointer flex-1 min-w-0" onDoubleClick={onOpen} onClick={onOpen}>
          <Folder className="w-5 h-5 text-blue-500 fill-current opacity-80 shrink-0" />
          <span className="font-medium text-foreground text-sm truncate">{folder.name}</span>
          <div className="flex items-center gap-1.5 ml-2 shrink-0">
            {folder.ownerAvatar ? (
              <img src={folder.ownerAvatar} alt={folder.owner} className="w-4 h-4 rounded-full object-cover" title={`Created by ${folder.owner}`} />
            ) : (
              <div className="w-4 h-4 rounded-full bg-primary/10 flex items-center justify-center" title={`Created by ${folder.owner}`}>
                <span className="text-[9px] font-medium text-primary">{folder.owner.charAt(0).toUpperCase()}</span>
              </div>
            )}
            <span className="text-xs text-muted-foreground">{childCount} items</span>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <span className="text-xs text-muted-foreground">{folder.date}</span>
          <FolderActions folder={folder} allFolders={allFolders} onRename={onRename} onDelete={onDelete} onMove={onMove} />
        </div>
      </div>
    );
  }

  return (
    <Card className="p-3 hover:border-primary/40 transition-all cursor-pointer group flex items-center justify-between gap-3" onDoubleClick={onOpen}>
      <div className="flex items-center gap-3 flex-1 min-w-0" onClick={onOpen}>
        <div className="w-9 h-9 shrink-0 rounded-lg bg-blue-500/10 flex items-center justify-center group-hover:scale-110 transition-transform">
          <Folder className="w-5 h-5 text-blue-500 fill-current opacity-80" />
        </div>
        <div className="flex-1 min-w-0">
          <p className="font-medium text-foreground text-sm truncate">{folder.name}</p>
          <div className="flex items-center gap-1.5 mt-0.5">
            {folder.ownerAvatar ? (
              <img src={folder.ownerAvatar} alt={folder.owner} className="w-3.5 h-3.5 rounded-full object-cover shrink-0" title={`Created by ${folder.owner}`} />
            ) : (
              <div className="w-3.5 h-3.5 rounded-full bg-primary/10 flex items-center justify-center shrink-0" title={`Created by ${folder.owner}`}>
                <span className="text-[8px] font-medium text-primary">{folder.owner.charAt(0).toUpperCase()}</span>
              </div>
            )}
            <p className="text-[10px] text-muted-foreground truncate">{childCount} items</p>
          </div>
        </div>
      </div>
      <FolderActions folder={folder} allFolders={allFolders} onRename={onRename} onDelete={onDelete} onMove={onMove} />
    </Card>
  );
}

function FolderActions({ folder, allFolders, onRename, onDelete, onMove }: Omit<FolderCardProps, 'items' | 'viewMode' | 'onOpen'>) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild onClick={e => e.stopPropagation()}>
        <Button variant="ghost" size="icon" className="h-7 w-7 text-muted-foreground hover:text-foreground shrink-0">
          <MoreHorizontal className="w-4 h-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-44">
        <DropdownMenuItem onClick={e => { e.stopPropagation(); onRename(); }}>
          <Edit2 className="w-4 h-4 mr-2" /> Rename
        </DropdownMenuItem>
        <DropdownMenuSub>
          <DropdownMenuSubTrigger onClick={e => e.stopPropagation()}>
            <MoveRight className="w-4 h-4 mr-2" /> Move to
          </DropdownMenuSubTrigger>
          <DropdownMenuPortal>
            <DropdownMenuSubContent>
              <DropdownMenuItem onClick={() => onMove(null)}>Root Directory</DropdownMenuItem>
              {allFolders.filter(f => f.id !== folder.id).map(f => (
                <DropdownMenuItem key={f.id} onClick={() => onMove(f.id)}>{f.name}</DropdownMenuItem>
              ))}
            </DropdownMenuSubContent>
          </DropdownMenuPortal>
        </DropdownMenuSub>
        <DropdownMenuSeparator />
        <DropdownMenuItem className="text-destructive focus:text-destructive" onClick={e => { e.stopPropagation(); onDelete(); }}>
          <Trash2 className="w-4 h-4 mr-2" /> Delete
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

interface FileCardProps {
  file: FileNode;
  allFolders: FileNode[];
  onPreview: () => void;
  onDownload: () => void;
  onRename: () => void;
  onCopyLink: () => void;
  onDelete: () => void;
  onMove: (targetId: string | null) => void;
}

function FileCard({ file, allFolders, onPreview, onDownload, onRename, onCopyLink, onDelete, onMove }: FileCardProps) {
  const { Icon, color, bg } = getFileIcon(file.fileType);
  const canPreview = isPreviewable(file.fileType);
  const isImage = ['jpg','jpeg','png','gif','webp','svg'].includes(file.fileType || '');

  return (
    <Card className="group overflow-hidden hover:border-primary/40 transition-all cursor-pointer flex flex-col">
      {/* Thumbnail area */}
      <div
        className={`relative h-28 flex items-center justify-center ${bg} overflow-hidden`}
        onClick={canPreview ? onPreview : undefined}
      >
        {isImage && file.url ? (
          <img src={file.url} alt={file.name} className="w-full h-full object-cover" />
        ) : (
          <Icon className={`w-10 h-10 ${color}`} />
        )}
        {canPreview && (
          <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
            <Eye className="w-6 h-6 text-white" />
          </div>
        )}
      </div>
      {/* Info + actions */}
      <div className="p-2.5 flex items-start justify-between gap-1">
        <div className="min-w-0 flex-1">
          <p className="text-xs font-medium text-foreground truncate" title={file.name}>{file.name}</p>
          <div className="flex items-center gap-1.5 mt-1">
            {file.ownerAvatar ? (
              <img src={file.ownerAvatar} alt={file.owner} className="w-3.5 h-3.5 rounded-full object-cover shrink-0" title={`Uploaded by ${file.owner}`} />
            ) : (
              <div className="w-3.5 h-3.5 rounded-full bg-primary/10 flex items-center justify-center shrink-0" title={`Uploaded by ${file.owner}`}>
                <span className="text-[8px] font-medium text-primary">{file.owner.charAt(0).toUpperCase()}</span>
              </div>
            )}
            <p className="text-[10px] text-muted-foreground truncate">{file.size}</p>
          </div>
        </div>
        <FileActions
          file={file}
          allFolders={allFolders}
          onPreview={onPreview}
          onDownload={onDownload}
          onRename={onRename}
          onCopyLink={onCopyLink}
          onDelete={onDelete}
          onMove={onMove}
        />
      </div>
    </Card>
  );
}

function FileActions({ file, allFolders, onPreview, onDownload, onRename, onCopyLink, onDelete, onMove }: FileCardProps) {
  const canPreview = isPreviewable(file.fileType);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" className="h-7 w-7 text-muted-foreground hover:text-foreground shrink-0">
          <MoreHorizontal className="w-3.5 h-3.5" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-44">
        {canPreview && (
          <DropdownMenuItem onClick={onPreview}>
            <Eye className="w-4 h-4 mr-2" /> Preview
          </DropdownMenuItem>
        )}
        <DropdownMenuItem onClick={onDownload}>
          <Download className="w-4 h-4 mr-2" /> Download
        </DropdownMenuItem>
        <DropdownMenuItem onClick={onRename}>
          <Edit2 className="w-4 h-4 mr-2" /> Rename
        </DropdownMenuItem>
        <DropdownMenuItem onClick={onCopyLink}>
          <LinkIcon className="w-4 h-4 mr-2" /> Copy Link
        </DropdownMenuItem>
        <DropdownMenuSub>
          <DropdownMenuSubTrigger>
            <MoveRight className="w-4 h-4 mr-2" /> Move to
          </DropdownMenuSubTrigger>
          <DropdownMenuPortal>
            <DropdownMenuSubContent>
              <DropdownMenuItem onClick={() => onMove(null)}>Root Directory</DropdownMenuItem>
              {allFolders.map(f => (
                <DropdownMenuItem key={f.id} onClick={() => onMove(f.id)}>{f.name}</DropdownMenuItem>
              ))}
            </DropdownMenuSubContent>
          </DropdownMenuPortal>
        </DropdownMenuSub>
        <DropdownMenuSeparator />
        <DropdownMenuItem className="text-destructive focus:text-destructive" onClick={onDelete}>
          <Trash2 className="w-4 h-4 mr-2" /> Delete
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
