import {
  useCallback,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
  type WheelEvent,
} from 'react';

import { CircleOff, Pause, X } from 'lucide-react';
import { useLocale, useTranslations } from 'use-intl';

import { songBpmTimeToSeconds } from '../../../core/beatmap/bpm';
import type { LoopWindow } from '../../../core/clock/song-clock';
import type { ReplayScoreTimeline } from '../../../core/replay/scoring';
import { formatDuration } from '../../../i18n/formats';
import {
  clusterMarkers,
  isBookmark,
  markerSeekTime,
  type BookmarkMarker,
  type TimelineMarker,
} from '../timeline-markers';
import { densityPaths, rgbCss, type HandColors, type TimelineNote } from '../timeline-notes';
import { useTransportTime, type SongTransport, type TransportTime } from '../use-song-transport';
import { quantizedBeatAt } from '../viewer-timeline';
import { TimelinePreview } from './timeline-preview';

import { Button } from '@/components/ui/button';
import { Slider } from '@/components/ui/slider';

import type { CssVars } from '@/lib/utils';

const barWidth = 4;
const waveHeight = 48;
const markerWidth = 18;
const previewHalfWidth = 104;
const minimumLabelWidth = 44;
const minimumLoopSeconds = 0.2;

interface TimelineProps {
  colors: HandColors;
  interactive: boolean;
  markers: TimelineMarker[];
  notes: TimelineNote[];
  scoreTimeline: ReplayScoreTimeline | null;
  songBpm: number;
  transport: SongTransport;
  onWheel: (event: WheelEvent) => void;
}

export function Timeline({
  colors,
  interactive,
  markers,
  notes,
  scoreTimeline,
  songBpm,
  transport,
  onWheel,
}: TimelineProps) {
  const { beatStep, duration, loop, playing, seek, time } = transport;
  const { ref: measureRef, width } = useElementWidth();
  const [hover, setHover] = useState<{ time: number; markers: TimelineMarker[] } | null>(null);
  const [draftLoop, setDraftLoop] = useState<LoopWindow | null>(null);
  const loopAnchorRef = useRef<number | null>(null);
  const bookmarks = useMemo(() => markers.filter(isBookmark), [markers]);
  const clusters = useMemo(
    () =>
      clusterMarkers(
        markers.filter((marker) => !isBookmark(marker)),
        width === 0 ? 0 : (markerWidth / width) * duration,
      ),
    [duration, markers, width],
  );
  const waveform = useMemo(() => {
    const paths = densityPaths(notes, duration, width, waveHeight, barWidth);
    return (
      <svg className="absolute inset-0" width={width} height={waveHeight} aria-hidden="true">
        <path d={paths.left} fill={rgbCss(colors.left)} />
        <path d={paths.right} fill={rgbCss(colors.right)} />
      </svg>
    );
  }, [colors, duration, notes, width]);
  const visibleLoop = draftLoop ?? loop;

  const hoverX = hover === null ? 0 : (percentOf(hover.time, duration) / 100) * width;
  const hoverStyle: CssVars<'--hover-x' | '--preview-x'> = {
    '--hover-x': `${String(hoverX)}px`,
    '--preview-x': `${String(Math.min(Math.max(hoverX, previewHalfWidth), width - previewHalfWidth))}px`,
  };

  function timeAt(event: ReactPointerEvent<HTMLElement>) {
    const bounds = event.currentTarget.getBoundingClientRect();
    return Math.min(Math.max((event.clientX - bounds.left) / bounds.width, 0), 1) * duration;
  }

  function snapToBeat(seconds: number) {
    return Math.min(songBpmTimeToSeconds(quantizedBeatAt(seconds, songBpm, beatStep), songBpm), duration);
  }

  function beginLoopEdit(event: ReactPointerEvent<HTMLElement>) {
    if (!interactive || event.button !== 0) return;
    const edge =
      event.target instanceof Element
        ? event.target.closest<HTMLElement>('[data-loop-edge]')?.dataset.loopEdge
        : undefined;
    if (edge === undefined && !event.shiftKey) return;
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    loopAnchorRef.current =
      loop !== null && edge !== undefined ? (edge === 'start' ? loop.end : loop.start) : snapToBeat(timeAt(event));
  }

  function commitLoopEdit() {
    loopAnchorRef.current = null;
    if (draftLoop === null) return;
    setDraftLoop(null);
    if (draftLoop.end - draftLoop.start >= minimumLoopSeconds) transport.changeLoop(draftLoop);
  }

  return (
    <div
      ref={measureRef}
      className="relative h-17 touch-none select-none"
      onPointerDownCapture={beginLoopEdit}
      onPointerDown={(event) => {
        const seconds = timeAt(event);
        setHover({ time: seconds, markers: [] });
        if (!interactive || event.button !== 0) return;
        transport.hold();
        seek(seconds);
      }}
      onPointerMove={(event) => {
        const seconds = timeAt(event);
        const anchor = loopAnchorRef.current;
        if (anchor !== null) {
          const edge = snapToBeat(seconds);
          setDraftLoop({ start: Math.min(anchor, edge), end: Math.max(anchor, edge) });
        }
        setHover({ time: seconds, markers: [] });
      }}
      onPointerUp={(event) => {
        commitLoopEdit();
        transport.release();
        if (event.pointerType !== 'mouse') setHover(null);
      }}
      onPointerCancel={() => {
        loopAnchorRef.current = null;
        setDraftLoop(null);
        transport.release();
        setHover(null);
      }}
      onPointerLeave={() => {
        setHover(null);
      }}
      onWheel={interactive ? onWheel : undefined}
    >
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-12">
        <div className="absolute inset-0 opacity-45">{waveform}</div>
        <PlayedRegion time={time} duration={duration}>
          {waveform}
        </PlayedRegion>
      </div>
      {interactive && <ScrubSlider time={time} duration={duration} onSeek={seek} />}
      {bookmarks.map((bookmark, index) => (
        <BookmarkSection
          key={bookmark.id}
          bookmark={bookmark}
          labelWidth={
            clusters.length > 0
              ? 0
              : (((bookmarks[index + 1]?.time ?? duration) - bookmark.time) / Math.max(duration, 1)) * width - 8
          }
          position={percentOf(bookmark.time, duration)}
        />
      ))}
      {visibleLoop !== null && <LoopRegion loop={visibleLoop} duration={duration} />}
      {hover !== null && (
        <span
          className="bg-foreground/60 pointer-events-none absolute bottom-0 left-(--hover-x) h-12 w-px"
          style={hoverStyle}
        />
      )}
      {clusters.map((cluster) => (
        <MarkerButton
          key={cluster.id}
          markers={cluster.markers}
          time={cluster.time}
          position={percentOf(cluster.time, duration)}
          interactive={interactive}
          onHover={() => {
            setHover({ time: cluster.time, markers: cluster.markers });
          }}
          onSelect={() => {
            seek(markerSeekTime(cluster.time, playing));
          }}
        />
      ))}
      {hover !== null && width > 0 && (
        <div
          className="pointer-events-none absolute bottom-full left-(--preview-x) z-40 mb-2 -translate-x-1/2"
          style={hoverStyle}
        >
          <TimelinePreview
            beatStep={beatStep}
            colors={colors}
            markers={hover.markers}
            notes={notes}
            scoreTimeline={scoreTimeline}
            section={bookmarks.findLast((bookmark) => bookmark.time <= hover.time)?.text}
            songBpm={songBpm}
            time={hover.time}
          />
        </div>
      )}
    </div>
  );
}

function percentOf(seconds: number, duration: number) {
  return duration <= 0 ? 0 : Math.min(Math.max(seconds / duration, 0), 1) * 100;
}

function useElementWidth() {
  const [width, setWidth] = useState(0);
  const ref = useCallback((element: HTMLDivElement) => {
    const observer = new ResizeObserver(([entry]) => {
      if (entry !== undefined) setWidth(Math.floor(entry.contentRect.width));
    });
    observer.observe(element);
    return () => {
      observer.disconnect();
    };
  }, []);
  return { ref, width };
}

interface PlayedRegionProps {
  children: ReactNode;
  duration: number;
  time: TransportTime;
}

function PlayedRegion({ children, duration, time }: PlayedRegionProps) {
  const style: CssVars<'--pos-x'> = { '--pos-x': `${String(percentOf(useTransportTime(time), duration))}%` };
  return (
    <div className="absolute inset-0" style={style}>
      <div className="absolute inset-0 [clip-path:inset(0_calc(100%-var(--pos-x))_0_0)]">{children}</div>
      <span className="bg-foreground left-pos-x absolute inset-y-0 w-0.5 -translate-x-1/2 rounded-full" />
      <span className="bg-foreground ring-background/60 left-pos-x absolute -top-1 size-2.5 -translate-x-1/2 rounded-full ring-2" />
    </div>
  );
}

interface ScrubSliderProps {
  duration: number;
  time: TransportTime;
  onSeek: (time: number) => void;
}

function ScrubSlider({ duration, time: timeStore, onSeek }: ScrubSliderProps) {
  const time = useTransportTime(timeStore);
  const locale = useLocale();
  const t = useTranslations('viewer.transport');
  return (
    <Slider
      variant="transport"
      aria-label={t('songPosition')}
      aria-valuetext={t('timeRange', {
        current: formatDuration(time, locale),
        duration: formatDuration(duration, locale),
      })}
      min={0}
      max={duration}
      step={0.01}
      value={time}
      onValueChange={onSeek}
    />
  );
}

interface BookmarkSectionProps {
  bookmark: BookmarkMarker;
  labelWidth: number;
  position: number;
}

function BookmarkSection({ bookmark, labelWidth, position }: BookmarkSectionProps) {
  const style: CssVars<'--pos-x' | '--swatch-color' | '--label-width'> = {
    '--pos-x': `${String(position)}%`,
    '--swatch-color': bookmark.color,
    '--label-width': `${String(Math.floor(labelWidth))}px`,
  };
  return (
    <div className="left-pos-x pointer-events-none absolute inset-y-0" style={style}>
      <span className="bg-swatch absolute bottom-0 h-12 w-px -translate-x-1/2 opacity-45" />
      {labelWidth >= minimumLabelWidth ? (
        <span className="absolute top-0 left-0 flex max-w-(--label-width) -translate-x-0.75 items-center gap-1.5">
          <span className="bg-swatch size-1.5 shrink-0 rounded-full" />
          <span className="text-foreground/85 text-2xs truncate leading-4">{bookmark.text}</span>
        </span>
      ) : (
        <span className="bg-swatch absolute bottom-0 size-1.5 -translate-x-1/2 translate-y-1 rounded-full" />
      )}
    </div>
  );
}

function LoopRegion({ loop, duration }: { loop: LoopWindow; duration: number }) {
  const start = percentOf(loop.start, duration);
  const style: CssVars<'--pos-x' | '--loop-width'> = {
    '--pos-x': `${String(start)}%`,
    '--loop-width': `${String(percentOf(loop.end, duration) - start)}%`,
  };
  return (
    <div
      className="bg-foreground/15 border-foreground left-pos-x pointer-events-none absolute bottom-0 h-12 w-(--loop-width) border-x-3"
      style={style}
    >
      <span
        data-loop-edge="start"
        className="pointer-events-auto absolute inset-y-0 -left-2 w-3 cursor-ew-resize"
        aria-hidden="true"
      />
      <span
        data-loop-edge="end"
        className="pointer-events-auto absolute inset-y-0 -right-2 w-3 cursor-ew-resize"
        aria-hidden="true"
      />
    </div>
  );
}

interface MarkerButtonProps {
  interactive: boolean;
  markers: TimelineMarker[];
  position: number;
  time: number;
  onHover: () => void;
  onSelect: () => void;
}

function MarkerButton({ interactive, markers, position, time, onHover, onSelect }: MarkerButtonProps) {
  const t = useTranslations('viewer.transport');
  const locale = useLocale();
  const hasBadCut = markers.some((marker) => marker.kind === 'bad-cut');
  const [first] = markers;
  const style: CssVars<'--pos-x'> = { '--pos-x': `${String(position)}%` };
  const title =
    markers.length > 1
      ? t('markerCount', { count: markers.length })
      : t(first?.kind === 'pause' ? 'markerPause' : hasBadCut ? 'markerBadCut' : 'markerMiss');

  return (
    <div className="left-pos-x pointer-events-none absolute inset-y-0" style={style}>
      <span className="bg-foreground/40 absolute top-4 bottom-0 w-px -translate-x-1/2" />
      <Button
        variant={markers.length > 1 ? 'marker-cluster' : 'marker'}
        size="marker"
        className="pointer-events-auto absolute top-0 left-0 -translate-x-1/2"
        aria-label={t('markerAt', { marker: title, time: formatDuration(time, locale) })}
        tabIndex={interactive ? undefined : -1}
        onPointerEnter={onHover}
        onPointerMove={(event) => {
          event.stopPropagation();
        }}
        onPointerDown={(event) => {
          event.stopPropagation();
        }}
        onClick={interactive ? onSelect : undefined}
      >
        {markers.length > 1 ? (
          markers.length
        ) : first?.kind === 'pause' ? (
          <Pause aria-hidden />
        ) : hasBadCut ? (
          <X className="text-destructive" aria-hidden />
        ) : (
          <CircleOff aria-hidden />
        )}
      </Button>
    </div>
  );
}
