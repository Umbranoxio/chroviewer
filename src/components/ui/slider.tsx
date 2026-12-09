import { Slider as SliderPrimitive } from '@base-ui/react/slider';

import { Notches } from '@/components/ui/notches';

import { cn } from '@/lib/utils';

type SliderProps<Value extends number | readonly number[]> = SliderPrimitive.Root.Props<Value> & {
  variant?: 'default' | 'transport' | 'notched';
  size?: 'default' | 'sm';
  notchDivisor?: number;
  className?: string;
};

function Slider<Value extends number | readonly number[]>({
  className,
  value,
  defaultValue,
  min = 0,
  max = 100,
  step = 1,
  variant = 'default',
  size = 'default',
  orientation = 'horizontal',
  notchDivisor = 1,
  'aria-label': ariaLabel,
  'aria-valuetext': ariaValueText,
  tabIndex,
  ...props
}: SliderProps<Value>) {
  const values = [value ?? defaultValue ?? min].flat();

  return (
    <SliderPrimitive.Root
      data-slot="slider"
      value={value}
      defaultValue={defaultValue}
      min={min}
      max={max}
      step={step}
      orientation={orientation}
      thumbAlignment={variant === 'transport' ? 'center' : 'edge'}
      className={cn(
        'flex data-disabled:opacity-45 data-[orientation=horizontal]:w-full data-[orientation=vertical]:h-full',
        variant === 'transport' && 'h-12 cursor-pointer',
        className,
      )}
      {...props}
    >
      <SliderPrimitive.Control
        data-slot="slider-control"
        className="relative flex flex-1 touch-none items-center select-none data-[orientation=vertical]:flex-col"
      >
        <SliderPrimitive.Track
          data-slot="slider-track"
          className={cn(
            'grow overflow-visible rounded-full bg-muted data-[orientation=horizontal]:h-1.5 data-[orientation=horizontal]:w-full data-[orientation=vertical]:h-full data-[orientation=vertical]:w-1.5',
            size === 'sm' && 'data-[orientation=horizontal]:h-1 data-[orientation=vertical]:w-1',
            variant === 'transport' &&
              'rounded-none border-x border-border/70 bg-muted/45 data-[orientation=horizontal]:h-full',
          )}
        >
          {variant === 'notched' && (
            <div
              className={cn(
                'pointer-events-none absolute flex items-center justify-between',
                orientation === 'vertical'
                  ? 'inset-x-auto inset-y-2 left-1/2 -translate-x-1/2 flex-col'
                  : 'inset-x-2 top-1/2 -translate-y-1/2',
              )}
            >
              <Notches
                orientation={orientation}
                min={min}
                max={max}
                step={step}
                divisor={notchDivisor}
                value={values}
              />
            </div>
          )}

          <SliderPrimitive.Indicator
            data-slot="slider-range"
            className={cn(
              'bg-primary rounded-full data-[orientation=horizontal]:h-full data-[orientation=vertical]:w-full',
              variant === 'transport' && 'bg-transparent',
            )}
          />
        </SliderPrimitive.Track>
        {values.map((_, index) => (
          <SliderPrimitive.Thumb
            data-slot="slider-thumb"
            key={index}
            index={index}
            aria-label={ariaLabel}
            aria-valuetext={ariaValueText}
            tabIndex={tabIndex}
            className={cn(
              'block size-4 rounded-full border border-primary bg-background shadow outline-none has-focus-visible:ring-3 has-focus-visible:ring-ring/40',
              size === 'sm' && 'size-3.5 shadow-none',
              variant === 'transport' &&
                'z-10 h-full w-5 rounded-none border-0 bg-transparent shadow-none ring-0 has-focus-visible:ring-0',
            )}
          />
        ))}
      </SliderPrimitive.Control>
    </SliderPrimitive.Root>
  );
}

export { Slider };
