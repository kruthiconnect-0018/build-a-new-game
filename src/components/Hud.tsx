import { Heart, HeartPulse, Pause, Shield, Volume2, VolumeX } from 'lucide-react';
import type { HudState } from '../game/types';
import { cn } from '../utils/cn';

interface Props {
  hud: HudState;
  muted: boolean;
  onPause: () => void;
  onMute: () => void;
}

/** In-game overlay. The canvas hides the OS cursor while playing, so buttons restore it on hover. */
export function Hud({ hud, muted, onPause, onMute }: Props) {
  const od = hud.odActive;
  return (
    <div className="pointer-events-none absolute inset-0 z-10 flex flex-col justify-between p-3 sm:p-5">
      {/* Scrims keep the HUD readable over bright walls, bullets and bosses. */}
      <div className="absolute inset-x-0 top-0 h-24 bg-gradient-to-b from-[#04050b]/85 to-transparent" />
      <div className="absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-[#04050b]/80 to-transparent" />

      <div className="relative flex items-start justify-between gap-2">
        {/* Vitals */}
        <div className="flex flex-col gap-2">
          <div className="flex items-center gap-1">
            {Array.from({ length: hud.maxHp }, (_, i) => (
              <Heart
                key={i}
                className={cn(
                  'h-5 w-5 transition-all sm:h-6 sm:w-6',
                  i < hud.hp
                    ? 'fill-rose-500 text-rose-400 drop-shadow-[0_0_8px_rgba(255,60,110,0.9)]'
                    : 'text-slate-600/70',
                )}
              />
            ))}
            {hud.shield && (
              <Shield className="ml-1 h-5 w-5 fill-amber-300/30 text-amber-300 drop-shadow-[0_0_8px_rgba(255,210,90,0.9)] sm:h-6 sm:w-6" />
            )}
          </div>

          <div className="flex items-center gap-1.5">
            {Array.from({ length: hud.maxCharges }, (_, i) => {
              const full = od || i < hud.charges;
              const part = !od && i === hud.charges ? hud.recharge : 0;
              return (
                <div
                  key={i}
                  className={cn(
                    'relative h-2.5 w-7 -skew-x-12 overflow-hidden border bg-slate-900/80 sm:w-10',
                    od ? 'border-amber-300/60' : 'border-cyan-400/40',
                  )}
                >
                  <div
                    className={cn(
                      'absolute inset-y-0 left-0',
                      od ? 'bg-amber-300 shadow-[0_0_10px_#fcd34d]' : 'bg-cyan-300 shadow-[0_0_10px_#67e8f9]',
                    )}
                    style={{ width: `${(full ? 1 : part) * 100}%`, opacity: full ? 1 : 0.45 }}
                  />
                </div>
              );
            })}
          </div>

          {hud.wind >= 0 && (
            <div className="flex items-center gap-1.5 text-emerald-300/80">
              <HeartPulse className="h-3.5 w-3.5" />
              <div className="h-1 w-16 overflow-hidden bg-slate-800">
                <div className="h-full bg-emerald-400" style={{ width: `${hud.wind * 100}%` }} />
              </div>
            </div>
          )}
        </div>

        {/* Wave and boss bar */}
        <div className="flex flex-col items-center">
          <div className="font-display text-[11px] tracking-[0.3em] text-cyan-200/80 sm:text-sm">
            WAVE <span className="font-bold text-white">{hud.wave}</span>
          </div>
          {hud.boss !== null && (
            <div className="mt-1.5 h-2.5 w-36 border border-rose-500/50 bg-slate-900/90 sm:w-80">
              <div
                className="h-full bg-gradient-to-r from-rose-500 to-amber-400 shadow-[0_0_12px_rgba(255,60,100,0.8)] transition-[width] duration-150"
                style={{ width: `${hud.boss * 100}%` }}
              />
            </div>
          )}
        </div>

        {/* Score and buttons */}
        <div className="flex items-start gap-2 sm:gap-3">
          <div className="text-right">
            <div className="font-display text-xl font-bold tabular-nums text-white sm:text-3xl">
              {hud.score.toLocaleString()}
            </div>
            <div
              className={cn(
                'font-display text-xs sm:text-sm',
                hud.mult > 1 ? 'text-amber-300 drop-shadow-[0_0_8px_rgba(255,200,60,0.7)]' : 'text-slate-500',
              )}
            >
              x{hud.mult}
              {hud.combo > 0 && <span className="ml-2 text-[10px] text-slate-400 sm:text-xs">{hud.combo} CHAIN</span>}
            </div>
            <div className="ml-auto mt-1 h-1 w-20 overflow-hidden bg-slate-800/80 sm:w-28">
              <div className="h-full bg-amber-300" style={{ width: `${hud.comboFrac * 100}%` }} />
            </div>
          </div>
          <div className="pointer-events-auto flex flex-col gap-1.5">
            <button
              onClick={(e) => {
                e.currentTarget.blur();
                onPause();
              }}
              aria-label="Pause"
              className="cursor-pointer border border-slate-700/80 bg-slate-900/80 p-1.5 text-slate-300 transition hover:border-cyan-400 hover:text-cyan-300"
            >
              <Pause className="h-4 w-4" />
            </button>
            <button
              onClick={(e) => {
                e.currentTarget.blur();
                onMute();
              }}
              aria-label={muted ? 'Unmute' : 'Mute'}
              className="cursor-pointer border border-slate-700/80 bg-slate-900/80 p-1.5 text-slate-300 transition hover:border-cyan-400 hover:text-cyan-300"
            >
              {muted ? <VolumeX className="h-4 w-4 text-rose-400" /> : <Volume2 className="h-4 w-4" />}
            </button>
          </div>
        </div>
      </div>

      {/* Overdrive */}
      <div className="relative flex justify-center">
        <div className="w-52 sm:w-80">
          <div
            className={cn(
              'mb-1 text-center font-display text-[10px] tracking-[0.4em] sm:text-[11px]',
              od ? 'animate-pulse text-amber-300 drop-shadow-[0_0_8px_rgba(255,200,60,0.9)]' : 'text-slate-500',
            )}
          >
            OVERDRIVE
          </div>
          <div className="h-1.5 -skew-x-12 overflow-hidden border border-amber-400/30 bg-slate-900/80">
            <div
              className={cn(
                'h-full',
                od ? 'bg-amber-300 shadow-[0_0_14px_#fcd34d]' : 'bg-gradient-to-r from-amber-500/70 to-amber-300',
              )}
              style={{ width: `${(od ? hud.odFrac : hud.overdrive) * 100}%` }}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
