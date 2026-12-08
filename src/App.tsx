import { lazy } from "react";
import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, HashRouter, Routes, Route } from "react-router-dom";
import { ThemeProvider } from "next-themes";
import { WorkspaceProvider } from "./contexts/WorkspaceContext";
import RouteBoundary from "./components/RouteBoundary";
const Layout = lazy(() => import("./components/Layout"));
const LocalMcp = lazy(() => import("./pages/LocalMcp"));
const ProjectWorkspace = lazy(() => import("./pages/ProjectWorkspace"));

import { isPagesDemo } from "@/lib/appRouting";

const Auth = lazy(() => import("./pages/Auth"));
const Onboarding = lazy(() => import("./pages/Onboarding"));
const JoinWorkspace = lazy(() => import("./pages/JoinWorkspace"));
const Dashboard = lazy(() => import("./pages/Dashboard"));
const Projects = lazy(() => import("./pages/Projects"));
const Tasks = lazy(() => import("./pages/Tasks"));
const Kanban = lazy(() => import("./pages/Kanban"));
const Messages = lazy(() => import("./pages/Messages"));
const Channels = lazy(() => import("./pages/Channels"));
const Files = lazy(() => import("./pages/Files"));
const Calendar = lazy(() => import("./pages/Calendar"));
const VideoRecording = lazy(() => import("./pages/VideoRecording"));
const AIAssistant = lazy(() => import("./pages/AIAssistant"));
const Reminders = lazy(() => import("./pages/Reminders"));
const Notifications = lazy(() => import("./pages/Notifications"));
const Settings = lazy(() => import("./pages/Settings"));
const Billing = lazy(() => import("./pages/Billing"));
const SOPs = lazy(() => import("./pages/SOPs"));
const SopReader = lazy(() => import("./pages/SopReader"));
const Integrations = lazy(() => import("./pages/Integrations"));
const Reports = lazy(() => import("./pages/Reports"));
const TimeTracker = lazy(() => import("./pages/TimeTracker"));
const WeeklyTimesheets = lazy(() => import("./pages/WeeklyTimesheets"));
const Leave = lazy(() => import("./pages/Leave"));
const Payroll = lazy(() => import("./pages/Payroll"));
const FinanceOverview = lazy(() => import("./pages/Finance"));
const CompanyExpenses = lazy(() => import("./pages/Finance").then(({ CompanyExpenses }) => ({ default: CompanyExpenses })));
const Index = lazy(() => import("./pages/Index"));
const NotFound = lazy(() => import("./pages/NotFound"));

const Router = isPagesDemo || window.location.hash.startsWith("#/") ? HashRouter : BrowserRouter;

const queryClient = new QueryClient();

const App = () => (
  <QueryClientProvider client={queryClient}>
    <ThemeProvider attribute="class" defaultTheme="light" enableSystem>
      <WorkspaceProvider>
        <TooltipProvider>
        <Toaster />
        <Sonner />
        <Router>
          <RouteBoundary>
            <Routes>
            <Route path="/" element={<Index />} />
            <Route path="/login" element={<Auth />} />
            <Route path="/auth" element={<Auth />} />
            <Route path="/onboarding" element={<Onboarding />} />
            <Route path="/join/:token" element={<JoinWorkspace />} />
            <Route element={<Layout />}>
              <Route path="/dashboard" element={<Dashboard />} />
              <Route path="/projects" element={<Projects />} />
              <Route path="/projects/:projectId" element={<ProjectWorkspace />} />
              <Route path="/tasks" element={<Tasks />} />
              <Route path="/kanban" element={<Kanban />} />
              <Route path="/channels" element={<Channels />} />
              <Route path="/messages" element={<Messages />} />
              <Route path="/calendar" element={<Calendar />} />
              <Route path="/video-recording" element={<VideoRecording />} />
              <Route path="/files" element={<Files />} />
              <Route path="/ai" element={<AIAssistant />} />
              <Route path="/reminders" element={<Reminders />} />
              <Route path="/notifications" element={<Notifications />} />
              <Route path="/settings" element={<Settings />} />
              <Route path="/integrations" element={<Integrations />} />
              {import.meta.env.DEV && <Route path="/local-mcp" element={<LocalMcp />} />}
              <Route path="/billing" element={<Billing />} />
              <Route path="/sops" element={<SOPs />} />
              <Route path="/sops/:sopId" element={<SopReader />} />
              <Route path="/reports" element={<Reports />} />
              <Route path="/time-tracker" element={<TimeTracker />} />
              <Route path="/timesheets" element={<WeeklyTimesheets />} />
              <Route path="/leave" element={<Leave />} />
              <Route path="/payroll" element={<Payroll />} />
              <Route path="/finance" element={<FinanceOverview />} />
              <Route path="/finance/expenses" element={<CompanyExpenses />} />
            </Route>
            <Route path="*" element={<NotFound />} />
            </Routes>
          </RouteBoundary>
        </Router>
        </TooltipProvider>
      </WorkspaceProvider>
    </ThemeProvider>
  </QueryClientProvider>
);

export default App;


