import type { NjsEvent } from '../beatmap/types';
import { easingFromId, type EasingFunction } from '../easing';

export interface SpawnState {
  noteJumpSpeed: number;
  halfJumpDuration: number;
  halfJumpDurationInBeats: number;
  jumpDuration: number;
  jumpDistance: number;
  halfJumpDistance: number;
}

export interface SpawnProvider {
  baseHalfJumpDurationInBeats: number;
  maxHalfJumpDurationInBeats: number;
  spawnAheadHalfJumpDurationInBeats: number;
  stateAt(songBpmTime: number): SpawnState;
}

interface Segment {
  start: number;
  end: number;
  relativeNjs: number;
  nextRelativeNjs: number;
  easing: EasingFunction;
}

export function createSpawnProvider(
  njsEvents: NjsEvent[],
  baseNoteJumpSpeed: number,
  noteStartBeatOffset: number,
  songBpm: number,
  recordedJumpDistance?: number,
  minimumHalfJumpDurationInBeats = 0.25,
): SpawnProvider {
  const oneBeatDuration = 60 / songBpm;
  const baseHalfJumpDurationInBeats =
    recordedJumpDistance !== undefined && recordedJumpDistance > 0 && baseNoteJumpSpeed > 0
      ? recordedJumpDistance / baseNoteJumpSpeed / 2 / oneBeatDuration
      : calculateHalfJumpDuration(baseNoteJumpSpeed, noteStartBeatOffset, songBpm, minimumHalfJumpDurationInBeats);
  const usesRecordedJumpDuration = recordedJumpDistance !== undefined && recordedJumpDistance > 0;

  const events: NjsEvent[] = [
    { jsonTime: 0, songBpmTime: 0, usePrevious: 0, easing: 0, relativeNjs: 0 },
    ...[...njsEvents].sort((a, b) => a.songBpmTime - b.songBpmTime),
  ];
  const minimumRelativeNjs = Math.min(0, ...njsEvents.map((event) => event.relativeNjs));
  const minimumSpeedFactor = Math.min(Math.max(baseNoteJumpSpeed + minimumRelativeNjs, 0.01) / baseNoteJumpSpeed, 1);
  const spawnAheadHalfJumpDurationInBeats = usesRecordedJumpDuration
    ? baseHalfJumpDurationInBeats
    : baseHalfJumpDurationInBeats / minimumSpeedFactor;

  let maxHalfJumpDurationInBeats = 0;
  const resolved: number[] = [];
  for (const event of events) {
    const insertRelativeNjs = event.usePrevious === 1 ? 0 : event.relativeNjs;
    const factor = usesRecordedJumpDuration
      ? 1
      : Math.min(Math.max(baseNoteJumpSpeed + insertRelativeNjs, 0.01) / baseNoteJumpSpeed, 1);
    maxHalfJumpDurationInBeats = Math.max(maxHalfJumpDurationInBeats, Math.ceil(baseHalfJumpDurationInBeats / factor));
    const previous = resolved[resolved.length - 1] ?? 0;
    resolved.push(event.usePrevious === 1 ? previous : event.relativeNjs);
  }

  const segments: Segment[] = events.map((event, i) => {
    const next = events[i + 1];
    const relativeNjs = resolved[i] ?? 0;
    return {
      start: event.songBpmTime,
      end: next?.songBpmTime ?? Infinity,
      relativeNjs,
      nextRelativeNjs: next === undefined ? relativeNjs : (resolved[i + 1] ?? 0),
      easing: easingFromId(next === undefined ? 0 : next.easing >= 4 && next.easing <= 18 ? 0 : next.easing),
    };
  });

  function stateFor(noteJumpSpeed: number): SpawnState {
    const factor = usesRecordedJumpDuration ? 1 : Math.min(noteJumpSpeed / baseNoteJumpSpeed, 1);
    const halfJumpDuration = (oneBeatDuration * baseHalfJumpDurationInBeats) / factor;
    const jumpDuration = halfJumpDuration * 2;
    const jumpDistance = noteJumpSpeed * jumpDuration;
    return {
      noteJumpSpeed,
      halfJumpDuration,
      halfJumpDurationInBeats: baseHalfJumpDurationInBeats / factor,
      jumpDuration,
      jumpDistance,
      halfJumpDistance: jumpDistance / 2,
    };
  }

  function stateAt(songBpmTime: number): SpawnState {
    let active: Segment | undefined;
    for (const segment of segments) {
      if (segment.start > songBpmTime) break;
      active = segment;
    }
    if (active === undefined) return stateFor(baseNoteJumpSpeed);
    const span = active.end - active.start;
    const normalized = Number.isFinite(span) && span > 0 ? (songBpmTime - active.start) / span : 0;
    const eased = active.easing(normalized);
    const relativeNjs = active.relativeNjs + (active.nextRelativeNjs - active.relativeNjs) * eased;
    return stateFor(Math.max(baseNoteJumpSpeed + relativeNjs, 0.01));
  }

  return { baseHalfJumpDurationInBeats, maxHalfJumpDurationInBeats, spawnAheadHalfJumpDurationInBeats, stateAt };
}

function calculateHalfJumpDuration(
  noteJumpSpeed: number,
  startBeatOffset: number,
  bpm: number,
  minimumHalfJumpDurationInBeats: number,
) {
  let halfJumpDuration = 4;
  const secondsPerBeat = 60 / bpm;
  while (noteJumpSpeed * secondsPerBeat * halfJumpDuration > 17.999) halfJumpDuration /= 2;
  return Math.max(halfJumpDuration + startBeatOffset, minimumHalfJumpDurationInBeats);
}
