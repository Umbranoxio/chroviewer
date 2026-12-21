import type { LucideIcon } from 'lucide-react';

import { Button } from '@/components/ui/button';

import { cn } from '@/lib/utils';

interface ViewerOverlayProps {
  className?: string;
  icon: LucideIcon;
  iconClassName?: string;
  label: string;
  onAction?: () => void;
  progress?: number | null;
}

const progressRadius = 38;
const progressCircumference = 2 * Math.PI * progressRadius;

export function ViewerOverlay({ className, icon: Icon, iconClassName, label, onAction, progress }: ViewerOverlayProps) {
  if (onAction !== undefined) {
    return (
      <div className="animate-in fade-in pointer-events-none absolute inset-0 z-20 flex items-center justify-center">
        <Button
          className="pointer-events-auto"
          size="hero"
          radius="full"
          elevation="xl"
          aria-label={label}
          title={label}
          onClick={onAction}
        >
          <Icon className={iconClassName} />
        </Button>
      </div>
    );
  }

  return (
    <div
      className={cn(
        'animate-in fade-in pointer-events-none absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 bg-black/40',
        className,
      )}
      role="status"
      aria-live="polite"
    >
      <div className="relative flex size-20 items-center justify-center rounded-full bg-black/60">
        {progress !== undefined && (
          <svg
            className={cn('absolute inset-0 size-full -rotate-90', progress === null && 'animate-spin')}
            viewBox="0 0 80 80"
            fill="none"
            stroke="currentColor"
            strokeWidth="3"
            aria-hidden="true"
          >
            <circle cx="40" cy="40" r={progressRadius} strokeOpacity="0.2" />
            <circle
              className="transition-stroke-dashoffset duration-200"
              cx="40"
              cy="40"
              r={progressRadius}
              strokeLinecap="round"
              strokeDasharray={progress === null ? `60 ${progressCircumference - 60}` : progressCircumference}
              strokeDashoffset={
                progress === null ? 0 : progressCircumference * (1 - Math.min(Math.max(progress, 0), 1))
              }
            />
          </svg>
        )}
        <Icon className={cn('size-8', iconClassName)} strokeWidth={1.75} />
      </div>
      <span className="text-sm font-medium">{label}</span>
    </div>
  );
}
