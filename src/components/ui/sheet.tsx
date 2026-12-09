import type { ComponentProps } from 'react';

import { Dialog as SheetPrimitive } from '@base-ui/react/dialog';
import { cva, type VariantProps } from 'class-variance-authority';
import { X } from 'lucide-react';
import { useTranslations } from 'use-intl';

import { cn } from '@/lib/utils';

function Sheet(props: SheetPrimitive.Root.Props) {
  return <SheetPrimitive.Root data-slot="sheet" {...props} />;
}

function SheetContent({
  className,
  children,
  showOverlay = true,
  ...props
}: SheetPrimitive.Popup.Props & { className?: string; showOverlay?: boolean }) {
  const t = useTranslations('common');

  return (
    <SheetPrimitive.Portal>
      {showOverlay && (
        <SheetPrimitive.Backdrop className="data-open:animate-in data-closed:animate-out data-closed:fade-out-0 data-open:fade-in-0 fixed inset-0 z-50 bg-black/45" />
      )}
      <SheetPrimitive.Popup
        data-slot="sheet-content"
        className={cn(
          'fixed inset-y-0 right-0 z-50 flex w-full max-w-sm flex-col border-l border-border bg-background shadow-2xl outline-none duration-200 data-open:animate-in data-closed:animate-out data-closed:slide-out-to-right data-open:slide-in-from-right',
          className,
        )}
        {...props}
      >
        {children}
        <SheetPrimitive.Close className="text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:ring-ring/40 absolute top-3 right-3 flex size-8 items-center justify-center rounded-md outline-none focus-visible:ring-3">
          <X />
          <span className="sr-only">{t('close')}</span>
        </SheetPrimitive.Close>
      </SheetPrimitive.Popup>
    </SheetPrimitive.Portal>
  );
}

const sheetHeaderVariants = cva('grid gap-1.5', {
  variants: {
    variant: {
      default: 'border-b border-border p-4 pr-12',
      brand: 'px-5 pt-5 pr-12',
    },
  },
  defaultVariants: { variant: 'default' },
});

function SheetHeader({
  className,
  variant,
  ...props
}: ComponentProps<'div'> & VariantProps<typeof sheetHeaderVariants>) {
  return <div className={cn(sheetHeaderVariants({ variant }), className)} {...props} />;
}

const sheetTitleVariants = cva('', {
  variants: {
    variant: {
      default: 'font-semibold',
      brand: 'font-pixel gap-2.5 text-lg font-medium tracking-wider',
    },
  },
  defaultVariants: { variant: 'default' },
});

function SheetTitle({
  className,
  variant,
  ...props
}: SheetPrimitive.Title.Props & VariantProps<typeof sheetTitleVariants> & { className?: string }) {
  return <SheetPrimitive.Title className={cn(sheetTitleVariants({ variant }), className)} {...props} />;
}

export { Sheet, SheetContent, SheetHeader, SheetTitle };
