import { useFormatter, useTranslations } from 'use-intl';

import { DEFAULT_VIEWER_SETTINGS, MAX_CUT_PARTICLES, type ViewerSettings } from '../../core/viewer-settings';
import { SettingsRow, SettingsSection, SwitchRow } from './components/settings-layout';
import { SliderSetting } from './components/slider-setting';
import { FPS_CAP_STOPS, fpsCapAt, fpsCapPosition, steppedFpsCap, UNLIMITED_FPS_POSITION } from './fps-cap';

import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

const particleSliders: ('slashParticles' | 'explosionParticles')[] = ['slashParticles', 'explosionParticles'];
const environmentSwitches: ('dustParticles' | 'fog')[] = ['dustParticles', 'fog'];

interface GraphicsSettingsProps {
  hasReplay: boolean;
  mapControlsLook: boolean;
  settings: ViewerSettings;
  onChange: (settings: ViewerSettings) => void;
}

export function GraphicsSettings({ hasReplay, mapControlsLook, settings, onChange }: GraphicsSettingsProps) {
  const format = useFormatter();
  const t = useTranslations('settings.graphics');
  const tc = useTranslations('common');

  function update<K extends keyof ViewerSettings>(key: K, value: ViewerSettings[K]) {
    onChange({ ...settings, [key]: value });
  }

  const graphicsQualityItems: { value: ViewerSettings['graphicsQuality']; label: string }[] = [
    { value: 'high', label: t('high') },
    { value: 'medium', label: t('medium') },
    { value: 'low', label: t('low') },
    { value: 'none', label: tc('off') },
  ];

  const noteReflectionQualityItems: { value: ViewerSettings['noteReflectionQuality']; label: string }[] = [
    { value: 'high', label: t('high') },
    { value: 'medium', label: t('medium') },
    { value: 'low', label: t('low') },
  ];

  return (
    <div className="flex flex-col gap-6">
      <SettingsSection title={t('quality')}>
        <SliderSetting
          defaultValue={DEFAULT_VIEWER_SETTINGS.renderScale}
          id="settings-render-scale"
          label={t('renderScale')}
          value={settings.renderScale}
          minimum={0.5}
          maximum={1.5}
          step={0.05}
          display={(value) => format.number(value, 'percent', { maximumFractionDigits: 0 })}
          onChange={(renderScale) => {
            update('renderScale', renderScale);
          }}
        />
        <SettingsRow
          title={t('mirrors')}
          htmlFor="settings-mirrors"
          control={
            <Select
              items={graphicsQualityItems}
              value={settings.graphicsQuality}
              onValueChange={(value) => {
                if (value !== null) update('graphicsQuality', value);
              }}
            >
              <SelectTrigger id="settings-mirrors" className="w-28">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  {graphicsQualityItems.map((item) => (
                    <SelectItem key={item.value} value={item.value}>
                      {item.label}
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
          }
        />
        <SettingsRow
          title={t('noteReflections')}
          htmlFor="settings-note-reflections"
          control={
            <Select
              items={noteReflectionQualityItems}
              value={settings.noteReflectionQuality}
              onValueChange={(value) => {
                if (value !== null) update('noteReflectionQuality', value);
              }}
            >
              <SelectTrigger id="settings-note-reflections" className="w-28">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  {noteReflectionQualityItems.map((item) => (
                    <SelectItem key={item.value} value={item.value}>
                      {item.label}
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
          }
        />
        <SwitchRow
          id="settings-screen-displacement"
          title={t('screenDisplacement')}
          checked={settings.screenDisplacementEffects}
          onCheckedChange={(screenDisplacementEffects) => {
            update('screenDisplacementEffects', screenDisplacementEffects);
          }}
        />
      </SettingsSection>
      <SettingsSection title={t('effects')}>
        {hasReplay &&
          particleSliders.map((key) => (
            <SliderSetting
              key={key}
              defaultValue={DEFAULT_VIEWER_SETTINGS[key]}
              id={`settings-${key}`}
              label={t(key)}
              value={settings[key]}
              minimum={0}
              maximum={MAX_CUT_PARTICLES}
              step={0.05}
              display={(value) => format.number(value, 'percent', { maximumFractionDigits: 0 })}
              onChange={(value) => {
                update(key, value);
              }}
            />
          ))}
        {environmentSwitches.map((key) => (
          <SwitchRow
            key={key}
            id={`settings-${key}`}
            title={t(key)}
            description={mapControlsLook ? tc('setByMap') : undefined}
            checked={settings[key]}
            disabled={mapControlsLook}
            onCheckedChange={(checked) => {
              update(key, checked);
            }}
          />
        ))}
        <SwitchRow
          id="settings-camera-noise"
          title={t('cameraNoise')}
          checked={settings.cameraNoise}
          onCheckedChange={(cameraNoise) => {
            update('cameraNoise', cameraNoise);
          }}
        />
      </SettingsSection>
      <SettingsSection title={t('frameRate')}>
        <SliderSetting
          defaultValue={UNLIMITED_FPS_POSITION}
          id="settings-fps-cap"
          label={t('fpsCap')}
          description={t('fpsCapDescription')}
          value={fpsCapPosition(settings.fpsCap)}
          minimum={0}
          maximum={UNLIMITED_FPS_POSITION}
          step={0.01}
          ticks={FPS_CAP_STOPS.length}
          display={() => (settings.fpsCap === 0 ? t('unlimited') : t('fps', { value: settings.fpsCap }))}
          onChange={(position, details) => {
            update(
              'fpsCap',
              details?.reason === 'keyboard' ? steppedFpsCap(settings.fpsCap, position) : fpsCapAt(position),
            );
          }}
        />
        <SwitchRow
          id="settings-show-fps"
          title={t('fpsCounter')}
          checked={settings.showFps}
          onCheckedChange={(showFps) => {
            update('showFps', showFps);
          }}
        />
      </SettingsSection>
      <SettingsSection title={t('lighting')}>
        <SwitchRow
          id="settings-static-lights"
          title={t('staticLights')}
          checked={settings.staticLights}
          onCheckedChange={(staticLights) => {
            update('staticLights', staticLights);
          }}
        />
      </SettingsSection>
    </div>
  );
}
