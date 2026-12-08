/** Strava's required attribution (official logo, unmodified). */
const PoweredByStrava = ({ className = "" }: { className?: string }) => (
  <a
    href="https://www.strava.com"
    target="_blank"
    rel="noopener noreferrer"
    className={`pointer-events-auto inline-block opacity-75 transition-opacity hover:opacity-100 ${className}`}
  >
    <img src="/brand/powered-by-strava-white.svg" alt="Powered by Strava" className="h-3 w-auto md:h-3.5" />
  </a>
);

export default PoweredByStrava;
