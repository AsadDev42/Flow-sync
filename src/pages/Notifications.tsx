import { useCallback, useEffect, useRef, useState } from "react";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import { db } from "@/lib/backend";
import { db as repoDb } from "@/lib/db";
import { ArrowUpRight, Bell, Check, Circle, Search, Trash2 } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { notificationDestination } from "@/components/notifications/notificationRouting";
import { toast } from "sonner";
import { useNavigate } from "react-router-dom";

const types: Record<string, string> = {
  channel_invite: "Channel invites", mention: "Mentions", message: "Messages",
  task: "Tasks", file: "Files", meeting: "Meetings", reminder: "Reminders",
  team: "Team updates", invite_accepted: "Accepted invites", leave: "Leave", payroll: "Payroll",
};

interface InboxNote {
  id: string;
  workspace_id: string;
  user_id: string;
  title: string;
  content?: string;
  type: string;
  created_at?: string;
  is_read?: boolean;
  link?: string;
}

export default function Notifications() {
  const { activeWorkspace, userProfile } = useWorkspace();
  return <Inbox key={JSON.stringify([activeWorkspace?.id, userProfile?.id])} workspaceId={activeWorkspace?.id} />;
}

function Inbox({ workspaceId }: { workspaceId?: string }) {
  const [notes, setNotes] = useState<InboxNote[]>([]);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("all");
  const [type, setType] = useState("all");
  const [saving, setSaving] = useState(false);
  const [subscriptionUser, setSubscriptionUser] = useState<string>();
  const [pendingDelete, setPendingDelete] = useState<string | null>(null);
  const recipient = useRef<string | undefined>(undefined);
  const request = useRef(0);
  const mounted = useRef(false);
  const writeLock = useRef(false);
  const navigate = useNavigate();

  const load = useCallback(async () => {
    if (!workspaceId) return;
    const id = ++request.current;
    try {
      const { data: { user }, error } = await db.auth.getUser();
      if (!mounted.current || id !== request.current) return;
      if (error || !user) throw new Error("No authenticated inbox");
      const rows = await repoDb.notifications.list(workspaceId, user.id);
      if (!mounted.current || id !== request.current) return;
      recipient.current = user.id;
      setSubscriptionUser(user.id);
      setNotes((Array.isArray(rows) ? rows : []).filter((row): row is InboxNote =>
        row && row.workspace_id === workspaceId && row.user_id === user.id &&
        typeof row.id === "string" && typeof row.title === "string" && typeof row.type === "string"));
      setStatus("ready");
    } catch {
      if (mounted.current && id === request.current) {
        recipient.current = undefined;
        setSubscriptionUser(undefined);
        setNotes([]);
        setStatus("error");
      }
    }
  }, [workspaceId]);

  useEffect(() => {
    mounted.current = true;
    if (!workspaceId) return () => { mounted.current = false; };
    void load();
    const refresh = () => { if (document.visibilityState === "visible") void load(); };
    const onStorage = (event: StorageEvent) => {
      if (event.key === "flowsync_local_db_v1" || event.key === null) refresh();
    };
    window.addEventListener("storage", onStorage);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      mounted.current = false;
      window.removeEventListener("storage", onStorage);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [load, workspaceId]);

  useEffect(() => {
    if (!workspaceId || !subscriptionUser) return;
    const channel = db.channel(`inbox:${workspaceId}:${subscriptionUser}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "notifications", filter: `user_id=eq.${subscriptionUser}` },
        ({ new: newest, old }: { new?: InboxNote; old?: InboxNote }) => {
          if ((newest ?? old)?.workspace_id === workspaceId) void load();
        })
      .subscribe();
    return () => { void db.removeChannel(channel); };
  }, [load, workspaceId, subscriptionUser]);

  async function apply(action: "read" | "unread" | "all" | "delete", note?: InboxNote, destination?: string) {
    const userId = recipient.current;
    if (!workspaceId || !userId || writeLock.current ||
      (note && (note.user_id !== userId || note.workspace_id !== workspaceId))) return;
    writeLock.current = true;
    setSaving(true);
    try {
      const { data: { user }, error } = await db.auth.getUser();
      if (error || user?.id !== userId || !mounted.current) return;
      if (note && (action === "unread" || (action === "read" && !note.is_read))) {
        const isRead = action === "read";
        const updated = await repoDb.notifications.setRead(note.id, workspaceId, userId, isRead);
        if (updated?.is_read !== isRead) throw new Error("Notification no longer available");
      } else if (action === "delete" && note) {
        await repoDb.notifications.delete(note.id, workspaceId, userId);
      } else if (action === "all") {
        await repoDb.notifications.markAllRead(workspaceId, userId);
      }
      if (!mounted.current) return;
      setPendingDelete(null);
      await load();
      if (mounted.current && recipient.current === userId && destination) navigate(destination);
    } catch {
      if (mounted.current) toast.error("Couldn’t update this inbox. Please try again.");
    } finally {
      writeLock.current = false;
      if (mounted.current) setSaving(false);
    }
  }

  const text = search.trim().toLowerCase();
  const unread = notes.filter(note => !note.is_read).length;
  const visible = notes.filter(note => (filter === "all" || (filter === "read" ? note.is_read : !note.is_read)) &&
    (type === "all" || note.type === type) &&
    (!text || note.title.toLowerCase().includes(text) || (typeof note.content === "string" && note.content.toLowerCase().includes(text))));
  const clean = filter === "all" && type === "all" && !text;
  const selectClass = "h-11 min-w-0 w-full rounded-lg border border-input bg-background px-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

  return (
    <section className="mx-auto max-w-4xl space-y-5" aria-labelledby="inbox-title">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 id="inbox-title" className="text-2xl font-bold tracking-tight sm:text-3xl">Notifications</h1>
          <p className="mt-1 text-sm text-muted-foreground" role="status">
            {status === "ready" ? `${unread} unread in this workspace` : "Your workspace inbox."}
          </p>
        </div>
        <Button variant="outline" className="min-h-11" disabled={saving || status !== "ready" || !unread} onClick={() => void apply("all")}>
          <Check className="mr-2 h-4 w-4" aria-hidden /> Mark all as read
        </Button>
      </header>
      {workspaceId && status === "ready" && (
        <div className="flex flex-col gap-2 sm:flex-row">
          <div className="relative min-w-0 flex-1">
            <Search className="absolute left-3 top-3.5 h-4 w-4 text-muted-foreground" aria-hidden />
            <Input type="search" aria-label="Search notifications" placeholder="Search notifications" className="h-11 bg-card pl-9" value={search} onChange={e => setSearch(e.target.value)} />
          </div>
          <div className="grid min-w-0 grid-cols-2 gap-2">
            <select aria-label="Notification status" className={selectClass} value={filter} onChange={e => setFilter(e.target.value)}>
              <option value="all">All statuses</option><option value="unread">Unread</option><option value="read">Read</option>
            </select>
            <select aria-label="Notification type" className={selectClass} value={type} onChange={e => setType(e.target.value)}>
              <option value="all">All types</option>{Object.entries(types).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
            </select>
          </div>
        </div>
      )}
      <div className="overflow-hidden rounded-xl border border-border bg-card shadow-sm">
        {!workspaceId ? (
          <p className="p-8 text-center text-muted-foreground" role="status">Select a workspace to see your notifications.</p>
        ) : status === "loading" ? (
          <p className="p-8 text-center text-muted-foreground" role="status">Loading notifications…</p>
        ) : status === "error" ? (
          <div className="space-y-3 p-8 text-center">
            <p role="alert">Couldn’t load notifications for this workspace.</p>
            <Button variant="outline" onClick={() => { setStatus("loading"); void load(); }}>Try again</Button>
          </div>
        ) : !visible.length ? (
          <div className="space-y-2 p-8 text-center">
            <Bell className="mx-auto h-7 w-7 text-muted-foreground" aria-hidden />
            <h2 className="font-semibold">{clean ? "You’re all caught up" : "No matching notifications"}</h2>
            <p className="text-sm text-muted-foreground">{clean ? "Workspace activity meant for you will appear here." : "Try a different search or clear your filters."}</p>
            {!clean && <Button variant="ghost" onClick={() => { setSearch(""); setType("all"); setFilter("all"); }}>Clear filters</Button>}
          </div>
        ) : (
          <ul className="divide-y divide-border" aria-label="Notifications">
            {visible.map(note => {
              const destination = notificationDestination(note);
              const date = note.created_at ? new Date(note.created_at) : null;
              return (
                <li key={note.id} className={`min-w-0 space-y-2 p-3 sm:p-4 ${note.is_read ? "" : "bg-primary/5"}`}>
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <Badge variant={note.is_read ? "outline" : "secondary"}>{note.is_read ? "Read" : "Unread"}</Badge>
                    <span className="text-xs text-muted-foreground">{Object.prototype.hasOwnProperty.call(types, note.type) ? types[note.type] : "Workspace update"}</span>
                    {date && Number.isFinite(date.getTime()) && <time dateTime={date.toISOString()} className="text-xs text-muted-foreground">{date.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}</time>}
                  </div>
                  <h2 className="break-words text-sm font-semibold">{note.title}</h2>
                  {typeof note.content === "string" && <p className="break-words text-sm text-muted-foreground">{note.content}</p>}
                  <div className="flex flex-wrap items-center gap-1">
                    {pendingDelete === note.id ? <>
                      <span className="text-sm text-muted-foreground">Delete this notification?</span>
                      <Button type="button" variant="ghost" className="min-h-11" disabled={saving} onClick={() => setPendingDelete(null)}>Cancel</Button>
                      <Button type="button" variant="destructive" className="min-h-11" disabled={saving} onClick={() => void apply("delete", note)}>Delete notification</Button>
                    </> : <>
                      {destination && <Button type="button" variant="ghost" className="min-h-11 text-primary" disabled={saving} onClick={() => void apply("read", note, destination)}>
                        Open <span className="sr-only">{note.title}</span><ArrowUpRight className="ml-1 h-4 w-4" aria-hidden />
                      </Button>}
                      <Button type="button" variant="ghost" className="min-h-11" disabled={saving}
                        onClick={() => void apply(note.is_read ? "unread" : "read", note)}
                        aria-label={`Mark ${note.title} as ${note.is_read ? "unread" : "read"}`}>
                        {note.is_read ? <Circle className="mr-1 h-4 w-4" aria-hidden /> : <Check className="mr-1 h-4 w-4" aria-hidden />}
                        {note.is_read ? "Mark unread" : "Mark read"}
                      </Button>
                      <Button type="button" variant="ghost" className="min-h-11 min-w-11" disabled={saving} onClick={() => setPendingDelete(note.id)} aria-label={`Delete ${note.title}`}>
                        <Trash2 className="h-4 w-4 text-destructive" aria-hidden />
                      </Button>
                    </>}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </section>
  );
}
