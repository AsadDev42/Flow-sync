import { useCallback, useEffect, useMemo, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import { useToast } from "@/hooks/use-toast";
import {
  buildMcpClientConfigs,
  clearMcpLogs,
  fetchMcpStatus,
  FLOWSYNC_MCP_TOOLS,
  invokeMcpTool,
  saveMcpConfig,
} from "@/lib/mcp/client";
import {
  createDefaultAllowedModules,
  createDefaultMcpConfig,
  generateMcpToken,
  MCP_MODULE_META,
  type McpAuditEntry,
  type McpConfig,
  type McpModuleId,
} from "@/lib/mcp/types";
import { copyToClipboard } from "@/lib/utils";
import {
  Activity,
  CheckCircle2,
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  Play,
  Plug,
  RefreshCw,
  Search,
  Server,
  Shield,
  Terminal,
  Trash2,
} from "lucide-react";

export default function McpSettingsPanel() {
  const { activeWorkspace } = useWorkspace();
  const { toast } = useToast();

  const [config, setConfig] = useState<McpConfig>(() => createDefaultMcpConfig());
  const [logs, setLogs] = useState<McpAuditEntry[]>([]);
  const [bridgeAvailable, setBridgeAvailable] = useState<boolean>(false);
  const [backendLabel, setBackendLabel] = useState<string>("local");
  const [loading, setLoading] = useState<boolean>(true);
  const [showToken, setShowToken] = useState<boolean>(false);

  // Tool playground state
  const [toolSearch, setToolSearch] = useState<string>("");
  const [moduleFilter, setModuleFilter] = useState<string>("all");
  const [selectedToolName, setSelectedToolName] = useState<string>("get_workspace_overview");
  const [argsJson, setArgsJson] = useState<string>(() =>
    JSON.stringify(FLOWSYNC_MCP_TOOLS.find((t) => t.name === "get_workspace_overview")?.sampleArgs ?? {}, null, 2),
  );
  const [runningTool, setRunningTool] = useState<boolean>(false);
  const [toolResult, setToolResult] = useState<string>("");
  const [toolResultOk, setToolResultOk] = useState<boolean | null>(null);

  const loadState = useCallback(async () => {
    setLoading(true);
    try {
      const status = await fetchMcpStatus();
      setConfig(status.config);
      setLogs(status.logs);
      setBridgeAvailable(status.bridgeAvailable);
      setBackendLabel(status.backendMode);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadState();
  }, [loadState]);

  useEffect(() => {
    const onMcpEvent = (e: Event) => {
      const detail = (e as CustomEvent).detail;
      if (detail?.type === "config_updated" && detail.config) {
        setConfig(createDefaultMcpConfig(detail.config));
      } else if (detail?.type === "audit" && detail.entry) {
        setLogs((prev) => [detail.entry, ...prev.filter((x) => x.id !== detail.entry.id)].slice(0, 100));
      }
    };
    window.addEventListener("flowsync:mcp-event", onMcpEvent);
    return () => window.removeEventListener("flowsync:mcp-event", onMcpEvent);
  }, []);

  const persistConfig = async (patch: Partial<McpConfig>, toastTitle?: string) => {
    const { config: updated, bridgeAvailable: viaBridge } = await saveMcpConfig(patch);
    setConfig(updated);
    setBridgeAvailable(viaBridge);
    if (toastTitle) {
      toast({ title: toastTitle, description: viaBridge ? "Synced live with Flow-sync MCP server." : "Saved locally." });
    }
  };

  const handleToggleModule = async (mod: McpModuleId, checked: boolean) => {
    await persistConfig({
      allowedModules: {
        ...config.allowedModules,
        [mod]: checked,
      },
    });
  };

  const handleToggleAllModules = async (enabled: boolean) => {
    await persistConfig(
      { allowedModules: createDefaultAllowedModules(enabled) },
      enabled ? "All MCP Modules Enabled" : "All MCP Modules Disabled",
    );
  };

  const handleRotateToken = async () => {
    const nextToken = generateMcpToken();
    await persistConfig({ token: nextToken }, "MCP Bearer Token Rotated");
  };

  const handleCopy = async (text: string, label: string) => {
    await copyToClipboard(text);
    toast({ title: "Copied", description: `${label} copied to clipboard.` });
  };

  const selectedTool = useMemo(
    () => FLOWSYNC_MCP_TOOLS.find((t) => t.name === selectedToolName) || FLOWSYNC_MCP_TOOLS[0],
    [selectedToolName],
  );

  const filteredTools = useMemo(() => {
    const q = toolSearch.trim().toLowerCase();
    return FLOWSYNC_MCP_TOOLS.filter((tool) => {
      const matchMod = moduleFilter === "all" || tool.module === moduleFilter;
      const matchQuery =
        !q ||
        tool.name.toLowerCase().includes(q) ||
        tool.title.toLowerCase().includes(q) ||
        tool.description.toLowerCase().includes(q);
      return matchMod && matchQuery;
    });
  }, [toolSearch, moduleFilter]);

  const handleSelectTool = (name: string) => {
    setSelectedToolName(name);
    const tool = FLOWSYNC_MCP_TOOLS.find((t) => t.name === name);
    const sample = { ...(tool?.sampleArgs || {}) };
    if (activeWorkspace?.id && "workspace_id" in sample) {
      sample.workspace_id = activeWorkspace.id;
    }
    setArgsJson(JSON.stringify(sample, null, 2));
    setToolResult("");
    setToolResultOk(null);
  };

  const handleRunTool = async () => {
    if (!selectedTool) return;
    let parsedArgs: Record<string, unknown> = {};
    try {
      parsedArgs = argsJson.trim() ? JSON.parse(argsJson) : {};
    } catch (err: any) {
      toast({ title: "Invalid JSON Arguments", description: err?.message || "Check your JSON syntax.", variant: "destructive" });
      return;
    }

    setRunningTool(true);
    try {
      const res = await invokeMcpTool(selectedTool.name, parsedArgs, activeWorkspace?.id);
      setToolResultOk(res.ok);
      setToolResult(JSON.stringify(res.ok ? res.data : { error: res.error }, null, 2));
      setLogs((prev) => [res.audit, ...prev.filter((x) => x.id !== res.audit.id)].slice(0, 100));
      if (!res.ok) {
        toast({ title: "MCP Tool Blocked / Failed", description: res.error, variant: "destructive" });
      }
    } finally {
      setRunningTool(false);
    }
  };

  const origin = typeof window !== "undefined" ? window.location.origin : "http://localhost:8080";
  const endpointUrl = `${origin}/mcp`;
  const snippets = useMemo(() => buildMcpClientConfigs(config.token, origin), [config.token, origin]);
  const enabledModulesCount = Object.values(config.allowedModules).filter(Boolean).length;

  return (
    <div className="space-y-6">
      {/* Status & Master Controls */}
      <Card className="p-6 glass-panel space-y-6">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-start gap-4">
            <div className="w-12 h-12 rounded-2xl bg-primary/10 border border-primary/20 flex items-center justify-center shrink-0">
              <Server className="w-6 h-6 text-primary" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-xl font-bold text-foreground">Flow-sync MCP Server</h3>
                <Badge
                  variant="outline"
                  className={
                    config.enabled
                      ? "bg-emerald-500/10 text-emerald-500 border-emerald-500/25"
                      : "bg-muted text-muted-foreground"
                  }
                >
                  <CheckCircle2 className="w-3 h-3 mr-1" />
                  {config.enabled ? "Enabled" : "Disabled"}
                </Badge>
                <Badge variant="secondary" className="text-xs">
                  {bridgeAvailable ? "Live Bridge Sync" : "Browser Direct"}
                </Badge>
                <Badge variant="outline" className="text-xs capitalize">
                  Backend: {backendLabel}
                </Badge>
              </div>
              <p className="text-sm text-muted-foreground mt-1">
                Expose all {FLOWSYNC_MCP_TOOLS.length} Flow-sync tools, resources, and prompts over Model Context Protocol
                (HTTP &amp; stdio) so AI agents can manage your workspace live.
              </p>
            </div>
          </div>

          <Button variant="outline" size="sm" onClick={loadState} disabled={loading} className="gap-2 self-start md:self-center">
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </Button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2">
          <div className="flex items-center justify-between p-4 rounded-xl bg-background/50 border border-border/50">
            <div>
              <p className="text-sm font-medium text-foreground">Enable MCP Server</p>
              <p className="text-xs text-muted-foreground">Allow external AI clients to connect</p>
            </div>
            <Switch
              checked={config.enabled}
              onCheckedChange={(checked) => persistConfig({ enabled: checked }, checked ? "MCP Server Enabled" : "MCP Server Disabled")}
            />
          </div>

          <div className="flex items-center justify-between p-4 rounded-xl bg-background/50 border border-border/50">
            <div>
              <p className="text-sm font-medium text-foreground">Read-Only Mode</p>
              <p className="text-xs text-muted-foreground">Block all write/delete MCP tools</p>
            </div>
            <Switch
              checked={config.readOnly}
              onCheckedChange={(checked) => persistConfig({ readOnly: checked }, checked ? "Read-Only Mode On" : "Read/Write Mode On")}
            />
          </div>

          <div className="p-4 rounded-xl bg-background/50 border border-border/50 flex items-center justify-between">
            <div>
              <p className="text-sm font-medium text-foreground">Active Coverage</p>
              <p className="text-xs text-muted-foreground">
                {enabledModulesCount}/{MCP_MODULE_META.length} modules • {FLOWSYNC_MCP_TOOLS.length} tools
              </p>
            </div>
            <Plug className="w-5 h-5 text-primary" />
          </div>
        </div>
      </Card>

      {/* Endpoints & Security Token */}
      <Card className="p-6 glass-panel space-y-5">
        <div className="flex items-center gap-2">
          <KeyRound className="w-4 h-4 text-primary" />
          <h3 className="text-lg font-semibold text-foreground">Endpoints &amp; Authentication</h3>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="space-y-2">
            <Label>Streamable HTTP MCP Endpoint</Label>
            <div className="flex gap-2">
              <Input value={endpointUrl} readOnly className="font-mono text-xs bg-background/50" />
              <Button variant="outline" size="icon" onClick={() => handleCopy(endpointUrl, "HTTP Endpoint")} title="Copy Endpoint">
                <Copy className="w-4 h-4" />
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">Live endpoint synced directly with your active browser workspace.</p>
          </div>

          <div className="space-y-2">
            <Label>Stdio Command (Local CLI Clients)</Label>
            <div className="flex gap-2">
              <Input value="npm run --silent mcp" readOnly className="font-mono text-xs bg-background/50" />
              <Button variant="outline" size="icon" onClick={() => handleCopy("npm run --silent mcp", "Stdio Command")} title="Copy Command">
                <Copy className="w-4 h-4" />
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">For Antigravity, Claude Desktop, and Cursor local stdio integrations.</p>
          </div>
        </div>

        <div className="space-y-2 pt-2 border-t border-border/50">
          <Label>Bearer Auth Token (`FLOWSYNC_MCP_TOKEN`)</Label>
          <div className="flex flex-wrap gap-2">
            <div className="relative flex-1 min-w-[220px]">
              <Input
                type={showToken ? "text" : "password"}
                value={config.token}
                readOnly
                className="font-mono text-xs pr-10 bg-background/50"
              />
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="absolute right-1 top-1/2 -translate-y-1/2 h-7 w-7"
                onClick={() => setShowToken((s) => !s)}
                aria-label={showToken ? "Hide token" : "Reveal token"}
              >
                {showToken ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
              </Button>
            </div>
            <Button variant="outline" className="gap-1.5" onClick={() => handleCopy(config.token, "Bearer Token")}>
              <Copy className="w-3.5 h-3.5" /> Copy
            </Button>
            <Button variant="outline" className="gap-1.5" onClick={handleRotateToken}>
              <RefreshCw className="w-3.5 h-3.5" /> Rotate Token
            </Button>
          </div>
        </div>
      </Card>

      {/* Module Permissions */}
      <Card className="p-6 glass-panel space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Shield className="w-4 h-4 text-primary" />
            <div>
              <h3 className="text-lg font-semibold text-foreground">Platform Module Scopes</h3>
              <p className="text-xs text-muted-foreground">Control which Flow-sync modules MCP agents can access.</p>
            </div>
          </div>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" onClick={() => handleToggleAllModules(true)}>
              Enable All
            </Button>
            <Button variant="outline" size="sm" onClick={() => handleToggleAllModules(false)}>
              Disable All
            </Button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {MCP_MODULE_META.map((mod) => (
            <div
              key={mod.id}
              className="flex items-center justify-between p-3.5 rounded-xl bg-background/50 border border-border/50 gap-3"
            >
              <div className="min-w-0">
                <p className="text-sm font-medium text-foreground truncate">{mod.label}</p>
                <p className="text-xs text-muted-foreground line-clamp-1">{mod.description}</p>
              </div>
              <Switch
                checked={!!config.allowedModules[mod.id]}
                onCheckedChange={(checked) => handleToggleModule(mod.id, checked)}
              />
            </div>
          ))}
        </div>
      </Card>

      {/* Client Setup Snippets */}
      <Card className="p-6 glass-panel space-y-4">
        <div className="flex items-center gap-2">
          <Terminal className="w-4 h-4 text-primary" />
          <div>
            <h3 className="text-lg font-semibold text-foreground">Connect External MCP Clients</h3>
            <p className="text-xs text-muted-foreground">Copy-paste ready config for Antigravity, Claude Desktop, Cursor, or HTTP.</p>
          </div>
        </div>

        <Tabs defaultValue="antigravity" className="w-full">
          <TabsList className="bg-background/60 border border-border/50">
            <TabsTrigger value="antigravity">Antigravity</TabsTrigger>
            <TabsTrigger value="claude">Claude Desktop</TabsTrigger>
            <TabsTrigger value="cursor">Cursor</TabsTrigger>
            <TabsTrigger value="curl">cURL / HTTP</TabsTrigger>
          </TabsList>

          {[
            { key: "antigravity", label: "Antigravity MCP Config", value: snippets.antigravity },
            { key: "claude", label: "Claude Desktop Config", value: snippets.claudeDesktop },
            { key: "cursor", label: "Cursor MCP Config", value: snippets.cursor },
            { key: "curl", label: "cURL Test Command", value: snippets.curl },
          ].map((item) => (
            <TabsContent key={item.key} value={item.key} className="mt-3">
              <div className="relative rounded-xl border border-border/60 bg-background/80 p-4">
                <Button
                  size="sm"
                  variant="outline"
                  className="absolute top-3 right-3 gap-1.5 h-7 text-xs"
                  onClick={() => handleCopy(item.value, item.label)}
                >
                  <Copy className="w-3 h-3" /> Copy
                </Button>
                <pre className="text-xs font-mono text-foreground overflow-x-auto pr-20 leading-relaxed">{item.value}</pre>
              </div>
            </TabsContent>
          ))}
        </Tabs>
      </Card>

      {/* Interactive Tool Explorer & Live Playground */}
      <Card className="p-6 glass-panel space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-lg font-semibold text-foreground">MCP Tool Explorer &amp; Live Playground</h3>
            <p className="text-xs text-muted-foreground">
              Browse all {FLOWSYNC_MCP_TOOLS.length} Flow-sync MCP tools and execute them live against your workspace.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <div className="relative w-56">
              <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
              <Input
                value={toolSearch}
                onChange={(e) => setToolSearch(e.target.value)}
                placeholder="Search tools..."
                className="pl-8 h-8 text-xs bg-background/50"
              />
            </div>
            <Select value={moduleFilter} onValueChange={setModuleFilter}>
              <SelectTrigger className="w-40 h-8 text-xs bg-background/50">
                <SelectValue placeholder="All Modules" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Modules</SelectItem>
                {MCP_MODULE_META.map((m) => (
                  <SelectItem key={m.id} value={m.id}>
                    {m.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Tool list */}
          <ScrollArea className="lg:col-span-5 h-[360px] rounded-xl border border-border/50 bg-background/40 p-2">
            <div className="space-y-1.5">
              {filteredTools.map((tool) => {
                const active = tool.name === selectedTool?.name;
                return (
                  <button
                    key={tool.name}
                    type="button"
                    onClick={() => handleSelectTool(tool.name)}
                    className={`w-full text-left p-2.5 rounded-lg border transition-colors ${
                      active
                        ? "bg-primary/10 border-primary/40 text-foreground"
                        : "bg-transparent border-transparent hover:bg-muted/50 text-foreground"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-xs font-semibold truncate">{tool.name}</span>
                      <div className="flex items-center gap-1 shrink-0">
                        <Badge variant="outline" className="text-[10px] px-1.5 py-0 h-4">
                          {tool.module}
                        </Badge>
                        <Badge
                          variant="secondary"
                          className={`text-[10px] px-1.5 py-0 h-4 ${
                            tool.mode === "write" ? "bg-amber-500/15 text-amber-500" : "bg-sky-500/15 text-sky-500"
                          }`}
                        >
                          {tool.mode}
                        </Badge>
                      </div>
                    </div>
                    <p className="text-[11px] text-muted-foreground mt-1 line-clamp-1">{tool.description}</p>
                  </button>
                );
              })}
              {filteredTools.length === 0 && (
                <p className="text-xs text-muted-foreground text-center py-12">No MCP tools match your filter.</p>
              )}
            </div>
          </ScrollArea>

          {/* Tool execution panel */}
          <div className="lg:col-span-7 flex flex-col gap-3 rounded-xl border border-border/50 bg-background/40 p-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="flex items-center gap-2">
                  <h4 className="font-mono text-sm font-bold text-foreground">{selectedTool?.name}</h4>
                  <Badge variant="outline" className="text-[10px]">
                    {selectedTool?.module} / {selectedTool?.mode}
                  </Badge>
                </div>
                <p className="text-xs text-muted-foreground mt-1">{selectedTool?.description}</p>
              </div>
              <Button size="sm" onClick={handleRunTool} disabled={runningTool} className="gap-1.5 shrink-0">
                <Play className="w-3.5 h-3.5" />
                {runningTool ? "Running..." : "Run Tool"}
              </Button>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs">JSON Arguments</Label>
              <Textarea
                value={argsJson}
                onChange={(e) => setArgsJson(e.target.value)}
                className="font-mono text-xs min-h-[100px] bg-background/70"
                placeholder="{}"
              />
            </div>

            <div className="space-y-1.5 flex-1">
              <div className="flex items-center justify-between">
                <Label className="text-xs">Response Output</Label>
                {toolResultOk !== null && (
                  <Badge
                    variant="outline"
                    className={
                      toolResultOk
                        ? "text-[10px] bg-emerald-500/10 text-emerald-500 border-emerald-500/25"
                        : "text-[10px] bg-red-500/10 text-red-500 border-red-500/25"
                    }
                  >
                    {toolResultOk ? "Success" : "Error / Blocked"}
                  </Badge>
                )}
              </div>
              <ScrollArea className="h-[145px] rounded-lg border border-border/50 bg-background/80 p-3">
                <pre className="font-mono text-xs text-foreground whitespace-pre-wrap break-words">
                  {toolResult || "Click 'Run Tool' to execute and inspect the live response."}
                </pre>
              </ScrollArea>
            </div>
          </div>
        </div>
      </Card>

      {/* Live MCP Audit Log */}
      <Card className="p-6 glass-panel space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Activity className="w-4 h-4 text-primary" />
            <div>
              <h3 className="text-lg font-semibold text-foreground">Live MCP Activity Log</h3>
              <p className="text-xs text-muted-foreground">Real-time feed of MCP tool executions across all connected clients.</p>
            </div>
          </div>
          <Button
            variant="outline"
            size="sm"
            className="gap-1.5 text-xs"
            onClick={async () => {
              await clearMcpLogs();
              setLogs([]);
            }}
            disabled={logs.length === 0}
          >
            <Trash2 className="w-3.5 h-3.5" /> Clear
          </Button>
        </div>

        {logs.length === 0 ? (
          <div className="text-center py-8 text-xs text-muted-foreground border border-dashed border-border/60 rounded-xl">
            No MCP tool calls recorded yet. Run a tool in the playground above or connect an external MCP client.
          </div>
        ) : (
          <ScrollArea className="h-[220px] rounded-xl border border-border/50 bg-background/40 p-2">
            <div className="space-y-1.5">
              {logs.map((entry) => (
                <div
                  key={entry.id}
                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-2.5 rounded-lg bg-background/60 border border-border/40 text-xs"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <Badge
                      variant="outline"
                      className={
                        entry.status === "ok"
                          ? "bg-emerald-500/10 text-emerald-500 border-emerald-500/25"
                          : entry.status === "denied"
                            ? "bg-amber-500/10 text-amber-500 border-amber-500/25"
                            : "bg-red-500/10 text-red-500 border-red-500/25"
                      }
                    >
                      {entry.status}
                    </Badge>
                    <span className="font-mono font-semibold text-foreground">{entry.tool}</span>
                    <span className="text-muted-foreground truncate">{entry.error || entry.argsSummary}</span>
                  </div>
                  <div className="flex items-center gap-2 text-[11px] text-muted-foreground shrink-0">
                    <span>{entry.durationMs}ms</span>
                    <span>•</span>
                    <span>{new Date(entry.timestamp).toLocaleTimeString()}</span>
                  </div>
                </div>
              ))}
            </div>
          </ScrollArea>
        )}
      </Card>
    </div>
  );
}
