import { FileText } from "lucide-react";
import { parseSopContent, type SopBlock } from "@/lib/sopContent";

// SopBlock is owned by the backend contract (src/lib/sopContent). Fields
// are read defensively (text/content, items/steps) so the view renders
// whichever exact field names the parser emits for each block kind.
type AnyBlock = SopBlock & Record<string, any>;

function blockText(block: AnyBlock): string {
  return String(block.text ?? block.content ?? block.title ?? "");
}

function blockItems(block: AnyBlock): string[] {
  const raw = block.items ?? block.steps ?? block.bullets ?? block.lines ?? [];
  return Array.isArray(raw) ? raw.map((i: any) => String(i?.text ?? i?.content ?? i ?? "")) : [];
}

export default function SopContentView({ content }: { content?: string | null }) {
  const blocks = (parseSopContent(content ?? "") ?? []) as AnyBlock[];

  if (blocks.length === 0) {
    return (
      <div className="text-center py-12 text-muted-foreground border border-dashed border-border rounded-xl">
        <FileText className="w-8 h-8 mx-auto mb-3 text-muted-foreground" />
        <p>No content yet — this SOP has no written procedure.</p>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {blocks.map((block, i) => {
        switch (block.type) {
          case "heading": {
            const text = blockText(block);
            if (!text) return null;
            return block.level === 2 ? (
              <h3 key={i} className="text-xl font-semibold text-foreground pt-3">
                {text}
              </h3>
            ) : (
              <h2 key={i} className="text-2xl font-semibold tracking-tight text-foreground pt-2">
                {text}
              </h2>
            );
          }
          case "list": {
            const items = blockItems(block);
            if (items.length === 0) return null;
            return (
              <ul key={i} className="list-disc pl-6 space-y-1.5 text-foreground leading-relaxed marker:text-muted-foreground">
                {items.map((item, j) => (
                  <li key={j}>{item}</li>
                ))}
              </ul>
            );
          }
          case "steps": {
            const items = blockItems(block);
            if (items.length === 0) return null;
            return (
              <ol key={i} className="space-y-3">
                {items.map((item, j) => (
                  <li key={j} className="flex items-start gap-3">
                    <span className="w-7 h-7 rounded-full bg-primary/10 text-primary text-sm font-semibold flex items-center justify-center shrink-0 tabular-nums">
                      {j + 1}
                    </span>
                    <span className="text-foreground leading-relaxed pt-0.5">{item}</span>
                  </li>
                ))}
              </ol>
            );
          }
          case "paragraph":
          default: {
            const text = blockText(block);
            if (!text) return null;
            return (
              <p key={i} className="text-foreground leading-relaxed">
                {text}
              </p>
            );
          }
        }
      })}
    </div>
  );
}
