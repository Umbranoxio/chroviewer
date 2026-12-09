import type { ComponentProps } from 'react';

import { cva, type VariantProps } from 'class-variance-authority';

import { cn } from '@/lib/utils';

const cardVariants = cva('rounded-xl border border-border bg-card text-card-foreground shadow-lg shadow-black/15', {
  variants: {
    variant: {
      default: '',
      glass: 'bg-card/88 backdrop-blur-xl',
      'glass-dense': 'bg-card/92 backdrop-blur-xl',
      frosted: 'border-white/15 bg-card/65 shadow-2xl shadow-black/35 backdrop-blur-2xl',
    },
    size: {
      default: '',
      sm: 'gap-2 p-2',
      lg: 'p-5',
      toolbar: 'gap-2 px-1.5 max-sm:gap-1.5 max-sm:p-2',
    },
    docked: {
      none: '',
      mobile: 'max-sm:rounded-none',
      'mobile-top': 'max-sm:rounded-none max-sm:pt-safe-top max-sm:pr-safe-right max-sm:pl-safe-left',
      'stack-head': 'rounded-b-none max-sm:rounded-none',
      'stack-body': 'rounded-none border-t-0',
    },
    reveal: {
      shown: 'transition duration-200',
      hidden: 'pointer-events-none translate-y-2 opacity-0 transition duration-200',
    },
  },
  defaultVariants: { variant: 'default', size: 'default', docked: 'none' },
});

function Card({
  className,
  variant,
  size,
  docked,
  reveal,
  ...props
}: ComponentProps<'div'> & VariantProps<typeof cardVariants>) {
  return <div data-slot="card" className={cn(cardVariants({ variant, size, docked, reveal }), className)} {...props} />;
}

const cardHeaderVariants = cva('grid gap-1.5', {
  variants: {
    size: {
      default: 'p-4',
      sm: 'p-2 max-sm:px-1.5 max-sm:py-1',
    },
  },
  defaultVariants: { size: 'default' },
});

function CardHeader({ className, size, ...props }: ComponentProps<'div'> & VariantProps<typeof cardHeaderVariants>) {
  return <div data-slot="card-header" className={cn(cardHeaderVariants({ size }), className)} {...props} />;
}

const cardTitleVariants = cva('font-semibold leading-none', {
  variants: {
    size: {
      default: '',
      sm: 'truncate text-sm max-sm:text-xs',
    },
  },
  defaultVariants: { size: 'default' },
});

function CardTitle({ className, size, ...props }: ComponentProps<'div'> & VariantProps<typeof cardTitleVariants>) {
  return <div data-slot="card-title" className={cn(cardTitleVariants({ size }), className)} {...props} />;
}

function CardContent({ className, ...props }: ComponentProps<'div'>) {
  return <div data-slot="card-content" className={cn('px-4 pb-4', className)} {...props} />;
}

export { Card, CardContent, CardHeader, CardTitle };
