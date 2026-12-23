import { queryOptions, skipToken } from '@tanstack/react-query';
import { Result } from 'better-result';
import { z } from 'zod';

import { env } from '../../env';
import { convertedSaberSchema } from '../../renderer/custom-sabers/schema';
import { requestJson } from '../http';
import { SourceError } from '../source-error';

const conversionPollMs = 3000;
const maxModelRetries = 60;

const maxLocalSabers = 20;
const localSabersStorageKey = 'chroviewer.sabers';

const saberStatusSchema = z.object({
  saberId: z.uuid(),
  state: z.enum(['QUEUED', 'CONVERTING', 'READY', 'FAILED']),
});
const saberSchema = saberStatusSchema.extend({ name: z.string() });
const accountSabersSchema = z.object({ sabers: z.array(saberSchema) });
const localSabersSchema = z.array(z.object({ saberId: z.uuid(), name: z.string() }));
const problemSchema = z.object({ message: z.string() });

export type LibrarySaber = z.infer<typeof saberSchema> & { local: boolean };

function readLocalSabers() {
  return Result.try(() =>
    localSabersSchema.parse(JSON.parse(localStorage.getItem(localSabersStorageKey) ?? '[]')),
  ).unwrapOr([]);
}

function saveLocalSabers(sabers: z.infer<typeof localSabersSchema>) {
  localStorage.setItem(
    localSabersStorageKey,
    JSON.stringify(sabers.slice(0, maxLocalSabers).map(({ saberId, name }) => ({ saberId, name }))),
  );
}

function forgetLocalSaber(saberId: string) {
  saveLocalSabers(readLocalSabers().filter((saber) => saber.saberId !== saberId));
}

async function requestSabers(path: string, init: RequestInit, acceptedStatus?: number) {
  const result = await Result.tryPromise({
    try: () => fetch(`${env.VITE_SCORESABER_API_URL}/api/v2/sabers${path}`, { credentials: 'include', ...init }),
    catch: (cause) =>
      new SourceError({
        message: 'ScoreSaber could not be reached',
        source: 'scoresaber',
        operation: 'request-sabers',
        cause,
      }),
  });
  if (result.isErr()) throw result.error;
  const response = result.value;
  if (response.ok || response.status === acceptedStatus) return response;
  const problem = await Result.tryPromise(async () => problemSchema.parse(await response.json()));
  throw new SourceError({
    message: problem.isOk() ? problem.value.message : `ScoreSaber request failed (${String(response.status)})`,
    source: 'scoresaber',
    operation: 'request-sabers',
    status: response.status,
  });
}

async function requestSaberStatus(saberId: string, signal: AbortSignal) {
  const response = await requestSabers(`/${saberId}`, { signal }, 404);
  return response.ok ? saberStatusSchema.parse(await response.json()) : null;
}

export const saberLibraryQueryOptions = queryOptions({
  queryKey: ['scoresaber', 'sabers'],
  queryFn: async ({ signal }) => {
    const response = await requestSabers('', { signal }, 401);
    const account = response.ok ? accountSabersSchema.parse(await response.json()).sabers : null;
    const owned = new Set(account?.map(({ saberId }) => saberId));
    const local = await Promise.all(
      readLocalSabers()
        .filter(({ saberId }) => !owned.has(saberId))
        .map(async (saber) => ({ ...saber, status: await requestSaberStatus(saber.saberId, signal) })),
    );
    const sabers: LibrarySaber[] = account?.map((saber) => ({ ...saber, local: false })) ?? [];
    for (const { saberId, name, status } of local) {
      if (status === null) forgetLocalSaber(saberId);
      else sabers.push({ ...status, name, local: true });
    }
    return { signedIn: account !== null, sabers };
  },
  refetchOnWindowFocus: 'always',
  refetchInterval: ({ state }) =>
    state.data?.sabers.some((saber) => saber.state === 'QUEUED' || saber.state === 'CONVERTING') === true
      ? conversionPollMs
      : false,
});

async function readAddedSaber(response: Response, signedIn: boolean) {
  const saber = saberSchema.parse(await response.json());
  if (!signedIn) {
    saveLocalSabers([saber, ...readLocalSabers().filter(({ saberId }) => saberId !== saber.saberId)]);
  }
  return saber;
}

export async function uploadSaber(file: File, signedIn: boolean) {
  const body = new FormData();
  body.set('name', file.name.replace(/\.saber$/i, '').slice(0, 128));
  body.set('saber', file);
  return readAddedSaber(await requestSabers('', { method: 'POST', body }), signedIn);
}

export async function addModelSaber(assetId: number, signedIn: boolean) {
  return readAddedSaber(await requestSabers(`/modelsaber/${String(assetId)}`, { method: 'POST' }), signedIn);
}

export async function removeSaber({ saberId, local }: LibrarySaber) {
  if (!local) await requestSabers(`/${saberId}`, { method: 'DELETE' });
  forgetLocalSaber(saberId);
}

export function saberModelQueryOptions(saberId: string | null) {
  return queryOptions({
    queryKey: ['scoresaber', 'saber-model', saberId],
    queryFn:
      saberId === null
        ? skipToken
        : async ({ signal }) => {
            const model = await requestJson(
              `${env.VITE_SCORESABER_API_URL}/api/v2/sabers/${saberId}/model?version=5`,
              convertedSaberSchema,
              { source: 'scoresaber', label: 'Custom saber', operation: 'load-saber', signal },
            );
            if (model.isOk()) return model.value;
            if (model.error.status !== 404) throw model.error;
            const status = await requestSaberStatus(saberId, signal);
            if (status !== null && status.state !== 'FAILED') throw model.error;
            throw new SourceError({
              message: 'This saber could not be converted',
              source: 'scoresaber',
              operation: 'load-saber',
            });
          },
    retry: (failures, error) => SourceError.is(error) && error.status === 404 && failures < maxModelRetries,
    retryDelay: conversionPollMs,
    staleTime: Number.POSITIVE_INFINITY,
    structuralSharing: false,
  });
}
