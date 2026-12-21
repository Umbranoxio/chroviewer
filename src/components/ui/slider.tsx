import { Slider as SliderPrimitive } from '@base-ui/react/slider';

import { cn } from '@/lib/utils';

type SliderProps<Value extends number | readonly number[]> = SliderPrimitive.Root.Props<Value> & {
  variant?: 'default' | 'stage' | 'transport';
  size?: 'default' | 'sm';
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
        variant === 'transport' && 'absolute inset-0',
        className,
      )}
      {...props}
    >
      <SliderPrimitive.Control
        data-slot="slider-control"
        className="relative flex flex-1 cursor-pointer touch-none items-center select-none data-[orientation=vertical]:flex-col"
      >
        <SliderPrimitive.Track
          data-slot="slider-track"
          className={cn(
            'grow overflow-visible rounded-full bg-muted data-[orientation=horizontal]:h-1.5 data-[orientation=horizontal]:w-full data-[orientation=vertical]:h-full data-[orientation=vertical]:w-1.5',
            size === 'sm' && 'data-[orientation=horizontal]:h-1 data-[orientation=vertical]:w-1',
            variant === 'stage' && 'bg-foreground/25',
            variant === 'transport' && 'rounded-none bg-transparent data-[orientation=horizontal]:h-full',
          )}
        >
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
              variant === 'stage' && 'size-3 bg-primary',
              variant === 'transport' &&
                'h-full w-2 rounded-sm border-0 bg-transparent shadow-none has-focus-visible:ring-2',
            )}
          />
        ))}
      </SliderPrimitive.Control>
    </SliderPrimitive.Root>
  );
}

export { Slider };
