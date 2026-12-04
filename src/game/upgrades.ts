export type UpgradeId =
  | 'cell'
  | 'quick'
  | 'long'
  | 'wide'
  | 'legs'
  | 'plating'
  | 'shock'
  | 'arc'
  | 'echo'
  | 'mirror'
  | 'magnet'
  | 'wind'
  | 'aegis'
  | 'focus'
  | 'overclock';

export type UpgradeLevels = Partial<Record<UpgradeId, number>>;

export interface Stats {
  maxCharges: number;
  recharge: number;
  blinkDist: number;
  bladeR: number;
  speed: number;
  maxHp: number;
  shock: number;
  arc: number;
  echo: number;
  mirror: number;
  magnet: number;
  wind: number;
  aegis: number;
  focus: number;
  overclock: number;
}

export const BASE_STATS: Stats = {
  maxCharges: 2,
  recharge: 1.5,
  blinkDist: 330,
  bladeR: 18,
  speed: 350,
  maxHp: 4,
  shock: 0,
  arc: 0,
  echo: 0,
  mirror: 0,
  magnet: 0,
  wind: 0,
  aegis: 0,
  focus: 0,
  overclock: 0,
};

export interface UpgradeDef {
  id: UpgradeId;
  name: string;
  max: number;
  /** Relative chance of being offered. */
  weight: number;
  accent: string;
  /** Description shown for the given next level. */
  desc: (next: number) => string;
}

export const UPGRADES: UpgradeDef[] = [
  { id: 'cell', name: 'Extra Cell', max: 3, weight: 1.2, accent: '#3df2ff', desc: () => 'Hold +1 blink charge.' },
  {
    id: 'quick',
    name: 'Quick Charge',
    max: 4,
    weight: 1.1,
    accent: '#3df2ff',
    desc: () => 'Blink charges recharge 20% faster.',
  },
  { id: 'long', name: 'Long Blink', max: 3, weight: 1, accent: '#7ab8ff', desc: () => 'Blink travels 18% farther.' },
  { id: 'wide', name: 'Wide Edge', max: 3, weight: 1, accent: '#7ab8ff', desc: () => 'Your slash cuts 30% wider.' },
  { id: 'legs', name: 'Servo Legs', max: 3, weight: 0.9, accent: '#7ab8ff', desc: () => 'Move 10% faster.' },
  {
    id: 'plating',
    name: 'Plating',
    max: 3,
    weight: 1.1,
    accent: '#ff6b81',
    desc: () => '+1 max integrity, and repair 1 now.',
  },
  {
    id: 'shock',
    name: 'Shockwave',
    max: 3,
    weight: 1,
    accent: '#ffb347',
    desc: (n) =>
      n === 1
        ? 'Blink kills detonate, damaging nearby enemies.'
        : n === 2
          ? 'Shockwaves reach farther.'
          : 'Shockwaves deal double damage.',
  },
  {
    id: 'arc',
    name: 'Arc Chain',
    max: 3,
    weight: 1,
    accent: '#bff6ff',
    desc: (n) => `Blink kills arc lightning to ${n} nearby ${n === 1 ? 'enemy' : 'enemies'}.`,
  },
  {
    id: 'echo',
    name: 'Afterimage',
    max: 3,
    weight: 0.9,
    accent: '#c9a6ff',
    desc: (n) => (n === 1 ? 'An echo slashes where you blinked from, a moment later.' : 'The echo slash reaches farther.'),
  },
  {
    id: 'mirror',
    name: 'Mirror Edge',
    max: 3,
    weight: 0.9,
    accent: '#8ef5c8',
    desc: (n) =>
      n === 1
        ? 'Blink through bullets to send them back at enemies.'
        : n === 2
          ? 'Reflected shots hit harder.'
          : 'Reflected shots pierce through enemies.',
  },
  {
    id: 'magnet',
    name: 'Magnet',
    max: 2,
    weight: 0.7,
    accent: '#ffd23d',
    desc: () => 'Pull in shards from much farther away.',
  },
  {
    id: 'wind',
    name: 'Second Wind',
    max: 3,
    weight: 0.9,
    accent: '#7dffb0',
    desc: (n) => `Every ${[30, 22, 15][n - 1]} kills repair 1 integrity.`,
  },
  {
    id: 'aegis',
    name: 'Aegis',
    max: 3,
    weight: 0.9,
    accent: '#ffd98a',
    desc: (n) => `A shield absorbs one hit, then recharges in ${[20, 14, 9][n - 1]}s.`,
  },
  {
    id: 'focus',
    name: 'Flow State',
    max: 3,
    weight: 0.9,
    accent: '#ffffff',
    desc: (n) =>
      n === 1
        ? 'A blink that kills 3+ enemies slows time and refills every charge.'
        : 'Flow State slow-motion lasts longer.',
  },
  {
    id: 'overclock',
    name: 'Overclock',
    max: 3,
    weight: 0.8,
    accent: '#ffd23d',
    desc: () => 'Overdrive lasts 2s longer and charges 30% faster.',
  },
];

export function computeStats(up: UpgradeLevels): Stats {
  const l = (id: UpgradeId): number => up[id] ?? 0;
  return {
    maxCharges: BASE_STATS.maxCharges + l('cell'),
    recharge: BASE_STATS.recharge * Math.pow(0.8, l('quick')),
    blinkDist: BASE_STATS.blinkDist * (1 + 0.18 * l('long')),
    bladeR: BASE_STATS.bladeR * (1 + 0.3 * l('wide')),
    speed: BASE_STATS.speed * (1 + 0.1 * l('legs')),
    maxHp: BASE_STATS.maxHp + l('plating'),
    shock: l('shock'),
    arc: l('arc'),
    echo: l('echo'),
    mirror: l('mirror'),
    magnet: l('magnet'),
    wind: l('wind'),
    aegis: l('aegis'),
    focus: l('focus'),
    overclock: l('overclock'),
  };
}

/** Pick up to n distinct upgrades that are not maxed yet, weighted by their `weight`. */
export function rollUpgrades(up: UpgradeLevels, n: number): UpgradeDef[] {
  const pool = UPGRADES.filter((u) => (up[u.id] ?? 0) < u.max);
  const out: UpgradeDef[] = [];
  while (out.length < n && pool.length > 0) {
    let total = 0;
    for (const u of pool) total += u.weight;
    let r = Math.random() * total;
    let idx = 0;
    for (let i = 0; i < pool.length; i++) {
      r -= pool[i].weight;
      if (r <= 0) {
        idx = i;
        break;
      }
    }
    out.push(pool[idx]);
    pool.splice(idx, 1);
  }
  return out;
}
