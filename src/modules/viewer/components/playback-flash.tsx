import { Pause, Play } from 'lucide-react';

export function PlaybackFlash({ playing }: { playing: boolean }) {
  const Icon = playing ? Play : Pause;
  return (
    <div
      className="animate-out fade-out zoom-out-150 fill-mode-forwards pointer-events-none absolute inset-0 z-20 m-auto flex size-18 items-center justify-center rounded-full bg-black/65 duration-500 motion-reduce:hidden"
      aria-hidden="true"
    >
      <Icon className="size-7 fill-current" />
    </div>
  );
}
