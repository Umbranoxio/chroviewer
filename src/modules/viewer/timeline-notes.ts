import { songBpmTimeToSeconds } from '../../core/beatmap/bpm';
import type { LoopWindow } from '../../core/clock/song-clock';
import type { Rgb } from '../../core/colors';
import type { MapRenderData, NoteInstance } from '../../core/placement/map-render-data';
import { upperBound } from '../../core/replay/scoring';

export interface TimelineNote extends Pick<
  NoteInstance,
  'x' | 'lineLayer' | 'rotationDeg' | 'colorIndex' | 'dot' | 'customColor'
> {
  time: number;
}

export interface HandColors {
  left: Rgb;
  right: Rgb;
}

const densityWindowSeconds = 1;
const barWindowSeconds = 1.6;

export function buildTimelineNotes(data: MapRenderData): TimelineNote[] {
  return data.notes
    .filter((note) => note.interactable)
    .map(({ beat, x, lineLayer, rotationDeg, colorIndex, dot, customColor }) => ({
      time: songBpmTimeToSeconds(beat, data.songBpm),
      x,
      lineLayer,
      rotationDeg,
      colorIndex,
      dot,
      customColor,
    }))
    .sort((left, right) => left.time - right.time);
}

export function notesBetween(notes: TimelineNote[], start: number, end: number) {
  return notes.slice(
    upperBound(notes, start, (note) => note.time),
    upperBound(notes, end, (note) => note.time),
  );
}

export function notesPerSecondAt(notes: TimelineNote[], time: number) {
  return notesBetween(notes, time - densityWindowSeconds / 2, time + densityWindowSeconds / 2).length;
}

export function densityPaths(
  notes: TimelineNote[],
  range: LoopWindow,
  width: number,
  height: number,
  barWidth: number,
  windowSeconds = barWindowSeconds,
) {
  const duration = range.end - range.start;
  const bars = Math.floor(width / barWidth);
  if (bars <= 0 || duration <= 0) return { left: '', right: '' };
  const reach = Math.max(windowSeconds, duration / bars) / 2;
  const counts = Array.from({ length: bars }, (_, index) => {
    const center = range.start + ((index + 0.5) / bars) * duration;
    const near = notesBetween(notes, center - reach, center + reach);
    const left = near.filter((note) => note.colorIndex === 0).length;
    return { left, right: near.length - left };
  });
  const peak = Math.max(1, ...counts.flatMap(({ left, right }) => [left, right]));
  const half = height / 2;
  const bar = (index: number, count: number, side: -1 | 1) => {
    const x = index * barWidth;
    const length = Math.max(0.5, (count / peak) * (half - 0.5)) * side;
    return `M${String(x)} ${String(half + side * 0.5)}h${String(barWidth - 1)}v${length.toFixed(2)}h${String(1 - barWidth)}z`;
  };
  return {
    left: counts.map(({ left }, index) => bar(index, left, -1)).join(''),
    right: counts.map(({ right }, index) => bar(index, right, 1)).join(''),
  };
}

export function rgbCss([red, green, blue]: Rgb) {
  return `rgb(${[red, green, blue].map((channel) => String(Math.round(channel * 255))).join(' ')})`;
}
