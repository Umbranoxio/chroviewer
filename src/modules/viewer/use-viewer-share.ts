import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react';

import { useRouter } from '@tanstack/react-router';
import { Result } from 'better-result';
import { useTranslations } from 'use-intl';

import { difficultyRank, type InfoDifficulty } from '../../core/beatmap/info';
import { isForcedLightshowMode, type LightshowMode } from '../../core/lighting/basic-light';
import { settingsForShareCategories, type ShareSettingsCategory } from '../../core/share-link';
import type { ViewerSettings } from '../../core/viewer-settings';
import type { LiveTarget } from '../live/live-types';
import type { TransportTime } from './use-song-transport';
import { viewerSearchForShare, type ViewerShareSource } from './viewer-search';
import { quantizedBeatAt } from './viewer-timeline';
import type { MapIdentity, ViewerSourceLink } from './viewer-types';

interface UseViewerShareOptions {
  beatStep: number;
  lightshowMode: LightshowMode;
  liveTarget?: LiveTarget;
  mapIdentity: MapIdentity | null;
  scoreId: string | null;
  scoreIdBL: string | null;
  selectedDifficulty?: InfoDifficulty;
  settings: ViewerSettings;
  songBpm: number;
  sourceLink: ViewerSourceLink | null;
  setError: Dispatch<SetStateAction<string>>;
  time: TransportTime;
}

export function useViewerShare({
  beatStep,
  lightshowMode,
  liveTarget,
  mapIdentity,
  scoreId,
  scoreIdBL,
  selectedDifficulty,
  settings,
  songBpm,
  sourceLink,
  setError,
  time,
}: UseViewerShareOptions) {
  const router = useRouter();
  const t = useTranslations('viewer');
  const [categories, setCategories] = useState<ShareSettingsCategory[]>([]);
  const [includeTimecode, setIncludeTimecode] = useState(true);
  const [timelineCopied, setTimelineCopied] = useState<'time' | 'beat' | null>(null);
  const timelineCopyTimeoutRef = useRef(0);
  const selectedRank = selectedDifficulty === undefined ? -1 : difficultyRank(selectedDifficulty.difficulty);
  const mapSelection =
    selectedDifficulty === undefined || selectedRank === -1
      ? {}
      : { difficulty: selectedRank, characteristic: selectedDifficulty.characteristic };

  useEffect(
    () => () => {
      window.clearTimeout(timelineCopyTimeoutRef.current);
    },
    [],
  );

  const source: ViewerShareSource | null =
    liveTarget !== undefined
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
        settingsForShareCategories(settings, selectedCategories),
        isForcedLightshowMode(lightshowMode) ? lightshowMode : undefined,
      ),
    });
    return new URL(location.href, window.location.origin).href;
  }

  async function copyShareLink(url: string) {
    const result = await Result.tryPromise(() => navigator.clipboard.writeText(url));
    if (result.isOk()) return true;
    setError(t('errors.copyShareLink'));
    return false;
  }

  async function copyTimelineShareLink(target: 'time' | 'beat') {
    const url = shareUrlFor([], true, time.get());
    if (url === null || !(await copyShareLink(url))) {
      setTimelineCopied(null);
      return;
    }
    window.clearTimeout(timelineCopyTimeoutRef.current);
    setTimelineCopied(target);
    timelineCopyTimeoutRef.current = window.setTimeout(() => {
      setTimelineCopied(null);
    }, 1500);
  }

  return {
    copyShareLink,
    copyTimelineShareLink,
    includeTimecode,
    setIncludeTimecode,
    setShareCategories: setCategories,
    shareCategories: categories,
    shareUrlAt: (seconds: number) => shareUrlFor(categories, includeTimecode, seconds),
    timelineCopied,
    timelineShareEnabled: source !== null && source.type !== 'live',
  };
}
