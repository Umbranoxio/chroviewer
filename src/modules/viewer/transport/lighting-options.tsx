import { useTranslations } from 'use-intl';

import type { LightshowMode } from '../../../core/lighting/basic-light';

import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';

interface LightingOptionsProps {
  mode: LightshowMode;
  onModeChange: (mode: LightshowMode) => void;
}

export function LightingOptions({ mode, onModeChange }: LightingOptionsProps) {
  const t = useTranslations('viewer.transport.lighting');
  const tc = useTranslations('common');

  return (
    <div className="flex flex-col gap-2">
      <span className="px-1 text-sm font-medium">{t('title')}</span>
      <ToggleGroup<LightshowMode>
        className="grid grid-cols-2"
        variant="segmented"
        size="sm"
        value={[mode]}
        aria-label={t('label')}
        onValueChange={([value]) => {
          if (value !== undefined) onModeChange(value);
        }}
      >
        <ToggleGroupItem value="full">{t('full')}</ToggleGroupItem>
        <ToggleGroupItem value="static">{tc('static')}</ToggleGroupItem>
        <ToggleGroupItem value="full-lightshow">{t('force')}</ToggleGroupItem>
        <ToggleGroupItem value="none">{tc('off')}</ToggleGroupItem>
      </ToggleGroup>
    </div>
  );
}
