import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react';

import { skipToken, useMutation, useQuery } from '@tanstack/react-query';
import { useNavigate, useSearch } from '@tanstack/react-router';
import { Result } from 'better-result';
import { useTranslations } from 'use-intl';

import { isBeatLeaderReplay } from '../../core/replay/parse-beatleader';
import { applyLegacyScoreSaberMetadata, isScoreSaberReplay } from '../../core/replay/parse-scoresaber';
import { replayMapHash } from '../../core/replay/types';
import { applySharedViewerSettings, decodeSharedSettings } from '../../core/share-link';
import type { ViewerSettings } from '../../core/viewer-settings';
import { extractMapArchive } from '../../sources/archive';
import {
  beatLeaderReference,
  fetchBeatLeaderLeaderboards,
  fetchBeatLeaderReplayFile,
  fetchBeatLeaderReplayMetadata,
} from '../../sources/beatleader/provider';
import { fetchBeatSaverHash, fetchBeatSaverMap } from '../../sources/beatsaver/provider';
import { requestArrayBuffer } from '../../sources/http';
import {
  fetchScoreSaberLeaderboards,
  fetchScoreSaberReplayFile,
  fetchScoreSaberReplayMetadata,
  lookupScoreSaber,
  scoreSaberReference,
} from '../../sources/scoresaber/provider';
import { isViewerSourceEnabled } from '../../sources/source-config';
import { SourceError } from '../../sources/source-error';
import type {
  BeatLeaderLeaderboard,
  BeatSaverMapSource,
  DownloadProgress,
  MapLookup,
  ScoreSaberLeaderboard,
  SourceResult,
} from '../../sources/source-types';
import { sourceDownloadUrl } from '../../sources/source-urls';
import { sourceErrorMessage } from './source-error-message';
import type { PendingSharedView, useViewerFileSource } from './use-viewer-file-source';
import { isRemoteSourceUrl, type ViewerSearch } from './viewer-search';
import type { ViewerSource, ViewerSourceLink } from './viewer-types';

type RemoteSourceCommand =
  | { type: 'lookup'; lookup: MapLookup }
  | { type: 'input'; input: string; source: ViewerSource }
  | { type: 'shared-map'; mapSource: string; pending: PendingSharedView }
  | { type: 'shared-replay'; replayUrl: string; pending: PendingSharedView }
  | { type: 'shared-score'; scoreId: string; pending: PendingSharedView }
  | { type: 'shared-beatleader'; scoreId: string; pending: PendingSharedView };

interface SourceDownload {
  kind: ViewerSource | 'replay';
  progress: DownloadProgress;
}

function sharedSource(search: ViewerSearch): { input: string; command: RemoteSourceCommand } | null {
  const { replayUrl, scoreId, scoreIdBL, map } = search;
  if (replayUrl !== undefined) {
    return { input: replayUrl, command: { type: 'shared-replay', replayUrl, pending: search } };
  }
  if (scoreId !== undefined) {
    return { input: `scoresaber:${scoreId}`, command: { type: 'shared-score', scoreId, pending: search } };
  }
  if (scoreIdBL !== undefined) {
    return {
      input: `beatleader:${scoreIdBL}`,
      command: { type: 'shared-beatleader', scoreId: scoreIdBL, pending: search },
    };
  }
  if (map !== undefined) return { input: map, command: { type: 'shared-map', mapSource: map, pending: search } };
  return null;
}

interface PreloadedScore {
  metadata: ReturnType<typeof fetchScoreSaberReplayMetadata>;
  file: ReturnType<typeof fetchScoreSaberReplayFile>;
  map: ReturnType<typeof fetchBeatSaverHash>;
}

type UseViewerRemoteSourceOptions = Pick<
  ReturnType<typeof useViewerFileSource>,
  | 'beginSourceRequest'
  | 'isSourceRequestCurrent'
  | 'mapIdentity'
  | 'loadSourceFiles'
  | 'parseReplay'
  | 'pendingSharedViewRef'
> & {
  setError: (message: string) => void;
  setSettings: Dispatch<SetStateAction<ViewerSettings>>;
  setSourceChoices: Dispatch<SetStateAction<MapLookup[]>>;
};

export function useViewerRemoteSource({
  beginSourceRequest,
  isSourceRequestCurrent,
  mapIdentity,
  loadSourceFiles,
  parseReplay,
  pendingSharedViewRef,
  setError,
  setSettings,
  setSourceChoices,
}: UseViewerRemoteSourceOptions) {
  const t = useTranslations('viewer');
  const sourceT = useTranslations('source');
  const navigate = useNavigate({ from: '/' });
  const search = useSearch({ from: '/' });
  const [sourceInput, setSourceInput] = useState('');
  const [sourceDownload, setSourceDownload] = useState<SourceDownload | null>(null);
  const preloadsRef = useRef(new Map<string, PreloadedScore>());
  const preloadIdsRef = useRef<string[]>([]);

  function disabledSource(source: 'beatleader' | 'beatsaver' | 'scoresaber') {
    return Result.err(
      new SourceError({
        message: t('errors.sourceDisabled'),
        source,
        operation: 'validate-source-enabled',
      }),
    );
  }

  function downloadOptions(kind: SourceDownload['kind'], requestId: number) {
    if (isSourceRequestCurrent(requestId)) setSourceDownload({ kind, progress: null });
    return {
      onProgress: (progress: DownloadProgress) => {
        if (isSourceRequestCurrent(requestId)) setSourceDownload({ kind, progress });
      },
    };
  }

  async function loadBeatSaverSource(
    requestId: number,
    fetchSource: Promise<SourceResult<BeatSaverMapSource>>,
    pending: PendingSharedView,
  ) {
    return Result.gen(async function* () {
      const source = yield* Result.await(fetchSource);
      if (!isSourceRequestCurrent(requestId)) return Result.ok(null);
      pendingSharedViewRef.current = pending;
      yield* Result.await(
        loadSourceFiles(requestId, source.files, null, { identity: { key: source.key, hash: source.hash } }),
      );
      return Result.ok(source);
    });
  }

  async function loadLookupSource(requestId: number, lookup: MapLookup) {
    if (!isViewerSourceEnabled('beatsaver')) return disabledSource('beatsaver');
    return loadBeatSaverSource(requestId, fetchBeatSaverHash(lookup.hash, downloadOptions('beatsaver', requestId)), {});
  }

  async function loadReplayAndMap(
    requestId: number,
    provider: 'scoresaber' | 'beatleader',
    hash: string,
    file: Promise<SourceResult<ArrayBuffer>>,
    preloadedMap?: PreloadedScore['map'],
  ) {
    const results = await Promise.all([
      file.then((result) => result.andThenAsync((data) => parseReplay(data, provider))),
      preloadedMap ?? fetchBeatSaverHash(hash, downloadOptions('beatsaver', requestId)),
    ]);
    return Result.all(results);
  }

  async function loadScoreSaberScore(requestId: number, scoreId: string, pending: PendingSharedView = {}) {
    if (!isViewerSourceEnabled('scoresaber')) return disabledSource('scoresaber');
    const preloaded = preloadsRef.current.get(scoreId);
    preloadsRef.current.delete(scoreId);
    return Result.gen(async function* () {
      const options = downloadOptions('scoresaber', requestId);
      const metadata = preloaded?.metadata ?? fetchScoreSaberReplayMetadata(scoreId, options);
      const requested = preloaded?.file ?? fetchScoreSaberReplayFile(scoreId, options);
      const source = yield* Result.await(metadata);
      if (!isSourceRequestCurrent(requestId)) return Result.ok(undefined);
      const file = source.scoreId === scoreId ? requested : fetchScoreSaberReplayFile(source.scoreId, options);
      const [replay, map] = yield* Result.await(
        loadReplayAndMap(requestId, 'scoresaber', source.hash, file, preloaded?.map),
      );
      if (!isSourceRequestCurrent(requestId)) return Result.ok(undefined);
      applyLegacyScoreSaberMetadata(replay, source);
      const replayHash = replayMapHash(replay);
      if (replayHash?.toLowerCase() !== source.hash.toLowerCase()) {
        return Result.err(
          new SourceError({
            message: t('errors.replayMapMismatch'),
            source: 'scoresaber',
            operation: 'validate-replay-map',
          }),
        );
      }
      if (
        replay.metadata.difficulty !== source.difficulty ||
        replay.metadata.characteristic.toLowerCase() !== source.characteristic.toLowerCase()
      ) {
        return Result.err(
          new SourceError({
            message: t('errors.replayDifficultyMismatch'),
            source: 'scoresaber',
            operation: 'validate-replay-difficulty',
          }),
        );
      }
      pendingSharedViewRef.current = pending;
      yield* Result.await(
        loadSourceFiles(requestId, map.files, replay, {
          identity: { key: map.key, hash: map.hash },
          scoreId: source.scoreId,
          player: source.player,
          saber: source.saber,
        }),
      );
      return Result.ok(undefined);
    });
  }

  async function loadBeatLeaderScore(requestId: number, scoreId: string, pending: PendingSharedView = {}) {
    if (!isViewerSourceEnabled('beatleader')) return disabledSource('beatleader');
    return Result.gen(async function* () {
      const source = yield* Result.await(
        fetchBeatLeaderReplayMetadata(scoreId, downloadOptions('beatleader', requestId)),
      );
      if (!isSourceRequestCurrent(requestId)) return Result.ok(undefined);
      const file = fetchBeatLeaderReplayFile(source.replayUrl, downloadOptions('beatleader', requestId));
      const [replay, map] = yield* Result.await(loadReplayAndMap(requestId, 'beatleader', source.hash, file));
      if (!isSourceRequestCurrent(requestId)) return Result.ok(undefined);

      const replayHash = replayMapHash(replay);
      if (replayHash?.toLowerCase() !== source.hash.toLowerCase()) {
        return Result.err(
          new SourceError({
            message: t('errors.beatleaderReplayMapMismatch'),
            source: 'beatleader',
            operation: 'validate-replay-map',
          }),
        );
      }

      pendingSharedViewRef.current = pending;
      yield* Result.await(
        loadSourceFiles(requestId, map.files, replay, {
          identity: { key: map.key, hash: map.hash },
          scoreIdBL: source.scoreId,
          player: source.player,
        }),
      );
      return Result.ok(undefined);
    });
  }

  async function loadReplayData(
    requestId: number,
    data: ArrayBuffer,
    pending: PendingSharedView = {},
    sourceLink?: ViewerSourceLink,
  ) {
    return Result.gen(async function* () {
      const replay = yield* Result.await(parseReplay(data));
      if (!isSourceRequestCurrent(requestId)) return Result.ok(undefined);
      const hash = replayMapHash(replay);
      if (hash === null) {
        return Result.err(
          new SourceError({
            message: t('errors.replayMissingHash'),
            source: 'local',
            operation: 'validate-replay-map',
          }),
        );
      }
      const map = yield* Result.await(fetchBeatSaverHash(hash, downloadOptions('beatsaver', requestId)));
      if (!isSourceRequestCurrent(requestId)) return Result.ok(undefined);
      pendingSharedViewRef.current = pending;
      yield* Result.await(
        loadSourceFiles(requestId, map.files, replay, {
          identity: { key: map.key, hash: map.hash },
          sourceLink,
        }),
      );
      return Result.ok(undefined);
    });
  }

  async function loadReplayUrl(requestId: number, replayUrl: string, pending: PendingSharedView = {}) {
    return Result.gen(async function* () {
      const data = yield* Result.await(
        requestArrayBuffer(sourceDownloadUrl(replayUrl), {
          source: 'local',
          label: 'Replay',
          operation: 'download-replay',
          ...downloadOptions('replay', requestId),
        }),
      );
      if (!isSourceRequestCurrent(requestId)) return Result.ok(undefined);
      yield* Result.await(loadReplayData(requestId, data, pending, { type: 'replay', url: replayUrl }));
      return Result.ok(undefined);
    });
  }

  async function loadMapUrl(requestId: number, mapUrl: string, pending: PendingSharedView) {
    return Result.gen(async function* () {
      const data = yield* Result.await(
        requestArrayBuffer(sourceDownloadUrl(mapUrl), {
          source: 'local',
          label: 'Map',
          operation: 'download-map',
          ...downloadOptions('link', requestId),
        }),
      );
      if (!isSourceRequestCurrent(requestId)) return Result.ok(undefined);
      const files = yield* Result.await(extractMapArchive(new Uint8Array(data)));
      if (!isSourceRequestCurrent(requestId)) return Result.ok(undefined);
      pendingSharedViewRef.current = pending;
      yield* Result.await(loadSourceFiles(requestId, files, null, { sourceLink: { type: 'map', url: mapUrl } }));
      return Result.ok(undefined);
    });
  }

  async function loadSharedMap(requestId: number, mapSource: string, pending: PendingSharedView) {
    if (!isViewerSourceEnabled('beatsaver')) return disabledSource('beatsaver');
    if (URL.canParse(mapSource)) return loadMapUrl(requestId, mapSource, pending);
    return loadBeatSaverSource(
      requestId,
      fetchBeatSaverMap(mapSource, downloadOptions('beatsaver', requestId)),
      pending,
    );
  }

  async function loadLink(requestId: number, link: string) {
    const linkUrl = link.trim();
    if (!isRemoteSourceUrl(linkUrl)) {
      return Result.err(
        new SourceError({
          message: sourceT('invalidLink'),
          source: 'local',
          operation: 'parse-link',
        }),
      );
    }
    return Result.gen(async function* () {
      const pathname = new URL(linkUrl).pathname.toLowerCase();
      const replayByName = pathname.endsWith('.dat') || pathname.endsWith('.bsor');
      const data = yield* Result.await(
        requestArrayBuffer(sourceDownloadUrl(linkUrl), {
          source: 'local',
          label: 'Link',
          operation: 'download-link',
          ...downloadOptions(replayByName ? 'replay' : 'link', requestId),
        }),
      );
      if (!isSourceRequestCurrent(requestId)) return Result.ok(undefined);
      const bytes = new Uint8Array(data);
      if (isScoreSaberReplay(bytes) || isBeatLeaderReplay(bytes)) {
        yield* Result.await(loadReplayData(requestId, data, {}, { type: 'replay', url: linkUrl }));
        if (isSourceRequestCurrent(requestId)) {
          await navigate({ to: '/', search: { replayUrl: linkUrl }, replace: true });
        }
        return Result.ok(undefined);
      }
      const files = yield* Result.await(extractMapArchive(new Uint8Array(data)));
      if (!isSourceRequestCurrent(requestId)) return Result.ok(undefined);
      pendingSharedViewRef.current = {};
      yield* Result.await(loadSourceFiles(requestId, files, null, { sourceLink: { type: 'map', url: linkUrl } }));
      if (isSourceRequestCurrent(requestId)) await navigate({ to: '/', search: { map: linkUrl }, replace: true });
      return Result.ok(undefined);
    });
  }

  async function loadSourceInput(requestId: number, input: string, sourceType: ViewerSource) {
    if (sourceType !== 'link' && !isViewerSourceEnabled(sourceType)) return disabledSource(sourceType);
    return Result.gen(async function* () {
      if (sourceType === 'link') {
        yield* Result.await(loadLink(requestId, input));
        return Result.ok(undefined);
      }
      if (sourceType === 'scoresaber') {
        const scoreId = input.trim();
        if (!/^\d+$/.test(scoreId)) {
          return Result.err(
            new SourceError({
              message: sourceT('invalidScoreId'),
              source: 'scoresaber',
              operation: 'parse-score-id',
            }),
          );
        }
        yield* Result.await(loadScoreSaberScore(requestId, scoreId));
        return Result.ok(undefined);
      }
      if (sourceType === 'beatleader') {
        const scoreId = input.trim();
        if (!/^\d+$/.test(scoreId)) {
          return Result.err(
            new SourceError({
              message: sourceT('invalidBeatLeaderScoreId'),
              source: 'beatleader',
              operation: 'parse-score-id',
            }),
          );
        }
        yield* Result.await(loadBeatLeaderScore(requestId, scoreId));
        return Result.ok(undefined);
      }
      const scoreSaber = isViewerSourceEnabled('scoresaber') ? scoreSaberReference(input) : null;
      if (scoreSaber?.kind === 'score') {
        yield* Result.await(loadScoreSaberScore(requestId, scoreSaber.id));
        return Result.ok(undefined);
      }
      if (scoreSaber !== null) {
        const choices = yield* Result.await(lookupScoreSaber(input));
        if (!isSourceRequestCurrent(requestId)) return Result.ok(undefined);
        if (choices.length !== 1 || choices[0] === undefined) {
          setSourceChoices(choices);
          return Result.ok(undefined);
        }
        yield* Result.await(loadLookupSource(requestId, choices[0]));
        return Result.ok(undefined);
      }
      const beatLeader = isViewerSourceEnabled('beatleader') ? beatLeaderReference(input) : null;
      if (beatLeader?.kind === 'score') {
        yield* Result.await(loadBeatLeaderScore(requestId, beatLeader.id));
        return Result.ok(undefined);
      }
      const source = yield* Result.await(
        loadBeatSaverSource(requestId, fetchBeatSaverMap(input, downloadOptions('beatsaver', requestId)), {}),
      );
      if (source !== null && isSourceRequestCurrent(requestId)) {
        await navigate({ to: '/', search: { map: source.key }, replace: true });
      }
      return Result.ok(undefined);
    });
  }

  async function runRemoteSourceCommand(requestId: number, command: RemoteSourceCommand) {
    switch (command.type) {
      case 'lookup':
        return loadLookupSource(requestId, command.lookup);
      case 'input':
        return loadSourceInput(requestId, command.input, command.source);
      case 'shared-map':
        return loadSharedMap(requestId, command.mapSource, command.pending);
      case 'shared-replay':
        return loadReplayUrl(requestId, command.replayUrl, command.pending);
      case 'shared-score':
        return loadScoreSaberScore(requestId, command.scoreId, command.pending);
      case 'shared-beatleader':
        return loadBeatLeaderScore(requestId, command.scoreId, command.pending);
    }
  }

  const sourceMutation = useMutation({
    mutationFn: async ({ requestId, command }: { requestId: number; command: RemoteSourceCommand }) => {
      const result = await runRemoteSourceCommand(requestId, command);
      if (result.isErr()) throw result.error;
    },
    onMutate: ({ requestId }) => {
      if (isSourceRequestCurrent(requestId)) setError('');
    },
    onError: (error: SourceError, { requestId }) => {
      if (!isSourceRequestCurrent(requestId)) return;
      pendingSharedViewRef.current = null;
      setError(sourceErrorMessage(error, t('errors.failedSource'), t('errors.missingInfo')));
    },
    onSettled: (_data, _error, { requestId }) => {
      if (isSourceRequestCurrent(requestId)) setSourceDownload(null);
    },
  });

  const mapHash = mapIdentity?.hash;
  const { data: scoreSaberLeaderboards = [] } = useQuery({
    queryKey: ['scoresaber', 'leaderboards', mapHash],
    queryFn:
      mapHash === undefined || !isViewerSourceEnabled('scoresaber')
        ? skipToken
        : async ({ signal }): Promise<ScoreSaberLeaderboard[]> => {
            const result = await fetchScoreSaberLeaderboards(mapHash, { signal });
            if (result.isErr()) throw result.error;
            return result.value;
          },
  });

  const { data: beatLeaderLeaderboards = [] } = useQuery({
    queryKey: ['beatleader', 'leaderboards', mapHash],
    queryFn:
      mapHash === undefined || !isViewerSourceEnabled('beatleader')
        ? skipToken
        : async ({ signal }): Promise<BeatLeaderLeaderboard[]> => {
            const result = await fetchBeatLeaderLeaderboards(mapHash, { signal });
            if (result.isErr()) throw result.error;
            return result.value;
          },
  });

  function loadLookup(lookup: MapLookup) {
    const requestId = beginSourceRequest();
    pendingSharedViewRef.current = null;
    sourceMutation.mutate({ requestId, command: { type: 'lookup', lookup } });
  }

  function loadSource(source: ViewerSource) {
    const requestId = beginSourceRequest();
    pendingSharedViewRef.current = null;
    sourceMutation.mutate({ requestId, command: { type: 'input', input: sourceInput, source } });
  }

  async function preloadScores(scoreIds: string[]) {
    const preloads = preloadsRef.current;
    preloadIdsRef.current = scoreIds;
    for (const scoreId of preloads.keys()) {
      if (!scoreIds.includes(scoreId)) preloads.delete(scoreId);
    }

    for (const scoreId of scoreIds) {
      if (preloadIdsRef.current !== scoreIds) return;
      const preload = preloads.get(scoreId) ?? requestPreload(scoreId);
      preloads.set(scoreId, preload);
      const results = await Promise.all([preload.metadata, preload.file, preload.map]);
      if (results.some((result) => result.isErr()) && preloads.get(scoreId) === preload) preloads.delete(scoreId);
    }
  }

  function requestPreload(scoreId: string): PreloadedScore {
    const metadata = fetchScoreSaberReplayMetadata(scoreId);
    return {
      metadata,
      file: fetchScoreSaberReplayFile(scoreId),
      map: metadata.then((result) => result.andThenAsync(({ hash }) => fetchBeatSaverHash(hash))),
    };
  }

  function loadScore(scoreId: string, pending: PendingSharedView) {
    const requestId = beginSourceRequest();
    setSourceInput(`scoresaber:${scoreId}`);
    sourceMutation.mutate({ requestId, command: { type: 'shared-score', scoreId, pending } });
  }

  useEffect(() => {
    const shared = sharedSource(search);
    if (shared === null) return;
    const requestId = beginSourceRequest();
    const sharedSettings = search.settings;
    if (sharedSettings !== undefined)
      setSettings((current) => applySharedViewerSettings(current, decodeSharedSettings(sharedSettings)));
    setSourceInput(shared.input);
    sourceMutation.mutate({ requestId, command: shared.command });
  }, []);

  return {
    loadLookup,
    loadScore,
    preloadScores,
    loadSource,
    resolveReplayMap: fetchBeatSaverHash,
    scoreSaberLeaderboards,
    beatLeaderLeaderboards,
    sourceInput,
    sourceDownload,
    sourceLoading: sourceMutation.isPending && mapIdentity === null,
    setSourceInput,
  };
}
