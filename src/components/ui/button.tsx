import { Button as ButtonPrimitive } from '@base-ui/react/button';
import { cva, type VariantProps } from 'class-variance-authority';

import { cn } from '@/lib/utils';

const buttonVariants = cva(
  "inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-md text-sm font-medium transition-colors outline-none disabled:pointer-events-none disabled:opacity-45 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4 focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/40",
  {
    variants: {
      variant: {
        default: 'bg-primary text-primary-foreground hover:bg-primary/85',
        secondary: 'bg-secondary text-secondary-foreground hover:bg-secondary/75',
        outline: 'border border-border bg-background/70 hover:bg-accent hover:text-accent-foreground',
        ghost: 'text-muted-foreground hover:bg-accent hover:text-accent-foreground',
        'ghost-foreground': 'text-foreground hover:bg-accent hover:text-accent-foreground',
        'ghost-card': 'bg-card/92 text-muted-foreground hover:bg-accent hover:text-accent-foreground',
        destructive: 'bg-destructive text-white hover:bg-destructive/85',
        swatch: 'bg-swatch',
      },
      size: {
        default: 'h-9 px-4',
        sm: 'h-8 px-3 text-xs',
        icon: 'size-9',
        'icon-sm': 'size-8',
        'icon-2xs': "size-3 rounded-sm [&_svg:not([class*='size-'])]:size-2.5",
        marker:
          "size-2.5 rounded-full transition-transform duration-150 ease-out [&_svg:not([class*='size-'])]:size-2.5",
        inline: 'h-4 rounded-sm px-0.5 text-xs leading-none font-normal',
        'inline-xs': 'h-4 min-w-0 truncate rounded-sm px-0.5 text-2xs leading-none font-normal',
      },
      radius: {
        default: '',
        none: 'rounded-none',
        sm: 'rounded-sm',
        full: 'rounded-full',
      },
      elevation: {
        none: '',
        lg: 'shadow-lg',
        xl: 'shadow-xl',
      },
      glass: {
        true: 'backdrop-blur-xl',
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
  glass,
  ...props
}: ButtonPrimitive.Props & VariantProps<typeof buttonVariants> & { className?: string }) {
  return (
    <ButtonPrimitive
      data-slot="button"
      className={cn(buttonVariants({ variant, size, radius, elevation, glass, className }))}
      {...props}
    />
  );
}

export { Button };
