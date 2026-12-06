import { useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";

type ThreadMessage = { id: string; user: string; time: string };
type Props<T extends ThreadMessage> = {
  channelName: string;
  original: T;
  replies: T[];
  follow?: { selected: boolean; toggle: () => void };
  renderReactions?: (message: T) => ReactNode;
  renderContent: (message: T) => ReactNode;
  onClose: () => void;
  onSend: (text: string) => Promise<boolean>;
};

export function ChannelThreadDrawer<T extends ThreadMessage>({ channelName, original, replies, renderContent, renderReactions, follow, onClose, onSend }: Props<T>) {
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  return (
    <Sheet open onOpenChange={(open) => !open && onClose()}>
      <SheetContent side="right" className="flex h-[100dvh] w-full min-w-0 flex-col gap-0 border-border/60 p-0 motion-reduce:animate-none sm:max-w-md">
        <SheetHeader className="shrink-0 border-b px-4 py-4 pr-12 text-left">
          <SheetTitle>Thread</SheetTitle>
          <SheetDescription className="break-all">Replies in #{channelName}. New replies also appear in the channel.</SheetDescription>
          {follow && <Button variant="outline" size="sm" className="mt-2 h-9 w-fit rounded-full" onClick={follow.toggle}>
            {follow.selected ? "Unfollow thread" : "Follow thread"}
          </Button>}
        </SheetHeader>
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain px-4 py-3">
          <article aria-label="Original message" className="space-y-1 rounded-xl border border-border/60 bg-muted/30 p-3">
            <p className="text-xs font-medium text-muted-foreground">Original message</p>
            <p className="text-sm"><strong>{original.user}</strong> <span className="text-xs text-muted-foreground">{original.time}</span></p>
            {renderContent(original)}
            {renderReactions?.(original)}
          </article>
          <section aria-label="Replies" className="space-y-3">
            <h3 className="text-sm font-semibold">{replies.length ? `${replies.length} ${replies.length === 1 ? "reply" : "replies"}` : "No replies yet"}</h3>
            <ol className="space-y-2">
              {replies.map((reply) => (
                <li key={reply.id} className="space-y-1 rounded-lg border border-border/50 px-3 py-2">
                  <p className="text-sm"><strong>{reply.user}</strong> <span className="text-xs text-muted-foreground">{reply.time}</span></p>
                  {renderContent(reply)}
                  {renderReactions?.(reply)}
                </li>
              ))}
            </ol>
          </section>
        </div>
        <form className="shrink-0 space-y-2 border-t p-3 sm:p-4" onSubmit={async (event) => {
          event.preventDefault();
          const message = draft.trim();
          if (!message || sending) return;
          setSending(true);
          try { if (await onSend(message)) setDraft(""); } finally { setSending(false); }
        }}>
          <label htmlFor="channel-thread-reply" className="text-sm font-medium">Reply</label>
          <textarea id="channel-thread-reply" value={draft} onChange={(event) => setDraft(event.target.value)}
            rows={2} maxLength={4000} disabled={sending}
            className="block w-full resize-y rounded-lg border border-input bg-background px-3 py-2 text-base outline-none focus-visible:ring-2 focus-visible:ring-ring"
            placeholder="Write a reply…" />
          <Button type="submit" className="h-10 rounded-full" disabled={sending || !draft.trim()}>{sending ? "Sending…" : "Send reply"}</Button>
        </form>
      </SheetContent>
    </Sheet>
  );
}
