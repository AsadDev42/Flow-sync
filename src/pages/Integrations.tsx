import McpSnapshotCard from "@/components/integrations/McpSnapshotCard";
import { Link } from "react-router-dom";
import { useMemo, useState } from "react";
import { BookOpen, Bot, KeyRound, LockKeyhole, Mail, Search, Webhook } from "lucide-react";
import IntegrationCard from "@/components/integrations/IntegrationCard";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { backendMode } from "@/lib/backend";
import { isPagesDemo } from "@/lib/appRouting";
import { INTEGRATION_CATALOGUE } from "@/lib/integrations";

// The current backend does not provide authenticated, server-side credential
// management. This page is intentionally catalogue-only on every host. A
// Firebase configuration or a client-side role alone cannot enable it.
const categories = ["All", ...new Set(INTEGRATION_CATALOGUE.map((entry) => entry.category))];

export default function Integrations() {
  const isDemo = isPagesDemo || backendMode === "local";
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("All");
  const query = search.trim().toLowerCase();
  const providers = useMemo(
    () => INTEGRATION_CATALOGUE.filter((provider) =>
      (category === "All" || provider.category === category) &&
      [provider.name, provider.description, provider.category].some((value) => value.toLowerCase().includes(query)),
    ),
    [category, query],
  );

  return (
    <div className="mx-auto max-w-[1600px] space-y-7 pb-6">
      <header>
        <h1 className="mb-2 text-3xl font-bold tracking-tight text-foreground sm:text-4xl">Integrations</h1>
        <p className="text-sm text-muted-foreground">Explore workspace tools and the external provider catalogue.</p>
      </header>

      <aside aria-label={isDemo ? "Demo security" : "Integration access"} className="flex gap-3 rounded-xl border border-border bg-muted/50 p-4">
        <LockKeyhole className="mt-0.5 h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
        <div>
          <p className="text-sm font-semibold">{isDemo ? "Demo mode · preview only" : "External connections are unavailable"}</p>
          <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
            {isDemo
              ? "This demo does not accept provider credentials, send provider verification requests or deliver webhooks. Don’t enter real keys or customer data into this demo."
              : "Provider credentials and verification require an authenticated server-side connection. Setting up Firebase by itself does not enable this."}
          </p>
        </div>
      </aside>

      <section aria-labelledby="workspace-tools" className="space-y-3">
        <h2 id="workspace-tools" className="text-lg font-semibold tracking-tight">Built-in workspace tools</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <Link to="/ai" className="flex items-start gap-3 rounded-xl border border-border bg-card p-4 hover:border-primary/40 focus-visible:ring-2 focus-visible:ring-ring">
            <Bot className="mt-0.5 h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
            <div>
              <h3 className="font-semibold">AI Assistant</h3>
              <p className="mt-1 text-sm text-muted-foreground">Ask about workspace tasks, projects, and schedules.</p>
            </div>
          </Link>
          <Link to="/sops" className="flex items-start gap-3 rounded-xl border border-border bg-card p-4 hover:border-primary/40 focus-visible:ring-2 focus-visible:ring-ring">
            <BookOpen className="mt-0.5 h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
            <div>
              <h3 className="font-semibold">SOPs &amp; knowledge</h3>
              <p className="mt-1 text-sm text-muted-foreground">Write, find, and share your team’s procedures.</p>
            </div>
          </Link>
        </div>
        <McpSnapshotCard />
        {import.meta.env.DEV && <Button variant="outline" asChild><Link to="/local-mcp">Local MCP setup</Link></Button>}
      </section>

      <section aria-labelledby="providers" className="space-y-4">
        <h2 id="providers" className="text-lg font-semibold tracking-tight">Provider catalogue</h2>
        <div className="space-y-3">
          <div className="relative max-w-md">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
            <Input
              type="search"
              aria-label="Search integrations"
              placeholder="Search integrations..."
              autoComplete="off"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              className="pl-9"
            />
          </div>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Provider categories">
            {categories.map((name) => (
              <Button
                key={name}
                variant={category === name ? "default" : "outline"}
                aria-pressed={category === name}
                className="rounded-full"
                size="sm"
                onClick={() => setCategory(name)}
              >
                {name}
              </Button>
            ))}
          </div>
        </div>
        {providers.length === 0 ? (
          <Card role="status" className="p-6 text-center text-sm text-muted-foreground">
            <p>No integrations match this search or category.</p>
            <Button variant="ghost" size="sm" className="mt-2" onClick={() => { setSearch(""); setCategory("All"); }}>Clear filters</Button>
          </Card>
        ) : (
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {providers.map((provider) => <IntegrationCard key={provider.id} def={provider} record={null} catalogueOnly />)}
          </div>
        )}
      </section>

      <section aria-labelledby="delivery-and-api" className="space-y-3">
        <h2 id="delivery-and-api" className="text-lg font-semibold tracking-tight">Delivery and API access</h2>
        <div className="grid gap-4 md:grid-cols-3">
          <Card className="space-y-2 p-4">
            <h3 className="flex items-center gap-2 text-sm font-semibold"><Mail className="h-4 w-4 text-primary" aria-hidden="true" /> Email delivery</h3>
            <p className="text-sm text-muted-foreground">
              {isDemo
                ? "Automated email is off. Demo invitation links only work in the browser where they were created."
                : "Automated email is not available here. Manage invitations in Team settings."}
            </p>
          </Card>
          <Card className="space-y-2 p-4">
            <h3 className="flex items-center gap-2 text-sm font-semibold"><Webhook className="h-4 w-4 text-primary" aria-hidden="true" /> Outgoing webhooks</h3>
            <p className="text-sm text-muted-foreground">Endpoint registration and test events are disabled.</p>
          </Card>
          <Card className="space-y-2 p-4">
            <h3 className="flex items-center gap-2 text-sm font-semibold"><KeyRound className="h-4 w-4 text-primary" aria-hidden="true" /> API keys</h3>
            <p className="text-sm text-muted-foreground">No API credentials are generated or displayed here.</p>
          </Card>
        </div>
      </section>
    </div>
  );
}

