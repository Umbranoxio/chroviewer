import { useFormatter, useTranslations } from 'use-intl';

import { DEFAULT_VIEWER_SETTINGS, type ViewerSettings } from '../../core/viewer-settings';
import { SettingsRow, SettingsSection, SwitchRow } from './components/settings-layout';
import { SliderSetting } from './components/slider-setting';

import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { TabsContent } from '@/components/ui/tabs';

interface GraphicsSettingsProps {
  settings: ViewerSettings;
  onChange: (settings: ViewerSettings) => void;
}

export function GraphicsSettings({ settings, onChange }: GraphicsSettingsProps) {
  const format = useFormatter();
  const t = useTranslations('settings.graphics');
  const tc = useTranslations('common');

  function update<K extends keyof ViewerSettings>(key: K, value: ViewerSettings[K]) {
    onChange({ ...settings, [key]: value });
  }

  function selectGraphicsQuality(value: string) {
    switch (value) {
      case 'high':
      case 'medium':
      case 'low':
      case 'none':
        update('graphicsQuality', value);
    }
  }

  return (
    <TabsContent
      value="graphics"
      className="min-h-0 [scrollbar-gutter:stable_both-edges] overflow-y-auto data-[state=inactive]:hidden"
    >
      <div className="flex flex-col gap-6 px-5 py-5">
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
              <Select value={settings.graphicsQuality} onValueChange={selectGraphicsQuality}>
                <SelectTrigger id="settings-mirrors" className="w-28">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    <SelectItem value="high">{t('high')}</SelectItem>
                    <SelectItem value="medium">{t('medium')}</SelectItem>
                    <SelectItem value="low">{t('low')}</SelectItem>
                    <SelectItem value="none">{tc('off')}</SelectItem>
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
    </TabsContent>
  );
}
