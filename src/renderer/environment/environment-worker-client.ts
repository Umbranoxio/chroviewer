import { environmentUrl } from './environment-url';
import type { EnvironmentWorkerResponse } from './environment-worker-protocol';
import type { EnvironmentData } from './types';

function abortError(signal?: AbortSignal) {
  return signal?.reason instanceof Error
    ? signal.reason
    : new DOMException('environment load was cancelled', 'AbortError');
}

export function loadEnvironmentData(id: string, signal?: AbortSignal) {
  if (signal?.aborted === true) return Promise.reject(abortError(signal));

  const worker = new Worker(new URL('./environment-worker.ts', import.meta.url), { type: 'module' });
  return new Promise<EnvironmentData>((resolve, reject) => {
    let settled = false;

    function finish(action: () => void) {
      if (settled) return;
      settled = true;
      signal?.removeEventListener('abort', onAbort);
      worker.terminate();
      action();
    }

    function onAbort() {
      finish(() => reject(abortError(signal)));
    }

    signal?.addEventListener('abort', onAbort, { once: true });
    worker.onmessage = (event: MessageEvent<EnvironmentWorkerResponse>) => {
      finish(() => {
        if (event.data.ok) resolve(event.data.data);
        else reject(new Error(event.data.error));
      });
    };
    worker.onerror = (event) => {
      finish(() => reject(new Error(event.message || 'environment worker failed')));
    };
    worker.onmessageerror = () => {
      finish(() => reject(new Error('environment worker returned unreadable data')));
    };
    worker.postMessage({
      id,
      url: environmentUrl(`${id}.json`),
    });
  });
}
