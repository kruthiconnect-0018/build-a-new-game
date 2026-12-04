// Headless smoke test: bots play the real engine for many simulated minutes.
// It catches runtime exceptions, NaNs and stuck states without needing a browser,
// and doubles as a rough difficulty probe (see the trial tables at the bottom).
//
//   npx tsx scripts/smoke.ts

import { AudioEngine } from '../src/game/audio';
import { Game } from '../src/game/game';
import type { Phase } from '../src/game/types';

function fakeCtx(): CanvasRenderingContext2D {
  const store: Record<string, unknown> = {};
  const noop = (): void => undefined;
  const gradient = { addColorStop: noop };
  const special: Record<string, unknown> = {
    createRadialGradient: () => gradient,
    createLinearGradient: () => gradient,
  };
  return new Proxy(store, {
    get(t, key) {
      const k = key as string;
      if (k in t) return t[k];
      if (k in special) return special[k];
      return noop;
    },
    set(t, key, value) {
      t[key as string] = value;
      return true;
    },
  }) as unknown as CanvasRenderingContext2D;
}

const canvas = { width: 0, height: 0, getContext: () => fakeCtx() } as unknown as HTMLCanvasElement;
const audio = new AudioEngine();
const game = new Game(canvas, audio);

const DT = 1 / 60;
const MOVE = ['KeyW', 'KeyA', 'KeyS', 'KeyD'];

function check(cond: boolean, msg: string): void {
  if (!cond) throw new Error(`SMOKE FAIL: ${msg}`);
}

function finite(v: number): boolean {
  return Number.isFinite(v);
}

function validate(): void {
  const p = game.player;
  check(finite(p.x) && finite(p.y) && finite(p.vx) && finite(p.vy), 'player position is finite');
  check(finite(game.cam.x) && finite(game.cam.y), 'camera is finite');
  check(finite(game.score) && finite(game.timeScale) && finite(game.trauma), 'run numbers are finite');
  for (const e of game.enemies) check(finite(e.x) && finite(e.y) && finite(e.vx) && finite(e.vy), `enemy ${e.type} is finite`);
  for (const b of game.bullets) check(finite(b.x) && finite(b.y), 'bullet is finite');
  check(game.fx.parts.length < 3000, 'particles are capped');
  check(game.enemies.length < 400, 'enemy count is sane');
}

interface Skill {
  name: string;
  /** Frames between blink attempts (reaction time). */
  react: number;
  /** Aim error in radians (+/-). */
  err: number;
  /** Blink range. */
  range: number;
  /** 0..1 chance to actually blink when an enemy is in range. */
  nerve: number;
  /** 0..1 chance to notice a dodgeable threat each time the bot looks. */
  dodge: number;
}

const PERFECT: Skill = { name: 'perfect', react: 5, err: 0, range: 360, nerve: 1, dodge: 1 };
const SKILLED: Skill = { name: 'skilled', react: 18, err: 0.1, range: 380, nerve: 0.95, dodge: 0.95 };
const AVERAGE: Skill = { name: 'average', react: 30, err: 0.2, range: 380, nerve: 0.85, dodge: 0.8 };
const NOVICE: Skill = { name: 'novice', react: 42, err: 0.32, range: 340, nerve: 0.7, dodge: 0.5 };

function steer(keys: Set<string>, mx: number, my: number): void {
  keys.clear();
  if (mx > 0.3) keys.add('KeyD');
  else if (mx < -0.3) keys.add('KeyA');
  if (my > 0.3) keys.add('KeyS');
  else if (my < -0.3) keys.add('KeyW');
}

/** One frame of bot play. Decisions are only re-made every few frames, like a human's reaction time. */
function botStep(t: number, skill: Skill): void {
  const p = game.player;
  const keys = game.input.keys;

  let nearest = null;
  let nd = Infinity;
  for (const e of game.enemies) {
    if (e.dead) continue;
    const d = Math.hypot(e.x - p.x, e.y - p.y);
    if (d < nd) {
      nd = d;
      nearest = e;
    }
  }

  // Movement: look around twice per reaction time.
  if (t % Math.max(1, skill.react >> 1) === 0) {
    let mx = 0;
    let my = 0;
    let dodging = false;

    if (Math.random() < skill.dodge) {
      // Incoming bullet: sidestep out of its path.
      let bd = Infinity;
      for (const b of game.bullets) {
        if (b.friendly || b.dead) continue;
        const rx = p.x - b.x;
        const ry = p.y - b.y;
        const d = Math.hypot(rx, ry);
        if (d > 170 || d >= bd) continue;
        const sp = Math.hypot(b.vx, b.vy) || 1;
        const ux = b.vx / sp;
        const uy = b.vy / sp;
        if (rx * ux + ry * uy < 0) continue;
        const side = rx * -uy + ry * ux;
        if (Math.abs(side) < 40) {
          bd = d;
          const s = side >= 0 ? 1 : -1;
          mx = -uy * s;
          my = ux * s;
          dodging = true;
        }
      }
      // Boss winding up a charge: get off its line.
      const boss = game.boss;
      if (!dodging && boss && boss.state === 1 && boss.aux === 1) {
        const side = (p.x - boss.x) * -boss.dirY + (p.y - boss.y) * boss.dirX;
        const s = side >= 0 ? 1 : -1;
        mx = -boss.dirY * s;
        my = boss.dirX * s;
        dodging = true;
      }
    }

    if (!dodging && nearest) {
      const dx = (nearest.x - p.x) / nd;
      const dy = (nearest.y - p.y) / nd;
      if (nd < 200) {
        mx = -dx;
        my = -dy;
      } else if (nd > 380) {
        mx = dx;
        my = dy;
      }
    } else if (!dodging) {
      keys.add(MOVE[Math.floor(t / 90) % 4]);
    }
    if (dodging || nearest) steer(keys, mx, my);
  }

  // Blink: once per reaction time, at the nearest enemy, with imperfect aim.
  if (nearest && nd < skill.range && t % skill.react === 0 && Math.random() < skill.nerve) {
    const a = Math.atan2(nearest.y - p.y, nearest.x - p.x) + (Math.random() * 2 - 1) * skill.err;
    game.input.request({ kind: 'dir', dx: Math.cos(a), dy: Math.sin(a) });
  }

  // Sprinkle in the other input paths.
  if (t % 197 === 0) {
    game.input.mouseX = Math.random() * game.vw;
    game.input.mouseY = Math.random() * game.vh;
    game.input.request({ kind: 'mouse', dx: 0, dy: 0 });
  }
  if (t % 331 === 0) game.input.request({ kind: 'auto', dx: 0, dy: 0 });
}

interface Result {
  wave: number;
  kills: number;
  blinks: number;
  score: number;
  minutes: number;
  phases: Set<Phase>;
  maxEnemies: number;
  maxBullets: number;
  maxParts: number;
  hurts: Record<string, number>;
}

function play(minutes: number, god: boolean, skill: Skill): Result {
  game.god = god;
  game.startRun();
  const res: Result = {
    wave: 0,
    kills: 0,
    blinks: 0,
    score: 0,
    minutes: 0,
    phases: new Set<Phase>(),
    maxEnemies: 0,
    maxBullets: 0,
    maxParts: 0,
    hurts: {},
  };
  const total = Math.round((minutes * 60) / DT);
  let t = 0;
  while (t < total) {
    if (game.phase === 'playing') botStep(t, skill);
    game.step(DT);
    if (t % 6 === 0) validate();
    res.phases.add(game.phase);
    res.maxEnemies = Math.max(res.maxEnemies, game.enemies.length);
    res.maxBullets = Math.max(res.maxBullets, game.bullets.length);
    res.maxParts = Math.max(res.maxParts, game.fx.parts.length);

    if (game.phase === 'upgrade') {
      check(game.choices.length > 0, 'upgrade phase offers choices');
      game.chooseUpgrade(game.choices[Math.floor(Math.random() * game.choices.length)]);
      check(game.phase === 'playing', 'picking an upgrade resumes play');
    } else if (game.phase === 'gameover') {
      break;
    } else if (game.phase === 'playing' && t % 3000 === 1500) {
      // Exercise pause / resume.
      game.togglePause();
      check(game.phase === 'paused', 'pause works');
      game.step(DT);
      game.togglePause();
      check(game.phase === 'playing', 'resume works');
    }
    t++;
  }
  res.minutes = (t * DT) / 60;
  res.wave = game.wave;
  res.kills = game.kills;
  res.blinks = game.blinks;
  res.score = game.score;
  res.hurts = { ...game.debug };
  return res;
}

const median = (xs: number[]): number => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];

// Title screen: a few seconds of attract mode.
game.resize(1280, 720, 1);
for (let i = 0; i < 600; i++) game.step(DT);
check(game.phase === 'title', 'starts on the title screen');

// 1. Difficulty probe: mortal runs with random upgrade picks, per skill level.
function trials(skill: Skill, n: number, cap: number): Result[] {
  const out: Result[] = [];
  for (let i = 0; i < n; i++) out.push(play(cap, false, skill));
  return out;
}

function report(skill: Skill, rs: Result[]): void {
  const sum: Record<string, number> = {};
  for (const r of rs) for (const k of Object.keys(r.hurts)) sum[k] = (sum[k] ?? 0) + r.hurts[k];
  const hurts = Object.entries(sum)
    .sort((a, b) => b[1] - a[1])
    .map(([k, v]) => `${k}:${v}`)
    .join(' ');
  const killsPerBlink = rs.reduce((s, r) => s + r.kills, 0) / Math.max(1, rs.reduce((s, r) => s + r.blinks, 0));
  console.log(
    `${skill.name.padEnd(8)} waves [${rs.map((r) => r.wave).join(', ')}]  ` +
      `median wave ${median(rs.map((r) => r.wave))}, median ${median(rs.map((r) => r.minutes)).toFixed(1)} min, ` +
      `${killsPerBlink.toFixed(2)} kills/blink`,
  );
  console.log(`${''.padEnd(8)} hurts by source: ${hurts}`);
}

report(NOVICE, trials(NOVICE, 8, 8));
report(AVERAGE, trials(AVERAGE, 10, 12));
report(SKILLED, trials(SKILLED, 8, 15));
report(PERFECT, trials(PERFECT, 3, 10));

// 2. Stability: an invincible perfect bot must survive a long run through every wave type.
const deep = play(8, true, PERFECT);
console.log(
  `invincible perfect bot: wave ${deep.wave}, ${deep.kills} kills, ` +
    `max enemies ${deep.maxEnemies}, max bullets ${deep.maxBullets}, max particles ${deep.maxParts}`,
);
check(deep.wave >= 12, `invincible bot should reach deep waves (got ${deep.wave})`);
check(deep.kills > 500, 'invincible bot should kill many enemies');
check(deep.phases.has('upgrade'), 'upgrade phase was reached');

game.quitToTitle();
check(game.phase === 'title', 'quit returns to title');
console.log('SMOKE OK');
