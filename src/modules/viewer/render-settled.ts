import type { MapView } from '../../renderer/map-view';

const textSyncTimeoutMs = 1000;

export function nextTask() {
  return new Promise<void>((resolve) => {
    const { port1, port2 } = new MessageChannel();
    port1.onmessage = () => {
      port1.close();
      resolve();
    };
    port2.postMessage(null);
  });
}

export async function renderSettled(view: MapView, render: () => boolean) {
  if (!render()) return false;
  if (!view.textSyncing) return true;
  const deadline = performance.now() + textSyncTimeoutMs;
  while (view.textSyncing && performance.now() < deadline) await nextTask();
  return render();
}
