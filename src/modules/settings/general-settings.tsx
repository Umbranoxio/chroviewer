import { useFormatter, useTranslations } from 'use-intl';

import type { SpawnState } from '../../core/spawn/variable-njs';
import {
  DEFAULT_VIEWER_SETTINGS,
  MAX_AUDIO_OFFSET_MS,
  MIN_AUDIO_OFFSET_MS,
  type HitsoundPreset,
  type ViewerSettings,
} from '../../core/viewer-settings';
import { AudioOffsetCalibration } from './audio-offset-calibration';
import { SegmentedControl, SettingsRow, SettingsSection, SwitchRow } from './components/settings-layout';
import { SliderSetting } from './components/slider-setting';
import { HitsoundFileRow } from './hitsound-file-row';
import { MapCacheSetting } from './map-cache-setting';

import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

interface GeneralSettingsProps {
  active: boolean;
  defaultJump?: SpawnState;
  settings: ViewerSettings;
  hasScoreSaberReplay: boolean;
  isMapPreview: boolean;
  onChange: (settings: ViewerSettings) => void;
}

export function GeneralSettings({
  active,
  defaultJump,
  settings,
  hasScoreSaberReplay,
  isMapPreview,
  onChange,
}: GeneralSettingsProps) {
  const format = useFormatter();
  const t = useTranslations('settings.general');
  const tc = useTranslations('common');

  function update<K extends keyof ViewerSettings>(key: K, value: ViewerSettings[K]) {
    onChange({ ...settings, [key]: value });
  }

  const ppCounters: { value: ViewerSettings['ppCounter']; label: string }[] = [
    { value: 'off', label: tc('off') },
    { value: 'ppv3', label: 'PPv3' },
    { value: 'main', label: t('ppMain') },
  ];

  const hitsoundPresets: { value: HitsoundPreset; label: string }[] = [
    { value: 'default', label: t('presetDefault') },
    { value: 'ChromapperTick', label: 'Chromapper' },
    { value: 'GalxHitsound', label: 'Galx' },
    { value: 'OsuHitsound', label: 'Osu' },
    { value: 'RabbitViewerTick', label: 'Rabbit' },
    { value: 'ThumpyHitsound', label: 'Thumpy' },
    { value: 'custom', label: t('presetCustom') },
  ];

  return (
    <div className="flex flex-col gap-6">
      {isMapPreview && (
        <SettingsSection title={t('mapPreview')}>
          <SwitchRow
            id="settings-preview-hit-notes"
            title={t('hitNotes')}
            description={t('hitNotesDescription')}
            checked={settings.previewHitNotes}
            onCheckedChange={(previewHitNotes) => {
              update('previewHitNotes', previewHitNotes);
            }}
          />
          <SwitchRow
            id="settings-preview-hit-line"
            title={t('hitLine')}
            checked={settings.previewHitLine}
            onCheckedChange={(previewHitLine) => {
              update('previewHitLine', previewHitLine);
            }}
          />
          <SwitchRow
            id="settings-preview-player-facing-notes"
            title={t('playerFacingNotes')}
            checked={settings.previewNotesLookAtPlayer}
            onCheckedChange={(previewNotesLookAtPlayer) => {
              update('previewNotesLookAtPlayer', previewNotesLookAtPlayer);
            }}
          />
        </SettingsSection>
      )}
      <SettingsSection title={t('notesAndWalls')}>
        <SliderSetting
          defaultValue={DEFAULT_VIEWER_SETTINGS.noteScale}
          id="settings-note-scale"
          label={t('noteSize')}
          value={settings.noteScale}
          minimum={0.25}
          maximum={2}
          step={0.05}
          display={(value) => format.number(value, 'percent', { maximumFractionDigits: 0 })}
          onChange={(noteScale) => {
            update('noteScale', noteScale);
          }}
        />
        {defaultJump !== undefined && (
          <SliderSetting
            defaultValue={defaultJump.jumpDistance}
            id="settings-jump-distance"
            label={t('jumpDistance')}
            value={settings.jumpDistance > 0 ? settings.jumpDistance : defaultJump.jumpDistance}
            minimum={Math.min(8, Math.floor(defaultJump.jumpDistance))}
            maximum={Math.max(40, Math.ceil(defaultJump.jumpDistance))}
            step={0.1}
            display={(value) =>
              `${format.number(value, 'decimal')} · ${t('milliseconds', {
                value: format.number((value * 500) / defaultJump.noteJumpSpeed, {
                  maximumFractionDigits: 0,
                  useGrouping: false,
                }),
              })}`
            }
            onChange={(jumpDistance) => {
              update('jumpDistance', jumpDistance === defaultJump.jumpDistance ? 0 : jumpDistance);
            }}
          />
        )}
        <SettingsRow
          title={t('walls')}
          control={
            <SegmentedControl
              label={t('walls')}
              value={settings.wallVisibility}
              options={[
                { value: 'all', label: t('wallsAll') },
                { value: 'lanes', label: t('wallsLanes') },
                { value: 'none', label: tc('off') },
              ]}
              onValueChange={(wallVisibility) => {
                update('wallVisibility', wallVisibility);
              }}
            />
          }
        />
        <SwitchRow
          id="settings-hitboxes"
          title={t('hitboxes')}
          checked={settings.showHitboxes}
          onCheckedChange={(showHitboxes) => {
            update('showHitboxes', showHitboxes);
          }}
        />
      </SettingsSection>
      <SettingsSection title={t('interface')}>
        <SwitchRow
          id="settings-auto-hide"
          title={t('autoHideControls')}
          checked={settings.autoHide}
          onCheckedChange={(autoHide) => {
            update('autoHide', autoHide);
          }}
        />
        <SwitchRow
          id="settings-keep-map-info"
          title={t('keepMapInfoVisible')}
          checked={settings.keepMapInfoVisible}
          onCheckedChange={(keepMapInfoVisible) => {
            update('keepMapInfoVisible', keepMapInfoVisible);
          }}
        />
        {hasScoreSaberReplay && (
          <SettingsRow
            title={t('ppCounter')}
            htmlFor="settings-pp-counter"
            control={
              <Select
                items={ppCounters}
                value={settings.ppCounter}
                onValueChange={(ppCounter) => {
                  if (ppCounter !== null) update('ppCounter', ppCounter);
                }}
              >
                <SelectTrigger id="settings-pp-counter" className="w-28">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    {ppCounters.map((counter) => (
                      <SelectItem key={counter.value} value={counter.value}>
                        {counter.label}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                </SelectContent>
              </Select>
            }
          />
        )}
        <SwitchRow
          id="settings-bookmarks"
          title={t('timelineBookmarks')}
          checked={settings.showBookmarks}
          onCheckedChange={(showBookmarks) => {
            update('showBookmarks', showBookmarks);
          }}
        />
        <SwitchRow
          id="settings-reverse-timeline-scroll"
          title={t('reverseTimelineScroll')}
          checked={settings.reverseTimelineScroll}
          onCheckedChange={(reverseTimelineScroll) => {
            update('reverseTimelineScroll', reverseTimelineScroll);
          }}
        />
      </SettingsSection>
      <SettingsSection title={t('audio')}>
        <SettingsRow
          title={t('hitsoundPreset')}
          htmlFor="settings-hitsound-preset"
          control={
            <Select
              items={hitsoundPresets}
              value={settings.hitsoundPreset}
              onValueChange={(value) => {
                if (value !== null) update('hitsoundPreset', value);
              }}
            >
              <SelectTrigger id="settings-hitsound-preset" className="w-40">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  {hitsoundPresets.map((preset) => (
                    <SelectItem key={preset.value} value={preset.value}>
                      {preset.label}
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
          }
        />
        {settings.hitsoundPreset === 'custom' && (
          <>
            <HitsoundFileRow
              kind="good"
              title={t('customGoodHitsound')}
              value={settings.customGoodHitsound}
              onChange={(customGoodHitsound) => {
                update('customGoodHitsound', customGoodHitsound);
              }}
            />
            <HitsoundFileRow
              kind="bad"
              title={t('customBadHitsound')}
              value={settings.customBadHitsound}
              onChange={(customBadHitsound) => {
                update('customBadHitsound', customBadHitsound);
              }}
            />
          </>
        )}
        <SliderSetting
          defaultValue={DEFAULT_VIEWER_SETTINGS.audioOffsetMs}
          id="settings-audio-offset"
          label={t('audioOffset')}
          description={t('audioOffsetDescription')}
          value={settings.audioOffsetMs}
          minimum={MIN_AUDIO_OFFSET_MS}
          maximum={MAX_AUDIO_OFFSET_MS}
          step={10}
          display={(value) =>
            t('milliseconds', {
              value: format.number(value, { maximumFractionDigits: 0, signDisplay: 'exceptZero' }),
            })
          }
          onChange={(audioOffsetMs) => {
            update('audioOffsetMs', audioOffsetMs);
          }}
        />
        <AudioOffsetCalibration active={active} audioOffsetMs={settings.audioOffsetMs} />
      </SettingsSection>
      <SettingsSection title={t('storage')}>
        <MapCacheSetting active={active} />
      </SettingsSection>
    </div>
  );
}
