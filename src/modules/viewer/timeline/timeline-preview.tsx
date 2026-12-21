import { useFormatter, useLocale, useTranslations } from 'use-intl';

import { replayScoreAt, type ReplayScoreTimeline } from '../../../core/replay/scoring';
import { formatDuration } from '../../../i18n/formats';
import type { TimelineMarker } from '../timeline-markers';
import { notesPerSecondAt, type HandColors, type TimelineNote } from '../timeline-notes';
import { quantizedBeatAt } from '../viewer-timeline';
import { NoteThumbnail } from './note-thumbnail';

interface TimelinePreviewProps {
  beatStep: number;
  colors: HandColors;
  markers: TimelineMarker[];
  notes: TimelineNote[];
  scoreTimeline: ReplayScoreTimeline | null;
  section: string | undefined;
  songBpm: number;
  time: number;
}

export function TimelinePreview({
  beatStep,
  colors,
  markers,
  notes,
  scoreTimeline,
  section,
  songBpm,
  time,
}: TimelinePreviewProps) {
  const t = useTranslations('viewer.transport');
  const format = useFormatter();
  const locale = useLocale();
  const score = scoreTimeline === null ? null : replayScoreAt(scoreTimeline, time);
  const misses = markers.filter((marker) => marker.kind === 'miss').length;
  const badCuts = markers.filter((marker) => marker.kind === 'bad-cut').length;
  const pause = markers.find((marker) => marker.kind === 'pause');

  return (
    <div className="bg-popover border-border w-52 overflow-hidden rounded-lg border text-xs tabular-nums shadow-xl">
      <NoteThumbnail notes={notes} colors={colors} time={time} />
      <div className="flex flex-col gap-1 border-t px-2.5 py-2">
        {(misses > 0 || badCuts > 0) && (
          <p className="flex gap-2 font-medium">
            {misses > 0 && <span>{t('missCount', { count: misses })}</span>}
            {badCuts > 0 && <span className="text-destructive">{t('badCutCount', { count: badCuts })}</span>}
          </p>
        )}
        {pause !== undefined && (
          <p className="font-medium">{t('markerPauseLength', { duration: formatDuration(pause.duration, locale) })}</p>
        )}
        {section !== undefined && <p className="truncate">{section}</p>}
        <p className="flex justify-between">
          <span className="font-medium">{formatDuration(time, locale)}</span>
          <span className="text-muted-foreground">
            {t('beatValue', { beat: format.number(quantizedBeatAt(time, songBpm, beatStep), 'beat') })}
          </span>
        </p>
        <p className="text-muted-foreground flex justify-between">
          <span>{t('notesPerSecond', { count: notesPerSecondAt(notes, time) })}</span>
          {score !== null && score.maximumScore > 0 && (
            <span>
              {t('scoreAt', {
                accuracy: format.number(score.accuracy, 'precisePercent'),
                combo: format.number(score.combo, 'integer'),
              })}
            </span>
          )}
        </p>
      </div>
    </div>
  );
}
