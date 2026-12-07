import { FlowSyncMark, FlowSyncWordmark } from "@/components/brand/FlowSyncMark";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { backendMode } from "@/lib/backend";

export default function Auth() {
  const isSampleWorkspace = backendMode === "local";

  return (
    <main className="grid min-h-dvh place-items-center bg-background px-4 py-8 text-foreground">
      <section className="w-full max-w-md space-y-5 rounded-2xl border border-border bg-card p-6 shadow-sm sm:p-8">
        <div className="flex items-center gap-2"><FlowSyncMark className="size-10" /><FlowSyncWordmark className="text-xl" /></div>
        <div className="space-y-2">
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
            {isSampleWorkspace ? "Explore the FlowSync demo" : "Sign-in isn’t connected yet"}
          </h1>
          <p className="text-sm leading-relaxed text-muted-foreground">
            {isSampleWorkspace
              ? "No account or password is needed. This demo uses sample data and saves changes only in this browser."
              : "This workspace still uses a demo identity. Real sign-in needs to be connected before this site can accept account details."}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {isSampleWorkspace && (
            <Button asChild className="rounded-full">
              <Link to="/dashboard">Open sample workspace <ArrowRight aria-hidden className="ml-2 h-4 w-4" /></Link>
            </Button>
          )}
          <Button asChild variant="ghost" className="rounded-full">
            <Link to="/"><ArrowLeft aria-hidden className="mr-2 h-4 w-4" /> Overview</Link>
          </Button>
        </div>
      </section>
    </main>
  );
}
