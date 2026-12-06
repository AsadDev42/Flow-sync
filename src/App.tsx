import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, HashRouter, Routes, Route } from "react-router-dom";
import { ThemeProvider } from "next-themes";
import { WorkspaceProvider } from "./contexts/WorkspaceContext";
import Layout from "./components/Layout";
import Auth from "./pages/Auth";
import Onboarding from "./pages/Onboarding";
import JoinWorkspace from "./pages/JoinWorkspace";
import Dashboard from "./pages/Dashboard";
import Projects from "./pages/Projects";
import Tasks from "./pages/Tasks";
import Kanban from "./pages/Kanban";
import Messages from "./pages/Messages";
import Channels from "./pages/Channels";
import Files from "./pages/Files";
import Calendar from "./pages/Calendar";
import VideoRecording from "./pages/VideoRecording";
import AIAssistant from "./pages/AIAssistant";
import Reminders from "./pages/Reminders";
import Notifications from "./pages/Notifications";
import Settings from "./pages/Settings";
import Billing from "./pages/Billing";
import SOPs from "./pages/SOPs";
import SopReader from "./pages/SopReader";
import Integrations from "./pages/Integrations";
import Reports from "./pages/Reports";
import TimeTracker from "./pages/TimeTracker";
import Leave from "./pages/Leave";
import Payroll from "./pages/Payroll";
import Index from "./pages/Index";

import NotFound from "./pages/NotFound";
import { isPagesDemo } from "@/lib/appRouting";

const Router = isPagesDemo ? HashRouter : BrowserRouter;

const queryClient = new QueryClient();

const App = () => (
  <QueryClientProvider client={queryClient}>
    <ThemeProvider attribute="class" defaultTheme="light" enableSystem>
      <WorkspaceProvider>
        <TooltipProvider>
        <Toaster />
        <Sonner />
        <Router>
          <Routes>
            <Route path="/" element={<Index />} />
            <Route path="/login" element={<Auth />} />
            <Route path="/auth" element={<Auth />} />
            <Route path="/onboarding" element={<Onboarding />} />
            <Route path="/join/:token" element={<JoinWorkspace />} />
            <Route element={<Layout />}>
              <Route path="/dashboard" element={<Dashboard />} />
              <Route path="/projects" element={<Projects />} />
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
              <Route path="/billing" element={<Billing />} />
              <Route path="/sops" element={<SOPs />} />
              <Route path="/sops/:sopId" element={<SopReader />} />
              <Route path="/reports" element={<Reports />} />
              <Route path="/time-tracker" element={<TimeTracker />} />
              <Route path="/leave" element={<Leave />} />
              <Route path="/payroll" element={<Payroll />} />
            </Route>
            <Route path="*" element={<NotFound />} />
          </Routes>
        </Router>
        </TooltipProvider>
      </WorkspaceProvider>
    </ThemeProvider>
  </QueryClientProvider>
);

export default App;

