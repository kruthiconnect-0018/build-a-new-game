import type { RunStats } from '../game/types';
import { UPGRADES } from '../game/upgrades';
import { UpgradeIcon } from './UpgradeIcon';

interface Props {
  stats: RunStats;
  newBest: boolean;
  best: number;
  onRetry: () => void;
  onTitle: () => void;
}

function clock(seconds: number): string {
  const s = Math.floor(seconds);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export function GameOver({ stats, newBest, best, onRetry, onTitle }: Props) {
  const owned = UPGRADES.filter((u) => (stats.upgrades[u.id] ?? 0) > 0);
  const cells: [string, string][] = [
    ['WAVE', String(stats.wave)],
    ['KILLS', stats.kills.toLocaleString()],
    ['BEST CHAIN', String(stats.bestCombo)],
    ['BEST MULTI-KILL', String(stats.bestMulti)],
    ['BLINKS', stats.blinks.toLocaleString()],
    ['TIME', clock(stats.time)],
  ];
  return (
    <div className="absolute inset-0 z-20 flex items-center justify-center overflow-y-auto bg-slate-950/80 px-4 py-6 backdrop-blur-sm">
      <div className="animate-rise w-full max-w-lg text-center">
        <div className="font-display text-[11px] tracking-[0.5em] text-rose-400/90">SIGNAL LOST</div>
        <h2 className="mt-1 font-display text-4xl font-black tracking-wider text-white sm:text-5xl">GAME OVER</h2>

        <div className="mt-6 border border-slate-800 bg-slate-900/80 p-5">
          <div className="text-[11px] tracking-[0.35em] text-slate-500">SCORE</div>
          <div className="font-display text-4xl font-black tabular-nums text-white sm:text-5xl">
            {stats.score.toLocaleString()}
          </div>
          {newBest ? (
            <div className="mt-1 font-display text-xs tracking-[0.35em] text-amber-300 drop-shadow-[0_0_10px_rgba(255,200,60,0.8)]">
              NEW BEST
            </div>
          ) : (
            <div className="mt-1 font-display text-xs tracking-[0.25em] text-slate-500">BEST {best.toLocaleString()}</div>
          )}

          <div className="mt-5 grid grid-cols-3 gap-3 border-t border-slate-800 pt-4">
            {cells.map(([label, value]) => (
              <div key={label}>
                <div className="text-[10px] tracking-[0.25em] text-slate-500">{label}</div>
                <div className="mt-0.5 font-display text-lg font-bold text-slate-100">{value}</div>
              </div>
            ))}
          </div>

          {owned.length > 0 && (
            <div className="mt-4 flex flex-wrap justify-center gap-2 border-t border-slate-800 pt-4">
              {owned.map((u) => (
                <div
                  key={u.id}
                  title={u.name}
                  style={{ color: u.accent }}
                  className="flex items-center gap-1 border border-slate-700/80 bg-slate-950/60 px-2 py-1"
                >
                  <UpgradeIcon id={u.id} className="h-3.5 w-3.5" />
                  <span className="font-display text-[11px]">{stats.upgrades[u.id]}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="mt-6 flex flex-col gap-2.5 sm:flex-row">
          <button
            onClick={onRetry}
            className="flex-1 cursor-pointer border border-cyan-300/80 bg-cyan-400/10 px-6 py-3 font-display text-sm font-bold tracking-[0.3em] text-cyan-100 shadow-[0_0_26px_-6px_rgba(61,242,255,0.8)] transition hover:bg-cyan-400/20"
          >
            RETRY
          </button>
          <button
            onClick={onTitle}
            className="flex-1 cursor-pointer border border-slate-700/80 bg-slate-900/80 px-6 py-3 font-display text-sm tracking-[0.3em] text-slate-200 transition hover:border-cyan-400 hover:text-cyan-200"
          >
            TITLE
          </button>
        </div>
        <div className="mt-4 text-[11px] tracking-[0.25em] text-slate-600">ENTER TO RETRY</div>
      </div>
    </div>
  );
}
