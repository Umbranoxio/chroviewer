import { Select as SelectPrimitive } from '@base-ui/react/select';
import { cva, type VariantProps } from 'class-variance-authority';
import { Check, ChevronDown } from 'lucide-react';

import { cn } from '@/lib/utils';

const accentVariants = cva('', {
  variants: {
    accent: {
      neutral: '[--difficulty:var(--muted-foreground)]',
      easy: '[--difficulty:var(--difficulty-easy)]',
      normal: '[--difficulty:var(--difficulty-normal)]',
      hard: '[--difficulty:var(--difficulty-hard)]',
      expert: '[--difficulty:var(--difficulty-expert)]',
      'expert-plus': '[--difficulty:var(--difficulty-expert-plus)]',
    },
  },
});

type AccentProps = VariantProps<typeof accentVariants>;

const Select = SelectPrimitive.Root;

function SelectValue(props: SelectPrimitive.Value.Props) {
  return <SelectPrimitive.Value data-slot="select-value" {...props} />;
}

function SelectGroup(props: SelectPrimitive.Group.Props) {
  return <SelectPrimitive.Group data-slot="select-group" {...props} />;
}

const selectTriggerVariants = cva(
  'flex w-full min-w-0 items-center justify-between gap-2 rounded-md border border-input bg-background/65 px-3 outline-none data-placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/40 disabled:pointer-events-none disabled:opacity-45 [&_[data-slot=select-value]]:min-w-0 [&_[data-slot=select-value]]:flex-1 [&_[data-slot=select-value]]:truncate [&_[data-slot=select-value]]:text-left [&_svg]:shrink-0 [&_svg:not([class*=size-])]:size-4',
  {
    variants: {
      size: {
        default: 'h-9 text-sm',
        sm: 'h-8 bg-background/70 text-xs',
        difficulty:
          'h-5 w-auto max-w-56 gap-1 rounded-sm border-transparent bg-difficulty-fill/40 px-1.5 text-2xs font-semibold text-difficulty-text hover:bg-difficulty-fill/65 data-popup-open:bg-difficulty-fill/65 disabled:opacity-100 disabled:[&_[data-slot=select-icon]]:hidden [&_svg:not([class*=size-])]:size-3',
      },
    },
    defaultVariants: { size: 'default' },
  },
);

function SelectTrigger({
  className,
  children,
  size,
  accent,
  ...props
}: SelectPrimitive.Trigger.Props & VariantProps<typeof selectTriggerVariants> & AccentProps & { className?: string }) {
  return (
    <SelectPrimitive.Trigger
      data-slot="select-trigger"
      className={cn(selectTriggerVariants({ size }), accent && accentVariants({ accent }), className)}
      {...props}
    >
      {children}
      <SelectPrimitive.Icon data-slot="select-icon" className="flex items-center">
        <ChevronDown className="opacity-60" />
      </SelectPrimitive.Icon>
    </SelectPrimitive.Trigger>
  );
}

function SelectContent({
  className,
  children,
  side = 'bottom',
  align = 'start',
  sideOffset = 0,
  alignOffset = 0,
  alignItemWithTrigger = false,
  ...props
}: SelectPrimitive.Popup.Props &
  Pick<SelectPrimitive.Positioner.Props, 'side' | 'align' | 'sideOffset' | 'alignOffset' | 'alignItemWithTrigger'> & {
    className?: string;
  }) {
  return (
    <SelectPrimitive.Portal>
      <SelectPrimitive.Positioner
        className="z-50"
        side={side}
        align={align}
        sideOffset={sideOffset}
        alignOffset={alignOffset}
        alignItemWithTrigger={alignItemWithTrigger}
      >
        <SelectPrimitive.Popup
          data-slot="select-content"
          className={cn(
            'max-h-(--available-height) w-(--anchor-width) min-w-36 overflow-y-auto rounded-md border border-border bg-popover p-1 text-popover-foreground shadow-xl data-open:animate-in data-closed:animate-out data-closed:fade-out-0 data-open:fade-in-0',
            className,
          )}
          {...props}
        >
          <SelectPrimitive.List>{children}</SelectPrimitive.List>
        </SelectPrimitive.Popup>
      </SelectPrimitive.Positioner>
    </SelectPrimitive.Portal>
  );
}

function SelectItem({
  className,
  children,
  accent,
  hint = '',
  ...props
}: SelectPrimitive.Item.Props & AccentProps & { className?: string; hint?: string }) {
  return (
    <SelectPrimitive.Item
      data-slot="select-item"
      className={cn(
        'relative flex w-full cursor-default select-none items-center rounded-sm py-2 pl-2 pr-8 text-sm outline-none data-highlighted:bg-accent data-highlighted:text-accent-foreground data-disabled:pointer-events-none data-disabled:opacity-40',
        accent && accentVariants({ accent }),
        className,
      )}
      {...props}
    >
      {accent && <span className="bg-difficulty-fill mr-2.5 size-3 shrink-0 rounded-xs" aria-hidden="true" />}
      <SelectPrimitive.ItemText>{children}</SelectPrimitive.ItemText>
      {hint !== '' && <span className="text-muted-foreground ml-auto pl-6 text-xs">{hint}</span>}
      <span className="absolute right-2 flex size-4 items-center justify-center">
        <SelectPrimitive.ItemIndicator>
          <Check className="size-4" />
        </SelectPrimitive.ItemIndicator>
      </span>
    </SelectPrimitive.Item>
  );
}

export { Select, SelectGroup, SelectValue, SelectTrigger, SelectContent, SelectItem };
