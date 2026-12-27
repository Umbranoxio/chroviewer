import type { ReplayPose, ReplayTransform } from './types';

export interface ReplayFrameSample {
  from: ReplayPose;
  to: ReplayPose;
  amount: number;
}

export function sampleReplayFrames(frames: ReplayPose[], time: number): ReplayFrameSample | null {
  const first = frames[0];
  const last = frames.at(-1);
  if (first === undefined || last === undefined) return null;
  if (time < first.time) return { from: first, to: first, amount: 0 };
  if (time >= last.time) return { from: last, to: last, amount: 0 };
  const index = lastFrameIndex(frames, time);
  const from = frames[index] ?? first;
  const to = frames[index + 1] ?? last;
  const duration = to.time - from.time;
  return { from, to, amount: duration <= 0 ? 0 : (time - from.time) / duration };
}

export function replayFpsAt(frames: ReplayPose[], time: number) {
  let total = 0;
  let count = 0;
  for (let index = lastFrameIndex(frames, time); index >= 0; index--) {
    const frame = frames[index];
    if (frame === undefined || frame.time <= time - 1) break;
    if (frame.fps <= 0) continue;
    total += frame.fps;
    count++;
  }
  return count === 0 ? null : Math.round(total / count);
}

function lastFrameIndex(frames: ReplayPose[], time: number) {
  let low = 0;
  let high = frames.length;
  while (low < high) {
    const middle = (low + high) >>> 1;
    if ((frames[middle]?.time ?? Number.POSITIVE_INFINITY) <= time) low = middle + 1;
    else high = middle;
  }
  return low - 1;
}

const DEFAULT_HEAD: ReplayTransform = { position: { x: 0, y: 1.7, z: 0 }, rotation: { x: 0, y: 0, z: 0, w: 1 } };

export function recordedHead(head: ReplayTransform) {
  const { x, y, z } = head.position;
  return x === 0 && y === 0 && z === 0 ? DEFAULT_HEAD : head;
}
