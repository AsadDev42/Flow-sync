import { isOverdueTask, taskDateLocal } from "@/lib/taskStatus";
import { motion } from "framer-motion";
import { Calendar, Copy, GripVertical, MoreHorizontal, Trash } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";

export type KanbanTask = {
  id: string;
  title: string;
  description?: string | null;
  status: string;
  priority: "Low" | "Medium" | "High" | "Urgent" | string;
  assignee_id?: string | null;
  due_date?: string | null;
  project_id: string;
  workspace_id?: string | null;
  column_id?: string | null;
  tags?: string[];
  position?: number;
  profiles?: { name?: string; avatar_url?: string } | null;
  [key: string]: any;
};

export interface KanbanCardProps {
  task: KanbanTask;
  assigneeName?: string;
  assigneeAvatar?: string;
  onClick?: (task: KanbanTask) => void;
  onDuplicate?: (task: KanbanTask) => void;
  onDelete?: (task: KanbanTask) => void;
  isDone?: boolean;
  /** Bind dnd-kit to an explicit handle, not to the task's open control. */
  dragHandleProps?: React.ButtonHTMLAttributes<HTMLButtonElement>;
  dragHandleRef?: React.Ref<HTMLButtonElement>;
  isDragging?: boolean;
}

// The destructive token is a filled-control color, not readable warning text on a dark card.
const boardWarningText = "text-red-700 dark:text-red-300";

function priorityClasses(priority: string) {
  switch (priority) {
    case "Urgent":
      return `${boardWarningText} bg-red-100 dark:bg-red-950/70`;
    case "High":
      return `${boardWarningText} bg-red-50 dark:bg-red-950/35`;
    case "Medium":
      return "bg-secondary text-secondary-foreground";
    default:
      return "text-muted-foreground bg-muted";
  }
}

function isOverdue(task: KanbanTask, isDone?: boolean) {
  if (!task.due_date || isDone) return false;
  return isOverdueTask(task);
}

export default function KanbanCard({
  task,
  assigneeName,
  assigneeAvatar,
  onClick,
  onDuplicate,
  onDelete,
  isDone,
  dragHandleProps,
  dragHandleRef,
  isDragging,
}: KanbanCardProps) {
  const overdue = isOverdue(task, isDone);
  const displayAssignee = assigneeName || task.profiles?.name;
  const displayAvatar = assigneeAvatar || task.profiles?.avatar_url;
  const initials = displayAssignee
    ? displayAssignee.split(" ").map((p) => p[0]).join("").slice(0, 2).toUpperCase()
    : "";

  return (
    <motion.div
      initial={{ opacity: 0, y: 4 }}
      animate={{ opacity: isDragging ? 0.4 : 1, y: 0 }}
      transition={{ type: "spring", stiffness: 400, damping: 30, duration: 0.25 }}
      className={cn(
        "relative isolate p-4 rounded-2xl bg-card border border-border shadow-sm transition-colors",
        onClick && "hover:border-primary/50 focus-within:border-primary/50",
        isDone && "opacity-75"
      )}
      data-testid="kanban-card"
    >
      <div className="flex items-start justify-between mb-2 gap-2">
        <Badge variant="outline" className={cn("text-[11px] font-medium border-0 px-2 py-0.5", priorityClasses(task.priority || "Medium"))}>
          {task.priority || "Medium"}
        </Badge>
        <div className="flex shrink-0 items-center gap-1">
          {dragHandleProps && (
            <Button
              {...dragHandleProps}
              ref={dragHandleRef}
              type="button"
              variant="ghost"
              size="icon"
              aria-label={`Drag task: ${task.title}`}
              className="relative z-10 -mt-2 h-11 w-11 touch-none cursor-grab active:cursor-grabbing text-muted-foreground hover:text-foreground sm:h-8 sm:w-8"
            >
              <GripVertical className="h-4 w-4" aria-hidden="true" />
            </Button>
          )}
          {(onDuplicate || onDelete) && (
            <DropdownMenu modal={false}>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={`Actions for ${task.title}`}
                  className="relative z-10 -mr-2 -mt-2 h-11 w-11 text-muted-foreground hover:text-foreground shrink-0 sm:h-8 sm:w-8"
                >
                  <MoreHorizontal className="w-4 h-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                {onClick && <DropdownMenuItem onSelect={() => onClick(task)}>Open task</DropdownMenuItem>}
                {onDuplicate && (
                  <DropdownMenuItem onSelect={() => onDuplicate(task)}>
                    <Copy className="w-4 h-4 mr-2" /> Duplicate
                  </DropdownMenuItem>
                )}
                {onDelete && (
                  <>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem className="text-destructive" onSelect={() => onDelete(task)}>
                      <Trash className="w-4 h-4 mr-2" /> Delete
                    </DropdownMenuItem>
                  </>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </div>
      </div>

      <h4 className={cn("text-sm font-semibold text-foreground leading-snug mb-1 break-words", isDone && "line-through text-muted-foreground")}>
        {onClick ? (
          <button
            type="button"
            onClick={() => onClick(task)}
            className="w-full rounded-sm text-left hover:underline focus-visible:outline-none focus-visible:underline after:absolute after:inset-0 after:z-0 after:cursor-pointer after:rounded-2xl focus-visible:after:ring-2 focus-visible:after:ring-ring"
          >
            {task.title}
          </button>
        ) : task.title}
      </h4>
      {task.description ? (
        <p className="text-xs text-muted-foreground line-clamp-2 mb-2">{task.description}</p>
      ) : null}

      {task.tags && task.tags.length > 0 && (
        <div className="flex flex-wrap gap-1.5 mb-3">
          {task.tags.map((tag) => (
            <Badge key={tag} variant="secondary" className="bg-muted text-muted-foreground text-[10px] px-2 py-0.5 border-0 font-medium">
              {tag}
            </Badge>
          ))}
        </div>
      )}

      <div className="flex items-center justify-between pt-3 border-t border-border/50">
        <div className={cn("flex items-center gap-1 text-xs font-medium", overdue ? boardWarningText : "text-muted-foreground")}>
          {task.due_date ? (
            <>
              <Calendar className="w-3.5 h-3.5" />
              <span>{taskDateLocal(task.due_date).toLocaleDateString(undefined, { month: "short", day: "numeric" })}{overdue ? " · Overdue" : ""}</span>
            </>
          ) : (
            <span />
          )}
        </div>
        {displayAssignee && (
          <div className="flex items-center gap-1.5" title={displayAssignee}>
            <Avatar className="h-6 w-6">
              {displayAvatar ? <AvatarImage src={displayAvatar} alt={displayAssignee} /> : null}
              <AvatarFallback className="text-[10px]">{initials}</AvatarFallback>
            </Avatar>
            <span className="text-xs text-muted-foreground max-w-[90px] truncate hidden xl:inline">{displayAssignee}</span>
          </div>
        )}
      </div>
    </motion.div>
  );
}
