import { Result } from 'better-result';
import { z } from 'zod';

import type { ModelSaberAsset } from '../sources/beatmods/provider';
import { requestJson } from '../sources/http';
import type { SourceError } from '../sources/source-error';
import { TtlLruCache } from './preview-cache.server';

const origin = 'https://beatmods.com';
const pageSize = 100;

const fileUrl = z.url().refine((value) => new URL(value).origin === origin);
const assetsSchema = z.object({
  assets: z.array(
    z
      .object({
        id: z.int().positive(),
        name: z.string(),
        uploader: z.object({ displayName: z.string() }).nullable(),
        iconUrls: z.array(fileUrl),
      })
      .transform(({ id, name, uploader, iconUrls }) => ({
        id,
        name,
        creator: uploader?.displayName ?? '',
        icon: iconUrls[0] ?? null,
      })),
  ),
  total: z.int().nonnegative(),
});

const cache = new TtlLruCache<ModelSaberAsset[], SourceError>(1, 60 * 60 * 1000);

function requestPage(page: number) {
  const url = new URL('/api/v3/assets', origin);
  url.search = new URLSearchParams({ type: 'saber_saber', page: String(page), limit: String(pageSize) }).toString();
  return requestJson(url.href, assetsSchema, {
    source: 'beatmods',
    label: 'ModelSaber',
    operation: 'list-sabers',
    signal: AbortSignal.timeout(30_000),
  });
}

export function modelSaberCatalogue() {
  return cache.getOrLoad('sabers', () =>
    Result.gen(async function* () {
      const first = yield* Result.await(requestPage(1));
      const pages = Array.from({ length: Math.ceil(first.total / pageSize) - 1 }, (_, index) => requestPage(index + 2));
      const assets = new Map(first.assets.map((asset) => [asset.id, asset]));
      for (const page of await Promise.all(pages)) {
        for (const asset of (yield* page).assets) assets.set(asset.id, asset);
      }
      return Result.ok([...assets.values()]);
    }),
  );
}
