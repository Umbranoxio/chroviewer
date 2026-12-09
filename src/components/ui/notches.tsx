import type { CSSProperties } from 'react';

import { cn } from '@/lib/utils';

interface NotchesProps {
  orientation?: 'horizontal' | 'vertical';
  min?: number;
  max?: number;
  step?: number;
  divisor?: number;
  value?: readonly number[];
}

const notchLength = {
  horizontal: { active: 'h-6', major: 'h-4', minor: 'h-2' },
  vertical: { active: 'w-6', major: 'w-4', minor: 'w-2' },
};

function Notches({ orientation, min = 0, max = 100, step = 1, divisor = 1, value = [] }: NotchesProps) {
  const horizontal = orientation === 'horizontal';
  const last = Math.round((max - min) / step);
  const major = [0, last, Math.floor(last / 2)];

  return Array.from({ length: last + 1 }, (_, index) => {
    if (index % divisor !== 0) return null;
    const isMajor = major.includes(index);
    const isActive = value.includes(min + index * step);
    const position = `${(index / last) * 100}%`;
    const style: CSSProperties & Record<'--pos-x' | '--pos-y', string> = { '--pos-x': position, '--pos-y': position };

    return (
      <div
        key={index}
        style={style}
        className={cn(
          'absolute shrink-0 rounded-full transition-all duration-100',
          horizontal
            ? 'left-pos-x top-1/2 w-0.5 -translate-x-1/2 -translate-y-1/2'
            : 'bottom-pos-y left-1/2 h-0.5 -translate-x-1/2 translate-y-1/2',
          isMajor && isActive ? 'bg-white' : 'z-10 bg-muted-foreground/20',
          notchLength[horizontal ? 'horizontal' : 'vertical'][isActive ? 'active' : isMajor ? 'major' : 'minor'],
        )}
      />
    );
  });
}

export { Notches };
