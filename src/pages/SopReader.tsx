import { appUrl } from "@/lib/appRouting";
import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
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
import { AlertTriangle, ArrowLeft, Clock, FileQuestion, Link2, Pencil, Trash2 } from "lucide-react";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import { db } from "@/lib/db";
import { backendMode } from "@/lib/backend";
import SopReviewPanel from "@/components/sops/SopReviewPanel";
import { copyToClipboard } from "@/lib/utils";
import { sopReadingMinutes } from "@/lib/sopContent";
import { toast } from "sonner";
import type { SopDocument } from "@/lib/database.types";
import SopContentView from "@/components/sops/SopContentView";
import SopEditorDialog, { type SopEditorValues } from "@/components/sops/SopEditorDialog";
import { canEditSops, errMessage, formatSopDate, sopCategoryChipClass } from "@/components/sops/sopUtils";

function initials(name?: string | null): string {
  if (!name) return "?";
  return name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join("");
}

export default function SopReader() {
  const { sopId } = useParams();
  const { activeWorkspace, userProfile, userRole } = useWorkspace();
  const workspaceId = activeWorkspace?.id;
  return <ScopedSopReader key={JSON.stringify([workspaceId, userProfile?.id, userRole, sopId])}
    workspaceId={workspaceId} sopId={sopId} userRole={userRole} />;
}

function ScopedSopReader({ workspaceId, sopId, userRole }: {
  workspaceId?: string; sopId?: string; userRole: string;
}) {
  const navigate = useNavigate();
  const { userProfile, teamMembers } = useWorkspace();
  const reviewOwners = teamMembers.filter(member => member.status === "Active");
  const canEdit = canEditSops(userRole);

  const [doc, setDoc] = useState<SopDocument | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [editorOpen, setEditorOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const fetchDoc = useCallback(async () => {
    if (!sopId || !workspaceId) {
      setDoc(null);
      setNotFound(true);
      setLoading(false);
      return;
    }
    setLoading(true);
    setLoadError(null);
    setNotFound(false);
    try {
      const data = await db.sops.getById(sopId, workspaceId);
      if (!data || data.workspace_id !== workspaceId) {
        setDoc(null);
        setNotFound(true);
      } else {
        setDoc(data as SopDocument);
      }
    } catch (err) {
      console.error(err);
      setLoadError(errMessage(err));
      toast.error("Failed to load SOP: " + errMessage(err));
    } finally {
      setLoading(false);
    }
  }, [sopId, workspaceId]);

  useEffect(() => {
    fetchDoc();
  }, [fetchDoc]);

  const handleShare = async () => {
    if (!doc) return;
    try {
      await copyToClipboard(appUrl(`/sops/${encodeURIComponent(doc.id)}`));
      toast.success("Workspace link copied", { description: "Opening this link still requires access to the document’s workspace." });
    } catch {
      toast.error("Couldn’t copy the workspace link.");
    }
  };

  const handleSave = async (values: SopEditorValues) => {
    if (!canEdit || !doc || doc.workspace_id !== workspaceId) throw new Error("This document isn’t editable in the current workspace");
    try {
      await db.sops.update(doc.id, {
        title: values.title,
        category: values.category,
        content: values.content,
        version_note: values.version_note || undefined,
      }, { workspaceId: doc.workspace_id, version: doc.version ?? 1 });
      toast.success("Document updated");
      await fetchDoc();
    } catch (err) {
      toast.error("Could not save the document: " + errMessage(err));
      throw err;
    }
  };

  const handleDelete = async () => {
    if (!canEdit || !doc || doc.workspace_id !== workspaceId) return;
    setDeleting(true);
    try {
      await db.sops.delete(doc.id);
      toast.success("Document deleted");
      navigate("/sops");
    } catch (err) {
      toast.error("Could not delete the document: " + errMessage(err));
      setDeleting(false);
      setDeleteOpen(false);
    }
  };

  if (loading) {
    return (
      <div className="max-w-3xl mx-auto space-y-6">
        <Skeleton className="h-4 w-24" />
        <Skeleton className="h-10 w-2/3" />
        <Skeleton className="h-4 w-1/2" />
        <div className="space-y-3 pt-4">
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-3/4" />
          <Skeleton className="h-4 w-full" />
        </div>
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="flex flex-col items-center justify-center h-full max-w-2xl mx-auto text-center space-y-6">
        <div className="w-16 h-16 bg-destructive/10 text-destructive rounded-full flex items-center justify-center">
          <AlertTriangle className="w-8 h-8" />
        </div>
        <h2 className="text-2xl font-bold">Couldn&apos;t load this SOP</h2>
        <p className="text-muted-foreground">
          Something went wrong while loading the document. It hasn&apos;t changed — please try again.
        </p>
        <p className="text-sm text-destructive">{loadError}</p>
        <Button onClick={fetchDoc}>Retry</Button>
      </div>
    );
  }

  if (notFound || !doc) {
    return (
      <div className="flex flex-col items-center justify-center h-full max-w-2xl mx-auto text-center space-y-6">
        <div className="w-16 h-16 bg-muted text-muted-foreground rounded-full flex items-center justify-center">
          <FileQuestion className="w-8 h-8" />
        </div>
        <h2 className="text-2xl font-bold">SOP not found</h2>
        <p className="text-muted-foreground">This SOP is not available in the current workspace.</p>
        <Button onClick={() => navigate("/sops")}>Back to SOPs</Button>
      </div>
    );
  }

  const minutes = sopReadingMinutes(doc.content);

  return (
    <div className="max-w-3xl mx-auto space-y-6 pb-24">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          to="/sops"
          className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground transition-colors"
        >
          <ArrowLeft className="w-4 h-4" /> SOPs
        </Link>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" onClick={handleShare}>
            <Link2 className="w-4 h-4 mr-2" /> Share
          </Button>
          {canEdit && (
            <>
              <Button size="sm" onClick={() => setEditorOpen(true)}>
                <Pencil className="w-4 h-4 mr-2" /> Edit
              </Button>
              <Button
                variant="ghost"
                size="sm"
                className="text-destructive hover:text-destructive"
                onClick={() => setDeleteOpen(true)}
              >
                <Trash2 className="w-4 h-4 mr-2" /> Delete
              </Button>
            </>
          )}
        </div>
      </div>

      <div className="space-y-3">
        {doc.category && (
          <span
            className={`inline-flex items-center px-2 py-0.5 rounded-full border text-[11px] font-medium ${sopCategoryChipClass(doc.category)}`}
          >
            {doc.category}
          </span>
        )}
        <h1 className="text-4xl font-bold tracking-tight text-foreground">{doc.title}</h1>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm text-muted-foreground">
          <span className="inline-flex items-center gap-2">
            <Avatar className="h-6 w-6">
              <AvatarImage src={doc.profiles?.avatar_url} alt={doc.profiles?.name ?? "Author"} />
              <AvatarFallback className="text-[10px]">{initials(doc.profiles?.name)}</AvatarFallback>
            </Avatar>
            <span className="text-foreground">{doc.profiles?.name ?? "Unknown author"}</span>
          </span>
          <span aria-hidden>·</span>
          <span>Updated {formatSopDate(doc.updated_at ?? doc.created_at)}</span>
          <span aria-hidden>·</span>
          <Badge variant="outline" className="text-[10px] uppercase font-semibold">
            Version {doc.version ?? 1}
          </Badge>
          <span aria-hidden>·</span>
          <span className="inline-flex items-center gap-1">
            <Clock className="w-3.5 h-3.5" /> {minutes} min read
          </span>
        </div>
        {doc.version_note && (
          <p className="text-sm text-muted-foreground">
            Latest change: <span className="text-foreground">{doc.version_note}</span>
          </p>
        )}
      </div>

      {backendMode === "local" && <SopReviewPanel doc={doc} owners={reviewOwners}
        userId={userProfile?.id} canPlan={canEdit} onSaved={setDoc} />}

      <div className="border-t border-border pt-6">
        <SopContentView content={doc.content} />
      </div>

      <SopEditorDialog
        open={editorOpen}
        onOpenChange={setEditorOpen}
        doc={doc}
        categories={doc.category ? [doc.category] : []}
        onSave={handleSave}
      />

      <AlertDialog open={deleteOpen} onOpenChange={setDeleteOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete document</AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to delete &quot;{doc.title}&quot;? This action cannot be undone.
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
