import { z } from 'zod';

import { env } from '../../env';
import { requestJson } from '../http';

export const replaySaberSchema = z.object({
  saberId: z.uuid(),
  length: z.number(),
  width: z.number(),
  trail: z
    .object({
      saberId: z.uuid().nullable(),
      duration: z.number().nullable(),
      width: z.number().nullable(),
      white: z.number(),
    })
    .nullable(),
});

export type ReplaySaber = z.infer<typeof replaySaberSchema>;

export async function requestPlayedSaber(playerId: string, saber: string) {
  const url = new URL('/api/v2/sabers/played', env.VITE_SCORESABER_API_URL);
  url.search = new URLSearchParams({ playerId, saber }).toString();
  const result = await requestJson(url.href, z.object({ saber: replaySaberSchema.nullable() }), {
    source: 'scoresaber',
    label: 'Custom saber',
    operation: 'find-played-saber',
    signal: AbortSignal.timeout(5000),
  });
  return result.isOk() ? result.value.saber : null;
}
