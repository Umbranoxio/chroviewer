import { Result } from 'better-result';

import type { WorkerOperation, WorkerRequest, WorkerResponse, WorkerSuccess } from './protocol';

export interface ParseDifficultyOptions {
  lightshowText?: string;
  audioDataText?: string;
  bookmarkText?: string;
}

export interface BeatmapParserWorker {
  onmessage: ((event: MessageEvent<WorkerResponse>) => void) | null;
  onerror: ((event: ErrorEvent) => void) | null;
  onmessageerror: ((event: MessageEvent) => void) | null;
  postMessage(message: WorkerRequest, transfer?: Transferable[]): void;
  terminate(): void;
}

interface PendingRequest {
  kind: WorkerOperation;
  resolve: (response: WorkerSuccess) => void;
  reject: (error: Error) => void;
}

type ParserState = { kind: 'open'; pending: Map<number, PendingRequest> } | { kind: 'closed'; error: Error };

export class BeatmapParser {
  private readonly worker: BeatmapParserWorker;
  private nextId = 0;
  private state: ParserState = { kind: 'open', pending: new Map() };

  constructor(worker?: BeatmapParserWorker) {
    this.worker = worker ?? new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
    this.worker.onmessage = (event) => {
      if (this.state.kind !== 'open') return;
      const pending = this.state.pending.get(event.data.id);
      if (pending === undefined) return;
      this.state.pending.delete(event.data.id);
      if (!event.data.ok) {
        pending.reject(new Error(event.data.error));
      } else if (event.data.kind !== pending.kind) {
        pending.reject(new Error(`mismatched worker response: expected ${pending.kind}, received ${event.data.kind}`));
      } else {
        pending.resolve(event.data);
      }
    };
    this.worker.onerror = (event) => {
      this.close(new Error(event.message || 'beatmap parser worker failed'));
    };
    this.worker.onmessageerror = () => {
      this.close(new Error('beatmap parser worker returned an unreadable response'));
    };
  }

  async parseInfo(text: string) {
    const response = await this.request({ id: this.nextId++, kind: 'info', text });
    if (response.kind !== 'info') throw new Error('mismatched worker response');
    return response.result;
  }

  async parseDifficulty(text: string, songBpm: number, options: ParseDifficultyOptions = {}) {
    const response = await this.request({
      id: this.nextId++,
      kind: 'difficulty',
      text,
      songBpm,
      lightshowText: options.lightshowText,
      audioDataText: options.audioDataText,
      bookmarkText: options.bookmarkText,
    });
    if (response.kind !== 'difficulty') throw new Error('mismatched worker response');
    return response.result;
  }

  async parseReplay(data: ArrayBuffer) {
    const response = await this.request({ id: this.nextId++, kind: 'replay', data }, [data]);
    if (response.kind !== 'replay') throw new Error('mismatched worker response');
    return response.result;
  }

  dispose() {
    this.close(new Error('beatmap parser disposed'));
    this.worker.terminate();
  }

  private request(message: WorkerRequest, transfer: Transferable[] = []): Promise<WorkerSuccess> {
    if (this.state.kind === 'closed') return Promise.reject(this.state.error);
    const { pending } = this.state;
    return new Promise((resolve, reject) => {
      pending.set(message.id, { kind: message.kind, resolve, reject });
      const posted = Result.try(() => {
        this.worker.postMessage(message, transfer);
      });
      if (posted.isErr()) {
        pending.delete(message.id);
        reject(posted.error instanceof Error ? posted.error : new Error(String(posted.error)));
      }
    });
  }

  private close(error: Error) {
    if (this.state.kind === 'closed') return;
    const { pending } = this.state;
    this.state = { kind: 'closed', error };
    this.worker.onmessage = null;
    this.worker.onerror = null;
    this.worker.onmessageerror = null;
    for (const request of pending.values()) request.reject(error);
    pending.clear();
  }
}
