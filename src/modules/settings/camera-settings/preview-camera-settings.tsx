import { useFormatter, useTranslations } from 'use-intl';

import { DEFAULT_REPLAY_CAMERA_SETTINGS, type ViewerSettings } from '../../../core/viewer-settings';
import type { CameraSettingsUpdate } from '../camera-settings';
import { SettingsSection } from '../components/settings-layout';
import { SliderSetting } from '../components/slider-setting';

interface PreviewCameraSettingsProps {
  hasReplay: boolean;
  settings: ViewerSettings;
  update: CameraSettingsUpdate;
}

export function PreviewCameraSettings({ hasReplay, settings, update }: PreviewCameraSettingsProps) {
  const format = useFormatter();
  const t = useTranslations('settings.camera');
  const distanceKey = hasReplay ? 'fixedCameraDistance' : 'previewCameraDistance';

  return (
    <SettingsSection title={t('view')}>
      <SliderSetting
        defaultValue={DEFAULT_REPLAY_CAMERA_SETTINGS.replayCameraFov}
        id="settings-camera-fov"
        label={t('fieldOfView')}
        value={settings.replayCameraFov}
        minimum={60}
        maximum={120}
        step={0.1}
        display={(value) =>
          format.number(value, {
            style: 'unit',
            unit: 'degree',
            unitDisplay: 'short',
            minimumFractionDigits: 1,
            maximumFractionDigits: 1,
          })
        }
        onChange={(replayCameraFov) => {
          update('replayCameraFov', replayCameraFov);
        }}
      />
      {(!hasReplay || settings.replayCamera === 'static') && (
        <SliderSetting
          defaultValue={DEFAULT_REPLAY_CAMERA_SETTINGS[distanceKey]}
          id="settings-camera-distance"
          label={t('distanceFromHitPlane')}
          value={settings[distanceKey]}
          minimum={hasReplay ? 2 : 0}
          maximum={10}
          step={0.1}
          display={(value) =>
            format.number(value, {
              style: 'unit',
              unit: 'meter',
              unitDisplay: 'short',
              minimumFractionDigits: 1,
              maximumFractionDigits: 1,
            })
          }
          onChange={(distance) => {
            update(distanceKey, distance);
          }}
        />
      )}
    </SettingsSection>
  );
}
