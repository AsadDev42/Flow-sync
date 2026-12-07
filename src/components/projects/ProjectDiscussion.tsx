import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from "react";
import { AtSign, MessageSquare, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { localProjectCommentLength, localProjectDiscussion, type LocalProjectDiscussionTarget } from "@/lib/backend/local";

const batch = 20;
const dateLabel = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });

function mentionAt(value: string, caret: number) {
  const match = /(?:^|[^\p{L}\p{M}\p{N}_@])@([^\r\n@]{0,45})$/u.exec(value.slice(0, caret));
  return match ? { start: caret - match[1].length - 1, query: match[1] } : null;
}

export default function ProjectDiscussion({ workspaceId, projectId, commentId }: LocalProjectDiscussionTarget & { commentId?: string }) {
  const [snapshot, setSnapshot] = useState<ReturnType<typeof localProjectDiscussion.read>>();
  const [draft, setDraft] = useState("");
  const [caret, setCaret] = useState(0);
  const [pick, setPick] = useState(false);
  const [selection, setSelection] = useState(0);
  const [limit, setLimit] = useState(batch);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const editor = useRef<HTMLTextAreaElement>(null);
  const targetRow = useRef<HTMLElement>(null);
  const pendingCaret = useRef<number | null>(null);
  const target = { workspaceId, projectId };

  function load() {
    try {
      setSnapshot(localProjectDiscussion.read(target));
      setError("");
    } catch {
      setSnapshot(undefined);
      setError("Discussion couldn’t be loaded for this project.");
    }
  }
  useEffect(load, [workspaceId, projectId]);
  const allMembers = snapshot?.members ?? [];
  const nameKey = (name: string) => name.normalize("NFC").toLowerCase();
  const pendingMention = pick ? mentionAt(draft, caret) : null;
  const match = pendingMention && !allMembers.some(({ name }) =>
    nameKey(pendingMention.query).startsWith(nameKey(name) + " ")) ? pendingMention : null;
  const namesByText = new Map<string, number>();
  for (const { name } of allMembers) {
    const key = nameKey(name);
    namesByText.set(key, (namesByText.get(key) ?? 0) + 1);
  }
  const matches = match ? allMembers
    .filter(({ name }) => namesByText.get(nameKey(name)) === 1 && nameKey(name).includes(nameKey(match.query.trimStart())))
    .slice(0, 6) : [];
  const targetIndex = commentId && snapshot ? snapshot.comments.findIndex(row => row.id === commentId) : -1;
  const shownLimit = Math.max(limit, targetIndex + 1);
  useEffect(() => {
    if (commentId && targetIndex >= 0) targetRow.current?.focus();
  }, [commentId, targetIndex]);

  // Restore selection in the same commit as the controlled text change. A
  // delayed animation frame can move the cursor after the user starts typing.
  useLayoutEffect(() => {
    const next = pendingCaret.current;
    if (next === null) return;
    pendingCaret.current = null;
    editor.current?.focus();
    editor.current?.setSelectionRange(next, next);
  }, [draft, caret, pick]);

  function moveCaret(next: number) {
    pendingCaret.current = next;
    setCaret(next);
  }
  function select(name: string) {
    if (!match) return;
    const newText = `@${name} `;
    const updated = draft.slice(0, match.start) + newText + draft.slice(caret);
    if (updated.length > localProjectCommentLength) return;
    setDraft(updated);
    moveCaret(match.start + newText.length);
    setPick(false);
  }
  function addMentionButton() {
    if (!editor.current) return;
    const start = editor.current.selectionStart;
    const end = editor.current.selectionEnd;
    const prefix = start > 0 && /[\p{L}\p{M}\p{N}_@]$/u.test(draft.slice(0, start)) ? " @" : "@";
    const updated = draft.slice(0, start) + prefix + draft.slice(end);
    if (updated.length > localProjectCommentLength) return;
    setDraft(updated);
    moveCaret(start + prefix.length);
    setSelection(0);
    setPick(true);
  }
  function submit(event: FormEvent) {
    event.preventDefault();
    if (!snapshot?.canPost || !draft.trim()) return;
    try {
      const entry = localProjectDiscussion.post(target, draft);
      setSnapshot(existing => existing && ({ ...existing, comments: [entry, ...existing.comments] }));
      setError("");
      setDraft("");
      setCaret(0);
      setPick(false);
      setNotice("Comment posted.");
      editor.current?.focus();
    } catch (err) {
      setNotice("");
      setError(err instanceof DOMException && err.name === "QuotaExceededError"
        ? "Browser storage is full. Your draft is still here."
        : err instanceof Error ? err.message : "Comment couldn’t be saved. Try again.");
    }
  }

  return (
    <Card className="min-w-0 space-y-4 p-4 sm:p-6">
      <header className="space-y-1">
        <h2 className="flex items-center gap-2 text-base font-semibold"><MessageSquare className="h-4 w-4 text-primary" aria-hidden /> Project discussion</h2>
        <p className="text-sm text-muted-foreground">Share project updates with your team. Comments and mention alerts stay in this demo browser.</p>
      </header>
      {snapshot?.canPost && (
        <form className="space-y-2" onSubmit={submit}>
          <label className="text-sm font-medium" htmlFor="project-comment-text">Write a project comment</label>
          <Textarea id="project-comment-text" ref={editor} value={draft} maxLength={localProjectCommentLength} rows={3}
            placeholder="Share an update or type @ to mention a project member"
            onChange={event => { setDraft(event.target.value); setCaret(event.target.selectionStart); setSelection(0); setPick(true); setNotice(""); }}
            onClick={event => { setCaret(event.currentTarget.selectionStart); setSelection(0); setPick(true); }}
            onKeyUp={event => { if (!["ArrowUp", "ArrowDown", "Escape", "Enter"].includes(event.key)) setCaret(event.currentTarget.selectionStart); }}
            onKeyDown={event => {
              if (event.key === "Escape") { setPick(false); return; }
              if (matches.length && (event.key === "ArrowDown" || event.key === "ArrowUp")) {
                event.preventDefault();
                setSelection(index => (index + (event.key === "ArrowDown" ? 1 : -1) + matches.length) % matches.length);
              } else if (event.key === "Enter" && matches[selection] && !event.shiftKey) {
                event.preventDefault();
                select(matches[selection].name);
              }
            }} />
          <p aria-live="polite" className="sr-only">{match && (matches.length
            ? `${matches.length} mention suggestions. ${matches[selection]?.name ?? "Use Tab to choose"}.`
            : "No matching project members.")}</p>
          {match && (
            <div role="group" aria-label="Project mention suggestions" className="space-y-1 rounded-md border bg-background p-2">
              <p className="px-2 text-xs text-muted-foreground">{matches.length ? "Mention a project member" : "No matching project members"}</p>
              {matches.map((person, index) => (
                <Button type="button" key={person.id} variant="ghost" size="sm" className={`w-full justify-start ${index === selection ? "bg-muted" : ""}`}
                  onClick={() => select(person.name)}>{person.name}</Button>
              ))}
            </div>
          )}
          <div className="flex flex-wrap justify-between gap-2">
            <Button type="button" variant="outline" size="sm" disabled={!allMembers.length} onClick={addMentionButton}><AtSign aria-hidden /> Mention</Button>
            <Button type="submit" size="sm" disabled={!draft.trim()}><Send aria-hidden /> Post comment</Button>
          </div>
        </form>
      )}
      {snapshot && !snapshot.canPost && <p className="text-sm text-muted-foreground">Archived projects are read-only.</p>}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {!snapshot && error && <Button variant="outline" onClick={load}>Retry</Button>}
      <p role="status" className="sr-only">{notice}</p>
      {snapshot && commentId && targetIndex < 0 && <p className="text-sm text-muted-foreground">This comment is no longer available.</p>}
      {snapshot?.comments.length === 0 && <p className="border-t pt-4 text-sm text-muted-foreground">No project comments yet.</p>}
      {snapshot && snapshot.comments.length > 0 && (
        <div className="divide-y border-t">
          {snapshot.comments.slice(0, shownLimit).map(comment => (
            <article key={comment.id} aria-label={`Comment from ${comment.author_name}`}
              ref={comment.id === commentId ? targetRow : undefined} tabIndex={comment.id === commentId ? -1 : undefined}
              className="space-y-1 px-2 py-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
              <header className="flex flex-wrap items-baseline justify-between gap-1">
                <p className="text-sm font-semibold">{comment.author_name}</p>
                <time dateTime={comment.created_at} className="text-xs text-muted-foreground">{dateLabel.format(new Date(comment.created_at))}</time>
              </header>
              <p className="whitespace-pre-wrap break-words text-sm">{comment.body}</p>
            </article>
          ))}
        </div>
      )}
      {snapshot && shownLimit < snapshot.comments.length && <Button variant="outline" size="sm" onClick={() => setLimit(shownLimit + batch)}>Show older comments</Button>}
    </Card>
  );
}
