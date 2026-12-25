import { queryOptions, skipToken } from '@tanstack/react-query';

import type { PPRealm } from '../../core/replay/pp';
import { fetchScoreSaberPlayer, fetchScoreSaberPPCurve } from './provider';

export function scoreSaberPlayerQueryOptions(playerId: string | undefined) {
  return queryOptions({
    queryKey: ['scoresaber', 'player', playerId],
    queryFn:
      playerId === undefined
        ? skipToken
        : async ({ signal }) => {
            const result = await fetchScoreSaberPlayer(playerId, { signal });
            if (result.isErr()) throw result.error;
            return result.value;
          },
    retry: false,
    staleTime: 5 * 60 * 1000,
  });
}

export function scoreSaberPPCurveQueryOptions(leaderboardId: number | undefined, realm: PPRealm | 'off') {
  return queryOptions({
    queryKey: ['scoresaber', 'pp-curve', realm, leaderboardId],
    queryFn:
      leaderboardId === undefined || realm === 'off'
        ? skipToken
        : async ({ signal }) => {
            const result = await fetchScoreSaberPPCurve(leaderboardId, realm, { signal });
            if (result.isErr()) throw result.error;
            return result.value;
          },
    retry: false,
    staleTime: 5 * 60 * 1000,
  });
}
