import { useQuery } from '@tanstack/react-query';
import { useFormatter, useTranslations } from 'use-intl';

import { beatLeaderPlayerQueryOptions } from '../../sources/beatleader/queries';
import { scoreSaberPlayerQueryOptions } from '../../sources/scoresaber/queries';
import type { ScoreSaberReplayPlayer } from '../../sources/source-types';
import { CountryImage } from './country-image';

import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';

import { cn } from '@/lib/utils';

interface PlayerIdentityProps {
  label?: string;
  platform?: 'scoresaber' | 'beatleader';
  player: ScoreSaberReplayPlayer;
}

export function PlayerIdentity({ label, platform = 'scoresaber', player }: PlayerIdentityProps) {
  const format = useFormatter();
  const t = useTranslations('replay');
  const queryOptions = platform === 'beatleader' ? beatLeaderPlayerQueryOptions : scoreSaberPlayerQueryOptions;
  const profile = useQuery(queryOptions(player.id)).data ?? player;
  const rank = profile.rank === undefined ? undefined : format.number(profile.rank, 'integer');
  const countryRank = profile.countryRank === undefined ? undefined : format.number(profile.countryRank, 'integer');

  return (
    <div className={cn('flex min-w-0 items-center', label === undefined ? 'gap-4 @max-2xl/stage:gap-3' : 'gap-2')}>
      <Avatar>
        <AvatarImage src={profile.avatar} alt="" />
        <AvatarFallback>{profile.name.slice(0, 1).toUpperCase()}</AvatarFallback>
      </Avatar>
      <div className="flex min-w-0 flex-col gap-0.5 leading-none">
        {label !== undefined && <span className="text-muted-foreground text-2xs">{label}</span>}
        <span className="flex min-w-0 items-center gap-1.5 text-xs">
          <CountryImage country={profile.country} />
          <a
            className="truncate font-semibold underline-offset-2 hover:underline"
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
          {rank !== undefined && (
            <span
              className={cn('text-muted-foreground tabular-nums', label === undefined && '@max-2xl/stage:hidden')}
              aria-label={t('globalRank', { rank })}
            >
              {t('rank', { rank })}
            </span>
          )}
          {countryRank !== undefined && (
            <span
              className="text-muted-foreground whitespace-nowrap tabular-nums @max-2xl/stage:hidden"
              aria-label={t('countryRank', { rank: countryRank })}
            >
              {t('countryRankShort', { country: profile.country.toUpperCase(), rank: countryRank })}
            </span>
          )}
        </span>
      </div>
    </div>
  );
}
