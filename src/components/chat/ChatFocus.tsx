import { useEffect, useState } from "react";
import { Bookmark, ChevronRight, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { readLater, sameMessage, updateLater, type ChatKind, type SavedMessage } from "./later";

export function useChatLater(workspaceId: string, userId: string, kind: ChatKind) {
  const [, refresh] = useState(0);
  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key === null || event.key.startsWith("flowsync:chat-later:")) refresh((value) => value + 1);
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);
  const rows = readLater(workspaceId, userId, kind);
  const has = (message: SavedMessage) => rows.some((row) => sameMessage(row, message));
  const toggle = (message: SavedMessage) => {
    const remove = has(message);
    if (!updateLater(workspaceId, userId, kind, message, remove)) {
      toast.error("Couldn’t update Later. Check browser storage or remove an older saved message.");
      return;
    }
    refresh((value) => value + 1);
    if (!remove) toast.success("Saved for later");
  };
  return { rows, has, toggle };
}

export function ChatFocus({
  unreadOnly, onFilter, unread, later, lookup, openMessage,
}: {
  unreadOnly: boolean;
  onFilter: (unread: boolean) => void;
  unread: number;
  later: ReturnType<typeof useChatLater>;
  lookup: (conversationId: string) => string | undefined;
  openMessage: (message: SavedMessage) => Promise<boolean>;
}) {
  const [open, setOpen] = useState(false);
  const [checking, setChecking] = useState(false);
  return (
    <div className="flex flex-wrap items-center gap-1.5 pt-2.5">
      <div role="group" aria-label="Conversation filters" className="inline-flex gap-1">
        <Button variant={unreadOnly ? "ghost" : "secondary"} size="sm" className="h-9 rounded-full px-2.5" aria-pressed={!unreadOnly} onClick={() => onFilter(false)}>All</Button>
        <Button variant={unreadOnly ? "secondary" : "ghost"} size="sm" className="h-9 rounded-full px-2.5" aria-pressed={unreadOnly} onClick={() => onFilter(true)}>Unread{unread > 0 && <span className="tabular-nums">{unread}</span>}</Button>
      </div>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogTrigger asChild><Button variant="outline" size="sm" className="ml-auto h-9 rounded-full px-2.5"><Bookmark aria-hidden="true" className="size-3.5" /> Later{later.rows.length > 0 && <span className="tabular-nums">{later.rows.length}</span>}</Button></DialogTrigger>
        <DialogContent className="flex max-h-[calc(100dvh-2rem)] w-[calc(100vw-1.5rem)] max-w-md flex-col">
          <DialogHeader>
            <DialogTitle>Saved for later</DialogTitle>
            <DialogDescription>Saved on this browser for your account in this workspace. Chat text isn’t stored here.</DialogDescription>
          </DialogHeader>
          <ul className="min-h-0 space-y-1 overflow-y-auto" aria-label="Saved messages">
            {!later.rows.length && <li className="rounded-lg bg-muted/40 px-3 py-4 text-sm text-muted-foreground">Nothing saved yet. Open a message’s action menu and choose Save for later.</li>}
            {later.rows.map((row, index) => {
              const label = lookup(row.conversationId);
              return <li key={JSON.stringify([row.conversationId, row.messageId])} className="flex items-center justify-between gap-2 rounded-lg border border-border/60 p-1">
                {label
                  ? <Button variant="ghost" className="h-11 min-w-0 flex-1 justify-between" aria-label={`Open saved message ${index + 1} in ${label}`} disabled={checking} onClick={async () => {
                    setChecking(true);
                    try { if (await openMessage(row)) setOpen(false); } finally { setChecking(false); }
                  }}><span className="truncate">{label}</span><ChevronRight aria-hidden="true" className="size-4 shrink-0" /></Button>
                  : <span className="px-3 py-2 text-sm text-muted-foreground">Conversation unavailable</span>}
                <Button variant="ghost" size="icon" className="size-10 shrink-0" aria-label={`Remove saved message ${index + 1}`} onClick={() => later.toggle(row)}><Trash2 aria-hidden="true" className="size-4" /></Button>
              </li>;
            })}
          </ul>
        </DialogContent>
      </Dialog>
    </div>
  );
}
