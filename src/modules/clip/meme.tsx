import { useEffect, useRef } from 'react';

import { memePreset, type ClipOptions } from './clip-options';

const size = memePreset.height;
const initialFontSize = 28;

export async function renderClipText({ topText, bottomText }: ClipOptions['texts']) {
  await document.fonts.load(`700 ${initialFontSize}pt Oswald`).catch(() => undefined);
  const canvas = new OffscreenCanvas(size, size);
  const context = canvas.getContext('2d');
  if (context === null) throw new Error('2d canvas is unavailable');
  context.fillStyle = 'white';
  context.strokeStyle = 'black';
  context.textAlign = 'center';

  const drawText = (text: string, y: number, baseline: CanvasTextBaseline) => {
    const caption = text.toUpperCase();
    const maxWidth = size - 10;
    let fontSize = initialFontSize;
    context.font = `700 ${fontSize}pt Oswald`;
    while (fontSize > 1 && context.measureText(caption).width > maxWidth) {
      fontSize -= 1;
      context.font = `700 ${fontSize}pt Oswald`;
    }
    context.textBaseline = baseline;
    context.lineWidth = (2 * fontSize) / initialFontSize;
    context.strokeText(caption, size / 2, y, maxWidth);
    context.fillText(caption, size / 2, y, maxWidth);
  };

  drawText(topText, 15, 'top');
  drawText(bottomText, size - 5, 'bottom');
  return canvas;
}

export function ClipTextOverlay({ texts }: { texts: ClipOptions['texts'] }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    let cancelled = false;
    void renderClipText(texts).then((overlay) => {
      if (cancelled) return;
      const context = canvasRef.current?.getContext('2d');
      if (!context) return;
      context.clearRect(0, 0, size, size);
      context.drawImage(overlay, 0, 0);
    });
    return () => {
      cancelled = true;
    };
  }, [texts]);

  return (
    <canvas
      ref={canvasRef}
      width={size}
      height={size}
      className="pointer-events-none absolute inset-0 z-2 size-full"
      aria-hidden="true"
    />
  );
}
