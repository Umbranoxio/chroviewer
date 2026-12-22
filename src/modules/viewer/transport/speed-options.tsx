import { useFormatter, useTranslations } from 'use-intl';

import { MAX_PLAYBACK_RATE, MIN_PLAYBACK_RATE } from '../../../core/clock/transport';

import { Slider } from '@/components/ui/slider';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';

export const speedPresets = [0.25, 0.5, 0.75, 1, 1.5, 1.75, 2.0, 2.25, 2.5];

interface SpeedOptionsProps {
  rate: number;
  onRateChange: (rate: number) => void;
}

export function SpeedOptions({ rate, onRateChange }: SpeedOptionsProps) {
  const format = useFormatter();
  const t = useTranslations('viewer.transport');

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-baseline justify-between px-1">
        <span className="text-sm font-medium">{t('speed')}</span>
        <span className="text-muted-foreground text-xs tabular-nums">
          {t('speedValue', {
            speed: format.number(rate, { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
          })}
        </span>
      </div>
      <Slider
        aria-label={t('playbackSpeed')}
        min={0}
        max={MAX_PLAYBACK_RATE}
        step={0.05}
        value={rate === MIN_PLAYBACK_RATE ? 0 : rate}
        onValueChange={(next) => {
          onRateChange(next === 0 ? MIN_PLAYBACK_RATE : next);
        }}
      />
      <ToggleGroup
        className="grid grid-cols-5"
        variant="segmented"
        size="xs"
        value={[String(rate)]}
        aria-label={t('playbackSpeed')}
        onValueChange={([value]) => {
          if (value !== undefined) onRateChange(Number(value));
        }}
      >
        {speedPresets.map((preset) => (
          <ToggleGroupItem key={preset} value={String(preset)}>
            {t('speedValue', { speed: format.number(preset, 'decimal') })}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
    </div>
  );
}
