-- SQL Migration for Auto-Joining Default Channels

-- Function to automatically add new workspace members to General and Announcements
CREATE OR REPLACE FUNCTION public.auto_join_default_channels()
RETURNS TRIGGER AS $$
BEGIN
  -- Insert user into 'General' and 'Announcements' channels for the workspace
  INSERT INTO public.channel_members (channel_id, user_id)
  SELECT id, NEW.user_id
  FROM public.channels
  WHERE workspace_id = NEW.workspace_id
    AND name IN ('general', 'announcements', 'team-chat');
    
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Trigger to fire after a new workspace member is inserted
DROP TRIGGER IF EXISTS trg_auto_join_default_channels ON public.workspace_members;
CREATE TRIGGER trg_auto_join_default_channels
AFTER INSERT ON public.workspace_members
FOR EACH ROW
EXECUTE FUNCTION public.auto_join_default_channels();

-- Also handle organization_members if workspace_members is bypassed
CREATE OR REPLACE FUNCTION public.auto_join_default_channels_org()
RETURNS TRIGGER AS $$
BEGIN
  -- Insert user into 'General' and 'Announcements' channels for all workspaces in the org
  INSERT INTO public.channel_members (channel_id, user_id)
  SELECT c.id, NEW.profile_id
  FROM public.channels c
  JOIN public.workspaces w ON w.id = c.workspace_id
  WHERE w.organization_id = NEW.organization_id
    AND c.name IN ('general', 'announcements', 'team-chat')
  ON CONFLICT DO NOTHING;
    
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

DROP TRIGGER IF EXISTS trg_auto_join_default_channels_org ON public.organization_members;
CREATE TRIGGER trg_auto_join_default_channels_org
AFTER INSERT ON public.organization_members
FOR EACH ROW
EXECUTE FUNCTION public.auto_join_default_channels_org();
