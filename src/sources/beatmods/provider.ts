import { queryOptions } from '@tanstack/react-query';
import { z } from 'zod';

import { requestJson } from '../http';

const catalogueSchema = z.array(
  z.object({ id: z.int().positive(), name: z.string(), creator: z.string(), icon: z.url().nullable() }),
);

export type ModelSaberAsset = z.infer<typeof catalogueSchema>[number];

function searchable(text: string) {
  return text
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, '');
}

export const modelSaberCatalogueQueryOptions = queryOptions({
  queryKey: ['beatmods', 'sabers'],
  queryFn: async ({ signal }) => {
    const result = await requestJson('/api/modelsaber', catalogueSchema, {
      source: 'beatmods',
      label: 'ModelSaber',
      operation: 'list-sabers',
      signal,
    });
    if (result.isErr()) throw result.error;
    return result.value.map((asset) => ({ ...asset, text: searchable(`${asset.name} ${asset.creator}`) }));
  },
  staleTime: 60 * 60 * 1000,
  retry: false,
});

export function filterModelSaber<T extends { text: string }>(assets: T[], query: string) {
  const words = query.split(/\s+/).map(searchable);
  return assets.filter(({ text }) => words.every((word) => text.includes(word)));
}
