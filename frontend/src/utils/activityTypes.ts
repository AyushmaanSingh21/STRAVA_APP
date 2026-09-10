/**
 * Canonical run-type predicate. The product targets running — every stat card,
 * monthly aggregate and leaderboard row must exclude Walk/Ride/Hike/Swim/etc.
 * Trail and virtual runs count; everything else doesn't.
 */
export const RUN_TYPES = ["Run", "TrailRun", "VirtualRun"] as const;

export const isRunActivity = (a: any): boolean => {
  if (!a) return false;
  const t = a.type ?? a.sport_type;
  return (RUN_TYPES as readonly string[]).includes(t);
};
