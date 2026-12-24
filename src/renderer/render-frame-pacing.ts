const EARLY_TOLERANCE_MS = 1;

export function nextRenderDeadline(timestamp: number, deadline: number, interval: number) {
  const early = deadline - timestamp;
  if (early > Math.min(EARLY_TOLERANCE_MS, interval / 2)) return null;
  const due = Math.abs(early) < interval * 0.01 ? timestamp : deadline;
  return Math.max(due + interval, timestamp);
}
