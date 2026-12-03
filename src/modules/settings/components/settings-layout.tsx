import type { ReactNode } from 'react';

import { ChevronRight, RotateCcw } from 'lucide-react';
import { Collapsible } from 'radix-ui';

import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';

import { cn } from '@/lib/utils';

const rowDividers = '[&>*+*]:border-t [&>*+*]:border-border/50';

interface SettingsSectionProps {
  title: string;
  action?: ReactNode;
  children: ReactNode;
}

export function SettingsSection({ title, action, children }: SettingsSectionProps) {
  return (
    <section className="flex min-w-0 flex-col gap-2">
      <div className="flex min-h-7 items-center justify-between gap-4 px-1">
        <h3 className="text-foreground/70 text-sm">{title}</h3>
        {action}
      </div>
      <div className={cn('bg-card/40 border-border/60 min-w-0 rounded-xl border', rowDividers)}>{children}</div>
    </section>
  );
}

export function FoldedSettingsGroup({ children }: { children: ReactNode }) {
  return (
    <div className={cn('bg-card/40 border-border/60 min-w-0 overflow-clip rounded-xl border', rowDividers)}>
      {children}
    </div>
  );
}

interface FoldedSettingsSectionProps {
  title: string;
  control?: ReactNode;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  children: ReactNode;
}

export function FoldedSettingsSection({ title, control, open, onOpenChange, children }: FoldedSettingsSectionProps) {
  return (
    <Collapsible.Root asChild open={open} onOpenChange={onOpenChange}>
      <section className="min-w-0">
        <div className="bg-background sticky top-0 z-10">
          <div className="bg-card/40 flex items-center gap-3 pr-3.5">
            <Collapsible.Trigger className="focus-visible:ring-ring/40 flex min-h-12 min-w-0 flex-1 items-center gap-2 pl-3 text-left text-sm font-medium outline-none focus-visible:ring-3 focus-visible:ring-inset">
              <ChevronRight
                aria-hidden
                className={cn(
                  'text-muted-foreground size-4 shrink-0 transition-transform duration-150 motion-reduce:transition-none',
                  open && 'rotate-90',
                )}
              />
              <span className="truncate">{title}</span>
            </Collapsible.Trigger>
            {control !== undefined && <div className="flex shrink-0 items-center gap-1.5">{control}</div>}
          </div>
        </div>
        <Collapsible.Content className="pb-2 pl-6">{children}</Collapsible.Content>
      </section>
    </Collapsible.Root>
  );
}

interface SettingsRowProps {
  title: string;
  description?: string;
  htmlFor?: string;
  control?: ReactNode;
  children?: ReactNode;
}

export function SettingsRow({ title, description, htmlFor, control, children }: SettingsRowProps) {
  return (
    <div className="flex min-w-0 flex-col gap-3 px-3.5 py-3">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div className="min-w-0 flex-1 basis-44">
          {htmlFor === undefined ? (
            <p className="text-sm font-medium">{title}</p>
          ) : (
            <label htmlFor={htmlFor} className="block text-sm font-medium">
              {title}
            </label>
          )}
          {description !== undefined && (
            <p className="text-muted-foreground mt-0.5 text-xs leading-normal">{description}</p>
          )}
        </div>
        {control !== undefined && <div className="flex shrink-0 items-center gap-2">{control}</div>}
      </div>
      {children}
    </div>
  );
}

interface SwitchRowProps {
  id: string;
  title: string;
  description?: string;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
}

export function SwitchRow({ id, title, description, checked, onCheckedChange }: SwitchRowProps) {
  return (
    <SettingsRow
      title={title}
      description={description}
      htmlFor={id}
      control={<Switch id={id} checked={checked} onCheckedChange={onCheckedChange} />}
    />
  );
}

interface ResetButtonProps {
  label: string;
  disabled: boolean;
  onClick: () => void;
}

export function ResetButton({ label, disabled, onClick }: ResetButtonProps) {
  return (
    <Button
      className="text-muted-foreground size-7"
      type="button"
      variant="ghost"
      size="icon-sm"
      disabled={disabled}
      aria-label={label}
      title={label}
      onClick={onClick}
    >
      <RotateCcw />
    </Button>
  );
}

interface SegmentedControlProps<Value extends string> {
  label: string;
  value: Value;
  options: readonly { value: Value; label: string }[];
  onValueChange: (value: Value) => void;
}

export function SegmentedControl<Value extends string>({
  label,
  value,
  options,
  onValueChange,
}: SegmentedControlProps<Value>) {
  return (
    <ToggleGroup
      className="bg-muted/50 rounded-lg p-0.5"
      type="single"
      value={value}
      aria-label={label}
      onValueChange={(next) => {
        const option = options.find((candidate) => candidate.value === next);
        if (option !== undefined) onValueChange(option.value);
      }}
    >
      {options.map((option) => (
        <ToggleGroupItem
          key={option.value}
          className="data-[state=on]:bg-primary data-[state=on]:text-primary-foreground h-7 px-2.5 text-xs"
          value={option.value}
        >
          {option.label}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  );
}
