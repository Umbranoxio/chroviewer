import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useFormatter, useLocale, useTranslations } from 'use-intl';

import { formatDuration } from '../../../i18n/formats';
import { useTransportTime, type TransportTime } from '../use-song-transport';
import { quantizedBeatAt } from '../viewer-timeline';

import { Button } from '@/components/ui/button';

interface TimelineReadoutProps {
  time: TransportTime;
  duration: number;
  songBpm: number;
  beatStep: number;
  beatStepNumerator: number;
  beatStepDenominator: number;
  shareEnabled: boolean;
  copied: 'time' | 'beat' | null;
  onCopy: (target: 'time' | 'beat') => void;
  onSeekBeats: (beats: number) => void;
  interactive?: boolean;
}

export function TimelineReadout({
  time: timeStore,
  duration,
  songBpm,
  beatStep,
  beatStepNumerator,
  beatStepDenominator,
  shareEnabled,
  copied,
  onCopy,
  onSeekBeats,
  interactive = true,
}: TimelineReadoutProps) {
  const time = useTransportTime(timeStore);
  const format = useFormatter();
  const locale = useLocale();
  const t = useTranslations('viewer.transport');
  const tc = useTranslations('common');
  const beatStepLabel = t('beatStepValue', {
    numerator: beatStepNumerator,
    denominator: beatStepDenominator,
  });
  const timeLabel = formatDuration(time, locale);
  const durationLabel = formatDuration(duration, locale);
  const beatLabel = format.number(quantizedBeatAt(time, songBpm, beatStep), 'beat');

  if (!interactive) {
    return (
      <div className="flex w-24 shrink-0 flex-col items-center gap-1 text-xs leading-none tabular-nums max-sm:order-3 max-sm:w-auto">
        <span>{t('timeRange', { current: timeLabel, duration: durationLabel })}</span>
        <span className="text-muted-foreground">{beatLabel}</span>
      </div>
    );
  }

  return (
    <div className="flex w-24 shrink-0 flex-col items-center gap-0.5 text-xs leading-none tabular-nums max-sm:order-3 max-sm:w-auto">
      <Button
        type="button"
        className="w-full min-w-0"
        variant="ghost-foreground"
        size="inline"
        disabled={!shareEnabled}
        aria-label={t('copyAtTime', { time: timeLabel })}
        title={
          !shareEnabled ? t('localFilesUnavailable') : copied === 'time' ? t('copiedShareLink') : t('copyShareLink')
        }
        onClick={() => {
          onCopy('time');
        }}
      >
        <span
          key={copied === 'time' ? 'copied' : 'time'}
          className={copied === 'time' ? 'animate-in fade-in-0 zoom-in-95 duration-200' : undefined}
        >
          <span className="max-sm:hidden">{copied === 'time' ? tc('copied') : timeLabel}</span>
          <span className="hidden max-sm:inline">
            {copied === 'time' ? tc('copied') : t('timeRange', { current: timeLabel, duration: durationLabel })}
          </span>
        </span>
      </Button>
      <div className="grid w-full grid-cols-[1.25rem_minmax(0,1fr)_1.25rem] items-center max-sm:hidden">
        <Button
          className="size-5"
          variant="ghost"
          size="icon-sm"
          aria-label={t('seekBack', { step: beatStepLabel })}
          title={t('seekBack', { step: beatStepLabel })}
          disabled={time <= 0}
          onClick={() => {
            onSeekBeats(-beatStep);
          }}
        >
          <ChevronLeft data-icon="inline-start" />
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="inline-xs"
          disabled={!shareEnabled}
          aria-label={t('copyAtBeat', { beat: beatLabel })}
          title={
            !shareEnabled ? t('localFilesUnavailable') : copied === 'beat' ? t('copiedShareLink') : t('copyShareLink')
          }
          onClick={() => {
            onCopy('beat');
          }}
        >
          <span
            key={copied === 'beat' ? 'copied' : 'beat'}
            className={copied === 'beat' ? 'animate-in fade-in-0 zoom-in-95 duration-200' : undefined}
          >
            {copied === 'beat' ? tc('copied') : beatLabel}
          </span>
        </Button>
        <Button
          className="size-5"
          variant="ghost"
          size="icon-sm"
          aria-label={t('seekForward', { step: beatStepLabel })}
          title={t('seekForward', { step: beatStepLabel })}
          disabled={time >= duration}
          onClick={() => {
            onSeekBeats(beatStep);
          }}
        >
          <ChevronRight data-icon="inline-end" />
        </Button>
      </div>
    </div>
  );
}
