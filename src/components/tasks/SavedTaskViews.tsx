import { useEffect, useId, useRef, useState } from "react";
import { Bookmark } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { MAX_TASK_VIEW_NAME, MAX_TASK_VIEWS, readTaskViews, taskViewNameError, type SavedTaskView, type TaskViewFilters } from "@/lib/savedTaskViews";

export function SavedTaskViews({ storageKey, current, unavailable, apply }: {
  storageKey: string;
  current: TaskViewFilters;
  unavailable: (view: TaskViewFilters) => string | null;
  apply: (view: SavedTaskView) => void;
}) {
  const labelId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState<SavedTaskView[]>([]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [loadError, setLoadError] = useState("");
  const [error, setError] = useState("");
  useEffect(() => { if (editingId) inputRef.current?.focus(); }, [editingId]);

  const load = () => readTaskViews(localStorage.getItem(storageKey));
  const save = (next: SavedTaskView[]) => {
    localStorage.setItem(storageKey, JSON.stringify(next));
    setRows(next);
  };

  const changeOpen = (next: boolean) => {
    setOpen(next);
    if (!next) return;
    setEditingId(null);
    setDraft("");
    setError("");
    setLoadError("");
    try { setRows(load()); }
    catch { setLoadError("Saved views could not be read in this browser."); }
  };

  const submit = () => {
    setError("");
    try {
      const live = load();
      const problem = taskViewNameError(draft, live, editingId ?? undefined);
      if (problem) { setError(problem); return; }
      const name = draft.trim();
      if (editingId) {
        if (!live.some((row) => row.id === editingId)) {
          setRows(live);
          setError("This saved view was deleted in another tab.");
          return;
        }
        save(live.map((row) => row.id === editingId ? { ...row, name } : row));
      } else {
        const problem = unavailable(current);
        if (problem) { setError(problem); return; }
        save([...live, { ...current, id: crypto.randomUUID(), name }]);
      }
      setEditingId(null);
      setDraft("");
    } catch {
      setError("Could not save the view in this browser.");
    }
  };

  function remove(id: string) {
    setError("");
    try {
      save(load().filter((row) => row.id !== id));
      if (editingId === id) { setEditingId(null); setDraft(""); }
    } catch {
      setError("Could not delete the view in this browser.");
    }
  }

  return <Dialog open={open} onOpenChange={changeOpen}>
    <DialogTrigger asChild>
      <Button variant="outline" size="sm" className="min-h-9 rounded-full">
        <Bookmark aria-hidden="true" className="mr-1.5 h-4 w-4" /> Saved views
      </Button>
    </DialogTrigger>
    <DialogContent className="max-h-[85dvh] w-[calc(100%-1.5rem)] max-w-lg overflow-y-auto rounded-2xl p-4 text-foreground sm:p-6">
      <DialogHeader>
        <DialogTitle>Saved task views</DialogTitle>
        <DialogDescription>Save your layout and filters on this browser. Search text isn’t saved.</DialogDescription>
      </DialogHeader>
      {loadError ? <p role="alert" className="text-sm text-destructive">{loadError}</p> : <>
        {rows.length ? <ul aria-label="Saved views" className="space-y-2">
          {rows.map((row) => <li key={row.id} className="rounded-lg border border-border p-2">
            <p className="break-words px-1 text-sm font-medium">{row.name}</p>
            <div className="flex flex-wrap gap-1">
              <Button variant="outline" size="sm" type="button" aria-label={`Apply ${row.name}`} onClick={() => {
                const problem = unavailable(row);
                if (problem) { setError(problem); return; }
                apply(row);
                setOpen(false);
              }}>Apply</Button>
              <Button variant="ghost" size="sm" type="button" aria-label={`Rename ${row.name}`} onClick={() => {
                setEditingId(row.id); setDraft(row.name); setError("");
              }}>Rename</Button>
              <Button variant="ghost" size="sm" type="button" aria-label={`Delete ${row.name}`} onClick={() => remove(row.id)}>Delete</Button>
            </div>
          </li>)}
        </ul> : <p className="text-sm text-muted-foreground">No saved views yet.</p>}
        {(rows.length < MAX_TASK_VIEWS || editingId) && <form className="space-y-2 border-t pt-3" onSubmit={(event) => { event.preventDefault(); submit(); }}>
          <Label htmlFor={labelId}>{editingId ? "Rename view" : "Name this view"}</Label>
          <Input ref={inputRef} id={labelId} value={draft} onChange={(event) => setDraft(event.target.value)} maxLength={MAX_TASK_VIEW_NAME} />
          <div className="flex flex-wrap gap-2">
            <Button type="submit" size="sm" disabled={!draft.trim()}>{editingId ? "Save name" : "Save current view"}</Button>
            {editingId && <Button type="button" size="sm" variant="ghost" onClick={() => { setEditingId(null); setDraft(""); setError(""); }}>Cancel rename</Button>}
          </div>
        </form>}
        <p role="status" className="text-sm text-destructive">{error}</p>
      </>}
    </DialogContent>
  </Dialog>;
}
