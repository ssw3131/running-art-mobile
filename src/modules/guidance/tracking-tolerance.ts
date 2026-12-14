/** Bounded guidance corridor, not a road identity or a guarantee of GPS accuracy.
 * Raw fixes remain untouched. Poor fixes (>30m) are rejected by the engines.
 * Separate match/exit thresholds prevent a sidewalk offset freezing progress.
 */
export function trackingTolerance(accuracy: number) {
  const uncertainty = Number.isFinite(accuracy) ? Math.max(0, Math.min(30, accuracy)) : 30;
  const match = Math.min(30, 20 + uncertainty / 3);
  return { match, exit: Math.min(45, Math.max(35, match + 12)), finish: Math.max(25, match + 5) };
}
