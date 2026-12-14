import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { HashRouter, Routes, Route } from "react-router-dom";
import { ThemeProvider } from "next-themes";
import Index from "./pages/Index";
import Dashboard from "./pages/Dashboard";
import GroupDashboard from "./pages/GroupDashboard";
import ClientManagement from "./pages/ClientManagement";
import DailyDataEntry from "./pages/DailyDataEntry";
import Login from "./pages/Login";
import UserManagement from "./pages/UserManagement";
import ActivityManagement from "./pages/ActivityManagement";
import PodManagement from "./pages/PodManagement";
import NotFound from "./pages/NotFound";
import ProtectedRoute from "./components/ProtectedRoute";
import { ErrorBoundary } from "./components/ErrorBoundary";

const queryClient = new QueryClient();

const App = () => (
  <QueryClientProvider client={queryClient}>
    {/* Light only. New storageKey so a "dark" choice saved by the old toggle
        can't make Logo/Sonner resolve to dark on a light page. */}
    <ThemeProvider attribute="class" forcedTheme="light" defaultTheme="light" enableSystem={false} storageKey="qc-theme-light">
      <TooltipProvider>
        <Toaster />
        <Sonner />
        <ErrorBoundary>
        <HashRouter>
          <Routes>
            <Route path="/login" element={<Login />} />
            <Route path="/" element={<ProtectedRoute><Index /></ProtectedRoute>} />
            <Route path="/dashboard/:clientId" element={<ProtectedRoute><Dashboard /></ProtectedRoute>} />
            <Route path="/group/:slug" element={<ProtectedRoute><GroupDashboard /></ProtectedRoute>} />
            <Route path="/client-management" element={<ProtectedRoute><ClientManagement /></ProtectedRoute>} />
            <Route path="/activity-management" element={<ProtectedRoute><ActivityManagement /></ProtectedRoute>} />
            <Route path="/daily-data/:clientId" element={<ProtectedRoute><DailyDataEntry /></ProtectedRoute>} />
            <Route path="/user-management" element={<ProtectedRoute><UserManagement /></ProtectedRoute>} />
            <Route path="/pod-management" element={<ProtectedRoute><PodManagement /></ProtectedRoute>} />
            {/* ADD ALL CUSTOM ROUTES ABOVE THE CATCH-ALL "*" ROUTE */}
            <Route path="*" element={<NotFound />} />
          </Routes>
        </HashRouter>
        </ErrorBoundary>
      </TooltipProvider>
    </ThemeProvider>
  </QueryClientProvider>
);

export default App;