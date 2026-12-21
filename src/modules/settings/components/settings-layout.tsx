import { createContext, use, type ReactNode } from 'react';

import { ChevronRight, RotateCcw } from 'lucide-react';
import { useTranslations } from 'use-intl';

import { DEFAULT_VIEWER_SETTINGS, type ViewerSettings } from '../../../core/viewer-settings';

import { Button } from '@/components/ui/button';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { Switch } from '@/components/ui/switch';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';

import { cn } from '@/lib/utils';

const rowDividers = '[&>*+*]:border-t [&>*+*]:border-border/50';
const hideWithoutRows = 'not-has-data-settings-row:hidden';

export const SettingsSearchContext = createContext('');

function matchesSearch(query: string, ...texts: (string | undefined)[]) {
  return texts.some((text) => text?.toLowerCase().includes(query) === true);
}

interface SettingsSectionProps {
  title: string;
  action?: ReactNode;
  children: ReactNode;
}

export function SettingsSection({ title, action, children }: SettingsSectionProps) {
  const query = use(SettingsSearchContext);
  return (
    <section className={cn('flex min-w-0 flex-col gap-2', hideWithoutRows)}>
      <div className="flex min-h-7 items-center justify-between gap-4 px-1">
        <h3 className="text-foreground/70 text-sm">{title}</h3>
        {action}
      </div>
      <SettingsSearchContext value={matchesSearch(query, title) ? '' : query}>
        <div className={cn('bg-card/40 border-border/60 min-w-0 rounded-xl border', rowDividers)}>{children}</div>
      </SettingsSearchContext>
    </section>
  );
}

export function FoldedSettingsGroup({ children }: { children: ReactNode }) {
  return (
    <div
      className={cn(
        'bg-card/40 border-border/60 min-w-0 overflow-clip rounded-xl border',
        rowDividers,
        hideWithoutRows,
      )}
    >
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
  const query = use(SettingsSearchContext);
  const searching = query !== '';
  return (
    <Collapsible
      open={open || searching}
      onOpenChange={onOpenChange}
      render={<section className={cn('min-w-0', searching && hideWithoutRows)} />}
    >
      <div className="bg-background sticky top-0 z-10">
        <div className="bg-card/40 flex items-center gap-3 pr-3.5">
          <CollapsibleTrigger
            render={
              <button
                type="button"
                className="focus-visible:ring-ring/40 flex min-h-12 min-w-0 flex-1 items-center gap-2 pl-3 text-left text-sm font-medium outline-none focus-visible:ring-3 focus-visible:ring-inset"
              />
            }
          >
            <ChevronRight
              aria-hidden
              className={cn(
                'text-muted-foreground size-4 shrink-0 transition-transform duration-150 motion-reduce:transition-none',
                (open || searching) && 'rotate-90',
              )}
            />
            <span className="truncate">{title}</span>
          </CollapsibleTrigger>
          {control !== undefined && <div className="flex shrink-0 items-center gap-1.5">{control}</div>}
        </div>
      </div>
      <CollapsibleContent>
        <SettingsSearchContext value={matchesSearch(query, title) ? '' : query}>
          <div className="pb-2 pl-6">{children}</div>
        </SettingsSearchContext>
      </CollapsibleContent>
    </Collapsible>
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
  const query = use(SettingsSearchContext);
  if (!matchesSearch(query, title, description)) return null;
  return (
    <div data-settings-row className="flex min-w-0 flex-col gap-3 px-3.5 py-3">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div className="min-w-0 flex-1 basis-28">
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
      className="size-7"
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

interface SectionResetProps {
  keys: readonly (keyof ViewerSettings)[];
  settings: ViewerSettings;
  title: string;
  onChange: (settings: ViewerSettings) => void;
}

export function SectionReset({ keys, settings, title, onChange }: SectionResetProps) {
  const t = useTranslations('settings');
  return (
    <ResetButton
      label={t('resetSetting', { setting: title })}
      disabled={keys.every((key) => settings[key] === DEFAULT_VIEWER_SETTINGS[key])}
      onClick={() => {
        const next = { ...settings };
        for (const key of keys) Object.assign(next, { [key]: DEFAULT_VIEWER_SETTINGS[key] });
        onChange(next);
      }}
    />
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
      variant="segmented"
      size="sm"
      value={[value]}
      aria-label={label}
      onValueChange={([next]) => {
        if (next !== undefined) onValueChange(next);
      }}
    >
      {options.map((option) => (
        <ToggleGroupItem key={option.value} value={option.value}>
          {option.label}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  );
}
