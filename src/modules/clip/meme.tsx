import { useEffect, useRef } from 'react';

import type { ClipOptions } from './clip-options';
import type { Clip } from './use-clip';

function drawText(
  context: OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D,
  text: string,
  width: number,
  height: number,
  textBaseline: CanvasTextBaseline,
) {
  const initialFontSize = 28;
  let fontSize = initialFontSize;
  const upperText = text.toUpperCase();
  context.fillStyle = 'white';
  context.font = `700 ${fontSize}pt Oswald`;
  let measure = context.measureText(upperText);
  context.strokeStyle = 'black';
  context.textBaseline = textBaseline;
  context.textAlign = 'center';

  while (measure.width > width - 10) {
    fontSize -= 1;
    context.font = `700 ${fontSize}pt Oswald`;
    measure = context.measureText(upperText);
  }

  const sizeScale = fontSize / initialFontSize;
  context.lineWidth = 2 * sizeScale;

  context.strokeText(upperText, width / 2, height);
  context.fillText(upperText, width / 2, height);
}

export function drawClipText(
  context: OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D,
  options: ClipOptions,
  width: number,
  height: number,
) {
  drawText(context, options.texts.topText, width, 15, 'top');
  drawText(context, options.texts.bottomText, width, height - 5, 'bottom');
}

interface ClipTextOverlayProps {
  clip: Clip;
}

export function ClipTextOverlay({ clip }: ClipTextOverlayProps) {
  const gifCanvasRef = useRef<HTMLCanvasElement>(null);
  let frame = 0;

  useEffect(() => {
    const canvas = gifCanvasRef.current;
    const context = canvas?.getContext('2d') ?? null;
    if (canvas == null || context == null) return;

    const update = () => {
      context.clearRect(0, 0, canvas.width, canvas.height);
      drawClipText(context, clip.options, canvas.width, canvas.height);
      frame = requestAnimationFrame(update);
    };
    frame = requestAnimationFrame(update);
    return () => {
      cancelAnimationFrame(frame);
    };
  });

  return (
    <>
      <canvas
        width={240}
        height={240}
        ref={gifCanvasRef}
        className="transition-filter-transform absolute inset-0 z-2 size-full scale-[1.01] duration-500"
        aria-hidden="true"
      />
    </>
  );
}
