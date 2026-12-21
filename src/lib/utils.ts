import type { CSSProperties } from 'react';

export { twMerge as cn } from 'tailwind-merge';

export type CssVars<Name extends string> = CSSProperties & Record<Name, string>;
