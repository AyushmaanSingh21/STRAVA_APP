import { useEffect, useState } from "react";
import { Coffee, Copy, Check, X, Heart, Smartphone } from "lucide-react";

/**
 * Where tips go. Leave a field empty to hide that option.
 * Everything in RunWrapped stays free; tips never unlock anything
 * (Strava's API rules don't allow charging for their data).
 */
export const SUPPORT = {
  upiId: "ayushmaansingh021@okaxis",
  upiName: "Ayushmaan Singh",
  upiQr: "/support/upi-qr.svg",
  buyMeACoffee: "https://buymeacoffee.com/ayushmaansingh",
  githubSponsors: "", // e.g. "https://github.com/sponsors/AyushmaanSingh21" once approved
};

const UPI_LINK = `upi://pay?pa=${SUPPORT.upiId}&pn=${encodeURIComponent(SUPPORT.upiName)}&cu=INR&tn=${encodeURIComponent("RunWrapped tip")}`;

const OPEN = "rw-tipjar";
/** Open the tip jar from anywhere. */
export const openTipJar = () => window.dispatchEvent(new Event(OPEN));

/** Mounted once in App; listens for openTipJar(). */
const TipJar = () => {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const show = () => setOpen(true);
    window.addEventListener(OPEN, show);
    return () => window.removeEventListener(OPEN, show);
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(SUPPORT.upiId);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      /* clipboard blocked: the id is visible to copy by hand */
    }
  };

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="tipjar-title"
      className="fixed inset-0 z-[100] flex items-end justify-center bg-black/70 backdrop-blur-sm sm:items-center sm:p-6"
      style={{ animation: "tj-fade .25s ease-out both" }}
      onClick={() => setOpen(false)}
    >
      <style>{`@keyframes tj-fade{from{opacity:0}}@keyframes tj-up{from{opacity:0;transform:translateY(28px) scale(.97)}}@keyframes tj-bob{0%,100%{transform:translateY(0) rotate(-3deg)}50%{transform:translateY(-6px) rotate(2deg)}}
@media (prefers-reduced-motion: reduce){.tj-anim{animation:none!important}}`}</style>
      <div
        className="tj-anim relative mt-24 w-full max-w-xl sm:mt-0"
        style={{ animation: "tj-up .45s cubic-bezier(.16,1,.3,1) both" }}
        onClick={(e) => e.stopPropagation()}
      >
        <img
          src="/oob-mascot-runner.webp"
          alt=""
          aria-hidden
          className="tj-anim pointer-events-none absolute -top-14 right-6 w-32 select-none sm:-top-16 sm:w-36"
          style={{ animation: "tj-bob 3.2s ease-in-out infinite", filter: "drop-shadow(0 10px 20px rgba(0,0,0,.5))", zIndex: 2 }}
        />
        <div className="relative max-h-[86vh] overflow-y-auto rounded-t-[28px] border border-white/10 bg-[#141317] px-6 pb-7 pt-10 text-white sm:rounded-[28px] sm:px-9 sm:pb-9">
        <button
          onClick={() => setOpen(false)}
          aria-label="Close"
          className="absolute left-4 top-4 flex h-9 w-9 items-center justify-center rounded-full border border-white/10 text-white/60 transition hover:border-[#FFB84D] hover:text-[#FFB84D]"
        >
          <X className="h-4 w-4" />
        </button>

        <p className="mt-2 font-mono text-[11px] uppercase tracking-[0.35em] text-[#FFB84D]">/ the tip jar</p>
        <h2 id="tipjar-title" className="mt-3 font-grotesk text-4xl uppercase leading-[0.95] tracking-tight sm:text-5xl">
          Liked your wrap?
        </h2>
        <p className="mt-1 font-condiment text-3xl text-[#FFB84D]">no pressure, honestly.</p>
        <p className="mt-4 max-w-md font-mono text-[13px] leading-relaxed text-white/65">
          RunWrapped is free and it's staying free. If it made you smile, you can buy the runner who built it a
          coffee. Or a post-run samosa. Both are appreciated.
        </p>

        <div className="mt-7 grid gap-4 sm:grid-cols-[auto_1fr]">
          {/* India: UPI */}
          <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4 sm:w-[228px]">
            <p className="font-mono text-[10px] uppercase tracking-[0.3em] text-white/50">India · UPI</p>
            <img src={SUPPORT.upiQr} alt={`UPI QR code for ${SUPPORT.upiId}`} className="mx-auto mt-3 hidden w-40 rounded-xl sm:block" />
            <a
              href={UPI_LINK}
              className="mt-3 flex items-center justify-center gap-2 rounded-full bg-[#FFB84D] px-4 py-3 font-mono text-[11px] font-bold uppercase tracking-[0.18em] text-black transition active:scale-[0.97] sm:hidden"
            >
              <Smartphone className="h-4 w-4" /> Open UPI app
            </a>
            <button
              onClick={copy}
              className="mt-3 flex w-full items-center justify-center gap-2 rounded-full border border-white/10 px-3 py-2 font-mono text-[10.5px] text-white/75 transition hover:border-[#FFB84D] hover:text-[#FFB84D]"
              aria-label="Copy UPI ID"
            >
              <span className="break-all">{SUPPORT.upiId}</span>
              {copied ? <Check className="h-3.5 w-3.5 shrink-0 text-[#2FB67C]" /> : <Copy className="h-3.5 w-3.5 shrink-0" />}
            </button>
          </div>

          {/* Everywhere else */}
          <div className="flex flex-col gap-3">
            <p className="font-mono text-[10px] uppercase tracking-[0.3em] text-white/50">Anywhere else</p>
            {SUPPORT.buyMeACoffee && (
              <a
                href={SUPPORT.buyMeACoffee}
                target="_blank"
                rel="noopener noreferrer"
                className="group flex items-center gap-3 rounded-2xl border border-white/10 bg-white/[0.03] p-4 transition hover:border-[#FFB84D]"
              >
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#FFDD00] text-black">
                  <Coffee className="h-5 w-5" />
                </span>
                <span>
                  <span className="block font-grotesk text-xl uppercase leading-none">Buy me a coffee</span>
                  <span className="mt-1 block font-mono text-[11px] text-white/50">cards, from anywhere</span>
                </span>
              </a>
            )}
            {SUPPORT.githubSponsors && (
              <a
                href={SUPPORT.githubSponsors}
                target="_blank"
                rel="noopener noreferrer"
                className="group flex items-center gap-3 rounded-2xl border border-white/10 bg-white/[0.03] p-4 transition hover:border-[#FFB84D]"
              >
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#DB61A2] text-white">
                  <Heart className="h-5 w-5 fill-current" />
                </span>
                <span>
                  <span className="block font-grotesk text-xl uppercase leading-none">GitHub Sponsors</span>
                  <span className="mt-1 block font-mono text-[11px] text-white/50">for the devs in the house</span>
                </span>
              </a>
            )}
            <p className="mt-auto font-mono text-[11px] leading-relaxed text-white/40">
              Tips help cover the Strava API bill that keeps this running. Nothing is locked behind them. Every card
              stays free.
            </p>
          </div>
        </div>
        </div>
      </div>
    </div>
  );
};

export default TipJar;
