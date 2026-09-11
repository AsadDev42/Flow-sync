import { useState, useEffect } from "react";
import { Sheet, SheetContent } from "@/components/ui/sheet";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger, DropdownMenuSeparator } from "@/components/ui/dropdown-menu";
import { CheckSquare, MoreHorizontal, Copy, Archive, Trash, AlertCircle, Sparkles, FileText, Pencil, Paperclip, MessageSquare } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/lib/supabase";
import { db } from "@/lib/db";

interface TaskDetailSheetProps {
  task: any | null;
  onClose: () => void;
  onUpdate: (updatedTask: any) => void;
  onDelete: (task: any) => void;
  onDuplicate: (task: any) => void;
  onArchive: (task: any) => void;
  workspaceMembers: any[];
  activeWorkspace: any;
  userProfile: any;
}

export function TaskDetailSheet({
  task,
  onClose,
  onUpdate,
  onDelete,
  onDuplicate,
  onArchive,
  workspaceMembers,
  activeWorkspace,
  userProfile
}: TaskDetailSheetProps) {
  const [subtasks, setSubtasks] = useState<any[]>([]);
  const [comments, setComments] = useState<any[]>([]);
  const [activities, setActivities] = useState<any[]>([]);
  const [attachments, setAttachments] = useState<any[]>([]);
  const [newSubtask, setNewSubtask] = useState("");
  const [newComment, setNewComment] = useState("");
  const [uploadingAttachment, setUploadingAttachment] = useState(false);

  useEffect(() => {
    if (task?.id) {
      const fetchTaskDetails = async () => {
        const [subRes, comRes, attRes, actRes] = await Promise.all([
          supabase.from('subtasks').select('*').eq('task_id', task.id).order('created_at'),
          supabase.from('task_comments').select('*, profiles(name, avatar_url)').eq('task_id', task.id).order('created_at'),
          supabase.from('task_attachments').select('*').eq('task_id', task.id).order('created_at'),
          supabase.from('activity_logs').select('*, profiles(name, avatar_url)').eq('entity_id', task.id).order('created_at')
        ]);
        if (subRes.data) setSubtasks(subRes.data);
        if (comRes.data) setComments(comRes.data);
        if (attRes.data) setAttachments(attRes.data);
        if (actRes.data) setActivities(actRes.data);
      };
      fetchTaskDetails();
    }
  }, [task?.id]);

  if (!task) return null;

  const handleMarkComplete = async () => {
    const newStatus = task.status === "Completed" ? "To Do" : "Completed";
    try {
      await db.tasks.update(task.id.toString(), { status: newStatus });
      onUpdate({ ...task, status: newStatus });
      toast(`Task marked as ${newStatus}`);
    } catch (err) {
      toast.error("Failed to update task status");
    }
  };

  const handleAddSubtask = async (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' && newSubtask.trim()) {
      try {
        const { data, error } = await supabase.from('subtasks').insert({
          task_id: task.id,
          title: newSubtask.trim()
        }).select().single();
        if (error) throw error;
        setSubtasks([...subtasks, data]);
        setNewSubtask("");
        if (activeWorkspace?.id) {
          db.activity.log(activeWorkspace.id, `Added subtask: ${data.title}`, 'task', task.id, {});
        }
      } catch (err) {
        toast.error("Failed to add subtask");
      }
    }
  };

  const handleToggleSubtask = async (id: string, completed: boolean) => {
    try {
      await supabase.from('subtasks').update({ completed }).eq('id', id);
      setSubtasks(subtasks.map(s => s.id === id ? { ...s, completed } : s));
      if (activeWorkspace?.id) {
        const st = subtasks.find(s => s.id === id);
        if (st) db.activity.log(activeWorkspace.id, `Marked subtask "${st.title}" as ${completed ? 'completed' : 'incomplete'}`, 'task', task.id, {});
      }
    } catch (err) {
      toast.error("Failed to update subtask");
    }
  };

  const handleDeleteSubtask = async (id: string) => {
    try {
      await supabase.from('subtasks').delete().eq('id', id);
      setSubtasks(subtasks.filter(s => s.id !== id));
      toast.success("Subtask deleted");
    } catch (err) {
      toast.error("Failed to delete subtask");
    }
  };

  const handleAddComment = async () => {
    if (!newComment.trim()) return;
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;
      
      const { data, error } = await supabase.from('task_comments').insert({
        task_id: task.id,
        user_id: user.id,
        content: newComment.trim()
      }).select('*, profiles(name, avatar_url)').single();
      
      if (error) throw error;
      setComments([...comments, data]);
      setNewComment("");
    } catch (err) {
      toast.error("Failed to add comment");
    }
  };

  const handleDeleteComment = async (id: string) => {
    try {
      await supabase.from('task_comments').delete().eq('id', id);
      setComments(comments.filter(c => c.id !== id));
      toast.success("Comment deleted");
    } catch (err) {
      toast.error("Failed to delete comment");
    }
  };

  const handleUploadAttachment = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !task) return;
    
    setUploadingAttachment(true);
    try {
      const { uploadFile } = await import('@/lib/storage');
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error("Not authenticated");

      const path = `tasks/${task.id}/${Date.now()}_${file.name}`;
      const url = await uploadFile(path, file);

      const { data, error } = await supabase.from('task_attachments').insert({
        task_id: task.id,
        user_id: user.id,
        file_name: file.name,
        file_url: url
      }).select().single();

      if (error) throw error;
      setAttachments([...attachments, data]);
      toast.success("Attachment uploaded");
    } catch (err: any) {
      toast.error(err.message || "Failed to upload attachment");
    } finally {
      setUploadingAttachment(false);
      if (e.target) e.target.value = '';
    }
  };

  const handleDeleteAttachment = async (id: string, url: string) => {
    try {
      const { deleteFile } = await import('@/lib/storage');
      try {
        const path = url.split('/files/')[1];
        if (path) await deleteFile(path);
      } catch (e) {
        console.warn("Storage deletion failed, proceeding with DB deletion", e);
      }

      await supabase.from('task_attachments').delete().eq('id', id);
      setAttachments(attachments.filter(a => a.id !== id));
      toast.success("Attachment deleted");
    } catch (err) {
      toast.error("Failed to delete attachment");
    }
  };

  return (
    <Sheet open={!!task} onOpenChange={(open) => !open && onClose()}>
      <SheetContent className="w-full sm:max-w-4xl border-l border-border bg-background p-0 overflow-y-auto">
        <div className="flex flex-col h-full md:flex-row">
          <div className="flex-1 flex flex-col border-r border-border/50">
            <div className="p-6 border-b border-border/50">
              <div className="flex items-center justify-between mb-4">
                <Badge variant="outline" className="bg-background/50 border-border/50 text-muted-foreground">
                  {task.projects?.name || task.project_name || 'No Project'}
                </Badge>
                <div className="flex items-center gap-2">
                  <Button variant="ghost" size="icon" className="h-8 w-8" onClick={handleMarkComplete}>
                    <CheckSquare className={`w-4 h-4 ${task.status === 'Completed' ? 'text-accent' : 'text-muted-foreground'}`} />
                  </Button>
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button variant="ghost" size="icon" className="h-8 w-8">
                        <MoreHorizontal className="w-4 h-4 text-muted-foreground" />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" className="glass">
                      <DropdownMenuItem onClick={() => onDuplicate(task)}><Copy className="w-4 h-4 mr-2" /> Duplicate</DropdownMenuItem>
                      <DropdownMenuItem onClick={() => onArchive(task)}><Archive className="w-4 h-4 mr-2" /> Archive</DropdownMenuItem>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem className="text-red-500" onClick={() => onDelete(task)}><Trash className="w-4 h-4 mr-2" /> Delete</DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>
              </div>
              
              <input 
                type="text" 
                value={task.title} 
                onChange={async (e) => {
                  const newTitle = e.target.value;
                  onUpdate({...task, title: newTitle});
                  await db.tasks.update(task.id.toString(), { title: newTitle });
                  if (activeWorkspace?.id) db.activity.log(activeWorkspace.id, 'Updated title', 'task', task.id, { new_title: newTitle });
                }}
                className="w-full bg-transparent text-2xl font-bold text-foreground border-none outline-none focus:ring-0 p-0 mb-4"
              />

              <div className="grid grid-cols-2 gap-4 text-sm">
                <div className="space-y-1">
                  <span className="text-muted-foreground text-xs font-medium">Status</span>
                  <select 
                    className="w-full bg-background/50 border border-border/50 rounded-md h-8 px-2 text-foreground focus:outline-none focus:border-primary"
                    value={task.status}
                    onChange={async (e) => {
                      const newStatus = e.target.value;
                      onUpdate({...task, status: newStatus});
                      await db.tasks.update(task.id.toString(), { status: newStatus });
                      if (activeWorkspace?.id) db.activity.log(activeWorkspace.id, 'Updated status', 'task', task.id, { new_status: newStatus });
                    }}
                  >
                    <option value="Backlog">Backlog</option>
                    <option value="To Do">To Do</option>
                    <option value="In Progress">In Progress</option>
                    <option value="Review">Review</option>
                    <option value="Completed">Completed</option>
                  </select>
                </div>
                <div className="space-y-1">
                  <span className="text-muted-foreground text-xs font-medium">Priority</span>
                  <select 
                    className="w-full bg-background/50 border border-border/50 rounded-md h-8 px-2 text-foreground focus:outline-none focus:border-primary"
                    value={task.priority}
                    onChange={async (e) => {
                      const newPriority = e.target.value;
                      onUpdate({...task, priority: newPriority});
                      await db.tasks.update(task.id.toString(), { priority: newPriority });
                      if (activeWorkspace?.id) db.activity.log(activeWorkspace.id, 'Updated priority', 'task', task.id, { new_priority: newPriority });
                    }}
                  >
                    <option value="Low">Low</option>
                    <option value="Medium">Medium</option>
                    <option value="High">High</option>
                    <option value="Urgent">Urgent</option>
                  </select>
                </div>
                <div className="space-y-1">
                  <span className="text-muted-foreground text-xs font-medium">Assignee</span>
                  <select 
                    className="w-full bg-background/50 border border-border/50 rounded-md h-8 px-2 text-foreground focus:outline-none focus:border-primary text-xs"
                    value={task.assignee_id || ""}
                    onChange={async (e) => {
                      const newAssignee = e.target.value || null;
                      onUpdate({...task, assignee_id: newAssignee});
                      await db.tasks.update(task.id.toString(), { assignee_id: newAssignee });
                      if (activeWorkspace?.id) db.activity.log(activeWorkspace.id, 'Updated assignee', 'task', task.id, { new_assignee: newAssignee });
                    }}
                  >
                    <option value="">Unassigned</option>
                    {workspaceMembers.map(m => (
                      <option key={m.profile_id} value={m.profile_id}>{m.profiles?.name || m.profiles?.email}</option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1">
                  <span className="text-muted-foreground text-xs font-medium">Due Date</span>
                  <input 
                    type="date"
                    value={task.due_date ? new Date(task.due_date).toISOString().split('T')[0] : ''}
                    onChange={async (e) => {
                      const newDate = e.target.value;
                      onUpdate({...task, due_date: newDate});
                      await db.tasks.update(task.id.toString(), { due_date: newDate });
                      if (activeWorkspace?.id) db.activity.log(activeWorkspace.id, 'Updated due date', 'task', task.id, { new_date: newDate });
                    }}
                    className="flex h-8 w-full rounded-md border border-border/50 bg-background/50 px-2 py-1 text-xs text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-primary"
                  />
                </div>
              </div>
            </div>

            <div className="p-6 space-y-8 flex-1 overflow-y-auto">
              <div className="space-y-3">
                <h3 className="text-sm font-medium text-foreground flex items-center justify-between">
                  <span className="flex items-center gap-2"><AlertCircle className="w-4 h-4 text-muted-foreground" /> Description</span>
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button variant="ghost" size="sm" className="h-6 text-xs text-primary hover:text-primary hover:bg-primary/10 px-2"><Sparkles className="w-3 h-3 mr-1" /> AI</Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuItem onClick={async () => {
                        try {
                          toast.info("Generating description...");
                          const { generateAIResponse } = await import('@/lib/ai');
                          const res = await generateAIResponse(`Generate a detailed professional task description for a task titled "${task.title}".`, activeWorkspace?.id || '');
                          await db.tasks.update(task.id.toString(), { description: res });
                          onUpdate({...task, description: res});
                          toast.success("Description updated by AI");
                        } catch(e: any) { toast.error(e.message); }
                      }}><FileText className="w-4 h-4 mr-2" /> Generate</DropdownMenuItem>
                      <DropdownMenuItem onClick={async () => {
                        try {
                          toast.info("Improving description...");
                          const { generateAIResponse } = await import('@/lib/ai');
                          const res = await generateAIResponse(`Improve and format this task description professionally:\n\n${task.description || task.title}`, activeWorkspace?.id || '');
                          await db.tasks.update(task.id.toString(), { description: res });
                          onUpdate({...task, description: res});
                          toast.success("Description improved by AI");
                        } catch(e: any) { toast.error(e.message); }
                      }}><Pencil className="w-4 h-4 mr-2" /> Improve</DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </h3>
                <Textarea 
                  value={task.description || ''}
                  onChange={async (e) => {
                    const newDesc = e.target.value;
                    onUpdate({...task, description: newDesc});
                    await db.tasks.update(task.id.toString(), { description: newDesc });
                    if (activeWorkspace?.id) db.activity.log(activeWorkspace.id, 'Updated description', 'task', task.id, {});
                  }}
                  placeholder="Add a more detailed description..." 
                  className="min-h-[100px] bg-background/50 border-border/50 resize-none focus:border-primary"
                />
              </div>

              <div className="space-y-3">
                <h3 className="text-sm font-medium text-foreground flex items-center justify-between">
                  <span className="flex items-center gap-2"><CheckSquare className="w-4 h-4 text-muted-foreground" /> Subtasks</span>
                  <Button variant="ghost" size="sm" className="h-6 text-xs text-primary hover:text-primary hover:bg-primary/10 px-2" onClick={async () => {
                    try {
                      toast.info("Generating subtasks...");
                      const { generateAIResponse } = await import('@/lib/ai');
                      const res = await generateAIResponse(`Generate 3-5 subtask titles for the task "${task.title}". Return ONLY a JSON array of strings, no markdown formatting, no backticks.`, activeWorkspace?.id || '');
                      const subtaskTitles = JSON.parse(res.replace(/```json/g, '').replace(/```/g, ''));
                      for (const st of subtaskTitles) {
                        const { data } = await supabase.from('subtasks').insert({ task_id: task.id, title: st }).select().single();
                        if (data) setSubtasks(prev => [...prev, data]);
                      }
                      toast.success("Subtasks added by AI");
                    } catch(e: any) { toast.error(e.message); }
                  }}><Sparkles className="w-3 h-3 mr-1" /> Auto-Generate</Button>
                </h3>
                <div className="space-y-2">
                  {subtasks.map(st => (
                    <div key={st.id} className="flex items-center gap-2 group">
                      <input 
                        type="checkbox" 
                        checked={st.completed}
                        onChange={(e) => handleToggleSubtask(st.id, e.target.checked)}
                        className="rounded border-border/50 text-primary focus:ring-primary bg-background/50" 
                      />
                      <span className={`flex-1 text-sm ${st.completed ? 'line-through text-muted-foreground' : 'text-foreground'}`}>
                        {st.title}
                      </span>
                      <Button variant="ghost" size="icon" className="h-6 w-6 opacity-0 group-hover:opacity-100 text-destructive" onClick={() => handleDeleteSubtask(st.id)}>
                        <Trash className="w-3 h-3" />
                      </Button>
                    </div>
                  ))}
                  <div className="flex items-center gap-2">
                    <input type="checkbox" disabled className="rounded border-border/50 text-primary focus:ring-primary bg-background/50 opacity-50" />
                    <input 
                      type="text" 
                      value={newSubtask}
                      onChange={(e) => setNewSubtask(e.target.value)}
                      onKeyDown={handleAddSubtask}
                      placeholder="Add a subtask and press Enter..." 
                      className="flex-1 bg-transparent border-none text-sm focus:outline-none text-foreground" 
                    />
                  </div>
                </div>
              </div>

              <div className="space-y-3">
                <h3 className="text-sm font-medium text-foreground flex items-center gap-2">
                  <Paperclip className="w-4 h-4 text-muted-foreground" /> Attachments
                </h3>
                {attachments.length > 0 && (
                  <div className="grid grid-cols-2 gap-3 mb-3">
                    {attachments.map(att => (
                      <div key={att.id} className="flex items-center justify-between p-2 rounded-md border border-border/50 bg-background/50 group">
                        <a href={att.file_url} target="_blank" rel="noreferrer" className="text-sm text-primary hover:underline truncate mr-2">
                          {att.file_name}
                        </a>
                        <Button variant="ghost" size="icon" className="h-6 w-6 opacity-0 group-hover:opacity-100 text-destructive shrink-0" onClick={() => handleDeleteAttachment(att.id, att.file_url)}>
                          <Trash className="w-3 h-3" />
                        </Button>
                      </div>
                    ))}
                  </div>
                )}
                <label className="border-2 border-dashed border-border/50 rounded-xl p-4 flex flex-col items-center justify-center text-center hover:bg-black/5 dark:hover:bg-white/5 transition-colors cursor-pointer group">
                  <input type="file" className="hidden" onChange={handleUploadAttachment} disabled={uploadingAttachment} />
                  {uploadingAttachment ? (
                    <p className="text-sm text-muted-foreground">Uploading...</p>
                  ) : (
                    <>
                      <div className="w-6 h-6 text-muted-foreground group-hover:text-foreground mb-2 flex items-center justify-center text-xl">+</div>
                      <p className="text-sm text-muted-foreground group-hover:text-foreground">Click to upload or drag and drop</p>
                    </>
                  )}
                </label>
              </div>
            </div>
          </div>
          
          <div className="w-full md:w-80 flex flex-col bg-muted/20">
            <div className="p-4 border-b border-border/50">
              <h3 className="text-sm font-medium text-foreground flex items-center gap-2">
                <MessageSquare className="w-4 h-4 text-muted-foreground" /> Activity & Comments
              </h3>
            </div>
            <div className="flex-1 p-4 overflow-y-auto space-y-4">
              {[...comments, ...activities].sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime()).map(item => {
                const isActivity = !!item.action;
                return (
                  <div key={`${isActivity ? 'act' : 'com'}-${item.id}`} className={`flex gap-3 group ${isActivity ? 'items-center' : ''}`}>
                    {item.profiles?.avatar_url ? (
                      <img src={item.profiles.avatar_url} alt="Avatar" className="w-8 h-8 rounded-full object-cover shrink-0" />
                    ) : (
                      <div className="w-8 h-8 rounded-full bg-secondary/20 flex items-center justify-center text-xs font-medium text-secondary shrink-0">
                        {item.profiles?.name?.substring(0, 2).toUpperCase() || 'U'}
                      </div>
                    )}
                    <div className="flex-1">
                      <div className="flex items-baseline justify-between mb-1">
                        <div className="flex items-baseline gap-2">
                          <span className="text-sm font-medium text-foreground">{item.profiles?.name || 'User'}</span>
                          <span className="text-xs text-muted-foreground">{new Date(item.created_at).toLocaleDateString()}</span>
                        </div>
                        {!isActivity && (
                          <Button variant="ghost" size="icon" className="h-6 w-6 opacity-0 group-hover:opacity-100 text-destructive" onClick={() => handleDeleteComment(item.id)}>
                            <Trash className="w-3 h-3" />
                          </Button>
                        )}
                      </div>
                      {isActivity ? (
                        <p className="text-sm text-muted-foreground italic">
                          {item.action}
                        </p>
                      ) : (
                        <p className="text-sm text-muted-foreground bg-background/50 p-3 rounded-xl border border-border/50 whitespace-pre-wrap">
                          {item.content}
                        </p>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
            <div className="p-4 border-t border-border/50 bg-background/50">
              <div className="flex gap-3">
                {userProfile?.avatarUrl ? (
                  <img src={userProfile.avatarUrl} alt="Avatar" className="w-8 h-8 rounded-full object-cover shrink-0" />
                ) : (
                  <div className="w-8 h-8 rounded-full bg-accent/20 flex items-center justify-center text-xs font-medium text-accent shrink-0">
                    {userProfile?.name?.substring(0, 2).toUpperCase() || 'ME'}
                  </div>
                )}
                <div className="flex-1">
                  <Textarea 
                    value={newComment}
                    onChange={(e) => setNewComment(e.target.value)}
                    placeholder="Write a comment..." 
                    className="min-h-[80px] bg-background/50 border-border/50 resize-none mb-2 focus:border-primary text-sm"
                  />
                  <div className="flex justify-end">
                    <Button size="sm" onClick={handleAddComment}>Comment</Button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}
