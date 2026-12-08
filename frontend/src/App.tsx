import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route } from "react-router-dom";
import TipJar from "@/components/TipJar";
import FloatingTipJar from "@/components/FloatingTipJar";
import { Analytics } from "@vercel/analytics/react";
import Index from "./pages/Index";
import Cards from "./pages/Cards";
import About from "./pages/About";
import NotFound from "./pages/NotFound";
import Callback from "./pages/Callback";
import Wrap from "./pages/Wrap";
import Recap from "./pages/Recap";
import Hub from "./pages/Hub";
import { lazy, Suspense } from "react";
// Race Mode pulls in three.js; load it only when someone opens it.
const RacePage = lazy(() => import("./race/RacePage"));
const MonthRacePage = lazy(() => import("./race/MonthRacePage"));
import ProtectedRoute from "./components/ProtectedRoute";

const queryClient = new QueryClient();

const App = () => (
  <QueryClientProvider client={queryClient}>
    <TooltipProvider>
      <Toaster />
      <TipJar />
      {/* Vercel Web Analytics: cookieless page views. Query strings are dropped so
          the one-time Strava ?code= on /callback is never sent anywhere. */}
      <Analytics beforeSend={(e) => ({ ...e, url: e.url.split("?")[0] })} />
      <Sonner />
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<Index />} />
          {/* Hub is just navigation — no Strava data, so it needs no auth guard */}
          <Route path="/dashboard" element={<Hub />} />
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
            path="/wrap/race"
            element={
              <ProtectedRoute>
                <Suspense fallback={<div className="min-h-screen bg-[#07060D]" />}>
                  <RacePage />
                </Suspense>
              </ProtectedRoute>
            }
          />
          <Route
            path="/recap/race/:month?"
            element={
              <ProtectedRoute>
                <Suspense fallback={<div className="min-h-screen bg-[#07060D]" />}>
                  <MonthRacePage />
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
          <Route path="/callback" element={<Callback />} />
          {/* ADD ALL CUSTOM ROUTES ABOVE THE CATCH-ALL "*" ROUTE */}
          <Route path="*" element={<NotFound />} />
        </Routes>
        <FloatingTipJar />
      </BrowserRouter>
    </TooltipProvider>
  </QueryClientProvider>
);

export default App;
