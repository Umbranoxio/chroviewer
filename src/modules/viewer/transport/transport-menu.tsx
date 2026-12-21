import { useRef, type ReactNode } from 'react';

import { ChevronRight } from 'lucide-react';
import { useTranslations } from 'use-intl';

import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';

interface TransportMenuProps {
  children: ReactNode;
  className?: string;
  label: string;
  open: boolean;
  trigger: ReactNode;
  triggerClassName?: string;
  onHoverChange?: (hovered: boolean) => void;
  onOpenChange: (open: boolean) => void;
  onOpenSettings?: () => void;
}

export function TransportMenu({
  children,
  className,
  label,
  open,
  trigger,
  triggerClassName,
  onHoverChange,
  onOpenChange,
  onOpenSettings,
}: TransportMenuProps) {
  const interactionPointerRef = useRef('');
  const openedOnHoverRef = useRef(false);
  const t = useTranslations('viewer.transport');

  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <PopoverTrigger
        render={
          <Button
            className={triggerClassName}
            variant="stage"
            size="icon"
            aria-label={label}
            title={label}
            onPointerDown={(event) => {
              interactionPointerRef.current = event.pointerType;
              if (event.pointerType !== 'mouse') openedOnHoverRef.current = false;
            }}
            onPointerEnter={(event) => {
              if (event.pointerType !== 'mouse' || onHoverChange === undefined) return;
              openedOnHoverRef.current = true;
              onHoverChange(true);
            }}
            onPointerLeave={(event) => {
              if (event.pointerType === 'mouse') onHoverChange?.(false);
            }}
            onClick={(event) => {
              if (onHoverChange === undefined || event.detail === 0 || interactionPointerRef.current !== 'mouse') {
                openedOnHoverRef.current = false;
                return;
              }
              event.preventBaseUIHandler();
              onHoverChange(true);
            }}
          />
        }
      >
        {trigger}
      </PopoverTrigger>
      <PopoverContent
        side="top"
        align="center"
        sideOffset={12}
        size="menu"
        className={className}
        initialFocus={() => !openedOnHoverRef.current}
        finalFocus={() => !openedOnHoverRef.current}
        onPointerEnter={(event) => {
          if (event.pointerType === 'mouse') onHoverChange?.(true);
        }}
        onPointerLeave={(event) => {
          if (event.pointerType === 'mouse') onHoverChange?.(false);
        }}
      >
        {children}
        {onOpenSettings !== undefined && (
          <Button variant="ghost" size="menu" onClick={onOpenSettings}>
            {t('moreSettings')}
            <ChevronRight data-icon="inline-end" />
          </Button>
        )}
      </PopoverContent>
    </Popover>
  );
}
