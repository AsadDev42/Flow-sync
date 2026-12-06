import { Link } from "react-router-dom";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import { useToast } from "@/hooks/use-toast";
import { db } from "@/lib/db";
import { backendMode } from "@/lib/backend";
import {
  INTEGRATION_CATALOGUE,
  WEBHOOK_EVENTS,
  catalogueById,
  effectiveStatus,
  type IntegrationDef,
} from "@/lib/integrations";
import type { ApiKeyRecord, IntegrationRecord } from "@/lib/database.types";
import { copyToClipboard } from "@/lib/utils";
import IntegrationCard from "@/components/integrations/IntegrationCard";
import {
  AlertCircle,
  CheckCircle2,
  Copy,
  KeyRound,
  Mail,
  Plus,
  RefreshCw,
  Search,
  Send,
  Trash2,
  Webhook,
  Zap,
} from "lucide-react";

function formatDate(value?: string | null): string {
  if (!value) return "—";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

export default function Integrations() {
  const { activeWorkspace } = useWorkspace();
  const { toast } = useToast();
  const workspaceId = activeWorkspace?.id;

  const [records, setRecords] = useState<IntegrationRecord[]>([]);
  const [webhooks, setWebhooks] = useState<IntegrationRecord[]>([]);
  const [apiKeys, setApiKeys] = useState<ApiKeyRecord[]>([]);
  const [emailState, setEmailState] = useState<{ state: string; record: IntegrationRecord | null } | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("All");

  const [formDef, setFormDef] = useState<IntegrationDef | null>(null);
  const [formMode, setFormMode] = useState<"connect" | "edit">("connect");
  const [formValues, setFormValues] = useState<Record<string, string>>({});
  const [formSaving, setFormSaving] = useState(false);

  const [disconnectDef, setDisconnectDef] = useState<IntegrationDef | null>(null);
  const [verifyingId, setVerifyingId] = useState<string | null>(null);

  const [webhookDialogOpen, setWebhookDialogOpen] = useState(false);
  const [webhookName, setWebhookName] = useState("");
  const [webhookUrl, setWebhookUrl] = useState("");
  const [webhookEvents, setWebhookEvents] = useState<string[]>([]);
  const [webhookSaving, setWebhookSaving] = useState(false);
  const [deleteWebhookTarget, setDeleteWebhookTarget] = useState<IntegrationRecord | null>(null);
  const [testingWebhookId, setTestingWebhookId] = useState<string | null>(null);

  const [apiKeyDialogOpen, setApiKeyDialogOpen] = useState(false);
  const [apiKeyName, setApiKeyName] = useState("");
  const [apiKeySaving, setApiKeySaving] = useState(false);
  const [revokeKeyTarget, setRevokeKeyTarget] = useState<ApiKeyRecord | null>(null);
  const [regenerateKeyTarget, setRegenerateKeyTarget] = useState<ApiKeyRecord | null>(null);

  const [secretDialog, setSecretDialog] = useState<{ title: string; secret: string; note: string } | null>(null);

  const load = useCallback(async () => {
    if (!workspaceId) return;
    setLoading(true);
    setLoadError(null);
    try {
      const [list, wh, keys, email] = await Promise.all([
        db.integrations.list(workspaceId),
        db.integrations.listWebhooks(workspaceId),
        db.apiKeys.list(workspaceId),
        db.integrations.emailStatus(workspaceId),
      ]);
      setRecords(list.filter((r) => r.provider !== "webhook"));
      setWebhooks(wh);
      setApiKeys(keys);
      setEmailState(email);
    } catch (err: any) {
      setLoadError(err?.message ?? "Failed to load integrations.");
    } finally {
      setLoading(false);
    }
  }, [workspaceId]);

  useEffect(() => {
    load();
  }, [load]);

  const recordByProvider = useMemo(() => {
    const map = new Map<string, IntegrationRecord>();
    for (const r of records) map.set(r.provider, r);
    return map;
  }, [records]);

  const categories = useMemo(() => {
    const cats = Array.from(new Set(INTEGRATION_CATALOGUE.map((d) => d.category)));
    return ["All", ...cats];
  }, []);

  const filtered = useMemo(
    () =>
      INTEGRATION_CATALOGUE.filter((def) => {
        const matchesSearch =
          def.name.toLowerCase().includes(search.toLowerCase()) ||
          def.description.toLowerCase().includes(search.toLowerCase());
        const matchesCategory = category === "All" ? true : def.category === category;
        return matchesSearch && matchesCategory;
      }),
    [search, category],
  );

  const verifiedCount = records.filter((r) => effectiveStatus(r) === "verified").length;
  const configuredCount = records.filter((r) => {
    const s = effectiveStatus(r);
    return s === "configured" || s === "error";
  }).length;
  const activeKeyCount = apiKeys.filter((k) => k.status === "active").length;

  const openForm = (def: IntegrationDef, mode: "connect" | "edit") => {
    const existing = recordByProvider.get(def.id);
    const values: Record<string, string> = {};
    for (const field of def.fields) {
      const v = mode === "edit" ? existing?.config?.[field.key] : undefined;
      values[field.key] = v !== undefined && v !== null ? String(v) : "";
    }
    setFormDef(def);
    setFormMode(mode);
    setFormValues(values);
  };

  const handleFormSubmit = async () => {
    if (!formDef || !workspaceId) return;
    setFormSaving(true);
    try {
      const config: Record<string, string> = { ...formValues };
      const saved =
        formMode === "edit"
          ? await db.integrations.updateConfig(workspaceId, formDef.id, config)
          : await db.integrations.connect(workspaceId, formDef.id, config);
      setRecords((prev) => {
        const next = prev.filter((r) => r.provider !== saved.provider);
        return [...next, saved];
      });
      if (formDef.id === "resend") {
        const email = await db.integrations.emailStatus(workspaceId).catch(() => null);
        if (email) setEmailState(email);
      }
      toast({
        title: formMode === "edit" ? `${formDef.name} updated` : `${formDef.name} configured`,
        description: "Configuration saved. Run Verify to check the connection where a check is available.",
      });
      setFormDef(null);
    } catch (err: any) {
      toast({ title: "Couldn't save", description: err?.message ?? "Failed to save the configuration.", variant: "destructive" });
    } finally {
      setFormSaving(false);
    }
  };

  const handleVerify = async (def: IntegrationDef) => {
    if (!workspaceId) return;
    setVerifyingId(def.id);
    try {
      const updated = await db.integrations.verify(workspaceId, def.id);
      setRecords((prev) => prev.map((r) => (r.provider === updated.provider ? updated : r)));
      const outcome = (updated.config?.verification as { status?: string; detail?: string } | undefined)?.status;
      const detail = (updated.config?.verification as { detail?: string } | undefined)?.detail;
      if (outcome === "verified") {
        toast({ title: `${def.name} verified`, description: detail ?? "The check passed." });
      } else if (outcome === "failed") {
        toast({ title: `${def.name} check failed`, description: detail ?? "The check did not pass.", variant: "destructive" });
      } else {
        toast({ title: `Couldn't check ${def.name}`, description: detail ?? "The check was inconclusive — this doesn't prove the credentials are wrong." });
      }
      if (def.id === "resend") {
        const email = await db.integrations.emailStatus(workspaceId).catch(() => null);
        if (email) setEmailState(email);
      }
    } catch (err: any) {
      toast({ title: "Verification failed", description: err?.message ?? "Failed to run the check.", variant: "destructive" });
    } finally {
      setVerifyingId(null);
    }
  };

  const handleDisconnect = async () => {
    if (!disconnectDef || !workspaceId) return;
    const def = disconnectDef;
    setDisconnectDef(null);
    try {
      await db.integrations.disconnect(workspaceId, def.id);
      setRecords((prev) => prev.filter((r) => r.provider !== def.id));
      if (def.id === "resend") setEmailState({ state: "not_connected", record: null });
      toast({ title: `${def.name} disconnected`, description: "The configuration has been removed from this workspace." });
    } catch (err: any) {
      toast({ title: "Couldn't disconnect", description: err?.message ?? "Failed to disconnect.", variant: "destructive" });
    }
  };

  const handleCreateWebhook = async () => {
    if (!workspaceId) return;
    setWebhookSaving(true);
    try {
      const { record, signingSecret } = await db.integrations.createWebhook(workspaceId, {
        name: webhookName.trim() || "Webhook",
        url: webhookUrl.trim(),
        events: webhookEvents,
      });
      setWebhooks((prev) => [...prev, record]);
      setWebhookDialogOpen(false);
      setWebhookName("");
      setWebhookUrl("");
      setWebhookEvents([]);
      setSecretDialog({
        title: "Webhook signing secret",
        secret: signingSecret,
        note: "Store this secret now — it won't be shown again. Only its hash is stored in Flow-sync.",
      });
    } catch (err: any) {
      toast({ title: "Couldn't create webhook", description: err?.message ?? "Failed to create the webhook.", variant: "destructive" });
    } finally {
      setWebhookSaving(false);
    }
  };

  const handleTestWebhook = async (hook: IntegrationRecord) => {
    if (!workspaceId) return;
    setTestingWebhookId(hook.id);
    try {
      const updated = await db.integrations.testWebhook(workspaceId, hook.id);
      setWebhooks((prev) => prev.map((w) => (w.id === updated.id ? updated : w)));
      const outcome = (updated.config?.verification as { status?: string; detail?: string } | undefined)?.status;
      const detail = (updated.config?.verification as { detail?: string } | undefined)?.detail;
      if (outcome === "verified") {
        toast({ title: "Test event accepted", description: detail ?? "The endpoint accepted the test event." });
      } else if (outcome === "failed") {
        toast({ title: "Test event failed", description: detail ?? "The endpoint did not accept the test event.", variant: "destructive" });
      } else {
        toast({ title: "Couldn't test webhook", description: detail ?? "The endpoint couldn't be reached from the browser — that doesn't prove the URL is wrong." });
      }
    } catch (err: any) {
      toast({ title: "Test failed", description: err?.message ?? "Failed to test the webhook.", variant: "destructive" });
    } finally {
      setTestingWebhookId(null);
    }
  };

  const handleDeleteWebhook = async () => {
    if (!deleteWebhookTarget || !workspaceId) return;
    const target = deleteWebhookTarget;
    setDeleteWebhookTarget(null);
    try {
      await db.integrations.deleteWebhook(workspaceId, target.id);
      setWebhooks((prev) => prev.filter((w) => w.id !== target.id));
      toast({ description: "Webhook deleted." });
    } catch (err: any) {
      toast({ title: "Couldn't delete webhook", description: err?.message ?? "Failed to delete the webhook.", variant: "destructive" });
    }
  };

  const handleCreateApiKey = async () => {
    if (!workspaceId) return;
    setApiKeySaving(true);
    try {
      const { record, secret } = await db.apiKeys.create(workspaceId, apiKeyName.trim());
      setApiKeys((prev) => [record, ...prev]);
      setApiKeyDialogOpen(false);
      setApiKeyName("");
      setSecretDialog({
        title: "API key created",
        secret,
        note: "Copy this key now — it won't be shown again. Flow-sync stores only a SHA-256 hash of it.",
      });
    } catch (err: any) {
      toast({ title: "Couldn't create API key", description: err?.message ?? "Failed to create the API key.", variant: "destructive" });
    } finally {
      setApiKeySaving(false);
    }
  };

  const handleRevokeApiKey = async () => {
    if (!revokeKeyTarget || !workspaceId) return;
    const target = revokeKeyTarget;
    setRevokeKeyTarget(null);
    try {
      const updated = await db.apiKeys.revoke(workspaceId, target.id);
      setApiKeys((prev) => prev.map((k) => (k.id === updated.id ? updated : k)));
      toast({ description: "API key revoked." });
    } catch (err: any) {
      toast({ title: "Couldn't revoke key", description: err?.message ?? "Failed to revoke the API key.", variant: "destructive" });
    }
  };

  const handleRegenerateApiKey = async () => {
    if (!regenerateKeyTarget || !workspaceId) return;
    const target = regenerateKeyTarget;
    setRegenerateKeyTarget(null);
    try {
      const { record, secret } = await db.apiKeys.regenerate(workspaceId, target.id);
      setApiKeys((prev) => [record, ...prev.map((k) => (k.id === target.id ? { ...k, status: "revoked" as const } : k))]);
      setSecretDialog({
        title: "API key regenerated",
        secret,
        note: "The old key is invalidated. Copy this new key now — it won't be shown again.",
      });
      toast({ description: "Old key invalidated. New key created." });
    } catch (err: any) {
      toast({ title: "Couldn't regenerate key", description: err?.message ?? "Failed to regenerate the API key.", variant: "destructive" });
    }
  };

  const resendDef = catalogueById("resend");

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-4xl font-bold tracking-tight text-foreground mb-2">Integrations</h1>
        <p className="text-muted-foreground text-lg">
          A small set of real integrations for Flow-sync. A connection is only shown as verified after a real check passes.
        </p>
      </div>

      <section aria-labelledby="workspace-tools" className="space-y-3">
        <h2 id="workspace-tools" className="text-lg font-semibold tracking-tight">Built-in workspace tools</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <Link to="/ai" className="block rounded-xl border border-border bg-card p-4 hover:border-primary/40 focus-visible:ring-2 focus-visible:ring-ring">
            <h3 className="font-semibold">AI Assistant</h3>
            <p className="mt-1 text-sm text-muted-foreground">Ask about workspace tasks, projects, and schedules.</p>
          </Link>
          <Link to="/sops" className="block rounded-xl border border-border bg-card p-4 hover:border-primary/40 focus-visible:ring-2 focus-visible:ring-ring">
            <h3 className="font-semibold">SOPs &amp; knowledge</h3>
            <p className="mt-1 text-sm text-muted-foreground">Write, find, and share your team’s procedures.</p>
          </Link>
        </div>
      </section>

      {backendMode === "local" && (
        <div className="flex gap-3 rounded-xl border border-border bg-muted/50 p-4">
          <AlertCircle className="w-5 h-5 text-muted-foreground shrink-0 mt-0.5" />
          <p className="text-sm text-muted-foreground leading-relaxed">
            Demo mode: OAuth integrations (Slack, Google Calendar, Google Drive) can't be connected here — they need the
            live backend. Use sample values in this demo, not real API keys.
          </p>
        </div>
      )}

      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {[
          { label: "Verified", value: verifiedCount },
          { label: "Configured", value: configuredCount },
          { label: "Webhooks", value: webhooks.length },
          { label: "API keys (active)", value: activeKeyCount },
        ].map((stat) => (
          <Card key={stat.label} className="p-4 text-center">
            <div className="text-3xl font-bold mb-1 text-foreground">{stat.value}</div>
            <div className="text-xs text-muted-foreground">{stat.label}</div>
          </Card>
        ))}
      </div>

      {/* Email delivery callout */}
      <Card className="p-5 flex flex-col sm:flex-row sm:items-center gap-4">
        <div className="w-10 h-10 rounded-lg bg-primary/10 text-primary flex items-center justify-center shrink-0">
          <Mail className="w-5 h-5" />
        </div>
        <div className="flex-1 min-w-0">
          <h3 className="text-sm font-semibold text-foreground">Email delivery</h3>
          {emailState?.state === "not_connected" || !emailState ? (
            <p className="text-sm text-muted-foreground mt-1 leading-relaxed">
              Invite and notification emails are not configured. Invites use shareable copy-links. Add a Resend API key
              to record the workspace email configuration.
            </p>
          ) : (
            <p className="text-sm text-muted-foreground mt-1 leading-relaxed">
              Email is {emailState.state === "verified" ? "configured and verified" : "configured"} for this workspace.
              Actual sending runs server-side in live mode — in demo mode invites still use copy-links.
            </p>
          )}
        </div>
        {(!emailState || emailState.state === "not_connected") && resendDef && (
          <Button size="sm" className="gap-1 shrink-0" onClick={() => openForm(resendDef, "connect")}>
            <Plus className="w-3 h-3" /> Configure Resend
          </Button>
        )}
      </Card>

      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <Input placeholder="Search integrations..." value={search} onChange={(e) => setSearch(e.target.value)} className="pl-9" />
        </div>
        <div className="flex flex-wrap gap-2">
          {categories.map((cat) => (
            <Button
              key={cat}
              variant={category === cat ? "default" : "outline"}
              size="sm"
              onClick={() => setCategory(cat)}
            >
              {cat}
            </Button>
          ))}
        </div>
      </div>

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4" aria-label="Loading integrations">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-44 w-full rounded-xl" />
          ))}
        </div>
      ) : loadError ? (
        <div className="text-center py-16 space-y-3">
          <p className="text-sm text-destructive">{loadError}</p>
          <Button variant="outline" size="sm" onClick={load}>
            <RefreshCw className="w-3 h-3 mr-2" /> Try again
          </Button>
        </div>
      ) : filtered.length === 0 ? (
        <div className="text-center py-16 text-muted-foreground">
          <Zap className="w-12 h-12 mx-auto mb-4 opacity-30" />
          <p className="text-lg font-medium text-foreground">No integrations found</p>
          <p className="text-sm mt-1">Try a different search term or category.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filtered.map((def) => (
            <IntegrationCard
              key={def.id}
              def={def}
              record={recordByProvider.get(def.id) ?? null}
              onConnect={(d) => openForm(d, "connect")}
              onVerify={verifyingId === def.id ? undefined : handleVerify}
              onEdit={(d) => openForm(d, "edit")}
              onDisconnect={(d) => setDisconnectDef(d)}
            />
          ))}
        </div>
      )}

      {/* Developer: outgoing webhooks */}
      <section className="space-y-4">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h2 className="text-xl font-semibold text-foreground flex items-center gap-2">
              <Webhook className="w-5 h-5 text-primary" /> Outgoing webhooks
            </h2>
            <p className="text-sm text-muted-foreground mt-1">
              In demo mode webhooks are registered records; event delivery runs from the live backend.
            </p>
          </div>
          <Button size="sm" className="gap-1 shrink-0" onClick={() => setWebhookDialogOpen(true)}>
            <Plus className="w-3 h-3" /> Add webhook
          </Button>
        </div>
        {webhooks.length === 0 ? (
          <Card className="p-6 text-center text-sm text-muted-foreground">No webhooks registered yet.</Card>
        ) : (
          <div className="space-y-3">
            {webhooks.map((hook) => {
              const hookStatus = effectiveStatus(hook);
              const verification = hook.config?.verification as { detail?: string } | undefined;
              return (
                <Card key={hook.id} className="p-4 flex flex-col sm:flex-row sm:items-center gap-3">
                  <div className="flex-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-sm font-semibold text-foreground">{hook.name}</p>
                      {hookStatus === "verified" ? (
                        <Badge variant="outline" className="gap-1 text-xs bg-primary/10 border-primary/20 text-primary">
                          <CheckCircle2 className="h-3 w-3" /> Verified
                        </Badge>
                      ) : hookStatus === "error" ? (
                        <Badge variant="outline" className="gap-1 text-xs bg-destructive/10 border-destructive/20 text-destructive">
                          <AlertCircle className="h-3 w-3" /> Check failed
                        </Badge>
                      ) : (
                        <Badge variant="secondary" className="text-xs">Configured</Badge>
                      )}
                    </div>
                    <p className="text-xs text-muted-foreground mt-1 break-all">{String(hook.config?.url ?? "")}</p>
                    {Array.isArray(hook.config?.events) && hook.config.events.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 mt-2">
                        {(hook.config.events as string[]).map((ev) => (
                          <Badge key={ev} variant="outline" className="text-xs font-normal">
                            {ev}
                          </Badge>
                        ))}
                      </div>
                    )}
                    {verification?.detail && <p className="text-xs text-muted-foreground mt-2">{verification.detail}</p>}
                  </div>
                  <div className="flex gap-2 shrink-0">
                    <Button variant="outline" size="sm" className="gap-1 text-xs" disabled={testingWebhookId === hook.id} onClick={() => handleTestWebhook(hook)}>
                      <Send className="w-3 h-3" /> {testingWebhookId === hook.id ? "Testing..." : "Test"}
                    </Button>
                    <Button variant="ghost" size="sm" className="gap-1 text-xs text-destructive hover:text-destructive hover:bg-destructive/10" onClick={() => setDeleteWebhookTarget(hook)}>
                      <Trash2 className="w-3 h-3" /> Delete
                    </Button>
                  </div>
                </Card>
              );
            })}
          </div>
        )}
      </section>

      {/* Developer: API keys */}
      <section className="space-y-4">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h2 className="text-xl font-semibold text-foreground flex items-center gap-2">
              <KeyRound className="w-5 h-5 text-primary" /> API keys
            </h2>
            <p className="text-sm text-muted-foreground mt-1">Keys are stored as SHA-256 hashes only — the secret is shown once at creation.</p>
          </div>
          <Button size="sm" className="gap-1 shrink-0" onClick={() => setApiKeyDialogOpen(true)}>
            <Plus className="w-3 h-3" /> Create API key
          </Button>
        </div>
        {apiKeys.length === 0 ? (
          <Card className="p-6 text-center text-sm text-muted-foreground">No API keys yet.</Card>
        ) : (
          <div className="space-y-3">
            {apiKeys.map((key) => (
              <Card key={key.id} className="p-4 flex flex-col sm:flex-row sm:items-center gap-3">
                <div className="flex-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-sm font-semibold text-foreground">{key.name}</p>
                    {key.status === "active" ? (
                      <Badge variant="outline" className="gap-1 text-xs bg-primary/10 border-primary/20 text-primary">
                        <CheckCircle2 className="h-3 w-3" /> Active
                      </Badge>
                    ) : (
                      <Badge variant="outline" className="text-xs text-muted-foreground">Revoked</Badge>
                    )}
                  </div>
                  <p className="text-xs text-muted-foreground mt-1">
                    {key.key_prefix}… · Created {formatDate(key.created_at)}
                    {key.last_used_at ? ` · Last used ${formatDate(key.last_used_at)}` : ""}
                  </p>
                </div>
                {key.status === "active" && (
                  <div className="flex gap-2 shrink-0">
                    <Button variant="outline" size="sm" className="text-xs" onClick={() => setRegenerateKeyTarget(key)}>
                      Regenerate
                    </Button>
                    <Button variant="ghost" size="sm" className="text-xs text-destructive hover:text-destructive hover:bg-destructive/10" onClick={() => setRevokeKeyTarget(key)}>
                      Revoke
                    </Button>
                  </div>
                )}
              </Card>
            ))}
          </div>
        )}
      </section>

      {/* Connect / Edit dialog */}
      <Dialog open={formDef !== null} onOpenChange={(open) => !open && setFormDef(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>
              {formMode === "edit" ? "Edit" : "Connect"} {formDef?.name}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            {formDef?.fields.map((field) => (
              <div key={field.key} className="space-y-2">
                <Label htmlFor={`integration-field-${field.key}`}>
                  {field.label}
                  {field.required ? " *" : ""}
                </Label>
                <Input
                  id={`integration-field-${field.key}`}
                  type={field.secret ? "password" : "text"}
                  placeholder={field.placeholder ?? ""}
                  value={formValues[field.key] ?? ""}
                  onChange={(e) => setFormValues((prev) => ({ ...prev, [field.key]: e.target.value }))}
                />
                {field.help && <p className="text-xs text-muted-foreground">{field.help}</p>}
              </div>
            ))}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setFormDef(null)}>Cancel</Button>
            <Button onClick={handleFormSubmit} disabled={formSaving}>
              {formSaving ? "Saving..." : formMode === "edit" ? "Save changes" : `Connect ${formDef?.name ?? ""}`}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Add webhook dialog */}
      <Dialog open={webhookDialogOpen} onOpenChange={setWebhookDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Add webhook</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-2">
              <Label htmlFor="webhook-name">Name</Label>
              <Input id="webhook-name" placeholder="e.g. Production listener" value={webhookName} onChange={(e) => setWebhookName(e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="webhook-url">URL *</Label>
              <Input id="webhook-url" placeholder="https://your-service.com/webhook" value={webhookUrl} onChange={(e) => setWebhookUrl(e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label>Events</Label>
              <div className="space-y-2">
                {WEBHOOK_EVENTS.map((ev) => (
                  <label key={ev.id} className="flex items-center gap-2 text-sm text-foreground cursor-pointer">
                    <Checkbox
                      checked={webhookEvents.includes(ev.id)}
                      onCheckedChange={(checked) =>
                        setWebhookEvents((prev) => (checked ? [...prev, ev.id] : prev.filter((id) => id !== ev.id)))
                      }
                    />
                    {ev.label}
                    <span className="text-xs text-muted-foreground">{ev.id}</span>
                  </label>
                ))}
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setWebhookDialogOpen(false)}>Cancel</Button>
            <Button onClick={handleCreateWebhook} disabled={webhookSaving || !webhookUrl.trim()}>
              {webhookSaving ? "Creating..." : "Add webhook"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Create API key dialog */}
      <Dialog open={apiKeyDialogOpen} onOpenChange={setApiKeyDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Create API key</DialogTitle>
          </DialogHeader>
          <div className="space-y-2 py-2">
            <Label htmlFor="api-key-name">Name *</Label>
            <Input id="api-key-name" placeholder="e.g. CI pipeline" value={apiKeyName} onChange={(e) => setApiKeyName(e.target.value)} />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setApiKeyDialogOpen(false)}>Cancel</Button>
            <Button onClick={handleCreateApiKey} disabled={apiKeySaving || !apiKeyName.trim()}>
              {apiKeySaving ? "Creating..." : "Create key"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Secret shown once */}
      <Dialog open={secretDialog !== null} onOpenChange={(open) => !open && setSecretDialog(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{secretDialog?.title}</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <div className="flex items-center gap-2 rounded-lg border border-border bg-muted/50 p-3">
              <code className="flex-1 min-w-0 break-all text-sm text-foreground">{secretDialog?.secret}</code>
              <Button
                variant="outline"
                size="icon"
                className="shrink-0"
                aria-label="Copy secret"
                onClick={() => {
                  if (secretDialog?.secret) {
                    copyToClipboard(secretDialog.secret).catch(() => {});
                    toast({ description: "Copied to clipboard." });
                  }
                }}
              >
                <Copy className="w-4 h-4" />
              </Button>
            </div>
            <p className="text-sm text-muted-foreground">{secretDialog?.note}</p>
          </div>
          <DialogFooter>
            <Button onClick={() => setSecretDialog(null)}>Done</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Disconnect confirm */}
      <AlertDialog open={disconnectDef !== null} onOpenChange={(open) => !open && setDisconnectDef(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Disconnect {disconnectDef?.name}?</AlertDialogTitle>
            <AlertDialogDescription>
              The stored configuration for {disconnectDef?.name} will be removed from this workspace. You can reconnect it later.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={handleDisconnect} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
              Disconnect
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Delete webhook confirm */}
      <AlertDialog open={deleteWebhookTarget !== null} onOpenChange={(open) => !open && setDeleteWebhookTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this webhook?</AlertDialogTitle>
            <AlertDialogDescription>
              “{deleteWebhookTarget?.name}” will be removed. Events will no longer be registered for this endpoint.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={handleDeleteWebhook} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Revoke key confirm */}
      <AlertDialog open={revokeKeyTarget !== null} onOpenChange={(open) => !open && setRevokeKeyTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Revoke this API key?</AlertDialogTitle>
            <AlertDialogDescription>
              “{revokeKeyTarget?.name}” ({revokeKeyTarget?.key_prefix}…) will stop working immediately. This can't be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={handleRevokeApiKey} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
              Revoke
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Regenerate key confirm */}
      <AlertDialog open={regenerateKeyTarget !== null} onOpenChange={(open) => !open && setRegenerateKeyTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Regenerate this API key?</AlertDialogTitle>
            <AlertDialogDescription>
              A new key will be created for “{regenerateKeyTarget?.name}” and the old key will be invalidated immediately.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={handleRegenerateApiKey}>Regenerate</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
