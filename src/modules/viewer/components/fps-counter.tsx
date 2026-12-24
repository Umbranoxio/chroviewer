import { useEffect, useState, type RefObject } from 'react';

import { useTranslations } from 'use-intl';

import type { SongClock } from '../../../core/clock/song-clock';
import { replayFpsAt } from '../../../core/replay/sampling';
import type { Replay } from '../../../core/replay/types';
import type { ViewerHandle } from '../use-viewer-renderer';

import { cn } from '@/lib/utils';

const refreshMs = 500;

interface FpsCounterProps {
  belowActions: boolean;
  clockRef: RefObject<SongClock | null>;
  replay: Replay | null;
  viewerRef: RefObject<ViewerHandle | null>;
}

export function FpsCounter({ belowActions, clockRef, replay, viewerRef }: FpsCounterProps) {
  const t = useTranslations('viewer.fps');
  const [fps, setFps] = useState<{ viewer: number; replay: number | null } | null>(null);

  useEffect(() => {
    viewerRef.current?.lifecycle.takeFps();
    const timer = window.setInterval(() => {
      const lifecycle = viewerRef.current?.lifecycle;
      if (lifecycle === undefined) return;
      const time = clockRef.current?.currentTime() ?? 0;
      setFps({
        viewer: Math.round(lifecycle.takeFps()),
        replay: replay === null ? null : replayFpsAt(replay.poses, time),
      });
    }, refreshMs);
    return () => {
      window.clearInterval(timer);
    };
  }, [clockRef, replay, viewerRef]);

  if (fps === null) return null;
  return (
    <dl
      className={cn(
        'pointer-events-none absolute top-4.5 right-3 z-30 grid grid-cols-[1fr_auto] gap-x-2.5 rounded-md bg-black/50 px-2 py-1 text-xs tabular-nums transition-transform duration-200 @max-2xl/stage:top-safe-top @max-2xl/stage:right-1.5',
        belowActions && 'translate-y-10 @max-2xl/stage:translate-y-20',
      )}
    >
      <dt className={cn('text-foreground/70', fps.replay === null && 'sr-only')}>{t('viewer')}</dt>
      <dd className="text-right font-medium">{t('value', { fps: fps.viewer })}</dd>
      {fps.replay !== null && (
        <>
          <dt className="text-foreground/70">{t('replay')}</dt>
          <dd className="text-right font-medium">{t('value', { fps: fps.replay })}</dd>
        </>
      )}
    </dl>
  );
}
