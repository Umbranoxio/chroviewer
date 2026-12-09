import { Tabs as TabsPrimitive } from '@base-ui/react/tabs';
import { cva, type VariantProps } from 'class-variance-authority';

import { cn } from '@/lib/utils';

const tabsVariants = cva('flex flex-col', {
  variants: {
    gap: {
      default: 'gap-2',
      none: '',
    },
  },
  defaultVariants: { gap: 'default' },
});

function Tabs({
  className,
  gap,
  ...props
}: TabsPrimitive.Root.Props & VariantProps<typeof tabsVariants> & { className?: string }) {
  return <TabsPrimitive.Root data-slot="tabs" className={cn(tabsVariants({ gap }), className)} {...props} />;
}

function TabsList({ className, activateOnFocus = true, ...props }: TabsPrimitive.List.Props & { className?: string }) {
  return (
    <TabsPrimitive.List
      data-slot="tabs-list"
      activateOnFocus={activateOnFocus}
      className={cn(
        'inline-flex h-9 w-full items-center rounded-2xl border bg-accent/25 p-0.5 text-muted-foreground',
        className,
      )}
      {...props}
    />
  );
}

function TabsTrigger({ className, ...props }: TabsPrimitive.Tab.Props & { className?: string }) {
  return (
    <TabsPrimitive.Tab
      data-slot="tabs-trigger"
      className={cn(
        'inline-flex h-8 flex-1 cursor-default items-center justify-center rounded-[0.8rem] border border-transparent px-3 text-sm font-semibold outline-none transition-colors hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/40 disabled:pointer-events-none disabled:opacity-45 data-active:bg-primary data-active:text-primary-foreground',
        className,
      )}
      {...props}
    />
  );
}

function TabsContent({ className, ...props }: TabsPrimitive.Panel.Props & { className?: string }) {
  return <TabsPrimitive.Panel data-slot="tabs-content" className={cn('flex-1 outline-none', className)} {...props} />;
}

export { Tabs, TabsContent, TabsList, TabsTrigger };
