import { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { handleStravaCallback, initiateStravaLogin } from "../services/stravaAuth";

const Callback = () => {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [error, setError] = useState("");

  useEffect(() => {
    let alive = true;
    const run = async () => {
      const denied = params.get("error");
      const code = params.get("code");
      if (denied || !code) {
        setError(
          denied === "access_denied"
            ? "You declined the Strava connection. We need it to read your runs."
            : "Strava didn't send a login code. Please connect again."
        );
        return;
      }
      const result = await handleStravaCallback(code, params.get("state"));
      if (!alive) return;
      if (result.ok) navigate("/dashboard", { replace: true });
      else setError(result.error);
    };
    run();
    return () => {
      alive = false;
    };
  }, [params, navigate]);

  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-[#0B0910] px-6 text-center text-white">
      {error ? (
        <>
          <h1 className="font-grotesk text-5xl uppercase tracking-tight md:text-6xl">
            False <span className="font-condiment normal-case tracking-normal text-[#FFB84D]">start</span>
          </h1>
          <p role="alert" className="mt-5 max-w-md font-mono text-sm leading-relaxed text-white/70">
            {error}
          </p>
          <div className="mt-8 flex flex-wrap justify-center gap-3">
            <button
              onClick={initiateStravaLogin}
              className="rounded-full bg-[#FC4C02] px-7 py-3.5 font-grotesk uppercase tracking-widest text-white"
            >
              Connect Strava
            </button>
            <Link
              to="/"
              className="rounded-full border border-white/15 px-7 py-3.5 font-grotesk uppercase tracking-widest text-white/80"
            >
              Home
            </Link>
          </div>
        </>
      ) : (
        <>
          <div className="h-10 w-10 animate-spin rounded-full border-4 border-white/15 border-t-[#FFB84D]" />
          <p className="mt-5 font-mono text-sm text-white/70">Connecting to Strava…</p>
        </>
      )}
    </main>
  );
};

export default Callback;
