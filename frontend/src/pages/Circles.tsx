import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowLeft, Plus, LogIn, Users } from "lucide-react";
import Navigation from "@/components/Navigation";
import Starfield from "@/components/Starfield";
import { isMockMode } from "@/utils/mockData";
import { createCircle, joinCircle, getMyCircles } from "@/services/circlesAPI";

const Circles = () => {
  const navigate = useNavigate();
  const [mine, setMine] = useState<Array<{ code: string; name: string; members: number; sharing: boolean }>>([]);
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState<"create" | "join" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const mock = isMockMode();

  useEffect(() => {
    if (mock) return;
    getMyCircles().then((r) => setMine(r.circles)).catch(() => {
      /* signed-out visitors just see the join form */
    });
  }, [mock]);

  const onCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!name.trim()) return;
    setBusy("create");
    try {
      const r = await createCircle(name.trim());
      navigate(r.sharePath);
    } catch (err: any) {
      setError(err?.message || "Could not create circle");
    } finally {
      setBusy(null);
    }
  };

  const onJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!code.trim()) return;
    setBusy("join");
    try {
      const clean = code.trim().toUpperCase();
      await joinCircle(clean);
      navigate(`/circle/${clean}`);
    } catch (err: any) {
      setError(err?.message || "Could not join circle");
    } finally {
      setBusy(null);
    }
  };

  return (
    <main className="relative min-h-screen overflow-hidden bg-[#05040a] text-white">
      <Starfield className="pointer-events-none absolute inset-0 h-full w-full" density={2.4} />
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_60%_50%_at_50%_-10%,rgba(142,123,232,0.12),transparent_60%)]" />
      <Navigation />

      <div className="relative z-10 mx-auto max-w-3xl px-6 pb-24 pt-24 md:pt-28">
        <Link
          to="/dashboard"
          className="flex w-fit items-center gap-2 font-mono text-[11px] uppercase tracking-[0.3em] text-white/60 transition-colors hover:text-white"
        >
          <ArrowLeft className="h-4 w-4" /> Hub
        </Link>
        <p className="mt-4 font-mono text-[11px] uppercase tracking-[0.35em] text-[#FFB84D]">/ circles</p>
        <h1 className="mt-2 font-grotesk text-5xl uppercase leading-[0.9] tracking-tight md:text-7xl">
          Race your <span className="font-condiment lowercase tracking-normal text-[#FFB84D]">friends</span>
        </h1>
        <p className="mt-4 max-w-xl font-mono text-sm leading-relaxed text-white/60">
          Monthly standings inside your circle. Everyone syncs their own runs — the board reads the
          cached totals, never anyone's private activities.
        </p>

        {mock && (
          <div className="mt-8 rounded-[20px] border border-[#FFB84D]/30 bg-[#FFB84D]/10 p-5 font-mono text-sm leading-relaxed text-[#FFB84D]">
            You're in mock mode — Circles need your real Strava login. Use ?mock=off and sign in to
            create or join.
          </div>
        )}

        {error && (
          <div className="mt-8 rounded-[20px] border border-red-400/30 bg-red-500/10 p-5 font-mono text-sm text-red-300">
            {error}
          </div>
        )}

        {mine.length > 0 && (
          <div className="mt-10">
            <p className="font-mono text-[11px] uppercase tracking-[0.35em] text-white/40">Your circles</p>
            <div className="mt-4 space-y-3">
              {mine.map((c) => (
                <Link
                  key={c.code}
                  to={`/circle/${c.code}`}
                  className="group flex items-center gap-4 rounded-[20px] border border-white/10 bg-white/[0.03] p-5 transition hover:-translate-y-0.5 hover:border-[#FFB84D]/50"
                >
                  <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[#5E1B2E]">
                    <Users className="h-6 w-6 text-[#F6E3E9]" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-grotesk text-2xl uppercase">{c.name}</span>
                    <span className="mt-0.5 block font-mono text-[11px] tracking-[0.2em] text-white/40">
                      {c.code} · {c.members} racing{c.sharing ? "" : " · paused"}
                    </span>
                  </span>
                  <span className="font-mono text-xs text-[#FFB84D] opacity-0 transition-opacity group-hover:opacity-100">
                    open →
                  </span>
                </Link>
              ))}
            </div>
          </div>
        )}

        <div className="mt-10 grid grid-cols-1 gap-5 md:grid-cols-2">
          <form
            onSubmit={onCreate}
            className="rounded-[24px] border border-white/10 bg-[#BEE1FF] p-7"
            style={{ borderColor: "rgba(0,0,0,0.08)" }}
          >
            <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-black/[0.06]">
              <Plus className="h-6 w-6 text-[#0E2338]" />
            </span>
            <h2 className="mt-5 font-grotesk text-3xl uppercase leading-none text-[#0E2338]">Start one</h2>
            <p className="mt-2 font-mono text-sm leading-relaxed text-[#2C4E70]">
              Name it, get a code, send the link.
            </p>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Weekend Warriors"
              maxLength={60}
              className="mt-5 w-full rounded-xl border border-black/15 bg-white/60 px-4 py-3 font-mono text-sm text-black placeholder:text-black/35 focus:border-black/40 focus:outline-none"
            />
            <button
              type="submit"
              disabled={busy !== null || !name.trim()}
              className="mt-4 w-full rounded-full bg-[#0E2338] px-6 py-3 font-mono text-xs uppercase tracking-[0.25em] text-[#BEE1FF] transition-transform hover:scale-[1.02] disabled:opacity-40 active:scale-[0.97]"
            >
              {busy === "create" ? "Creating…" : "Create circle"}
            </button>
          </form>

          <form
            onSubmit={onJoin}
            className="rounded-[24px] border border-white/10 bg-[#5E1B2E] p-7"
          >
            <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white/10">
              <LogIn className="h-6 w-6 text-[#F6E3E9]" />
            </span>
            <h2 className="mt-5 font-grotesk text-3xl uppercase leading-none text-[#F6E3E9]">Join one</h2>
            <p className="mt-2 font-mono text-sm leading-relaxed text-[#CE8FA3]">
              Got a code? You're one tap from the board.
            </p>
            <input
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
              placeholder="RUN-7F3K"
              maxLength={8}
              className="mt-5 w-full rounded-xl border border-white/15 bg-black/30 px-4 py-3 font-mono text-sm uppercase tracking-[0.2em] text-white placeholder:text-white/30 focus:border-white/40 focus:outline-none"
            />
            <button
              type="submit"
              disabled={busy !== null || !code.trim()}
              className="mt-4 w-full rounded-full bg-[#F6E3E9] px-6 py-3 font-mono text-xs uppercase tracking-[0.25em] text-[#5E1B2E] transition-transform hover:scale-[1.02] disabled:opacity-40 active:scale-[0.97]"
            >
              {busy === "join" ? "Joining…" : "Join circle"}
            </button>
          </form>
        </div>
      </div>
    </main>
  );
};

export default Circles;
