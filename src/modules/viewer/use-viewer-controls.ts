import { useEffect, type Dispatch, type SetStateAction } from 'react';

import { toggleFullscreen } from './fullscreen';
import type { ViewerPanel } from './viewer-types';

interface ViewerControlsOptions {
  activePanel: ViewerPanel;
  autoHide: boolean;
  chromeVisible: boolean;
  playing: boolean;
  setActivePanel: Dispatch<SetStateAction<ViewerPanel>>;
  setChromeVisible: Dispatch<SetStateAction<boolean>>;
  onEscape: (() => void) | undefined;
  onSeekBeats: ((direction: -1 | 1) => void) | undefined;
  onToggleClip: (() => void) | undefined;
  onToggleHitsounds: () => void;
  onToggleLoop: (() => void) | undefined;
  onTogglePlay: (() => boolean | undefined) | undefined;
  onTrim: ((edge: 'start' | 'end') => void) | undefined;
}

const editableSelector =
  'input:not([type="range"], [type="checkbox"]), textarea, [contenteditable]:not([contenteditable="false"])';
const openPopupSelector =
  ':is([data-slot="select-content"], [data-slot="popover-content"], [data-slot="dialog-content"])[data-open]';
const hoveredControlsSelector = '[data-transport-controls] :hover';

export function useViewerControls({
  activePanel,
  autoHide,
  chromeVisible,
  playing,
  setActivePanel,
  setChromeVisible,
  onEscape,
  onSeekBeats,
  onToggleClip,
  onToggleHitsounds,
  onToggleLoop,
  onTogglePlay,
  onTrim,
}: ViewerControlsOptions) {
  useEffect(() => {
    function shortcutFor(key: string) {
      switch (key) {
        case ' ':
          return (
            onTogglePlay &&
            (() => {
              const nextPlaying = onTogglePlay();
              if (nextPlaying === undefined) return;
              setChromeVisible(!nextPlaying);
              if (nextPlaying) setActivePanel(null);
            })
          );
        case 'arrowleft':
        case 'arrowright':
          return (
            onSeekBeats &&
            (() => {
              onSeekBeats(key === 'arrowleft' ? -1 : 1);
            })
          );
        case 'c':
          return onToggleClip;
        case 'i':
        case 'o':
          return (
            onTrim &&
            (() => {
              onTrim(key === 'i' ? 'start' : 'end');
            })
          );
        case 'l':
          return onToggleLoop;
        case 'm':
          return onToggleHitsounds;
        case 'h':
          return () => {
            setChromeVisible((visible) => !visible);
          };
        case 'f':
          return toggleFullscreen;
        case '?':
          return () => {
            setActivePanel((panel) => (panel === 'about' ? null : 'about'));
          };
        default:
          return undefined;
      }
    }

    function keydown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        if (activePanel !== null) {
          event.preventDefault();
          event.stopPropagation();
          setActivePanel(null);
        } else if (document.querySelector(openPopupSelector) === null) {
          onEscape?.();
        }
        return;
      }
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (document.activeElement?.matches(editableSelector) === true) return;
      const shortcut = shortcutFor(event.key.toLowerCase());
      if (shortcut === undefined) return;
      document.querySelector<HTMLElement>('[data-transport-controls] :focus')?.blur();
      event.preventDefault();
      event.stopPropagation();
      if (event.repeat && !event.key.startsWith('Arrow')) return;
      shortcut();
    }

    window.addEventListener('keydown', keydown, true);
    return () => {
      window.removeEventListener('keydown', keydown, true);
    };
  });

  useEffect(() => {
    let timeout = 0;

    function scheduleHide() {
      clearTimeout(timeout);
      if (autoHide && playing && activePanel === null) {
        timeout = window.setTimeout(() => {
          if (document.querySelector(hoveredControlsSelector) !== null && matchMedia('(hover: hover)').matches) return;
          setChromeVisible(false);
        }, 2500);
      }
    }

    function show() {
      setChromeVisible(true);
      scheduleHide();
    }

    function showForKey(event: KeyboardEvent) {
      if (event.code !== 'Space' && event.key.toLowerCase() !== 'h') show();
    }

    window.addEventListener('pointermove', show);
    window.addEventListener('pointerdown', show);
    window.addEventListener('wheel', show);
    window.addEventListener('keydown', showForKey, true);
    scheduleHide();
    return () => {
      clearTimeout(timeout);
      window.removeEventListener('pointermove', show);
      window.removeEventListener('pointerdown', show);
      window.removeEventListener('wheel', show);
      window.removeEventListener('keydown', showForKey, true);
    };
  }, [activePanel, autoHide, chromeVisible, playing]);
}
