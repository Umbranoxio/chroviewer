import { useFormatter, useTranslations } from 'use-intl';

import { DEFAULT_REPLAY_CAMERA_SETTINGS, type ViewerSettings } from '../../../core/viewer-settings';
import type { CameraSettingsUpdate } from '../camera-settings';
import { SettingsSection, SwitchRow } from '../components/settings-layout';
import { SliderSetting } from '../components/slider-setting';

interface HeadMovementSettingsProps {
  settings: ViewerSettings;
  update: CameraSettingsUpdate;
}

export function HeadMovementSettings({ settings, update }: HeadMovementSettingsProps) {
  const format = useFormatter();
  const t = useTranslations('settings.camera');

  return (
    <SettingsSection title={t('headMovement')}>
      <SwitchRow
        id="settings-camera-smoothing"
        title={t('smoothing')}
        checked={settings.replayCameraSmoothing}
        onCheckedChange={(replayCameraSmoothing) => {
          update('replayCameraSmoothing', replayCameraSmoothing);
        }}
      />
      {settings.replayCameraSmoothing && (
        <SliderSetting
          defaultValue={DEFAULT_REPLAY_CAMERA_SETTINGS.replayCameraSmoothingSpeed}
          id="settings-camera-smoothing-speed"
          label={t('responseSpeed')}
          value={settings.replayCameraSmoothingSpeed}
          minimum={1}
          maximum={20}
          step={0.1}
          display={(value) =>
            t('perSecond', {
              value: format.number(value, { minimumFractionDigits: 1, maximumFractionDigits: 1 }),
            })
          }
          onChange={(replayCameraSmoothingSpeed) => {
            update('replayCameraSmoothingSpeed', replayCameraSmoothingSpeed);
          }}
        />
      )}
    </SettingsSection>
  );
}
