import {
  AudioWaveform,
  Download,
  Music2,
  Pencil,
  RectangleHorizontal,
  RectangleVertical,
  Scissors,
  Share2,
  Square,
} from 'lucide-react';
import { useFormatter, useLocale, useTranslations } from 'use-intl';

import type { LoopWindow } from '../../core/clock/song-clock';
import { formatDuration } from '../../i18n/formats';
import type { TimelineMarker } from '../viewer/timeline-markers';
import type { HandColors, TimelineNote } from '../viewer/timeline-notes';
import { speedPresets } from '../viewer/transport/speed-options';
import { PlaybackButtons } from '../viewer/transport/transport-controls';
import type { SongTransport } from '../viewer/use-song-transport';
import { clipAspects, clipChoices, fitBytes, type ClipOptions } from './clip-options';
import { ClipTrimmer } from './clip-trimmer';
import type { Clip } from './use-clip';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';

import type { CssVars } from '@/lib/utils';

const aspectIcons = {
  '16:9': <RectangleHorizontal />,
  '1:1': <Square />,
  '9:16': <RectangleVertical />,
};

interface ClipPanelProps {
  clip: Clip;
  colors: HandColors;
  markers: TimelineMarker[];
  notes: TimelineNote[];
  songBpm: number;
  transport: SongTransport;
  window: LoopWindow;
}

export function ClipPanel({ clip, colors, markers, notes, songBpm, transport, window }: ClipPanelProps) {
  const t = useTranslations('viewer.clip');
  const { phase } = clip;

  return (
    <section
      aria-label={t('label')}
      className="@max-2xl/stage:pb-safe-bottom flex shrink-0 flex-col gap-3 px-5 pt-3 pb-4 @max-2xl/stage:px-3"
    >
      {phase.kind === 'done' ? (
        <ClipResult file={phase.file} url={phase.url} onEdit={clip.edit} />
      ) : (
        <>
          <ClipTrimmer
            clip={clip}
            colors={colors}
            markers={markers}
            notes={notes}
            songBpm={songBpm}
            transport={transport}
            window={window}
          />
          {phase.kind === 'export' ? (
            <ClipProgress progress={phase.progress} secondsLeft={phase.secondsLeft} onCancel={clip.edit} />
          ) : (
            <ClipControls clip={clip} transport={transport} />
          )}
        </>
      )}
    </section>
  );
}

function ClipControls({ clip, transport }: Pick<ClipPanelProps, 'clip' | 'transport'>) {
  const t = useTranslations('viewer.clip');
  const transportT = useTranslations('viewer.transport');
  const format = useFormatter();
  const locale = useLocale();
  const { options, setOptions } = clip;

  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
      <div className="flex items-center gap-1.5">
        <PlaybackButtons mode="playback" hostPlayback={null} transport={transport} />
        <OptionSelect
          label={transportT('playbackSpeed')}
          options={
            speedPresets.includes(transport.playbackRate) ? speedPresets : [...speedPresets, transport.playbackRate]
          }
          value={transport.playbackRate}
          render={(value) => transportT('speedValue', { speed: format.number(value, 'decimal') })}
          onChange={transport.setPlaybackRate}
        />
        <Button variant="stage" size="sm" aria-pressed={clip.wholeSong} onClick={clip.toggleWholeSong}>
          {t('wholeSong')}
        </Button>
      </div>

      <div className="ml-auto flex flex-wrap items-center gap-2 @max-2xl/stage:ml-0">
        {options.format != 'meme' && (
          <ToggleGroup<ClipOptions['mp4']['aspect']>
            variant="segmented"
            size="xs"
            value={[options[options.format].aspect]}
            aria-label={t('shape')}
            onValueChange={([aspect]) => {
              if (aspect !== undefined) setOptions({ [options.format]: { ...options[options.format], aspect } });
            }}
          >
            {clipAspects.map((aspect) => (
              <ToggleGroupItem
                key={aspect}
                className="w-8 [&_svg]:size-4"
                value={aspect}
                aria-label={t(`aspect.${aspect}`)}
                title={t(`aspect.${aspect}`)}
              >
                {aspectIcons[aspect]}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        )}

        <ToggleGroup<ClipOptions['format']>
          variant="segmented"
          size="sm"
          value={[options.format]}
          aria-label={t('format')}
          onValueChange={([next]) => {
            if (next !== undefined) {
              setOptions({ format: next });
            }
          }}
        >
          <ToggleGroupItem value="mp4" disabled={!clip.canExportMp4} title={clip.canExportMp4 ? undefined : t('noMp4')}>
            MP4
          </ToggleGroupItem>
          <ToggleGroupItem value="gif">GIF</ToggleGroupItem>
          <ToggleGroupItem value="meme">MEME</ToggleGroupItem>
        </ToggleGroup>
        {options.format === 'mp4' ? (
          <>
            <FormatOptions
              choices={{
                ...clipChoices.mp4,
                qualities: clipChoices.mp4.qualities.filter((option) => clip.fits || option !== 'fit'),
              }}
              settings={options.mp4}
              onChange={(mp4) => {
                setOptions({ mp4 });
              }}
            />
            <ToggleGroup<ClipOptions['sounds'][number]>
              variant="segmented"
              size="xs"
              multiple
              value={options.sounds}
              aria-label={t('sound')}
              onValueChange={(sounds) => {
                setOptions({ sounds });
              }}
            >
              <ToggleGroupItem className="w-8 [&_svg]:size-4" value="song" aria-label={t('song')} title={t('song')}>
                <Music2 />
              </ToggleGroupItem>
              <ToggleGroupItem
                className="w-8 [&_svg]:size-4"
                value="hitsounds"
                aria-label={t('hitsounds')}
                title={t('hitsounds')}
              >
                <AudioWaveform />
              </ToggleGroupItem>
            </ToggleGroup>
          </>
        ) : (
          <>
            {options.format == 'gif' && (
              <FormatOptions
                choices={clipChoices.gif}
                settings={options.gif}
                onChange={(gif) => {
                  setOptions({ gif });
                }}
              />
            )}

            {options.format == 'meme' && (
              <>
                <TextsOptions
                  settings={options.texts}
                  onChange={(texts) => {
                    setOptions({ texts });
                  }}
                ></TextsOptions>
              </>
            )}
          </>
        )}
      </div>

      <div className="flex items-center gap-3 @max-5xl/stage:ml-auto @max-2xl/stage:w-full @max-2xl/stage:justify-between">
        <p
          className="flex min-w-20 flex-col text-right text-xs tabular-nums @max-2xl/stage:text-left"
          aria-live="polite"
        >
          <span className="font-medium">
            {clip.seconds < 60
              ? format.number(clip.seconds, {
                  style: 'unit',
                  unit: 'second',
                  unitDisplay: 'narrow',
                  minimumFractionDigits: 1,
                  maximumFractionDigits: 1,
                })
              : formatDuration(clip.seconds, locale)}
          </span>
          <span className="text-muted-foreground">
            {clip.bytes === null ? t('estimating') : t('estimate', { size: megabytes(format, clip.bytes) })}
          </span>
        </p>
        <Button
          onClick={() => {
            void clip.start();
          }}
        >
          <Scissors data-icon="inline-start" />
          {t('export')}
        </Button>
      </div>
    </div>
  );
}

interface TextsOptionsProps {
  settings: { topText: string; bottomText: string };
  onChange: (settings: TextsOptionsProps['settings']) => void;
}

function TextsOptions({ settings, onChange }: TextsOptionsProps) {
  const t = useTranslations('viewer.clip');

  return (
    <>
      <Input
        type="text"
        size={'sm'}
        aria-label={t('topText.label')}
        placeholder={t('topText.placeholder')}
        style={{ maxWidth: '34%', display: 'inline' }}
        value={settings.topText}
        onChange={(elm) => {
          onChange({ ...settings, topText: elm.currentTarget.value });
        }}
      ></Input>
      <Input
        type="text"
        size={'sm'}
        aria-label={t('bottomText.label')}
        placeholder={t('bottomText.placeholder')}
        style={{ maxWidth: '34%', display: 'inline' }}
        value={settings.bottomText}
        onChange={(elm) => {
          onChange({ ...settings, bottomText: elm.currentTarget.value });
        }}
      ></Input>
    </>
  );
}

interface FormatOptionsProps<Quality extends ClipOptions['mp4']['quality']> {
  choices: { heights: number[]; frameRates: number[]; qualities: Quality[] };
  settings: { height: number; frameRate: number; quality: Quality; aspect: ClipOptions['mp4']['aspect'] };
  onChange: (settings: FormatOptionsProps<Quality>['settings']) => void;
}

function FormatOptions<Quality extends ClipOptions['mp4']['quality']>({
  choices,
  settings,
  onChange,
}: FormatOptionsProps<Quality>) {
  const t = useTranslations('viewer.clip');
  const format = useFormatter();
  const resolution = (height: number) => t('resolution', { height: String(height) });
  const smoothness = (rate: number) => t('frameRate', { rate });
  const qualityName = (quality: ClipOptions['mp4']['quality']) =>
    quality === 'fit' ? t('quality.fit', { size: megabytes(format, fitBytes) }) : t(`quality.${quality}`);

  return (
    <>
      {settings.quality === 'fit' ? (
        <span className="text-muted-foreground px-1 text-xs tabular-nums">
          {t('fitted', { size: resolution(settings.height), rate: smoothness(settings.frameRate) })}
        </span>
      ) : (
        <>
          <OptionSelect
            label={t('size')}
            options={choices.heights}
            value={settings.height}
            render={resolution}
            onChange={(height) => {
              onChange({ ...settings, height });
            }}
          />
          <OptionSelect
            label={t('smoothness')}
            options={choices.frameRates}
            value={settings.frameRate}
            render={smoothness}
            onChange={(frameRate) => {
              onChange({ ...settings, frameRate });
            }}
          />
        </>
      )}
      <OptionSelect
        label={t('quality.label')}
        options={choices.qualities}
        value={settings.quality}
        render={qualityName}
        onChange={(quality) => {
          onChange({ ...settings, quality });
        }}
      />
    </>
  );
}

function megabytes(format: ReturnType<typeof useFormatter>, bytes: number) {
  const value = bytes / 1_000_000;
  return value >= 1000
    ? format.number(value / 1000, { style: 'unit', unit: 'gigabyte', maximumFractionDigits: 1 })
    : format.number(value, { style: 'unit', unit: 'megabyte', maximumFractionDigits: value < 10 ? 1 : 0 });
}

interface OptionSelectProps<Value extends string | number> {
  label: string;
  options: readonly Value[];
  value: Value;
  render: (value: Value) => string;
  onChange: (value: Value) => void;
}

function OptionSelect<Value extends string | number>({
  label,
  options,
  value,
  render,
  onChange,
}: OptionSelectProps<Value>) {
  return (
    <Select
      items={options.map((option) => ({ value: option, label: render(option) }))}
      value={value}
      onValueChange={(next) => {
        if (next !== null) onChange(next);
      }}
    >
      <SelectTrigger size="sm" className="w-auto" aria-label={label} title={label}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent side="top" sideOffset={6} className="min-w-28">
        {options.map((option) => (
          <SelectItem key={option} value={option}>
            {render(option)}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

interface ClipProgressProps {
  progress: number;
  secondsLeft: number | null;
  onCancel: () => void;
}

function ClipProgress({ progress, secondsLeft, onCancel }: ClipProgressProps) {
  const locale = useLocale();
  const t = useTranslations('viewer.clip');
  const format = useFormatter();
  const style: CssVars<'--progress'> = { '--progress': `${String(progress * 100)}%` };
  return (
    <div className="flex h-9 items-center gap-4 text-xs tabular-nums">
      <span className="font-medium" role="status">
        {t('exporting', { progress: format.number(progress, { style: 'percent', maximumFractionDigits: 0 }) })}
      </span>
      <div className="bg-foreground/15 h-1.5 flex-1 overflow-hidden rounded-full" style={style}>
        <div className="bg-foreground h-full w-(--progress) rounded-full" />
      </div>
      <span className="text-muted-foreground min-w-16 text-right">
        {secondsLeft !== null && t('timeLeft', { time: formatDuration(Math.ceil(secondsLeft), locale) })}
      </span>
      <Button variant="secondary" size="sm" onClick={onCancel}>
        {t('cancel')}
      </Button>
    </div>
  );
}

function ClipResult({ file, url, onEdit }: { file: File; url: string; onEdit: () => void }) {
  const t = useTranslations('viewer.clip');
  const format = useFormatter();
  const shareable = 'canShare' in navigator && navigator.canShare({ files: [file] });
  return (
    <div className="flex flex-wrap items-center gap-3">
      <p className="flex min-w-0 flex-1 flex-col text-xs">
        <span className="truncate text-sm font-medium">{file.name}</span>
        <span className="text-muted-foreground tabular-nums">{megabytes(format, file.size)}</span>
      </p>
      <Button variant="ghost" onClick={onEdit}>
        <Pencil data-icon="inline-start" />
        {t('edit')}
      </Button>
      {shareable && (
        <Button
          variant="secondary"
          onClick={() => {
            navigator.share({ files: [file] }).catch(() => undefined);
          }}
        >
          <Share2 data-icon="inline-start" />
          {t('share')}
        </Button>
      )}
      <Button nativeButton={false} render={<a href={url} download={file.name} />}>
        <Download data-icon="inline-start" />
        {t('download')}
      </Button>
    </div>
  );
}
