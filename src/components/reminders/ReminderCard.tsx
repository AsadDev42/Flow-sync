import { Link } from "react-router-dom";
import { reminderCalendarPath } from "./reminderLinks";
import { motion, useReducedMotion } from "framer-motion";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Calendar as CalendarIcon, Clock, Check, MoreVertical, Trash2, Edit, Plus, Repeat, AlarmClock } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";

import type { Reminder, SnoozePreset } from "./reminderUtils";
import { reminderBucket, reminderColorClasses, reminderDueDateTime } from "./reminderUtils";


// ── Card ─────────────────────────────────────────────────────────────────────

interface ReminderCardProps {
  reminder: Reminder;
  onComplete: () => void;
  onEdit: () => void;
  onDelete: () => void;
  onSnooze: (preset: SnoozePreset) => void;
  onResume: () => void;
  onDuplicate: () => void;
}

export default function ReminderCard({ reminder, onComplete, onEdit, onDelete, onSnooze, onResume, onDuplicate }: ReminderCardProps) {
  const reduceMotion = useReducedMotion();
  const colors = reminderColorClasses(reminder.color);
  const bucket = reminderBucket(reminder);
  const isCompleted = bucket === "completed";

  return (
    <motion.div
      layout={!reduceMotion}
      initial={reduceMotion ? false : { opacity: 0, scale: 0.97 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ type: "spring", stiffness: 320, damping: 28, duration: 0.24 }}
    >
      <Card className="p-4 flex flex-col gap-3 rounded-2xl bg-card group relative overflow-hidden h-full">
        <div className={`absolute top-0 left-0 w-1 h-full ${colors.bar}`} />
        <div className="flex items-start justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge variant="outline" className="text-[10px] uppercase font-semibold">{reminder.category || "Personal"}</Badge>
            {bucket === "overdue" && (
              <Badge variant="destructive" className="text-[10px] uppercase font-semibold">Overdue</Badge>
            )}
            {bucket === "snoozed" && (
              <Badge variant="secondary" className="text-[10px] uppercase font-semibold">
                <AlarmClock className="w-3 h-3 mr-1" /> Snoozed
              </Badge>
            )}
            {reminder.repeat_type && reminder.repeat_type !== "None" && (
              <Badge variant="secondary" className={`text-[10px] uppercase font-semibold ${colors.soft}`}>
                <Repeat className="w-3 h-3 mr-1" /> {reminder.repeat_type}
              </Badge>
            )}
          </div>
          <DropdownMenu modal={false}>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon" className="h-10 w-10 -mt-2 -mr-2 shrink-0" aria-label={`Actions for ${reminder.title}`}><MoreVertical className="w-4 h-4" /></Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {!isCompleted && (
                <>
                  <DropdownMenuItem onClick={() => onSnooze("hour")}><Clock className="w-4 h-4 mr-2" /> Snooze 1 hour</DropdownMenuItem>
                  <DropdownMenuItem onClick={() => onSnooze("tomorrow")}><Clock className="w-4 h-4 mr-2" /> Snooze until tomorrow, 9 AM</DropdownMenuItem>
                </>
              )}
              <DropdownMenuItem onClick={onEdit}><Edit className="w-4 h-4 mr-2" /> Edit</DropdownMenuItem>
              <DropdownMenuItem onClick={onDuplicate}><Plus className="w-4 h-4 mr-2" /> Duplicate</DropdownMenuItem>
              <DropdownMenuItem onClick={() => {
                if (window.confirm("Delete reminder?")) onDelete();
              }} className="text-destructive"><Trash2 className="w-4 h-4 mr-2" /> Delete</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
        <div>
          <h3 className={`break-words font-semibold text-foreground line-clamp-2 ${isCompleted ? "line-through text-muted-foreground" : ""}`}>{reminder.title}</h3>
          {reminder.description && <p className="text-sm text-muted-foreground line-clamp-2 mt-1">{reminder.description}</p>}
          {bucket === "snoozed" && reminder.snoozed_until && (
            <p className="text-xs text-muted-foreground mt-1">
              Snoozed until {new Date(reminder.snoozed_until).toLocaleString()}
            </p>
          )}
        </div>
        <div className="mt-auto pt-3 flex items-center justify-between text-xs text-muted-foreground border-t border-border/50">
          <div className={`flex items-center gap-1 ${bucket === "overdue" ? "text-destructive font-medium" : ""}`}>
            <CalendarIcon className="w-3.5 h-3.5" />
            {reminderDueDateTime(reminder).toLocaleDateString()}
          </div>
          {reminder.due_time && (
            <div className="flex items-center gap-1">
              <Clock className="w-3.5 h-3.5" />
              {reminder.due_time.substring(0, 5)}
            </div>
          )}
        </div>
        {!isCompleted && (
          <div className="flex flex-wrap gap-1">
            <Button asChild variant="ghost" size="sm" className="min-h-10">
              <Link to={reminderCalendarPath(reminder.id, reminder.due_date)}>View on Calendar</Link>
            </Button>
            {bucket === "snoozed" && (
              <Button variant="ghost" size="sm" className="min-h-10" onClick={onResume}>End snooze</Button>
            )}
            <Button variant="ghost" size="sm" className="min-h-10" onClick={onComplete}>
              <Check aria-hidden className="mr-1.5 h-4 w-4" /> Complete
            </Button>
          </div>
        )}
      </Card>
    </motion.div>
  );
}
