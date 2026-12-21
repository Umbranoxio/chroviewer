import type { ComponentProps } from 'react';

import { cva, type VariantProps } from 'class-variance-authority';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

import { cn } from '@/lib/utils';

const inputGroupVariants = cva(
  'flex h-9 w-full items-center rounded-md border border-input has-[[data-slot=input-group-control]:focus-visible]:border-ring has-[[data-slot=input-group-control]:focus-visible]:ring-3 has-[[data-slot=input-group-control]:focus-visible]:ring-ring/40',
  {
    variants: {
      variant: {
        default: 'bg-background/65',
        composer: 'h-auto min-h-10 items-end rounded-xl bg-foreground/5',
      },
    },
    defaultVariants: { variant: 'default' },
  },
);

function InputGroup({ className, variant, ...props }: ComponentProps<'div'> & VariantProps<typeof inputGroupVariants>) {
  return (
    <div data-slot="input-group" role="group" className={cn(inputGroupVariants({ variant }), className)} {...props} />
  );
}

function InputGroupInput({ className, ...props }: ComponentProps<typeof Input>) {
  return (
    <Input
      data-slot="input-group-control"
      className={cn('flex-1 border-0 bg-transparent shadow-none focus-visible:ring-0', className)}
      {...props}
    />
  );
}

const inputGroupTextareaVariants = cva(
  'flex-1 resize-none bg-transparent px-3 outline-none [field-sizing:content] placeholder:text-muted-foreground disabled:cursor-not-allowed disabled:opacity-50',
  {
    variants: {
      size: {
        default: 'min-h-9 py-2',
        lg: 'min-h-10 py-2.5',
      },
      variant: {
        default: 'text-sm',
        code: 'font-mono text-xs',
      },
    },
    defaultVariants: { size: 'default', variant: 'default' },
  },
);

function InputGroupTextarea({
  className,
  size,
  variant,
  ...props
}: ComponentProps<'textarea'> & VariantProps<typeof inputGroupTextareaVariants>) {
  return (
    <textarea
      data-slot="input-group-control"
      className={cn(inputGroupTextareaVariants({ size, variant }), className)}
      {...props}
    />
  );
}

function InputGroupButton({ className, ...props }: ComponentProps<typeof Button>) {
  return <Button type="button" variant="ghost" size="icon-sm" className={cn('mr-0.5', className)} {...props} />;
}

export { InputGroup, InputGroupInput, InputGroupTextarea, InputGroupButton };
