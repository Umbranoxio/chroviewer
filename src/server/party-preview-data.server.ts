import { fetchScoreSaberPlayer } from '../sources/scoresaber/provider';
import type { SourceError } from '../sources/source-error';
import type { ScoreSaberReplayPlayer, SourceResult } from '../sources/source-types';
import { TtlLruCache } from './preview-cache.server';

const playerTimeoutMs = 1_800;
const playerCache = new TtlLruCache<ScoreSaberReplayPlayer, SourceError>(128, 60 * 60 * 1000);

export function fetchPartyPreviewPlayer(playerId: string): Promise<SourceResult<ScoreSaberReplayPlayer>> {
  return playerCache.getOrLoad(playerId, () =>
    fetchScoreSaberPlayer(playerId, { signal: AbortSignal.timeout(playerTimeoutMs) }),
  );
}
