import type { CSSProperties } from 'react';
import type { UpgradeDef, UpgradeLevels } from '../game/upgrades';
import { UpgradeIcon } from './UpgradeIcon';

interface Props {
  choices: UpgradeDef[];
  levels: UpgradeLevels;
  wave: number;
  onPick: (u: UpgradeDef) => void;
}

export function UpgradePicker({ choices, levels, wave, onPick }: Props) {
  return (
    <div className="absolute inset-0 z-20 flex flex-col items-center justify-center overflow-y-auto bg-slate-950/70 px-4 py-6 backdrop-blur-sm">
      <div className="animate-rise flex w-full max-w-4xl flex-col items-center">
        <div className="font-display text-[11px] tracking-[0.45em] text-cyan-300/80 sm:text-xs">WAVE {wave} CLEARED</div>
        <h2 className="mt-1.5 font-display text-2xl font-bold tracking-wide text-white sm:text-4xl">CHOOSE AN UPGRADE</h2>

        <div className="mt-6 grid w-full grid-cols-1 gap-3 sm:mt-8 sm:grid-cols-3 sm:gap-5">
          {choices.map((u, i) => {
            const lvl = levels[u.id] ?? 0;
            return (
              <button
                key={u.id}
                onClick={(e) => {
                  e.currentTarget.blur();
                  onPick(u);
                }}
                style={{ '--accent': u.accent } as CSSProperties}
                className="group relative flex cursor-pointer items-center gap-4 overflow-hidden border border-slate-700/80 bg-slate-900/90 p-4 text-left transition-all hover:-translate-y-1 hover:border-[var(--accent)] hover:shadow-[0_0_30px_-6px_var(--accent)] sm:flex-col sm:items-start sm:gap-3 sm:p-6"
              >
                <div className="flex h-12 w-12 shrink-0 items-center justify-center border border-[var(--accent)]/40 bg-slate-950/70 text-[var(--accent)] transition group-hover:scale-105 sm:h-14 sm:w-14">
                  <UpgradeIcon id={u.id} className="h-6 w-6 sm:h-7 sm:w-7" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="font-display text-base font-bold tracking-wide text-white sm:text-lg">{u.name}</div>
                  <div className="mt-1 flex gap-1">
                    {Array.from({ length: u.max }, (_, j) => (
                      <span
                        key={j}
                        className={
                          j < lvl
                            ? 'h-1.5 w-4 bg-[var(--accent)]'
                            : j === lvl
                              ? 'h-1.5 w-4 bg-[var(--accent)]/45'
                              : 'h-1.5 w-4 bg-slate-700'
                        }
                      />
                    ))}
                  </div>
                  <p className="mt-2 text-sm leading-snug text-slate-300">{u.desc(lvl + 1)}</p>
                </div>
                <span className="hidden font-display text-xs text-slate-600 transition group-hover:text-[var(--accent)] sm:block">
                  {i + 1}
                </span>
              </button>
            );
          })}
        </div>

        <div className="mt-5 hidden text-xs tracking-[0.3em] text-slate-500 sm:block">PRESS 1 · 2 · 3</div>
      </div>
    </div>
  );
}
