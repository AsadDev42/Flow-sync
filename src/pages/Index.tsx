import { isPagesDemo } from "@/lib/appRouting";
import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { motion, useReducedMotion } from "framer-motion";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import {
  ArrowRight,
  BarChart3,
  BookOpen,
  Bot,
  Briefcase,
  Calendar,
  CalendarCheck,
  Clock,
  FileText,
  Layers,
  Layout,
  MessageSquare,
  Plug,
  Users,
  Video,
  Wallet,
} from "lucide-react";
import { db } from "@/lib/db";
import type { BillingCycle, BillingPlan } from "@/lib/billing";
import PlanCard from "@/components/billing/PlanCard";

const spring = { type: "spring" as const, stiffness: 320, damping: 28, duration: 0.24 };

// The public pricing section reads the SAME plan catalogue as /billing.

const FEATURES = [
  { icon: MessageSquare, title: "Channels & direct messages", desc: "Team conversations organised in channels, plus one-to-one direct messages." },
  { icon: Briefcase, title: "Projects & tasks", desc: "Plan projects and track tasks from first step to done." },
  { icon: Layout, title: "Kanban boards", desc: "Drag-and-drop boards that save where every task stands." },
  { icon: Calendar, title: "Calendar & reminders", desc: "A shared calendar with reminders so nothing slips." },
  { icon: FileText, title: "Files & storage", desc: "Upload, organise and preview workspace files in folders." },
  { icon: Video, title: "Screen recording", desc: "Record your screen and share the recording with your channel." },
  { icon: Clock, title: "Time tracking & reports", desc: "Track time on work and review it in reports." },
  { icon: CalendarCheck, title: "Leave approvals", desc: "Request leave and approve it with balances tracked automatically." },
  { icon: Wallet, title: "Payroll & payslips", desc: "Pay profiles, payroll runs and itemised payslips for the team." },
  { icon: BookOpen, title: "SOPs & knowledge base", desc: "Write and read the team's standard operating procedures." },
  { icon: Bot, title: "AI assistant", desc: "Answers questions from your workspace data — tasks, leave, time and more." },
  { icon: Users, title: "Client records", desc: "Keep client details alongside the work you do for them." },
  { icon: Plug, title: "Integrations, webhooks & API keys", desc: "Connect tools, send webhooks and issue API keys for your workspace." },
];

const STEPS = [
  { step: "Step 1", title: "Create your workspace", desc: "Set up your workspace and make it your team's home." },
  { step: "Step 2", title: "Invite your team", desc: "Bring everyone in with roles for admins and members." },
  { step: "Step 3", title: "Organise projects & channels", desc: "Structure work into projects, tasks, boards and channels." },
  { step: "Step 4", title: "Run the whole operation", desc: "Time, leave and payroll included — the day-to-day runs in one place." },
];

const FAQS = [
  {
    q: "What is Flow-sync?",
    a: "Flow-sync is one workspace for a team's communication and operations: channels and direct messages, projects and tasks with kanban boards, calendar and reminders, files, screen recording, time tracking, leave approvals, payroll, SOPs, client records and an AI assistant.",
  },
  {
    q: "What's included?",
    a: "Every workspace includes the core modules — messaging, projects, tasks, calendar, files and time tracking. Plans differ in member, project and storage limits and in which modules they include, such as payroll and the AI assistant; the plan cards above list exactly what each plan includes.",
  },
  {
    q: "How does billing work?",
    a: "Pick a plan in the app and change it any time; plan changes are recorded in your billing history, and payments are processed via Stripe when payments are live for your workspace.",
  },
  {
    q: "Can I cancel?",
    a: "Yes, switch plans or cancel from Billing at any time.",
  },
  {
    q: "Where does my data live?",
    a: "In your workspace, protected by per-organisation access rules; payroll data is visible only to Owners and Admins.",
  },
  {
    q: "Does it work on mobile?",
    a: "It runs in the browser on desktop and mobile.",
  },
];

function HeroPreview() {
  return (
    <div className="mx-auto mt-16 max-w-4xl rounded-2xl border border-border bg-card text-left shadow-sm" aria-hidden="true">
      <div className="flex items-center gap-2 border-b border-border px-4 py-3">
        <span className="h-2.5 w-2.5 rounded-full bg-muted" />
        <span className="h-2.5 w-2.5 rounded-full bg-muted" />
        <span className="h-2.5 w-2.5 rounded-full bg-muted" />
        <span className="ml-3 text-xs text-muted-foreground">Flow-sync workspace</span>
      </div>
      <div className="grid grid-cols-1 gap-4 p-4 sm:grid-cols-[160px_1fr]">
        <div className="hidden space-y-2 sm:block">
          {["Channels", "Projects", "Calendar", "Payroll"].map((item) => (
            <div key={item} className="rounded-md bg-secondary px-3 py-2 text-xs text-secondary-foreground">
              {item}
            </div>
          ))}
        </div>
        <div className="grid grid-cols-3 gap-3">
          {["To do", "In progress", "Done"].map((col, ci) => (
            <div key={col} className="space-y-2">
              <p className="text-xs font-medium text-muted-foreground">{col}</p>
              {[0, 1].map((ri) => (
                <div key={ri} className="space-y-2 rounded-lg border border-border p-3">
                  <div className={`h-2 rounded bg-muted ${ri === 0 ? "w-4/5" : "w-3/5"}`} />
                  <div className={`h-2 rounded bg-muted ${ci === 2 ? "w-2/5" : "w-3/5"}`} />
                </div>
              ))}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export default function Index() {
  const reduceMotion = useReducedMotion();
  const navigate = useNavigate();
  const { hash } = useLocation();
  const entryPath = isPagesDemo ? "/dashboard" : "/auth";
  const entryLabel = isPagesDemo ? "Open demo" : "Get started";

  useEffect(() => {
    const section = hash.slice(1);
    if (section) document.getElementById(section)?.scrollIntoView();
  }, [hash]);
  const [isAnnual, setIsAnnual] = useState(true);
  const [plans, setPlans] = useState<BillingPlan[] | null>(null);
  const [plansError, setPlansError] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const list = await db.billing.plans.list();
        if (!cancelled) setPlans(list ?? []);
      } catch {
        if (!cancelled) setPlansError(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const cycle: BillingCycle = isAnnual ? "annual" : "monthly";

  const fadeUp = (delay = 0) => ({
    initial: reduceMotion ? (false as const) : { opacity: 0, y: 16 },
    whileInView: { opacity: 1, y: 0 },
    viewport: { once: true },
    transition: { ...spring, delay: reduceMotion ? 0 : delay },
  });

  return (
    <div className="min-h-screen bg-background text-foreground">
      {/* Navbar */}
      <nav className="fixed top-0 z-50 w-full border-b border-border bg-background">
        <div className="container mx-auto flex h-16 items-center justify-between px-4">
          <Link to="/" className="flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary text-primary-foreground">
              <Layers className="h-5 w-5" />
            </span>
            <span className="text-xl font-bold">Flow-sync</span>
          </Link>
          <div className="hidden items-center gap-6 md:flex">
            <Link to={{ pathname: "/", hash: "#features" }} className="text-sm font-medium text-muted-foreground hover:text-foreground">Features</Link>
            <Link to={{ pathname: "/", hash: "#how-it-works" }} className="text-sm font-medium text-muted-foreground hover:text-foreground">How it works</Link>
            <Link to={{ pathname: "/", hash: "#pricing" }} className="text-sm font-medium text-muted-foreground hover:text-foreground">Pricing</Link>
            <Link to={{ pathname: "/", hash: "#faq" }} className="text-sm font-medium text-muted-foreground hover:text-foreground">FAQ</Link>
          </div>
          <div className="flex items-center gap-3">
            {!isPagesDemo && <Button variant="ghost" asChild className="hidden md:inline-flex">
              <Link to="/login">Log in</Link>
            </Button>}
            <Button asChild>
              <Link to={entryPath}>{entryLabel}</Link>
            </Button>
          </div>
        </div>
      </nav>

      <main className="pb-16 pt-32">
        {/* Hero */}
        <section className="container mx-auto px-4 text-center">
          <motion.div {...fadeUp()} className="mx-auto max-w-4xl">
            {isPagesDemo && <p className="mb-4 text-sm font-medium text-primary">Interactive demo · Sample data stays in this browser</p>}
            <h1 className="mb-6 text-4xl sm:text-5xl font-bold leading-tight tracking-tight md:text-6xl">
              One Workspace. <br className="hidden sm:block" /> Every Workflow.
            </h1>
            <p className="mx-auto mb-10 max-w-2xl text-xl leading-relaxed text-muted-foreground">
              Flow-sync brings your team&apos;s channels, projects, tasks, calendar, files, time, leave and
              payroll into one workspace, so the whole operation runs in one place.
            </p>
            <div className="flex flex-col items-center justify-center gap-4 sm:flex-row">
              <Button size="lg" asChild className="h-12 w-full px-8 text-base sm:w-auto">
                <Link to={entryPath}>
                  {entryLabel} <ArrowRight className="ml-2 h-5 w-5" />
                </Link>
              </Button>
              <Button size="lg" variant="outline" asChild className="h-12 w-full px-8 text-base sm:w-auto">
                <Link to={{ pathname: "/", hash: "#pricing" }}>See pricing</Link>
              </Button>
            </div>
          </motion.div>
          <motion.div {...fadeUp(0.1)}>
            <HeroPreview />
          </motion.div>
        </section>

        {/* Features */}
        <section id="features" className="scroll-mt-20 container mx-auto px-4 py-24">
          <div className="mb-14 text-center">
            <h2 className="mb-4 text-3xl font-bold md:text-4xl">Everything your team runs on</h2>
            <p className="mx-auto max-w-2xl text-lg text-muted-foreground">
              The modules that are in Flow-sync today — no disconnected tools, no context switching between apps.
            </p>
          </div>
          <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map((feature, i) => (
              <motion.div key={feature.title} {...fadeUp((i % 3) * 0.05)}>
                <Card className="h-full p-6">
                  <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-lg bg-primary/10 text-primary">
                    <feature.icon className="h-6 w-6" />
                  </div>
                  <h3 className="mb-2 text-lg font-semibold">{feature.title}</h3>
                  <p className="text-sm text-muted-foreground">{feature.desc}</p>
                </Card>
              </motion.div>
            ))}
          </div>
        </section>

        {/* How it works */}
        <section id="how-it-works" className="scroll-mt-20 container mx-auto border-t border-border px-4 py-24">
          <div className="mb-14 text-center">
            <h2 className="mb-4 text-3xl font-bold md:text-4xl">How it works</h2>
            <p className="mx-auto max-w-2xl text-lg text-muted-foreground">
              Four steps from sign-up to a running operation.
            </p>
          </div>
          <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-4">
            {STEPS.map((s, i) => (
              <motion.div key={s.step} {...fadeUp(i * 0.05)}>
                <Card className="h-full p-6">
                  <p className="mb-2 text-sm font-semibold text-primary">{s.step}</p>
                  <h3 className="mb-2 text-lg font-semibold">{s.title}</h3>
                  <p className="text-sm text-muted-foreground">{s.desc}</p>
                </Card>
              </motion.div>
            ))}
          </div>
        </section>

        {/* Pricing — the same plan records as /billing */}
        <section id="pricing" className="scroll-mt-20 container mx-auto border-t border-border px-4 py-24">
          <div className="mb-12 text-center">
            <h2 className="mb-4 text-3xl font-bold md:text-4xl">Pricing</h2>
            <p className="mx-auto mb-8 max-w-2xl text-lg text-muted-foreground">
              The same plans you&apos;ll see in Billing inside the app.
            </p>
            <div className="flex items-center justify-center gap-3">
              <Label htmlFor="landing-cycle" className={!isAnnual ? "font-medium text-foreground" : "text-muted-foreground"}>
                Monthly
              </Label>
              <Switch id="landing-cycle" checked={isAnnual} onCheckedChange={setIsAnnual} />
              <span className={isAnnual ? "text-sm font-medium text-foreground" : "text-sm text-muted-foreground"}>
                Annually
              </span>
            </div>
          </div>

          {plansError ? (
            <Card className="mx-auto max-w-xl p-8 text-center">
              <p className="mb-4 text-muted-foreground">See plans in the app.</p>
              <Button asChild>
                <Link to={entryPath}>{entryLabel}</Link>
              </Button>
            </Card>
          ) : plans == null ? (
            <div className="mx-auto grid max-w-5xl grid-cols-1 gap-6 md:grid-cols-3">
              <Skeleton className="h-80 w-full" />
              <Skeleton className="h-80 w-full" />
              <Skeleton className="h-80 w-full" />
            </div>
          ) : (
            <div className="mx-auto grid max-w-5xl grid-cols-1 gap-6 pt-3 md:grid-cols-3">
              {plans.map((plan) => (
                <PlanCard
                  key={plan.id}
                  plan={plan}
                  cycle={cycle}
                  actionLabel={entryLabel}
                  onSelect={() => navigate(entryPath)}
                />
              ))}
            </div>
          )}
          <p className="mx-auto mt-8 flex max-w-2xl items-center justify-center gap-2 text-center text-sm text-muted-foreground">
            <BarChart3 className="h-4 w-4 shrink-0" />
            Prices are per user per month. Change or cancel your plan from Billing at any time.
          </p>
        </section>

        {/* FAQ */}
        <section id="faq" className="scroll-mt-20 container mx-auto max-w-3xl border-t border-border px-4 py-24">
          <div className="mb-10 text-center">
            <h2 className="text-3xl font-bold md:text-4xl">Frequently asked questions</h2>
          </div>
          <Accordion type="single" collapsible className="w-full">
            {FAQS.map((faq, i) => (
              <AccordionItem key={faq.q} value={`item-${i}`}>
                <AccordionTrigger className="text-left text-base">{faq.q}</AccordionTrigger>
                <AccordionContent className="text-base leading-relaxed text-muted-foreground">
                  {faq.a}
                </AccordionContent>
              </AccordionItem>
            ))}
          </Accordion>
        </section>

        {/* Final CTA */}
        <section className="container mx-auto px-4 py-12">
          <motion.div {...fadeUp()}>
            <Card className="mx-auto max-w-4xl p-10 text-center md:p-14">
              <h2 className="mb-4 text-3xl font-bold md:text-4xl">Run your whole operation in one workspace</h2>
              <p className="mx-auto mb-8 max-w-2xl text-lg text-muted-foreground">
                Create your workspace, invite your team, and organise projects and channels today.
              </p>
              <Button size="lg" asChild className="h-12 px-8 text-base">
                <Link to={entryPath}>
                  {entryLabel} <ArrowRight className="ml-2 h-5 w-5" />
                </Link>
              </Button>
            </Card>
          </motion.div>
        </section>
      </main>

      {/* Footer */}
      <footer className="border-t border-border py-10">
        <div className="container mx-auto flex flex-col items-center gap-5 px-4 text-center">
          <Link to="/" className="flex items-center gap-2">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-primary text-primary-foreground">
              <Layers className="h-4 w-4" />
            </span>
            <span className="text-lg font-bold">Flow-sync</span>
          </Link>
          <div className="flex flex-wrap items-center justify-center gap-6 text-sm text-muted-foreground">
            <Link to={{ pathname: "/", hash: "#features" }} className="hover:text-foreground">Features</Link>
            <Link to={{ pathname: "/", hash: "#how-it-works" }} className="hover:text-foreground">How it works</Link>
            <Link to={{ pathname: "/", hash: "#pricing" }} className="hover:text-foreground">Pricing</Link>
            <Link to={{ pathname: "/", hash: "#faq" }} className="hover:text-foreground">FAQ</Link>
            {!isPagesDemo && <Link to="/login" className="hover:text-foreground">Log in</Link>}
          </div>
          <p className="text-sm text-muted-foreground">© 2026 Flow-sync. All rights reserved.</p>
        </div>
      </footer>
    </div>
  );
}
