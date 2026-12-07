import { appUrl } from "@/lib/appRouting";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { AlertTriangle, BookOpen, Folder, Plus, Search } from "lucide-react";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import { db } from "@/lib/db";
import { copyToClipboard } from "@/lib/utils";
import { DEFAULT_SOP_CATEGORIES } from "@/lib/sopContent";
import { toast } from "sonner";
import { backendMode } from "@/lib/backend";
import { sopReviewStatus } from "@/lib/sopReview";
import type { SopDocument } from "@/lib/database.types";
import SopDocumentCard from "@/components/sops/SopDocumentCard";
import SopEditorDialog, { type SopEditorValues } from "@/components/sops/SopEditorDialog";
import { canEditSops, errMessage } from "@/components/sops/sopUtils";

type SortKey = "recent" | "title" | "oldest";

export default function SOPs() {
  const workspace = useWorkspace();
  return <SopWorkspace key={JSON.stringify([workspace.activeWorkspace?.id, workspace.userProfile?.id, workspace.userRole])} />;
}

function SopWorkspace() {
  const navigate = useNavigate();
  const { activeWorkspace, userProfile, userRole } = useWorkspace();
  const workspaceId = activeWorkspace?.id;
  const myId = userProfile?.id;
  const canEdit = canEditSops(userRole);

  const [documents, setDocuments] = useState<SopDocument[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reviewOnly, setReviewOnly] = useState(false);
  const [createdByMe, setCreatedByMe] = useState(false);
  const [search, setSearch] = useState("");
  const [activeCategory, setActiveCategory] = useState("All Documents");
  const [sort, setSort] = useState<SortKey>("recent");

  const [editorOpen, setEditorOpen] = useState(false);
  const [editingDoc, setEditingDoc] = useState<SopDocument | null>(null);
  const [docToDelete, setDocToDelete] = useState<SopDocument | null>(null);
  const [deleting, setDeleting] = useState(false);

  const fetchDocs = useCallback(async () => {
    if (!workspaceId) { setDocuments([]); setLoading(false); return; }
    setLoading(true);
    setLoadError(null);
    try {
      const data = await db.sops.list(workspaceId);
      setDocuments((data ?? []).filter(doc => doc.workspace_id === workspaceId));
    } catch (err) {
      console.error(err);
      setLoadError(errMessage(err));
      toast.error("Failed to load SOPs: " + errMessage(err));
    } finally {
      setLoading(false);
    }
  }, [workspaceId]);

  useEffect(() => {
    fetchDocs();
  }, [fetchDocs]);

  // Sidebar: defaults ∪ categories actually present, each with a real count.
  const categories = useMemo(() => {
    const counts = new Map<string, number>();
    for (const d of documents) {
      const name = (d.category ?? "").trim();
      if (name) counts.set(name, (counts.get(name) ?? 0) + 1);
    }
    const names = new Set<string>([...DEFAULT_SOP_CATEGORIES, ...counts.keys()]);
    return [...names].map((name) => ({ name, count: counts.get(name) ?? 0 }));
  }, [documents]);

  const existingCategories = useMemo(
    () => [...new Set(documents.map((d) => (d.category ?? "").trim()).filter(Boolean))],
    [documents]
  );

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    const filtered = documents.filter((d) => {
      if (createdByMe && (!myId || d.created_by !== myId)) return false;
      if (reviewOnly && ["not-scheduled", "reviewed"].includes(sopReviewStatus(d))) return false;
      if (activeCategory !== "All Documents" && d.category !== activeCategory) return false;
      if (q && !d.title.toLowerCase().includes(q) && !(d.content ?? "").toLowerCase().includes(q)) return false;
      return true;
    });
    if (sort === "title") return [...filtered].sort((a, b) => a.title.localeCompare(b.title));
    if (sort === "oldest")
      return [...filtered].sort((a, b) => (a.updated_at ?? a.created_at ?? "").localeCompare(b.updated_at ?? b.created_at ?? ""));
    return filtered; // "recent" — the repo already returns newest-updated first.
  }, [documents, search, activeCategory, sort, reviewOnly, createdByMe, myId]);

  const handleShare = async (doc: SopDocument) => {
    if (doc.workspace_id !== workspaceId) return;
    try {
      await copyToClipboard(appUrl(`/sops/${encodeURIComponent(doc.id)}`));
      toast.success("Workspace link copied", { description: "Opening this link still requires access to the document’s workspace." });
    } catch {
      toast.error("Couldn’t copy the workspace link.");
    }
  };

  const openCreate = () => {
    setEditingDoc(null);
    setEditorOpen(true);
  };

  const openEdit = (doc: SopDocument) => {
    setEditingDoc(doc);
    setEditorOpen(true);
  };

  const handleSave = async (values: SopEditorValues) => {
    if (!canEdit || !workspaceId || (editingDoc && editingDoc.workspace_id !== workspaceId)) throw new Error("This document isn’t editable in the current workspace");
    try {
      if (editingDoc) {
        await db.sops.update(editingDoc.id, {
          title: values.title,
          category: values.category,
          content: values.content,
          version_note: values.version_note || undefined,
        }, { workspaceId: editingDoc.workspace_id, version: editingDoc.version ?? 1 });
        toast.success("Document updated");
      } else {
        await db.sops.create({
          workspace_id: workspaceId,
          title: values.title,
          category: values.category,
          content: values.content,
          created_by: myId,
          version_note: values.version_note || undefined,
        });
        toast.success("Document created");
      }
      await fetchDocs();
    } catch (err) {
      toast.error("Could not save the document: " + errMessage(err));
      throw err;
    }
  };

  const handleDelete = async () => {
    if (!canEdit || !docToDelete || docToDelete.workspace_id !== workspaceId) return;
    setDeleting(true);
    try {
      await db.sops.delete(docToDelete.id);
      toast.success("Document deleted");
      setDocToDelete(null);
      await fetchDocs();
    } catch (err) {
      toast.error("Could not delete the document: " + errMessage(err));
    } finally {
      setDeleting(false);
    }
  };

  if (loadError && !loading) {
    return (
      <div className="flex flex-col items-center justify-center h-full max-w-2xl mx-auto text-center space-y-6">
        <div className="w-16 h-16 bg-destructive/10 text-destructive rounded-full flex items-center justify-center">
          <AlertTriangle className="w-8 h-8" />
        </div>
        <h2 className="text-2xl font-bold">Couldn&apos;t load SOPs</h2>
        <p className="text-muted-foreground">
          Something went wrong while loading the knowledge base. Your documents haven&apos;t changed — please try again.
        </p>
        <p className="text-sm text-destructive">{loadError}</p>
        <Button onClick={fetchDocs}>Retry</Button>
      </div>
    );
  }

  return (
    <div className="max-w-6xl mx-auto space-y-6 pb-24">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-foreground">SOPs &amp; Knowledge</h1>
          <p className="text-muted-foreground mt-1">Find the latest instructions for how your team works.</p>
        </div>
        {canEdit && (
          <Button onClick={openCreate}>
            <Plus className="w-4 h-4 mr-2" /> Create Document
          </Button>
        )}
      </div>

      <div className="flex flex-col flex-wrap sm:flex-row items-stretch sm:items-center gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <Input
            aria-label="Search SOPs"
            placeholder="Search titles and contents"
            className="pl-9"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <Select value={sort} onValueChange={(v) => setSort(v as SortKey)}>
          <SelectTrigger aria-label="Sort SOPs" className="w-full sm:w-48">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="recent">Recently updated</SelectItem>
            <SelectItem value="title">Title A–Z</SelectItem>
            <SelectItem value="oldest">Oldest first</SelectItem>
          </SelectContent>
        </Select>
        {myId && documents.length > 0 && <Button variant={createdByMe ? "secondary" : "outline"}
          size="sm" aria-pressed={createdByMe} onClick={() => setCreatedByMe(value => !value)}>Created by me</Button>}
        {backendMode === "local" && documents.length > 0 && <Button variant={reviewOnly ? "secondary" : "outline"}
          size="sm" aria-pressed={reviewOnly} onClick={() => setReviewOnly(value => !value)}>Needs review</Button>}
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-4 md:gap-8">
        <div className="md:hidden">
          <Select value={activeCategory} onValueChange={setActiveCategory}>
            <SelectTrigger aria-label="Filter SOPs by category"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="All Documents">All documents ({documents.length})</SelectItem>
              {categories.map(cat => <SelectItem key={cat.name} value={cat.name}>{cat.name} ({cat.count})</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <div className="hidden space-y-4 md:block">
          <h3 className="font-semibold text-sm uppercase tracking-wider text-muted-foreground">Categories</h3>
          <div className="space-y-1">
            <Button
              variant="ghost"
              className={`w-full justify-between font-medium ${
                activeCategory === "All Documents" ? "bg-primary/10 text-primary" : "text-muted-foreground hover:text-foreground"
              }`}
              aria-pressed={activeCategory === "All Documents"}
              onClick={() => setActiveCategory("All Documents")}
            >
              <span className="flex items-center gap-2">
                <Folder className="w-4 h-4" /> All Documents
              </span>
              <span className="text-xs">{documents.length}</span>
            </Button>
            {categories.map((cat) => (
              <Button
                key={cat.name}
                variant="ghost"
                className={`w-full justify-between font-normal ${
                  activeCategory === cat.name ? "bg-primary/10 text-primary" : "text-muted-foreground hover:text-foreground"
                }`}
                aria-pressed={activeCategory === cat.name}
                onClick={() => setActiveCategory(cat.name)}
              >
                <span className="flex items-center gap-2">
                  <Folder className="w-4 h-4" /> {cat.name}
                </span>
                <span className="text-xs">{cat.count}</span>
              </Button>
            ))}
          </div>
        </div>

        <div className="md:col-span-3 space-y-3">
          {loading ? (
            <>
              {[0, 1, 2].map((i) => (
                <Card key={i} className="p-4 space-y-3">
                  <Skeleton className="h-5 w-56" />
                  <Skeleton className="h-4 w-full" />
                  <Skeleton className="h-3 w-40" />
                </Card>
              ))}
            </>
          ) : documents.length === 0 ? (
            <div className="text-center py-12 text-muted-foreground border border-dashed border-border rounded-xl space-y-3">
              <BookOpen className="w-8 h-8 mx-auto text-muted-foreground" />
              <p>No SOPs in this workspace yet.</p>
              {canEdit && <p className="text-sm">Start with a checklist or a process the team repeats.</p>}
            </div>
          ) : visible.length === 0 ? (
            <div className="text-center py-12 text-muted-foreground border border-dashed border-border rounded-xl">
              <p>No documents match these filters.</p>
              <Button className="mt-3" size="sm" variant="outline" onClick={() => { setSearch(""); setActiveCategory("All Documents"); setReviewOnly(false); setCreatedByMe(false); }}>Clear filters</Button>
            </div>
          ) : (
            visible.map((doc) => (
              <SopDocumentCard
                key={doc.id}
                doc={doc}
                showReview={backendMode === "local"}
                canEdit={canEdit}
                onOpen={(d) => navigate(`/sops/${d.id}`)}
                onEdit={openEdit}
                onShare={handleShare}
                onDelete={setDocToDelete}
              />
            ))
          )}
        </div>
      </div>

      <SopEditorDialog
        open={editorOpen}
        onOpenChange={setEditorOpen}
        doc={editingDoc}
        categories={existingCategories}
        onSave={handleSave}
      />

      <AlertDialog open={!!docToDelete} onOpenChange={(open) => !open && setDocToDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete document</AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to delete &quot;{docToDelete?.title}&quot;? This action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleDelete}
              disabled={deleting}
              className="bg-destructive hover:bg-destructive/90 text-destructive-foreground"
            >
              {deleting ? "Deleting…" : "Delete"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
