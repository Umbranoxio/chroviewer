import { useEffect, useRef, type ReactNode, type WheelEvent } from 'react';

import { Camera, Lightbulb, Pause, Play, Repeat, RotateCcw, Scissors, SlidersHorizontal, Square } from 'lucide-react';
import { useFormatter, useLocale, useTranslations } from 'use-intl';

import type { LightshowMode } from '../../../core/lighting/basic-light';
import type { ReplayScoreTimeline } from '../../../core/replay/scoring';
import type { ViewerSettings } from '../../../core/viewer-settings';
import { formatDuration } from '../../../i18n/formats';
import type { SettingsTab } from '../../settings/settings-panel';
import type { TimelineMarker } from '../timeline-markers';
import type { HandColors, TimelineNote } from '../timeline-notes';
import { Timeline } from '../timeline/timeline';
import { useTransportTime, type SongTransport } from '../use-song-transport';
import type { TransportPanel, ViewerPanel } from '../viewer-types';
import { BeatStepper } from './beat-stepper';
import { CameraOptions } from './camera-options';
import { LightingOptions } from './lighting-options';
import { SpeedOptions } from './speed-options';
import { TransportMenu } from './transport-menu';
import { VolumeControl } from './volume-control';
import { VolumeMixer } from './volume-mixer';

import { Button } from '@/components/ui/button';
import { Separator } from '@/components/ui/separator';

import { cn } from '@/lib/utils';

interface HostPlayback {
  canPlay: boolean;
  canStop: boolean;
  playing: boolean;
  onStop: () => void;
  onToggle: () => void;
}

interface TransportControlsProps {
  colors: HandColors;
  hasReplay: boolean;
  hostPlayback: HostPlayback | null;
  lightshowMode: LightshowMode;
  lightshowReadOnly: boolean;
  markers: TimelineMarker[];
  mode: 'live' | 'party' | 'playback';
  notes: TimelineNote[];
  panel: ViewerPanel;
  scoreTimeline: ReplayScoreTimeline | null;
  settings: ViewerSettings;
  songBpm: number;
  timelineCopied: boolean;
  timelineShareEnabled: boolean;
  transport: SongTransport;
  visible: boolean;
  onClip: (() => void) | undefined;
  onCopyTimeline: () => void;
  onLightshowModeChange: (mode: LightshowMode) => void;
  onOpenSettings: (tab: SettingsTab) => void;
  onPanelOpenChange: (panel: TransportPanel, open: boolean) => void;
  onSettingsChange: (patch: Partial<ViewerSettings>) => void;
  onTimelineHoverChange: (hovered: boolean) => void;
  onWheelSeek: (event: WheelEvent) => void;
}

export function TransportControls({
  colors,
  hasReplay,
  hostPlayback,
  lightshowMode,
  lightshowReadOnly,
  markers,
  mode,
  notes,
  panel,
  scoreTimeline,
  settings,
  songBpm,
  timelineCopied,
  timelineShareEnabled,
  transport,
  visible,
  onClip,
  onCopyTimeline,
  onLightshowModeChange,
  onOpenSettings,
  onPanelOpenChange,
  onSettingsChange,
  onTimelineHoverChange,
  onWheelSeek,
}: TransportControlsProps) {
  const t = useTranslations('viewer.transport');
  const tc = useTranslations('common');
  const format = useFormatter();
  const interactive = mode === 'playback';
  const closePanelTimerRef = useRef(0);
  const rateLabel = t('speedValue', { speed: format.number(transport.playbackRate, 'decimal') });

  useEffect(
    () => () => {
      window.clearTimeout(closePanelTimerRef.current);
    },
    [],
  );

  function menu(name: TransportPanel) {
    return {
      open: panel === name,
      triggerClassName: '@max-2xl/stage:hidden',
      onOpenChange: (open: boolean) => {
        onPanelOpenChange(name, open);
      },
      onHoverChange: (hovered: boolean) => {
        window.clearTimeout(closePanelTimerRef.current);
        if (hovered) onPanelOpenChange(name, true);
        else {
          closePanelTimerRef.current = window.setTimeout(() => {
            onPanelOpenChange(name, false);
          }, 200);
        }
      },
    };
  }

  function openSettings(tab: SettingsTab) {
    return () => {
      onOpenSettings(tab);
    };
  }

  const speed = <SpeedOptions rate={transport.playbackRate} onRateChange={transport.setPlaybackRate} />;
  const lighting = <LightingOptions mode={lightshowMode} onModeChange={onLightshowModeChange} />;
  const camera = <CameraOptions settings={settings} onChange={onSettingsChange} />;

  return (
    <section
      data-transport-controls
      aria-label={t('label')}
      className={cn(
        'pointer-events-none absolute inset-x-0 bottom-0 z-30 bg-linear-to-t from-black/95 via-black/75 to-transparent px-5 pt-14 pb-4 transition duration-200 @max-2xl/stage:px-3 @max-2xl/stage:pb-safe-bottom',
        !visible && 'translate-y-2 opacity-0',
      )}
    >
      <div className={cn('flex flex-col gap-2', visible && 'pointer-events-auto')}>
        <div
          onPointerEnter={() => {
            onTimelineHoverChange(true);
          }}
          onPointerLeave={() => {
            onTimelineHoverChange(false);
          }}
        >
          <Timeline
            colors={colors}
            interactive={interactive}
            markers={markers}
            notes={notes}
            scoreTimeline={scoreTimeline}
            songBpm={songBpm}
            transport={transport}
            onWheel={onWheelSeek}
          />
        </div>
        <div className="flex items-center gap-1.5">
          <PlaybackButtons mode={mode} hostPlayback={hostPlayback} transport={transport} />
          <VolumeControl
            mixerOpen={panel === 'volume'}
            settings={settings}
            onChange={onSettingsChange}
            onMixerOpenChange={menu('volume').onOpenChange}
            onOpenSettings={openSettings('general')}
          />
          <TimeReadout
            copied={timelineCopied}
            shareEnabled={timelineShareEnabled && interactive}
            transport={transport}
            onCopy={onCopyTimeline}
          />
          {interactive && (
            <>
              <Separator orientation="vertical" className="h-5 @max-3xl/stage:hidden" />
              <BeatStepper
                open={panel === 'beat'}
                songBpm={songBpm}
                transport={transport}
                onOpenChange={menu('beat').onOpenChange}
              />
            </>
          )}
          <div className="ml-auto flex items-center gap-0.5">
            {interactive && (
              <>
                <Button
                  variant="stage"
                  size="icon"
                  aria-label={t(transport.loop === null ? 'loop' : 'clearLoop')}
                  title={t(transport.loop === null ? 'loopHint' : 'clearLoop')}
                  aria-pressed={transport.loop !== null}
                  onClick={() => {
                    transport.toggleLoop(songBpm);
                  }}
                >
                  <Repeat />
                </Button>
                {onClip !== undefined && (
                  <Button variant="stage" size="icon" aria-label={t('clip')} title={t('clipHint')} onClick={onClip}>
                    <Scissors />
                  </Button>
                )}
                <TransportMenu
                  {...menu('speed')}
                  label={t('playbackSpeed')}
                  trigger={<span className="text-xs tabular-nums">{rateLabel}</span>}
                >
                  {speed}
                </TransportMenu>
              </>
            )}
            {!lightshowReadOnly && (
              <TransportMenu
                {...menu('lights')}
                label={t('lighting.label')}
                trigger={<Lightbulb />}
                onOpenSettings={openSettings('graphics')}
              >
                {lighting}
              </TransportMenu>
            )}
            {hasReplay && (
              <TransportMenu
                {...menu('camera')}
                label={t('replayCamera')}
                trigger={<Camera />}
                onOpenSettings={openSettings('camera')}
              >
                {camera}
              </TransportMenu>
            )}
            <TransportMenu
              open={panel === 'options'}
              label={t('playbackOptions')}
              trigger={<SlidersHorizontal />}
              triggerClassName="@2xl/stage:hidden"
              className="w-[min(calc(100vw-1.5rem),24rem)]"
              onOpenChange={menu('options').onOpenChange}
              onOpenSettings={openSettings(hasReplay ? 'camera' : 'general')}
            >
              <VolumeMixer settings={settings} onChange={onSettingsChange} />
              {interactive && speed}
              {hasReplay && camera}
              {!lightshowReadOnly && lighting}
            </TransportMenu>
          </div>
        </div>
        <span className="sr-only" aria-live="polite">
          {timelineCopied ? tc('copied') : ''}
        </span>
      </div>
    </section>
  );
}

interface PlaybackButtonsProps {
  hostPlayback: HostPlayback | null;
  mode: TransportControlsProps['mode'];
  transport: SongTransport;
}

export function PlaybackButtons({ hostPlayback, mode, transport }: PlaybackButtonsProps) {
  const t = useTranslations('common');
  const partyT = useTranslations('watchParty');

  if (hostPlayback !== null) {
    return (
      <>
        <PlayButton
          disabled={!hostPlayback.canPlay}
          label={partyT(hostPlayback.playing ? 'pause' : 'start')}
          onClick={hostPlayback.onToggle}
        >
          {hostPlayback.playing ? <Pause className="fill-current" /> : <Play className="fill-current" />}
        </PlayButton>
        <Button
          variant="stage"
          size="icon"
          aria-label={partyT('stop')}
          title={partyT('stop')}
          disabled={!hostPlayback.canStop}
          onClick={hostPlayback.onStop}
        >
          <Square />
        </Button>
      </>
    );
  }
  if (mode !== 'playback') {
    return (
      <span className="flex h-9 shrink-0 items-center gap-2 px-1 text-xs font-semibold">
        <span className="bg-live size-2 rounded-full" aria-hidden="true" />
        {mode === 'live' ? t('live') : partyT('synced')}
      </span>
    );
  }
  return (
    <PlayButton
      label={transport.ended ? t('replay') : transport.playing ? t('pause') : t('play')}
      onClick={() => {
        transport.togglePlay();
      }}
    >
      {transport.ended ? (
        <RotateCcw />
      ) : transport.playing ? (
        <Pause className="fill-current" />
      ) : (
        <Play className="fill-current" />
      )}
    </PlayButton>
  );
}

interface PlayButtonProps {
  children: ReactNode;
  disabled?: boolean;
  label: string;
  onClick: () => void;
}

function PlayButton({ children, disabled, label, onClick }: PlayButtonProps) {
  return (
    <Button size="icon" radius="full" aria-label={label} title={label} disabled={disabled} onClick={onClick}>
      {children}
    </Button>
  );
}

interface TimeReadoutProps {
  copied: boolean;
  shareEnabled: boolean;
  transport: SongTransport;
  onCopy: () => void;
}

function TimeReadout({ copied, shareEnabled, transport, onCopy }: TimeReadoutProps) {
  const time = useTransportTime(transport.time);
  const locale = useLocale();
  const t = useTranslations('viewer.transport');
  const tc = useTranslations('common');
  const current = formatDuration(time, locale);
  const range = t('timeRange', { current, duration: formatDuration(transport.duration, locale) });
  if (!shareEnabled) return <span className="px-2 text-xs font-medium tabular-nums">{range}</span>;
  return (
    <Button
      variant="stage"
      size="sm"
      aria-label={t('copyAtTime', { time: current })}
      title={t('copyShareLink')}
      onClick={onCopy}
    >
      {copied ? tc('copied') : range}
    </Button>
  );
}
