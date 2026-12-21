import type { ComponentProps, ReactNode } from 'react';

import { ArrowLeft, Check, Disc3, Hash } from 'lucide-react';
import { useTranslations } from 'use-intl';

import { difficultyName, difficultyRank } from '../../../core/beatmap/info';
import { useClipboardCopy } from '../use-clipboard-copy';
import type { MapIdentity, MapMeta } from '../viewer-types';

import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

import { cn } from '@/lib/utils';

interface DifficultyOption {
  key: string;
  label: string;
  disabled: boolean;
  difficulty: string;
}

const difficultyAccents = new Map<number, ComponentProps<typeof SelectItem>['accent']>([
  [1, 'easy'],
  [3, 'normal'],
  [5, 'hard'],
  [7, 'expert'],
  [9, 'expert-plus'],
]);

function difficultyAccent(difficulty: string) {
  return difficultyAccents.get(difficultyRank(difficulty)) ?? 'neutral';
}

interface StageHeaderProps {
  compactOnMobile: boolean;
  coverUrl: string | null;
  difficultyReadOnly: boolean;
  leaderboardPlatform: 'scoresaber' | 'beatleader';
  leaderboardUrl: string | null;
  map: MapMeta | null;
  mapIdentity: MapIdentity | null;
  mapVisible: boolean;
  options: DifficultyOption[];
  player: ReactNode;
  selectedKey: string;
  visible: boolean;
  onBack: () => void;
  onCopyError: () => void;
  onSelectDifficulty: (key: string) => void;
}

export function StageHeader({
  compactOnMobile,
  coverUrl,
  difficultyReadOnly,
  leaderboardPlatform,
  leaderboardUrl,
  map,
  mapIdentity,
  mapVisible,
  options,
  player,
  selectedKey,
  visible,
  onBack,
  onCopyError,
  onSelectDifficulty,
}: StageHeaderProps) {
  const t = useTranslations('viewer.map');
  const tc = useTranslations('common');
  const selectedDifficulty = options.find((option) => option.key === selectedKey)?.difficulty ?? '';
  const title = map === null ? '' : map.subtitle === '' ? map.title : `${map.title} ${map.subtitle}`;
  const credits = [map?.author ?? '', map?.mapper ? t('mappedBy', { mapper: map.mapper }) : '']
    .filter((credit) => credit !== '')
    .join(' · ');

  return (
    <header
      className={cn(
        'pointer-events-none absolute inset-x-0 top-0 z-20 flex flex-col items-start gap-2.5 bg-linear-to-b from-black/90 via-black/65 to-transparent px-3 pt-3 pb-16 transition duration-200 @max-2xl/stage:px-2 @max-2xl/stage:pt-safe-top',
        !visible && !mapVisible && '-translate-y-2 opacity-0',
      )}
    >
      {map !== null && (
        <div
          className={cn(
            'flex max-w-full items-center gap-3 @max-2xl/stage:w-full @max-2xl/stage:flex-wrap @max-2xl/stage:gap-x-2 @max-2xl/stage:gap-y-1.5 @2xl/stage:pr-48',
            (visible || mapVisible) && 'pointer-events-auto',
          )}
        >
          <div className="flex min-w-0 items-center gap-2.5 @max-2xl/stage:w-full @max-2xl/stage:pr-44">
            <Button variant="stage" size="icon-sm" aria-label={tc('back')} title={tc('back')} onClick={onBack}>
              <ArrowLeft />
            </Button>
            <div className="bg-muted size-11 shrink-0 overflow-hidden rounded-md @max-2xl/stage:size-9">
              {coverUrl === null ? (
                <Disc3 className="text-muted-foreground size-full p-2.5" aria-hidden />
              ) : (
                <img className="size-full object-cover" src={coverUrl} alt="" />
              )}
            </div>
            <div className="min-w-0">
              <h1 className="truncate text-sm font-semibold" title={title}>
                {title}
              </h1>
              <p className="text-muted-foreground truncate text-xs" title={credits}>
                {credits}
              </p>
            </div>
          </div>
          <div
            className={cn('flex shrink-0 items-center gap-1 @max-2xl/stage:pl-10', compactOnMobile && 'max-sm:hidden')}
          >
            <Select
              items={options.map((option) => ({ value: option.key, label: option.label }))}
              value={selectedKey === '' ? null : selectedKey}
              disabled={difficultyReadOnly || options.filter((option) => !option.disabled).length <= 1}
              onValueChange={(value) => {
                if (value !== null) onSelectDifficulty(value);
              }}
            >
              <SelectTrigger
                size="difficulty"
                accent={difficultyAccent(selectedDifficulty)}
                aria-label={t('difficulty')}
              >
                <SelectValue placeholder={t('selectDifficulty')} />
              </SelectTrigger>
              <SelectContent align="start" sideOffset={6} className="w-max max-w-[calc(100vw-1rem)]">
                <SelectGroup>
                  {options.map((option) => {
                    const name = difficultyName(option.difficulty);
                    return (
                      <SelectItem
                        accent={difficultyAccent(option.difficulty)}
                        hint={name === option.label ? '' : name}
                        key={option.key}
                        value={option.key}
                        disabled={option.disabled}
                      >
                        {option.label}
                      </SelectItem>
                    );
                  })}
                </SelectGroup>
              </SelectContent>
            </Select>
            {mapIdentity !== null && (
              <MapLink
                href={`https://beatsaver.com/maps/${mapIdentity.key}`}
                icon="beatsaver.svg"
                label={t('openBeatSaver')}
              />
            )}
            {leaderboardUrl !== null && (
              <MapLink
                href={leaderboardUrl}
                icon={`${leaderboardPlatform}.svg`}
                label={t(leaderboardPlatform === 'beatleader' ? 'openBeatLeader' : 'openScoreSaber')}
              />
            )}
            {mapIdentity !== null && <CopyHashButton hash={mapIdentity.hash} onError={onCopyError} />}
          </div>
        </div>
      )}
      {player !== null && (
        <div
          className={cn(
            'flex max-w-full items-center gap-3 pl-10.5 transition-opacity @max-2xl/stage:pl-10',
            map === null && 'pl-1',
            compactOnMobile && 'max-sm:hidden',
            visible ? 'pointer-events-auto' : 'opacity-0',
          )}
        >
          {player}
        </div>
      )}
    </header>
  );
}

function MapLink({ href, icon, label }: { href: string; icon: string; label: string }) {
  return (
    <Button
      variant="stage"
      size="icon-sm"
      nativeButton={false}
      render={<a href={href} target="_blank" rel="noopener noreferrer" aria-label={label} title={label} />}
    >
      <img className="size-4 object-contain" src={`${import.meta.env.BASE_URL}${icon}`} alt="" />
    </Button>
  );
}

function CopyHashButton({ hash, onError }: { hash: string; onError: () => void }) {
  const t = useTranslations('viewer.map');
  const { copied, copy } = useClipboardCopy(onError);

  return (
    <Button
      variant="stage"
      size="icon-sm"
      aria-label={t('copyHash')}
      title={t(copied ? 'copiedHash' : 'copyHash')}
      onClick={() => {
        void copy(hash);
      }}
    >
      {copied ? <Check /> : <Hash />}
    </Button>
  );
}
