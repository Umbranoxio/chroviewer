import { isBeatLeaderReplay, parseBeatLeaderReplay } from '../../replay/parse-beatleader';
import { parseLegacyScoreSaberPayload, parseScoreSaberPayload } from '../../replay/parse-scoresaber';
import type { DifficultyExtras } from '../parse';
import type { WorkerOperation, WorkerOperations, WorkerRequest, WorkerResponse, WorkerSuccess } from './protocol';

export interface BeatmapParserWorker {
  onmessage: ((event: MessageEvent<WorkerResponse>) => void) | null;
  onerror: ((event: ErrorEvent) => void) | null;
  onmessageerror: ((event: MessageEvent) => void) | null;
  postMessage(message: WorkerRequest, transfer?: Transferable[]): void;
  terminate(): void;
}

export class BeatmapParser {
  private readonly worker: BeatmapParserWorker;
  private readonly pending = new Map<number, PromiseWithResolvers<WorkerSuccess>>();
  private nextId = 0;
  private closed?: Error;

  constructor(worker?: BeatmapParserWorker) {
    this.worker = worker ?? new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
    this.worker.onmessage = ({ data }) => {
      const pending = this.pending.get(data.id);
      if (pending === undefined) return;
      if (data.ok) pending.resolve(data);
      else pending.reject(new Error(data.error));
    };
    this.worker.onerror = (event) => {
      this.close(new Error(event.message || 'beatmap parser worker failed'));
    };
    this.worker.onmessageerror = () => {
      this.close(new Error('beatmap parser worker returned an unreadable response'));
    };
  }

  parseInfo(text: string) {
    return this.request({ id: this.nextId++, kind: 'info', text });
  }

  parseDifficulty(text: string, songBpm: number, extras: DifficultyExtras = {}) {
    return this.request({ ...extras, id: this.nextId++, kind: 'difficulty', text, songBpm });
  }

  async parseReplay(data: ArrayBuffer) {
    if (this.closed) throw this.closed;
    const bytes = new Uint8Array(data);
    if (isBeatLeaderReplay(bytes)) return parseBeatLeaderReplay(bytes);
    const { legacy, payload } = await this.request({ id: this.nextId++, kind: 'replay', data }, [data]);
    return legacy ? parseLegacyScoreSaberPayload(payload) : parseScoreSaberPayload(payload);
  }

  dispose() {
    this.close(new Error('beatmap parser disposed'));
    this.worker.terminate();
  }

  private async request<Kind extends WorkerOperation>(
    message: WorkerRequest & { kind: Kind },
    transfer?: Transferable[],
  ): Promise<WorkerOperations[Kind]['response']> {
    if (this.closed) throw this.closed;
    const pending = Promise.withResolvers<WorkerSuccess>();
    this.pending.set(message.id, pending);
    try {
      this.worker.postMessage(message, transfer);
      const response = await pending.promise;
      if (response.kind !== message.kind) {
        throw new Error(`mismatched worker response: expected ${message.kind}, received ${response.kind}`);
      }
      return response.result;
    } finally {
      this.pending.delete(message.id);
    }
  }

  private close(error: Error) {
    if (this.closed) return;
    this.closed = error;
    this.worker.onmessage = null;
    this.worker.onerror = null;
    this.worker.onmessageerror = null;
    for (const request of this.pending.values()) request.reject(error);
    this.pending.clear();
  }
}
