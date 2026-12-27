import { useMemo, useState } from 'react';

import { useFormatter, useTranslations } from 'use-intl';

import { MAX_HSV_PROFILE_BYTES, parseHitScoreVisualizerProfile } from '../../core/replay/hit-score-visualizer-profile';
import {
  DEFAULT_VIEWER_SETTINGS,
  type MapLocks,
  type ReplaySaberSettings,
  type ViewerSettings,
} from '../../core/viewer-settings';
import { CustomSaberSettings } from '../custom-sabers/custom-saber-settings';
import { ColorPicker } from './components/color-picker';
import {
  FoldedSettingsGroup,
  FoldedSettingsSection,
  ResetButton,
  SectionReset,
  SettingsRow,
  SwitchRow,
} from './components/settings-layout';
import { SliderSetting } from './components/slider-setting';

import { InputGroup, InputGroupTextarea } from '@/components/ui/input-group';
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';

interface CosmeticsSettingsProps {
  canOverrideMap: boolean;
  locks: MapLocks;
  overridesMap: boolean;
  settings: ViewerSettings;
  environments: readonly { id: string; title: string }[];
  onChange: (settings: ViewerSettings) => void;
  onOverridesMapChange: (overridesMap: boolean) => void;
}

interface SaberSlider {
  key: Exclude<keyof ReplaySaberSettings, 'showSabers' | 'showSaberTrails'>;
  minimum: number;
  maximum: number;
  step: number;
  display: (value: number) => string;
}

type ColorSetting =
  | 'leftColor'
  | 'rightColor'
  | 'obstacleColor'
  | 'environmentLeftColor'
  | 'environmentRightColor'
  | 'environmentWhiteColor'
  | 'environmentLeftBoostColor'
  | 'environmentRightBoostColor'
  | 'environmentWhiteBoostColor';

type CosmeticSection = 'environment' | 'colors' | 'hsv' | 'sabers' | 'trails' | 'alignment';

const cosmeticSections: CosmeticSection[] = ['environment', 'colors', 'hsv', 'sabers', 'trails', 'alignment'];
const colorSettings: ColorSetting[] = [
  'leftColor',
  'rightColor',
  'obstacleColor',
  'environmentLeftColor',
  'environmentRightColor',
  'environmentWhiteColor',
  'environmentLeftBoostColor',
  'environmentRightBoostColor',
  'environmentWhiteBoostColor',
];
const cosmeticSectionsStorageKey = 'chroviewer.settings.cosmetic-sections';

export function CosmeticsSettings({
  canOverrideMap,
  locks,
  overridesMap,
  settings,
  environments,
  onChange,
  onOverridesMapChange,
}: CosmeticsSettingsProps) {
  const format = useFormatter();
  const ts = useTranslations('settings');
  const t = useTranslations('settings.saber');
  const tc = useTranslations('settings.cosmetics');
  const common = useTranslations('common');
  const [openSections, setOpenSections] = useState(loadOpenSections);
  const environmentItems = useMemo(
    () => environments.map((environment) => ({ value: environment.id, label: environment.title })),
    [environments],
  );
  const hsvProfile = useMemo(
    () => (settings.hsvProfile.trim() === '' ? null : parseHitScoreVisualizerProfile(settings.hsvProfile)),
    [settings.hsvProfile],
  );
  const hsvError = hsvProfile?.isErr() ? hsvProfile.error.message : undefined;

  function update<K extends keyof ViewerSettings>(key: K, value: ViewerSettings[K]) {
    onChange({ ...settings, [key]: value });
  }

  function sectionProps(section: CosmeticSection) {
    return {
      open: openSections.includes(section),
      onOpenChange: (open: boolean) => {
        const next = cosmeticSections.filter((candidate) =>
          candidate === section ? open : openSections.includes(candidate),
        );
        setOpenSections(next);
        localStorage.setItem(cosmeticSectionsStorageKey, next.join(','));
      },
    };
  }

  function sectionReset(title: string, keys: readonly (keyof ViewerSettings)[]) {
    return <SectionReset title={title} keys={keys} settings={settings} onChange={onChange} />;
  }

  function slider({ key, ...options }: SaberSlider) {
    return (
      <SliderSetting
        key={key}
        defaultValue={DEFAULT_VIEWER_SETTINGS[key]}
        id={`settings-${key}`}
        label={t(key)}
        value={settings[key]}
        {...options}
        onChange={(value) => {
          update(key, value);
        }}
      />
    );
  }

  function color(key: ColorSetting) {
    return (
      <SettingsRow
        key={key}
        title={tc(key)}
        control={
          <>
            <ResetButton
              label={ts('resetSetting', { setting: tc(key) })}
              disabled={settings[key] === DEFAULT_VIEWER_SETTINGS[key]}
              onClick={() => {
                update(key, DEFAULT_VIEWER_SETTINGS[key]);
              }}
            />
            <ColorPicker
              label={tc(key)}
              inputLabel={tc('hexColorInput', { setting: tc(key) })}
              value={settings[key]}
              onChange={(value) => {
                update(key, value);
              }}
            />
          </>
        }
      />
    );
  }

  const centimeters = (value: number) => t('centimeters', { value: format.number(value * 100, 'decimal') });
  const milliseconds = (value: number) => t('milliseconds', { value: format.number(value * 1000, 'integer') });
  const degrees = (value: number) => t('degrees', { value: format.number(value, 'decimal') });
  const integer = (value: number) => format.number(value, 'integer');
  const percent = (value: number) => format.number(value, 'percent', { maximumFractionDigits: 0 });
  const ofBlade = (value: number) => t('ofBlade', { value: percent(value) });

  const usesDefaultSaber = settings.customSaberId === 'default';
  const saberSliders: SaberSlider[] = [
    { key: 'saberScale', minimum: 0.25, maximum: 3, step: 0.01, display: percent },
    { key: 'saberBladeLength', minimum: 0.1, maximum: 2, step: 0.01, display: centimeters },
    { key: 'saberBladeWidth', minimum: 0.25, maximum: 4, step: 0.05, display: percent },
    { key: 'saberTipWidth', minimum: 0, maximum: 1, step: 0.01, display: percent },
    { key: 'saberHiltLength', minimum: 0.04, maximum: 0.4, step: 0.005, display: centimeters },
    { key: 'saberHiltWidth', minimum: 0.25, maximum: 3, step: 0.05, display: percent },
    { key: 'saberRingCount', minimum: 0, maximum: 5, step: 1, display: integer },
  ];
  const trailSliders: SaberSlider[] = [
    { key: 'saberTrailDuration', minimum: 0.05, maximum: 1, step: 0.01, display: milliseconds },
    { key: 'saberTrailWidth', minimum: 0.05, maximum: 1, step: 0.01, display: ofBlade },
    { key: 'saberTrailBrightness', minimum: 0, maximum: 2, step: 0.01, display: percent },
  ];
  const alignmentSliders: SaberSlider[] = [
    { key: 'saberXOffset', minimum: -0.25, maximum: 0.25, step: 0.001, display: centimeters },
    { key: 'saberYOffset', minimum: -0.25, maximum: 0.25, step: 0.001, display: centimeters },
    { key: 'saberZOffset', minimum: -0.25, maximum: 0.25, step: 0.001, display: centimeters },
    { key: 'saberXRotation', minimum: -45, maximum: 45, step: 0.1, display: degrees },
    { key: 'saberYRotation', minimum: -45, maximum: 45, step: 0.1, display: degrees },
    { key: 'saberZRotation', minimum: -45, maximum: 45, step: 0.1, display: degrees },
  ];

  return (
    <FoldedSettingsGroup>
      {canOverrideMap && (
        <SwitchRow
          id="settings-override-map"
          title={tc('overrideMap')}
          checked={overridesMap}
          onCheckedChange={onOverridesMapChange}
        />
      )}
      <FoldedSettingsSection title={tc('environment')} {...sectionProps('environment')}>
        <SwitchRow
          id="settings-prefer-replay-environment"
          title={tc('preferReplayEnvironment')}
          description={locks.environment ? common('setByMap') : undefined}
          checked={settings.preferReplayEnvironment}
          disabled={locks.environment}
          onCheckedChange={(preferReplayEnvironment) => {
            update('preferReplayEnvironment', preferReplayEnvironment);
          }}
        />
        <SwitchRow
          id="settings-override-environment"
          title={tc('enableEnvironmentOverride')}
          description={locks.environment ? common('setByMap') : undefined}
          checked={settings.overrideEnvironment}
          disabled={locks.environment}
          onCheckedChange={(overrideEnvironment) => {
            update('overrideEnvironment', overrideEnvironment);
          }}
        />
        {settings.overrideEnvironment && !locks.environment && (
          <SettingsRow
            title={tc('stage')}
            htmlFor="settings-environment"
            control={
              <Select
                items={environmentItems}
                value={settings.environmentOverrideId}
                onValueChange={(environmentOverrideId) => {
                  if (environmentOverrideId !== null) update('environmentOverrideId', environmentOverrideId);
                }}
              >
                <SelectTrigger id="settings-environment" className="w-44">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    {environmentItems.map((environment) => (
                      <SelectItem key={environment.value} value={environment.value}>
                        {environment.label}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                </SelectContent>
              </Select>
            }
          />
        )}
      </FoldedSettingsSection>
      <FoldedSettingsSection
        title={tc('colors')}
        control={sectionReset(tc('colors'), colorSettings)}
        {...sectionProps('colors')}
      >
        <SwitchRow
          id="settings-prefer-replay-colors"
          title={tc('preferReplayColors')}
          description={locks.colors ? common('setByMap') : undefined}
          checked={settings.preferReplayColors}
          disabled={locks.colors}
          onCheckedChange={(preferReplayColors) => {
            update('preferReplayColors', preferReplayColors);
          }}
        />
        <SwitchRow
          id="settings-custom-colors"
          title={tc('enableColorOverrides')}
          description={locks.colors ? common('setByMap') : undefined}
          checked={settings.customColors}
          disabled={locks.colors}
          onCheckedChange={(customColors) => {
            update('customColors', customColors);
          }}
        />
        {settings.customColors && !locks.colors && colorSettings.map(color)}
      </FoldedSettingsSection>
      <FoldedSettingsSection title={tc('hsv')} {...sectionProps('hsv')}>
        <SwitchRow
          id="settings-custom-hsv"
          title={tc('enableHsvOverride')}
          checked={settings.overrideHsvProfile}
          onCheckedChange={(overrideHsvProfile) => {
            update('overrideHsvProfile', overrideHsvProfile);
          }}
        />
        {settings.overrideHsvProfile && (
          <>
            <SwitchRow
              id="settings-prefer-replay-hsv"
              title={tc('preferReplayHsv')}
              description={tc('preferReplayHsvDescription')}
              checked={settings.preferReplayHsvProfile}
              onCheckedChange={(preferReplayHsvProfile) => {
                update('preferReplayHsvProfile', preferReplayHsvProfile);
              }}
            />
            <SettingsRow title={tc('hsvProfileInput')} htmlFor="settings-hsv-profile">
              <InputGroup className="h-auto min-h-20 items-stretch">
                <InputGroupTextarea
                  id="settings-hsv-profile"
                  variant="code"
                  className="[field-sizing:fixed] max-h-40 min-h-20 overflow-auto"
                  value={settings.hsvProfile}
                  maxLength={MAX_HSV_PROFILE_BYTES}
                  placeholder={tc('hsvProfilePlaceholder')}
                  spellCheck={false}
                  aria-invalid={hsvError !== undefined}
                  onChange={(event) => {
                    update('hsvProfile', event.target.value);
                  }}
                />
              </InputGroup>
              {hsvError !== undefined && (
                <p className="text-destructive text-xs">{tc('hsvProfileInvalid', { reason: hsvError })}</p>
              )}
            </SettingsRow>
          </>
        )}
      </FoldedSettingsSection>
      <FoldedSettingsSection
        title={tc('sabers')}
        control={
          <>
            {usesDefaultSaber &&
              sectionReset(
                tc('sabers'),
                saberSliders.map(({ key }) => key),
              )}
            <Switch
              aria-label={t('showSabers')}
              checked={settings.showSabers}
              onCheckedChange={(showSabers) => {
                update('showSabers', showSabers);
              }}
            />
          </>
        }
        {...sectionProps('sabers')}
      >
        <CustomSaberSettings
          value={settings.customSaberId}
          onChange={(customSaberId) => {
            update('customSaberId', customSaberId);
          }}
        />
        {usesDefaultSaber ? (
          saberSliders.map(slider)
        ) : (
          <SwitchRow
            id="settings-saber-trails"
            title={t('showSaberTrails')}
            checked={settings.showSaberTrails}
            onCheckedChange={(showSaberTrails) => {
              update('showSaberTrails', showSaberTrails);
            }}
          />
        )}
      </FoldedSettingsSection>
      {usesDefaultSaber && (
        <FoldedSettingsSection
          title={t('trail')}
          control={
            <>
              {sectionReset(
                t('trail'),
                trailSliders.map(({ key }) => key),
              )}
              <Switch
                aria-label={t('showSaberTrails')}
                checked={settings.showSaberTrails}
                onCheckedChange={(showSaberTrails) => {
                  update('showSaberTrails', showSaberTrails);
                }}
              />
            </>
          }
          {...sectionProps('trails')}
        >
          {trailSliders.map(slider)}
        </FoldedSettingsSection>
      )}
      <FoldedSettingsSection
        title={t('alignment')}
        control={sectionReset(
          t('alignment'),
          alignmentSliders.map(({ key }) => key),
        )}
        {...sectionProps('alignment')}
      >
        {alignmentSliders.map(slider)}
      </FoldedSettingsSection>
    </FoldedSettingsGroup>
  );
}

function loadOpenSections() {
  const saved = localStorage.getItem(cosmeticSectionsStorageKey)?.split(',') ?? [];
  return cosmeticSections.filter((section) => saved.includes(section));
}
