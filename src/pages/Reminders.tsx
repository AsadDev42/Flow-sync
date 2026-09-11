import { useState, useEffect } from "react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { BellRing, Plus, Calendar as CalendarIcon, Clock, Check, MoreVertical, Trash2, Edit, AlertTriangle, ExternalLink, X, Search } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import { supabase } from "@/lib/supabase";
import { toast } from "sonner";
import { copyToClipboard } from "@/lib/utils";

const REMINDERS_SQL = `-- Fix Reminders Schema
CREATE TABLE IF NOT EXISTS public.reminders (
    id UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
    workspace_id UUID REFERENCES public.workspaces(id) ON DELETE CASCADE,
    user_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    description TEXT,
    category TEXT DEFAULT 'Personal',
    due_date DATE,
    due_time TIME,
    priority TEXT DEFAULT 'Medium',
    color TEXT DEFAULT 'bg-blue-500',
    notes TEXT,
    project_id UUID REFERENCES public.projects(id) ON DELETE SET NULL,
    task_id UUID REFERENCES public.tasks(id) ON DELETE SET NULL,
    client_id UUID,
    status TEXT DEFAULT 'Upcoming',
    repeat_type TEXT DEFAULT 'None',
    snoozed_until TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.reminder_schedules (
    id UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
    reminder_id UUID REFERENCES public.reminders(id) ON DELETE CASCADE,
    schedule_type TEXT NOT NULL,
    notify_at TIMESTAMP WITH TIME ZONE,
    is_notified BOOLEAN DEFAULT FALSE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

ALTER TABLE public.reminders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reminder_schedules ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "reminders_select" ON public.reminders;
CREATE POLICY "reminders_select" ON public.reminders FOR SELECT USING (user_id = auth.uid());
DROP POLICY IF EXISTS "reminders_insert" ON public.reminders;
CREATE POLICY "reminders_insert" ON public.reminders FOR INSERT WITH CHECK (user_id = auth.uid());
DROP POLICY IF EXISTS "reminders_update" ON public.reminders;
CREATE POLICY "reminders_update" ON public.reminders FOR UPDATE USING (user_id = auth.uid());
DROP POLICY IF EXISTS "reminders_delete" ON public.reminders;
CREATE POLICY "reminders_delete" ON public.reminders FOR DELETE USING (user_id = auth.uid());

DROP POLICY IF EXISTS "reminder_schedules_select" ON public.reminder_schedules;
CREATE POLICY "reminder_schedules_select" ON public.reminder_schedules FOR SELECT USING (reminder_id IN (SELECT id FROM public.reminders WHERE user_id = auth.uid()));
DROP POLICY IF EXISTS "reminder_schedules_insert" ON public.reminder_schedules;
CREATE POLICY "reminder_schedules_insert" ON public.reminder_schedules FOR INSERT WITH CHECK (reminder_id IN (SELECT id FROM public.reminders WHERE user_id = auth.uid()));
DROP POLICY IF EXISTS "reminder_schedules_update" ON public.reminder_schedules;
CREATE POLICY "reminder_schedules_update" ON public.reminder_schedules FOR UPDATE USING (reminder_id IN (SELECT id FROM public.reminders WHERE user_id = auth.uid()));
DROP POLICY IF EXISTS "reminder_schedules_delete" ON public.reminder_schedules;
CREATE POLICY "reminder_schedules_delete" ON public.reminder_schedules FOR DELETE USING (reminder_id IN (SELECT id FROM public.reminders WHERE user_id = auth.uid()));

NOTIFY pgrst, 'reload schema';
`;

export default function Reminders() {
  const { activeWorkspace, userProfile } = useWorkspace();
  const [reminders, setReminders] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [dbError, setDbError] = useState(false);
  
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState("Personal");
  const [dueDate, setDueDate] = useState("");
  const [dueTime, setDueTime] = useState("");
  const [priority, setPriority] = useState("Medium");
  const [color, setColor] = useState("bg-blue-500");
  const [repeatType, setRepeatType] = useState("None");
  const [schedules, setSchedules] = useState<string[]>(["At exact time"]);
  
  const [searchQuery, setSearchQuery] = useState("");
  const [filterCategory, setFilterCategory] = useState("All");

  useEffect(() => {
    if (activeWorkspace && userProfile?.id) {
      fetchReminders();
    }
  }, [activeWorkspace, userProfile]);

  const fetchReminders = async () => {
    setLoading(true);
    setDbError(false);
    try {
      const { data, error } = await supabase
        .from('reminders')
        .select('*, reminder_schedules(*)')
        .eq('workspace_id', activeWorkspace!.id)
        .eq('user_id', userProfile!.id)
        .order('due_date', { ascending: true });
        
      if (error) throw error;
      setReminders(data || []);
      
      // Request browser notification permission
      if (Notification.permission === 'default') {
        Notification.requestPermission();
      }
    } catch (err: any) {
      console.error(err);
      if (err.code === '42P01' || err.message?.includes('schema cache')) {
        setDbError(true);
      } else {
        toast.error("Failed to load reminders: " + err.message);
      }
    } finally {
      setLoading(false);
    }
  };

  const handleSave = async () => {
    if (!title.trim() || !dueDate) {
      toast.error("Title and Due Date are required");
      return;
    }
    
    try {
      const payload = {
        workspace_id: activeWorkspace!.id,
        user_id: userProfile!.id,
        title,
        description,
        category,
        due_date: dueDate,
        due_time: dueTime || null,
        priority,
        color,
        repeat_type: repeatType,
        status: 'Upcoming'
      };
      
      let newReminderId = editingId;
      
      if (editingId) {
        const { error } = await supabase.from('reminders').update(payload).eq('id', editingId);
        if (error) throw error;
        // Delete old schedules
        await supabase.from('reminder_schedules').delete().eq('reminder_id', editingId);
      } else {
        const { data, error } = await supabase.from('reminders').insert([payload]).select().single();
        if (error) throw error;
        newReminderId = data.id;
      }
      
      // Create schedules
      if (newReminderId && schedules.length > 0) {
        const schedulePayloads = schedules.map(type => {
          let notifyAt = new Date(dueDate + 'T' + (dueTime || '09:00:00'));
          if (type === '1 Hour Before') notifyAt.setHours(notifyAt.getHours() - 1);
          if (type === '1 Day Before') notifyAt.setDate(notifyAt.getDate() - 1);
          if (type === '1 Week Before') notifyAt.setDate(notifyAt.getDate() - 7);
          
          return {
            reminder_id: newReminderId,
            schedule_type: type,
            notify_at: notifyAt.toISOString()
          };
        });
        
        await supabase.from('reminder_schedules').insert(schedulePayloads);
      }
      
      toast.success(editingId ? "Reminder updated" : "Reminder created");
      setIsDialogOpen(false);
      resetForm();
      fetchReminders();
    } catch (err: any) {
      toast.error("Error saving reminder: " + err.message);
    }
  };

  const handleComplete = async (id: string) => {
    try {
      await supabase.from('reminders').update({ status: 'Completed' }).eq('id', id);
      fetchReminders();
      toast.success("Reminder completed");
    } catch (err: any) {
      toast.error("Error: " + err.message);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await supabase.from('reminders').delete().eq('id', id);
      fetchReminders();
      toast.success("Reminder deleted");
    } catch (err: any) {
      toast.error("Error: " + err.message);
    }
  };

  const handleSnooze = async (id: string, hours: number) => {
    try {
      const snoozedUntil = new Date(Date.now() + hours * 3600000).toISOString();
      await supabase.from('reminders').update({ snoozed_until: snoozedUntil, status: 'Snoozed' }).eq('id', id);
      fetchReminders();
      toast.success("Reminder snoozed");
    } catch (err: any) {
      toast.error("Error: " + err.message);
    }
  };

  const handleDuplicate = async (reminder: any) => {
    try {
      const { id, created_at, updated_at, reminder_schedules, ...rest } = reminder;
      const payload = { ...rest, title: `${rest.title} (Copy)` };
      const { data, error } = await supabase.from('reminders').insert([payload]).select().single();
      if (error) throw error;
      toast.success("Reminder duplicated");
      fetchReminders();
    } catch (err: any) {
      toast.error("Error: " + err.message);
    }
  };

  const openEdit = (reminder: any) => {
    setEditingId(reminder.id);
    setTitle(reminder.title);
    setDescription(reminder.description || "");
    setCategory(reminder.category || "Personal");
    setDueDate(reminder.due_date || "");
    setDueTime(reminder.due_time || "");
    setPriority(reminder.priority || "Medium");
    setColor(reminder.color || "bg-blue-500");
    setRepeatType(reminder.repeat_type || "None");
    setSchedules(reminder.reminder_schedules?.map((s: any) => s.schedule_type) || ["At exact time"]);
    setIsDialogOpen(true);
  };

  const resetForm = () => {
    setEditingId(null);
    setTitle("");
    setDescription("");
    setCategory("Personal");
    setDueDate("");
    setDueTime("");
    setPriority("Medium");
    setColor("bg-blue-500");
    setRepeatType("None");
    setSchedules(["At exact time"]);
  };

  const toggleSchedule = (type: string) => {
    if (schedules.includes(type)) {
      setSchedules(schedules.filter(s => s !== type));
    } else {
      setSchedules([...schedules, type]);
    }
  };

  const filteredReminders = reminders.filter(r => {
    const matchesSearch = r.title.toLowerCase().includes(searchQuery.toLowerCase()) || (r.description && r.description.toLowerCase().includes(searchQuery.toLowerCase()));
    const matchesCategory = filterCategory === "All" || r.category === filterCategory;
    return matchesSearch && matchesCategory;
  });

  if (dbError) {
    return (
      <div className="flex flex-col items-center justify-center h-full max-w-2xl mx-auto text-center space-y-6">
        <div className="w-16 h-16 bg-amber-500/10 text-amber-500 rounded-full flex items-center justify-center">
          <AlertTriangle className="w-8 h-8" />
        </div>
        <h2 className="text-2xl font-bold">Database Setup Required</h2>
        <p className="text-muted-foreground">The Reminders module requires new database tables. Please run this SQL in your Supabase SQL Editor.</p>
        <div className="w-full relative text-left">
          <pre className="bg-muted p-4 rounded-xl text-xs overflow-auto max-h-96 text-foreground">{REMINDERS_SQL}</pre>
          <Button variant="outline" size="sm" className="absolute top-2 right-2" onClick={() => { copyToClipboard(REMINDERS_SQL); toast.success("Copied!"); }}>Copy SQL</Button>
        </div>
        <Button onClick={() => window.open("https://app.supabase.com/project/rfprkxtkvlvxxybqibui/sql/new", "_blank")} className="w-full"><ExternalLink className="w-4 h-4 mr-2" /> Open Supabase SQL Editor</Button>
        <Button variant="ghost" onClick={fetchReminders}>I have run the SQL, refresh page</Button>
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-6xl mx-auto h-full flex flex-col">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Reminders</h1>
          <p className="text-muted-foreground mt-1">Never miss an important event, renewal, or follow-up.</p>
        </div>
        <Button onClick={() => { resetForm(); setIsDialogOpen(true); }}>
          <Plus className="w-4 h-4 mr-2" /> New Reminder
        </Button>
      </div>

      <div className="flex flex-col sm:flex-row gap-4 items-center justify-between bg-card p-4 rounded-xl border border-border/50">
        <div className="relative w-full sm:w-96">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <Input placeholder="Search reminders..." className="pl-9" value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} />
        </div>
        <Select value={filterCategory} onValueChange={setFilterCategory}>
          <SelectTrigger className="w-full sm:w-48">
            <SelectValue placeholder="Category" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="All">All Categories</SelectItem>
            <SelectItem value="Personal">Personal</SelectItem>
            <SelectItem value="Subscription">Subscription</SelectItem>
            <SelectItem value="Payment">Payment</SelectItem>
            <SelectItem value="Meeting">Meeting</SelectItem>
            <SelectItem value="Follow-up">Follow-up</SelectItem>
          </SelectContent>
        </Select>
      </div>

      <Tabs defaultValue="upcoming" className="flex-1 flex flex-col">
        <TabsList>
          <TabsTrigger value="upcoming">Upcoming</TabsTrigger>
          <TabsTrigger value="today">Due Today</TabsTrigger>
          <TabsTrigger value="completed">Completed</TabsTrigger>
        </TabsList>
        
        <TabsContent value="upcoming" className="flex-1 mt-4">
          <ScrollArea className="h-[calc(100vh-280px)]">
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 pb-12">
              {filteredReminders.filter(r => r.status !== 'Completed' && new Date(r.due_date) > new Date()).length === 0 ? (
                <div className="col-span-full py-12 text-center text-muted-foreground">No upcoming reminders.</div>
              ) : (
                filteredReminders.filter(r => r.status !== 'Completed' && new Date(r.due_date) > new Date()).map(r => (
                  <ReminderCard key={r.id} reminder={r} onComplete={() => handleComplete(r.id)} onEdit={() => openEdit(r)} onDelete={() => handleDelete(r.id)} onSnooze={(h: number) => handleSnooze(r.id, h)} onDuplicate={() => handleDuplicate(r)} />
                ))
              )}
            </div>
          </ScrollArea>
        </TabsContent>
        
        <TabsContent value="today" className="flex-1 mt-4">
          <ScrollArea className="h-[calc(100vh-280px)]">
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 pb-12">
              {filteredReminders.filter(r => r.status !== 'Completed' && new Date(r.due_date).toDateString() === new Date().toDateString()).length === 0 ? (
                <div className="col-span-full py-12 text-center text-muted-foreground">No reminders due today.</div>
              ) : (
                filteredReminders.filter(r => r.status !== 'Completed' && new Date(r.due_date).toDateString() === new Date().toDateString()).map(r => (
                  <ReminderCard key={r.id} reminder={r} onComplete={() => handleComplete(r.id)} onEdit={() => openEdit(r)} onDelete={() => handleDelete(r.id)} onSnooze={(h: number) => handleSnooze(r.id, h)} onDuplicate={() => handleDuplicate(r)} />
                ))
              )}
            </div>
          </ScrollArea>
        </TabsContent>

        <TabsContent value="completed" className="flex-1 mt-4">
          <ScrollArea className="h-[calc(100vh-280px)]">
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 pb-12">
              {filteredReminders.filter(r => r.status === 'Completed').length === 0 ? (
                <div className="col-span-full py-12 text-center text-muted-foreground">No completed reminders.</div>
              ) : (
                filteredReminders.filter(r => r.status === 'Completed').map(r => (
                  <ReminderCard key={r.id} reminder={r} onComplete={() => handleComplete(r.id)} onEdit={() => openEdit(r)} onDelete={() => handleDelete(r.id)} onSnooze={(h: number) => handleSnooze(r.id, h)} onDuplicate={() => handleDuplicate(r)} />
                ))
              )}
            </div>
          </ScrollArea>
        </TabsContent>
      </Tabs>

      <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle>{editingId ? "Edit Reminder" : "Create Reminder"}</DialogTitle>
          </DialogHeader>
          <div className="grid gap-4 py-4">
            <div className="grid gap-2">
              <Label>Title</Label>
              <Input value={title} onChange={e => setTitle(e.target.value)} placeholder="e.g. Cancel Adobe Subscription" />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="grid gap-2">
                <Label>Due Date</Label>
                <Input type="date" value={dueDate} onChange={e => setDueDate(e.target.value)} />
              </div>
              <div className="grid gap-2">
                <Label>Due Time (Optional)</Label>
                <Input type="time" value={dueTime} onChange={e => setDueTime(e.target.value)} />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="grid gap-2">
                <Label>Category</Label>
                <Select value={category} onValueChange={setCategory}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Personal">Personal</SelectItem>
                    <SelectItem value="Subscription">Subscription</SelectItem>
                    <SelectItem value="Payment">Payment</SelectItem>
                    <SelectItem value="Meeting">Meeting</SelectItem>
                    <SelectItem value="Follow-up">Follow-up</SelectItem>
                    <SelectItem value="Business">Business</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="grid gap-2">
                <Label>Priority</Label>
                <Select value={priority} onValueChange={setPriority}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Low">Low</SelectItem>
                    <SelectItem value="Medium">Medium</SelectItem>
                    <SelectItem value="High">High</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="grid gap-2">
              <Label>When to Notify</Label>
              <div className="flex flex-wrap gap-2">
                {["At exact time", "1 Hour Before", "1 Day Before", "1 Week Before"].map(type => (
                  <Badge 
                    key={type} 
                    variant={schedules.includes(type) ? "default" : "outline"} 
                    className="cursor-pointer"
                    onClick={() => toggleSchedule(type)}
                  >
                    {type}
                  </Badge>
                ))}
              </div>
            </div>
            <div className="grid gap-2">
              <Label>Repeat</Label>
              <Select value={repeatType} onValueChange={setRepeatType}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="None">Notify Once</SelectItem>
                  <SelectItem value="Daily">Repeat Daily</SelectItem>
                  <SelectItem value="Weekly">Repeat Weekly</SelectItem>
                  <SelectItem value="Monthly">Repeat Monthly</SelectItem>
                  <SelectItem value="Yearly">Repeat Yearly</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-2">
              <Label>Description / Notes</Label>
              <Textarea value={description} onChange={e => setDescription(e.target.value)} placeholder="Add any extra details here..." className="h-20" />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsDialogOpen(false)}>Cancel</Button>
            <Button onClick={handleSave}>Save Reminder</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function ReminderCard({ reminder, onComplete, onEdit, onDelete, onSnooze, onDuplicate }: any) {
  return (
    <Card className="p-4 flex flex-col gap-3 glass-panel group relative overflow-hidden">
      <div className={`absolute top-0 left-0 w-1 h-full ${reminder.color}`} />
      <div className="flex items-start justify-between">
        <Badge variant="outline" className="text-[10px] uppercase font-semibold">{reminder.category}</Badge>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon" className="h-6 w-6 -mr-2"><MoreVertical className="w-4 h-4" /></Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onClick={onComplete}><Check className="w-4 h-4 mr-2" /> Mark Complete</DropdownMenuItem>
            <DropdownMenuItem onClick={() => onSnooze(1)}><Clock className="w-4 h-4 mr-2" /> Snooze 1 Hour</DropdownMenuItem>
            <DropdownMenuItem onClick={() => onSnooze(24)}><Clock className="w-4 h-4 mr-2" /> Snooze Tomorrow</DropdownMenuItem>
            <DropdownMenuItem onClick={onEdit}><Edit className="w-4 h-4 mr-2" /> Edit</DropdownMenuItem>
            <DropdownMenuItem onClick={onDuplicate}><Plus className="w-4 h-4 mr-2" /> Duplicate</DropdownMenuItem>
            <DropdownMenuItem onClick={() => {
              if (window.confirm("Delete reminder?")) onDelete();
            }} className="text-destructive"><Trash2 className="w-4 h-4 mr-2" /> Delete</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      <div>
        <h3 className={`font-semibold text-foreground line-clamp-2 ${reminder.status === 'Completed' ? 'line-through text-muted-foreground' : ''}`}>{reminder.title}</h3>
        {reminder.description && <p className="text-sm text-muted-foreground line-clamp-2 mt-1">{reminder.description}</p>}
      </div>
      <div className="mt-auto pt-3 flex items-center justify-between text-xs text-muted-foreground border-t border-border/50">
        <div className="flex items-center gap-1">
          <CalendarIcon className="w-3.5 h-3.5" />
          {new Date(reminder.due_date).toLocaleDateString()}
        </div>
        {reminder.due_time && (
          <div className="flex items-center gap-1">
            <Clock className="w-3.5 h-3.5" />
            {reminder.due_time.substring(0, 5)}
          </div>
        )}
      </div>
    </Card>
  );
}
