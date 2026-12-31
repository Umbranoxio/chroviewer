import { Await, createFileRoute } from '@tanstack/react-router';
import { createIsomorphicFn } from '@tanstack/react-start';
import { getRequestHeader, getRequestUrl } from '@tanstack/react-start/server';
import { Result } from 'better-result';

import { viewerSearchSchema, type ViewerSearch } from '../modules/viewer/viewer-search';
import { ViewerShell } from '../modules/viewer/viewer-shell';
import { getMapPreviewMetadata } from '../server/map-preview-metadata.functions';
import { getPartyPreviewMetadata } from '../server/party-preview-metadata.functions';
import { getReplayPreviewTitle } from '../server/replay-preview-metadata.functions';
import { isBeatSaverKey } from '../sources/beatsaver/map-key';
import { isViewerSourceEnabled } from '../sources/source-config';
import {
  beatLeaderScoreUrl,
  beatSaverMapUrl,
  scoreSaberReplayUrl,
  scoreSaberScoreUrl,
  sourceDownloadUrl,
} from '../sources/source-urls';

const requestOrigin = createIsomorphicFn()
  .server(() => getRequestUrl().origin)
  .client(() => window.location.origin);

const isBrowserNavigation = createIsomorphicFn()
  .server(() => getRequestHeader('sec-fetch-mode') === 'navigate')
  .client(() => true);

const isEmbedded = createIsomorphicFn()
  .server(() => getRequestHeader('sec-fetch-dest') === 'iframe')
  .client(() => window.self !== window.top);

export const Route = createFileRoute('/')({
  component: ViewerPage,
  ssr: 'data-only',
  pendingMinMs: 0,
  validateSearch: viewerSearchSchema,
  loaderDeps: ({ search: { party, scoreId, map } }) => ({
    party,
    scoreId: isViewerSourceEnabled('scoresaber') ? scoreId : undefined,
    map: map !== undefined && isBeatSaverKey(map) && isViewerSourceEnabled('beatsaver') ? map : undefined,
  }),
  remountDeps: ({ search }) => search.party,
  staleTime: 60_000,
  loader: async ({ deps }) => {
    if (isEmbedded()) return {};
    const preview = loadPreview(deps);
    if (isBrowserNavigation() && (deps.map !== undefined || deps.scoreId !== undefined)) return { preview };
    return { meta: await preview };
  },
  head: ({ loaderData, match }) => ({
    meta: [
      ...(loaderData?.meta ?? []),
      ...(match.loaderDeps.map === undefined ? [] : [{ name: 'theme-color', content: '#514290' }]),
    ],
  }),
  headers: ({ match }) => {
    const headers = new Headers({ vary: 'Sec-Fetch-Mode, Sec-Fetch-Dest' });
    if (isBrowserNavigation()) {
      for (const url of sourcePreloads(match.search)) {
        if (url.length <= 4096) headers.append('Link', `<${url}>; rel=preload; as=fetch; crossorigin=anonymous`);
      }
    }
    return Object.fromEntries(headers);
  },
});

function ViewerPage() {
  const { preview } = Route.useLoaderData();
  return (
    <>
      {preview && (
        <Await promise={preview} fallback={<title>ChroViewer</title>}>
          {(meta) =>
            meta.map((tag) =>
              'title' in tag ? (
                <title key="title">{tag.title}</title>
              ) : (
                <meta key={'property' in tag ? tag.property : tag.name} {...tag} />
              ),
            )
          }
        </Await>
      )}
      <ViewerShell />
    </>
  );
}

function sourcePreloads({ map, replayUrl, scoreId, scoreIdBL }: ViewerSearch) {
  if (replayUrl !== undefined) return [sourceDownloadUrl(replayUrl)];
  if (map !== undefined && isViewerSourceEnabled('beatsaver')) {
    return [URL.canParse(map) ? sourceDownloadUrl(map) : beatSaverMapUrl(map)];
  }
  if (scoreId !== undefined && isViewerSourceEnabled('scoresaber')) {
    return [scoreSaberScoreUrl(scoreId), scoreSaberReplayUrl(scoreId)];
  }
  if (scoreIdBL !== undefined && isViewerSourceEnabled('beatleader')) return [beatLeaderScoreUrl(scoreIdBL)];
  return [];
}

async function loadPreview({ party: playerId, scoreId, map: mapKey }: Pick<ViewerSearch, 'party' | 'scoreId' | 'map'>) {
  const timeoutMs = 6_000;
  if (playerId !== undefined) {
    const result = await Result.tryPromise(() =>
      getPartyPreviewMetadata({ data: { playerId }, signal: AbortSignal.timeout(timeoutMs) }),
    );
    const { title, description, playerName, avatarUrl } = result.unwrapOr({
      title: 'Join this watch party',
      description: 'Watch Beat Saber together live on ChroViewer',
      playerName: null,
      avatarUrl: null,
    });
    const url = new URL('/api/preview/party', requestOrigin());
    url.searchParams.set('playerId', playerId);
    if (playerName !== null) url.searchParams.set('name', playerName);
    if (avatarUrl !== null) url.searchParams.set('avatar', avatarUrl);
    return previewMeta({ title, description, image: { url, alt: 'ScoreSaber watch party invitation' } });
  }

  if (scoreId !== undefined) {
    const result = await Result.tryPromise(() =>
      getReplayPreviewTitle({ data: { scoreId }, signal: AbortSignal.timeout(timeoutMs) }),
    );
    return previewMeta({
      title: result.unwrapOr('ScoreSaber Replay'),
      description: 'ChroViewer',
      image: {
        url: new URL(`/api/preview/replay?scoreId=${scoreId}`, requestOrigin()),
        alt: 'ScoreSaber replay score card',
      },
    });
  }

  if (mapKey !== undefined) {
    const result = await Result.tryPromise(() =>
      getMapPreviewMetadata({ data: { mapKey }, signal: AbortSignal.timeout(timeoutMs) }),
    );
    return previewMeta({
      ...result.unwrapOr({ title: 'BeatSaver Map', description: 'Preview this Beat Saber map in ChroViewer' }),
      image: { url: new URL(`/api/preview/map?mapKey=${mapKey}`, requestOrigin()), alt: 'BeatSaver map preview card' },
      siteName: 'BeatSaver',
    });
  }

  return previewMeta({
    title: 'ChroViewer',
    description: 'Preview Beat Saber maps and replays in your browser',
    siteName: 'ChroViewer',
  });
}

function previewMeta({
  title,
  description,
  siteName,
  image,
}: {
  title: string;
  description: string;
  siteName?: string;
  image?: { url: URL; alt: string };
}) {
  const meta = [
    { title },
    { property: 'og:title', content: title },
    { property: 'og:description', content: description },
    { name: 'description', content: description },
    { name: 'twitter:card', content: image ? 'summary_large_image' : 'summary' },
    { name: 'twitter:title', content: title },
    { name: 'twitter:description', content: description },
  ];
  if (siteName) meta.push({ property: 'og:site_name', content: siteName });
  if (image) {
    meta.push(
      { property: 'og:image', content: image.url.href },
      { property: 'og:image:width', content: '1200' },
      { property: 'og:image:height', content: '630' },
      { property: 'og:image:type', content: 'image/png' },
      { property: 'og:image:alt', content: image.alt },
      { name: 'twitter:image', content: image.url.href },
      { name: 'twitter:image:alt', content: image.alt },
    );
  }
  return meta;
}
