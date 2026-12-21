import { useEffect, useRef, useState } from 'react';

import { Result } from 'better-result';

export function useClipboardCopy(onError: () => void) {
  const [copied, setCopied] = useState(false);
  const timeoutRef = useRef(0);

  useEffect(
    () => () => {
      window.clearTimeout(timeoutRef.current);
    },
    [],
  );

  async function copy(text: string) {
    const result = await Result.tryPromise(() => navigator.clipboard.writeText(text));
    window.clearTimeout(timeoutRef.current);
    setCopied(result.isOk());
    if (result.isErr()) {
      onError();
      return;
    }
    timeoutRef.current = window.setTimeout(() => {
      setCopied(false);
    }, 1500);
  }

  return { copied, copy };
}
