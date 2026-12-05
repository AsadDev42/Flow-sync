import { useState, useEffect } from "react";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import { db } from "@/lib/backend";
import { db as repoDb } from "@/lib/db";
import { motion, AnimatePresence } from "framer-motion";
import { Bell, Check, Trash2, Search, Filter, MessageSquare, CheckSquare, Folder, Calendar as CalendarIcon, UserPlus, Info } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { ScrollArea } from "@/components/ui/scroll-area";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { toast } from "sonner";
import { useNavigate } from "react-router-dom";

export default function Notifications() {
  const { activeWorkspace } = useWorkspace();
  const [notifications, setNotifications] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("all");
  const [typeFilter, setTypeFilter] = useState("all");
  const navigate = useNavigate();

  useEffect(() => {
    if (!activeWorkspace) return;
    loadNotifications();

    const subscription = db      .channel(`public:notifications:workspace_id=eq.${activeWorkspace.id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'notifications' }, () => {
        loadNotifications();
      })
      .subscribe();

    return () => {
      db.removeChannel(subscription);
    };
  }, [activeWorkspace]);

  const loadNotifications = async () => {
    if (!activeWorkspace) return;
    try {
      const { data: { user } } = await db.auth.getUser();
      if (!user) return;

      const data = await (repoDb as any).notifications.list(activeWorkspace.id, user.id);
      setNotifications(data || []);
    } catch (err: any) {
      console.error("Failed to load notifications", err);
      toast.error(err?.message || "Failed to load notifications");
    } finally {
      setLoading(false);
    }
  };

  // Returns true only when the write actually succeeded — local state is
  // updated after success, never optimistically on a failed write (B33).
  const handleMarkRead = async (id: string): Promise<boolean> => {
    try {
      await (repoDb as any).notifications.markRead(id);
      setNotifications(prev => prev.map(n => n.id === id ? { ...n, is_read: true } : n));
      return true;
    } catch (err: any) {
      console.error(err);
      toast.error(err?.message || "Failed to mark notification as read");
      return false;
    }
  };

  const handleMarkAllRead = async () => {
    if (!activeWorkspace) return;
    try {
      const { data: { user } } = await db.auth.getUser();
      if (!user) return;
      await (repoDb as any).notifications.markAllRead(activeWorkspace.id, user.id);
      setNotifications(prev => prev.map(n => ({ ...n, is_read: true })));
      toast.success("All notifications marked as read");
    } catch (err: any) {
      console.error(err);
      toast.error(err?.message || "Failed to mark all notifications as read");
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await (repoDb as any).notifications.delete(id);
      setNotifications(prev => prev.filter(n => n.id !== id));
      toast.success("Notification deleted");
    } catch (err: any) {
      console.error(err);
      toast.error(err?.message || "Failed to delete notification");
    }
  };

  const handleClick = async (notif: any) => {
    if (!notif.is_read) {
      const ok = await handleMarkRead(notif.id);
      if (!ok) return;
    }
    if (notif.link) {
      navigate(notif.link);
    }
  };

  const getIcon = (type: string) => {
    switch (type) {
      case 'message': return <MessageSquare className="w-5 h-5 text-blue-500" />;
      case 'task': return <CheckSquare className="w-5 h-5 text-green-500" />;
      case 'file': return <Folder className="w-5 h-5 text-yellow-500" />;
      case 'meeting': return <CalendarIcon className="w-5 h-5 text-purple-500" />;
      case 'team': return <UserPlus className="w-5 h-5 text-indigo-500" />;
      default: return <Info className="w-5 h-5 text-muted-foreground" />;
    }
  };

  const filteredNotifications = notifications.filter(n => {
    const matchesSearch = n.title.toLowerCase().includes(search.toLowerCase()) || (n.content && n.content.toLowerCase().includes(search.toLowerCase()));
    const matchesFilter = filter === 'all' ? true : filter === 'unread' ? !n.is_read : n.is_read;
    const matchesType = typeFilter === 'all' ? true : n.type === typeFilter;
    return matchesSearch && matchesFilter && matchesType;
  });

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-foreground mb-1">Notifications</h1>
          <p className="text-muted-foreground">Stay updated on your workspace activity.</p>
        </div>
        <Button variant="outline" onClick={handleMarkAllRead}>
          <Check className="w-4 h-4 mr-2" /> Mark all as read
        </Button>
      </div>

      <div className="flex flex-col sm:flex-row gap-4 mb-6">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
          <Input 
            placeholder="Search notifications..." 
            className="pl-9 bg-card"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <div className="flex gap-2">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" className="bg-card">
                <Filter className="w-4 h-4 mr-2" /> {filter === 'all' ? 'All Status' : filter === 'unread' ? 'Unread' : 'Read'}
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onClick={() => setFilter('all')}>All Status</DropdownMenuItem>
              <DropdownMenuItem onClick={() => setFilter('unread')}>Unread</DropdownMenuItem>
              <DropdownMenuItem onClick={() => setFilter('read')}>Read</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" className="bg-card">
                <Filter className="w-4 h-4 mr-2" /> {typeFilter === 'all' ? 'All Types' : typeFilter}
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onClick={() => setTypeFilter('all')}>All Types</DropdownMenuItem>
              <DropdownMenuItem onClick={() => setTypeFilter('message')}>Messages</DropdownMenuItem>
              <DropdownMenuItem onClick={() => setTypeFilter('task')}>Tasks</DropdownMenuItem>
              <DropdownMenuItem onClick={() => setTypeFilter('meeting')}>Meetings</DropdownMenuItem>
              <DropdownMenuItem onClick={() => setTypeFilter('file')}>Files</DropdownMenuItem>
              <DropdownMenuItem onClick={() => setTypeFilter('team')}>Team</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      <div className="bg-card border border-border shadow-sm rounded-xl overflow-hidden">
        {loading ? (
          <div className="p-8 text-center text-muted-foreground">Loading notifications...</div>
        ) : filteredNotifications.length === 0 ? (
          <div className="p-12 flex flex-col items-center justify-center text-center">
            <div className="w-16 h-16 bg-primary/10 text-primary rounded-full flex items-center justify-center mb-4">
              <Bell className="w-8 h-8" />
            </div>
            <h3 className="text-lg font-semibold text-foreground mb-1">You're all caught up!</h3>
            <p className="text-muted-foreground">No notifications match your current filters.</p>
          </div>
        ) : (
          <div className="divide-y divide-border">
            <AnimatePresence initial={false}>
            {filteredNotifications.map((notif) => (
              <motion.div
                key={notif.id}
                layout
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, height: 0, paddingTop: 0, paddingBottom: 0 }}
                transition={{ type: "spring", stiffness: 320, damping: 28 }}
                className={`p-4 hover:bg-black/5 dark:hover:bg-white/5 transition-colors flex gap-4 cursor-pointer relative group ${!notif.is_read ? 'bg-primary/5' : ''}`}
                onClick={() => handleClick(notif)}
              >
                <div className="mt-1 shrink-0">
                  {getIcon(notif.type)}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <h4 className={`text-sm ${!notif.is_read ? 'font-bold text-foreground' : 'font-medium text-foreground/80'}`}>
                      {notif.title}
                    </h4>
                    <span className="text-xs text-muted-foreground whitespace-nowrap">
                      {new Date(notif.created_at).toLocaleDateString()} {new Date(notif.created_at).toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'})}
                    </span>
                  </div>
                  {notif.content && (
                    <p className={`text-sm ${!notif.is_read ? 'text-foreground/90' : 'text-muted-foreground'} line-clamp-2`}>
                      {notif.content}
                    </p>
                  )}
                </div>
                <div className="shrink-0 flex items-center gap-2 opacity-0 group-hover:opacity-100 transition-opacity">
                  {!notif.is_read && (
                    <Button variant="ghost" size="icon" className="h-8 w-8 text-primary" onClick={(e) => { e.stopPropagation(); handleMarkRead(notif.id); }}>
                      <Check className="h-4 w-4" />
                    </Button>
                  )}
                  <Button variant="ghost" size="icon" className="h-8 w-8 text-destructive" onClick={(e) => { e.stopPropagation(); handleDelete(notif.id); }}>
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
                {!notif.is_read && (
                  <div className="absolute left-0 top-1/2 -translate-y-1/2 w-1 h-8 bg-primary rounded-r-full" />
                )}
              </motion.div>
            ))}
            </AnimatePresence>
          </div>
        )}
      </div>
    </div>
  );
}
