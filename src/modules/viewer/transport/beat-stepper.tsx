import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useFormatter, useTranslations } from 'use-intl';

import { useTransportTime, type SongTransport } from '../use-song-transport';
import { quantizedBeatAt } from '../viewer-timeline';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';

const denominatorPresets = [1, 2, 3, 4, 6, 8, 12, 16];

interface BeatStepperProps {
  open: boolean;
  songBpm: number;
  transport: SongTransport;
  onOpenChange: (open: boolean) => void;
}

export function BeatStepper({ open, songBpm, transport, onOpenChange }: BeatStepperProps) {
  const {
    beatStep,
    beatStepNumerator: numerator,
    beatStepDenominator: denominator,
    duration,
    seekBeats,
    setBeatStepDenominator,
    setBeatStepNumerator,
  } = transport;
  const time = useTransportTime(transport.time);
  const format = useFormatter();
  const t = useTranslations('viewer.transport');
  const step = t('beatStepValue', { numerator, denominator });
  const beat = format.number(quantizedBeatAt(time, songBpm, beatStep), 'beat');

  function update(change: (value: number) => void, value: string) {
    const parsed = Number.parseInt(value, 10);
    if (Number.isFinite(parsed)) change(Math.min(Math.max(parsed, 1), 64));
  }

  return (
    <div className="flex items-center @max-3xl/stage:hidden">
      <Button
        variant="stage"
        size="icon-sm"
        aria-label={t('seekBack', { step })}
        title={t('seekBack', { step })}
        disabled={time <= 0}
        onClick={() => {
          seekBeats(-beatStep, songBpm);
        }}
      >
        <ChevronLeft />
      </Button>
      <Popover open={open} onOpenChange={onOpenChange}>
        <PopoverTrigger
          render={
            <Button
              className="min-w-24"
              variant="stage"
              size="sm"
              aria-label={t('beatStep', { numerator, denominator })}
              title={t('changeBeatStep')}
            />
          }
        >
          {beat}
          <span className="text-muted-foreground">{t('fraction', { numerator, denominator })}</span>
        </PopoverTrigger>
        <PopoverContent side="top" align="center" sideOffset={12} size="menu">
          <span className="px-1 text-sm font-medium">{t('beatStepTitle')}</span>
          <ToggleGroup
            className="grid grid-cols-4"
            variant="segmented"
            size="xs"
            value={numerator === 1 ? [String(denominator)] : []}
            aria-label={t('beatStepTitle')}
            onValueChange={([value]) => {
              if (value === undefined) return;
              setBeatStepNumerator(1);
              setBeatStepDenominator(Number(value));
            }}
          >
            {denominatorPresets.map((preset) => (
              <ToggleGroupItem key={preset} value={String(preset)}>
                {t('fraction', { numerator: 1, denominator: preset })}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
          <div className="text-muted-foreground flex items-center gap-2 px-1 text-xs">
            <span className="flex-1">{t('customBeatStep')}</span>
            <Input
              className="w-14"
              size="sm"
              type="number"
              min={1}
              max={64}
              value={numerator}
              aria-label={t('beatStepNumerator')}
              onChange={(event) => {
                update(setBeatStepNumerator, event.currentTarget.value);
              }}
            />
            <span aria-hidden>/</span>
            <Input
              className="w-14"
              size="sm"
              type="number"
              min={1}
              max={64}
              value={denominator}
              aria-label={t('beatStepDenominator')}
              onChange={(event) => {
                update(setBeatStepDenominator, event.currentTarget.value);
              }}
            />
          </div>
        </PopoverContent>
      </Popover>
      <Button
        variant="stage"
        size="icon-sm"
        aria-label={t('seekForward', { step })}
        title={t('seekForward', { step })}
        disabled={time >= duration}
        onClick={() => {
          seekBeats(beatStep, songBpm);
        }}
      >
        <ChevronRight />
      </Button>
    </div>
  );
}
