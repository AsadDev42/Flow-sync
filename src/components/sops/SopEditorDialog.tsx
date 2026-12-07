import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { SopDocument } from "@/lib/database.types";
import { DEFAULT_SOP_CATEGORIES } from "@/lib/sopContent";

const NEW_CATEGORY = "__new_category__";

export interface SopEditorValues {
  title: string;
  category: string;
  content: string;
  version_note: string;
}

interface SopEditorDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The document being edited, or null/undefined to create a new one. */
  doc?: SopDocument | null;
  /** Existing custom categories found in the workspace's documents. */
  categories: string[];
  /**
   * Persist the values. The parent owns success/error toasts (the
   * PayProfileDialog/ApplyLeaveDialog split): resolve to close, throw to
   * keep the dialog open with the entered values intact.
   */
  onSave: (values: SopEditorValues) => Promise<void> | void;
}

export default function SopEditorDialog({ open, onOpenChange, doc, categories, onSave }: SopEditorDialogProps) {
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState("");
  const [newCategory, setNewCategory] = useState("");
  const [content, setContent] = useState("");
  const [versionNote, setVersionNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [titleError, setTitleError] = useState<string | null>(null);

  const options = useMemo(() => {
    const seen = new Set<string>();
    const out: string[] = [];
    for (const c of [...DEFAULT_SOP_CATEGORIES, ...categories, doc?.category ?? ""]) {
      const name = (c ?? "").trim();
      if (name && !seen.has(name)) {
        seen.add(name);
        out.push(name);
      }
    }
    return out;
  }, [categories, doc?.category]);

  useEffect(() => {
    if (!open) return;
    setTitle(doc?.title ?? "");
    setCategory(doc?.category ?? "");
    setNewCategory("");
    setContent(doc?.content ?? "");
    setVersionNote("");
    setTitleError(null);
    setSaving(false);
  }, [open, doc]);

  const isNewCategory = category === NEW_CATEGORY;
  const effectiveCategory = (isNewCategory ? newCategory : category).trim();

  const save = async () => {
    if (!title.trim()) {
      setTitleError("A title is required.");
      return;
    }
    setTitleError(null);
    setSaving(true);
    try {
      await onSave({
        title: title.trim(),
        category: effectiveCategory,
        content,
        version_note: versionNote.trim(),
      });
      onOpenChange(false);
    } catch {
      // Parent has already surfaced the error via toast — stay open.
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{doc ? "Edit SOP" : "Create SOP"}</DialogTitle>
          <DialogDescription>
            {doc ? "Saving creates a new version of this document." : "Write a procedure the whole team can follow."}
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-4 py-2">
          <div className="grid gap-2">
            <Label htmlFor="sop-title">Title</Label>
            <Input
              id="sop-title"
              value={title}
              onChange={(e) => {
                setTitle(e.target.value);
                if (titleError && e.target.value.trim()) setTitleError(null);
              }}
              placeholder="e.g. Employee Onboarding Checklist"
              aria-invalid={!!titleError}
            />
            {titleError && <p className="text-sm text-destructive">{titleError}</p>}
          </div>

          <div className="grid gap-2">
            <Label htmlFor="sop-category">Category</Label>
            <Select value={category} onValueChange={setCategory}>
              <SelectTrigger id="sop-category">
                <SelectValue placeholder="Select a category" />
              </SelectTrigger>
              <SelectContent>
                {options.map((c) => (
                  <SelectItem key={c} value={c}>
                    {c}
                  </SelectItem>
                ))}
                <SelectItem value={NEW_CATEGORY}>New category…</SelectItem>
              </SelectContent>
            </Select>
            {isNewCategory && (
              <Input
                value={newCategory}
                onChange={(e) => setNewCategory(e.target.value)}
                placeholder="Name the new category"
                aria-label="New category name"
              />
            )}
          </div>

          <div className="grid gap-2">
            <Label htmlFor="sop-content">Content</Label>
            <Textarea
              id="sop-content"
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder="Start typing your document..."
              className="min-h-[240px]"
            />
            <p className="text-xs text-muted-foreground">
              Use ## for section headings and numbered lines like &quot;1.&quot; for step-by-step procedures.
            </p>
          </div>

          <div className="grid gap-2">
            <Label htmlFor="sop-version-note">Version note</Label>
            <Input
              id="sop-version-note"
              value={versionNote}
              onChange={(e) => setVersionNote(e.target.value)}
              placeholder="What changed in this version? (optional)"
            />
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>
            Cancel
          </Button>
          <Button onClick={save} disabled={saving || !title.trim()}>
            {saving ? "Saving…" : doc ? "Save changes" : "Create document"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
