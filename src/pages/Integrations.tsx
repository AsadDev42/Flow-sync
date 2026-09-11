import { useState, useEffect } from "react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import { useToast } from "@/hooks/use-toast";
import { supabase } from "@/lib/supabase";
import { Search, Zap, CheckCircle2, XCircle, RefreshCw, Settings2, Unlink, Link, Plus, AlertCircle } from "lucide-react";

interface IntegrationDef {
  id: string;
  name: string;
  description: string;
  category: string;
  icon: string;
  authType: 'oauth' | 'apikey' | 'webhook' | 'custom';
  featured?: boolean;
  docsUrl?: string;
}

const ALL_INTEGRATIONS: IntegrationDef[] = [
  // Communication
  { id: 'slack', name: 'Slack', description: 'Import channels, messages, and files from Slack workspaces.', category: 'Communication', icon: 'https://cdn.brandfetch.io/idnirgBFAv/w/400/h/400/theme/dark/icon.png?c=1dxbfHSJFAPEwXgBmT2', authType: 'oauth', featured: true },
  { id: 'discord', name: 'Discord', description: 'Connect Discord servers and sync messages to channels.', category: 'Communication', icon: 'https://cdn.brandfetch.io/idPX3yD_nQ/w/400/h/400/theme/dark/icon.png?c=1dxbfHSJFAPEwXgBmT2', authType: 'webhook' },
  { id: 'ms_teams', name: 'Microsoft Teams', description: 'Sync meetings, messages, and files with MS Teams.', category: 'Communication', icon: 'https://cdn.brandfetch.io/id9F0YIxRa/w/400/h/400/theme/dark/icon.png?c=1dxbfHSJFAPEwXgBmT2', authType: 'oauth', featured: true },
  // Calendar
  { id: 'google_calendar', name: 'Google Calendar', description: 'Sync meetings and events with Google Calendar.', category: 'Calendar', icon: 'https://cdn.brandfetch.io/idkuvXnjv9/w/400/h/400/theme/dark/icon.png?c=1dxbfHSJFAPEwXgBmT2', authType: 'oauth', featured: true },
  { id: 'outlook_calendar', name: 'Outlook Calendar', description: 'Sync events with Microsoft Outlook Calendar.', category: 'Calendar', icon: 'https://cdn.brandfetch.io/idtuwTEFCp/w/400/h/400/theme/dark/icon.png?c=1dxbfHSJFAPEwXgBmT2', authType: 'oauth' },
  { id: 'calendly', name: 'Calendly', description: 'Embed scheduling links and sync booked meetings.', category: 'Calendar', icon: 'https://cdn.brandfetch.io/idwEMXJWP8/w/400/h/400/theme/dark/icon.png?c=1dxbfHSJFAPEwXgBmT2', authType: 'apikey' },
  // Video
  { id: 'zoom', name: 'Zoom', description: 'Create and join Zoom meetings directly from OneHive.', category: 'Video', icon: 'https://cdn.brandfetch.io/idFCBiQEPk/w/400/h/400/theme/dark/icon.png?c=1dxbfHSJFAPEwXgBmT2', authType: 'oauth', featured: true },
  { id: 'google_meet', name: 'Google Meet', description: 'Generate Google Meet links for calendar events.', category: 'Video', icon: 'https://cdn.brandfetch.io/idkuvXnjv9/w/400/h/400/theme/dark/icon.png?c=1dxbfHSJFAPEwXgBmT2', authType: 'oauth' },
  // Storage
  { id: 'google_drive', name: 'Google Drive', description: 'Browse and attach Google Drive files in tasks and messages.', category: 'Storage', icon: 'https://cdn.brandfetch.io/idNflbGjjL/w/400/h/400/theme/dark/icon.png?c=1dxbfHSJFAPEwXgBmT2', authType: 'oauth', featured: true },
  { id: 'dropbox', name: 'Dropbox', description: 'Access and share Dropbox files within OneHive.', category: 'Storage', icon: 'https://cdn.brandfetch.io/idSgMxnHFG/w/400/h/400/theme/dark/icon.png?c=1dxbfHSJFAPEwXgBmT2', authType: 'oauth' },
  { id: 'onedrive', name: 'OneDrive', description: 'Access Microsoft OneDrive files from your workspace.', category: 'Storage', icon: 'https://cdn.brandfetch.io/idwEMXJWP8/w/400/h/400/theme/dark/icon.png?c=1dxbfHSJFAPEwXgBmT2', authType: 'oauth' },
  // Design
  { id: 'figma', name: 'Figma', description: 'Embed Figma designs and sync comments into tasks.', category: 'Design', icon: 'https://cdn.brandfetch.io/idZHcZ_i7F/w/400/h/400/theme/dark/icon.png?c=1dxbfHSJFAPEwXgBmT2', authType: 'oauth', featured: true },
  // Development
  { id: 'github', name: 'GitHub', description: 'Link pull requests, issues, and commits to tasks.', category: 'Development', icon: 'https://cdn.brandfetch.io/idZAyF9owo/w/400/h/400/theme/dark/icon.png?c=1dxbfHSJFAPEwXgBmT2', authType: 'oauth', featured: true },
  { id: 'gitlab', name: 'GitLab', description: 'Sync GitLab merge requests and issues with tasks.', category: 'Development', icon: 'https://cdn.brandfetch.io/idAzjJg-1E/w/400/h/400/theme/dark/icon.png?c=1dxbfHSJFAPEwXgBmT2', authType: 'oauth' },
  { id: 'bitbucket', name: 'Bitbucket', description: 'Connect Bitbucket repositories and track deployments.', category: 'Development', icon: 'https://cdn.brandfetch.io/idJH3V9T3a/w/400/h/400/theme/dark/icon.png?c=1dxbfHSJFAPEwXgBmT2', authType: 'oauth' },
  // Project Management
  { id: 'jira', name: 'Jira', description: 'Sync Jira issues and sprints with OneHive projects.', category: 'Project Management', icon: 'https://cdn.brandfetch.io/idFCBiQEPk/w/400/h/400/theme/dark/icon.png?c=1dxbfHSJFAPEwXgBmT2', authType: 'apikey', featured: true },
  { id: 'asana', name: 'Asana', description: 'Import Asana projects and tasks into your workspace.', category: 'Project Management', icon: 'https://cdn.brandfetch.io/idP8VgKLts/w/400/h/400/theme/dark/icon.png?c=1dxbfHSJFAPEwXgBmT2', authType: 'oauth' },
  { id: 'clickup', name: 'ClickUp', description: 'Migrate tasks and projects from ClickUp.', category: 'Project Management', icon: 'https://cdn.brandfetch.io/id9erBGMKf/w/400/h/400/theme/dark/icon.png?c=1dxbfHSJFAPEwXgBmT2', authType: 'apikey' },
  { id: 'notion', name: 'Notion', description: 'Embed Notion pages and sync databases as tasks.', category: 'Project Management', icon: 'https://cdn.brandfetch.io/iduvJ49xal/w/400/h/400/theme/dark/icon.png?c=1dxbfHSJFAPEwXgBmT2', authType: 'oauth', featured: true },
  // Automation
  { id: 'zapier', name: 'Zapier', description: 'Connect OneHive to 5,000+ apps with automated workflows.', category: 'Automation', icon: 'https://cdn.brandfetch.io/idUC6zcX1n/w/400/h/400/theme/dark/icon.png?c=1dxbfHSJFAPEwXgBmT2', authType: 'webhook', featured: true },
  { id: 'make', name: 'Make (Integromat)', description: 'Build complex automation scenarios with Make.', category: 'Automation', icon: 'https://cdn.brandfetch.io/idJH3V9T3a/w/400/h/400/theme/dark/icon.png?c=1dxbfHSJFAPEwXgBmT2', authType: 'webhook' },
  { id: 'n8n', name: 'n8n', description: 'Self-hosted workflow automation with n8n.', category: 'Automation', icon: 'https://cdn.brandfetch.io/idZHcZ_i7F/w/400/h/400/theme/dark/icon.png?c=1dxbfHSJFAPEwXgBmT2', authType: 'webhook' },
  // API
  { id: 'webhook', name: 'Webhooks', description: 'Send real-time event data to any HTTP endpoint.', category: 'API', icon: '', authType: 'webhook' },
  { id: 'rest_api', name: 'REST API', description: 'Access full OneHive API for custom integrations.', category: 'API', icon: '', authType: 'apikey' },
];

const CATEGORIES = ['All', 'Featured', 'Installed', 'Communication', 'Calendar', 'Video', 'Storage', 'Design', 'Development', 'Project Management', 'Automation', 'API'];

export default function Integrations() {
  const { activeWorkspace } = useWorkspace();
  const { toast } = useToast();

  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('All');
  const [connectedIntegrations, setConnectedIntegrations] = useState<Record<string, any>>({});
  const [isLoading, setIsLoading] = useState(true);
  const [selectedIntegration, setSelectedIntegration] = useState<IntegrationDef | null>(null);
  const [connectDialogOpen, setConnectDialogOpen] = useState(false);
  const [apiKey, setApiKey] = useState('');
  const [webhookUrl, setWebhookUrl] = useState('');
  const [isConnecting, setIsConnecting] = useState(false);
  const [syncingId, setSyncingId] = useState<string | null>(null);

  useEffect(() => {
    if (!activeWorkspace) return;
    loadIntegrations();
  }, [activeWorkspace?.id]);

  const loadIntegrations = async () => {
    if (!activeWorkspace) return;
    setIsLoading(true);
    try {
      const { data, error } = await supabase
        .from('integrations')
        .select('*')
        .eq('workspace_id', activeWorkspace.id);

      if (!error && data) {
        const map: Record<string, any> = {};
        data.forEach((row: any) => { map[row.provider] = row; });
        setConnectedIntegrations(map);
      }
    } catch (err) {
      console.error('Failed to load integrations:', err);
    } finally {
      setIsLoading(false);
    }
  };

  const handleConnect = async () => {
    if (!selectedIntegration || !activeWorkspace) return;
    setIsConnecting(true);
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error('Not authenticated');

      const config: any = {};
      if (selectedIntegration.authType === 'apikey') config.api_key = apiKey;
      if (selectedIntegration.authType === 'webhook') config.webhook_url = webhookUrl;

      const { data, error } = await supabase
        .from('integrations')
        .upsert({
          workspace_id: activeWorkspace.id,
          name: selectedIntegration.name,
          provider: selectedIntegration.id,
          status: 'active',
          config,
          created_by: user.id,
          last_synced: new Date().toISOString()
        }, { onConflict: 'workspace_id,provider' as any })
        .select()
        .single();

      if (error) throw error;

      setConnectedIntegrations(prev => ({ ...prev, [selectedIntegration.id]: data }));
      setConnectDialogOpen(false);
      setApiKey('');
      setWebhookUrl('');
      toast({ title: `${selectedIntegration.name} Connected`, description: 'Integration has been activated for your workspace.' });
    } catch (err: any) {
      toast({ title: 'Connection Failed', description: err.message || 'Failed to connect integration.', variant: 'destructive' });
    } finally {
      setIsConnecting(false);
    }
  };

  const handleDisconnect = async (integration: IntegrationDef) => {
    if (!activeWorkspace) return;
    try {
      const row = connectedIntegrations[integration.id];
      if (!row) return;

      const { error } = await supabase.from('integrations').delete().eq('id', row.id);
      if (error) throw error;

      setConnectedIntegrations(prev => {
        const next = { ...prev };
        delete next[integration.id];
        return next;
      });
      toast({ title: `${integration.name} Disconnected`, description: 'Integration has been removed from your workspace.' });
    } catch (err: any) {
      toast({ title: 'Error', description: err.message, variant: 'destructive' });
    }
  };

  const handleSync = async (integration: IntegrationDef) => {
    setSyncingId(integration.id);
    try {
      const row = connectedIntegrations[integration.id];
      if (!row) return;
      await supabase.from('integrations').update({ last_synced: new Date().toISOString() }).eq('id', row.id);
      setConnectedIntegrations(prev => ({ ...prev, [integration.id]: { ...prev[integration.id], last_synced: new Date().toISOString() } }));
      toast({ title: 'Synced', description: `${integration.name} data has been refreshed.` });
    } catch (err: any) {
      toast({ title: 'Sync Failed', description: err.message, variant: 'destructive' });
    } finally {
      setSyncingId(null);
    }
  };

  const filtered = ALL_INTEGRATIONS.filter(i => {
    const matchSearch = i.name.toLowerCase().includes(search.toLowerCase()) || i.description.toLowerCase().includes(search.toLowerCase());
    const isConnected = !!connectedIntegrations[i.id];
    const matchCategory =
      category === 'All' ? true :
      category === 'Featured' ? !!i.featured :
      category === 'Installed' ? isConnected :
      i.category === category;
    return matchSearch && matchCategory;
  });

  const connectedCount = Object.keys(connectedIntegrations).length;

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-4xl font-bold tracking-tight text-foreground mb-2">Integrations Hub</h1>
          <p className="text-muted-foreground text-lg">Connect OneHive with your favorite tools. {connectedCount > 0 && <span className="text-primary font-medium">{connectedCount} active integration{connectedCount !== 1 ? 's' : ''}.</span>}</p>
        </div>
        <Button
          variant="outline"
          className="gap-2"
          onClick={() => {
            setSelectedIntegration({ id: 'custom', name: 'Custom Integration', description: '', category: 'API', icon: '', authType: 'webhook' });
            setConnectDialogOpen(true);
          }}
        >
          <Plus className="w-4 h-4" /> Custom Integration
        </Button>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {[
          { label: 'Total Available', value: ALL_INTEGRATIONS.length },
          { label: 'Connected', value: connectedCount, highlight: true },
          { label: 'Categories', value: CATEGORIES.length - 3 },
          { label: 'Automations', value: ALL_INTEGRATIONS.filter(i => i.category === 'Automation').length },
        ].map((stat, i) => (
          <Card key={i} className={`p-4 glass-panel text-center ${stat.highlight ? 'border-primary/30 bg-primary/5' : ''}`}>
            <div className={`text-3xl font-bold mb-1 ${stat.highlight ? 'text-primary' : 'text-foreground'}`}>{stat.value}</div>
            <div className="text-xs text-muted-foreground">{stat.label}</div>
          </Card>
        ))}
      </div>

      {/* Search & Filter */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <Input
            placeholder="Search integrations..."
            value={search}
            onChange={e => setSearch(e.target.value)}
            className="pl-9"
          />
        </div>
        <div className="flex flex-wrap gap-2">
          {CATEGORIES.map(cat => (
            <Button
              key={cat}
              variant={category === cat ? 'default' : 'outline'}
              size="sm"
              onClick={() => setCategory(cat)}
              className={category === cat ? 'bg-primary text-primary-foreground' : 'text-muted-foreground'}
            >
              {cat}
            </Button>
          ))}
        </div>
      </div>

      {/* Integration Grid */}
      {isLoading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {Array.from({ length: 6 }).map((_, i) => (
            <Card key={i} className="p-5 glass-panel animate-pulse">
              <div className="flex items-center gap-3 mb-3">
                <div className="w-10 h-10 rounded-xl bg-muted" />
                <div className="h-4 bg-muted rounded w-24" />
              </div>
              <div className="h-3 bg-muted rounded w-full mb-2" />
              <div className="h-3 bg-muted rounded w-3/4" />
            </Card>
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="text-center py-16 text-muted-foreground">
          <Zap className="w-12 h-12 mx-auto mb-4 opacity-30" />
          <p className="text-lg font-medium">No integrations found</p>
          <p className="text-sm mt-1">Try a different search term or category.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filtered.map(integration => {
            const isConnected = !!connectedIntegrations[integration.id];
            const row = connectedIntegrations[integration.id];

            return (
              <Card
                key={integration.id}
                className={`p-5 glass-panel transition-all hover:shadow-md ${isConnected ? 'border-green-500/30 bg-green-500/3' : ''}`}
              >
                <div className="flex items-start gap-3 mb-3">
                  <div className="w-10 h-10 rounded-xl bg-muted/50 border border-border/50 flex items-center justify-center overflow-hidden flex-shrink-0">
                    {integration.icon ? (
                      <img
                        src={integration.icon}
                        alt={integration.name}
                        className="w-7 h-7 object-contain"
                        onError={e => { (e.target as HTMLImageElement).style.display = 'none'; }}
                      />
                    ) : (
                      <Zap className="w-5 h-5 text-muted-foreground" />
                    )}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="text-sm font-semibold text-foreground">{integration.name}</h3>
                      {integration.featured && !isConnected && (
                        <Badge variant="secondary" className="text-[10px] px-1.5 py-0 h-4">Featured</Badge>
                      )}
                      {isConnected && (
                        <Badge className="text-[10px] px-1.5 py-0 h-4 bg-green-500/15 text-green-500 border-green-500/20">
                          <CheckCircle2 className="w-2.5 h-2.5 mr-0.5" /> Active
                        </Badge>
                      )}
                    </div>
                    <p className="text-xs text-muted-foreground mt-0.5">{integration.category}</p>
                  </div>
                </div>

                <p className="text-xs text-muted-foreground mb-4 leading-relaxed">{integration.description}</p>

                {isConnected && row?.last_synced && (
                  <p className="text-xs text-muted-foreground mb-3">
                    Last synced: {new Date(row.last_synced).toLocaleDateString()}
                  </p>
                )}

                <div className="flex gap-2">
                  {isConnected ? (
                    <>
                      <Button
                        variant="outline"
                        size="sm"
                        className="flex-1 gap-1 text-xs"
                        disabled={syncingId === integration.id}
                        onClick={() => handleSync(integration)}
                      >
                        <RefreshCw className={`w-3 h-3 ${syncingId === integration.id ? 'animate-spin' : ''}`} />
                        {syncingId === integration.id ? 'Syncing...' : 'Sync'}
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        className="flex-1 gap-1 text-xs text-red-500 hover:text-red-600 border-red-500/20 hover:bg-red-500/5"
                        onClick={() => handleDisconnect(integration)}
                      >
                        <Unlink className="w-3 h-3" /> Disconnect
                      </Button>
                    </>
                  ) : (
                    <Button
                      size="sm"
                      className="flex-1 gap-1 text-xs bg-primary hover:bg-primary/90 text-primary-foreground"
                      onClick={() => {
                        setSelectedIntegration(integration);
                        setConnectDialogOpen(true);
                      }}
                    >
                      <Link className="w-3 h-3" /> Connect
                    </Button>
                  )}
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {/* Connect Dialog */}
      <Dialog open={connectDialogOpen} onOpenChange={setConnectDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              {selectedIntegration?.icon ? (
                <img src={selectedIntegration.icon} alt="" className="w-6 h-6 object-contain" onError={e => { (e.target as HTMLImageElement).style.display = 'none'; }} />
              ) : <Zap className="w-5 h-5 text-primary" />}
              Connect {selectedIntegration?.name}
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-4 py-2">
            {selectedIntegration?.authType === 'oauth' && (
              <div className="p-4 rounded-lg bg-primary/5 border border-primary/20 space-y-2">
                <div className="flex items-center gap-2 text-sm font-medium text-foreground">
                  <AlertCircle className="w-4 h-4 text-primary" />
                  OAuth Connection
                </div>
                <p className="text-xs text-muted-foreground">
                  This integration uses OAuth. In production, clicking Connect will redirect you to {selectedIntegration?.name} to authorize access.
                </p>
                <p className="text-xs text-muted-foreground">
                  For demo purposes, we'll record the connection in your workspace settings.
                </p>
              </div>
            )}

            {selectedIntegration?.authType === 'apikey' && (
              <div className="space-y-2">
                <Label>API Key</Label>
                <Input
                  placeholder={`Enter your ${selectedIntegration?.name} API key`}
                  value={apiKey}
                  onChange={e => setApiKey(e.target.value)}
                  type="password"
                />
                <p className="text-xs text-muted-foreground">
                  Find your API key in {selectedIntegration?.name} → Settings → API & Integrations.
                </p>
              </div>
            )}

            {selectedIntegration?.authType === 'webhook' && (
              <div className="space-y-2">
                <Label>Webhook URL (Optional)</Label>
                <Input
                  placeholder="https://your-service.com/webhook/onehive"
                  value={webhookUrl}
                  onChange={e => setWebhookUrl(e.target.value)}
                />
                <p className="text-xs text-muted-foreground">
                  OneHive will send events to this URL. Leave blank to use the default endpoint.
                </p>
              </div>
            )}

            {selectedIntegration?.authType === 'custom' && (
              <div className="space-y-4">
                <div className="space-y-2">
                  <Label>Service Name</Label>
                  <Input placeholder="e.g. My Custom App" />
                </div>
                <div className="space-y-2">
                  <Label>Webhook URL</Label>
                  <Input placeholder="https://..." value={webhookUrl} onChange={e => setWebhookUrl(e.target.value)} />
                </div>
              </div>
            )}

            <div className="flex items-center justify-between p-3 rounded-lg bg-background/50 border border-border/50">
              <div>
                <p className="text-sm font-medium text-foreground">Enable for this workspace</p>
                <p className="text-xs text-muted-foreground">Integration will be active immediately</p>
              </div>
              <Switch defaultChecked />
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setConnectDialogOpen(false)}>Cancel</Button>
            <Button
              className="bg-primary hover:bg-primary/90 text-primary-foreground"
              disabled={isConnecting || (selectedIntegration?.authType === 'apikey' && !apiKey.trim())}
              onClick={handleConnect}
            >
              {isConnecting ? 'Connecting...' : `Connect ${selectedIntegration?.name}`}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
