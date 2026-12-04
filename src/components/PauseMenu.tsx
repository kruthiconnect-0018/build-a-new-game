import { Music, Volume2, VolumeX } from 'lucide-react';

interface Props {
  muted: boolean;
  music: boolean;
  onResume: () => void;
  onRestart: () => void;
  onQuit: () => void;
  onMute: () => void;
  onMusic: () => void;
}

export function PauseMenu({ muted, music, onResume, onRestart, onQuit, onMute, onMusic }: Props) {
  const btn =
    'w-full cursor-pointer border border-slate-700/80 bg-slate-900/80 px-6 py-3 font-display text-sm tracking-[0.3em] text-slate-200 transition hover:border-cyan-400 hover:text-cyan-200';
  return (
    <div className="absolute inset-0 z-20 flex items-center justify-center bg-slate-950/75 px-4 backdrop-blur-sm">
      <div className="animate-rise w-full max-w-sm">
        <div className="text-center font-display text-[11px] tracking-[0.45em] text-cyan-300/80">SYSTEM HALTED</div>
        <h2 className="mt-1 text-center font-display text-4xl font-black tracking-wider text-white">PAUSED</h2>

        <div className="mt-7 flex flex-col gap-2.5">
          <button
            onClick={onResume}
            className="w-full cursor-pointer border border-cyan-300/80 bg-cyan-400/10 px-6 py-3 font-display text-sm font-bold tracking-[0.3em] text-cyan-100 shadow-[0_0_26px_-6px_rgba(61,242,255,0.8)] transition hover:bg-cyan-400/20"
          >
            RESUME
          </button>
          <button onClick={onRestart} className={btn}>
            RESTART
          </button>
          <div className="grid grid-cols-2 gap-2.5">
            <button onClick={onMute} className={`${btn} flex items-center justify-center gap-2 px-3`}>
              {muted ? <VolumeX className="h-4 w-4 text-rose-400" /> : <Volume2 className="h-4 w-4 text-cyan-300" />}
              {muted ? 'MUTED' : 'SOUND'}
            </button>
            <button onClick={onMusic} className={`${btn} flex items-center justify-center gap-2 px-3`}>
              <Music className={`h-4 w-4 ${music ? 'text-cyan-300' : 'text-slate-600'}`} />
              {music ? 'MUSIC' : 'NO MUSIC'}
            </button>
          </div>
          <button onClick={onQuit} className={btn}>
            QUIT TO TITLE
          </button>
        </div>

        <div className="mt-5 text-center text-[11px] tracking-[0.25em] text-slate-600">ESC TO RESUME</div>
      </div>
    </div>
  );
}
