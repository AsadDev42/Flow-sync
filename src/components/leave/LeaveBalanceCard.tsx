import { motion, useReducedMotion } from "framer-motion";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Wallet, WalletMinimal } from "lucide-react";
import type { LeaveBalanceSummary } from "@/lib/database.types";
import { leaveColorClasses } from "./leaveUtils";

interface LeaveBalanceCardProps {
  summary: LeaveBalanceSummary;
  /** Token colour key from the matching LeaveType (summary rows don't carry it). */
  colorKey?: string | null;
}

export default function LeaveBalanceCard({ summary, colorKey }: LeaveBalanceCardProps) {
  const reduceMotion = useReducedMotion();
  const colors = leaveColorClasses(colorKey);
  const noCap = summary.entitlement === null || summary.entitlement === undefined;
  const remaining = summary.remaining;
  const total = noCap ? null : (summary.entitlement ?? 0) + (summary.carry_over ?? 0) + (summary.adjustment ?? 0);
  const lowRemaining =
    !noCap && remaining !== null && remaining !== undefined && total !== null && total > 0 && remaining <= total * 0.2;
  const usedPct = !noCap && total !== null && total > 0 ? Math.min(100, Math.max(0, ((summary.used ?? 0) / total) * 100)) : 0;

  return (
    <motion.div
      layout
      initial={reduceMotion ? false : { opacity: 0, scale: 0.97 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ type: "spring", stiffness: 320, damping: 28, duration: 0.24 }}
    >
      <Card className="p-5 flex flex-col gap-3 relative overflow-hidden h-full">
        <div className={`absolute top-0 left-0 w-1 h-full ${colors.bar}`} />
        <div className="flex items-start justify-between gap-2">
          <h3 className="font-semibold text-foreground">{summary.type_name}</h3>
          <div className="flex items-center gap-1.5 shrink-0">
            {lowRemaining && (
              <Badge variant="destructive" className="text-[10px] uppercase font-semibold">Low</Badge>
            )}
            <Badge variant={summary.paid ? "secondary" : "outline"} className="text-[10px] uppercase font-semibold">
              {summary.paid ? <Wallet className="w-3 h-3 mr-1" /> : <WalletMinimal className="w-3 h-3 mr-1" />}
              {summary.paid ? "Paid" : "Unpaid"}
            </Badge>
          </div>
        </div>

        <div className="flex items-baseline gap-2">
          <span className={`text-4xl font-bold tracking-tight tabular-nums ${lowRemaining ? "text-destructive" : "text-foreground"}`}>
            {noCap ? "No cap" : remaining ?? "—"}
          </span>
          {!noCap && <span className="text-sm text-muted-foreground">days left</span>}
        </div>

        {!noCap && (
          <div className="w-full h-1.5 bg-muted rounded-full overflow-hidden" aria-hidden>
            <div className={`h-full ${lowRemaining ? "bg-destructive" : "bg-primary"}`} style={{ width: `${usedPct}%` }} />
          </div>
        )}

        <p className="text-xs text-muted-foreground leading-relaxed">
          {noCap
            ? "No fixed entitlement — requests are approved case by case."
            : `${summary.entitlement} entitled${summary.carry_over ? ` + ${summary.carry_over} carried over` : ""}${
                summary.adjustment ? ` ${summary.adjustment > 0 ? "+" : ""}${summary.adjustment} adjusted` : ""
              } · ${summary.used} used`}
          {summary.pending > 0 && <span className="text-foreground font-medium"> · {summary.pending} pending approval</span>}
        </p>
      </Card>
    </motion.div>
  );
}
