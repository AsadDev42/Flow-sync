import { useState } from "react";
import { SmilePlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { chatEmojis, describeEmoji, summarizeReactions, type ReactionRow } from "./reactions";

type Props = {
  reactions: ReactionRow[];
  userId?: string;
  pending: boolean;
  onChange: (emoji: string, enabled: boolean) => Promise<boolean>;
};

export function MessageReactionPicker({ reactions, userId, pending, onChange }: Props) {
  const [open, setOpen] = useState(false);
  if (!userId) return null;
  const groups = summarizeReactions(reactions, userId);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button aria-label="Add reaction" variant="ghost" size="icon" className="size-9 rounded-lg text-muted-foreground hover:text-primary md:size-8" aria-busy={pending}>
          <SmilePlus aria-hidden="true" className="size-4" />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" side="top" className="pointer-events-auto z-[60] w-48 max-w-[calc(100vw-1rem)] space-y-1.5 rounded-xl p-2">
        <p className="px-1 text-xs font-medium text-muted-foreground">React to message</p>
        <div className="grid grid-cols-4 gap-1" role="group" aria-label="Emoji reactions">
          {chatEmojis.map(({ emoji, label }) => {
            const selected = groups.find((item) => item.emoji === emoji)?.selected ?? false;
            return (
              <Button key={emoji} aria-label={label} aria-pressed={selected} title={label} variant="ghost"
                className={`size-9 rounded-lg p-0 text-lg ${selected ? "bg-primary/10 text-primary ring-1 ring-primary" : ""}`}
                disabled={pending}
                onClick={async () => { if (await onChange(emoji, !selected)) setOpen(false); }}>
                <span aria-hidden="true">{emoji}</span>
              </Button>
            );
          })}
        </div>
      </PopoverContent>
    </Popover>
  );
}

export function MessageReactionChips({ reactions, userId, pending, onChange }: Props) {
  const groups = summarizeReactions(reactions, userId);
  if (!groups.length) return null;

  return (
    <div className="mt-1 flex flex-wrap gap-1" role="group" aria-label="Message reactions">
      {groups.map(({ emoji, count, selected }) => (
        <Button key={emoji} variant="outline" size="sm" aria-label={`${describeEmoji(emoji)}, ${count} ${count === 1 ? "reaction" : "reactions"}`}
          aria-pressed={selected} disabled={pending || !userId}
          className={`min-h-9 gap-1.5 rounded-full px-2.5 py-0 text-sm normal-case shadow-none ${selected ? "border-primary bg-primary/10 text-primary hover:bg-primary/20 hover:text-primary" : ""}`}
          onClick={() => void onChange(emoji, !selected)}>
          <span aria-hidden="true">{emoji}</span>
          <span aria-hidden="true" className="text-xs tabular-nums">{count}</span>
        </Button>
      ))}
    </div>
  );
}
