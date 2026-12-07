import { useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { localTaskCommentReplies } from "@/lib/backend/local";
import { taskReplyLimit, type ReplyTarget } from "@/lib/backend/taskCommentReplies";

export function TaskCommentThread({ target }: { target: ReplyTarget }) {
  const [open, setOpen] = useState(false);
  const [thread, setThread] = useState<ReturnType<typeof localTaskCommentReplies.read> | null>(null);
  const [failed, setFailed] = useState(false);
  const [draft, setDraft] = useState("");
  const [mentionPicker, setMentionPicker] = useState(false);
  const input = useRef<HTMLTextAreaElement>(null);
  const toggle = () => {
    setOpen(!open);
    if (open) return;
    try {
      setThread(localTaskCommentReplies.read(target));
      setFailed(false);
    } catch {
      setThread(null);
      setFailed(true);
    }
  };
  const addMention = (name: string) => {
    const start = input.current?.selectionStart ?? draft.length;
    const end = input.current?.selectionEnd ?? start;
    const before = draft.slice(0, start).replace(/(^|[^\p{L}\p{M}\p{N}_@])@[^\s@]*$/u, "$1");
    const insert = `${before && !/\s$/u.test(before) ? " " : ""}@${name} `;
    if (before.length + insert.length + draft.length - end > taskReplyLimit) {
      toast.error("The mention does not fit in this reply.");
      return;
    }
    setDraft(`${before}${insert}${draft.slice(end)}`);
    setMentionPicker(false);
    requestAnimationFrame(() => {
      input.current?.focus();
      input.current?.setSelectionRange(before.length + insert.length, before.length + insert.length);
    });
  };
  function post() {
    if (!draft.trim()) return;
    try {
      const row = localTaskCommentReplies.post(target, draft);
      setThread(prev => prev && { ...prev, replies: [...prev.replies, row] });
      setDraft("");
      setMentionPicker(false);
      toast.success("Reply posted");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not post reply");
    }
  }
  const region = `comment-thread-${target.commentId}`;
  const nameCounts = new Map<string, number>();
  const key = (name: string) => name.normalize("NFC").toLowerCase();
  for (const member of thread?.members ?? []) {
    const alias = key(member.name);
    nameCounts.set(alias, (nameCounts.get(alias) ?? 0) + 1);
  }
  const matches = (thread?.members ?? []).filter(member => nameCounts.get(key(member.name)) === 1)
    .sort((a, b) => a.name.localeCompare(b.name));
  return (
    <div className="mt-1 min-w-0">
      <Button size="sm" variant="ghost" className="h-8 px-2" aria-expanded={open} aria-controls={region} onClick={toggle}>
        {open ? "Hide replies" : thread?.replies.length ? `Replies (${thread.replies.length})` : "Reply"}
      </Button>
      {open && (
        <section id={region} aria-label="Comment thread" className="space-y-2 border-l border-border pl-3 py-1">
          {failed && <p role="status" className="text-xs text-muted-foreground">Replies are not available for this comment.</p>}
          {thread?.replies.map(reply => (
            <article key={reply.id} className="rounded-lg border border-border bg-background p-2">
              <p className="text-xs font-medium break-words">{reply.author_name}</p>
              <p className="whitespace-pre-wrap break-words text-sm">{reply.content}</p>
            </article>
          ))}
          {thread?.canPost && (
            <form onSubmit={(event) => { event.preventDefault(); post(); }} className="space-y-2">
              <Textarea ref={input} value={draft} onChange={event => setDraft(event.target.value)}
                maxLength={taskReplyLimit} aria-label="Write a reply" placeholder="Write a reply…" className="min-h-16 resize-y" />
              <div className="flex flex-wrap items-center gap-1">
                {!!matches.length && <Button type="button" size="sm" variant="outline" aria-expanded={mentionPicker}
                  aria-controls={`${region}-mentions`} onClick={() => setMentionPicker(prev => !prev)}>Mention</Button>}
                <Button size="sm" type="submit" disabled={!draft.trim()}>Post reply</Button>
              </div>
              {mentionPicker && (
                <ul id={`${region}-mentions`} aria-label="Project members" className="max-h-36 overflow-auto rounded-lg border border-border p-1">
                  {matches.map(member => <li key={member.id}><Button className="w-full h-auto justify-start whitespace-normal text-left"
                    type="button" size="sm" variant="ghost" onClick={() => addMention(member.name)}>{member.name}</Button></li>)}
                </ul>
              )}
            </form>
          )}
        </section>
      )}
    </div>
  );
}
