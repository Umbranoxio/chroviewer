import { useSyncExternalStore } from 'react';

export function toggleFullscreen() {
  if (document.fullscreenElement === null) void document.documentElement.requestFullscreen();
  else void document.exitFullscreen();
}

function subscribe(onChange: () => void) {
  document.addEventListener('fullscreenchange', onChange);
  return () => {
    document.removeEventListener('fullscreenchange', onChange);
  };
}

export function useFullscreen() {
  return useSyncExternalStore(subscribe, () => document.fullscreenElement !== null);
}
