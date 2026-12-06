import { useEffect, useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Pencil, Trash2 } from "lucide-react";
import type { TimeEntry } from "@/lib/database.types";
import { entryElapsedSeconds, formatHM, localDateKey } from "@/lib/time";

interface TimeEntryRowProps {
  entry: TimeEntry;
  onEdit: () => void;
  onDelete: () => void;
}

function formatTime(iso: string): string {
  return new Date(iso).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}

export default function TimeEntryRow({ entry, onEdit, onDelete }: TimeEntryRowProps) {
  const reduceMotion = useReducedMotion();
  const isOpen = !entry.end_time;
  const endDate = entry.end_time ? new Date(entry.end_time) : null;
  const isOvernight = endDate && localDateKey(endDate) !== localDateKey(new Date(entry.start_time));
  const isPaused = isOpen && !!entry.paused_at;
  const [now, setNow] = useState(() => new Date());

  // Open entries keep ticking so the duration stays honest; the value is
  // always derived from the entry, never a local counter.
  useEffect(() => {
    if (!isOpen) return;
    const interval = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(interval);
  }, [isOpen]);

  return (
    <motion.div
      layout
      initial={reduceMotion ? false : { opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ type: "spring", stiffness: 320, damping: 28, duration: 0.2 }}
      className="flex items-center gap-3 rounded-lg border border-border bg-card px-4 py-3"
    >
      <div className="flex-1 min-w-0 space-y-1">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-sm font-medium text-foreground truncate">
            {entry.description || "Untitled entry"}
          </span>
          {isOpen ? (
            <Badge variant={isPaused ? "secondary" : "default"} className="text-[10px] uppercase font-semibold">
              {isPaused ? "Paused" : "Running"}
            </Badge>
          ) : null}
          {entry.entry_type === "manual" && (
            <Badge variant="outline" className="text-[10px] uppercase font-semibold">Manual</Badge>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
          <span>
            {formatTime(entry.start_time)} – {isOvernight ? `${endDate.toLocaleDateString([], { month: "short", day: "numeric" })} ` : ""}{entry.end_time ? formatTime(entry.end_time) : "now"}
          </span>
          {entry.task_title && <Badge variant="secondary" className="text-[10px]">{entry.task_title}</Badge>}
          {entry.project_name && <Badge variant="outline" className="text-[10px]">{entry.project_name}</Badge>}
        </div>
      </div>
      <span className="text-sm font-semibold text-foreground tabular-nums shrink-0">
        {formatHM(entryElapsedSeconds(entry, now))}
      </span>
      <div className="flex items-center gap-1 shrink-0">
        <Button variant="ghost" size="icon" className="h-8 w-8" onClick={onEdit} disabled={isOpen} title={isOpen ? "Stop the timer to edit this entry" : undefined} aria-label="Edit entry">
          <Pencil className="w-4 h-4" />
        </Button>
        <AlertDialog>
          <AlertDialogTrigger asChild>
            <Button variant="ghost" size="icon" className="h-8 w-8 text-destructive" aria-label="Delete entry">
              <Trash2 className="w-4 h-4" />
            </Button>
          </AlertDialogTrigger>
          <AlertDialogContent className="text-foreground">
            <AlertDialogHeader>
              <AlertDialogTitle>Delete time entry</AlertDialogTitle>
              <AlertDialogDescription>
                This will permanently delete this time entry. This action cannot be undone.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <AlertDialogAction onClick={onDelete}>Delete</AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>
    </motion.div>
  );
}
