import { useFormatter, useTranslations } from 'use-intl';

import { DEFAULT_REPLAY_CAMERA_SETTINGS, type ViewerSettings } from '../../../core/viewer-settings';
import type { CameraSettingsUpdate } from '../camera-settings';
import { ResetButton, SettingsSection, SwitchRow } from '../components/settings-layout';
import { SliderSetting } from '../components/slider-setting';

interface CameraTransformSettingsProps {
  onChange: (settings: ViewerSettings) => void;
  settings: ViewerSettings;
  update: CameraSettingsUpdate;
}

export function CameraTransformSettings({ onChange, settings, update }: CameraTransformSettingsProps) {
  const format = useFormatter();
  const t = useTranslations('settings.camera');
  const ts = useTranslations('settings');
  const positionChanged =
    settings.replayCameraXOffset !== DEFAULT_REPLAY_CAMERA_SETTINGS.replayCameraXOffset ||
    settings.replayCameraYOffset !== DEFAULT_REPLAY_CAMERA_SETTINGS.replayCameraYOffset ||
    settings.replayCameraDepthOffset !== DEFAULT_REPLAY_CAMERA_SETTINGS.replayCameraDepthOffset;
  const rotationChanged =
    settings.replayCameraXRotation !== DEFAULT_REPLAY_CAMERA_SETTINGS.replayCameraXRotation ||
    settings.replayCameraYRotation !== DEFAULT_REPLAY_CAMERA_SETTINGS.replayCameraYRotation ||
    settings.replayCameraZRotation !== DEFAULT_REPLAY_CAMERA_SETTINGS.replayCameraZRotation ||
    settings.replayCameraForceUpright !== DEFAULT_REPLAY_CAMERA_SETTINGS.replayCameraForceUpright;

  function resetPosition() {
    onChange({
      ...settings,
      replayCameraXOffset: DEFAULT_REPLAY_CAMERA_SETTINGS.replayCameraXOffset,
      replayCameraYOffset: DEFAULT_REPLAY_CAMERA_SETTINGS.replayCameraYOffset,
      replayCameraDepthOffset: DEFAULT_REPLAY_CAMERA_SETTINGS.replayCameraDepthOffset,
    });
  }

  function resetRotation() {
    onChange({
      ...settings,
      replayCameraXRotation: DEFAULT_REPLAY_CAMERA_SETTINGS.replayCameraXRotation,
      replayCameraYRotation: DEFAULT_REPLAY_CAMERA_SETTINGS.replayCameraYRotation,
      replayCameraZRotation: DEFAULT_REPLAY_CAMERA_SETTINGS.replayCameraZRotation,
      replayCameraForceUpright: DEFAULT_REPLAY_CAMERA_SETTINGS.replayCameraForceUpright,
    });
  }

  function formatMeters(value: number) {
    return format.number(value, {
      style: 'unit',
      unit: 'meter',
      unitDisplay: 'short',
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
  }

  function formatDegrees(value: number) {
    return format.number(value, {
      style: 'unit',
      unit: 'degree',
      unitDisplay: 'short',
      minimumFractionDigits: 1,
      maximumFractionDigits: 1,
    });
  }

  return (
    <>
      <SettingsSection
        title={t('positionOffset')}
        action={
          <ResetButton
            label={ts('resetSetting', { setting: t('positionOffset') })}
            disabled={!positionChanged}
            onClick={resetPosition}
          />
        }
      >
        <SliderSetting
          defaultValue={DEFAULT_REPLAY_CAMERA_SETTINGS.replayCameraXOffset}
          id="settings-camera-x-offset"
          label={t('leftRight')}
          value={settings.replayCameraXOffset}
          minimum={-10}
          maximum={10}
          step={0.01}
          display={formatMeters}
          onChange={(replayCameraXOffset) => {
            update('replayCameraXOffset', replayCameraXOffset);
          }}
        />
        <SliderSetting
          defaultValue={DEFAULT_REPLAY_CAMERA_SETTINGS.replayCameraYOffset}
          id="settings-camera-y-offset"
          label={t('upDown')}
          value={settings.replayCameraYOffset}
          minimum={-10}
          maximum={10}
          step={0.01}
          display={formatMeters}
          onChange={(replayCameraYOffset) => {
            update('replayCameraYOffset', replayCameraYOffset);
          }}
        />
        <SliderSetting
          defaultValue={DEFAULT_REPLAY_CAMERA_SETTINGS.replayCameraDepthOffset}
          id="settings-camera-z-offset"
          label={t('forwardBack')}
          value={settings.replayCameraDepthOffset}
          minimum={-10}
          maximum={10}
          step={0.01}
          display={formatMeters}
          onChange={(replayCameraDepthOffset) => {
            update('replayCameraDepthOffset', replayCameraDepthOffset);
          }}
        />
      </SettingsSection>
      <SettingsSection
        title={t('rotationOffset')}
        action={
          <ResetButton
            label={ts('resetSetting', { setting: t('rotationOffset') })}
            disabled={!rotationChanged}
            onClick={resetRotation}
          />
        }
      >
        <SwitchRow
          id="settings-camera-force-upright"
          title={t('forceUpright')}
          checked={settings.replayCameraForceUpright}
          onCheckedChange={(replayCameraForceUpright) => {
            update('replayCameraForceUpright', replayCameraForceUpright);
          }}
        />
        <SliderSetting
          defaultValue={DEFAULT_REPLAY_CAMERA_SETTINGS.replayCameraXRotation}
          id="settings-camera-x-rotation"
          label={t('upDown')}
          value={settings.replayCameraXRotation}
          minimum={-180}
          maximum={180}
          step={0.1}
          display={formatDegrees}
          onChange={(replayCameraXRotation) => {
            update('replayCameraXRotation', replayCameraXRotation);
          }}
        />
        <SliderSetting
          defaultValue={DEFAULT_REPLAY_CAMERA_SETTINGS.replayCameraYRotation}
          id="settings-camera-y-rotation"
          label={t('leftRight')}
          value={settings.replayCameraYRotation}
          minimum={-180}
          maximum={180}
          step={0.1}
          display={formatDegrees}
          onChange={(replayCameraYRotation) => {
            update('replayCameraYRotation', replayCameraYRotation);
          }}
        />
        <SliderSetting
          defaultValue={DEFAULT_REPLAY_CAMERA_SETTINGS.replayCameraZRotation}
          id="settings-camera-z-rotation"
          label={t('tiltLeftRight')}
          value={settings.replayCameraZRotation}
          minimum={-180}
          maximum={180}
          step={0.1}
          display={formatDegrees}
          onChange={(replayCameraZRotation) => {
            update('replayCameraZRotation', replayCameraZRotation);
          }}
        />
      </SettingsSection>
    </>
  );
}
