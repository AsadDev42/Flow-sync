import { useId, useState } from "react";
import { ArrowRight, Compass, X } from "lucide-react";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import type { UserRole } from "@/contexts/WorkspaceContext";

interface Step {
  label: string;
  detail: string;
  to: string;
}

const myTasks: Step = { label: "See my tasks", detail: "See what’s assigned to you.", to: "/tasks?scope=mine" };
const team: Step = { label: "Find my team", detail: "See who’s in the workspace.", to: "/settings?tab=team" };
const projects: Step = { label: "Open a project", detail: "See what it’s for and what needs doing.", to: "/projects" };
const roles: Step = { label: "Review team access", detail: "See what people can view and change.", to: "/settings?tab=permissions" };
const chat: Step = { label: "Browse channels", detail: "See how teams talk about their work.", to: "/channels" };
const files: Step = { label: "Find shared files", detail: "See files available to you.", to: "/files" };
const review: Step = { label: "Check work in review", detail: "Find tasks that need feedback.", to: "/tasks?scope=review" };
const tools: Step = { label: "Explore integrations", detail: "See which tools can connect to FlowSync.", to: "/integrations" };

const firstSteps: Record<UserRole, readonly Step[]> = {
  "Super Admin": [roles, team, tools],
  Owner: [projects, team, roles],
  Admin: [team, projects, review],
  Manager: [projects, review, chat],
  "Team Lead": [review, projects, chat],
  Member: [myTasks, projects, chat],
  Client: [projects, files, { label: "Check the calendar", detail: "See when your team is meeting.", to: "/calendar" }],
};

function guideKey(profileId: string) {
  return "flowsync:dashboard-start-here:v1:" + encodeURIComponent(profileId);
}

function readGuide(profileId: string) {
  try { return localStorage.getItem(guideKey(profileId)) !== "hidden"; }
  catch { return true; }
}

export default function StartHereGuide({ role, profileId }: { role: UserRole; profileId: string }) {
  const [shown, setShown] = useState(() => readGuide(profileId));
  const bodyId = useId();
  const titleId = useId();
  const steps = firstSteps[role] ?? firstSteps.Member;

  function toggle() {
    const next = !shown;
    setShown(next);
    try {
      if (next) localStorage.removeItem(guideKey(profileId));
      else localStorage.setItem(guideKey(profileId), "hidden");
    } catch { /* Dismissal still works until the page is reloaded. */ }
  }

  return (
    <div className={shown ? "space-y-3 rounded-xl border border-border bg-card p-3 sm:p-4" : "flex"}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        {shown && (
          <div className="min-w-0">
            <h2 id={titleId} className="flex items-center gap-2 font-semibold text-foreground">
              <Compass className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" /> Start here
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">This is a sample workspace. Pick any step to try it. Changes stay in this browser.</p>
          </div>
        )}
        <Button type="button" size="sm" variant={shown ? "ghost" : "outline"} aria-expanded={shown} aria-controls={bodyId} onClick={toggle} className="min-h-9 shrink-0 rounded-full">
          {shown ? <X className="mr-1.5 h-4 w-4" aria-hidden="true" /> : <Compass className="mr-1.5 h-4 w-4" aria-hidden="true" />}
          {shown ? "Hide guide" : "Start here"}
        </Button>
      </div>
      <section id={bodyId} hidden={!shown} aria-labelledby={shown ? titleId : undefined}>
        <ul className="grid gap-2 sm:grid-cols-3">
          {steps.map((step) => (
            <li key={step.to} className="min-w-0">
              <Link to={step.to} className="flex h-full items-center justify-between gap-2 rounded-lg border border-border bg-background p-2.5 text-left transition-colors hover:border-primary/40 hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                <span className="min-w-0">
                  <span className="block text-sm font-medium text-foreground">{step.label}</span>
                  <span className="block text-xs leading-relaxed text-muted-foreground">{step.detail}</span>
                </span>
                <ArrowRight className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
