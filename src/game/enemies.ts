import { rand, TAU } from './util';

export type EnemyType = 'drone' | 'darter' | 'spitter' | 'splitter' | 'mite' | 'bomber' | 'brute' | 'boss';

export interface EnemyDef {
  r: number;
  hp: number;
  speed: number;
  score: number;
  /** Shards dropped on death. */
  shards: number;
  color: string;
  /** Overdrive gained on kill. */
  od: number;
  big: boolean;
}

export const ENEMY_DEFS: Record<EnemyType, EnemyDef> = {
  drone: { r: 17, hp: 1, speed: 132, score: 10, shards: 1, color: '#ff3d71', od: 0.012, big: false },
  darter: { r: 15, hp: 1, speed: 150, score: 20, shards: 1, color: '#ff9f1c', od: 0.016, big: false },
  spitter: { r: 19, hp: 1, speed: 105, score: 30, shards: 2, color: '#c8f03c', od: 0.02, big: false },
  splitter: { r: 24, hp: 1, speed: 100, score: 30, shards: 2, color: '#b66dff', od: 0.02, big: false },
  mite: { r: 11, hp: 1, speed: 195, score: 5, shards: 0, color: '#d0a0ff', od: 0.006, big: false },
  bomber: { r: 21, hp: 1, speed: 165, score: 30, shards: 2, color: '#ff5a36', od: 0.02, big: false },
  brute: { r: 33, hp: 3, speed: 92, score: 80, shards: 4, color: '#ff2e93', od: 0.04, big: true },
  boss: { r: 64, hp: 30, speed: 62, score: 1500, shards: 16, color: '#ff3355', od: 0.3, big: true },
};

export interface Enemy {
  id: number;
  type: EnemyType;
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  hp: number;
  maxHp: number;
  speed: number;
  age: number;
  flash: number;
  stagger: number;
  /** Knockback velocity. */
  kx: number;
  ky: number;
  /** Extra layers of armor (0, 1 or 2). Each layer takes one more cut, and a wounding blink refunds no charge. */
  armor: number;
  dead: boolean;
  /** Seconds until a forced death (boss chain kill); negative when not doomed. */
  doom: number;
  state: number;
  stateT: number;
  dirX: number;
  dirY: number;
  seed: number;
  /** Free per-type scratch values. */
  aux: number;
  aux2: number;
  aux3: number;
}

export function makeEnemy(id: number, type: EnemyType, x: number, y: number, speedMul: number, hp?: number): Enemy {
  const d = ENEMY_DEFS[type];
  const h = hp ?? d.hp;
  return {
    id,
    type,
    x,
    y,
    vx: 0,
    vy: 0,
    r: d.r,
    hp: h,
    maxHp: h,
    speed: d.speed * speedMul,
    age: 0,
    flash: 0,
    stagger: 0,
    kx: 0,
    ky: 0,
    armor: 0,
    dead: false,
    doom: -1,
    state: 0,
    stateT: type === 'boss' ? 2 : rand(0.6, 2),
    dirX: 1,
    dirY: 0,
    seed: rand(0, TAU),
    aux: Math.random() < 0.5 ? 1 : -1,
    aux2: 0,
    aux3: 0,
  };
}
