import { songBpmTimeToSeconds } from '../../core/beatmap/bpm';
import type { Bookmark, Difficulty } from '../../core/beatmap/types';
import type { Replay } from '../../core/replay/types';

interface MarkerBase {
  id: string;
  time: number;
}

export type TimelineMarker = MarkerBase &
  (
    | { kind: 'miss' | 'bad-cut' }
    | { kind: 'pause'; duration: number }
    | { kind: 'bookmark'; text: string; color: string }
  );

export type BookmarkMarker = Extract<TimelineMarker, { kind: 'bookmark' }>;

const markerLeadInSeconds = 1.5;

export function isBookmark(marker: TimelineMarker): marker is BookmarkMarker {
  return marker.kind === 'bookmark';
}

export function clusterMarkers<Marker extends TimelineMarker>(markers: Marker[], minimumGapSeconds: number) {
  const clusters: { id: string; time: number; markers: Marker[] }[] = [];
  for (const marker of markers) {
    const previous = clusters.at(-1);
    if (previous !== undefined && marker.time - previous.time < minimumGapSeconds) previous.markers.push(marker);
    else clusters.push({ id: marker.id, time: marker.time, markers: [marker] });
  }
  return clusters;
}

export function markerSeekTime(time: number, playing: boolean) {
  return playing ? Math.max(0, time - markerLeadInSeconds) : time;
}

function bookmarkColor(bookmark: Bookmark) {
  const clamp = (channel: number) => Math.min(Math.max(channel, 0), 1);
  const [red, green, blue, alpha] = bookmark.color;
  return `rgb(${String(Math.round(clamp(red) * 255))} ${String(Math.round(clamp(green) * 255))} ${String(Math.round(clamp(blue) * 255))} / ${String(clamp(alpha))})`;
}

export function buildTimelineMarkers(
  replay: Replay | null,
  difficulty: Difficulty | null,
  songBpm: number,
  showBookmarks: boolean,
) {
  const markers: TimelineMarker[] = [];
  for (const [index, note] of (replay?.notes ?? []).entries()) {
    if (note.eventType !== 2 && note.eventType !== 3) continue;
    markers.push({
      id: `note-${String(index)}`,
      kind: note.eventType === 2 ? 'bad-cut' : 'miss',
      time: note.noteId.time,
    });
  }
  for (const [index, pause] of (replay?.pauses ?? []).entries()) {
    markers.push({
      id: `pause-${String(index)}`,
      kind: 'pause',
      time: pause.time,
      duration: Number(pause.duration) / 1000,
    });
  }
  if (showBookmarks) {
    for (const [index, bookmark] of (difficulty?.bookmarks ?? []).entries()) {
      markers.push({
        id: `bookmark-${String(index)}`,
        kind: 'bookmark',
        time: songBpmTimeToSeconds(bookmark.songBpmTime, songBpm),
        text: bookmark.name,
        color: bookmarkColor(bookmark),
      });
    }
  }
  return markers.sort((left, right) => left.time - right.time);
}
