import { motion, useReducedMotion } from "framer-motion";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  AlertCircle,
  CalendarDays,
  CheckCircle2,
  CreditCard,
  FolderOpen,
  Github,
  Info,
  Mail,
  Pencil,
  Plug,
  ShieldCheck,
  Slack,
  Unlink,
  Video,
  Webhook,
} from "lucide-react";
import type { IntegrationDef } from "@/lib/integrations";
import { effectiveStatus, maskSecret } from "@/lib/integrations";
import type { IntegrationRecord } from "@/lib/database.types";

const PROVIDER_ICONS: Record<string, typeof Plug> = {
  slack: Slack,
  google_calendar: CalendarDays,
  google_drive: FolderOpen,
  github: Github,
  zoom: Video,
  resend: Mail,
  stripe: CreditCard,
  webhook: Webhook,
};

function formatDate(value?: string | null): string {
  if (!value) return "";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

interface IntegrationCardProps {
  def: IntegrationDef;
  record: IntegrationRecord | null;
  catalogueOnly?: boolean;
  onConnect?: (def: IntegrationDef) => void;
  onVerify?: (def: IntegrationDef) => void;
  onEdit?: (def: IntegrationDef) => void;
  onDisconnect?: (def: IntegrationDef) => void;
}

export default function IntegrationCard({ def, record: connectedRecord, catalogueOnly = false, onConnect, onVerify, onEdit, onDisconnect }: IntegrationCardProps) {
  const record = catalogueOnly ? null : connectedRecord;
  const reduceMotion = useReducedMotion();
  const status = effectiveStatus(record);
  const Icon = PROVIDER_ICONS[def.id] ?? Plug;
  const verification = record?.config?.verification as
    | { status?: string; checked_at?: string; detail?: string }
    | undefined;
  const isConnected = status !== "not_connected";

  const statusChip = catalogueOnly ? (
    <Badge variant="outline" className="text-xs text-muted-foreground">Preview only</Badge>
  ) : status === "verified" ? (
      <Badge variant="outline" className="gap-1 text-xs font-medium bg-primary/10 border-primary/20 text-primary">
        <CheckCircle2 className="h-3 w-3" /> Verified
      </Badge>
    ) : status === "error" ? (
      <Badge variant="outline" className="gap-1 text-xs font-medium bg-destructive/10 border-destructive/20 text-destructive">
        <AlertCircle className="h-3 w-3" /> Check failed
      </Badge>
    ) : status === "configured" ? (
      <Badge variant="secondary" className="gap-1 text-xs font-medium">
        Configured
      </Badge>
    ) : (
      <Badge variant="outline" className="gap-1 text-xs font-medium text-muted-foreground">
        Not connected
      </Badge>
    );

  return (
    <motion.div
      layout
      initial={reduceMotion ? false : { opacity: 0, y: 4 }}
      animate={{ opacity: 1, y: 0 }}
      whileHover={reduceMotion ? undefined : { y: -2 }}
      transition={{ type: "spring", stiffness: 320, damping: 28, duration: 0.24 }}
      className="h-full"
    >
      <Card className="p-5 flex flex-col gap-3 h-full hover:bg-secondary/50 transition-colors">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-lg bg-primary/10 text-primary flex items-center justify-center shrink-0">
            <Icon className="w-5 h-5" />
          </div>
          <div className="flex-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm font-semibold text-foreground">{def.name}</h3>
              {statusChip}
              {!catalogueOnly && def.availability === "requires_live_backend" && (
                <Badge variant="outline" className="text-xs font-medium text-muted-foreground">
                  Needs live backend
                </Badge>
              )}
              {!catalogueOnly && def.availability === "coming_soon" && (
                <Badge variant="secondary" className="text-xs font-medium">
                  Coming soon
                </Badge>
              )}
            </div>
            <p className="text-xs text-muted-foreground mt-0.5">{def.category}</p>
          </div>
        </div>

        <p className="text-sm text-muted-foreground leading-relaxed">{def.description}</p>

        {record && def.fields.length > 0 && (
          <div className="space-y-1">
            {def.fields.map((field) => {
              const raw = record.config?.[field.key];
              if (raw === undefined || raw === null || raw === "") return null;
              const display = field.secret ? maskSecret(String(raw)) : String(raw);
              return (
                <p key={field.key} className="text-xs text-muted-foreground">
                  <span className="font-medium text-foreground">{field.label}:</span> {display}
                </p>
              );
            })}
          </div>
        )}

        {record && verification?.detail && (
          <p className="text-xs text-muted-foreground leading-relaxed">{verification.detail}</p>
        )}
        {record && verification?.checked_at && (
          <p className="text-xs text-muted-foreground">Last checked {formatDate(verification.checked_at)}</p>
        )}

        {record && def.verifyKind === "none" && (
          <p className="text-xs text-muted-foreground leading-relaxed">
            No automatic check runs for this integration in demo mode.
          </p>
        )}

        {!catalogueOnly && !isConnected && def.availability === "requires_live_backend" && def.unavailableNote && (
          <div className="flex gap-2 rounded-lg border border-border bg-muted/50 p-3">
            <Info className="w-4 h-4 text-muted-foreground shrink-0 mt-0.5" />
            <p className="text-xs text-muted-foreground leading-relaxed">{def.unavailableNote}</p>
          </div>
        )}
        {!catalogueOnly && !isConnected && def.availability === "coming_soon" && def.unavailableNote && (
          <div className="flex gap-2 rounded-lg border border-border bg-muted/50 p-3">
            <Info className="w-4 h-4 text-muted-foreground shrink-0 mt-0.5" />
            <p className="text-xs text-muted-foreground leading-relaxed">{def.unavailableNote}</p>
          </div>
        )}

        <div className="flex flex-wrap gap-2 mt-auto pt-1">
          {!catalogueOnly && !isConnected && def.availability === "connectable" && onConnect && (
            <Button size="sm" className="gap-1 text-xs" onClick={() => onConnect(def)}>
              <Plug className="w-3 h-3" /> Connect
            </Button>
          )}
          {isConnected && def.verifyKind !== "none" && onVerify && (
            <Button variant="outline" size="sm" className="gap-1 text-xs" onClick={() => onVerify(def)}>
              <ShieldCheck className="w-3 h-3" /> {status === "configured" ? "Verify" : "Verify again"}
            </Button>
          )}
          {isConnected && def.fields.length > 0 && onEdit && (
            <Button variant="outline" size="sm" className="gap-1 text-xs" onClick={() => onEdit(def)}>
              <Pencil className="w-3 h-3" /> Edit
            </Button>
          )}
          {isConnected && onDisconnect && (
            <Button
              variant="ghost"
              size="sm"
              className="gap-1 text-xs text-destructive hover:text-destructive hover:bg-destructive/10"
              onClick={() => onDisconnect(def)}
            >
              <Unlink className="w-3 h-3" /> Disconnect
            </Button>
          )}
        </div>
      </Card>
    </motion.div>
  );
}
