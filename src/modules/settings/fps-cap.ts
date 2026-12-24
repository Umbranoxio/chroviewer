export const FPS_CAP_STOPS = [30, 60, 75, 90, 100, 120, 144, 165, 180, 185, 240, 280, 300, 360, 480, 500, 540, 1000, 0];
export const UNLIMITED_FPS_POSITION = FPS_CAP_STOPS.length - 1;

const LAST_CAP_POSITION = UNLIMITED_FPS_POSITION - 1;
const SNAP_REACH = 0.2;

export function fpsCapPosition(cap: number) {
  if (cap === 0) return UNLIMITED_FPS_POSITION;
  const upper = FPS_CAP_STOPS.findIndex((stop) => stop >= cap);
  const [from, to] = [FPS_CAP_STOPS[upper - 1], FPS_CAP_STOPS[upper]];
  return from === undefined || to === undefined ? 0 : upper - (to - cap) / (to - from);
}

export function fpsCapAt(position: number) {
  const nearest = Math.round(position);
  const snaps = Math.abs(position - nearest) < SNAP_REACH || position > LAST_CAP_POSITION;
  const from = FPS_CAP_STOPS[snaps ? nearest : Math.floor(position)] ?? 0;
  const to = FPS_CAP_STOPS[Math.ceil(position)] ?? 0;
  return snaps ? from : Math.round(from + (to - from) * (position - Math.floor(position)));
}

export function steppedFpsCap(cap: number, position: number) {
  if (position === 0 || position === UNLIMITED_FPS_POSITION) return fpsCapAt(position);
  const current = fpsCapPosition(cap);
  return fpsCapAt(position > current ? Math.floor(current) + 1 : Math.ceil(current) - 1);
}
