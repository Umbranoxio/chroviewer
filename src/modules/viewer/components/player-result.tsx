import { useFormatter, useTranslations } from 'use-intl';

import type { ReplayScoreTimeline } from '../../../core/replay/scoring';

export function PlayerResult({ timeline }: { timeline: ReplayScoreTimeline }) {
  const format = useFormatter();
  const t = useTranslations('viewer.transport');
  const { accuracy, badCuts, maximumScore, misses } = timeline.final;
  if (maximumScore === 0) return null;
  return (
    <p className="flex items-center gap-2 text-xs whitespace-nowrap tabular-nums">
      <span className="font-semibold">{format.number(accuracy, 'precisePercent')}</span>
      {misses > 0 && <span className="text-muted-foreground">{t('missCount', { count: misses })}</span>}
      {badCuts > 0 && <span className="text-muted-foreground">{t('badCutCount', { count: badCuts })}</span>}
    </p>
  );
}
