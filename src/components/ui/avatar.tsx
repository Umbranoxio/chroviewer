import type { ComponentProps } from 'react';

import { Avatar as AvatarPrimitive } from '@base-ui/react/avatar';
import { cva, type VariantProps } from 'class-variance-authority';

import { cn } from '@/lib/utils';

function Avatar({
  className,
  size = 'default',
  ...props
}: AvatarPrimitive.Root.Props & { className?: string; size?: 'default' | 'sm' | 'lg' }) {
  return (
    <AvatarPrimitive.Root
      data-slot="avatar"
      data-size={size}
      className={cn(
        'group/avatar relative flex size-8 shrink-0 overflow-hidden rounded-full select-none data-[size=lg]:size-10 data-[size=sm]:size-6',
        className,
      )}
      {...props}
    />
  );
}

function AvatarImage({ className, ...props }: AvatarPrimitive.Image.Props & { className?: string }) {
  return (
    <AvatarPrimitive.Image
      data-slot="avatar-image"
      className={cn('aspect-square size-full object-cover', className)}
      {...props}
    />
  );
}

function AvatarFallback({ className, ...props }: AvatarPrimitive.Fallback.Props & { className?: string }) {
  return (
    <AvatarPrimitive.Fallback
      data-slot="avatar-fallback"
      className={cn(
        'flex size-full items-center justify-center rounded-full bg-muted text-sm text-muted-foreground group-data-[size=sm]/avatar:text-xs',
        className,
      )}
      {...props}
    />
  );
}

const avatarGroupVariants = cva(
  'group/avatar-group flex *:data-[slot=avatar]:ring-2 *:data-[slot=avatar]:ring-background',
  {
    variants: {
      overlap: {
        default: '-space-x-2',
        lg: '-space-x-2 max-sm:-space-x-2.5',
      },
    },
    defaultVariants: { overlap: 'default' },
  },
);

function AvatarGroup({
  className,
  overlap,
  ...props
}: ComponentProps<'div'> & VariantProps<typeof avatarGroupVariants>) {
  return <div data-slot="avatar-group" className={cn(avatarGroupVariants({ overlap }), className)} {...props} />;
}

export { Avatar, AvatarImage, AvatarFallback, AvatarGroup };
