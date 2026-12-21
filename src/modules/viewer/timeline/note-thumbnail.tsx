import { useMemo } from 'react';

import { LANE_SIZE } from '../../../core/placement/grid';
import { notesBetween, rgbCss, type HandColors, type TimelineNote } from '../timeline-notes';

const viewWidth = 208;
const viewHeight = 108;
const horizonY = 34;
const laneWidth = 31;
const noteScale = 27 / 68;
const lookAheadSeconds = 1.1;
const depthPerSecond = 3.2;

interface NoteThumbnailProps {
  notes: TimelineNote[];
  colors: HandColors;
  time: number;
}

export function NoteThumbnail({ notes, colors, time }: NoteThumbnailProps) {
  const visible = useMemo(
    () =>
      notesBetween(notes, time - 0.04, time + lookAheadSeconds)
        .filter((note) => Math.abs(note.x) <= LANE_SIZE * 2 && note.lineLayer >= 0 && note.lineLayer <= 2)
        .toReversed(),
    [notes, time],
  );

  return (
    <svg
      className="bg-background block w-full"
      viewBox={`0 0 ${String(viewWidth)} ${String(viewHeight)}`}
      aria-hidden="true"
    >
      <g className="stroke-border">
        {[-2, -1, 0, 1, 2].map((lane) => (
          <path
            key={lane}
            d={`M${String(viewWidth / 2)} ${String(horizonY)}L${String(viewWidth / 2 + lane * laneWidth * 1.2)} ${String(viewHeight)}`}
          />
        ))}
      </g>
      {visible.map((note) => {
        const depth = Math.max(0, note.time - time);
        const scale = 1 / (1 + depth * depthPerSecond);
        const x = viewWidth / 2 + (note.x / LANE_SIZE) * laneWidth * scale;
        const y = horizonY + (56 - note.lineLayer * (laneWidth - 1)) * scale;
        const color = rgbCss(note.customColor ?? (note.colorIndex === 0 ? colors.left : colors.right));
        return (
          <g
            key={`${String(note.time)}:${String(note.x)}:${String(note.lineLayer)}`}
            transform={`translate(${x.toFixed(2)} ${y.toFixed(2)}) scale(${(scale * noteScale).toFixed(3)}) rotate(${String(-note.rotationDeg)}) translate(-50 -50)`}
            opacity={1 - (depth / lookAheadSeconds) * 0.75}
          >
            <rect x="16" y="16" width="68" height="68" rx="9" fill={color} className="stroke-background/50 stroke-2" />
            {note.dot ? (
              <circle cx="50" cy="50" r="13.5" className="fill-foreground" />
            ) : (
              <g transform="translate(0 7)" className="fill-foreground">
                <path d="M24 18.5h52a2.5 2.5 0 0 1 2.5 2.5v2.5L50 41.5 21.5 23.5V21a2.5 2.5 0 0 1 2.5-2.5Z" />
                <circle cx="50" cy="50" r="2.75" />
              </g>
            )}
          </g>
        );
      })}
    </svg>
  );
}
