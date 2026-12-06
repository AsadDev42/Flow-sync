import { ArrowRight } from "lucide-react";
import { Link } from "react-router-dom";
import type { UserRole } from "@/contexts/WorkspaceContext";
import { actionMetric, roleHome, assignedApprovalAction, type HomeMetrics } from "./roleHomeModel";

export default function RoleHome({ role, metrics, hasAssignedApprovals = false }: { role: UserRole; metrics: HomeMetrics; hasAssignedApprovals?: boolean }) {
  const home = roleHome(role);
  const PrimaryIcon = home.primary.icon;
  const primaryMetric = actionMetric(home.primary, metrics);
  const shortcuts = hasAssignedApprovals && !home.shortcuts.some((item) => item.to === assignedApprovalAction.to)
    ? [assignedApprovalAction, ...home.shortcuts]
    : home.shortcuts;

  return (
    <section aria-labelledby="role-home-title" className="grid min-w-0 gap-3 xl:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
      <div className="flex min-w-0 flex-col rounded-2xl border border-primary/20 bg-primary/[0.04] p-4 sm:p-6">
        <div className="mb-3 flex items-center gap-2">
          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary"><PrimaryIcon aria-hidden="true" className="h-4 w-4" /></span>
          <span className="text-xs font-medium text-primary">{role}</span>
        </div>
        <h2 id="role-home-title" className="text-xl font-semibold tracking-tight text-foreground sm:text-2xl">{home.title}</h2>
        <p className="mb-4 mt-1.5 max-w-xl text-sm leading-relaxed text-muted-foreground">{home.description}</p>
        <Link to={home.primary.to} className="group mt-auto flex min-h-12 max-w-lg items-center gap-3 rounded-xl border border-primary/20 bg-card px-3 py-2.5 transition-colors hover:border-primary/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-semibold text-foreground">{home.primary.label}</span>
            <span className="block text-xs leading-relaxed text-muted-foreground">{home.primary.detail}</span>
          </span>
          {primaryMetric !== null && <span className="rounded-full bg-primary/10 px-2.5 py-1 text-sm font-semibold tabular-nums text-primary">{primaryMetric}</span>}
          <ArrowRight aria-hidden="true" className="h-4 w-4 shrink-0 text-primary" />
        </Link>
      </div>
      <div className="grid min-w-0 gap-2 sm:grid-cols-3 xl:grid-cols-1">
        {shortcuts.map((action) => {
          const Icon = action.icon;
          const value = actionMetric(action, metrics);
          return (
            <Link key={action.to} to={action.to} className="group flex min-h-14 min-w-0 items-center gap-3 rounded-xl border border-border bg-card p-3 transition-colors hover:border-primary/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:items-start xl:items-center">
              <Icon aria-hidden="true" className="h-4 w-4 shrink-0 text-primary" />
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-semibold leading-tight">{action.label}</span>
                <span className="mt-0.5 block text-xs leading-snug text-muted-foreground">{action.detail}</span>
              </span>
              {value !== null && <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-xs font-medium tabular-nums">{value}</span>}
              <ArrowRight aria-hidden="true" className="hidden h-3.5 w-3.5 shrink-0 text-muted-foreground group-hover:text-primary xl:block" />
            </Link>
          );
        })}
      </div>
    </section>
  );
}

