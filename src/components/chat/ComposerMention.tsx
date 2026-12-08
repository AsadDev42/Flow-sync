import { useRef, useState, type RefObject } from "react";
import { AtSign } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

import type { ComposerParticipant } from "./composerMentionTargets";

export function ComposerMention({ inputRef, targets, onChange }: {
  inputRef: RefObject<HTMLInputElement>;
  targets: readonly Pick<ComposerParticipant, "id" | "name">[];
  onChange: (value: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const restoreCaret = useRef<number | null>(null);
  if (targets.length === 0) return null;

  const matches = targets.filter(person => person.name.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase()));
  const choose = (name: string) => {
    const input = inputRef.current;
    if (!input) return;
    const start = input.selectionStart ?? input.value.length;
    const end = input.selectionEnd ?? start;
    let before = input.value.slice(0, start);
    const remaining = input.value.slice(end);
    if (/(^|[^\p{L}\p{M}\p{N}_@])@$/u.test(before)) before = before.slice(0, -1);
    const prefix = before && !/\s$/u.test(before) ? " " : "";
    const mention = `${prefix}@${name}`;
    const separator = !remaining || !/^\s/u.test(remaining) ? " " : "";
    restoreCaret.current = before.length + mention.length + separator.length;
    onChange(before + mention + separator + remaining);
    setOpen(false);
  };

  return (
    <Popover open={open} onOpenChange={next => { setOpen(next); if (next) setSearch(""); }}>
      <PopoverTrigger asChild>
        <Button type="button" variant="ghost" size="icon" aria-label="Mention someone" title="Mention someone"
          className="size-8 shrink-0 rounded-lg text-muted-foreground hover:bg-accent hover:text-foreground">
          <AtSign className="size-4" aria-hidden="true" />
        </Button>
      </PopoverTrigger>
      <PopoverContent side="top" align="start" aria-label="Mention someone"
        className="w-56 space-y-1 p-2"
        onCloseAutoFocus={(event) => {
          const cursor = restoreCaret.current;
          if (cursor == null) return;
          restoreCaret.current = null;
          event.preventDefault();
          inputRef.current?.focus();
          inputRef.current?.setSelectionRange(cursor, cursor);
        }}>
        <Input aria-label="Find someone to mention" placeholder="Search participants" value={search}
          onChange={event => setSearch(event.target.value)} autoComplete="off" />
        <div className="max-h-48 overflow-y-auto">
          {matches.slice(0, 12).map(({ id, name }) => (
            <Button key={id} type="button" variant="ghost" size="sm" onClick={() => choose(name)}
              className="h-auto min-h-9 w-full justify-start whitespace-normal break-words text-left">
              {name}
            </Button>
          ))}
          {matches.length === 0 && <p role="status" className="p-2 text-sm text-muted-foreground">No matching participants.</p>}
          {matches.length > 12 && <p className="p-2 text-xs text-muted-foreground">Search to see more participants.</p>}
        </div>
      </PopoverContent>
    </Popover>
  );
}
