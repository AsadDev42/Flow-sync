import { useRef, type ChangeEvent } from "react";
import { Button } from "@/components/ui/button";

/** Opens a local GIF chooser; the composer handles the file like other images. */
export function ComposerGif({ onSelect }: { onSelect: (event: ChangeEvent<HTMLInputElement>) => void }) {
  const picker = useRef<HTMLInputElement>(null);
  return (
    <>
      <input ref={picker} type="file" accept="image/gif,.gif" hidden onChange={onSelect} />
      <Button type="button" variant="ghost" size="icon" aria-label="Attach GIF" title="Attach GIF"
        className="size-8 shrink-0 rounded-lg text-muted-foreground hover:bg-accent hover:text-foreground"
        onClick={() => picker.current?.click()}>
        <span aria-hidden="true" className="rounded border border-current px-0.5 text-[9px] font-semibold leading-tight">GIF</span>
      </Button>
    </>
  );
}
