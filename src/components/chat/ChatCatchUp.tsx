import { useEffect, useRef, useState } from "react";
import { ArrowRight, Inbox } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { canOpenSavedMessage } from "./openSavedMessage";
import { chatRailAction } from "./chatSidebarStyles";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import { listChatCatchUp, type ChatCatchUpRow } from "@/lib/chatCatchUp";

type Filter = "all" | "channel" | "dm";
const filters: { id: Filter; label: string }[] = [
  { id: "all", label: "All conversations" },
  { id: "channel", label: "Channels" },
  { id: "dm", label: "Direct messages" },
];

export function ChatCatchUp() {
  const { activeWorkspace, userProfile } = useWorkspace();
  if (!activeWorkspace?.id || !userProfile?.id) return null;
  return <CatchUpDialog key={JSON.stringify([activeWorkspace.id, userProfile.id])} workspaceId={activeWorkspace.id} userId={userProfile.id} />;
}

function CatchUpDialog({ workspaceId, userId }: { workspaceId: string; userId: string }) {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [openingId, setOpeningId] = useState<string | null>(null);
  const [openError, setOpenError] = useState("");
  const openingRequest = useRef(0);
  useEffect(() => () => { openingRequest.current++; }, []);
  const [filter, setFilter] = useState<Filter>("all");
  const [rows, setRows] = useState<ChatCatchUpRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [version, refresh] = useState(0);

  useEffect(() => {
    if (!open) return;
    let current = true;
    listChatCatchUp(workspaceId, userId).then((result) => {
      if (current) setRows(result);
    }, () => {
      if (current) setFailed(true);
    }).finally(() => {
      if (current) setLoading(false);
    });
    return () => { current = false; };
  }, [open, workspaceId, userId, version]);

  const load = () => { setLoading(true); setFailed(false); refresh((value) => value + 1); };
  const openUnread = async (row: ChatCatchUpRow) => {
    if (openingId) return;
    const request = ++openingRequest.current;
    setOpenError("");
    setOpeningId(row.id);
    const allowed = await canOpenSavedMessage(workspaceId, userId, row.kind, { conversationId: row.id, messageId: row.firstUnreadId });
    if (openingRequest.current !== request) return;
    setOpeningId(null);
    if (!allowed) {
      setOpenError("That message is no longer available. Refresh to see what’s unread.");
      return;
    }
    setOpen(false);
    navigate(row.href);
  };
  const shown = filter === "all" ? rows : rows.filter((row) => row.kind === filter);

  return (
    <Dialog open={open} onOpenChange={(next) => {
      openingRequest.current++;
      setOpeningId(null);
      setOpenError("");
      if (next) { setFilter("all"); setLoading(true); setFailed(false); }
      setOpen(next);
    }}>
      <DialogTrigger asChild>
        <Button type="button" variant="outline" size="sm" className={chatRailAction} aria-label="Chat Catch-up">
          <Inbox className="size-4 text-muted-foreground" aria-hidden="true" />
          <span>Catch-up</span>
        </Button>
      </DialogTrigger>
      <DialogContent className="flex max-h-[calc(100dvh-2rem)] w-[calc(100vw-1.5rem)] max-w-lg flex-col overflow-hidden">
        <DialogHeader>
          <DialogTitle>Chat Catch-up</DialogTitle>
          <DialogDescription>Open a conversation at your first unread message. Opening it marks the conversation read.</DialogDescription>
        </DialogHeader>
        {openError && <p role="alert" className="text-sm text-destructive">{openError}</p>}
        {loading ? <p className="py-4 text-sm text-muted-foreground" role="status">Checking unread messages…</p>
          : failed ? <div role="alert" className="space-y-2 py-2"><p className="text-sm text-muted-foreground">Couldn’t load unread conversations.</p><Button size="sm" variant="outline" onClick={load}>Try again</Button></div>
          : rows.length === 0 ? <p className="py-4 text-sm text-muted-foreground" role="status">You’re caught up in this workspace.</p>
          : <>
            <div role="group" aria-label="Conversation type" className="flex flex-wrap gap-1">
              {filters.map(({ id, label }) => <Button key={id} type="button" variant={filter === id ? "secondary" : "ghost"} size="sm" className="rounded-full" aria-pressed={filter === id} onClick={() => setFilter(id)}>{label}</Button>)}
            </div>
            {shown.length === 0 ? <p className="py-4 text-sm text-muted-foreground" role="status">No unread {filter === "dm" ? "direct messages" : "channels"}.</p>
              : <ul aria-label="Unread conversations" className="min-h-0 space-y-1 overflow-y-auto">
                {shown.map((row) => <li key={row.id}>
                  <Button type="button" variant="ghost" disabled={openingId !== null}
                    onClick={() => void openUnread(row)}
                    className="h-auto min-h-12 w-full justify-between whitespace-normal rounded-lg border px-3 py-2 text-left">
                      <span className="min-w-0">
                        <span className="block break-words">{row.kind === "channel" ? "#" : ""}{row.label}</span>
                        <span className="block text-xs font-normal text-muted-foreground">{row.unread} unread · <time dateTime={row.latestAt}>{new Date(row.latestAt).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}</time></span>
                      </span>
                      <ArrowRight className="size-4 shrink-0" aria-hidden="true" />
                  </Button>
                </li>)}
              </ul>}
            <Button size="sm" variant="ghost" className="self-start rounded-full" onClick={load}>Refresh</Button>
          </>}
      </DialogContent>
    </Dialog>
  );
}
