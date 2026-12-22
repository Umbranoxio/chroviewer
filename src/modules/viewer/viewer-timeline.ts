import { secondsToSongBpmTime, songBpmTimeToSeconds } from '../../core/beatmap/bpm';

export function quantizedBeatAt(time: number, songBpm: number, beatStep: number) {
  return Math.round(secondsToSongBpmTime(time, songBpm) / beatStep) * beatStep;
}

export function snapToBeat(time: number, songBpm: number, beatStep: number, duration: number) {
  const snapped = songBpmTimeToSeconds(quantizedBeatAt(time, songBpm, beatStep), songBpm);
  return Math.min(Math.max(snapped, 0), duration);
}
