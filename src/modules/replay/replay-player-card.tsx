import type { ReactNode } from 'react';

import { useQuery } from '@tanstack/react-query';
import { Globe2, Users } from 'lucide-react';
import { useFormatter, useTranslations } from 'use-intl';

import { beatLeaderPlayerQueryOptions } from '../../sources/beatleader/queries';
import { scoreSaberPlayerQueryOptions } from '../../sources/scoresaber/queries';
import type { ScoreSaberReplayPlayer } from '../../sources/source-types';
import { CountryImage } from './country-image';

import { Card, CardHeader, CardTitle } from '@/components/ui/card';

import { cn } from '@/lib/utils';

interface ReplayPlayerCardProps {
  action?: ReactNode;
  liveViewerCount?: number | null;
  platform?: 'scoresaber' | 'beatleader';
  player: ScoreSaberReplayPlayer;
  playerLabel?: string;
  resolvePlayer?: boolean;
  showRanks?: boolean;
}

export function ReplayPlayerCard({
  action,
  liveViewerCount,
  platform = 'scoresaber',
  player,
  playerLabel,
  resolvePlayer = false,
  showRanks = true,
}: ReplayPlayerCardProps) {
  const format = useFormatter();
  const t = useTranslations('replay');
  const live = liveViewerCount !== undefined;
  const queryOptions = platform === 'beatleader' ? beatLeaderPlayerQueryOptions : scoreSaberPlayerQueryOptions;
  const profile = useQuery(queryOptions(!live || resolvePlayer ? player.id : undefined)).data ?? player;
  const rank = showRanks && profile.rank !== undefined ? format.number(profile.rank, 'integer') : undefined;
  const countryRank =
    showRanks && profile.countryRank !== undefined ? format.number(profile.countryRank, 'integer') : undefined;
  const viewerCount =
    liveViewerCount === undefined || liveViewerCount === null ? undefined : format.number(liveViewerCount, 'integer');

  return (
    <Card
      variant="glass"
      docked={live ? 'stack-head' : undefined}
      className={cn('flex overflow-hidden', live ? 'w-72 max-sm:w-full' : 'w-60 max-sm:w-52')}
    >
      <div className="bg-muted w-14 shrink-0 overflow-hidden border-r max-sm:w-9">
        {profile.avatar === '' ? (
          <span className="text-muted-foreground flex size-full items-center justify-center text-sm font-semibold">
            {profile.name.slice(0, 1).toUpperCase()}
          </span>
        ) : (
          <img className="size-full object-cover" src={profile.avatar} alt="" />
        )}
      </div>
      <CardHeader size="sm" className="flex min-w-0 flex-1 items-center">
        <div className="min-w-0 flex-1">
          {playerLabel !== undefined && (
            <p className="text-muted-foreground text-3xs truncate leading-none">{playerLabel}</p>
          )}
          <div className={cn('min-w-0', live && 'flex items-center gap-2')}>
            <div className="flex min-w-0 items-center gap-1.5">
              <CountryImage country={profile.country} />
              <CardTitle size="sm" className="min-w-0">
                <a
                  className="hover:text-muted-foreground transition-colors"
                  href={
                    platform === 'beatleader'
                      ? `https://beatleader.com/u/${profile.id}`
                      : `https://scoresaber.com/u/${profile.id}`
                  }
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  {profile.name}
                </a>
              </CardTitle>
            </div>
            {(rank !== undefined || countryRank !== undefined || viewerCount !== undefined) && (
              <div className="text-muted-foreground max-sm:text-3xs flex shrink-0 items-center gap-1 text-xs">
                {rank !== undefined && (
                  <span className="flex items-center gap-1 tabular-nums" aria-label={t('globalRank', { rank })}>
                    <Globe2 className="size-2.5" />
                    {t('rank', { rank })}
                  </span>
                )}
                {rank !== undefined && countryRank !== undefined && <span className="mx-0.5">·</span>}
                {countryRank !== undefined && (
                  <span
                    className="flex items-center gap-1 tabular-nums"
                    aria-label={t('countryRank', { rank: countryRank })}
                  >
                    <CountryImage country={profile.country} size={12} />
                    {t('rank', { rank: countryRank })}
                  </span>
                )}
                {viewerCount !== undefined && (
                  <span className="ml-auto flex items-center gap-1 tabular-nums">
                    <Users className="size-2.5" />
                    {viewerCount}
                  </span>
                )}
              </div>
            )}
          </div>
        </div>
      </CardHeader>
      {action !== undefined && <div className="flex shrink-0 items-center pr-2">{action}</div>}
    </Card>
  );
}
