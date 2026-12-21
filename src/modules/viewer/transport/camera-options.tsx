import { useTranslations } from 'use-intl';

import type { ViewerSettings } from '../../../core/viewer-settings';
import { OrthoCountControl } from '../../settings/camera-settings/ortho-count-control';

import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';

interface CameraOptionsProps {
  settings: ViewerSettings;
  onChange: (patch: Partial<ViewerSettings>) => void;
}

export function CameraOptions({ settings, onChange }: CameraOptionsProps) {
  const t = useTranslations('viewer.transport');
  const tc = useTranslations('common');
  const cameraT = useTranslations('settings.camera');

  return (
    <div className="flex flex-col gap-2">
      <span className="px-1 text-sm font-medium">{tc('camera')}</span>
      <ToggleGroup<ViewerSettings['replayCamera']>
        className="grid grid-cols-3"
        variant="segmented"
        size="sm"
        value={[settings.replayCamera]}
        aria-label={t('replayCamera')}
        onValueChange={([replayCamera]) => {
          if (replayCamera !== undefined) onChange({ replayCamera });
        }}
      >
        <ToggleGroupItem value="first-person">{tc('firstPerson')}</ToggleGroupItem>
        <ToggleGroupItem value="follow">{tc('follow')}</ToggleGroupItem>
        <ToggleGroupItem value="static">{tc('static')}</ToggleGroupItem>
      </ToggleGroup>
      <div className="flex items-center justify-between gap-3 px-1 text-sm">
        {cameraT('orthoCameras')}
        <OrthoCountControl settings={settings} onChange={onChange} />
      </div>
    </div>
  );
}
