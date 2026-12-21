import { SlidersVertical, Volume1, Volume2, VolumeX } from 'lucide-react';
import { useTranslations } from 'use-intl';

import type { ViewerSettings } from '../../../core/viewer-settings';
import { TransportMenu } from './transport-menu';
import { VolumeMixer } from './volume-mixer';

import { Button } from '@/components/ui/button';
import { Slider } from '@/components/ui/slider';

interface VolumeControlProps {
  mixerOpen: boolean;
  settings: ViewerSettings;
  onChange: (patch: Partial<ViewerSettings>) => void;
  onMixerOpenChange: (open: boolean) => void;
  onOpenSettings: () => void;
}

export function VolumeControl({
  mixerOpen,
  settings,
  onChange,
  onMixerOpenChange,
  onOpenSettings,
}: VolumeControlProps) {
  const t = useTranslations('viewer.transport');
  const volume = settings.masterMuted ? 0 : settings.masterVolume;
  const Icon = volume === 0 ? VolumeX : volume < 0.5 ? Volume1 : Volume2;
  const muteLabel = t(volume === 0 ? 'unmuteMaster' : 'muteMaster');

  return (
    <div className="flex items-center">
      <Button
        variant="stage"
        size="icon"
        aria-label={muteLabel}
        title={muteLabel}
        onClick={() => {
          onChange(
            volume === 0 ? { masterMuted: false, masterVolume: settings.masterVolume || 1 } : { masterMuted: true },
          );
        }}
      >
        <Icon />
      </Button>
      <div className="w-24 px-1 @max-2xl/stage:hidden">
        <Slider
          variant="stage"
          size="sm"
          aria-label={t('masterVolume')}
          min={0}
          max={1}
          step={0.01}
          value={volume}
          onValueChange={(masterVolume) => {
            onChange({ masterMuted: false, masterVolume });
          }}
        />
      </div>
      <TransportMenu
        open={mixerOpen}
        label={t('mixer')}
        trigger={<SlidersVertical />}
        triggerClassName="@max-2xl/stage:hidden"
        onOpenChange={onMixerOpenChange}
        onOpenSettings={onOpenSettings}
      >
        <VolumeMixer settings={settings} onChange={onChange} />
      </TransportMenu>
    </div>
  );
}
