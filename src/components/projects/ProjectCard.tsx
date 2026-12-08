import { isOverdueTask, taskDateLocal } from "@/lib/taskStatus";
import { motion, useReducedMotion } from "framer-motion";
import {
  Archive,
  ArchiveRestore,
  CalendarDays,
  Copy,
  MoreHorizontal,
  Pencil,
  Trash2,
  Users,
} from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Progress } from "@/components/ui/progress";
import type { Project } from "@/lib/database.types";
import { cn } from "@/lib/utils";

export interface ProjectCardMember {
  user_id: string;
  profiles?: { name?: string | null; avatar_url?: string | null } | null;
}

export interface ProjectProgress {
  total: number;
  done: number;
  percent: number;
}

export interface ProjectCardProps {
  project: Project;
  clientName?: string;
  managementAvailable?: boolean;
  canEdit?: boolean;
  canDuplicate?: boolean;
  canDelete?: boolean;
  progress: ProjectProgress;
  members: ProjectCardMember[];
  /** Stagger index for the mount animation. */
  index?: number;
  onOpen: (project: Project) => void;
  onEdit: (project: Project) => void;
  onDelete: (project: Project) => void;
  onDuplicate: (project: Project) => void;
  onArchive: (project: Project) => void;
}

const STATUS_STYLES: Record<string, string> = {
  Active: "bg-primary/10 text-primary border-primary/20",
  Planning: "bg-secondary text-secondary-foreground border-border",
  Review: "bg-amber-500/10 text-amber-800 dark:text-amber-600 border-amber-500/20",
  "On Hold": "bg-orange-500/10 text-orange-800 dark:text-orange-600 border-orange-500/20",
  Completed: "bg-emerald-500/10 text-emerald-800 dark:text-emerald-600 border-emerald-500/20",
  Archived: "bg-muted text-muted-foreground border-border",
};

const PRIORITY_STYLES: Record<string, string> = {
  Urgent: "bg-destructive/10 text-destructive border-destructive/20",
  High: "bg-orange-500/10 text-orange-800 dark:text-orange-600 border-orange-500/20",
  Normal: "bg-secondary text-secondary-foreground border-border",
  Low: "bg-muted text-muted-foreground border-border",
};

function initials(name?: string | null) {
  if (!name) return "?";
  return name
    .split(" ")
    .map((part) => part[0])
    .filter(Boolean)
    .slice(0, 2)
    .join("")
    .toUpperCase();
}

function formatDueDate(dueDate?: string) {
  if (!dueDate) return "No due date";
  const date = taskDateLocal(dueDate);
  if (Number.isNaN(date.getTime())) return "No due date";
  return date.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}

export default function ProjectCard({
  project,
  clientName,
  managementAvailable = true,
  canEdit = managementAvailable,
  canDuplicate = managementAvailable,
  canDelete = managementAvailable,
  progress,
  members,
  index = 0,
  onOpen,
  onEdit,
  onDelete,
  onDuplicate,
  onArchive,
}: ProjectCardProps) {
  const reduceMotion = useReducedMotion();
  const archived = project.is_archived === true;
  const status = archived ? "Archived" : project.status || "Planning";
  const priority = project.priority || "Normal";
  const visibleMembers = members.slice(0, 4);
  const extraMembers = members.length - visibleMembers.length;
  const overdue =
    !archived &&
    status !== "Completed" &&
    !!project.due_date &&
    isOverdueTask({ due_date: project.due_date });

  return (
    <motion.div
      initial={reduceMotion ? false : { opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: reduceMotion ? 0 : 0.22, ease: [0.2, 0.65, 0.3, 1], delay: reduceMotion ? 0 : Math.min(index * 0.025, 0.1) }}
      className="h-full"
    >
      <Card
        className={cn(
          "group h-full cursor-pointer p-4 transition-colors hover:border-primary/40 focus-within:border-primary/40 sm:p-5",
          archived && "opacity-75",
        )}
        onClick={() => onOpen(project)}
      >
        <div className="mb-4 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="mb-3 flex flex-wrap items-center gap-2">
              <Badge variant="outline" className={STATUS_STYLES[status] ?? STATUS_STYLES.Planning}>
                {status === "Review" ? "In Review" : status}
              </Badge>
              <Badge variant="outline" className={PRIORITY_STYLES[priority] ?? PRIORITY_STYLES.Normal}>
                {priority}
              </Badge>
            </div>
            <h3 className="text-lg font-semibold leading-snug text-foreground">
              <button type="button" className="text-left [overflow-wrap:anywhere] transition-colors group-hover:text-primary focus-visible:rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                onClick={(event) => { event.stopPropagation(); onOpen(project); }}>
                {project.name}
              </button>
            </h3>
            {clientName && <p className="truncate text-xs text-muted-foreground">{clientName}</p>}
            {project.description ? (
              <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">{project.description}</p>
            ) : null}
          </div>

          <div onClick={(e) => e.stopPropagation()}>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="icon" className="text-muted-foreground hover:text-foreground" aria-label={`Actions for ${project.name}`}>
                  <MoreHorizontal className="h-5 w-5" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-52">
                {!managementAvailable && <p className="px-2 py-1 text-xs text-muted-foreground">Project manager access required.</p>}
                <DropdownMenuItem disabled={!canEdit} onClick={() => onEdit(project)}>
                  <Pencil className="mr-2 h-4 w-4" /> Edit Project
                </DropdownMenuItem>
                <DropdownMenuItem disabled={!canDuplicate} onClick={() => onDuplicate(project)}>
                  <Copy className="mr-2 h-4 w-4" /> Duplicate
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem disabled={!canEdit} onClick={() => onArchive(project)}>
                  {archived ? (
                    <>
                      <ArchiveRestore className="mr-2 h-4 w-4" /> Unarchive
                    </>
                  ) : (
                    <>
                      <Archive className="mr-2 h-4 w-4" /> Archive
                    </>
                  )}
                </DropdownMenuItem>
                <DropdownMenuItem className="text-destructive focus:text-destructive" disabled={!canDelete} onClick={() => onDelete(project)}>
                  <Trash2 className="mr-2 h-4 w-4" /> Delete
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>

        <div className="space-y-4">
          <div>
            <div className="mb-2 flex items-center justify-between text-sm">
              <span className="text-muted-foreground">Progress</span>
              <span className="font-medium text-foreground">{progress.percent}%</span>
            </div>
            <Progress aria-label={`${project.name} progress`} value={progress.percent} className="h-2" />
            <p className="mt-2 text-xs text-muted-foreground">
              {progress.done} of {progress.total} tasks done
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
            <div className="flex items-center gap-2">
              {visibleMembers.length > 0 ? (
                <div className="flex -space-x-2">
                  {visibleMembers.map((member) => (
                    <Avatar key={member.user_id} className="h-7 w-7 border-2 border-background" title={member.profiles?.name ?? undefined}>
                      {member.profiles?.avatar_url ? (
                        <AvatarImage src={member.profiles.avatar_url} alt={member.profiles?.name ?? "Project member"} />
                      ) : null}
                      <AvatarFallback className="bg-primary/10 text-[10px] font-semibold text-primary">
                        {initials(member.profiles?.name)}
                      </AvatarFallback>
                    </Avatar>
                  ))}
                  {extraMembers > 0 && (
                    <span className="flex h-7 w-7 items-center justify-center rounded-full border-2 border-background bg-muted text-[10px] font-semibold text-muted-foreground">
                      +{extraMembers}
                    </span>
                  )}
                </div>
              ) : (
                <Users className="h-4 w-4 text-muted-foreground" />
              )}
              <span className="text-sm text-muted-foreground">
                {members.length} {members.length === 1 ? "member" : "members"}
              </span>
            </div>
            <div className={cn("flex items-center gap-2 text-sm", overdue ? "font-medium text-destructive" : "text-muted-foreground")}>
              <CalendarDays className="h-4 w-4" />
              <span>{formatDueDate(project.due_date)}</span>
            </div>
          </div>
        </div>
      </Card>
    </motion.div>
  );
}
