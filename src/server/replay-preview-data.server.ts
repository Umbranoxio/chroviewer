import { z } from 'zod';

import { env } from '../env';
import { requestJson } from '../sources/http';
import type { ScoreControllerGetScoreData } from '../sources/scoresaber/generated/api-contracts';
import { PPV3_REALM_ID } from '../sources/scoresaber/provider';
import type { SourceError } from '../sources/source-error';
import type { SourceResult } from '../sources/source-types';
import { TtlLruCache } from './preview-cache.server';

export interface ReplayPreviewScore {
  leaderboard: {
    difficulty: Pick<ScoreControllerGetScoreData['leaderboard']['difficulty'], 'difficulty'>;
    map: Pick<
      ScoreControllerGetScoreData['leaderboard']['map'],
      'coverUrl' | 'levelAuthorName' | 'songAuthorName' | 'songName' | 'songSubName'
    >;
    realm: Pick<ScoreControllerGetScoreData['leaderboard']['realm'], 'stars'>;
  };
  score: Pick<
    ScoreControllerGetScoreData['score'],
    'accuracy' | 'badCuts' | 'fullCombo' | 'missedNotes' | 'modifiedScore' | 'pp' | 'rank'
  > & {
    player: Pick<ScoreControllerGetScoreData['score']['player'], 'avatar' | 'country' | 'id' | 'name'>;
  };
}

const replayPreviewScoreSchema: z.ZodType<ReplayPreviewScore> = z.object({
  leaderboard: z.object({
    difficulty: z.object({ difficulty: z.int() }),
    map: z.object({
      coverUrl: z.string(),
      levelAuthorName: z.string(),
      songAuthorName: z.string(),
      songName: z.string(),
      songSubName: z.string(),
    }),
    realm: z.object({ stars: z.number() }),
  }),
  score: z.object({
    accuracy: z.number(),
    badCuts: z.int().nonnegative(),
    fullCombo: z.boolean(),
    missedNotes: z.int().nonnegative(),
    modifiedScore: z.int(),
    pp: z.number(),
    rank: z.int(),
    player: z.object({
      avatar: z.string(),
      country: z.string(),
      id: z.string().min(1),
      name: z.string(),
    }),
  }),
});

const scoreTimeoutMs = 4_000;
const scoreCache = new TtlLruCache<ReplayPreviewScore, SourceError>(128, 5 * 60 * 1000);

export function fetchReplayPreviewScore(scoreId: string): Promise<SourceResult<ReplayPreviewScore>> {
  return scoreCache.getOrLoad(scoreId, () =>
    requestJson(
      `${env.VITE_SCORESABER_API_URL}/api/v2/scores/${scoreId}?includeScoreStats=false&realmId=${PPV3_REALM_ID}`,
      replayPreviewScoreSchema,
      {
        source: 'scoresaber',
        label: `ScoreSaber score ${scoreId}`,
        operation: 'load-score-preview',
        signal: AbortSignal.timeout(scoreTimeoutMs),
      },
    ),
  );
}
