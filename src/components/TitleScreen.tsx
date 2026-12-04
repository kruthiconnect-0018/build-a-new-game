import { Crosshair, Move, Zap } from 'lucide-react';

interface Props {
  best: { score: number; wave: number };
  touch: boolean;
  onStart: () => void;
}

export function TitleScreen({ best, touch, onStart }: Props) {
  return (
    <div className="absolute inset-0 z-10 flex flex-col items-center justify-center overflow-y-auto bg-gradient-to-b from-slate-950/35 via-slate-950/60 to-slate-950/90 px-4 py-6 text-center">
      <div className="animate-rise flex w-full max-w-4xl flex-col items-center">
        <div className="font-display text-[10px] tracking-[0.5em] text-cyan-300/70 sm:text-xs">
          A NEON DASH-SLASH ARENA
        </div>
        <h1 className="mt-3 font-display text-5xl font-black leading-none tracking-tight sm:text-7xl md:text-8xl">
          <span className="bg-gradient-to-r from-cyan-300 via-sky-200 to-white bg-clip-text text-transparent drop-shadow-[0_0_22px_rgba(61,242,255,0.65)]">
            BLINK
          </span>
          <span className="bg-gradient-to-r from-white via-fuchsia-300 to-rose-400 bg-clip-text text-transparent drop-shadow-[0_0_22px_rgba(255,61,113,0.6)]">
            BLADE
          </span>
        </h1>
        <p className="mt-3 font-display text-xs tracking-[0.45em] text-slate-300/90 sm:text-sm">DASH · SLASH · CHAIN</p>

        <button
          onClick={onStart}
          className="animate-glow mt-7 cursor-pointer border border-cyan-300/80 bg-cyan-400/10 px-10 py-3 font-display text-base font-bold tracking-[0.3em] text-cyan-100 shadow-[0_0_34px_-4px_rgba(61,242,255,0.75)] transition hover:bg-cyan-400/20 sm:mt-9 sm:px-14 sm:py-4 sm:text-lg"
        >
          START
        </button>
        <div className="mt-2.5 text-[11px] tracking-[0.3em] text-slate-500">{touch ? 'TAP TO BEGIN' : 'CLICK OR PRESS ENTER'}</div>

        {best.score > 0 && (
          <div className="mt-4 font-display text-xs tracking-[0.25em] text-amber-300/90">
            BEST {best.score.toLocaleString()} <span className="text-slate-500">·</span> WAVE {best.wave}
          </div>
        )}

        <div className="mt-7 grid w-full grid-cols-1 gap-3 text-left sm:mt-9 sm:grid-cols-3">
          <div className="border border-slate-800 bg-slate-900/70 p-4">
            <div className="flex items-center gap-2 font-display text-xs tracking-[0.25em] text-cyan-300">
              <Move className="h-4 w-4" /> MOVE
            </div>
            <p className="mt-2 text-sm text-slate-300">
              {touch ? 'Drag on the left half of the screen.' : 'WASD or arrow keys.'}
            </p>
          </div>
          <div className="border border-slate-800 bg-slate-900/70 p-4">
            <div className="flex items-center gap-2 font-display text-xs tracking-[0.25em] text-amber-300">
              <Zap className="h-4 w-4" /> BLINK
            </div>
            <p className="mt-2 text-sm text-slate-300">
              {touch
                ? 'Swipe on the right half to dash that way, or tap to auto-aim.'
                : 'Click to dash at the cursor. Space or Shift dashes where you are moving.'}
            </p>
          </div>
          <div className="border border-slate-800 bg-slate-900/70 p-4">
            <div className="flex items-center gap-2 font-display text-xs tracking-[0.25em] text-rose-300">
              <Crosshair className="h-4 w-4" /> CHAIN
            </div>
            <p className="mt-2 text-sm text-slate-300">
              Blink through enemies to cut them down. Every kill hands the charge straight back.
            </p>
          </div>
        </div>

        {!touch && <div className="mt-6 text-[11px] tracking-[0.25em] text-slate-600">ESC PAUSE · M MUTE</div>}
      </div>
    </div>
  );
}
