import { useTranslations } from 'use-intl';

import type { ViewerSettings } from '../../../core/viewer-settings';
import type { CameraSettingsUpdate } from '../camera-settings';
import { SegmentedControl, SettingsRow, SettingsSection, SwitchRow } from '../components/settings-layout';

interface OrthoCameraSettingsProps {
  settings: ViewerSettings;
  update: CameraSettingsUpdate;
}

export function OrthoCameraSettings({ settings, update }: OrthoCameraSettingsProps) {
  const t = useTranslations('settings.camera');

  return (
    <SettingsSection title={t('orthoCamera')}>
      <SwitchRow
        id="settings-ortho-camera"
        title={t('showOrthoCamera')}
        description={t('showOrthoCameraDescription')}
        checked={settings.orthoCameraEnabled}
        onCheckedChange={(orthoCameraEnabled) => {
          update('orthoCameraEnabled', orthoCameraEnabled);
        }}
      />
      {settings.orthoCameraEnabled && (
        <SettingsRow
          title={t('orthographicView')}
          control={
            <SegmentedControl
              label={t('orthographicViewLabel')}
              value={settings.orthoCameraView}
              options={[
                { value: 'left', label: t('leftView') },
                { value: 'back', label: t('backView') },
                { value: 'right', label: t('rightView') },
              ]}
              onValueChange={(orthoCameraView) => {
                update('orthoCameraView', orthoCameraView);
              }}
            />
          }
        />
      )}
    </SettingsSection>
  );
}
