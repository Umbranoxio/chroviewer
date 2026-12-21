import { useState } from 'react';

import { HexColorPicker } from 'react-colorful';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';

import type { CssVars } from '@/lib/utils';

interface ColorPickerProps {
  inputLabel: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
}

export function ColorPicker({ inputLabel, label, value, onChange }: ColorPickerProps) {
  const [open, setOpen] = useState(false);
  const [syncedValue, setSyncedValue] = useState(value);
  const [draftColor, setDraftColor] = useState(value);
  const [hexInput, setHexInput] = useState(value);

  if (syncedValue !== value) {
    setSyncedValue(value);
    setDraftColor(value);
    setHexInput(value);
  }

  function commitColor(color: string) {
    setDraftColor(color);
    setHexInput(color);
    if (color !== value) onChange(color);
  }

  function commitHexInput() {
    const color = normalizeHexColor(hexInput);
    if (color === undefined) {
      setHexInput(draftColor);
      return;
    }
    commitColor(color);
  }

  const swatchStyle: CssVars<'--swatch-color'> = { '--swatch-color': value };

  return (
    <Popover
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) commitHexInput();
        setOpen(nextOpen);
      }}
    >
      <PopoverTrigger
        render={
          <Button type="button" variant="swatch" size="icon-sm" aria-label={label} title={label} style={swatchStyle} />
        }
      />
      <PopoverContent className="w-60">
        <div className="flex flex-col gap-3">
          <HexColorPicker
            aria-label={label}
            className="viewer-color-picker"
            color={draftColor}
            onChange={(color) => {
              setDraftColor(color);
              setHexInput(color);
            }}
            onChangeEnd={commitColor}
          />
          <Input
            aria-label={inputLabel}
            aria-invalid={normalizeHexColor(hexInput) === undefined}
            autoCapitalize="none"
            autoComplete="off"
            maxLength={7}
            placeholder="#rrggbb"
            spellCheck={false}
            value={hexInput}
            onBlur={commitHexInput}
            onChange={(event) => {
              setHexInput(event.currentTarget.value);
            }}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                commitHexInput();
                event.currentTarget.blur();
              } else if (event.key === 'Escape') {
                setDraftColor(value);
                setHexInput(value);
                setOpen(false);
              }
            }}
          />
        </div>
      </PopoverContent>
    </Popover>
  );
}

function normalizeHexColor(value: string) {
  const hex = value.trim().replace(/^#/, '');
  if (/^[0-9a-f]{3}$/i.test(hex)) {
    return `#${hex.replace(/./g, '$&$&').toLowerCase()}`;
  }
  return /^[0-9a-f]{6}$/i.test(hex) ? `#${hex.toLowerCase()}` : undefined;
}
