import { useState } from 'react';

import { useRouter } from '@tanstack/react-router';

import type { InfoDifficulty } from '../../core/beatmap/info';
import { isForcedLightshowMode, type LightshowMode } from '../../core/lighting/basic-light';
import { settingsForShareCategories, type ShareSettingsCategory } from '../../core/share-link';
import type { ViewerSettings } from '../../core/viewer-settings';
import { isBeatSaverKey } from '../../sources/beatsaver/map-key';
import type { LiveTarget } from '../live/live-types';
import { useClipboardCopy } from './use-clipboard-copy';
import type { TransportTime } from './use-song-transport';
import { difficultySearch, viewerSearchForShare, type ViewerShareSource } from './viewer-search';
import { quantizedBeatAt } from './viewer-timeline';
import type { MapIdentity, ViewerSourceLink } from './viewer-types';

interface UseViewerShareOptions {
  beatStep: number;
  lightshowMode: LightshowMode;
  liveTarget?: LiveTarget;
  mapIdentity: MapIdentity | null;
  partyPlayerId?: string;
  playbackRate: number;
  scoreId: string | null;
  scoreIdBL: string | null;
  selectedDifficulty?: InfoDifficulty;
  settings: ViewerSettings;
  songBpm: number;
  sourceLink: ViewerSourceLink | null;
  onCopyError: () => void;
  time: TransportTime;
}

export function useViewerShare({
  beatStep,
  lightshowMode,
  liveTarget,
  mapIdentity,
  partyPlayerId,
  playbackRate,
  scoreId,
  scoreIdBL,
  selectedDifficulty,
  settings,
  songBpm,
  sourceLink,
  onCopyError,
  time,
}: UseViewerShareOptions) {
  const router = useRouter();
  const timeline = useClipboardCopy(onCopyError);
  const [categories, setCategories] = useState<ShareSettingsCategory[]>([]);
  const [includeTimecode, setIncludeTimecode] = useState(true);
  const [includeSpeed, setIncludeSpeed] = useState(true);
  const mapSelection = selectedDifficulty === undefined ? undefined : difficultySearch(selectedDifficulty);
  const source: ViewerShareSource | null =
    partyPlayerId !== undefined
      ? { type: 'party', playerId: partyPlayerId }
      : liveTarget !== undefined
        ? {
            type: 'live',
            playerId: liveTarget.playerId,
            tournamentId: liveTarget.tournamentId,
            roomId: liveTarget.roomId,
            matchId: liveTarget.matchId,
          }
        : scoreId !== null
          ? { type: 'score', scoreId }
          : scoreIdBL !== null
            ? { type: 'score-bl', scoreId: scoreIdBL }
            : sourceLink?.type === 'map'
              ? { type: 'map', mapKey: sourceLink.url, ...mapSelection }
              : sourceLink?.type === 'replay'
                ? { type: 'replay', replayUrl: sourceLink.url }
                : mapIdentity !== null
                  ? { type: 'map', mapKey: mapIdentity.key, ...mapSelection }
                  : null;

  function shareUrlFor(selectedCategories: readonly ShareSettingsCategory[], includeBeat: boolean, seconds: number) {
    if (source === null) return null;
    const location = router.buildLocation({
      to: '/',
      search: viewerSearchForShare(
        source,
        includeBeat ? quantizedBeatAt(seconds, songBpm, beatStep) : undefined,
        includeSpeed && playbackRate !== 1 ? playbackRate : undefined,
        settingsForShareCategories(settings, selectedCategories),
        isForcedLightshowMode(lightshowMode) ? lightshowMode : undefined,
      ),
    });
    return new URL(location.href, window.location.origin).href;
  }

  const supportsTime = source !== null && source.type !== 'live' && source.type !== 'party';

  return {
    categories,
    copyTimeline: () => {
      const url = shareUrlFor([], true, time.get());
      if (url !== null) void timeline.copy(url);
    },
    includeSpeed,
    includeTimecode,
    playbackRate,
    previewUrl: source === null ? null : previewUrlFor(source),
    setCategories,
    setIncludeSpeed,
    setIncludeTimecode,
    supportsSettings: source !== null && source.type !== 'party',
    supportsTime,
    timelineCopied: timeline.copied,
    urlAt: (seconds: number) => shareUrlFor(categories, includeTimecode, seconds),
  };
}

export type ViewerShare = ReturnType<typeof useViewerShare>;

function previewUrlFor(source: ViewerShareSource) {
  switch (source.type) {
    case 'score':
      return `/api/preview/replay?scoreId=${source.scoreId}`;
    case 'party':
      return `/api/preview/party?playerId=${source.playerId}`;
    case 'map':
      return isBeatSaverKey(source.mapKey) ? `/api/preview/map?mapKey=${source.mapKey}` : null;
    default:
      return null;
  }
}
