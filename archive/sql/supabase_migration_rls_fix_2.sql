-- Comprehensive RLS Fixes

-- calendar_events
CREATE POLICY "Workspace members can view calendar_events" ON public.calendar_events FOR SELECT USING (
  EXISTS (SELECT 1 FROM public.workspace_members WHERE workspace_id = calendar_events.workspace_id AND user_id = auth.uid())
);
CREATE POLICY "Workspace members can insert calendar_events" ON public.calendar_events FOR INSERT WITH CHECK (
  EXISTS (SELECT 1 FROM public.workspace_members WHERE workspace_id = calendar_events.workspace_id AND user_id = auth.uid())
);
CREATE POLICY "Workspace members can update calendar_events" ON public.calendar_events FOR UPDATE USING (
  EXISTS (SELECT 1 FROM public.workspace_members WHERE workspace_id = calendar_events.workspace_id AND user_id = auth.uid())
);
CREATE POLICY "Workspace members can delete calendar_events" ON public.calendar_events FOR DELETE USING (
  EXISTS (SELECT 1 FROM public.workspace_members WHERE workspace_id = calendar_events.workspace_id AND user_id = auth.uid())
);

-- subtasks
CREATE POLICY "Workspace members can view subtasks" ON public.subtasks FOR SELECT USING (
  EXISTS (SELECT 1 FROM public.tasks t JOIN public.workspace_members wm ON t.workspace_id = wm.workspace_id WHERE t.id = subtasks.task_id AND wm.user_id = auth.uid())
);
CREATE POLICY "Workspace members can insert subtasks" ON public.subtasks FOR INSERT WITH CHECK (
  EXISTS (SELECT 1 FROM public.tasks t JOIN public.workspace_members wm ON t.workspace_id = wm.workspace_id WHERE t.id = subtasks.task_id AND wm.user_id = auth.uid())
);
CREATE POLICY "Workspace members can update subtasks" ON public.subtasks FOR UPDATE USING (
  EXISTS (SELECT 1 FROM public.tasks t JOIN public.workspace_members wm ON t.workspace_id = wm.workspace_id WHERE t.id = subtasks.task_id AND wm.user_id = auth.uid())
);
CREATE POLICY "Workspace members can delete subtasks" ON public.subtasks FOR DELETE USING (
  EXISTS (SELECT 1 FROM public.tasks t JOIN public.workspace_members wm ON t.workspace_id = wm.workspace_id WHERE t.id = subtasks.task_id AND wm.user_id = auth.uid())
);

-- task_comments
CREATE POLICY "Workspace members can view task_comments" ON public.task_comments FOR SELECT USING (
  EXISTS (SELECT 1 FROM public.tasks t JOIN public.workspace_members wm ON t.workspace_id = wm.workspace_id WHERE t.id = task_comments.task_id AND wm.user_id = auth.uid())
);
CREATE POLICY "Workspace members can insert task_comments" ON public.task_comments FOR INSERT WITH CHECK (
  EXISTS (SELECT 1 FROM public.tasks t JOIN public.workspace_members wm ON t.workspace_id = wm.workspace_id WHERE t.id = task_comments.task_id AND wm.user_id = auth.uid())
);
CREATE POLICY "Workspace members can update task_comments" ON public.task_comments FOR UPDATE USING (
  EXISTS (SELECT 1 FROM public.tasks t JOIN public.workspace_members wm ON t.workspace_id = wm.workspace_id WHERE t.id = task_comments.task_id AND wm.user_id = auth.uid())
);
CREATE POLICY "Workspace members can delete task_comments" ON public.task_comments FOR DELETE USING (
  EXISTS (SELECT 1 FROM public.tasks t JOIN public.workspace_members wm ON t.workspace_id = wm.workspace_id WHERE t.id = task_comments.task_id AND wm.user_id = auth.uid())
);

-- notifications
CREATE POLICY "Users can view their notifications" ON public.notifications FOR SELECT USING (
  user_id = auth.uid()
);
CREATE POLICY "Users can insert notifications" ON public.notifications FOR INSERT WITH CHECK (
  user_id = auth.uid()
);
CREATE POLICY "Users can update their notifications" ON public.notifications FOR UPDATE USING (
  user_id = auth.uid()
);
CREATE POLICY "Users can delete their notifications" ON public.notifications FOR DELETE USING (
  user_id = auth.uid()
);

-- ai_conversations
CREATE POLICY "Users can view their ai_conversations" ON public.ai_conversations FOR SELECT USING (
  user_id = auth.uid()
);
CREATE POLICY "Users can insert ai_conversations" ON public.ai_conversations FOR INSERT WITH CHECK (
  user_id = auth.uid()
);
CREATE POLICY "Users can update their ai_conversations" ON public.ai_conversations FOR UPDATE USING (
  user_id = auth.uid()
);
CREATE POLICY "Users can delete their ai_conversations" ON public.ai_conversations FOR DELETE USING (
  user_id = auth.uid()
);

-- ai_messages
CREATE POLICY "Users can view their ai_messages" ON public.ai_messages FOR SELECT USING (
  EXISTS (SELECT 1 FROM public.ai_conversations c WHERE c.id = ai_messages.conversation_id AND c.user_id = auth.uid())
);
CREATE POLICY "Users can insert ai_messages" ON public.ai_messages FOR INSERT WITH CHECK (
  EXISTS (SELECT 1 FROM public.ai_conversations c WHERE c.id = ai_messages.conversation_id AND c.user_id = auth.uid())
);
CREATE POLICY "Users can update their ai_messages" ON public.ai_messages FOR UPDATE USING (
  EXISTS (SELECT 1 FROM public.ai_conversations c WHERE c.id = ai_messages.conversation_id AND c.user_id = auth.uid())
);
CREATE POLICY "Users can delete their ai_messages" ON public.ai_messages FOR DELETE USING (
  EXISTS (SELECT 1 FROM public.ai_conversations c WHERE c.id = ai_messages.conversation_id AND c.user_id = auth.uid())
);
