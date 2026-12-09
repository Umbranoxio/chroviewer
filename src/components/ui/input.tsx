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
      variant: {
        default: '',
        fraction:
          'h-3.5 w-5 select-text rounded-sm border-0 bg-transparent px-0 text-center text-3xs leading-none tabular-nums [appearance:textfield] focus-visible:ring-1 [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none',
      },
    },
    defaultVariants: { size: 'default', variant: 'default' },
  },
);

function Input({
  className,
  type,
  size,
  variant,
  ...props
}: Omit<ComponentProps<'input'>, 'size'> & VariantProps<typeof inputVariants>) {
  return <input type={type} data-slot="input" className={cn(inputVariants({ size, variant }), className)} {...props} />;
}

export { Input };
