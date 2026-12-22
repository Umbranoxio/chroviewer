import { useMemo } from 'react';

import { densityPaths, rgbCss, type HandColors, type TimelineNote } from '../timeline-notes';

const barWidth = 4;

interface WaveformOptions {
  colors: HandColors;
  end: number;
  height: number;
  notes: TimelineNote[];
  start: number;
  width: number;
  windowSeconds?: number;
}

export function useWaveform({ colors, end, height, notes, start, width, windowSeconds }: WaveformOptions) {
  return useMemo(() => {
    const paths = densityPaths(notes, { start, end }, width, height, barWidth, windowSeconds);
    return (
      <svg className="absolute inset-0" width={width} height={height} aria-hidden="true">
        <path d={paths.left} fill={rgbCss(colors.left)} />
        <path d={paths.right} fill={rgbCss(colors.right)} />
      </svg>
    );
  }, [colors, end, height, notes, start, width, windowSeconds]);
}
