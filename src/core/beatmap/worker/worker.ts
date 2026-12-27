import { Result } from 'better-result';

import { decompressScoreSaberReplay } from '../../replay/parse-scoresaber';
import { parseInfo } from '../info';
import { parseDifficulty } from '../parse';
import type { WorkerRequest, WorkerResponse, WorkerSuccess } from './protocol';

self.addEventListener('message', ({ data }: MessageEvent<WorkerRequest>) => {
  void handle(data);
});

async function handle(request: WorkerRequest) {
  const result = await Result.tryPromise({
    try: () => execute(request),
    catch: (cause) => (cause instanceof Error ? cause.message : String(cause)),
  });
  const response: WorkerResponse = result.isOk() ? result.value : { id: request.id, ok: false, error: result.error };
  const transfer = response.ok && response.kind === 'replay' ? [response.result.payload.buffer] : [];
  self.postMessage(response, { transfer });
}

async function execute(request: WorkerRequest): Promise<WorkerSuccess> {
  if (request.kind === 'info') {
    return { id: request.id, ok: true, kind: request.kind, result: parseInfo(request.text) };
  }
  if (request.kind === 'replay') {
    return {
      id: request.id,
      ok: true,
      kind: request.kind,
      result: await decompressScoreSaberReplay(new Uint8Array(request.data)),
    };
  }
  return {
    id: request.id,
    ok: true,
    kind: request.kind,
    result: parseDifficulty(request.text, request.songBpm, request),
  };
}
