import type { ReplayScoreState } from './scoring';
import type { Replay } from './types';

export interface PPCurve {
  maxPP: number;
  curve: readonly (readonly [accuracy: number, multiplier: number])[];
}

export type PPRealm = 'ppv3' | 'main';

const unrankedModifiers = new Set(['NO', 'NB', 'NA', 'SS']);

export function replayPPAt(replay: Replay, state: ReplayScoreState, time: number, { maxPP, curve }: PPCurve) {
  if (state.maximumScore === 0) return 0;
  const { modifiers } = replay.metadata;
  if (modifiers.some((modifier) => unrankedModifiers.has(modifier))) return 0;
  if (modifiers.includes('NF') && replay.energies.some((event) => event.time <= time && event.energy <= 0)) return 0;
  return curveMultiplier(state.accuracy, curve) * maxPP;
}

function curveMultiplier(accuracy: number, curve: PPCurve['curve']) {
  const lowerIndex = curve.findIndex(([point]) => accuracy >= point);
  const lower = curve[lowerIndex];
  const upper = curve[lowerIndex - 1];
  if (lower === undefined) return 0;
  if (upper === undefined) return lower[1];
  return lower[1] + ((upper[1] - lower[1]) * (accuracy - lower[0])) / (upper[0] - lower[0]);
}
