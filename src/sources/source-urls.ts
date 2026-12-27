import { env } from '../env';

export const beatSaverMapUrl = (key: string) => `${env.VITE_BEATSAVER_API_URL}/maps/id/${key}`;
export const beatLeaderScoreUrl = (id: string) => `${env.VITE_BEATLEADER_API_URL}/score/${id}`;
export const scoreSaberScoreUrl = (id: string) =>
  `${env.VITE_SCORESABER_API_URL}/api/v2/scores/${id}?includeScoreStats=false`;
export const scoreSaberReplayUrl = (id: string) => `${env.VITE_SCORESABER_API_URL}/api/v2/scores/${id}/replay`;

export function sourceDownloadUrl(value: string) {
  const url = new URL(value);
  return url.protocol === 'https:' ? `/api/source?${new URLSearchParams({ url: value }).toString()}` : url.href;
}
