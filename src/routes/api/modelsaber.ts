import { createFileRoute } from '@tanstack/react-router';

import { modelSaberCatalogue } from '../../server/modelsaber-catalogue.server';

export const Route = createFileRoute('/api/modelsaber')({
  server: {
    handlers: {
      GET: async () => {
        const result = await modelSaberCatalogue();
        return result.isOk()
          ? Response.json(result.value, {
              headers: { 'cache-control': 'public, max-age=600, s-maxage=3600, stale-while-revalidate=86400' },
            })
          : new Response(result.error.message, { status: 502, headers: { 'cache-control': 'no-store' } });
      },
    },
  },
});
