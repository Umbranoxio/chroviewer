import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type RefObject } from 'react';

import { useLocale, useTranslations } from 'use-intl';

import { songBpmTimeToSeconds } from '../../core/beatmap/bpm';
import type { LoopWindow, SongClock } from '../../core/clock/song-clock';
import { formatDuration } from '../../i18n/formats';
import type { TimelineMarker } from '../viewer/timeline-markers';
import type { HandColors, TimelineNote } from '../viewer/timeline-notes';
import { percentOf, useElementWidth } from '../viewer/timeline/timeline';
import { useWaveform } from '../viewer/timeline/use-waveform';
import type { SongTransport } from '../viewer/use-song-transport';
import type { Clip } from './use-clip';

import { cn, type CssVars } from '@/lib/utils';

const stripHeight = 64;
const detailWindowSeconds = 0.4;
const minimumPaddingSeconds = 3;
const paddingShare = 0.5;
const dragThreshold = 4;

type Edge = 'start' | 'end';
type Drag = {
  kind: Edge | 'move' | 'pan';
  x: number;
  scale: number;
  from: LoopWindow;
  view: LoopWindow;
  moved: boolean;
};

interface ClipTrimmerProps {
  clip: Clip;
  colors: HandColors;
  markers: TimelineMarker[];
  notes: TimelineNote[];
  songBpm: number;
  transport: SongTransport;
  window: LoopWindow;
}

export function ClipTrimmer({ clip, colors, markers, notes, songBpm, transport, window }: ClipTrimmerProps) {
  const { duration } = transport;
  const { ref: measureRef, width } = useElementWidth();
  const [storedView, setView] = useState<LoopWindow | null>(null);
  const [dragging, setDragging] = useState<Drag['kind'] | null>(null);
  const dragRef = useRef<Drag | null>(null);
  const playheadRef = useRef<HTMLSpanElement>(null);
  const enabled = clip.editing;
  const view =
    storedView !== null && (dragging !== null || contains(storedView, window))
      ? storedView
      : paddedView(window, duration);
  const viewLength = view.end - view.start;
  const positionOf = (time: number) => percentOf(time - view.start, viewLength);

  usePlayhead(playheadRef, transport.clockRef, view);

  const waveform = useWaveform({
    colors,
    end: view.end,
    height: stripHeight,
    notes,
    start: view.start,
    width,
    windowSeconds: detailWindowSeconds,
  });

  const style: CssVars<'--clip-start' | '--clip-end'> = {
    '--clip-start': `${String(positionOf(window.start))}%`,
    '--clip-end': `${String(100 - positionOf(window.end))}%`,
  };

  function timeAt(event: PointerEvent<HTMLElement>) {
    return view.start + pointerFraction(event) * viewLength;
  }

  function beginDrag(event: PointerEvent<HTMLElement>) {
    if (!enabled || event.button !== 0) return;
    const time = timeAt(event);
    const edge =
      event.target instanceof Element
        ? event.target.closest<HTMLElement>('[data-clip-edge]')?.dataset.clipEdge
        : undefined;
    const kind =
      edge === 'start' || edge === 'end' ? edge : time >= window.start && time <= window.end ? 'move' : 'pan';
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = {
      kind,
      x: event.clientX,
      scale: viewLength / event.currentTarget.clientWidth,
      from: window,
      view,
      moved: false,
    };
    setView(view);
    transport.hold();
  }

  function drag(event: PointerEvent) {
    const active = dragRef.current;
    if (active === null) return;
    const pixels = event.clientX - active.x;
    if (!active.moved && Math.abs(pixels) < dragThreshold) return;
    active.moved = true;
    setDragging(active.kind);
    const delta = pixels * active.scale;
    if (active.kind === 'pan') {
      const length = active.view.end - active.view.start;
      const from = Math.min(Math.max(active.view.start - delta, 0), duration - length);
      setView({ start: from, end: from + length });
      return;
    }
    if (active.kind === 'move') clip.move(active.from.start + delta);
    else clip.trim(active.kind, active.from[active.kind] + delta, 'edge');
  }

  function endDrag(event: PointerEvent<HTMLElement>) {
    const active = dragRef.current;
    if (active === null) return;
    dragRef.current = null;
    setDragging(null);
    if (!active.moved && active.kind === 'move') clip.seek(timeAt(event));
    if (active.moved && active.kind !== 'pan') {
      if (active.kind === 'end') clip.trim('end', window.end);
      if (!isComfortable(view, window, duration)) setView(null);
    }
    transport.release();
  }

  function nudge(edge: Edge) {
    return (event: KeyboardEvent) => {
      const direction = event.key === 'ArrowLeft' ? -1 : event.key === 'ArrowRight' ? 1 : 0;
      if (!enabled || direction === 0) return;
      event.preventDefault();
      clip.trim(edge, window[edge] + direction * songBpmTimeToSeconds(transport.beatStep, songBpm));
    };
  }

  return (
    <div className="flex flex-col gap-2 select-none">
      <div className="px-3">
        <div
          ref={measureRef}
          className={cn(
            'relative h-16 touch-none',
            !enabled
              ? 'pointer-events-none'
              : dragging === 'pan' || dragging === 'move'
                ? 'cursor-grabbing'
                : 'cursor-grab',
          )}
          style={style}
          onPointerDown={beginDrag}
          onPointerMove={drag}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
        >
          <div className="bg-foreground/5 absolute -inset-x-3 inset-y-0 rounded-lg" />
          <div className="absolute inset-0 opacity-25">{waveform}</div>
          <div className="bg-foreground/10 absolute inset-y-0 right-(--clip-end) left-(--clip-start)" />
          <div className="absolute inset-0 [clip-path:inset(0_var(--clip-end)_0_var(--clip-start))]">{waveform}</div>
          {markers
            .filter(
              ({ kind, time }) => (kind === 'miss' || kind === 'bad-cut') && time >= view.start && time <= view.end,
            )
            .map((marker) => (
              <Marker key={marker.id} position={positionOf(marker.time)} badCut={marker.kind === 'bad-cut'} />
            ))}
          <span
            ref={playheadRef}
            className="bg-foreground left-pos-x pointer-events-none absolute inset-y-0 w-0.5 -translate-x-1/2"
          />
          <div className="border-foreground pointer-events-none absolute inset-y-0 right-(--clip-end) left-(--clip-start) border-y-2">
            <TrimHandle
              edge="start"
              enabled={enabled}
              time={window.start}
              duration={duration}
              onKeyDown={nudge('start')}
            />
            <TrimHandle edge="end" enabled={enabled} time={window.end} duration={duration} onKeyDown={nudge('end')} />
          </div>
        </div>
      </div>
      <Overview clip={clip} duration={duration} view={view} window={window} />
    </div>
  );
}

function pointerFraction(event: PointerEvent<HTMLElement>) {
  const bounds = event.currentTarget.getBoundingClientRect();
  return (event.clientX - bounds.left) / bounds.width;
}

function contains(view: LoopWindow, { start, end }: LoopWindow) {
  return start >= view.start && end <= view.end;
}

function paddedView({ start, end }: LoopWindow, duration: number): LoopWindow {
  const padding = Math.max((end - start) * paddingShare, minimumPaddingSeconds);
  return { start: Math.max(start - padding, 0), end: Math.min(end + padding, duration) };
}

function isComfortable(view: LoopWindow, window: LoopWindow, duration: number) {
  const length = view.end - view.start;
  const share = (window.end - window.start) / length;
  const margin = length * 0.05;
  return (
    share > 0.2 &&
    (window.start - view.start > margin || view.start === 0) &&
    (view.end - window.end > margin || view.end >= duration)
  );
}

function usePlayhead(
  playheadRef: RefObject<HTMLElement | null>,
  clockRef: RefObject<SongClock | null>,
  view: LoopWindow,
) {
  const { start, end } = view;
  useEffect(() => {
    let frame = 0;
    const update = () => {
      const time = clockRef.current?.currentTime() ?? start;
      playheadRef.current?.style.setProperty('--pos-x', `${String(percentOf(time - start, end - start))}%`);
      frame = requestAnimationFrame(update);
    };
    update();
    return () => {
      cancelAnimationFrame(frame);
    };
  }, [clockRef, end, playheadRef, start]);
}

function Marker({ badCut, position }: { badCut: boolean; position: number }) {
  const style: CssVars<'--pos-x'> = { '--pos-x': `${String(position)}%` };
  return (
    <span
      className={cn(
        'left-pos-x pointer-events-none absolute bottom-1 size-1.5 -translate-x-1/2 rounded-full',
        badCut ? 'bg-destructive' : 'bg-foreground',
      )}
      style={style}
    />
  );
}

interface TrimHandleProps {
  duration: number;
  edge: Edge;
  enabled: boolean;
  time: number;
  onKeyDown: (event: KeyboardEvent) => void;
}

function TrimHandle({ duration, edge, enabled, time, onKeyDown }: TrimHandleProps) {
  const t = useTranslations('viewer.clip');
  const locale = useLocale();
  return (
    <div
      data-clip-edge={edge}
      role="slider"
      tabIndex={enabled ? 0 : -1}
      aria-label={t(edge === 'start' ? 'trimStart' : 'trimEnd')}
      aria-valuemin={0}
      aria-valuemax={duration}
      aria-valuenow={time}
      aria-valuetext={formatDuration(time, locale)}
      title={t(edge === 'start' ? 'trimStartHint' : 'trimEndHint')}
      className={cn(
        'bg-foreground focus-visible:ring-ring/60 absolute -inset-y-0.5 flex w-3 items-center justify-center outline-none focus-visible:ring-3',
        'before:absolute before:-inset-x-2 before:inset-y-0',
        edge === 'start' ? 'right-full rounded-l-md' : 'left-full rounded-r-md',
        enabled && 'pointer-events-auto cursor-ew-resize',
      )}
      onKeyDown={onKeyDown}
    >
      <span className="bg-background/60 h-5 w-0.5 rounded-full" />
    </div>
  );
}

interface OverviewProps {
  clip: Clip;
  duration: number;
  view: LoopWindow;
  window: LoopWindow;
}

function Overview({ clip, duration, view, window }: OverviewProps) {
  const style: CssVars<'--view-start' | '--view-length' | '--clip-start' | '--clip-length'> = {
    '--view-start': `${String(percentOf(view.start, duration))}%`,
    '--view-length': `${String(percentOf(view.end - view.start, duration))}%`,
    '--clip-start': `${String(percentOf(window.start, duration))}%`,
    '--clip-length': `${String(percentOf(window.end - window.start, duration))}%`,
  };

  function moveTo(event: PointerEvent<HTMLElement>) {
    clip.move(pointerFraction(event) * duration - (window.end - window.start) / 2);
  }

  return (
    <div
      className={cn('relative h-3 touch-none', clip.editing ? 'cursor-pointer' : 'pointer-events-none')}
      style={style}
      onPointerDown={(event) => {
        if (event.button !== 0) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        moveTo(event);
      }}
      onPointerMove={(event) => {
        if (event.currentTarget.hasPointerCapture(event.pointerId)) moveTo(event);
      }}
    >
      <span className="bg-foreground/15 absolute inset-x-0 top-1 h-1 rounded-full" />
      <span className="bg-foreground/25 absolute top-1 left-(--view-start) h-1 w-(--view-length) rounded-full" />
      <span className="bg-foreground absolute top-1 left-(--clip-start) h-1 w-(--clip-length) min-w-1 rounded-full" />
    </div>
  );
}
