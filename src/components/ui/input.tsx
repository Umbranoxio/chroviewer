import type { ComponentProps } from 'react';

import { cva, type VariantProps } from 'class-variance-authority';

import { cn } from '@/lib/utils';

const inputVariants = cva(
  'w-full min-w-0 rounded-md border border-input bg-background/65 outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/40 disabled:pointer-events-none disabled:opacity-45',
  {
    variants: {
      size: {
        default: 'h-9 px-3 text-sm',
        sm: 'h-8 bg-background/70 px-3 text-xs',
      },
    },
    defaultVariants: { size: 'default' },
  },
);

function Input({
  className,
  type,
  size,
  ...props
}: Omit<ComponentProps<'input'>, 'size'> & VariantProps<typeof inputVariants>) {
  return <input type={type} data-slot="input" className={cn(inputVariants({ size }), className)} {...props} />;
}

export { Input };
