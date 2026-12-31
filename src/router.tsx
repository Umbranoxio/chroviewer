import type { QueryClient } from '@tanstack/react-query';
import { createRouter, defaultParseSearch } from '@tanstack/react-router';
import { AlertCircle, LoaderCircle } from 'lucide-react';
import { z } from 'zod';

import { createQueryClient } from './app/query-client';
import { routeTree } from './routeTree.gen';

type RouterSearchValue =
  | string
  | number
  | boolean
  | null
  | undefined
  | RouterSearchValue[]
  | { readonly [key: string]: RouterSearchValue };

export interface RouterContext {
  queryClient: QueryClient;
}

export function getRouter() {
  const queryClient = createQueryClient();

  return createRouter({
    routeTree,
    context: { queryClient },
    defaultErrorComponent: ErrorFallback,
    defaultOnCatch: (error) => {
      console.error(error);
    },
    defaultPendingComponent: PendingFallback,
    defaultPreload: 'intent',
    defaultPreloadDelay: 30,
    defaultViewTransition: false,
    scrollRestoration: true,
    parseSearch: parseUrlSearch,
    stringifySearch: stringifyUrlSearch,
  });
}

const searchKeyAliases = new Map(
  Object.entries({
    map: 'map',
    replayurl: 'replayUrl',
    scoreid: 'scoreId',
    ssscoreid: 'scoreId',
    difficulty: 'difficulty',
    characteristic: 'characteristic',
    beat: 'beat',
    time: 'time',
    speed: 'speed',
    loop: 'loop',
    mark: 'mark',
    slice: 'slice',
    embed: 'embed',
    feed: 'feed',
    header: 'header',
    zoom: 'zoom',
    autoplay: 'autoplay',
    lightshow: 'lightshow',
    settings: 'settings',
    party: 'party',
    playerid: 'playerId',
    tournamentid: 'tournamentId',
    roomid: 'roomId',
    matchid: 'matchId',
    watcherplayerid: 'watcherPlayerId',
    authtoken: 'authToken',
  }),
);

// Preserve string identifiers (e.g. 64-bit Steam IDs) as exact strings rather
// than letting TanStack Router's JSON parser coerce them into lossy numbers.
const stringSearchKeys = new Set([
  'party',
  'map',
  'replayUrl',
  'scoreId',
  'characteristic',
  'playerId',
  'tournamentId',
  'roomId',
  'matchId',
  'watcherPlayerId',
  'authToken',
]);

export function parseUrlSearch(search: string) {
  const raw = z.record(z.string(), z.json()).parse(defaultParseSearch(search));
  const parsed: Record<string, RouterSearchValue> = {};
  for (const [key, value] of Object.entries(raw)) {
    const canonical = searchKeyAliases.get(key.toLowerCase());
    if (canonical === undefined) {
      parsed[key] = value;
      continue;
    }
    const direct = key.toLowerCase() === canonical.toLowerCase();
    if (parsed[canonical] === undefined || direct) parsed[canonical] = value;
  }
  const seenStringKeys = new Set<string>();
  for (const [key, value] of new URLSearchParams(search)) {
    const canonical = searchKeyAliases.get(key.toLowerCase());
    if (canonical === undefined || !stringSearchKeys.has(canonical)) continue;
    const direct = key.toLowerCase() === canonical.toLowerCase();
    if (!seenStringKeys.has(canonical) || direct) {
      parsed[canonical] = value;
      seenStringKeys.add(canonical);
    }
  }
  return parsed;
}

function stringifyUrlSearch(search: Record<string, RouterSearchValue>) {
  const searchParams = new URLSearchParams();
  for (const [key, value] of Object.entries(search)) appendSearchValue(searchParams, key, value);
  const next = searchParams.toString();
  return next === '' ? '' : `?${next}`;
}

function appendSearchValue(searchParams: URLSearchParams, key: string, value: RouterSearchValue) {
  if (value === null || value === undefined || value === '') return;
  if (Array.isArray(value)) {
    for (const item of value) appendSearchValue(searchParams, key, item);
    return;
  }
  searchParams.append(key, value instanceof Object ? JSON.stringify(value) : String(value));
}

function PendingFallback() {
  return (
    <main className="flex h-dvh items-center justify-center bg-black text-white">
      <LoaderCircle className="size-11 animate-spin" strokeWidth={1.75} aria-label="Loading" />
    </main>
  );
}

function ErrorFallback({ error }: { error: unknown }) {
  return (
    <main className="flex h-dvh flex-col items-center justify-center gap-4 bg-black text-white">
      <AlertCircle className="size-11" strokeWidth={1.75} />
      <span className="text-lg font-semibold tracking-wide">Something went wrong</span>
      {error instanceof Error && error.message !== '' && (
        <span className="max-w-[min(34rem,calc(100vw-1.5rem))] text-sm text-white/60">{error.message}</span>
      )}
      <button
        className="rounded-full border border-white/20 px-4 py-2 text-sm hover:bg-white/10"
        type="button"
        onClick={() => {
          window.location.reload();
        }}
      >
        Reload
      </button>
    </main>
  );
}

declare module '@tanstack/react-router' {
  interface Register {
    router: ReturnType<typeof getRouter>;
  }
}
