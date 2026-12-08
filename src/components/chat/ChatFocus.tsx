import { ChatCatchUp } from "./ChatCatchUp";
import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { chatRailAction } from "./chatSidebarStyles";
import { Bookmark, ChevronRight, Hash, MessageSquare, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import {
  readAllLater, sameMessage, savedMessageKey, updateLater,
  type ChatKind, type SavedChatMessage, type SavedMessage,
} from "./later";
import { getSavedMessageLabel } from "./openSavedMessage";

export function useChatLater(workspaceId: string, userId: string, kind: ChatKind) {
  const [version, refresh] = useState(0);
  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key === null || event.key.startsWith("flowsync:chat-later:")) refresh((value) => value + 1);
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);
  // The old per-type storage keys are still canonical; the combined view changes
  // presentation only, so bookmarks from earlier builds stay available.
  const rows = useMemo(() => readAllLater(workspaceId, userId), [workspaceId, userId, version]);
  const has = (message: SavedMessage) => rows.some((row) => row.kind === kind && sameMessage(row, message));
  const setSaved = (message: SavedMessage, source: ChatKind, remove: boolean) => {
    if (!updateLater(workspaceId, userId, source, message, remove)) {
      toast.error("Couldn’t update your saved messages. Check browser storage or remove an older saved message.");
      return;
    }
    refresh((value) => value + 1);
    if (!remove) toast.success("Saved for later");
  };
  return {
    rows, workspaceId, userId, has,
    toggle: (message: SavedMessage) => setSaved(message, kind, has(message)),
    remove: (message: SavedChatMessage) => setSaved(message, message.kind, true),
  };
}

type SavedFilter = "all" | ChatKind;
const filters: { value: SavedFilter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "channel", label: "Channels" },
  { value: "dm", label: "Direct messages" },
];
type Label = Awaited<ReturnType<typeof getSavedMessageLabel>>;
const PAGE_SIZE = 6;
const sentDate = (sentAt: string | null | undefined) => {
  if (!sentAt) return "";
  const time = new Date(sentAt);
  return Number.isNaN(time.getTime()) ? "" : time.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
};

function SavedList({ later, openMessage }: {
  later: ReturnType<typeof useChatLater>;
  openMessage: (message: SavedChatMessage) => Promise<boolean>;
}) {
  const [open, setOpen] = useState(false);
  const [checking, setChecking] = useState(false);
  const [filter, setFilter] = useState<SavedFilter>("all");
  const [page, setPage] = useState(0);
  const [labels, setLabels] = useState<Record<string, Label>>({});
  const { rows, workspaceId, userId } = later;
  const filtered = useMemo(() => filter === "all" ? rows : rows.filter((row) => row.kind === filter), [rows, filter]);
  const lastPage = Math.max(0, Math.ceil(filtered.length / PAGE_SIZE) - 1);
  const visiblePage = Math.min(page, lastPage);
  const shown = useMemo(() => filtered.slice(visiblePage * PAGE_SIZE, (visiblePage + 1) * PAGE_SIZE), [filtered, visiblePage]);
  useEffect(() => {
    if (!open) return;
    let active = true;
    // Read only the current slice, and never read or cache message bodies.
    for (const row of shown) {
      const key = savedMessageKey(row);
      void getSavedMessageLabel(workspaceId, userId, row.kind, row).then((label) => {
        if (active) setLabels((current) => ({ ...current, [key]: label }));
      });
    }
    return () => { active = false; };
  }, [open, shown, workspaceId, userId]);

  return (
    <Dialog open={open} onOpenChange={(next) => {
      setOpen(next);
      if (next) {
        setFilter("all");
        setPage(0);
        setLabels({});
      }
    }}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm" className={chatRailAction} disabled={!userId || !workspaceId}>
          <Bookmark aria-hidden="true" className="size-4 text-muted-foreground" />
          <span>Later</span>
          {rows.length > 0 && <span className="text-xs tabular-nums text-muted-foreground">{rows.length}</span>}
        </Button>
      </DialogTrigger>
      <DialogContent className="flex max-h-[calc(100dvh-2rem)] w-[calc(100vw-1.5rem)] max-w-md flex-col">
        <DialogHeader>
          <DialogTitle>Saved for later</DialogTitle>
          <DialogDescription>Saved channel and direct messages for your account in this workspace. This list stays on this browser.</DialogDescription>
        </DialogHeader>
        {rows.length > 0 && <div className="flex flex-wrap gap-1" role="group" aria-label="Saved message filters">
          {filters.map(({ value, label }) => <Button key={value} size="sm" className="h-9 rounded-full px-2.5" variant={filter === value ? "secondary" : "ghost"} aria-pressed={filter === value} onClick={() => { setFilter(value); setPage(0); }}>{label}</Button>)}
        </div>}
        <ul className="min-h-0 space-y-1 overflow-y-auto" aria-label="Saved messages">
          {!filtered.length && <li className="rounded-lg bg-muted/40 px-3 py-4 text-sm text-muted-foreground">
            {!rows.length ? "Nothing saved yet. Open a message’s action menu and choose Save for later." : filter === "channel" ? "No saved channel messages." : "No saved direct messages."}
          </li>}
          {shown.map((row, index) => {
            const key = savedMessageKey(row);
            const label = labels[key];
            const type = row.kind === "channel" ? "Channel" : "Direct message";
            const number = visiblePage * PAGE_SIZE + index + 1;
            const date = sentDate(label?.sentAt);
            return <li key={key} className="flex items-center justify-between gap-2 rounded-lg border border-border/60 p-1">
              {label
                ? <Button variant="ghost" className="h-auto min-h-11 min-w-0 flex-1 justify-between py-2" aria-label={`Open saved message ${number} in ${label.title}${date ? `, ${date}` : ""}`} disabled={checking} onClick={async () => {
                  setChecking(true);
                  try { if (await openMessage(row)) setOpen(false); } finally { setChecking(false); }
                }}>
                  <span className="min-w-0 text-left">
                    <span className="block truncate">{label.title}</span>
                    <span className="block whitespace-normal text-xs text-muted-foreground">{type}{date && <> · <time dateTime={label.sentAt}>{date}</time></>}</span>
                  </span>
                  <ChevronRight aria-hidden="true" className="size-4 shrink-0" />
                </Button>
                : <span className="px-3 py-2 text-sm text-muted-foreground">{label === null ? "Message unavailable" : "Checking saved message…"}</span>}
              <Button variant="ghost" size="icon" className="size-10 shrink-0" aria-label={`Remove saved message ${number}`} disabled={checking} onClick={() => later.remove(row)}><Trash2 aria-hidden="true" className="size-4" /></Button>
            </li>;
          })}
        </ul>
        {lastPage > 0 && <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-2">
          <Button type="button" size="sm" variant="outline" disabled={visiblePage === 0 || checking} onClick={() => setPage(visiblePage - 1)}>Previous</Button>
          <span className="text-xs text-muted-foreground" aria-live="polite">{visiblePage + 1} of {lastPage + 1}</span>
          <Button type="button" size="sm" variant="outline" disabled={visiblePage === lastPage || checking} onClick={() => setPage(visiblePage + 1)}>Next</Button>
        </div>}
      </DialogContent>
    </Dialog>
  );
}

const chatViews = [
  { to: "/channels", label: "Channels", icon: Hash },
  { to: "/messages", label: "Direct messages", icon: MessageSquare },
] as const;

export function ChatSidebarHeading({ title, to }: { title: string; to: "/channels" | "/messages"; label: string }) {
  const { userRole } = useWorkspace();
  const views = userRole === "Client" ? chatViews.filter(view => view.to === "/messages") : chatViews;
  return (
    <div className="min-w-0 space-y-2">
      <h1 className="min-w-0 max-w-full text-xl font-bold tracking-tight [overflow-wrap:anywhere]">{title}</h1>
      {views.length > 1 && <nav aria-label="Chat views" className="grid min-w-0 grid-cols-2 gap-1 rounded-xl border border-border bg-background/70 p-1">
        {views.map(({ to: route, label, icon: Icon }) => {
          const active = route !== to;
          return (
            <Button key={route} variant={active ? "secondary" : "ghost"} size="sm" asChild
              className="h-auto min-h-9 min-w-0 justify-center gap-1 whitespace-normal rounded-lg px-1 py-1.5 text-center text-xs leading-tight">
              <Link to={route} aria-current={active ? "page" : undefined}>
                <Icon aria-hidden="true" className="size-3.5 shrink-0" />
                <span className="min-w-0 [overflow-wrap:anywhere]">{label}</span>
              </Link>
            </Button>
          );
        })}
      </nav>}
    </div>
  );
}

export function ChatFocus({ unreadOnly, onFilter, unread, later, openMessage }: {
  unreadOnly: boolean;
  onFilter: (unread: boolean) => void;
  unread: number;
  later: ReturnType<typeof useChatLater>;
  openMessage: (message: SavedChatMessage) => Promise<boolean>;
}) {
  return (
    <div className="space-y-2">
      <div role="group" aria-label="Conversation filters" className="grid grid-cols-2 gap-1 rounded-xl border border-border bg-background/70 p-1">
        <Button type="button" variant={unreadOnly ? "ghost" : "secondary"} size="sm" className="h-9 min-w-0 rounded-lg px-2" aria-pressed={!unreadOnly} onClick={() => onFilter(false)}>All</Button>
        <Button type="button" variant={unreadOnly ? "secondary" : "ghost"} size="sm" className="h-9 min-w-0 gap-1.5 rounded-lg px-2" aria-pressed={unreadOnly} onClick={() => onFilter(true)}>
          Unread{unread > 0 && <span className="rounded-full border border-border bg-background px-1.5 text-xs leading-5 tabular-nums">{unread}</span>}
        </Button>
      </div>
      <div role="group" aria-label="Chat tools" className="grid grid-cols-2 gap-2">
        <ChatCatchUp />
        <SavedList key={JSON.stringify([later.workspaceId, later.userId])} later={later} openMessage={openMessage} />
      </div>
    </div>
  );
}
