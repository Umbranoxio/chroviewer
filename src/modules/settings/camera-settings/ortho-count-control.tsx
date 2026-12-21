import { useTranslations } from 'use-intl';

import { orthoCameras, type ViewerSettings } from '../../../core/viewer-settings';
import { SegmentedControl } from '../components/settings-layout';

interface OrthoCountControlProps {
  settings: ViewerSettings;
  onChange: (patch: Partial<ViewerSettings>) => void;
}

export function OrthoCountControl({ settings, onChange }: OrthoCountControlProps) {
  const t = useTranslations('settings.camera');
  const tc = useTranslations('common');

  return (
    <SegmentedControl
      label={t('orthoCameras')}
      value={String(orthoCameras(settings).length)}
      options={[
        { value: '0', label: tc('off') },
        { value: '1', label: '1' },
        { value: '2', label: '2' },
      ]}
      onValueChange={(count) => {
        onChange({ orthoCameraEnabled: count !== '0', secondOrthoCameraEnabled: count === '2' });
      }}
    />
  );
}
