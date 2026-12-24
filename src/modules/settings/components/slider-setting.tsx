import { useTranslations } from 'use-intl';

import { ResetButton, SettingsRow } from './settings-layout';

import { Slider } from '@/components/ui/slider';

interface SliderSettingProps {
  defaultValue: number;
  id: string;
  label: string;
  description?: string;
  value: number;
  minimum: number;
  maximum: number;
  step: number;
  ticks?: number;
  display: (value: number) => string;
  onChange: (value: number, details?: { reason: string }) => void;
}

export function SliderSetting({
  defaultValue,
  id,
  label,
  description,
  value,
  minimum,
  maximum,
  step,
  ticks,
  display,
  onChange,
}: SliderSettingProps) {
  const t = useTranslations('settings');

  return (
    <SettingsRow
      title={label}
      description={description}
      htmlFor={id}
      control={
        <>
          <output htmlFor={id} className="text-muted-foreground text-xs whitespace-nowrap tabular-nums">
            {display(value)}
          </output>
          <ResetButton
            label={t('resetSetting', { setting: label })}
            disabled={value === defaultValue}
            onClick={() => {
              onChange(defaultValue);
            }}
          />
        </>
      }
    >
      <Slider
        id={id}
        min={minimum}
        max={maximum}
        step={step}
        value={value}
        aria-valuetext={display(value)}
        onValueChange={onChange}
      />
      {ticks !== undefined && (
        <div className="-mt-1.5 flex justify-between px-2" aria-hidden="true">
          {Array.from({ length: ticks }, (_, index) => (
            <span key={index} className="bg-foreground/25 h-1 w-px" />
          ))}
        </div>
      )}
    </SettingsRow>
  );
}
