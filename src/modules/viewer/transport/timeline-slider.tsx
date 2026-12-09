import { useState, type CSSProperties, type PointerEvent as ReactPointerEvent, type WheelEvent } from 'react';

import { CircleOff, Pause, X } from 'lucide-react';
import { useFormatter, useLocale, useTranslations } from 'use-intl';

import { formatDuration } from '../../../i18n/formats';
import type { TimelineMarker } from '../timeline-markers';
import { useTransportTime, type TransportTime } from '../use-song-transport';
import { quantizedBeatAt } from '../viewer-timeline';

import { Button } from '@/components/ui/button';
import { Slider } from '@/components/ui/slider';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';

import { cn } from '@/lib/utils';

interface TimelineSliderProps {
  className?: string;
  time: TransportTime;
  duration: number;
  songBpm: number;
  beatStep: number;
  interactive?: boolean;
  markers: TimelineMarker[];
  onSeek: (time: number) => void;
  onWheel: (event: WheelEvent) => void;
}

interface MarkerTranslationKeys {
  'bad-cut': 'markerBadCut';
  bookmark: 'markerBookmark';
  miss: 'markerMiss';
  pause: 'markerPause';
}

const markerTranslationKeys: MarkerTranslationKeys = {
  'bad-cut': 'markerBadCut',
  bookmark: 'markerBookmark',
  miss: 'markerMiss',
  pause: 'markerPause',
};

type CssVars<Name extends string> = CSSProperties & Record<Name, string>;

const laneCount = 4;
const laneBoundaries = [0, 25, 50, 75, 100];

function markerTop(marker: TimelineMarker) {
  if (!('lane' in marker)) return 50;
  return ((Math.min(Math.max(marker.lane, 1), laneCount) - 0.5) / laneCount) * 100;
}

function MarkerGlyph({ marker }: { marker: TimelineMarker }) {
  switch (marker.kind) {
    case 'miss':
      return <CircleOff aria-hidden className="drop-shadow-sm" color="#fff" strokeWidth={3} />;
    case 'bad-cut':
      return <X aria-hidden className="drop-shadow-sm" color="#f00" strokeWidth={3.5} />;
    case 'pause':
      return <Pause aria-hidden className="drop-shadow-sm" color="#0ff" strokeWidth={3.5} />;
    case 'bookmark': {
      const style: CssVars<'--swatch-color'> = { '--swatch-color': marker.color };
      return (
        <span aria-hidden className="bg-swatch size-1.5 rounded-sm border border-white/70 shadow-sm" style={style} />
      );
    }
  }
}

export function TimelineSlider({
  className,
  time: timeStore,
  duration,
  songBpm,
  beatStep,
  interactive = true,
  markers,
  onSeek,
  onWheel,
}: TimelineSliderProps) {
  const time = useTransportTime(timeStore);
  const format = useFormatter();
  const locale = useLocale();
  const t = useTranslations('viewer.transport');
  const [preview, setPreview] = useState<{ time: number; left: number } | null>(null);
  const playheadProgress = duration <= 0 ? 0 : Math.min(Math.max(time / duration, 0), 1) * 100;
  const playheadStyle: CssVars<'--pos-x'> = { '--pos-x': `${String(playheadProgress)}%` };
  const previewStyle: CssVars<'--pos-x'> = { '--pos-x': `${String(preview?.left ?? 0)}%` };

  function positionAt(event: ReactPointerEvent<HTMLElement>) {
    const bounds = event.currentTarget.getBoundingClientRect();
    const progress = bounds.width === 0 ? 0 : Math.min(Math.max((event.clientX - bounds.left) / bounds.width, 0), 1);
    return { time: progress * duration, left: Math.min(Math.max(progress * 100, 7), 93) };
  }

  return (
    <div
      className={cn('relative min-w-0 flex-1', !interactive && 'pointer-events-none', className)}
      onPointerMove={(event) => {
        if (interactive && event.pointerType === 'mouse') setPreview(positionAt(event));
      }}
      onPointerLeave={() => {
        setPreview(null);
      }}
      onWheel={interactive ? onWheel : undefined}
    >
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
        aria-readonly={!interactive}
        tabIndex={interactive ? undefined : -1}
        onPointerDown={(event) => {
          if (interactive && event.button === 0) onSeek(positionAt(event).time);
        }}
        onValueChange={(value) => {
          if (interactive) onSeek(value);
        }}
      />
      <div aria-hidden className="pointer-events-none absolute inset-0">
        {laneBoundaries.map((boundary) => {
          const style: CssVars<'--pos-y'> = { '--pos-y': `${String(boundary)}%` };
          return (
            <span key={boundary} className="border-border/45 top-pos-y absolute inset-x-0 border-t" style={style} />
          );
        })}
      </div>
      <span
        aria-hidden
        className="bg-timeline-playhead left-pos-x pointer-events-none absolute inset-y-0 z-20 w-0.5 -translate-x-1/2 animate-none shadow-none transition-none"
        style={playheadStyle}
      />
      <TooltipProvider delay={100}>
        <div className="pointer-events-none absolute inset-0 z-10">
          {markers.map((marker) => {
            const title = t(markerTranslationKeys[marker.kind]);
            const progress = duration <= 0 ? 0 : Math.min(Math.max(marker.time / duration, 0), 1) * 100;
            const style: CssVars<'--pos-x' | '--pos-y'> = {
              '--pos-x': `${String(progress)}%`,
              '--pos-y': `${String(markerTop(marker))}%`,
            };
            return (
              <Tooltip key={marker.id}>
                <TooltipTrigger
                  render={
                    <Button
                      type="button"
                      variant="secondary"
                      size="marker"
                      className="group left-pos-x top-pos-y pointer-events-auto absolute -translate-x-1/2 -translate-y-1/2 hover:z-20 hover:-translate-y-[62%] hover:scale-110 focus-visible:z-20 focus-visible:-translate-y-[62%] focus-visible:scale-110"
                      style={style}
                      aria-label={`${title}, ${formatDuration(marker.time, locale)}`}
                      tabIndex={interactive ? undefined : -1}
                      onPointerEnter={() => {
                        setPreview(null);
                      }}
                      onPointerMove={(event) => {
                        event.stopPropagation();
                      }}
                      onClick={() => {
                        if (interactive) onSeek(marker.time);
                      }}
                    />
                  }
                >
                  <MarkerGlyph marker={marker} />
                </TooltipTrigger>
                <TooltipContent>
                  <div className="flex flex-col gap-1">
                    <span className="font-medium">{title}</span>
                    {marker.kind === 'bookmark' && marker.text !== '' && (
                      <span className="max-w-56 whitespace-pre-wrap">{marker.text}</span>
                    )}
                    <span className="text-muted-foreground tabular-nums">
                      {formatDuration(marker.time, locale)} · {format.number(marker.beat, 'beat')}
                    </span>
                    {'lane' in marker && (
                      <span className="text-muted-foreground">{t('markerLane', { lane: marker.lane })}</span>
                    )}
                    {marker.kind === 'pause' && (
                      <span className="text-muted-foreground">
                        {t('markerPauseLength', { duration: formatDuration(marker.duration, locale) })}
                      </span>
                    )}
                  </div>
                </TooltipContent>
              </Tooltip>
            );
          })}
        </div>
      </TooltipProvider>
      {preview !== null && (
        <div
          className="border-border bg-popover text-popover-foreground left-pos-x pointer-events-none absolute bottom-full mb-1.5 flex min-w-14 -translate-x-1/2 flex-col items-center gap-0.5 rounded-md border px-2 py-1.5 text-xs leading-none tabular-nums shadow-md"
          style={previewStyle}
          role="tooltip"
        >
          <span>{formatDuration(preview.time, locale)}</span>
          <span className="text-muted-foreground">
            {format.number(quantizedBeatAt(preview.time, songBpm, beatStep), 'beat')}
          </span>
        </div>
      )}
    </div>
  );
}
