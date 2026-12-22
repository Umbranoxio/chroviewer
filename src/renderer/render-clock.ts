let fixedMs: number | null = null;

export function renderClockMs() {
  return fixedMs ?? performance.now();
}

export function fixRenderClock(milliseconds: number | null) {
  fixedMs = milliseconds;
}
