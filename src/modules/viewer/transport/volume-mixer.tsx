import { AudioWaveform, Music2, Slash, Volume2, type LucideIcon } from 'lucide-react';
import { useFormatter, useTranslations } from 'use-intl';

import type { ViewerSettings } from '../../../core/viewer-settings';

import { Button } from '@/components/ui/button';
import { Slider } from '@/components/ui/slider';

import { cn } from '@/lib/utils';

interface VolumeMixerProps {
  settings: Pick<
    ViewerSettings,
    'masterMuted' | 'masterVolume' | 'songMuted' | 'songVolume' | 'hitsounds' | 'hitsoundVolume'
  >;
  onChange: (patch: Partial<ViewerSettings>) => void;
}

export function VolumeMixer({ settings, onChange }: VolumeMixerProps) {
  const t = useTranslations('viewer.transport');

  return (
    <div className="flex flex-col gap-1">
      <VolumeRow
        icon={Volume2}
        label={t('masterVolume')}
        muted={settings.masterMuted}
        toggleLabel={t(settings.masterMuted ? 'unmuteMaster' : 'muteMaster')}
        volume={settings.masterVolume}
        onVolumeChange={(masterVolume) => {
          onChange({ masterVolume });
        }}
        onToggleMuted={() => {
          onChange({ masterMuted: !settings.masterMuted });
        }}
      />
      <VolumeRow
        icon={Music2}
        label={t('songVolume')}
        muted={settings.songMuted}
        toggleLabel={t(settings.songMuted ? 'unmuteSong' : 'muteSong')}
        volume={settings.songVolume}
        onVolumeChange={(songVolume) => {
          onChange({ songVolume });
        }}
        onToggleMuted={() => {
          onChange({ songMuted: !settings.songMuted });
        }}
      />
      <VolumeRow
        icon={AudioWaveform}
        label={t('hitsoundVolume')}
        muted={!settings.hitsounds}
        toggleLabel={t(settings.hitsounds ? 'muteHitsounds' : 'unmuteHitsounds')}
        volume={settings.hitsoundVolume}
        onVolumeChange={(hitsoundVolume) => {
          onChange({ hitsoundVolume });
        }}
        onToggleMuted={() => {
          onChange({ hitsounds: !settings.hitsounds });
        }}
      />
    </div>
  );
}

interface VolumeRowProps {
  icon: LucideIcon;
  label: string;
  muted: boolean;
  toggleLabel: string;
  volume: number;
  onVolumeChange: (volume: number) => void;
  onToggleMuted: () => void;
}

function VolumeRow({ icon: Icon, label, muted, toggleLabel, volume, onVolumeChange, onToggleMuted }: VolumeRowProps) {
  const format = useFormatter();

  return (
    <div className="flex items-center gap-2">
      <Button
        className="relative"
        variant="ghost"
        size="icon-sm"
        aria-label={toggleLabel}
        aria-pressed={muted}
        title={toggleLabel}
        onClick={onToggleMuted}
      >
        <Icon aria-hidden />
        {muted && <Slash className="absolute" aria-hidden />}
      </Button>
      <div className={cn('flex-1', muted && 'opacity-45')}>
        <Slider
          size="sm"
          aria-label={label}
          min={0}
          max={1}
          step={0.01}
          value={volume}
          onValueChange={onVolumeChange}
        />
      </div>
      <span className="text-muted-foreground w-9 shrink-0 text-right text-xs tabular-nums">
        {format.number(volume, 'percent', { maximumFractionDigits: 0 })}
      </span>
    </div>
  );
}
