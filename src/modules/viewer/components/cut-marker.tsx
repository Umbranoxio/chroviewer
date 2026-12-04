import { useEffect, useRef, type RefObject } from 'react';

import type { SongClock } from '../../../core/clock/song-clock';
import type { CutSlice, Segment } from '../../../core/replay/cut-slice';
import type { ReplayNoteEvent } from '../../../core/replay/types';
import type { MapView } from '../../../renderer/map-view';
import type { ViewerHandle } from '../use-viewer-renderer';

import { cn } from '@/lib/utils';

export const cutMarkerArrow = {
  color: '#ef4444',
  shaft: 'M38 2 12 28',
  head: 'M2 38 7.7 23.9 16.1 32.3z',
  strokeWidth: 3.5,
  viewBox: 40,
  emoji: '😱',
  shadow: 'rgb(0 0 0 / 0.8)',
};

export function isCutMarkerVisible(songTime: number, cut: ReplayNoteEvent, reach: number) {
  return Math.abs(songTime - cut.time) <= reach;
}

export function isCutSliceVisible(songTime: number, slice: CutSlice) {
  return songTime >= slice.time;
}

type OverlayContext = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

function strokeSegment(
  context: OverlayContext,
  view: Pick<MapView, 'projectReplayPoint'>,
  [from, to]: Segment,
  width: number,
  height: number,
) {
  const start = view.projectReplayPoint(from);
  const end = view.projectReplayPoint(to);
  if (start === null || end === null) return;
  context.beginPath();
  context.moveTo(start.x * width, start.y * height);
  context.lineTo(end.x * width, end.y * height);
  context.stroke();
}

export function drawCutSlice(
  context: OverlayContext,
  view: Pick<MapView, 'projectReplayPoint'>,
  { slice, limit }: CutSlice,
  width: number,
  height: number,
  scale: number,
) {
  context.save();
  context.lineCap = 'round';
  if (limit !== null) {
    context.strokeStyle = cutMarkerArrow.color;
    context.lineWidth = 2 * scale;
    context.setLineDash([6 * scale, 4 * scale]);
    strokeSegment(context, view, limit, width, height);
  }
  context.setLineDash([]);
  context.shadowColor = cutMarkerArrow.shadow;
  context.shadowBlur = 3 * scale;
  context.strokeStyle = '#ffffff';
  context.lineWidth = 3 * scale;
  strokeSegment(context, view, slice, width, height);
  context.restore();
}

interface CutMarkerProps {
  clockRef: RefObject<SongClock | null>;
  cut: ReplayNoteEvent;
  markerRef: RefObject<HTMLDivElement | null>;
  reach: number;
  slice: CutSlice | null;
  viewerRef: RefObject<ViewerHandle | null>;
}

export function CutMarker({ clockRef, cut, markerRef, reach, slice, viewerRef }: CutMarkerProps) {
  const sliceRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const marker = markerRef.current;
    const sliceCanvas = sliceRef.current;
    const context = sliceCanvas?.getContext('2d') ?? null;
    if (marker === null || sliceCanvas === null || context === null) return;
    let frame = 0;
    let sliceDrawn = false;

    const update = () => {
      const songTime = clockRef.current?.currentTime();
      const view = viewerRef.current?.view;
      const showSlice =
        slice !== null && view !== undefined && songTime !== undefined && isCutSliceVisible(songTime, slice);
      if (showSlice || sliceDrawn) {
        const width = sliceCanvas.clientWidth * devicePixelRatio;
        const height = sliceCanvas.clientHeight * devicePixelRatio;
        if (sliceCanvas.width !== width || sliceCanvas.height !== height) {
          sliceCanvas.width = width;
          sliceCanvas.height = height;
        }
        context.clearRect(0, 0, width, height);
        if (showSlice) drawCutSlice(context, view, slice, width, height, devicePixelRatio);
        sliceDrawn = showSlice;
      }
      const position =
        songTime !== undefined && isCutMarkerVisible(songTime, cut, reach)
          ? (view?.projectReplayPoint(cut.cutPoint) ?? null)
          : null;
      if (position === null) {
        marker.style.opacity = '0';
      } else {
        marker.style.opacity = '1';
        marker.style.left = `${position.x * 100}%`;
        marker.style.top = `${position.y * 100}%`;
      }
      frame = requestAnimationFrame(update);
    };

    frame = requestAnimationFrame(update);
    return () => {
      cancelAnimationFrame(frame);
    };
  }, [clockRef, cut, markerRef, reach, slice, viewerRef]);

  return (
    <>
      <canvas ref={sliceRef} className="pointer-events-none absolute inset-0 size-full" aria-hidden="true" />
      <div
        ref={markerRef}
        className={cn(
          'pointer-events-none absolute z-10 opacity-0 [--marker-size:clamp(2.5rem,18vmin,7rem)] [--marker-emoji-size:calc(var(--marker-size)*0.5)] [--marker-shadow:0_0_2px_rgb(0_0_0/0.8)] motion-safe:transition-opacity motion-safe:duration-200',
          slice === null ? '[--marker-gap:0.25rem]' : '[--marker-gap:calc(var(--marker-size)*0.3)]',
        )}
        aria-hidden="true"
      >
        <svg
          className="absolute bottom-(--marker-gap) left-(--marker-gap) size-(--marker-size) overflow-visible drop-shadow-(--marker-shadow)"
          viewBox={`0 0 ${cutMarkerArrow.viewBox} ${cutMarkerArrow.viewBox}`}
        >
          <path
            d={cutMarkerArrow.shaft}
            stroke={cutMarkerArrow.color}
            strokeWidth={cutMarkerArrow.strokeWidth}
            strokeLinecap="round"
          />
          <path d={cutMarkerArrow.head} fill={cutMarkerArrow.color} />
        </svg>
        <span className="absolute bottom-[calc(var(--marker-size)+var(--marker-gap)-0.5rem)] left-[calc(var(--marker-size)+var(--marker-gap)-0.5rem)] text-(length:--marker-emoji-size) leading-none">
          {cutMarkerArrow.emoji}
        </span>
      </div>
    </>
  );
}
