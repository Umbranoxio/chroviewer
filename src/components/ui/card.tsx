import type { ComponentProps } from 'react';

import { cva, type VariantProps } from 'class-variance-authority';

import { cn } from '@/lib/utils';

const cardVariants = cva('rounded-xl border border-border bg-card text-card-foreground shadow-lg shadow-black/15', {
  variants: {
    variant: {
      default: '',
      frosted: 'border-white/15 bg-card/65 shadow-2xl shadow-black/35 backdrop-blur-2xl',
    },
    size: {
      default: '',
      lg: 'p-5',
    },
  },
  defaultVariants: { variant: 'default', size: 'default' },
});

function Card({ className, variant, size, ...props }: ComponentProps<'div'> & VariantProps<typeof cardVariants>) {
  return <div data-slot="card" className={cn(cardVariants({ variant, size }), className)} {...props} />;
}

export { Card };
