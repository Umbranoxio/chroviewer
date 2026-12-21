import { useRef, useState, type PointerEvent as ReactPointerEvent, type Ref } from 'react';

import { useTranslations } from 'use-intl';

import type { OrthoCamera } from '../../../core/viewer-settings';

import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';

import { cn, type CssVars } from '@/lib/utils';

interface ReplayOrthoOverlayProps {
  camera: OrthoCamera;
  label: string;
  overlayRef: Ref<HTMLButtonElement>;
  onChange: (camera: OrthoCamera) => void;
}

interface DragStart {
  clientX: number;
  clientY: number;
  freeWidth: number;
  freeHeight: number;
}

export function ReplayOrthoOverlay({ camera, label, overlayRef, onChange }: ReplayOrthoOverlayProps) {
  const t = useTranslations('settings.camera');
  const [controlsVisible, setControlsVisible] = useState(false);
  const [dragged, setDragged] = useState<{ x: number; y: number } | null>(null);
  const dragStartRef = useRef<DragStart | null>(null);
  const sectionRef = useRef<HTMLElement>(null);
  const { x, y } = dragged ?? camera;
  const style: CssVars<'--ortho-x' | '--ortho-y'> = {
    '--ortho-x': `${String(x * 100)}%`,
    '--ortho-y': `${String(y * 100)}%`,
  };

  function startDrag(event: ReactPointerEvent<HTMLElement>) {
    const section = sectionRef.current;
    const stage = section?.offsetParent;
    if (event.button !== 0 || section === null || stage === null || stage === undefined) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    dragStartRef.current = {
      clientX: event.clientX,
      clientY: event.clientY,
      freeWidth: stage.clientWidth - section.offsetWidth,
      freeHeight: stage.clientHeight - section.offsetHeight,
    };
  }

  function drag(event: ReactPointerEvent) {
    const start = dragStartRef.current;
    if (start === null) return;
    const deltaX = event.clientX - start.clientX;
    const deltaY = event.clientY - start.clientY;
    if (dragged === null && Math.hypot(deltaX, deltaY) < 4) return;
    setDragged({
      x: movedFraction(camera.x, deltaX, start.freeWidth),
      y: movedFraction(camera.y, deltaY, start.freeHeight),
    });
  }

  function endDrag(event: ReactPointerEvent) {
    if (dragStartRef.current === null) return;
    dragStartRef.current = null;
    if (dragged !== null) onChange({ ...camera, ...dragged });
    else if (event.pointerType !== 'mouse') setControlsVisible((visible) => !visible);
    setDragged(null);
  }

  return (
    <section
      ref={sectionRef}
      className="absolute top-(--ortho-y) left-(--ortho-x) z-20 w-96 max-w-[45%] -translate-x-(--ortho-x) -translate-y-(--ortho-y) @max-2xl/stage:max-w-[60%]"
      style={style}
      onPointerEnter={(event) => {
        if (event.pointerType === 'mouse') setControlsVisible(true);
      }}
      onPointerLeave={(event) => {
        if (event.pointerType === 'mouse') setControlsVisible(false);
      }}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setControlsVisible(false);
      }}
    >
      <button
        ref={overlayRef}
        className={cn(
          'border-foreground/0 hover:border-foreground/25 focus-visible:border-ring block aspect-4/3 w-full touch-none rounded-lg border bg-transparent p-0 outline-none',
          dragged === null ? 'cursor-grab' : 'border-foreground/25 cursor-grabbing',
        )}
        type="button"
        aria-label={label}
        aria-expanded={controlsVisible}
        onPointerDown={startDrag}
        onPointerMove={drag}
        onPointerUp={endDrag}
        onPointerCancel={() => {
          dragStartRef.current = null;
          setDragged(null);
        }}
        onClick={(event) => {
          if (event.detail === 0) setControlsVisible((visible) => !visible);
        }}
      />
      <ToggleGroup<OrthoCamera['view']>
        className={cn(
          'absolute bottom-2 left-1/2 -translate-x-1/2',
          (!controlsVisible || dragged !== null) && 'pointer-events-none invisible',
        )}
        variant="floating"
        value={[camera.view]}
        aria-label={t('orthographicViewLabel')}
        onValueChange={([view]) => {
          if (view !== undefined) onChange({ ...camera, view });
        }}
      >
        <ToggleGroupItem value="left">{t('leftView')}</ToggleGroupItem>
        <ToggleGroupItem value="back">{t('backView')}</ToggleGroupItem>
        <ToggleGroupItem value="right">{t('rightView')}</ToggleGroupItem>
      </ToggleGroup>
    </section>
  );
}

function movedFraction(start: number, delta: number, free: number) {
  if (free <= 0) return start;
  return Number(Math.min(Math.max(start + delta / free, 0), 1).toFixed(4));
}
