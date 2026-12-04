import type { EnemyType } from './enemies';
import type { UpgradeId } from './upgrades';

export type Phase = 'title' | 'playing' | 'upgrade' | 'paused' | 'gameover';

export interface Dash {
  t: number;
  dur: number;
  sx: number;
  sy: number;
  /** Previous position, for swept collision. */
  px: number;
  py: number;
  dx: number;
  dy: number;
  dist: number;
  hit: Set<number>;
  kills: number;
}

export interface Player {
  x: number;
  y: number;
  vx: number;
  vy: number;
  aimX: number;
  aimY: number;
  aimAngle: number;
  hp: number;
  charges: number;
  rechargeT: number;
  invuln: number;
  blinkCooldown: number;
  hurtT: number;
  dash: Dash | null;
  blinkBuf: number;
  bufX: number;
  bufY: number;
  shield: boolean;
  shieldT: number;
  windCount: number;
  dead: boolean;
}

export function makePlayer(): Player {
  return {
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    aimX: 1,
    aimY: 0,
    aimAngle: 0,
    hp: 4,
    charges: 2,
    rechargeT: 0,
    invuln: 0,
    blinkCooldown: 0,
    hurtT: 0,
    dash: null,
    blinkBuf: 0,
    bufX: 0,
    bufY: 0,
    shield: false,
    shieldT: 0,
    windCount: 0,
    dead: false,
  };
}

export interface Bullet {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  life: number;
  friendly: boolean;
  pierce: boolean;
  dmg: number;
  dead: boolean;
}

export interface Shard {
  x: number;
  y: number;
  vx: number;
  vy: number;
  age: number;
  dead: boolean;
}

export interface Rift {
  x: number;
  y: number;
  type: EnemyType;
  t: number;
  dur: number;
  boss: boolean;
}

export type BlastKind = 'shock' | 'bomb' | 'echo';

export interface Blast {
  x: number;
  y: number;
  r: number;
  dmg: number;
  delay: number;
  total: number;
  kind: BlastKind;
  /** Blast the player triggered; these never hurt the player. */
  playerMade: boolean;
}

export interface Banner {
  title: string;
  sub: string;
  t: number;
  dur: number;
  color: string;
}

export interface RunStats {
  score: number;
  wave: number;
  kills: number;
  bestCombo: number;
  bestMulti: number;
  time: number;
  blinks: number;
  upgrades: Partial<Record<UpgradeId, number>>;
}

export interface HudState {
  hp: number;
  maxHp: number;
  charges: number;
  maxCharges: number;
  recharge: number;
  score: number;
  combo: number;
  mult: number;
  comboFrac: number;
  wave: number;
  overdrive: number;
  odActive: boolean;
  odFrac: number;
  shield: boolean;
  /** Boss health fraction, or null when no boss is alive. */
  boss: number | null;
  /** Second Wind progress (0..1), or -1 when the upgrade is not owned. */
  wind: number;
}

export const EMPTY_HUD: HudState = {
  hp: 4,
  maxHp: 4,
  charges: 2,
  maxCharges: 2,
  recharge: 1,
  score: 0,
  combo: 0,
  mult: 1,
  comboFrac: 0,
  wave: 1,
  overdrive: 0,
  odActive: false,
  odFrac: 0,
  shield: false,
  boss: null,
  wind: -1,
};
