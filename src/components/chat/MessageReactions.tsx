import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Search, SmilePlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { chatEmojis, summarizeReactions, type ReactionRow } from "./reactions";
import { emojiCategories, emojiHasSkinTone, emojiReactionLabel, loadEmojiCatalog, loadEmojiVariants, searchEmoji, type Emoji } from "./emojiCatalog";

type Props = {
  reactions: ReactionRow[];
  userId?: string;
  pending: boolean;
  onChange: (emoji: string, enabled: boolean) => Promise<boolean>;
};

const PAGE_SIZE = 42;
const COLUMNS = 7;
const tonesPattern = /(?:skin[ -]?tone)|[🏻🏼🏽🏾🏿]/iu;

export function MessageReactionPicker({ reactions, userId, pending, onChange }: Props) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [portalContainer, setPortalContainer] = useState<HTMLElement | null>(null);
  const [category, setCategory] = useState("all");
  const [page, setPage] = useState(0);
  const [active, setActive] = useState(0);
  const [showTones, setShowTones] = useState(false);
  const [catalog, setCatalog] = useState<Emoji[]>([]);
  const [tones, setTones] = useState<Emoji[]>([]);
  const [loadError, setLoadError] = useState(false);
  const [retry, setRetry] = useState(0);
  const popup = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const actualOpen = useRef(false);
  const touch = useRef(false);
  const focusNext = useRef<number | null>(null);
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  const titleId = useId();

  const includeTones = showTones || tonesPattern.test(query);
  useEffect(() => {
    if (!open) return;
    let current = true;
    setLoadError(false);
    loadEmojiCatalog().then((rows) => { if (current) setCatalog(rows); }).catch(() => {
      if (current) setLoadError(true);
    });
    if (includeTones) loadEmojiVariants().then((rows) => {
      if (current) setTones(rows);
    }).catch(() => { if (current) setLoadError(true); });
    return () => { current = false; };
  }, [open, includeTones, retry]);

  const matches = useMemo(() => searchEmoji(
    includeTones ? [...catalog, ...tones] : catalog, query, category === "all" ? undefined : Number(category),
  ), [catalog, tones, includeTones, query, category]);
  const visible = matches.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE);
  const totalPages = Math.ceil(matches.length / PAGE_SIZE);
  const hasResults = visible.length > 0;
  useEffect(() => {
    if (focusNext.current !== null && hasResults) {
      buttons.current[focusNext.current]?.focus();
      focusNext.current = null;
    }
  }, [page, hasResults]);

  const resetPage = () => {
    focusNext.current = null;
    setPage(0);
    setActive(0);
  };
  const changeOpen = (next: boolean) => {
    actualOpen.current = next;
    if (next) setPortalContainer(trigger.current?.closest<HTMLElement>('[role="dialog"]') ?? null);
    setOpen(next);
    if (!next) {
      setQuery("");
      setCategory("all");
      resetPage();
    }
  };
  const move = (next: number) => {
    const valid = Math.min(Math.max(0, next), visible.length - 1);
    if (valid < 0) return;
    setActive(valid);
    buttons.current[valid]?.focus();
  };
  const changePage = (next: number) => {
    const bounded = Math.min(Math.max(0, next), totalPages - 1);
    if (bounded < 0 || bounded === page) return;
    setActive(0);
    focusNext.current = 0;
    setPage(bounded);
  };

  if (!userId) return null;
  const activeReactions = new Set(summarizeReactions(reactions, userId).filter((item) => item.selected).map((item) => item.emoji));
  function reactionButton(entry: Pick<Emoji, "emoji" | "label">, index?: number) {
    const { emoji, label } = entry;
    const selected = activeReactions.has(emoji);
    return (
      <Button key={emoji} aria-label={label} aria-pressed={selected} title={label} variant="ghost"
        className={`aspect-square h-auto min-h-8 w-full min-w-0 rounded-lg p-0 text-xl ${selected ? "bg-primary/10 text-primary ring-1 ring-inset ring-primary" : ""}`}
        disabled={pending}
        ref={index === undefined ? undefined : (element) => { buttons.current[index] = element; }}
        tabIndex={index === undefined || index === active ? 0 : -1}
        onFocus={index === undefined ? undefined : () => setActive(index)}
        onKeyDown={index === undefined ? undefined : (event) => {
          const offsets: Record<string, number> = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: COLUMNS, ArrowUp: -COLUMNS };
          if (event.key in offsets) {
            event.preventDefault();
            move(index + offsets[event.key]);
          } else if (event.key === "Home" || event.key === "End") {
            event.preventDefault();
            move(event.key === "Home" ? 0 : visible.length - 1);
          }
        }}
        onClick={async () => { if (await onChange(emoji, !selected)) changeOpen(false); }}>
        <span aria-hidden="true">{emoji}</span>
      </Button>
    );
  }

  return (
    <Popover open={open} onOpenChange={changeOpen}>
      <PopoverTrigger asChild>
        <Button ref={trigger} aria-label="Add reaction" variant="ghost" size="icon" className="size-9 rounded-lg text-muted-foreground hover:text-primary md:size-8" aria-busy={pending}
          onPointerDown={(event) => { touch.current = event.pointerType === "touch"; }}
          onKeyDown={() => { touch.current = false; }}>
          <SmilePlus aria-hidden="true" className="size-4" />
        </Button>
      </PopoverTrigger>
      <PopoverContent ref={popup} portalContainer={portalContainer} aria-labelledby={titleId} align="end" side="top" collisionPadding={8}
        className="pointer-events-auto z-[60] max-h-[var(--radix-popover-content-available-height)] w-80 max-w-[calc(100vw-1rem)] space-y-2 overflow-y-auto overscroll-contain rounded-xl p-3"
        onCloseAutoFocus={(event) => {
          // A closed picker can finish its exit transition after it is reopened.
          if (actualOpen.current) event.preventDefault();
        }}
        onOpenAutoFocus={(event) => {
          if (touch.current) {
            event.preventDefault();
            popup.current?.focus();
          }
        }}>
        <p id={titleId} className="text-sm font-medium">React to message</p>
        <div className="relative">
          <Search aria-hidden="true" className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input type="search" aria-label="Search emojis" placeholder="Search emojis"
            className="h-9 pl-8" autoComplete="off" value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              if (event.target.value.trim()) setCategory("all");
              resetPage();
            }}
            onKeyDown={(event) => {
              if (event.key === "ArrowDown" && hasResults) { event.preventDefault(); move(0); }
            }} />
        </div>
        {!query.trim() && <div className="space-y-1">
          <p className="text-xs font-medium text-muted-foreground">Quick reactions</p>
          <div className="grid grid-cols-7 gap-0.5" role="group" aria-label="Emoji reactions">
            {chatEmojis.map((entry) => reactionButton(entry))}
          </div>
        </div>}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-2">
          <select aria-label="Emoji category" value={category} onChange={(event) => { setCategory(event.target.value); resetPage(); }}
            className="max-w-full rounded-md border bg-background px-1.5 py-1 text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
            <option value="all">All categories</option>
            {emojiCategories.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
          </select>
          <label className="flex cursor-pointer items-center gap-1 text-xs text-muted-foreground">
            <input type="checkbox" checked={showTones} onChange={(event) => { setShowTones(event.target.checked); resetPage(); }} />
            Skin tone variants
          </label>
        </div>
        {loadError && <div className="flex items-center gap-2">
          <p role="status" className="text-xs text-muted-foreground">Couldn’t load all emojis.</p>
          <Button size="sm" variant="ghost" onClick={() => setRetry((value) => value + 1)}>Try again</Button>
        </div>}
        {!loadError && (!catalog.length || (includeTones && !tones.length)) &&
          <p role="status" className="text-xs text-muted-foreground">Loading emojis…</p>}
        {!loadError && !!catalog.length && !hasResults && (!includeTones || !!tones.length) &&
          <p role="status" className="py-2 text-xs text-muted-foreground">No emojis found. Try a different search.</p>}
        {hasResults && <div role="group" aria-label={query.trim() ? "Emoji search results" : "Browse emojis"}
          className="grid max-h-48 grid-cols-7 gap-0.5 overflow-y-auto overscroll-contain px-0.5 sm:max-h-56">
          {visible.map(reactionButton)}
        </div>}
        {totalPages > 1 && <div className="flex items-center justify-between gap-2">
          <Button type="button" size="sm" variant="ghost" disabled={page === 0} onClick={() => changePage(page - 1)}>Previous</Button>
          <p aria-live="polite" className="text-xs text-muted-foreground">{page + 1} / {totalPages}</p>
          <Button type="button" size="sm" variant="ghost" disabled={page + 1 >= totalPages} onClick={() => changePage(page + 1)}>Next</Button>
        </div>}
      </PopoverContent>
    </Popover>
  );
}

export function MessageReactionChips({ reactions, userId, pending, onChange }: Props) {
  const groups = summarizeReactions(reactions, userId);
  const unknown = groups.filter(({ emoji }) => emojiReactionLabel(emoji) === emoji);
  const needsTones = unknown.some(({ emoji }) => emojiHasSkinTone(emoji));
  const needsLabels = unknown.length > 0;
  const [, updateLabels] = useState(0);
  useEffect(() => {
    if (!needsLabels) return;
    let current = true;
    (needsTones ? loadEmojiVariants() : loadEmojiCatalog()).then(() => {
      if (current) updateLabels((value) => value + 1);
    }).catch(() => { /* The Unicode symbol remains visible if names failed to load. */ });
    return () => { current = false; };
  }, [needsLabels, needsTones]);
  if (!groups.length) return null;

  return (
    <div className="mt-1 flex flex-wrap gap-1" role="group" aria-label="Message reactions">
      {groups.map(({ emoji, count, selected }) => (
        <Button key={emoji} variant="outline" size="sm" aria-label={`${emojiReactionLabel(emoji)}, ${count} ${count === 1 ? "reaction" : "reactions"}`}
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
