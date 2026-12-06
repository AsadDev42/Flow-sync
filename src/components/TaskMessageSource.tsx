import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { MessageSquare } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { db } from "@/lib/db";
import { isMessageTaskSource, messageRoute, readPersonalSource } from "./messageTaskSource";

interface Props {
  storedSource: unknown;
  workspaceId: string;
  userId: string;
  taskId: string;
}

export function TaskMessageSource({ storedSource, workspaceId, userId, taskId }: Props) {
  const navigate = useNavigate();
  const [checking, setChecking] = useState(false);
  const context = `${JSON.stringify([workspaceId, userId, taskId])}`;
  const contextRef = useRef(context);
  contextRef.current = context;
  useEffect(() => {
    contextRef.current = context;
    return () => { contextRef.current = ""; };
  }, [context]);
  const personalSource = readPersonalSource(workspaceId, userId, taskId);
  const sharedSource = isMessageTaskSource(storedSource) && storedSource.scope === "shared" &&
    storedSource.workspaceId === workspaceId ? storedSource : null;
  const source = sharedSource || personalSource;
  if (!source) return null;

  async function openSource() {
    if (!source || checking) return;
    setChecking(true);
    try {
      const { data: { user } } = await db.client.auth.getUser();
      if (!user?.id || user.id !== userId) throw new Error("Identity changed");
      const { data: channel, error } = await db.client.from("channels")
        .select("id, is_direct, is_private, is_archived")
        .eq("id", source.conversationId).eq("workspace_id", workspaceId).maybeSingle();
      if (error || !channel || channel.is_archived || (source.kind === "dm") !== !!channel.is_direct) throw new Error("Unavailable conversation");
      if (source.scope === "shared") {
        if (channel.is_private !== false || channel.is_direct !== false) throw new Error("Conversation is not public");
      } else {
        const { data: membership, error: membershipError } = await db.client.from("channel_members")
          .select("user_id").eq("channel_id", channel.id).eq("user_id", user.id).limit(1).maybeSingle();
        if (membershipError || !membership) throw new Error("Membership is required");
      }
      const { data: message, error: messageError } = await db.client.from("messages")
        .select("id").eq("id", source.messageId).eq("channel_id", channel.id).maybeSingle();
      if (messageError || !message) throw new Error("Message unavailable");
      if (contextRef.current === context) navigate(messageRoute(source));
    } catch {
      if (contextRef.current === context) toast.error("This source message is no longer available to you.");
    } finally {
      setChecking(false);
    }
  }

  return (
    <div className="mt-4 flex flex-wrap items-center gap-2">
      <Button type="button" variant="outline" size="sm" className="rounded-full" onClick={openSource} disabled={checking}>
        <MessageSquare aria-hidden="true" data-icon="inline-start" />
        {checking ? "Checking source…" : "View source message"}
      </Button>
      {source.scope === "personal" && <span className="text-xs text-muted-foreground">Private link · this tab only</span>}
    </div>
  );
}
