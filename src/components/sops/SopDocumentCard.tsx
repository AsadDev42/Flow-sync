import { formatSopReviewDate, sopReviewLabels, sopReviewStatus } from "@/lib/sopReview";
import { motion, useReducedMotion } from "framer-motion";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { BookOpen, FileText, Link2, MoreHorizontal, Pencil, Trash2 } from "lucide-react";
import type { SopDocument } from "@/lib/database.types";
import { sopExcerpt } from "@/lib/sopContent";
import { formatSopDate, sopCategoryChipClass } from "./sopUtils";

interface SopDocumentCardProps {
  doc: SopDocument;
  showReview?: boolean;
  canEdit: boolean;
  onOpen: (doc: SopDocument) => void;
  onEdit: (doc: SopDocument) => void;
  onShare: (doc: SopDocument) => void;
  onDelete: (doc: SopDocument) => void;
}

export default function SopDocumentCard({ doc, showReview, canEdit, onOpen, onEdit, onShare, onDelete }: SopDocumentCardProps) {
  const reduceMotion = useReducedMotion();
  const excerpt = sopExcerpt(doc.content);

  return (
    <motion.div
      layout
      initial={reduceMotion ? false : { opacity: 0, y: 4 }}
      animate={{ opacity: 1, y: 0 }}
      whileHover={reduceMotion ? undefined : { y: -2 }}
      whileTap={reduceMotion ? undefined : { scale: 0.99 }}
      transition={{ type: "spring", stiffness: 320, damping: 28, duration: 0.24 }}
    >
      <Card className="relative p-4 transition-colors hover:bg-secondary/50">
        <div className="flex items-start gap-4">
          <div className="w-10 h-10 rounded-lg bg-primary/10 text-primary flex items-center justify-center shrink-0">
            <FileText className="w-5 h-5" />
          </div>
          <div className="flex-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h4 className="min-w-0 max-w-full font-semibold text-foreground">
                <button
                  type="button"
                  onClick={() => onOpen(doc)}
                  aria-label={`Read ${doc.title}`}
                  title={doc.title}
                  className="block max-w-full truncate text-left after:absolute after:inset-0 after:cursor-pointer after:rounded-[var(--radius)] focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-ring"
                >
                  {doc.title}
                </button>
              </h4>
              <Badge variant="outline" className="text-[10px] uppercase font-semibold">
                v{doc.version ?? 1}
              </Badge>
            </div>
            {doc.category && (
              <span
                className={`inline-block max-w-full truncate rounded-full border px-2 py-0.5 text-[11px] font-medium mt-1.5 ${sopCategoryChipClass(doc.category)}`}
                title={doc.category}
              >
                {doc.category}
              </span>
            )}
            {showReview && doc.review_owner_id && (
              <p className="mt-1 text-xs text-muted-foreground">{sopReviewLabels[sopReviewStatus(doc)]}
                {doc.review_due_on && <> · {formatSopReviewDate(doc.review_due_on)}</>}
              </p>
            )}
            {excerpt && <p className="text-sm text-muted-foreground mt-1.5 line-clamp-2">{excerpt}</p>}
            <p className="text-xs text-muted-foreground mt-2">
              {doc.profiles?.name ?? "Unknown author"}
              <span aria-hidden> · </span>
              Updated {formatSopDate(doc.updated_at ?? doc.created_at)}
            </p>
          </div>
          <div className="relative z-10 shrink-0">
            <DropdownMenu modal={false}>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="icon" aria-label={`Actions for ${doc.title}`}>
                  <MoreHorizontal className="w-4 h-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onClick={() => onOpen(doc)}>
                  <BookOpen className="w-4 h-4 mr-2" /> Read
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => onShare(doc)}>
                  <Link2 className="w-4 h-4 mr-2" /> Share link
                </DropdownMenuItem>
                {canEdit && (
                  <>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem onClick={() => onEdit(doc)}>
                      <Pencil className="w-4 h-4 mr-2" /> Edit
                    </DropdownMenuItem>
                    <DropdownMenuItem className="text-destructive focus:text-destructive" onClick={() => onDelete(doc)}>
                      <Trash2 className="w-4 h-4 mr-2" /> Delete
                    </DropdownMenuItem>
                  </>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
      </Card>
    </motion.div>
  );
}
