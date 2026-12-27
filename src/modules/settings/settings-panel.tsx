import { useState } from 'react';

import { Search, X } from 'lucide-react';
import { useTranslations } from 'use-intl';

import type { SpawnState } from '../../core/spawn/variable-njs';
import type { MapLocks, ViewerSettings } from '../../core/viewer-settings';
import { CameraSettings } from './camera-settings';
import { SettingsSearchContext } from './components/settings-layout';
import { CosmeticsSettings } from './cosmetics-settings';
import { GeneralSettings } from './general-settings';
import { GraphicsSettings } from './graphics-settings';

import { InputGroup, InputGroupButton, InputGroupInput } from '@/components/ui/input-group';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';

export type SettingsTab = 'general' | 'graphics' | 'camera' | 'cosmetics';

const settingsTabs: SettingsTab[] = ['general', 'graphics', 'camera', 'cosmetics'];

interface SettingsPanelProps {
  defaultJump?: SpawnState;
  environments: readonly { id: string; title: string }[];
  hasReplay: boolean;
  hasScoreSaberReplay: boolean;
  isMapPreview: boolean;
  canOverrideMap: boolean;
  locks: MapLocks;
  overridesMap: boolean;
  settings: ViewerSettings;
  tab: SettingsTab;
  onChange: (settings: ViewerSettings) => void;
  onOverridesMapChange: (overridesMap: boolean) => void;
  onTabChange: (tab: SettingsTab) => void;
}

export function SettingsPanel({
  defaultJump,
  environments,
  hasReplay,
  hasScoreSaberReplay,
  isMapPreview,
  canOverrideMap,
  locks,
  overridesMap,
  settings,
  tab,
  onChange,
  onOverridesMapChange,
  onTabChange,
}: SettingsPanelProps) {
  const t = useTranslations('settings');
  const tc = useTranslations('common');
  const [search, setSearch] = useState('');
  const query = search.trim().toLowerCase();
  const searching = query !== '';
  const panels = {
    general: (
      <GeneralSettings
        active={searching || tab === 'general'}
        defaultJump={defaultJump}
        settings={settings}
        hasScoreSaberReplay={hasScoreSaberReplay}
        isMapPreview={isMapPreview}
        onChange={onChange}
      />
    ),
    graphics: (
      <GraphicsSettings
        mapControlsLook={locks.environment}
        settings={settings}
        hasReplay={hasReplay}
        onChange={onChange}
      />
    ),
    camera: <CameraSettings settings={settings} hasReplay={hasReplay} onChange={onChange} />,
    cosmetics: (
      <CosmeticsSettings
        canOverrideMap={canOverrideMap}
        locks={locks}
        overridesMap={overridesMap}
        settings={settings}
        environments={environments}
        onChange={onChange}
        onOverridesMapChange={onOverridesMapChange}
      />
    ),
  };

  return (
    <Tabs value={tab} gap="none" className="min-h-0 flex-1" onValueChange={onTabChange}>
      <div className="flex shrink-0 flex-col gap-2 border-b px-4 pb-3">
        <InputGroup>
          <Search className="text-muted-foreground ml-3 size-4 shrink-0" aria-hidden="true" />
          <InputGroupInput
            type="text"
            value={search}
            aria-label={t('search')}
            placeholder={t('search')}
            onChange={(event) => {
              setSearch(event.currentTarget.value);
            }}
          />
          {search !== '' && (
            <InputGroupButton
              aria-label={t('clearSearch')}
              onClick={() => {
                setSearch('');
              }}
            >
              <X />
            </InputGroupButton>
          )}
        </InputGroup>
        {!searching && (
          <TabsList>
            {settingsTabs.map((name) => (
              <TabsTrigger key={name} value={name}>
                {tc(name)}
              </TabsTrigger>
            ))}
          </TabsList>
        )}
      </div>
      <div className="group/results min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-4">
        {searching ? (
          <SettingsSearchContext value={query}>
            <div className="flex flex-col gap-6">
              {settingsTabs.map((name) => (
                <div key={name} className="not-has-data-settings-row:hidden">
                  {panels[name]}
                </div>
              ))}
            </div>
            <p
              key={query}
              className="text-muted-foreground py-10 text-center text-sm group-has-data-settings-row/results:hidden"
            >
              {t('noResults')}
            </p>
          </SettingsSearchContext>
        ) : (
          settingsTabs.map((name) => (
            <TabsContent key={name} value={name}>
              {panels[name]}
            </TabsContent>
          ))
        )}
      </div>
    </Tabs>
  );
}
