import type { EnemyType } from './enemies';

export interface WavePlan {
  number: number;
  boss: boolean;
  /** 0 for the first boss, 1 for the second, and so on. */
  bossLevel: number;
  bossHp: number;
  /** Enemies still waiting to be spawned. */
  queue: EnemyType[];
  interval: number;
  burst: number;
  speedMul: number;
  maxAlive: number;
}

/** type, wave it first appears, spawn weight, budget cost */
const ROSTER: [EnemyType, number, number, number][] = [
  ['drone', 1, 5, 1],
  ['darter', 2, 3, 2],
  ['spitter', 3, 2.2, 3],
  ['splitter', 4, 1.8, 3],
  ['bomber', 6, 1.7, 3],
  ['brute', 7, 0.8, 5],
];

/** Chance that a regular enemy spawns armored (two cuts to kill), rising from wave 6. */
export function armorChance(n: number): number {
  return n <= 5 ? 0 : Math.min(0.8, (n - 5) * 0.07);
}

/** Chance that an armored enemy gets a second armor layer (three cuts), rising from wave 12. */
export function eliteChance(n: number): number {
  return n <= 11 ? 0 : Math.min(0.5, (n - 11) * 0.05);
}

/** One-line hints shown under the wave banner when a new threat first appears. */
export const WAVE_HINTS: Record<number, string> = {
  1: 'BLINK THROUGH ENEMIES  ·  KILLS REFUND YOUR CHARGE',
  2: 'DARTERS  ·  DODGE THE DASH LINE',
  3: 'SPITTERS  ·  BLINK THROUGH THEIR SHOTS',
  4: 'SPLITTERS',
  6: 'BOMBERS  ·  ARMORED FOES WEAR A WHITE RING AND TAKE TWO CUTS',
  7: 'BRUTES  ·  THEY SHRUG OFF THE FIRST CUT',
};

function shuffle<T>(arr: T[]): T[] {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const t = arr[i];
    arr[i] = arr[j];
    arr[j] = t;
  }
  return arr;
}

export function buildWave(n: number): WavePlan {
  const boss = n % 5 === 0;
  const bossLevel = Math.max(0, Math.floor(n / 5) - 1);

  // The cubic term only matters deep into a run, where it keeps pressure on upgraded players.
  let budget = 6 + 4 * n + 0.6 * n * n + 0.02 * n * n * n;
  if (boss) budget = Math.min(34 + 12 * bossLevel, budget * 0.5);

  // Brutes (which shrug off a single cut) become steadily more common.
  const weightOf = (r: [EnemyType, number, number, number]): number => r[2] + (r[0] === 'brute' ? n * 0.08 : 0);
  const roster = ROSTER.filter((r) => r[1] <= n);
  const queue: EnemyType[] = [];
  let guard = 0;
  while (budget > 0 && guard++ < 600) {
    let total = 0;
    for (const r of roster) total += weightOf(r);
    let roll = Math.random() * total;
    let chosen = roster[0];
    for (const r of roster) {
      roll -= weightOf(r);
      if (roll <= 0) {
        chosen = r;
        break;
      }
    }
    queue.push(chosen[0]);
    budget -= chosen[3];
  }
  shuffle(queue);

  return {
    number: n,
    boss,
    bossLevel,
    bossHp: 22 + bossLevel * 16,
    queue,
    interval: Math.max(0.7, 2.6 - n * 0.09),
    burst: Math.min(10, 2 + Math.floor(n / 2.5)),
    speedMul: Math.min(1.8, 1 + 0.03 * (n - 1)),
    maxAlive: Math.min(200, 12 + n * 6),
  };
}
