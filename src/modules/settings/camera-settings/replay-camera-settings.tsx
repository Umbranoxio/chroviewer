import { useTranslations } from 'use-intl';

import type { ViewerSettings } from '../../../core/viewer-settings';
import type { CameraSettingsUpdate } from '../camera-settings';
import { SegmentedControl, SettingsRow, SettingsSection, SwitchRow } from '../components/settings-layout';

interface ReplayCameraSettingsProps {
  settings: ViewerSettings;
  update: CameraSettingsUpdate;
}

export function ReplayCameraSettings({ settings, update }: ReplayCameraSettingsProps) {
  const t = useTranslations('settings.camera');
  const tc = useTranslations('common');

  return (
    <SettingsSection title={t('replayCamera')}>
      <SettingsRow
        title={t('mode')}
        control={
          <SegmentedControl
            label={t('modeLabel')}
            value={settings.replayCamera}
            options={[
              { value: 'static', label: tc('static') },
              { value: 'follow', label: tc('follow') },
              { value: 'first-person', label: tc('firstPerson') },
            ]}
            onValueChange={(replayCamera) => {
              update('replayCamera', replayCamera);
            }}
          />
        }
      />
      <SwitchRow
        id="settings-show-hud"
        title={t('showHud')}
        checked={settings.showHud}
        onCheckedChange={(showHud) => {
          update('showHud', showHud);
        }}
      />
      <SwitchRow
        id="settings-show-headset"
        title={t('showHeadset')}
        checked={settings.showHeadset}
        onCheckedChange={(showHeadset) => {
          update('showHeadset', showHeadset);
        }}
      />
    </SettingsSection>
  );
}
