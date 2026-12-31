import { useEffect, useEffectEvent, useRef, useState, type RefObject } from 'react';

import { useNavigate, useSearch } from '@tanstack/react-router';
import * as z from 'zod/mini';

import { unlockSharedAudio } from '../../core/clock/song-clock';
import type { useSongTransport } from './use-song-transport';
import type { useViewerSources } from './use-viewer-sources';
import type { ViewerSearch } from './viewer-search';

const timeSchema = z.number().check(z.nonnegative());
const idSchema = z.string().check(z.regex(/^\d+$/));
const embedRequestSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('chroviewer:seek'), time: timeSchema }),
  z.object({ type: z.literal('chroviewer:play') }),
  z.object({ type: z.literal('chroviewer:pause') }),
  z.object({ type: z.literal('chroviewer:controls'), visible: z.boolean() }),
  z.object({ type: z.literal('chroviewer:chat'), open: z.boolean() }),
  z.object({ type: z.literal('chroviewer:mute'), muted: z.boolean() }),
  z.object({ type: z.literal('chroviewer:rate'), rate: z.number().check(z.gte(0.1), z.lte(4)) }),
  z.object({
    type: z.literal('chroviewer:preload'),
    scoreIds: z.array(idSchema).check(z.maxLength(2)),
  }),
  z.object({ type: z.literal('chroviewer:spectate'), playerId: idSchema }),
  z.object({
    type: z.literal('chroviewer:load'),
    scoreId: idSchema,
    time: z.optional(timeSchema),
  }),
]);

interface EmbedDifficulty {
  label: string;
  rank: number;
}

type EmbedEvent =
  | { type: 'chroviewer:ended' }
  | { type: 'chroviewer:failed' }
  | { type: 'chroviewer:stage'; width: number; height: number; chatOpen: boolean }
  | { type: 'chroviewer:scroll'; deltaY: number }
  | { type: 'chroviewer:controls'; visible: boolean; open: boolean }
  | { type: 'chroviewer:watching'; playerId: string; difficulty: EmbedDifficulty }
  | { type: 'chroviewer:state'; playing: boolean; locked: boolean }
  | { type: 'chroviewer:time'; time: number; scoreId: string | undefined };

function notifyParent(event: EmbedEvent) {
  if (window.parent !== window) window.parent.postMessage(event, '*');
}

export function scrollParent(deltaY: number) {
  notifyParent({ type: 'chroviewer:scroll', deltaY });
}

interface EmbedPlaybackOptions {
  transport: ReturnType<typeof useSongTransport>;
  failed: boolean;
  watchingLive: boolean;
  difficulty: EmbedDifficulty;
  stageRef: RefObject<HTMLDivElement | null>;
  chatOpen: boolean;
  controlsVisible: boolean;
  controlsOpen: boolean;
  onChatOpenChange: (open: boolean) => void;
  onControlsVisibleChange: (visible: boolean) => void;
  loadScore: ReturnType<typeof useViewerSources>['loadScore'];
  preloadScores: ReturnType<typeof useViewerSources>['preloadScores'];
  onMutedChange: (muted: boolean) => void;
  unlockAudio: () => Promise<boolean>;
}

export function useEmbedPlayback({
  transport,
  failed,
  watchingLive,
  difficulty,
  stageRef,
  chatOpen,
  controlsVisible,
  controlsOpen,
  onChatOpenChange,
  onControlsVisibleChange,
  loadScore,
  preloadScores,
  onMutedChange,
  unlockAudio,
}: EmbedPlaybackOptions) {
  const navigate = useNavigate({ from: '/' });
  const search = useSearch({ from: '/' });
  const { duration, ended, playing, time } = transport;
  const requestedScoreIdRef = useRef(search.scoreId);
  const wasPlayingRef = useRef(false);
  const [soundLocked, setSoundLocked] = useState(true);

  function replaceSource(source: Pick<ViewerSearch, 'playerId' | 'scoreId' | 'time' | 'autoplay'>) {
    void navigate({
      to: '/',
      search: ({ feed, header, settings }) => ({ feed, header, settings, ...source }),
      replace: true,
    });
  }

  function unlockSound() {
    onMutedChange(false);
    void unlockAudio();
    void unlockSharedAudio().then((unlocked) => {
      if (unlocked) setSoundLocked(false);
    });
  }

  const handleClick = useEffectEvent(unlockSound);

  useEffect(() => {
    if (search.feed !== true || !soundLocked) return;
    window.addEventListener('click', handleClick, true);
    return () => {
      window.removeEventListener('click', handleClick, true);
    };
  }, [search.feed, soundLocked]);

  useEffect(() => {
    const finished = ended && wasPlayingRef.current;
    wasPlayingRef.current = playing;
    if (finished) notifyParent({ type: 'chroviewer:ended' });
  }, [ended, playing]);

  useEffect(() => {
    notifyParent({ type: 'chroviewer:state', playing, locked: soundLocked });
  }, [playing, soundLocked]);

  useEffect(() => {
    const stage = stageRef.current;
    if (stage === null) return;
    const observer = new ResizeObserver(() => {
      notifyParent({ type: 'chroviewer:stage', width: stage.clientWidth, height: stage.clientHeight, chatOpen });
    });
    observer.observe(stage);
    return () => {
      observer.disconnect();
    };
  }, [chatOpen, stageRef]);

  useEffect(() => {
    notifyParent({ type: 'chroviewer:controls', visible: controlsVisible, open: controlsOpen });
  }, [controlsVisible, controlsOpen]);

  useEffect(() => {
    function handleKey(event: KeyboardEvent) {
      if (event.target !== document.body) return;
      if (event.key === 'ArrowDown') scrollParent(1);
      else if (event.key === 'ArrowUp') scrollParent(-1);
    }

    window.addEventListener('keydown', handleKey);
    return () => {
      window.removeEventListener('keydown', handleKey);
    };
  }, []);

  const reportWatching = useEffectEvent(() => {
    if (search.playerId !== undefined)
      notifyParent({ type: 'chroviewer:watching', playerId: search.playerId, difficulty });
  });

  useEffect(() => {
    if (watchingLive) reportWatching();
  }, [watchingLive]);

  useEffect(() => {
    if (failed) notifyParent({ type: 'chroviewer:failed' });
  }, [failed]);

  useEffect(() => {
    if (duration === 0) return;
    const scoreId = requestedScoreIdRef.current;
    let reported = -1;

    function report() {
      const seconds = Math.floor(time.get());
      if (seconds === reported) return;
      reported = seconds;
      notifyParent({ type: 'chroviewer:time', time: seconds, scoreId });
    }

    report();
    return time.subscribe(report);
  }, [duration, time]);

  const handleMessage = useEffectEvent((event: MessageEvent) => {
    if (window.parent === window || event.source !== window.parent) return;
    const request = embedRequestSchema.safeParse(event.data);
    if (!request.success) return;

    switch (request.data.type) {
      case 'chroviewer:seek':
        transport.seek(request.data.time);
        transport.play({ autoplay: true });
        return;
      case 'chroviewer:play':
        transport.play({ autoplay: true });
        return;
      case 'chroviewer:pause':
        transport.pause();
        return;
      case 'chroviewer:rate':
        transport.setPlaybackRate(request.data.rate);
        return;
      case 'chroviewer:preload':
        void preloadScores(request.data.scoreIds);
        return;
      case 'chroviewer:controls':
        onControlsVisibleChange(request.data.visible);
        return;
      case 'chroviewer:chat':
        onChatOpenChange(request.data.open);
        return;
      case 'chroviewer:mute':
        if (request.data.muted) onMutedChange(true);
        else unlockSound();
        return;
      case 'chroviewer:spectate':
        replaceSource({ playerId: request.data.playerId });
        return;
      case 'chroviewer:load': {
        const { scoreId, time: startTime } = request.data;
        requestedScoreIdRef.current = scoreId;
        replaceSource({ scoreId, time: startTime, autoplay: true });
        loadScore(scoreId, { time: startTime, autoplay: true });
      }
    }
  });

  useEffect(() => {
    window.addEventListener('message', handleMessage);
    return () => {
      window.removeEventListener('message', handleMessage);
    };
  }, []);

  return { soundLocked };
}
