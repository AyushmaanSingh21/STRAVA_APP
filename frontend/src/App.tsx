import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route } from "react-router-dom";
import Index from "./pages/Index";
import Dashboard from "./pages/Dashboard";
import Cards from "./pages/Cards";
import Roast from "./pages/Roast";
import About from "./pages/About";
import NotFound from "./pages/NotFound";
import Callback from "./pages/Callback";
import DataTest from "./pages/DataTest";
import Wrap from "./pages/Wrap";
import Recap from "./pages/Recap";
import Circles from "./pages/Circles";
import CircleBoard from "./pages/CircleBoard";
import Hub from "./pages/Hub";
import { lazy, Suspense } from "react";
// Race Mode pulls in three.js; load it only when someone opens it.
const RacePage = lazy(() => import("./race/RacePage"));
import ProtectedRoute from "./components/ProtectedRoute";

const queryClient = new QueryClient();

const App = () => (
  <QueryClientProvider client={queryClient}>
    <TooltipProvider>
      <Toaster />
      <Sonner />
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<Index />} />
          {/* Hub is just navigation — no Strava data, so it needs no auth guard */}
          <Route path="/dashboard" element={<Hub />} />
          {/* Previous dashboard, kept reachable while the hub takes over /dashboard */}
          <Route
            path="/dashboard-old"
            element={
              <ProtectedRoute>
                <Dashboard />
              </ProtectedRoute>
            }
          />
          <Route
            path="/cards"
            element={
              <ProtectedRoute>
                <Cards />
              </ProtectedRoute>
            }
          />
          {/* Monthly share card: same design, one month of runs only */}
          <Route
            path="/cards/monthly/:month?"
            element={
              <ProtectedRoute>
                <Cards monthly />
              </ProtectedRoute>
            }
          />
          <Route
            path="/roast"
            element={
              <ProtectedRoute>
                <Roast />
              </ProtectedRoute>
            }
          />
          <Route
            path="/wrap/race"
            element={
              <ProtectedRoute>
                <Suspense fallback={<div className="min-h-screen bg-[#07060D]" />}>
                  <RacePage />
                </Suspense>
              </ProtectedRoute>
            }
          />
          <Route path="/about" element={<About />} />
          <Route
            path="/wrap"
            element={
              <ProtectedRoute>
                <Wrap />
              </ProtectedRoute>
            }
          />
          <Route
            path="/recap/:month?"
            element={
              <ProtectedRoute>
                <Recap />
              </ProtectedRoute>
            }
          />
          <Route
            path="/circles"
            element={
              <ProtectedRoute>
                <Circles />
              </ProtectedRoute>
            }
          />
          <Route
            path="/circle/:code"
            element={
              <ProtectedRoute>
                <CircleBoard />
              </ProtectedRoute>
            }
          />
          <Route path="/callback" element={<Callback />} />
          <Route
            path="/data-test"
            element={
              <ProtectedRoute>
                <DataTest />
              </ProtectedRoute>
            }
          />
          {/* ADD ALL CUSTOM ROUTES ABOVE THE CATCH-ALL "*" ROUTE */}
          <Route path="*" element={<NotFound />} />
        </Routes>
      </BrowserRouter>
    </TooltipProvider>
  </QueryClientProvider>
);

export default App;
