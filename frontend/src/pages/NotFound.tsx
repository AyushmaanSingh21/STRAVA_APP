import { Link, useLocation } from "react-router-dom";
import Navigation from "@/components/Navigation";

const NotFound = () => {
  const { pathname } = useLocation();

  return (
    <div className="relative min-h-screen overflow-hidden bg-[#0B0910] text-white">
      <Navigation />

      {/* Faint ambient glow, same family as the Recap / Hub backdrops */}
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_60%_50%_at_50%_0%,rgba(142,123,232,0.12),transparent_60%)]" />

      <main className="relative z-10 mx-auto flex min-h-screen max-w-3xl flex-col items-start justify-center px-6 pt-24 md:px-10">
        <p className="font-mono text-[11px] uppercase tracking-[0.35em] text-[#FFB84D]">/ 404 · off course</p>

        <h1 className="mt-4 font-grotesk text-[clamp(3.2rem,11vw,7.5rem)] uppercase leading-[0.9] tracking-tight">
          Wrong turn
          <span className="mt-2 block font-condiment normal-case leading-none tracking-normal text-[#FFB84D] md:mt-5">
            at km 4<span className="text-white">.</span>
          </span>
        </h1>

        <p className="mt-6 max-w-md font-mono text-sm leading-relaxed text-white/60">
          There&apos;s no route at{" "}
          <span className="break-all rounded bg-white/[0.06] px-1.5 py-0.5 text-white/80">{pathname}</span>. Happens to the
          best of us. Let&apos;s get you back on the course.
        </p>

        <div className="mt-10 flex flex-wrap gap-3">
          <Link
            to="/"
            className="rounded-full bg-[#FFB84D] px-6 py-3 font-mono text-xs font-bold uppercase tracking-[0.2em] text-black transition-transform duration-150 hover:scale-[1.03] active:scale-[0.97]"
          >
            Back to start
          </Link>
          <Link
            to="/dashboard"
            className="rounded-full border border-white/15 px-6 py-3 font-mono text-xs uppercase tracking-[0.2em] text-white/80 transition-colors duration-150 hover:border-[#FFB84D] hover:text-[#FFB84D] active:scale-[0.97]"
          >
            Dashboard
          </Link>
        </div>
      </main>
    </div>
  );
};

export default NotFound;
