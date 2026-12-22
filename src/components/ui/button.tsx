import { Button as ButtonPrimitive } from '@base-ui/react/button';
import { cva, type VariantProps } from 'class-variance-authority';

import { cn } from '@/lib/utils';

const buttonVariants = cva(
  "inline-flex shrink-0 cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-md text-sm font-medium transition-colors outline-none disabled:pointer-events-none disabled:opacity-45 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4 focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/40",
  {
    variants: {
      variant: {
        default: 'bg-primary text-primary-foreground hover:bg-primary/85',
        secondary: 'bg-secondary text-secondary-foreground hover:bg-secondary/75',
        outline: 'border border-border bg-background/70 hover:bg-accent hover:text-accent-foreground',
        ghost: 'text-muted-foreground hover:bg-accent hover:text-accent-foreground',
        stage:
          'text-foreground/85 tabular-nums hover:bg-foreground/15 hover:text-foreground aria-pressed:bg-foreground/15 aria-pressed:text-foreground data-popup-open:bg-foreground/15',
        'stage-quiet': 'text-foreground opacity-60 transition-opacity hover:opacity-100 focus-visible:opacity-100',
        marker: 'bg-background/80 text-foreground hover:z-20 hover:bg-foreground hover:text-background',
        'marker-cluster': 'bg-foreground text-background hover:z-20',
        destructive: 'bg-destructive text-white hover:bg-destructive/85',
        swatch: 'bg-swatch',
      },
      size: {
        default: 'h-9 px-4',
        sm: 'h-8 px-3 text-xs',
        xs: "h-7 gap-1.5 rounded-sm px-2.5 text-xs [&_svg:not([class*='size-'])]:size-3.5",
        icon: 'size-9',
        hero: "size-18 [&_svg:not([class*='size-'])]:size-7",
        'icon-sm': 'size-8',
        'icon-xs': "size-6 rounded-sm [&_svg:not([class*='size-'])]:size-3.5",
        marker:
          "h-4 min-w-4 rounded-full px-0.5 text-3xs leading-none font-semibold tabular-nums [&_svg:not([class*='size-'])]:size-3 [&_svg]:stroke-3",
        menu: 'h-8 w-full justify-between px-2 text-xs',
      },
      radius: {
        default: '',
        full: 'rounded-full',
      },
      elevation: {
        none: '',
        lg: 'shadow-lg',
        xl: 'shadow-xl',
      },
    },
    defaultVariants: { variant: 'default', size: 'default', radius: 'default', elevation: 'none' },
  },
);

function Button({
  className,
  variant,
  size,
  radius,
  elevation,
  ...props
}: ButtonPrimitive.Props & VariantProps<typeof buttonVariants> & { className?: string }) {
  return (
    <ButtonPrimitive
      data-slot="button"
      className={cn(buttonVariants({ variant, size, radius, elevation, className }))}
      {...props}
    />
  );
}

export { Button };
