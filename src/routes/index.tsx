import { createFileRoute } from '@tanstack/react-router';
import { createIsomorphicFn } from '@tanstack/react-start';
import { getRequestUrl } from '@tanstack/react-start/server';
import { Result } from 'better-result';

import { viewerSearchSchema } from '../modules/viewer/viewer-search';
import { getMapPreviewMetadata } from '../server/map-preview-metadata.functions';
import { getPartyPreviewMetadata } from '../server/party-preview-metadata.functions';
import { getReplayPreviewTitle } from '../server/replay-preview-metadata.functions';
import { isBeatSaverKey } from '../sources/beatsaver/map-key';
import { isViewerSourceEnabled } from '../sources/source-config';

const requestOrigin = createIsomorphicFn()
  .server(() => getRequestUrl().origin)
  .client(() => window.location.origin);

// head() blocks route rendering on both server and client; a hung metadata
// request must never hold the page hostage
const headMetadataTimeoutMs = 6_000;

export const Route = createFileRoute('/')({
  ssr: false,
  validateSearch: viewerSearchSchema,
  remountDeps: ({ search }) => search.party,
  head: async ({ match }) => {
    const partyPlayerId = match.search.party;
    if (partyPlayerId !== undefined) {
      const metadataResult = await Result.tryPromise({
        try: () =>
          getPartyPreviewMetadata({
            data: { playerId: partyPlayerId },
            signal: AbortSignal.timeout(headMetadataTimeoutMs),
          }),
        catch: (cause) => cause,
      });
      const metadata = metadataResult.isOk()
        ? metadataResult.value
        : {
            title: 'Join this watch party',
            description: 'Watch Beat Saber together live on ChroViewer',
            playerName: null,
            avatarUrl: null,
          };
      const imageUrl = new URL('/api/preview/party', requestOrigin());
      imageUrl.searchParams.set('playerId', partyPlayerId);
      if (metadata.playerName !== null) imageUrl.searchParams.set('name', metadata.playerName);
      if (metadata.avatarUrl !== null) imageUrl.searchParams.set('avatar', metadata.avatarUrl);
      return previewCardMeta({
        title: metadata.title,
        description: metadata.description,
        image: imageUrl.toString(),
        alt: 'ScoreSaber watch party invitation',
      });
    }

    const scoreId = match.search.scoreId;
    if (scoreId !== undefined && isViewerSourceEnabled('scoresaber')) {
      const titleResult = await Result.tryPromise({
        try: () => getReplayPreviewTitle({ data: { scoreId }, signal: AbortSignal.timeout(headMetadataTimeoutMs) }),
        catch: (cause) => cause,
      });
      return previewCardMeta({
        title: titleResult.isOk() ? titleResult.value : 'ScoreSaber Replay',
        description: 'ChroViewer',
        image: new URL(`/api/preview/replay?scoreId=${scoreId}`, requestOrigin()).toString(),
        alt: 'ScoreSaber replay score card',
        themeColor: '#facc15',
      });
    }

    const mapKey = match.search.map;
    if (mapKey !== undefined && isBeatSaverKey(mapKey) && isViewerSourceEnabled('beatsaver')) {
      const metadataResult = await Result.tryPromise({
        try: () => getMapPreviewMetadata({ data: { mapKey }, signal: AbortSignal.timeout(headMetadataTimeoutMs) }),
        catch: (cause) => cause,
      });
      const metadata = metadataResult.isOk()
        ? metadataResult.value
        : { title: 'BeatSaver Map', description: 'Preview this Beat Saber map in ChroViewer' };
      return previewCardMeta({
        title: metadata.title,
        description: metadata.description,
        image: new URL(`/api/preview/map?mapKey=${mapKey}`, requestOrigin()).toString(),
        alt: 'BeatSaver map preview card',
        themeColor: '#514290',
        siteName: 'BeatSaver',
      });
    }

    const description = 'Preview Beat Saber maps and replays in your browser';
    return {
      meta: [
        { title: 'ChroViewer' },
        { property: 'og:site_name', content: 'ChroViewer' },
        { property: 'og:title', content: 'ChroViewer' },
        { property: 'og:description', content: description },
        { name: 'description', content: description },
        { name: 'twitter:card', content: 'summary' },
        { name: 'twitter:title', content: 'ChroViewer' },
        { name: 'twitter:description', content: description },
      ],
    };
  },
});

function previewCardMeta({
  title,
  description,
  image,
  alt,
  themeColor,
  siteName,
}: {
  title: string;
  description: string;
  image: string;
  alt: string;
  themeColor?: string;
  siteName?: string;
}) {
  return {
    meta: [
      { title },
      ...(themeColor === undefined ? [] : [{ name: 'theme-color', content: themeColor }]),
      ...(siteName === undefined ? [] : [{ property: 'og:site_name', content: siteName }]),
      { property: 'og:title', content: title },
      { property: 'og:description', content: description },
      { name: 'description', content: description },
      { property: 'og:image', content: image },
      { property: 'og:image:width', content: '1200' },
      { property: 'og:image:height', content: '630' },
      { property: 'og:image:type', content: 'image/png' },
      { property: 'og:image:alt', content: alt },
      { name: 'twitter:card', content: 'summary_large_image' },
      { name: 'twitter:title', content: title },
      { name: 'twitter:description', content: description },
      { name: 'twitter:image', content: image },
      { name: 'twitter:image:alt', content: alt },
    ],
  };
}
