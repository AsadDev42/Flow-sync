import { Pin } from "lucide-react";
import { Button } from "@/components/ui/button";

interface PinnedMessage {
  id: string;
  content?: string;
  type?: string;
  user?: string;
  time?: string;
  is_pinned?: boolean;
  attachments?: { name?: string }[];
}

const preview = (message: PinnedMessage) => message.content?.trim() ||
  message.attachments?.[0]?.name ||
  (message.type === "audio" ? "Voice note" : message.type === "video" ? "Video" : "Attachment");

export function ConversationPins({ messages, onOpen, ownMessagesOnly = false }: {
  messages: PinnedMessage[];
  onOpen: (id: string) => void;
  ownMessagesOnly?: boolean;
}) {
  const pins = messages.filter((message) => message.is_pinned).reverse();

  return (
    <section aria-label="Pinned messages" className="min-h-0 flex-1 space-y-3 overflow-y-auto bg-background p-4 sm:p-6">
      <h3 className="text-lg font-semibold">Pinned messages</h3>
      {pins.length ? (
        <ul className="space-y-2">
          {pins.map((message) => (
            <li key={message.id}>
              <Button type="button" variant="outline" onClick={() => onOpen(message.id)}
                className="h-auto min-h-11 w-full justify-start gap-3 whitespace-normal p-3 text-left">
                <Pin aria-hidden className="h-4 w-4 shrink-0 text-primary" />
                <span className="min-w-0">
                  <span className="line-clamp-2 break-words">{preview(message)}</span>
                  <span className="block text-xs font-normal text-muted-foreground">{[message.user, message.time].filter(Boolean).join(" · ")}</span>
                </span>
              </Button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="rounded-xl border border-dashed p-4 text-sm text-muted-foreground">No pins yet. Open {ownMessagesOnly ? "one of your messages’" : "a message’s"} actions and choose Pin Message to keep it easy to find.</p>
      )}
    </section>
  );
}
