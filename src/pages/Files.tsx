import { Link, useSearchParams } from "react-router-dom";
import { appUrl } from "@/lib/appRouting";
import { useState, useEffect, useRef, useCallback, useMemo } from "react";
import { copyToClipboard } from "@/lib/utils";
import { motion, AnimatePresence } from "framer-motion";

import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Search, Upload, Folder, FolderOpen, MoreHorizontal,
  ChevronRight, Edit2, MoveRight, Grid3X3, List,
  Plus, SortAsc, RefreshCw, X, Download, Trash2, File, MonitorUp,
} from "lucide-react";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger,
  DropdownMenuSub, DropdownMenuSubTrigger, DropdownMenuPortal, DropdownMenuSubContent,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "sonner";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import { uploadFile, resolveDisplayUrl, downloadFileBlob } from "@/lib/storage";
import { workspaceFilePath, uniqueFileName } from "@/lib/storagePaths";
import { useDisplayUrl } from "@/hooks/useDisplayUrl";
import FileCard, { FileActions, type FileNode } from "@/components/files/FileCard";
import { workspaceFileReference } from "./workspaceFileReference";
import { getFileIcon, isPreviewable } from "@/components/files/fileIcon";

type SortKey = "name" | "date" | "size" | "type";
type ViewMode = "grid" | "list";
type FileKind = "all" | "file" | "folder";
type FileSearchScope = "workspace" | "folder";

function formatBytes(bytes: number) {
  if (bytes === 0) return "0 B";
  const k = 1024;
  const sizes = ["B", "KB", "MB", "GB"];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(1))} ${sizes[i]}`;
}

/** Collect a folder id plus every descendant folder/file id from local state. */
function collectDescendantIds(items: FileNode[], rootId: string): Set<string> {
  const ids = new Set<string>([rootId]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const item of items) {
      if (item.parentId && ids.has(item.parentId) && !ids.has(item.id)) {
        ids.add(item.id);
        grew = true;
      }
    }
  }
  return ids;
}

export default function Files() {
  const workspace = useWorkspace();
  return <WorkspaceFiles key={JSON.stringify([workspace.activeWorkspace?.id, workspace.userProfile?.id, workspace.userRole])} />;
}

function WorkspaceFiles() {
  const { activeWorkspace } = useWorkspace();
  const [items, setItems] = useState<FileNode[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const dragDepthRef = useRef(0);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const [currentFolderId, setCurrentFolderId] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<ViewMode>("grid");
  const [searchQuery, setSearchQuery] = useState("");
  const [searchScope, setSearchScope] = useState<FileSearchScope>("workspace");
  const [fileKind, setFileKind] = useState<FileKind>("all");
  const normalizedQuery = searchQuery.trim().toLowerCase();
  const hasFilters = Boolean(normalizedQuery) || fileKind !== "all";
  const workspaceSearch = hasFilters && searchScope === "workspace";
  const clearFilters = () => {
    setSearchQuery("");
    setSearchScope("workspace");
    setFileKind("all");
  };
  const openFolder = (id: string | null) => {
    clearFilters();
    setCurrentFolderId(id);
  };
  const [sortKey, setSortKey] = useState<SortKey>("date");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");

  const [isRenameOpen, setIsRenameOpen] = useState(false);
  const [itemToRename, setItemToRename] = useState<FileNode | null>(null);
  const [newName, setNewName] = useState("");
  const [renaming, setRenaming] = useState(false);
  const renamePending = useRef(false);

  const [isCreateFolderOpen, setIsCreateFolderOpen] = useState(false);
  const [newFolderName, setNewFolderName] = useState("");
  const [isCreatingFolder, setIsCreatingFolder] = useState(false);

  const [itemToDelete, setItemToDelete] = useState<FileNode | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const [searchParams, setSearchParams] = useSearchParams();
  const linkedFileId = searchParams.get("file");
  const previewItem = linkedFileId && /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,127}$/.test(linkedFileId)
    ? items.find(item => item.type === "file" && item.id === linkedFileId) ?? null : null;

  const setPreviewItem = (file: FileNode | null) => setSearchParams(params => {
    if (file) params.set("file", file.id);
    else params.delete("file");
    return params;
  }, { replace: !file });

  const linkedFolderId = previewItem?.parentId ?? null;
  useEffect(() => {
    if (previewItem && !hasFilters) setCurrentFolderId(linkedFolderId);
  }, [previewItem, linkedFolderId, hasFilters]);

  const fetchData = useCallback(async () => {
    if (!activeWorkspace?.id) {
      setItems([]);
      setLoading(false);
      return;
    }
    setLoadError(false);
    try {
      const { db } = await import("@/lib/db");
      const [foldersRes, filesRes] = await Promise.all([
        db.folders.list(activeWorkspace.id),
        db.files.list(activeWorkspace.id),
      ]);

      const { db: backendDb } = await import("@/lib/backend");
      const { data: { user } } = await backendDb.auth.getUser();

      const userIds = Array.from(new Set([
        ...(foldersRes || []).map((f: any) => f.created_by),
        ...(filesRes || []).map((f: any) => f.uploaded_by),
      ])).filter(Boolean);

      const profilesMap: Record<string, any> = {};
      if (userIds.length > 0) {
        const { data: profiles } = await backendDb.from("profiles").select("id, name, avatar_url").in("id", userIds);
        if (profiles) {
          profiles.forEach((p: any) => { profilesMap[p.id] = p; });
        }
      }

      const folders: FileNode[] = (foldersRes || []).filter(f => f.workspace_id === activeWorkspace.id).map((f: any) => ({
        id: f.id,
        name: f.name,
        type: "folder" as const,
        size: "-",
        sizeBytes: 0,
        date: new Date(f.created_at).toLocaleDateString(),
        rawDate: new Date(f.created_at),
        owner: profilesMap[f.created_by]?.name || (f.created_by === user?.id ? "You" : "Team Member"),
        ownerAvatar: profilesMap[f.created_by]?.avatar_url,
        parentId: f.parent_id ?? null,
      }));

      const files: FileNode[] = (filesRes || []).filter(f => f.workspace_id === activeWorkspace.id).map((f: any) => ({
        id: f.id,
        name: f.name,
        type: "file" as const,
        fileType: f.name.split(".").pop()?.toLowerCase() || "file",
        size: f.size_bytes ? formatBytes(f.size_bytes) : "-",
        sizeBytes: f.size_bytes ?? 0,
        date: new Date(f.created_at).toLocaleDateString(),
        rawDate: new Date(f.created_at),
        owner: profilesMap[f.uploaded_by]?.name || (f.uploaded_by === user?.id ? "You" : "Team Member"),
        ownerAvatar: profilesMap[f.uploaded_by]?.avatar_url,
        storagePath: workspaceFileReference(activeWorkspace.id, f.storage_path, f.file_url),
        parentId: f.folder_id ?? null,
      }));

      setItems([...folders, ...files]);
    } catch (err: any) {
      console.error("Error fetching files:", err);
      setLoadError(true);
    } finally {
      setLoading(false);
    }
  }, [activeWorkspace?.id]);

  useEffect(() => { fetchData(); }, [fetchData]);

  useEffect(() => {
    const handler = () => { if (activeWorkspace) fetchData(); };
    window.addEventListener("onScreenRecordingSaved", handler);
    return () => window.removeEventListener("onScreenRecordingSaved", handler);
  }, [activeWorkspace, fetchData]);

  const uploadFiles = async (fileList: FileList | File[]) => {
    const filesToUpload = Array.from(fileList);
    if (filesToUpload.length === 0 || !activeWorkspace) return;
    setUploading(true);
    try {
      const { db } = await import("@/lib/db");
      const { db: backendDb } = await import("@/lib/backend");
      const { data: { user } } = await backendDb.auth.getUser();

      let succeeded = 0;
      for (const file of filesToUpload) {
        try {
          const path = workspaceFilePath(activeWorkspace.id, uniqueFileName(file.name));
          const { url } = await uploadFile(path, file);
          const fileExt = file.name.split(".").pop()?.toLowerCase() || null;
          const newFile = await db.files.create({
            workspace_id: activeWorkspace.id,
            folder_id: currentFolderId,
            name: file.name,
            file_url: url,
            storage_path: path,
            file_type: fileExt,
            size_bytes: file.size,
            uploaded_by: user?.id ?? null,
          });
          const node: FileNode = {
            id: (newFile as any).id,
            name: (newFile as any).name,
            type: "file",
            fileType: fileExt || "file",
            size: formatBytes(file.size),
            sizeBytes: file.size,
            date: new Date().toLocaleDateString(),
            rawDate: new Date(),
            owner: "You",
            url,
            storagePath: path,
            parentId: currentFolderId,
          };
          setItems((prev) => [node, ...prev]);
          succeeded++;
        } catch (error: any) {
          console.error("File upload error:", error);
          toast.error(`Upload failed for ${file.name}: ${error.message || "Unknown error"}`);
        }
      }
      if (succeeded > 0) {
        toast.success(succeeded === 1 ? "File uploaded successfully" : `${succeeded} files uploaded successfully`);
      }
    } finally {
      setUploading(false);
    }
  };

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!e.target.files?.length) return;
    await uploadFiles(e.target.files);
    if (e.target) e.target.value = "";
  };

  const handleCreateFolder = async () => {
    if (!newFolderName.trim() || !activeWorkspace) return;
    setIsCreatingFolder(true);
    try {
      const { db } = await import("@/lib/db");
      const { db: backendDb } = await import("@/lib/backend");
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
        type: "folder",
        size: "-",
        sizeBytes: 0,
        date: new Date().toLocaleDateString(),
        rawDate: new Date(),
        owner: "You",
        parentId: currentFolderId,
      };
      setItems((prev) => [node, ...prev]);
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
    const { id, type, name } = itemToDelete;
    try {
      const { db } = await import("@/lib/db");
      if (type === "folder") {
        const descendantIds = collectDescendantIds(items, id);
        const result = await db.folders.deleteCascade(id);
        setItems((prev) => prev.filter((f) => !descendantIds.has(f.id)));
        toast.success(`Deleted "${name}" — ${result.files} file(s) and ${result.folders} folder(s) removed`);
      } else {
        await db.files.deleteWithStorage(id);
        setItems((prev) => prev.filter((f) => f.id !== id));
        toast.success("Deleted successfully");
      }
      setItemToDelete(null);
    } catch (error: any) {
      toast.error("Delete failed: " + error.message);
    } finally {
      setIsDeleting(false);
    }
  };

  const handleRename = async () => {
    if (!itemToRename || !newName.trim() || renamePending.current) return;
    renamePending.current = true;
    setRenaming(true);
    try {
      const { db } = await import("@/lib/db");
      if (itemToRename.type === "folder") {
        await db.folders.update(itemToRename.id, { name: newName.trim() });
      } else {
        await db.files.update(itemToRename.id, { name: newName.trim() });
      }
      setItems((prev) => prev.map((i) => (i.id === itemToRename.id ? { ...i, name: newName.trim() } : i)));
      setIsRenameOpen(false);
      setItemToRename(null);
      setNewName("");
      toast.success("Renamed successfully");
    } catch (error: any) {
      toast.error("Rename failed: " + error.message);
    } finally {
      renamePending.current = false;
      setRenaming(false);
    }
  };

  const handleMove = async (itemId: string, targetFolderId: string | null, type: "folder" | "file") => {
    if (targetFolderId !== null) {
      const seen = new Set<string>();
      let current: string | null = targetFolderId;
      while (current !== null) {
        if (current === itemId) { toast.error("Cannot move a folder into itself"); return; }
        const parent = items.find(item => item.id === current && item.type === "folder");
        if (!parent || seen.has(current)) {
          toast.error("This folder’s location isn’t available. Choose another destination.");
          return;
        }
        seen.add(current);
        current = parent.parentId;
      }
    }
    try {
      const { db } = await import("@/lib/db");
      if (type === "folder") {
        await db.folders.update(itemId, { parent_id: targetFolderId });
      } else {
        await db.files.update(itemId, { folder_id: targetFolderId });
      }
      setItems((prev) => prev.map((i) => (i.id === itemId ? { ...i, parentId: targetFolderId } : i)));
      toast.success("Moved successfully");
    } catch (error: any) {
      toast.error("Move failed: " + error.message);
    }
  };

  const handleDownload = async (file: FileNode) => {
    try {
      if (file.storagePath) {
        const blob = await downloadFileBlob(file.storagePath);
        const objectUrl = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = objectUrl;
        a.download = file.name;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
        return;
      }
      const displayUrl = await resolveDisplayUrl(file.url);
      if (!displayUrl) { toast.error("No download available for this file"); return; }
      const a = document.createElement("a");
      a.href = displayUrl;
      a.download = file.name;
      a.target = "_blank";
      a.rel = "noopener noreferrer";
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    } catch (error: any) {
      toast.error("Download failed: " + (error.message || "Unknown error"));
    }
  };

  const copyLink = async (file: FileNode) => {
    try {
      const query = new URLSearchParams({ file: file.id });
      await copyToClipboard(appUrl(`/files?${query}`));
      toast.success("Workspace file link copied", { description: "The recipient must have access to the file’s workspace." });
    } catch {
      toast.error("Couldn’t copy the file link.");
    }
  };

  const folderIndex = useMemo(() => new Map(items.filter(item => item.type === "folder").map(item => [item.id, item])), [items]);
  const folderTrail = (id: string | null) => {
    const trail: FileNode[] = [];
    const seen = new Set<string>();
    for (let current = id; current && !seen.has(current);) {
      seen.add(current);
      const folder = folderIndex.get(current);
      if (!folder) break;
      trail.unshift(folder);
      current = folder.parentId;
    }
    return trail;
  };
  const childCountByFolder = useMemo(() => {
    const counts = new Map<string, number>();
    for (const item of items) if (item.parentId) counts.set(item.parentId, (counts.get(item.parentId) ?? 0) + 1);
    return counts;
  }, [items]);
  const breadcrumbs = folderTrail(currentFolderId);
  const locationLabel = (item: FileNode) =>
    ["All Files", ...folderTrail(item.parentId).map(folder => folder.name)].join(" / ");

  const currentItems = useMemo(() => {
    return items.filter(item =>
      (workspaceSearch || item.parentId === currentFolderId) &&
      (fileKind === "all" || item.type === fileKind) &&
      (!normalizedQuery || item.name.toLowerCase().includes(normalizedQuery))
    ).sort((a, b) => {
      if (!hasFilters && a.type !== b.type) return a.type === "folder" ? -1 : 1;
      let cmp = 0;
      if (sortKey === "name") cmp = a.name.localeCompare(b.name);
      else if (sortKey === "date") cmp = a.rawDate.getTime() - b.rawDate.getTime();
      else if (sortKey === "size") cmp = (a.sizeBytes ?? 0) - (b.sizeBytes ?? 0);
      else if (sortKey === "type") cmp = (a.fileType || "").localeCompare(b.fileType || "");
      return (sortDir === "asc" ? cmp : -cmp) || a.name.localeCompare(b.name);
    });
  }, [items, workspaceSearch, currentFolderId, fileKind, normalizedQuery, hasFilters, sortKey, sortDir]);

  const folders = currentItems.filter((i) => i.type === "folder");
  const files = currentItems.filter((i) => i.type === "file");
  const allFolders = items.filter((i) => i.type === "folder");

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    else { setSortKey(key); setSortDir("asc"); }
  };

  return (
    <div
      className="space-y-6 relative"
      onDragEnter={(e) => {
        if (!e.dataTransfer.types.includes("Files")) return;
        e.preventDefault();
        dragDepthRef.current += 1;
        setIsDragging(true);
      }}
      onDragOver={(e) => { if (e.dataTransfer.types.includes("Files")) e.preventDefault(); }}
      onDragLeave={(e) => {
        if (!dragDepthRef.current) return;
        e.preventDefault();
        dragDepthRef.current -= 1;
        if (dragDepthRef.current <= 0) { dragDepthRef.current = 0; setIsDragging(false); }
      }}
      onDrop={(e) => {
        if (!e.dataTransfer.files?.length && !dragDepthRef.current) return;
        e.preventDefault();
        dragDepthRef.current = 0;
        setIsDragging(false);
        if (e.dataTransfer.files?.length) uploadFiles(e.dataTransfer.files);
      }}
    >
      <AnimatePresence>
        {isDragging && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.15 }}
            className="absolute inset-0 z-40 flex items-center justify-center rounded-xl border-2 border-dashed border-primary bg-primary/10 pointer-events-none"
          >
            <div className="flex flex-col items-center gap-2 text-primary">
              <Upload className="w-8 h-8" />
              <p className="text-sm font-medium">Drop files to upload</p>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-3xl font-bold tracking-tight text-foreground mb-1">Files &amp; Documents</h1>
          <nav aria-label="File folder path" className="flex min-w-0 flex-wrap items-center text-muted-foreground text-sm gap-1">
            <button onClick={() => openFolder(null)} aria-current={currentFolderId === null ? "page" : undefined} className="min-h-8 rounded text-left font-medium transition-colors hover:text-foreground focus-visible:outline focus-visible:outline-ring">
              All Files
            </button>
            {breadcrumbs.map((crumb) => (
              <div key={crumb.id} className="flex min-w-0 items-center gap-1">
                <ChevronRight aria-hidden="true" className="w-3.5 h-3.5 shrink-0" />
                <button onClick={() => openFolder(crumb.id)} aria-current={currentFolderId === crumb.id ? "page" : undefined} className="min-h-8 min-w-0 break-all rounded text-left transition-colors hover:text-foreground focus-visible:outline focus-visible:outline-ring">
                  {crumb.name}
                </button>
              </div>
            ))}
          </nav>
        </div>
        <div className="flex min-w-0 flex-wrap items-center gap-2 sm:justify-end">
          <div className="relative w-full sm:w-56">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <Input
              placeholder="Search files..."
              aria-label="Search files"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full bg-background border-border pl-9 pr-10"
            />
            {searchQuery && (
              <button type="button" aria-label="Clear file search" onClick={() => setSearchQuery("")} className="absolute right-1 top-1/2 grid h-8 w-8 -translate-y-1/2 place-items-center rounded-md text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <Select value={sortKey} onValueChange={(v) => setSortKey(v as SortKey)}>
            <SelectTrigger aria-label="Sort files by" className="w-28 bg-background border-border">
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
          <Button
            type="button"
            variant="outline"
            size="icon"
            aria-label={sortDir === "asc" ? "Change file sort to descending" : "Change file sort to ascending"}
            title={sortDir === "asc" ? "Sort descending" : "Sort ascending"}
            onClick={() => toggleSort(sortKey)}
          >
            <SortAsc aria-hidden="true" className={`h-4 w-4 ${sortDir === "desc" ? "rotate-180" : ""}`} />
          </Button>

          <div className="flex border border-border rounded-md overflow-hidden bg-background">
            <button
              type="button" aria-label="Grid view" aria-pressed={viewMode === "grid"} onClick={() => setViewMode("grid")}
              className={`p-2 ${viewMode === "grid" ? "bg-accent text-accent-foreground" : "text-muted-foreground hover:text-foreground"}`}
            >
              <Grid3X3 className="w-4 h-4" />
            </button>
            <button
              type="button" aria-label="List view" aria-pressed={viewMode === "list"} onClick={() => setViewMode("list")}
              className={`p-2 ${viewMode === "list" ? "bg-accent text-accent-foreground" : "text-muted-foreground hover:text-foreground"}`}
            >
              <List className="w-4 h-4" />
            </button>
          </div>

          <DropdownMenu modal={false}>
            <DropdownMenuTrigger asChild>
              <Button disabled={uploading}>
                {uploading ? <RefreshCw className="w-4 h-4 mr-2 animate-spin" /> : <Plus className="w-4 h-4 mr-2" />}
                {uploading ? "Uploading..." : "New"}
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
              <DropdownMenuItem asChild>
                <Link to="/video-recording"><MonitorUp className="w-4 h-4 mr-2" /> Open screen recorder</Link>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>

          <input ref={fileInputRef} type="file" className="hidden" accept="*/*" onChange={handleUpload} multiple />
        </div>
      </div>

      {!loadError && <div className="flex flex-wrap items-center gap-2 rounded-xl border border-border bg-card px-3 py-2">
        <Select value={fileKind} onValueChange={value => setFileKind(value as FileKind)}>
          <SelectTrigger aria-label="Filter files by item type" className="w-auto gap-2">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Files and folders</SelectItem>
            <SelectItem value="file">Files only</SelectItem>
            <SelectItem value="folder">Folders only</SelectItem>
          </SelectContent>
        </Select>
        {hasFilters && <>
          <Select value={searchScope} onValueChange={value => setSearchScope(value as FileSearchScope)}>
            <SelectTrigger aria-label="File search scope" className="w-auto gap-2">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="workspace">Entire workspace</SelectItem>
              <SelectItem value="folder">This folder</SelectItem>
            </SelectContent>
          </Select>
          <p role="status" className="min-w-0 break-words text-sm text-muted-foreground">
            {currentItems.length} {currentItems.length === 1 ? "result" : "results"}
          </p>
          <Button variant="ghost" size="sm" onClick={clearFilters}>Clear filters</Button>
        </>}
      </div>}

      {loadError ? (
        <Card className="space-y-3 p-5">
          <h2 className="font-semibold">Couldn’t load files</h2>
          <p className="text-sm text-muted-foreground">Your files haven’t changed. Try loading this folder again.</p>
          <Button variant="outline" onClick={() => { setLoading(true); void fetchData(); }}>Retry</Button>
        </Card>
      ) : loading ? (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          {[...Array(8)].map((_, i) => (
            <div key={i} className="h-24 rounded-lg bg-muted/40 animate-pulse" />
          ))}
        </div>
      ) : (
        <>
          {folders.length > 0 && (
            <div>
              {!hasFilters && <h2 className="text-sm font-medium text-muted-foreground mb-3">Folders</h2>}
              <div className={viewMode === "grid"
                ? "grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3"
                : "space-y-1"
              }>
                {folders.map((folder) => (
                  <FolderCard
                    key={folder.id}
                    folder={folder}
                    childCount={childCountByFolder.get(folder.id) ?? 0}
                    viewMode={viewMode}
                    allFolders={allFolders}
                    onOpen={() => openFolder(folder.id)}
                    location={workspaceSearch ? locationLabel(folder) : undefined}
                    onRename={() => { setItemToRename(folder); setNewName(folder.name); setIsRenameOpen(true); }}
                    onDelete={() => setItemToDelete(folder)}
                    onMove={(target) => handleMove(folder.id, target, "folder")}
                  />
                ))}
              </div>
            </div>
          )}

          {files.length > 0 && (
            <div>
              {!hasFilters && <h2 className="text-sm font-medium text-muted-foreground mb-3">Files</h2>}
              {viewMode === "grid" ? (
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3">
                  {files.map((file) => (
                    <FileCard
                      key={file.id}
                      file={file}
                      location={workspaceSearch ? locationLabel(file) : undefined}
                      allFolders={allFolders}
                      onPreview={() => setPreviewItem(file)}
                      onDownload={() => handleDownload(file)}
                      onRename={() => { setItemToRename(file); setNewName(file.name); setIsRenameOpen(true); }}
                      onCopyLink={() => copyLink(file)}
                      onDelete={() => setItemToDelete(file)}
                      onMove={(target) => handleMove(file.id, target, "file")}
                    />
                  ))}
                </div>
              ) : (
                <Card className="overflow-hidden">
                  <div className="hidden grid-cols-12 gap-3 px-4 py-2.5 lg:grid text-xs font-medium text-muted-foreground border-b border-border bg-muted/30">
                    <button className="col-span-4 text-left flex items-center gap-1" onClick={() => toggleSort("name")}>
                      Name {sortKey === "name" && <SortAsc className={`w-3 h-3 ${sortDir === "desc" ? "rotate-180" : ""}`} />}
                    </button>
                    <button className="col-span-2 text-left flex items-center gap-1" onClick={() => toggleSort("size")}>
                      Size {sortKey === "size" && <SortAsc className={`w-3 h-3 ${sortDir === "desc" ? "rotate-180" : ""}`} />}
                    </button>
                    <button className="col-span-2 text-left flex items-center gap-1" onClick={() => toggleSort("date")}>
                      Date {sortKey === "date" && <SortAsc className={`w-3 h-3 ${sortDir === "desc" ? "rotate-180" : ""}`} />}
                    </button>
                    <div className="col-span-3 text-left">Uploaded By</div>
                    <div className="col-span-1 text-right">Actions</div>
                  </div>
                  <div className="divide-y divide-border">
                    {files.map((file) => {
                      const { Icon, color, bg } = getFileIcon(file.fileType);
                      return (
                        <div key={file.id} className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 px-3 py-2.5 items-center lg:grid-cols-12 lg:px-4 hover:bg-muted/30 transition-colors group">
                          <div className="min-w-0 lg:col-span-4">
                            <div className="flex min-w-0 items-center gap-2">
                              <div className={`h-8 w-8 shrink-0 rounded ${bg} flex items-center justify-center`}>
                                <Icon aria-hidden="true" className={`w-4 h-4 ${color}`} />
                              </div>
                              {isPreviewable(file.fileType) ? (
                                <button
                                  type="button"
                                  aria-label={`Preview ${file.name}`}
                                  className="min-h-9 min-w-0 truncate rounded text-left text-sm font-medium text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                                  title={file.name}
                                  onClick={() => setPreviewItem(file)}
                                >
                                  {file.name}
                                </button>
                              ) : (
                                <span className="truncate text-sm font-medium text-foreground" title={file.name}>{file.name}</span>
                              )}
                            </div>
                            {workspaceSearch && <p className="ml-10 truncate text-xs text-muted-foreground" title={locationLabel(file)}>{locationLabel(file)}</p>}
                            <div className="ml-10 flex flex-wrap gap-x-2 gap-y-0.5 text-xs text-muted-foreground lg:hidden">
                              <span>{file.size}</span>
                              <span>{file.date}</span>
                              <span className="max-w-full truncate">{file.owner}</span>
                            </div>
                          </div>
                          <div className="hidden text-sm text-muted-foreground lg:col-span-2 lg:block">{file.size}</div>
                          <div className="hidden text-sm text-muted-foreground lg:col-span-2 lg:block">{file.date}</div>
                          <div className="hidden min-w-0 items-center gap-2 lg:col-span-3 lg:flex">
                            {file.ownerAvatar ? (
                              <img src={file.ownerAvatar} alt="" className="h-5 w-5 shrink-0 rounded-full object-cover" />
                            ) : (
                              <div aria-hidden="true" className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary/10">
                                <span className="text-[10px] font-medium text-primary">{file.owner.charAt(0).toUpperCase()}</span>
                              </div>
                            )}
                            <span className="truncate text-sm text-muted-foreground">{file.owner}</span>
                          </div>
                          <div className="flex justify-end lg:col-span-1">
                            <FileActions
                              file={file}
                              allFolders={allFolders}
                              onPreview={() => setPreviewItem(file)}
                              onDownload={() => handleDownload(file)}
                              onRename={() => { setItemToRename(file); setNewName(file.name); setIsRenameOpen(true); }}
                              onCopyLink={() => copyLink(file)}
                              onDelete={() => setItemToDelete(file)}
                              onMove={(target) => handleMove(file.id, target, "file")}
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

          {currentItems.length === 0 && (
            <div className="flex flex-col items-center justify-center py-20 text-center border-2 border-dashed border-border rounded-xl">
              <div className="w-16 h-16 rounded-full bg-primary/10 flex items-center justify-center mb-4">
                {hasFilters ? <Search className="w-7 h-7 text-primary" /> : <FolderOpen className="w-7 h-7 text-primary" />}
              </div>
              <h3 className="text-lg font-semibold text-foreground mb-1">
                {hasFilters ? "No matching files or folders" : "This folder is empty"}
              </h3>
              <p className="text-sm text-muted-foreground mb-6 max-w-xs">
                {hasFilters ? "Try a different name, item type, or search scope." : "Add a file here or create a folder for related files."}
              </p>
              {!hasFilters && (
                <div className="flex flex-wrap justify-center gap-2">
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

      <Dialog open={isRenameOpen} onOpenChange={open => { if (!renamePending.current) setIsRenameOpen(open); }}>
        <DialogContent>
          <DialogHeader><DialogTitle>Rename</DialogTitle></DialogHeader>
          <div className="py-4">
            <Label htmlFor="file-rename-name">New name</Label>
            <Input
              id="file-rename-name"
              disabled={renaming}
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Enter new name"
              className="mt-2"
              autoFocus
              onKeyDown={(e) => e.key === "Enter" && handleRename()}
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsRenameOpen(false)}>Cancel</Button>
            <Button disabled={renaming || !newName.trim()} onClick={handleRename}>{renaming ? "Saving…" : "Save"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={isCreateFolderOpen} onOpenChange={setIsCreateFolderOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>Create Folder</DialogTitle></DialogHeader>
          <div className="py-4">
            <Label htmlFor="new-folder-name">Folder Name</Label>
            <Input
              value={newFolderName}
              onChange={(e) => setNewFolderName(e.target.value)}
              id="new-folder-name"
              placeholder="e.g. Project Assets"
              className="mt-2"
              autoFocus
              onKeyDown={(e) => e.key === "Enter" && handleCreateFolder()}
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsCreateFolderOpen(false)}>Cancel</Button>
            <Button onClick={handleCreateFolder} disabled={isCreatingFolder || !newFolderName.trim()}>
              {isCreatingFolder ? "Creating..." : "Create Folder"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!itemToDelete} onOpenChange={(open) => !open && setItemToDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete &quot;{itemToDelete?.name}&quot;?</AlertDialogTitle>
            <AlertDialogDescription>
              This action cannot be undone. {itemToDelete?.type === "folder" ? "All contents of this folder will also be deleted." : "The file will be permanently removed."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleDelete}
              disabled={isDeleting}
              className="bg-destructive hover:bg-destructive/90 text-destructive-foreground"
            >
              {isDeleting ? "Deleting..." : "Delete"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {!loading && linkedFileId && !previewItem && (
        <p role="status" className="text-sm text-muted-foreground">This file isn’t available in the current workspace.</p>
      )}
      {!loading && !loadError && linkedFileId && !previewItem && (
        <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
          <p role="status">This file isn’t available in the current workspace.</p>
          <Button size="sm" variant="outline" onClick={() => setPreviewItem(null)}>Clear file link</Button>
        </div>
      )}
      <Dialog open={!!previewItem} onOpenChange={(open) => !open && setPreviewItem(null)}>
        <DialogContent className="max-w-4xl w-full">
          <DialogHeader>
            <DialogTitle className="flex items-center justify-between gap-2 pr-8">
              <span className="truncate">{previewItem?.name}</span>
            </DialogTitle>
          </DialogHeader>
          {previewItem && (
            <FilePreview item={previewItem} onDownload={() => handleDownload(previewItem)} />
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function FilePreview({ item, onDownload }: { item: FileNode; onDownload: () => void }) {
  const displayUrl = useDisplayUrl(item.storagePath ?? item.url);
  const ext = item.fileType || "";
  const isImage = ["jpg", "jpeg", "png", "gif", "webp", "svg", "bmp"].includes(ext);
  const isVideo = ["mp4", "webm"].includes(ext);
  const isPdf = ext === "pdf";

  return (
    <div className="flex items-center justify-center min-h-[300px] max-h-[70vh] overflow-auto">
      {displayUrl && isImage ? (
        <img src={displayUrl} alt={item.name} className="max-w-full max-h-[65vh] object-contain rounded" />
      ) : displayUrl && isVideo ? (
        <video src={displayUrl} controls className="max-w-full max-h-[65vh] rounded" />
      ) : displayUrl && isPdf ? (
        <iframe sandbox="" referrerPolicy="no-referrer" src={displayUrl} className="w-full h-[65vh] rounded border border-border" title={item.name} />
      ) : (
        <div className="text-center">
          <File className="w-16 h-16 text-muted-foreground mx-auto mb-4" />
          <p className="text-muted-foreground">
            {isPreviewable(ext) ? "No preview available for this file." : "Preview not available for this file type."}
          </p>
          {(item.storagePath || item.url) && (
            <Button variant="outline" className="mt-4" onClick={onDownload}>
              <Download className="w-4 h-4 mr-2" /> Download File
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

// ── Folder sub-components ───────────────────────────────────────────────────

interface FolderCardProps {
  folder: FileNode;
  location?: string;
  childCount: number;
  viewMode: ViewMode;
  allFolders: FileNode[];
  onOpen: () => void;
  onRename: () => void;
  onDelete: () => void;
  onMove: (targetId: string | null) => void;
}

function FolderCard({ folder, childCount, location, viewMode, allFolders, onOpen, onRename, onDelete, onMove }: FolderCardProps) {

  if (viewMode === "list") {
    return (
      <div className="flex items-center justify-between px-4 py-3 rounded-lg hover:bg-muted/30 transition-colors group border border-transparent hover:border-border">
        <button type="button" aria-label={`Open folder ${folder.name}`} className="flex items-center gap-3 cursor-pointer flex-1 min-w-0 rounded text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" onClick={onOpen}>
          <Folder className="w-5 h-5 text-primary fill-current opacity-80 shrink-0" />
          <span className="min-w-0">
            <span className="block truncate text-sm font-medium text-foreground">{folder.name}</span>
            {location && <span className="block truncate text-xs text-muted-foreground" title={location}>{location}</span>}
          </span>
          <span className="flex items-center gap-1.5 ml-2 shrink-0">
            {folder.ownerAvatar ? (
              <img src={folder.ownerAvatar} alt={folder.owner} className="w-4 h-4 rounded-full object-cover" title={`Created by ${folder.owner}`} />
            ) : (
              <span className="w-4 h-4 rounded-full bg-primary/10 flex items-center justify-center" title={`Created by ${folder.owner}`}>
                <span className="text-[9px] font-medium text-primary">{folder.owner.charAt(0).toUpperCase()}</span>
              </span>
            )}
            <span className="text-xs text-muted-foreground">{childCount} items</span>
          </span>
        </button>
        <div className="flex items-center gap-2 shrink-0">
          <span className="text-xs text-muted-foreground">{folder.date}</span>
          <FolderActions folder={folder} allFolders={allFolders} onRename={onRename} onDelete={onDelete} onMove={onMove} />
        </div>
      </div>
    );
  }

  return (
    <Card className="p-3 hover:border-primary/40 transition-all group flex items-center justify-between gap-3">
      <button type="button" aria-label={`Open folder ${folder.name}`} className="flex items-center gap-3 flex-1 min-w-0 rounded text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" onClick={onOpen}>
        <span className="w-9 h-9 shrink-0 rounded-lg bg-primary/10 flex items-center justify-center group-hover:scale-110 transition-transform">
          <Folder className="w-5 h-5 text-primary fill-current opacity-80" />
        </span>
        <span className="flex-1 min-w-0">
          <span className="block font-medium text-foreground text-sm truncate">{folder.name}</span>
          {location && <span className="block truncate text-xs text-muted-foreground" title={location}>{location}</span>}
          <span className="flex items-center gap-1.5 mt-0.5">
            {folder.ownerAvatar ? (
              <img src={folder.ownerAvatar} alt={folder.owner} className="w-3.5 h-3.5 rounded-full object-cover shrink-0" title={`Created by ${folder.owner}`} />
            ) : (
              <span className="w-3.5 h-3.5 rounded-full bg-primary/10 flex items-center justify-center shrink-0" title={`Created by ${folder.owner}`}>
                <span className="text-[8px] font-medium text-primary">{folder.owner.charAt(0).toUpperCase()}</span>
              </span>
            )}
            <span className="text-[10px] text-muted-foreground truncate">{childCount} items</span>
          </span>
        </span>
      </button>
      <FolderActions folder={folder} allFolders={allFolders} onRename={onRename} onDelete={onDelete} onMove={onMove} />
    </Card>
  );
}

function FolderActions({ folder, allFolders, onRename, onDelete, onMove }: Omit<FolderCardProps, "childCount" | "viewMode" | "onOpen">) {
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild onClick={(e) => e.stopPropagation()}>
        <Button variant="ghost" size="icon" aria-label={`Actions for ${folder.name}`} className="h-7 w-7 text-muted-foreground hover:text-foreground shrink-0">
          <MoreHorizontal className="w-4 h-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-44">
        <DropdownMenuItem onClick={(e) => { e.stopPropagation(); onRename(); }}>
          <Edit2 className="w-4 h-4 mr-2" /> Rename
        </DropdownMenuItem>
        <DropdownMenuSub>
          <DropdownMenuSubTrigger onClick={(e) => e.stopPropagation()}>
            <MoveRight className="w-4 h-4 mr-2" /> Move to
          </DropdownMenuSubTrigger>
          <DropdownMenuPortal>
            <DropdownMenuSubContent>
              <DropdownMenuItem onClick={() => onMove(null)}>Root Directory</DropdownMenuItem>
              {allFolders.filter((f) => f.id !== folder.id).map((f) => (
                <DropdownMenuItem key={f.id} onClick={() => onMove(f.id)}>{f.name}</DropdownMenuItem>
              ))}
            </DropdownMenuSubContent>
          </DropdownMenuPortal>
        </DropdownMenuSub>
        <DropdownMenuSeparator />
        <DropdownMenuItem className="text-destructive focus:text-destructive" onClick={(e) => { e.stopPropagation(); onDelete(); }}>
          <Trash2 className="w-4 h-4 mr-2" /> Delete
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
