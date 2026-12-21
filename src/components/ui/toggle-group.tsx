import { createContext, use } from 'react';

import { Toggle as TogglePrimitive } from '@base-ui/react/toggle';
import { ToggleGroup as ToggleGroupPrimitive } from '@base-ui/react/toggle-group';
import { cva, type VariantProps } from 'class-variance-authority';

import { cn } from '@/lib/utils';

const toggleGroupVariants = cva('inline-flex gap-1', {
  variants: {
    variant: {
      default: '',
      segmented: 'rounded-lg bg-muted/50 p-0.5',
      chips: 'flex-wrap gap-1.5',
      picker: 'rounded-lg border bg-muted/60 p-1',
      floating: 'rounded-lg border bg-card/88 p-1 shadow-lg backdrop-blur-xl',
    },
  },
  defaultVariants: { variant: 'default' },
});

const toggleGroupItemVariants = cva(
  'inline-flex items-center justify-center rounded-md whitespace-nowrap outline-none transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:ring-3 focus-visible:ring-ring/40 disabled:pointer-events-none disabled:opacity-45 data-pressed:bg-accent data-pressed:text-accent-foreground',
  {
    variants: {
      variant: {
        default: '',
        chips:
          'rounded-full border data-pressed:border-primary data-pressed:bg-primary data-pressed:text-primary-foreground',
        segmented: 'data-pressed:bg-primary data-pressed:text-primary-foreground',
        picker:
          'hover:bg-white/10 data-pressed:bg-background data-pressed:text-foreground data-pressed:shadow-sm data-pressed:hover:bg-background',
        floating: '',
      },
      size: {
        default: 'h-8 px-2 text-sm',
        xs: 'h-7 px-1 text-xs',
        sm: 'h-7 px-2.5 text-xs',
        lg: 'h-9 gap-1.5 px-2 text-sm sm:gap-2',
      },
    },
    defaultVariants: { variant: 'default', size: 'default' },
  },
);

type ToggleGroupItemVariantProps = VariantProps<typeof toggleGroupItemVariants>;

const ToggleGroupContext = createContext<ToggleGroupItemVariantProps>({});

function ToggleGroup<Value extends string>({
  className,
  variant,
  size,
  ...props
}: ToggleGroupPrimitive.Props<Value> & ToggleGroupItemVariantProps & { className?: string }) {
  return (
    <ToggleGroupContext value={{ variant, size }}>
      <ToggleGroupPrimitive
        data-slot="toggle-group"
        className={cn(toggleGroupVariants({ variant }), className)}
        {...props}
      />
    </ToggleGroupContext>
  );
}

function ToggleGroupItem<Value extends string>({
  className,
  variant,
  size,
  ...props
}: TogglePrimitive.Props<Value> & ToggleGroupItemVariantProps & { className?: string }) {
  const group = use(ToggleGroupContext);
  return (
    <TogglePrimitive
      data-slot="toggle-group-item"
      className={cn(
        toggleGroupItemVariants({ variant: variant ?? group.variant, size: size ?? group.size }),
        className,
      )}
      {...props}
    />
  );
}

export { ToggleGroup, ToggleGroupItem };
