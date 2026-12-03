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
  display: (value: number) => string;
  onChange: (value: number) => void;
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
        value={[value]}
        onValueChange={([next]) => {
          if (next !== undefined) onChange(next);
        }}
      />
    </SettingsRow>
  );
}
