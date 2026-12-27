import { Result } from 'better-result';
import { unzipRaw } from 'unzipit';

import { SourceError, sourceError } from './source-error';
import type { MapSourceFile, SourceResult } from './source-types';

const maxDeflateRatio = 1032;

export async function extractMapArchive(data: Uint8Array): Promise<SourceResult<MapSourceFile[]>> {
  const archive = await Result.tryPromise({
    try: () => unzipRaw(data),
    catch: (cause) =>
      sourceError(cause, {
        message: `invalid map archive: ${cause instanceof Error ? cause.message : 'unknown ZIP error'}`,
        source: 'archive',
        operation: 'extract-map-archive',
      }),
  });
  if (archive.isErr()) return archive;
  const files: MapSourceFile[] = [];
  const names = new Set<string>();
  for (const entry of archive.value.entries) {
    const path = entry.name.replaceAll('\\', '/');
    const name = path.slice(path.lastIndexOf('/') + 1);
    if (name === '' || path.includes('__MACOSX/') || name.startsWith('.')) continue;
    const key = name.toLowerCase();
    const duplicate = names.has(key);
    if (duplicate || entry.size > entry.compressedSize * maxDeflateRatio) {
      return Result.err(
        new SourceError({
          message: duplicate ? `map archive contains duplicate file ${name}` : `invalid ZIP size for ${name}`,
          source: 'archive',
          operation: 'validate-map-archive',
        }),
      );
    }
    names.add(key);
    files.push({ name, text: () => entry.text(), arrayBuffer: () => entry.arrayBuffer() });
  }
  return Result.ok(files);
}
